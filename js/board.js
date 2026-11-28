// ============================================================================
// board.js — The drawing surface. One persistent Board lives for the whole page;
// screens just re-parent board.el. Drawer input -> ops -> onOps (network);
// remote ops -> applyRemote. All sides keep the same item list:
//   items: [ {c, w, pts:[x,y,x,y,...]} | {k:1} ]   (k = clear marker)
//   ops:   ['b',c,w,x,y] begin stroke, ['p',x,y,...] more points, ['e'] end,
//          ['u'] undo last item, ['k'] clear.
// `Model` is DOM-free so the op semantics can be tested in Node.
// ============================================================================
import { BOARD_W, BOARD_H, INK, PAPER, ERASER, SIZES, INK_BUDGET, LIMITS } from './rules.js';

// --- Pure model --------------------------------------------------------------
export class Model {
  constructor() { this.items = []; this.open = false; }
  reset(items = []) { this.items = items; this.open = false; }

  /** Apply one op. Returns a descriptor for the painter, or null if it was a no-op. */
  apply(op) {
    const kind = op[0];
    if (kind === 'b') {
      const closed = this.open ? this.items[this.items.length - 1] : null;
      const item = { c: op[1], w: op[2], pts: [op[3], op[4]] };
      this.items.push(item);
      this.open = true;
      return { kind, item, closed };
    }
    if (kind === 'p') {
      const item = this.items[this.items.length - 1];
      if (!this.open || !item || item.k) return null;
      const from = item.pts.length / 2;
      for (let i = 1; i < op.length; i++) item.pts.push(op[i]);
      return { kind, item, from, to: item.pts.length / 2 };
    }
    if (kind === 'e') {
      if (!this.open) return null;
      this.open = false;
      return { kind, item: this.items[this.items.length - 1] };
    }
    if (kind === 'u') {
      this.items.pop();
      this.open = false;
      return { kind };
    }
    if (kind === 'k') {
      const last = this.items[this.items.length - 1];
      this.open = false;
      if (!last || !last.k) this.items.push({ k: 1 });
      return { kind };
    }
    return null;
  }

  strokeSinceClear() {
    const last = this.items[this.items.length - 1];
    return !!last && !last.k;
  }
}

// --- Painting ------------------------------------------------------------------
function style(ctx, it) {
  const eraser = it.c === ERASER;
  ctx.strokeStyle = eraser ? PAPER : (INK[it.c] || INK[0]);
  ctx.fillStyle = ctx.strokeStyle;
  ctx.lineWidth = SIZES[it.w] * (eraser ? 2 : 1);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
}
const mid = (a, b, c, d) => [(a + c) / 2, (b + d) / 2];

function dot(ctx, it) {
  style(ctx, it);
  ctx.beginPath();
  ctx.arc(it.pts[0], it.pts[1], ctx.lineWidth / 2, 0, Math.PI * 2);
  ctx.fill();
}

function paintFull(ctx, it) {
  const p = it.pts, n = p.length / 2;
  if (n < 1) return;
  if (n === 1) { dot(ctx, it); return; }
  style(ctx, it);
  ctx.beginPath();
  ctx.moveTo(p[0], p[1]);
  for (let i = 1; i <= n - 2; i++) {
    const [mx, my] = mid(p[2 * i], p[2 * i + 1], p[2 * i + 2], p[2 * i + 3]);
    ctx.quadraticCurveTo(p[2 * i], p[2 * i + 1], mx, my);
  }
  ctx.lineTo(p[2 * n - 2], p[2 * n - 1]);
  ctx.stroke();
}

// Incremental: paint the segment ending at point index i (i >= 1).
function paintPoint(ctx, it, i) {
  const p = it.pts;
  style(ctx, it);
  ctx.beginPath();
  if (i === 1) {
    const [mx, my] = mid(p[0], p[1], p[2], p[3]);
    ctx.moveTo(p[0], p[1]); ctx.lineTo(mx, my);
  } else {
    const [sx, sy] = mid(p[2 * i - 4], p[2 * i - 3], p[2 * i - 2], p[2 * i - 1]);
    const [ex, ey] = mid(p[2 * i - 2], p[2 * i - 1], p[2 * i], p[2 * i + 1]);
    ctx.moveTo(sx, sy); ctx.quadraticCurveTo(p[2 * i - 2], p[2 * i - 1], ex, ey);
  }
  ctx.stroke();
}

function paintEnd(ctx, it) {
  const p = it.pts, n = p.length / 2;
  if (n < 2) return;
  style(ctx, it);
  ctx.beginPath();
  const [sx, sy] = mid(p[2 * n - 4], p[2 * n - 3], p[2 * n - 2], p[2 * n - 1]);
  ctx.moveTo(sx, sy); ctx.lineTo(p[2 * n - 2], p[2 * n - 1]);
  ctx.stroke();
}

// --- Board ---------------------------------------------------------------------
export class Board {
  constructor({ onOps } = {}) {
    this.onOps = onOps || (() => {});
    this.onStrokeEnd = null;
    this.key = null;
    this.model = new Model();
    this.canDraw = false;
    this.hidden = false;
    this.twist = 'none';
    this.tool = { c: 0, w: 1 };
    this.ink = 0;
    this.outbox = [];
    this.flushTimer = null;
    this.pointer = null;
    this.lastPt = null;
    this.localStroke = null;
    this.dpr = 1;

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'board-canvas';
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', 'Drawing');
    this.ctx = this.canvas.getContext('2d');
    this.veil = document.createElement('div');
    this.veil.className = 'board-veil';
    this.veil.hidden = true;
    this.veil.textContent = 'Drawing blind';
    this.inkbar = document.createElement('div');
    this.inkbar.className = 'ink-bar';
    this.inkbar.hidden = true;
    this.inkfill = document.createElement('i');
    this.inkbar.appendChild(this.inkfill);
    this.el = document.createElement('div');
    this.el.className = 'board';
    this.el.append(this.canvas, this.veil, this.inkbar);

    this._bind();
    if (typeof ResizeObserver === 'function') {
      this.ro = new ResizeObserver(() => this.fit());
      this.ro.observe(this.el);
    }
    this.fit();
  }

  // ---- configuration -----------------------------------------------------------
  setMode({ canDraw = false, hidden = false, tool, twist = 'none' } = {}) {
    this.canDraw = !!canDraw;
    this.hidden = !!hidden;
    this.twist = twist;
    if (tool) this.tool = { ...this.tool, ...tool };
    if (twist === 'mono' && this.tool.c !== ERASER) this.tool.c = 0;
    this.veil.hidden = !(this.hidden && this.canDraw);
    this.inkbar.hidden = !(twist === 'ink' && this.canDraw);
    this.el.classList.toggle('can-draw', this.canDraw);
    this._paintInk();
  }

  get drawing() { return this.pointer !== null; }

  /** Sync the local ink counter from the host's authoritative value (after a reload). */
  setInkUsed(v) { if (v > this.ink) { this.ink = v; this._paintInk(); } }

  setTool(t) { this.tool = { ...this.tool, ...t }; if (this.twist === 'mono' && this.tool.c !== ERASER) this.tool.c = 0; }

  _paintInk() {
    const left = Math.max(0, 1 - this.ink / INK_BUDGET);
    this.inkfill.style.transform = `scaleX(${left})`;
  }

  // ---- state in -------------------------------------------------------------------
  reset(key) {
    this._endLocal(false);
    this.outbox = [];
    this.key = key;
    this.ink = 0;
    this.model.reset([]);
    this._paintInk();
    this.replay();
  }

  load(key, items) {
    this.key = key;
    this.ink = 0;
    this.model.reset(items.map((i) => (i.k ? { k: 1 } : { c: i.c, w: i.w, pts: i.pts.slice() })));
    this.replay();
  }

  appendItems(items) {
    for (const i of items) this.model.items.push(i.k ? { k: 1 } : { c: i.c, w: i.w, pts: i.pts.slice() });
    this.replay();
  }

  applyRemote(ops) {
    let needReplay = false;
    for (const op of ops) {
      const d = this.model.apply(op);
      if (!d) continue;
      if (d.kind === 'b') { if (d.closed) paintEnd(this.ctx, d.closed); dot(this.ctx, d.item); }
      else if (d.kind === 'p') { for (let i = d.from; i < d.to; i++) paintPoint(this.ctx, d.item, i); }
      else if (d.kind === 'e') paintEnd(this.ctx, d.item);
      else if (d.kind === 'u' || d.kind === 'k') needReplay = true;
    }
    if (needReplay) this.replay();
  }

  // ---- drawing helpers ---------------------------------------------------------------
  fit() {
    const r = this.el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 3);
    const w = Math.min(4096, Math.round(r.width * dpr)), h = Math.min(4096, Math.round(r.height * dpr));
    if (w === this.canvas.width && h === this.canvas.height) return;
    this.dpr = dpr;
    this.canvas.width = w; this.canvas.height = h;
    this.replay();
  }

  replay() {
    const ctx = this.ctx, cv = this.canvas;
    if (!cv.width) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.setTransform(cv.width / BOARD_W, 0, 0, cv.height / BOARD_H, 0, 0);
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, BOARD_W, BOARD_H);
    const items = this.model.items;
    let start = 0;
    for (let i = items.length - 1; i >= 0; i--) if (items[i].k) { start = i + 1; break; }
    for (let i = start; i < items.length; i++) {
      // A stroke that is still open is painted whole; later points extend it incrementally.
      paintFull(ctx, items[i]);
    }
  }

  // ---- local drawing -----------------------------------------------------------------
  undo() {
    if (!this.canDraw) return;
    this._endLocal(true);
    this.model.apply(['u']);
    this.replay();
    this._queue(['u'], true);
  }

  clear() {
    if (!this.canDraw) return;
    this._endLocal(true);
    this.model.apply(['k']);
    this.replay();
    this._queue(['k'], true);
  }

  _toBoard(e) {
    const r = this.canvas.getBoundingClientRect();
    const x = Math.round(((e.clientX - r.left) / r.width) * BOARD_W);
    const y = Math.round(((e.clientY - r.top) / r.height) * BOARD_H);
    return [Math.min(BOARD_W, Math.max(0, x)), Math.min(BOARD_H, Math.max(0, y))];
  }

  _bind() {
    const cv = this.canvas;
    cv.addEventListener('pointerdown', (e) => this._down(e));
    cv.addEventListener('pointermove', (e) => this._move(e));
    const up = (e) => { if (this.pointer === e.pointerId) this._endLocal(true); };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    cv.addEventListener('lostpointercapture', up);
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  _down(e) {
    if (!this.canDraw || this.pointer !== null) return;
    if (e.isPrimary === false || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (this.twist === 'oneline' && this.model.strokeSinceClear()) return;
    if (this.twist === 'ink' && this.ink >= INK_BUDGET) return;
    if (this.model.items.length >= LIMITS.itemsPerCanvas) return;
    e.preventDefault();
    try { this.canvas.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    this.pointer = e.pointerId;
    let c = this.tool.c;
    if (this.twist === 'mono' && c !== ERASER) c = 0;
    const [x, y] = this._toBoard(e);
    const op = ['b', c, this.tool.w, x, y];
    const d = this.model.apply(op);
    if (d) dot(this.ctx, d.item);
    this.lastPt = [x, y];
    this._queue(op, false);
  }

  _move(e) {
    if (this.pointer !== e.pointerId || !this.canDraw) return;
    e.preventDefault();
    const events = (e.getCoalescedEvents && e.getCoalescedEvents()) || [];
    const list = events.length ? events : [e];
    for (const ev of list) {
      const [x, y] = this._toBoard(ev);
      const last = this.lastPt;
      if (last && Math.abs(x - last[0]) < 4 && Math.abs(y - last[1]) < 4) continue;
      const item = this.model.items[this.model.items.length - 1];
      if (!item || item.k || !this.model.open) return;
      if (item.pts.length / 2 >= LIMITS.ptsPerStroke) { this._endLocal(true); return; }
      if (this.twist === 'ink') {
        const len = last ? Math.hypot(x - last[0], y - last[1]) : 0;
        if (this.ink + len > INK_BUDGET) { this._endLocal(true); return; }
        this.ink += len;
        this._paintInk();
      }
      const d = this.model.apply(['p', x, y]);
      if (d) paintPoint(this.ctx, d.item, d.to - 1);
      this.lastPt = [x, y];
      this._queue(['p', x, y], false);
    }
  }

  _endLocal(emit) {
    if (this.pointer === null && !this.model.open) return;
    const had = this.model.open;
    if (this.pointer !== null) { try { this.canvas.releasePointerCapture(this.pointer); } catch (_) { /* ignore */ } }
    this.pointer = null;
    this.lastPt = null;
    if (had && this.canDraw) {
      const d = this.model.apply(['e']);
      if (d) paintEnd(this.ctx, d.item);
      if (emit) this._queue(['e'], true);
    } else if (had) this.model.open = false;
    if (this.onStrokeEnd) this.onStrokeEnd();
  }

  _queue(op, immediate) {
    const last = this.outbox[this.outbox.length - 1];
    if (op[0] === 'p' && last && last[0] === 'p' && last.length + op.length - 1 <= 129) {
      for (let i = 1; i < op.length; i++) last.push(op[i]);
    } else this.outbox.push(op.slice());
    if (immediate) this.flush();
    else if (!this.flushTimer) this.flushTimer = setTimeout(() => this.flush(), 50);
  }

  flush() {
    if (this.flushTimer) { clearTimeout(this.flushTimer); this.flushTimer = null; }
    const out = this.outbox;
    if (!out.length) return;
    this.outbox = [];
    for (let i = 0; i < out.length; i += LIMITS.opsPerMsg) this.onOps(out.slice(i, i + LIMITS.opsPerMsg), this.key);
  }
}
