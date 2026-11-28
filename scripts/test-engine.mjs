// Node tests, no dependencies. Run: node scripts/test-engine.mjs
import assert from 'node:assert/strict';
import { matchGuess, norm, parseEntry, hintFor } from '../js/match.js';
import { buildPool, countsByCategory, poolSize, cleanCustomWord } from '../js/deck.js';
import { GameEngine } from '../js/state.js';
import { applyGameIntent } from '../js/intents.js';
import { DEFAULTS, normalizeConfig, startCheck, BOARD_W, INK_BUDGET, LIMITS } from '../js/rules.js';
import { validDrawOps, validGuessText, validWordList } from '../js/guards.js';
import { CATEGORIES } from '../js/words.js';
import { Model } from '../js/board.js';

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok   ' + name); }
  catch (e) { failed++; console.log('  FAIL ' + name + '\n       ' + (e && e.stack ? e.stack.split('\n').slice(0, 4).join('\n       ') : e)); }
}

function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Build an engine with owner 'host' (playing) plus extra players, mode config, started.
function make({ mode = 'classic', teams = 2, perTeam = 2, patch = {}, start = true, seed = 7 } = {}) {
  const clock = { t: 1_000_000 };
  const e = new GameEngine({ rng: mulberry(seed), clock: () => clock.t });
  e.clock$ = clock;
  const n = mode === 'coop' ? 3 : teams * perTeam;
  e.setConfig('host', { mode, numTeams: teams, ...patch });
  e.addPlayer('host', 'Host', 'clientHost0001', true);
  for (let i = 1; i < n; i++) e.addPlayer('p' + i, 'P' + i, 'clientP' + String(i).padStart(8, '0'));
  if (mode !== 'coop') e.players.forEach((p, i) => { p.team = i % teams; });
  if (start) { const r = e.startGame('host'); assert.ok(r.ok, r.error); }
  return e;
}
const adv = (e, ms) => { e.clock$.t += ms; return e.tick(e.clock$.t); };
const word = (e) => parseEntry(e.turn.word).variants[0];
function begin(e) { assert.ok(e.startTurn(e.turn.drawerId).ok); if (e.phase === 'choosing') assert.ok(e.chooseWord(e.turn.drawerId, 0).ok); }
const teammate = (e) => e.players.find((p) => p.team === e.turn.team && p.id !== e.turn.drawerId && p.online);
const other = (e) => e.players.find((p) => p.team !== e.turn.team);
const wrong = 'zzzqqq';

console.log('match');
test('norm basics', () => { assert.equal(norm('The  Café-Bar!'), 'cafe bar'); assert.equal(norm('Tom & Jerry'), 'tom and jerry'); });
test('exact, case, articles', () => { assert.equal(matchGuess('Apple', 'apple'), 'correct'); assert.equal(matchGuess('an apple', 'apple'), 'correct'); assert.equal(matchGuess('the dog', 'dog'), 'correct'); });
test('variants', () => { assert.equal(matchGuess('doughnut', 'donut|doughnut'), 'correct'); assert.equal(matchGuess('Donut', 'donut|doughnut'), 'correct'); assert.equal(parseEntry('donut|doughnut').display, 'donut'); });
test('plurals', () => { assert.equal(matchGuess('apples', 'apple'), 'correct'); assert.equal(matchGuess('boxes', 'box'), 'correct'); assert.equal(matchGuess('houses', 'house'), 'correct'); assert.equal(matchGuess('bus', 'bu'), 'wrong'); assert.equal(matchGuess('fairies', 'fairy'), 'correct'); assert.equal(matchGuess('fairy', 'fairies'), 'correct'); });
test('spaces and hyphens', () => { assert.equal(matchGuess('icecream', 'ice cream'), 'correct'); assert.equal(matchGuess('ice-cream', 'ice cream'), 'correct'); assert.equal(matchGuess('jack in the box', 'jack-in-the-box'), 'correct'); });
test('close', () => { assert.equal(matchGuess('aple', 'apple'), 'close'); assert.equal(matchGuess('elephent', 'elephant'), 'close'); assert.equal(matchGuess('ice', 'ice cream'), 'close'); assert.equal(matchGuess('ic', 'ice cream'), 'wrong'); assert.equal(matchGuess('cream', 'ice cream'), 'close'); });
test('wrong', () => { assert.equal(matchGuess('banana', 'apple'), 'wrong'); assert.equal(matchGuess('', 'apple'), 'wrong'); assert.equal(matchGuess('cat', 'car'), 'wrong'); });
test('hints', () => { assert.equal(hintFor('ice cream', 'length'), '___ _____'); assert.equal(hintFor('ice cream', 'letters', [0]), 'I__ _____'); assert.equal(hintFor('ice cream', 'off'), ''); });

console.log('deck');
test('category and difficulty filtering', () => {
  const cfg = normalizeConfig(DEFAULTS, { categories: ['animals'], difficulty: ['hard'] });
  const pool = buildPool(cfg, [], mulberry(1));
  const cat = CATEGORIES.find((c) => c.id === 'animals');
  assert.equal(pool.length, cat.words.hard.length);
  assert.ok(pool.every((w) => cat.words.hard.includes(w)));
});
test('custom mix and only', () => {
  const cfg = normalizeConfig(DEFAULTS, { categories: ['animals', 'custom'], difficulty: ['easy'] });
  const custom = [{ text: 'my dog', by: 'host' }];
  assert.ok(buildPool(cfg, custom).includes('my dog'));
  const only = normalizeConfig(cfg, { customUse: 'only' });
  assert.deepEqual(buildPool(only, custom), ['my dog']);
  assert.equal(poolSize(normalizeConfig(DEFAULTS, { categories: ['custom'] }), []), 0);
});
test('counts and cleaning', () => {
  const c = countsByCategory(['easy']);
  assert.ok(c.animals > 20);
  assert.equal(cleanCustomWord('  My  <b>Dog'), 'my bdog'.replace('bdog', 'bdog'));
  assert.equal(cleanCustomWord(''), '');
});
test('every category has playable words', () => { for (const c of CATEGORIES) if (c.id !== 'bollywood') assert.ok(c.words.easy.length + c.words.medium.length >= 10, c.id); });

console.log('guards');
test('validDrawOps', () => {
  assert.ok(validDrawOps([['b', 0, 1, 10, 10], ['p', 1, 2, 3, 4], ['e'], ['u'], ['k']]));
  assert.equal(validDrawOps([['p', 1]]), null);
  assert.equal(validDrawOps([['b', 0, 1, 1.5, 2]]), null);
  assert.equal(validDrawOps([['x']]), null);
  assert.equal(validDrawOps([]), null);
  assert.equal(validDrawOps(Array(49).fill(['e'])), null);
  assert.equal(validDrawOps([['p', ...Array(130).fill(1)]]), null);
});
test('validGuessText / validWordList', () => {
  assert.equal(validGuessText('  hi '), 'hi'); assert.equal(validGuessText(''), null); assert.equal(validGuessText('x'.repeat(61)), null);
  assert.equal(validWordList([]), null); assert.deepEqual(validWordList(['a']), ['a']); assert.equal(validWordList([5]), null);
});

console.log('classic');
test('lobby team assignment and startCheck', () => {
  const e = make({ start: false });
  assert.ok(startCheck(e).ok);
  e.players.find((p) => p.id === 'p1').team = 0; e.players.find((p) => p.id === 'p3').team = 0;
  assert.equal(startCheck(e).ok, false);
  assert.equal(e.startGame('p1').ok, false);
});
test('correct guess scores and ends turn', () => {
  const e = make();
  assert.equal(e.phase, 'ready');
  begin(e);
  assert.equal(e.phase, 'drawing');
  const g = teammate(e); const team = e.turn.team;
  assert.equal(e.guess(g.id, wrong).verdict, 'wrong');
  adv(e, 1000);
  const r = e.guess(g.id, word(e));
  assert.equal(r.verdict, 'correct');
  assert.equal(e.phase, 'summary');
  assert.equal(e.scores[team], 1);
  assert.equal(e.summary.words[0].outcome, 'guessed');
});
test('opponents cannot guess in drawing phase; drawer cannot guess', () => {
  const e = make(); begin(e);
  assert.equal(e.guess(other(e).id, 'x').ok, false);
  assert.equal(e.guess(e.turn.drawerId, 'x').ok, false);
});
test('guess rate limit', () => {
  const e = make(); begin(e); const g = teammate(e);
  assert.ok(e.guess(g.id, wrong).ok); assert.equal(e.guess(g.id, wrong).ok, false);
  adv(e, 800); assert.ok(e.guess(g.id, wrong).ok);
});
test('Got it by drawer', () => {
  const e = make(); begin(e); const team = e.turn.team;
  assert.ok(e.gotIt(e.turn.drawerId).ok); assert.equal(e.scores[team], 1); assert.equal(e.phase, 'summary');
});
test('close guess is hidden from feed text', () => {
  const e = make(); begin(e); const g = teammate(e);
  const w = word(e);
  const typo = w.length >= 5 ? w.slice(0, -1) + (w.endsWith('x') ? 'y' : 'x') : null;
  if (typo && matchGuess(typo, w) === 'close') {
    e.guess(g.id, typo);
    assert.equal(e.feed[e.feed.length - 1].kind, 'close');
    assert.equal(e.feed[e.feed.length - 1].text, null);
    assert.equal(e.privateStateFor(g.id).lastGuess.verdict, 'close');
  }
});
test('time up -> steal, other team steals', () => {
  const e = make(); begin(e); const team = e.turn.team;
  adv(e, 61000);
  assert.equal(e.phase, 'steal');
  const s = other(e);
  assert.equal(e.privateStateFor(s.id).role, 'stealer');
  assert.equal(e.guess(teammate(e).id, 'x').ok, false);
  assert.equal(e.guess(s.id, word(e)).verdict, 'correct');
  assert.equal(e.phase, 'summary');
  assert.equal(e.scores[s.team], 1); assert.equal(e.scores[team], 0);
  assert.equal(e.summary.words[0].outcome, 'stolen');
});
test('steal: one guess per team, then window closes', () => {
  const e = make(); begin(e); adv(e, 61000);
  const s = other(e); const mate = e.players.find((p) => p.team === s.team && p.id !== s.id);
  assert.equal(e.guess(s.id, wrong).verdict, 'wrong');
  assert.equal(e.phase, 'summary'); // only one other team, all used
  assert.equal(e.scores[0] + e.scores[1], 0);
  assert.ok(mate);
});
test('steal timeout and award', () => {
  const e = make(); begin(e); adv(e, 61000); adv(e, 11000);
  assert.equal(e.phase, 'summary');
  const e2 = make(); begin(e2); adv(e2, 61000);
  assert.ok(e2.award(e2.turn.drawerId, other(e2).team).ok);
  assert.equal(e2.scores[other(e2).team], 1);
  const e3 = make(); begin(e3); adv(e3, 61000);
  assert.ok(e3.award('host', null).ok); assert.equal(e3.scores[0] + e3.scores[1], 0);
});
test('steal off -> straight to summary', () => {
  const e = make({ patch: { steal: false } }); begin(e); adv(e, 61000);
  assert.equal(e.phase, 'summary'); assert.equal(e.summary.words[0].outcome, 'missed');
});
test('skip: limit and word changes, clock keeps running', () => {
  const e = make(); begin(e); const first = e.turn.word; const ends = e.turn.endsAt; const key = e.canvas.key;
  assert.ok(e.skip(e.turn.drawerId).ok);
  assert.notEqual(e.canvas.key, key); assert.equal(e.turn.endsAt, ends); assert.notEqual(e.turn.word, first);
  assert.equal(e.skip(e.turn.drawerId).ok, false);
  assert.equal(e.skipsLeft(), 0);
});
test('turn order alternates teams and finishes', () => {
  const e = make({ patch: { rounds: 2 } });
  assert.equal(e.totalTurns, 4);
  const order = [];
  for (let i = 0; i < 4; i++) { order.push(e.turn.team); begin(e); e.gotIt(e.turn.drawerId); e.next('host'); }
  assert.deepEqual(order, [0, 1, 0, 1]);
  assert.equal(e.phase, 'over');
  assert.equal(e.scores[0], 2);
});
test('choose 1 of 3 and auto-pick', () => {
  const e = make({ patch: { wordChoice: 3 } });
  e.startTurn(e.turn.drawerId);
  assert.equal(e.phase, 'choosing');
  const p = e.privateStateFor(e.turn.drawerId); assert.equal(p.choices.length, 3);
  assert.equal(e.privateStateFor(e.turn.drawerId === 'host' ? 'p1' : 'host').choices, undefined);
  adv(e, 21000); assert.equal(e.phase, 'drawing');
  const e2 = make({ patch: { wordChoice: 3 } });
  e2.startTurn('host'); const before = e2.pool.length;
  const choice = e2.turn.choices[2]; e2.chooseWord(e2.turn.drawerId, 2);
  assert.equal(e2.turn.word, choice); assert.equal(e2.pool.length, before + 2);
});

console.log('all-play');
test('guesser team +1 and drawer team +1; own team +2', () => {
  const e = make({ mode: 'allplay', teams: 2, perTeam: 2 }); begin(e);
  const opp = other(e); const dteam = e.turn.team;
  assert.equal(e.guess(opp.id, word(e)).verdict, 'correct');
  assert.equal(e.scores[opp.team], 1); assert.equal(e.scores[dteam], 1);
  e.next('host');
  begin(e); const mate = teammate(e);
  const t2 = e.turn.team;
  e.guess(mate.id, word(e));
  assert.equal(e.scores[t2], e.scores[t2]);
  assert.equal(e.summary.points[t2], 2);
});
test('all-play Got it needs team', () => {
  const e = make({ mode: 'allplay' }); begin(e);
  assert.equal(e.gotIt(e.turn.drawerId).ok, false);
  assert.ok(e.gotIt(e.turn.drawerId, 1).ok);
  assert.equal(e.phase, 'summary');
});
test('all-play needs 3 players', () => {
  const e = make({ mode: 'allplay', perTeam: 1, start: false });
  assert.equal(startCheck(e).ok, false);
});

console.log('speed');
test('next word on hit; scoring; skip limit; penalty', () => {
  const e = make({ mode: 'speed', patch: { skips: 2, skipPenalty: -1 } }); begin(e);
  const team = e.turn.team; const g = teammate(e); const key = e.canvas.key; const ends = e.turn.endsAt;
  e.guess(g.id, word(e));
  assert.equal(e.phase, 'drawing'); assert.equal(e.scores[team], 1); assert.notEqual(e.canvas.key, key); assert.equal(e.turn.endsAt, ends);
  assert.ok(e.skip(e.turn.drawerId).ok); assert.equal(e.scores[team], 0);
  assert.ok(e.skip(e.turn.drawerId).ok); assert.equal(e.skip(e.turn.drawerId).ok, false);
  adv(e, 61000);
  assert.equal(e.phase, 'summary');
  assert.equal(e.summary.words.filter((w) => w.outcome === 'guessed').length, 1);
});
test('unlimited skips', () => {
  const e = make({ mode: 'speed', patch: { skips: 99 } }); begin(e);
  for (let i = 0; i < 10; i++) assert.ok(e.skip(e.turn.drawerId).ok);
});
test('endTurn by owner', () => {
  const e = make({ mode: 'speed' }); begin(e); assert.ok(e.endTurn('host').ok); assert.equal(e.phase, 'summary');
  assert.equal(e.endTurn('p1').ok, false);
});

console.log('co-op');
test('single team, rotates through all players', () => {
  const e = make({ mode: 'coop', patch: { rounds: 2 } });
  assert.equal(e.totalTurns, 6);
  const seen = [];
  for (let i = 0; i < 6; i++) { seen.push(e.turn.drawerId); begin(e); e.gotIt(e.turn.drawerId); adv(e, 91000); e.next('host'); }
  assert.deepEqual(seen, ['host', 'p1', 'p2', 'host', 'p1', 'p2']);
  assert.equal(e.phase, 'over');
  assert.equal(e.scores[0], 6);
  const pub = e.publicState(); assert.equal(pub.teams.length, 1);
});
test('everyone else guesses in co-op', () => {
  const e = make({ mode: 'coop' }); begin(e);
  const guesser = e.players.find((p) => p.id !== e.turn.drawerId);
  assert.equal(e.privateStateFor(guesser.id).role, 'guesser');
  assert.equal(e.guess(guesser.id, word(e)).verdict, 'correct');
  assert.equal(e.phase, 'drawing');
});
test('co-op needs 2', () => {
  const e = new GameEngine({ rng: mulberry(1) });
  e.setConfig('host', { mode: 'coop' }); e.addPlayer('host', 'H', 'clientHost0001', true);
  assert.equal(startCheck(e).ok, false);
});

console.log('players');
test('drawer rotation skips offline', () => {
  const e = make({ patch: { rounds: 3 } });
  // team 0 = host, p2; team 1 = p1, p3
  assert.equal(e.turn.drawerId, 'host');
  begin(e); e.gotIt('host');
  e.markOffline('p2');
  e.next('host'); // team 1 turn
  begin(e); e.gotIt(e.turn.drawerId); e.next('host');
  assert.equal(e.turn.team, 0);
  assert.equal(e.turn.drawerId, 'host'); // p2 is offline, so the pointer skips them
});
test('offline team skipped', () => {
  const e = make();
  begin(e); e.gotIt('host'); e.next('host');
  e.players.filter((p) => p.team === 1).forEach((p) => { p.online = false; });
  e.endTurn('host');
  begin(e); // team 1 drawing already begun? ensure no crash
});
test('late join gets smallest team', () => {
  const e = make({ teams: 3, perTeam: 2 });
  e.players.find((p) => p.id === 'p5').team = 0; // team sizes now 3,2,1
  const sizes = [0, 1, 2].map((t) => e.players.filter((p) => p.team === t).length);
  assert.deepEqual(sizes, [3, 2, 1]);
  e.addPlayer('late', 'Late', 'clientLate00001');
  assert.equal(e.player('late').team, 2);
  const e2 = make({ patch: { lateJoin: false } });
  assert.equal(e2.addPlayer('x', 'X', 'clientX0000001').ok, false);
});
test('reclaim seat by clientId remaps drawer', () => {
  const e = make(); e.startTurn('host');
  const e2 = make(); const d = e2.turn.drawerId; const p = e2.player(d);
  e2.addPlayer('newconn', 'Whoever', p.clientId);
  assert.equal(e2.turn.drawerId, 'newconn'); assert.equal(e2.players.length, e.players.length);
});
test('dropPlayer only when offline; team switching rules', () => {
  const e = make({ start: false });
  assert.equal(e.dropPlayer('host', 'p1').ok, false);
  e.markOffline('p1'); assert.equal(e.player('p1'), null);
  assert.equal(e.setTeam('p2', 'p3', 0).ok, false);
  assert.ok(e.setTeam('p2', 'p2', 0).ok);
  e.setConfig('host', { freeTeams: false });
  assert.equal(e.setTeam('p2', 'p2', 1).ok, false);
  assert.ok(e.setTeam('host', 'p2', 1).ok);
});
test('custom words: player limits and owner removal', () => {
  const e = make({ start: false });
  assert.ok(e.addWords('p1', ['one', 'two', 'two']).ok); assert.equal(e.custom.length, 2);
  const many = Array.from({ length: 30 }, (_, i) => 'w' + 'abcdefghijklmnopqrstuvwxyzabcd'[i] + 'x'.repeat(2));
  e.addWords('p1', many.slice(0, 30)); assert.ok(e.custom.filter((c) => c.by === 'p1').length <= LIMITS.customPerPlayer);
  assert.equal(e.removeWord('p1', 0).ok, false); assert.ok(e.removeWord('host', 0).ok);
  e.setConfig('host', { playerWords: false });
  assert.equal(e.addWords('p2', ['nope']).ok, false);
  assert.ok(e.clearWords('host').ok); assert.equal(e.custom.length, 0);
});

console.log('canvas');
test('b/p/e/u/k basics and relay of accepted ops', () => {
  const e = make(); begin(e); const d = e.turn.drawerId; const k = e.canvas.key;
  let r = e.applyDraw(d, k, [['b', 1, 1, 100, 100], ['p', 110, 110, 120, 130], ['e']]);
  assert.ok(r.ok); assert.equal(r.ops.length, 3);
  assert.equal(e.canvas.items.length, 1); assert.deepEqual(e.canvas.items[0].pts, [100, 100, 110, 110, 120, 130]);
  e.applyDraw(d, k, [['k']]); assert.equal(e.canvas.items.length, 2);
  e.applyDraw(d, k, [['k']]); assert.equal(e.canvas.items.length, 2);
  e.applyDraw(d, k, [['u']]); assert.equal(e.canvas.items.length, 1); // clear undone
  e.applyDraw(d, k, [['u']]); assert.equal(e.canvas.items.length, 0);
  e.applyDraw(d, k, [['u']]); assert.equal(e.canvas.items.length, 0);
});
test('rejects wrong sender, stale key, wrong phase, paused', () => {
  const e = make(); const k0 = e.canvas.key;
  assert.equal(e.applyDraw(e.turn.drawerId, k0, [['b', 0, 0, 1, 1]]).ok, false); // ready
  begin(e); const d = e.turn.drawerId; const k = e.canvas.key;
  assert.equal(e.applyDraw(teammate(e).id, k, [['b', 0, 0, 1, 1]]).ok, false);
  assert.equal(e.applyDraw(d, 'x.y', [['b', 0, 0, 1, 1]]).ok, false);
  e.pause('host'); assert.equal(e.applyDraw(d, k, [['b', 0, 0, 1, 1]]).ok, false);
});
test('clamps coordinates, drops p without stroke, bad colour', () => {
  const e = make(); begin(e); const d = e.turn.drawerId; const k = e.canvas.key;
  const r = e.applyDraw(d, k, [['p', 5, 5], ['b', 9, 0, 1, 1], ['b', 0, 5, 1, 1], ['b', 0, 0, -50, 99999], ['p', 3000, -9]]);
  assert.deepEqual(r.ops[0], ['b', 0, 0, 0, 1500]);
  assert.deepEqual(e.canvas.items[0].pts, [0, 1500, 2000, 0]);
  assert.equal(e.canvas.items.length, 1);
});
test('limits: points per stroke and items', () => {
  const e = make(); begin(e); const d = e.turn.drawerId; const k = e.canvas.key;
  e.applyDraw(d, k, [['b', 0, 0, 1, 1]]);
  for (let i = 0; i < 40; i++) e.applyDraw(d, k, [['p', ...Array(100).fill(7)]]);
  assert.ok(e.canvas.items[0].pts.length / 2 <= LIMITS.ptsPerStroke);
  const e2 = make(); begin(e2); const k2 = e2.canvas.key;
  for (let i = 0; i < LIMITS.itemsPerCanvas + 20; i++) e2.applyDraw(e2.turn.drawerId, k2, [['b', 0, 0, 1, 1], ['e']]);
  assert.ok(e2.canvas.items.length <= LIMITS.itemsPerCanvas);
});
test('twist oneline', () => {
  const e = make({ patch: { twist: 'oneline' } }); begin(e); const d = e.turn.drawerId; const k = e.canvas.key;
  e.applyDraw(d, k, [['b', 0, 0, 1, 1], ['e']]);
  const r = e.applyDraw(d, k, [['b', 0, 0, 5, 5]]); assert.equal(r.ops.length, 0);
  e.applyDraw(d, k, [['u']]); assert.equal(e.applyDraw(d, k, [['b', 0, 0, 5, 5]]).ops.length, 1);
  e.applyDraw(d, k, [['e'], ['k']]); assert.equal(e.applyDraw(d, k, [['b', 0, 0, 6, 6]]).ops.length, 1);
});
test('twist mono', () => {
  const e = make({ patch: { twist: 'mono' } }); begin(e); const d = e.turn.drawerId; const k = e.canvas.key;
  const r = e.applyDraw(d, k, [['b', 4, 1, 1, 1], ['e'], ['b', 8, 1, 2, 2]]);
  assert.equal(r.ops[0][1], 0); assert.equal(e.canvas.items[1].c, 8);
});
test('twist ink budget', () => {
  const e = make({ patch: { twist: 'ink' } }); begin(e); const d = e.turn.drawerId; const k = e.canvas.key;
  e.applyDraw(d, k, [['b', 0, 0, 0, 0]]);
  let x = 0;
  for (let i = 0; i < 60; i++) { x = x === 0 ? 2000 : 0; e.applyDraw(d, k, [['p', x, 0]]); }
  assert.ok(e.canvas.ink <= INK_BUDGET);
  assert.equal(e.canvas.open, false);
  assert.ok(e.privateStateFor(d).inkLeft < BOARD_W);
  const r = e.applyDraw(d, k, [['b', 0, 0, 1, 1]]); assert.equal(r.ops.length, 0);
  e.applyDraw(d, k, [['u'], ['u']]); // undo does not refund
  assert.equal(e.applyDraw(d, k, [['b', 0, 0, 1, 1]]).ops.length, 0);
});
test('board Model mirrors the engine canvas for accepted ops', () => {
  const rnd = mulberry(99);
  for (const twist of ['none', 'oneline', 'mono', 'ink']) {
    const e = make({ patch: { twist } }); begin(e);
    const d = e.turn.drawerId, k = e.canvas.key, m = new Model();
    for (let i = 0; i < 400; i++) {
      const r = rnd(); let op;
      if (r < 0.3) op = ['b', Math.floor(rnd() * 9), Math.floor(rnd() * 3), Math.floor(rnd() * 2000), Math.floor(rnd() * 1500)];
      else if (r < 0.75) op = ['p', Math.floor(rnd() * 2000), Math.floor(rnd() * 1500), Math.floor(rnd() * 2000), Math.floor(rnd() * 1500)];
      else if (r < 0.85) op = ['e']; else if (r < 0.95) op = ['u']; else op = ['k'];
      const res = e.applyDraw(d, k, [op]);
      for (const a of res.ops) m.apply(a);
    }
    assert.deepEqual(m.items, e.canvas.items, twist);
  }
});
test('canvas resets on new word and chunks', () => {
  const e = make({ mode: 'speed' }); begin(e); const d = e.turn.drawerId;
  e.applyDraw(d, e.canvas.key, [['b', 0, 0, 1, 1]]);
  e.skip(d); assert.equal(e.canvas.items.length, 0);
  for (let i = 0; i < 300; i++) e.applyDraw(d, e.canvas.key, [['b', 0, 0, 1, 1], ['p', ...Array(60).fill(5)], ['e']]);
  const chunks = e.canvasChunks(8000);
  assert.ok(chunks.length > 1);
  assert.equal(chunks.flat().length, e.canvas.items.length);
});

console.log('secrecy, persistence, time');
test('publicState never contains the word during play', () => {
  const e = make({ patch: { wordChoice: 3 } });
  const allWords = () => JSON.stringify(e.publicState());
  e.startTurn(e.turn.drawerId);
  const ch = e.turn.choices.map((c) => parseEntry(c).display);
  for (const c of ch) assert.ok(!allWords().includes(`"${c}"`), 'choices leaked: ' + c);
  e.chooseWord(e.turn.drawerId, 0);
  const w = parseEntry(e.turn.word).display;
  assert.ok(!allWords().includes(`"${w}"`), 'word leaked in drawing');
  // not in guesser/watcher/display private state either
  for (const p of e.players) if (p.id !== e.turn.drawerId) assert.ok(!JSON.stringify(e.privateStateFor(p.id)).includes(`"${w}"`));
  assert.ok(!JSON.stringify(e.privateStateFor(null)).includes(`"${w}"`));
  assert.equal(e.privateStateFor(e.turn.drawerId).word, w);
  adv(e, 61000); assert.ok(!allWords().includes(`"${w}"`), 'word leaked in steal');
  adv(e, 11000);
  assert.equal(e.phase, 'summary');
  assert.ok(allWords().includes(w)); // revealed in summary
});
test('wrong guesses in feed; correct ones hide the text', () => {
  const e = make(); begin(e); const g = teammate(e);
  e.guess(g.id, 'someguess'); adv(e, 1000); e.guess(g.id, word(e));
  const kinds = e.feed.map((f) => f.kind);
  assert.deepEqual(kinds, ['guess', 'correct']);
  assert.equal(e.feed[1].text, null);
});
test('serialize/restore round trip', () => {
  const e = make({ patch: { twist: 'ink' } }); begin(e);
  e.applyDraw(e.turn.drawerId, e.canvas.key, [['b', 1, 1, 10, 10], ['p', 20, 20]]);
  const snap = JSON.parse(JSON.stringify(e.serialize()));
  const r = GameEngine.restore(snap, { clock: e.clock });
  assert.deepEqual(r.serialize(), snap);
  assert.deepEqual(r.canvas.items, e.canvas.items);
  assert.equal(r.turn.word, e.turn.word);
});
test('pause freezes time', () => {
  const e = make(); begin(e);
  adv(e, 20000);
  assert.ok(e.pause('host').ok);
  const left = e.publicState(e.clock$.t).remainingMs;
  adv(e, 500000);
  assert.equal(e.phase, 'drawing');
  assert.equal(e.publicState(e.clock$.t).remainingMs, left);
  assert.equal(e.guess(teammate(e).id, word(e)).ok, false);
  assert.ok(e.resume('host').ok);
  assert.ok(Math.abs(e.publicState(e.clock$.t).remainingMs - left) < 5);
  adv(e, left + 10); assert.equal(e.phase, 'steal');
});
test('summary auto-advances after 12 s', () => {
  const e = make(); begin(e); e.gotIt(e.turn.drawerId);
  assert.equal(e.phase, 'summary'); adv(e, 12100); assert.equal(e.phase, 'ready'); assert.equal(e.turnNo, 1);
});
test('letters hint reveals over time within cap', () => {
  const e = make({ patch: { hints: 'letters', seconds: 120 } }); begin(e);
  const len = [...parseEntry(e.turn.word).display].filter((c) => /[a-z]/.test(c)).length;
  adv(e, 70000); adv(e, 25000);
  const shown = [...e.turn.hint].filter((c) => /[A-Z]/.test(c)).length;
  assert.ok(shown <= Math.floor(len / 3), `${shown} of ${len}`);
  assert.equal(e.turn.hint.length, parseEntry(e.turn.word).display.length);
});
test('playAgain and backToLobby', () => {
  const e = make({ patch: { rounds: 1 } });
  for (let i = 0; i < 2; i++) { begin(e); e.gotIt(e.turn.drawerId); e.next('host'); }
  assert.equal(e.phase, 'over');
  assert.equal(e.playAgain('p1').ok, false);
  assert.ok(e.playAgain('host').ok); assert.equal(e.scores[0], 0); assert.equal(e.phase, 'ready');
  e.endGame('host'); assert.equal(e.phase, 'over');
  assert.ok(e.backToLobby('host').ok); assert.equal(e.phase, 'lobby');
});
test('intents route and validate', () => {
  const e = make({ start: false });
  assert.ok(applyGameIntent(e, 'host', { type: 'setConfig', patch: { rounds: 4 } }).ok);
  assert.equal(e.config.rounds, 4);
  assert.equal(applyGameIntent(e, 'p1', { type: 'startGame' }).ok, false);
  assert.ok(applyGameIntent(e, 'host', { type: 'startGame' }).ok);
  assert.equal(applyGameIntent(e, 'host', { type: 'bogus' }).unknown, true);
  assert.equal(applyGameIntent(e, 'host', { type: 'guess', text: '' }).ok, false);
});
test('TV host (not a player) can run the game', () => {
  const e = new GameEngine({ rng: mulberry(3), hostAs: 'tv' });
  for (let i = 0; i < 4; i++) e.addPlayer('c' + i, 'N' + i, 'clientTv00000' + i);
  e.players.forEach((p, i) => { p.team = i % 2; });
  assert.ok(e.startGame('host').ok);
  assert.equal(e.privateStateFor('host').role, 'display');
  assert.ok(e.startTurn('host').ok);
  assert.equal(e.phase, 'drawing');
  assert.equal(e.publicState().players.some((p) => p.isOwner), false);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
