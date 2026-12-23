'use strict';

const TILE = 16;
// 768マス四方（Lv1〜9の範囲は変えず、その外側のLv10を広げている）
const MAP_TILES = 768;
const WORLD = TILE * MAP_TILES;
const HALF = WORLD / 2;
const CASTLE_X = HALF;
const CASTLE_Y = HALF;
const SAFE_RADIUS = 12 * TILE;

function wrap(v) {
  v %= WORLD;
  return v < 0 ? v + WORLD : v;
}

// ループするマップ上での a→b の最短差分
function wdelta(a, b) {
  let d = (b - a) % WORLD;
  if (d > HALF) d -= WORLD;
  else if (d < -HALF) d += WORLD;
  return d;
}

function wdist(ax, ay, bx, by) {
  return Math.hypot(wdelta(ax, bx), wdelta(ay, by));
}

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function rand(a, b) { return a + Math.random() * (b - a); }
function randInt(a, b) { return Math.floor(rand(a, b + 1)); }
function choice(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

function weightedChoice(list, weightFn) {
  let total = 0;
  const ws = list.map(v => { const w = Math.max(0, weightFn(v)); total += w; return w; });
  let r = Math.random() * total;
  for (let i = 0; i < list.length; i++) {
    r -= ws[i];
    if (r <= 0) return list[i];
  }
  return list[list.length - 1];
}

function hash2(x, y, s) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// 周期的なバリューノイズ（マップのループに合わせて継ぎ目が出ない）
function vnoise(x, y, period, seed) {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const m = v => ((v % period) + period) % period;
  const a = hash2(m(x0), m(y0), seed);
  const b = hash2(m(x0 + 1), m(y0), seed);
  const c = hash2(m(x0), m(y0 + 1), seed);
  const d = hash2(m(x0 + 1), m(y0 + 1), seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function fbm(tx, ty, seed) {
  let v = 0, amp = 0.5, freq = 1 / 32;
  for (let o = 0; o < 3; o++) {
    v += amp * vnoise(tx * freq, ty * freq, MAP_TILES * freq, seed + o);
    amp *= 0.5;
    freq *= 2;
  }
  return v / 0.875;
}

const DIRS = [T('北'), T('北北東'), T('北東'), T('東北東'), T('東'), T('東南東'), T('南東'), T('南南東'),
  T('南'), T('南南西'), T('南西'), T('西南西'), T('西'), T('西北西'), T('北西'), T('北北西')];

function dirName(dx, dy) {
  const a = Math.atan2(dx, -dy);
  const i = ((Math.round(a / (Math.PI / 8)) % 16) + 16) % 16;
  return DIRS[i];
}

function $(sel) { return document.querySelector(sel); }

function el(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
