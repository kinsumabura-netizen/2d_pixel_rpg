'use strict';

// ---------- 効果音 ----------
// 音声ファイルは使わず、ブラウザの Web Audio で電子音をその場で作って鳴らす。
// 設定（ON/OFF・音量）はセーブとは別に保存し、データを初期化しても残す。

const SOUND_KEY = 'dotquest_sound_v1';
const sound = { on: true, vol: 50, bgm: true, ctx: null, master: null, blocked: false, last: {}, voices: [], park: false, parkT: null };

// 音の部品。w: 波形（noise は雑音） f: 高さ to: 鳴り終わりの高さ t: 鳴り始め d: 長さ v: 大きさ
// gap: 同じ音を続けて鳴らさない間隔（実時間の秒。早送り中でも鳴りすぎないように） low: 他の音が多い時は鳴らさない音
const arp = (w, fs, step, d, v) => fs.map((f, i) => ({ w, f, t: i * step, d, v }));
const SFX = {
  click: { gap: 0.05, low: true, n: [{ w: 'square', f: 660, to: 880, d: 0.03, v: 0.09 }] },
  slash: { gap: 0.11, low: true, n: [{ w: 'noise', f: 2600, to: 900, d: 0.07, v: 0.27 }, { w: 'square', f: 240, to: 110, d: 0.06, v: 0.10 }] },
  shot: { gap: 0.11, low: true, n: [{ w: 'triangle', f: 1100, to: 420, d: 0.09, v: 0.27 }] },
  crit: { gap: 0.2, low: true, n: [{ w: 'noise', f: 3200, to: 700, d: 0.1, v: 0.34 }, { w: 'square', f: 880, to: 220, d: 0.12, v: 0.15 }] },
  kill: { gap: 0.13, low: true, n: [{ w: 'square', f: 420, to: 90, d: 0.13, v: 0.14 }, { w: 'noise', f: 900, to: 200, d: 0.12, v: 0.24 }] },
  hurt: { gap: 0.2, low: true, n: [{ w: 'sawtooth', f: 190, to: 70, d: 0.12, v: 0.22 }] },
  pickup: { gap: 0.1, n: arp('square', [784, 1175], 0.05, 0.08, 0.07) },
  rare: { gap: 0.3, n: arp('square', [784, 988, 1175, 1568], 0.07, 0.16, 0.08) },
  coin: { gap: 0.12, n: [{ w: 'square', f: 1319, d: 0.05, v: 0.06 }, { w: 'square', f: 1760, t: 0.05, d: 0.14, v: 0.06 }] },
  heal: { gap: 0.3, n: arp('triangle', [523, 659, 784, 1047], 0.06, 0.16, 0.16) },
  revive: { gap: 0.5, n: arp('triangle', [392, 523, 659, 784, 1047, 1319], 0.08, 0.28, 0.17) },
  tame: { gap: 0.5, n: arp('triangle', [659, 784, 659, 1047], 0.09, 0.16, 0.17) },
  synth: { gap: 0.3, n: [
    { w: 'triangle', f: 1480, to: 1400, d: 0.12, v: 0.16 }, { w: 'noise', f: 5000, to: 3000, d: 0.04, v: 0.1 },
    { w: 'triangle', f: 1480, to: 1400, t: 0.16, d: 0.12, v: 0.16 }, { w: 'noise', f: 5000, to: 3000, t: 0.16, d: 0.04, v: 0.1 },
    { w: 'square', f: 1047, t: 0.32, d: 0.1, v: 0.06 }, { w: 'square', f: 1568, t: 0.4, d: 0.24, v: 0.06 },
  ] },
  trophy: { gap: 0.8, n: [...arp('square', [523, 523, 523], 0.09, 0.07, 0.07), { w: 'square', f: 784, t: 0.27, d: 0.4, v: 0.07 }, { w: 'triangle', f: 523, t: 0.27, d: 0.4, v: 0.12 }] },
  boss: { gap: 1, n: [
    { w: 'sawtooth', f: 110, to: 104, d: 0.34, v: 0.16 }, { w: 'sawtooth', f: 156, to: 147, t: 0.36, d: 0.34, v: 0.16 },
    { w: 'sawtooth', f: 98, to: 55, t: 0.72, d: 0.6, v: 0.18 }, { w: 'noise', f: 300, to: 80, t: 0.72, d: 0.6, v: 0.18 },
  ] },
  charge: { gap: 0.5, n: [{ w: 'sawtooth', f: 90, to: 520, d: 0.8, v: 0.17 }] },
  wave: { gap: 0.4, n: [{ w: 'noise', f: 1400, to: 90, d: 0.6, v: 0.28 }, { w: 'triangle', f: 130, to: 35, d: 0.6, v: 0.26 }] },
  bossDown: { gap: 1, n: [...arp('square', [392, 523, 659, 784], 0.12, 0.13, 0.08), { w: 'square', f: 1047, t: 0.48, d: 0.6, v: 0.08 }, { w: 'triangle', f: 523, t: 0.48, d: 0.6, v: 0.15 }] },
  depart: { gap: 0.5, n: arp('square', [392, 523, 784], 0.09, 0.14, 0.06) },
  home: { gap: 0.5, n: [...arp('triangle', [784, 659, 784], 0.12, 0.14, 0.17), { w: 'triangle', f: 1047, t: 0.36, d: 0.45, v: 0.17 }] },
  death: { gap: 0.5, n: [...arp('square', [392, 330, 262], 0.2, 0.2, 0.08), { w: 'square', f: 196, to: 98, t: 0.6, d: 0.7, v: 0.09 }] },
};
const SOUND_BUSY = 5; // 同時にこの数以上鳴っている間は、low の音を鳴らさない

let noiseBuffer = null;
function soundNoise(ctx) {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
  noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return noiseBuffer;
}

// 1つの効果音を out へ流し、鳴り終わる時刻を返す
function scheduleSfx(ctx, out, name, at) {
  let end = at;
  for (const n of SFX[name].n) {
    const t0 = at + (n.t || 0), t1 = t0 + n.d;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(n.v, t0 + 0.005); // 鳴り始めの「プツッ」を防ぐ
    g.gain.exponentialRampToValueAtTime(0.0001, t1);
    g.connect(out);
    let src, freq;
    if (n.w === 'noise') {
      src = ctx.createBufferSource();
      src.buffer = soundNoise(ctx);
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      freq = filter.frequency;
      src.connect(filter);
      filter.connect(g);
    } else {
      src = ctx.createOscillator();
      src.type = n.w;
      freq = src.frequency;
      src.connect(g);
    }
    freq.setValueAtTime(n.f, t0);
    if (n.to) freq.exponentialRampToValueAtTime(n.to, t1);
    src.start(t0);
    src.stop(t1 + 0.02);
    end = Math.max(end, t1);
  }
  return end;
}

function playSfx(name) {
  const ctx = sound.ctx;
  if (!ctx || !sound.on || !sound.vol || sound.blocked || document.hidden) return;
  // 城で止めている間に鳴らす時は、動かしてから鳴らし、鳴り終わったらまた止める
  if (ctx.state === 'suspended' && sound.park) {
    ctx.resume().then(() => { if (ctx.state === 'running') { playSfx(name); if (sound.park) parkSound(); } }).catch(() => {});
    return;
  }
  if (ctx.state !== 'running') return;
  const now = ctx.currentTime, def = SFX[name];
  if (now - (sound.last[name] === undefined ? -Infinity : sound.last[name]) < def.gap) return;
  sound.voices = sound.voices.filter(end => end > now);
  if (def.low && sound.voices.length >= SOUND_BUSY) return;
  sound.last[name] = now;
  sound.voices.push(scheduleSfx(ctx, sound.master, name, now));
}

// オーディオは音が鳴っていなくても動き続けて電池を使う（端末が熱くなる）ので、
// 城にいて曲も流れていない間（鳴るのはボタンの音くらい）は、鳴り終わったら止めておく。出撃・アリーナに出る時に動かし直す
function parkSound() {
  sound.park = true;
  clearTimeout(sound.parkT);
  const ctx = sound.ctx;
  if (!ctx) return;
  if (bgmEnabled() && !bgm.rest) { // 城の曲が流れる間は動かしておく（曲が休みに入る時に、もう一度ここへ来る）
    if (ctx.state === 'suspended' && !document.hidden) ctx.resume().catch(() => {});
    return;
  }
  if (ctx.state !== 'running') return;
  const left = Math.max(0, ...sound.voices.map(end => end - ctx.currentTime));
  sound.parkT = setTimeout(() => { if (sound.park && ctx.state === 'running') ctx.suspend().catch(() => {}); }, (left + 0.5) * 1000);
}

function wakeSound() {
  sound.park = false;
  clearTimeout(sound.parkT);
  if (sound.ctx && sound.ctx.state === 'suspended' && !document.hidden) sound.ctx.resume().catch(() => {});
}

function applySoundVolume() {
  if (!sound.master) return;
  const v = sound.on && !sound.blocked ? sound.vol / 100 : 0;
  sound.master.gain.value = v * 3;
}

// 広告の表示中など、設定とは別にすべての音を止めたい時に使う
function setSoundBlocked(on) {
  sound.blocked = on;
  applySoundVolume();
}

// ブラウザは、最初の操作があるまで音を鳴らせない
function unlockSound() {
  if (!sound.ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { sound.ctx = new AC(); } catch (e) { return; }
    sound.master = sound.ctx.createGain();
    const limiter = sound.ctx.createDynamicsCompressor(); // 音が重なっても割れないように抑える
    sound.master.connect(limiter);
    limiter.connect(sound.ctx.destination);
    applySoundVolume();
    if (sound.park) parkSound();
    updateBgm();
    return;
  }
  // 城で止めている間は、タップのたびに動かさない（音を鳴らす時だけ playSfx が動かす）
  if ((!sound.park || (bgmEnabled() && !bgm.rest)) && sound.ctx.state !== 'running') sound.ctx.resume().catch(() => { /* 次の操作でもう一度試す */ });
}

function saveSound() {
  try { localStorage.setItem(SOUND_KEY, JSON.stringify({ on: sound.on, vol: sound.vol, bgm: sound.bgm })); } catch (e) { /* 保存不可の環境では無視 */ }
}

function renderSound() {
  const on = sound.on && sound.vol > 0;
  $('#sound-btn').textContent = T`音：${on ? 'ON' : 'OFF'}`;
  $('#sound-btn').classList.toggle('on', on);
  $('#bgm-btn').textContent = T`曲：${on && sound.bgm ? 'ON' : 'OFF'}`;
  $('#bgm-btn').classList.toggle('on', on && sound.bgm);
  $('#sound-vol').value = sound.vol;
  $('#hud-sound').classList.toggle('off', !on);
  $('#hud-sound').title = on ? T('音を消す') : T('音を鳴らす');
}

function setupSound() {
  try {
    const s = JSON.parse(localStorage.getItem(SOUND_KEY));
    if (s) { sound.on = s.on !== false; sound.bgm = s.bgm !== false; if (s.vol >= 0 && s.vol <= 100) sound.vol = +s.vol; }
  } catch (e) { /* 壊れていれば初期設定 */ }
  const commit = () => {
    applySoundVolume(); saveSound(); renderSound();
    if (sound.park) { if (bgmEnabled()) startCastleBgm(); parkSound(); }
    updateBgm();
  };
  const toggle = () => {
    sound.on = !(sound.on && sound.vol > 0);
    if (sound.on && !sound.vol) sound.vol = 50;
    commit();
  };
  $('#sound-btn').onclick = toggle;
  $('#hud-sound').onclick = toggle;
  $('#bgm-btn').onclick = () => { // 音全体がOFFの時に曲をONにしたら、音もONにする
    const on = !bgmEnabled();
    if (on && !(sound.on && sound.vol > 0)) toggle();
    sound.bgm = on;
    commit();
  };
  $('#sound-vol').oninput = e => { sound.vol = +e.target.value; sound.on = sound.vol > 0; commit(); };
  $('#sound-vol').onchange = () => playSfx('pickup'); // 音量を決めた時に試しに鳴らす
  for (const ev of ['pointerdown', 'pointerup', 'keydown']) document.addEventListener(ev, unlockSound, true);
  // ページが隠れている間（別のアプリ・タブ）はオーディオを止める
  document.addEventListener('visibilitychange', () => {
    if (!sound.ctx) return;
    if (document.hidden) { clearTimeout(sound.parkT); if (sound.ctx.state === 'running') sound.ctx.suspend().catch(() => {}); }
    else if (sound.park) parkSound();
    else wakeSound();
  });
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('button')) playSfx('click'); });
  renderSound();
}
