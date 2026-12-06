/* The real Zieldaten are in. This file never names them: the repository is
   served with the game, and the coordinates must not be one Ctrl+F away (see
   COORDS.md). Instead every place that shows them must show the one string
   the calibration fragments rebuild — in coordinate form, not the old
   placeholder — on the Chapter 8 card, through its copy button, on the title
   (once), and in the chamber. */
'use strict';
const H = require('./helpers');
const { check, finish } = H.checker('coords');
const FORM = /^N \d{2}° \d{2}\.\d{3} · E \d{3}° \d{2}\.\d{3}$/;
const saved = p => p.evaluate(() => JSON.parse(localStorage.getItem('ka2_save_v1')));
const hs = async (p, aria) => { await p.locator(`#sceneHotspots [aria-label="${aria}"]`).first().click({ force: true }); await p.waitForTimeout(150); };
const tile = (p, s) => p.locator(`.rk-tile[data-slot="${s}"]`).click();
async function toBoard(p) {
  await p.waitForTimeout(3000); await H.settled(p); await H.drain(p); await p.waitForTimeout(300); await H.drain(p);
  await hs(p, 'Rekonstruktionstisch'); await H.drain(p);
  const go = p.locator('.choice-btn', { hasText: 'Fragmente sichten' });
  if (await go.count()) { await go.click(); await p.waitForTimeout(200); }
  for (let i = 0; i < 6; i++) { await H.drain(p); await p.waitForTimeout(200); }
  if (!(await p.locator('#rkModal:not(.hidden)').count())) { await hs(p, 'Rekonstruktionstisch'); await H.drain(p); }
  const on = p.locator('.choice-btn', { hasText: 'Weiter rekonstruieren' });   // mid-reconstruction: carry on
  if (await on.count()) { await on.click(); await p.waitForTimeout(200); }
}

(async () => {
  const b = await H.launch();
  let want = '';

  console.log('\n[A] the fragments rebuild a real coordinate');
  { const { ctx, p, errs } = await H.open(b, '/index.html', H.save({}));
    await p.waitForTimeout(800);
    want = await p.evaluate(() => GameEngine.calibration.reconstructMain());
    check(FORM.test(want) && !/^N 00° 00\.000/.test(want), '  the eight fragments give one coordinate in the game\'s format (not the placeholder)');
    check(errs.length === 0, '  no page errors'); await ctx.close(); }

  console.log('\n[B] Kapitel 8: the card shows it, the copy button copies it, the title shows it once');
  { const { ctx, p, errs } = await H.open(b, '/chapter8/chapter8.html', H.save({ chaptersCompleted: H.done(8) }));
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: H.BASE });
    await toBoard(p);
    const inst = (await saved(p)).ch8_progress.inst;
    const nearly = inst.sol.slice(); [nearly[3], nearly[8]] = [nearly[8], nearly[3]];
    await p.evaluate(pos => { const s = JSON.parse(localStorage.getItem('ka2_save_v1')); s.ch8_progress.pos = pos; localStorage.setItem('ka2_save_v1', JSON.stringify(s)); }, { board: nearly, rot: inst.sol.map(() => 0) });
    await p.reload({ waitUntil: 'domcontentloaded' }); await toBoard(p);
    await tile(p, 3); await tile(p, 8); await p.waitForTimeout(400);
    for (let i = 0; i < 40 && !(await p.locator('#chapterComplete:not(.hidden) .cc-coords-value').count()); i++) { await H.drain(p); await p.waitForTimeout(300); }
    const shown = (await p.locator('#chapterComplete .cc-coords-value').innerText()).trim();
    check(shown === want, '  the Chapter 8 card shows exactly the rebuilt string');
    await p.locator('#ccCopy').click(); await p.waitForTimeout(300);
    const clip = await p.evaluate(() => navigator.clipboard.readText().catch(() => ''));
    check(clip === want, '  [ KOORDINATEN KOPIEREN ] copies exactly that string');
    await p.goto(H.BASE + '/index.html'); await p.waitForTimeout(1500); await p.keyboard.press('Escape'); await p.waitForTimeout(900);   // past the boot
    const body = await p.evaluate(() => document.body.innerText);
    check(body.split(want).length - 1 === 1, '  the title shows it, once');
    check(errs.length === 0, '  no page errors ' + errs.join(';')); await ctx.close(); }

  console.log('\n[C] Kapitel 9 confirms the same place; the title labels it EXTERN BESTÄTIGT');
  { const sv = H.save({ chaptersCompleted: H.ALL, signalsFound: H.SIG, flags: { truth_revealed: true, zieldaten: true } });
    const { ctx, p, errs } = await H.open(b, '/chapter9/chapter9.html', sv);
    await p.waitForTimeout(3000); await H.settled(p); await H.drain(p); await p.waitForTimeout(600); await H.drain(p);
    await p.locator('.choice-btn', { hasText: 'ZIELDATEN' }).first().click({ force: true }); await p.waitForTimeout(500);
    check((await p.locator('#evBody').innerText()).includes(want), '  the chamber shows the same string');
    await p.goto(H.BASE + '/index.html'); await p.waitForTimeout(1500); await p.keyboard.press('Escape'); await p.waitForTimeout(900);   // past the boot
    const body = await p.evaluate(() => document.body.innerText);
    check(/EXTERN BESTÄTIGT/.test(body) && body.split(want).length - 1 === 1, '  the title: one set, labelled EXTERN BESTÄTIGT');
    check(errs.length === 0, '  no page errors ' + errs.join(';')); await ctx.close(); }

  await b.close(); finish();
})();
