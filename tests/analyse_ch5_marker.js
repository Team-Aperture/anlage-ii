/* 14-H ALTE MARKIERUNG (Kapitel 5): five route plates, one fake. The fake
   must be told by its make (bolts, code format, arrow, notch, border), never
   by a station code that the Routentafel says is not on the route. The board
   and the generator are lifted from the shipped source. */
'use strict';
const fs = require('fs'), path = require('path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'chapter5/chapter5.js'), 'utf8');
function grab(name) { const i = SRC.indexOf('function ' + name); if (i < 0) throw new Error('not found: ' + name);
  let d = 0, s = false; for (let j = i; j < SRC.length; j++) { if (SRC[j] === '{') { d++; s = true; } else if (SRC[j] === '}') { d--; if (s && d === 0) return SRC.slice(i, j + 1); } } throw new Error('unbalanced ' + name); }
const constLine = n => { const m = SRC.match(new RegExp('const ' + n + '\\s*=\\s*[^;]+;')); if (!m) throw new Error('no ' + n); return m[0]; };
const M = new Function(`${constLine('MARKER_LETTERS')} ${constLine('FLAWS')}
  function randInt(lo, hi) { return lo + Math.floor(Math.random() * (hi - lo + 1)); }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  function shuffle(a){const r=a.slice();for(let i=r.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[r[i],r[j]]=[r[j],r[i]];}return r;}
  ${grab('normPlate')} ${grab('buildMarkers')}
  return { buildMarkers, normPlate };`)();
let fail = 0; const bad = m => { if (fail++ < 6) console.log('   !! ' + m); };
// the board: "von 14-A bis 14-I. Die ersten drei sind durchgestrichen."
const b = SRC.match(/von 14-([A-Z]) bis 14-([A-Z])\. Die ersten (\w+) sind durchgestrichen/);
if (!b) throw new Error('Routentafel text not found');
const struck = { zwei: 2, drei: 3, vier: 4 }[b[3]];
const live = []; for (let c = b[1].charCodeAt(0) + struck; c <= b[2].charCodeAt(0); c++) live.push(String.fromCharCode(c));
const N = 50000; let offRoute = 0, notOne = 0;
const key = p => [p.bolts, p.arrow, p.notch, p.border, /^14-[A-Z]$/.test(p.code)].join();
const norm = key(M.normPlate('D'));
for (let t = 0; t < N; t++) {
  const m = M.buildMarkers();
  if (m.plates.some(p => !live.includes(p.letter))) { offRoute++; bad('a plate names a station the board does not list: ' + m.plates.map(p => p.code).join(' ')); }
  const odd = m.plates.map((p, i) => key(p) !== norm ? i : -1).filter(i => i >= 0);
  if (odd.length !== 1 || odd[0] !== m.bad) { notOne++; bad('not exactly one plate of a different make'); }
}
console.log(`\nROUTENPLATTEN — ${N} walls, the board's live stations ${live.join(' ')}\n   a code off the route: ${offRoute}\n   not exactly one plate of a different make: ${notOne}`);
console.log(`\n${fail ? fail + ' FINDING(S)' : 'AUDIT CLEAN'}`); process.exit(fail ? 1 : 0);
