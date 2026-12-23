'use strict';

// ---------- BGM ----------
// 音声ファイルは使わず、下の楽譜から曲を作る。
// 鳴らしながら音を作り続けると電池を使うので、曲ごとに1度だけ波形を計算して録音しておき、それを繰り返し再生する。
// 音量は効果音と共通（sound.master）。BGMだけのON/OFFは sound.bgm。

// 楽譜の書き方
//   ch: 1小節ごとの和音  mel: 旋律。「音名.長さ」を並べる（長さは8分音符の数、- は休み、| は小節の区切り）
//   form: 演奏する順番。小文字は旋律を休んで伴奏だけにする（長く聞いても疲れないように）
//   lead/arp: 音色  bass・drum: 1小節の16分割（bass: r=根音 o=1オクターブ上 5=5度、drum: k=太鼓 s=小太鼓 h=高い音）
const BGM_SONGS = {
  castle: { bpm: 88, lead: 'triangle', leadV: 0.5, arp: 'triangle', arpV: 0.16, arpStep: 2, bass: 'r.......5.......', drum: '', form: 'ABaB',
    A: { ch: 'F C Dm Bb F C Bb C', mel: 'c5.4 a4.2 c5.2 | g4.6 -.2 | f5.4 e5.2 d5.2 | d5.6 -.2 | c5.4 f5.2 a5.2 | g5.4 e5.4 | d5.2 f5.2 e5.2 d5.2 | c5.6 -.2' },
    B: { ch: 'Dm Am Bb F Gm F C C', mel: 'a5.4 f5.4 | e5.6 c5.2 | d5.2 f5.2 bb5.4 | a5.6 -.2 | bb5.2 a5.2 g5.4 | a5.2 g5.2 f5.4 | e5.4 g5.4 | c5.6 -.2' } },
  field: { bpm: 114, lead: 'square', leadV: 0.2, arp: 'triangle', arpV: 0.16, arpStep: 2, bass: 'r...r.o.r...5.o.', drum: 'k...h...s...h.h.', form: 'ABAaB',
    A: { ch: 'C G Am F C G F G', mel: 'g4.2 c5.2 e5.2 d5.1 c5.1 | d5.3 b4.1 g4.4 | a4.2 c5.2 e5.2 d5.1 c5.1 | a4.3 c5.1 f5.4 | e5.2 g5.2 e5.1 d5.1 c5.2 | d5.2 e5.1 d5.1 b4.2 g4.2 | a4.2 c5.2 d5.2 e5.1 f5.1 | d5.6 -.2' },
    B: { ch: 'Am Em F C Dm Am F G', mel: 'e5.3 d5.1 c5.2 a4.2 | b4.3 c5.1 b4.2 g4.2 | a4.2 c5.2 f5.2 e5.1 d5.1 | e5.6 -.2 | d5.3 e5.1 f5.2 d5.2 | e5.2 c5.2 a4.4 | a4.2 b4.1 c5.1 d5.2 f5.2 | g5.4 d5.2 b4.2' } },
  cold: { bpm: 84, lead: 'triangle', leadV: 0.42, arp: 'sine', arpV: 0.24, arpStep: 2, bass: 'r...............', drum: '........h.......', form: 'ABa',
    A: { ch: 'Am F C G Am F Dm E', mel: 'e5.4 a5.4 | g5.2 f5.2 c5.4 | e5.4 g5.2 e5.2 | d5.8 | e5.4 c6.4 | a5.3 g5.1 f5.4 | f5.2 e5.2 d5.2 a4.2 | b4.4 g#4.4' },
    B: { ch: 'F G Em Am F G C E', mel: 'a5.4 c6.4 | b5.4 g5.4 | g5.3 a5.1 b5.4 | a5.6 -.2 | f5.2 a5.2 c6.4 | d6.4 b5.4 | c6.4 g5.4 | g#5.4 b5.4' } },
  hot: { bpm: 126, lead: 'square', leadV: 0.19, arp: 'triangle', arpV: 0.14, arpStep: 1, bass: 'r.r...r.r.r...5.', drum: 'k..kh...s..kh.h.', form: 'ABAaB',
    A: { ch: 'Dm Dm Bb C Dm Dm Gm A', mel: 'd5.2 -.1 d5.1 f5.2 e5.1 d5.1 | a4.4 d5.2 f5.2 | f5.3 d5.1 bb4.4 | e5.3 c5.1 g4.4 | d5.2 -.1 d5.1 f5.2 g5.1 f5.1 | a5.4 f5.2 d5.2 | bb5.2 a5.2 g5.2 d5.2 | e5.2 c#5.2 a4.4' },
    B: { ch: 'Bb C Dm Dm Gm Bb A A', mel: 'd5.4 f5.4 | g5.4 e5.4 | f5.2 e5.1 d5.1 a5.4 | a5.2 g5.1 f5.1 d5.4 | g5.4 bb5.4 | f5.4 d5.4 | e5.3 f5.1 e5.2 c#5.2 | a4.8' } },
  boss: { bpm: 150, lead: 'square', leadV: 0.2, arp: 'square', arpV: 0.045, arpStep: 1, bass: 'r.rrr.rrr.rro.5.', bassW: 'sawtooth', drum: 'k.h.s.h.k.k.s.hh', form: 'ABAB',
    A: { ch: 'Em Em C D Em Em Am B', mel: 'e5.1 -.1 e5.1 g5.1 f#5.1 e5.1 b4.2 | e5.1 -.1 e5.1 g5.1 a5.2 g5.1 f#5.1 | g5.3 e5.1 c5.4 | a5.3 f#5.1 d5.4 | b5.2 a5.1 g5.1 f#5.2 e5.2 | g5.4 b4.4 | c6.2 b5.1 a5.1 e5.4 | d#5.2 f#5.2 b5.4' },
    B: { ch: 'C D Em Em Am C B B', mel: 'g5.4 c6.4 | a5.4 d6.4 | b5.3 a5.1 g5.2 f#5.2 | e5.8 | a5.2 c6.2 b5.2 a5.2 | g5.2 e5.2 c5.4 | f#5.2 d#5.2 b4.2 d#5.2 | f#5.4 b5.4' } },
  arena: { bpm: 130, lead: 'square', leadV: 0.18, arp: 'triangle', arpV: 0.13, arpStep: 2, bass: 'r...5...r...5.o.', drum: 'k..ks.h.k.k.s.ss', form: 'ABAaB',
    A: { ch: 'G D Em C G D C D', mel: 'd5.1 d5.1 g5.2 b5.2 a5.1 g5.1 | a5.3 f#5.1 d5.4 | g5.1 g5.1 b5.2 a5.1 g5.1 e5.2 | e5.3 g5.1 c5.4 | d5.1 d5.1 g5.2 b5.2 d6.2 | a5.2 b5.1 a5.1 f#5.4 | e5.2 g5.2 a5.2 g5.1 e5.1 | f#5.4 d5.2 -.2' },
    B: { ch: 'Em Bm C G Am C D D', mel: 'b5.4 g5.2 e5.2 | f#5.4 d5.4 | e5.2 g5.2 c6.4 | b5.4 g5.2 -.2 | c6.2 b5.1 a5.1 e5.4 | g5.2 a5.1 g5.1 e5.4 | d5.2 e5.1 f#5.1 a5.4 | a5.1 b5.1 c6.2 a5.2 f#5.2' } },
};

const BGM_LEVEL = 0.04; // 曲の大きさ（効果音のじゃまをしない控えめな大きさ。どの曲もこの大きさにそろえる）
const BGM_FADE = 1.2; // 曲が替わる時に重ねて入れ替える秒数
const BGM_AREA_WAIT = 4; // 地域が変わってから曲を替えるまでの秒数（境目を行き来した時に何度も替わらないように）
const BGM_CASTLE_MAX = 180; // 城に居続けた時は、この秒数で曲を止めてオーディオも休ませる（置いたままの端末が熱くならないように）
const BGM_CACHE = 3; // 録音を取っておく曲数（1曲あたり数MB）

const BGM_DRUMS = { k: [0.13, 0, 0.55], s: [0.1, 0, 0.16], h: [0.035, 0, 0.07] }; // 太鼓の長さ・0（高さは使わない）・大きさ

const bgm = { song: null, src: null, gain: null, cache: new Map(), want: null, wantT: 0, rest: false, restT: null, token: 0 };

const NOTE_SEMI = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
function noteMidi(name) { // 例：c5・f#5・bb4
  const m = /^([a-g])([#b]?)(\d)$/.exec(name);
  return 12 * (+m[3] + 1) + NOTE_SEMI[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}
const midiFreq = n => 440 * Math.pow(2, (n - 69) / 12);

// 楽譜の1区間（8小節）を音の並び（いつ・どの高さで・どれだけ）に直す。時刻の単位は秒
function bgmNotes(song, sec) {
  const six = 60 / song.bpm / 4, bar = six * 16, out = [], part = song[sec.toUpperCase()];
  const add = (w, t, d, f, v, attack) => out.push({ w, t, d, f, v, attack });
  if (sec === sec.toUpperCase()) {
    let t = 0;
    for (const tok of part.mel.split(/[\s|]+/)) {
      const [n, len] = tok.split('.'), d = +len * 2 * six;
      if (n !== '-') add(song.lead, t, d * 0.92, midiFreq(noteMidi(n)), song.leadV, 0.012);
      t += d;
    }
  }
  part.ch.split(' ').forEach((c, b) => {
    const third = c.endsWith('m') ? 3 : 4, root = noteMidi(c.replace('m', '').toLowerCase() + '3'), t0 = b * bar;
    const high = root > 55 ? 0 : 12, low = root > 55 ? -24 : -12;
    const tones = [0, third, 7, 12, 7, third];
    for (let i = 0; i < 16; i += song.arpStep) add(song.arp, t0 + i * six, song.arpStep * six * 1.4, midiFreq(root + high + tones[(i / song.arpStep) % tones.length]), song.arpV, 0.006);
    [...song.bass].forEach((q, i) => {
      if (q === '.') return;
      let len = 1;
      while (len < 4 && song.bass[i + len] === '.') len++;
      add(song.bassW || 'triangle', t0 + i * six, len * six * 1.1, midiFreq(root + low + (q === 'o' ? 12 : q === '5' ? 7 : 0)), song.bassW ? 0.2 : 0.5, 0.006);
    });
    [...song.drum].forEach((q, i) => { if (q !== '.') add(q, t0 + i * six, ...BGM_DRUMS[q], 0.002); });
  });
  return out;
}

// 角のある波の「ギザギザした雑音」を、角をなめらかにして防ぐ（polyBLEP）
function blep(p, dp) {
  if (p < dp) { p /= dp; return p + p - p * p - 1; }
  if (p > 1 - dp) { p = (p - 1) / dp; return p * p + p + p + 1; }
  return 0;
}

// 音1つの波形を data に足す
function addBgmNote(data, rate, n) {
  const start = Math.round(n.t * rate), len = Math.min(Math.round(n.d * rate), data.length - start);
  const att = Math.max(1, Math.round(n.attack * rate)), dec = Math.max(att + 1, Math.round(len * 0.8));
  const fall = Math.pow(0.35, 1 / (dec - att)); // だんだん小さくなり、最後の2割で消える
  const dp = n.f / rate;
  let p = 0, amp = n.v, prev = 0;
  for (let i = 0; i < len; i++) {
    if (i > att && i <= dec) amp *= fall;
    const env = i < att ? n.v * i / att : i <= dec ? amp : amp * (len - i) / (len - dec);
    let y;
    switch (n.w) {
      case 'k': y = Math.sin(2 * Math.PI * p); p += 130 * Math.pow(42 / 130, i / len) / rate; break;
      case 's': case 'h': { const r = Math.random() * 2 - 1; y = n.w === 'h' ? (r - prev) * 0.7 : r * 0.6 + (r - prev) * 0.3; prev = r; break; }
      case 'sine': y = Math.sin(2 * Math.PI * p); p += dp; break;
      case 'triangle': y = p < 0.5 ? 4 * p - 1 : 3 - 4 * p; p += dp; break;
      case 'sawtooth': y = 2 * p - 1 - blep(p, dp); p += dp; break;
      default: y = (p < 0.5 ? 1 : -1) + blep(p, dp) - blep((p + 0.5) % 1, dp); p += dp; // square
    }
    if (p >= 1) p -= 1;
    data[start + i] += y * env;
  }
}

// 曲を1周ぶん作る。計算でゲームの動きが止まらないように、少しずつ（1回 BGM_SLICE ミリ秒まで）進める
const BGM_SLICE = 4, BGM_RATE = 22050; // 電子音なので低めの音質で足りる（使うメモリが半分になる）
async function renderBgm(name) {
  const song = BGM_SONGS[name], secs = [...song.form], one = Math.round(60 / song.bpm * 32 * BGM_RATE), tail = BGM_RATE;
  let t0 = performance.now();
  const breathe = async () => { if (performance.now() - t0 > BGM_SLICE) { await new Promise(r => setTimeout(r, 0)); t0 = performance.now(); } };
  const parts = {};
  for (const sec of new Set(secs)) { // 同じ区間は1度だけ作って使い回す
    const tune = new Float32Array(one + tail), drum = new Float32Array(one + tail);
    for (const n of bgmNotes(song, sec)) { addBgmNote(BGM_DRUMS[n.w] ? drum : tune, BGM_RATE, n); await breathe(); }
    // 四角い波の耳ざわりな高い音を丸めてから、太鼓を重ねる
    const k = 1 - Math.exp(-2 * Math.PI * 3200 / BGM_RATE);
    let a = 0, b = 0;
    for (let i = 0; i < tune.length; i++) {
      a += (tune[i] - a) * k; b += (a - b) * k;
      tune[i] = b + drum[i];
      if (i % 20000 === 0) await breathe();
    }
    parts[sec] = tune;
  }
  // 区間をつなぐ。最後の音の余韻は先頭に重ね、繰り返しのつなぎ目が分からないようにする
  const total = one * secs.length, buf = sound.ctx.createBuffer(1, total, BGM_RATE), data = buf.getChannelData(0);
  for (let s = 0; s < secs.length; s++) {
    const src = parts[secs[s]];
    for (let i = 0, j = s * one; i < src.length; i++, j++) {
      data[j < total ? j : j - total] += src[i];
      if (i % 50000 === 0) await breathe();
    }
  }
  let sum = 0;
  for (let i = 0; i < total; i++) sum += data[i] * data[i];
  const gain = BGM_LEVEL / Math.sqrt(sum / total);
  for (let i = 0; i < total; i++) data[i] *= gain;
  return buf;
}

function bgmEnabled() { return sound.on && sound.vol > 0 && sound.bgm; }

// 今の場面に合う曲。null は無音（倒れた時・帰還した時は効果音だけを聞かせる）
function bgmScene() {
  if (!G) return bgm.rest ? null : 'castle';
  if (G.ending) return null;
  if (G.arena) return 'arena';
  if (G.enemies.some(e => !e.dead && e.d.boss && e.chasing)) return 'boss';
  return G.env.env || 'field';
}

function fadeOutBgm(sec) {
  const { src, gain } = bgm, ctx = sound.ctx;
  bgm.src = bgm.gain = bgm.song = null;
  bgm.token++;
  if (!src) return;
  const t = ctx.currentTime;
  gain.gain.cancelScheduledValues(t);
  gain.gain.setValueAtTime(gain.gain.value, t);
  gain.gain.linearRampToValueAtTime(0, t + sec);
  src.stop(t + sec + 0.05);
}

async function playBgm(name) {
  fadeOutBgm(BGM_FADE);
  bgm.song = name;
  const token = bgm.token;
  let buf = bgm.cache.get(name);
  if (!buf) {
    try { buf = await renderBgm(name); } catch (e) { return; } // 曲を作れない環境では無音のまま遊べる
  }
  bgm.cache.delete(name);
  bgm.cache.set(name, buf); // 最近使った順に並べる
  while (bgm.cache.size > BGM_CACHE) bgm.cache.delete(bgm.cache.keys().next().value);
  if (token !== bgm.token) return; // 作っている間に場面が変わった
  const ctx = sound.ctx, t = ctx.currentTime;
  bgm.src = ctx.createBufferSource();
  bgm.src.buffer = buf;
  bgm.src.loop = true;
  bgm.gain = ctx.createGain();
  bgm.gain.gain.setValueAtTime(0, t);
  bgm.gain.gain.linearRampToValueAtTime(1, t + BGM_FADE);
  bgm.src.connect(bgm.gain);
  bgm.gain.connect(sound.master);
  bgm.src.start(t);
}

// 場面・設定に合わせて曲を替える。何度呼んでも、替わる時だけ動く
function updateBgm() {
  if (!sound.ctx) return;
  const name = bgmEnabled() ? bgmScene() : null;
  const now = performance.now() / 1000;
  if (name !== bgm.want) { bgm.want = name; bgm.wantT = now; }
  if (name === bgm.song) return;
  const areas = ['field', 'cold', 'hot'];
  if (areas.includes(name) && areas.includes(bgm.song) && now - bgm.wantT < BGM_AREA_WAIT) return;
  if (name) playBgm(name); else fadeOutBgm(0.4);
}

// 城に入った時・城で曲をONにした時に、休ませるまでの時間を数え直す
function startCastleBgm() {
  bgm.rest = false;
  clearTimeout(bgm.restT);
  bgm.restT = setTimeout(() => { bgm.rest = true; if (!G) { updateBgm(); parkSound(); } }, BGM_CASTLE_MAX * 1000);
  updateBgm();
}
