'use strict';

const STEP = 1 / 60;
let lastTime = performance.now();
let acc = 0;

// 1秒あたりの描画回数の上限。120Hzなどの画面でも60回までにし、省電力では30回にして端末が熱くなるのを抑える。
// ゲームの進む速さは変わらない（update は経過時間の分だけまとめて進む）。設定は端末ごとに、セーブとは別に保存する
const POWER_KEY = 'dotquest_power_v1';
let powerSave = false;
let nextFrame = 0;

function setupPowerSave() {
  try { powerSave = localStorage.getItem(POWER_KEY) === '1'; } catch (e) { /* 読めなければOFF */ }
  const b = $('#power-btn');
  const show = () => { b.textContent = `省電力：${powerSave ? 'ON' : 'OFF'}`; b.classList.toggle('on', powerSave); };
  b.onclick = () => {
    powerSave = !powerSave;
    try { localStorage.setItem(POWER_KEY, powerSave ? '1' : '0'); } catch (e) { /* 保存不可の環境では無視 */ }
    show();
  };
  show();
}

function frame(now) {
  requestAnimationFrame(frame);
  const gap = 1000 / (powerSave ? 30 : 60);
  if (now < nextFrame - 4) return; // 画面の更新時刻のわずかなずれは許す
  nextFrame = Math.max(nextFrame + gap, now); // 遅れた分は取り戻さない
  const dt = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;
  if (G) {
    if (G.ending) {
      G.ending.t += dt;
      updateFx(dt);
      if (G.ending.t > 1.8) { if (G.arena) finishArena(); else finishSortie(); }
    } else if (gameSpeed > 0 && !confirmOpen) {
      acc += dt * gameSpeed;
      let n = 0;
      while (acc >= STEP && n < 30 && !G.ending) {
        update(STEP);
        acc -= STEP;
        n++;
      }
      if (n >= 30) acc = 0;
    }
    if (G) render();
  }
}

function init() {
  loadGame();
  handleInterruptedSortie();

  gcv = $('#game');
  gctx = gcv.getContext('2d');
  fcv = $('#fxc');
  fctx = fcv.getContext('2d');
  mmctx = $('#minimap').getContext('2d');

  $('#sortie').onclick = startSortie;
  $('#last-death-btn').onclick = () => showDeathReport(S.lastDeath);
  $('#trophy-btn').onclick = showTrophies;
  $('#report-modal .modal-close').onclick = hideDeathReport;
  $('#report-modal').onclick = e => { if (e.target.id === 'report-modal') hideDeathReport(); };
  $('#add-rule').onclick = addRule;
  $('#reset-rules').onclick = resetRules;
  $('#wipe').onclick = () => {
    gameConfirm('すべてのデータ（装備・所持品・記録）を消去して最初からやり直しますか？', () => {
      newSave();
      saveGame();
      minimapBase = null; // 見つけた祭壇の表示を消す
      renderCastle();
    }, { okLabel: '消去する', danger: true });
  };
  document.querySelectorAll('#inv-tabs button').forEach(b => {
    b.onclick = () => { invFilter = b.dataset.f; renderInventory(); };
  });
  document.querySelectorAll('#storage-tabs button').forEach(b => {
    b.onclick = () => { storageFilter = b.dataset.f; renderStorage(); };
  });
  document.querySelectorAll('#hud-controls [data-speed]').forEach(b => {
    b.onclick = () => {
      gameSpeed = +b.dataset.speed;
      document.querySelectorAll('#hud-controls [data-speed]').forEach(x => x.classList.toggle('on', x === b));
      if (gameSpeed >= 2 && !S.usedSpeedUp) { S.usedSpeedUp = true; saveGame(); }
      if (gameSpeed >= 2) hideSpeedGuide();
    };
  });
  const toggleRules = () => {
    $('#hud').classList.toggle('rules-open');
    if (G) G.hudDirty = true;
  };
  $('#hud-taskbar').onclick = toggleRules;
  $('#hud-rules').onclick = () => { if ($('#hud').classList.contains('rules-open')) toggleRules(); };
  $('#go-home').onclick = () => {
    if (!G || G.ending || G.arena || G.pattern === 'R') return;
    if (!enabledRules('R').length) { gameAlert('帰城の有効なタスクが1つもないため、切り替えられません。'); return; }
    switchPattern('R');
  };
  $('#giveup').onclick = () => {
    if (!G || G.ending) return;
    if (G.arena) {
      gameConfirm('試合をやめて城に戻りますか？\nここまでのペットの成長と記録は残ります。', () => {
        if (G && !G.ending) endArena('leave');
      }, { okLabel: '退場する' });
      return;
    }
    gameConfirm('あきらめて城に戻りますか？\n倒れた扱いになり、装備はこの場所に落とし、拾ったアイテムは失われます。', () => {
      if (G && !G.ending) endSortie('giveup');
    }, { okLabel: 'あきらめる', danger: true });
  };
  window.addEventListener('resize', () => { if (G) resizeField(); });
  setupFoldablePanels();
  setupAutoToggles();
  setupSound();
  setupPowerSave();

  getMinimapBase();
  // 出撃中にページを閉じていたら、その続きから再開する
  // 初めて遊ぶ人は城の設定画面を飛ばして、すぐ冒険を始める（設定は初回の帰還後に紹介する）
  if (isResumable(S.sortie)) resumeSortie(S.sortie);
  else if (S.stats.sorties === 0) startSortie();
  else showCastle();
  // ページを閉じる・裏に回す直前にも出撃中の状態を保存して、失う進行を減らす
  window.addEventListener('pagehide', saveSortie);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveSortie(); });
  requestAnimationFrame(frame);
}

// 城の中のパネルを見出しのクリックで折りたたむ。開閉状態はセーブとは別に保存する
const FOLD_KEY = 'dotquest_fold_v1';
const FOLDABLE_PANELS = ['rules-panel', 'equip-panel', 'synth-panel', 'market-panel', 'inv-panel', 'storage-panel', 'filter-panel', 'ranch-panel'];

const panelFolders = {}; // パネルの id → 開閉する関数

function saveFoldState() {
  const now = FOLDABLE_PANELS.filter(p => $('#' + p).classList.contains('collapsed'));
  try { localStorage.setItem(FOLD_KEY, JSON.stringify(now)); } catch (e) { /* 保存不可の環境では無視 */ }
}

function setupFoldablePanels() {
  let folded = [];
  try { folded = JSON.parse(localStorage.getItem(FOLD_KEY)) || []; } catch (e) { /* 壊れていれば全部開く */ }
  for (const id of FOLDABLE_PANELS) {
    const panel = $('#' + id), h2 = panel.querySelector('h2');
    panel.classList.add('foldable');
    const mark = el('span', 'fold-mark');
    h2.appendChild(mark);
    const apply = collapsed => {
      panel.classList.toggle('collapsed', collapsed);
      mark.textContent = collapsed ? '▶ 開く' : '▼ 閉じる';
      h2.title = collapsed ? 'クリックで開く' : 'クリックで折りたたむ';
    };
    panelFolders[id] = apply;
    apply(folded.includes(id));
    h2.onclick = () => {
      apply(!panel.classList.contains('collapsed'));
      saveFoldState();
      if (id === 'inv-panel') hideInvGuide();
    };
  }
}

function collapseAllPanels() {
  for (const id of FOLDABLE_PANELS) panelFolders[id](true);
  saveFoldState();
}

window.addEventListener('DOMContentLoaded', init);
