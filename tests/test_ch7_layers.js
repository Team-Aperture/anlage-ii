/* Chapter 7 played through in the real page with the harder stations:
   the doors are read from the drawings (a plaque-reader is refused with the
   real fault), the wiring is measured, the Riegelbank is mapped by pressing
   each switch once (moves can be two bolts) and then solved, the exits are
   read from the drawings. FAX-N's three anchor lines differ, and the sector
   reaches its end card. */
'use strict';
const H = require('./helpers');
const { check, finish } = H.checker('ch7_layers');
const hist = p => p.evaluate(() => GameEngine.dialogue.history().map(l => l.text));
const act = async (p, sel) => { await p.locator(`#vxModal ${sel}`).first().click(); await p.waitForTimeout(60); };
const hs = async (p, aria) => { for (let i = 0; i < 6 && !(await p.locator('#vxModal:not(.hidden)').count()); i++) {
  await p.locator(`#sceneHotspots [aria-label="${aria}"]`).first().click({ force: true }); await p.waitForTimeout(250); await H.drain(p); } await H.drain(p); };
const drained = async p => { for (let i = 0; i < 4; i++) { await H.drain(p); await p.waitForTimeout(250); } };

(async () => {
  const b = await H.launch();
  const { ctx, p, errs } = await H.open(b, '/chapter7/chapter7.html', H.save({ chaptersCompleted: H.done(7) }));
  await p.waitForTimeout(2500);
  await p.locator('#fcButton').click(); await p.waitForTimeout(3500); await drained(p);

  console.log('\n[A] DREI TÜREN — the plaque misleads, the drawing decides');
  await hs(p, 'Die drei Türen prüfen');
  const doors = await p.evaluate(() => [...document.querySelectorAll('#vxModal [data-act="door"]')].map(d => ({
    drawn: !!d.querySelector('.vx-m-bolt.in') && !!d.querySelector('.vx-m-cable.ok') && !!d.querySelector('.vx-m-hinge.ok'),
    plate: [...d.querySelectorAll('.vx-plate b')].map(x => x.textContent).join() === 'ZURÜCKGEZOGEN,ANGESCHLOSSEN,GEFETTET' })));
  check(doors.filter(d => d.drawn).length === 1, '  exactly one drawing passes');
  check(!(await hist(p)).some(t => /Compare the latch position/.test(t)), '  V-TGM no longer reads the answer out');
  const plateDoor = doors.findIndex(d => d.plate);
  check(plateDoor >= 0 && !doors[plateDoor].drawn, '  the one all-fine plaque hangs on a door whose drawing fails');
  await act(p, `[data-act="door"][data-i="${plateDoor}"]`);
  check(/TÜR ÖFFNET NICHT — /.test(await p.locator('#vxStatus').innerText()), `  believing it: "${await p.locator('#vxStatus').innerText()}"`);
  await drained(p);
  await act(p, `[data-act="door"][data-i="${doors.findIndex(d => d.drawn)}"]`); await drained(p);
  check((await hist(p)).includes('„Genau so."'), '  the drawn door opens: „Genau so."');

  console.log('\n[B] SCHALTBILD — measured, not read');
  await hs(p, 'Schaltbild und Verkabelung prüfen');
  const st = await p.evaluate(() => ({
    real: [...document.querySelectorAll('.vx-schema.real .vx-map')].map(m => m.classList.contains('hidden-route') ? null : +m.querySelector('span:last-child').textContent.slice(1) - 1),
    want: document.querySelector('.vx-target b').textContent.match(/T\d/g).map(x => +x.slice(1) - 1) }));
  check(st.real.filter(x => x !== null).length === 1, '  one readable route');
  const lit = () => p.evaluate(() => [...document.querySelectorAll('.vx-term')].map((e, i) => e.classList.contains('live') ? i : -1).filter(i => i >= 0));
  const tagOf = [];
  for (let s = 0; s < 4; s++) { await act(p, `.vx-sw[data-i="${s}"]`); tagOf[s] = (await lit())[0]; await act(p, `.vx-sw[data-i="${s}"]`); }
  const v = st.real.findIndex(x => x !== null), a = st.real[v], partner = tagOf[v];
  check(partner !== a, '  the readable switch lights its lamp under another tag: the swapped pair');
  const termOf = s => tagOf[s] === a ? partner : tagOf[s] === partner ? a : tagOf[s];
  for (let s = 0; s < 4; s++) if (st.want.includes(termOf(s))) await act(p, `.vx-sw[data-i="${s}"]`);
  await act(p, '[data-act="wire-commit"]'); await drained(p);
  const h2 = await hist(p);
  check(h2.includes('„Siehst du."') && h2.includes('„Die auch."') && !h2.includes('„Damit jemand merkt, dass er nur aufs Schild geschaut hat."', h2.indexOf('„Siehst du."')), '  released: „Siehst du." and the new exchange („Die auch.")');

  console.log('\n[C] RIEGELBANK — map each switch once, then combine');
  await hs(p, 'Riegelbank bedienen');
  const state = () => p.evaluate(() => [...document.querySelectorAll('.vx-latchrow')[1].querySelectorAll('.vx-latch')].map(e => e.classList.contains('open')));
  const target = await p.evaluate(() => [...document.querySelectorAll('.vx-latchrow')[0].querySelectorAll('.vx-latch')].map(e => e.classList.contains('open')));
  const moves = [];
  for (let s = 0; s < 4; s++) { const b0 = await state(); await act(p, `[data-act="latch"][data-i="${s}"]`); const b1 = await state();
    moves[s] = b0.map((x, i) => x !== b1[i] ? i : -1).filter(i => i >= 0); await act(p, `[data-act="latch"][data-i="${s}"]`); }
  check(moves.map(m => m.length).sort().join() === '1,2,2,2', `  three switches move two bolts, one moves one (${moves.map(m => m.length)})`);
  let sol = -1; for (let x = 0; x < 16; x++) { const st2 = [false, false, false, false]; for (let s = 0; s < 4; s++) if (x >> s & 1) moves[s].forEach(i => { st2[i] = !st2[i]; });
    if (st2.every((y, i) => y === target[i])) { sol = x; break; } }
  const n = [0, 1, 2, 3].filter(s => sol >> s & 1);
  check(n.length >= 2, `  the target takes ${n.length} presses`);
  for (const s of n) await act(p, `[data-act="latch"][data-i="${s}"]`);
  await act(p, '[data-act="latch-commit"]'); await drained(p);
  check((await hist(p)).includes('„Den hab ich gern gebaut."'), '  released: „Den hab ich gern gebaut."');

  console.log('\n[D] the crash, the report, the exits');
  for (let i = 0; i < 20 && !(await p.locator('#intClose').isVisible().catch(() => false)); i++) { await p.waitForTimeout(500); await H.drain(p); }
  await p.locator('#intClose').click(); await p.waitForTimeout(300); await drained(p);
  const h4 = await hist(p);
  check(!h4.includes('„Das System sagt auch, die Lampe sei aus."') && h4.includes('„Von einem System, das mich nicht sieht."'), '  the lamp joke is made once');
  await hs(p, 'Echtheitsprüfung durchführen');
  const ex = await p.evaluate(() => [...document.querySelectorAll('#vxModal [data-act="exit"]')].map(d =>
    !!d.querySelector('.vx-m-bolt.in') && !!d.querySelector('.vx-m-cable.ok') && !!d.querySelector('.vx-m-hinge.ok')));
  check(ex.filter(Boolean).length === 1 && !(await p.locator('#vxModal .vx-plate').count()), '  one drawing passes, and there are no plaques at all');
  check(!/SCHALTER/.test(await p.locator('#vxStatus').innerText()), '  no leftover status');
  await act(p, `[data-act="exit"][data-i="${ex.indexOf(true)}"]`);
  for (let i = 0; i < 12 && !(await p.locator('#chapterComplete:not(.hidden)').count()); i++) { await p.waitForTimeout(400); await H.drain(p); }
  check(await p.locator('#chapterComplete:not(.hidden)').count() === 1, '  the sector reaches its end card');
  check(errs.length === 0, '  no page errors ' + errs.join(';'));
  await ctx.close(); await b.close(); finish();
})();
