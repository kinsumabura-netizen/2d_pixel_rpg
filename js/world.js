'use strict';

// env: 'cold' / 'hot' は環境による状態異常の原因になる。sev は厳しさ
const BIOMES = {
  grass: { name: T('草原'), colors: ['#6cbf4f', '#64b548'], decor: [['flower', 0.06], ['tuft', 0.12], ['tree', 0.02]] },
  forest: { name: T('森'), colors: ['#438a38', '#3e8134'], decor: [['tree', 0.16], ['tuft', 0.08], ['flower', 0.01]] },
  deepforest: { name: T('深い森'), colors: ['#36732e', '#326b2a'], decor: [['treeD', 0.28], ['tuft', 0.06]] },
  wasteland: { name: T('荒野'), colors: ['#c4a35c', '#bc9a54'], decor: [['rockS', 0.05], ['dead', 0.03], ['cactus', 0.01]] },
  desert: { name: T('砂漠'), colors: ['#d2b874', '#cbb06b'], decor: [['cactus', 0.04], ['rockS', 0.02]] },
  badlands: { name: T('岩石地帯'), colors: ['#8a7a6a', '#827262'], decor: [['rockB', 0.08], ['dead', 0.02]] },
  dark: { name: T('魔境'), colors: ['#4a3d5c', '#433754'], decor: [['crystalP', 0.05], ['dead', 0.04], ['rockV', 0.02]] },
  snow: { name: T('雪原'), colors: ['#e8eff5', '#e0e8ef'], decor: [['pineS', 0.12], ['rockW', 0.02]], env: 'cold', sev: 1 },
  ice: { name: T('氷原'), colors: ['#bfe0f2', '#b4d8ec'], decor: [['crystalI', 0.05], ['pineS', 0.03], ['rockW', 0.02]], env: 'cold', sev: 2 },
  volcano: { name: T('火山地帯'), colors: ['#55413d', '#4d3a37'], decor: [['rockV', 0.05], ['lava', 0.04]], env: 'hot', sev: 1 },
  lava: { name: T('溶岩地帯'), colors: ['#3d2b29', '#362523'], decor: [['rockV', 0.04], ['lava', 0.12]], env: 'hot', sev: 2 },
  // Lv10の奥地（ボスの居場所）。中心の祭壇まわりは arena 色の石畳になる
  abyss: { name: T('魔境の最奥'), colors: ['#2f2340', '#2a1f3a'], arena: ['#4a3f5a', '#433852'], decor: [['crystalP', 0.10], ['dead', 0.05], ['rockV', 0.03]] },
  glacier: { name: T('凍てつく最奥'), colors: ['#9cc6e2', '#93bedb'], arena: ['#d4e6f2', '#cadeec'], decor: [['crystalI', 0.12], ['rockW', 0.03]], env: 'cold', sev: 2 },
  crater: { name: T('灼熱の火口'), colors: ['#2a1a18', '#241614'], arena: ['#5e3a30', '#56342b'], decor: [['lava', 0.20], ['rockV', 0.05]], env: 'hot', sev: 2 },
};

// Lv10の奥地。城から見た位置（マス）で指定する。ボスを置くときは LAIRS の x, y（ワールド座標）が祭壇の位置になる
// 温帯：東西の果て（つながっているので dx = ±MAP_TILES/2 は東の果て＝西の果て）
// 寒冷・火山：城の真北・真南の果て。南北の継ぎ目の近く（LAIR_EDGE_GAP マス以内）は温帯に戻るので、その手前に置く
const LAIR_RADIUS = 22;
const ARENA_RADIUS = 5;
const LAIR_EDGE_GAP = 54;
const LAIRS = [
  { key: 'temperate', biome: 'abyss', dx: MAP_TILES / 2, dy: 0 },
  { key: 'cold', biome: 'glacier', dx: 0, dy: -(MAP_TILES / 2 - LAIR_EDGE_GAP) },
  { key: 'hot', biome: 'crater', dx: 0, dy: MAP_TILES / 2 - LAIR_EDGE_GAP },
].map(l => {
  const tx = ((CASTLE_X / TILE + l.dx) % MAP_TILES + MAP_TILES) % MAP_TILES;
  const ty = ((CASTLE_Y / TILE + l.dy) % MAP_TILES + MAP_TILES) % MAP_TILES;
  return Object.assign(l, { name: BIOMES[l.biome].name, tx, ty, x: (tx + 0.5) * TILE, y: (ty + 0.5) * TILE });
});

// ループを考慮したマス単位の差
function tdelta(a, b) {
  let d = (b - a) % MAP_TILES;
  if (d > MAP_TILES / 2) d -= MAP_TILES;
  else if (d < -MAP_TILES / 2) d += MAP_TILES;
  return d;
}

// (tx, ty) が奥地なら { lair, r（祭壇からの距離） } を返す
function lairAt(tx, ty) {
  for (const l of LAIRS) {
    const r = Math.hypot(tdelta(l.tx, tx), tdelta(l.ty, ty));
    if (r < LAIR_RADIUS + (fbm(tx, ty, 41) - 0.5) * 10) return { lair: l, r };
  }
  return null;
}

function lairAtXY(x, y) {
  return lairAt(Math.floor(wrap(x) / TILE), Math.floor(wrap(y) / TILE));
}
const TEMPERATE_BY_LV = ['grass', 'grass', 'forest', 'deepforest', 'wasteland', 'desert', 'badlands', 'badlands', 'dark', 'dark'];
const PLAZA_COLORS = ['#9b968c', '#928d83'];
const ROAD_COLORS = ['#b8986a', '#b0905f'];

function levelFromDist(dTiles) {
  return clamp(1 + Math.floor((dTiles - 10) / 24), 1, 10);
}

// 北（-）ほど寒く、南（+）ほど暑い。ループの継ぎ目（南北の果て）では温度差がなくなる
function temperature(tx, ty, dy) {
  const ady = Math.abs(dy);
  let t = Math.sign(dy) * clamp((ady - 30) / 90, 0, 1) * clamp((MAP_TILES / 2 - ady) / 18, 0, 1);
  t += (fbm(tx, ty, 31) - 0.5) * 0.5 * clamp(ady / 60, 0, 1);
  return t;
}

function tileInfo(tx, ty) {
  tx = ((Math.floor(tx) % MAP_TILES) + MAP_TILES) % MAP_TILES;
  ty = ((Math.floor(ty) % MAP_TILES) + MAP_TILES) % MAP_TILES;
  const x = (tx + 0.5) * TILE, y = (ty + 0.5) * TILE;
  const dx = wdelta(CASTLE_X, x) / TILE, dy = wdelta(CASTLE_Y, y) / TILE;
  const d = Math.hypot(dx, dy);
  const lv = levelFromDist(d + (fbm(tx, ty, 11) - 0.5) * 20);
  const t = temperature(tx, ty, dy);
  let biome;
  if (t <= -0.35) biome = t <= -0.75 ? 'ice' : 'snow';
  else if (t >= 0.35) biome = t >= 0.75 ? 'lava' : 'volcano';
  else biome = TEMPERATE_BY_LV[lv - 1];
  let kind = 'biome';
  if (d < 7) kind = 'plaza';
  else if ((Math.abs(dx) < 1 || Math.abs(dy) < 1) && d < 36 + fbm(tx, ty, 21) * 10) kind = 'road';
  const la = lairAt(tx, ty);
  const natural = biome; // 奥地でなかった場合の地形（見つける前のミニマップに使う）
  let lair = null;
  if (la) {
    lair = la.lair.key;
    biome = la.lair.biome;
    if (la.r < ARENA_RADIUS) kind = 'arena';
  }
  const b = BIOMES[biome];
  return { kind, lv, d, tx, ty, biome, env: b.env || null, sev: b.sev || 0, lair, natural };
}

function infoAt(x, y) {
  return tileInfo(Math.floor(wrap(x) / TILE), Math.floor(wrap(y) / TILE));
}

function levelAt(x, y) {
  return infoAt(x, y).lv;
}

// ---------- 地形の装飾 ----------
function R(x, col, a, b, w, h) { x.fillStyle = col; x.fillRect(a, b, w, h); }

function drawFlower(x, px, py, h) {
  const cols = ['#ffffff', '#ffd23f', '#ff7aa8', '#8fb8ff'];
  const col = cols[Math.floor(h * 4)];
  const ox = px + 4 + Math.floor(h * 7), oy = py + 4 + Math.floor((h * 13) % 7);
  R(x, col, ox, oy - 1, 1, 1); R(x, col, ox - 1, oy, 3, 1); R(x, col, ox, oy + 1, 1, 1);
  R(x, '#ffef5a', ox, oy, 1, 1);
}
function drawTuft(x, px, py, h, col) {
  const ox = px + 3 + Math.floor(h * 9), oy = py + 5 + Math.floor((h * 17) % 8);
  R(x, col, ox, oy, 1, 2); R(x, col, ox + 2, oy - 1, 1, 3); R(x, col, ox + 4, oy, 1, 2);
}
function drawTree(x, px, py, dark) {
  const c1 = dark ? '#1f4d1d' : '#2f6b28', c2 = dark ? '#2d6627' : '#43913a', c3 = dark ? '#3e7f35' : '#5fb04d';
  R(x, '#5a3a1e', px + 7, py + 11, 2, 4);
  R(x, OUTLINE, px + 3, py + 2, 10, 10);
  R(x, OUTLINE, px + 2, py + 4, 12, 6);
  R(x, c1, px + 3, py + 4, 10, 6);
  R(x, c1, px + 4, py + 3, 8, 8);
  R(x, c2, px + 4, py + 3, 7, 6);
  R(x, c3, px + 5, py + 4, 3, 2);
}
function drawPine(x, px, py, snow) {
  R(x, '#5a3a1e', px + 7, py + 12, 2, 3);
  const g = '#2c5e3a', gl = '#3f7d4f';
  for (let i = 0; i < 6; i++) {
    R(x, g, px + 7 - i, py + 2 + i * 2, 2 + i * 2, 2);
    R(x, gl, px + 7 - i, py + 2 + i * 2, 1 + i, 1);
  }
  if (snow) { R(x, '#ffffff', px + 7, py + 1, 2, 2); R(x, '#ffffff', px + 5, py + 6, 2, 1); R(x, '#ffffff', px + 9, py + 9, 2, 1); }
}
function drawCactus(x, px, py) {
  const g = '#3f8f45', gd = '#2c6b31';
  R(x, g, px + 7, py + 3, 3, 12); R(x, gd, px + 9, py + 3, 1, 12);
  R(x, g, px + 4, py + 6, 2, 4); R(x, g, px + 4, py + 9, 3, 2);
  R(x, g, px + 11, py + 5, 2, 4); R(x, g, px + 10, py + 8, 3, 2);
}
function drawRock(x, px, py, h, col, colL) {
  const ox = px + 3 + Math.floor(h * 5), oy = py + 7 + Math.floor((h * 11) % 4);
  R(x, OUTLINE, ox, oy, 8, 5); R(x, col, ox + 1, oy + 1, 6, 3); R(x, colL, ox + 1, oy + 1, 3, 1);
}
function drawDeadTree(x, px, py) {
  const c = '#6b4a2b';
  R(x, c, px + 7, py + 5, 2, 10); R(x, c, px + 4, py + 6, 3, 1); R(x, c, px + 3, py + 4, 1, 2);
  R(x, c, px + 9, py + 8, 3, 1); R(x, c, px + 12, py + 6, 1, 2);
}
function drawLava(x, px, py, h) {
  const ox = px + 2 + Math.floor(h * 6), oy = py + 3 + Math.floor((h * 7) % 6);
  R(x, '#8a2a18', ox, oy, 8, 5); R(x, '#ff6a1f', ox + 1, oy + 1, 6, 3); R(x, '#ffd23f', ox + 2, oy + 2, 3, 1);
}

function drawCrystal(x, px, py, h, col, colL) {
  const ox = px + 4 + Math.floor(h * 5), oy = py + 4;
  R(x, OUTLINE, ox, oy + 2, 5, 9); R(x, OUTLINE, ox + 1, oy, 3, 2);
  R(x, col, ox + 1, oy + 2, 3, 8); R(x, colL, ox + 1, oy + 2, 1, 6);
  R(x, OUTLINE, ox + 5, oy + 6, 3, 5); R(x, col, ox + 6, oy + 7, 1, 3);
}

// 奥地の中心に置く祭壇（ボスの出現位置の目印）。col は灯の色
const ALTAR_GLOW = { abyss: ['#9a5cf0', '#e0c8ff'], glacier: ['#4fb4f0', '#ffffff'], crater: ['#ff6a1f', '#ffd23f'] };
function drawAltar(x, px, py, biome) {
  const [g, gl] = ALTAR_GLOW[biome];
  R(x, OUTLINE, px + 1, py + 9, 14, 6);
  R(x, '#6a6460', px + 2, py + 10, 12, 4);
  R(x, '#8f8984', px + 2, py + 10, 12, 1);
  R(x, OUTLINE, px + 4, py + 3, 8, 7);
  R(x, '#7a7470', px + 5, py + 4, 6, 6);
  R(x, g, px + 6, py + 5, 4, 3);
  R(x, gl, px + 7, py + 5, 2, 1);
}

function drawDecor(x, info, px, py) {
  const h = hash2(info.tx, info.ty, 99);
  const table = BIOMES[info.biome].decor;
  let acc = 0, kind = null;
  for (const [k, p] of table) { acc += p; if (h < acc) { kind = k; break; } }
  if (!kind) return;
  const h2 = hash2(info.tx, info.ty, 7);
  switch (kind) {
    case 'flower': drawFlower(x, px, py, h2); break;
    case 'tuft': drawTuft(x, px, py, h2, info.biome === 'grass' ? '#3f8a35' : '#25561f'); break;
    case 'rockB': drawRock(x, px, py, h2, '#5e544a', '#a09484'); break;
    case 'crystalP': drawCrystal(x, px, py, h2, '#9a5cf0', '#e0c8ff'); break;
    case 'crystalI': drawCrystal(x, px, py, h2, '#7fd4f5', '#ffffff'); break;
    case 'tree': drawTree(x, px, py, false); break;
    case 'treeD': drawTree(x, px, py, true); break;
    case 'cactus': drawCactus(x, px, py); break;
    case 'rockS': drawRock(x, px, py, h2, '#9a8a6a', '#b8a888'); break;
    case 'rockW': drawRock(x, px, py, h2, '#8a96a3', '#ffffff'); break;
    case 'rockV': drawRock(x, px, py, h2, '#2a1e1e', '#5a4a4a'); break;
    case 'dead': drawDeadTree(x, px, py); break;
    case 'pineS': drawPine(x, px, py, true); break;
    case 'lava': drawLava(x, px, py, h2); break;
  }
}

function baseColor(info, h) {
  const i = h < 0.5 ? 0 : 1;
  if (info.kind === 'plaza') return PLAZA_COLORS[i];
  if (info.kind === 'road') return ROAD_COLORS[i];
  if (info.kind === 'arena') return BIOMES[info.biome].arena[i];
  return BIOMES[info.biome].colors[i];
}

// ---------- チャンク描画とキャッシュ ----------
const CHUNK = 16;
const CHUNK_PX = CHUNK * TILE;
const NCHUNK = MAP_TILES / CHUNK;
const chunkCache = new Map();

function renderChunk(cx, cy) {
  const c = makeCanvas(CHUNK_PX, CHUNK_PX);
  const x = c.getContext('2d');
  const infos = [];
  for (let j = 0; j < CHUNK; j++) {
    for (let i = 0; i < CHUNK; i++) {
      const info = tileInfo(cx * CHUNK + i, cy * CHUNK + j);
      infos.push(info);
      const h = hash2(info.tx, info.ty, 3);
      const px = i * TILE, py = j * TILE;
      R(x, baseColor(info, h), px, py, TILE, TILE);
      if (info.kind === 'plaza' || info.kind === 'arena') {
        const line = info.kind === 'plaza' ? '#7f7a70' : 'rgba(0,0,0,0.25)';
        R(x, line, px, py + 15, 16, 1);
        R(x, line, px + ((info.ty % 2) ? 7 : 15), py, 1, 16);
      } else {
        const h3 = hash2(info.tx, info.ty, 5);
        const speck = info.kind === 'road' ? '#9c7d52' : baseColor(info, 1 - h);
        R(x, speck, px + Math.floor(h3 * 14), py + Math.floor((h3 * 31) % 14), 2, 1);
      }
    }
  }
  for (const l of LAIRS) {
    const i = tdelta(cx * CHUNK, l.tx), j = tdelta(cy * CHUNK, l.ty);
    if (i >= 0 && i < CHUNK && j >= 0 && j < CHUNK) drawAltar(x, i * TILE, j * TILE, l.biome);
  }
  for (const info of infos) {
    if (info.kind !== 'biome') continue;
    const px = (info.tx - cx * CHUNK) * TILE, py = (info.ty - cy * CHUNK) * TILE;
    drawDecor(x, info, px, py);
  }
  return c;
}

function getChunk(cx, cy) {
  cx = ((cx % NCHUNK) + NCHUNK) % NCHUNK;
  cy = ((cy % NCHUNK) + NCHUNK) % NCHUNK;
  const key = cx * 1000 + cy;
  let c = chunkCache.get(key);
  if (c) {
    chunkCache.delete(key);
    chunkCache.set(key, c);
    return c;
  }
  c = renderChunk(cx, cy);
  chunkCache.set(key, c);
  if (chunkCache.size > 96) chunkCache.delete(chunkCache.keys().next().value);
  return c;
}

function drawTerrain(ctx, camX, camY, vw, vh) {
  const sx = Math.floor(camX / CHUNK_PX), ex = Math.floor((camX + vw) / CHUNK_PX);
  const sy = Math.floor(camY / CHUNK_PX), ey = Math.floor((camY + vh) / CHUNK_PX);
  for (let cy = sy; cy <= ey; cy++) {
    for (let cx = sx; cx <= ex; cx++) {
      ctx.drawImage(getChunk(cx, cy), cx * CHUNK_PX - camX, cy * CHUNK_PX - camY);
    }
  }
}

// ---------- ミニマップ ----------
let minimapBase = null;

// 奥地の祭壇を見つけたか（セーブデータに残る）。見つけるまではミニマップに出さない
function lairFound(key) { return !!(S && S.foundLairs && S.foundLairs[key]); }

// 祭壇が画面に入ったら見つけたことにする。ミニマップは描き直す
function discoverLair(l) {
  S.foundLairs[l.key] = true;
  minimapBase = null;
  saveGame();
}
const MINIMAP_SIZE = 256;

function getMinimapBase() {
  if (minimapBase) return minimapBase;
  const c = makeCanvas(MINIMAP_SIZE, MINIMAP_SIZE);
  const x = c.getContext('2d');
  const img = x.createImageData(MINIMAP_SIZE, MINIMAP_SIZE);
  const step = MAP_TILES / MINIMAP_SIZE;
  const rgb = hex => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
  const cache = {};
  for (let j = 0; j < MINIMAP_SIZE; j++) {
    for (let i = 0; i < MINIMAP_SIZE; i++) {
      const info = tileInfo(i * step, j * step);
      // まだ見つけていない奥地は、周りと同じ地形の色で描いて隠しておく
      const col = info.lair && !lairFound(info.lair) ? BIOMES[info.natural].colors[0] : baseColor(info, 0);
      const v = cache[col] || (cache[col] = rgb(col));
      const o = (j * MINIMAP_SIZE + i) * 4;
      img.data[o] = v[0]; img.data[o + 1] = v[1]; img.data[o + 2] = v[2]; img.data[o + 3] = 255;
    }
  }
  x.putImageData(img, 0, 0);
  const cs = MINIMAP_SIZE / 2;
  x.fillStyle = OUTLINE; x.fillRect(cs - 4, cs - 4, 8, 8);
  x.fillStyle = '#ffffff'; x.fillRect(cs - 3, cs - 3, 6, 6);
  x.fillStyle = '#c03a3a'; x.fillRect(cs - 3, cs - 3, 6, 2);
  // 奥地の祭壇（見つけたものだけ）
  for (const l of LAIRS) {
    if (!lairFound(l.key)) continue;
    const mx = Math.floor(l.tx / step), my = Math.floor(l.ty / step);
    // 端にかかる印はループの反対側にも描く
    for (const ox of [-MINIMAP_SIZE, 0, MINIMAP_SIZE]) for (const oy of [-MINIMAP_SIZE, 0, MINIMAP_SIZE]) {
      x.fillStyle = OUTLINE; x.fillRect(mx + ox - 3, my + oy - 3, 6, 6);
      x.fillStyle = ALTAR_GLOW[l.biome][0]; x.fillRect(mx + ox - 2, my + oy - 2, 4, 4);
    }
  }
  minimapBase = c;
  return c;
}
