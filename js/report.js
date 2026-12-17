'use strict';

// 倒れた瞬間の状況から、原因と対策のアドバイスをまとめる
const REPORT_WINDOW = 20;

function buildDeathReport() {
  const p = G.player, st = G.st, s = G.status, eq = S.equip;
  const last = G.lastHit;
  const info = infoAt(p.x, p.y);
  const dx = wdelta(CASTLE_X, p.x), dy = wdelta(CASTLE_Y, p.y);
  const steps = Math.round(Math.hypot(dx, dy) / TILE);

  const recent = G.hits.filter(h => h.t >= G.time - REPORT_WINDOW);
  const byLabel = {};
  let total = 0;
  for (const h of recent) {
    byLabel[h.label] = (byLabel[h.label] || 0) + h.amount;
    total += h.amount;
  }
  const breakdown = Object.entries(byLabel)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([label, amount]) => ({ label, amount, pct: total ? Math.round(amount / total * 100) : 0 }));

  let cause = last ? last.label : '原因不明';
  if (last && last.kind === 'poison' && last.from) cause += `（毒を与えたのは${last.from}）`;

  const chasing = G.enemies.filter(e => !e.dead && e.chasing).length;
  const maxEnemyLv = Math.max(info.lv, ...recent.filter(h => h.lv).map(h => h.lv));
  const active = S.patterns[G.pattern][G.activeRule];

  const ctx = { st, s, eq, last, info, steps, recent, total, chasing, maxEnemyLv, active };
  return {
    cause,
    place: `Lv${info.lv} ${BIOMES[info.biome].name}（城から${dirName(dx, dy)}へ約${steps}歩）`,
    breakdown,
    statuses: Object.keys(STATUS_DEFS).filter(k => s[k] >= 1).map(k => `${STATUS_DEFS[k].name} ${Math.floor(s[k])}`),
    speed: Math.round(G.speedMul * 100),
    chasing,
    activeRule: `${patternName(G.pattern)}：` + (active ? `${condLabel(active.cond)} → ${actLabel(active.act)}` : 'なし（待機中）'),
    weapon: eq.weapon ? itemDisplayName(eq.weapon) : 'なし（素手）',
    armor: eq.armor ? itemDisplayName(eq.armor) : 'なし',
    advice: buildAdvice(ctx),
  };
}

function buildAdvice(c) {
  const { st, s, eq, last, steps, recent, total, chasing, maxEnemyLv, active } = c;
  const adv = [];
  const share = kind => total ? recent.filter(h => h.kind === kind).reduce((a, h) => a + h.amount, 0) / total : 0;
  const toolSlotOf = pred => eq.tools.findIndex(t => t && pred(TOOL_DEFS[t.base], t));

  if ((last && last.kind === 'poison') || share('poison') >= 0.3) {
    const slot = toolSlotOf(d => d.use === 'cure');
    if (slot < 0) {
      adv.push('毒のダメージが大きかったようです。「万能薬」を道具欄に入れて使うタスクを設定しましょう。紫色のLv表示の敵は毒攻撃をしてきます。');
    } else if (!allRules().some(r => r.act === `tool_${slot}`)) {
      adv.push(`毒のダメージが大きかったようです。道具${slot + 1}に万能薬があるのに、使うタスクがありません。「HPが50%以下 → 道具${slot + 1}を使用」のように設定しましょう。`);
    } else {
      adv.push(`毒のダメージが大きかったようです。万能薬（道具${slot + 1}）を使うタスクのHP条件を上げるか、優先度を上げて早めに使いましょう。`);
    }
  }
  if ((last && last.kind === 'heat') || share('heat') >= 0.3 || s.heat >= 5) {
    adv.push('熱中症のダメージが大きかったようです。南の火山地帯では「耐熱」の防具（耐火のマントなど）が必要です。耐熱の防具が無いうちは、火山地帯の手前で引き返しましょう。');
  }
  if ((last && last.kind === 'frost') || share('frost') >= 0.3 || s.frost >= 5) {
    adv.push('凍傷になると、攻撃するたびに自分もダメージを受けます。北の寒冷地帯では「防寒」の防具（毛皮のコートなど）を装備しましょう。凍傷が溜まっているときは、戦うより帰還を優先させるのが安全です。');
  }
  if (G.speedMul < 0.6) {
    const why = [];
    if (s.sticky >= 10) why.push('ねばねば');
    if (s.cold >= 10) why.push('寒さ');
    if (s.hot >= 10) why.push('熱さ');
    adv.push(`倒れた時の移動速度は${Math.round(G.speedMul * 100)}%まで落ちていて${why.length ? `（${why.join('・')}）` : ''}、逃げ切れない状態でした。足が遅くなる前に帰還を始めましょう。`);
  }

  if (!eq.weapon) adv.push('武器を装備していません（素手）。まずは城の近くで武器を拾いましょう。');
  if (!eq.armor) adv.push('防具を装備していません。防具はHPと防御力を上げます。');
  if (eq.weapon && eq.armor) {
    const weakest = Math.min(eq.weapon.tier, eq.armor.tier);
    if (maxEnemyLv - weakest >= 2) {
      adv.push(`Lv${maxEnemyLv}の敵に対して装備が弱めです（武器ティア${eq.weapon.tier}・防具ティア${eq.armor.tier}）。手前のエリアで装備を集めるか、鍛冶屋で合成して強化しましょう。`);
    }
  }
  if (eq.weapon && itemTraits(eq.weapon).includes('closeWeak') && chasing >= 2) {
    adv.push('弓・杖は、すぐ近くに敵がいると攻撃速度が半分になります。近づかれる前に倒すか、近接戦が多い場所では剣や槍に持ち替えましょう。');
  }
  if (chasing >= 3) {
    adv.push(`倒れた時に${chasing}体の敵に追われていました。囲まれると危険です。周りの敵も巻き込める「斧」が有効なほか、HPが減ったら早めに城へ戻りましょう。`);
  }

  // 帰還の判定は出撃時のパターンAで行う
  const startRules = S.patterns.A;
  const isRetreat = act => act === 'castle' ||
    (act.startsWith('pat_') && act !== 'pat_A' && S.patterns[act.slice(4)].some(r => r.act === 'castle'));
  const retreat = startRules.findIndex(r => isRetreat(r.act) && r.cond.startsWith('hp_le_'));
  const firstFight = startRules.findIndex(r => (r.act === 'attack' || r.act === 'move') && !ruleIssue(r, eq, true, 'A'));
  if (retreat < 0) {
    adv.push('HPが減った時に城へ戻るタスクがありません。パターンAの上の方に「HPが30%以下 → 帰城の行動を開始する」を追加しましょう。');
  } else {
    const rr = startRules[retreat];
    const th = +rr.cond.split('_')[2];
    if (firstFight >= 0 && retreat > firstFight) {
      adv.push(`パターンAの「${condLabel(rr.cond)} → ${actLabel(rr.act)}」が戦闘のタスクより下にあるため、敵がいると帰還より戦闘が優先されます。▲ボタンで上に移動しましょう。`);
    }
    const wasRetreating = active && active.act === 'castle';
    if ((wasRetreating && steps > 30) || (steps > 60 && th < 50)) {
      adv.push(`帰還を始めるのが遅かった可能性があります。倒れた場所から城まで約${steps}歩ありました。帰還のHP条件を${th}%から${Math.min(90, th + 20)}%に上げると安全です。`);
    }
  }

  const healSlot = toolSlotOf(d => d.use === 'heal' || d.use === 'healPct');
  if (healSlot < 0) {
    adv.push('倒れた時、回復の道具が道具欄に残っていませんでした。薬草や回復薬を多めに持って行き、「HPが40%以下 → 道具nを使用」を設定しましょう。');
  } else if (!allRules().some(r => r.act === `tool_${healSlot}`)) {
    adv.push(`道具${healSlot + 1}に回復の道具があるのに、使うタスクがありません。「HPが40%以下 → 道具${healSlot + 1}を使用」を設定しましょう。`);
  }
  if (maxEnemyLv >= 5 && toolSlotOf(d => d.use === 'passive') < 0) {
    adv.push('遠くへ行くなら「不死鳥の羽」を道具欄に入れておくと、倒れても一度だけその場で復活できます。');
  }

  if (!adv.length) adv.push('大きな問題は見つかりませんでした。運悪く強い敵に囲まれた可能性があります。帰還のHP条件を少し上げると安定します。');
  return adv.slice(0, 6);
}

function deathReportHtml(r) {
  const rows = r.breakdown.map(b =>
    `<div class="rp-bar"><span class="rp-label">${escapeHtml(b.label)}</span><span class="rp-track"><span style="width:${b.pct}%"></span></span><span class="rp-num">${b.amount}（${b.pct}%）</span></div>`
  ).join('');
  return `
    <h3>倒れた原因</h3>
    <div class="rp-cause">${escapeHtml(r.cause)}</div>
    <div class="rp-meta">
      <div><span>場所</span>${escapeHtml(r.place)}</div>
      <div><span>実行中のタスク</span>${escapeHtml(r.activeRule)}</div>
      <div><span>装備</span>武器：${escapeHtml(r.weapon)} ／ 防具：${escapeHtml(r.armor)}</div>
      <div><span>状態</span>${r.statuses.length ? escapeHtml(r.statuses.join('、')) : 'なし'} ／ 移動速度 ${r.speed}% ／ 追ってきていた敵 ${r.chasing}体</div>
    </div>
    <h3>直前${REPORT_WINDOW}秒間に受けたダメージ</h3>
    ${rows || '<div class="muted">記録なし</div>'}
    <h3>対策のアドバイス</h3>
    <ul class="rp-advice">${r.advice.map(a => `<li>${escapeHtml(a)}</li>`).join('')}</ul>`;
}
