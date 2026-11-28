// One-off helper. Reads word lists from the author's sister word games and writes
// scripts/out/candidates.json: every distinct word, grouped by a SUGGESTED category,
// with its source tag. The real list in js/words.js is then curated by hand.
//
// Usage: node scripts/extract-words.mjs <cardDeckJson> <wordPairsJs> <nounListJs> <catalogueJs>
//   <cardDeckJson>  a card-deck JSON: { cards: [{ word, category, difficulty }] }
//   <wordPairsJs>   a module exporting CATEGORIES [{ id, pairs: [[a, b], ...] }]
//   <nounListJs>    a module exporting WORD_LIST (array of nouns)
//   <catalogueJs>   a module exporting CATS [{ id, items: [{ name }] }]
// All four come from the author's sister word games; paths are plain CLI arguments.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const [deckArg, pairsArg, nounArg, catArg] = process.argv.slice(2);
if (!deckArg || !pairsArg || !nounArg || !catArg) {
  console.error('Usage: node scripts/extract-words.mjs <cardDeckJson> <wordPairsJs> <nounListJs> <catalogueJs>');
  process.exit(2);
}
const here = dirname(fileURLToPath(import.meta.url));

// Source category -> target category id (the ids used in js/words.js).
const SRC_CAT_MAP = {
  // card-deck categories
  'everyday objects': 'objects', clothing: 'clothing', food: 'food', animals: 'animals', travel: 'transport',
  jobs: 'jobs', sports: 'sports', entertainment: 'music', music: 'music', science: 'nature',
  technology: 'tech', places: 'places', nature: 'nature', actions: 'actions', emotions: 'actions',
  school: 'objects', culture: 'india', history: 'fantasy',
  // word-pair categories
  arts: 'music', tech: 'tech', people: 'jobs', body: 'body', objects: 'objects',
  // catalogue categories
  things: 'objects', movies: 'bollywood',
};

function normWord(s) {
  return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9 '\-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

const found = new Map(); // word -> { w, srcs:Set, cats:Set, diffs:Set }
function add(w, src, cat, diff) {
  const word = normWord(w);
  if (!word) return;
  const target = cat ? (SRC_CAT_MAP[cat] || 'unsorted') : 'unsorted';
  let e = found.get(word);
  if (!e) { e = { w: word, srcs: new Set(), cats: new Set(), diffs: new Set() }; found.set(word, e); }
  e.srcs.add(src);
  e.cats.add(target);
  if (diff) e.diffs.add(diff);
}

// 1. card deck json: { cards: [{ word, category, difficulty }] }
const deck = JSON.parse(readFileSync(resolve(deckArg), 'utf8'));
for (const c of deck.cards) add(c.word, 't', c.category, c.difficulty);

// 2. word pairs module: CATEGORIES [{ id, pairs: [[a,b],...] }]
const pairsMod = await import(pathToFileURL(resolve(pairsArg)).href);
for (const cat of pairsMod.CATEGORIES) for (const pair of cat.pairs) for (const w of pair) add(w, 'u', cat.id);

// 3. noun list module: WORD_LIST
const nounMod = await import(pathToFileURL(resolve(nounArg)).href);
for (const w of nounMod.WORD_LIST) add(w, 'c', null);

// 4. catalogue module: CATS [{ id, items:[{ name }] }] (people and cricketers skipped)
const gq = await import(pathToFileURL(resolve(catArg)).href);
for (const cat of gq.CATS) {
  if (cat.id === 'people' || cat.id === 'cricketers') continue;
  for (const it of cat.items) add(it.name, 'g', cat.id);
}

// Suggest one category per word: prefer a mapped category over 'unsorted'.
const byCat = {};
for (const e of found.values()) {
  const mapped = [...e.cats].filter((c) => c !== 'unsorted');
  const cat = mapped[0] || 'unsorted';
  (byCat[cat] ||= []).push({ w: e.w, src: [...e.srcs].join(''), diff: [...e.diffs][0] || null });
}
for (const k of Object.keys(byCat)) byCat[k].sort((a, b) => a.w.localeCompare(b.w));

const outDir = join(here, 'out');
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'candidates.json'), JSON.stringify(byCat, null, 1));
console.log('distinct candidates:', found.size);
for (const [k, v] of Object.entries(byCat).sort((a, b) => b[1].length - a[1].length)) console.log(k.padEnd(12), v.length);
console.log('written to scripts/out/candidates.json');
