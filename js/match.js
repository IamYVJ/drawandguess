// ============================================================================
// match.js — Guess normalisation and matching. Pure; no DOM, no state.
// A word entry may be "donut|doughnut": the first is displayed, all are accepted.
// ============================================================================

/** Lowercase, strip accents, '&' -> 'and', punctuation -> space, drop a leading article. */
export function norm(s) {
  let t = String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  t = t.replace(/&/g, ' and ').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  t = t.replace(/^(a|an|the) (?=.)/, '');
  return t;
}

/** "donut|doughnut" -> { display:'donut', variants:['donut','doughnut'] } */
export function parseEntry(entry) {
  const parts = String(entry == null ? '' : entry).split('|').map((x) => x.trim()).filter(Boolean);
  const display = parts[0] || '';
  return { display, variants: parts.length ? parts : [''] };
}

export function displayOf(entry) { return parseEntry(entry).display; }

function squash(s) { return s.replace(/ /g, ''); }
function depluralise(s) {
  if (s.length > 3 && s.endsWith('es')) return s.slice(0, -2);
  if (s.length > 3 && s.endsWith('s')) return s.slice(0, -1);
  return s;
}

export function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

function sameWord(g, a) {
  if (g === a) return true;
  if (squash(g) === squash(a)) return true;
  // "es" must be tried on both, but "es" stripping is also a plain "s" strip for words like "house".
  const gs = depluralise(g), as = depluralise(a);
  if (gs === as) return true;
  if (squash(gs) === squash(as)) return true;
  // 'houses' vs 'house': strip only "s".
  const g1 = g.length > 3 && g.endsWith('s') ? g.slice(0, -1) : g;
  const a1 = a.length > 3 && a.endsWith('s') ? a.slice(0, -1) : a;
  if (g1 === a1 || squash(g1) === squash(a1)) return true;
  // 'fairies' vs 'fairy', 'berries' vs 'berry'.
  const y = (s) => (s.length > 4 && s.endsWith('ies') ? s.slice(0, -3) + 'y' : s);
  return squash(y(g)) === squash(y(a));
}

/** 'correct' | 'close' | 'wrong' */
export function matchGuess(text, entry) {
  const g = norm(text);
  if (!g) return 'wrong';
  const { variants } = parseEntry(entry);
  const answers = variants.map(norm).filter(Boolean);
  for (const a of answers) if (sameWord(g, a)) return 'correct';
  for (const a of answers) {
    const len = a.length;
    const lim = len >= 8 ? 2 : len >= 4 ? 1 : 0;
    if (lim && g.length >= 4 && levenshtein(g, a) <= lim) return 'close';
    if (lim && levenshtein(squash(g), squash(a)) <= lim && squash(g).length >= 4) return 'close';
    const words = a.split(' ');
    if (words.length > 1 && g.length >= 3 && words.some((w) => w.length >= 3 && sameWord(g, w))) return 'close';
  }
  return 'wrong';
}

/** Hint string for guessers, e.g. "_ _ _ _  _ _ _" ; `revealed` are letter indexes into display. */
export function hintFor(entry, mode, revealed = []) {
  const d = displayOf(entry);
  if (mode === 'off') return '';
  const out = [];
  for (let i = 0; i < d.length; i++) {
    const ch = d[i];
    if (ch === ' ') out.push(' ');
    else if (ch === '-' || ch === "'") out.push(ch);
    else if (mode === 'letters' && revealed.includes(i)) out.push(ch.toUpperCase());
    else out.push('_');
  }
  return out.join('');
}
