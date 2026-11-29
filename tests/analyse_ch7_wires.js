/* Chapter 7's ANZEIGE station (Schaltbild und Verkabelung), the shipped
   buildWires lifted out of the source and run 200 000 times. One cable route
   is readable; the two requested terminals are both fed by hidden routes, so
   the answer cannot be read off the panel. It must be measured: one switch at
   a time against the lamps, where one tag pair is swapped (FAX-N says so) and
   the readable cable names the pair. With that, exactly one answer remains.
   Believing the screen or the lamp TAGS never wins; the lamps stay honest. */
'use strict';
const fs = require('fs'), path = require('path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'chapter7', 'chapter7.js'), 'utf8');
function grab(name) { const i = SRC.indexOf('function ' + name); if (i < 0) throw new Error('missing ' + name);
  let d = 0, s = false; for (let j = i; j < SRC.length; j++) { if (SRC[j] === '{') { d++; s = true; } else if (SRC[j] === '}') { d--; if (s && d === 0) return SRC.slice(i, j + 1); } } }
const M = new Function(`${grab('randInt')} ${grab('pick')} ${grab('shuffle')} ${grab('buildWires')} return { buildWires };`)();

let fail = 0; const check = (c, m) => { console.log((c ? '  ok     ' : '  FAIL   ') + m); if (!c) fail++; };
const PERMS = []; (function g(a, r) { if (!r.length) PERMS.push(a); r.forEach((x, i) => g(a.concat(x), r.filter((_, j) => j !== i))); })([], [0, 1, 2, 3]);
const SETS = []; for (let m = 0; m < 16; m++) SETS.push([0, 1, 2, 3].filter(i => m >> i & 1));
const powered = (real, sw) => [...new Set(sw.map(s => real[s]))].sort().join();
const same = (a, b) => a.slice().sort().join() === b.slice().sort().join();

const N = 200000, c = { unique: 0, notReadable: 0, measurable: 0, lampFollower: 0, screenFollower: 0, visibleOff: 0, tagShown: 0, lampShape: 0, fakeDiffers: 0, honestLamps: 0 };
for (let n = 0; n < N; n++) {
  const w = M.buildWires(), lamp = w.lamp, want = w.want.slice().sort().join();
  const sols = SETS.filter(S => powered(w.real, S) === want);
  if (sols.length === 1) c.unique++;
  // the readable cable and the one-to-one rule alone leave more than one answer
  const consistent = PERMS.filter(p => w.visible.every(s => p[s] === w.real[s]));
  const answers = new Set(consistent.map(p => [0, 1, 2, 3].filter(s => w.want.includes(p[s])).join()));
  if (answers.size > 1) c.notReadable++;
  // measuring: switch s alone lights the lamp under tag tagOf[s]. A hypothesis
  // (wiring p, tag strip L) must explain every reading, keep the readable
  // route, and have exactly one swapped pair. All survivors give one answer.
  const tagOf = [0, 1, 2, 3].map(s => lamp.indexOf(w.real[s]));
  const survivors = consistent.filter(p => {
    const L = []; tagOf.forEach((t, s) => { L[t] = p[s]; });
    return [0, 1, 2, 3].filter(t => L[t] !== t).length === 2;
  });
  const measured = new Set(survivors.map(p => [0, 1, 2, 3].filter(s => w.want.includes(p[s])).join()));
  if (measured.size === 1 && sols.length === 1 && [...measured][0] === sols[0].join()) c.measurable++;
  // following the lit TAGS
  const lit = S => [0, 1, 2, 3].filter(t => S.some(s => w.real[s] === lamp[t]));
  const lf = SETS.find(S => same(lit(S), w.want));
  if (lf && powered(w.real, lf) === want) c.lampFollower++;
  // believing the on-screen schematic
  if (powered(w.real, w.want.map(t => w.fake.indexOf(t))) === want) c.screenFollower++;
  // the readable switch is never part of the answer
  if (sols.length === 1 && !sols[0].some(s => w.visible.includes(s))) c.visibleOff++;
  // the readable cable lights its lamp under a different tag
  if (w.visible.every(s => lamp.indexOf(w.real[s]) !== w.real[s])) c.tagShown++;
  // exactly one swap: the readable-cable terminal with a requested one
  const moved = [0, 1, 2, 3].filter(t => lamp[t] !== t), visT = w.visible.map(s => w.real[s]);
  if (moved.length === 2 && lamp[lamp[moved[0]]] === moved[0] && moved.some(t => visT.includes(t)) && moved.some(t => w.want.includes(t))) c.lampShape++;
  if (w.fake.some((t, s) => t !== w.real[s])) c.fakeDiffers++;
  if (same(lamp, [0, 1, 2, 3])) c.honestLamps++;
}
const pc = k => (100 * c[k] / N).toFixed(1) + ' %';
console.log(`\nANZEIGE — ${N} instances of the shipped buildWires`);
check(c.unique === N, `  exactly one switch set works (${pc('unique')})`);
check(c.notReadable === N, `  it cannot be read off the panel: the readable cable alone leaves several answers (${pc('notReadable')})`);
check(c.measurable === N, `  measuring each switch against the lamps leaves exactly that one (${pc('measurable')})`);
check(c.visibleOff === N, `  the readable switch always stays off (${pc('visibleOff')})`);
check(c.lampFollower === 0, `  lighting the requested lamp TAGS never releases it (${pc('lampFollower')})`);
check(c.screenFollower === 0, `  believing the on-screen schematic never releases it (${pc('screenFollower')})`);
check(c.tagShown === N, `  the readable cable always shows the swapped tag up (${pc('tagShown')})`);
check(c.lampShape === N && c.honestLamps === N, `  one tag pair swapped, every lamp a real terminal (${pc('lampShape')})`);
check(c.fakeDiffers === N, `  the screen always lies somewhere (${pc('fakeDiffers')})`);

console.log('\n[the hint ladder says what the station does]');
const H = new Function(SRC.slice(SRC.indexOf('  const HINTS = {'), SRC.indexOf('function readSpent')).replace(/\/\/[^\n]*\n/g, '\n') + '\nreturn HINTS;')();
check(/readable switch first/.test(H.wires[2].v.t) && /lesbaren Führung/.test(H.wires[2].v.s) && /falschen Schildchen/.test(H.wires[2].r.t), '  step 3 names the method: the readable cable first, it names the swapped pair');
check(/measured/.test(H.wires[1].v.t), '  step 2 says the rest is measured');

console.log(`\n${fail ? fail + ' CHECK(S) FAILED' : 'ALL CHECKS PASSED'}  [analyse_ch7_wires]`);
process.exit(fail ? 1 : 0);
