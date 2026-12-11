#!/usr/bin/env node
/**
 * Builds the Zentralsystem's private puzzle pool from the game's own Chapter 8
 * generator (lifted from chapter8/chapter8.js, so the puzzles are exactly the
 * game's). Each item keeps its solution — which is why the output file is
 * git-ignored and must never be committed or published.
 *
 *   node tools/make-pool.cjs [--count 300] [--out pool.json]
 *
 * Run it on your own machine before `wrangler deploy`. Re-running it creates a
 * new pool with a new id: boards that players are still working on then get a
 * fresh puzzle (their sector progress is untouched). Only do it on purpose.
 */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');

function liftChapter8(root) {
  const file = fs.readFileSync(path.join(root, 'chapter8/chapter8.js'), 'utf8');
  const start = file.indexOf('  const CH         = GameEngine.chapter;');
  const end = file.indexOf('  // CHAPTER ART — an enormous workshop');
  if (start < 0 || end < 0) throw new Error('chapter8.js: generator block not found');
  const noop = () => {};
  const stubEngine = { chapter: {}, state: { get: () => null, set: noop, setFlag: noop, hasFlag: () => false, isChapterComplete: () => false },
    achievements: { unlock: noop }, signals: { ALL: [], isFound: () => false }, dialogue: { load: noop, advance: noop }, audio: {}, fx: {},
    props: { register: noop }, progress: { require: () => true }, calibration: {}, zentral: {} };
  const stubDoc = { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
    createElement: () => ({ style: {}, classList: { add: noop, remove: noop } }), addEventListener: noop };
  return new Function('GameEngine', 'document', 'window', file.slice(start, end) + '\n  return { generate, enumerate, ROWS, COLS };')(
    stubEngine, stubDoc, { matchMedia: () => ({ matches: false }), addEventListener: noop });
}

function makePool(root, count) {
  const G = liftChapter8(root);
  const items = [];
  while (items.length < count) {
    const inst = G.generate(400);
    if (!inst) continue;
    if (G.enumerate(inst.frags, inst.notes, 2).found !== 1) continue;     // the generator promises it; check anyway
    const r = crypto.randomInt(G.ROWS), c = crypto.randomInt(G.COLS - 1);
    const a = inst.frags[inst.sol[r * G.COLS + c]], b = inst.frags[inst.sol[r * G.COLS + c + 1]];
    items.push({
      frags: inst.frags.map(f => [f.id, f.cls, f.fam, f.ts, f.kal]),
      notes: inst.notes.map(k => [k.t, k.a.k, k.a.v, k.b ? k.b.k : '', k.b ? k.b.v : '']),
      masks: inst.masks,
      sol: inst.sol,
      hint: { a: a.ts, b: b.ts },          // one true neighbour pair, for the in-game hint
    });
  }
  return { id: crypto.randomBytes(8).toString('hex'), created: new Date().toISOString(), count: items.length, items };
}
module.exports = { makePool, liftChapter8 };

if (require.main === module) {
  const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
  const count = Math.max(1, parseInt(arg('--count', '300'), 10));
  const out = path.resolve(arg('--out', path.join(__dirname, '..', 'pool.json')));
  const root = path.join(__dirname, '..', '..');
  const t0 = Date.now();
  const pool = makePool(root, count);
  fs.writeFileSync(out, JSON.stringify(pool));
  console.log(`pool ${pool.id}: ${pool.count} Rekonstruktionen in ${((Date.now() - t0) / 1000).toFixed(1)} s → ${out}`);
  console.log('Diese Datei enthält die Lösungen. Nicht committen, nicht veröffentlichen.');
}
