// ============================================================================
// rules.js — Constants, settings, modes and twists. Pure data and helpers; no
// DOM, no engine state. Shared by the host engine, the lobby UI and how-to.
// ============================================================================
import { CATEGORIES } from './words.js';
import { poolSize } from './deck.js';

export const OWNER_ID = 'host';
export const MAX_PLAYERS = 16, MAX_DISPLAYS = 4, MIN_TEAMS = 2, MAX_TEAMS = 6;

export const TEAM_THEMES = [
  { name: 'Coral', color: '#FF8A6B', dim: 'rgba(255,138,107,.16)', glyph: '●' },
  { name: 'Aqua', color: '#38D6F0', dim: 'rgba(56,214,240,.14)', glyph: '▲' },
  { name: 'Iris', color: '#B38CF5', dim: 'rgba(179,140,245,.16)', glyph: '■' },
  { name: 'Moss', color: '#5EE6A8', dim: 'rgba(94,230,168,.16)', glyph: '◆' },
  { name: 'Saffron', color: '#F5C451', dim: 'rgba(245,196,81,.16)', glyph: '★' },
  { name: 'Rose', color: '#F58CC0', dim: 'rgba(245,140,192,.16)', glyph: '✚' },
];

// The one team in Co-op.
export const COOP_THEME = { name: 'Everyone', color: '#F2B84B', dim: 'rgba(242,184,75,.14)', glyph: '✦' };

export const BOARD_W = 2000, BOARD_H = 1500;
export const INK = ['#1D1B20', '#D64545', '#F08A24', '#E8C120', '#2F9E5B', '#2D6CDF', '#7B4FD1', '#8B5A2B'];
export const INK_NAMES = ['Black', 'Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Purple', 'Brown'];
export const PAPER = '#FBF8F2';
export const ERASER = 8;
export const SIZES = [12, 28, 60]; // eraser = size * 2
export const INK_BUDGET = 3 * BOARD_W;

export const LIMITS = {
  opsPerMsg: 48, ptsPerStroke: 3000, ptsPerCanvas: 60000, itemsPerCanvas: 1500,
  guessGapMs: 700, feedMax: 12, customMax: 200, customPerPlayer: 20, wordMax: 24,
  choosingMs: 20000, summaryMs: 12000,
};

export const MODES = {
  classic: {
    id: 'classic', name: 'Classic', teams: true, multiWord: false, minPerTeam: 2, defaultSeconds: 60, defaultSkips: 1,
    blurb: 'Teams take turns. One word, one drawer; teammates guess. If time runs out, other teams can steal.',
  },
  allplay: {
    id: 'allplay', name: 'All-play', teams: true, multiWord: false, minPerTeam: 1, defaultSeconds: 60, defaultSkips: 1,
    blurb: 'Everyone guesses at once. First right answer scores, and the drawer\'s team gets a bonus.',
  },
  speed: {
    id: 'speed', name: 'Speed round', teams: true, multiWord: true, minPerTeam: 2, defaultSeconds: 60, defaultSkips: 2,
    blurb: 'Draw as many words as you can before the clock runs out. Every hit scores and the next word appears.',
  },
  coop: {
    id: 'coop', name: 'Co-op', teams: false, multiWord: true, minPerTeam: 1, defaultSeconds: 90, defaultSkips: 2,
    blurb: 'Everyone is one team against the clock. Rotate drawers and chase your best total.',
  },
};
export const MODE_IDS = Object.keys(MODES);

export const TWISTS = {
  none: { id: 'none', name: 'No twist', rule: 'Plain drawing.' },
  oneline: { id: 'oneline', name: 'One line', rule: 'Only one continuous stroke at a time. Undo or clear to try again.' },
  blind: { id: 'blind', name: 'Blind', rule: 'The drawer cannot see their own drawing. Trust your hand.' },
  ink: { id: 'ink', name: 'Limited ink', rule: 'A small ink budget per word. Undo does not refund it.' },
  mono: { id: 'mono', name: 'Mono', rule: 'Black ink only (the eraser still works).' },
  random: { id: 'random', name: 'Random', rule: 'A surprise twist (or none) at the start of every turn.' },
};
export const TWIST_IDS = Object.keys(TWISTS);
export const RANDOM_TWIST_POOL = ['none', 'none', 'oneline', 'blind', 'ink', 'mono'];

export const SECONDS_OPTIONS = [30, 45, 60, 75, 90, 120];
export const DIFFICULTIES = ['easy', 'medium', 'hard'];
export const CATEGORY_IDS = CATEGORIES.map((c) => c.id);

export const DEFAULTS = {
  mode: 'classic',
  numTeams: 2,
  rounds: 3,
  seconds: 60,
  skips: 1,
  skipPenalty: 0,
  steal: true,
  stealSeconds: 10,
  wordChoice: 1,
  hints: 'length',
  twist: 'none',
  categories: [...CATEGORY_IDS.filter((id) => id !== 'bollywood'), 'custom'],
  difficulty: ['easy', 'medium'],
  customUse: 'mix',
  playerWords: true,
  freeTeams: true,
  lateJoin: true,
};

const yesNo = [[true, 'On'], [false, 'Off']];
// `modes`: which modes show the setting (null = all). `describe` feeds how-to.
export const SETTING_INFO = {
  mode: { label: 'Mode', options: MODE_IDS.map((m) => [m, MODES[m].name]), modes: null, describe: (v) => MODES[v].blurb },
  numTeams: { label: 'Teams', options: [2, 3, 4, 5, 6].map((n) => [n, String(n)]), modes: ['classic', 'allplay', 'speed'], describe: (v) => `${v} teams take turns drawing.` },
  rounds: { label: 'Rounds', options: [1, 2, 3, 4, 5, 6, 8, 10].map((n) => [n, String(n)]), modes: null, describe: (v) => `Each team gets ${v} turn${v > 1 ? 's' : ''} (in Co-op, each player draws ${v} time${v > 1 ? 's' : ''}).` },
  seconds: { label: 'Seconds', options: SECONDS_OPTIONS.map((n) => [n, String(n)]), modes: null, describe: (v) => `${v} seconds per turn.` },
  skips: { label: 'Skips', options: [[0, '0'], [1, '1'], [2, '2'], [3, '3'], [99, '∞']], modes: null, describe: (v) => (v === 99 ? 'Unlimited skips. The clock keeps running.' : v === 0 ? 'No skips.' : `Up to ${v} skip${v > 1 ? 's' : ''} per turn (the clock keeps running).`) },
  skipPenalty: { label: 'Skip penalty', options: [[0, 'None'], [-1, '−1']], modes: ['speed', 'coop'], describe: (v) => (v ? 'Each skip costs one point.' : 'Skips are free.') },
  steal: { label: 'Steal', options: yesNo, modes: ['classic'], describe: (v) => (v ? 'When time runs out, each other team gets one guess.' : 'No steal: a missed word scores nobody.') },
  stealSeconds: { label: 'Steal window', options: [[10, '10s'], [15, '15s']], modes: ['classic'], describe: (v) => `${v} seconds to steal.` },
  wordChoice: { label: 'Word choice', options: [[1, 'Random'], [3, 'Pick 1 of 3']], modes: ['classic', 'allplay'], describe: (v) => (v === 3 ? 'The drawer picks one of three words.' : 'The drawer gets one word.') },
  hints: { label: 'Hints', options: [['off', 'Off'], ['length', 'Length'], ['letters', 'Letters']], modes: null, describe: (v) => (v === 'off' ? 'No hint for guessers.' : v === 'length' ? 'Guessers see the word length as blanks.' : 'Blanks, plus a letter or two revealed as time runs down.') },
  twist: { label: 'Twist', options: TWIST_IDS.map((t) => [t, TWISTS[t].name]), modes: null, describe: (v) => TWISTS[v].rule },
  customUse: { label: 'Custom words', options: [['mix', 'Mix in'], ['only', 'Only custom']], modes: null, describe: (v) => (v === 'only' ? 'Only your own words (needs at least 10).' : 'Your own words are mixed with the categories.') },
  playerWords: { label: 'Players add words', options: yesNo, modes: null, describe: (v) => (v ? 'Everyone in the lobby can add custom words.' : 'Only the host adds custom words.') },
  freeTeams: { label: 'Free team switching', options: yesNo, modes: ['classic', 'allplay', 'speed'], describe: (v) => (v ? 'Players may switch their own team in the lobby.' : 'Only the host moves players.') },
  lateJoin: { label: 'Late joiners', options: yesNo, modes: null, describe: (v) => (v ? 'New players may join mid-game (smallest team).' : 'Nobody joins once the game starts.') },
};
export const SETTING_KEYS = Object.keys(SETTING_INFO);

function pick(list, v, fallback) { return list.includes(v) ? v : fallback; }
function clampInt(v, lo, hi, fb) { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fb; }

/** Merge a patch into a config with full clamping. Never throws; unknown keys ignored. */
export function normalizeConfig(prev, patch = {}) {
  const c = { ...DEFAULTS, ...prev };
  const p = patch || {};
  if ('mode' in p && MODES[p.mode] && p.mode !== c.mode) {
    c.mode = p.mode;
    const m = MODES[c.mode];
    c.seconds = m.defaultSeconds;
    c.skips = m.defaultSkips;
    c.skipPenalty = 0;
    if (!('wordChoice' in p)) c.wordChoice = 1;
  }
  if ('numTeams' in p) c.numTeams = clampInt(p.numTeams, MIN_TEAMS, MAX_TEAMS, c.numTeams);
  if ('rounds' in p) c.rounds = clampInt(p.rounds, 1, 10, c.rounds);
  if ('seconds' in p) c.seconds = pick(SECONDS_OPTIONS, Number(p.seconds), c.seconds);
  if ('skips' in p) c.skips = pick([0, 1, 2, 3, 99], Number(p.skips), c.skips);
  if ('skipPenalty' in p) c.skipPenalty = pick([0, -1], Number(p.skipPenalty), c.skipPenalty);
  if ('steal' in p) c.steal = !!p.steal;
  if ('stealSeconds' in p) c.stealSeconds = pick([10, 15], Number(p.stealSeconds), c.stealSeconds);
  if ('wordChoice' in p) c.wordChoice = pick([1, 3], Number(p.wordChoice), c.wordChoice);
  if ('hints' in p) c.hints = pick(['off', 'length', 'letters'], p.hints, c.hints);
  if ('twist' in p) c.twist = pick(TWIST_IDS, p.twist, c.twist);
  if ('customUse' in p) c.customUse = pick(['mix', 'only'], p.customUse, c.customUse);
  if ('playerWords' in p) c.playerWords = !!p.playerWords;
  if ('freeTeams' in p) c.freeTeams = !!p.freeTeams;
  if ('lateJoin' in p) c.lateJoin = !!p.lateJoin;
  if ('categories' in p && Array.isArray(p.categories)) {
    const ok = [...CATEGORY_IDS, 'custom'];
    c.categories = [...new Set(p.categories.filter((x) => typeof x === 'string' && ok.includes(x)))];
  }
  if ('difficulty' in p && Array.isArray(p.difficulty)) {
    const d = DIFFICULTIES.filter((x) => p.difficulty.includes(x));
    if (d.length) c.difficulty = d;
  }
  if (!MODES[c.mode].teams) c.numTeams = 1;
  else if (c.numTeams < MIN_TEAMS) c.numTeams = 2;
  return c;
}

export function teamCountFor(config) { return MODES[config.mode].teams ? config.numTeams : 1; }

export function cleanName(raw) {
  return String(raw || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16);
}

export function shuffle(arr, rng = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Can the game start? `eng` is anything with { config, players, custom }.
 * Returns { ok, reason, warning }. A thin pool is a warning, not a block.
 */
export function startCheck(eng) {
  const cfg = eng.config, mode = MODES[cfg.mode];
  const players = eng.players || [];
  const custom = (eng.custom || []).length;
  const usesCustom = cfg.categories.includes('custom') || cfg.customUse === 'only';
  if (cfg.customUse === 'only') {
    if (custom < 10) return { ok: false, reason: `Add at least 10 custom words (${custom} so far), or switch to "Mix in".` };
  } else if (!cfg.categories.some((c) => c !== 'custom') && !(usesCustom && custom > 0)) {
    return { ok: false, reason: 'Pick at least one word category.' };
  }
  if (cfg.mode === 'coop') {
    if (players.length < 2) return { ok: false, reason: 'Co-op needs at least 2 players.' };
  } else {
    const n = teamCountFor(cfg);
    if (cfg.mode === 'allplay' && players.length < 3) return { ok: false, reason: 'All-play needs at least 3 players.' };
    for (let t = 0; t < n; t++) {
      const k = players.filter((p) => p.team === t).length;
      if (k === 0) return { ok: false, reason: `${TEAM_THEMES[t].name} has nobody on it yet.` };
      if (k < mode.minPerTeam) return { ok: false, reason: `${TEAM_THEMES[t].name} needs at least ${mode.minPerTeam} players for ${mode.name}.` };
    }
  }
  const size = poolSize(cfg, eng.custom || []);
  if (size === 0) return { ok: false, reason: 'No words match the chosen categories and difficulty.' };
  const turns = totalTurnsFor(cfg, players.length);
  const need = turns * (mode.multiWord ? 4 : 1);
  const warning = size < need ? `Only ${size} words for about ${need} draws, so some will repeat.` : '';
  return { ok: true, reason: '', warning };
}

export function totalTurnsFor(config, playerCount) {
  return config.mode === 'coop' ? config.rounds * Math.max(1, playerCount) : config.rounds * teamCountFor(config);
}
