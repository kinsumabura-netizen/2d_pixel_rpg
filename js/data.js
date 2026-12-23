'use strict';

// ---------- アイテム ----------
// ティア11は魔境の王だけが落とす（普通には出ない）
const TIER_COLORS = ['#b07a45', '#d07a38', '#8d949c', '#c4ccd6', '#eef2f7', '#f2c230', '#5fe0e8', '#b05cf0', '#e04848', '#fff3a0', '#ff5ce1'];
const TIER_DARK = ['#6b4423', '#8a4c1e', '#5c636b', '#8a939e', '#aab4c0', '#b08a18', '#2fa0a8', '#7530b0', '#9a2525', '#d4b840', '#8a1a7a'];
// 装備名の頭の言葉。武器と防具で同じ言葉を使い、名前だけでティアが分かるようにする
const TIER_PREFIX = [T('粗末な'), T('丈夫な'), T('鉄の'), T('鋼の'), T('銀の'), T('黄金の'), T('ミスリルの'), T('魔晶の'), T('竜の'), T('オリハルコンの'), T('魔王の')];
const WEAPON_PREFIX = TIER_PREFIX;
const ARMOR_PREFIX = TIER_PREFIX;
// 画面に出すティアの呼び名（「粗末な」「鋼」「オリハルコン」など。「の」は外す）
function tierName(t) { return T`「${TIER_PREFIX[t - 1].replace(/の$| $/, '')}」`; }
// traits: 武器・防具の種類ごとの特性
// grow: 合成元にした時の能力ごとの伸びやすさ（倍率、省略時は1）
const WEAPON_BASES = {
  dagger: { name: T('短剣'), atk: 0.7, range: 10, speed: 2.2, traits: ['crit'], grow: { atk: 0.7, speed: 1.6 } },
  sword: { name: T('剣'), atk: 1.0, range: 14, speed: 1.4, traits: ['parry'], grow: { atk: 1.2, speed: 1.2 } },
  spear: { name: T('槍'), atk: 1.05, range: 26, speed: 1.0, traits: ['knockback'], grow: { atk: 1.3, speed: 0.7 } },
  axe: { name: T('斧'), atk: 1.6, range: 12, speed: 0.75, traits: ['cleave'], grow: { atk: 1.6, speed: 0.5 } },
  bow: { name: T('弓'), atk: 0.75, range: 80, speed: 0.9, proj: 'arrow', traits: ['closeWeak'], grow: { atk: 0.8, range: 1.2 } },
  staff: { name: T('杖'), atk: 1.1, range: 62, speed: 0.7, proj: 'magic', traits: ['magic', 'closeWeak'], grow: { atk: 1.4, speed: 0.6, range: 0.8 } },
  whip: { name: T('ムチ'), atk: 0.85, range: 22, speed: 1.3, traits: ['tame'], grow: { atk: 0.5, speed: 0.5, range: 0.5 }, rare: 0.15 },
};

// val: 効果量。装備のティア1→10で直線的に [低, 高] へ強くなる。desc はその効果量から説明文を作る
const pctText = v => `${Math.round(v * 100)}%`;
const TRAIT_DEFS = {
  crit: { name: T('会心'), val: [0.2, 0.35], desc: v => T`${pctText(v)}の確率でダメージ2倍` },
  parry: { name: T('受け流し'), val: [0.3, 0.6], desc: v => T`${pctText(v)}の確率で近接攻撃を無効化` },
  knockback: { name: T('ノックバック'), val: [10, 20], desc: v => T`攻撃した敵を${Math.round(v)}押し返す` },
  cleave: { name: T('薙ぎ払い'), val: [0.4, 0.7], desc: v => T`狙った敵の周りの敵にも${pctText(v)}のダメージ` },
  magic: { name: T('魔法'), val: [1, 1.2], desc: v => v > 1.005 ? T`敵の防御を無視し、ダメージ+${pctText(v - 1)}` : T('敵の防御を無視する') },
  tame: { name: T('調教'), val: [0.02, 0.04], desc: v => T`ムチで攻撃した敵が倒れた時、${round1(v * 100)}%の確率でペットにできる（連れ歩き枠か牧舎に空きがある時のみ）` },
  closeWeak: { name: T('近接に弱い'), val: [0.5, 0.62], bad: true, desc: v => T`すぐ近くに敵がいると攻撃速度が${pctText(v)}に落ちる` },
  nimble: { name: T('身軽'), val: [0.4, 0.7], desc: v => T`ねばねば・寒い・熱いによる速度低下を${pctText(v)}軽減` },
  staffFocus: { name: T('杖の心得'), val: [0.6, 1], desc: v => T`杖を装備している時、「近接に弱い」による攻撃速度の低下を軽減（強さ${pctText(v)}。杖の名前（「粗末な」〜「オリハルコン」）による強さとの掛け算で、どちらも「オリハルコン」なら低下なし）` },
  bowFocus: { name: T('弓の心得'), val: [0.6, 1], desc: v => T`弓を装備している時、「近接に弱い」による攻撃速度の低下を軽減（強さ${pctText(v)}。弓の名前（「粗末な」〜「オリハルコン」）による強さとの掛け算で、どちらも「オリハルコン」なら低下なし）` },
  arrowGuard: { name: T('矢よけ'), val: [0.3, 0.5], desc: v => T`遠距離攻撃のダメージ−${pctText(v)}` },
  heavy: { name: T('重装'), val: [0.2, 0.4], desc: v => T`受けるダメージ−${pctText(v)}、ねばねばにならない、毒が半減` },
};

function traitVal(name, tier) {
  const [lo, hi] = TRAIT_DEFS[name].val;
  return lo + (hi - lo) * (clamp(tier || 1, 1, 10) - 1) / 9;
}

// ego: その防具に必ず付く特殊能力
const ARMOR_BASES = {
  cloth: { name: T('布の服'), hp: 0.6, def: 0.4, spd: 1.08, color: '#c9b79c', dark: '#8f7d62', traits: ['nimble'], grow: { hp: 0.7, def: 0.5, spd: 1.4 } },
  robe: { name: T('ローブ'), hp: 0.9, def: 0.5, spd: 1.12, color: '#4a5bd1', dark: '#2e3a8f', traits: ['staffFocus'], grow: { hp: 1.2, def: 0.6, spd: 1.2 } },
  leather: { name: T('革の鎧'), hp: 1.0, def: 0.9, spd: 1.0, color: '#9a6236', dark: '#6b4423', traits: ['bowFocus'], grow: { hp: 1.2, def: 1.2 } },
  chain: { name: T('鎖かたびら'), hp: 1.2, def: 1.2, spd: 0.93, metal: true, traits: ['arrowGuard'], grow: { hp: 0.8, def: 1.4, spd: 0.7 } },
  plate: { name: T('板金鎧'), hp: 1.5, def: 1.7, spd: 0.82, metal: true, traits: ['heavy'], grow: { hp: 0.7, def: 1.7, spd: 0.5 } },
  fur: { name: T('毛皮のコート'), hp: 1.1, def: 0.8, spd: 0.95, color: '#a07850', dark: '#6b4a2b', trim: '#f4efe6', ego: 'coldRes', grow: { hp: 1.5, def: 0.8 } },
  flame: { name: T('耐火のマント'), hp: 0.9, def: 0.9, spd: 1.0, color: '#c83c3c', dark: '#8a2424', trim: '#ffd23f', ego: 'heatRes', robe: true, grow: { hp: 0.8, def: 1.5 } },
};

const GROW_LABELS = { atk: T('攻撃'), speed: T('攻撃速度'), range: T('射程'), hp: 'HP', def: T('防御'), spd: T('移動速度') };

function growOf(it, stat) {
  const b = (it.kind === 'weapon' ? WEAPON_BASES : ARMOR_BASES)[it.base];
  return (b.grow && b.grow[stat]) || 1;
}

// 合成で伸びやすい／伸びにくい能力の一覧。射程・移動速度は元々伸びない種類（synthRangeGain 等が0）なら載せない
function growMarks(it) {
  if (!it || it.kind === 'tool') return [];
  const stats = it.kind === 'weapon' ? ['atk', 'speed', 'range'] : ['hp', 'def', 'spd'];
  const marks = [];
  for (const s of stats) {
    if (s === 'range' && !synthRangeGain(it)) continue;
    if (s === 'spd' && !synthSpdGain(it)) continue;
    const g = growOf(it, s);
    const mark = g >= 1.4 ? '◎' : g >= 1.15 ? '○' : g <= 0.6 ? '✕' : g <= 0.85 ? '△' : '';
    if (mark) marks.push({ label: GROW_LABELS[s], mark, good: g > 1 });
  }
  return marks;
}

const EGO_DEFS = {
  // val: 効果量。装備のティア1→10で直線的に [低, 高] へ強くなり、ティア11（魔王）はさらに1段上。desc はその効果量から説明文を作る
  // val の無いエゴ（防寒・耐熱）は「なる／ならない」だけなので、ティアで変わらない
  vision: { name: T('視界上昇'), val: [20, 60], desc: v => T`視界+${Math.round(v)}`, kind: 'armor', w: 3 },
  coldRes: { name: T('防寒'), desc: () => T('「寒い」「凍傷」にならない'), kind: 'armor', w: 3 },
  heatRes: { name: T('耐熱'), desc: () => T('「熱い」「熱中症」にならない'), kind: 'armor', w: 3 },
  flee: { name: T('逃げ足'), val: [0.15, 0.45], desc: v => T`近くに敵がいると移動速度+${pctText(v)}`, kind: 'armor', w: 3 },
  regen: { name: T('治癒'), val: [0.02, 0.05], desc: v => T`3秒ごとにHPを最大値の${round1(v * 100)}%回復`, kind: 'armor', w: 1 },
  double: { name: T('連撃'), val: [0.1, 0.25], desc: v => T`${pctText(v)}の確率でもう一度攻撃`, kind: 'weapon', w: 3 },
  venom: { name: T('毒の刃'), val: [0.1, 0.3], desc: v => T`攻撃した敵を5秒間毒にする（毎秒、攻撃力の${pctText(v)}のダメージ）`, kind: 'weapon', w: 3 },
  slow: { name: T('鈍足'), val: [0.25, 0.5], desc: v => T`攻撃した敵の移動速度を3秒間${pctText(v)}下げる`, kind: 'weapon', w: 3 },
  giant: { name: T('巨人殺し'), val: [0.15, 0.45], desc: v => T`ボスとLv8以上の敵へのダメージ+${pctText(v)}`, kind: 'weapon', w: 3 },
  freeze: { name: T('凍結'), val: [0.05, 0.15], desc: v => T`${pctText(v)}の確率で、攻撃した敵を1秒間動けなくする（ボスは0.3秒）`, kind: 'weapon', w: 3 },
  burn: { name: T('火傷'), val: [0.15, 0.4], desc: v => T`攻撃した敵の攻撃力を4秒間${pctText(v)}下げる`, kind: 'weapon', w: 3 },
};

// ティアが高いほどエゴが付きやすい（ティア1で11%、ティア10で38%）。2つ目以降はその半分ずつの確率で追加
// 数の上限は設けず、運が良ければその種類のエゴがすべて付く
function egoChance(tier) { return 0.08 + 0.03 * tier; }

// 合成元のティアが高いほど合成の伸びが大きい（ティア1で×1.0、ティア10で×1.9）
function synthTierMul(tier) { return 1 + 0.1 * (tier - 1); }

// 回復薬は道具欄1に固定で、城に戻るたびに POTION_MAX 個まで補充される（拾えない・売れない）
const TOOL_DEFS = {
  potion: { name: T('回復薬'), desc: T('HPを最大値の50%回復し、状態異常をすべて回復'), use: 'potion', amount: 0.5, color: '#e04848', price: 0, fixed: true },
  scroll: { name: T('帰還の巻物'), desc: T('使うと即座に城へ帰還'), minLv: 2, use: 'return', price: 25 },
  // max: 持てる数の上限（道具欄・所持品・倉庫・遺失物・出撃中に拾った分の合計）
  feather: { name: T('不死鳥の羽'), desc: T('【自動発動】HPが0になった時、その場でHP全快で復活（3個まで持てる）'), minLv: 4, use: 'passive', price: 250, max: 3 },
  // キーアイテム：火山・寒冷のボスだけが落とす（拾えるだけで道具欄には入れられない）。鍛冶屋で武器・防具に合成して使う
  keyW: { name: T('紅蓮の竜核'), desc: T('炎竜王が落とす竜の心臓。鍛冶屋で武器に合成すると、魔境の王に本来のダメージを与えられるようになる'), use: 'key', key: 'weapon', minLv: 99, price: 300, color: '#ff6a1f', glow: '#ffd23f' },
  // 不浄の宝玉：魔境の王が落とす。破魔・守護の付いた装備に合成すると、その効果が外れる（key を持たないので破魔・守護にはならない）
  purge: { name: T('不浄の宝玉'), desc: T('魔境の王が落とす宝玉。鍛冶屋で「破魔」「守護」の付いた装備に合成すると、その効果を外せる'), use: 'key', purge: true, minLv: 99, price: 300, color: '#f4f4ff', glow: '#ff9ad5' },
  keyA: { name: T('氷晶の護符'), desc: T('氷の巨人王が落とす護符。鍛冶屋で防具に合成すると、魔境の王の攻撃に耐えられるようになる'), use: 'key', key: 'armor', minLv: 99, price: 300, color: '#4fb4f0', glow: '#ffffff' },
};

// キーアイテムを合成した武器・防具の効果。名前には付けず、装備の「詳細」を開いた時に表示する
const KEY_SYNTH_COST = 500;
const KEY_RES = 1000; // 破魔の無い武器で魔境の王に与えるダメージは 1/KEY_RES（下限1）
// ---------- トロフィー（実績） ----------
// 条件を満たした時に1度だけ獲得する。S.trophies に id → 獲得した日時を記録する
// エリア到達：そのLvのエリアに初めて入った時（id は area_2〜area_10）
const AREA_TROPHY_NAMES = { 2: T('一歩先へ'), 3: T('冒険者'), 4: T('開拓者'), 5: T('熟練の旅人'), 6: T('歴戦の勇士'), 7: T('秘境の探索者'), 8: T('魔境への道'), 9: T('果てを望む者'), 10: T('最深部到達') };
// ボス討伐：そのボスを初めて倒した時（id は boss_<LAIRS の key>）
const BOSS_TROPHIES = [
  { key: 'cold', name: T('氷河を砕く者'), boss: T('氷の巨人王') },
  { key: 'hot', name: T('竜殺し'), boss: T('炎竜王') },
  { key: 'temperate', name: T('魔王討伐'), boss: T('魔境の王') },
];
const TROPHIES = [
  ...Object.keys(AREA_TROPHY_NAMES).map(lv => ({ id: `area_${lv}`, name: AREA_TROPHY_NAMES[lv], desc: T`Lv${lv}のエリアに到達した` })),
  ...BOSS_TROPHIES.map(b => ({ id: `boss_${b.key}`, name: b.name, desc: T`${b.boss}を倒した` })),
  { id: 'rules', name: T('作戦家'), desc: T('行動タスクを変更した') },
  { id: 'synth', name: T('鍛冶の心得'), desc: T('装備を合成した') },
  { id: 'tame', name: T('仲間ができた'), desc: T('敵を仲間にした') },
  { id: 'ego', name: T('掘り出し物'), desc: T('能力の付いた装備を手に入れた（毛皮のコート・耐火のマントにもともと付く能力は除く）') },
  { id: 'tier10', name: T('オリハルコンの輝き'), desc: T('「オリハルコン」以上の装備を手に入れた') },
  { id: 'pureKing', name: T('真の勇者'), desc: T('「破魔」「守護」の付いていない装備で魔境の王を倒した') },
  // ペットアリーナの最高記録（arena.js の ARENA_TROPHIES と同じウェーブ数）
  { id: 'arena_5', name: T('アリーナの挑戦者'), desc: T('ペットアリーナでウェーブ5を突破した') },
  { id: 'arena_10', name: T('アリーナの覇者'), desc: T('ペットアリーナでウェーブ10を突破した') },
  { id: 'arena_20', name: T('伝説の調教師'), desc: T('ペットアリーナでウェーブ20を突破した') },
];
// トロフィーができる前のセーブ：すでに達成している分（最深Lv・倒したボス）を、お知らせなしで付ける
function syncTrophies() {
  for (let lv = 2; lv <= S.stats.maxLv; lv++) if (AREA_TROPHY_NAMES[lv]) earnTrophy(`area_${lv}`);
  for (const key of Object.keys(S.bossFirst || {})) earnTrophy(`boss_${key}`);
  for (const w of [5, 10, 20]) if (S.arena && S.arena.best >= w) earnTrophy(`arena_${w}`);
  if (S.pets.length || (S.ranch && S.ranch.pets.length)) earnTrophy('tame');
  const gear = [S.equip.weapon, S.equip.armor, ...S.inv, ...S.storage, ...pileItems()].filter(it => it && it.kind !== 'tool');
  if (gear.some(it => it.synth > 0)) earnTrophy('synth');
  for (const it of gear) itemTrophies(it, earnTrophy);
}

// くじで付いたエゴがあるか（防具に必ず付くエゴは数えない）
function hasRandomEgo(it) {
  const fixed = it.kind === 'armor' ? ARMOR_BASES[it.base].ego : null;
  return itemEgos(it).some(e => e !== fixed);
}
// 手に入れた装備で取れるトロフィーを give(id) に渡す
function itemTrophies(it, give) {
  if (!it || (it.kind !== 'weapon' && it.kind !== 'armor')) return;
  if (hasRandomEgo(it)) give('ego');
  if (it.tier >= 10) give('tier10');
}
function hasTrophy(id) { return !!(S.trophies && S.trophies[id]); }
// 新しく獲得したら true
function earnTrophy(id) {
  if (!S.trophies) S.trophies = {};
  if (S.trophies[id]) return false;
  S.trophies[id] = Date.now();
  return true;
}

const KEYED_DESC = {
  weapon: T('破魔：魔境の王に本来のダメージを与えられる'),
  armor: T('守護：魔境の王の攻撃に耐えられる'),
};
// 城の市場で買える道具と値段（買った道具はそのまま道具欄に入る）
const MARKET = [
  { base: 'scroll', price: 100 },
  { base: 'feather', price: 1000 },
];

// 道具欄は3つで固定：1は回復薬、2は帰還の巻物、3は不死鳥の羽
const TOOL_SLOT_BASES = ['potion', 'scroll', 'feather'];
function toolSlotFor(base) { return TOOL_SLOT_BASES.indexOf(base); }
function emptyTools() { return TOOL_SLOT_BASES.map(() => null); }

// 所持品にある帰還の巻物・不死鳥の羽を、それぞれの道具欄へまとめて入れる（ロック中のものも入れる）
// すべての遺失物の中身
function pileItems() { return S.piles.flatMap(l => l.items); }

// 持っている道具の合計数（上限の判定用）。出撃中は拾った袋の中も数える
function ownedToolCount(base) {
  const lists = [S.equip.tools, S.inv, S.storage, ...S.piles.map(l => l.items)];
  if (typeof G !== 'undefined' && G && G.bag) lists.push(G.bag);
  let n = 0;
  for (const list of lists) for (const it of list) if (it && it.kind === 'tool' && it.base === base) n += it.count;
  return n;
}

// 上限まで持っている道具（地面に落ちていてまだ拾っていない分も数える）。上限に達した道具は敵が落とさない
function toolAtCap(base) {
  const max = TOOL_DEFS[base].max;
  if (!max) return false;
  let n = ownedToolCount(base);
  if (typeof G !== 'undefined' && G && G.items) {
    for (const it of G.items) if (!it.taken && it.item && it.item.kind === 'tool' && it.item.base === base) n += it.item.count;
  }
  return n >= max;
}

// 上限を超えて持っている道具を、倉庫→所持品→遺失物→道具欄の順に減らし、超えた分は売却額をお金にする
function trimToolCaps() {
  for (const base of Object.keys(TOOL_DEFS)) {
    const max = TOOL_DEFS[base].max;
    if (!max) continue;
    let over = ownedToolCount(base) - max;
    if (over <= 0) continue;
    S.gold += over * TOOL_DEFS[base].price;
    for (const list of [S.storage, S.inv, ...S.piles.map(l => l.items), S.equip.tools]) {
      for (let i = list.length - 1; i >= 0 && over > 0; i--) {
        const it = list[i];
        if (!it || it.kind !== 'tool' || it.base !== base) continue;
        const cut = Math.min(over, it.count);
        it.count -= cut;
        over -= cut;
        if (it.count <= 0) { if (list === S.equip.tools) list[i] = null; else list.splice(i, 1); }
      }
    }
  }
}

function autoEquipTools() {
  const moved = [];
  for (const it of [...S.inv]) {
    if (it.kind !== 'tool') continue;
    const slot = toolSlotFor(it.base);
    if (slot < 1) continue;
    S.inv.splice(S.inv.indexOf(it), 1);
    const cur = S.equip.tools[slot];
    if (cur) { cur.count += it.count; cur.locked = cur.locked || it.locked; } else S.equip.tools[slot] = it;
    moved.push(`${it.name}×${it.count}`);
  }
  return moved;
}

function isKeyItem(it) { return !!it && it.kind === 'tool' && TOOL_DEFS[it.base].use === 'key'; }
function keyFor(kind) { return Object.keys(TOOL_DEFS).find(b => TOOL_DEFS[b].key === kind); }

function toolWeight(base, lv) {
  switch (base) {
    case 'scroll': return 4;
    case 'feather': return 1.5;
  }
  return 1;
}

function nextUid() { return S.uid++; }
function rollQuality() { return rand(0.85, 1.2); }
function qualityMark(q) { return q >= 1.12 ? '★' : ''; }
function round1(v) { return Math.round(v * 10) / 10; }

function rollEgos(kind, base, tier, allowRandom) {
  const egos = [];
  if (kind === 'armor' && ARMOR_BASES[base].ego) egos.push(ARMOR_BASES[base].ego);
  if (!allowRandom) return egos;
  let chance = egoChance(tier);
  while (Math.random() < chance) {
    const pool = Object.keys(EGO_DEFS).filter(k => EGO_DEFS[k].kind === kind && !egos.includes(k));
    if (!pool.length) break;
    egos.push(weightedChoice(pool, k => EGO_DEFS[k].w));
    chance /= 2;
  }
  return egos;
}

// エゴを n 個確定で付け、その上にくじで上乗せする（防具に必ず付くエゴは n に数えない）。
// 上乗せのくじは、確定分の次（n+1個目）から始めた時と同じ確率：1つ目の確率の半分、そのまた半分…
function addEgo(it) {
  const pool = Object.keys(EGO_DEFS).filter(k => EGO_DEFS[k].kind === it.kind && !it.egos.includes(k));
  if (!pool.length) return false;
  it.egos.push(weightedChoice(pool, k => EGO_DEFS[k].w));
  return true;
}
function guaranteedEgos(it, n) {
  for (let i = 0; i < n; i++) addEgo(it);
  let chance = egoChance(it.tier) / 2;
  while (Math.random() < chance && addEgo(it)) chance /= 2;
  return it;
}

function makeWeapon(base, tier, q = rollQuality(), allowEgo = true) {
  const b = WEAPON_BASES[base];
  return {
    uid: nextUid(), kind: 'weapon', base, tier,
    name: WEAPON_PREFIX[tier - 1] + b.name + qualityMark(q),
    atk: Math.max(1, Math.round(6 * Math.pow(1.33, tier - 1) * b.atk * q)),
    range: Math.round(b.range * (1 + 0.02 * (tier - 1))),
    speed: Math.round(b.speed * (1 + 0.03 * (tier - 1)) * 100) / 100,
    egos: rollEgos('weapon', base, tier, allowEgo), synth: 0, locked: false,
  };
}

function makeArmor(base, tier, q = rollQuality(), allowEgo = true) {
  const b = ARMOR_BASES[base];
  return {
    uid: nextUid(), kind: 'armor', base, tier,
    name: ARMOR_PREFIX[tier - 1] + b.name + qualityMark(q),
    hp: Math.round(20 * Math.pow(1.3, tier - 1) * b.hp * q),
    def: Math.max(1, Math.round(2 * Math.pow(1.36, tier - 1) * b.def * q)),
    spd: b.spd,
    egos: rollEgos('armor', base, tier, allowEgo), synth: 0, locked: false,
  };
}

function makeTool(base, count = 1) {
  return { uid: nextUid(), kind: 'tool', base, name: TOOL_DEFS[base].name, count, locked: false };
}

// env: 'cold' | 'hot' | null（その土地に合った防具が出やすい）
function randomItem(lv, env) {
  let tier = lv;
  const r = Math.random();
  if (r < 0.2) tier -= 1;
  else if (r < 0.3) tier += 1;
  else if (r < 0.33) tier += 2;
  tier = clamp(tier, 1, 10);
  const tools = Object.keys(TOOL_DEFS).filter(b => !TOOL_DEFS[b].fixed && TOOL_DEFS[b].minLv <= lv && !toolAtCap(b));
  if (tools.length && Math.random() < 0.1) return makeTool(weightedChoice(tools, b => toolWeight(b, lv)));
  if (Math.random() < 0.5) return makeWeapon(weightedChoice(Object.keys(WEAPON_BASES), b => WEAPON_BASES[b].rare || 1), tier);
  let base;
  if (env === 'cold' && Math.random() < 0.35) base = 'fur';
  else if (env === 'hot' && Math.random() < 0.35) base = 'flame';
  else base = choice(Object.keys(ARMOR_BASES));
  return makeArmor(base, tier);
}

function itemEgos(it) { return it.egos || []; }

function itemTraits(it) {
  if (!it || it.kind === 'tool') return [];
  return (it.kind === 'weapon' ? WEAPON_BASES : ARMOR_BASES)[it.base].traits || [];
}
function hasEgo(it, ego) { return !!it && itemEgos(it).includes(ego); }
// エゴの効果量（その装備に付いていなければ 0）。ティア11は10からさらに1段上
function egoVal(ego, tier) {
  const d = EGO_DEFS[ego];
  if (!d.val) return 1;
  const [lo, hi] = d.val;
  return lo + (hi - lo) * (clamp(tier || 1, 1, 11) - 1) / 9;
}
function itemEgoVal(it, ego) { return hasEgo(it, ego) ? egoVal(ego, it.tier) : 0; }
function egoDesc(ego, tier) { return EGO_DEFS[ego].desc(egoVal(ego, tier)); }

function itemStatText(it) {
  if (it.kind === 'weapon') return T`攻撃${round1(it.atk)} / 範囲${round1(it.range)} / 速度${Math.round(it.speed * 100) / 100}回/秒`;
  if (it.kind === 'armor') {
    const pct = Math.round((it.spd - 1) * 10000) / 100;
    return T`HP+${round1(it.hp)} / 防御${round1(it.def)} / 移動${pct >= 0 ? '+' : ''}${pct}%`;
  }
  return TOOL_DEFS[it.base].desc;
}

function itemDisplayName(it) {
  if (it.kind === 'tool') return `${it.name}×${it.count}`;
  return keyedPrefix(it) + it.name + (it.synth ? `+${it.synth}` : '');
}

// キーアイテムを合成した装備は、名前の頭に【破魔】（武器）・【守護】（防具）を付けて見分けられるようにする
function keyedPrefix(it) {
  if (!it.keyed) return '';
  return it.kind === 'weapon' ? T('【破魔】') : it.kind === 'armor' ? T('【守護】') : '';
}

function egoText(it) {
  return itemEgos(it).map(e => T`【${EGO_DEFS[e].name}】`).join('');
}

function sellPrice(it) {
  if (it.kind === 'tool') return TOOL_DEFS[it.base].price;
  const fixed = it.kind === 'armor' ? ARMOR_BASES[it.base].ego : null;
  const extra = itemEgos(it).filter(e => e !== fixed).length;
  return Math.round(8 * Math.pow(1.5, it.tier - 1) * (1 + 0.6 * extra) * (1 + 0.15 * (it.synth || 0)));
}

// ---------- 合成 ----------
// ティアに関係なく一律。高ティアの素材ほど割高にならないようにする
function synthCost(base) {
  return Math.round(15 * (1 + 0.2 * (base.synth || 0)));
}

// 攻撃・HP・防御は素材の10%を加算。射程・攻撃速度は合成元の基本値の2%ずつ。
// いずれも合成元のティア倍率が掛かる（エゴは引き継がない）
// 射程は、その種類の基本値が基準30を超えている分だけ伸びる（短剣・剣・斧・槍はほぼ0、弓・杖が伸びる。マイナスにはならない）
// 基本値では伸びない武器も、ティア5以上の弓・杖を素材にした時だけわずかに伸びる（ティア5で+0.02〜ティア10で+0.12）
const SYNTH_RANGE_BASE = 30;
const SYNTH_RANGE_MAT_TIER = 4;
// 弓・杖は、範囲がこの値に近づくほど伸びにくくなる（スマホの縦画面で、勇者から画面の上下の端までの約1.5倍）。
// 超えた後も止まらず、斧やムチに同じティアの弓・杖を合成した時と同じ量だけ伸び続ける
const SYNTH_RANGE_SOFT = 300;
const SYNTH_RANGE_PROJ = 1 / 3;
// 実際に攻撃が届く範囲の上限（敵が消える距離と同じ）。画面に出す数値は、これを超えても伸び続ける
const RANGE_MAX = 750;
function weaponReach(it) { return Math.min(it.range, RANGE_MAX); }
function synthRangeGain(base, mat) {
  const r = WEAPON_BASES[base.base].range * (1 + 0.02 * (base.tier - 1));
  const own = Math.max(0, r - SYNTH_RANGE_BASE) * 0.03;
  if (WEAPON_BASES[base.base].proj) {
    const slow = clamp((SYNTH_RANGE_SOFT - base.range) / (SYNTH_RANGE_SOFT - r), 0, 1);
    return Math.max(own * SYNTH_RANGE_PROJ * slow, 0.02 * Math.max(1, base.tier - SYNTH_RANGE_MAT_TIER));
  }
  if (own > 0 || !mat || !WEAPON_BASES[mat.base].proj) return own;
  return 0.02 * Math.max(0, mat.tier - SYNTH_RANGE_MAT_TIER);
}
// 移動速度はどの防具も上限なく伸びるが、合成で上げた分が増えるほど伸びが小さくなる
// （上げた分が+5%で1/2、+10%で1/5、+20%で1/17）。値は0.01%単位で保持する
const SYNTH_SPD_STEP = 0.004;
const SYNTH_SPD_SOFT = 0.05;
function synthSpdGain(base) {
  const bonus = Math.max(0, base.spd - ARMOR_BASES[base.base].spd) / SYNTH_SPD_SOFT;
  return SYNTH_SPD_STEP / (1 + bonus * bonus);
}

function synthResult(base, mat) {
  const r = Object.assign({}, base);
  const m = synthTierMul(base.tier);
  if (base.kind === 'weapon') {
    const b = WEAPON_BASES[base.base];
    const g = s => growOf(base, s) * m;
    r.atk = round1(base.atk + mat.atk * 0.1 * g('atk'));
    r.range = Math.round((base.range + synthRangeGain(base, mat) * g('range')) * 100) / 100;
    r.speed = Math.round((base.speed + b.speed * (1 + 0.03 * (base.tier - 1)) * 0.02 * g('speed')) * 1000) / 1000;
  } else {
    const g = s => growOf(base, s) * m;
    r.hp = round1(base.hp + mat.hp * 0.1 * g('hp'));
    r.def = round1(base.def + mat.def * 0.1 * g('def'));
    r.spd = Math.round((base.spd + synthSpdGain(base) * g('spd')) * 10000) / 10000;
  }
  r.synth = (base.synth || 0) + 1;
  return r;
}

// ---------- 敵 ----------
// effect: 攻撃に付く特殊効果 poison / sticky / ice / fire
const ENV_ALL = ['temperate', 'cold', 'hot'];
const ENEMY_DEFS = [
  { name: 'スライム', tpl: 'blob', lv: 1, env: ['temperate'], pal: { p: '#5ad15a', q: '#2e8b3a', e: '#1b1b2f', w: '#c8ffc8' }, scale: 1, speed: 22, range: 6, interval: 1.3, hpMul: 0.8, atkMul: 0.6, sight: 70 },
  { name: 'コウモリ', tpl: 'bat', lv: 2, env: ENV_ALL, pal: { p: '#7b4fb5', q: '#4a2c75', e: '#ff4040' }, scale: 1, speed: 46, range: 6, interval: 1.0, hpMul: 0.6, atkMul: 0.8, sight: 100 },
  { name: 'ポイズンスライム', tpl: 'blob', lv: 2, env: ['temperate'], pal: { p: '#a35ad1', q: '#6a2e8b', e: '#1b1b2f', w: '#e8c8ff' }, scale: 1, speed: 22, range: 6, interval: 1.4, hpMul: 0.9, atkMul: 0.5, sight: 80, effect: 'poison' },
  { name: 'ユキダマ', tpl: 'blob', lv: 2, env: ['cold'], pal: { p: '#f4f8ff', q: '#a9c4e0', e: '#1b1b2f', w: '#ffffff' }, scale: 1, speed: 24, range: 6, interval: 1.3, hpMul: 0.9, atkMul: 0.6, sight: 80, effect: 'ice' },
  { name: 'ゴブリン', tpl: 'humanoid', lv: 3, env: ['temperate'], pal: { p: '#7fbf4d', q: '#8b5a2b', e: '#ffef5a' }, scale: 1, speed: 34, range: 7, interval: 1.1, hpMul: 1, atkMul: 1, sight: 100 },
  { name: 'アイスバット', tpl: 'bat', lv: 3, env: ['cold'], pal: { p: '#7fc8f0', q: '#3a7fb0', e: '#ffffff' }, scale: 1, speed: 46, range: 6, interval: 1.0, hpMul: 0.7, atkMul: 0.8, sight: 100, effect: 'ice' },
  { name: 'ファイアスライム', tpl: 'blob', lv: 3, env: ['hot'], pal: { p: '#ff7a2f', q: '#b03a18', e: '#1b1b2f', w: '#ffd23f' }, scale: 1, speed: 24, range: 6, interval: 1.3, hpMul: 1, atkMul: 0.8, sight: 80, effect: 'fire' },
  { name: '大蜘蛛', tpl: 'spider', lv: 4, env: ['temperate'], pal: { p: '#5a4a3a', q: '#c83c3c', e: '#ff4040' }, scale: 1.1, speed: 30, range: 16, interval: 2.0, hpMul: 1, atkMul: 0.7, sight: 120, ranged: 'web', effect: 'sticky' },
  { name: 'オオカミ', tpl: 'beast', lv: 4, env: ['temperate', 'cold'], pal: { p: '#8d949c', q: '#5c636b', e: '#ffd23f' }, scale: 1, speed: 50, range: 7, interval: 0.9, hpMul: 0.9, atkMul: 1, sight: 130 },
  { name: 'スケルトン', tpl: 'humanoid', lv: 5, env: ENV_ALL, pal: { p: '#e8e4d8', q: '#9c9684', e: '#d13b3b' }, scale: 1, speed: 32, range: 8, interval: 1.2, hpMul: 1, atkMul: 1.1, sight: 110 },
  { name: '毒サソリ', tpl: 'spider', lv: 5, env: ['temperate', 'hot'], pal: { p: '#c9a23a', q: '#6a2e8b', e: '#1b1b2f' }, scale: 1.1, speed: 34, range: 8, interval: 1.3, hpMul: 1.1, atkMul: 0.8, sight: 100, effect: 'poison' },
  { name: 'サラマンダー', tpl: 'dragon', lv: 5, env: ['hot'], pal: { p: '#ff7a2f', q: '#b03a18', e: '#ffef5a', w: '#ffd23f' }, scale: 0.9, speed: 30, range: 50, interval: 1.8, hpMul: 1, atkMul: 0.9, sight: 120, ranged: 'fire', effect: 'fire' },
  { name: 'オーク', tpl: 'humanoid', lv: 6, env: ['temperate'], pal: { p: '#4f7a3a', q: '#6b4423', e: '#ff4040' }, scale: 1.3, speed: 30, range: 9, interval: 1.4, hpMul: 1.4, atkMul: 1.2, sight: 110 },
  { name: 'イエティ', tpl: 'humanoid', lv: 6, env: ['cold'], pal: { p: '#f0f4fa', q: '#b8c8dc', e: '#3a7fb0' }, scale: 1.4, speed: 30, range: 9, interval: 1.5, hpMul: 1.5, atkMul: 1.1, sight: 110, effect: 'ice' },
  { name: 'ヘルハウンド', tpl: 'beast', lv: 6, env: ['hot'], pal: { p: '#5a2020', q: '#2a1010', e: '#ffd23f' }, scale: 1.1, speed: 50, range: 7, interval: 1.0, hpMul: 1, atkMul: 1.1, sight: 130, effect: 'fire' },
  { name: '魔導士', tpl: 'mage', lv: 7, env: ['temperate'], pal: { p: '#f1c27d', q: '#5a3a9c', e: '#5fe0e8', w: '#f2c230' }, scale: 1, speed: 28, range: 70, interval: 1.8, hpMul: 0.8, atkMul: 1.1, sight: 140, ranged: 'magic' },
  { name: '氷の精霊', tpl: 'mage', lv: 7, env: ['cold'], pal: { p: '#cfefff', q: '#4a8fd1', e: '#ffffff', w: '#ffffff' }, scale: 1, speed: 28, range: 70, interval: 1.8, hpMul: 0.8, atkMul: 1.0, sight: 140, ranged: 'ice', effect: 'ice' },
  { name: '炎の魔導士', tpl: 'mage', lv: 7, env: ['hot'], pal: { p: '#f1c27d', q: '#b03a18', e: '#ffd23f', w: '#ff7a2f' }, scale: 1, speed: 28, range: 70, interval: 1.8, hpMul: 0.8, atkMul: 1.0, sight: 140, ranged: 'fire', effect: 'fire' },
  { name: 'ゴーレム', tpl: 'humanoid', lv: 8, env: ['temperate'], pal: { p: '#8a8a7a', q: '#5e5e52', e: '#5fe0e8' }, scale: 1.6, speed: 22, range: 10, interval: 1.8, hpMul: 2.0, atkMul: 1.3, sight: 100 },
  { name: 'アイスゴーレム', tpl: 'humanoid', lv: 8, env: ['cold'], pal: { p: '#9fd4f0', q: '#5a9cc8', e: '#ffffff' }, scale: 1.6, speed: 22, range: 10, interval: 1.8, hpMul: 2.0, atkMul: 1.2, sight: 100, effect: 'ice' },
  { name: '溶岩ゴーレム', tpl: 'humanoid', lv: 8, env: ['hot'], pal: { p: '#5a3a30', q: '#ff6a1f', e: '#ffd23f' }, scale: 1.6, speed: 22, range: 10, interval: 1.8, hpMul: 2.0, atkMul: 1.2, sight: 100, effect: 'fire' },
  { name: 'デーモン', tpl: 'demon', lv: 9, env: ENV_ALL, pal: { p: '#c83c3c', q: '#5a1e1e', e: '#ffef5a' }, scale: 1.3, speed: 42, range: 9, interval: 1.1, hpMul: 1.3, atkMul: 1.2, sight: 150 },
  { name: 'ドラゴン', tpl: 'dragon', lv: 10, env: ['temperate'], pal: { p: '#5cb84a', q: '#2e6b2a', e: '#ffef5a', w: '#d8f07a' }, scale: 1.5, speed: 34, range: 35, interval: 1.5, hpMul: 1.6, atkMul: 1.3, sight: 160, ranged: 'fire', effect: 'fire' },
  { name: 'フロストドラゴン', tpl: 'dragon', lv: 10, env: ['cold'], pal: { p: '#6fb8e8', q: '#2a5a8a', e: '#ffffff', w: '#e0f4ff' }, scale: 1.5, speed: 34, range: 35, interval: 1.5, hpMul: 1.6, atkMul: 1.3, sight: 160, ranged: 'ice', effect: 'ice' },
  // ペット・撃破記録は配列の位置で敵を指すため、新しい敵は末尾に足す
  { name: 'レッドドラゴン', tpl: 'dragon', lv: 10, env: ['hot'], pal: { p: '#d94a2b', q: '#8a2a18', e: '#ffef5a', w: '#f2c230' }, scale: 1.5, speed: 34, range: 35, interval: 1.5, hpMul: 1.6, atkMul: 1.3, sight: 160, ranged: 'fire', effect: 'fire' },
  // heal: range 以内で最もHPの割合が低い味方（自分を含む）を interval 秒ごとに 攻撃力×pow 回復する
  { name: 'フェアリー', tpl: 'fairy', lv: 5, env: ENV_ALL, pal: { p: '#ffe4cc', q: '#ff9ad5', e: '#3a2a5a', r: '#ff8fa8', w: '#c8f4ff', d: '#9affb0' }, scale: 1, speed: 30, range: 8, interval: 1.4, hpMul: 0.9, atkMul: 0.6, sight: 110, heal: { range: 70, interval: 3, pow: 1.5 } },
  // ボス：env が空なので普通には出現せず、各地の奥地（LAIRS）の祭壇にだけ現れる。boss は LAIRS の key
  // drop: 倒すと必ず落とすキーアイテム。keyRes: 武器にキーアイテムを合成していないと受けるダメージがこの値で割られる
  // special: 時々使う特殊攻撃。charge 秒ためてから radius 以内に放つ。防具にキーアイテムを合成していないと noKeyDmg の固定ダメージ
  { name: '氷の巨人王', tpl: 'humanoid', lv: 10, env: [], boss: 'cold', drop: 'keyA', pal: { p: '#e4f4ff', q: '#4a8fd1', e: '#5fe0e8' }, scale: 2.6, speed: 26, range: 14, interval: 1.6, hpMul: 12, atkMul: 1.8, sight: 170, effect: 'ice' },
  { name: '炎竜王', tpl: 'dragon', lv: 10, env: [], boss: 'hot', drop: 'keyW', pal: { p: '#a8281a', q: '#4a0e08', e: '#ffef5a', w: '#ff9a2a' }, scale: 2.4, speed: 30, range: 60, interval: 1.7, hpMul: 12, atkMul: 1.7, sight: 170, ranged: 'fire', effect: 'fire' },
  // next: HPが0になると倒れずに、この名前の第2段階へ変身する（HP全快で再戦。討伐・ドロップ・仲間の判定は第2段階を倒した時）
  { name: '魔境の王', tpl: 'demon', lv: 10, env: [], boss: 'temperate', next: '魔境の王・真の姿', pal: { p: '#4a3a7a', q: '#1b1030', e: '#ff3b3b' }, scale: 2.6, speed: 32, range: 12, interval: 1.3, hpMul: 20, atkMul: 1.9, sight: 170,
    keyRes: KEY_RES, regen: 0.001, special: { name: T('滅びの波動'), every: [10, 14], charge: 2, radius: 110, noKeyDmg: 3000, keyAtkMul: 1.5 } },
  // 魔境の王の第2段階。phase2 のボスは祭壇には直接現れない
  // 真の姿は黒紫の竜（炎竜王と同じ竜の形を、色と大きさで描き分ける）
  { name: '魔境の王・真の姿', tpl: 'dragon', lv: 10, env: [], boss: 'temperate', phase2: true, pal: { p: '#3a1a5a', q: '#12061f', e: '#ff3b3b', w: '#b05cf0' }, scale: 3.0, speed: 36, range: 14, interval: 1.1, hpMul: 24, atkMul: 2.2, sight: 180,
    keyRes: KEY_RES, regen: 0.001, special: { name: T('終焉の波動'), every: [7, 10], charge: 1.6, radius: 130, noKeyDmg: 3000, keyAtkMul: 1.7 },
    // 普通の攻撃のたびに、重み w でどれかを選ぶ。effect はその攻撃に付く状態異常、fx は飛んでくる弾の見た目
    attacks: [
      { name: T('真魔の爪'), w: 4 },
      { name: T('猛毒の瘴気'), w: 2, effect: 'poison', fx: 'poison' },
      { name: T('獄炎'), w: 2, effect: 'fire', fx: 'fire' },
      { name: T('氷獄の刃'), w: 2, effect: 'ice', fx: 'ice' },
    ] },
];

// key: 日本語の名前。攻撃名・進化先・第2段階を探す時の目印にする（name は表示言語の名前）
for (const d of ENEMY_DEFS) { d.key = d.name; d.name = T(d.key); }

// ボスを仲間にできるのは、ティア11のムチ（魔王のムチ）で攻撃した時だけ。確率は普通の敵よりずっと低い
// 魔境の王は第2段階を倒した時に判定し、成功したら第1段階か第2段階のどちらかが仲間になる（第2段階はその BOSS_TAME_RARE の割合）
const BOSS_TAME_TIER = 11;
const BOSS_TAME_CHANCE = 0.01;
const BOSS_TAME_RARE = 0.2;
function bossTameChance(whipTier) { return whipTier >= BOSS_TAME_TIER ? BOSS_TAME_CHANCE : 0; }

const ATTACK_NAMES = {
  'スライム': T('体当たり'), 'コウモリ': T('噛みつき'), 'ポイズンスライム': T('毒の体当たり'), 'ユキダマ': T('氷の体当たり'),
  'ゴブリン': T('棍棒攻撃'), 'アイスバット': T('凍える噛みつき'), 'ファイアスライム': T('炎の体当たり'), '大蜘蛛': T('粘着糸'),
  'オオカミ': T('噛みつき'), 'スケルトン': T('骨の剣'), '毒サソリ': T('毒針'), 'サラマンダー': T('火炎弾'),
  'オーク': T('斧の一撃'), 'イエティ': T('凍てつく拳'), 'ヘルハウンド': T('炎の牙'), '魔導士': T('魔法弾'),
  '氷の精霊': T('氷の魔法'), '炎の魔導士': T('炎の魔法'), 'ゴーレム': T('岩の拳'), 'アイスゴーレム': T('氷塊の拳'),
  '溶岩ゴーレム': T('溶岩の拳'), 'デーモン': T('魔爪'), 'ドラゴン': T('火炎ブレス'), 'フロストドラゴン': T('吹雪のブレス'), 'レッドドラゴン': T('業火のブレス'), 'フェアリー': T('妖精の一撃'),
  '氷の巨人王': T('氷河の鉄槌'), '炎竜王': T('煉獄のブレス'), '魔境の王': T('魔王の爪'), '魔境の王・真の姿': T('真魔の爪'),
};
const EFFECT_NAMES = { poison: T('毒'), sticky: T('ねばねば'), ice: T('凍傷'), fire: T('熱い') };

const EFFECT_COLORS = { poison: '#d08cff', sticky: '#d9b38c', ice: '#8fe3ff', fire: '#ffa54a' };

function pickEnemyIndex(zoneLv, env) {
  const weightOf = lv => [4, 2, 1, 0.5][zoneLv - lv] || 0;
  const cands = ENEMY_DEFS.map((d, i) => i).filter(i => {
    const d = ENEMY_DEFS[i];
    return d.env.includes(env) && d.lv <= zoneLv && weightOf(d.lv) > 0;
  });
  if (cands.length) return weightedChoice(cands, i => weightOf(ENEMY_DEFS[i].lv));
  let best = 0;
  ENEMY_DEFS.forEach((d, i) => { if (d.env.includes(env) && d.lv <= zoneLv && d.lv >= ENEMY_DEFS[best].lv) best = i; });
  return best;
}

// ---------- ペット ----------
// ムチで攻撃した敵が（どんな手段でも）倒れた時に、特性「調教」の確率で1回だけ判定する。攻撃回数では確率が上がらない
// トドメを刺した敵の最大HP・攻撃・防御・移動速度のこの割合がペットに加算される
const PET_GROW_RATE = 0.01;

// 連れ歩き枠（S.pets）：最初は1匹。各地のボスを初めて倒すたびに1つ増える（S.bossFirst に記録）
const PET_BASE_SLOTS = 1;
function petSlots() { return PET_BASE_SLOTS + Object.keys(S.bossFirst || {}).length; }

// 牧舎：連れ歩き枠とは別にペットを預けておく場所。最初は建っていない
const RANCH_BUILD_COST = 2000;
const RANCH_START_SLOTS = 2;
const RANCH_MAX_SLOTS = 20;
function ranchSlotCost() { return 1000 * (S.ranch.slots - 1); }

// 能力は元の敵と同じ式（HPだけ2倍）から始まり、倒した敵の能力を少しずつ取り込んで育つ
function makePet(idx, m = 1) {
  const d = ENEMY_DEFS[idx], L = d.lv;
  return {
    uid: nextUid(), idx, name: d.name, kills: 0,
    hp: round1(32 * Math.pow(1.45, L - 1) * d.hpMul * m),
    atk: round1(5 * Math.pow(1.4, L - 1) * d.atkMul * m),
    def: round1(Math.pow(1.35, L - 1) * m),
    spd: d.speed,
  };
}

// 移動速度を持たない旧データは元の敵の速さ
function petSpeed(pet) { return pet.spd !== undefined ? pet.spd : ENEMY_DEFS[pet.idx].speed; }

function petStats(pet) {
  const d = ENEMY_DEFS[pet.idx];
  const abs = petAbilities(pet);
  return {
    maxHp: Math.round(pet.hp), atk: pet.atk, def: pet.def,
    range: Math.round(d.range * (abs.includes('snipe') ? 1.6 : 1)), interval: d.interval / (abs.includes('swift') ? 1.4 : 1),
    speed: petSpeed(pet), heal: d.heal || null, abilities: abs,
  };
}

// 回復役の1回の回復量
function healAmount(atk, heal) { return Math.max(1, Math.round(atk * heal.pow)); }

// 移動速度は勇者の基本の速さに対する割合で表す
function petSpeedPct(speed) { return round1(speed / BASE_SPEED * 100); }

function petStatText(pet) {
  const ps = petStats(pet);
  return T`HP${ps.maxHp} / 攻撃${round1(ps.atk)} / 防御${round1(ps.def)} / 範囲${ps.range} / 移動${petSpeedPct(ps.speed)}%` +
    (ps.heal ? T` / 回復${healAmount(ps.atk, ps.heal)}（${ps.heal.interval}秒ごと）` : '') +
    (ps.abilities.length ? T` / 特殊能力：${ps.abilities.map(k => PET_ABILITIES[k].name).join(T('・'))}` : '');
}

// 移動速度が育つ上限（勇者の基本の速さの3倍）。すでに超えているペットは、そのままで下げない
const PET_SPEED_MAX = 144;

// 増えた量を返す。e.growBase があれば（アリーナで強化された敵）、強化前の能力を取り込む
function growPet(pet, e) {
  const src = e.growBase || e;
  const gain = {
    hp: src.maxHp * PET_GROW_RATE, atk: src.atk * PET_GROW_RATE, def: e.edef * PET_GROW_RATE,
    spd: clamp(PET_SPEED_MAX - petSpeed(pet), 0, e.d.speed * PET_GROW_RATE),
  };
  pet.hp = round1(pet.hp + gain.hp);
  pet.atk = Math.round((pet.atk + gain.atk) * 100) / 100;
  pet.def = Math.round((pet.def + gain.def) * 100) / 100;
  pet.spd = Math.round((petSpeed(pet) + gain.spd) * 100) / 100;
  pet.kills++;
  return gain;
}

function ranchHasRoom() { return !!S.ranch && S.ranch.pets.length < S.ranch.slots; }
// 連れ歩き枠が埋まっていて牧舎にも空きが無ければ、新しいペットは仲間にならない
function canTame() { return S.pets.length < petSlots() || ranchHasRoom(); }

// ---------- フィルタ ----------
// minTier 未満の武器・防具は拾った瞬間に売却する（0 で無効）。noTame の敵は仲間にしない
function autoSells(it) { return (it.kind === 'weapon' || it.kind === 'armor') && it.tier < S.filter.minTier; }
function tameAllowed(idx) { return !S.filter.noTame.includes(idx); }

// ネタバレ防止のため、フィルタには倒したことのある敵だけを出す
function markDefeated(idx) { S.defeated[idx] = 1; }

// 魔王のムチ（ティア11のムチ）を一度でも手にしたら、ペットのフィルタにボスも出す（手放しても出したまま）
function knowsBossTaming() {
  if (!S.bossWhip && [S.equip.weapon, ...S.inv, ...S.storage, ...pileItems()]
    .some(it => it && it.base === 'whip' && it.tier >= BOSS_TAME_TIER)) S.bossWhip = true;
  return !!S.bossWhip;
}

// ムチを手にしたことがあれば、ペットのフィルタを出す
function knowsTaming() {
  return S.ranchUnlocked || [S.equip.weapon, ...S.inv, ...S.storage].some(it => it && it.base === 'whip');
}

// ---------- ペットの進化 ----------
// 仲間にした時のHPの EVOLVE_HP_MUL 倍以上に育ったら、城で進化できる。進化すると名前と見た目が変わり、特殊能力が1つ付く（能力値はそのまま）
const EVOLVE_HP_MUL = 2;
const EVO_SCALE = 1.3; // 進化後の大きさ
const PET_ABILITIES = {
  guard: { name: T('鉄壁'), desc: T('ペットが受けるダメージ−30%') },
  drain: { name: T('吸血'), desc: T('与えたダメージの20%だけ自分のHPを回復') },
  venom: { name: T('毒牙'), desc: T('攻撃した敵を5秒間毒にする（毎秒、ペットの攻撃力の30%）') },
  freeze: { name: T('凍てつく一撃'), desc: T('20%の確率で、攻撃した敵を1秒間動けなくする（ボスは0.3秒）') },
  burn: { name: T('炎の一撃'), desc: T('攻撃した敵の攻撃力を4秒間30%下げる') },
  swift: { name: T('疾風'), desc: T('攻撃速度+40%') },
  cleave: { name: T('薙ぎ払い'), desc: T('狙った敵の周りの敵にも50%のダメージ') },
  howl: { name: T('威圧'), desc: T('ペットの近くの敵の移動速度−25%') },
  undying: { name: T('不屈'), desc: T('HPが0になった時、出撃ごとに1度だけHP50%で踏みとどまる') },
  snipe: { name: T('狙撃'), desc: T('攻撃の届く範囲+60%') },
  aegis: { name: T('守護の光'), desc: T('連れ歩いている間、勇者の受けるダメージ−10%') },
  breeze: { name: T('癒しの風'), desc: T('10秒ごとに、自分・ほかのペット・勇者のHPを最大値の8%回復') },
  petRegen: { name: T('再生'), desc: T('戦闘中も、毎秒最大HPの3%ずつ回復する') },
  breath: { name: T('ブレス'), desc: T('6秒ごとに、狙った敵とその周りの敵に攻撃力の150%のダメージ（炎の竜は火傷、氷の竜は凍結も付く）') },
};
// 元の敵の名前 → 進化後の名前・色（元の色に上書き）・特殊能力
const PET_EVOLVE = {
  // スライムだけは、HPが元の4倍以上になると、もう一段階進化できる
  'スライム': { name: T('キングスライム'), pal: { p: '#3fa8e0', q: '#1f5f9c', w: '#d0f0ff' }, ability: 'guard',
    next: { name: T('スライムエンペラー'), pal: { p: '#3fa8e0', q: '#1f5f9c', w: '#d0f0ff', c: '#f2c230', y: '#a8701a', r: '#ff3b5a' }, overlay: 'crown', ability: 'petRegen', hpMul: 4, scale: 1.6 } },
  'コウモリ': { name: T('ヴァンパイアバット'), pal: { p: '#3a1a3a', q: '#a8283a', e: '#ffef5a' }, ability: 'drain' },
  'ポイズンスライム': { name: T('ヴェノムスライム'), pal: { p: '#5a2e8b', q: '#2a0e4a', w: '#9affb0' }, ability: 'venom' },
  'ユキダマ': { name: T('ブリザードボール'), pal: { p: '#cfe8ff', q: '#5a9cc8', w: '#ffffff', e: '#2a5a8a' }, ability: 'freeze' },
  'ゴブリン': { name: T('ゴブリンキング'), pal: { p: '#4f9a3a', q: '#c89a2a', e: '#ff4040' }, ability: 'cleave' },
  'アイスバット': { name: T('ブリザードバット'), pal: { p: '#e0f4ff', q: '#4a8fd1', e: '#5fe0e8' }, ability: 'freeze' },
  'ファイアスライム': { name: T('マグマスライム'), pal: { p: '#c8281a', q: '#4a0e08', w: '#ffef5a' }, ability: 'burn' },
  '大蜘蛛': { name: T('女王蜘蛛'), pal: { p: '#2a1a2a', q: '#f2c230', e: '#ff3b3b' }, ability: 'howl' },
  'オオカミ': { name: T('銀狼'), pal: { p: '#e8ecf2', q: '#8d949c', e: '#5fe0e8' }, ability: 'swift' },
  'スケルトン': { name: T('スケルトンナイト'), pal: { p: '#cfc8b4', q: '#3a3f6b', e: '#5fe0e8' }, ability: 'undying' },
  '毒サソリ': { name: T('デススコーピオン'), pal: { p: '#2a2a2a', q: '#9affb0', e: '#ff3b3b' }, ability: 'venom' },
  'サラマンダー': { name: T('サラマンドラ'), pal: { p: '#c8281a', q: '#5a0e08', e: '#ffffff', w: '#ff9a2a' }, ability: 'burn' },
  'オーク': { name: T('オークジェネラル'), pal: { p: '#3a5a2a', q: '#8a8a9a', e: '#ffd23f' }, ability: 'cleave' },
  'イエティ': { name: T('イエティキング'), pal: { p: '#ffffff', q: '#8ab0dc', e: '#ff4040' }, ability: 'guard' },
  'ヘルハウンド': { name: T('ケルベロス'), pal: { p: '#2a0a0a', q: '#c8281a', e: '#ff9a2a' }, ability: 'burn' },
  '魔導士': { name: T('大魔導士'), pal: { p: '#f1c27d', q: '#1f1a5a', e: '#f2c230', w: '#ffffff' }, ability: 'snipe' },
  '氷の精霊': { name: T('氷雪の大精霊'), pal: { p: '#ffffff', q: '#2a5a8a', e: '#5fe0e8', w: '#cfefff' }, ability: 'freeze' },
  '炎の魔導士': { name: T('獄炎の魔導士'), pal: { p: '#f1c27d', q: '#4a0e08', e: '#ff3b3b', w: '#ffd23f' }, ability: 'snipe' },
  'ゴーレム': { name: T('ガーディアン'), pal: { p: '#c8c0a0', q: '#8a7a4a', e: '#f2c230' }, ability: 'aegis' },
  'アイスゴーレム': { name: T('フロストガーディアン'), pal: { p: '#e0f4ff', q: '#3a7fb0', e: '#5fe0e8' }, ability: 'guard' },
  '溶岩ゴーレム': { name: T('マグマガーディアン'), pal: { p: '#2a1a14', q: '#ff9a2a', e: '#ffef5a' }, ability: 'burn' },
  'デーモン': { name: T('アークデーモン'), pal: { p: '#3a1a5a', q: '#1b1030', e: '#ff3b3b' }, ability: 'drain' },
  'ドラゴン': { name: T('エルダードラゴン'), pal: { p: '#2e7a5a', q: '#14402a', e: '#f2c230', w: '#f2c230' }, ability: 'breath' },
  'フロストドラゴン': { name: T('ブリザードドラゴン'), pal: { p: '#e0f4ff', q: '#2a5a8a', e: '#5fe0e8', w: '#5fe0e8' }, ability: 'breath' },
  'レッドドラゴン': { name: T('ヴォルケーノドラゴン'), pal: { p: '#2a1a14', q: '#d94a2b', e: '#ffef5a', w: '#ff6a1f' }, ability: 'breath' },
  'フェアリー': { name: T('ピクシー'), pal: { p: '#fff4e0', q: '#b05cf0', r: '#ffd23f', w: '#ffffff', d: '#f2c230' }, ability: 'breeze' },
};
// 進化の段階：0 = 進化前、1 = 進化、2 = 2段階目（スライムのみ）
function petEvoStage(pet) { return pet.evo2 ? 2 : pet.evolved ? 1 : 0; }
function evoStageDef(pet, stage) {
  const b = PET_EVOLVE[ENEMY_DEFS[pet.idx].key];
  if (!b) return null;
  return stage === 1 ? b : stage === 2 ? b.next || null : null;
}
function petEvo(pet) { return evoStageDef(pet, petEvoStage(pet)); } // 今の段階
function nextEvo(pet) { return evoStageDef(pet, petEvoStage(pet) + 1); } // 次の段階
// 仲間にした時（強さの倍率なし）のHP
function petBaseHp(pet) { const d = ENEMY_DEFS[pet.idx]; return round1(32 * Math.pow(1.45, d.lv - 1) * d.hpMul); }
function evolveNeedMul(pet) { const n = nextEvo(pet); return n && n.hpMul || EVOLVE_HP_MUL; }
function evolveNeedHp(pet) { return Math.round(petBaseHp(pet) * evolveNeedMul(pet)); }
function canEvolve(pet) { return !!nextEvo(pet) && pet.hp >= evolveNeedHp(pet); }
// 特殊能力は、進化した段階ごとに1つずつ増える
function petAbilities(pet) {
  const r = [];
  for (let s = 1; s <= petEvoStage(pet); s++) { const d = evoStageDef(pet, s); if (d) r.push(d.ability); }
  return r;
}
function petScale(pet) { const d = petEvo(pet); return d ? d.scale || EVO_SCALE : 1; }
function evolvePet(pet) {
  const ev = nextEvo(pet);
  if (!ev) return;
  pet.origName = ENEMY_DEFS[pet.idx].name;
  if (pet.evolved) pet.evo2 = true; else pet.evolved = true;
  pet.name = ev.name;
}

// 旧データ：Lv制だったペットを、そのLvの強さの能力値に置き換える
function migratePet(pet) {
  if (!pet || pet.lv === undefined) return pet;
  return Object.assign(makePet(pet.idx, 1 + 0.12 * (pet.lv - 1)), { name: pet.name });
}

// ---------- 状態異常 ----------
const STATUS_DEFS = {
  poison: { name: T('毒'), color: '#d08cff' },
  sticky: { name: T('ねばねば'), color: '#d9b38c' },
  cold: { name: T('寒い'), color: '#8fc8ff' },
  frost: { name: T('凍傷'), color: '#c8f0ff' },
  hot: { name: T('熱い'), color: '#ffa54a' },
  heat: { name: T('熱中症'), color: '#ff6a4a' },
};

// ---------- 行動タスク ----------
const HP_STEPS = [10, 20, 30, 40, 50, 60, 70, 80, 90];

// 数値で比べる条件。キーは `${type}_${le|ge}_${値}`（例：hp_le_50, area_ge_3）
const NUM_CONDS = {
  hp: { name: 'HP', values: HP_STEPS, unit: '%', def: 50, label: (v, op) => T`HPが${v}%${op === 'le' ? T('以下') : T('以上')}` },
  gold: { name: T('稼いだゴールド'), values: [10, 20, 50, 100, 200, 500, 1000, 2000, 5000], unit: T('ゴールド'), def: 100, label: (v, op) => T`稼いだゴールドが${v}${op === 'le' ? T('以下') : T('以上')}` },
  items: { name: T('拾った装備'), values: [1, 2, 3, 5, 10, 15, 20, 30], unit: T('個'), def: 5, label: (v, op) => T`拾った装備が${v}個${op === 'le' ? T('以下') : T('以上')}` },
  kills: { name: T('倒した敵'), values: [1, 3, 5, 10, 20, 30, 50, 100], unit: T('体'), def: 10, label: (v, op) => T`倒した敵が${v}体${op === 'le' ? T('以下') : T('以上')}` },
  area: { name: T('今いるエリア'), values: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], fmt: v => `Lv${v}`, def: 3, label: (v, op) => T`今いるエリアがLv${v}${op === 'le' ? T('以下') : T('以上')}` },
  pet: { name: T('ペットとの距離'), values: [1, 2, 3, 5, 8, 12, 20], unit: T('歩'), def: 5, within: true, label: (v, op) => T`ペットとの距離が${v}歩${op === 'le' ? T('以内') : T('以上')}` },
};

// 旧データ：「城から〜歩」の条件を、その距離に近いエリアLvの条件へ置き換える
function migrateStepConds() {
  for (const r of allRules()) {
    const m = r.cond.match(/^steps_(le|ge)_(\d+)$/);
    if (!m) continue;
    const lv = m[1] === 'ge' ? clamp(Math.round((+m[2] - 10) / 24) + 1, 1, 10) : levelFromDist(+m[2]);
    r.cond = `area_${m[1]}_${lv}`;
  }
}

function parseNumCond(key) {
  const m = key.match(/^([a-z]+)_(le|ge)_(\d+)$/);
  return m && NUM_CONDS[m[1]] ? { type: m[1], op: m[2], v: +m[3] } : null;
}

function condLabel(key) {
  const n = parseNumCond(key);
  if (n) return NUM_CONDS[n.type].label(n.v, n.op);
  return {
    inrange: T('攻撃範囲内に敵'),
    inrange_item: T('攻撃範囲内にアイテム'),
    inrange_any: T('攻撃範囲内に敵かアイテム'),
    see_enemy: T('視界内に敵'),
    see_item: T('視界内にアイテム'),
    see_any: T('視界内に敵かアイテム'),
    pile_taken: T('遺失物を拾った'),
    revived: T('不死鳥の羽が発動した'),
    always: T('無条件'),
  }[key] || key;
}

// 行動で指定できる方角（DIRS の16方位のうち8方位）
const MOVE_DIRS = [0, 2, 4, 6, 8, 10, 12, 14];

// 「〜の果て」：各地の奥地（ボスの祭壇）へ向かう。探索の最深がLv10になると選べるようになる
// 東西の果ては同じ魔境の最奥につながっているので、東なら東回り・西なら西回りで向かう（sign）
const END_KEYS = ['n', 's', 'e', 'w'];
const END_DIRS = {
  n: { name: T('北の果て'), lair: 'cold' },
  s: { name: T('南の果て'), lair: 'hot' },
  e: { name: T('東の果て'), lair: 'temperate', sign: 1 },
  w: { name: T('西の果て'), lair: 'temperate', sign: -1 },
};
function endsUnlocked() { return S.stats.maxLv >= 10; }

// A〜C は自由なパターン、R は帰城。出撃時は A から始まる
const PATTERN_KEYS = ['A', 'B', 'C', 'R'];
function patternName(k) { return k === 'R' ? T('帰城') : T`パターン${k}`; }
function patternShort(k) { return k === 'R' ? T('帰城') : k; }

function actLabel(key) {
  if (key === 'castle') return T('城に向かって進む');
  if (key.startsWith('pat_')) return T`${patternName(key.slice(4))}の行動を開始する`;
  if (key === 'pile') return T('遺失物に向かって進む');
  if (key === 'move') return T('ターゲットに向かって進む');
  if (key === 'attack') return T('ターゲットを攻撃');
  if (key === 'roam') return T('周辺を散策する');
  if (key === 'wait') return T('待つ');
  if (key.startsWith('dir_')) return T`${DIRS[+key.slice(4)]}に向かって進む`;
  if (key.startsWith('end_')) return T`${END_DIRS[key.slice(4)].name}に向かって進む`;
  if (key.startsWith('tool_')) {
    const base = TOOL_SLOT_BASES[+key.slice(5)];
    return base ? T`${TOOL_DEFS[base].name}を使う` : T`道具${+key.slice(5) + 1}を使用`;
  }
  return key;
}

// 「ペットとの距離」はペット自身がターゲットになる
function condHasTarget(cond) {
  return cond.startsWith('inrange') || cond.startsWith('see_') || cond.startsWith('pet_');
}

// 無意味な組み合わせなら理由を返す（グレーアウト＆実行時スキップ）
// pat: そのタスクが属するパターン
function ruleIssue(rule, equip, pat) {
  const { cond, act } = rule;
  if (rule.off) return T('無効化しているため、この行は無視されます');
  if (act === 'wait' || cond.startsWith('pet_')) {
    if (!S.pets.length) return T('ペットがいないため、この行は無視されます');
    if (G && G.pets.length && G.pets.every(pt => pt.dead)) return T('ペットが全員倒れて城に戻ったため、この行は無視されます');
  }
  if (act.startsWith('pat_')) {
    const to = act.slice(4);
    if (to === pat) return T`${patternName(to)}の中なので、すでに開始済みです。この行は無視されます`;
    if (!enabledRules(to).length) return T`${patternName(to)}に有効なタスクが無いため、この行は無視されます`;
  }
  if ((act === 'move' || act === 'attack') && !condHasTarget(cond)) {
    return T('この条件にはターゲットが無いため、この行は無視されます');
  }
  if (act === 'attack' && (cond === 'see_item' || cond === 'inrange_item')) {
    return T('アイテムは攻撃できないため、この行は無視されます');
  }
  if (act === 'attack' && cond.startsWith('pet_')) {
    return T('ペットは攻撃できないため、この行は無視されます');
  }
  if (act === 'pile' && !S.piles.length) {
    return T('遺失物が無いため、この行は無視されます');
  }
  if (act.startsWith('tool_')) {
    const n = +act.slice(5);
    const t = equip.tools[n];
    if (!t) return T`道具欄${n + 1}が空のため、この行は無視されます`;
    if (TOOL_DEFS[t.base].use === 'passive') return T`${t.name}は自動発動の道具のため、この行は無視されます`;
  }
  return null;
}

function defaultRules(k) {
  if (k === 'A') {
    return [
      { cond: 'revived', act: 'pat_R' },
      { cond: 'hp_le_50', act: 'tool_0' }, // 回復薬（使い切った時は無視される）
      { cond: 'hp_le_30', act: 'pat_R' },
      { cond: 'area_ge_3', act: 'pat_B' }, // Lv3のエリアに着いたら、その周辺を散策するパターンBへ
      { cond: 'items_ge_5', act: 'pat_R' },
      { cond: 'pile_taken', act: 'pat_R' },
      { cond: 'inrange', act: 'attack' },
      { cond: 'pet_ge_12', act: 'move' },
      { cond: 'pet_ge_5', act: 'wait' },
      { cond: 'see_enemy', act: 'move' },
      { cond: 'see_item', act: 'move' },
      { cond: 'always', act: 'pile' },
      { cond: 'always', act: 'dir_4' },
    ];
  }
  // パターンB：パターンAと同じ戦い方で、遠くへは進まずに今いるエリアを散策する
  if (k === 'B') {
    return [
      { cond: 'revived', act: 'pat_R' },
      { cond: 'hp_le_50', act: 'tool_0' }, // 回復薬（使い切った時は無視される）
      { cond: 'hp_le_30', act: 'pat_R' },
      { cond: 'items_ge_5', act: 'pat_R' },
      { cond: 'pile_taken', act: 'pat_R' },
      { cond: 'inrange', act: 'attack' },
      { cond: 'pet_ge_12', act: 'move' },
      { cond: 'pet_ge_5', act: 'wait' },
      { cond: 'see_enemy', act: 'move' },
      { cond: 'see_item', act: 'move' },
      { cond: 'always', act: 'pile' },
      { cond: 'always', act: 'roam' },
    ];
  }
  if (k === 'R') {
    return [
      { cond: 'hp_le_10', act: 'tool_1' }, // 帰還の巻物（持っていない時は無視される）
      { cond: 'revived', act: 'tool_1' }, // 不死鳥の羽で復活したら、巻物があればすぐ帰る
      { cond: 'hp_le_50', act: 'tool_0' },
      { cond: 'hp_le_10', act: 'castle' },
      { cond: 'revived', act: 'castle' }, // 巻物が無ければ、戦わずに城へ向かう
      { cond: 'inrange', act: 'attack' },
      { cond: 'hp_le_30', act: 'castle' },
      { cond: 'see_item', act: 'move' },
      { cond: 'always', act: 'castle' },
    ];
  }
  return [];
}

// 帰城パターンで城に帰れなくなる設定を検出する
function returnIssues() {
  const list = S.patterns.R;
  if (!enabledRules('R').length) return [T('帰城の有効なタスクが1つもありません。「無条件 → 城に向かって進む」を追加するか、無効化を解除してください。')];
  const issues = [];
  if (!list.some(r => !r.off && r.act === 'castle')) {
    issues.push(T('帰城のタスクに有効な「城に向かって進む」がありません。'));
  }
  const homeIdx = list.findIndex(r => !r.off && r.cond === 'always' && r.act === 'castle');
  if (list.some(r => !r.off && r.act === 'castle') && homeIdx < 0) {
    issues.push(T('「無条件 → 城に向かって進む」がないため、どの条件にも当てはまらないと立ち止まってしまいます。'));
  }
  list.forEach((r, i) => {
    if (r.off || r.cond !== 'always' || (homeIdx >= 0 && i > homeIdx)) return;
    if (r.act.startsWith('dir_') || r.act.startsWith('end_') || r.act === 'roam' || (r.act === 'wait' && S.pets.length)) {
      issues.push(T`${i + 1}番目「${condLabel(r.cond)} → ${actLabel(r.act)}」が常に実行されるため、城に向かいません。`);
    } else if (r.act.startsWith('pat_') && r.act !== 'pat_R' && enabledRules(r.act.slice(4)).length) {
      issues.push(T`${i + 1}番目「${condLabel(r.cond)} → ${actLabel(r.act)}」で、すぐに別のパターンへ切り替わってしまいます。`);
    }
  });
  return issues;
}

function defaultPatterns() {
  const p = {};
  for (const k of PATTERN_KEYS) p[k] = defaultRules(k);
  return p;
}

// 無効化していないタスク（実行や警告の判定用）
function enabledRules(k) {
  return S.patterns[k].filter(r => !r.off);
}

// 無効化中のものも含むすべてのタスク（データの移行用）
function allRules() {
  return PATTERN_KEYS.flatMap(k => S.patterns[k]);
}

const MAX_RULES = 24;

// ---------- セーブ ----------
const SAVE_KEY = 'dotquest_save_v1';
let S = null;

function newSave() {
  S = {
    uid: 1,
    gold: 0,
    patterns: defaultPatterns(),
    equip: { weapon: null, armor: null, tools: emptyTools() },
    inv: [],
    storage: [],
    piles: [], // 倒れた場所に残っている遺失物（{ x, y, items, weak }）。回収するまで何か所でも残る
    pets: [], // 連れ歩くペット（最大 petSlots() 匹）
    bossFirst: {}, // 一度でも倒したボス（LAIRS の key → true）。連れ歩き枠が増える
    ranch: null,
    ranchUnlocked: false,
    filter: { minTier: 0, noTame: [] },
    defeated: {},
    stats: { sorties: 0, returns: 0, deaths: 0, kills: 0, maxLv: 1 },
    sortie: null,
    lastDeath: null,
    toolsV: 3,
    spdV: 1,
    mapTiles: MAP_TILES,
    foundLairs: {}, // 見つけた奥地の祭壇（LAIRS の key → true）
    trophies: {}, // 獲得したトロフィー（TROPHIES の id → 獲得した日時）
    arena: { best: 0, plays: 0 }, // ペットアリーナ：突破したウェーブの最高記録と挑戦回数
    goalsDone: [], // 達成済みの目標（GOALS の文）。新しいデータでは最初の達成からお知らせする
    autoSortie: false, // 連続出撃
    autoSynth: false, // 自動合成
    lang: LANG, // 名前や文章を保存した時の表示言語（refreshNames で使う）
    message: { type: 'info', text: T`ようこそ！ 最初は武器も防具もありません。城の近くでアイテムを拾い集めましょう。道具1の回復薬は、城に戻るたびに${POTION_MAX}個まで補充されます。行動タスクを整えたら「城の外へ出撃する」を押してください。北は寒冷地帯、南は火山地帯です。` },
  };
  refillPotion();
  if (TEST_START) applyTestStart();
}

// ===== 一時的なテスト用の初期装備（確認が終わったら TEST_START を false にするか、この部分を消す） =====
// 新しく始めた時（データ初期化を含む）に、オリハルコンの弓+50・オリハルコンの板金鎧+50（防寒・耐熱）・不死鳥の羽（上限の3個）を持たせる
const TEST_START = false;
function applyTestStart() {
  let bow = makeWeapon('bow', 10, 1, false);
  const bowMat = makeWeapon('bow', 10, 1, false);
  for (let i = 0; i < 50; i++) bow = synthResult(bow, bowMat);
  let armor = makeArmor('plate', 10, 1, false);
  const armorMat = makeArmor('plate', 10, 1, false);
  for (let i = 0; i < 50; i++) armor = synthResult(armor, armorMat);
  armor.egos = ['coldRes', 'heatRes'];
  S.equip.weapon = bow;
  S.equip.armor = armor;
  S.equip.tools[toolSlotFor('feather')] = makeTool('feather', TOOL_DEFS.feather.max);
}

const POTION_MAX = 3;

function refillPotion() {
  const t = S.equip.tools[0];
  if (t && t.base === 'potion') Object.assign(t, { name: TOOL_DEFS.potion.name, count: POTION_MAX });
  else S.equip.tools[0] = makeTool('potion', POTION_MAX);
}

// 旧データ：廃止した回復系の道具を代金に換え、道具1を固定の回復薬用に空ける
// 旧データにも同名・同 base の「回復薬」があるため、移行済みかどうかは toolsV で判定する
function migrateTools() {
  if (S.toolsV >= 2) return;
  S.toolsV = 2;
  const gone = it => it && it.kind === 'tool' && (!TOOL_DEFS[it.base] || TOOL_DEFS[it.base].fixed);
  const OLD_PRICE = { herb: 4, potion: 12, hipotion: 30, elixir: 100, panacea: 20 };
  const refund = it => { S.gold += (OLD_PRICE[it.base] || 0) * it.count; };
  for (const list of [S.inv, S.storage]) {
    for (const it of list.filter(gone)) { refund(it); list.splice(list.indexOf(it), 1); }
  }
  for (const l of S.piles) {
    l.items.filter(gone).forEach(refund);
    l.items = l.items.filter(it => !gone(it));
  }
  S.piles = S.piles.filter(l => l.items.length);
  const tools = S.equip.tools;
  if (tools[0] && tools[0].base === 'potion' && tools[0].name === 'ポーション') return;
  // 回復系の道具を使っていたタスクは道具1（回復薬）へ、道具1にあった他の道具は空き枠へ移す
  const slotMap = {};
  tools.forEach((t, i) => { if (gone(t)) { refund(t); tools[i] = null; slotMap[i] = 0; } });
  if (tools[0]) {
    const free = tools.findIndex((t, i) => i > 0 && !t);
    if (free > 0) { tools[free] = tools[0]; slotMap[0] = free; } else addToInventory(tools[0]);
    tools[0] = null;
  }
  for (const r of allRules()) {
    if (r.act.startsWith('tool_') && slotMap[+r.act.slice(5)] !== undefined) r.act = `tool_${slotMap[+r.act.slice(5)]}`;
  }
}

// 旧データ：自由に入れられた5つの道具欄を、種類ごとに固定の3つへ移す。
// 道具を使うタスクは移った先の欄を使うようにし、空き欄を指していたタスクは無効化しておく
function migrateToolSlots() {
  if (S.toolsV >= 3) return;
  S.toolsV = 3;
  const old = S.equip.tools;
  const tools = emptyTools();
  const slotMap = {};
  old.forEach((t, i) => {
    if (!t) return;
    const slot = toolSlotFor(t.base);
    if (slot < 0) { addToInventory(t); return; }
    slotMap[i] = slot;
    if (tools[slot]) tools[slot].count += t.count; else tools[slot] = t;
  });
  S.equip.tools = tools;
  for (const r of allRules()) {
    if (!r.act.startsWith('tool_')) continue;
    const to = slotMap[+r.act.slice(5)];
    if (to === undefined) { r.act = 'tool_1'; r.off = true; } else r.act = `tool_${to}`;
  }
  autoEquipTools();
}

// 旧データ：マップの大きさが変わったら、遺失物と出撃中の位置を「城からの向きと距離」が同じ場所へ移す
// 装備・道具・ペットの名前は、作った時の言語のままセーブに入っている。今の定義と表示言語に合わせて付け直す
// （名前を変えた道具や、武器と防具で名前の頭が違っていた頃の装備もここで直る。出撃中のデータも含め、セーブ内をすべて探す）
function refreshNames() {
  const seen = new Set();
  const walk = o => {
    if (!o || typeof o !== 'object' || seen.has(o)) return;
    seen.add(o);
    if ((o.kind === 'weapon' || o.kind === 'armor') && typeof o.name === 'string' && o.tier >= 1) {
      const b = (o.kind === 'weapon' ? WEAPON_BASES : ARMOR_BASES)[o.base];
      if (b) o.name = TIER_PREFIX[o.tier - 1] + b.name + (o.name.endsWith('★') ? '★' : '');
    }
    if (o.kind === 'tool' && typeof o.name === 'string' && TOOL_DEFS[o.base]) o.name = TOOL_DEFS[o.base].name;
    for (const v of Object.values(o)) walk(v);
  };
  walk(S);
  for (const pet of [...S.pets, ...(S.ranch ? S.ranch.pets : [])]) {
    pet.name = (petEvo(pet) || ENEMY_DEFS[pet.idx]).name;
  }
  // 帰還時のメッセージと倒れた原因は文章のまま保存しているので、表示言語が変わったら消す
  if ((S.lang || 'ja') !== LANG) { S.message = null; S.lastDeath = null; }
  S.lang = LANG;
}

function migrateMapSize() {
  const old = S.mapTiles || 512;
  if (old === MAP_TILES) return;
  S.mapTiles = MAP_TILES;
  const oldWorld = old * TILE, oldHalf = oldWorld / 2;
  const move = p => {
    if (!p) return;
    let dx = (p.x - oldHalf) % oldWorld, dy = (p.y - oldHalf) % oldWorld;
    if (dx >= oldHalf) dx -= oldWorld; else if (dx < -oldHalf) dx += oldWorld;
    if (dy >= oldHalf) dy -= oldWorld; else if (dy < -oldHalf) dy += oldWorld;
    p.x = wrap(CASTLE_X + dx);
    p.y = wrap(CASTLE_Y + dy);
  };
  S.piles.forEach(move);
  move(S.sortie);
}

function saveGame() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) { /* 保存不可の環境では無視 */ }
}

function loadGame() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (s && (s.patterns || Array.isArray(s.rules)) && s.equip) {
      S = s;
      if (typeof S.gold !== 'number') S.gold = 0;
      if (!Array.isArray(S.storage)) S.storage = [];
      // 旧データ：最新の1か所だけだった遺失物（S.pile）を配列へ
      if (!Array.isArray(S.piles)) S.piles = S.pile ? [S.pile] : [];
      delete S.pile;
      // 旧データ：1匹だけだった連れ歩きのペット（S.pet）を配列へ
      if (!Array.isArray(S.pets)) S.pets = S.pet ? [S.pet] : [];
      delete S.pet;
      S.pets = S.pets.map(migratePet);
      if (!S.bossFirst) S.bossFirst = {};
      if (S.ranch === undefined) S.ranch = null;
      if (S.pets.length) S.ranchUnlocked = true;
      if (!S.filter) S.filter = { minTier: 0, noTame: [] };
      if (!S.defeated) S.defeated = {};
      if (!S.foundLairs) S.foundLairs = {};
      if (!S.trophies) S.trophies = {};
      if (!S.arena) S.arena = { best: 0, plays: 0 };
      syncTrophies();
      // 仲間にしたペットは倒したことがある扱い
      for (const pet of [...S.pets, ...(S.ranch ? S.ranch.pets : [])]) markDefeated(pet.idx);
      if (!S.patterns) {
        // 旧データ：1つだったタスク一覧をパターンAへ移し、帰還は帰城パターンに任せる
        S.patterns = defaultPatterns();
        S.patterns.A = S.rules.map(r => r.act === 'castle' ? { cond: r.cond, act: 'pat_R' } : r);
        delete S.rules;
      }
      // 廃止したエゴ（範囲攻撃など）を所持品・装備・遺失物から取り除く
      const owned = [...S.inv, ...S.storage, S.equip.weapon, S.equip.armor, ...pileItems()];
      for (const it of owned) if (it && it.egos) it.egos = it.egos.filter(e => EGO_DEFS[e]);
      // 廃止した中間の方角（北北東など）は時計回りに隣の8方位へ寄せる
      for (const r of allRules()) {
        if (r.act.startsWith('dir_') && +r.act.slice(4) % 2) r.act = `dir_${(+r.act.slice(4) + 1) % 16}`;
        // 廃止した「ペットに向かって進む」は、ペットがターゲットになる「ターゲットに向かって進む」へ
        if (r.act === 'topet') r.act = 'move';
      }
      migrateTools();
      migrateToolSlots();
      migrateStepConds();
      // 旧データ：上限なく伸びていた合成による移動速度を、新しい上限まで戻す
      if (!(S.spdV >= 1)) {
        S.spdV = 1;
        const armors = [...S.inv, ...S.storage, S.equip.armor, ...pileItems()];
        for (const it of armors) if (it && it.kind === 'armor') it.spd = Math.min(it.spd, ARMOR_BASES[it.base].spd + 0.1);
      }
      migrateMapSize();
      refreshNames();
      trimToolCaps();
      if (!S.sortie) refillPotion();
      return;
    }
  } catch (e) { /* 壊れたデータは作り直す */ }
  newSave();
}

// 道具は同じ種類どうしでまとめる
function addToList(list, it) {
  if (it.kind === 'tool') {
    const same = list.find(x => x.kind === 'tool' && x.base === it.base);
    if (same) { same.count += it.count; same.locked = same.locked || it.locked; return; }
  }
  list.push(it);
}

function addToInventory(it) { addToList(S.inv, it); }

// list から it を取り出す。道具は n 個だけ分けて取り出し、残りは list に残す
function takeFromList(list, it, n) {
  if (it.kind === 'tool' && n < it.count) {
    it.count -= n;
    return Object.assign({}, it, { uid: nextUid(), count: n });
  }
  list.splice(list.indexOf(it), 1);
  return it;
}

function equippedList() {
  return [S.equip.weapon, S.equip.armor, ...S.equip.tools.slice(1)].filter(Boolean);
}

// 倒れた扱い：装備は現在地にドロップ（前の遺失物も残る）、持ち帰り前の入手品とお金は消滅。回復薬は落とさず補充される
// 序盤（このLv以下のエリア）で倒れた時は、遺失物を持ち帰るまで弱い敵しか現れないようにして、取り戻しやすくする
const WEAK_PILE_LV = 3;

// recovered: この出撃で回収してまだ持ち帰っていない遺失物の中身。失わずに、もう一度落とす
function applyDeath(x, y, recovered = []) {
  const dropped = [...equippedList(), ...recovered];
  if (dropped.length) S.piles.push({ x, y, items: dropped, weak: infoAt(x, y).lv <= WEAK_PILE_LV });
  S.equip = { weapon: null, armor: null, tools: [S.equip.tools[0], ...emptyTools().slice(1)] };
  refillPotion();
  S.stats.deaths++;
  return dropped;
}
