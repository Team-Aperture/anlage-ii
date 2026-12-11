/**
 * KALIBRIERUNGSANLAGE II — ZENTRALSYSTEM
 *
 * The one place that knows the target coordinates. The game asks it for a
 * Chapter 8 reconstruction (drawn from a private pool whose solutions never
 * leave this server), and hands back the board a player laid. Only a correct
 * board for a puzzle this server issued earns the coordinates, together with
 * a signed key the game keeps to read them back later (title, Chapter 9).
 *
 * Stateless: tickets and keys are HMAC-signed with SIGNING_KEY, so no
 * database is needed. Secrets (COORDS, SIGNING_KEY) live in the Worker's
 * settings, never in this file. Runs on Cloudflare Workers and, for the
 * tests, on Node (both have fetch-style Request/Response and crypto.subtle).
 */

const enc = new TextEncoder();
const dec = new TextDecoder();

// ─── base64url ───────────────────────────────────────────────
function b64u(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function unb64u(str) {
  const s = String(str).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '='.repeat((4 - s.length % 4) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// ─── signing ─────────────────────────────────────────────────
const keyCache = new Map();
async function hmacKey(secret) {
  if (!keyCache.has(secret)) {
    keyCache.set(secret, crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']));
  }
  return keyCache.get(secret);
}
async function mac(secret, data) {
  return new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(data)));
}
function sameBytes(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}
export async function sign(secret, obj) {
  const payload = b64u(enc.encode(JSON.stringify(obj)));
  return payload + '.' + b64u(await mac(secret, payload));
}
export async function verify(secret, token) {
  if (typeof token !== 'string' || token.length > 600) return null;
  const dot = token.indexOf('.');
  if (dot < 1) return null;
  const payload = token.slice(0, dot);
  let given;
  try { given = unb64u(token.slice(dot + 1)); } catch (_) { return null; }
  if (!sameBytes(given, await mac(secret, payload))) return null;
  try { return JSON.parse(dec.decode(unb64u(payload))); } catch (_) { return null; }
}
function nonce() {
  const b = new Uint8Array(12);
  crypto.getRandomValues(b);
  return b64u(b);
}
function randIndex(n) {
  const b = new Uint32Array(1);
  crypto.getRandomValues(b);
  return b[0] % n;
}

// ─── board check (same geometry and trace rule as chapter8.js) ─
const ROWS = 4, COLS = 3, N = ROWS * COLS;
const DIRS = [[-1, 0], [0, 1], [1, 0], [0, -1]];   // N E S W
function step(s, d) {
  const r = Math.floor(s / COLS) + DIRS[d][0], c = (s % COLS) + DIRS[d][1];
  return (r < 0 || r >= ROWS || c < 0 || c >= COLS) ? -1 : r * COLS + c;
}
function rotMask(m, r) { let o = 0; for (let d = 0; d < 4; d++) if (m & (1 << d)) o |= 1 << ((d + r) % 4); return o; }
function traceErrors(masks, board, rot) {
  const stub = (s, d) => !!(rotMask(masks[board[s]], rot[s]) & (1 << d));
  let e = 0;
  for (let s = 0; s < N; s++) for (let d = 0; d < 4; d++) {
    const n = step(s, d);
    if (n < 0) { if (stub(s, d)) e++; }
    else if (n > s && stub(s, d) !== stub(n, (d + 2) % 4)) e++;
  }
  return e;
}
function validBoard(board, rot) {
  if (!Array.isArray(board) || board.length !== N || !Array.isArray(rot) || rot.length !== N) return false;
  if (!board.every(v => Number.isInteger(v) && v >= 0 && v < N) || new Set(board).size !== N) return false;
  return rot.every(v => Number.isInteger(v) && v >= 0 && v < 4);
}
export function boardSolves(item, board, rot) {
  if (!validBoard(board, rot)) return false;
  if (!board.every((f, s) => f === item.sol[s])) return false;    // the notes allow exactly this filing
  return traceErrors(item.masks, board, rot) === 0;
}

// What the player sees of a pool item: everything to play it, nothing that
// shortcuts it. The solution stays here; a calibration carrier is marked as
// one, but not with its place in the reading order.
export function publicPuzzle(item) {
  return {
    frags: item.frags.map(([id, cls, fam, ts, kal]) => [id, cls, fam, ts, kal >= 0 ? 0 : -1]),
    notes: item.notes,
    masks: item.masks,
    hint: item.hint,
  };
}

// ─── rate limit (best effort, per isolate) ───────────────────
const hits = new Map();
function limited(ip, bucket, max, now) {
  const k = bucket + '|' + ip, win = 60000;
  const list = (hits.get(k) || []).filter(t => now - t < win);
  list.push(now);
  hits.set(k, list);
  if (hits.size > 5000) hits.clear();
  return list.length > max;
}

// ─── HTTP ────────────────────────────────────────────────────
function cors(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  const h = { 'Vary': 'Origin' };
  if (origin && allowed.includes(origin)) {
    h['Access-Control-Allow-Origin'] = origin;
    h['Access-Control-Allow-Methods'] = 'POST, GET, OPTIONS';
    h['Access-Control-Allow-Headers'] = 'Content-Type';
    h['Access-Control-Max-Age'] = '86400';
  }
  return h;
}
function json(request, env, status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...cors(request, env) },
  });
}
async function readBody(request) {
  const len = +(request.headers.get('Content-Length') || 0);
  if (len > 4096) return null;
  const text = await request.text();
  if (text.length > 4096) return null;
  try { const o = JSON.parse(text || '{}'); return o && typeof o === 'object' ? o : null; } catch (_) { return null; }
}

/**
 * handle(request, env, pool) — env: { COORDS, SIGNING_KEY, ALLOWED_ORIGINS, RATE_LIMIT? },
 * pool: { id, items: [{ frags, notes, masks, sol, hint }] }.
 */
export async function handle(request, env, pool) {
  const url = new URL(request.url);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(request, env) });

  const ready = !!(env.COORDS && env.SIGNING_KEY && pool && Array.isArray(pool.items) && pool.items.length && pool.id);
  if (url.pathname === '/v1/status') return json(request, env, ready ? 200 : 503, { ok: ready });
  if (!ready) return json(request, env, 503, { error: 'nicht-konfiguriert' });
  if (request.method !== 'POST') return json(request, env, 405, { error: 'methode' });

  const ip = request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || 'lokal';
  const now = Date.now();
  const perMinute = +env.RATE_LIMIT || 90;      // requests per minute and address (best effort)
  if (limited(ip, 'all', perMinute, now)) return json(request, env, 429, { error: 'ausgelastet' });

  const body = await readBody(request);
  if (!body) return json(request, env, 400, { error: 'anfrage' });

  // A fresh reconstruction for this player.
  if (url.pathname === '/v1/rekonstruktion') {
    const i = randIndex(pool.items.length);
    const ticket = await sign(env.SIGNING_KEY, { v: 1, k: 'rk', p: pool.id, i, n: nonce(), t: now });
    return json(request, env, 200, { ticket, puzzle: publicPuzzle(pool.items[i]) });
  }

  // The laid board. Only a correct board for an issued puzzle earns the key.
  if (url.pathname === '/v1/abschluss') {
    if (limited(ip, 'abschluss', Math.ceil(perMinute / 3), now)) return json(request, env, 429, { error: 'ausgelastet' });
    const t = await verify(env.SIGNING_KEY, body.ticket);
    if (!t || t.v !== 1 || t.k !== 'rk' || !Number.isInteger(t.i)) return json(request, env, 401, { error: 'ticket' });
    if (t.p !== pool.id || !pool.items[t.i]) return json(request, env, 409, { error: 'veraltet' });
    if (!boardSolves(pool.items[t.i], body.board, body.rot)) return json(request, env, 200, { ok: false });
    const schluessel = await sign(env.SIGNING_KEY, { v: 1, k: 'zd', n: nonce(), t: now });
    return json(request, env, 200, { ok: true, zieldaten: env.COORDS, schluessel });
  }

  // Reading the coordinates back with the key the game kept.
  if (url.pathname === '/v1/zieldaten') {
    const k = await verify(env.SIGNING_KEY, body.schluessel);
    if (!k || k.v !== 1 || k.k !== 'zd') return json(request, env, 401, { error: 'schluessel' });
    return json(request, env, 200, { zieldaten: env.COORDS });
  }

  return json(request, env, 404, { error: 'unbekannt' });
}
