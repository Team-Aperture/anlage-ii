/* DIE ZEHNTE REKONSTRUKTION (Kapitel 8): lift the shipped generator and prove
   every instance has exactly one solution, every archive note is load-bearing,
   and the Zentralsystem's board check (zentralsystem/src/core.js) agrees with
   the game's own: it accepts exactly the solution, and the puzzle it deals
   says nothing about that solution beyond what the notes say. */
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const file = fs.readFileSync(path.join(ROOT, 'chapter8/chapter8.js'), 'utf8');
const start = file.indexOf('  const CH         = GameEngine.chapter;');
const end = file.indexOf('  // CHAPTER ART — an enormous workshop');
if (start < 0 || end < 0) { console.error('could not locate the chapter block'); process.exit(1); }
const src = file.slice(start, end);
const noop = () => {};
const stubEngine = { chapter: {}, state: { get: () => null, set: noop, setFlag: noop, hasFlag: () => false, isChapterComplete: () => false },
  achievements: { unlock: noop }, signals: { ALL: [], isFound: () => false }, dialogue: { load: noop, advance: noop }, audio: {}, fx: {}, props: { register: noop }, progress: { require: () => true },
  calibration: { commit: () => {}, has: () => false, hasAllMain: () => false }, zentral: {} };
const stubDoc = { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: () => ({ style: {}, classList: { add: noop, remove: noop } }), addEventListener: noop };
const M = new Function('GameEngine', 'document', 'window', src + `
  return { generate, enumerate, holds, noteText, N, isSolved, violations, traceErrors, coherence, brokenNotes,
           setInstance: (p, b) => { P = p; B = b; } };`)(stubEngine, stubDoc, { matchMedia: () => ({ matches: false }), addEventListener: noop });

let fail = 0; const ok = m => console.log('  ok   ' + m), bad = m => { console.log('  FAIL ' + m); fail++; };
const N = 2000;
console.log(`\n[1] ${N} generated instances`);
let notUnique = 0, redundant = 0, unsolvedSelf = 0;
const SAMPLE = [];
for (let t = 0; t < N; t++) {
  const inst = M.generate();
  if (t < 300) SAMPLE.push(inst);
  // enumerate() reports { found, sols }; found is capped at the limit
  if (M.enumerate(inst.frags, inst.notes, 2).found !== 1) notUnique++;
  // every note necessary: drop one and the puzzle must open up
  for (let k = 0; k < inst.notes.length; k++) {
    const rest = inst.notes.filter((_, i) => i !== k);
    if (M.enumerate(inst.frags, rest, 2).found < 2) { redundant++; break; }
  }
  M.setInstance(inst, { board: inst.sol.slice(), rot: inst.sol.map(() => 0), sel: null });
  if (!M.isSolved()) unsolvedSelf++;
}
notUnique ? bad(`${notUnique} instance(s) without a unique solution`) : ok('every instance has exactly one solution');
redundant ? bad(`${redundant} instance(s) with a redundant archive note`) : ok('every archive note is load-bearing');
unsolvedSelf ? bad(`${unsolvedSelf} solution(s) the validator itself rejects`) : ok('the validator accepts every generated solution');

(async () => {
console.log('\n[2] the Zentralsystem checks boards exactly like the game, and deals no shortcut');
{ const { boardSolves, publicPuzzle } = await import(path.join(ROOT, 'zentralsystem/src/core.js'));
  // pool items as zentralsystem/tools/make-pool.cjs writes them
  const item = inst => ({ frags: inst.frags.map(f => [f.id, f.cls, f.fam, f.ts, f.kal]), masks: inst.masks, sol: inst.sol });
  let disagree = 0, leak = 0, acceptedWrong = 0;
  for (const inst of SAMPLE) {
    const it = item(inst);
    const tries = [{ board: inst.sol.slice(), rot: inst.sol.map(() => 0) }];
    for (let k = 0; k < 6; k++) {
      const board = inst.sol.slice(), rot = inst.sol.map(() => 0);
      if (k % 2) { const a = k % 12, c = (k * 5 + 1) % 12; [board[a], board[c]] = [board[c], board[a]]; }
      rot[(k * 7) % 12] = 1 + (k % 3);
      tries.push({ board, rot });
    }
    for (const t of tries) {
      M.setInstance(inst, { board: t.board, rot: t.rot, sel: -1 });
      const game = M.isSolved(), server = boardSolves(it, t.board, t.rot);
      if (game !== server) disagree++;
      if (server && t.board.some((f, s) => f !== inst.sol[s])) acceptedWrong++;
    }
    const pub = publicPuzzle({ ...it, notes: [], hint: null });
    if ('sol' in pub || pub.frags.some(f => f[4] !== 0 && f[4] !== -1)) leak++;
  }
  disagree ? bad(`${disagree} board(s) judged differently by the game and the server`) : ok(`game and server agree on ${SAMPLE.length * 7} boards (solutions, swaps, turned fragments)`);
  acceptedWrong ? bad(`${acceptedWrong} wrong filing(s) accepted`) : ok('the server accepts no filing but the solution');
  leak ? bad(`${leak} dealt puzzle(s) carry the solution or the reading order`) : ok('a dealt puzzle carries neither the solution nor the reading order');
}
console.log('\n[3] the ARCHIVKOHÄRENZ readout answers in phases, never in amounts');
{ const K = 150; let amountLeak = 0, notOne = 0, structLeak = 0, spread = {};
  for (let t = 0; t < K; t++) {
    const inst = M.generate();
    const all = M.enumerate(inst.frags, [], 1e6).sols;            // every filing the three filing rules allow
    let spur = 0;
    for (const board of all) {
      M.setInstance(inst, { board, rot: board.map(() => 0), sel: -1 });
      const nb = M.brokenNotes().length, key = M.coherence().key;
      (spread[nb] = spread[nb] || new Set()).add(key);
      if (key !== (nb ? 'steigend' : 'spur')) amountLeak++;
      if (key === 'spur') spur++;
    }
    if (spur !== 1) notOne++;
    // a broken filing rule reads INSTABIL however many notes happen to hold
    const b = inst.sol.slice(); [b[0], b[1]] = [b[1], b[0]];      // time stamps now fall in level 1
    M.setInstance(inst, { board: b, rot: b.map(() => 0), sel: -1 });
    if (M.coherence().key !== 'instabil') structLeak++;
  }
  amountLeak ? bad(`${amountLeak} filing(s) where the readout depends on how many notes are broken`) : ok('1 broken note and 7 broken notes read the same (STEIGEND)');
  notOne ? bad(`${notOne} instance(s) where KONSISTENT marks more or less than the one solution`) : ok('among rule-abiding filings KONSISTENT marks exactly the solution — the readout is yes/no');
  structLeak ? bad(`${structLeak} instance(s) where a broken filing rule did not read INSTABIL`) : ok('a broken filing rule reads INSTABIL');
  console.log('       readout by broken-note count:', Object.keys(spread).sort().map(k => k + '→' + [...spread[k]].join('/')).join('  '));
}
console.log(`\n${fail ? fail + ' FINDING(S)' : 'AUDIT CLEAN'}`); process.exit(fail ? 1 : 0);
})();
