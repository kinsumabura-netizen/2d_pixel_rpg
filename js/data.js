'use strict';

// ---------- アイテム ----------
// ティア11は魔境の王だけが落とす（普通には出ない）
const TIER_COLORS = ['#b07a45', '#d07a38', '#8d949c', '#c4ccd6', '#eef2f7', '#f2c230', '#5fe0e8', '#b05cf0', '#e04848', '#fff3a0', '#ff5ce1'];
const TIER_DARK = ['#6b4423', '#8a4c1e', '#5c636b', '#8a939e', '#aab4c0', '#b08a18', '#2fa0a8', '#7530b0', '#9a2525', '#d4b840', '#8a1a7a'];
// 装備名の頭の言葉。武器と防具で同じ言葉を使い、名前だけでティアが分かるようにする
const TIER_PREFIX = ['粗末な', '丈夫な', '鉄の', '鋼の', '銀の', '黄金の', 'ミスリルの', '魔晶の', '竜の', 'オリハルコンの', '魔王の'];
const WEAPON_PREFIX = TIER_PREFIX;
const ARMOR_PREFIX = TIER_PREFIX;
// 画面に出すティアの呼び名（「粗末な」「鋼」「オリハルコン」など。「の」は外す）
function tierName(t) { return `「${TIER_PREFIX[t - 1].replace(/の$/, '')}」`; }
// 武器と防具で別の言葉だった頃の名前（セーブ済みの装備名を直す時に使う）
const OLD_PREFIX = {
  weapon: ['木の', '銅の', '鉄の', '鋼の', '銀の', '黄金の', 'ミスリルの', '魔晶の', '竜牙の', '神々の', '魔王の'],
  armor: ['ぼろの', '丈夫な', '鉄縁の', '鋼の', '銀の', '黄金の', 'ミスリルの', '魔晶の', '竜鱗の', '神々の', '魔王の'],
};

// traits: 武器・防具の種類ごとの特性
// grow: 合成元にした時の能力ごとの伸びやすさ（倍率、省略時は1）
const WEAPON_BASES = {
  dagger: { name: '短剣', atk: 0.7, range: 10, speed: 2.2, traits: ['crit'], grow: { atk: 0.7, speed: 1.6 } },
  sword: { name: '剣', atk: 1.0, range: 14, speed: 1.4, traits: ['parry'], grow: { atk: 1.2, speed: 1.2 } },
  spear: { name: '槍', atk: 1.05, range: 26, speed: 1.0, traits: ['knockback'], grow: { atk: 1.3, speed: 0.7 } },
  axe: { name: '斧', atk: 1.6, range: 12, speed: 0.75, traits: ['cleave'], grow: { atk: 1.6, speed: 0.5 } },
  bow: { name: '弓', atk: 0.75, range: 80, speed: 0.9, proj: 'arrow', traits: ['closeWeak'], grow: { atk: 0.8, range: 1.2 } },
  staff: { name: '杖', atk: 1.1, range: 62, speed: 0.7, proj: 'magic', traits: ['magic', 'closeWeak'], grow: { atk: 1.4, speed: 0.6, range: 0.8 } },
  whip: { name: 'ムチ', atk: 0.85, range: 22, speed: 1.3, traits: ['tame'], grow: { atk: 0.5, speed: 0.5, range: 0.5 }, rare: 0.15 },
};

// val: 効果量。装備のティア1→10で直線的に [低, 高] へ強くなる。desc はその効果量から説明文を作る
const pctText = v => `${Math.round(v * 100)}%`;
const TRAIT_DEFS = {
  crit: { name: '会心', val: [0.2, 0.35], desc: v => `${pctText(v)}の確率でダメージ2倍` },
  parry: { name: '受け流し', val: [0.3, 0.6], desc: v => `${pctText(v)}の確率で近接攻撃を無効化` },
  knockback: { name: 'ノックバック', val: [10, 20], desc: v => `攻撃した敵を${Math.round(v)}押し返す` },
  cleave: { name: '薙ぎ払い', val: [0.4, 0.7], desc: v => `狙った敵の周りの敵にも${pctText(v)}のダメージ` },
  magic: { name: '魔法', val: [1, 1.2], desc: v => v > 1.005 ? `敵の防御を無視し、ダメージ+${pctText(v - 1)}` : '敵の防御を無視する' },
  tame: { name: '調教', val: [0.02, 0.04], desc: v => `ムチで攻撃した敵が倒れた時、${round1(v * 100)}%の確率でペットにできる（連れ歩き枠か牧舎に空きがある時のみ）` },
  closeWeak: { name: '近接に弱い', val: [0.5, 0.62], bad: true, desc: v => `すぐ近くに敵がいると攻撃速度が${pctText(v)}に落ちる` },
  nimble: { name: '身軽', val: [0.4, 0.7], desc: v => `ねばねば・寒い・熱いによる速度低下を${pctText(v)}軽減` },
  staffFocus: { name: '杖の心得', val: [0.6, 1], desc: v => `杖を装備している時、「近接に弱い」による攻撃速度の低下を軽減（強さ${pctText(v)}。杖の名前（「粗末な」〜「オリハルコン」）による強さとの掛け算で、どちらも「オリハルコン」なら低下なし）` },
  bowFocus: { name: '弓の心得', val: [0.6, 1], desc: v => `弓を装備している時、「近接に弱い」による攻撃速度の低下を軽減（強さ${pctText(v)}。弓の名前（「粗末な」〜「オリハルコン」）による強さとの掛け算で、どちらも「オリハルコン」なら低下なし）` },
  arrowGuard: { name: '矢よけ', val: [0.3, 0.5], desc: v => `遠距離攻撃のダメージ−${pctText(v)}` },
  heavy: { name: '重装', val: [0.2, 0.4], desc: v => `受けるダメージ−${pctText(v)}、ねばねばにならない、毒が半減` },
};

function traitVal(name, tier) {
  const [lo, hi] = TRAIT_DEFS[name].val;
  return lo + (hi - lo) * (clamp(tier || 1, 1, 10) - 1) / 9;
}

// ego: その防具に必ず付く特殊能力
const ARMOR_BASES = {
  cloth: { name: '布の服', hp: 0.6, def: 0.4, spd: 1.08, color: '#c9b79c', dark: '#8f7d62', traits: ['nimble'], grow: { hp: 0.7, def: 0.5, spd: 1.4 } },
  robe: { name: 'ローブ', hp: 0.9, def: 0.5, spd: 1.12, color: '#4a5bd1', dark: '#2e3a8f', traits: ['staffFocus'], grow: { hp: 1.2, def: 0.6, spd: 1.2 } },
  leather: { name: '革の鎧', hp: 1.0, def: 0.9, spd: 1.0, color: '#9a6236', dark: '#6b4423', traits: ['bowFocus'], grow: { hp: 1.2, def: 1.2 } },
  chain: { name: '鎖かたびら', hp: 1.2, def: 1.2, spd: 0.93, metal: true, traits: ['arrowGuard'], grow: { hp: 0.8, def: 1.4, spd: 0.7 } },
  plate: { name: '板金鎧', hp: 1.5, def: 1.7, spd: 0.82, metal: true, traits: ['heavy'], grow: { hp: 0.7, def: 1.7, spd: 0.5 } },
  fur: { name: '毛皮のコート', hp: 1.1, def: 0.8, spd: 0.95, color: '#a07850', dark: '#6b4a2b', trim: '#f4efe6', ego: 'coldRes', grow: { hp: 1.5, def: 0.8 } },
  flame: { name: '耐火のマント', hp: 0.9, def: 0.9, spd: 1.0, color: '#c83c3c', dark: '#8a2424', trim: '#ffd23f', ego: 'heatRes', robe: true, grow: { hp: 0.8, def: 1.5 } },
};

const GROW_LABELS = { atk: '攻撃', speed: '攻撃速度', range: '射程', hp: 'HP', def: '防御', spd: '移動速度' };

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
  vision: { name: '視界上昇', desc: '視界+40', kind: 'armor', w: 3 },
  coldRes: { name: '防寒', desc: '「寒い」「凍傷」にならない', kind: 'armor', w: 3 },
  heatRes: { name: '耐熱', desc: '「熱い」「熱中症」にならない', kind: 'armor', w: 3 },
  flee: { name: '逃げ足', desc: '近くに敵がいると移動速度+30%', kind: 'armor', w: 3 },
  regen: { name: '治癒', desc: '3秒ごとにHPを最大値の3%回復', kind: 'armor', w: 1 },
  double: { name: '連撃', desc: '15%の確率でもう一度攻撃', kind: 'weapon', w: 3 },
  venom: { name: '毒の刃', desc: '攻撃した敵を5秒間毒にする（毎秒、攻撃力の20%のダメージ）', kind: 'weapon', w: 3 },
  slow: { name: '鈍足', desc: '攻撃した敵の移動速度を3秒間40%下げる', kind: 'weapon', w: 3 },
};

// ティアが高いほどエゴが付きやすい（ティア1で11%、ティア10で38%）。2つ目以降はその半分ずつの確率で追加
function egoChance(tier) { return 0.08 + 0.03 * tier; }
const MAX_RANDOM_EGOS = 3;

// 合成元のティアが高いほど合成の伸びが大きい（ティア1で×1.0、ティア10で×1.9）
function synthTierMul(tier) { return 1 + 0.1 * (tier - 1); }

// 回復薬は道具欄1に固定で、城に戻るたびに POTION_MAX 個まで補充される（拾えない・売れない）
const TOOL_DEFS = {
  potion: { name: '回復薬', desc: 'HPを最大値の50%回復し、状態異常をすべて回復', use: 'potion', amount: 0.5, color: '#e04848', price: 0, fixed: true },
  scroll: { name: '帰還の巻物', desc: '使うと即座に城へ帰還', minLv: 2, use: 'return', price: 25 },
  // max: 持てる数の上限（道具欄・所持品・倉庫・遺失物・出撃中に拾った分の合計）
  feather: { name: '不死鳥の羽', desc: '【自動発動】HPが0になった時、その場でHP全快で復活（3個まで持てる）', minLv: 4, use: 'passive', price: 150, max: 3 },
  // キーアイテム：火山・寒冷のボスだけが落とす（拾えるだけで道具欄には入れられない）。鍛冶屋で武器・防具に合成して使う
  keyW: { name: '紅蓮の竜核', desc: '炎竜王が落とす竜の心臓。鍛冶屋で武器に合成すると、魔境の王に本来のダメージを与えられるようになる', use: 'key', key: 'weapon', minLv: 99, price: 300, color: '#ff6a1f', glow: '#ffd23f' },
  keyA: { name: '氷晶の護符', desc: '氷の巨人王が落とす護符。鍛冶屋で防具に合成すると、魔境の王の「滅びの波動」に耐えられるようになる', use: 'key', key: 'armor', minLv: 99, price: 300, color: '#4fb4f0', glow: '#ffffff' },
};

// キーアイテムを合成した武器・防具には印が付く
const KEY_SYNTH_COST = 500;
const KEYED_MARK = { weapon: '【破魔】', armor: '【守護】' };
const KEYED_DESC = {
  weapon: '破魔：魔境の王に本来のダメージを与えられる（無いとダメージが1/10000になる）',
  armor: '守護：魔境の王の「滅びの波動」に耐えられる',
};
// 道具欄は3つで固定：1は回復薬、2は帰還の巻物、3は不死鳥の羽
const TOOL_SLOT_BASES = ['potion', 'scroll', 'feather'];
function toolSlotFor(base) { return TOOL_SLOT_BASES.indexOf(base); }
function emptyTools() { return TOOL_SLOT_BASES.map(() => null); }

// 所持品にある帰還の巻物・不死鳥の羽を、それぞれの道具欄へまとめて入れる（ロック中のものも入れる）
// 持っている道具の合計数（上限の判定用）。出撃中は拾った袋の中も数える
function ownedToolCount(base) {
  const lists = [S.equip.tools, S.inv, S.storage, S.pile ? S.pile.items : []];
  if (typeof G !== 'undefined' && G && G.bag) lists.push(G.bag);
  let n = 0;
  for (const list of lists) for (const it of list) if (it && it.kind === 'tool' && it.base === base) n += it.count;
  return n;
}

// 上限を超えて持っている道具を、倉庫→所持品→遺失物→道具欄の順に減らし、超えた分は売却額をお金にする
function trimToolCaps() {
  for (const base of Object.keys(TOOL_DEFS)) {
    const max = TOOL_DEFS[base].max;
    if (!max) continue;
    let over = ownedToolCount(base) - max;
    if (over <= 0) continue;
    S.gold += over * TOOL_DEFS[base].price;
    for (const list of [S.storage, S.inv, S.pile ? S.pile.items : [], S.equip.tools]) {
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
  for (let n = 0; n < MAX_RANDOM_EGOS && Math.random() < chance; n++) {
    const pool = Object.keys(EGO_DEFS).filter(k => EGO_DEFS[k].kind === kind && !egos.includes(k));
    if (!pool.length) break;
    egos.push(weightedChoice(pool, k => EGO_DEFS[k].w));
    chance /= 2;
  }
  return egos;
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
  const tools = Object.keys(TOOL_DEFS).filter(b => !TOOL_DEFS[b].fixed && TOOL_DEFS[b].minLv <= lv);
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

function itemStatText(it) {
  if (it.kind === 'weapon') return `攻撃${round1(it.atk)} / 範囲${round1(it.range)} / 速度${Math.round(it.speed * 100) / 100}回/秒`;
  if (it.kind === 'armor') {
    const pct = Math.round((it.spd - 1) * 10000) / 100;
    return `HP+${round1(it.hp)} / 防御${round1(it.def)} / 移動${pct >= 0 ? '+' : ''}${pct}%`;
  }
  return TOOL_DEFS[it.base].desc;
}

function itemDisplayName(it) {
  if (it.kind === 'tool') return `${it.name}×${it.count}`;
  return it.name + (it.synth ? `+${it.synth}` : '') + (it.keyed ? KEYED_MARK[it.kind] : '');
}

function egoText(it) {
  return itemEgos(it).map(e => `【${EGO_DEFS[e].name}】`).join('');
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
function synthRangeGain(base, mat) {
  const r = WEAPON_BASES[base.base].range * (1 + 0.02 * (base.tier - 1));
  const own = Math.max(0, r - SYNTH_RANGE_BASE) * 0.03;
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
    keyRes: 10000, regen: 0.001, special: { name: '滅びの波動', every: [10, 14], charge: 2, radius: 110, noKeyDmg: 30000, keyAtkMul: 1.5 } },
  // 魔境の王の第2段階。phase2 のボスは祭壇には直接現れない
  { name: '魔境の王・真の姿', tpl: 'demon', lv: 10, env: [], boss: 'temperate', phase2: true, pal: { p: '#8a1a2a', q: '#14060a', e: '#ffef5a' }, scale: 3.0, speed: 36, range: 14, interval: 1.1, hpMul: 24, atkMul: 2.2, sight: 180,
    keyRes: 10000, regen: 0.001, special: { name: '終焉の波動', every: [7, 10], charge: 1.6, radius: 130, noKeyDmg: 30000, keyAtkMul: 1.7 },
    // 普通の攻撃のたびに、重み w でどれかを選ぶ。effect はその攻撃に付く状態異常、fx は飛んでくる弾の見た目
    attacks: [
      { name: '真魔の爪', w: 4 },
      { name: '猛毒の瘴気', w: 2, effect: 'poison', fx: 'poison' },
      { name: '獄炎', w: 2, effect: 'fire', fx: 'fire' },
      { name: '氷獄の刃', w: 2, effect: 'ice', fx: 'ice' },
    ] },
];

// ボスを仲間にできるのは、ティア11のムチ（魔王のムチ）で攻撃した時だけ。確率は普通の敵よりずっと低い
// 魔境の王は第2段階を倒した時に判定し、成功したら第1段階か第2段階のどちらかが仲間になる（第2段階はその BOSS_TAME_RARE の割合）
const BOSS_TAME_TIER = 11;
const BOSS_TAME_CHANCE = 0.01;
const BOSS_TAME_RARE = 0.2;
function bossTameChance(whipTier) { return whipTier >= BOSS_TAME_TIER ? BOSS_TAME_CHANCE : 0; }

const ATTACK_NAMES = {
  'スライム': '体当たり', 'コウモリ': '噛みつき', 'ポイズンスライム': '毒の体当たり', 'ユキダマ': '氷の体当たり',
  'ゴブリン': '棍棒攻撃', 'アイスバット': '凍える噛みつき', 'ファイアスライム': '炎の体当たり', '大蜘蛛': '粘着糸',
  'オオカミ': '噛みつき', 'スケルトン': '骨の剣', '毒サソリ': '毒針', 'サラマンダー': '火炎弾',
  'オーク': '斧の一撃', 'イエティ': '凍てつく拳', 'ヘルハウンド': '炎の牙', '魔導士': '魔法弾',
  '氷の精霊': '氷の魔法', '炎の魔導士': '炎の魔法', 'ゴーレム': '岩の拳', 'アイスゴーレム': '氷塊の拳',
  '溶岩ゴーレム': '溶岩の拳', 'デーモン': '魔爪', 'ドラゴン': '火炎ブレス', 'フロストドラゴン': '吹雪のブレス', 'レッドドラゴン': '業火のブレス', 'フェアリー': '妖精の一撃',
  '氷の巨人王': '氷河の鉄槌', '炎竜王': '煉獄のブレス', '魔境の王': '魔王の爪', '魔境の王・真の姿': '真魔の爪',
};
const EFFECT_NAMES = { poison: '毒', sticky: 'ねばねば', ice: '凍傷', fire: '熱い' };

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
  return { maxHp: Math.round(pet.hp), atk: pet.atk, def: pet.def, range: d.range, interval: d.interval, speed: petSpeed(pet), heal: d.heal || null };
}

// 回復役の1回の回復量
function healAmount(atk, heal) { return Math.max(1, Math.round(atk * heal.pow)); }

// 移動速度は勇者の基本の速さに対する割合で表す
function petSpeedPct(speed) { return round1(speed / BASE_SPEED * 100); }

function petStatText(pet) {
  const ps = petStats(pet);
  return `HP${ps.maxHp} / 攻撃${round1(ps.atk)} / 防御${round1(ps.def)} / 範囲${ps.range} / 移動${petSpeedPct(ps.speed)}%` +
    (ps.heal ? ` / 回復${healAmount(ps.atk, ps.heal)}（${ps.heal.interval}秒ごと）` : '');
}

// 増えた量を返す
function growPet(pet, e) {
  const gain = { hp: e.maxHp * PET_GROW_RATE, atk: e.atk * PET_GROW_RATE, def: e.edef * PET_GROW_RATE, spd: e.d.speed * PET_GROW_RATE };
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
  if (!S.bossWhip && [S.equip.weapon, ...S.inv, ...S.storage, ...(S.pile ? S.pile.items : [])]
    .some(it => it && it.base === 'whip' && it.tier >= BOSS_TAME_TIER)) S.bossWhip = true;
  return !!S.bossWhip;
}

// ムチを手にしたことがあれば、ペットのフィルタを出す
function knowsTaming() {
  return S.ranchUnlocked || [S.equip.weapon, ...S.inv, ...S.storage].some(it => it && it.base === 'whip');
}

// 旧データ：Lv制だったペットを、そのLvの強さの能力値に置き換える
function migratePet(pet) {
  if (!pet || pet.lv === undefined) return pet;
  return Object.assign(makePet(pet.idx, 1 + 0.12 * (pet.lv - 1)), { name: pet.name });
}

// ---------- 状態異常 ----------
const STATUS_DEFS = {
  poison: { name: '毒', color: '#d08cff' },
  sticky: { name: 'ねばねば', color: '#d9b38c' },
  cold: { name: '寒い', color: '#8fc8ff' },
  frost: { name: '凍傷', color: '#c8f0ff' },
  hot: { name: '熱い', color: '#ffa54a' },
  heat: { name: '熱中症', color: '#ff6a4a' },
};

// ---------- 行動タスク ----------
const HP_STEPS = [10, 20, 30, 40, 50, 60, 70, 80, 90];

// 数値で比べる条件。キーは `${type}_${le|ge}_${値}`（例：hp_le_50, area_ge_3）
const NUM_CONDS = {
  hp: { name: 'HP', values: HP_STEPS, unit: '%', def: 50, label: (v, op) => `HPが${v}%${op === 'le' ? '以下' : '以上'}` },
  gold: { name: '稼いだゴールド', values: [10, 20, 50, 100, 200, 500, 1000, 2000, 5000], unit: 'ゴールド', def: 100, label: (v, op) => `稼いだゴールドが${v}${op === 'le' ? '以下' : '以上'}` },
  items: { name: '拾った装備', values: [1, 2, 3, 5, 10, 15, 20, 30], unit: '個', def: 5, label: (v, op) => `拾った装備が${v}個${op === 'le' ? '以下' : '以上'}` },
  kills: { name: '倒した敵', values: [1, 3, 5, 10, 20, 30, 50, 100], unit: '体', def: 10, label: (v, op) => `倒した敵が${v}体${op === 'le' ? '以下' : '以上'}` },
  area: { name: '今いるエリア', values: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], fmt: v => `Lv${v}`, def: 3, label: (v, op) => `今いるエリアがLv${v}${op === 'le' ? '以下' : '以上'}` },
  pet: { name: 'ペットとの距離', values: [1, 2, 3, 5, 8, 12, 20], unit: '歩', def: 5, within: true, label: (v, op) => `ペットとの距離が${v}歩${op === 'le' ? '以内' : '以上'}` },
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
    inrange: '攻撃範囲内に敵',
    inrange_item: '攻撃範囲内にアイテム',
    inrange_any: '攻撃範囲内に敵かアイテム',
    see_enemy: '視界内に敵',
    see_item: '視界内にアイテム',
    see_any: '視界内に敵かアイテム',
    pile_taken: '遺失物を拾った',
    revived: '不死鳥の羽が発動した',
    always: '無条件',
  }[key] || key;
}

// 行動で指定できる方角（DIRS の16方位のうち8方位）
const MOVE_DIRS = [0, 2, 4, 6, 8, 10, 12, 14];

// 「〜の果て」：各地の奥地（ボスの祭壇）へ向かう。探索の最深がLv10になると選べるようになる
// 東西の果ては同じ魔境の最奥につながっているので、東なら東回り・西なら西回りで向かう（sign）
const END_KEYS = ['n', 's', 'e', 'w'];
const END_DIRS = {
  n: { name: '北の果て', lair: 'cold' },
  s: { name: '南の果て', lair: 'hot' },
  e: { name: '東の果て', lair: 'temperate', sign: 1 },
  w: { name: '西の果て', lair: 'temperate', sign: -1 },
};
function endsUnlocked() { return S.stats.maxLv >= 10; }

// A〜C は自由なパターン、R は帰城。出撃時は A から始まる
const PATTERN_KEYS = ['A', 'B', 'C', 'R'];
function patternName(k) { return k === 'R' ? '帰城' : `パターン${k}`; }
function patternShort(k) { return k === 'R' ? '帰城' : k; }

function actLabel(key) {
  if (key === 'castle') return '城に向かって進む';
  if (key.startsWith('pat_')) return `${patternName(key.slice(4))}の行動を開始する`;
  if (key === 'pile') return '遺失物に向かって進む';
  if (key === 'move') return 'ターゲットに向かって進む';
  if (key === 'attack') return 'ターゲットを攻撃';
  if (key === 'roam') return '周辺を散策する';
  if (key === 'wait') return '待つ';
  if (key.startsWith('dir_')) return `${DIRS[+key.slice(4)]}に向かって進む`;
  if (key.startsWith('end_')) return `${END_DIRS[key.slice(4)].name}に向かって進む`;
  if (key.startsWith('tool_')) {
    const base = TOOL_SLOT_BASES[+key.slice(5)];
    return base ? `${TOOL_DEFS[base].name}を使う` : `道具${+key.slice(5) + 1}を使用`;
  }
  return key;
}

// 「ペットとの距離」はペット自身がターゲットになる
function condHasTarget(cond) {
  return cond.startsWith('inrange') || cond.startsWith('see_') || cond.startsWith('pet_');
}

// 無意味な組み合わせなら理由を返す（グレーアウト＆実行時スキップ）
// pileTaken: 出撃中に遺失物を拾ったか / pat: そのタスクが属するパターン
function ruleIssue(rule, equip, pileTaken, pat) {
  const { cond, act } = rule;
  if (rule.off) return '無効化しているため、この行は無視されます';
  if (act === 'wait' || cond.startsWith('pet_')) {
    if (!S.pets.length) return 'ペットがいないため、この行は無視されます';
    if (G && G.pets.length && G.pets.every(pt => pt.dead)) return 'ペットが全員倒れて城に戻ったため、この行は無視されます';
  }
  if (act.startsWith('pat_')) {
    const to = act.slice(4);
    if (to === pat) return `${patternName(to)}の中なので、すでに開始済みです。この行は無視されます`;
    if (!enabledRules(to).length) return `${patternName(to)}に有効なタスクが無いため、この行は無視されます`;
  }
  if ((act === 'move' || act === 'attack') && !condHasTarget(cond)) {
    return 'この条件にはターゲットが無いため、この行は無視されます';
  }
  if (act === 'attack' && (cond === 'see_item' || cond === 'inrange_item')) {
    return 'アイテムは攻撃できないため、この行は無視されます';
  }
  if (act === 'attack' && cond.startsWith('pet_')) {
    return 'ペットは攻撃できないため、この行は無視されます';
  }
  if (act === 'pile' && !S.pile) {
    return '遺失物が無いため、この行は無視されます';
  }
  if (cond === 'pile_taken' && !S.pile && !pileTaken) {
    return '回収する遺失物が無いため、この行は無視されます';
  }
  if (act.startsWith('tool_')) {
    const n = +act.slice(5);
    const t = equip.tools[n];
    if (!t) return `道具欄${n + 1}が空のため、この行は無視されます`;
    if (TOOL_DEFS[t.base].use === 'passive') return `${t.name}は自動発動の道具のため、この行は無視されます`;
  }
  return null;
}

function defaultRules(k) {
  if (k === 'A') {
    return [
      { cond: 'revived', act: 'pat_R' },
      { cond: 'hp_le_50', act: 'pat_R' },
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
      { cond: 'hp_le_50', act: 'pat_R' },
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
  if (!enabledRules('R').length) return ['帰城の有効なタスクが1つもありません。「無条件 → 城に向かって進む」を追加するか、無効化を解除してください。'];
  const issues = [];
  if (!list.some(r => !r.off && r.act === 'castle')) {
    issues.push('帰城のタスクに有効な「城に向かって進む」がありません。');
  }
  const homeIdx = list.findIndex(r => !r.off && r.cond === 'always' && r.act === 'castle');
  if (list.some(r => !r.off && r.act === 'castle') && homeIdx < 0) {
    issues.push('「無条件 → 城に向かって進む」がないため、どの条件にも当てはまらないと立ち止まってしまいます。');
  }
  list.forEach((r, i) => {
    if (r.off || r.cond !== 'always' || (homeIdx >= 0 && i > homeIdx)) return;
    if (r.act.startsWith('dir_') || r.act.startsWith('end_') || r.act === 'roam' || (r.act === 'wait' && S.pets.length)) {
      issues.push(`${i + 1}番目「${condLabel(r.cond)} → ${actLabel(r.act)}」が常に実行されるため、城に向かいません。`);
    } else if (r.act.startsWith('pat_') && r.act !== 'pat_R' && enabledRules(r.act.slice(4)).length) {
      issues.push(`${i + 1}番目「${condLabel(r.cond)} → ${actLabel(r.act)}」で、すぐに別のパターンへ切り替わってしまいます。`);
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
    pile: null,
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
    goalsDone: [], // 達成済みの目標（GOALS の文）。新しいデータでは最初の達成からお知らせする
    autoSortie: false, // 連続出撃
    autoSynth: false, // 自動合成
    message: { type: 'info', text: `ようこそ！ 最初は武器も防具もありません。城の近くでアイテムを拾い集めましょう。道具1の回復薬は、城に戻るたびに${POTION_MAX}個まで補充されます。行動タスクを整えたら「城の外へ出撃する」を押してください。北は寒冷地帯、南は火山地帯です。` },
  };
  refillPotion();
  if (TEST_START) applyTestStart();
}

// ===== 一時的なテスト用の初期装備（確認が終わったら TEST_START を false にするか、この部分を消す） =====
// 新しく始めた時（データ初期化を含む）に、オリハルコンの弓+50・オリハルコンの板金鎧+50（防寒・耐熱）・不死鳥の羽（上限の3個）を持たせる
const TEST_START = true;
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
  if (S.pile) {
    S.pile.items.filter(gone).forEach(refund);
    S.pile.items = S.pile.items.filter(it => !gone(it));
    if (!S.pile.items.length) S.pile = null;
  }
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
// 旧データ：武器と防具で違っていた装備名の頭を、共通の言葉へ付け替える（出撃中のデータも含め、セーブ内の装備をすべて探す）
function migrateItemNames() {
  const seen = new Set();
  const walk = o => {
    if (!o || typeof o !== 'object' || seen.has(o)) return;
    seen.add(o);
    if ((o.kind === 'weapon' || o.kind === 'armor') && typeof o.name === 'string' && o.tier >= 1) {
      const old = OLD_PREFIX[o.kind][o.tier - 1], now = TIER_PREFIX[o.tier - 1];
      if (old && old !== now && o.name.startsWith(old)) o.name = now + o.name.slice(old.length);
    }
    for (const v of Object.values(o)) walk(v);
  };
  walk(S);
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
  move(S.pile);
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
      // 仲間にしたペットは倒したことがある扱い
      for (const pet of [...S.pets, ...(S.ranch ? S.ranch.pets : [])]) markDefeated(pet.idx);
      if (!S.patterns) {
        // 旧データ：1つだったタスク一覧をパターンAへ移し、帰還は帰城パターンに任せる
        S.patterns = defaultPatterns();
        S.patterns.A = S.rules.map(r => r.act === 'castle' ? { cond: r.cond, act: 'pat_R' } : r);
        delete S.rules;
      }
      // 廃止したエゴ（範囲攻撃など）を所持品・装備・遺失物から取り除く
      const owned = [...S.inv, ...S.storage, S.equip.weapon, S.equip.armor, ...(S.pile ? S.pile.items : [])];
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
        const armors = [...S.inv, ...S.storage, S.equip.armor, ...(S.pile ? S.pile.items : [])];
        for (const it of armors) if (it && it.kind === 'armor') it.spd = Math.min(it.spd, ARMOR_BASES[it.base].spd + 0.1);
      }
      migrateMapSize();
      migrateItemNames();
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

// 倒れた扱い：装備は現在地にドロップ（最新の1か所のみ保持）、持ち帰り前の入手品とお金は消滅。回復薬は落とさず補充される
// 序盤（このLv以下のエリア）で倒れた時は、遺失物を持ち帰るまで弱い敵しか現れないようにして、取り戻しやすくする
const WEAK_PILE_LV = 3;

function applyDeath(x, y) {
  const dropped = equippedList();
  if (dropped.length) S.pile = { x, y, items: dropped, weak: infoAt(x, y).lv <= WEAK_PILE_LV };
  S.equip = { weapon: null, armor: null, tools: [S.equip.tools[0], ...emptyTools().slice(1)] };
  refillPotion();
  S.stats.deaths++;
  return dropped;
}
