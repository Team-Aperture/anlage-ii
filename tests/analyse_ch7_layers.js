/* Chapter 7's other three stations, the shipped generators lifted out of the
   source and run many times.
   DREI TÜREN: exactly one door's drawn hardware passes all three conditions;
     the printed plaques are part of the sector — the working door's plaque
     reports a fault, one dead door's plaque reports everything fine — so
     reading only the plaques never opens a door, and reading the drawings
     always does.
   RIEGELBANK: switches may move two bolts; the four switches are independent,
     so the target has exactly one switch combination, and it always takes two
     or three presses, never one.
   ECHTHEITSPRÜFUNG: exactly one exit passes; neither the system's nor FAX-N's
     pick is it. */
'use strict';
const fs = require('fs'), path = require('path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'chapter7', 'chapter7.js'), 'utf8');
function grab(name) { const i = SRC.indexOf('function ' + name); if (i < 0) throw new Error('missing ' + name);
  let d = 0, s = false; for (let j = i; j < SRC.length; j++) { if (SRC[j] === '{') { d++; s = true; } else if (SRC[j] === '}') { d--; if (s && d === 0) return SRC.slice(i, j + 1); } } }
const line = n => { const m = SRC.match(new RegExp('const ' + n + '\\s*=\\s*[^;]+;')); if (!m) throw new Error('missing ' + n); return m[0]; };
const M = new Function(`${line('DOOR_LABELS')} ${line('GOOD')} ${line('BAD')} ${line('PARTS')} ${line('allGood')} ${line('bitsOf')}
  ${grab('randInt')} ${grab('pick')} ${grab('shuffle')} ${grab('hardware')} ${grab('independent')}
  ${grab('buildDoors')} ${grab('buildLatches')} ${grab('buildExits')}
  return { buildDoors, buildLatches, buildExits, allGood };`)();
let fail = 0; const check = (c, m) => { console.log((c ? '  ok     ' : '  FAIL   ') + m); if (!c) fail++; };
const N = 100000;

console.log('\nDREI TÜREN');
{ let one = 0, plateNever = 0, plateDecoy = 0, honest = 0;
  for (let n = 0; n < N; n++) {
    const d = M.buildDoors(), opens = d.doors.filter(x => M.allGood(x));
    if (opens.length === 1 && opens[0].usable && d.doors[d.good] === opens[0]) one++;
    const byPlate = d.doors.filter(x => M.allGood(x.plate));
    if (byPlate.every(x => !x.usable)) plateNever++;
    if (byPlate.length === 1 && byPlate[0] === d.doors[d.decoy]) plateDecoy++;
    const h = d.doors[d.honest];
    if (['bolt', 'cable', 'hinge'].every(k => h.plate[k] === h[k]) && !M.allGood(h)) honest++;
  }
  check(one === N, `  exactly one door's hardware passes, and it is the working door (${one}/${N})`);
  check(plateNever === N, `  reading the plaques never opens a door (${plateNever}/${N})`);
  check(plateDecoy === N, `  exactly one plaque reads all fine, and it hangs on a dead door (${plateDecoy}/${N})`);
  check(honest === N, `  the third plaque tells the truth about a dead door — not everything here lies (${honest}/${N})`); }

console.log('\nRIEGELBANK');
{ let indep = 0, unique = 0, presses = 0, shape = 0;
  for (let n = 0; n < N; n++) {
    const l = M.buildLatches();
    const rows = l.moves.map(b => b.reduce((m, i) => m | 1 << i, 0));
    const target = l.target.reduce((m, v, i) => v ? m | 1 << i : m, 0);
    const sols = []; for (let x = 0; x < 16; x++) if (rows.reduce((a, r, i) => (x >> i & 1) ? a ^ r : a, 0) === target) sols.push(x);
    const sz = x => [0, 1, 2, 3].filter(i => x >> i & 1).length;
    let ind = true; for (let x = 1; x < 16; x++) if (rows.reduce((a, r, i) => (x >> i & 1) ? a ^ r : a, 0) === 0) ind = false;
    if (ind) indep++;
    if (sols.length === 1) unique++;
    if (sols.length === 1 && sz(sols[0]) >= 2 && sz(sols[0]) <= 3) presses++;
    if (l.moves.map(m => m.length).sort().join() === '1,2,2,2' && l.report.every((v, i) => v !== i)) shape++;
  }
  check(indep === N, `  the four switches are independent (${indep}/${N})`);
  check(unique === N, `  exactly one switch combination reaches the target (${unique}/${N})`);
  check(presses === N, `  …and it takes two or three presses, never one (${presses}/${N})`);
  check(shape === N, `  three switches move two bolts, one moves one; the report never names the pressed switch (${shape}/${N})`); }

console.log('\nECHTHEITSPRÜFUNG');
{ let one = 0, voices = 0;
  for (let n = 0; n < N; n++) {
    const x = M.buildExits(), opens = x.exits.filter(e => M.allGood(e));
    if (opens.length === 1 && opens[0].usable) one++;
    if (x.sysPick !== x.good && x.faxPick !== x.good && x.sysPick !== x.faxPick) voices++;
  }
  check(one === N, `  exactly one exit passes (${one}/${N})`);
  check(voices === N, `  the system and FAX-N each name a different exit, neither the working one (${voices}/${N})`); }

console.log(`\n${fail ? fail + ' CHECK(S) FAILED' : 'ALL CHECKS PASSED'}  [analyse_ch7_layers]`); process.exit(fail ? 1 : 0);
