'use strict';

// ---------- アイテム ----------
const TIER_COLORS = ['#b07a45', '#d07a38', '#8d949c', '#c4ccd6', '#eef2f7', '#f2c230', '#5fe0e8', '#b05cf0', '#e04848', '#fff3a0'];
const TIER_DARK = ['#6b4423', '#8a4c1e', '#5c636b', '#8a939e', '#aab4c0', '#b08a18', '#2fa0a8', '#7530b0', '#9a2525', '#d4b840'];
const WEAPON_PREFIX = ['木の', '銅の', '鉄の', '鋼の', '銀の', '黄金の', 'ミスリルの', '魔晶の', '竜牙の', '神々の'];
const ARMOR_PREFIX = ['ぼろの', '丈夫な', '鉄縁の', '鋼の', '銀の', '黄金の', 'ミスリルの', '魔晶の', '竜鱗の', '神々の'];

const WEAPON_BASES = {
  dagger: { name: '短剣', atk: 0.7, range: 10, speed: 2.2 },
  sword: { name: '剣', atk: 1.0, range: 14, speed: 1.4 },
  spear: { name: '槍', atk: 1.05, range: 26, speed: 1.0 },
  axe: { name: '斧', atk: 1.6, range: 12, speed: 0.75 },
  bow: { name: '弓', atk: 0.75, range: 80, speed: 0.9, proj: 'arrow' },
  staff: { name: '杖', atk: 1.1, range: 62, speed: 0.7, proj: 'magic' },
};

// ego: その防具に必ず付く特殊能力
const ARMOR_BASES = {
  cloth: { name: '布の服', hp: 0.6, def: 0.4, spd: 1.08, color: '#c9b79c', dark: '#8f7d62' },
  robe: { name: 'ローブ', hp: 0.9, def: 0.5, spd: 1.12, color: '#4a5bd1', dark: '#2e3a8f' },
  leather: { name: '革の鎧', hp: 1.0, def: 0.9, spd: 1.0, color: '#9a6236', dark: '#6b4423' },
  chain: { name: '鎖かたびら', hp: 1.2, def: 1.2, spd: 0.93, metal: true },
  plate: { name: '板金鎧', hp: 1.5, def: 1.7, spd: 0.82, metal: true },
  fur: { name: '毛皮のコート', hp: 1.1, def: 0.8, spd: 0.95, color: '#a07850', dark: '#6b4a2b', trim: '#f4efe6', ego: 'coldRes' },
  flame: { name: '耐火のマント', hp: 0.9, def: 0.9, spd: 1.0, color: '#c83c3c', dark: '#8a2424', trim: '#ffd23f', ego: 'heatRes', robe: true },
};

const EGO_DEFS = {
  vision: { name: '視界上昇', desc: '視界+40', kind: 'armor', w: 3 },
  coldRes: { name: '防寒', desc: '「寒い」「凍傷」にならない', kind: 'armor', w: 3 },
  heatRes: { name: '耐熱', desc: '「熱い」「熱中症」にならない', kind: 'armor', w: 3 },
  flee: { name: '逃げ足', desc: '近くに敵がいると移動速度+30%', kind: 'armor', w: 3 },
  regen: { name: '治癒', desc: '3秒ごとにHPを最大値の3%回復', kind: 'armor', w: 1 },
  area: { name: '範囲攻撃', desc: '攻撃範囲内の敵全てに攻撃', kind: 'weapon', w: 1 },
};
const EGO_CHANCE = 0.15;

const TOOL_DEFS = {
  herb: { name: '薬草', desc: 'HPを30回復', minLv: 1, use: 'heal', amount: 30, price: 4 },
  potion: { name: '回復薬', desc: 'HPを最大値の40%回復', minLv: 3, use: 'healPct', amount: 0.4, color: '#e04848', price: 12 },
  hipotion: { name: '上級回復薬', desc: 'HPを最大値の70%回復', minLv: 5, use: 'healPct', amount: 0.7, color: '#4a7bd1', price: 30 },
  elixir: { name: 'エリクサー', desc: 'HPを全回復', minLv: 8, use: 'healPct', amount: 1, color: '#f2c230', price: 100 },
  panacea: { name: '万能薬', desc: '状態異常をすべて回復', minLv: 2, use: 'cure', color: '#5ad15a', price: 20 },
  scroll: { name: '帰還の巻物', desc: '使うと即座に城へ帰還', minLv: 2, use: 'return', price: 25 },
  feather: { name: '不死鳥の羽', desc: '【自動発動】HPが0になった時、その場でHP全快で復活', minLv: 4, use: 'passive', price: 150 },
};

function toolWeight(base, lv) {
  switch (base) {
    case 'herb': return lv <= 4 ? 10 : 3;
    case 'potion': return 7;
    case 'hipotion': return 5;
    case 'elixir': return 2;
    case 'panacea': return 4;
    case 'scroll': return 4;
    case 'feather': return 1.5;
  }
  return 1;
}

function nextUid() { return S.uid++; }
function rollQuality() { return rand(0.85, 1.2); }
function qualityMark(q) { return q >= 1.12 ? '★' : ''; }
function round1(v) { return Math.round(v * 10) / 10; }

function rollEgos(kind, base, allowRandom) {
  const egos = [];
  if (kind === 'armor' && ARMOR_BASES[base].ego) egos.push(ARMOR_BASES[base].ego);
  if (allowRandom && Math.random() < EGO_CHANCE) {
    const pool = Object.keys(EGO_DEFS).filter(k => EGO_DEFS[k].kind === kind && !egos.includes(k));
    if (pool.length) egos.push(weightedChoice(pool, k => EGO_DEFS[k].w));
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
    egos: rollEgos('weapon', base, allowEgo), synth: 0, locked: false,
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
    egos: rollEgos('armor', base, allowEgo), synth: 0, locked: false,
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
  const k = Math.random();
  if (k < 0.3) return makeWeapon(choice(Object.keys(WEAPON_BASES)), tier);
  if (k < 0.6) {
    let base;
    if (env === 'cold' && Math.random() < 0.35) base = 'fur';
    else if (env === 'hot' && Math.random() < 0.35) base = 'flame';
    else base = choice(Object.keys(ARMOR_BASES));
    return makeArmor(base, tier);
  }
  const bases = Object.keys(TOOL_DEFS).filter(b => TOOL_DEFS[b].minLv <= lv);
  const base = weightedChoice(bases, b => toolWeight(b, lv));
  return makeTool(base, base === 'herb' ? randInt(1, 2) : 1);
}

function itemEgos(it) { return it.egos || []; }
function hasEgo(it, ego) { return !!it && itemEgos(it).includes(ego); }

function itemStatText(it) {
  if (it.kind === 'weapon') return `攻撃${round1(it.atk)} / 範囲${round1(it.range)} / 速度${it.speed}回/秒`;
  if (it.kind === 'armor') {
    const pct = round1((it.spd - 1) * 100);
    return `HP+${round1(it.hp)} / 防御${round1(it.def)} / 移動${pct >= 0 ? '+' : ''}${pct}%`;
  }
  return TOOL_DEFS[it.base].desc;
}

function itemDisplayName(it) {
  if (it.kind === 'tool') return `${it.name}×${it.count}`;
  return it.name + (it.synth ? `+${it.synth}` : '');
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
function synthCost(base, mat) {
  return Math.round(15 * Math.pow(1.5, mat.tier - 1) * (1 + 0.2 * (base.synth || 0)));
}

// 素材の性能の10%を合成元に加算（エゴは引き継がない）
function synthResult(base, mat) {
  const r = Object.assign({}, base);
  if (base.kind === 'weapon') {
    r.atk = round1(base.atk + mat.atk * 0.1);
    r.range = round1(base.range + mat.range * 0.1);
    r.speed = Math.round((base.speed + mat.speed * 0.1) * 100) / 100;
  } else {
    r.hp = round1(base.hp + mat.hp * 0.1);
    r.def = round1(base.def + mat.def * 0.1);
    r.spd = Math.round((base.spd + (mat.spd - 1) * 0.1) * 1000) / 1000;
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
  { name: 'ドラゴン', tpl: 'dragon', lv: 10, env: ['temperate', 'hot'], pal: { p: '#d94a2b', q: '#8a2a18', e: '#ffef5a', w: '#f2c230' }, scale: 1.5, speed: 34, range: 35, interval: 1.5, hpMul: 1.6, atkMul: 1.3, sight: 160, ranged: 'fire', effect: 'fire' },
  { name: 'フロストドラゴン', tpl: 'dragon', lv: 10, env: ['cold'], pal: { p: '#6fb8e8', q: '#2a5a8a', e: '#ffffff', w: '#e0f4ff' }, scale: 1.5, speed: 34, range: 35, interval: 1.5, hpMul: 1.6, atkMul: 1.3, sight: 160, ranged: 'ice', effect: 'ice' },
];

const ATTACK_NAMES = {
  'スライム': '体当たり', 'コウモリ': '噛みつき', 'ポイズンスライム': '毒の体当たり', 'ユキダマ': '氷の体当たり',
  'ゴブリン': '棍棒攻撃', 'アイスバット': '凍える噛みつき', 'ファイアスライム': '炎の体当たり', '大蜘蛛': '粘着糸',
  'オオカミ': '噛みつき', 'スケルトン': '骨の剣', '毒サソリ': '毒針', 'サラマンダー': '火炎弾',
  'オーク': '斧の一撃', 'イエティ': '凍てつく拳', 'ヘルハウンド': '炎の牙', '魔導士': '魔法弾',
  '氷の精霊': '氷の魔法', '炎の魔導士': '炎の魔法', 'ゴーレム': '岩の拳', 'アイスゴーレム': '氷塊の拳',
  '溶岩ゴーレム': '溶岩の拳', 'デーモン': '魔爪', 'ドラゴン': '火炎ブレス', 'フロストドラゴン': '吹雪のブレス',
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

function condLabel(key) {
  if (key.startsWith('hp_')) {
    const [, op, v] = key.split('_');
    return `HPが${v}%${op === 'le' ? '以下' : '以上'}`;
  }
  return {
    inrange: '攻撃範囲内に敵',
    see_enemy: '視界内に敵',
    see_item: '視界内にアイテム',
    see_any: '視界内に敵かアイテム',
    pile_taken: '遺失物を拾った',
    always: '無条件',
  }[key] || key;
}

function actLabel(key) {
  if (key === 'castle') return '城に向かって進む';
  if (key === 'pile') return '遺失物に向かって進む';
  if (key === 'move') return 'ターゲットに向かって進む';
  if (key === 'attack') return 'ターゲットを攻撃';
  if (key.startsWith('dir_')) return `${DIRS[+key.slice(4)]}に向かって進む`;
  if (key.startsWith('tool_')) return `道具${+key.slice(5) + 1}を使用`;
  return key;
}

function condHasTarget(cond) {
  return cond === 'inrange' || cond === 'see_enemy' || cond === 'see_item' || cond === 'see_any';
}

// 無意味な組み合わせなら理由を返す（グレーアウト＆実行時スキップ）
// pileTaken: 出撃中に遺失物を拾ったか
function ruleIssue(rule, equip, pileTaken) {
  const { cond, act } = rule;
  if ((act === 'move' || act === 'attack') && !condHasTarget(cond)) {
    return 'この条件にはターゲットが無いため、この行は無視されます';
  }
  if (act === 'attack' && cond === 'see_item') {
    return 'アイテムは攻撃できないため、この行は無視されます';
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

function defaultRules() {
  return [
    { cond: 'hp_le_40', act: 'tool_0' },
    { cond: 'hp_le_20', act: 'castle' },
    { cond: 'pile_taken', act: 'castle' },
    { cond: 'inrange', act: 'attack' },
    { cond: 'see_enemy', act: 'move' },
    { cond: 'see_item', act: 'move' },
    { cond: 'always', act: 'pile' },
    { cond: 'always', act: 'dir_4' },
  ];
}

const MAX_RULES = 12;

// ---------- セーブ ----------
const SAVE_KEY = 'dotquest_save_v1';
let S = null;

function newSave() {
  S = {
    uid: 1,
    gold: 0,
    rules: defaultRules(),
    equip: { weapon: null, armor: null, tools: [null, null, null, null, null] },
    inv: [],
    pile: null,
    stats: { sorties: 0, returns: 0, deaths: 0, kills: 0, maxLv: 1 },
    sortie: null,
    lastDeath: null,
    message: { type: 'info', text: 'ようこそ！ 最初は武器も防具も道具もありません。城の近くでアイテムを拾い集めましょう。行動タスクを整えたら「城の外へ出撃する」を押してください。北は寒冷地帯、南は火山地帯です。' },
  };
}

function saveGame() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) { /* 保存不可の環境では無視 */ }
}

function loadGame() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (s && Array.isArray(s.rules) && s.equip) {
      S = s;
      if (typeof S.gold !== 'number') S.gold = 0;
      return;
    }
  } catch (e) { /* 壊れたデータは作り直す */ }
  newSave();
}

function addToInventory(it) {
  if (it.kind === 'tool') {
    const same = S.inv.find(x => x.kind === 'tool' && x.base === it.base);
    if (same) { same.count += it.count; same.locked = same.locked || it.locked; return; }
  }
  S.inv.push(it);
}

function equippedList() {
  return [S.equip.weapon, S.equip.armor, ...S.equip.tools].filter(Boolean);
}

// 倒れた扱い：装備は現在地にドロップ（最新の1か所のみ保持）、持ち帰り前の入手品とお金は消滅
function applyDeath(x, y) {
  const dropped = equippedList();
  if (dropped.length) S.pile = { x, y, items: dropped };
  S.equip = { weapon: null, armor: null, tools: [null, null, null, null, null] };
  S.stats.deaths++;
  return dropped;
}
