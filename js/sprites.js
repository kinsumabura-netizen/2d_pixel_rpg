'use strict';

const OUTLINE = '#1b1b2f';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

function makeSprite(rows, pal) {
  const h = rows.length, w = rows[0].length;
  const c = makeCanvas(w, h);
  const x = c.getContext('2d');
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const ch = rows[j][i];
      if (ch === '.' || !pal[ch]) continue;
      x.fillStyle = pal[ch];
      x.fillRect(i, j, 1, 1);
    }
  }
  return c;
}

function flipSprite(src) {
  const c = makeCanvas(src.width, src.height);
  const x = c.getContext('2d');
  x.translate(src.width, 0);
  x.scale(-1, 1);
  x.drawImage(src, 0, 0);
  return c;
}

function tintSprite(src, color) {
  const c = makeCanvas(src.width, src.height);
  const x = c.getContext('2d');
  x.drawImage(src, 0, 0);
  x.globalCompositeOperation = 'source-in';
  x.fillStyle = color;
  x.fillRect(0, 0, c.width, c.height);
  return c;
}

// 右向き・2フレーム × 左右反転 × 被弾用の白シルエット
function makeDirectional(frames) {
  const r = frames;
  const l = frames.map(flipSprite);
  return { r, l, rw: r.map(f => tintSprite(f, '#ffffff')), lw: l.map(f => tintSprite(f, '#ffffff')) };
}

// ---------- プレイヤー ----------
const PLAYER_BASE = [
  '...kkkkk....',
  '..khhhhhk...',
  '.khhhhhhhk..',
  '.khhhsssssk.',
  '.khhsssksk..',
  '..khssssssk.',
  '...kssssk...',
  '..kaaaaaak..',
  '.ksabbbbask.',
  '..kaaaaaak..',
];
const PLAYER_LEGS = [
  ['..kak..kak..', '..kk....kk..'],
  ['...kakkak...', '...kk..kk...'],
];

const playerCache = {};
function playerSprites(armorColor) {
  if (playerCache[armorColor]) return playerCache[armorColor];
  const pal = { k: OUTLINE, h: '#7a4a22', s: '#f1c27d', a: armorColor, b: '#c9a227' };
  const frames = PLAYER_LEGS.map(legs => makeSprite(PLAYER_BASE.concat(legs), pal));
  return (playerCache[armorColor] = makeDirectional(frames));
}

function armorColorOf(armor) {
  if (!armor) return '#d9c9a8';
  const b = ARMOR_BASES[armor.base];
  return b.metal ? TIER_COLORS[armor.tier - 1] : b.color;
}

// ---------- 敵 ----------
const ENEMY_TPL = {
  blob: [
    '............',
    '............',
    '............',
    '....kkkk....',
    '...kppppk...',
    '..kpwwpppk..',
    '..kpwppppk..',
    '.kppepppepk.',
    '.kpppppppqk.',
    '.kqppppppqk.',
    '..kqqqqqqk..',
    '...kkkkkk...',
  ],
  bat: [
    '............',
    '............',
    'k...k..k...k',
    'kk..kkkk..kk',
    'kpk.kppk.kpk',
    'kppkpeepkppk',
    'kppppppppppk',
    '.kpkpqqpkpk.',
    '..k.kppk.k..',
    '.....kk.....',
    '............',
    '............',
  ],
  humanoid: [
    '....kkkk....',
    '...kppppk...',
    '..kppppppk..',
    '..kpeppepk..',
    '..kppppppk..',
    '...kpkkpk...',
    '..kqqqqqqk..',
    '.kpkqqqqkpk.',
    '.kpkqqqqkpk.',
    '..kkqqqqkk..',
    '...kqkkqk...',
    '...kk..kk...',
  ],
  spider: [
    '............',
    '............',
    'k..k....k..k',
    '.k..kkkk..k.',
    '..kkppppkk..',
    'kkkpeppepkkk',
    '..kppppppk..',
    '.kkpqqqqpkk.',
    'k..kppppk..k',
    '..k.kkkk.k..',
    '.k........k.',
    '............',
  ],
  beast: [
    '............',
    '............',
    '............',
    '........k.k.',
    'k......kpkpk',
    'kpk...kpppek',
    '.kpkkkppppkk',
    '..kppppppqk.',
    '..kpqqqqqpk.',
    '..kpk...kpk.',
    '..kk.....kk.',
    '............',
  ],
  mage: [
    '.....kk.....',
    '....kqqk....',
    '...kqqqqk...',
    '..kqqqqqqk..',
    '.kkkkkkkkkk.',
    '...kpeepk...',
    '...kppppk...',
    '..kqqqqqqk..',
    '.kqqqwqqqqk.',
    '.kqqqqqqqqk.',
    'kqqqqqqqqqqk',
    'kkkkkkkkkkkk',
  ],
  fairy: [
    '....kkkk....',
    '...kqqqqk...',
    'kk.kqqqqk.kk',
    'kwkkpeepkkwk',
    'kwwkrpprkwwk',
    'kwwwkddkwwwk',
    '.kwkddddkwk.',
    '..kkddddkk..',
    '.kwkddddkwk.',
    '.kwwkddkwwk.',
    '..kk.kk.kk..',
    '............',
  ],
  demon: [
    '..k......k..',
    '..kk.kk.kk..',
    '...kppppk...',
    '..kpeppepk..',
    '..kppppppk..',
    '...kpkkpk...',
    'kk.kqqqqk.kk',
    'kqkpqqqqpkqk',
    'kqkpqqqqpkqk',
    '.kkkqqqqkkk.',
    '...kqkkqk...',
    '...kk..kk...',
  ],
  dragon: [
    '................',
    '...k.......kk...',
    '..kqk.....kppk..',
    '.kqqqk...kppepk.',
    '.kqqqqk.kpppppkk',
    '..kqqqqkpppkkkk.',
    '...kkqppppk.....',
    'k..kpppppppk....',
    'kpkppwwwpppk....',
    '.kpppwwwppk.....',
    '..kkpkkkpk......',
    '...kk...kk......',
  ],
};

const enemyCache = {};
function enemySprites(idx) {
  if (enemyCache[idx]) return enemyCache[idx];
  const d = ENEMY_DEFS[idx];
  const pal = Object.assign({ k: OUTLINE, w: '#ffffff' }, d.pal);
  const base = makeSprite(ENEMY_TPL[d.tpl], pal);
  return (enemyCache[idx] = makeDirectional([base, base]));
}

// 進化したペットの絵に重ねる飾り（'.' 以外の文字で上書きする）
const PET_OVERLAY = {
  // スライムの頭にのせる王冠（c 金・y 金の影・r 宝石）
  crown: [
    '............',
    '..c..cc..c..',
    '..cy.cc.yc..',
    '..crccccrc..',
    '..kyyyyyyk..',
  ],
};
function overlayRows(rows, ov) {
  return rows.map((row, j) => {
    const o = ov[j];
    if (!o) return row;
    return [...row].map((ch, i) => (o[i] && o[i] !== '.' ? o[i] : ch)).join('');
  });
}

// ペットの絵。進化したペットは進化後の色で描く
function petSprites(pet) {
  if (!pet.evolved || !petEvo(pet)) return enemySprites(pet.idx);
  const key = `evo_${pet.idx}_${petEvoStage(pet)}`;
  if (enemyCache[key]) return enemyCache[key];
  const d = ENEMY_DEFS[pet.idx], ev = petEvo(pet);
  const pal = Object.assign({ k: OUTLINE, w: '#ffffff' }, d.pal, ev.pal);
  const rows = ev.overlay ? overlayRows(ENEMY_TPL[d.tpl], PET_OVERLAY[ev.overlay]) : ENEMY_TPL[d.tpl];
  const base = makeSprite(rows, pal);
  return (enemyCache[key] = makeDirectional([base, base]));
}

// ---------- アイテムアイコン（10x10） ----------
const ICON_TPL = {
  sword: ['........kk', '.......kmk', '......kmnk', '.....kmnk.', '.k..kmnk..', '.kkkmnk...', '..kgnk....', '.kwkgk....', 'kwk.kk....', 'kk........'],
  dagger: ['..........', '..........', '......kk..', '.....kmk..', '....kmnk..', '..k.kmk...', '..kkgk....', '..kwkk....', '.kwk......', '.kk.......'],
  spear: ['......kkkk', '......kmmk', '.....kwkmk', '....kwk.kk', '...kwk....', '..kwk.....', '.kwk......', 'kwk.......', 'kk........', '..........'],
  axe: ['..kkk.....', '.kmmmk....', 'kmmmnwk...', 'kmmnkwk...', '.kkk.kwk..', '.....kwk..', '......kwk.', '......kwk.', '.......kwk', '.......kk.'],
  bow: ['..kkk.....', '.kmmmk....', 'kmk..sk...', 'kwk...s...', 'kwk...s...', 'kwk...s...', 'kwk...s...', 'kmk..sk...', '.kmmmk....', '..kkk.....'],
  staff: ['......kk..', '.....kook.', '.....kook.', '....kwkk..', '...kwk....', '...kwk....', '..kwk.....', '..kwk.....', '.kwk......', '.kk.......'],
  whip: ['...kkkk...', '..kmmmmk..', '.kmkkkkmk.', '.kmk..kmk.', '.kmk.kmk..', '..kmkmk...', '...kwk....', '..kwk.....', '.kwk......', '.kk.......'],
  armor: ['..kk..kk..', '.kcckkcck.', 'kcccccccck', 'kckcwwckck', 'kckcccckck', 'kkkcccckkk', '..kcccck..', '..kcddck..', '..kcccck..', '..kkkkkk..'],
  robe: ['..kk..kk..', '.kcckkcck.', 'kcccccccck', 'kckcwwckck', 'kckcccckck', 'kkkcccckkk', '..kcccck..', '.kccddcck.', '.kcccccck.', 'kkkkkkkkkk'],
  potion: ['...kkkk...', '...kwwk...', '....kk....', '...kssk...', '..ksccsk..', '.ksccccsk.', '.kcccccck.', '.kcccccck.', '..kcccck..', '...kkkk...'],
  scroll: ['..........', '.kkkkkkkk.', 'kwwwwwwwwk', '.kppppppk.', '.kpkkkkpk.', '.kppppppk.', '.kpkkkppk.', '.kppppppk.', 'kwwwwwwwwk', '.kkkkkkkk.'],
  feather: ['........kk', '.......kfk', '......kffk', '.....kfyk.', '....kffk..', '...kfyk...', '..kffk....', '..kfk.....', '.kwk......', 'kk........'],
  gem: ['....kk....', '...kwck...', '..kwccck..', '.kwccccck.', 'kcccccccdk', 'kccccccddk', '.kcccccdk.', '..kcccdk..', '...kcdk...', '....kk....'],
  bag: ['...kkkk...', '....kk....', '...kbbk...', '..kbbbbk..', '.kbbbbbbk.', 'kbbbyybbbk', 'kbbbyybbbk', 'kbbbbbbbbk', '.kbbbbbbk.', '..kkkkkk..'],
};

const iconCache = {};
const iconUrlCache = {};

function iconKey(it) {
  if (it.kind === 'tool') return 'tool_' + it.base;
  return `${it.kind}_${it.base}_${it.tier}`;
}

function iconCanvas(it) {
  const key = it === 'bag' ? 'bag' : iconKey(it);
  if (iconCache[key]) return iconCache[key];
  const pal = { k: OUTLINE, w: '#8b5a2b', g: '#f2c230', s: '#f4f4f4', y: '#f2c230' };
  let tpl;
  if (it === 'bag') {
    tpl = ICON_TPL.bag; pal.b = '#a0703c';
  } else if (it.kind === 'weapon') {
    tpl = ICON_TPL[it.base];
    pal.m = TIER_COLORS[it.tier - 1]; pal.n = TIER_DARK[it.tier - 1]; pal.o = TIER_COLORS[it.tier - 1];
    if (it.base === 'bow' || it.base === 'whip') pal.m = it.tier === 1 ? '#b07a45' : TIER_COLORS[it.tier - 1];
  } else if (it.kind === 'armor') {
    const b = ARMOR_BASES[it.base];
    tpl = it.base === 'robe' || b.robe ? ICON_TPL.robe : ICON_TPL.armor;
    if (b.metal) { pal.c = TIER_COLORS[it.tier - 1]; pal.d = TIER_DARK[it.tier - 1]; pal.w = '#ffffff'; }
    else { pal.c = b.color; pal.d = b.dark; pal.w = b.trim || TIER_COLORS[it.tier - 1]; }
  } else {
    const d = TOOL_DEFS[it.base];
    if (d.use === 'key') { tpl = ICON_TPL.gem; pal.c = d.color; pal.d = TIER_DARK[8]; pal.w = d.glow; }
    else if (it.base === 'scroll') { tpl = ICON_TPL.scroll; pal.p = '#f3e6c4'; pal.w = '#b07a45'; }
    else if (it.base === 'feather') { tpl = ICON_TPL.feather; pal.f = '#ff7a2f'; pal.y = '#ffd23f'; pal.w = '#ffe9c2'; }
    else { tpl = ICON_TPL.potion; pal.c = d.color; pal.s = '#dfefff'; pal.w = '#b07a45'; }
  }
  return (iconCache[key] = makeSprite(tpl, pal));
}

function iconUrl(it) {
  const key = it === 'bag' ? 'bag' : iconKey(it);
  if (!iconUrlCache[key]) iconUrlCache[key] = iconCanvas(it).toDataURL();
  return iconUrlCache[key];
}

function spriteUrl(canvas) { return canvas.toDataURL(); }

// ---------- 城 ----------
let castleSprite = null;
function getCastleSprite() {
  if (castleSprite) return castleSprite;
  const c = makeCanvas(72, 64);
  const x = c.getContext('2d');
  const R = (col, a, b, w, h) => { x.fillStyle = col; x.fillRect(a, b, w, h); };
  const wall = '#8c8c96', wallD = '#6c6c76', wallL = '#a8a8b2', roof = '#c03a3a', roofD = '#8a2424';
  // 外壁
  R(OUTLINE, 7, 23, 58, 41);
  R(wall, 8, 24, 56, 39);
  R(wallD, 8, 56, 56, 7);
  for (let i = 0; i < 7; i++) { R(OUTLINE, 8 + i * 8, 19, 6, 6); R(wallL, 9 + i * 8, 20, 4, 4); }
  for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) R(wallD, 10 + i * 9 + (j % 2) * 4, 28 + j * 7, 5, 1);
  // 塔
  for (const tx of [0, 54]) {
    R(OUTLINE, tx, 14, 18, 50);
    R(wallL, tx + 1, 15, 16, 48);
    R(wallD, tx + 12, 15, 5, 48);
    for (let k = 0; k < 9; k++) R(roofD, tx + 1 + k, 13 - k, 16 - k * 2, 1);
    for (let k = 0; k < 9; k++) R(roof, tx + 1 + k, 13 - k, 8 - k, 1);
    R(OUTLINE, tx + 7, 26, 4, 6); R('#ffd86b', tx + 8, 27, 2, 4);
  }
  // 天守
  R(OUTLINE, 23, 6, 26, 22);
  R(wallL, 24, 7, 24, 20);
  R(wallD, 42, 7, 6, 20);
  for (let i = 0; i < 4; i++) { R(OUTLINE, 24 + i * 7, 2, 5, 5); R(wallL, 25 + i * 7, 3, 3, 4); }
  R(OUTLINE, 33, 12, 6, 8); R('#ffd86b', 34, 13, 4, 6);
  // 門
  R(OUTLINE, 28, 40, 16, 24);
  R('#3a2a1c', 29, 42, 14, 22);
  R(OUTLINE, 30, 40, 12, 2);
  R('#5a3f28', 30, 44, 2, 20); R('#5a3f28', 35, 44, 2, 20); R('#5a3f28', 40, 44, 2, 20);
  R('#9c9c9c', 29, 50, 14, 1);
  castleSprite = c;
  return c;
}
