// ============================================================================
// ui.js — Rendering. Each draw builds fresh DOM from `app` and PATCHES it into
// the live tree (util.patch), so focused inputs, scroll and the persistent drawing
// board survive. Controller callbacks arrive through `I` (see main.js).
// ============================================================================
import { el, patch, inviteUrl } from './util.js';
import {
  MODES, TWISTS, SETTING_INFO, SETTING_KEYS, INK, INK_NAMES, ERASER, DIFFICULTIES, MAX_PLAYERS,
} from './rules.js';
import { CATEGORIES } from './words.js';
import { howToNode } from './howto.js';

const initial = (n) => (n || '?').trim().charAt(0).toUpperCase();
const teamOf = (pub, i) => pub.teams[i] || pub.teams[0];
const teamStyle = (t) => `--team:${t.color};--team-dim:${t.dim}`;
const nameOf = (pub, id) => { const p = pub.players.find((q) => q.id === id); return p ? p.name : 'Someone'; };
const isOwner = (app) => app.mode === 'host';
const isTv = (app) => app.mode === 'display' || (app.mode === 'host' && app.hostAs === 'tv');

// ---- clocks ---------------------------------------------------------------------
export function clockText(ms, kind) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  if (kind === 'count') return String(s);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function updateClocks(app) {
  const pub = app.pub;
  const nodes = document.querySelectorAll('[data-clock]');
  if (!nodes.length) return;
  const ms = pub ? (pub.paused ? pub.remainingMs : Math.max(0, app.localDeadline - performance.now())) : 0;
  for (const n of nodes) {
    const kind = n.getAttribute('data-clock');
    const txt = clockText(ms, kind);
    if (n.textContent !== txt) n.textContent = txt;
    n.classList.toggle('warn', ms < 10000 && kind === 'secs');
    n.classList.toggle('tick', ms < 5000 && kind === 'secs' && !(pub && pub.paused));
    n.classList.toggle('paused', !!(pub && pub.paused));
  }
}

const clockEl = (app, kind = 'secs', cls = '') => {
  const pub = app.pub;
  const ms = pub ? (pub.paused ? pub.remainingMs : Math.max(0, app.localDeadline - performance.now())) : 0;
  return el('span', { class: 'clock ' + cls, 'data-clock': kind, 'aria-hidden': 'true' }, clockText(ms, kind));
};

// ---- screen reader announcements -----------------------------------------------
export function describeAction(pub) {
  const a = pub && pub.lastAction;
  if (!a) return '';
  const tm = (i) => (pub.teams[i] ? pub.teams[i].name : '');
  const t = pub.turn;
  switch (a.type) {
    case 'ready': return t ? `${tm(t.team)}: ${t.drawerName} draws next.` : '';
    case 'choosing': return 'The drawer is choosing a word.';
    case 'word': return 'Drawing has started.';
    case 'correct': return `${tm(a.team)} got it!`;
    case 'steal': return `${tm(a.team)} stole the point!`;
    case 'skip': return 'Word skipped.';
    case 'timeup': return "Time's up.";
    case 'summary': return 'Turn finished.';
    case 'over': return 'Game over.';
    default: return '';
  }
}

// ---- render entry --------------------------------------------------------------
export function render(root, app, I, board) {
  const pub = app.pub;
  let main;
  const s = app.screen;
  if (s === 'home' || (s === 'game' && !pub)) main = homeScreen(app, I);
  else if (s === 'connecting') main = connectingScreen(app, I);
  else if (s === 'error') main = errorScreen(app, I);
  else main = gameScreen(app, I);
  const nodes = [main];
  if (app.ui.how) nodes.push(howSheet(app, I));
  else if (app.ui.menu && pub) nodes.push(menuSheet(app, I));
  if (app.toast) nodes.push(el('div', { class: 'toast', role: 'status' }, app.toast));
  patch(root, nodes);
  for (const slot of root.querySelectorAll('.board-slot')) if (board.el.parentNode !== slot) slot.appendChild(board.el);
  board.fit();
  updateClocks(app);
}

// ---- home / connecting / error ---------------------------------------------------
function homeScreen(app, I) {
  const name = el('input', {
    id: 'name-input', class: 'field', placeholder: 'Your name', maxlength: 16, value: app.form.name,
    autocomplete: 'off', 'aria-label': 'Your name', oninput: (e) => { app.form.name = e.target.value; },
  });
  const code = el('input', {
    id: 'code-input', class: 'field code', placeholder: '····', maxlength: 4, value: app.form.code,
    autocomplete: 'off', autocapitalize: 'characters', 'aria-label': 'Room code',
    oninput: (e) => { e.target.value = I.normalizeCode(e.target.value); app.form.code = e.target.value; },
  });
  const tv = el('input', {
    id: 'tv-check', type: 'checkbox', checked: app.form.tvHost,
    onchange: (e) => { app.form.tvHost = e.target.checked; I.redraw(); },
  });
  return el('main', { class: 'shell', 'data-k': 'home' },
    el('div', { class: 'hero' },
      el('div', { class: 'scribble', 'aria-hidden': 'true', html: '<svg viewBox="0 0 220 60" width="220" height="60"><path d="M6 44 C 30 6, 52 58, 80 30 S 124 8, 150 34 S 190 52, 214 14" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round"/></svg>' }),
      el('span', { class: 'eyebrow' }, 'A drawing game for teams'),
      el('h1', { class: 'display title' }, 'Draw ', el('i', {}, '&'), ' Guess'),
      el('p', { class: 'lede' }, 'Sketch the word. Your team shouts it out. One phone draws, every screen watches.'),
    ),
    el('div', { class: 'stack' },
      name,
      el('button', { class: 'btn primary', onclick: () => I.host() }, 'Host a game'),
      el('label', { class: 'check' }, tv, el('span', {}, 'This screen is the TV (host without playing)')),
      el('hr', { class: 'hair' }),
      el('div', { class: 'row' }, el('div', { class: 'grow' }, code), el('button', { class: 'btn', onclick: () => I.join('player') }, 'Join')),
      el('button', { class: 'btn ghost', onclick: () => I.join('display') }, 'Join as TV display'),
      app.error ? el('div', { class: 'err', role: 'alert' }, app.error) : null,
    ),
    el('div', { class: 'foot' }, el('button', { class: 'linkbtn', onclick: () => I.ui({ how: true }) }, 'How to play')),
  );
}

function connectingScreen(app, I) {
  return el('main', { class: 'shell', 'data-k': 'connecting' },
    el('span', { class: 'eyebrow' }, app.mode === 'host' ? 'Opening room' : 'Connecting'),
    el('h2', { class: 'display h2' }, app.mode === 'host' ? 'Sharpening the pencils…' : `Joining ${app.code}…`),
    el('p', { class: 'lede' }, 'This takes a few seconds. The first handshake needs the internet; after that your devices talk directly.'),
    el('button', { class: 'btn', onclick: () => I.leave() }, 'Cancel'));
}

function errorScreen(app, I) {
  return el('main', { class: 'shell', 'data-k': 'error' },
    el('span', { class: 'eyebrow' }, 'Something went wrong'),
    el('h2', { class: 'display h2' }, app.error || 'Connection lost'),
    el('div', { class: 'row' },
      app.canRetry ? el('button', { class: 'btn primary', onclick: () => I.retry() }, 'Try again') : null,
      el('button', { class: 'btn', onclick: () => I.leave() }, 'Back to start')));
}

// ---- game router -------------------------------------------------------------------
function gameScreen(app, I) {
  const pub = app.pub;
  const tv = isTv(app);
  switch (pub.phase) {
    case 'lobby': return tv ? lobbyTv(app, I) : lobbyPhone(app, I);
    case 'over': return overScreen(app, I, tv);
    default: return tv ? tvGame(app, I) : phoneGame(app, I);
  }
}

// ---- shared pieces ---------------------------------------------------------------------
function eyebrowText(app) {
  const pub = app.pub;
  const bits = [`ROOM ${app.code}`];
  if (pub.phase !== 'lobby') bits.push(`ROUND ${pub.round}/${pub.config.rounds}`);
  return bits.join(' · ');
}

function scoreStrip(pub, activeTeam) {
  return el('div', { class: 'scorestrip', role: 'list', 'aria-label': 'Scores' },
    pub.teams.map((t) => el('span', { class: 'pill' + (t.index === activeTeam ? ' on' : ''), role: 'listitem', style: teamStyle(t) },
      el('span', { class: 'glyph', 'aria-hidden': 'true' }, t.glyph), el('span', { class: 'pn' }, t.name), el('b', {}, String(t.score)))));
}

function topbar(app, I) {
  return el('div', { class: 'topbar' },
    el('span', { class: 'eyebrow' }, eyebrowText(app)),
    el('button', { class: 'iconbtn', 'aria-label': 'Menu', onclick: () => I.ui({ menu: true }) }, '⋯'));
}

function twistBanner(pub) {
  const tw = pub.turn && pub.turn.twist;
  if (!tw || tw === 'none') return null;
  return el('div', { class: 'twist' }, el('b', {}, TWISTS[tw].name), el('span', {}, TWISTS[tw].rule));
}

function feedList(pub, n = 5, cls = '') {
  const items = pub.feed.slice(-n);
  return el('ul', { class: 'feed ' + cls, 'aria-label': 'Guesses' }, items.map((f) => {
    const t = f.team != null && pub.teams[f.team] ? pub.teams[f.team] : null;
    const st = t ? teamStyle(t) : '';
    if (f.kind === 'system') return el('li', { class: 'sys', key: f.n }, f.name ? `${f.name}: ` : '', f.text);
    if (f.kind === 'correct') return el('li', { class: 'ok', style: st }, el('b', {}, f.name), ' got it!');
    if (f.kind === 'close') return el('li', { class: 'close', style: st }, el('b', {}, f.name), ' ', el('span', { class: 'mono' }, '•••• (close)'));
    return el('li', { style: st }, el('b', {}, f.name), ' ', f.text);
  }));
}

function hintEl(hint) {
  if (!hint) return null;
  return el('div', { class: 'hint', 'aria-label': 'Word hint' }, [...hint].map((ch) => {
    if (ch === ' ') return el('span', { class: 'gap' });
    if (ch === '_') return el('span', { class: 'blank' });
    return el('span', { class: 'let' }, ch);
  }));
}

function scoreboard(pub, big = false) {
  const activeTeam = pub.turn ? pub.turn.team : -1;
  return el('ul', { class: 'sboard' + (big ? ' big' : '') }, pub.teams.map((t) => el('li', { class: t.index === activeTeam ? 'on' : '', style: teamStyle(t) },
    el('span', { class: 'glyph' }, t.glyph), el('span', { class: 'grow' }, t.name), el('b', {}, String(t.score)))));
}

function pointsLine(pub, summary) {
  const parts = Object.keys(summary.points).filter((k) => summary.points[k] !== 0).map((k) => {
    const t = teamOf(pub, Number(k)); const d = summary.points[k];
    return el('span', { class: 'delta', style: teamStyle(t) }, `${t.name} ${d > 0 ? '+' : '−'}${Math.abs(d)}`);
  });
  return parts.length ? el('div', { class: 'deltas' }, parts) : el('div', { class: 'deltas none' }, 'No points this turn');
}

function outcomeText(pub, w) {
  if (w.outcome === 'guessed') return `✓ guessed${w.by ? ' by ' + w.by : ''}`;
  if (w.outcome === 'stolen') return `⇢ stolen by ${w.team != null ? teamOf(pub, w.team).name : 'a team'}`;
  if (w.outcome === 'skipped') return '↷ skipped';
  return '✕ missed';
}

function wordsList(pub, summary) {
  return el('ul', { class: 'reveal-list' }, summary.words.map((w) => el('li', { class: w.outcome },
    el('span', { class: 'rw' }, w.word), el('span', { class: 'ro' }, outcomeText(pub, w)))));
}

// ---- phone game views ---------------------------------------------------------------------
function phoneGame(app, I) {
  const { pub, priv } = app;
  const role = priv.role;
  const t = pub.turn;
  const frame = (kids, cls = '', reserved = 300) => el('main', { class: 'game ' + cls, 'data-k': `g:${pub.phase}:${role}`, style: `--reserved:${reserved}px` },
    topbar(app, I), scoreStrip(pub, t ? t.team : -1), kids);
  const th = t ? teamOf(pub, t.team) : pub.teams[0];

  if (pub.phase === 'ready') {
    return frame([
      el('section', { class: 'panel center', style: teamStyle(th) },
        el('span', { class: 'eyebrow' }, 'Next up'),
        el('h2', { class: 'display h2' }, el('span', { class: 'tname' }, th.name), ' · ', t.drawerName, ' draws'),
        twistBanner(pub),
        role === 'drawer' ? el('div', { class: 'stack' },
          el('button', { class: 'btn primary big', onclick: () => I.send({ type: 'startTurn' }) }, "I'm ready, show my word"),
          el('p', { class: 'lede small' }, 'Only you will see it. Hide your screen from the others.'))
          : el('p', { class: 'lede' }, `Waiting for ${t.drawerName}…`),
        isOwner(app) && role !== 'drawer' ? el('button', { class: 'btn ghost', onclick: () => I.send({ type: 'startTurn' }) }, 'Start for them') : null,
        ),
    ]);
  }

  if (pub.phase === 'choosing') {
    return frame([
      el('section', { class: 'panel center' },
        el('div', { class: 'row between' }, el('span', { class: 'eyebrow' }, 'Pick a word'), clockEl(app, 'secs', 'sm')),
        role === 'drawer'
          ? el('div', { class: 'stack' }, (priv.choices || []).map((c, i) => el('button', { class: 'btn big choice', onclick: () => I.send({ type: 'chooseWord', index: i }) }, c)))
          : el('p', { class: 'lede' }, `${t.drawerName} is choosing a word…`),
        twistBanner(pub)),
    ]);
  }

  if (pub.phase === 'summary') return frame(summaryBody(app, I), 'summary', 420);

  const slot = el('div', { class: 'board-slot', 'data-keep': '' });
  const drawing = pub.phase === 'drawing';

  if (role === 'drawer') {
    if (pub.phase === 'steal') {
      return frame([
        el('div', { class: 'wordbar' }, el('div', {}, el('span', { class: 'eyebrow' }, 'The word was'), el('div', { class: 'word' }, priv.word)), clockEl(app)),
        slot,
        el('section', { class: 'panel center' },
          el('span', { class: 'eyebrow' }, 'Time is up. Other teams may steal'),
          el('div', { class: 'chips' }, pub.teams.filter((x) => t.stealTeams.includes(x.index)).map((x) => el('button', { class: 'chip team', style: teamStyle(x), onclick: () => I.send({ type: 'award', team: x.index }) }, `Stolen by ${x.name}`)),
            el('button', { class: 'chip', onclick: () => I.send({ type: 'award', team: null }) }, 'No steal')),
          feedList(pub, 4)),
      ], 'drawer', 380);
    }
    return frame([
      el('div', { class: 'wordbar' }, el('div', {}, el('span', { class: 'eyebrow' }, 'Your word'), el('div', { class: 'word' }, priv.word)), clockEl(app)),
      twistBanner(pub),
      slot,
      toolbar(app, I),
      el('div', { class: 'actions' },
        pub.config.mode === 'allplay'
          ? el('div', { class: 'chips' }, el('span', { class: 'eyebrow' }, 'Got it:'), pub.teams.map((x) => el('button', { class: 'chip team', style: teamStyle(x), onclick: () => I.send({ type: 'gotIt', team: x.index }) }, x.name)))
          : el('button', { class: 'btn primary', disabled: !priv.canGotIt, onclick: () => I.send({ type: 'gotIt' }) }, 'Got it'),
        el('button', { class: 'btn', disabled: !priv.canSkip, onclick: () => I.send({ type: 'skip' }) }, t.skipsLeft >= 99 ? 'Skip' : `Skip (${t.skipsLeft} left)`)),
      feedList(pub, 3, 'compact'),
    ], 'drawer', 420);
  }

  const status = role === 'stealer'
    ? `Time is up. One guess for ${teamOf(pub, priv.team).name}`
    : pub.phase === 'steal' ? 'Time is up. Other teams are trying to steal…'
      : (role === 'guesser' ? `${t.drawerName} is drawing. Guess!` : `${th.name} is guessing. Stay quiet!`);
  const canType = priv.canGuess;
  const closeNote = app.ui.closeNote && drawing ? el('div', { class: 'closenote', role: 'status' }, `Close! "${app.ui.closeNote}" is near.`) : null;
  return frame([
    el('div', { class: 'wordbar' }, el('div', {}, el('span', { class: 'eyebrow' }, status), hintEl(t.hint)), clockEl(app)),
    twistBanner(pub),
    slot,
    (role === 'guesser' || role === 'stealer')
      ? el('div', { class: 'guessarea' }, closeNote, guessForm(app, I, canType, role === 'stealer' ? `One guess for ${teamOf(pub, priv.team).name}` : 'Type your guess'))
      : null,
    feedList(pub, 5),
  ], role, 380);
}

function guessForm(app, I, enabled, placeholder) {
  return el('form', { class: 'guessform', onsubmit: (e) => { e.preventDefault(); if (enabled) I.guess(); } },
    el('input', {
      id: 'guess-input', class: 'field', type: 'text', value: app.ui.guess, placeholder: enabled ? placeholder : 'Guess used',
      autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'send', maxlength: 60,
      disabled: !enabled, 'aria-label': 'Your guess', oninput: (e) => { app.ui.guess = e.target.value; },
    }),
    el('button', { class: 'btn primary', type: 'submit', disabled: !enabled }, 'Send'));
}

function toolbar(app, I) {
  const { pub, priv } = app;
  const tool = app.ui.tool;
  const mono = pub.turn && pub.turn.twist === 'mono';
  const swatches = mono ? null : el('div', { class: 'swatches', role: 'group', 'aria-label': 'Colour' }, INK.map((c, i) => el('button', {
    class: 'swatch', style: `background:${c}`, 'aria-label': INK_NAMES[i], 'aria-pressed': String(tool.c === i), onclick: () => I.setTool({ c: i }),
  })));
  const sizes = el('div', { class: 'sizes', role: 'group', 'aria-label': 'Brush size' }, [8, 15, 24].map((px, i) => el('button', {
    class: 'szbtn', 'aria-label': ['Thin', 'Medium', 'Thick'][i] + ' brush', 'aria-pressed': String(tool.w === i), onclick: () => I.setTool({ w: i }),
  }, el('i', { style: `width:${px}px;height:${px}px` }))));
  const confirming = Date.now() - app.ui.confirmClear < 3000;
  return el('div', { class: 'toolbar' },
    swatches, sizes,
    el('div', { class: 'tools' },
      el('button', { class: 'tbtn', 'aria-pressed': String(tool.c === ERASER), onclick: () => I.setTool({ c: tool.c === ERASER ? app.ui.prevC : ERASER }) }, 'Erase'),
      el('button', { class: 'tbtn', onclick: () => I.undo() }, 'Undo'),
      el('button', { class: 'tbtn' + (confirming ? ' warn' : ''), onclick: () => I.clear() }, confirming ? 'Sure?' : 'Clear')),
    priv.inkLeft != null ? null : null);
}

function summaryBody(app, I) {
  const { pub, priv } = app;
  const s = pub.summary;
  const th = teamOf(pub, s.team);
  const canNext = priv.role === 'drawer' || isOwner(app);
  return [
    el('div', { class: 'board-slot small', 'data-keep': '' }),
    el('section', { class: 'panel', style: teamStyle(th) },
      el('span', { class: 'eyebrow' }, `${th.name} · ${s.drawerName} drew`),
      wordsList(pub, s),
      pointsLine(pub, s),
      scoreboard(pub),
      el('div', { class: 'row between' },
        el('span', { class: 'lede small' }, 'Next turn in ', clockEl(app, 'count', 'inline'), 's'),
        canNext ? el('button', { class: 'btn primary', onclick: () => I.send({ type: 'next' }) }, 'Next') : null)),
  ];
}

// ---- TV views ---------------------------------------------------------------------------------
function tvMenuButton(app, I) { return el('button', { class: 'iconbtn tv-menu', 'aria-label': 'Menu', onclick: () => I.ui({ menu: true }) }, '⋯'); }

function tvGame(app, I) {
  const { pub } = app;
  const t = pub.turn;
  const th = teamOf(pub, t.team);
  const slot = el('div', { class: 'board-slot', 'data-keep': '' });
  let status, extra = null;
  if (pub.phase === 'ready') status = el('div', { class: 'tv-status' }, el('span', { class: 'tname', style: teamStyle(th) }, th.name), el('div', { class: 'big-name' }, `${t.drawerName} draws next`));
  else if (pub.phase === 'choosing') status = el('div', { class: 'tv-status' }, el('span', { class: 'tname', style: teamStyle(th) }, th.name), el('div', { class: 'big-name' }, `${t.drawerName} is choosing a word…`));
  else if (pub.phase === 'steal') status = el('div', { class: 'tv-status' }, el('span', { class: 'tname' }, 'Time is up'), el('div', { class: 'big-name' }, 'Other teams: steal it!'));
  else if (pub.phase === 'summary') status = el('div', { class: 'tv-status' }, el('span', { class: 'tname', style: teamStyle(th) }, th.name), el('div', { class: 'big-name' }, 'Turn complete'));
  else status = el('div', { class: 'tv-status', style: teamStyle(th) }, el('span', { class: 'tname' }, th.name), el('div', { class: 'big-name' }, `${t.drawerName} is drawing`));
  if (pub.phase === 'summary') {
    const s = pub.summary;
    extra = el('div', { class: 'reveal' }, wordsList(pub, s), pointsLine(pub, s));
  }
  const showClock = pub.phase !== 'ready';
  return el('main', { class: 'tv', 'data-k': 'tv', style: '' },
    el('div', { class: 'tv-main' }, slot, extra),
    el('aside', { class: 'tv-rail' },
      el('div', { class: 'row between' }, el('span', { class: 'eyebrow' }, eyebrowText(app)), tvMenuButton(app, I)),
      showClock ? clockEl(app, pub.phase === 'summary' ? 'count' : 'secs', 'tvclock') : null,
      status,
      pub.phase === 'drawing' ? hintEl(t.hint) : null,
      twistBanner(pub),
      scoreboard(pub, true),
      feedList(pub, 6, 'tvfeed')));
}

function lobbyTv(app, I) {
  const { pub } = app;
  const url = (location.host + location.pathname).replace(/\/$/, '');
  const cfg = pub.config;
  const cols = el('div', { class: 'tv-teams' }, pub.teams.map((t) => el('div', { class: 'tv-team', style: teamStyle(t) },
    el('div', { class: 'tv-team-h' }, el('span', { class: 'glyph' }, t.glyph), t.name),
    el('ul', {}, t.members.map((id) => el('li', { class: pub.players.find((p) => p.id === id).online ? '' : 'off' }, nameOf(pub, id)))))));
  return el('main', { class: 'tv-lobby', 'data-k': 'tvlobby' },
    el('div', { class: 'tv-lobby-top' },
      el('div', {},
        el('span', { class: 'eyebrow' }, 'Join on your phone'),
        el('div', { class: 'tv-url' }, url),
        el('div', { class: 'tv-enter' }, 'enter code'),
        el('div', { class: 'tv-code' }, app.code)),
      el('div', { class: 'tv-meta' },
        el('div', { class: 'display h2' }, MODES[cfg.mode].name),
        el('p', { class: 'lede' }, MODES[cfg.mode].blurb),
        cfg.twist !== 'none' ? el('div', { class: 'twist' }, el('b', {}, TWISTS[cfg.twist].name), el('span', {}, TWISTS[cfg.twist].rule)) : null,
        el('div', { class: 'eyebrow' }, `${pub.players.length} player${pub.players.length === 1 ? '' : 's'} · ${cfg.seconds}s · ${cfg.rounds} round${cfg.rounds > 1 ? 's' : ''}`),
        tvMenuButton(app, I))),
    cols,
    isOwner(app) ? el('div', { class: 'shell tvctl' }, lobbySections(app, I)) : el('p', { class: 'lede center' }, 'Waiting for the host to start…'));
}

// ---- lobby (phones, and the TV host's controls) --------------------------------------------------
function lobbyPhone(app, I) {
  const { pub } = app;
  return el('main', { class: 'shell', 'data-k': 'lobby' },
    el('div', { class: 'row between' }, el('span', { class: 'eyebrow' }, eyebrowText(app)), el('button', { class: 'iconbtn', 'aria-label': 'Menu', onclick: () => I.ui({ menu: true }) }, '⋯')),
    el('h2', { class: 'display h2' }, 'Gather the teams'),
    lobbySections(app, I));
}

function lobbySections(app, I) {
  const { pub } = app;
  const owner = isOwner(app);
  return el('div', { class: 'stack lobby' },
    el('div', { class: 'row' },
      el('span', { class: 'code-chip' }, el('span', { class: 'eyebrow' }, 'Room'), el('b', {}, app.code)),
      el('button', { class: 'btn sm', onclick: () => I.copy(inviteUrl(app.code), 'Invite link copied') }, 'Copy invite link'),
      el('button', { class: 'btn sm', onclick: () => I.copy(inviteUrl(app.code, true), 'TV link copied') }, 'TV link')),
    el('div', { class: 'eyebrow' }, `${pub.displays || 0} TV display${pub.displays === 1 ? '' : 's'} connected`),
    teamsPanel(app, I),
    settingsPanel(app, I),
    wordsPanel(app, I),
    el('div', { class: 'startbar' }, owner
      ? [
        el('button', { class: 'btn primary big', disabled: !pub.startCheck.ok, onclick: () => I.send({ type: 'startGame' }) }, 'Start game'),
        !pub.startCheck.ok ? el('div', { class: 'err' }, pub.startCheck.reason) : (pub.startCheck.warning ? el('div', { class: 'lede small' }, pub.startCheck.warning) : null),
      ]
      : el('p', { class: 'lede center' }, 'Waiting for the host…')));
}

function teamsPanel(app, I) {
  const { pub } = app;
  const owner = isOwner(app);
  const cfg = pub.config;
  const coop = cfg.mode === 'coop';
  const me = pub.players.find((p) => p.id === app.playerId);
  const picked = app.ui.pick;
  const chip = (p) => el('button', {
    class: 'pchip' + (p.online ? '' : ' off') + (picked === p.id ? ' sel' : '') + (p.id === app.playerId ? ' me' : ''),
    disabled: !owner,
    onclick: (e) => { e.stopPropagation(); I.ui({ pick: picked === p.id ? null : p.id }); },
  }, p.name + (p.id === app.playerId ? ' (you)' : ''));
  const hint = coop ? 'Everyone plays together against the clock.'
    : owner ? 'Tap a player, then a team to move them.' : (cfg.freeTeams ? 'Tap a team to join it.' : 'The host assigns teams.');
  const cards = pub.teams.map((t) => {
    const members = pub.players.filter((p) => p.team === t.index);
    const canMove = !coop && ((owner && picked) || (!owner && cfg.freeTeams && me));
    return el('div', {
      class: 'teamcard' + (canMove ? ' tap' : ''), style: teamStyle(t), role: 'group', 'aria-label': t.name,
      tabindex: canMove ? '0' : null,
      onclick: () => {
        if (coop) return;
        if (owner && picked) { I.send({ type: 'setTeam', playerId: picked, team: t.index }); I.ui({ pick: null }); }
        else if (!owner && cfg.freeTeams && me) I.send({ type: 'setTeam', playerId: me.id, team: t.index });
      },
    },
    el('div', { class: 'tc-h' }, el('span', { class: 'glyph' }, t.glyph), el('b', {}, t.name), el('span', { class: 'tag' }, String(members.length))),
    el('div', { class: 'tc-m' }, members.length ? members.map(chip) : el('span', { class: 'muted' }, 'Empty')));
  });
  return el('section', { class: 'panel' },
    el('div', { class: 'row between' }, el('span', { class: 'eyebrow' }, coop ? 'Players' : 'Teams'),
      owner && !coop ? el('button', { class: 'btn sm', onclick: () => I.send({ type: 'shuffleTeams' }) }, 'Shuffle teams') : null),
    el('p', { class: 'lede small' }, hint),
    el('div', { class: 'teams' }, cards),
    pub.players.length > pub.maxPlayers - 1 ? el('p', { class: 'lede small' }, `Room is full (${MAX_PLAYERS} players).`) : null);
}

function segRow(app, I, key) {
  const cfg = app.pub.config;
  const info = SETTING_INFO[key];
  const owner = isOwner(app);
  const seg = el('div', { class: 'seg', role: 'group', 'aria-label': info.label, 'data-ro': owner ? null : '' },
    info.options.map(([v, lab]) => el('button', { 'aria-pressed': String(cfg[key] === v), onclick: () => I.send({ type: 'setConfig', patch: { [key]: v } }) }, lab)));
  return el('div', { class: 'setting' }, el('div', { class: 'name' }, info.label), seg, el('div', { class: 'desc' }, info.describe(cfg[key])));
}

function settingsPanel(app, I) {
  const cfg = app.pub.config;
  const rows = [];
  for (const k of SETTING_KEYS) {
    if (k === 'customUse' || k === 'playerWords') continue;
    const info = SETTING_INFO[k];
    if (info.modes && !info.modes.includes(cfg.mode)) continue;
    rows.push(segRow(app, I, k));
  }
  return el('section', { class: 'panel' }, el('span', { class: 'eyebrow' }, 'Settings'), rows);
}

function wordsPanel(app, I) {
  const { pub } = app;
  const cfg = pub.config;
  const owner = isOwner(app);
  const counts = pub.categoryCounts;
  const toggle = (id) => {
    const has = cfg.categories.includes(id);
    I.send({ type: 'setConfig', patch: { categories: has ? cfg.categories.filter((c) => c !== id) : [...cfg.categories, id] } });
  };
  const chips = CATEGORIES.map((c) => el('button', {
    class: 'chip', 'aria-pressed': String(cfg.categories.includes(c.id) && cfg.customUse !== 'only'), disabled: !owner, onclick: () => toggle(c.id),
  }, `${c.name} `, el('span', { class: 'cnt' }, String(counts[c.id]))));
  chips.push(el('button', { class: 'chip', 'aria-pressed': String(cfg.categories.includes('custom') || cfg.customUse === 'only'), disabled: !owner, onclick: () => toggle('custom') },
    'Custom words ', el('span', { class: 'cnt' }, String(pub.customCount))));
  const diffs = DIFFICULTIES.map((d) => el('button', {
    class: 'chip', 'aria-pressed': String(cfg.difficulty.includes(d)), disabled: !owner,
    onclick: () => { const has = cfg.difficulty.includes(d); const next = has ? cfg.difficulty.filter((x) => x !== d) : [...cfg.difficulty, d]; if (next.length) I.send({ type: 'setConfig', patch: { difficulty: next } }); },
  }, d[0].toUpperCase() + d.slice(1)));
  const canAdd = owner || cfg.playerWords;
  const list = app.customList || [];
  return el('section', { class: 'panel' },
    el('div', { class: 'row between' }, el('span', { class: 'eyebrow' }, 'Words'),
      owner ? el('span', { class: 'row tight' },
        el('button', { class: 'btn sm ghost', onclick: () => I.send({ type: 'setConfig', patch: { categories: [...CATEGORIES.map((c) => c.id), 'custom'] } }) }, 'All'),
        el('button', { class: 'btn sm ghost', onclick: () => I.send({ type: 'setConfig', patch: { categories: [] } }) }, 'None')) : null),
    el('div', { class: 'chips' }, chips),
    el('div', { class: 'eyebrow mt' }, 'Difficulty'),
    el('div', { class: 'chips' }, diffs),
    segRow(app, I, 'customUse'),
    segRow(app, I, 'playerWords'),
    canAdd ? el('form', { class: 'stack', onsubmit: (e) => { e.preventDefault(); I.addWords(); } },
      el('textarea', {
        id: 'words-input', class: 'field area', rows: 3, placeholder: 'Add your own words, one per line', value: app.ui.words,
        autocapitalize: 'none', spellcheck: 'false', 'aria-label': 'Custom words', oninput: (e) => { app.ui.words = e.target.value; },
      }),
      el('div', { class: 'row between' },
        el('span', { class: 'lede small' }, `${pub.customCount} custom word${pub.customCount === 1 ? '' : 's'}`),
        el('button', { class: 'btn sm', type: 'submit' }, 'Add words'))) : null,
    owner && list.length ? el('div', {},
      el('ul', { class: 'wlist' }, list.map((w, i) => el('li', {}, el('span', { class: 'grow' }, w), el('button', { class: 'iconbtn', 'aria-label': `Remove ${w}`, onclick: () => I.send({ type: 'removeWord', index: i }) }, '✕')))),
      el('button', { class: 'btn sm ghost', onclick: () => I.send({ type: 'clearWords' }) }, 'Clear all')) : null);
}

// ---- final results ---------------------------------------------------------------------------------
function overScreen(app, I, tv) {
  const { pub } = app;
  const owner = isOwner(app);
  const coop = pub.config.mode === 'coop';
  const ranked = pub.teams.slice().sort((a, b) => b.score - a.score);
  const top = ranked[0];
  const winners = ranked.filter((t) => t.score === top.score);
  let banner;
  if (coop) {
    const r = app.coopRecord;
    banner = el('div', { class: 'winner-banner', style: teamStyle(top) },
      el('span', { class: 'eyebrow' }, 'Co-op result'),
      el('h1', { class: 'display winner' }, `You drew ${top.score} word${top.score === 1 ? '' : 's'}`),
      r ? el('p', { class: 'lede' }, r.isNew ? `New record! Previous best ${r.prev}.` : `Best so far: ${r.prev} (same settings).`) : null);
  } else if (winners.length > 1) {
    banner = el('div', { class: 'winner-banner' }, el('span', { class: 'eyebrow' }, 'Final result'),
      el('h1', { class: 'display winner' }, 'Tie: ', winners.map((w, i) => el('span', { class: 'tname', style: teamStyle(w) }, (i ? ' & ' : '') + w.name))));
  } else {
    banner = el('div', { class: 'winner-banner', style: teamStyle(top) }, el('span', { class: 'eyebrow' }, 'Final result'),
      el('h1', { class: 'display winner' }, el('span', { class: 'tname' }, top.name), ' wins'));
  }
  const best = (key) => {
    let m = null;
    for (const p of pub.players) if (p.stats[key] > 0 && (!m || p.stats[key] > m.stats[key])) m = p;
    return m;
  };
  const artist = best('drew'), eye = best('guessed');
  return el('main', { class: tv ? 'tv-over' : 'shell', 'data-k': 'over' },
    el('div', { class: 'row between' }, el('span', { class: 'eyebrow' }, eyebrowText(app)), tv ? tvMenuButton(app, I) : el('button', { class: 'iconbtn', 'aria-label': 'Menu', onclick: () => I.ui({ menu: true }) }, '⋯')),
    banner,
    coop ? null : el('ol', { class: 'ranking' }, ranked.map((t, i) => el('li', { style: teamStyle(t) },
      el('span', { class: 'rk' }, String(i + 1)), el('span', { class: 'glyph' }, t.glyph), el('span', { class: 'grow' }, t.name,
        el('span', { class: 'muted small' }, ' ' + t.members.map((id) => nameOf(pub, id)).join(', '))), el('b', {}, String(t.score))))),
    el('div', { class: 'awards' },
      artist ? el('div', { class: 'award' }, el('span', { class: 'eyebrow' }, 'Best artist'), el('b', {}, artist.name), el('span', { class: 'muted' }, `${artist.stats.drew} word${artist.stats.drew === 1 ? '' : 's'} drawn`)) : null,
      eye ? el('div', { class: 'award' }, el('span', { class: 'eyebrow' }, 'Sharpest eye'), el('b', {}, eye.name), el('span', { class: 'muted' }, `${eye.stats.guessed} correct guess${eye.stats.guessed === 1 ? '' : 'es'}`)) : null),
    el('div', { class: 'row center' },
      owner ? [el('button', { class: 'btn primary', onclick: () => I.send({ type: 'playAgain' }) }, 'Play again'), el('button', { class: 'btn', onclick: () => I.send({ type: 'backToLobby' }) }, 'Back to lobby')] : null,
      el('button', { class: 'btn ghost', onclick: () => I.leave() }, 'Leave')));
}

// ---- sheets ---------------------------------------------------------------------------------------
function sheet(title, onClose, ...kids) {
  return el('div', { class: 'scrim', 'data-k': 'sheet', onclick: (e) => { if (e.target.classList.contains('scrim')) onClose(); } },
    el('div', { class: 'sheet', role: 'dialog', 'aria-label': title },
      el('div', { class: 'row between' }, el('h2', { class: 'display h2' }, title), el('button', { class: 'iconbtn', 'aria-label': 'Close', onclick: onClose }, '✕')),
      kids));
}

function howSheet(app, I) {
  return sheet('How to play', () => I.ui({ how: false }), howToNode(app.pub ? app.pub.config : null));
}

function menuSheet(app, I) {
  const { pub } = app;
  const owner = isOwner(app);
  const close = () => I.ui({ menu: false });
  const act = (fn) => () => { I.ui({ menu: false }); fn(); };
  const inGame = pub.phase !== 'lobby' && pub.phase !== 'over';
  const items = [el('button', { onclick: () => I.ui({ menu: false, how: true }) }, 'How to play')];
  if (owner && inGame) {
    items.push(el('button', { onclick: act(() => I.send({ type: pub.paused ? 'resume' : 'pause' })) }, pub.paused ? 'Resume' : 'Pause'));
    items.push(el('button', { onclick: act(() => I.send({ type: 'endTurn' })) }, 'End turn'));
    items.push(el('button', { onclick: act(() => I.send({ type: 'skipDrawer' })) }, 'Skip drawer'));
    items.push(el('button', { onclick: act(() => { if (confirm('End the game now?')) I.send({ type: 'endGame' }); }) }, 'End game'));
  }
  if (owner && pub.phase !== 'lobby') items.push(el('button', { onclick: act(() => { if (confirm('Go back to the lobby? Scores will reset.')) I.send({ type: 'backToLobby' }); }) }, 'Back to lobby'));
  if (owner) for (const p of pub.players) if (!p.online && !p.isOwner) items.push(el('button', { onclick: act(() => I.send({ type: 'dropPlayer', playerId: p.id })) }, `Remove ${p.name} (offline)`));
  items.push(el('button', { onclick: act(() => { if (confirm(owner ? 'Leave? This closes the room for everyone.' : 'Leave the game?')) I.leave(); }) }, 'Leave'));
  return sheet('Menu', close, el('div', { class: 'menu' }, items));
}
