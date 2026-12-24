'use strict';

const VIEW_RANGE = 120;
const PLAYER_R = 5;
const BASE_SPEED = 48;
const CASTLE_ENTER = 30;
const CASTLE_LEAVE = 90;
const SANCTUARY = 72;
const ITEM_PICK = 11;
const FIST = { atk: 3, range: 8, speed: 1.5 };

let G = null;
let SCALE = 3, VW = 320, VH = 240, DPR = 1;
let gcv, gctx, fcv, fctx, mmctx;
let gameSpeed = 1;

// trait は特性名 → その特性を持つ装備のティア（効果量は traitVal で求める）
function computeStats(eq) {
  const w = eq.weapon, a = eq.armor;
  const trait = {};
  for (const it of [w, a]) for (const t of itemTraits(it)) trait[t] = Math.max(trait[t] || 0, it.tier);
  // 近接に弱い武器の攻撃速度の倍率。杖＋杖の心得／弓＋弓の心得なら、武器と防具それぞれのティアによる強さの掛け算で
  // 最低値（ティア1の近接に弱い）から100%までの間を取り戻す。武器と防具のティアを入れ替えても結果は同じ
  let closeMul = 1;
  if (trait.closeWeak) {
    closeMul = traitVal('closeWeak', trait.closeWeak);
    const key = w.base === 'staff' ? 'staffFocus' : w.base === 'bow' ? 'bowFocus' : null;
    if (key && trait[key]) {
      const floor = TRAIT_DEFS.closeWeak.val[0];
      const power = traitVal(key, w.tier) * traitVal(key, trait[key]);
      closeMul = Math.max(closeMul, floor + (1 - floor) * power);
    }
  }
  return {
    maxHp: Math.round(100 + (a ? a.hp : 0)),
    def: a ? a.def : 0,
    speed: BASE_SPEED * (a ? a.spd : 1),
    atk: w ? w.atk : FIST.atk,
    range: w ? weaponReach(w) : FIST.range,
    aspd: w ? w.speed : FIST.speed,
    proj: w ? (WEAPON_BASES[w.base].proj || null) : null,
    view: VIEW_RANGE + itemEgoVal(a, 'vision'),
    coldRes: hasEgo(a, 'coldRes'),
    heatRes: hasEgo(a, 'heatRes'),
    // エゴの効果量（付いていなければ 0）
    flee: itemEgoVal(a, 'flee'),
    regen: itemEgoVal(a, 'regen'),
    double: itemEgoVal(w, 'double'),
    venom: itemEgoVal(w, 'venom'),
    slow: itemEgoVal(w, 'slow'),
    giant: itemEgoVal(w, 'giant'),
    freeze: itemEgoVal(w, 'freeze'),
    burn: itemEgoVal(w, 'burn'),
    trait,
    closeMul,
  };
}

function newStatus() {
  return { poison: 0, sticky: 0, cold: 0, frost: 0, hot: 0, heat: 0 };
}

function calcDmg(atk, def) {
  return Math.max(1, Math.round(atk * atk / (atk + def) * rand(0.9, 1.1)));
}

// ---------- 出撃と帰還 ----------
function startSortie() {
  const filled = S.autoSortie ? autoEquipEmpty() : []; // 倒れた後など、装備が無いまま出撃しないように
  buildSortie(null);
  playSfx('depart');
  for (const it of filled) addLog(T`${itemDisplayName(it)}を自動で装備した`);
}

// ページを閉じた時の出撃の続きから再開する（敵と地面のアイテムは作り直す）
function resumeSortie(snap) { buildSortie(snap); }

// 出撃中の状態のうち、再開に必要なものだけをセーブ用にまとめる
const SORTIE_SNAP_V = 2;
function sortieSnapshot() {
  const p = G.player;
  return {
    v: SORTIE_SNAP_V, x: p.x, y: p.y, hp: p.hp, status: G.status,
    bag: G.bag, gold: G.gold, kills: G.kills, maxLv: G.maxLv, pattern: G.pattern, left: G.left,
    pileTaken: G.pileTaken, revived: !!G.revived, tamed: G.tamed, autoSold: G.autoSold, bossDown: G.bossDown, slotUp: G.slotUp || 0, time: G.time, weak: G.weak, recovered: G.recovered, abyss: !!G.abyss,
    pets: G.pets.map(pt => ({ x: pt.x, y: pt.y, hp: pt.hp, dead: pt.dead })),
  };
}

// 東の果て（魔境の最奥）から戻った時、魔境の王を倒すのに必要なキーアイテムをそれとなく仄めかす
function keyItemHint() {
  if (!G.abyss || S.bossFirst.temperate || G.bossDown.temperate) return '';
  const owned = base => [...S.inv, ...S.storage].some(it => it.kind === 'tool' && it.base === base);
  const lines = [];
  if (!heroWeaponKeyed()) {
    lines.push(owned('keyW')
      ? T`持ち帰った${TOOL_DEFS.keyW.name}から、熱い脈動を感じる…。鍛冶屋で武器に宿せば、あの王にも刃が届くのではないか。`
      : T('あの地の王には、どんな武器も通じない気がする…。南の果ての火口に棲む竜の心臓には、魔を焼く力が宿るという言い伝えがある。'));
  }
  if (!heroArmorKeyed()) {
    lines.push(owned('keyA')
      ? T`持ち帰った${TOOL_DEFS.keyA.name}が、静かに冷気を放っている…。鍛冶屋で防具に宿せば、あの恐ろしい波動にも耐えられるかもしれない。`
      : T('あの地に満ちる波動は、どんな鎧も貫いてしまいそうだ…。北の果ての凍てつく地には、波動を退ける護符を守る巨人がいるらしい。'));
  }
  if (!lines.length) return '';
  return T('<div class="lore-note"><b>魔境の最奥から戻った勇者は、こうつぶやいた。</b><br>')
    + lines.map(l => T`「${escapeHtml(l)}」`).join('<br>') + '</div>';
}

function isResumable(snap) { return !!snap && snap.v === SORTIE_SNAP_V; }

function saveSortie() {
  if (!G || G.ending || G.arena) return;
  S.sortie = sortieSnapshot();
  saveGame();
}

function buildSortie(snap) {
  cancelAutoSortie();
  const st = computeStats(S.equip);
  const sx = snap ? snap.x : CASTLE_X, sy = snap ? snap.y : CASTLE_Y + 30;
  G = {
    st,
    armorColor: armorColorOf(S.equip.armor),
    player: { x: sx, y: sy, hp: snap ? Math.max(1, Math.min(snap.hp, st.maxHp)) : st.maxHp, face: 1, anim: 0, atkCd: 0, toolCd: 0, moving: false, swing: 0, flash: 0 },
    enemies: [], items: [], fx: [], texts: [], log: [], bag: [],
    left: false, pattern: 'A', activeRule: -1, target: null, time: 0,
    spawnT: 0, zoneT: 0, zoneLv: 1, maxLv: 1, kills: 0, saveT: 3, hudT: 0,
    hudDirty: true, logDirty: true, ending: null,
    gold: 0, status: newStatus(), tickT: 1, regenT: 3, pileTaken: false, recovered: [], revived: false, roam: null, tamed: [], autoSold: 0,
    hits: [], lastHit: null, poisoner: null, deathReport: null,
    env: infoAt(sx, sy), curSpeed: st.speed, speedMul: 1,
    bossDown: {}, // この出撃で倒したボス（城に戻ると復活する）
  };
  if (snap) {
    Object.assign(G, {
      bag: snap.bag, gold: snap.gold, kills: snap.kills, maxLv: snap.maxLv, pattern: snap.pattern, left: snap.left,
      pileTaken: snap.pileTaken, revived: !!snap.revived, tamed: snap.tamed, autoSold: snap.autoSold, bossDown: snap.bossDown, time: snap.time,
      status: Object.assign(newStatus(), snap.status), zoneLv: G.env.lv, weak: !!snap.weak, recovered: snap.recovered || [],
    });
    if (snap.slotUp) G.slotUp = snap.slotUp;
    if (snap.abyss) G.abyss = true;
  }
  for (const l of S.piles) G.items.push({ isItem: true, pile: l, x: l.x, y: l.y, bob: 0, _d: 0 });
  // 序盤で倒れて落とした遺失物がある間は、この出撃中ずっと序盤のエリアに弱い敵しか現れない（拾った後も持ち帰るまで続く）。
  // 取り戻しやすくするための手加減なので、プレイヤーには知らせない
  if (!snap) G.weak = S.piles.some(l => l.weak);
  G.pets = S.pets.map((sp, i) => {
    const ps = snap && snap.pets && snap.pets[i];
    const pt = spawnPet(sp, ps ? ps.x : G.player.x - 14 - i * 10, ps ? ps.y : G.player.y + (i % 2 ? 6 : 0));
    if (ps) { pt.hp = Math.min(ps.hp, pt.maxHp); pt.dead = !!ps.dead; }
    return pt;
  });
  const first = !snap && S.stats.sorties === 0;
  if (!snap) {
    S.message = null;
    if (first) S.castleGuide = true; // 初めて城に戻った時に城の案内を出す
    delete S.firstGuide;
    S.stats.sorties++;
  }
  // 最初の冒険だけの手助け（updateFirstRun・handleZeroHp を参照）。ページを開き直して再開した時も続ける
  G.first = S.stats.sorties === 1;
  if (G.first) G.weak = true; // 城の近くでは弱い敵だけが現れる
  if (first) {
    // 必ず武器と防具を拾えるように、進む先（東）の道に置いておく
    G.items.push({ isItem: true, x: sx + 85, y: sy + 6, item: makeWeapon('sword', 1, 1, false), bob: 0, _d: 0 });
    G.items.push({ isItem: true, x: sx + 330, y: sy - 10, item: makeArmor('leather', 1, 1, false), bob: 3, _d: 0 });
  }
  S.sortie = sortieSnapshot();
  saveGame();
  // 再開した時は、敵とアイテムを画面のすぐ外に出し直す（開いた瞬間に目の前に敵がいる状態にはしない）
  for (let i = 0; i < 200 && G.enemies.length < 12; i++) trySpawnEnemy(!snap);
  for (let i = 0; i < 100 && G.items.filter(it => !it.pile).length < 4; i++) trySpawnItem(!snap);
  addLog(snap ? T('前回の続きから冒険を再開した') : T('城を出発した'));
  showField();
  if (first) showHudBanner(T('勇者は自動で戦います。\nあなたは作戦を決めよう！'));
  // 2回目の出撃までに早送りを一度も使っていなければ、ゲームを止めて早送りボタンを教える
  if (!snap && S.stats.sorties === 2 && !S.usedSpeedUp) showSpeedGuide();
}

// 最初の冒険：装備がそろったら（遅くとも FIRST_RUN_MAX 秒で）城へ帰り、手に入れた装備をすぐ身につけられるようにする
const FIRST_RUN_MAX = 45;
function updateFirstRun() {
  if (G.ending || G.homeTold) return;
  const armed = G.bag.some(it => it.kind === 'weapon');
  if (G.pattern !== 'R') { // HPが減った時などは、行動タスクの方で先に帰り始めている
    if (!enabledRules('R').length) return;
    if (!(armed && bagGearCount() >= 2 && G.kills >= 3) && G.time < FIRST_RUN_MAX) return;
    switchPattern('R');
  }
  G.homeTold = true;
  showHudBanner(armed ? T('装備が見つかった！\n城に戻って身につけよう') : T('城に戻って準備を整えよう'));
}

// 出撃中の画面の中央に、短い案内を数秒だけ出す
function showHudBanner(text) {
  hideHudBanner();
  const b = el('div', 'hud-banner', text);
  b.id = 'hud-banner';
  b.onanimationend = () => b.remove();
  $('#hud').appendChild(b);
}

function hideHudBanner() {
  const b = $('#hud-banner');
  if (b) b.remove();
}

function endSortie(reason) {
  if (G.ending) return;
  G.ending = { reason, t: 0 };
  hideHudBanner();
  playSfx(reason === 'death' || reason === 'giveup' ? 'death' : 'home');
  G.deathX = G.player.x;
  G.deathY = G.player.y;
  const text = { return: T('城に帰還した！'), scroll: T('帰還の巻物で城へ戻った！'), death: T('力尽きた…'), giveup: T('あきらめて城へ戻る…') }[reason];
  showOverlay(G.fled ? T('危ないところで城へ逃げ帰った！') : text, reason === 'death' || reason === 'giveup');
}

function finishSortie() {
  const r = G.ending.reason;
  let html;
  let type;
  let synthShort = 0;
  let upgrades = [];
  let filled = [];
  let reclaimed = [];
  if (r === 'return' || r === 'scroll') {
    type = 'good';
    S.stats.returns++;
    // 最初の冒険で武器を拾えずに戻った時は、1本渡す（次の「武器を装備しよう」が必ずできるように）
    if (G.first && !G.bag.some(it => it.kind === 'weapon')) G.bag.push(makeWeapon('sword', 1, 1, false));
    for (const it of G.bag) addToInventory(it);
    S.gold += G.gold;
    refillPotion();
    const equipped = autoEquipTools();
    html = escapeHtml(r === 'scroll' ? T('帰還の巻物で城に戻りました。') : T('無事に城へ帰還しました。'));
    if (G.gold) html += T`<br>持ち帰ったお金：<span class="gold">${G.gold}ゴールド</span>`;
    if (G.autoSold) html += T`（自動売却した装備${G.autoSold}個の代金を含む）`;
    html += G.bag.length
      ? T`<br>持ち帰ったアイテム：${G.bag.map(it => `<span class="t${it.tier || 0}">${escapeHtml(itemDisplayName(it))}</span>`).join(T('、'))}`
      : T('<br>持ち帰ったアイテムはありません。');
    if (equipped.length) html += T`<br>道具欄に入れた道具：${escapeHtml(equipped.join(T('、')))}`;
    if (S.autoSortie) {
      filled = autoEquipEmpty();
      for (const it of filled) html += T`<br>自動で装備：<span class="t${it.tier}">${escapeHtml(itemDisplayName(it))}</span>`;
    }
    const recovered = G.bag.filter(it => G.recovered.includes(it.uid));
    if (S.autoSortie || S.autoSynth) {
      reclaimed = reclaimGear(recovered);
      for (const c of reclaimed) html += T`<br>取り戻した装備に持ち替え：${escapeHtml(itemDisplayName(c.from))} → <span class="t${c.to.tier}">${escapeHtml(itemDisplayName(c.to))}</span>（前の装備は所持品へ）`;
    }
    if (S.autoSynth && S.autoSortie) {
      upgrades = autoUpgrade(G.bag, [...filled, ...reclaimed.map(c => c.to)]);
      for (const c of upgrades) html += T`<br>装備を持ち替え：${escapeHtml(itemDisplayName(c.from))} → <span class="t${c.to.tier}">${escapeHtml(itemDisplayName(c.to))}</span>（前の装備はロックして倉庫へ）`;
    }
    if (S.autoSynth) {
      const res = autoSynth(G.bag, recovered);
      for (const d of res.done) html += T`<br>自動合成：<span class="t${d.base.tier}">${escapeHtml(itemDisplayName(d.base))}</span>（素材${d.n}個）`;
      synthShort = res.short;
      if (res.done.length) playSfx('synth');
    }
  } else {
    type = 'bad';
    const recovered = G.bag.filter(it => G.recovered.includes(it.uid));
    const lost = G.bag.length - recovered.length;
    const dropped = applyDeath(G.deathX, G.deathY, recovered);
    html = escapeHtml(r === 'giveup' ? T('あきらめて城に戻りました（倒れた扱い）。') : T('力尽きて倒れてしまいました…'));
    if (dropped.length) html += T`<br>装備していたアイテム${recovered.length ? T('と、回収した遺失物') : ''}は倒れた場所に落としました。回収しに行きましょう。`;
    if (lost) html += T`<br>拾ったアイテム${lost}個は失われました。`;
    if (G.gold) html += T`<br>手に入れたお金${G.gold}ゴールドは失われました。`;
    if (G.deathReport) {
      S.lastDeath = G.deathReport;
      html += T('<br><button class="report-btn" data-report>倒れた原因とアドバイスを聞く</button>');
    }
    if (S.autoSortie) {
      // 素手のまま出撃しないように、所持品の装備を身につけてから連続出撃をOFFにする
      filled = autoEquipEmpty();
      for (const it of filled) html += T`<br>自動で装備：<span class="t${it.tier}">${escapeHtml(itemDisplayName(it))}</span>`;
      S.autoSortie = false;
      html += T('<br>倒れたため、連続出撃をOFFにしました。装備を整えてから出撃しましょう。');
    }
  }
  if (G.slotUp) html += T`<br><span class="pet-line">連れ歩けるペットの枠が増えました（${G.slotUp}匹まで）</span>`;
  if (G.tamed.length) html += T`<br>仲間になったペット：<span class="pet-line">${G.tamed.map(escapeHtml).join(T('、'))}</span>`;
  html += T`<br><small>撃破 ${G.kills}体 ／ 最深 Lv${G.maxLv}</small>`;
  // 城でできることは、1回に1つずつ紹介する（1回目は装備：renderFirstGuide）
  if (S.stats.sorties === 2) S.panelGuide = 'rules-panel';
  if (S.stats.sorties === 3) S.panelGuide = 'inv-panel';
  if (G.tamed.length && !S.ranchUnlocked) {
    S.ranchUnlocked = true;
    S.ranchIntro = true;
  }
  html += keyItemHint();
  S.stats.kills += G.kills;
  const endsWere = endsUnlocked();
  S.stats.maxLv = Math.max(S.stats.maxLv, G.maxLv);
  // 最深Lv10に初めて届いた時は、行き先に「〜の果て」が加わったことを教える（気づかないままになりやすいため）
  if (!endsWere && endsUnlocked()) {
    html += T('<div class="unlock-note"><b>新しい行き先が増えました！</b><br>')
      + T('行動タスクの「進む」→「方角」で、<b>北の果て・南の果て・東の果て・西の果て</b>を選べるようになりました。')
      + T('果てには、強大なボスが待つ祭壇があります。<br>')
      + T('「今いるエリアがLv○以上 → 帰城」をOFFにして、果てを目指してみましょう。</div>');
  }
  S.sortie = null;
  S.message = { type, html };
  saveGame();
  G = null;
  hideOverlay();
  showCastle();
  for (const it of filled) showToast(T`${it.kind === 'weapon' ? T('武器') : T('防具')}「${itemDisplayName(it)}」を自動で装備しました`, 'good', 4000);
  for (const c of reclaimed) showToast(T`取り戻した${c.to.kind === 'weapon' ? T('武器') : T('防具')}「${itemDisplayName(c.to)}」に持ち替えました`, 'good', 4000);
  for (const c of upgrades) {
    showToast(T`より強い${c.to.kind === 'weapon' ? T('武器') : T('防具')}「${itemDisplayName(c.to)}」に持ち替えました（前の装備は倉庫へ）`, 'good', 4000);
  }
  if (synthShort) showToast(T`お金が足りず、拾った装備${synthShort}個を自動合成できませんでした`, 'bad', 4000);
  if (type === 'good' && S.autoSortie) startAutoSortieCountdown();
  if (type === 'good') showGearTip();
}

// ---------- 出現 ----------
function spawnRing() { return Math.max(VW, VH) / 2 + 40; }

function randomSpawnPos(initial) {
  const p = G.player;
  const a = rand(0, Math.PI * 2);
  const minD = initial ? 140 : spawnRing();
  const d = rand(minD, minD + 240);
  const x = wrap(p.x + Math.cos(a) * d), y = wrap(p.y + Math.sin(a) * d);
  if (wdist(x, y, CASTLE_X, CASTLE_Y) < SAFE_RADIUS) return null;
  return { x, y };
}

function makeEnemy(idx, x, y) {
  const d = ENEMY_DEFS[idx], L = d.lv;
  const hp = Math.round(16 * Math.pow(1.45, L - 1) * d.hpMul);
  const w = enemySprites(idx).r[0].width;
  return {
    isEnemy: true, idx, d, lv: L, x, y, hp, maxHp: hp,
    atk: 5 * Math.pow(1.4, L - 1) * d.atkMul,
    edef: Math.round(Math.pow(1.35, L - 1)),
    r: Math.round(w * d.scale * 0.35),
    cd: rand(0.3, 1), wdir: null, wt: rand(0.5, 2), chasing: false,
    flash: 0, lunge: 0, anim: rand(0, 10), face: 1, _d: 0,
  };
}

function trySpawnEnemy(initial) {
  const pos = randomSpawnPos(initial);
  if (!pos) return;
  const info = infoAt(pos.x, pos.y);
  const lv = G.weak && info.lv <= WEAK_PILE_LV ? 1 : info.lv;
  G.enemies.push(makeEnemy(pickEnemyIndex(lv, info.env || 'temperate'), pos.x, pos.y));
}

function trySpawnItem(initial) {
  const pos = randomSpawnPos(initial);
  if (!pos) return;
  const info = infoAt(pos.x, pos.y);
  G.items.push({ isItem: true, x: pos.x, y: pos.y, item: randomItem(info.lv, info.env), bob: rand(0, 6), _d: 0 });
}

function enemyCap() { return 16 + G.zoneLv * 1.5; }

// ---------- ボス ----------
// 奥地の祭壇に近づくとボスが現れる。倒したボスはその出撃中は現れず、城に戻ると（倒れて戻っても）復活する
// 祭壇は画面に入った時に見つけた扱いになる。ボスはさらに近づき、祭壇から BOSS_APPEAR 以内に入った時に現れる
// （画面外から遠距離攻撃で一方的に倒せないように、画面内であることも条件にする）
const BOSS_APPEAR = 7 * TILE; // 7マス（祭壇の周りの石畳＝半径5マスの少し外側）
function altarOnScreen(l, p) {
  return Math.abs(wdelta(p.x, l.x)) < VW / 2 && Math.abs(wdelta(p.y, l.y)) < VH / 2;
}
const BOSS_LEASH = LAIR_RADIUS * TILE + 40; // 勇者が祭壇からこれより離れると追うのをやめて祭壇へ戻る

function bossIndex(key) { return ENEMY_DEFS.findIndex(d => d.boss === key && !d.phase2); }

function updateBosses() {
  const p = G.player;
  for (const l of LAIRS) {
    const onScreen = altarOnScreen(l, p);
    if (!lairFound(l.key) && onScreen) {
      discoverLair(l);
      addLog(T`${l.name}の祭壇を見つけた！（ミニマップに表示されます）`);
    }
    if (G.bossDown[l.key] || G.enemies.some(e => !e.dead && e.d.boss === l.key)) continue;
    if (!onScreen || wdist(p.x, p.y, l.x, l.y) > BOSS_APPEAR) continue;
    const e = makeEnemy(bossIndex(l.key), l.x, l.y);
    e.lair = l;
    if (e.d.special) e.spT = rand(e.d.special.every[0], e.d.special.every[1]);
    G.enemies.push(e);
    addLog(T`${l.name}の祭壇に${e.d.name}が待ち構えている…`);
    playSfx('boss');
  }
}

function heroWeaponKeyed() { return !!(S.equip.weapon && S.equip.weapon.keyed); }
function heroArmorKeyed() { return !!(S.equip.armor && S.equip.armor.keyed); }

// 特殊攻撃：charge 秒ためてから、範囲内の勇者とペットに放つ
function updateBossSpecial(e, dt) {
  const sp = e.d.special;
  if (e.charge > 0) {
    e.charge -= dt;
    if (e.charge <= 0) fireBossSpecial(e);
    return true;
  }
  if (!e.chasing) return false;
  e.spT -= dt;
  if (e.spT > 0) return false;
  e.charge = sp.charge;
  e.spT = rand(sp.every[0], sp.every[1]);
  addText(e.x, e.y - 12 * e.d.scale - 10, T`${sp.name}の構え！`, '#ff5a5a');
  addLog(T`${e.d.name}が${sp.name}の構えをとった！`);
  playSfx('charge');
  return true;
}

function fireBossSpecial(e) {
  const sp = e.d.special, p = G.player, st = G.st;
  playSfx('wave');
  G.fx.push({ type: 'wave', x: e.x, y: e.y - 6, r: sp.radius, t: 0, dur: 0.6 });
  if (wdist(e.x, e.y, p.x, p.y) <= sp.radius + PLAYER_R) {
    let dmg;
    if (heroArmorKeyed()) {
      dmg = calcDmg(enemyAtk(e) * sp.keyAtkMul, st.def);
      if (st.trait.heavy) dmg *= 1 - traitVal('heavy', st.trait.heavy);
      dmg = Math.max(1, Math.round(dmg));
    } else {
      dmg = sp.noKeyDmg;
    }
    p.hp -= dmg;
    p.flash = 0.3;
    addText(p.x, p.y - 16, String(dmg), '#ff5a5a');
    recordHit(T`${e.d.name}（Lv${e.lv}）の${sp.name}`, dmg, 'enemy', {
      lv: e.lv, enemy: e.d.name, eRange: sp.radius, eSpeed: e.d.speed, special: sp.name, keyed: heroArmorKeyed(),
    });
  }
  for (const pet of alivePets()) {
    if (wdist(e.x, e.y, pet.x, pet.y) > sp.radius + pet.r) continue;
    pet.hp -= (heroArmorKeyed() ? calcDmg(enemyAtk(e) * sp.keyAtkMul, pet.st.def) : sp.noKeyDmg) * (pet.st.abilities.includes('guard') ? 0.7 : 1);
    pet.flash = 0.3;
    if (pet.hp <= 0) petDown(pet);
  }
}

const BOSS_DROP_MIN_EGOS = 2;

// 城の中（G が無い時）でも呼べる。冒険中ならログと頭上の表示も出す
function gainTrophy(id, at, dy = 0) {
  if (!earnTrophy(id)) return;
  const t = TROPHIES.find(x => x.id === id);
  playSfx('trophy');
  if (G) {
    addLog(T`トロフィー「${t.name}」を獲得した！（${t.desc}）`);
    if (at) addText(at.x, at.y - 50 - dy, T`トロフィー「${t.name}」獲得！`, '#ffd23f');
  }
  showToast(T`トロフィー「${t.name}」を獲得しました！`, 'good', 5000);
  saveGame();
}

function bossDefeated(e) {
  G.bossDown[e.d.boss] = true;
  playSfx('bossDown');
  addLog(T`${e.d.name}を討ち倒した！（城に戻ると復活します）`);
  if (!S.bossFirst[e.d.boss]) {
    // 初めて倒したボスごとに、連れ歩けるペットの枠が1つ増える
    S.bossFirst[e.d.boss] = true;
    G.slotUp = petSlots();
    addLog(T`連れ歩けるペットの枠が増えた！（${G.slotUp}匹まで）`);
    addText(e.x, e.y - 40, T('ペットの枠が増えた！'), '#9affb0');
    saveGame();
  }
  addText(e.x, e.y - 30, T`${e.d.name}を討伐！`, '#ffd23f');
  gainTrophy(`boss_${e.d.boss}`, e);
  // 破魔・守護に頼らずに魔境の王を倒した
  if (e.d.boss === 'temperate' && !heroWeaponKeyed() && !heroArmorKeyed()) gainTrophy('pureKing', e, 12);
  const drops = [];
  if (e.d.drop) drops.push(makeTool(e.d.drop, 1));
  else {
    // 魔境の王だけが落とすティア11の装備（武器か防具のどれか1つ）。エゴは2つ確定で、3つ目以降はくじで上乗せ
    const base = Math.random() < 0.5 ? makeWeapon(choice(Object.keys(WEAPON_BASES)), 11, undefined, false) : makeArmor(choice(Object.keys(ARMOR_BASES)), 11, undefined, false);
    const t11 = guaranteedEgos(base, BOSS_DROP_MIN_EGOS);
    drops.push(t11);
    // 破魔・守護を外すための不浄の宝玉も1つ落とす
    drops.push(makeTool('purge', 1));
    addLog(T`${TOOL_DEFS.purge.name}が落ちた！`);
    addLog(T`最強の「魔王」の装備「${t11.name}」が落ちた！`);
  }
  drops.forEach((item, i) => {
    const a = i * Math.PI * 2 / drops.length;
    G.items.push({ isItem: true, x: wrap(e.x + Math.cos(a) * 10), y: wrap(e.y + Math.sin(a) * 10), item, bob: 0, _d: 0 });
  });
}

// ---------- 更新 ----------
function update(dt) {
  if (G.arena) { updateArena(dt); return; }
  const p = G.player;
  G.time += dt;
  G.zoneT -= dt;
  if (G.zoneT <= 0) {
    G.zoneT = 0.25;
    G.env = infoAt(p.x, p.y);
    G.zoneLv = G.env.lv;
    G.maxLv = Math.max(G.maxLv, G.zoneLv);
    if (AREA_TROPHY_NAMES[G.zoneLv] && !hasTrophy(`area_${G.zoneLv}`)) gainTrophy(`area_${G.zoneLv}`);
    if (G.env.biome === 'abyss') G.abyss = true; // 東の果て（魔境の最奥）に入った
  }
  G.spawnT -= dt;
  if (G.spawnT <= 0) {
    G.spawnT = 0.35;
    if (G.enemies.length < enemyCap()) trySpawnEnemy(false);
    if (G.items.filter(it => !it.pile).length < 7) trySpawnItem(false);
  }
  updateBosses();
  updatePlayer(dt);
  if (G.ending) return;
  if (G.first) updateFirstRun();
  updatePets(dt);
  updateEnemies(dt);
  updateStatus(dt);
  if (p.hp <= 0) handleZeroHp();
  updateFx(dt);
  G.saveT -= dt;
  if (G.saveT <= 0 && !G.ending) {
    G.saveT = 3;
    saveSortie();
  }
}

function updatePlayer(dt) {
  const p = G.player;
  p.atkCd -= dt;
  p.toolCd -= dt;
  p.swing = Math.max(0, p.swing - dt);
  p.flash = Math.max(0, p.flash - dt);
  for (const e of G.enemies) e._d = wdist(p.x, p.y, e.x, e.y);
  for (const it of G.items) it._d = wdist(p.x, p.y, it.x, it.y);

  const s = G.status, st = G.st;
  const slowDiv = 125 / (st.trait.nimble ? 1 - traitVal('nimble', st.trait.nimble) : 1);
  let mul = Math.max(0.2, (1 - s.sticky / slowDiv) * (1 - s.cold / slowDiv) * (1 - s.hot / slowDiv));
  if (st.flee && G.enemies.some(e => !e.dead && e._d < 70)) mul *= 1 + st.flee;
  G.speedMul = mul;
  G.curSpeed = st.speed * mul;

  p.moving = false;
  G.target = null;
  let active = -1;
  // 同じフレーム内で一度通ったパターンへは戻らない（A→B→A… の無限切替を防ぐ）
  const visited = new Set([G.pattern]);
  for (let i = 0; i < S.patterns[G.pattern].length; i++) {
    const rule = S.patterns[G.pattern][i];
    if (ruleIssue(rule, S.equip, G.pattern)) continue;
    const c = evalCond(rule.cond);
    if (!c) continue;
    if (rule.act.startsWith('pat_')) {
      const to = rule.act.slice(4);
      if (visited.has(to)) continue;
      visited.add(to);
      switchPattern(to);
      i = -1;
      continue;
    }
    if (doAction(rule.act, c.target, dt)) { active = i; break; }
  }
  if (G.ending) return;
  if (p.moving) p.anim += dt;
  if (active !== G.activeRule) { G.activeRule = active; G.hudDirty = true; }

  for (const it of G.items) {
    if (!it.taken && wdist(p.x, p.y, it.x, it.y) < ITEM_PICK) pickup(it);
  }
  G.items = G.items.filter(it => !it.taken && (it.pile || it._d < 900));

  const dc = wdist(p.x, p.y, CASTLE_X, CASTLE_Y);
  if (dc > CASTLE_LEAVE) G.left = true;
  // 出撃直後は城門前に立っているため、城を目指しているときだけは離れる前でも帰還できる
  const homing = active >= 0 && S.patterns[G.pattern][active].act === 'castle';
  if ((G.left || homing) && dc < CASTLE_ENTER) endSortie('return');
}

function switchPattern(to) {
  G.pattern = to;
  G.roam = null;
  G.activeRule = -1;
  G.hudDirty = true;
  addLog(T`${patternName(to)}の行動を開始した`);
}

function evalCond(cond) {
  const p = G.player, st = G.st;
  const num = parseNumCond(cond);
  if (num) {
    const cur = {
      hp: () => p.hp / st.maxHp * 100,
      gold: () => G.gold,
      items: () => bagGearCount(),
      kills: () => G.kills,
      area: () => infoAt(p.x, p.y).lv,
      pet: () => { const np = nearestPet(p.x, p.y); return np ? Math.round(wdist(p.x, p.y, np.x, np.y) / TILE) : Infinity; },
    }[num.type]();
    if (!(num.op === 'le' ? cur <= num.v : cur >= num.v)) return null;
    return { target: num.type === 'pet' ? nearestPet(p.x, p.y) : null };
  }
  if (cond === 'always') return { target: null };
  if (cond === 'pile_taken') return G.pileTaken ? { target: null } : null;
  if (cond === 'revived') return G.revived ? { target: null } : null; // この出撃で不死鳥の羽が発動した
  let best = null, bd = Infinity;
  const consider = (o, ok) => { if (ok && o._d < bd) { bd = o._d; best = o; } };
  if (cond === 'inrange' || cond === 'inrange_any') {
    for (const e of G.enemies) consider(e, !e.dead && e._d - e.r - PLAYER_R <= st.range);
  }
  if (cond === 'inrange_item' || cond === 'inrange_any') {
    for (const it of G.items) consider(it, !it.taken && it._d - PLAYER_R <= st.range);
  }
  if (cond === 'see_enemy' || cond === 'see_any') {
    for (const e of G.enemies) consider(e, !e.dead && e._d <= st.view);
  }
  if (cond === 'see_item' || cond === 'see_any') {
    for (const it of G.items) consider(it, !it.taken && it._d <= st.view);
  }
  return best ? { target: best } : null;
}

function doAction(act, target, dt) {
  const p = G.player;
  // 散策の基準エリアは、敵やアイテムを追う・道具を使う間だけ保ち、自分から別の場所へ向かったら決め直す
  if (act === 'castle' || act === 'pile' || act.startsWith('dir_') || act.startsWith('end_')) G.roam = null;
  if (act === 'roam') {
    roam(dt);
    return true;
  }
  if (act === 'wait') return true;
  if (act === 'castle') {
    moveToward(CASTLE_X, CASTLE_Y, dt, 0);
    return true;
  }
  if (act === 'pile') {
    // 何か所もある時は、一番近い遺失物へ向かう
    const pile = G.items.filter(it => it.pile && !it.taken).sort((a, b) => a._d - b._d)[0];
    if (!pile) return false;
    G.target = pile;
    moveToward(pile.x, pile.y, dt, 0);
    return true;
  }
  if (act.startsWith('dir_')) {
    const a = +act.slice(4) * Math.PI / 8;
    moveDir(Math.sin(a), -Math.cos(a), dt);
    return true;
  }
  if (act.startsWith('end_')) {
    moveToEnd(END_DIRS[act.slice(4)], dt);
    return true;
  }
  if (act === 'move') {
    if (!target) return false;
    G.target = target;
    moveToward(target.x, target.y, dt, target.isEnemy ? target.r + PLAYER_R + 1 : target.isPet ? PET_FOLLOW : 0);
    return true;
  }
  if (act === 'attack') {
    if (!target || !target.isEnemy) return false;
    G.target = target;
    if (target._d - target.r - PLAYER_R <= G.st.range) {
      const dx = wdelta(p.x, target.x);
      if (Math.abs(dx) > 0.5) p.face = dx > 0 ? 1 : -1;
      if (p.atkCd <= 0) playerAttack(target);
    } else {
      moveToward(target.x, target.y, dt, target.r + PLAYER_R + 1);
    }
    return true;
  }
  if (act.startsWith('tool_')) return useTool(+act.slice(5));
  return false;
}

function moveToward(tx, ty, dt, stop) {
  const p = G.player;
  const dx = wdelta(p.x, tx), dy = wdelta(p.y, ty), d = Math.hypot(dx, dy);
  if (d <= stop + 0.5) return;
  const step = Math.min(G.curSpeed * dt, d - stop);
  p.x = wrap(p.x + dx / d * step);
  p.y = wrap(p.y + dy / d * step);
  if (Math.abs(dx) > 0.3) p.face = dx > 0 ? 1 : -1;
  p.moving = true;
}

// 「〜の果て」：その奥地の祭壇へ向かう。東・西の果ては、祭壇の近くに来るまでは指定の向きに回って進む
const END_FREE_DIST = 240;
function moveToEnd(end, dt) {
  const p = G.player, l = LAIRS.find(x => x.key === end.lair);
  let dx = wdelta(p.x, l.x);
  const dy = wdelta(p.y, l.y);
  if (end.sign && Math.hypot(dx, dy) > END_FREE_DIST) {
    dx = ((l.x - p.x) % WORLD + WORLD) % WORLD;
    if (end.sign < 0) dx -= WORLD;
  }
  const d = Math.hypot(dx, dy);
  if (d <= 0.5) return;
  const step = Math.min(G.curSpeed * dt, d);
  p.x = wrap(p.x + dx / d * step);
  p.y = wrap(p.y + dy / d * step);
  if (Math.abs(dx) > 0.3) p.face = dx > 0 ? 1 : -1;
  p.moving = true;
}

function moveDir(ux, uy, dt) {
  const p = G.player;
  p.x = wrap(p.x + ux * G.curSpeed * dt);
  p.y = wrap(p.y + uy * G.curSpeed * dt);
  if (Math.abs(ux) > 0.1) p.face = ux > 0 ? 1 : -1;
  p.moving = true;
}

// ---------- 散策 ----------
// 散策を始めた場所と同じLv・同じ地形のタイル群を「エリア」とみなし、その中を歩き回る
const ROAM_SEARCH = 48;

function inRoamArea(x, y) {
  const i = infoAt(x, y);
  return i.lv === G.roam.lv && i.biome === G.roam.biome;
}

// 16方向を（開始方向をランダムにして）順に調べ、エリア内をまっすぐ3歩以上進める最初の方向へ向かう。
// どの方向も短ければ、いちばん長く進める方向で妥協する（細い場所や境目でも立ち止まらない）
function pickRoamGoal() {
  const p = G.player;
  const a0 = rand(0, Math.PI * 2);
  let best = null, bestLen = 0;
  for (let k = 0; k < 16; k++) {
    const a = a0 + k * Math.PI / 8, ux = Math.cos(a), uy = Math.sin(a);
    const want = Math.floor(rand(4, 11));
    let len = 0;
    for (let s = 1; s <= want && inRoamArea(p.x + ux * s * TILE, p.y + uy * s * TILE); s++) len = s;
    const goal = { x: wrap(p.x + ux * len * TILE), y: wrap(p.y + uy * len * TILE) };
    if (len >= 3) return goal;
    if (len > bestLen) { bestLen = len; best = goal; }
  }
  return bestLen >= 2 ? best : null;
}

// 小さな飛び地に閉じ込められた時は、少し離れた同じエリアへ（いったん外を通ってでも）移る
function jumpRoamGoal() {
  const t = nearestRoamTile(3);
  if (t) t.cross = true;
  return t;
}

function nearestRoamTile(minRing = 1) {
  const p = G.player, r = G.roam;
  const ptx = Math.floor(wrap(p.x) / TILE), pty = Math.floor(wrap(p.y) / TILE);
  let best = null, bd = Infinity;
  const check = (dx, dy) => {
    const i = tileInfo(ptx + dx, pty + dy);
    const d = Math.hypot(dx, dy);
    if (i.lv === r.lv && i.biome === r.biome && d < bd) { bd = d; best = { x: wrap(p.x + dx * TILE), y: wrap(p.y + dy * TILE) }; }
  };
  for (let n = minRing; n <= ROAM_SEARCH && !best; n++) {
    for (let d = -n; d <= n; d++) { check(d, -n); check(d, n); }
    for (let d = -n + 1; d < n; d++) { check(-n, d); check(n, d); }
  }
  return best;
}

function roam(dt) {
  const p = G.player;
  if (!G.roam) {
    const i = infoAt(p.x, p.y);
    G.roam = { lv: i.lv, biome: i.biome, goal: null, back: null, t: 0 };
  }
  const r = G.roam;
  r.t -= dt;
  const reached = r.goal && wdist(p.x, p.y, r.goal.x, r.goal.y) < 2;
  if (!inRoamArea(p.x, p.y)) {
    if (r.goal && r.goal.cross && !reached && r.t > 0) { moveToward(r.goal.x, r.goal.y, dt, 0); return; }
    // 敵やアイテムを追ってエリアを出たときは、いちばん近いエリア内の地点まで戻る
    if (!r.back || r.t <= 0) { r.back = nearestRoamTile(); r.goal = null; r.t = 8; }
    if (r.back) { moveToward(r.back.x, r.back.y, dt, 0); return; }
    G.roam = null;
    return;
  }
  r.back = null;
  if (!r.goal || reached || r.t <= 0) {
    r.goal = pickRoamGoal() || jumpRoamGoal();
    r.t = 6;
  }
  if (r.goal) moveToward(r.goal.x, r.goal.y, dt, 0);
}

const CLOSE_WEAK_DIST = 12;
const CLEAVE_RADIUS = 24;

function playerAttack(e) {
  const p = G.player, st = G.st, tr = st.trait;
  const crowded = tr.closeWeak && G.enemies.some(o => !o.dead && o._d - o.r - PLAYER_R <= CLOSE_WEAK_DIST);
  p.atkCd = 1 / (st.aspd * (crowded ? st.closeMul : 1));
  p.swing = 0.22;
  hitEnemy(e);
  if (st.double && !e.dead && Math.random() < st.double) {
    addText(e.x, e.y - 22, T('連撃'), '#ffe08a');
    hitEnemy(e);
  }
  if (tr.cleave) {
    for (const o of G.enemies) {
      if (o === e || o.dead || wdist(e.x, e.y, o.x, o.y) - o.r > CLEAVE_RADIUS) continue;
      G.fx.push({ type: 'slash', x: o.x, y: o.y - 5, t: 0, dur: 0.18, face: p.face });
      damageEnemy(o, Math.max(1, Math.round(calcDmg(st.atk, o.edef) * traitVal('cleave', tr.cleave))));
    }
  }
  const frost = Math.floor(G.status.frost);
  if (frost > 0) {
    p.hp -= frost;
    recordHit(T('凍傷（攻撃した時の反動）'), frost, 'frost');
    addText(p.x, p.y - 20, String(frost), STATUS_DEFS.frost.color);
  }
}

const VENOM_TIME = 5;
const SLOW_TIME = 3;
const GIANT_LV = 8; // 巨人殺し：ボスとこのLv以上の敵へのダメージが増える
const FREEZE_TIME = 1;
const FREEZE_TIME_BOSS = 0.3;
const BURN_TIME = 4;
// 効果量（毒・鈍足・巨人殺し・凍結の確率・火傷）は武器のティアで決まる（G.st の各値）

// 敵の今の攻撃力（火傷中は下がる）
function enemyAtk(e) { return e.atk * (e.burnT > 0 ? 1 - e.burnCut : 1); }

function hitEnemy(e) {
  const p = G.player, st = G.st, tr = st.trait;
  if (st.proj) G.fx.push({ type: st.proj, x: p.x, y: p.y - 5, tx: e.x, ty: e.y - 5, t: 0, dur: 0.16 });
  else G.fx.push({ type: 'slash', x: e.x, y: e.y - 5, t: 0, dur: 0.18, face: p.face });
  if (tr.tame) e.whipped = Math.max(e.whipped || 0, tr.tame);
  let dmg = calcDmg(st.atk, tr.magic ? 0 : e.edef);
  if (tr.magic) dmg = Math.round(dmg * traitVal('magic', tr.magic));
  const crit = tr.crit && Math.random() < traitVal('crit', tr.crit);
  if (crit) dmg *= 2;
  playSfx(crit ? 'crit' : st.proj ? 'shot' : 'slash');
  if (st.giant && (e.d.boss || e.lv >= GIANT_LV)) dmg = Math.round(dmg * (1 + st.giant));
  damageEnemy(e, dmg, crit);
  if (e.dead) return;
  if (st.venom) {
    e.venomT = VENOM_TIME;
    e.venomDmg = Math.max(1, Math.round(st.atk * st.venom));
    if (!(e.venomTick > 0)) e.venomTick = 1;
  }
  if (st.slow) { e.slowT = SLOW_TIME; e.slowCut = st.slow; }
  if (st.burn) { e.burnCut = e.burnT > 0 ? Math.max(e.burnCut || 0, st.burn) : st.burn; e.burnT = BURN_TIME; }
  if (st.freeze && Math.random() < st.freeze) {
    e.freezeT = Math.max(e.freezeT || 0, e.d.boss ? FREEZE_TIME_BOSS : FREEZE_TIME);
    addText(e.x, e.y - 22, T('凍結'), '#9fe8ff');
  }
  if (tr.knockback && !e.d.boss) {
    const dx = wdelta(p.x, e.x), dy = wdelta(p.y, e.y), d = Math.hypot(dx, dy) || 1;
    const kb = traitVal('knockback', tr.knockback);
    e.x = wrap(e.x + dx / d * kb);
    e.y = wrap(e.y + dy / d * kb);
  }
}

function damageEnemy(e, dmg, crit, color) {
  // 武器にキーアイテムを合成していないと、魔境の王へのダメージは keyRes 分の1（下限1）
  if (e.d.keyRes && !heroWeaponKeyed()) {
    dmg = Math.max(1, Math.floor(dmg / e.d.keyRes));
    if (!e.warned) { e.warned = true; addLog(T`${e.d.name}には攻撃がほとんど効かない…（武器に${TOOL_DEFS.keyW.name}の合成が必要）`); }
  }
  e.hp -= dmg;
  e.flash = 0.12;
  e.chasing = true;
  addText(e.x, e.y - 14, crit ? T`会心！${dmg}` : String(dmg), crit ? '#ffd23f' : (color || '#ffffff'));
  if (e.hp <= 0 && !e.dead && e.d.next) { transformBoss(e); return; }
  if (e.hp <= 0 && !e.dead && G.arena) {
    // アリーナではお金・アイテムは落とさず、仲間にもならない
    e.dead = true;
    G.kills++;
    G.fx.push({ type: 'puff', x: e.x, y: e.y - 4, t: 0, dur: 0.35 });
    return;
  }
  if (e.hp <= 0 && !e.dead) {
    e.dead = true;
    G.kills++;
    playSfx('kill');
    markDefeated(e.idx);
    const gold = Math.max(1, Math.round(3 * Math.pow(1.45, e.lv - 1) * rand(0.8, 1.2) * (e.d.boss ? 40 : 1)));
    G.gold += gold;
    addText(e.x, e.y - 4, T`+${gold}ゴールド`, '#ffd23f');
    G.fx.push({ type: 'puff', x: e.x, y: e.y - 4, t: 0, dur: 0.35 });
    addLog(T`${e.d.name}（Lv${e.lv}）を倒した（+${gold}ゴールド）`);
    if (e.d.boss) bossDefeated(e);
    else if (Math.random() < 0.15 + e.lv * 0.01) {
      G.items.push({ isItem: true, x: e.x, y: e.y, item: randomItem(e.lv, infoAt(e.x, e.y).env), bob: 0, _d: 0 });
    }
    if (e.whipped && canTame()) tryTame(e);
  }
}

// ムチで攻撃した敵が倒れた時の仲間判定。e.whipped は攻撃に使ったムチのティア
function tryTame(e) {
  if (!e.d.boss) {
    if (tameAllowed(e.idx) && Math.random() < traitVal('tame', e.whipped)) tameEnemy(e);
    return;
  }
  if (Math.random() >= bossTameChance(e.whipped)) return;
  // 魔境の王（第2段階）は、第1段階か第2段階のどちらかが仲間になる（第2段階の方がレア）
  let idx = e.idx;
  if (e.d.phase2) {
    const first = ENEMY_DEFS.findIndex(d => d.next === e.d.key);
    const cands = [first, e.idx].filter(tameAllowed);
    if (!cands.length) return;
    idx = cands.length === 1 ? cands[0] : (Math.random() < BOSS_TAME_RARE ? e.idx : first);
  } else if (!tameAllowed(idx)) return;
  tameEnemy(e, idx);
}

// 第1段階のHPが尽きると、その場で第2段階に変身してHP全快で再戦する（ゴールドや撃破数は第2段階を倒した時）
function transformBoss(e) {
  markDefeated(e.idx);
  const idx = ENEMY_DEFS.findIndex(d => d.key === e.d.next);
  const n = makeEnemy(idx, e.x, e.y);
  Object.assign(e, { idx, d: n.d, hp: n.hp, maxHp: n.maxHp, atk: n.atk, edef: n.edef, r: n.r, charge: 0, warned: false, flash: 0.5 });
  e.spT = rand(e.d.special.every[0], e.d.special.every[1]);
  G.fx.push({ type: 'revive', x: e.x, y: e.y - 10, t: 0, dur: 1.0 });
  G.fx.push({ type: 'wave', x: e.x, y: e.y - 6, r: 60, t: 0, dur: 0.8 });
  addText(e.x, e.y - 12 * e.d.scale - 10, T('真の姿を現した！'), '#ff5a5a');
  addLog(T`${ENEMY_DEFS[idx].name}が現れた！ HPが全快した`);
  playSfx('boss');
}

// ---------- ペット ----------
const PET_FOLLOW = 14;
const PET_LEASH = 90;
const PET_ASSIST = 70;

// data は S.pets の要素（成長はそこに記録される）
function spawnPet(data, x, y) {
  const d = ENEMY_DEFS[data.idx], st = petStats(data);
  const evo = !!data.evolved, evoScale = petScale(data);
  return {
    isPet: true, data, idx: data.idx, d, st, x: wrap(x), y: wrap(y), hp: st.maxHp, maxHp: st.maxHp,
    evo, evoScale, r: Math.round(petSprites(data).r[0].width * d.scale * evoScale * 0.35),
    cd: 0, face: 1, anim: 0, flash: 0, lunge: 0, dead: false, target: null, regenT: 1,
    breathT: BREATH_TIME / 2, breezeT: BREEZE_TIME, undyingUsed: false,
  };
}

function alivePets() { return G.pets.filter(pt => !pt.dead); }
// 守護の光：連れ歩いている（倒れていない）ペットが持っていれば、勇者の受けるダメージ−10%
function petAegis() { return G.pets.some(pt => !pt.dead && pt.st.abilities.includes('aegis')); }
// 威圧：その敵の近く（HOWL_RANGE 以内）に威圧を持つペットがいるか
const HOWL_RANGE = 48;
function howled(e) { return G.pets.some(pt => !pt.dead && pt.st.abilities.includes('howl') && wdist(pt.x, pt.y, e.x, e.y) <= HOWL_RANGE); }

// 2匹以上連れている時の条件・行動は、(x, y) に一番近い（倒れていない）ペットを対象にする
function nearestPet(x, y) {
  let best = null, bd = Infinity;
  for (const pt of alivePets()) {
    const d = wdist(x, y, pt.x, pt.y);
    if (d < bd) { bd = d; best = pt; }
  }
  return best;
}

function petDown(pet) {
  // 不屈：出撃ごとに1度だけ踏みとどまる
  if (pet.st.abilities.includes('undying') && !pet.undyingUsed) {
    pet.undyingUsed = true;
    pet.hp = Math.round(pet.maxHp * 0.5);
    addText(pet.x, pet.y - 22, T('不屈！'), '#ffd23f');
    G.fx.push({ type: 'revive', x: pet.x, y: pet.y - 5, t: 0, dur: 0.6 });
    return;
  }
  pet.hp = 0;
  pet.dead = true;
  pet.target = null;
  G.fx.push({ type: 'puff', x: pet.x, y: pet.y - 4, t: 0, dur: 0.35 });
  addLog(G.arena ? T`ペットの${pet.data.name}は倒れた` : T`ペットの${pet.data.name}は倒れて城に戻った`);
  G.hudDirty = true;
}

// idx: 仲間になる敵（魔境の王は第1段階・第2段階のどちらか）
function tameEnemy(e, idx = e.idx) {
  const pet = makePet(idx);
  const name = ENEMY_DEFS[idx].name;
  G.tamed.push(pet.name);
  playSfx('tame');
  gainTrophy('tame', e, 12);
  G.fx.push({ type: 'revive', x: e.x, y: e.y - 5, t: 0, dur: 0.8 });
  if (S.pets.length < petSlots()) {
    S.pets.push(pet);
    G.pets.push(spawnPet(pet, e.x, e.y));
    addText(e.x, e.y - 22, T('ペットになった！'), '#9affb0');
    addLog(T`${name}がペットになった！`);
  } else {
    S.ranch.pets.push(pet);
    addText(e.x, e.y - 22, T('牧舎へ送った！'), '#9affb0');
    addLog(T`${name}が仲間になり、牧舎へ送られた`);
  }
  G.hudDirty = true;
  saveGame();
}

function movePet(pet, tx, ty, speed, stop, dt) {
  const dx = wdelta(pet.x, tx), dy = wdelta(pet.y, ty), d = Math.hypot(dx, dy);
  if (d <= stop + 0.5) return;
  const step = Math.min(speed * dt, d - stop);
  pet.x = wrap(pet.x + dx / d * step);
  pet.y = wrap(pet.y + dy / d * step);
  if (Math.abs(dx) > 0.3) pet.face = dx > 0 ? 1 : -1;
  pet.anim += dt;
}

// 勇者の近くにいる敵と戦い、敵がいなければ勇者の後ろをついていく
function updatePets(dt) {
  for (const pet of G.pets) if (!pet.dead) updatePet(pet, dt);
}

function updatePet(pet, dt) {
  const p = G.player, ps = pet.st;
  pet.cd -= dt;
  pet.flash = Math.max(0, pet.flash - dt);
  pet.lunge = Math.max(0, pet.lunge - dt);
  if (ps.abilities.includes('breeze')) {
    // 癒しの風：自分・ほかのペット・勇者をまとめて回復
    pet.breezeT -= dt;
    if (pet.breezeT <= 0) {
      pet.breezeT = BREEZE_TIME;
      if (G.arena) addText(pet.x, pet.y - 20, T('癒しの風'), '#9affb0');
      else {
        p.hp = Math.min(G.st.maxHp, p.hp + Math.max(1, Math.round(G.st.maxHp * BREEZE_PCT)));
        addText(p.x, p.y - 20, T('癒しの風'), '#9affb0');
      }
      for (const o of alivePets()) o.hp = Math.min(o.maxHp, o.hp + Math.max(1, Math.round(o.maxHp * BREEZE_PCT)));
      G.fx.push({ type: 'revive', x: pet.x, y: pet.y - 5, t: 0, dur: 0.5 });
    }
  }
  if (ps.abilities.includes('breath')) pet.breathT -= dt;
  // 再生：戦闘中も毎秒、最大HPの3%回復
  if (ps.abilities.includes('petRegen') && pet.hp < pet.maxHp) pet.hp = Math.min(pet.maxHp, pet.hp + pet.maxHp * 0.03 * dt);
  if (ps.heal) {
    const hero = { x: p.x, y: p.y, get hp() { return p.hp; }, set hp(v) { p.hp = v; }, maxHp: G.st.maxHp };
    castHeal(pet, ps.heal, healAmount(ps.atk, ps.heal), G.arena ? alivePets() : [hero, ...alivePets()], dt);
  }
  // アリーナでは勇者から離れても戦い続け、一番近い敵を狙う。敵がいなければ中央で待つ
  if (G.arena) {
    pet.target = arenaTargetFor(pet);
    if (pet.target) { petFight(pet, pet.target, dt); return; }
    movePet(pet, G.arena.cx, G.arena.cy, ps.speed, 20, dt);
    return;
  }
  const dp = wdist(pet.x, pet.y, p.x, p.y);
  let tgt = pet.target;
  if (tgt && (tgt.dead || dp > PET_LEASH || wdist(tgt.x, tgt.y, p.x, p.y) > PET_ASSIST + 30)) tgt = null;
  if (!tgt && dp <= PET_LEASH) {
    let bd = Infinity;
    for (const e of G.enemies) {
      if (e.dead || wdist(e.x, e.y, p.x, p.y) > PET_ASSIST) continue;
      const d = wdist(e.x, e.y, pet.x, pet.y);
      if (d < bd) { bd = d; tgt = e; }
    }
  }
  pet.target = tgt;
  if (tgt) { petFight(pet, tgt, dt); return; }
  movePet(pet, p.x, p.y, ps.speed, PET_FOLLOW, dt);
  pet.regenT -= dt;
  if (pet.regenT <= 0) {
    pet.regenT = 1;
    pet.hp = Math.min(pet.maxHp, pet.hp + Math.max(1, Math.round(pet.maxHp * 0.02)));
  }
}

// 狙った敵へ近づいて攻撃する（届けばブレス、なければ普通の攻撃）
function petFight(pet, tgt, dt) {
  const ps = pet.st;
  const dx = wdelta(pet.x, tgt.x), d = wdist(pet.x, pet.y, tgt.x, tgt.y);
  if (ps.abilities.includes('breath') && pet.breathT <= 0 && d - pet.r - tgt.r <= BREATH_RANGE) {
    if (Math.abs(dx) > 0.5) pet.face = dx > 0 ? 1 : -1;
    petBreath(pet, tgt);
  } else if (d - pet.r - tgt.r <= ps.range) {
    if (Math.abs(dx) > 0.5) pet.face = dx > 0 ? 1 : -1;
    if (pet.cd <= 0) petAttack(pet, tgt);
  } else {
    movePet(pet, tgt.x, tgt.y, ps.speed, pet.r + tgt.r + ps.range - 1, dt);
  }
}

const BREATH_TIME = 6;
const BREATH_RANGE = 60;
const BREATH_RADIUS = 30;
const BREEZE_TIME = 10;
const BREEZE_PCT = 0.08;

// 特殊能力の付いた攻撃が敵に当たった後の効果（毒・凍結・火傷）
function petHitEffects(pet, e, kind) {
  if (e.dead) return;
  if (kind === 'venom') {
    e.venomT = VENOM_TIME;
    e.venomDmg = Math.max(1, Math.round(pet.st.atk * 0.3));
    if (!(e.venomTick > 0)) e.venomTick = 1;
  } else if (kind === 'freeze' && Math.random() < 0.2) {
    e.freezeT = Math.max(e.freezeT || 0, e.d.boss ? FREEZE_TIME_BOSS : FREEZE_TIME);
    addText(e.x, e.y - 22, T('凍結'), '#9fe8ff');
  } else if (kind === 'burn') {
    e.burnCut = e.burnT > 0 ? Math.max(e.burnCut || 0, 0.3) : 0.3;
    e.burnT = BURN_TIME;
  }
}

// ペットの攻撃が敵を倒した時の成長
function petKilled(pet, e) {
  const gain = growPet(pet.data, e);
  const before = pet.maxHp;
  pet.st = petStats(pet.data);
  pet.maxHp = pet.st.maxHp;
  pet.hp += pet.maxHp - before;
  addText(pet.x, pet.y - 22, T`攻撃+${round1(gain.atk)}${gain.spd > 0 ? T` 移動+${petSpeedPct(gain.spd)}%` : ''}`, '#9affb0');
  G.hudDirty = true;
}

// ブレス：狙った敵とその周りの敵に、攻撃力の150%のダメージ。炎の竜は火傷、氷の竜は凍結（必ず）も付く
function petBreath(pet, tgt) {
  pet.breathT = BREATH_TIME;
  pet.cd = Math.max(pet.cd, pet.st.interval * 0.5);
  const ice = pet.d.effect === 'ice';
  G.fx.push({ type: ice ? 'ice' : 'fire', x: pet.x, y: pet.y - 5, tx: tgt.x, ty: tgt.y - 5, t: 0, dur: 0.22 });
  G.fx.push({ type: 'wave', x: tgt.x, y: tgt.y - 4, r: BREATH_RADIUS, t: 0, dur: 0.4 });
  addText(pet.x, pet.y - 24, T('ブレス'), ice ? '#9fe8ff' : '#ffb04a');
  for (const e of [...G.enemies]) {
    if (e.dead || wdist(e.x, e.y, tgt.x, tgt.y) - e.r > BREATH_RADIUS) continue;
    damageEnemy(e, Math.max(1, Math.round(calcDmg(pet.st.atk * 1.5, e.edef))), false, '#9affb0');
    if (!e.dead) {
      if (ice) { e.freezeT = Math.max(e.freezeT || 0, e.d.boss ? FREEZE_TIME_BOSS : FREEZE_TIME); }
      else { e.burnCut = e.burnT > 0 ? Math.max(e.burnCut || 0, 0.3) : 0.3; e.burnT = BURN_TIME; }
    } else petKilled(pet, e);
  }
}

function petAttack(pet, e) {
  pet.cd = pet.st.interval;
  if (pet.d.ranged) G.fx.push({ type: pet.d.ranged, x: pet.x, y: pet.y - 5, tx: e.x, ty: e.y - 5, t: 0, dur: 0.22 });
  else pet.lunge = 0.15;
  const abs = pet.st.abilities;
  const before = e.hp;
  const dmg = calcDmg(pet.st.atk, e.edef);
  damageEnemy(e, dmg, false, '#9affb0');
  if (abs.includes('drain')) {
    const dealt = Math.max(0, Math.min(dmg, before - Math.max(0, e.hp)));
    if (dealt > 0) pet.hp = Math.min(pet.maxHp, pet.hp + Math.max(1, Math.round(dealt * 0.2)));
  }
  for (const k of ['venom', 'freeze', 'burn']) if (abs.includes(k)) petHitEffects(pet, e, k);
  if (abs.includes('cleave')) {
    for (const o of [...G.enemies]) {
      if (o === e || o.dead || wdist(e.x, e.y, o.x, o.y) - o.r > CLEAVE_RADIUS) continue;
      G.fx.push({ type: 'slash', x: o.x, y: o.y - 5, t: 0, dur: 0.18, face: pet.face });
      damageEnemy(o, Math.max(1, Math.round(calcDmg(pet.st.atk, o.edef) * 0.5)), false, '#9affb0');
      if (o.dead) petKilled(pet, o);
    }
  }
  if (!e.dead) return;
  petKilled(pet, e);
}

function enemyAttackPet(e, pet) {
  e.cd = e.d.interval;
  const dmg = Math.max(1, Math.round(calcDmg(enemyAtk(e), pet.st.def) * (pet.st.abilities.includes('guard') ? 0.7 : 1)));
  pet.hp -= dmg;
  pet.flash = 0.15;
  addText(pet.x, pet.y - 14, String(dmg), '#ffb0b0');
  if (e.d.ranged) G.fx.push({ type: e.d.ranged, x: e.x, y: e.y - 5, tx: pet.x, ty: pet.y - 5, t: 0, dur: 0.22 });
  else e.lunge = 0.15;
  if (pet.hp <= 0) petDown(pet);
}

function enemyAttack(e) {
  const p = G.player, st = G.st, s = G.status;
  e.cd = e.d.interval;
  const tr = st.trait;
  if (tr.parry && !e.d.ranged && Math.random() < traitVal('parry', tr.parry)) {
    e.lunge = 0.15;
    addText(p.x, p.y - 16, T('受け流し'), '#cfe8ff');
    return;
  }
  let dmg = calcDmg(enemyAtk(e), st.def);
  if (tr.arrowGuard && e.d.ranged) dmg *= 1 - traitVal('arrowGuard', tr.arrowGuard);
  if (tr.heavy) dmg *= 1 - traitVal('heavy', tr.heavy);
  if (petAegis()) dmg *= 0.9;
  dmg = Math.max(1, Math.round(dmg));
  p.hp -= dmg;
  p.flash = 0.15;
  addText(p.x, p.y - 16, String(dmg), '#ff5a5a');
  // 攻撃の種類を持つ敵（魔境の王・真の姿）は、攻撃のたびにどれかを選ぶ
  const atk = e.d.attacks ? weightedChoice(e.d.attacks, a => a.w) : null;
  const effect = atk ? atk.effect || null : e.d.effect || null;
  const label = T`${e.d.name}（Lv${e.lv}）の${atk ? atk.name : ATTACK_NAMES[e.d.key] || T('攻撃')}`;
  const curRule = S.patterns[G.pattern][G.activeRule];
  playSfx('hurt');
  recordHit(label, dmg, 'enemy', {
    lv: e.lv, effect, enemy: e.d.name, eRange: e.d.range, eSpeed: e.d.speed,
    retreating: G.pattern === 'R' || (!!curRule && curRule.act === 'castle'),
  });
  const fx = atk ? atk.fx : e.d.ranged;
  if (fx) G.fx.push({ type: fx, x: e.x, y: e.y - 5, tx: p.x, ty: p.y - 5, t: 0, dur: 0.22 });
  if (!e.d.ranged) e.lunge = 0.15;
  if (atk && atk.effect) addText(e.x, e.y - 12 * e.d.scale - 10, atk.name, EFFECT_COLORS[atk.effect]);
  switch (effect) {
    case 'poison':
      // 重装（板金鎧）は毒が半減する
      s.poison += Math.max(1, Math.round(enemyAtk(e) * 0.3 * (tr.heavy ? 0.5 : 1)));
      G.poisoner = label;
      break;
    case 'sticky':
      if (!tr.heavy) s.sticky = Math.min(100, s.sticky + 25);
      break;
    case 'ice':
      if (!st.coldRes) {
        s.frost += Math.max(1, Math.round(e.lv * 0.3));
        s.cold = Math.min(100, s.cold + 8);
      }
      break;
    case 'fire':
      if (!st.heatRes) s.hot = Math.min(100, s.hot + 20);
      break;
  }
}

// 状態異常と環境
function updateStatus(dt) {
  const s = G.status, st = G.st, p = G.player, env = G.env;
  if (env.env === 'cold' && !st.coldRes) {
    s.cold = Math.min(100, s.cold + 3 * env.sev * dt);
    if (s.cold >= 60) s.frost += 0.15 * env.sev * dt;
  } else {
    s.cold = Math.max(0, s.cold - 10 * dt);
    s.frost = Math.max(0, s.frost - 0.5 * dt);
  }
  if (env.env === 'hot' && !st.heatRes) {
    s.hot = Math.min(100, s.hot + 3 * env.sev * dt);
    if (s.hot >= 60) s.heat += 0.15 * env.sev * dt;
  } else {
    s.hot = Math.max(0, s.hot - 10 * dt);
    s.heat = Math.max(0, s.heat - 0.5 * dt);
  }
  s.sticky = Math.max(0, s.sticky - 6 * dt);

  G.tickT -= dt;
  if (G.tickT <= 0) {
    G.tickT += 1;
    if (s.poison >= 1) {
      const d = Math.floor(s.poison);
      p.hp -= d;
      recordHit(T('毒による継続ダメージ'), d, 'poison', { from: G.poisoner });
      addText(p.x - 6, p.y - 16, String(d), STATUS_DEFS.poison.color);
      s.poison = Math.max(0, s.poison - Math.max(1, s.poison * 0.15));
    } else {
      s.poison = 0;
    }
    if (s.heat >= 1) {
      const d = Math.floor(s.heat);
      p.hp -= d;
      recordHit(T('熱中症による継続ダメージ'), d, 'heat');
      addText(p.x + 6, p.y - 16, String(d), STATUS_DEFS.heat.color);
    }
  }
  if (st.regen) {
    G.regenT -= dt;
    if (G.regenT <= 0) {
      G.regenT = 3;
      if (p.hp < st.maxHp && p.hp > 0) {
        const before = p.hp;
        p.hp = Math.min(st.maxHp, p.hp + Math.max(1, Math.round(st.maxHp * st.regen)));
        addText(p.x, p.y - 18, `+${Math.round(p.hp - before)}`, '#6dff8a');
      }
    }
  }
}

function consumeTool(i) {
  const t = S.equip.tools[i];
  t.count--;
  if (t.count <= 0 && !TOOL_DEFS[t.base].fixed) S.equip.tools[i] = null;
  G.hudDirty = true;
}

function useTool(n) {
  const p = G.player, st = G.st;
  const t = S.equip.tools[n];
  if (!t || t.count <= 0 || p.toolCd > 0) return false;
  const def = TOOL_DEFS[t.base];
  if (def.use === 'passive') return false;
  consumeTool(n);
  p.toolCd = 1.0;
  addLog(T`${def.name}を使った`);
  if (def.use === 'potion') {
    const amount = Math.round(st.maxHp * def.amount);
    const before = p.hp;
    playSfx('heal');
    p.hp = Math.min(st.maxHp, p.hp + amount);
    G.status = newStatus();
    G.hudDirty = true;
    addText(p.x, p.y - 18, `+${Math.round(p.hp - before)}`, '#6dff8a');
    G.fx.push({ type: 'heal', x: p.x, y: p.y, t: 0, dur: 0.6 });
  } else if (def.use === 'return') {
    G.fx.push({ type: 'revive', x: p.x, y: p.y - 5, t: 0, dur: 0.6 });
    endSortie('scroll');
  }
  return true;
}

function handleZeroHp() {
  const p = G.player;
  for (let i = 0; i < S.equip.tools.length; i++) {
    const t = S.equip.tools[i];
    if (t && TOOL_DEFS[t.base].use === 'passive') {
      consumeTool(i);
      G.revived = true;
      p.hp = G.st.maxHp;
      G.fx.push({ type: 'revive', x: p.x, y: p.y - 5, t: 0, dur: 0.8 });
      addText(p.x, p.y - 22, T('復活！'), '#ffd23f');
      playSfx('revive');
      addLog(T`${t.name}が発動！ HP全快で復活した`);
      return;
    }
  }
  // 最初の冒険では倒れない。拾った物を持ったまま城へ逃げ帰る
  if (G.first) {
    p.hp = 1;
    G.fled = true;
    endSortie('return');
    return;
  }
  p.hp = 0;
  G.deathReport = buildDeathReport();
  endSortie('death');
}

function recordHit(label, amount, kind, extra) {
  const h = Object.assign({ t: G.time, label, amount, kind }, extra);
  G.hits.push(h);
  if (G.hits.length > 300) G.hits.shift();
  G.lastHit = h;
}

// 条件「拾った装備」で数えるのは武器・防具だけ
function bagGearCount() { return G.bag.filter(it => it.kind !== 'tool').length; }

function pickup(it) {
  it.taken = true;
  if (it.pile) {
    const items = it.pile.items;
    G.bag.push(...items);
    G.recovered.push(...items.map(x => x.uid));
    S.piles = S.piles.filter(l => l !== it.pile);
    G.pileTaken = true;
    addLog(T`遺失物を回収した（${items.length}個）`);
    addText(it.x, it.y - 12, T('遺失物を回収！'), '#ffd23f');
    playSfx('rare');
  } else if (it.item.kind === 'tool' && TOOL_DEFS[it.item.base].max && ownedToolCount(it.item.base) + it.item.count > TOOL_DEFS[it.item.base].max) {
    // 上限まで持っている道具は、入りきらない分をその場で売却する
    const d = TOOL_DEFS[it.item.base];
    const room = Math.max(0, d.max - ownedToolCount(it.item.base));
    const over = it.item.count - room;
    if (room > 0) G.bag.push(Object.assign({}, it.item, { uid: nextUid(), count: room }));
    const price = over * d.price;
    G.gold += price;
    addLog(T`${d.name}は${d.max}個までしか持てないため、${over}個を売却した（+${price}ゴールド）`);
    playSfx('coin');
    addText(it.x, it.y - 12, T`売却 +${price}ゴールド`, '#ffd23f');
  } else if (autoSells(it.item)) {
    const price = sellPrice(it.item);
    G.gold += price;
    G.autoSold++;
    addLog(T`${itemDisplayName(it.item)}を拾って自動売却した（+${price}ゴールド）`);
    playSfx('coin');
    addText(it.x, it.y - 12, T`売却 +${price}ゴールド`, '#ffd23f');
  } else {
    G.bag.push(it.item);
    addLog(T`${itemDisplayName(it.item)}を拾った`);
    // エゴ付き・オリハルコン以上・キーアイテムは、特別な音で知らせる
    playSfx(isKeyItem(it.item) || (it.item.kind !== 'tool' && (hasRandomEgo(it.item) || it.item.tier >= 10)) ? 'rare' : 'pickup');
    // キーアイテムを手に入れた時も「遺失物を拾った」を満たした扱いにする（ボスを倒したら持ち帰れるように）
    if (it.item.kind === 'tool' && TOOL_DEFS[it.item.base].use === 'key') G.pileTaken = true;
    itemTrophies(it.item, id => gainTrophy(id, it));
    addText(it.x, it.y - 12, it.item.name, it.item.tier ? TIER_COLORS[it.item.tier - 1] : '#ffffff');
  }
  G.fx.push({ type: 'sparkle', x: it.x, y: it.y - 4, t: 0, dur: 0.5 });
  G.hudDirty = true;
}

// 回復役：範囲内で最もHPの割合が低い相手を回復する。回復できる相手がいなければ少し後に探し直す
function castHeal(src, heal, amount, cands, dt) {
  src.healT = (src.healT === undefined ? heal.interval : src.healT) - dt;
  if (src.healT > 0) return;
  let best = null, br = 1;
  for (const c of cands) {
    if (c.hp >= c.maxHp || wdist(src.x, src.y, c.x, c.y) > heal.range) continue;
    const r = c.hp / c.maxHp;
    if (r < br) { br = r; best = c; }
  }
  if (!best) { src.healT = 0.5; return; }
  src.healT = heal.interval;
  best.hp = Math.min(best.maxHp, best.hp + amount);
  G.fx.push({ type: 'heal', x: best.x, y: best.y, t: 0, dur: 0.6 });
  addText(best.x, best.y - 18, `+${amount}`, '#6dff8a');
}

function enemyHeal(e, dt) {
  castHeal(e, e.d.heal, healAmount(e.atk, e.d.heal), G.enemies.filter(o => !o.dead), dt);
}

function updateEnemies(dt) {
  const p = G.player;
  const arena = !!G.arena;
  const playerSafe = !arena && wdist(p.x, p.y, CASTLE_X, CASTLE_Y) < SANCTUARY;
  for (const e of G.enemies) {
    if (e.dead) continue;
    e.cd -= dt;
    e.flash = Math.max(0, e.flash - dt);
    e.lunge = Math.max(0, e.lunge - dt);
    e.anim += dt;
    if (e.venomT > 0) {
      e.venomT -= dt;
      e.venomTick -= dt;
      if (e.venomTick <= 0) {
        e.venomTick += 1;
        damageEnemy(e, e.venomDmg, false, STATUS_DEFS.poison.color);
        if (e.dead) continue;
      }
    }
    if (e.slowT > 0) e.slowT -= dt;
    if (e.burnT > 0) e.burnT -= dt;
    // 凍結中は動けず、攻撃も特殊攻撃のためもしない
    if (e.freezeT > 0) { e.freezeT -= dt; continue; }
    if (e.d.heal) enemyHeal(e, dt);
    if (e.d.regen) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * e.d.regen * dt);
    // 勇者とペットのうち近い方を狙う
    // アリーナでは観戦している勇者は狙われない
    let tx = p.x, ty = p.y, tr = PLAYER_R;
    const pet = nearestPet(e.x, e.y);
    if (arena && !pet) continue;
    const atPet = !!pet && (arena || wdist(e.x, e.y, pet.x, pet.y) < wdist(e.x, e.y, p.x, p.y));
    if (atPet) { tx = pet.x; ty = pet.y; tr = pet.r; }
    const dx = wdelta(e.x, tx), dy = wdelta(e.y, ty), d = Math.hypot(dx, dy) || 0.001;
    if (arena) e.chasing = true;
    else if (playerSafe) e.chasing = false;
    else if (d < e.d.sight) e.chasing = true;
    else if (d > e.d.sight * 1.8) e.chasing = false;
    // ボスは奥地から出ない。勇者が離れたら祭壇へ戻り、戻っている間に傷を癒す
    if (e.lair && wdist(p.x, p.y, e.lair.x, e.lair.y) > BOSS_LEASH) e.chasing = false;
    if (e.d.special && updateBossSpecial(e, dt)) continue;

    let mx = 0, my = 0, sp = e.d.speed * (e.slowT > 0 ? 1 - e.slowCut : 1) * (howled(e) ? 0.75 : 1);
    if (e.chasing) {
      e.face = dx >= 0 ? 1 : -1;
      if (d - tr - e.r <= e.d.range) {
        if (e.cd <= 0) {
          if (atPet) enemyAttackPet(e, pet); else enemyAttack(e);
        }
      } else {
        mx = dx / d; my = dy / d;
      }
    } else if (e.lair) {
      const hx = wdelta(e.x, e.lair.x), hy = wdelta(e.y, e.lair.y), hd = Math.hypot(hx, hy);
      if (hd > 4) { mx = hx / hd; my = hy / hd; e.face = hx >= 0 ? 1 : -1; }
      e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.05 * dt);
    } else {
      e.wt -= dt;
      if (e.wt <= 0) {
        e.wt = rand(1.5, 4);
        e.wdir = Math.random() < 0.35 ? null : rand(0, Math.PI * 2);
      }
      if (e.wdir !== null) {
        mx = Math.cos(e.wdir); my = Math.sin(e.wdir); sp *= 0.4;
        if (Math.abs(mx) > 0.2) e.face = mx > 0 ? 1 : -1;
      }
    }
    e.x = wrap(e.x + mx * sp * dt);
    e.y = wrap(e.y + my * sp * dt);

    // 城の周囲には敵が入れない
    const cx = wdelta(CASTLE_X, e.x), cy = wdelta(CASTLE_Y, e.y), cd = Math.hypot(cx, cy);
    if (!arena && cd < SANCTUARY) {
      const k = SANCTUARY / (cd || 1);
      e.x = wrap(CASTLE_X + cx * k);
      e.y = wrap(CASTLE_Y + cy * k);
      if (!e.chasing) e.wdir = Math.atan2(cy, cx);
    }
  }

  const es = G.enemies;
  for (let i = 0; i < es.length; i++) {
    const a = es[i];
    if (a.dead) continue;
    for (let j = i + 1; j < es.length; j++) {
      const b = es[j];
      if (b.dead) continue;
      const min = a.r + b.r;
      const dx = wdelta(a.x, b.x), dy = wdelta(a.y, b.y);
      if (Math.abs(dx) >= min || Math.abs(dy) >= min) continue;
      const d = Math.hypot(dx, dy) || 0.01;
      if (d >= min) continue;
      const push = (min - d) / 2, ux = dx / d, uy = dy / d;
      a.x = wrap(a.x - ux * push); a.y = wrap(a.y - uy * push);
      b.x = wrap(b.x + ux * push); b.y = wrap(b.y + uy * push);
    }
    if (arena) continue;
    const dx = wdelta(p.x, a.x), dy = wdelta(p.y, a.y), d = Math.hypot(dx, dy) || 0.01, min = a.r + PLAYER_R;
    if (d < min) { a.x = wrap(p.x + dx / d * min); a.y = wrap(p.y + dy / d * min); }
  }
  G.enemies = es.filter(e => !e.dead && (arena || e.chasing || wdist(e.x, e.y, p.x, p.y) < 750));
}

function updateFx(dt) {
  for (const f of G.fx) f.t += dt;
  G.fx = G.fx.filter(f => f.t < f.dur);
  for (const t of G.texts) t.t += dt;
  G.texts = G.texts.filter(t => t.t < t.dur);
}

function addText(x, y, text, color) {
  G.texts.push({ x, y, text, color, t: 0, dur: 0.9 });
}

function addLog(text) {
  G.log.push(text);
  if (G.log.length > 6) G.log.shift();
  G.logDirty = true;
}

// ---------- 描画 ----------
function render() {
  const p = G.player;
  const ctx = gctx;
  const camX = Math.floor(p.x - VW / 2), camY = Math.floor(p.y - VH / 2);
  const scr = (x, y) => [Math.round(p.x + wdelta(p.x, x) - camX), Math.round(p.y + wdelta(p.y, y) - camY)];
  const visible = (sx, sy, m) => sx > -m && sx < VW + m && sy > -m && sy < VH + m;

  ctx.imageSmoothingEnabled = false;
  if (G.arena) { renderArena(ctx, scr, visible); return; }
  drawTerrain(ctx, camX, camY, VW, VH);

  const [px, py] = scr(p.x, p.y);
  ctx.setLineDash([2, 3]);
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath(); ctx.arc(px, py - 4, G.st.view, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,80,80,0.45)';
  ctx.beginPath(); ctx.arc(px, py - 4, G.st.range + PLAYER_R + 4, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);

  const tg = G.target;
  if (tg && !tg.dead && !tg.taken) {
    const [tx, ty] = scr(tg.x, tg.y);
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = tg.isEnemy ? 'rgba(255,90,90,0.7)' : tg.isPet ? 'rgba(154,255,176,0.7)' : 'rgba(255,230,90,0.7)';
    ctx.beginPath(); ctx.moveTo(px, py - 4); ctx.lineTo(tx, ty - 4); ctx.stroke();
    ctx.setLineDash([]);
  }

  const list = [];
  const [cx, cy] = scr(CASTLE_X, CASTLE_Y);
  if (visible(cx, cy, 80)) list.push({ y: cy + 18, draw: () => ctx.drawImage(getCastleSprite(), cx - 36, cy - 44) });

  for (const it of G.items) {
    const [sx, sy] = scr(it.x, it.y);
    if (!visible(sx, sy, 20)) continue;
    list.push({ y: sy, draw: () => drawItem(ctx, it, sx, sy) });
  }
  for (const e of G.enemies) {
    const [sx, sy] = scr(e.x, e.y);
    e._sx = undefined;
    if (!visible(sx, sy, 30)) continue;
    e._sx = sx; e._sy = sy;
    list.push({ y: sy, draw: () => drawEnemy(ctx, e, sx, sy) });
  }
  for (const pet of G.pets) {
    pet._sx = undefined;
    const [sx, sy] = scr(pet.x, pet.y);
    if (!pet.dead && visible(sx, sy, 30)) {
      pet._sx = sx; pet._sy = sy;
      list.push({ y: sy, draw: () => drawEnemy(ctx, pet, sx, sy) });
    }
  }
  list.push({ y: py, draw: () => drawPlayer(ctx, px, py) });
  list.sort((a, b) => a.y - b.y);
  for (const o of list) o.draw();

  if (tg && !tg.dead && !tg.taken) {
    const [tx, ty] = scr(tg.x, tg.y);
    const h = tg.isEnemy ? Math.round(12 * tg.d.scale) + 6 : 16;
    const bob = Math.round(Math.sin(G.time * 8));
    ctx.fillStyle = tg.isEnemy ? '#ff4a4a' : '#ffd23f';
    ctx.fillRect(tx - 2, ty - h + bob, 5, 1);
    ctx.fillRect(tx - 1, ty - h + 1 + bob, 3, 1);
    ctx.fillRect(tx, ty - h + 2 + bob, 1, 1);
  }

  for (const f of G.fx) drawFx(ctx, f, scr);
  drawWeather(ctx);

  renderOverlayText(scr, visible);

  G.hudT -= 1;
  if (G.hudT <= 0 || G.hudDirty || G.logDirty) { G.hudT = 6; updateHud(); }
}

// アリーナ：床・敵・ペット・観戦する勇者だけを描く
function renderArena(ctx, scr, visible) {
  drawArenaFloor(ctx, scr);
  const list = [];
  for (const e of G.enemies) {
    const [sx, sy] = scr(e.x, e.y);
    e._sx = sx; e._sy = sy;
    list.push({ y: sy, draw: () => drawEnemy(ctx, e, sx, sy) });
  }
  for (const pet of G.pets) {
    pet._sx = undefined;
    if (pet.dead) continue;
    const [sx, sy] = scr(pet.x, pet.y);
    pet._sx = sx; pet._sy = sy;
    list.push({ y: sy, draw: () => drawEnemy(ctx, pet, sx, sy) });
  }
  const sp = arenaSpectatorPos();
  const [hx, hy] = scr(sp.x, sp.y);
  list.push({ y: hy, draw: () => drawPlayer(ctx, hx, hy) });
  list.sort((a, b) => a.y - b.y);
  for (const o of list) o.draw();
  for (const f of G.fx) drawFx(ctx, f, scr);
  renderOverlayText(scr, visible);
  G.hudT -= 1;
  if (G.hudT <= 0 || G.hudDirty || G.logDirty) { G.hudT = 6; updateArenaHud(); }
}

function drawShadow(ctx, sx, sy, w) {
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(sx - w / 2, sy - 1, w, 2);
  ctx.fillRect(sx - w / 2 + 1, sy - 2, w - 2, 4);
}

function drawItem(ctx, it, sx, sy) {
  const bob = Math.round(Math.sin(G.time * 3 + it.bob) * 1.5);
  drawShadow(ctx, sx, sy, 8);
  if (it.pile) {
    const r = 8 + Math.sin(G.time * 4) * 2;
    ctx.strokeStyle = 'rgba(255,220,80,0.8)';
    ctx.beginPath(); ctx.arc(sx, sy - 5, r, 0, Math.PI * 2); ctx.stroke();
    ctx.drawImage(iconCanvas('bag'), sx - 5, sy - 12 + bob);
    return;
  }
  ctx.drawImage(iconCanvas(it.item), sx - 5, sy - 12 + bob);
  const fixedEgo = it.item.kind === 'armor' ? ARMOR_BASES[it.item.base].ego : null;
  if (itemEgos(it.item).some(e => e !== fixedEgo) && Math.sin(G.time * 7 + it.bob) > 0) {
    ctx.fillStyle = '#ff6bd6';
    ctx.fillRect(sx - 6, sy - 14 + bob, 1, 3);
    ctx.fillRect(sx - 7, sy - 13 + bob, 3, 1);
  }
  const tier = it.item.tier || 1;
  if (Math.sin(G.time * 5 + it.bob) > 0.6) {
    ctx.fillStyle = TIER_COLORS[tier - 1];
    ctx.fillRect(sx + 4, sy - 13 + bob, 1, 1);
    ctx.fillRect(sx + 3, sy - 12 + bob, 3, 1);
    ctx.fillRect(sx + 4, sy - 11 + bob, 1, 1);
  }
}

// スプライトの形のまま一色で塗った画像（凍結・火傷の色を重ねる用）。元画像と色ごとに作り置く
const tintCache = new Map();
function tintedSprite(img, color) {
  let byColor = tintCache.get(img);
  if (!byColor) { byColor = {}; tintCache.set(img, byColor); }
  if (!byColor[color]) {
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const cx = c.getContext('2d');
    cx.drawImage(img, 0, 0);
    cx.globalCompositeOperation = 'source-in';
    cx.fillStyle = color; cx.fillRect(0, 0, c.width, c.height);
    byColor[color] = c;
  }
  return byColor[color];
}

function drawEnemy(ctx, e, sx, sy) {
  const spr = e.isPet ? petSprites(e.data) : enemySprites(e.idx);
  const right = e.face > 0;
  const set = e.flash > 0 ? (right ? spr.rw : spr.lw) : (right ? spr.r : spr.l);
  const fr = set[0];
  const s = e.d.scale * (e.evoScale || 1);
  const w = Math.round(fr.width * s), h = Math.round(fr.height * s);
  if (e.evo) {
    // 進化したペットの足元の金色の光
    const g = ctx.createRadialGradient(sx, sy, 1, sx, sy, w * 0.6);
    g.addColorStop(0, 'rgba(242,194,48,0.5)'); g.addColorStop(1, 'rgba(242,194,48,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(sx, sy, w * 0.6, 5, 0, 0, Math.PI * 2); ctx.fill();
  }
  let bob = Math.sin(e.anim * 6) > 0 ? -1 : 0;
  if (e.d.tpl === 'bat') bob = Math.round(Math.sin(e.anim * 10) * 2) - 5;
  const lx = e.lunge > 0 ? e.face * 3 : 0;
  if (e.charge > 0) {
    // 特殊攻撃のため：届く範囲を示し、内側の円が外へ広がり切ると発動する
    const sp = e.d.special, k = 1 - e.charge / sp.charge;
    ctx.fillStyle = `rgba(255,40,40,${0.10 + 0.12 * k})`;
    ctx.beginPath(); ctx.arc(sx, sy - 6, sp.radius, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,60,60,0.9)';
    ctx.beginPath(); ctx.arc(sx, sy - 6, sp.radius, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(sx, sy - 6, Math.max(1, sp.radius * k), 0, Math.PI * 2); ctx.stroke();
  }
  drawShadow(ctx, sx, sy, Math.max(6, w * 0.6));
  if (e.freezeT > 0) bob = 0; // 凍結中は揺れない
  ctx.drawImage(fr, Math.round(sx - w / 2 + lx), sy - h + bob, w, h);
  if (e.freezeT > 0 || e.burnT > 0) {
    // 凍結は水色、火傷は赤みの半透明を重ねる（スプライトの形に合わせて塗る）
    const tint = tintedSprite(fr, e.freezeT > 0 ? '#9fe8ff' : '#ff5a2a');
    ctx.globalAlpha = e.freezeT > 0 ? 0.55 : 0.3;
    ctx.drawImage(tint, Math.round(sx - w / 2 + lx), sy - h + bob, w, h);
    ctx.globalAlpha = 1;
  }
  if (e.hp < e.maxHp || e.d.boss) {
    const bw = Math.max(12, w);
    const bx = Math.round(sx - bw / 2), by = sy - h - 4;
    ctx.fillStyle = OUTLINE; ctx.fillRect(bx - 1, by - 1, bw + 2, 3);
    ctx.fillStyle = e.isPet ? '#4fd16a' : '#e04848'; ctx.fillRect(bx, by, Math.max(0, Math.round(bw * e.hp / e.maxHp)), 1);
  }
}

function drawPlayer(ctx, sx, sy) {
  const p = G.player;
  const spr = playerSprites(G.armorColor);
  const fi = p.moving ? Math.floor(p.anim * 8) % 2 : 0;
  const right = p.face > 0;
  const set = p.flash > 0 ? (right ? spr.rw : spr.lw) : (right ? spr.r : spr.l);
  drawShadow(ctx, sx, sy, 9);
  ctx.drawImage(set[fi], sx - 6, sy - 12);
  if (S.equip.weapon) {
    const ic = iconCanvas(S.equip.weapon);
    const k = p.swing > 0 ? 1 - p.swing / 0.22 : 0;
    ctx.save();
    ctx.translate(sx + p.face * 4, sy - 4);
    ctx.scale(p.face, 1);
    ctx.rotate(-0.5 + k * 1.9);
    ctx.drawImage(ic, -1, -8, 9, 9);
    ctx.restore();
  }
}

function drawFx(ctx, f, scr) {
  const k = f.t / f.dur;
  const [sx, sy] = scr(f.x, f.y);
  switch (f.type) {
    case 'slash': {
      ctx.strokeStyle = `rgba(255,255,255,${1 - k})`;
      ctx.lineWidth = 2;
      const a0 = f.face > 0 ? -Math.PI * 0.6 : Math.PI * 0.6 + Math.PI;
      const dir = f.face > 0 ? 1 : -1;
      ctx.beginPath();
      ctx.arc(sx, sy, 8, a0, a0 + dir * Math.PI * 1.1 * Math.min(1, k * 2), dir < 0);
      ctx.stroke();
      ctx.lineWidth = 1;
      break;
    }
    case 'arrow': case 'magic': case 'fire': case 'ice': case 'web': case 'poison': {
      const dx = wdelta(f.x, f.tx), dy = wdelta(f.y, f.ty);
      const x = sx + dx * k, y = sy + dy * k;
      if (f.type === 'ice') {
        const ix = Math.round(x), iy = Math.round(y);
        ctx.fillStyle = '#ffffff'; ctx.fillRect(ix - 1, iy - 3, 2, 6); ctx.fillRect(ix - 3, iy - 1, 6, 2);
        ctx.fillStyle = '#7fd4f5'; ctx.fillRect(ix - 1, iy - 1, 2, 2);
      } else if (f.type === 'web') {
        const r = 2 + k * 3;
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.beginPath();
        ctx.moveTo(x - r, y); ctx.lineTo(x + r, y);
        ctx.moveTo(x, y - r); ctx.lineTo(x, y + r);
        ctx.moveTo(x - r * 0.7, y - r * 0.7); ctx.lineTo(x + r * 0.7, y + r * 0.7);
        ctx.moveTo(x + r * 0.7, y - r * 0.7); ctx.lineTo(x - r * 0.7, y + r * 0.7);
        ctx.stroke();
      } else if (f.type === 'arrow') {
        const d = Math.hypot(dx, dy) || 1;
        ctx.strokeStyle = '#f4f4f4';
        ctx.beginPath(); ctx.moveTo(x - dx / d * 5, y - dy / d * 5); ctx.lineTo(x, y); ctx.stroke();
      } else if (f.type === 'poison') {
        const r = 2 + Math.round(k * 2);
        ctx.fillStyle = '#6a2e8b'; ctx.fillRect(Math.round(x) - r, Math.round(y) - r, r * 2, r * 2);
        ctx.fillStyle = '#d08cff'; ctx.fillRect(Math.round(x) - 1, Math.round(y) - 1, 2, 2);
      } else if (f.type === 'magic') {
        ctx.fillStyle = '#b05cf0'; ctx.fillRect(Math.round(x) - 2, Math.round(y) - 2, 4, 4);
        ctx.fillStyle = '#e6c8ff'; ctx.fillRect(Math.round(x) - 1, Math.round(y) - 1, 2, 2);
      } else {
        for (let i = 0; i < 3; i++) {
          const kk = Math.max(0, k - i * 0.12);
          ctx.fillStyle = i === 0 ? '#ffd23f' : '#ff6a1f';
          ctx.fillRect(Math.round(sx + dx * kk) - 2, Math.round(sy + dy * kk) - 2, 4 - i, 4 - i);
        }
      }
      break;
    }
    case 'puff': {
      ctx.fillStyle = `rgba(240,240,240,${0.8 * (1 - k)})`;
      const r = 3 + k * 8;
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3;
        ctx.fillRect(Math.round(sx + Math.cos(a) * r) - 1, Math.round(sy + Math.sin(a) * r) - 1, 3, 3);
      }
      break;
    }
    case 'sparkle': case 'heal': {
      ctx.fillStyle = f.type === 'heal' ? '#6dff8a' : '#ffe066';
      for (let i = 0; i < 5; i++) {
        const ox = Math.round(Math.cos(i * 1.7) * 6), oy = Math.round(-k * 14 - i * 2);
        ctx.fillRect(sx + ox, sy + oy - 4, 1, 3);
        ctx.fillRect(sx + ox - 1, sy + oy - 3, 3, 1);
      }
      break;
    }
    case 'wave': {
      ctx.strokeStyle = `rgba(180,60,255,${1 - k})`;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(sx, sy, f.r * (0.3 + 0.7 * k), 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 1;
      break;
    }
    case 'revive': {
      ctx.strokeStyle = `rgba(255,220,80,${1 - k})`;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(sx, sy, 4 + k * 24, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 1;
      break;
    }
  }
}

function drawWeather(ctx) {
  const env = G.env;
  if (!env.env) return;
  const t = G.time, n = 30 * env.sev;
  const cold = env.env === 'cold';
  ctx.fillStyle = cold ? `rgba(160,205,255,${0.07 * env.sev})` : `rgba(255,90,20,${0.06 * env.sev})`;
  ctx.fillRect(0, 0, VW, VH);
  for (let i = 0; i < n; i++) {
    const sp = 14 + (i % 5) * 6;
    const x = (((i * 97.3 + Math.sin(t * 0.8 + i) * 6) % VW) + VW) % VW;
    const yy = ((i * 53.7 + t * sp) % VH + VH) % VH;
    if (cold) {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillRect(Math.round(x), Math.round(yy), i % 3 ? 1 : 2, i % 3 ? 1 : 2);
    } else {
      ctx.fillStyle = i % 2 ? 'rgba(255,170,60,0.85)' : 'rgba(255,90,30,0.8)';
      ctx.fillRect(Math.round(x), Math.round(VH - yy), 1, 1);
    }
  }
}

// 文字やインジケーターは高解像度キャンバスに描く
function renderOverlayText(scr, visible) {
  const ctx = fctx;
  const W = VW * SCALE, H = VH * SCALE;
  ctx.clearRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';

  ctx.font = `${Math.round(3.6 * SCALE)}px DotGothic16, monospace`;
  for (const e of G.enemies) {
    if (e._sx === undefined || !visible(e._sx, e._sy, 0)) continue;
    const h = Math.round(12 * e.d.scale);
    const y = (e._sy - h - (e.hp < e.maxHp || e.d.boss ? 8 : 4)) * SCALE;
    const label = e.d.boss ? `★${e.d.name}` : `Lv${e.lv}`;
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    ctx.strokeText(label, e._sx * SCALE, y);
    ctx.fillStyle = e.d.boss ? '#ffd23f' : e.d.effect ? EFFECT_COLORS[e.d.effect] : e.chasing ? '#ff9a9a' : '#e8e8e8';
    ctx.fillText(label, e._sx * SCALE, y);
  }
  for (const pet of G.pets) {
    if (pet.dead || pet._sx === undefined) continue;
    const h = Math.round(12 * pet.d.scale * (pet.evoScale || 1));
    const y = (pet._sy - h - (pet.hp < pet.maxHp ? 8 : 4)) * SCALE;
    const label = `♥${pet.data.name}`;
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    ctx.strokeText(label, pet._sx * SCALE, y);
    ctx.fillStyle = '#9affb0';
    ctx.fillText(label, pet._sx * SCALE, y);
  }

  ctx.font = `bold ${Math.round(5 * SCALE)}px DotGothic16, monospace`;
  for (const t of G.texts) {
    const [sx, sy] = scr(t.x, t.y);
    const k = t.t / t.dur;
    ctx.globalAlpha = 1 - k * k;
    ctx.lineWidth = 4; ctx.strokeStyle = '#1b1b2f';
    ctx.strokeText(t.text, sx * SCALE, (sy - k * 10) * SCALE);
    ctx.fillStyle = t.color;
    ctx.fillText(t.text, sx * SCALE, (sy - k * 10) * SCALE);
  }
  ctx.globalAlpha = 1;

  if (G.arena) return;
  drawEdgeArrow(ctx, scr, CASTLE_X, CASTLE_Y, T('城'), '#ffffff');
  // 遺失物が何か所もある時は、一番近いものだけを矢印で示す（すべての場所はミニマップに出る）
  const pile = [...S.piles].sort((a, b) => wdist(G.player.x, G.player.y, a.x, a.y) - wdist(G.player.x, G.player.y, b.x, b.y))[0];
  if (pile) drawEdgeArrow(ctx, scr, pile.x, pile.y, T('遺失物'), '#ffd23f');
}

function drawEdgeArrow(ctx, scr, x, y, label, color) {
  const [sx, sy] = scr(x, y);
  const m = 6;
  if (sx > m && sx < VW - m && sy > m && sy < VH - m) return;
  const cx = VW / 2, cy = VH / 2;
  const dx = sx - cx, dy = sy - cy;
  const k = Math.min((VW / 2 - 14) / Math.abs(dx || 1e-6), (VH / 2 - 14) / Math.abs(dy || 1e-6));
  const ax = (cx + dx * k) * SCALE, ay = (cy + dy * k) * SCALE;
  const a = Math.atan2(dy, dx);
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(a);
  ctx.fillStyle = color;
  ctx.strokeStyle = '#1b1b2f';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(-6, -8); ctx.lineTo(-6, 8); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.font = `${Math.round(3.6 * SCALE)}px DotGothic16, monospace`;
  const steps = Math.round(wdist(G.player.x, G.player.y, x, y) / TILE);
  const tx = ax - Math.cos(a) * 30, ty = ay - Math.sin(a) * 22;
  ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
  ctx.strokeText(T`${label} ${steps}歩`, tx, ty);
  ctx.fillStyle = color;
  ctx.fillText(T`${label} ${steps}歩`, tx, ty);
}

// ---------- HUD ----------
function buildHud() {
  $('#hud').classList.toggle('arena', !!G.arena);
  $('#hud').classList.toggle('first', !!G.first); // 最初の冒険では行動タスクの一覧をたたんでおく
  if (G.first) $('#hud').classList.remove('rules-open');
  hideHudBanner();
  $('#giveup').textContent = G.arena ? T('退場する') : T('あきらめる');
  G.hudDirty = true;
  G.logDirty = true;
  document.querySelectorAll('#hud-controls [data-speed]').forEach(b => {
    b.classList.toggle('on', +b.dataset.speed === gameSpeed);
  });
}

function updateHud() {
  const p = G.player, st = G.st;
  const ratio = Math.max(0, p.hp / st.maxHp);
  const bar = $('#hp-fill');
  bar.style.width = (ratio * 100) + '%';
  bar.className = ratio <= 0.2 ? 'danger' : ratio <= 0.5 ? 'warn' : '';
  $('#hp-text').textContent = `HP ${Math.max(0, Math.ceil(p.hp))} / ${st.maxHp}`;
  const dx = wdelta(CASTLE_X, p.x), dy = wdelta(CASTLE_Y, p.y);
  const steps = Math.round(Math.hypot(dx, dy) / TILE);
  const env = G.env;
  let envText = '';
  if (env.env) {
    const resisted = env.env === 'cold' ? st.coldRes : st.heatRes;
    envText = `<span class="env-${env.env}">${env.env === 'cold' ? T('寒い場所') : T('熱い場所')}${env.sev >= 2 ? T('（厳しい）') : ''}</span>` +
      (resisted ? T`<span class="muted">（${env.env === 'cold' ? T('防寒') : T('耐熱')}で無効）</span>` : '');
  }
  $('#hud-info').innerHTML =
    T`<div>エリア <b>Lv${G.zoneLv}</b> ${BIOMES[env.biome].name} ${envText}</div>` +
    T`<div>城から ${steps > 2 ? dirName(dx, dy) + T('へ ') : ''}${steps}歩</div>` +
    T`<div>撃破 ${G.kills} ／ 拾った装備 ${bagGearCount()} ／ <span class="gold">${G.gold}ゴールド</span></div>`;
  $('#hud-pet').innerHTML = G.pets.map(pet => `<div class="pet-line">♥${escapeHtml(pet.data.name)} ${pet.dead
    ? T('<span class="muted">（倒れて城に戻った）</span>')
    : `HP ${Math.max(0, Math.ceil(pet.hp))} / ${pet.maxHp}`}</div>`).join('');

  const s = G.status;
  const chips = Object.keys(STATUS_DEFS)
    .filter(k => s[k] >= 1)
    .map(k => `<span class="chip" style="color:${STATUS_DEFS[k].color}">${STATUS_DEFS[k].name} ${Math.floor(s[k])}</span>`);
  if (Math.abs(G.speedMul - 1) > 0.01) {
    chips.push(T`<span class="chip ${G.speedMul < 1 ? 'slow' : 'fast'}">移動 ${Math.round(G.speedMul * 100)}%</span>`);
  }
  $('#hud-effects').innerHTML = chips.join('');

  const mm = mmctx;
  mm.drawImage(getMinimapBase(), 0, 0);
  const k = MINIMAP_SIZE / WORLD;
  for (const l of Math.sin(G.time * 6) > -0.3 ? S.piles : []) {
    mm.fillStyle = OUTLINE; mm.fillRect(l.x * k - 4, l.y * k - 4, 8, 8);
    mm.fillStyle = '#ffd23f'; mm.fillRect(l.x * k - 3, l.y * k - 3, 6, 6);
  }
  mm.strokeStyle = 'rgba(255,255,255,0.6)';
  mm.strokeRect(p.x * k - VW * k / 2, p.y * k - VH * k / 2, VW * k, VH * k);
  mm.fillStyle = OUTLINE; mm.fillRect(p.x * k - 4, p.y * k - 4, 8, 8);
  mm.fillStyle = '#ff3b3b'; mm.fillRect(p.x * k - 3, p.y * k - 3, 6, 6);

  if (G.hudDirty) {
    G.hudDirty = false;
    const list = S.patterns[G.pattern];
    $('#go-home').disabled = G.pattern === 'R';
    const patTabs = `<div class="hr-pats">${PATTERN_KEYS.map(k =>
      `<span class="hr-pat${k === G.pattern ? ' on' : ''}">${patternShort(k)}</span>`).join('')}</div>`;
    $('#hud-rules').innerHTML = patTabs + list.map((r, i) => {
      const issue = ruleIssue(r, S.equip, G.pattern);
      const cls = ['hr'];
      if (i === G.activeRule) cls.push('active');
      if (issue) cls.push('invalid');
      return `<div class="${cls.join(' ')}"><b>${i + 1}</b>${escapeHtml(condLabel(r.cond))} → ${escapeHtml(actLabel(r.act))}</div>`;
    }).join('') + (G.activeRule < 0 ? T('<div class="hr idle">（実行できるタスクがありません：待機中）</div>') : '');
    const box = $('#hud-rules'), cur = box.querySelector('.hr.active');
    if (cur && (cur.offsetTop < box.scrollTop || cur.offsetTop + cur.offsetHeight > box.scrollTop + box.clientHeight)) {
      box.scrollTop = cur.offsetTop - box.clientHeight / 2;
    }

    const act = list[G.activeRule];
    const open = $('#hud').classList.contains('rules-open');
    $('#tb-current').innerHTML = (act
      ? `<b>▶ ${G.activeRule + 1}</b> ${escapeHtml(condLabel(act.cond))} → ${escapeHtml(actLabel(act.act))}`
      : T('<span class="idle">待機中（実行できるタスクがありません）</span>')) +
      `<span class="tb-toggle">${open ? T('▼閉じる') : T('▲一覧')}</span>`;
    $('#tb-chips').innerHTML = `<span class="tb-pat">${patternShort(G.pattern)}</span>` + list.map((r, i) => {
      const cls = ['tb-chip'];
      if (i === G.activeRule) cls.push('active');
      if (ruleIssue(r, S.equip, G.pattern)) cls.push('invalid');
      return `<span class="${cls.join(' ')}">${i + 1}</span>`;
    }).join('');
    const chips = $('#tb-chips'), chip = chips.querySelector('.tb-chip.active');
    chips.scrollLeft = chip ? chip.offsetLeft - chips.offsetLeft - chips.clientWidth / 2 : 0;

    $('#hud-tools').innerHTML = S.equip.tools.map((t, i) => t
      ? `<div class="hslot" title="${escapeHtml(t.name + T('：') + TOOL_DEFS[t.base].desc)}"><span class="hn">${i + 1}</span><img src="${iconUrl(t)}"><span class="hc">×${t.count}</span></div>`
      : `<div class="hslot empty"><span class="hn">${i + 1}</span></div>`).join('');
  }
  if (G.logDirty) {
    G.logDirty = false;
    $('#hud-log').innerHTML = G.log.map(s => `<div>${escapeHtml(s)}</div>`).join('');
  }
}

function showOverlay(text, bad) {
  const o = $('#overlay');
  o.textContent = text;
  o.className = bad ? 'bad' : 'good';
}

function hideOverlay() {
  $('#overlay').className = 'hidden';
}

function showField() {
  $('#castle').classList.add('hidden');
  $('#field').classList.remove('hidden');
  wakeSound();
  resizeField();
  buildHud();
}

function resizeField() {
  const w = window.innerWidth, h = window.innerHeight;
  SCALE = w < 760 ? 2 : 3;
  // 文字用キャンバスの細かさは2倍まで（3倍の画面では描くピクセルが2倍以上になり、端末が熱くなるため。見た目はほぼ変わらない）
  DPR = Math.min(2, window.devicePixelRatio || 1);
  VW = Math.ceil(w / SCALE);
  VH = Math.ceil(h / SCALE);
  gcv.width = VW; gcv.height = VH;
  gcv.style.width = VW * SCALE + 'px'; gcv.style.height = VH * SCALE + 'px';
  fcv.width = Math.round(VW * SCALE * DPR); fcv.height = Math.round(VH * SCALE * DPR);
  fcv.style.width = VW * SCALE + 'px'; fcv.style.height = VH * SCALE + 'px';
  fctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (G && G.arena) arenaLayout();
}
