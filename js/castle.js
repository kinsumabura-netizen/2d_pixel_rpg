'use strict';

let invFilter = 'all';
let storageFilter = 'all';
let synthBaseUid = null;
const synthMatSel = new Set(); // 素材に選んだ装備の uid

// 早送りの案内：ゲームを止めて説明し、早送りボタンを光らせる（早送りを使うか出撃が終わるまで光らせ続ける）
// 出撃画面（#field）の中にあるとメッセージの暗幕より手前に出せないので、案内中だけボタンの列を body 直下へ移す
function showSpeedGuide() {
  const c = $('#hud-controls');
  c.classList.add('speed-guide');
  document.body.appendChild(c);
  gameConfirm('画面右下の「>>」「>>>」ボタンで、ゲームの進行を2倍・4倍に速くできます。\n勇者の冒険を早送りで見守りましょう！', null, { alert: true, okLabel: 'わかった' });
}

function hideSpeedGuide() {
  const c = $('#hud-controls');
  if (!c.classList.contains('speed-guide')) return;
  c.classList.remove('speed-guide');
  $('#hud').appendChild(c);
  if (confirmOpen) $('#confirm-ok').click(); // 案内を出したまま早送りを押したら、案内も閉じる
}

function showCastle() {
  hideSpeedGuide();
  $('#field').classList.add('hidden');
  $('#castle').classList.remove('hidden');
  parkSound();
  renderCastle();
  if (S.castleGuide) {
    delete S.castleGuide;
    saveGame();
    collapseAllPanels(); // 初めての城は情報が多いので、パネルを全部閉じた状態から始める
    showInvGuide();
  }
}

// 初めて城に戻った時、拾ったアイテムがどこに入るかを「所持品」パネルに印を付けて教える
function showInvGuide() {
  hideInvGuide();
  const panel = $('#inv-panel');
  panel.classList.add('guide-mark');
  const tip = el('div', 'guide-tip', '拾ったアイテムは、この「所持品」に入ります。見出しを押すと開きます');
  tip.id = 'inv-guide';
  tip.onclick = hideInvGuide;
  panel.before(tip);
}

// 「所持品」と「フィルタ」のパネルを開いて印を付ける
function openGearPanels() {
  cancelAutoSortie(); // 整理している間に出撃しないように、この回の自動出撃は止める
  for (const id of ['inv-panel', 'filter-panel']) {
    const panel = $('#' + id);
    panelFolders[id](false);
    panel.classList.add('guide-mark');
    panel.addEventListener('pointerdown', () => panel.classList.remove('guide-mark'), { once: true });
  }
  saveFoldState();
  $('#inv-panel').scrollIntoView({ block: 'start' });
}

// 所持品がこの数を超えている間は、画面の上に赤く表示して整理を促す
const INV_WARN_COUNT = 100;
function renderInvWarn() {
  const box = $('#inv-warn'), n = S.inv.length;
  box.classList.toggle('hidden', n <= INV_WARN_COUNT);
  if (n <= INV_WARN_COUNT) return;
  box.innerHTML = `<b>所持品が多すぎます</b><span>${n}個溜まっています。いらない装備を売りましょう。</span><button class="sub-btn">所持品とフィルタを開く</button>`
    + '<small>今ある装備は「所持品」の「まとめて売却」で一度に売れます。「フィルタ」の「装備の自動売却」を設定すると、弱い装備は拾った時に自動で売却されます。</small>';
  box.querySelector('button').onclick = openGearPanels;
}

// 所持品に装備が溜まってきたら一度だけ、まとめて売却とフィルタ（自動売却）を教える
const GEAR_TIP_COUNT = 20;
function showGearTip() {
  const n = S.inv.filter(it => it.kind !== 'tool' && !it.locked).length;
  if (S.gearTipDone || n < GEAR_TIP_COUNT) return;
  S.gearTipDone = true;
  saveGame();
  gameConfirm(`所持品に装備が${n}個溜まっています。\n\n`
    + '【今ある装備】「所持品」の「まとめて売却」で、いらない装備を一度に売れます。残したい装備は、先に「ロック」しておくと安心です。\n\n'
    + '【これから拾う装備】「フィルタ」の「装備の自動売却」を設定すると、弱い装備は拾った時に自動で売却されます。', openGearPanels, { okLabel: '所持品とフィルタを開く', cancelLabel: 'あとで' });
}

function hideInvGuide() {
  $('#inv-panel').classList.remove('guide-mark');
  const tip = $('#inv-guide');
  if (tip) tip.remove();
}

function renderCastle() {
  renderGoal();
  renderInvWarn();
  renderAutoToggles();
  renderMessage();
  renderRecords();
  renderRules();
  renderEquip();
  renderSynth();
  renderInventory();
  renderMarket();
  renderFilter();
  showRanchIntro();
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

// トロフィーの一覧（原因とアドバイスと同じ窓に表示する）
function showTrophies() {
  const got = TROPHIES.filter(t => hasTrophy(t.id)).length;
  $('#report-body').innerHTML = `<h3>トロフィー（${got} / ${TROPHIES.length}）</h3><div class="trophy-list">` +
    TROPHIES.map(t => {
      const on = hasTrophy(t.id);
      const when = on ? new Date(S.trophies[t.id]).toLocaleDateString('ja-JP') : '';
      return `<div class="trophy${on ? ' on' : ''}"><span class="trophy-mark">${on ? '★' : '☆'}</span>` +
        `<div><b>${escapeHtml(t.name)}</b>${on ? `<small class="muted">（${when}に獲得）</small>` : '<small class="muted">（未獲得）</small>'}` +
        `<div class="sub">${escapeHtml(t.desc)}</div></div></div>`;
    }).join('') + '</div>';
  $('#report-modal').classList.remove('hidden');
}

function hideDeathReport() {
  $('#report-modal').classList.add('hidden');
}

// ゲーム内の確認メッセージ。表示中は冒険の進行を止める（main.js の frame 参照）
let confirmOpen = false;
function gameConfirm(text, onOk, opt = {}) {
  const modal = $('#confirm-modal'), ok = $('#confirm-ok'), cancel = $('#confirm-cancel');
  $('#confirm-text').textContent = text;
  ok.textContent = opt.okLabel || 'OK';
  ok.className = opt.danger ? 'danger' : 'primary';
  cancel.classList.toggle('hidden', !!opt.alert);
  cancel.textContent = opt.cancelLabel || 'やめる';
  const close = run => {
    modal.classList.add('hidden');
    confirmOpen = false;
    document.removeEventListener('keydown', onKey);
    if (run) run();
  };
  const onKey = e => {
    if (e.key === 'Escape') close(opt.onCancel);
    else if (e.key === 'Enter') { e.preventDefault(); close(onOk); }
  };
  ok.onclick = () => close(onOk);
  cancel.onclick = () => close(opt.onCancel);
  modal.onclick = e => { if (e.target === modal) close(opt.onCancel); };
  document.addEventListener('keydown', onKey);
  confirmOpen = true;
  modal.classList.remove('hidden');
  ok.focus({ preventScroll: true });
}

function gameAlert(text) {
  gameConfirm(text, null, { alert: true });
}

function renderRecords() {
  $('#last-death-btn').classList.toggle('hidden', !S.lastDeath);
  $('#trophy-btn').textContent = `トロフィー ${TROPHIES.filter(t => hasTrophy(t.id)).length}/${TROPHIES.length}`;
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
  ['gold', '稼いだゴールド'], ['items', '拾った装備'], ['kills', '倒した敵'], ['area', '今いるエリア'], ['pet', 'ペットとの距離'],
  ['pile_taken', '遺失物を拾った'], ['revived', '不死鳥の羽が発動した'], ['always', '無条件'],
];
const TARGET_KINDS = [['enemy', '敵'], ['item', 'アイテム'], ['any', '敵かアイテム']];
const ACT_TYPES = [
  ['go', '進む'], ['attack', 'ターゲットを攻撃'], ['roam', '周辺を散策する'], ['wait', '待つ'], ['tool', '道具を使用'], ['pat', 'パターンを開始'],
];
// 「進む」の行き先。方角を選んだ時は、さらに方角（と「〜の果て」）を選ぶ
const GO_TARGETS = [['dir', '方角'], ['castle', '城'], ['pile', '遺失物'], ['move', 'ターゲット']];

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
    box.appendChild(plainSelect(num.values.map(v => [String(v), num.fmt ? num.fmt(v) : `${v}${num.unit}`]), String(p.v), v => set({ v })));
    box.appendChild(plainSelect([['le', num.within ? '以内' : '以下'], ['ge', '以上']], p.op, op => set({ op })));
  }
  if (p.type === 'inrange' || p.type === 'see') box.appendChild(plainSelect(TARGET_KINDS, p.what, what => set({ what })));
  return box;
}

// 城・遺失物・ターゲット・方角・果てへ向かう行動は、どれも「進む」＋行き先として編集する
function parseAct(key) {
  if (key === 'castle' || key === 'pile' || key === 'move') return { type: 'go', arg: key };
  if (key.startsWith('dir_') || key.startsWith('end_')) return { type: 'go', arg: 'dir', dir: key };
  const m = key.match(/^(tool|pat)_(.+)$/);
  return m ? { type: m[1], arg: m[2] } : { type: key };
}

// 方角の選択肢。「〜の果て」は探索の最深がLv10になってから出す（既に選んでいる行はそのまま表示する）
function dirEntries(cur) {
  const list = MOVE_DIRS.map(i => [`dir_${i}`, DIRS[i]]);
  if (endsUnlocked() || (cur && cur.startsWith('end_'))) for (const k of END_KEYS) list.push([`end_${k}`, END_DIRS[k].name]);
  return list;
}

function actArgEntries(type) {
  if (type === 'go') return GO_TARGETS;
  if (type === 'tool') return TOOL_SLOT_BASES.map((b, i) => [String(i), `${i + 1}：${TOOL_DEFS[b].name}`]);
  if (type === 'pat') return PATTERN_KEYS.map(k => [k, patternName(k)]);
  return null;
}

function actEditor(rule, pat) {
  const p = parseAct(rule.act);
  const box = el('div', 'rule-part');
  box.appendChild(plainSelect(ACT_TYPES, p.type, type => {
    if (type === 'go') rule.act = 'castle';
    else {
      const args = actArgEntries(type);
      const arg = type === 'pat' ? PATTERN_KEYS.find(k => k !== pat) : args && args[0][0];
      rule.act = args ? `${type}_${arg}` : type;
    }
    commitRules();
  }));
  if (p.type === 'go') {
    box.appendChild(plainSelect(GO_TARGETS, p.arg, arg => { rule.act = arg === 'dir' ? 'dir_0' : arg; commitRules(); }));
    if (p.arg === 'dir') box.appendChild(plainSelect(dirEntries(p.dir), p.dir, dir => { rule.act = dir; commitRules(); }));
    return box;
  }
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
  gainTrophy('rules');
  saveGame();
  renderRules();
}

let editPattern = 'A';

const PATTERN_HINTS = {
  A: '出撃するとパターンAから行動を始めます。「パターン○の行動を開始する」を実行すると、別のパターンに切り替わり、さらに別のパターンへ切り替えるまでそのパターンのタスクを続けます。',
  B: 'パターンAなどから「パターンBの行動を開始する」で切り替わります。初期設定では、パターンAで今いるエリアがLv3以上になると切り替わり、そのエリアの周辺を散策します。',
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
  const pat = editPattern;
  gameConfirm(`${patternName(pat)}の行動タスクを初期設定に戻しますか？`, () => {
    S.patterns[pat] = defaultRules(pat);
    commitRules();
  }, { okLabel: '初期設定に戻す' });
}

function renderRules() {
  renderPatternTabs();
  const box = $('#rules');
  box.innerHTML = '';
  const pat = editPattern;
  const list = S.patterns[pat];
  if (!list.length) box.appendChild(el('div', 'muted', 'タスクがありません。「＋ タスクを追加」で追加してください。'));
  list.forEach((r, i) => {
    const issue = ruleIssue(r, S.equip, pat);
    const row = el('div', 'rule' + (r.off ? ' off' : issue ? ' invalid' : ''));
    const main = el('div', 'rule-main');
    main.appendChild(el('span', 'num', String(i + 1)));
    main.appendChild(condEditor(r));
    main.appendChild(el('span', 'arrow', '→'));
    main.appendChild(actEditor(r, pat));
    const btns = el('div', 'rule-btns');
    // 一時的に使わないタスクは、消さずに無効化しておける
    const tg = smallBtn(r.off ? 'OFF' : 'ON', r.off ? '無効化中：押すと有効に戻します' : '有効：押すと一時的に無効化します', () => {
      if (r.off) delete r.off; else r.off = true;
      commitRules();
    });
    tg.classList.add('toggle-btn', r.off ? 'is-off' : 'is-on');
    btns.appendChild(tg);
    if (issue && !r.off) {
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
    const from = editPattern;
    gameConfirm(`${patternName(from)}の内容で、${patternName(to)}を上書きしますか？`, () => {
      S.patterns[to] = S.patterns[from].map(r => Object.assign({}, r));
      editPattern = to;
      commitRules();
    }, { okLabel: '上書きする', onCancel: () => { s.value = ''; } });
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
  return `<div class="egos">${egos.map(e => `<span class="ego" title="${escapeHtml(egoDesc(e, it.tier))}">${escapeHtml(EGO_DEFS[e].name)}</span>`).join('')}</div>`;
}

// 詳細を開いた時のエゴの説明（効果量は装備のティアで決まる）
function egoDetailHtml(it) {
  const egos = itemEgos(it);
  if (!egos.length) return '';
  return `<div class="traits">${egos.map(e => {
    const d = EGO_DEFS[e];
    const title = d.val ? `装備名が強いほど効果が上がります：${tierName(1)}で${egoDesc(e, 1)}／${tierName(10)}で${egoDesc(e, 10)}／${tierName(11)}で${egoDesc(e, 11)}` : '';
    return `<span class="trait ego-detail" title="${escapeHtml(title)}">【${escapeHtml(d.name)}】${escapeHtml(egoDesc(e, it.tier))}</span>`;
  }).join('')}</div>`;
}

function traitHtml(it) {
  const traits = itemTraits(it);
  if (!traits.length) return '';
  return `<div class="traits">${traits.map(t => {
    const d = TRAIT_DEFS[t];
    let desc = d.desc(traitVal(t, it.tier));
    if (t === 'tame' && it.tier >= BOSS_TAME_TIER) desc += `。ボスも${round1(BOSS_TAME_CHANCE * 100)}%の確率で仲間にできる`;
    const title = `${desc}（装備名が強いほど効果が上がります：${tierName(1)}で${d.desc(traitVal(t, 1))}／${tierName(10)}で${d.desc(traitVal(t, 10))}）`;
    return `<span class="trait${d.bad ? ' bad' : ''}" title="${escapeHtml(title)}">${escapeHtml(d.name)}：${escapeHtml(desc)}</span>`;
  }).join('')}</div>`;
}

function growHtml(it) {
  const marks = growMarks(it);
  if (!marks.length) return '';
  return `<div class="grows" title="合成元にした時の伸びやすさ（◎とても伸びる ○伸びる △伸びにくい ✕とても伸びにくい）">合成：${
    marks.map(m => `<span class="${m.good ? 'up' : 'down'}">${m.label}${m.mark}</span>`).join(' ')}</div>`;
}

function keyedHtml(it) {
  return it.keyed ? `<div class="keyed">${escapeHtml(KEYED_DESC[it.kind])}</div>` : '';
}

// 特性の名前だけを並べた短い表示（詳細を閉じている時用）
function traitBriefHtml(it) {
  const traits = itemTraits(it);
  if (!traits.length) return '';
  return `<div class="traits brief">${traits.map(t => `<span class="trait${TRAIT_DEFS[t].bad ? ' bad' : ''}">${escapeHtml(TRAIT_DEFS[t].name)}</span>`).join('')}</div>`;
}

// 特性の説明と合成の伸びやすさは長くなるので、「詳細」ボタンで開いた時だけ表示する
const detailOpen = new Set(); // 詳細を開いているアイテムの uid（描き直しても開いたままにする）

function itemBodyHtml(it) {
  const detail = keyedHtml(it) + traitHtml(it) + egoDetailHtml(it) + growHtml(it);
  const open = detail && detailOpen.has(it.uid);
  const btn = detail ? `<button class="detail-btn" data-uid="${it.uid}">${open ? '閉じる' : '詳細'}</button>` : '';
  return `<div class="item-body${open ? ' open' : ''}"><div class="name">${itemNameHtml(it)}${btn}</div>` +
    `<div class="sub">${escapeHtml(itemStatText(it))}</div>${traitBriefHtml(it)}${egoHtml(it)}` +
    (detail ? `<div class="item-detail">${detail}</div>` : '') + '</div>';
}

// 一括売却モードの行クリックより先に受け取るため、捕捉フェーズで処理する
document.addEventListener('click', e => {
  const b = e.target.closest('.detail-btn');
  if (!b) return;
  e.stopPropagation();
  const uid = +b.dataset.uid;
  const body = b.closest('.item-body');
  const open = !body.classList.contains('open');
  if (open) detailOpen.add(uid); else detailOpen.delete(uid);
  body.classList.toggle('open', open);
  b.textContent = open ? '閉じる' : '詳細';
}, true);

function lockBtn(it) {
  const b = el('button', 'sub-btn lock-btn' + (it.locked ? ' on' : ''), it.locked ? 'ロック中' : 'ロック');
  b.title = 'ロックすると売却・合成の素材にできなくなります';
  b.onclick = () => { it.locked = !it.locked; commitItems(); };
  return b;
}

function commitItems() {
  saveGame();
  renderGoal();
  renderInvWarn();
  renderRecords();
  renderEquip();
  renderSynth();
  renderInventory();
  renderMarket();
  renderRules();
  renderFilter();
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
  const spdPct = Math.round(st.speed / BASE_SPEED * 10000) / 100;
  $('#stats').innerHTML = [
    ['最大HP', st.maxHp], ['防御力', round1(st.def)], ['移動速度', spdPct + '%'],
    ['攻撃力', round1(st.atk)], ['攻撃範囲', round1(S.equip.weapon ? S.equip.weapon.range : st.range)], ['攻撃速度', st.aspd + '回/秒'], ['視界', round1(st.view)],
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
    // 道具欄の道具は外せない（帰還すると所持品の分が自動で入る）
    box.appendChild(slotRow(`道具${i + 1}`, t, `${TOOL_DEFS[TOOL_SLOT_BASES[i]].name}：なし（帰還すると、持っている分が自動で入ります）`, null));
  });

  const pile = $('#pile-info');
  if (S.piles.length) {
    const row = l => {
      const dx = wdelta(CASTLE_X, l.x), dy = wdelta(CASTLE_Y, l.y);
      const steps = Math.round(Math.hypot(dx, dy) / TILE);
      const info = infoAt(l.x, l.y);
      return `<b>遺失物あり</b>：城から${dirName(dx, dy)}へ約${steps}歩（Lv${info.lv} ${BIOMES[info.biome].name}）<br>`
        + `<small>${l.items.map(itemNameHtml).join('、')}</small>`;
    };
    pile.className = 'pile';
    pile.innerHTML = `<img src="${iconUrl('bag')}" alt=""><div>${S.piles.map(row).join('<br>')}</div>`;
  } else {
    pile.className = 'hidden';
    pile.innerHTML = '';
  }
  renderPet();
  renderRanch();
}

// ---------- ペット・牧舎 ----------
function petCard(pet, label, note) {
  const row = el('div', 'slot pet-row');
  row.appendChild(el('span', 'slot-label', label));
  const ic = el('div', 'icon-box');
  ic.innerHTML = `<img src="${spriteUrl(petSprites(pet).r[0])}" alt="">`;
  if (pet.evolved) ic.classList.add('evolved');
  row.appendChild(ic);
  const body = el('div', 'slot-body');
  const abs = petAbilities(pet);
  body.innerHTML = `<div class="name pet-line">${pet.evolved ? `<span class="evo-mark">${'★'.repeat(petEvoStage(pet))}</span>` : ''}${escapeHtml(pet.name)} <small class="muted">（${pet.evolved ? `${escapeHtml(ENEMY_DEFS[pet.idx].name)}から進化・` : ''}トドメ ${pet.kills}体）</small></div>` +
    `<div class="sub">${escapeHtml(petStatText(pet))}</div>` +
    abs.map(k => `<div class="sub ability-line">【${escapeHtml(PET_ABILITIES[k].name)}】${escapeHtml(PET_ABILITIES[k].desc)}</div>`).join('') +
    evolveProgressHtml(pet) +
    (note ? `<div class="sub muted">${escapeHtml(note)}</div>` : '');
  row.appendChild(body);
  const btns = el('div', 'inv-btns wrap');
  if (canEvolve(pet)) btns.appendChild(evolveBtn(pet));
  row.appendChild(btns);
  return { row, btns };
}

// 進化までの育ち具合（進化できないペット・進化済みは出さない）
function evolveProgressHtml(pet) {
  const ev = nextEvo(pet);
  if (!ev) return '';
  const need = evolveNeedHp(pet), now = Math.round(pet.hp);
  return canEvolve(pet)
    ? `<div class="sub evo-ready">進化できます！ →「${escapeHtml(ev.name)}」（${escapeHtml(PET_ABILITIES[ev.ability].name)}）</div>`
    : `<div class="sub muted">${pet.evolved ? 'さらに' : ''}進化まで：HP ${now} / ${need}（仲間にした時のHPの${evolveNeedMul(pet)}倍）</div>`;
}

function evolveBtn(pet) {
  const ev = nextEvo(pet), a = PET_ABILITIES[ev.ability];
  const b = el('button', 'sub-btn primary', '進化する');
  b.onclick = () => gameConfirm(`${pet.name}を「${ev.name}」に進化させますか？ 特殊能力「${a.name}」（${a.desc}）が付きます。能力値はそのままで、元には戻せません。`, () => {
    if (!canEvolve(pet)) return;
    const from = pet.name;
    evolvePet(pet);
    playSfx('revive');
    showToast(`${from}が「${pet.name}」に進化しました！`, 'good', 4500);
    commitItems();
  }, { okLabel: '進化する' });
  return b;
}

function petLockBtn(pet) {
  const b = el('button', 'sub-btn lock-btn' + (pet.locked ? ' on' : ''), pet.locked ? 'ロック中' : 'ロック');
  b.title = 'ロックすると逃がせなくなります';
  b.onclick = () => { pet.locked = !pet.locked; commitItems(); };
  return b;
}

function releaseBtn(pet, onRelease) {
  const b = el('button', 'sub-btn danger', '逃がす');
  b.disabled = !!pet.locked;
  if (pet.locked) b.title = 'ロック中のため逃がせません';
  b.onclick = () => gameConfirm(`ペットの${pet.name}を逃がしますか？ 元には戻せません。`, () => {
    onRelease();
    commitItems();
  }, { okLabel: '逃がす', danger: true });
  return b;
}

// 連れ歩き枠：petSlots() 個の枠を並べる（各地のボスを初めて倒すと1つずつ増える）
function renderPet() {
  const box = $('#pet-info');
  const slots = petSlots();
  if (!S.pets.length && !S.ranchUnlocked) { box.className = 'hidden'; box.innerHTML = ''; return; }
  box.className = '';
  box.innerHTML = '';
  if (S.pets.length) box.appendChild(arenaEntry());
  if (slots > 1) box.appendChild(el('p', 'hint', `連れ歩けるペット：${S.pets.length} / ${slots}匹（条件「ペットとの距離」や、ペットをターゲットにした行動は、一番近いペットが対象になります）`));
  for (let i = 0; i < Math.max(slots, S.pets.length); i++) {
    const label = slots > 1 ? `ペット${i + 1}` : 'ペット';
    const pet = S.pets[i];
    if (!pet) {
      box.appendChild(slotRow(label, null, S.ranch && S.ranch.pets.length ? '空き（牧舎から連れていくペットを選べます）' : '空き', null));
      continue;
    }
    const { row, btns } = petCard(pet, label, i === 0 ? '出撃すると後ろをついてきて近くの敵と戦います。倒れても城に戻るだけです' : null);
    if (S.ranch) {
      const b = el('button', 'sub-btn', '牧舎へ');
      b.disabled = !ranchHasRoom();
      b.title = b.disabled ? '牧舎に空きがありません' : '牧舎に預けます';
      b.onclick = () => { S.ranch.pets.push(pet); S.pets.splice(S.pets.indexOf(pet), 1); commitItems(); };
      btns.appendChild(b);
    }
    btns.appendChild(petLockBtn(pet));
    btns.appendChild(releaseBtn(pet, () => { S.pets.splice(S.pets.indexOf(pet), 1); }));
    box.appendChild(row);
  }
}

// ペットアリーナの入口（連れ歩いているペットが1匹以上いる時だけ）
function arenaEntry() {
  const wrap = el('div', 'arena-entry');
  const b = el('button', 'primary', 'ペットアリーナで戦わせる');
  b.title = '連れ歩いているペットだけで、だんだん強くなる敵の波と戦います。勇者は観戦するだけで、負けても失うものはありません';
  b.onclick = startArena;
  wrap.appendChild(b);
  wrap.appendChild(el('span', 'muted', S.arena.best ? ` 最高記録：ウェーブ${S.arena.best}` : ' ペットだけで敵の波に挑みます'));
  return wrap;
}

function buildRanch() {
  if (S.ranch || S.gold < RANCH_BUILD_COST) return;
  S.gold -= RANCH_BUILD_COST;
  S.ranch = { slots: RANCH_START_SLOTS, pets: [] };
  commitItems();
}

function renderRanch() {
  const panel = $('#ranch-panel'), box = $('#ranch');
  panel.classList.toggle('hidden', !S.ranchUnlocked);
  if (!S.ranchUnlocked) return;
  box.innerHTML = '';
  if (!S.ranch) {
    $('#ranch-count').textContent = '未建設';
    box.appendChild(el('p', 'hint', `牧舎を建てると、連れ歩くペットとは別に${RANCH_START_SLOTS}匹まで預けておけます（枠は後から増やせます）。連れ歩き枠も牧舎もいっぱいだと、新しいペットは仲間になりません。`));
    const b = el('button', 'primary', `牧舎を建てる（${RANCH_BUILD_COST}ゴールド）`);
    b.disabled = S.gold < RANCH_BUILD_COST;
    if (b.disabled) b.title = 'お金が足りません';
    b.onclick = buildRanch;
    box.appendChild(b);
    return;
  }
  const r = S.ranch;
  $('#ranch-count').textContent = `${r.pets.length} / ${r.slots}匹`;
  if (!r.pets.length) box.appendChild(el('p', 'hint', '牧舎は空です。連れ歩き枠にペットがいる間に新しい敵を仲間にすると、ここへ送られます。'));
  r.pets.forEach((pet, i) => {
    const { row, btns } = petCard(pet, `${i + 1}`);
    // 連れ歩き枠に空きがあれば連れていく。いっぱいなら、選んだペットと入れ替える
    const full = S.pets.length >= petSlots();
    let swapIdx = 0;
    if (full && S.pets.length > 1) {
      btns.appendChild(plainSelect(S.pets.map((sp, j) => [String(j), `${j + 1}：${sp.name}`]), '0', v => { swapIdx = +v; }));
    }
    const take = el('button', 'sub-btn', full ? '入れ替える' : '連れていく');
    take.title = full ? (S.pets.length > 1 ? '選んだ連れ歩き中のペットと入れ替えます' : `連れ歩いている${S.pets[0].name}と入れ替えます`) : '連れ歩き枠に入れます';
    take.onclick = () => {
      if (full) { r.pets[i] = S.pets[swapIdx]; S.pets[swapIdx] = pet; }
      else { r.pets.splice(i, 1); S.pets.push(pet); }
      commitItems();
    };
    btns.appendChild(take);
    btns.appendChild(petLockBtn(pet));
    btns.appendChild(releaseBtn(pet, () => { r.pets.splice(r.pets.indexOf(pet), 1); }));
    box.appendChild(row);
  });
  const row = el('div', 'row-buttons');
  const full = r.slots >= RANCH_MAX_SLOTS;
  const cost = ranchSlotCost();
  const add = el('button', '', full ? `枠は最大です（${RANCH_MAX_SLOTS}匹）` : `枠を1つ増やす（${cost}ゴールド）`);
  add.disabled = full || S.gold < cost;
  if (!full && S.gold < cost) add.title = 'お金が足りません';
  add.onclick = () => gameConfirm(`${cost}ゴールドで牧舎の枠を${r.slots + 1}匹分に増やしますか？`, () => {
    S.gold -= cost;
    r.slots++;
    commitItems();
  }, { okLabel: '増やす' });
  row.appendChild(add);
  box.appendChild(row);
}

// ---------- フィルタ ----------
// 装備名の頭の言葉（「の」は外す）
function stripNo(p) { return p.replace(/の$/, ''); }
function tierPrefixText(t) { return tierName(t); }
function renderFilter() {
  const box = $('#filter'), f = S.filter;
  box.innerHTML = '';
  const tiers = [['0', 'しない']];
  // 値は「このティア未満を売る」だが、表示はゲーム中の装備名の頭（粗末な・丈夫な…）で「〜以下を売却」と見せる
  for (let t = 2; t <= TIER_PREFIX.length; t++) tiers.push([String(t), `${tierPrefixText(t - 1)}以下を売却`]);
  tiers.push([String(TIER_PREFIX.length + 1), 'すべて売却']);
  const row = el('div', 'filter-row');
  row.append(el('span', '', '装備の自動売却：'),
    plainSelect(tiers, String(f.minTier), v => { f.minTier = +v; saveGame(); }));
  box.appendChild(row);
  box.appendChild(el('p', 'hint', `選んだ名前以下の武器・防具は、拾った時にその場で売却してお金に換えます（お金は帰還すると持ち帰れます）。強さの順は${TIER_PREFIX.map(stripNo).join('→')}です（武器・防具共通）。売却した装備は条件「拾った装備」に数えません。遺失物は売却しません。道具は「拾った装備」に数えません。`));

  // 自動合成の素材にしない装備
  box.appendChild(el('h3', '', '自動合成'));
  const ego = el('label', 'filter-pet');
  const ecb = document.createElement('input');
  ecb.type = 'checkbox';
  ecb.checked = !!f.keepEgo;
  ecb.onchange = () => { f.keepEgo = ecb.checked; saveGame(); };
  ego.append(ecb, el('span', '', '能力の付いた装備は素材にしない'));
  box.appendChild(ego);
  box.appendChild(el('p', 'hint', 'チェックすると、自動合成で能力の付いた武器・防具を素材に使わず、所持品に残します（毛皮のコート・耐火のマントにもともと付く「防寒」「耐熱」は能力付きに数えません）。手で合成する時は、これまでどおり素材に選べます。'));

  if (!knowsTaming()) return;
  box.appendChild(el('h3', '', '仲間にするペット'));
  const known = ENEMY_DEFS.map((d, i) => i).filter(i => S.defeated[i] && (!ENEMY_DEFS[i].boss || knowsBossTaming())).sort((a, b) => ENEMY_DEFS[a].lv - ENEMY_DEFS[b].lv || a - b);
  if (!known.length) {
    box.appendChild(el('p', 'hint', 'まだ倒した敵がいません。倒したことのある敵がここに表示されます。'));
    return;
  }
  box.appendChild(el('p', 'hint', 'チェックを外した敵は、ムチで倒しても仲間になりません。まだ倒したことのない敵は表示されません。'));
  const list = el('div', 'filter-pets');
  for (const i of known) {
    const label = el('label', 'filter-pet');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = tameAllowed(i);
    cb.onchange = () => {
      f.noTame = f.noTame.filter(x => x !== i);
      if (!cb.checked) f.noTame.push(i);
      saveGame();
    };
    label.append(cb, el('span', '', `${ENEMY_DEFS[i].name}（Lv${ENEMY_DEFS[i].lv}）`));
    list.appendChild(label);
  }
  box.appendChild(list);
}

// 初めてペットを仲間にして城へ戻った時に1回だけ表示する
function showRanchIntro() {
  if (!S.ranchIntro) return;
  S.ranchIntro = false;
  saveGame();
  const text = 'ペットが仲間になりました！\n\n' +
    `連れ歩けるペットは今は${petSlots()}匹までです。\n「牧舎」を建てると、連れ歩くペットとは別にペットを預けておけます。\n\n` +
    '・連れ歩き枠がいっぱいの時に新しい敵を仲間にすると、牧舎へ送られます\n' +
    '・連れ歩き枠も牧舎もいっぱいだと、新しいペットは仲間になりません\n' +
    '・牧舎のペットは、城でいつでも連れ歩くペットと入れ替えられます\n\n' +
    `建設費：${RANCH_BUILD_COST}ゴールド（最初は${RANCH_START_SLOTS}匹分。枠はお金で増やせます）`;
  if (S.gold >= RANCH_BUILD_COST) {
    gameConfirm(text, buildRanch, { okLabel: '牧舎を建てる', cancelLabel: 'あとで' });
  } else {
    gameConfirm(`${text}\n\n所持金が足りないため、お金が貯まったら「牧舎」の欄から建てられます。`, null, { alert: true });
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

// 素材を上から順に1つずつ合成した結果と、合計の費用（合成するたびに費用が上がる）
function synthChain(base, mats) {
  let r = base, cost = 0;
  for (const mat of mats) {
    cost += synthCost(r);
    r = synthResult(r, mat);
  }
  return { r, cost };
}

function synthPreviewHtml(base, r) {
  const row = (label, a, b, suffix = '', digits = 1) => {
    const k = Math.pow(10, digits), rd = v => Math.round(v * k) / k;
    const diff = rd(b - a);
    return `<div>${label} ${rd(a)}${suffix} → <b>${rd(b)}${suffix}</b>${diff ? ` <span class="up">(+${diff})</span>` : ''}</div>`;
  };
  if (base.kind === 'weapon') {
    return row('攻撃', base.atk, r.atk) + row('範囲', base.range, r.range, '', 2) + row('速度', base.speed, r.speed, '回/秒', 2);
  }
  return row('HP+', base.hp, r.hp) + row('防御', base.def, r.def) + row('移動', (base.spd - 1) * 100, (r.spd - 1) * 100, '%', 2);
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
  bs.onchange = () => { synthBaseUid = bs.value ? +bs.value : null; synthMatSel.clear(); renderSynth(); };

  box.appendChild(el('label', 'synth-label', '合成元'));
  box.appendChild(bs);

  const cands2 = base ? S.inv.filter(it => it.kind === base.kind && it !== base) : [];
  const usable = cands2.filter(it => !it.locked);
  for (const uid of [...synthMatSel]) if (!usable.some(it => it.uid === uid)) synthMatSel.delete(uid);
  const mats = usable.filter(it => synthMatSel.has(it.uid));
  if (base && cands2.length) {
    const head = el('div', 'synth-mat-head');
    head.appendChild(el('label', 'synth-label', `素材（なくなります） ${mats.length}個選択中`));
    const all = el('button', 'sub-btn', 'すべて選択');
    all.title = 'ロック中の装備は選択されません';
    all.disabled = mats.length === usable.length;
    all.onclick = () => { for (const it of usable) synthMatSel.add(it.uid); renderSynth(); };
    const none = el('button', 'sub-btn', '選択解除');
    none.disabled = !mats.length;
    none.onclick = () => { synthMatSel.clear(); renderSynth(); };
    head.append(all, none);
    box.appendChild(head);
    const list = el('div', 'synth-mats');
    for (const it of cands2) {
      const row = el('label', 'synth-mat' + (it.locked ? ' locked' : ''));
      const cb = el('input');
      cb.type = 'checkbox';
      cb.checked = synthMatSel.has(it.uid);
      cb.disabled = !!it.locked;
      cb.onchange = () => { if (cb.checked) synthMatSel.add(it.uid); else synthMatSel.delete(it.uid); renderSynth(); };
      const stat = it.kind === 'weapon' ? `攻撃${round1(it.atk)}` : `HP+${round1(it.hp)} 防御${round1(it.def)}`;
      row.append(cb, el('span', `t${it.tier}`, itemDisplayName(it)), el('span', 'muted', it.locked ? 'ロック中' : stat));
      list.appendChild(row);
    }
    box.appendChild(list);
  }

  if (base) box.appendChild(keySynthBox(base));

  const prev = el('div', 'synth-preview');
  if (base && mats.length) {
    const { r, cost } = synthChain(base, mats);
    prev.innerHTML = `<div class="muted">${escapeHtml(itemDisplayName(base))} → ${escapeHtml(itemDisplayName(Object.assign({}, base, { synth: r.synth })))}</div>` +
      synthPreviewHtml(base, r) +
      (mats.some(m => itemEgos(m).length) ? '<div class="muted">※素材の特殊能力は引き継がれません</div>' : '');
    const b = el('button', 'primary synth-btn', mats.length > 1 ? `${mats.length}個まとめて合成する（${cost}ゴールド）` : `合成する（${cost}ゴールド）`);
    b.disabled = S.gold < cost;
    if (S.gold < cost) b.title = 'お金が足りません';
    b.onclick = () => doSynth(base, mats, cost);
    prev.appendChild(b);
  } else if (base && cands2.length) {
    prev.innerHTML = '<div class="muted">素材にする装備にチェックを入れてください。複数選ぶとまとめて合成します。</div>';
  } else if (base) {
    prev.innerHTML = '<div class="muted">素材にできる同じ種類の装備が所持品にありません。</div>';
  } else {
    prev.innerHTML = `<div class="muted">攻撃・HP・防御は素材の10%が加算されます。攻撃速度は合成元の基本値の2%ずつ伸びます。射程は弓・杖などの射程が長い武器がよく伸びます（他の武器も、${tierName(5)}以上の弓・杖を素材にした時だけわずかに伸びます）。移動速度はどの防具も伸びますが、合成で上げた分が増えるほど伸びが小さくなります。合成元の装備名が強いほど伸びが大きくなります（${tierName(1)}で等倍、${tierName(10)}で1.9倍。強さの順は${TIER_PREFIX.slice(0, 10).map(stripNo).join('→')}）。装備の種類ごとに伸びやすい能力（◎○）と伸びにくい能力（△✕）があり、各装備の「合成：」欄に表示されます。武器は武器、防具は防具どうしのみ合成できます。</div>`;
  }
  box.appendChild(prev);
}

// キーアイテムの合成：合成元に印（破魔／守護）を付ける。能力値と合成回数は変わらない
function keySynthBox(base) {
  const box = el('div', 'key-synth');
  const def = TOOL_DEFS[keyFor(base.kind)];
  if (base.keyed) {
    box.innerHTML = `<div class="keyed">${escapeHtml(def.name)}を合成済み（${escapeHtml(KEYED_DESC[base.kind])}）</div>`;
    // 不浄の宝玉を持っていれば、破魔・守護を外せる
    const purge = S.inv.find(it => it.kind === 'tool' && it.base === 'purge');
    if (!purge) return box;
    const pd = TOOL_DEFS.purge, mark = KEYED_DESC[base.kind].split('：')[0];
    box.insertAdjacentHTML('beforeend', `<div class="muted">${escapeHtml(pd.name)}×${purge.count}を持っています。合成すると「${escapeHtml(mark)}」が外れます（能力値は変わらず、ロックはそのままです）。</div>`);
    const pb = el('button', 'sub-btn synth-btn', `${pd.name}で「${mark}」を外す（${KEY_SYNTH_COST}ゴールド）`);
    pb.disabled = S.gold < KEY_SYNTH_COST || purge.locked;
    if (S.gold < KEY_SYNTH_COST) pb.title = 'お金が足りません';
    else if (purge.locked) pb.title = `${pd.name}がロック中です`;
    pb.onclick = () => gameConfirm(`${pd.name}を1個使い、${KEY_SYNTH_COST}ゴールドで${itemDisplayName(base)}の「${mark}」を外しますか？`, () => {
      if (S.gold < KEY_SYNTH_COST || purge.locked || S.inv.indexOf(purge) < 0 || !base.keyed) return;
      takeFromList(S.inv, purge, 1);
      S.gold -= KEY_SYNTH_COST;
      base.keyed = false;
      showToast(`${itemDisplayName(base)}の「${mark}」を外しました`, 'good');
      commitItems();
    }, { okLabel: '外す' });
    box.appendChild(pb);
    return box;
  }
  const key = S.inv.find(it => it.base === keyFor(base.kind));
  if (!key) return box;
  box.innerHTML = `<div class="keyed">キーアイテム：${escapeHtml(def.name)}×${key.count}を持っています</div>` +
    `<div class="muted">合成すると${escapeHtml(KEYED_DESC[base.kind])}ようになります。能力値は変わりません。この装備は合成後に自動でロックされます（素材にすると効果は失われます）。</div>`;
  const b = el('button', 'primary synth-btn', `${def.name}を合成する（${KEY_SYNTH_COST}ゴールド）`);
  b.disabled = S.gold < KEY_SYNTH_COST || key.locked;
  if (S.gold < KEY_SYNTH_COST) b.title = 'お金が足りません';
  else if (key.locked) b.title = 'キーアイテムがロック中です';
  b.onclick = () => gameConfirm(`${def.name}を1個使い、${KEY_SYNTH_COST}ゴールドで${itemDisplayName(base)}に合成しますか？`, () => {
    if (S.gold < KEY_SYNTH_COST || key.locked || S.inv.indexOf(key) < 0) return;
    takeFromList(S.inv, key, 1);
    S.gold -= KEY_SYNTH_COST;
    base.keyed = true;
    base.locked = true;
    commitItems();
  }, { okLabel: '合成する' });
  box.appendChild(b);
  return box;
}

function doSynth(base, mats, cost) {
  if (S.gold < cost || mats.some(m => m.locked)) return;
  const run = () => {
    Object.assign(base, synthChain(base, mats).r);
    S.gold -= cost;
    for (const m of mats) S.inv.splice(S.inv.indexOf(m), 1);
    synthMatSel.clear();
    playSfx('synth');
    gainTrophy('synth');
    commitItems();
  };
  if (mats.length > 1) {
    gameConfirm(`${mats.length}個の装備を素材にして、合計${cost}ゴールドで${itemDisplayName(base)}をまとめて合成しますか？`, run, { okLabel: '合成する' });
  } else run();
}

// ---------- 所持品 ----------
const KIND_ORDER = { weapon: 0, armor: 1, tool: 2 };

function diffHtml(it) {
  const parts = [];
  const add = (label, v, digits = 1) => {
    const k = Math.pow(10, digits), n = Math.round(v * k) / k;
    if (!n) return;
    parts.push(`<span class="${n > 0 ? 'up' : 'down'}">${label}${n > 0 ? '+' : ''}${n}</span>`);
  };
  if (it.kind === 'weapon') {
    const cur = S.equip.weapon || FIST;
    add('攻撃', it.atk - cur.atk); add('範囲', it.range - cur.range); add('速度', it.speed - cur.speed);
  } else if (it.kind === 'armor') {
    const cur = S.equip.armor || { hp: 0, def: 0, spd: 1 };
    add('HP', it.hp - cur.hp); add('防御', it.def - cur.def); add('移動%', (it.spd - cur.spd) * 100, 2);
  }
  return parts.length ? `<div class="diff">装備中と比較：${parts.join(' ')}</div>` : '';
}

function equipItem(it, toolSlot, n) {
  if (S.inv.indexOf(it) < 0 || isKeyItem(it)) return;
  if (it.kind === 'weapon' || it.kind === 'armor') {
    S.inv.splice(S.inv.indexOf(it), 1);
    const cur = S.equip[it.kind];
    if (cur) addToInventory(cur);
    S.equip[it.kind] = it;
  } else {
    toolSlot = toolSlotFor(it.base); // 道具は種類ごとに入る欄が決まっている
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

// list：売るアイテムが入っている一覧（所持品か倉庫）
function sellItem(it, n, list = S.inv) {
  if (it.locked) return;
  if (it.kind === 'tool') {
    const total = sellPrice(it) * n;
    const sell = () => {
      if (list.indexOf(it) < 0 || it.locked) return;
      takeFromList(list, it, Math.min(n, it.count));
      S.gold += total;
      playSfx('coin');
      commitItems();
    };
    if (n > 1) gameConfirm(`${it.name}を${n}個、${total}ゴールドで売却しますか？`, sell, { okLabel: '売却する' });
    else sell();
  } else {
    const price = sellPrice(it);
    gameConfirm(`${itemDisplayName(it)}を${price}ゴールドで売却しますか？`, () => {
      if (list.indexOf(it) < 0 || it.locked) return;
      list.splice(list.indexOf(it), 1);
      if (synthBaseUid === it.uid) synthBaseUid = null;
      S.gold += price;
      playSfx('coin');
      commitItems();
    }, { okLabel: '売却する' });
  }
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


// ---------- まとめて売却 ----------
// まとめて売却：所持品と倉庫のそれぞれで、選んだアイテムを一度に売る
const BULK = {
  inv: { on: false, sel: new Map(), list: () => S.inv, filter: () => invFilter, bar: '#bulk-bar', render: () => renderInventory() },
  storage: { on: false, sel: new Map(), list: () => S.storage, filter: () => storageFilter, bar: '#storage-bulk-bar', render: () => renderStorage() },
}; // sel：uid → 売却する個数

// 一覧から無くなったアイテムの選択を外し、一覧が空ならまとめて売却を終える
function syncBulk(b) {
  const list = b.list();
  for (const uid of [...b.sel.keys()]) if (!list.some(it => it.uid === uid)) b.sel.delete(uid);
  if (!list.length) b.on = false;
}

function bulkItems(b) {
  return b.list().filter(it => b.sel.has(it.uid) && !it.locked);
}

function bulkTotal(b) {
  return bulkItems(b).reduce((sum, it) => sum + sellPrice(it) * Math.min(b.sel.get(it.uid), it.count || 1), 0);
}

function renderBulkBar(b) {
  const bar = $(b.bar);
  bar.innerHTML = '';
  bar.classList.toggle('on', b.on);
  if (!b.list().length && !b.on) return;
  if (b.on) {
    const items = bulkItems(b);
    bar.appendChild(el('span', 'bulk-sum', `${items.length}件選択中 ／ 合計 `));
    bar.lastChild.appendChild(el('b', 'gold', `${bulkTotal(b)}ゴールド`));
    const all = el('button', 'sub-btn', '表示中をすべて選択');
    all.title = 'ロック中のアイテムは選択されません';
    all.onclick = () => {
      for (const it of sortItems(b.list(), b.filter())) if (!it.locked) b.sel.set(it.uid, it.count || 1);
      b.render();
    };
    const none = el('button', 'sub-btn', '選択解除');
    none.disabled = !items.length;
    none.onclick = () => { b.sel.clear(); b.render(); };
    const sell = el('button', 'sub-btn sell', '選択したアイテムを売却');
    sell.disabled = !items.length;
    sell.onclick = () => sellSelected(b);
    bar.append(all, none, sell);
  }
  const tg = el('button', 'sub-btn' + (b.on ? ' on' : ''), b.on ? 'まとめて売却を終える' : 'まとめて売却');
  if (!b.on) tg.style.marginLeft = 'auto';
  tg.onclick = () => { b.on = !b.on; b.sel.clear(); b.render(); };
  bar.appendChild(tg);
}

function sellSelected(b) {
  const items = bulkItems(b);
  if (!items.length) return;
  const total = bulkTotal(b);
  const names = items.map(it => it.kind === 'tool' ? `${it.name}×${Math.min(b.sel.get(it.uid), it.count)}` : itemDisplayName(it));
  const shown = names.slice(0, 8).join('、') + (names.length > 8 ? ` ほか${names.length - 8}件` : '');
  gameConfirm(`${items.length}件のアイテムを、合計${total}ゴールドで売却しますか？\n\n${shown}`, () => {
    const list = b.list();
    for (const it of bulkItems(b)) {
      const n = Math.min(b.sel.get(it.uid), it.count || 1);
      S.gold += sellPrice(it) * n;
      if (it.kind === 'tool') takeFromList(list, it, n);
      else list.splice(list.indexOf(it), 1);
      if (synthBaseUid === it.uid) synthBaseUid = null;
    }
    b.sel.clear();
    playSfx('coin');
    if (!list.some(it => !it.locked)) b.on = false;
    commitItems();
  }, { okLabel: '売却する' });
}

function bulkRow(it, row, b) {
  row.classList.add('bulk');
  const cb = el('input', 'bulk-check');
  cb.type = 'checkbox';
  cb.checked = b.sel.has(it.uid);
  cb.disabled = !!it.locked;
  row.prepend(cb);
  if (it.locked) {
    row.classList.add('locked');
    row.title = 'ロック中のため売却できません';
    return;
  }
  row.classList.toggle('selected', cb.checked);
  const btns = el('div', 'inv-btns wrap');
  if (it.kind === 'tool') {
    const qty = qtyInput(it, () => { if (b.sel.has(it.uid)) { b.sel.set(it.uid, qty.get()); renderBulkBar(b); } });
    if (b.sel.has(it.uid)) qty.el.querySelector('input').value = b.sel.get(it.uid);
    qty.el.onclick = e => e.stopPropagation();
    btns.appendChild(qty.el);
    row._qty = qty;
  }
  btns.appendChild(el('span', 'muted', `${sellPrice(it)}ゴールド${it.kind === 'tool' ? '/個' : ''}`));
  row.appendChild(btns);
  const toggle = () => {
    if (b.sel.has(it.uid)) b.sel.delete(it.uid);
    else b.sel.set(it.uid, row._qty ? row._qty.get() : 1);
    cb.checked = b.sel.has(it.uid);
    row.classList.toggle('selected', cb.checked);
    renderBulkBar(b);
  };
  cb.onclick = e => { e.stopPropagation(); toggle(); };
  row.onclick = toggle;
}

function renderInventory() {
  const box = $('#inventory');
  const top = box.scrollTop;
  box.innerHTML = '';
  document.querySelectorAll('#inv-tabs button').forEach(b => b.classList.toggle('on', b.dataset.f === invFilter));
  syncBulk(BULK.inv);
  $('#inv-count').textContent = `${S.inv.length}種類`;
  renderBulkBar(BULK.inv);
  const list = sortItems(S.inv, invFilter);
  if (!list.length) {
    box.appendChild(el('p', 'muted', '所持品はありません。城の外で拾ったアイテムは、無事に城へ帰還すると持ち帰れます。'));
  }
  for (const it of list) {
    const row = el('div', 'inv-item');
    row.innerHTML = `<div class="icon-box"><img src="${iconUrl(it)}" alt=""></div><div class="slot-body">${itemBodyHtml(it)}${diffHtml(it)}</div>`;
    if (BULK.inv.on) { bulkRow(it, row, BULK.inv); box.appendChild(row); continue; }
    const btns = el('div', 'inv-btns wrap');
    const isTool = it.kind === 'tool';
    const sb = el('button', 'sub-btn sell');
    const sellLabel = () => { sb.textContent = `売却 ${sellPrice(it) * (qty ? qty.get() : 1)}ゴールド`; };
    const qty = isTool ? qtyInput(it, sellLabel) : null;
    const n = () => (qty ? qty.get() : 1);
    if (qty) btns.appendChild(qty.el);
    const isKey = isKeyItem(it);
    if (!isKey) {
      const eb = el('button', 'sub-btn primary', '装備');
      if (isTool) eb.title = `道具${toolSlotFor(it.base) + 1}に入れます`;
      eb.onclick = () => equipItem(it, 0, n());
      btns.appendChild(eb);
    }
    btns.appendChild(lockBtn(it));
    const wb = el('button', 'sub-btn', '倉庫へ');
    wb.title = '倉庫にしまいます（倉庫の中のアイテムは装備・合成に使えません。売却は倉庫からもできます）';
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
  box.scrollTop = top;
  renderStorage();
}

// ---------- 市場 ----------
// 帰還の巻物・不死鳥の羽を買う。買った分はその道具の道具欄へ直接入る（持てる数に上限がある道具は上限まで）
function buyRoom(base) {
  const max = TOOL_DEFS[base].max;
  return max ? Math.max(0, max - ownedToolCount(base)) : Infinity;
}

function buyTool(base, price, n) {
  n = Math.min(n, buyRoom(base), Math.floor(S.gold / price));
  if (n <= 0) return;
  S.gold -= price * n;
  playSfx('coin');
  const slot = toolSlotFor(base);
  const cur = S.equip.tools[slot];
  if (cur && cur.base === base) cur.count += n;
  else {
    if (cur) addToInventory(cur);
    S.equip.tools[slot] = makeTool(base, n);
  }
  showToast(`${TOOL_DEFS[base].name}を${n}個買いました（−${price * n}ゴールド）`, 'good');
  commitItems();
}

function renderMarket() {
  const box = $('#market');
  box.innerHTML = '';
  for (const m of MARKET) {
    const d = TOOL_DEFS[m.base];
    const owned = ownedToolCount(m.base), room = buyRoom(m.base);
    const row = el('div', 'inv-item');
    const limit = d.max ? `（${d.max}個まで／いま${owned}個）` : `（いま${owned}個）`;
    row.innerHTML = `<div class="icon-box"><img src="${iconUrl({ kind: 'tool', base: m.base })}" alt=""></div>` +
      `<div class="slot-body"><div class="item-body"><div class="name">${escapeHtml(d.name)} <small class="muted">${limit}</small></div>` +
      `<div class="sub">${escapeHtml(d.desc)}</div></div></div>`;
    const btns = el('div', 'inv-btns wrap');
    for (const n of d.max ? [1] : [1, 5]) {
      const b = el('button', 'sub-btn primary', `${n}個 ${m.price * n}ゴールド`);
      b.disabled = room < n || S.gold < m.price * n;
      if (room < n) b.title = `${d.name}は${d.max}個までしか持てません`;
      else if (S.gold < m.price * n) b.title = 'お金が足りません';
      b.onclick = () => buyTool(m.base, m.price, n);
      btns.appendChild(b);
    }
    row.appendChild(btns);
    box.appendChild(row);
  }
  box.appendChild(el('p', 'hint', `所持金：${S.gold}ゴールド。買った道具はそのまま道具欄に入ります。`));
}

function renderStorage() {
  const box = $('#storage');
  box.innerHTML = '';
  document.querySelectorAll('#storage-tabs button').forEach(b => b.classList.toggle('on', b.dataset.f === storageFilter));
  syncBulk(BULK.storage);
  $('#storage-count').textContent = `${S.storage.length}種類`;
  renderBulkBar(BULK.storage);
  const list = sortItems(S.storage, storageFilter);
  if (!list.length) {
    box.appendChild(el('p', 'muted', '倉庫は空です。所持品の「倉庫へ」でしまえます。倉庫の中のアイテムも、そのまま売却できます。'));
    return;
  }
  for (const it of list) {
    const row = el('div', 'inv-item');
    row.innerHTML = `<div class="icon-box"><img src="${iconUrl(it)}" alt=""></div><div class="slot-body">${itemBodyHtml(it)}</div>`;
    if (BULK.storage.on) { bulkRow(it, row, BULK.storage); box.appendChild(row); continue; }
    const btns = el('div', 'inv-btns wrap');
    const sb = el('button', 'sub-btn sell');
    const sellLabel = () => { sb.textContent = `売却 ${sellPrice(it) * (qty ? qty.get() : 1)}ゴールド`; };
    const qty = it.kind === 'tool' ? qtyInput(it, sellLabel) : null;
    if (qty) btns.appendChild(qty.el);
    btns.appendChild(lockBtn(it));
    const rb = el('button', 'sub-btn primary', '取り出す');
    rb.onclick = () => retrieveItem(it, qty ? qty.get() : 1);
    btns.appendChild(rb);
    // 倉庫から直接売れる（ロック中は売れない）
    sellLabel();
    sb.disabled = !!it.locked;
    if (it.locked) sb.title = 'ロック中のため売却できません（「ロック中」を押すと解除できます）';
    sb.onclick = () => sellItem(it, qty ? qty.get() : 1, S.storage);
    btns.appendChild(sb);
    row.appendChild(btns);
    box.appendChild(row);
  }
}

// 古い形式の保存データ（位置しか残っていない）で出撃中にページが閉じられていた場合は倒れた扱い
// 続きから再開できる新しい形式の保存データは、ここでは扱わない（main.js の init で再開する）
function handleInterruptedSortie() {
  if (!S.sortie || isResumable(S.sortie)) return;
  const dropped = applyDeath(S.sortie.x, S.sortie.y);
  S.sortie = null;
  S.message = {
    type: 'bad',
    text: '前回の出撃中にページが閉じられたため、倒れた扱いになりました。' + (dropped.length ? '装備は最後にいた場所に落ちています。' : '')
      + (S.stats.sorties === 1 ? castleIntroText() : ''),
  };
  saveGame();
}

// 初回は自動で出撃するので、初めて城に戻ったときに城でできることを紹介する
function castleIntroText() {
  return 'ここは城です。拾った武器・防具を「装備」で身につけ、「行動タスク」で勇者の動き方を決められます。'
    + `道具1の回復薬は、城に戻るたびに${POTION_MAX}個まで補充されます。準備ができたら「城の外へ出撃する」を押しましょう。北は寒冷地帯、南は火山地帯です。`;
}

// ---------- 連続出撃・自動合成 ----------
const AUTO_TOGGLES = [['auto-sortie', 'autoSortie', '連続出撃'], ['auto-synth', 'autoSynth', '自動合成']];

function renderAutoToggles() {
  for (const [id, key, label] of AUTO_TOGGLES) {
    const b = $('#' + id), on = !!S[key];
    b.textContent = `${label}：${on ? 'ON' : 'OFF'}`;
    b.classList.toggle('on', on);
  }
}

function setupAutoToggles() {
  for (const [id, key] of AUTO_TOGGLES) {
    $('#' + id).onclick = e => {
      e.stopPropagation();
      S[key] = !S[key];
      if (key === 'autoSortie' && !S[key]) cancelAutoSortie();
      saveGame();
      renderAutoToggles();
    };
  }
  // 城の中を操作したら、その回の自動出撃は止める（設定を変えている途中で出撃しないように）
  $('#castle .castle-main').addEventListener('pointerdown', () => { if (autoSortieTimer) cancelAutoSortie(); });
}

// 連続出撃：帰還後しばらく城の画面を見せ、出撃ボタンのゲージが溜まりきったら自動で出撃する
// arena が true の時は、ペットアリーナの試合が終わった後で、溜まりきったら次の試合を自動で始める
const AUTO_SORTIE_SEC = 10;
let autoSortieTimer = null;

function startAutoSortieCountdown(arena = false) {
  cancelAutoSortie();
  const btn = $('#sortie');
  btn.classList.add('charging');
  btn.textContent = arena ? 'ペットアリーナの次の試合へ（自動）' : '城の外へ出撃する（自動）';
  let elapsed = 0, last = performance.now();
  const tick = () => {
    const now = performance.now(), dt = (now - last) / 1000;
    last = now;
    if (!S.autoSortie || G) { cancelAutoSortie(); return; }
    if (confirmOpen || !$('#report-modal').classList.contains('hidden')) return; // 確認や原因の表示中は溜めない
    elapsed += dt;
    btn.style.setProperty('--charge', `${Math.min(100, elapsed / AUTO_SORTIE_SEC * 100)}%`);
    if (elapsed >= AUTO_SORTIE_SEC) {
      cancelAutoSortie();
      if (!arena) startSortie();
      else if (canEnterArena()) startArena();
    }
  };
  autoSortieTimer = setInterval(tick, 100);
  tick();
}

function cancelAutoSortie() {
  if (autoSortieTimer) clearInterval(autoSortieTimer);
  autoSortieTimer = null;
  const btn = $('#sortie');
  btn.classList.remove('charging');
  btn.style.removeProperty('--charge');
  btn.textContent = '城の外へ出撃する';
}

// 自動で装備を選ぶ時の強さの目安
function gearPower(it) { return it.kind === 'weapon' ? it.atk * it.speed : it.hp + it.def; }

// 連続出撃がONの時：武器・防具の欄が空なら、所持品の中で一番強いものを自動で装備する（倉庫の装備は使わない）。
// 遺失物から取り戻した装備も選べるように、ロック中のものも対象にする
function autoEquipEmpty() {
  const filled = [];
  for (const kind of ['weapon', 'armor']) {
    if (S.equip[kind]) continue;
    const best = S.inv.filter(it => it.kind === kind).sort((a, b) => gearPower(b) - gearPower(a))[0];
    if (!best) continue;
    S.inv.splice(S.inv.indexOf(best), 1);
    S.equip[kind] = best;
    filled.push(best);
  }
  return filled;
}

// 取り戻した遺失物の中に装備中より強い武器・防具があれば持ち替える。前の装備は所持品に戻す
function reclaimGear(recovered) {
  const changes = [];
  for (const kind of ['weapon', 'armor']) {
    const cur = S.equip[kind];
    if (!cur) continue;
    const best = recovered.filter(it => it.kind === kind && S.inv.includes(it)).sort((a, b) => gearPower(b) - gearPower(a))[0];
    if (!best || gearPower(best) <= gearPower(cur)) continue;
    S.inv.splice(S.inv.indexOf(best), 1);
    S.equip[kind] = best;
    S.inv.push(cur);
    changes.push({ from: cur, to: best });
  }
  return changes;
}

// 連続出撃と自動合成が両方ONの時：拾ってきた中に装備中よりティアの高い武器・防具があれば持ち替える。
// 前の装備はロックして倉庫へしまう（低いティアの装備に合成を重ね続けないように）。keep は今回自動で装備したばかりのもの（持ち替えない）
function autoUpgrade(picked, keep = []) {
  const changes = [];
  for (const kind of ['weapon', 'armor']) {
    const cur = S.equip[kind];
    if (!cur || keep.includes(cur)) continue;
    const power = it => kind === 'weapon' ? it.atk : it.hp + it.def;
    const best = picked
      .filter(it => it.kind === kind && !it.locked && S.inv.includes(it) && it.tier > cur.tier)
      .sort((a, b) => b.tier - a.tier || power(b) - power(a))[0];
    if (!best) continue;
    S.inv.splice(S.inv.indexOf(best), 1);
    S.equip[kind] = best;
    cur.locked = true;
    S.storage.push(cur);
    changes.push({ from: cur, to: best });
  }
  return changes;
}

// 拾ってきた武器・防具を、装備中の同じ種類の装備に1つずつ合成する。お金が尽きたら残りは所持品に残す。
// 一度でも合成した装備と、取り戻した遺失物（recovered）は、育てた装備を失わないように素材にしない
function autoSynth(picked, recovered = []) {
  const res = { done: [], short: 0 };
  for (const kind of ['weapon', 'armor']) {
    const base = S.equip[kind];
    if (!base) continue;
    const mats = picked.filter(it => it.kind === kind && !it.locked && !it.synth && !recovered.includes(it) && S.inv.includes(it)
      && !(S.filter.keepEgo && hasRandomEgo(it)));
    let n = 0;
    for (const m of mats) {
      const cost = synthCost(base);
      if (S.gold < cost) { res.short += mats.length - n; break; }
      Object.assign(base, synthResult(base, m));
      S.gold -= cost;
      S.inv.splice(S.inv.indexOf(m), 1);
      n++;
    }
    if (n) res.done.push({ base, n });
  }
  if (res.done.length) gainTrophy('synth');
  return res;
}

// タップしなくても数秒で自動的に消えるお知らせ
function showToast(text, type = 'info', ms = 3500) {
  const t = el('div', 'toast ' + type, text);
  let box = $('#toasts');
  if (!box) { box = el('div'); box.id = 'toasts'; document.body.appendChild(box); }
  box.appendChild(t);
  setTimeout(() => t.classList.add('hide'), ms);
  setTimeout(() => t.remove(), ms + 400);
}

// ---------- 目標 ----------
// 上から順に、まだ達成していない最初の目標を城に表示する。ヒントで行動タスクなどの使い方へつなげる
const GOALS = [
  { text: '武器を装備しよう', hint: '「所持品」を開き、拾った武器の「装備」を押します。', done: () => !!S.equip.weapon },
  { text: '防具を装備しよう', hint: '「所持品」から防具を装備すると、受けるダメージが減ります。', done: () => !!S.equip.armor },
  {
    text: 'Lv3のエリアまで行こう',
    hint: '城から離れるほど敵が強くなります。「行動タスク」のパターンAにある「拾った装備が5個以上 → 帰城」の個数を増やすか、OFFにすると遠くまで進めます。',
    done: () => S.stats.maxLv >= 3,
  },
  {
    text: '鍛冶屋で装備を合成しよう',
    hint: '「鍛冶屋」で装備中の武器・防具を合成元に選び、拾った装備を素材にします。画面下の「自動合成」をONにすると、帰還した時に自動で合成します。',
    done: () => !!((S.equip.weapon && S.equip.weapon.synth) || (S.equip.armor && S.equip.armor.synth)),
  },
  {
    text: 'Lv5のエリアまで行こう',
    hint: '「行動タスク」の見出し（▶ 開く）を押してパネルを開き、パターンAの「今いるエリアがLv3以上 → パターンBの行動を開始する」をLv5に変えると、Lv5のエリアまで進んでから散策します。パターンA・Bの「HPが30%以下 → 帰城」の割合を上げると、遠くでも安全に帰れます。',
    done: () => S.stats.maxLv >= 5,
  },
  {
    text: 'Lv7のエリアまで行こう',
    hint: 'パターンAの「今いるエリアがLv5以上 → パターンBの行動を開始する」をLv7に変えましょう。合成で武器・防具を強くしておくと安全です。',
    done: () => S.stats.maxLv >= 7,
  },
  { text: 'Lv10のエリアまで行こう', hint: '北は寒冷地帯、南は火山地帯です。「防寒」「耐熱」の付いた防具があると進みやすくなります。', done: () => S.stats.maxLv >= 10 },
  {
    text: '北の果てのボスを倒そう',
    hint: '行動タスクの「進む」→「方角」で「北の果て」を選び、果てにある祭壇を目指しましょう。「防寒」の付いた防具があると安全です。',
    done: () => !!S.bossFirst.cold,
  },
  {
    text: '南の果てのボスを倒そう',
    hint: '行動タスクの「進む」→「方角」で「南の果て」を選び、果てにある祭壇を目指しましょう。「耐熱」の付いた防具があると安全です。',
    done: () => !!S.bossFirst.hot,
  },
  {
    text: '東の果てのボスを倒そう',
    hint: '北と南のボスが落としたキーアイテムを、鍛冶屋で武器と防具に合成してから、「東の果て」（または「西の果て」）を目指しましょう。',
    done: () => !!S.bossFirst.temperate,
  },
];

function renderGoal() {
  const done = GOALS.map(g => g.done());
  // 新しく達成した目標をお知らせする（初めて表示する時は、すでに達成済みのものを知らせない）
  // 達成済みの記録は番号ではなく目標の文で持つ（目標を並べ替えても記録がずれないように）
  if (!Array.isArray(S.goalsDone) || S.goalsDone.some(k => typeof k !== 'string')) {
    S.goalsDone = GOALS.filter((g, i) => done[i]).map(g => g.text);
  }
  // 以前の目標「ボスを倒そう」を達成済みのデータ：すでに倒したボスの目標は、お知らせせずに達成済みにする
  if (S.goalsDone.includes('ボスを倒そう')) {
    S.goalsDone = S.goalsDone.filter(t => t !== 'ボスを倒そう');
    S.goalsDone.push(...GOALS.filter((g, i) => done[i] && !S.goalsDone.includes(g.text)).map(g => g.text));
  }
  const fresh = GOALS.filter((g, i) => done[i] && !S.goalsDone.includes(g.text));
  if (fresh.length) {
    playSfx('trophy');
    S.goalsDone.push(...fresh.map(g => g.text));
    saveGame();
    for (const g of fresh) showToast(`目標達成：${g.text}`, 'good');
  }
  const box = $('#goal');
  const idx = done.indexOf(false);
  if (idx < 0) {
    box.className = 'goal';
    box.innerHTML = '<b>目標</b><span>すべての目標を達成しました！ さらに強い装備を目指しましょう。</span>';
    return;
  }
  box.className = 'goal';
  box.innerHTML = `<b>目標</b><span>${escapeHtml(GOALS[idx].text)}</span><small>${escapeHtml(GOALS[idx].hint)}</small>`;
}
