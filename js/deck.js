// ============================================================================
// deck.js — Turns a config (+ custom words) into a shuffled pool of word
// entries. Pure. Entries are strings, optionally "display|alt".
// ============================================================================
import { CATEGORIES } from './words.js';
import { norm } from './match.js';

export const CUSTOM_WORD_MAX = 24;

/** Clean one custom entry: lowercase, no markup, collapsed spaces. Returns '' if unusable. */
export function cleanCustomWord(raw) {
  const t = String(raw == null ? '' : raw).replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (!t || t.length > CUSTOM_WORD_MAX + 12) return '';
  const parts = t.split('|').map((x) => x.trim()).filter(Boolean).slice(0, 4);
  if (!parts.length || parts.some((p) => p.length > CUSTOM_WORD_MAX || !norm(p))) return '';
  return parts.join('|');
}

function customEntries(custom) {
  return (custom || []).map((c) => (typeof c === 'string' ? c : c && c.text)).filter(Boolean);
}

/** Words available for this config (unshuffled). */
export function poolEntries(config, custom) {
  const out = [];
  const useCustom = config.customUse === 'only' || (config.categories || []).includes('custom');
  if (config.customUse !== 'only') {
    for (const cat of CATEGORIES) {
      if (!(config.categories || []).includes(cat.id)) continue;
      for (const d of config.difficulty || []) for (const w of cat.words[d] || []) out.push(w);
    }
  }
  if (useCustom) out.push(...customEntries(custom));
  return out;
}

export function poolSize(config, custom) { return poolEntries(config, custom).length; }

export function buildPool(config, custom, rng = Math.random) {
  const a = poolEntries(config, custom);
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** { categoryId: wordCount } for the given difficulty list (for the lobby chips). */
export function countsByCategory(difficulty) {
  const out = {};
  for (const cat of CATEGORIES) out[cat.id] = (difficulty || []).reduce((n, d) => n + (cat.words[d] || []).length, 0);
  return out;
}
