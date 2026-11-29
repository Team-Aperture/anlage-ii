/* Kapitel 5, 14-I STRECKENABNAHME. A beta tester brute-forced the
   certification: nothing on the terminal connected it with the route log.
   The log is now on the panel, and a wrong certification says how many
   sections do not match (T-FLON14 used to say „Einer davon stimmt nicht"
   even when two were wrong) — never which. */
'use strict';
const H = require('./helpers');
const { check, finish } = H.checker('ch5_terminal');
const LOG = [
  { code: '14-D // ABZWEIG', text: 'HAUPTTRASSE ERREICHT.' }, { code: '14-E // SCHALTGALERIE', text: 'FERNRELAIS 14-G AKTIV.' },
  { code: '14-F // TIEFSCHACHT', text: 'ABSTIEG FREI.' }, { code: '14-G // VERSORGUNG', text: 'ÜBERGANG STABIL.' },
  { code: '14-H // MARKIERUNG', text: 'ROUTENFREMDES ELEMENT FESTGESTELLT.' } ];
const cp = { beat: '14-I', branch: 'haupt', metTflon: true, relay: true, crossing: true, marker: true, sigFound: false, restSeen: true, webGags: 0, gags: {}, log: LOG, hints: {} };
const OK = { DE: 'HAUPTTRASSE', EF: 'ABSTIEG TIEFSCHACHT', FG: 'VERSORGUNGSGANG', GH: 'WARTUNGSSTEG (INSTANDGESETZT)', HI: 'MARKIERTE TRASSE' };
const BAD = { DE: 'ALTE NEBENTRASSE', EF: 'SEITENSTOLLEN 14-F/2' };
const hist = p => p.evaluate(() => GameEngine.dialogue.history().map(l => l.text));
const drained = async p => { for (let i = 0; i < 4; i++) { await H.drain(p); await p.waitForTimeout(200); } };
const pick = (p, seg, val) => p.locator(`[data-act="tm-pick"][data-seg="${seg}"][data-val="${val}"]`).click();

(async () => {
  const b = await H.launch();
  const { ctx, p, errs } = await H.open(b, '/chapter5/chapter5.html', H.save({ chaptersCompleted: H.done(5), ch5_progress: cp }));
  await p.waitForTimeout(2500); await H.settled(p); await drained(p);
  await p.locator('#sceneHotspots [aria-label="Streckenterminal bedienen"]').first().click({ force: true }); await p.waitForTimeout(300); await drained(p);

  console.log('\n[A] the route log is on the terminal');
  const rows = await p.evaluate(() => [...document.querySelectorAll('.tm-log li')].map(li => li.textContent.replace(/\s+/g, ' ').trim()));
  check(rows.length === 5 && /HAUPTTRASSE ERREICHT/.test(rows[0]) && /ROUTENFREMDES ELEMENT/.test(rows[4]), `  all five entries, in order (${rows.length})`);

  console.log('\n[B] two sections wrong: the count is said, not the sections');
  for (const [seg, val] of Object.entries({ ...OK, ...BAD })) await pick(p, seg, val);
  await p.locator('[data-act="tm-commit"]').click(); await p.waitForTimeout(250);
  const st = await p.locator('#stStatus, .puzzle-status').first().innerText();
  check(/ZWEI VON 5 ABSCHNITTEN STIMMEN NICHT/i.test(st), `  status: "${st}"`);
  await drained(p);
  const h = await hist(p);
  check(h.includes('„Zwei davon stimmen nicht."') && !h.includes('„Einer davon stimmt nicht."'), '  T-FLON14: „Zwei davon stimmen nicht." — no longer „Einer"');
  check(h.some(t => /Steht in eurem Protokoll/.test(t)), '  …and points at the protocol');

  console.log('\n[C] one wrong, then right');
  await pick(p, 'DE', OK.DE); await p.locator('[data-act="tm-commit"]').click(); await p.waitForTimeout(250);
  check(/EIN VON 5 ABSCHNITTEN STIMMT NICHT/i.test(await p.locator('#stStatus, .puzzle-status').first().innerText()), '  "EIN VON 5 ABSCHNITTEN STIMMT NICHT"');
  await drained(p);
  await pick(p, 'EF', OK.EF); await p.locator('[data-act="tm-commit"]').click(); await p.waitForTimeout(400);
  for (let i = 0; i < 20 && !(await p.locator('#chapterComplete:not(.hidden)').count()); i++) { await H.drain(p); await p.waitForTimeout(300); }
  check(await p.locator('#chapterComplete:not(.hidden)').count() === 1, '  the walked route is certified and the sector completes');
  check(errs.length === 0, '  no page errors ' + errs.join(';'));
  await ctx.close(); await b.close(); finish();
})();
