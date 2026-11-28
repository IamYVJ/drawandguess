// ============================================================================
// guards.js — Validation for anything that arrives from another device.
// IMPORTS NOTHING, so every module (and the Node test suite) can use it.
//
// These are NOT authentication and NOT rule enforcement; the rules live in
// state.js and run on every message regardless. This only bounds shape and size
// so a hostile or buggy peer cannot corrupt state or pin the main thread.
// Validators return a clean value, or null; they never throw.
// ============================================================================

export const MAX_TYPE_LEN = 40;

export function validEnvelope(msg) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return null;
  if (typeof msg.type !== 'string' || !msg.type || msg.type.length > MAX_TYPE_LEN) return null;
  return msg;
}

const CLIENT_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
export function validClientId(raw) {
  return typeof raw === 'string' && CLIENT_ID_RE.test(raw) ? raw : null;
}

export function validPlayerId(raw) {
  return typeof raw === 'string' && raw.length > 0 && raw.length <= 64 ? raw : null;
}

const MAX_PATCH_KEYS = 20;
export function validConfigPatch(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const keys = Object.keys(raw);
  if (keys.length === 0 || keys.length > MAX_PATCH_KEYS) return null;
  return raw;
}

const MAX_NAME_LEN = 64;
export function validNameField(raw) {
  return typeof raw === 'string' && raw.length <= MAX_NAME_LEN ? raw : null;
}

// Leaky-bucket rate limiter. Drawing streams a lot of small frames, so the
// default is generous; a flood still hits it.
export class TokenBucket {
  constructor({ capacity = 80, refillPerSec = 30, now = Date.now() } = {}) {
    this.capacity = capacity;
    this.refillPerSec = refillPerSec;
    this.tokens = capacity;
    this.last = now;
  }
  take(now = Date.now()) {
    const elapsed = Math.max(0, now - this.last) / 1000;
    this.last = now;
    this.tokens = Math.min(this.capacity, this.tokens + elapsed * this.refillPerSec);
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}

export const MAX_FRAME_BYTES = 65536;

export function decodePeerFrame(raw, { maxBytes = MAX_FRAME_BYTES } = {}) {
  if (typeof raw === 'string') {
    if (raw.length > maxBytes) return null;
    let msg;
    try { msg = JSON.parse(raw); } catch (_) { return null; }
    return validEnvelope(msg);
  }
  if (raw instanceof ArrayBuffer || ArrayBuffer.isView(raw)) return null;
  return validEnvelope(raw);
}

// Simultaneous peer connections the host will hold: 16 players + 4 displays +
// allowance for reconnecting peers that are briefly present twice.
export const MAX_CONNECTIONS = 28;

// --- Draw & Guess validators -----------------------------------------------
const OP_KINDS = ['b', 'p', 'e', 'u', 'k'];
export const MAX_OPS_PER_MSG = 48;

/** Array of 1-48 ops. Each op is an array starting with b/p/e/u/k, all numbers integers.
 *  'p' has an even count of 2-128 numbers. Returns a fresh clean array or null. */
export function validDrawOps(raw) {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > MAX_OPS_PER_MSG) return null;
  const out = [];
  for (const op of raw) {
    if (!Array.isArray(op) || op.length < 1 || op.length > 129) return null;
    const k = op[0];
    if (!OP_KINDS.includes(k)) return null;
    const nums = op.slice(1);
    for (const n of nums) if (!Number.isInteger(n)) return null;
    if (k === 'p') {
      if (nums.length < 2 || nums.length > 128 || nums.length % 2 !== 0) return null;
    } else if (k === 'b') {
      if (nums.length !== 4) return null;
    } else if (nums.length !== 0) return null;
    out.push([k, ...nums]);
  }
  return out;
}

export function validGuessText(raw) {
  if (typeof raw !== 'string') return null;
  const t = raw.replace(/[\u0000-\u001f<>]/g, '').trim();
  return t.length >= 1 && t.length <= 60 ? t : null;
}

export function validWordList(raw) {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 30) return null;
  const out = [];
  for (const w of raw) {
    if (typeof w !== 'string' || w.length > 40) return null;
    out.push(w);
  }
  return out;
}

export function validIndex(raw, max) {
  return Number.isInteger(raw) && raw >= 0 && raw < max ? raw : null;
}
export function validTeamIndex(raw) { return validIndex(raw, 6); }

export function validCanvasKey(raw) {
  return typeof raw === 'string' && /^[0-9]{1,5}\.[0-9]{1,5}$/.test(raw) ? raw : null;
}
