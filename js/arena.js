'use strict';

// ---------- ペットアリーナ ----------
// 連れ歩いているペット（S.pets）だけで、だんだん強くなる敵の波（ウェーブ）と戦う。勇者は観戦するだけ。
// 城の外の戦闘（game.js）の仕組みをそのまま使い、G.arena がある間だけ動きを切り替える。
// ペットはトドメを刺した敵の能力を取り込んで育つ（城の外と同じ）。最高記録はトロフィーになる。
// 負けても失うものは無い（ペットは城に戻るだけ）。途中で閉じた時は再開せず、それまでの成長だけが残る。

const ARENA_REST = 2.5; // ウェーブの間の休み（秒）
const ARENA_REST_HEAL = 0.3; // ウェーブを越えるたびに、倒れていないペットのHPを最大HPのこの割合回復
const ARENA_SCALE_FROM = 20; // このウェーブより後は、敵のHP・攻撃が1ウェーブごとに ARENA_SCALE 倍になる
const ARENA_SCALE = 1.12;
// 最高記録のトロフィー（id は arena_<ウェーブ数>）
const ARENA_TROPHIES = [
  { wave: 5, name: T('アリーナの挑戦者') },
  { wave: 10, name: T('アリーナの覇者') },
  { wave: 20, name: T('伝説の調教師') },
];

// アリーナの円の半径。画面に収まる大きさにする（スマホの縦画面でも全体が見える）
function arenaR() { return G.arena.r || 100; }

// 画面の大きさに合わせて、円の大きさと映す位置を決める。
// スマホ（狭い画面）では、上の状態表示と下の操作ボタンの間の空いている所に円が収まるようにする
function arenaLayout() {
  const A = G.arena;
  let top = 0, bottom = VH;
  if (window.innerWidth < 760) {
    top = $('#hud-status').getBoundingClientRect().bottom / SCALE;
    bottom = $('#hud-controls').getBoundingClientRect().top / SCALE;
  }
  const h = Math.max(120, bottom - top);
  A.r = Math.max(60, Math.min(120, Math.min(VW, h) / 2 - 18));
  // 円の中心が空いている所の真ん中に来るように、カメラ（G.player）をずらす。観戦する勇者の分だけ少し下げる
  const mid = (top + bottom) / 2 + 6;
  G.player.x = A.cx;
  G.player.y = A.cy - (mid - VH / 2);
}

// ウェーブ n の敵：Lvは2ウェーブごとに1つ上がり（最大Lv10）、数は少しずつ増える
function arenaWaveSpec(n) {
  return {
    lv: Math.min(10, Math.ceil(n / 2)),
    count: Math.min(12, 2 + n),
    mul: n > ARENA_SCALE_FROM ? Math.pow(ARENA_SCALE, n - ARENA_SCALE_FROM) : 1,
  };
}

function canEnterArena() { return S.pets.length > 0; }

function startArena() {
  if (G || !canEnterArena()) return;
  cancelAutoSortie();
  const cx = CASTLE_X, cy = CASTLE_Y; // 描くのはアリーナの床だけなので、場所はどこでもよい
  G = {
    arena: {
      cx, cy, wave: 0, cleared: 0, state: 'rest', t: 1.5, best: S.arena.best, newBest: false,
      // 結果に出すため、始めた時のペットの能力を覚えておく
      before: S.pets.map(pt => ({ uid: pt.uid, hp: pt.hp, atk: pt.atk, def: pt.def, kills: pt.kills })),
    },
    st: computeStats(S.equip),
    armorColor: armorColorOf(S.equip.armor),
    player: { x: cx, y: cy, hp: 1, face: 1, anim: 0, atkCd: 0, toolCd: 0, moving: false, swing: 0, flash: 0 },
    enemies: [], items: [], fx: [], texts: [], log: [], bag: [],
    pattern: 'A', activeRule: -1, target: null, time: 0, kills: 0, hudT: 0, saveT: 5,
    hudDirty: true, logDirty: true, ending: null, gold: 0, status: newStatus(), tamed: [],
    env: { lv: 1, biome: 'grass', env: null, sev: 0 }, speedMul: 1, bossDown: {},
  };
  G.pets = S.pets.map((sp, i) => {
    const a = Math.PI / 2 + (i - (S.pets.length - 1) / 2) * 0.5;
    return spawnPet(sp, cx + Math.cos(a) * 25, cy + Math.sin(a) * 25);
  });
  S.arena.plays++;
  saveGame();
  addLog(T('ペットアリーナの試合が始まった！'));
  showField();
  updateArenaHud(); // 状態表示の高さが決まってから円の大きさを決める
  arenaLayout();
}

function spawnArenaWave() {
  const A = G.arena;
  A.wave++;
  const spec = arenaWaveSpec(A.wave);
  const env = ENV_ALL[Math.floor(Math.random() * ENV_ALL.length)];
  const r = arenaR() - 8;
  const a0 = rand(0, Math.PI * 2);
  for (let i = 0; i < spec.count; i++) {
    const a = a0 + (i / spec.count) * Math.PI * 2 + rand(-0.2, 0.2);
    const e = makeEnemy(pickEnemyIndex(spec.lv, env), A.cx + Math.cos(a) * r, A.cy + Math.sin(a) * r);
    e.growBase = { maxHp: e.maxHp, atk: e.atk }; // ペットが取り込むのは強化前の能力（成長が際限なく加速しないように）
    e.hp = e.maxHp = Math.round(e.maxHp * spec.mul);
    e.atk *= spec.mul;
    e.chasing = true;
    G.enemies.push(e);
  }
  addText(A.cx, A.cy - 30, T`ウェーブ ${A.wave}`, '#ffd23f');
  addLog(T`ウェーブ${A.wave}：敵${spec.count}体（Lv${Math.min(...G.enemies.map(e => e.lv))}〜${Math.max(...G.enemies.map(e => e.lv))}）が現れた！`);
  G.hudDirty = true;
}

function arenaWaveCleared() {
  const A = G.arena;
  A.cleared = A.wave;
  if (A.cleared > S.arena.best) {
    S.arena.best = A.cleared;
    A.newBest = A.cleared > A.best;
  }
  for (const t of ARENA_TROPHIES) if (A.cleared >= t.wave) gainTrophy(`arena_${t.wave}`, { x: A.cx, y: A.cy });
  for (const pet of alivePets()) pet.hp = Math.min(pet.maxHp, pet.hp + Math.round(pet.maxHp * ARENA_REST_HEAL));
  addText(A.cx, A.cy - 30, T`ウェーブ ${A.wave} 突破！`, '#9affb0');
  addLog(T`ウェーブ${A.wave}を突破した！ペットのHPが少し回復した`);
  A.state = 'rest';
  A.t = ARENA_REST;
  saveGame();
  G.hudDirty = true;
}

function updateArena(dt) {
  const A = G.arena;
  G.time += dt;
  if (A.state === 'rest') {
    A.t -= dt;
    if (A.t <= 0) { A.state = 'fight'; spawnArenaWave(); }
  }
  updatePets(dt);
  updateEnemies(dt);
  keepInArena();
  updateFx(dt);
  if (!alivePets().length) { endArena('lose'); return; }
  if (A.state === 'fight' && !G.enemies.length) arenaWaveCleared();
  // ペットの成長はその場で S.pets に入っているので、ときどき保存しておく
  G.saveT -= dt;
  if (G.saveT <= 0) { G.saveT = 5; saveGame(); }
}

// 敵もペットも円の外へは出られない
function keepInArena() {
  const A = G.arena, R = arenaR();
  for (const o of [...G.enemies, ...G.pets]) {
    if (o.dead) continue;
    const dx = wdelta(A.cx, o.x), dy = wdelta(A.cy, o.y), d = Math.hypot(dx, dy), max = R - (o.r || 4);
    if (d > max) { o.x = wrap(A.cx + dx / d * max); o.y = wrap(A.cy + dy / d * max); }
  }
}

// 戦っているペットに一番近い敵（いなければ null）
function arenaTargetFor(pet) {
  let best = null, bd = Infinity;
  for (const e of G.enemies) {
    if (e.dead) continue;
    const d = wdist(e.x, e.y, pet.x, pet.y);
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

function endArena(reason) {
  if (G.ending) return;
  G.ending = { reason, t: 0 };
  showOverlay(reason === 'lose' ? T('ペットが全員倒れた…') : T('観戦をやめて城へ戻る'), reason === 'lose');
}

function finishArena() {
  const A = G.arena;
  const r = G.ending.reason;
  let html = escapeHtml(r === 'lose' ? T('ペットアリーナの試合が終わりました。') : T('試合の途中で城へ戻りました。'));
  html += T`<br>突破したウェーブ：<b>${A.cleared}</b>（撃破 ${G.kills}体）`;
  html += A.newBest
    ? T`<br><span class="gold">最高記録を更新しました！（ウェーブ${S.arena.best}）</span>`
    : T`<br>最高記録：ウェーブ${S.arena.best}`;
  // ペットごとの成長（トドメを刺した分だけ育つ）
  for (const b of A.before) {
    const pt = S.pets.find(x => x.uid === b.uid);
    if (!pt) continue;
    const k = pt.kills - b.kills;
    html += T`<br><span class="pet-line">♥${escapeHtml(pt.name)}</span>：` + (k > 0
      ? T`トドメ${k}体 ／ HP+${round1(pt.hp - b.hp)} 攻撃+${round1(pt.atk - b.atk)} 防御+${round1(pt.def - b.def)}`
      : T('<span class="muted">トドメを刺せず、成長しませんでした</span>'));
    if (canEvolve(pt)) html += T(' <span class="gold">（進化できます！）</span>');
  }
  // 連続出撃がONなら、次の試合も自動で始める（「退場する」で自分から戻った時は続けない）
  const again = S.autoSortie && r !== 'leave' && canEnterArena();
  if (again) html += T('<br><small class="muted">連続出撃がONのため、次の試合を自動で始めます（城の中を操作すると止まります）。</small>');
  S.message = { type: A.newBest ? 'good' : 'info', html };
  saveGame();
  G = null;
  hideOverlay();
  showCastle();
  if (again) startAutoSortieCountdown(true);
}

// アリーナの床（円形の闘技場）。城の外の地形の代わりに描く
function drawArenaFloor(ctx, scr) {
  const A = G.arena, R = arenaR();
  const [cx, cy] = scr(A.cx, A.cy);
  ctx.fillStyle = '#231d30';
  ctx.fillRect(0, 0, VW, VH);
  // 観客席（外側の段）
  ctx.fillStyle = '#3a2f4a';
  ctx.beginPath(); ctx.arc(cx, cy, R + 14, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#4a3d5c';
  ctx.beginPath(); ctx.arc(cx, cy, R + 8, 0, Math.PI * 2); ctx.fill();
  // 砂の床
  ctx.fillStyle = '#c9a66b';
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = '#b8955c';
  for (let y = -R; y < R; y += 8) {
    for (let x = -R + ((y / 8) & 1) * 4; x < R; x += 8) ctx.fillRect(cx + x, cy + y, 1, 1);
  }
  ctx.strokeStyle = 'rgba(120,90,50,0.45)';
  ctx.beginPath(); ctx.arc(cx, cy, R * 0.35, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
  // 縁の石
  ctx.strokeStyle = '#1b1b2f';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(cx, cy, R + 1, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = '#8a7a9a';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(cx, cy, R + 3, 0, Math.PI * 2); ctx.stroke();
}

// 観戦している勇者の位置（円の上の縁の外）
function arenaSpectatorPos() {
  const A = G.arena;
  return { x: A.cx, y: A.cy - arenaR() - 6 };
}

function updateArenaHud() {
  const A = G.arena;
  const left = G.enemies.filter(e => !e.dead).length;
  const total = A.state === 'fight' ? arenaWaveSpec(A.wave).count : 0;
  const bar = $('#hp-fill');
  bar.style.width = (total ? (total - left) / total * 100 : 100) + '%';
  bar.className = '';
  $('#hp-text').textContent = A.state === 'fight'
    ? T`ウェーブ ${A.wave} ／ 残り${left}体`
    : T`次はウェーブ ${A.wave + 1}（${Math.max(0, Math.ceil(A.t))}秒後）`;
  $('#hud-info').innerHTML =
    T('<div><b>ペットアリーナ</b> <span class="muted">（勇者は観戦中）</span></div>') +
    T`<div>突破 ${A.cleared} ／ 最高記録 ${S.arena.best} ／ 撃破 ${G.kills}</div>`;
  $('#hud-pet').innerHTML = G.pets.map(pet => `<div class="pet-line">♥${escapeHtml(pet.data.name)} ${pet.dead
    ? T('<span class="muted">（倒れた）</span>')
    : `HP ${Math.max(0, Math.ceil(pet.hp))} / ${pet.maxHp}`}</div>`).join('');
  if (G.logDirty) {
    G.logDirty = false;
    $('#hud-log').innerHTML = G.log.map(s => `<div>${escapeHtml(s)}</div>`).join('');
  }
  G.hudDirty = false;
}
