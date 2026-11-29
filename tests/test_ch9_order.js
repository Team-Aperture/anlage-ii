/* Chapter 9: the receiver is the brightest thing in the room and is often the
   first one touched. Synchronising it ends the investigation (the room is
   cleared for the confrontation), so it only lines up once the three records
   have been read — they carry the timestamps, and R-3MI's deflections in them
   are what the warning needs behind it. Saves already past the sync are
   untouched. */
'use strict';
const H = require('./helpers');
const { check, finish } = H.checker('ch9_order');
const cp = { act: 2, records: {}, signalDone: false, facedFirst: null, asked: {}, consoleSeen: false, burstSeen: false, optional: {} };
const hist = p => p.evaluate(() => GameEngine.dialogue.history().map(l => l.text));
const hs = async (p, aria) => { await p.locator(`#sceneHotspots [aria-label="${aria}"]`).first().click({ force: true }); await p.waitForTimeout(250); };
const drained = async p => { for (let i = 0; i < 4; i++) { await H.drain(p); await p.waitForTimeout(200); } };

(async () => {
  const b = await H.launch();
  const { ctx, p, errs } = await H.open(b, '/chapter9/chapter9.html', H.save({ chaptersCompleted: H.ALL, signalsFound: H.SIG, ch9_progress: cp }));
  await p.waitForTimeout(2500); await H.settled(p); await drained(p);

  console.log('\n[A] the receiver first: it will not line up yet, and says why');
  await hs(p, 'Signalempfänger'); await drained(p);
  check(await p.locator('#sgSync').isDisabled(), '  [ SYNCHRONISIEREN ] is off');
  check(/KEINE REFERENZ — AKTEN 0 \/ 3/.test(await p.locator('#sgStatus').innerText()), `  status: "${await p.locator('#sgStatus').innerText()}"`);
  const h = await hist(p);
  check(h.some(t => /records in this room carry the timestamps/.test(t)) && h.some(t => /Ist bestimmt nur Rauschen/.test(t)), '  V-TGM names the reference, R-3MI changes the subject');
  await p.locator('#sgSync').click({ force: true }); await p.waitForTimeout(2200);
  check(!(await hist(p)).some(t => /er autorisiert dich/.test(t)) && await p.locator('#sceneHotspots [aria-label="Rangierfeld"]').count() === 1, '  a forced press does nothing; the room is still there');
  await p.locator('[data-act="sg-close"]').click(); await p.waitForTimeout(300);

  console.log('\n[B] the three records, then the receiver lines up and the warning plays');
  for (const r of ['Autorisierungsakte', 'Rangierfeld', 'Leitwegtafel']) {
    await hs(p, r); await drained(p);
    await p.locator('[data-act="ev-close"]').click(); await p.waitForTimeout(250); await drained(p);
  }
  await hs(p, 'Signalempfänger'); await drained(p);
  check(!(await p.locator('#sgSync').isDisabled()) && /KOHÄRENZ: —/.test(await p.locator('#sgStatus').innerText()), '  after all three: [ SYNCHRONISIEREN ] is on');
  await p.locator('#sgSync').click(); await p.waitForTimeout(2600); await drained(p);
  check((await hist(p)).some(t => /er autorisiert dich/.test(t)), '  the warning plays');
  check(errs.length === 0, '  no page errors ' + errs.join(';'));
  await ctx.close();

  console.log('\n[C] when the radios break through, all seven guests are heard');
  { const src = H.fs.readFileSync(H.path.join(H.ROOT, 'chapter9/chapter9.js'), 'utf8');
    const burst = src.slice(src.indexOf('const BURST = ['), src.indexOf('];', src.indexOf('const BURST = [')));
    const who = [...burst.matchAll(/speaker:'([^']+)'/g)].map(m => m[1]);
    const guests = ['F-RØ5CHI', 'L-UX', 'B-RADF1SH', 'T-FLON14', 'ASP-1024', 'FAX-N', 'AGN-H3R'];
    check(guests.every(g => who.includes(g)) && who.length === 7, `  seven voices, one per sector (${who.join(', ')})`);
    check(/Alle sieben auf einmal/.test(src) && !/Alle fünf auf einmal/.test(src), '  and the line before them says „Alle sieben"'); }
  await b.close(); finish();
})();
