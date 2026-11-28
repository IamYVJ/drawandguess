// ============================================================================
// main.js — Controller. The host's tab owns a GameEngine; everyone else is a
// client that sends intents and renders the state it is sent. Roles:
//   host (plays)  | host (TV, not in the player list) | player | display
// ============================================================================
import {
  generateRoomCode, normalizeCode, copyText, loadName, saveName, loadCode, saveCode, clientId,
  saveSession, loadSession, clearSession, saveEngineSnapshot, loadEngineSnapshot, readRoomParam, readTvParam,
  loadCoopBest, saveCoopBest,
} from './util.js';
import { createHost, joinHost, describePeerError, isFatalPeerError } from './net.js';
import { GameEngine } from './state.js';
import { applyGameIntent } from './intents.js';
import { cleanName, OWNER_ID, MAX_DISPLAYS, ERASER, INK_BUDGET, BOARD_W, BOARD_H } from './rules.js';
import { validClientId, validDrawOps, validCanvasKey } from './guards.js';
import { Board } from './board.js';
import { render, updateClocks, describeAction } from './ui.js';
import { keepAwake } from './wakelock.js';

const app = {
  screen: 'home', mode: null, hostAs: 'player', code: '', playerId: null, pub: null, priv: null,
  form: { name: loadName(), code: readRoomParam() || loadCode(), tvHost: false },
  error: '', canRetry: false, toast: '', localDeadline: 0, coopRecord: null,
  ui: {
    how: false, menu: false, guess: '', words: '', pick: null, tool: { c: 0, w: 1 }, prevC: 0,
    closeNote: null, seenGuess: 0, confirmClear: 0, focusTv: readTvParam(), confirmEnd: false,
  },
};

let engine = null, net = null, root = null, toastTimer = null, joinTimer = null, tickTimer = null;
let reconnectTimer = null, snapTimer = null, lastSnap = 0, lastSync = 0, lastAnnounced = 0, hadState = false, retryCtx = null;
const displays = new Map(); // connId -> clientId (host only)
let drawPending = false, lastCanvasAsk = 0;

const board = new Board({
  onOps: (ops, key) => {
    if (app.mode === 'host') hostDraw(OWNER_ID, key, ops);
    else if (net) net.send({ type: 'draw', t: key, ops });
  },
});
board.onStrokeEnd = () => { if (drawPending) draw(); };

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------
function draw() {
  if (board.drawing) { drawPending = true; return; } // never rebuild under a live stroke
  drawPending = false;
  render(root, app, I, board);
  if (app.pub && app.pub.lastAction && app.pub.lastAction.seq !== lastAnnounced) {
    lastAnnounced = app.pub.lastAction.seq;
    const a = document.getElementById('announce');
    if (a) a.textContent = describeAction(app.pub);
  }
}

function notify(text, ms = 2400) {
  app.toast = text; draw();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { app.toast = ''; draw(); }, ms);
}

function clockLoop() {
  updateClocks(app);
  requestAnimationFrame(clockLoop);
}

function fail(msg, canRetry = false) {
  app.error = msg; app.canRetry = canRetry; app.screen = 'error';
  teardownNet(); keepAwake(false); draw();
}

function teardownNet() {
  clearTimeout(joinTimer); clearTimeout(reconnectTimer); clearInterval(tickTimer); tickTimer = null;
  if (net) { try { net.destroy(); } catch (_) { /* ignore */ } net = null; }
  displays.clear();
}

// ---------------------------------------------------------------------------
// Board <-> state glue
// ---------------------------------------------------------------------------
function cleanItems(items) {
  const out = [];
  if (!Array.isArray(items) || items.length > 2000) return out;
  for (const it of items) {
    if (it && it.k === 1) { out.push({ k: 1 }); continue; }
    if (!it || !Number.isInteger(it.c) || it.c < 0 || it.c > 8 || !Number.isInteger(it.w) || it.w < 0 || it.w > 2) continue;
    if (!Array.isArray(it.pts) || it.pts.length < 2 || it.pts.length > 6200 || it.pts.length % 2) continue;
    const pts = it.pts.map((n, i) => Math.min(i % 2 ? BOARD_H : BOARD_W, Math.max(0, Math.round(Number(n)) || 0)));
    out.push({ c: it.c, w: it.w, pts });
  }
  return out;
}

function syncBoard() {
  const { pub, priv } = app;
  const key = pub.canvasKey;
  if (key !== board.key) {
    if (!key) board.reset(null);
    else if (app.mode === 'host' && engine) board.load(engine.canvas.key, engine.canvas.items);
    else { board.reset(key); if (net) net.send({ type: 'canvasSync' }); }
  }
  const drawer = priv.role === 'drawer' && pub.phase === 'drawing' && !pub.paused;
  board.setMode({
    canDraw: drawer, hidden: drawer && priv.twist === 'blind', tool: app.ui.tool,
    twist: pub.turn ? pub.turn.twist : 'none',
  });
  if (drawer && priv.inkLeft != null && !board.drawing) board.setInkUsed(INK_BUDGET - priv.inkLeft);
}

function setView(pub, priv) {
  app.pub = pub; app.priv = priv;
  app.customList = app.mode === 'host' && engine ? engine.custom.map((c) => c.text) : null;
  app.localDeadline = performance.now() + (pub.remainingMs || 0);
  syncBoard();
  if (pub.phase !== 'drawing' || app.ui.noteKey !== pub.canvasKey) { app.ui.closeNote = null; }
  app.ui.noteKey = pub.canvasKey;
  const lg = priv.lastGuess;
  if (lg && lg.at !== app.ui.seenGuess) {
    app.ui.seenGuess = lg.at;
    if (lg.verdict === 'close') {
      app.ui.closeNote = lg.text;
      setTimeout(() => { app.ui.closeNote = null; draw(); }, 4000);
    } else app.ui.closeNote = null;
  }
  if (!['ready', 'choosing', 'drawing', 'steal', 'summary'].includes(pub.phase)) app.ui.confirmClear = 0;
  if (pub.phase === 'over' && pub.config.mode === 'coop' && pub.turnNo >= pub.totalTurns) {
    const k = `${pub.config.seconds}.${pub.config.rounds}`;
    if (!app.coopRecord || app.coopRecord.k !== k) {
      const prev = loadCoopBest(pub.config.seconds, pub.config.rounds);
      const isNew = pub.coopScore > prev;
      if (isNew) saveCoopBest(pub.config.seconds, pub.config.rounds, pub.coopScore);
      app.coopRecord = { k, prev, score: pub.coopScore, isNew };
    }
  } else if (pub.phase !== 'over') app.coopRecord = null;
  draw();
}

// ---------------------------------------------------------------------------
// HOST
// ---------------------------------------------------------------------------
function startHosting(resumeSnap, resumeCode, attempt = 0) {
  teardownNet();
  const asTv = resumeSnap ? resumeSnap.hostAs === 'tv' : app.form.tvHost;
  const name = cleanName(app.form.name) || (asTv ? 'TV' : 'Host');
  saveName(app.form.name ? name : '');
  const code = resumeCode || generateRoomCode();
  app.mode = 'host'; app.hostAs = asTv ? 'tv' : 'player'; app.code = code; app.screen = 'connecting'; app.error = '';
  if (resumeSnap) {
    engine = GameEngine.restore(resumeSnap);
    engine.markAllOfflineExceptOwner();
    const me = engine.player(OWNER_ID);
    if (me) me.online = true;
  } else {
    engine = new GameEngine({ hostAs: app.hostAs });
    engine.ownerName = name;
    if (!asTv) engine.addPlayer(OWNER_ID, name, clientId(), true);
  }
  app.playerId = asTv ? null : OWNER_ID;
  retryCtx = () => startHosting(resumeSnap, resumeCode);
  draw();

  net = createHost(code, {
    onOpen: () => {
      saveSession({ role: 'host', hostAs: app.hostAs, code, name });
      saveCode(code);
      app.screen = 'game';
      keepAwake(true);
      hostSync();
      clearInterval(tickTimer);
      tickTimer = setInterval(hostTick, 250);
    },
    onData: (connId, msg) => handleRemote(connId, msg),
    onDisconnect: (connId) => {
      if (displays.delete(connId)) { hostSync(); return; }
      if (engine && engine.seatOf(connId) >= 0) { engine.markOffline(connId); hostSync(); }
    },
    onError: (err) => {
      if (err && err.type === 'unavailable-id') {
        if (resumeCode && attempt < 8) { setTimeout(() => app.screen === 'connecting' && startHosting(resumeSnap, resumeCode, attempt + 1), 3000); return; }
        if (!resumeCode && attempt < 3) { startHosting(null, null, attempt + 1); return; }
      }
      if (isFatalPeerError(err) || app.screen === 'connecting') fail(describePeerError(err), true);
      else notify('Connection hiccup: ' + describePeerError(err), 4000);
    },
    onBrokerLost: () => notify('Lost the matchmaking server. New players cannot join right now.', 5000),
  });
}

function hostTick() {
  if (!engine) return;
  const now = Date.now();
  if (engine.tick(now)) hostSync();
  else if (now - lastSync > 5000 && (engine.phase === 'drawing' || engine.phase === 'steal')) hostSync();
}

function handleRemote(connId, msg) {
  if (!engine || !net) return;
  const t = msg.type;
  if (t === 'lobbyQuery') { net.sendTo(connId, { type: 'lobbyInfo', info: engine.lobbyInfo() }); return; }
  if (t === 'join') { handleJoin(connId, msg); return; }
  const seated = engine.seatOf(connId) >= 0;
  if (t === 'canvasSync') { if (seated || displays.has(connId)) sendCanvas(connId); return; }
  if (!seated) return;
  if (t === 'draw') {
    const key = validCanvasKey(msg.t), ops = validDrawOps(msg.ops);
    if (!key || !ops) return;
    hostDraw(connId, key, ops);
    return;
  }
  const res = applyGameIntent(engine, connId, msg);
  if (!res.ok && !res.unknown) net.sendTo(connId, { type: 'error', message: res.error || 'Not allowed.' });
  hostSync();
}

function handleJoin(connId, msg) {
  const cid = validClientId(msg.clientId);
  if (!cid || typeof msg.name !== 'string') { net.sendTo(connId, { type: 'rejected', message: 'Bad join request.' }); return; }
  if (msg.as === 'display') {
    for (const [other, c] of displays) if (c === cid && other !== connId) { displays.delete(other); net.dropConnection(other); }
    if (!displays.has(connId) && displays.size >= MAX_DISPLAYS) { net.sendTo(connId, { type: 'rejected', message: 'The room already has the maximum number of TV displays.' }); return; }
    displays.set(connId, cid);
    net.sendTo(connId, { type: 'welcome', role: 'display' });
    hostSync();
    sendCanvas(connId);
    return;
  }
  const prior = engine.players.find((p) => p.clientId === cid);
  if (prior && prior.id === OWNER_ID) { net.sendTo(connId, { type: 'rejected', message: 'That seat belongs to the host.' }); return; }
  if (prior && prior.id !== connId) net.dropConnection(prior.id);
  const res = engine.addPlayer(connId, msg.name, cid);
  if (!res.ok) { net.sendTo(connId, { type: 'rejected', message: res.error }); return; }
  net.sendTo(connId, { type: 'welcome', playerId: connId });
  hostSync();
  sendCanvas(connId);
}

function sendCanvas(connId) {
  if (!engine || !net || engine.phase === 'lobby') return;
  const key = engine.canvas.key;
  net.sendTo(connId, { type: 'canvasReset', t: key });
  for (const items of engine.canvasChunks(30000)) net.sendTo(connId, { type: 'canvasChunk', t: key, items });
}

function hostDraw(from, key, ops) {
  if (!engine) return;
  const res = engine.applyDraw(from, key, ops);
  if (!res.ok || !res.ops.length) return;
  const msg = { type: 'draw', t: key, ops: res.ops };
  if (net) {
    for (const p of engine.players) if (p.id !== OWNER_ID && p.id !== from) net.sendTo(p.id, msg);
    for (const connId of displays.keys()) net.sendTo(connId, msg);
  }
  if (from !== OWNER_ID) board.applyRemote(res.ops);
  scheduleSnapshot();
}

function hostSync() {
  if (!engine) return;
  lastSync = Date.now();
  const pub = engine.publicState(lastSync);
  pub.displays = displays.size;
  if (net) {
    for (const p of engine.players) {
      if (p.id === OWNER_ID) continue;
      net.sendTo(p.id, { type: 'state', pub, priv: engine.privateStateFor(p.id) });
    }
    for (const connId of displays.keys()) net.sendTo(connId, { type: 'state', pub, priv: { role: 'display' } });
  }
  setView(pub, engine.privateStateFor(app.hostAs === 'player' ? OWNER_ID : null));
  scheduleSnapshot();
}

function scheduleSnapshot() {
  const now = Date.now();
  if (now - lastSnap >= 2000) { saveSnap(); return; }
  if (!snapTimer) snapTimer = setTimeout(saveSnap, 2000 - (now - lastSnap));
}
function saveSnap() {
  clearTimeout(snapTimer); snapTimer = null;
  lastSnap = Date.now();
  if (app.mode === 'host' && engine) saveEngineSnapshot(engine.serialize());
}

// ---------------------------------------------------------------------------
// CLIENT (player or display)
// ---------------------------------------------------------------------------
function startJoining(code, as = 'player', isReconnect = false) {
  teardownNet();
  const name = cleanName(app.form.name) || (as === 'display' ? 'TV' : 'Player');
  if (as === 'player') saveName(name);
  app.mode = as === 'display' ? 'display' : 'client'; app.code = code; app.error = '';
  if (!isReconnect) { app.screen = 'connecting'; hadState = false; }
  retryCtx = () => startJoining(code, as);
  draw();
  joinTimer = setTimeout(() => {
    if (hadState) return;
    fail("Couldn't reach that game. Check the code, and that the host is still on the page.", true);
  }, 12000);

  net = joinHost(code, {
    onOpen: () => { if (net) net.send({ type: 'join', name, clientId: clientId(), as }); },
    onData: (msg) => handleHostMessage(msg, code, name, as),
    onRetry: () => { app.toast = 'Reconnecting…'; draw(); },
    onClose: () => {
      if (!hadState) { fail('The host closed the connection.', true); return; }
      fail('Lost connection to the host.', true);
    },
    onError: (err) => { if (!hadState && isFatalPeerError(err)) fail(describePeerError(err), true); else if (!hadState && err && err.type === 'peer-unavailable') fail(describePeerError(err), true); },
  });
}

function handleHostMessage(msg, code, name, as) {
  switch (msg.type) {
    case 'welcome':
      if (msg.playerId) app.playerId = msg.playerId;
      return;
    case 'state': {
      const pub = msg.pub, priv = msg.priv;
      if (!pub || typeof pub !== 'object' || typeof pub.phase !== 'string' || !Array.isArray(pub.teams) || !Array.isArray(pub.players) || !priv || typeof priv !== 'object') return;
      clearTimeout(joinTimer); hadState = true;
      if (priv.playerId) app.playerId = priv.playerId;
      if (app.toast === 'Reconnecting…') app.toast = '';
      if (app.screen !== 'game') { app.screen = 'game'; saveSession({ role: as === 'display' ? 'display' : 'client', code, name }); saveCode(code); keepAwake(true); }
      setView(pub, priv);
      return;
    }
    case 'draw': {
      const ops = validDrawOps(msg.ops);
      if (!ops) return;
      if (msg.t === board.key) board.applyRemote(ops);
      else if (validCanvasKey(msg.t) && Date.now() - lastCanvasAsk > 1500 && net) { lastCanvasAsk = Date.now(); net.send({ type: 'canvasSync' }); }
      return;
    }
    case 'canvasReset': {
      const k = validCanvasKey(msg.t);
      if (k) board.reset(k);
      return;
    }
    case 'canvasChunk':
      if (msg.t === board.key) board.appendItems(cleanItems(msg.items));
      return;
    case 'rejected': clearSession(); fail(msg.message || 'The host refused the join.'); return;
    case 'refused': fail('This room is full.'); return;
    case 'error': notify(msg.message || 'Not allowed.'); return;
    default:
  }
}

// ---------------------------------------------------------------------------
// Intents used by the UI
// ---------------------------------------------------------------------------
function send(msg) {
  if (app.mode === 'host' && engine) {
    const res = applyGameIntent(engine, OWNER_ID, msg);
    if (!res.ok) notify(res.error || 'Not allowed.');
    hostSync();
  } else if (net) net.send(msg);
}

function resetLocal() {
  Object.assign(app.ui, { how: false, menu: false, guess: '', pick: null, closeNote: null, seenGuess: 0, confirmClear: 0, confirmEnd: false });
  app.coopRecord = null;
  board.reset(null);
  board.setMode({});
}

const I = {
  normalizeCode,
  ui(patch) { Object.assign(app.ui, patch); draw(); },
  redraw: draw,
  host() {
    const tv = app.form.tvHost;
    app.form.name = app.form.name.trim();
    if (!tv && !app.form.name) { app.error = 'Enter your name first.'; draw(); return; }
    startHosting();
  },
  join(as = 'player') {
    const code = normalizeCode(app.form.code);
    if (as === 'player' && !app.form.name.trim()) { app.error = 'Enter your name first.'; draw(); return; }
    if (code.length !== 4) { app.error = 'Room codes are 4 characters.'; draw(); return; }
    app.form.code = code; startJoining(code, as);
  },
  retry() { if (retryCtx) retryCtx(); },
  leave() {
    teardownNet(); clearSession(); engine = null; keepAwake(false);
    Object.assign(app, { screen: 'home', mode: null, hostAs: 'player', pub: null, priv: null, playerId: null, error: '', toast: '' });
    hadState = false; resetLocal(); draw();
  },
  send,
  copy(text, label) { copyText(text).then((ok) => notify(ok ? (label || 'Copied') : text, 1600)); },
  setTool(patch) {
    const t = app.ui.tool;
    if (patch.c !== undefined) {
      if (patch.c === ERASER) { if (t.c !== ERASER) app.ui.prevC = t.c; t.c = ERASER; }
      else { t.c = patch.c; app.ui.prevC = patch.c; }
    }
    if (patch.w !== undefined) t.w = patch.w;
    board.setTool(t);
    draw();
  },
  undo() { board.undo(); },
  clear() {
    const now = Date.now();
    if (now - app.ui.confirmClear < 3000) { app.ui.confirmClear = 0; board.clear(); draw(); return; }
    app.ui.confirmClear = now; draw();
    setTimeout(() => { if (app.ui.confirmClear && Date.now() - app.ui.confirmClear >= 2900) { app.ui.confirmClear = 0; draw(); } }, 3000);
  },
  guess() {
    const text = app.ui.guess.trim();
    if (!text) return;
    app.ui.guess = '';
    const gi = document.getElementById('guess-input');
    if (gi) gi.value = '';
    send({ type: 'guess', text });
    draw();
  },
  addWords() {
    const words = app.ui.words.split(/[\n,;]+/).map((w) => w.trim()).filter(Boolean).slice(0, 30);
    if (!words.length) return;
    app.ui.words = '';
    const wi = document.getElementById('words-input');
    if (wi) wi.value = '';
    send({ type: 'addWords', words });
    draw();
  },
  notify,
};

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
function boot() {
  root = document.getElementById('app');
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
  requestAnimationFrame(clockLoop);
  const s = loadSession();
  if (s && s.role === 'host') {
    const snap = loadEngineSnapshot();
    if (snap) { app.form.name = s.name || app.form.name; startHosting(snap, s.code); return; }
  } else if (s && (s.role === 'client' || s.role === 'display')) {
    app.form.name = s.name || app.form.name;
    startJoining(s.code, s.role === 'display' ? 'display' : 'player');
    return;
  }
  draw();
}

window.addEventListener('pagehide', saveSnap);
window.addEventListener('beforeunload', saveSnap);
window.addEventListener('resize', () => board.fit());
boot();
