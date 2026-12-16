'use strict';

let invFilter = 'all';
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

function makeGroup(label, entries, selected) {
  const g = document.createElement('optgroup');
  g.label = label;
  for (const [v, l] of entries) g.appendChild(makeOption(v, l, selected));
  return g;
}

function condSelect(val) {
  const s = el('select', 'cond');
  s.appendChild(makeGroup('HP（以下）', HP_STEPS.map(v => [`hp_le_${v}`, condLabel(`hp_le_${v}`)]), val));
  s.appendChild(makeGroup('HP（以上）', HP_STEPS.map(v => [`hp_ge_${v}`, condLabel(`hp_ge_${v}`)]), val));
  s.appendChild(makeGroup('周囲', ['inrange', 'see_enemy', 'see_item', 'see_any'].map(k => [k, condLabel(k)]), val));
  s.appendChild(makeGroup('その他', ['pile_taken', 'always'].map(k => [k, condLabel(k)]), val));
  return s;
}

function actSelect(val) {
  const s = el('select', 'act');
  s.appendChild(makeGroup('移動', ['castle', 'pile', 'move'].map(k => [k, actLabel(k)]), val));
  s.appendChild(makeGroup('方角に向かって進む', DIRS.map((_, i) => [`dir_${i}`, actLabel(`dir_${i}`)]), val));
  s.appendChild(makeGroup('攻撃', [['attack', actLabel('attack')]], val));
  s.appendChild(makeGroup('道具', S.equip.tools.map((t, i) => [`tool_${i}`, `${actLabel(`tool_${i}`)}（${t ? itemDisplayName(t) : '空き'}）`]), val));
  return s;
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

function renderRules() {
  const box = $('#rules');
  box.innerHTML = '';
  S.rules.forEach((r, i) => {
    const issue = ruleIssue(r, S.equip, false);
    const row = el('div', 'rule' + (issue ? ' invalid' : ''));
    const main = el('div', 'rule-main');
    main.appendChild(el('span', 'num', String(i + 1)));
    const cs = condSelect(r.cond);
    cs.onchange = () => { r.cond = cs.value; commitRules(); };
    const as = actSelect(r.act);
    as.onchange = () => { r.act = as.value; commitRules(); };
    main.appendChild(cs);
    main.appendChild(el('span', 'arrow', '→'));
    main.appendChild(as);
    const btns = el('div', 'rule-btns');
    btns.appendChild(smallBtn('▲', '優先度を上げる', () => { [S.rules[i - 1], S.rules[i]] = [S.rules[i], S.rules[i - 1]]; commitRules(); }, i === 0));
    btns.appendChild(smallBtn('▼', '優先度を下げる', () => { [S.rules[i + 1], S.rules[i]] = [S.rules[i], S.rules[i + 1]]; commitRules(); }, i === S.rules.length - 1));
    btns.appendChild(smallBtn('✕', '削除', () => { S.rules.splice(i, 1); commitRules(); }, S.rules.length <= 1));
    main.appendChild(btns);
    row.appendChild(main);
    if (issue) row.appendChild(el('div', 'rule-warn', escapeHtml(issue)));
    box.appendChild(row);
  });
  $('#add-rule').disabled = S.rules.length >= MAX_RULES;
  $('#rule-count').textContent = `${S.rules.length} / ${MAX_RULES}`;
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

function itemBodyHtml(it) {
  return `<div class="name">${itemNameHtml(it)}</div><div class="sub">${escapeHtml(itemStatText(it))}</div>${egoHtml(it)}`;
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
  if (item) {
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
  const row = (label, a, b, suffix = '') => {
    const diff = round1(b - a);
    return `<div>${label} ${round1(a)}${suffix} → <b>${round1(b)}${suffix}</b>${diff ? ` <span class="up">(+${diff})</span>` : ''}</div>`;
  };
  if (base.kind === 'weapon') {
    return row('攻撃', base.atk, r.atk) + row('範囲', base.range, r.range) + row('速度', base.speed, r.speed, '回/秒');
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
    prev.innerHTML = '<div class="muted">素材の性能の10%が合成元に加算されます（同じ種類の装備どうしのみ）。</div>';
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

function equipItem(it, toolSlot) {
  const idx = S.inv.indexOf(it);
  if (idx < 0) return;
  if (it.kind === 'weapon' || it.kind === 'armor') {
    S.inv.splice(idx, 1);
    const cur = S.equip[it.kind];
    if (cur) addToInventory(cur);
    S.equip[it.kind] = it;
  } else {
    const cur = S.equip.tools[toolSlot];
    S.inv.splice(idx, 1);
    if (cur && cur.base === it.base) {
      cur.count += it.count;
      cur.locked = cur.locked || it.locked;
    } else {
      if (cur) addToInventory(cur);
      S.equip.tools[toolSlot] = it;
    }
  }
  commitItems();
}

function sellItem(it) {
  if (it.locked) return;
  const price = sellPrice(it);
  if (it.kind === 'tool') {
    it.count--;
    if (it.count <= 0) S.inv.splice(S.inv.indexOf(it), 1);
  } else {
    if (!confirm(`${itemDisplayName(it)}を${price}ゴールドで売却しますか？`)) return;
    S.inv.splice(S.inv.indexOf(it), 1);
    if (synthBaseUid === it.uid) synthBaseUid = null;
  }
  S.gold += price;
  commitItems();
}

function defaultToolSlot(it) {
  const same = S.equip.tools.findIndex(t => t && t.base === it.base);
  if (same >= 0) return same;
  const empty = S.equip.tools.findIndex(t => !t);
  return empty >= 0 ? empty : 0;
}

function renderInventory() {
  const box = $('#inventory');
  box.innerHTML = '';
  document.querySelectorAll('#inv-tabs button').forEach(b => b.classList.toggle('on', b.dataset.f === invFilter));
  const list = S.inv
    .filter(it => invFilter === 'all' || it.kind === invFilter)
    .sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || (b.tier || 0) - (a.tier || 0) || a.name.localeCompare(b.name, 'ja'));
  if (!list.length) {
    box.appendChild(el('p', 'muted', '所持品はありません。城の外で拾ったアイテムは、無事に城へ帰還すると持ち帰れます。'));
    return;
  }
  for (const it of list) {
    const row = el('div', 'inv-item');
    row.innerHTML = `<div class="icon-box"><img src="${iconUrl(it)}" alt=""></div><div class="slot-body">${itemBodyHtml(it)}${diffHtml(it)}</div>`;
    const btns = el('div', 'inv-btns wrap');
    let slotSel = null;
    if (it.kind === 'tool') {
      slotSel = el('select', 'slot-sel');
      const def = defaultToolSlot(it);
      S.equip.tools.forEach((t, i) => slotSel.appendChild(makeOption(String(i), `道具${i + 1}へ${t ? (t.base === it.base ? '（追加）' : '（入替）') : ''}`, String(def))));
      btns.appendChild(slotSel);
    }
    const eb = el('button', 'sub-btn primary', '装備');
    eb.onclick = () => equipItem(it, slotSel ? +slotSel.value : 0);
    btns.appendChild(eb);
    btns.appendChild(lockBtn(it));
    const sb = el('button', 'sub-btn sell', `売却 ${sellPrice(it)}ゴールド${it.kind === 'tool' ? '/個' : ''}`);
    sb.disabled = !!it.locked;
    if (it.locked) sb.title = 'ロック中のため売却できません';
    sb.onclick = () => sellItem(it);
    btns.appendChild(sb);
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
