// Validates js/words.js and prints a category x difficulty table. Exit 1 on errors.
import { CATEGORIES } from '../js/words.js';
import { norm } from '../js/match.js';

const errors = [];
const warn = [];
const seen = new Map(); // normalised variant -> 'cat/diff: entry'
const ids = new Set();
const DIFFS = ['easy', 'medium', 'hard'];
const rows = [];
let total = 0;

function stem(s) { return s.length > 3 && s.endsWith('s') ? s.slice(0, -1) : s; }

for (const cat of CATEGORIES) {
  if (ids.has(cat.id)) errors.push(`duplicate category id ${cat.id}`);
  ids.add(cat.id);
  const row = { id: cat.id, easy: 0, medium: 0, hard: 0, total: 0 };
  for (const d of DIFFS) {
    const list = cat.words && cat.words[d];
    if (!Array.isArray(list)) { errors.push(`${cat.id}.${d} is not an array`); continue; }
    for (const entry of list) {
      const where = `${cat.id}/${d}: "${entry}"`;
      if (typeof entry !== 'string' || !entry.trim()) { errors.push(`${where} empty or not a string`); continue; }
      const variants = entry.split('|').map((v) => v.trim());
      if (variants.some((v) => !v)) errors.push(`${where} has an empty variant`);
      const okRe = cat.id === 'bollywood' ? /^[a-z0-9 '\-]+$/ : /^[a-z '\-]+$/;
      for (const v of variants) {
        if (!okRe.test(v)) errors.push(`${where} invalid characters in "${v}"`);
        if (v.length > 20) errors.push(`${where} longer than 20 characters ("${v}")`);
        if (v.split(' ').length > 2) errors.push(`${where} more than two words ("${v}")`);
        if (/  |^ | $/.test(v)) errors.push(`${where} stray whitespace`);
      }
      for (const v of variants) {
        const key = stem(norm(v));
        if (seen.has(key)) errors.push(`${where} duplicates ${seen.get(key)}`);
        else seen.set(key, `${cat.id}/${d}: "${entry}"`);
      }
      row[d]++; row.total++; total++;
    }
  }
  if (row.total === 0) errors.push(`category ${cat.id} is empty`);
  if (cat.id !== 'bollywood' && row.easy + row.medium < 10) errors.push(`category ${cat.id} has fewer than 10 easy+medium words`);
  rows.push(row);
}

console.log('category'.padEnd(12) + 'easy'.padStart(6) + 'medium'.padStart(8) + 'hard'.padStart(6) + 'total'.padStart(7));
for (const r of rows) console.log(r.id.padEnd(12) + String(r.easy).padStart(6) + String(r.medium).padStart(8) + String(r.hard).padStart(6) + String(r.total).padStart(7));
console.log('-'.repeat(39));
console.log('TOTAL'.padEnd(12) + String(rows.reduce((a, r) => a + r.easy, 0)).padStart(6) + String(rows.reduce((a, r) => a + r.medium, 0)).padStart(8) + String(rows.reduce((a, r) => a + r.hard, 0)).padStart(6) + String(total).padStart(7));

for (const w of warn) console.log('warning:', w);
if (errors.length) {
  console.error(`\n${errors.length} problem(s):`);
  for (const e of errors) console.error(' - ' + e);
  process.exit(1);
}
console.log('\nwords OK');
