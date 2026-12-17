'use strict';

let invFilter = 'all';
let storageFilter = 'all';
let synthBaseUid = null;
let synthMatUid = null;

function showCastle() {
  $('#field').classList.add('hidden');
  $('#castle').classList.remove('hidden');
  renderCastle();
}

function renderCastle() {
  renderMessage();
  renderRecords();
  renderRules();
  renderEquip();
  renderSynth();
  renderInventory();
}

function renderMessage() {
  const box = $('#message');
  if (!S.message) { box.className = 'message hidden'; return; }
  box.className = 'message ' + S.message.type;
  box.innerHTML = `<div>${S.message.html || escapeHtml(S.message.text)}</div><button class="close" title="閉じる">×</button>`;
  box.querySelector('.close').onclick = () => { S.message = null; saveGame(); renderMessage(); };
  const rb = box.querySelector('[data-report]');
  if (rb) rb.onclick = () => showDeathReport(S.lastDeath);
}

function showDeathReport(report) {
  if (!report) return;
  $('#report-body').innerHTML = deathReportHtml(report);
  $('#report-modal').classList.remove('hidden');
}

function hideDeathReport() {
  $('#report-modal').classList.add('hidden');
}

function renderRecords() {
  $('#last-death-btn').classList.toggle('hidden', !S.lastDeath);
  const s = S.stats;
  $('#records').innerHTML = `<span class="gold">所持金 ${S.gold}ゴールド</span> ／ 出撃 ${s.sorties} ／ 帰還 ${s.returns} ／ 倒れた ${s.deaths} ／ 撃破 ${s.kills} ／ 最深 Lv${s.maxLv}`;
}

// ---------- 行動タスク ----------
function makeOption(value, label, selected) {
  const o = document.createElement('option');
  o.value = value;
  o.textContent = label;
  if (value === selected) o.selected = true;
  return o;
}

function plainSelect(entries, val, onChange) {
  const s = el('select');
  for (const [v, l] of entries) s.appendChild(makeOption(v, l, val));
  s.onchange = () => onChange(s.value);
  return s;
}

// 条件・行動のキー（hp_le_50 / dir_4 など）を、種類＋詳細の選択欄に分けて編集する
const COND_TYPES = [
  ['hp', 'HP'], ['inrange', '攻撃範囲内に'], ['see', '視界内に'],
  ['gold', '稼いだゴールド'], ['items', '拾ったアイテム'], ['kills', '倒した敵'], ['steps', '城から'],
  ['pile_taken', '遺失物を拾った'], ['always', '無条件'],
];
const TARGET_KINDS = [['enemy', '敵'], ['item', 'アイテム'], ['any', '敵かアイテム']];
const ACT_TYPES = [
  ['castle', '城に向かって進む'], ['pile', '遺失物に向かって進む'], ['move', 'ターゲットに向かって進む'],
  ['attack', 'ターゲットを攻撃'], ['dir', '方角へ進む'], ['tool', '道具を使用'], ['pat', 'パターンを開始'],
];

function parseCond(key) {
  const n = parseNumCond(key);
  if (n) return n;
  if (key.startsWith('inrange')) return { type: 'inrange', what: key === 'inrange' ? 'enemy' : key.slice(8) };
  if (key.startsWith('see_')) return { type: 'see', what: key.slice(4) };
  return { type: key };
}

function composeCond(p) {
  const num = NUM_CONDS[p.type];
  if (num) return `${p.type}_${p.op || (p.type === 'hp' ? 'le' : 'ge')}_${num.values.includes(+p.v) ? p.v : num.def}`;
  if (p.type === 'inrange') return !p.what || p.what === 'enemy' ? 'inrange' : `inrange_${p.what}`;
  if (p.type === 'see') return `see_${p.what || 'enemy'}`;
  return p.type;
}

function condEditor(rule) {
  const p = parseCond(rule.cond);
  const set = patch => { rule.cond = composeCond(Object.assign({}, p, patch)); commitRules(); };
  const box = el('div', 'rule-part');
  box.appendChild(plainSelect(COND_TYPES, p.type, type => set({ type, v: null })));
  const num = NUM_CONDS[p.type];
  if (num) {
    box.appendChild(plainSelect(num.values.map(v => [String(v), `${v}${num.unit}`]), String(p.v), v => set({ v })));
    box.appendChild(plainSelect([['le', num.within ? '以内' : '以下'], ['ge', '以上']], p.op, op => set({ op })));
  }
  if (p.type === 'inrange' || p.type === 'see') box.appendChild(plainSelect(TARGET_KINDS, p.what, what => set({ what })));
  return box;
}

function parseAct(key) {
  const m = key.match(/^(dir|tool|pat)_(.+)$/);
  return m ? { type: m[1], arg: m[2] } : { type: key };
}

function actArgEntries(type) {
  if (type === 'dir') return MOVE_DIRS.map(i => [String(i), DIRS[i]]);
  if (type === 'tool') return S.equip.tools.map((t, i) => [String(i), `${i + 1}：${t ? itemDisplayName(t) : '空き'}`]);
  if (type === 'pat') return PATTERN_KEYS.map(k => [k, patternName(k)]);
  return null;
}

function actEditor(rule, pat) {
  const p = parseAct(rule.act);
  const box = el('div', 'rule-part');
  box.appendChild(plainSelect(ACT_TYPES, p.type, type => {
    const args = actArgEntries(type);
    const arg = type === 'pat' ? PATTERN_KEYS.find(k => k !== pat) : args && args[0][0];
    rule.act = args ? `${type}_${arg}` : type;
    commitRules();
  }));
  const args = actArgEntries(p.type);
  if (args) box.appendChild(plainSelect(args, p.arg, arg => { rule.act = `${p.type}_${arg}`; commitRules(); }));
  return box;
}

function closeRuleMenu() {
  document.querySelectorAll('.rule-menu').forEach(m => m.remove());
}
document.addEventListener('click', closeRuleMenu);

function openRuleMenu(anchor, entries) {
  const wasOpen = anchor.querySelector('.rule-menu');
  closeRuleMenu();
  if (wasOpen) return;
  const menu = el('div', 'rule-menu');
  for (const [label, fn, disabled] of entries) {
    const b = el('button', '', label);
    b.disabled = !!disabled;
    b.onclick = e => { e.stopPropagation(); closeRuleMenu(); fn(); };
    menu.appendChild(b);
  }
  anchor.appendChild(menu);
}

function smallBtn(label, title, onClick, disabled) {
  const b = el('button', 'icon-btn', label);
  b.title = title;
  b.disabled = !!disabled;
  b.onclick = onClick;
  return b;
}

function commitRules() {
  saveGame();
  renderRules();
}

let editPattern = 'A';

const PATTERN_HINTS = {
  A: '出撃するとパターンAから行動を始めます。「パターン○の行動を開始する」を実行すると、別のパターンに切り替わり、さらに別のパターンへ切り替えるまでそのパターンのタスクを続けます。',
  B: 'パターンAなどから「パターンBの行動を開始する」で切り替わります。',
  C: 'パターンAなどから「パターンCの行動を開始する」で切り替わります。',
  R: '「帰城の行動を開始する」で切り替わる、帰り道専用のタスクです。一度切り替わると、HPが回復しても帰城の行動を続けます。',
};

function renderPatternTabs() {
  const tabs = $('#pattern-tabs');
  tabs.innerHTML = '';
  const issues = returnIssues();
  for (const k of PATTERN_KEYS) {
    const warn = k === 'R' && issues.length ? '⚠ ' : '';
    const b = el('button', k === editPattern ? 'on' : '', `${warn}${patternName(k)}（${S.patterns[k].length}）`);
    b.onclick = () => { editPattern = k; renderRules(); };
    tabs.appendChild(b);
  }
  $('#pattern-hint').textContent = PATTERN_HINTS[editPattern];

  const box = $('#return-warn');
  box.className = issues.length ? 'return-warn' : 'hidden';
  box.innerHTML = issues.length
    ? `<b>⚠ 帰城のタスクでは城に帰れない可能性があります</b><ul>${issues.map(s => `<li>${escapeHtml(s)}</li>`).join('')}</ul>`
    : '';
  if (issues.length && editPattern !== 'R') {
    const b = el('button', 'sub-btn', '帰城のタスクを開く');
    b.onclick = () => { editPattern = 'R'; renderRules(); };
    box.appendChild(b);
  }
}

function addRule() {
  const list = S.patterns[editPattern];
  if (list.length >= MAX_RULES) return;
  list.push({ cond: 'always', act: 'dir_4' });
  commitRules();
}

function resetRules() {
  if (!confirm(`${patternName(editPattern)}の行動タスクを初期設定に戻しますか？`)) return;
  S.patterns[editPattern] = defaultRules(editPattern);
  commitRules();
}

function renderRules() {
  renderPatternTabs();
  const box = $('#rules');
  box.innerHTML = '';
  const pat = editPattern;
  const list = S.patterns[pat];
  if (!list.length) box.appendChild(el('div', 'muted', 'タスクがありません。「＋ タスクを追加」で追加してください。'));
  list.forEach((r, i) => {
    const issue = ruleIssue(r, S.equip, false, pat);
    const row = el('div', 'rule' + (issue ? ' invalid' : ''));
    const main = el('div', 'rule-main');
    main.appendChild(el('span', 'num', String(i + 1)));
    main.appendChild(condEditor(r));
    main.appendChild(el('span', 'arrow', '→'));
    main.appendChild(actEditor(r, pat));
    const btns = el('div', 'rule-btns');
    if (issue) {
      const warn = smallBtn('⚠', issue, () => row.classList.toggle('show-warn'));
      warn.classList.add('warn-btn');
      btns.appendChild(warn);
    }
    btns.appendChild(smallBtn('⋮', '並べ替え・複製・削除', e => {
      e.stopPropagation();
      openRuleMenu(btns, [
        ['▲ 上へ', () => { [list[i - 1], list[i]] = [list[i], list[i - 1]]; commitRules(); }, i === 0],
        ['▼ 下へ', () => { [list[i + 1], list[i]] = [list[i], list[i + 1]]; commitRules(); }, i === list.length - 1],
        ['複製', () => { list.splice(i + 1, 0, Object.assign({}, r)); commitRules(); }, list.length >= MAX_RULES],
        ['✕ 削除', () => { list.splice(i, 1); commitRules(); }, pat === 'A' && list.length <= 1],
      ]);
    }));
    main.appendChild(btns);
    row.appendChild(main);
    if (issue) row.appendChild(el('div', 'rule-warn', escapeHtml(issue)));
    box.appendChild(row);
  });
  $('#add-rule').disabled = list.length >= MAX_RULES;
  $('#rule-count').textContent = `${list.length} / ${MAX_RULES}`;
  renderCopySelect();
}

function renderCopySelect() {
  const s = $('#copy-pattern');
  s.innerHTML = '';
  s.appendChild(makeOption('', `${patternName(editPattern)}をコピー…`, ''));
  for (const k of PATTERN_KEYS) {
    if (k !== editPattern) s.appendChild(makeOption(k, `→ ${patternName(k)}へ上書きコピー`, ''));
  }
  s.disabled = !S.patterns[editPattern].length;
  s.onchange = () => {
    const to = s.value;
    if (!to) return;
    if (!confirm(`${patternName(editPattern)}の内容で、${patternName(to)}を上書きしますか？`)) { s.value = ''; return; }
    S.patterns[to] = S.patterns[editPattern].map(r => Object.assign({}, r));
    editPattern = to;
    commitRules();
  };
}

// ---------- アイテム表示の共通部品 ----------
function itemNameHtml(it) {
  return `<span class="t${it.tier || 0}">${escapeHtml(itemDisplayName(it))}</span>` +
    (it.locked ? '<span class="lock-mark" title="ロック中">鍵</span>' : '');
}

function egoHtml(it) {
  const egos = itemEgos(it);
  if (!egos.length) return '';
  return `<div class="egos">${egos.map(e => `<span class="ego" title="${escapeHtml(EGO_DEFS[e].desc)}">${escapeHtml(EGO_DEFS[e].name)}</span>`).join('')}</div>`;
}

function traitHtml(it) {
  const traits = itemTraits(it);
  if (!traits.length) return '';
  return `<div class="traits">${traits.map(t => {
    const d = TRAIT_DEFS[t];
    return `<span class="trait${d.bad ? ' bad' : ''}" title="${escapeHtml(d.desc)}">${escapeHtml(d.name)}：${escapeHtml(d.desc)}</span>`;
  }).join('')}</div>`;
}

function itemBodyHtml(it) {
  return `<div class="name">${itemNameHtml(it)}</div><div class="sub">${escapeHtml(itemStatText(it))}</div>${traitHtml(it)}${egoHtml(it)}`;
}

function lockBtn(it) {
  const b = el('button', 'sub-btn lock-btn' + (it.locked ? ' on' : ''), it.locked ? 'ロック中' : 'ロック');
  b.title = 'ロックすると売却・合成の素材にできなくなります';
  b.onclick = () => { it.locked = !it.locked; commitItems(); };
  return b;
}

function commitItems() {
  saveGame();
  renderRecords();
  renderEquip();
  renderSynth();
  renderInventory();
  renderRules();
}

// ---------- 装備 ----------
function slotRow(label, item, emptyText, onRemove) {
  const row = el('div', 'slot' + (item ? '' : ' empty'));
  row.appendChild(el('span', 'slot-label', label));
  const ic = el('div', 'icon-box');
  if (item) ic.innerHTML = `<img src="${iconUrl(item)}" alt="">`;
  row.appendChild(ic);
  const body = el('div', 'slot-body');
  body.innerHTML = item ? itemBodyHtml(item) : `<div class="sub">${escapeHtml(emptyText)}</div>`;
  row.appendChild(body);
  if (item && onRemove) {
    const btns = el('div', 'inv-btns');
    btns.appendChild(lockBtn(item));
    const b = el('button', 'sub-btn', '外す');
    b.onclick = onRemove;
    btns.appendChild(b);
    row.appendChild(btns);
  }
  return row;
}

function renderEquip() {
  const st = computeStats(S.equip);
  $('#hero-img').src = spriteUrl(playerSprites(armorColorOf(S.equip.armor)).r[0]);
  const spdPct = Math.round(st.speed / BASE_SPEED * 100);
  $('#stats').innerHTML = [
    ['最大HP', st.maxHp], ['防御力', round1(st.def)], ['移動速度', spdPct + '%'],
    ['攻撃力', round1(st.atk)], ['攻撃範囲', round1(st.range)], ['攻撃速度', st.aspd + '回/秒'], ['視界', st.view],
  ].map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');

  const box = $('#equip-slots');
  box.innerHTML = '';
  const eq = S.equip;
  box.appendChild(slotRow('武器', eq.weapon, `なし（素手：攻撃${FIST.atk} / 範囲${FIST.range}）`, () => { addToInventory(eq.weapon); eq.weapon = null; commitItems(); }));
  box.appendChild(slotRow('防具', eq.armor, 'なし', () => { addToInventory(eq.armor); eq.armor = null; commitItems(); }));
  eq.tools.forEach((t, i) => {
    if (i === 0) {
      const row = slotRow('道具1', t, '', null);
      row.querySelector('.slot-body').insertAdjacentHTML('beforeend', `<div class="sub muted">固定枠：城に戻るたびに${POTION_MAX}個まで補充</div>`);
      box.appendChild(row);
      return;
    }
    box.appendChild(slotRow(`道具${i + 1}`, t, '空き', () => { addToInventory(t); eq.tools[i] = null; commitItems(); }));
  });

  const pile = $('#pile-info');
  if (S.pile) {
    const dx = wdelta(CASTLE_X, S.pile.x), dy = wdelta(CASTLE_Y, S.pile.y);
    const steps = Math.round(Math.hypot(dx, dy) / TILE);
    const info = infoAt(S.pile.x, S.pile.y);
    pile.className = 'pile';
    pile.innerHTML = `<img src="${iconUrl('bag')}" alt=""><div><b>遺失物あり</b>：城から${dirName(dx, dy)}へ約${steps}歩（Lv${info.lv} ${BIOMES[info.biome].name}）<br>` +
      `<small>${S.pile.items.map(itemNameHtml).join('、')}</small><br><small class="muted">※次に倒れると、この遺失物は新しいものに置き換わります</small></div>`;
  } else {
    pile.className = 'hidden';
    pile.innerHTML = '';
  }
}

// ---------- 合成 ----------
function synthBaseCandidates() {
  const list = [];
  if (S.equip.weapon) list.push({ it: S.equip.weapon, equipped: true });
  if (S.equip.armor) list.push({ it: S.equip.armor, equipped: true });
  for (const it of S.inv) if (it.kind !== 'tool') list.push({ it, equipped: false });
  return list;
}

function synthPreviewHtml(base, mat) {
  const r = synthResult(base, mat);
  const row = (label, a, b, suffix = '', digits = 1) => {
    const k = Math.pow(10, digits), rd = v => Math.round(v * k) / k;
    const diff = rd(b - a);
    return `<div>${label} ${rd(a)}${suffix} → <b>${rd(b)}${suffix}</b>${diff ? ` <span class="up">(+${diff})</span>` : ''}</div>`;
  };
  if (base.kind === 'weapon') {
    return row('攻撃', base.atk, r.atk) + row('範囲', base.range, r.range) + row('速度', base.speed, r.speed, '回/秒', 2);
  }
  return row('HP+', base.hp, r.hp) + row('防御', base.def, r.def) + row('移動', (base.spd - 1) * 100, (r.spd - 1) * 100, '%');
}

function renderSynth() {
  const box = $('#synth');
  box.innerHTML = '';
  const cands = synthBaseCandidates();
  const baseC = cands.find(c => c.it.uid === synthBaseUid);
  if (!baseC) synthBaseUid = null;
  const base = baseC ? baseC.it : null;

  const bs = el('select', 'synth-sel');
  bs.appendChild(makeOption('', '― 合成元を選ぶ ―', ''));
  for (const c of cands) {
    bs.appendChild(makeOption(String(c.it.uid), `${c.equipped ? '[装備中] ' : ''}${itemDisplayName(c.it)}`, String(synthBaseUid)));
  }
  bs.onchange = () => { synthBaseUid = bs.value ? +bs.value : null; synthMatUid = null; renderSynth(); };

  const ms = el('select', 'synth-sel');
  ms.appendChild(makeOption('', '― 素材を選ぶ ―', ''));
  let mat = null;
  let matCount = 0;
  if (base) {
    for (const it of S.inv) {
      if (it.kind !== base.kind || it === base) continue;
      matCount++;
      const o = makeOption(String(it.uid), `${itemDisplayName(it)}${it.locked ? '（ロック中）' : ''}`, String(synthMatUid));
      if (it.locked) o.disabled = true;
      ms.appendChild(o);
      if (it.uid === synthMatUid && !it.locked) mat = it;
    }
  } else {
    ms.disabled = true;
  }
  if (!mat) synthMatUid = null;
  ms.onchange = () => { synthMatUid = ms.value ? +ms.value : null; renderSynth(); };

  box.appendChild(el('label', 'synth-label', '合成元'));
  box.appendChild(bs);
  box.appendChild(el('label', 'synth-label', '素材（なくなります）'));
  box.appendChild(ms);

  const prev = el('div', 'synth-preview');
  if (base && mat) {
    const cost = synthCost(base, mat);
    prev.innerHTML = `<div class="muted">${escapeHtml(itemDisplayName(base))} → ${escapeHtml(base.name)}+${(base.synth || 0) + 1}</div>` +
      synthPreviewHtml(base, mat) +
      (itemEgos(mat).length ? '<div class="muted">※素材の特殊能力は引き継がれません</div>' : '');
    const b = el('button', 'primary synth-btn', `合成する（${cost}ゴールド）`);
    b.disabled = S.gold < cost;
    if (S.gold < cost) b.title = 'お金が足りません';
    b.onclick = () => doSynth(base, mat, cost);
    prev.appendChild(b);
  } else if (base && !matCount) {
    prev.innerHTML = '<div class="muted">素材にできる同じ種類の装備が所持品にありません。</div>';
  } else {
    prev.innerHTML = '<div class="muted">攻撃・HP・防御は素材の10%が加算されます。射程・攻撃速度は合成元の基本値の2%、移動速度は+0.5%ずつ伸びます。合成元のティアが高いほど伸びが大きくなります（ティア1で等倍、ティア10で1.9倍）。武器は武器、防具は防具どうしのみ合成できます。</div>';
  }
  box.appendChild(prev);
}

function doSynth(base, mat, cost) {
  if (S.gold < cost || mat.locked) return;
  const r = synthResult(base, mat);
  Object.assign(base, r);
  S.gold -= cost;
  S.inv.splice(S.inv.indexOf(mat), 1);
  synthMatUid = null;
  commitItems();
}

// ---------- 所持品 ----------
const KIND_ORDER = { weapon: 0, armor: 1, tool: 2 };

function diffHtml(it) {
  const parts = [];
  const add = (label, v) => {
    const n = round1(v);
    if (!n) return;
    parts.push(`<span class="${n > 0 ? 'up' : 'down'}">${label}${n > 0 ? '+' : ''}${n}</span>`);
  };
  if (it.kind === 'weapon') {
    const cur = S.equip.weapon || FIST;
    add('攻撃', it.atk - cur.atk); add('範囲', it.range - cur.range); add('速度', it.speed - cur.speed);
  } else if (it.kind === 'armor') {
    const cur = S.equip.armor || { hp: 0, def: 0, spd: 1 };
    add('HP', it.hp - cur.hp); add('防御', it.def - cur.def); add('移動%', (it.spd - cur.spd) * 100);
  }
  return parts.length ? `<div class="diff">装備中と比較：${parts.join(' ')}</div>` : '';
}

function equipItem(it, toolSlot, n) {
  if (S.inv.indexOf(it) < 0) return;
  if (it.kind === 'weapon' || it.kind === 'armor') {
    S.inv.splice(S.inv.indexOf(it), 1);
    const cur = S.equip[it.kind];
    if (cur) addToInventory(cur);
    S.equip[it.kind] = it;
  } else {
    if (toolSlot < 1) return;
    const cur = S.equip.tools[toolSlot];
    const part = takeFromList(S.inv, it, n);
    if (cur && cur.base === part.base) {
      cur.count += part.count;
      cur.locked = cur.locked || part.locked;
    } else {
      if (cur) addToInventory(cur);
      S.equip.tools[toolSlot] = part;
    }
  }
  commitItems();
}

function sellItem(it, n) {
  if (it.locked) return;
  if (it.kind === 'tool') {
    const total = sellPrice(it) * n;
    if (n > 1 && !confirm(`${it.name}を${n}個、${total}ゴールドで売却しますか？`)) return;
    takeFromList(S.inv, it, n);
    S.gold += total;
  } else {
    const price = sellPrice(it);
    if (!confirm(`${itemDisplayName(it)}を${price}ゴールドで売却しますか？`)) return;
    S.inv.splice(S.inv.indexOf(it), 1);
    if (synthBaseUid === it.uid) synthBaseUid = null;
    S.gold += price;
  }
  commitItems();
}

function storeItem(it, n) {
  if (synthBaseUid === it.uid) synthBaseUid = null;
  addToList(S.storage, takeFromList(S.inv, it, n));
  commitItems();
}

function retrieveItem(it, n) {
  addToInventory(takeFromList(S.storage, it, n));
  commitItems();
}

// 道具の個数入力欄。get() で 1〜所持数に収めた値を返す
function qtyInput(it, onChange) {
  const wrap = el('label', 'qty');
  const input = el('input');
  input.type = 'number';
  input.min = 1;
  input.max = it.count;
  input.value = it.count;
  input.oninput = () => onChange && onChange();
  wrap.appendChild(input);
  wrap.appendChild(el('span', '', `/${it.count}個`));
  return { el: wrap, get: () => clamp(Math.floor(+input.value) || 1, 1, it.count) };
}

function sortItems(list, filter) {
  return list
    .filter(it => filter === 'all' || it.kind === filter)
    .sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || (b.tier || 0) - (a.tier || 0) || a.name.localeCompare(b.name, 'ja'));
}

function defaultToolSlot(it) {
  const same = S.equip.tools.findIndex((t, i) => i > 0 && t && t.base === it.base);
  if (same > 0) return same;
  const empty = S.equip.tools.findIndex((t, i) => i > 0 && !t);
  return empty > 0 ? empty : 1;
}

function renderInventory() {
  const box = $('#inventory');
  box.innerHTML = '';
  document.querySelectorAll('#inv-tabs button').forEach(b => b.classList.toggle('on', b.dataset.f === invFilter));
  const list = sortItems(S.inv, invFilter);
  if (!list.length) {
    box.appendChild(el('p', 'muted', '所持品はありません。城の外で拾ったアイテムは、無事に城へ帰還すると持ち帰れます。'));
  }
  for (const it of list) {
    const row = el('div', 'inv-item');
    row.innerHTML = `<div class="icon-box"><img src="${iconUrl(it)}" alt=""></div><div class="slot-body">${itemBodyHtml(it)}${diffHtml(it)}</div>`;
    const btns = el('div', 'inv-btns wrap');
    const isTool = it.kind === 'tool';
    const sb = el('button', 'sub-btn sell');
    const sellLabel = () => { sb.textContent = `売却 ${sellPrice(it) * (qty ? qty.get() : 1)}ゴールド`; };
    const qty = isTool ? qtyInput(it, sellLabel) : null;
    const n = () => (qty ? qty.get() : 1);
    if (qty) btns.appendChild(qty.el);
    let slotSel = null;
    if (isTool) {
      slotSel = el('select', 'slot-sel');
      const def = defaultToolSlot(it);
      S.equip.tools.forEach((t, i) => i > 0 && slotSel.appendChild(makeOption(String(i), `道具${i + 1}へ${t ? (t.base === it.base ? '（追加）' : '（入替）') : ''}`, String(def))));
      btns.appendChild(slotSel);
    }
    const eb = el('button', 'sub-btn primary', '装備');
    eb.onclick = () => equipItem(it, slotSel ? +slotSel.value : 0, n());
    btns.appendChild(eb);
    btns.appendChild(lockBtn(it));
    const wb = el('button', 'sub-btn', '倉庫へ');
    wb.title = '倉庫にしまいます（倉庫の中のアイテムは装備・売却・合成に使えません）';
    wb.onclick = () => storeItem(it, n());
    btns.appendChild(wb);
    sellLabel();
    sb.disabled = !!it.locked;
    if (it.locked) sb.title = 'ロック中のため売却できません';
    sb.onclick = () => sellItem(it, n());
    btns.appendChild(sb);
    row.appendChild(btns);
    box.appendChild(row);
  }
  renderStorage();
}

function renderStorage() {
  const box = $('#storage');
  box.innerHTML = '';
  document.querySelectorAll('#storage-tabs button').forEach(b => b.classList.toggle('on', b.dataset.f === storageFilter));
  $('#storage-count').textContent = `${S.storage.length}種類`;
  const list = sortItems(S.storage, storageFilter);
  if (!list.length) {
    box.appendChild(el('p', 'muted', '倉庫は空です。所持品の「倉庫へ」でしまえます。'));
    return;
  }
  for (const it of list) {
    const row = el('div', 'inv-item');
    row.innerHTML = `<div class="icon-box"><img src="${iconUrl(it)}" alt=""></div><div class="slot-body">${itemBodyHtml(it)}</div>`;
    const btns = el('div', 'inv-btns wrap');
    const qty = it.kind === 'tool' ? qtyInput(it) : null;
    if (qty) btns.appendChild(qty.el);
    btns.appendChild(lockBtn(it));
    const rb = el('button', 'sub-btn primary', '取り出す');
    rb.onclick = () => retrieveItem(it, qty ? qty.get() : 1);
    btns.appendChild(rb);
    row.appendChild(btns);
    box.appendChild(row);
  }
}

// 出撃中にページが閉じられた場合は倒れた扱い
function handleInterruptedSortie() {
  if (!S.sortie) return;
  const dropped = applyDeath(S.sortie.x, S.sortie.y);
  S.sortie = null;
  S.message = {
    type: 'bad',
    text: '前回の出撃中にページが閉じられたため、倒れた扱いになりました。' + (dropped.length ? '装備は最後にいた場所に落ちています。' : ''),
  };
  saveGame();
}
