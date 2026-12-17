'use strict';

const STEP = 1 / 60;
let lastTime = performance.now();
let acc = 0;

function frame(now) {
  const dt = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;
  if (G) {
    if (G.ending) {
      G.ending.t += dt;
      updateFx(dt);
      if (G.ending.t > 1.8) finishSortie();
    } else if (gameSpeed > 0) {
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
  requestAnimationFrame(frame);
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
  $('#report-modal .modal-close').onclick = hideDeathReport;
  $('#report-modal').onclick = e => { if (e.target.id === 'report-modal') hideDeathReport(); };
  $('#add-rule').onclick = addRule;
  $('#reset-rules').onclick = resetRules;
  $('#wipe').onclick = () => {
    if (!confirm('すべてのデータ（装備・所持品・記録）を消去して最初からやり直しますか？')) return;
    newSave();
    saveGame();
    renderCastle();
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
    };
  });
  const toggleRules = () => {
    $('#hud').classList.toggle('rules-open');
    if (G) G.hudDirty = true;
  };
  $('#hud-taskbar').onclick = toggleRules;
  $('#hud-rules').onclick = () => { if ($('#hud').classList.contains('rules-open')) toggleRules(); };
  $('#go-home').onclick = () => {
    if (!G || G.ending || G.pattern === 'R') return;
    if (!S.patterns.R.length) { alert('帰城のタスクが1つもないため、切り替えられません。'); return; }
    switchPattern('R');
  };
  $('#giveup').onclick = () => {
    if (!G || G.ending) return;
    if (!confirm('あきらめて城に戻りますか？\n倒れた扱いになり、装備はこの場所に落とし、拾ったアイテムは失われます。')) return;
    if (G && !G.ending) endSortie('giveup');
  };
  window.addEventListener('resize', () => { if (G) resizeField(); });

  getMinimapBase();
  showCastle();
  requestAnimationFrame(frame);
}

window.addEventListener('DOMContentLoaded', init);
