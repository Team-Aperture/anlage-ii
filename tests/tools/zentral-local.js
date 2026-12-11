#!/usr/bin/env node
/**
 * A local Zentralsystem for development and the test suite: the real server
 * code (zentralsystem/src/core.js) on http://127.0.0.1:8787, with SYNTHETIC
 * coordinates, a throwaway signing key and a small freshly generated pool.
 * Nothing here is the production data. Test-only extras (this file only,
 * never in zentralsystem/src): GET /__test/pool returns the pool (with
 * solutions) so the suites can lay a correct board, and GET /__test/schluessel
 * signs a key, standing in for a run that already finished.
 *
 *   node tests/tools/zentral-local.js        (exits after 20 idle minutes)
 */
'use strict';
const http = require('http'), path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const PORT = +(process.env.ZENTRAL_PORT || 8787);
const SYNTHETIC = 'N 12° 34.567 · E 089° 01.234';      // obviously not a real target
const env = {
  COORDS: SYNTHETIC,
  SIGNING_KEY: 'local-test-key-not-for-production',
  ALLOWED_ORIGINS: 'http://127.0.0.1:8099,http://localhost:8099',
  RATE_LIMIT: process.env.ZENTRAL_RATE || '100000',   // the whole suite shares one address
};

(async () => {
  const { handle, sign } = await import(path.join(ROOT, 'zentralsystem/src/core.js'));
  const { makePool } = require(path.join(ROOT, 'zentralsystem/tools/make-pool.cjs'));
  const pool = makePool(ROOT, +(process.env.ZENTRAL_POOL || 24));
  let last = Date.now();
  setInterval(() => { if (Date.now() - last > 20 * 60000) process.exit(0); }, 30000).unref();

  http.createServer(async (req, res) => {
    last = Date.now();
    if (req.url === '/__test/pool') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ pool, coords: SYNTHETIC }));
      return;
    }
    if (req.url === '/__test/schluessel') {
      const schluessel = await sign(env.SIGNING_KEY, { v: 1, k: 'zd', n: 'test', t: Date.now() });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ schluessel }));
      return;
    }
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks);
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
    const request = new Request(`http://127.0.0.1:${PORT}${req.url}`, {
      method: req.method, headers, body: ['GET', 'HEAD', 'OPTIONS'].includes(req.method) ? undefined : body,
    });
    const r = await handle(request, env, pool);
    const out = {}; r.headers.forEach((v, k) => { out[k] = v; });
    res.writeHead(r.status, out);
    res.end(Buffer.from(await r.arrayBuffer()));
  }).listen(PORT, '127.0.0.1', () => console.log(`zentralsystem (lokal, synthetisch) auf :${PORT}, pool ${pool.id}`));
})();
