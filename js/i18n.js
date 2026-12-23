'use strict';

// ---------- 表示言語 ----------
// ブラウザの設定言語が日本語なら日本語、それ以外は英語で表示する。
// 確認用に、URL の末尾へ ?lang=en / ?lang=ja を付けると、その言語で開ける
const LANG = (() => {
  const q = new URLSearchParams(location.search).get('lang');
  if (q === 'ja' || q === 'en') return q;
  return /^ja\b/i.test(navigator.language || '') ? 'ja' : 'en';
})();

// 画面に出す文章は T('…') か T`…${値}…` で囲む。日本語の原文がそのまま i18n-en.js の対訳表のキーになり、
// 値の入る場所は、出てくる順に {0}、{1}… と書く（英文の中で順番を入れ替えてよい）。
// 英文の {0|item|items} は、値が1なら item、それ以外は items になる。
// 対訳が無い文章は日本語のまま表示する
const tCache = new Map(); // 原文（T`…` はテンプレートの配列）→ 英文を分解したもの

function parseEnglish(key) {
  const en = EN[key];
  if (en === undefined) return null;
  const parts = [];
  let at = 0;
  for (const m of en.matchAll(/\{(\d+)(?:\|([^|{}]*)\|([^|{}]*))?\}/g)) {
    parts.push(en.slice(at, m.index), { i: +m[1], one: m[2], many: m[3] });
    at = m.index + m[0].length;
  }
  parts.push(en.slice(at));
  return parts;
}

function T(s, ...v) {
  const tagged = typeof s !== 'string';
  if (LANG === 'en') {
    let parts = tCache.get(s);
    if (parts === undefined) {
      parts = parseEnglish(tagged ? s.reduce((a, q, i) => `${a}{${i - 1}}${q}`) : s);
      tCache.set(s, parts);
    }
    if (parts) {
      let r = '';
      for (const p of parts) r += typeof p === 'string' ? p : p.many === undefined ? v[p.i] : +v[p.i] === 1 ? p.one : p.many;
      return r;
    }
  }
  return tagged ? s.reduce((a, q, i) => a + v[i - 1] + q) : s;
}

// index.html に書いてある文章（見出し・ボタン・説明）を置き換える。対訳は EN_PAGE（日本語のキーは前後の空白を除いたもの）
function translatePage() {
  document.documentElement.lang = LANG;
  document.title = LANG === 'ja' ? 'ドットオートクエスト' : 'Pixel Auto Quest';
  if (LANG === 'en') {
    const tr = s => {
      const k = s.trim();
      return EN_PAGE[k] === undefined ? s : s.replace(k, () => EN_PAGE[k]);
    };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.nodeType === Node.TEXT_NODE) n.data = tr(n.data);
      else for (const a of ['title', 'aria-label', 'alt']) if (n.hasAttribute(a)) n.setAttribute(a, tr(n.getAttribute(a)));
    }
  }
  document.documentElement.classList.remove('i18n-wait');
}

// 置き換える前の文章が一瞬見えないように、置き換えが済むまで画面を隠す
document.documentElement.classList.add('i18n-wait');
