// ============================================================================
// state.js — Authoritative game engine. Lives in the host's tab only; no DOM.
// Every mutating method returns { ok:true } or { ok:false, error } and leaves
// state untouched on rejection (validate first, then mutate).
//
// Time is read through `this.clock()` (Date.now by default) so tests can drive it.
// The word is never placed in publicState(); only privateStateFor(drawer) has it.
// ============================================================================
import {
  OWNER_ID, MAX_PLAYERS, MAX_TEAMS, TEAM_THEMES, COOP_THEME, BOARD_W, BOARD_H, INK_BUDGET, LIMITS, MODES,
  RANDOM_TWIST_POOL, DEFAULTS, normalizeConfig, teamCountFor, totalTurnsFor, cleanName, shuffle, startCheck,
} from './rules.js';
import { buildPool, countsByCategory, cleanCustomWord } from './deck.js';
import { matchGuess, displayOf, hintFor, norm } from './match.js';

function defaultRng() {
  const a = new Uint32Array(1);
  (globalThis.crypto || window.crypto).getRandomValues(a);
  return a[0] / 4294967296;
}

const SERIAL_KEYS = ['phase', 'hostAs', 'ownerName', 'config', 'players', 'scores', 'stats', 'custom', 'pool', 'used',
  'turnNo', 'totalTurns', 'roundSize', 'turnSerial', 'teamPtr', 'turn', 'canvas', 'feed', 'feedSeq', 'lastGuess',
  'lastGuessAt', 'paused', 'pausedLeft', 'summary', 'summaryEndsAt', 'seq', 'lastAction'];

export class GameEngine {
  constructor({ rng, clock, hostAs = 'player' } = {}) {
    this.rng = rng || defaultRng;
    this.clock = clock || (() => Date.now());
    this.phase = 'lobby'; // lobby | ready | choosing | drawing | steal | summary | over
    this.hostAs = hostAs;     // 'player' | 'tv'
    this.ownerName = 'Host';
    this.config = { ...DEFAULTS, categories: [...DEFAULTS.categories], difficulty: [...DEFAULTS.difficulty] };
    this.players = [];        // { id, name, clientId, team, online }
    this.scores = Array(MAX_TEAMS).fill(0);
    this.stats = {};
    this.custom = [];         // { text, by }
    this.pool = [];
    this.used = [];
    this.turnNo = 0;
    this.totalTurns = 0;
    this.roundSize = 1;
    this.turnSerial = 0;
    this.teamPtr = Array(MAX_TEAMS).fill(0);
    this.turn = null;
    this.canvas = { key: '0.0', items: [], open: false, ink: 0, pts: 0 };
    this.feed = [];
    this.feedSeq = 0;
    this.lastGuess = {};
    this.lastGuessAt = {};
    this.paused = false;
    this.pausedLeft = 0;
    this.summary = null;
    this.summaryEndsAt = 0;
    this.seq = 0;
    this.lastAction = null;
  }

  // ---- helpers -----------------------------------------------------------
  now() { return this.clock(); }
  get ownerId() { return OWNER_ID; }
  isOwner(id) { return id === OWNER_ID; }
  player(id) { return this.players.find((p) => p.id === id) || null; }
  seatOf(id) { return this.players.findIndex((p) => p.id === id); }
  get coop() { return this.config.mode === 'coop'; }
  get mode() { return MODES[this.config.mode]; }
  get teamCount() { return teamCountFor(this.config); }
  _teamOf(p) { return this.coop ? 0 : p.team; }
  _members(t) { return this.players.filter((p) => this._teamOf(p) === t); }
  _act(a) { this.seq += 1; this.lastAction = { seq: this.seq, ...a }; }
  _say(kind, name, team, text) {
    this.feedSeq += 1;
    this.feed.push({ n: this.feedSeq, kind, name, team, text });
    while (this.feed.length > LIMITS.feedMax) this.feed.shift();
  }
  _teamName(t) { return this.coop ? COOP_THEME.name : (TEAM_THEMES[t] ? TEAM_THEMES[t].name : '?'); }
  _smallestTeam() {
    if (this.teamCount <= 1) return 0;
    let best = 0, bestN = Infinity;
    for (let t = 0; t < this.teamCount; t++) {
      const n = this.players.filter((p) => p.team === t).length;
      if (n < bestN) { best = t; bestN = n; }
    }
    return best;
  }
  _rebalance() {
    const n = this.teamCount;
    if (n <= 1) { if (this.coop) return; }
    if (n > 1 && this.players.length > 1 && this.players.every((p) => p.team === 0)) {
      this.players.forEach((p, i) => { p.team = i % n; });
      return;
    }
    for (const p of this.players) if (p.team >= n) p.team = this._smallestTeam();
  }

  // ---- lobby ---------------------------------------------------------------
  addPlayer(id, name, clientId, isHost = false) {
    const nm = cleanName(name) || 'Player';
    const existing = clientId && this.players.find((p) => p.clientId === clientId);
    if (existing) {
      this._remapPlayerId(existing.id, id);
      existing.online = true;
      existing.name = nm;
      return { ok: true, playerId: id, reclaimed: true };
    }
    if (this.phase !== 'lobby' && !this.config.lateJoin) return { ok: false, error: 'Game already started.' };
    if (this.players.length >= MAX_PLAYERS) return { ok: false, error: 'The room is full.' };
    let final = nm, k = 2;
    while (this.players.some((p) => p.name.toLowerCase() === final.toLowerCase())) final = `${nm} ${k++}`;
    const team = this.coop ? 0 : this._smallestTeam();
    this.players.push({ id, name: final, clientId: clientId || null, team, online: true });
    this.stats[id] = { drew: 0, guessed: 0 };
    if (this.phase !== 'lobby') this._say('system', final, team, `${final} joined ${this._teamName(team)}`);
    return { ok: true, playerId: id };
  }

  _remapPlayerId(oldId, newId) {
    if (oldId === newId) return;
    const p = this.player(oldId);
    if (p) p.id = newId;
    if (oldId in this.stats) { this.stats[newId] = this.stats[oldId]; delete this.stats[oldId]; }
    for (const m of [this.lastGuess, this.lastGuessAt]) if (oldId in m) { m[newId] = m[oldId]; delete m[oldId]; }
    if (this.turn && this.turn.drawerId === oldId) this.turn.drawerId = newId;
    if (this.summary && this.summary.drawerId === oldId) this.summary.drawerId = newId;
  }

  markOffline(id) {
    const p = this.player(id);
    if (!p) return;
    if (this.phase === 'lobby') {
      this.players = this.players.filter((q) => q.id !== id);
      delete this.stats[id];
    } else p.online = false;
  }

  setConfig(from, patch) {
    if (!this.isOwner(from)) return { ok: false, error: 'Only the host can change settings.' };
    if (this.phase !== 'lobby') return { ok: false, error: 'Settings are locked during a game.' };
    this.config = normalizeConfig(this.config, patch);
    this._rebalance();
    return { ok: true };
  }

  setTeam(from, playerId, team) {
    const p = this.player(playerId);
    if (!p) return { ok: false, error: 'No such player.' };
    if (this.coop) return { ok: false, error: 'Co-op has one team.' };
    if (!Number.isInteger(team) || team < 0 || team >= this.teamCount) return { ok: false, error: 'No such team.' };
    const owner = this.isOwner(from);
    if (!owner) {
      if (this.phase !== 'lobby') return { ok: false, error: 'Only the host moves players mid-game.' };
      if (from !== playerId || !this.config.freeTeams) return { ok: false, error: 'Only the host can move players.' };
    }
    p.team = team;
    return { ok: true };
  }

  shuffleTeams(from) {
    if (!this.isOwner(from) || this.phase !== 'lobby') return { ok: false, error: 'Not allowed.' };
    if (this.coop) return { ok: true };
    const n = this.teamCount;
    shuffle(this.players, this.rng).forEach((p, i) => { p.team = i % n; });
    return { ok: true };
  }

  addWords(from, words) {
    if (this.phase !== 'lobby') return { ok: false, error: 'Words can only be added in the lobby.' };
    const owner = this.isOwner(from);
    if (!owner && !(this.config.playerWords && this.player(from))) return { ok: false, error: 'Only the host can add words.' };
    const by = owner ? 'host' : from;
    const have = new Set(this.custom.map((c) => norm(c.text.split('|')[0])));
    let mine = this.custom.filter((c) => c.by === by).length;
    let added = 0;
    for (const raw of words) {
      const text = cleanCustomWord(raw);
      if (!text) continue;
      const key = norm(text.split('|')[0]);
      if (have.has(key)) continue;
      if (this.custom.length >= LIMITS.customMax) break;
      if (!owner && mine >= LIMITS.customPerPlayer) break;
      this.custom.push({ text, by });
      have.add(key); mine++; added++;
    }
    if (!added) return { ok: false, error: 'No new words were added.' };
    return { ok: true, added };
  }

  removeWord(from, index) {
    if (!this.isOwner(from) || this.phase !== 'lobby') return { ok: false, error: 'Not allowed.' };
    if (!Number.isInteger(index) || index < 0 || index >= this.custom.length) return { ok: false, error: 'No such word.' };
    this.custom.splice(index, 1);
    return { ok: true };
  }

  clearWords(from) {
    if (!this.isOwner(from) || this.phase !== 'lobby') return { ok: false, error: 'Not allowed.' };
    this.custom = [];
    return { ok: true };
  }

  startCheck() { return startCheck(this); }

  startGame(from) {
    if (!this.isOwner(from)) return { ok: false, error: 'Only the host can start.' };
    if (this.phase !== 'lobby') return { ok: false, error: 'Already started.' };
    const chk = startCheck(this);
    if (!chk.ok) return { ok: false, error: chk.reason };
    this._resetGame();
    this._beginTurn();
    return { ok: true };
  }

  _resetGame() {
    this.scores = Array(MAX_TEAMS).fill(0);
    this.teamPtr = Array(MAX_TEAMS).fill(0);
    for (const id of Object.keys(this.stats)) this.stats[id] = { drew: 0, guessed: 0 };
    this.turnNo = 0;
    this.roundSize = this.coop ? Math.max(1, this.players.length) : this.teamCount;
    this.totalTurns = totalTurnsFor(this.config, this.players.length);
    this.pool = buildPool(this.config, this.custom, this.rng);
    this.used = [];
    this.feed = [];
    this.summary = null;
    this.paused = false;
    this.turn = null;
    this._clearCanvas('0');
  }

  // ---- turn lifecycle ------------------------------------------------------
  _clearCanvas(key) { this.canvas = { key, items: [], open: false, ink: 0, pts: 0 }; }

  _drawWord() {
    if (!this.pool.length) {
      const cur = this.turn && this.turn.word;
      this.pool = shuffle(this.used.filter((w) => w !== cur), this.rng);
      this.used = cur ? [cur] : [];
      if (!this.pool.length) this.pool = buildPool(this.config, this.custom, this.rng);
      if (!this.pool.length) return 'apple';
    }
    const w = this.pool.pop();
    this.used.push(w);
    return w;
  }

  _beginTurn() {
    let guard = 0;
    this.feed = [];
    while (guard++ <= this.totalTurns + 1) {
      if (this.turnNo >= this.totalTurns) { this._finish(); return; }
      const t = this.coop ? 0 : this.turnNo % this.teamCount;
      const members = this._members(t);
      let drawer = null;
      if (members.length) {
        for (let i = 0; i < members.length; i++) {
          const idx = (this.teamPtr[t] + i) % members.length;
          if (members[idx].online) { drawer = members[idx]; this.teamPtr[t] = idx + 1; break; }
        }
      }
      if (!drawer) {
        this._say('system', '', t, `${this._teamName(t)} has nobody online, so their turn is skipped`);
        this.turnNo += 1;
        continue;
      }
      let twist = this.config.twist;
      if (twist === 'random') twist = RANDOM_TWIST_POOL[Math.floor(this.rng() * RANDOM_TWIST_POOL.length)];
      this.turnSerial += 1;
      this.turn = {
        team: t, drawerId: drawer.id, word: null, choices: null, wordNo: 0, endsAt: 0, wordStartAt: 0, twist,
        hint: '', revealed: [], skipsUsed: 0, results: [], stealEndsAt: 0, stealUsed: {}, choosingEndsAt: 0, points: {},
      };
      this.summary = null;
      this._clearCanvas(`${this.turnSerial}.0`);
      this.lastGuess = {}; this.lastGuessAt = {};
      this.paused = false;
      this.phase = 'ready';
      this._act({ type: 'ready', team: t, drawerId: drawer.id });
      return;
    }
    this._finish();
  }

  _finish() {
    this.phase = 'over';
    this.turn = null;
    this.paused = false;
    this._act({ type: 'over' });
  }

  startTurn(from) {
    if (this.phase !== 'ready') return { ok: false, error: 'Not ready.' };
    if (from !== this.turn.drawerId && !this.isOwner(from)) return { ok: false, error: 'Only the drawer can start.' };
    const now = this.now();
    if (this.config.wordChoice === 3 && !this.mode.multiWord) {
      const choices = [];
      for (let i = 0; i < 3; i++) choices.push(this._drawWord());
      this.turn.choices = choices;
      this.turn.choosingEndsAt = now + LIMITS.choosingMs;
      this.phase = 'choosing';
      this._act({ type: 'choosing' });
      return { ok: true };
    }
    this.turn.endsAt = now + this.config.seconds * 1000;
    this._startWord(this._drawWord());
    return { ok: true };
  }

  chooseWord(from, index) {
    if (this.phase !== 'choosing') return { ok: false, error: 'Not choosing.' };
    if (from !== this.turn.drawerId) return { ok: false, error: 'Only the drawer chooses.' };
    return this._choose(index);
  }

  _choose(index) {
    const ch = this.turn.choices;
    if (!ch || !Number.isInteger(index) || index < 0 || index >= ch.length) return { ok: false, error: 'Bad choice.' };
    const word = ch[index];
    // Unchosen words go back to the front of the deck, to be drawn later.
    for (let i = 0; i < ch.length; i++) if (i !== index) {
      this.pool.unshift(ch[i]);
      const u = this.used.lastIndexOf(ch[i]);
      if (u >= 0) this.used.splice(u, 1);
    }
    this.turn.choices = null;
    this.turn.endsAt = this.now() + this.config.seconds * 1000;
    this._startWord(word);
    return { ok: true };
  }

  _startWord(word) {
    const t = this.turn;
    t.word = word;
    t.choices = null;
    t.wordNo += 1;
    t.revealed = [];
    t.wordStartAt = this.now();
    t.hint = hintFor(word, this.config.hints, []);
    this._clearCanvas(`${this.turnSerial}.${t.wordNo}`);
    this.lastGuess = {}; this.lastGuessAt = {};
    this.phase = 'drawing';
    this._act({ type: 'word', wordNo: t.wordNo });
  }

  _score(team, delta) {
    this.scores[team] += delta;
    this.turn.points[team] = (this.turn.points[team] || 0) + delta;
  }

  _result(outcome, team = null, by = null) {
    this.turn.results.push({ word: displayOf(this.turn.word), outcome, team, by });
  }

  _correct(guesser, scoringTeam) {
    const t = this.turn;
    const d = this.player(t.drawerId);
    if (d && this.stats[d.id]) this.stats[d.id].drew += 1;
    if (guesser && this.stats[guesser.id]) this.stats[guesser.id].guessed += 1;
    if (this.config.mode === 'allplay') {
      this._score(scoringTeam, 1);
      this._score(t.team, 1);
    } else this._score(scoringTeam, 1);
    this._result('guessed', scoringTeam, guesser ? guesser.name : (d ? d.name : null));
    this._act({ type: 'correct', team: scoringTeam, by: guesser ? guesser.id : null });
    if (this.mode.multiWord) this._startWord(this._drawWord());
    else this._toSummary();
  }

  _toSummary() {
    const t = this.turn;
    const d = this.player(t.drawerId);
    this.summary = {
      team: t.team, drawerId: t.drawerId, drawerName: d ? d.name : '?', twist: t.twist,
      words: t.results.slice(), points: { ...t.points },
    };
    this.summaryEndsAt = this.now() + LIMITS.summaryMs;
    this.phase = 'summary';
    this._act({ type: 'summary' });
  }

  // ---- guessing --------------------------------------------------------------
  _canGuess(id) {
    const p = this.player(id);
    if (!p || !this.turn || this.paused) return false;
    const t = this.turn;
    if (this.phase === 'drawing') {
      if (id === t.drawerId) return false;
      if (this.config.mode === 'classic' || this.config.mode === 'speed') return p.team === t.team;
      return true;
    }
    if (this.phase === 'steal') return p.team !== t.team && !t.stealUsed[p.team];
    return false;
  }

  guess(from, text) {
    if (!this._canGuess(from)) return { ok: false, error: 'You cannot guess right now.' };
    const p = this.player(from);
    const now = this.now();
    if (now - (this.lastGuessAt[from] || 0) < LIMITS.guessGapMs) return { ok: false, error: 'Slow down a little.' };
    this.lastGuessAt[from] = now;
    const t = this.turn;
    const verdict = matchGuess(text, t.word);
    const tm = this._teamOf(p);
    if (this.phase === 'steal') t.stealUsed[tm] = true;
    if (verdict === 'correct') {
      this._say('correct', p.name, tm, null);
      this.lastGuess[from] = { text, verdict, at: now };
      if (this.phase === 'steal') {
        const last = t.results[t.results.length - 1];
        if (last) { last.outcome = 'stolen'; last.team = tm; last.by = p.name; }
        const d = this.player(t.drawerId);
        if (d && this.stats[d.id]) this.stats[d.id].drew += 1;
        if (this.stats[from]) this.stats[from].guessed += 1;
        this._score(tm, 1);
        this._act({ type: 'steal', team: tm, by: from });
        this._toSummary();
      } else this._correct(p, tm);
      return { ok: true, verdict };
    }
    if (verdict === 'close') {
      this._say('close', p.name, tm, null);
      this.lastGuess[from] = { text, verdict, at: now };
    } else {
      this._say('guess', p.name, tm, text);
      this.lastGuess[from] = { text, verdict, at: now };
    }
    this._act({ type: 'guess', by: from, verdict });
    if (this.phase === 'steal' && this._allStealUsed()) this._toSummary();
    return { ok: true, verdict };
  }

  _stealTeams() {
    const out = [];
    for (let k = 0; k < this.teamCount; k++) if (k !== this.turn.team && this._members(k).length) out.push(k);
    return out;
  }
  _allStealUsed() { return this._stealTeams().every((k) => this.turn.stealUsed[k]); }

  gotIt(from, team) {
    if (this.phase !== 'drawing') return { ok: false, error: 'Nothing to confirm.' };
    const t = this.turn;
    if (from !== t.drawerId && !this.isOwner(from)) return { ok: false, error: 'Only the drawer can do that.' };
    if (this.paused) return { ok: false, error: 'Paused.' };
    let scoring = t.team;
    if (this.config.mode === 'allplay') {
      if (!Number.isInteger(team) || team < 0 || team >= this.teamCount) return { ok: false, error: 'Pick which team got it.' };
      scoring = team;
    }
    const d = this.player(t.drawerId);
    this._say('correct', d ? d.name : 'Drawer', scoring, null);
    this._correct(null, scoring);
    return { ok: true };
  }

  skipsLeft() {
    if (!this.turn) return 0;
    return this.config.skips === 99 ? 99 : Math.max(0, this.config.skips - this.turn.skipsUsed);
  }

  skip(from) {
    if (this.phase !== 'drawing') return { ok: false, error: 'Cannot skip now.' };
    const t = this.turn;
    if (from !== t.drawerId) return { ok: false, error: 'Only the drawer can skip.' };
    if (this.paused) return { ok: false, error: 'Paused.' };
    if (this.skipsLeft() <= 0) return { ok: false, error: 'No skips left.' };
    t.skipsUsed += 1;
    this._result('skipped');
    if (this.mode.multiWord && this.config.skipPenalty) this._score(t.team, this.config.skipPenalty);
    this._act({ type: 'skip' });
    this._startWord(this._drawWord());
    return { ok: true };
  }

  award(from, team) {
    if (this.phase !== 'steal') return { ok: false, error: 'No steal in progress.' };
    const t = this.turn;
    if (from !== t.drawerId && !this.isOwner(from)) return { ok: false, error: 'Only the drawer can award.' };
    if (team !== null && (!Number.isInteger(team) || team < 0 || team >= this.teamCount || team === t.team)) return { ok: false, error: 'Bad team.' };
    if (team !== null) {
      const last = t.results[t.results.length - 1];
      if (last) { last.outcome = 'stolen'; last.team = team; last.by = null; }
      const d = this.player(t.drawerId);
      if (d && this.stats[d.id]) this.stats[d.id].drew += 1;
      this._score(team, 1);
    }
    this._toSummary();
    return { ok: true };
  }

  next(from) {
    if (this.phase !== 'summary') return { ok: false, error: 'Not now.' };
    if (from !== this.turn.drawerId && !this.isOwner(from)) return { ok: false, error: 'Only the drawer or host can continue.' };
    this._advance();
    return { ok: true };
  }

  _advance() {
    this.turnNo += 1;
    this.paused = false;
    if (this.turnNo >= this.totalTurns) this._finish();
    else this._beginTurn();
  }

  // ---- owner controls --------------------------------------------------------
  _deadlineKey() {
    return { choosing: 'choosingEndsAt', drawing: 'endsAt', steal: 'stealEndsAt' }[this.phase] || null;
  }
  _deadline() {
    if (this.phase === 'summary') return this.summaryEndsAt;
    const k = this._deadlineKey();
    return k && this.turn ? this.turn[k] : 0;
  }
  _setDeadline(v) {
    if (this.phase === 'summary') this.summaryEndsAt = v;
    else { const k = this._deadlineKey(); if (k) this.turn[k] = v; }
  }

  pause(from) {
    if (!this.isOwner(from)) return { ok: false, error: 'Only the host can pause.' };
    if (!['choosing', 'drawing', 'steal', 'summary'].includes(this.phase) || this.paused) return { ok: false, error: 'Cannot pause now.' };
    this.pausedLeft = Math.max(0, this._deadline() - this.now());
    this.paused = true;
    return { ok: true };
  }

  resume(from) {
    if (!this.isOwner(from)) return { ok: false, error: 'Only the host can resume.' };
    if (!this.paused) return { ok: false, error: 'Not paused.' };
    this.paused = false;
    this._setDeadline(this.now() + this.pausedLeft);
    if (this.phase === 'drawing' && this.turn) this.turn.wordStartAt += 0;
    return { ok: true };
  }

  _timeUp() {
    const t = this.turn;
    this._result('missed');
    this._act({ type: 'timeup' });
    if (this.config.mode === 'classic' && this.config.steal && this.teamCount > 1 && this._stealTeams().length) {
      t.stealEndsAt = this.now() + this.config.stealSeconds * 1000;
      t.stealUsed = {};
      this.phase = 'steal';
    } else this._toSummary();
  }

  endTurn(from) {
    if (!this.isOwner(from)) return { ok: false, error: 'Only the host can end the turn.' };
    if (this.phase === 'drawing') { this._result('missed'); this._toSummary(); return { ok: true }; }
    if (this.phase === 'steal' || this.phase === 'choosing') {
      if (this.phase === 'choosing') this._returnChoices();
      this._toSummary();
      return { ok: true };
    }
    return { ok: false, error: 'No turn to end.' };
  }

  _returnChoices() {
    const ch = this.turn && this.turn.choices;
    if (!ch) return;
    for (const w of ch) { this.pool.unshift(w); const u = this.used.lastIndexOf(w); if (u >= 0) this.used.splice(u, 1); }
    this.turn.choices = null;
  }

  skipDrawer(from) {
    if (!this.isOwner(from)) return { ok: false, error: 'Only the host can skip a drawer.' };
    if (this.phase === 'drawing' || this.phase === 'steal') return this.endTurn(from);
    if (this.phase === 'ready' || this.phase === 'choosing') {
      this._returnChoices();
      this._say('system', '', this.turn.team, 'The drawer was skipped');
      this._advance();
      return { ok: true };
    }
    return { ok: false, error: 'Not now.' };
  }

  dropPlayer(from, playerId) {
    if (!this.isOwner(from)) return { ok: false, error: 'Only the host can remove players.' };
    const p = this.player(playerId);
    if (!p) return { ok: false, error: 'No such player.' };
    if (p.online) return { ok: false, error: 'That player is still connected.' };
    this.players = this.players.filter((q) => q.id !== playerId);
    delete this.stats[playerId];
    return { ok: true };
  }

  endGame(from) {
    if (!this.isOwner(from)) return { ok: false, error: 'Only the host can end the game.' };
    if (this.phase === 'lobby' || this.phase === 'over') return { ok: false, error: 'No game running.' };
    this._finish();
    return { ok: true };
  }

  playAgain(from) {
    if (!this.isOwner(from)) return { ok: false, error: 'Only the host can restart.' };
    if (this.phase !== 'over') return { ok: false, error: 'The game is not over.' };
    this.players = this.players.filter((p) => p.online);
    const chk = startCheck(this);
    if (!chk.ok) return { ok: false, error: chk.reason };
    this._resetGame();
    this._beginTurn();
    return { ok: true };
  }

  backToLobby(from) {
    if (!this.isOwner(from)) return { ok: false, error: 'Only the host can do that.' };
    if (this.phase === 'lobby') return { ok: false, error: 'Already in the lobby.' };
    this.players = this.players.filter((p) => p.online);
    this.phase = 'lobby';
    this.turn = null; this.summary = null; this.paused = false; this.feed = [];
    this.scores = Array(MAX_TEAMS).fill(0);
    for (const id of Object.keys(this.stats)) this.stats[id] = { drew: 0, guessed: 0 };
    this._clearCanvas('0');
    this._rebalance();
    return { ok: true };
  }

  // ---- time ------------------------------------------------------------------
  _letterCount(word) { return [...displayOf(word)].filter((c) => /[a-z0-9]/.test(c)).length; }

  _updateHints(now) {
    const t = this.turn;
    if (this.config.hints !== 'letters' || !t || !t.word) return false;
    const cap = Math.floor(this._letterCount(t.word) / 3);
    let passed = 0;
    if (this.mode.multiWord) {
      const el = now - t.wordStartAt;
      passed = (el >= 15000 ? 1 : 0) + (el >= 25000 ? 1 : 0);
    } else {
      const total = this.config.seconds * 1000;
      const left = t.endsAt - now;
      const frac = 1 - left / total;
      passed = (frac >= 0.5 ? 1 : 0) + (frac >= 0.75 ? 1 : 0);
    }
    const target = Math.min(passed, cap);
    if (t.revealed.length >= target) return false;
    const d = displayOf(t.word);
    while (t.revealed.length < target) {
      const idxs = [];
      for (let i = 0; i < d.length; i++) if (/[a-z0-9]/.test(d[i]) && !t.revealed.includes(i)) idxs.push(i);
      if (!idxs.length) break;
      t.revealed.push(idxs[Math.floor(this.rng() * idxs.length)]);
    }
    t.hint = hintFor(t.word, 'letters', t.revealed);
    return true;
  }

  /** Advance timed transitions. Returns true when anything visible changed. */
  tick(now = this.now()) {
    if (this.paused || !this.turn) return false;
    if (this.phase === 'choosing' && now >= this.turn.choosingEndsAt) { this._choose(0); return true; }
    if (this.phase === 'drawing') {
      if (now >= this.turn.endsAt) { this._timeUp(); return true; }
      return this._updateHints(now);
    }
    if (this.phase === 'steal' && now >= this.turn.stealEndsAt) { this._toSummary(); return true; }
    if (this.phase === 'summary' && now >= this.summaryEndsAt) { this._advance(); return true; }
    return false;
  }

  // ---- drawing ---------------------------------------------------------------
  applyDraw(from, key, ops) {
    if (this.phase !== 'drawing' || !this.turn) return { ok: false, error: 'Not drawing.' };
    if (from !== this.turn.drawerId) return { ok: false, error: 'Only the drawer draws.' };
    if (key !== this.canvas.key) return { ok: false, error: 'Stale canvas.' };
    if (this.paused) return { ok: false, error: 'Paused.' };
    const cv = this.canvas, twist = this.turn.twist;
    const accepted = [];
    const clampX = (x) => Math.min(BOARD_W, Math.max(0, x));
    const clampY = (y) => Math.min(BOARD_H, Math.max(0, y));
    const lastItem = () => cv.items[cv.items.length - 1];
    const strokeSinceClear = () => {
      for (let i = cv.items.length - 1; i >= 0; i--) { if (cv.items[i].k) return false; return true; }
      return false;
    };
    for (const op of ops) {
      const kind = op[0];
      if (kind === 'b') {
        let [, c, w, x, y] = op;
        if (!(c >= 0 && c <= 8) || !(w >= 0 && w <= 2)) continue;
        cv.open = false;
        if (twist === 'mono' && c !== 8) c = 0;
        if (twist === 'oneline' && strokeSinceClear()) continue;
        if (twist === 'ink' && cv.ink >= INK_BUDGET) continue;
        if (cv.items.length >= LIMITS.itemsPerCanvas || cv.pts >= LIMITS.ptsPerCanvas) continue;
        x = clampX(x); y = clampY(y);
        cv.items.push({ c, w, pts: [x, y] });
        cv.open = true; cv.pts += 1;
        accepted.push(['b', c, w, x, y]);
      } else if (kind === 'p') {
        const it = lastItem();
        if (!cv.open || !it || it.k) continue;
        const pts = [];
        let exhausted = false;
        for (let i = 1; i + 1 < op.length; i += 2) {
          if (it.pts.length / 2 >= LIMITS.ptsPerStroke || cv.pts >= LIMITS.ptsPerCanvas) { exhausted = true; break; }
          const x = clampX(op[i]), y = clampY(op[i + 1]);
          if (twist === 'ink') {
            const px = it.pts[it.pts.length - 2], py = it.pts[it.pts.length - 1];
            const len = Math.hypot(x - px, y - py);
            if (cv.ink + len > INK_BUDGET) { exhausted = true; break; }
            cv.ink += len;
          }
          it.pts.push(x, y); cv.pts += 1;
          pts.push(x, y);
        }
        if (pts.length) accepted.push(['p', ...pts]);
        if (exhausted) { cv.open = false; accepted.push(['e']); }
      } else if (kind === 'e') {
        cv.open = false;
        accepted.push(['e']);
      } else if (kind === 'u') {
        const it = cv.items.pop();
        if (it && !it.k) cv.pts = Math.max(0, cv.pts - it.pts.length / 2);
        cv.open = false;
        accepted.push(['u']);
      } else if (kind === 'k') {
        const it = lastItem();
        cv.open = false;
        if (!it || !it.k) cv.items.push({ k: 1 });
        accepted.push(['k']);
      }
    }
    return { ok: true, ops: accepted };
  }

  /** Canvas items split so each JSON message stays small. */
  canvasChunks(maxChars = 30000) {
    const chunks = [];
    let cur = [], size = 0;
    for (const it of this.canvas.items) {
      const s = JSON.stringify(it).length + 1;
      if (cur.length && size + s > maxChars) { chunks.push(cur); cur = []; size = 0; }
      cur.push(it); size += s;
    }
    if (cur.length) chunks.push(cur);
    return chunks;
  }

  // ---- views -----------------------------------------------------------------
  lobbyInfo() {
    return {
      hostName: this.ownerName, playerCount: this.players.length, phase: this.phase,
      joinable: this.phase === 'lobby' ? this.players.length < MAX_PLAYERS : (this.config.lateJoin && this.players.length < MAX_PLAYERS),
    };
  }

  _remainingMs(now) {
    if (!this.turn && this.phase !== 'summary') return 0;
    if (!['choosing', 'drawing', 'steal', 'summary'].includes(this.phase)) return 0;
    if (this.paused) return this.pausedLeft;
    return Math.max(0, this._deadline() - now);
  }

  publicState(now = this.now()) {
    const themes = this.coop ? [COOP_THEME] : TEAM_THEMES.slice(0, this.teamCount);
    const teams = themes.map((th, i) => ({
      index: i, name: th.name, color: th.color, dim: th.dim, glyph: th.glyph, score: this.scores[i],
      members: this._members(i).map((p) => p.id),
    }));
    const t = this.turn;
    const d = t ? this.player(t.drawerId) : null;
    let turn = null;
    if (t) {
      turn = {
        team: t.team, drawerId: t.drawerId, drawerName: d ? d.name : '?', wordNo: t.wordNo, twist: t.twist,
        hint: t.hint, skipsLeft: this.skipsLeft(),
        stealTeams: this.phase === 'steal' ? this._stealTeams().filter((k) => !t.stealUsed[k]) : [],
        stealUsed: Object.keys(t.stealUsed).map(Number),
        guessedCount: t.results.filter((r) => r.outcome === 'guessed').length,
        wordsDone: t.results.length,
      };
    }
    return {
      phase: this.phase, ownerId: OWNER_ID, hostAs: this.hostAs, ownerName: this.ownerName,
      config: this.config, teams,
      players: this.players.map((p) => ({
        id: p.id, name: p.name, team: this._teamOf(p), online: p.online, isOwner: p.id === OWNER_ID,
        stats: this.stats[p.id] || { drew: 0, guessed: 0 },
      })),
      turnNo: this.turnNo, totalTurns: this.totalTurns,
      round: Math.min(Math.floor(this.turnNo / this.roundSize) + 1, Math.max(1, this.config.rounds)),
      turn, remainingMs: this._remainingMs(now), paused: this.paused,
      canvasKey: this.phase === 'lobby' ? null : this.canvas.key,
      feed: this.feed.slice(),
      summary: this.phase === 'summary' ? this.summary : null,
      customCount: this.custom.length,
      categoryCounts: countsByCategory(this.config.difficulty),
      startCheck: this.phase === 'lobby' ? startCheck(this) : null,
      lastAction: this.lastAction,
      coopScore: this.scores[0],
      maxPlayers: MAX_PLAYERS,
    };
  }

  _eligibleGuesser(id) {
    const p = this.player(id);
    if (!p || !this.turn || this.phase !== 'drawing' || id === this.turn.drawerId) return false;
    if (this.config.mode === 'classic' || this.config.mode === 'speed') return p.team === this.turn.team;
    return true;
  }

  privateStateFor(id) {
    if (id === null || id === undefined || !this.player(id)) {
      return { playerId: id || null, role: 'display', isOwner: id === OWNER_ID };
    }
    const p = this.player(id), t = this.turn;
    const out = {
      playerId: id, isOwner: id === OWNER_ID, team: this._teamOf(p), role: 'watcher',
      canGuess: false, canSkip: false, canGotIt: false, canStart: false,
      lastGuess: this.lastGuess[id] || null, twist: t ? t.twist : 'none', inkLeft: null,
    };
    if (!t) return out;
    if (id === t.drawerId && ['ready', 'choosing', 'drawing', 'steal', 'summary'].includes(this.phase)) {
      out.role = 'drawer';
      out.canStart = this.phase === 'ready';
      if (this.phase === 'choosing') out.choices = (t.choices || []).map(displayOf);
      if (this.phase === 'drawing' || this.phase === 'steal') out.word = displayOf(t.word);
      out.canSkip = this.phase === 'drawing' && !this.paused && this.skipsLeft() > 0;
      out.canGotIt = this.phase === 'drawing' && !this.paused;
    } else if (this.phase === 'steal' && p.team !== t.team) {
      out.role = 'stealer';
      out.canGuess = this._canGuess(id);
    } else if (this._eligibleGuesser(id)) {
      out.role = 'guesser';
      out.canGuess = this._canGuess(id);
    }
    if (t.twist === 'ink') out.inkLeft = Math.max(0, INK_BUDGET - this.canvas.ink);
    return out;
  }

  // ---- persistence -----------------------------------------------------------
  serialize() {
    const o = {};
    for (const k of SERIAL_KEYS) o[k] = this[k];
    return JSON.parse(JSON.stringify(o));
  }

  static restore(snap, opts) {
    const e = new GameEngine(opts);
    Object.assign(e, JSON.parse(JSON.stringify(snap)));
    return e;
  }

  /** After a host reload the host's connection id is 'host' again; clients get remapped on join. */
  markAllOfflineExceptOwner() {
    for (const p of this.players) if (p.id !== OWNER_ID) p.online = false;
  }
}
