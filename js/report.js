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

  let cause = last ? last.label : T('原因不明');
  if (last && last.kind === 'poison' && last.from) cause += T`（毒を与えたのは${last.from}）`;

  const chasing = G.enemies.filter(e => !e.dead && e.chasing).length;
  const maxEnemyLv = Math.max(info.lv, ...recent.filter(h => h.lv).map(h => h.lv));
  const active = S.patterns[G.pattern][G.activeRule];

  const ctx = { st, s, eq, last, info, steps, recent, total, chasing, maxEnemyLv, active };
  return {
    cause,
    place: T`Lv${info.lv} ${BIOMES[info.biome].name}（城から${dirName(dx, dy)}へ約${steps}歩）`,
    breakdown,
    statuses: Object.keys(STATUS_DEFS).filter(k => s[k] >= 1).map(k => `${STATUS_DEFS[k].name} ${Math.floor(s[k])}`),
    speed: Math.round(G.speedMul * 100),
    chasing,
    activeRule: T`${patternName(G.pattern)}：` + (active ? `${condLabel(active.cond)} → ${actLabel(active.act)}` : T('なし（待機中）')),
    weapon: eq.weapon ? itemDisplayName(eq.weapon) : T('なし（素手）'),
    armor: eq.armor ? itemDisplayName(eq.armor) : T('なし'),
    advice: buildAdvice(ctx),
  };
}

// 倒した敵の射程・速度と自分の能力を比べる。直前のダメージの多くを占める敵だけを対象にする
function enemyAdvice(c) {
  const { st, eq, recent, total } = c;
  const adv = [];
  if (!total) return adv;
  const pick = (pred) => {
    const by = {};
    for (const h of recent) if (h.kind === 'enemy' && h.enemy && !h.special && pred(h)) by[h.enemy] = (by[h.enemy] || 0) + h.amount;
    const top = Object.keys(by).sort((a, b) => by[b] - by[a])[0];
    return top && by[top] / total >= 0.3 ? recent.find(h => h.enemy === top) : null;
  };

  const far = pick(h => h.eRange > st.range);
  if (far) {
    const longer = Object.keys(WEAPON_BASES).filter(k => !WEAPON_BASES[k].rare && WEAPON_BASES[k].range > far.eRange).map(k => WEAPON_BASES[k].name);
    adv.push(T`${far.enemy}の攻撃は射程${far.eRange}で、今の武器（射程${round1(st.range)}）より遠くから届きます。` +
      T`「攻撃範囲内に敵」の条件を満たさないまま一方的に攻撃されていました。射程が${far.eRange}より長い${longer.join(T('・'))}なら撃ち返せます。`);
  }

  const sticky = !st.trait.heavy && pick(h => h.effect === 'sticky');
  if (sticky) {
    const tips = [T('板金鎧（重装）ならねばねばになりません。')];
    if (!st.trait.nimble) tips.push(T('布の服（身軽）なら足が遅くなる効果が軽くなります。'));
    adv.push(T`${sticky.enemy}の攻撃で「ねばねば」になり、足が遅くなって逃げ切れませんでした。${tips.join('')}`);
  }

  const runSpeed = st.speed * (1 + (st.flee || 0));
  const fast = pick(h => h.retreating && h.eSpeed > runSpeed);
  if (fast) {
    const R = enabledRules('R');
    const atkIdx = R.findIndex(r => r.act === 'attack' && r.cond.startsWith('inrange'));
    const homeIdx = R.findIndex(r => r.act === 'castle' && r.cond === 'always');
    adv.push(T`${fast.enemy}の移動速度（${fast.eSpeed}）は勇者（${Math.round(runSpeed)}）より速く、城へ帰る途中で追いつかれていました。` +
      (st.flee ? T('逃げ足の防具でも振り切れない速さです。') : T('布の服・ローブなど移動速度の高い防具や、「逃げ足」の付いた防具なら逃げ切りやすくなります。')) +
      (atkIdx < 0 || (homeIdx >= 0 && atkIdx > homeIdx)
        ? T('逃げ切れない相手には、帰城のタスクの上の方に「攻撃範囲内に敵 → ターゲットを攻撃」を入れて、追いつかれたら反撃させましょう。')
        : ''));
  }
  return adv;
}

function buildAdvice(c) {
  const { st, s, eq, last, steps, recent, total, chasing, maxEnemyLv, active } = c;
  const adv = [];
  const share = kind => total ? recent.filter(h => h.kind === kind).reduce((a, h) => a + h.amount, 0) / total : 0;
  const toolSlotOf = pred => eq.tools.findIndex(t => t && pred(TOOL_DEFS[t.base], t));
  const potion = eq.tools[0];
  const usesPotion = PATTERN_KEYS.some(k => enabledRules(k).some(r => r.act === 'tool_0'));

  if ((last && last.kind === 'poison') || share('poison') >= 0.3) {
    adv.push((usesPotion
      ? T('毒のダメージが大きかったようです。回復薬は状態異常も治します。回復薬を使うタスクのHP条件を上げて、早めに使いましょう。紫色のLv表示の敵は毒攻撃をしてきます。')
      : T('毒のダメージが大きかったようです。回復薬は状態異常も治します。「HPが50%以下 → 回復薬を使う」を設定しましょう。')) +
      (st.trait.heavy ? '' : T('板金鎧（重装）なら毒が半分になります。')));
  }
  if (last && last.special) {
    adv.push(last.keyed
      ? T`${last.enemy}の「${last.special}」で倒れました。赤い円が広がり切ると発動します。HPに余裕を持って挑み、回復薬を早めに使いましょう。`
      : T`${last.enemy}の「${last.special}」は、防具に${TOOL_DEFS.keyA.name}（寒冷の奥地のボスが落とす）を合成していないと${last.amount}もの固定ダメージになり、耐えられません。`);
  }
  const enemyAdv = enemyAdvice(c);
  adv.push(...enemyAdv);
  if ((last && last.kind === 'heat') || share('heat') >= 0.3 || s.heat >= 5) {
    adv.push(T('熱中症のダメージが大きかったようです。南の火山地帯では「耐熱」の防具（耐火のマントなど）が必要です。耐熱の防具が無いうちは、火山地帯の手前で引き返しましょう。'));
  }
  if ((last && last.kind === 'frost') || share('frost') >= 0.3 || s.frost >= 5) {
    adv.push(T('凍傷になると、攻撃するたびに自分もダメージを受けます。北の寒冷地帯では「防寒」の防具（毛皮のコートなど）を装備しましょう。凍傷が溜まっているときは、戦うより帰還を優先させるのが安全です。'));
  }
  if (G.speedMul < 0.6) {
    const why = [];
    if (s.sticky >= 10) why.push(T('ねばねば'));
    if (s.cold >= 10) why.push(T('寒さ'));
    if (s.hot >= 10) why.push(T('熱さ'));
    const covered = why.join() === T('ねばねば') && enemyAdv.some(a => a.includes(T('ねばねば')));
    if (!covered) adv.push(T`倒れた時の移動速度は${Math.round(G.speedMul * 100)}%まで落ちていて${why.length ? T`（${why.join(T('・'))}）` : ''}、逃げ切れない状態でした。足が遅くなる前に帰還を始めましょう。`);
  }

  if (!eq.weapon) adv.push(T('武器を装備していません（素手）。まずは城の近くで武器を拾いましょう。'));
  if (!eq.armor) adv.push(T('防具を装備していません。防具はHPと防御力を上げます。'));
  if (eq.weapon && eq.armor) {
    const weakest = Math.min(eq.weapon.tier, eq.armor.tier);
    if (maxEnemyLv - weakest >= 2) {
      adv.push(T`Lv${maxEnemyLv}の敵に対して装備が弱めです（武器は${tierName(eq.weapon.tier)}・防具は${tierName(eq.armor.tier)}）。手前のエリアで装備を集めるか、鍛冶屋で合成して強化しましょう。`);
    }
  }
  if (eq.weapon && itemTraits(eq.weapon).includes('closeWeak') && chasing >= 2) {
    const focus = eq.weapon.base === 'staff' ? [T('ローブ'), T('杖の心得')] : [T('革の鎧'), T('弓の心得')];
    adv.push(T`弓・杖は、すぐ近くに敵がいると攻撃速度が落ちます（今は${Math.round(st.closeMul * 100)}%）。近づかれる前に倒すか、近接戦が多い場所では剣や槍に持ち替えましょう。` +
      (st.closeMul < 0.75 ? T`${focus[0]}（${focus[1]}）を着ると低下が緩やかになります。` : ''));
  }
  if (chasing >= 3) {
    adv.push(T`倒れた時に${chasing}体の敵に追われていました。囲まれると危険です。周りの敵も巻き込める「斧」が有効なほか、HPが減ったら早めに城へ戻りましょう。`);
  }

  // 帰還の判定は出撃時のパターンAで行う
  const startRules = enabledRules('A');
  const isRetreat = act => act === 'castle' ||
    (act.startsWith('pat_') && act !== 'pat_A' && enabledRules(act.slice(4)).some(r => r.act === 'castle'));
  const retreat = startRules.findIndex(r => isRetreat(r.act) && r.cond.startsWith('hp_le_'));
  const firstFight = startRules.findIndex(r => (r.act === 'attack' || r.act === 'move') && !ruleIssue(r, eq, 'A'));
  if (retreat < 0) {
    adv.push(T('HPが減った時に城へ戻るタスクがありません。パターンAの上の方に「HPが30%以下 → 帰城の行動を開始する」を追加しましょう。'));
  } else {
    const rr = startRules[retreat];
    const th = +rr.cond.split('_')[2];
    if (firstFight >= 0 && retreat > firstFight) {
      adv.push(T`パターンAの「${condLabel(rr.cond)} → ${actLabel(rr.act)}」が戦闘のタスクより下にあるため、敵がいると帰還より戦闘が優先されます。▲ボタンで上に移動しましょう。`);
    }
    const wasRetreating = active && active.act === 'castle';
    if ((wasRetreating && steps > 30) || (steps > 60 && th < 50)) {
      adv.push(T`帰還を始めるのが遅かった可能性があります。倒れた場所から城まで約${steps}歩ありました。帰還のHP条件を${th}%から${Math.min(90, th + 20)}%に上げると安全です。`);
    }
  }

  if (!usesPotion) {
    adv.push(T('回復薬を使うタスクがありません。「HPが50%以下 → 回復薬を使う」を設定しましょう。'));
  } else if (potion && potion.count <= 0) {
    adv.push(T('倒れた時、回復薬を使い切っていました。回復薬が残り少なくなる前に帰還を始めましょう（城に戻ると補充されます）。'));
  }
  if (maxEnemyLv >= 5 && toolSlotOf(d => d.use === 'passive') < 0) {
    adv.push(T('遠くへ行くなら「不死鳥の羽」を道具欄に入れておくと、倒れても一度だけその場で復活できます。'));
  }

  if (!adv.length) adv.push(T('大きな問題は見つかりませんでした。運悪く強い敵に囲まれた可能性があります。帰還のHP条件を少し上げると安定します。'));
  return adv.slice(0, 6);
}

function deathReportHtml(r) {
  const rows = r.breakdown.map(b =>
    T`<div class="rp-bar"><span class="rp-label">${escapeHtml(b.label)}</span><span class="rp-track"><span style="width:${b.pct}%"></span></span><span class="rp-num">${b.amount}（${b.pct}%）</span></div>`
  ).join('');
  const statuses = r.statuses.length ? r.statuses.join(T('、')) : T('なし');
  return `
    <h3>${T('倒れた原因')}</h3>
    <div class="rp-cause">${escapeHtml(r.cause)}</div>
    <div class="rp-meta">
      <div><span>${T('場所')}</span>${escapeHtml(r.place)}</div>
      <div><span>${T('実行中のタスク')}</span>${escapeHtml(r.activeRule)}</div>
      ${T`<div><span>装備</span>武器：${escapeHtml(r.weapon)} ／ 防具：${escapeHtml(r.armor)}</div>`}
      <div><span>${T('状態')}</span>${T`${escapeHtml(statuses)} ／ 移動速度 ${r.speed}% ／ 追ってきていた敵 ${r.chasing}体`}</div>
    </div>
    <h3>${T`直前${REPORT_WINDOW}秒間に受けたダメージ`}</h3>
    ${rows || T('<div class="muted">記録なし</div>')}
    <h3>${T('対策のアドバイス')}</h3>
    <ul class="rp-advice">${r.advice.map(a => `<li>${escapeHtml(a)}</li>`).join('')}</ul>`;
}
