/* The Zieldaten come from the Zentralsystem, never from the game's files.
   The suite runs against the local Zentralsystem (tests/tools/zentral-local.js)
   with SYNTHETIC coordinates; the production value is not in this repository.
   Every place that shows the coordinates must show the one string the server
   hands out — on the Chapter 8 card, through its copy button, on the title
   (once), and in the chamber — and only after a real, server-checked board. */
'use strict';
const H = require('./helpers');
const { check, finish } = H.checker('coords');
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
async function title(p) {
  await p.goto(H.BASE + '/index.html'); await p.waitForTimeout(1500); await p.keyboard.press('Escape'); await p.waitForTimeout(1500);   // past the boot
  return p.evaluate(() => document.body.innerText);
}

(async () => {
  const b = await H.launch();
  const { pool, coords: want } = await H.zentralPool();

  console.log('\n[A] the game itself cannot produce the coordinates');
  { const { ctx, p, errs } = await H.open(b, '/index.html', H.save({ chaptersCompleted: H.ALL, flags: { zieldaten: true } }));
    await p.waitForTimeout(800);
    const r = await p.evaluate(() => ({
      rebuild: typeof (GameEngine.calibration || {}).reconstructMain,
      direct: GameEngine.state.zieldaten(),
      status: GameEngine.zentral.status(),
    }));
    check(r.rebuild === 'undefined', '  no reconstruction function in the engine');
    check(r.direct === '', '  a finished save alone reads back nothing');
    check(r.status === 'neu', '  …and is asked to confirm in Sektor 08 (status "neu")');
    check(errs.length === 0, '  no page errors'); await ctx.close(); }

  console.log('\n[B] Kapitel 8: a server-checked board earns them; card, copy button and title agree');
  { const { ctx, p, errs } = await H.open(b, '/chapter8/chapter8.html', H.save({ chaptersCompleted: H.done(8) }));
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: H.BASE });
    await toBoard(p);
    const sol = H.ticketItem(pool, (await saved(p)).ch8_progress.inst.ticket).sol;
    const nearly = sol.slice(); [nearly[3], nearly[8]] = [nearly[8], nearly[3]];
    await p.evaluate(pos => { const s = JSON.parse(localStorage.getItem('ka2_save_v1')); s.ch8_progress.pos = pos; localStorage.setItem('ka2_save_v1', JSON.stringify(s)); }, { board: nearly, rot: sol.map(() => 0) });
    await p.reload({ waitUntil: 'domcontentloaded' }); await toBoard(p);
    await tile(p, 3); await tile(p, 8); await p.waitForTimeout(400);
    for (let i = 0; i < 40 && !(await p.locator('#chapterComplete:not(.hidden) .cc-coords-value:not(.zd-wait)').count()); i++) { await H.drain(p); await p.waitForTimeout(300); }
    await p.waitForTimeout(600);
    const shown = (await p.locator('#chapterComplete .cc-coords-value').innerText()).trim();
    check(shown === want, '  the Chapter 8 card shows exactly the string the server handed out');
    check(/BESTÄTIGT/.test(await p.locator('#ccState').innerText()), '  STATUS: BESTÄTIGT');
    await p.locator('#ccCopy').click(); await p.waitForTimeout(300);
    const clip = await p.evaluate(() => navigator.clipboard.readText().catch(() => ''));
    check(clip === want, '  [ KOORDINATEN KOPIEREN ] copies exactly that string');
    const sv = await saved(p);
    check(!!(sv.zentral && sv.zentral.schluessel) && !JSON.stringify(sv).includes(want), '  the save keeps the key, never the coordinates');
    const body = await title(p);
    check(body.split(want).length - 1 === 1, '  the title shows them, once');
    check(errs.length === 0, '  no page errors ' + errs.join(';')); await ctx.close(); }

  console.log('\n[C] Kapitel 9 confirms the same place; the title labels it EXTERN BESTÄTIGT');
  { const sv = H.save({ chaptersCompleted: H.ALL, signalsFound: H.SIG, flags: { truth_revealed: true, zieldaten: true }, zentral: { schluessel: await H.schluessel() } });
    const { ctx, p, errs } = await H.open(b, '/chapter9/chapter9.html', sv);
    await p.waitForTimeout(3000); await H.settled(p); await H.drain(p); await p.waitForTimeout(600); await H.drain(p);
    await p.locator('.choice-btn', { hasText: 'ZIELDATEN' }).first().click({ force: true });
    for (let i = 0; i < 20 && !(await p.locator('#evBody').innerText().catch(() => '')).includes(want); i++) await p.waitForTimeout(200);
    check((await p.locator('#evBody').innerText()).includes(want), '  the chamber shows the same string');
    const body = await title(p);
    check(/EXTERN BESTÄTIGT/.test(body) && body.split(want).length - 1 === 1, '  the title: one set, labelled EXTERN BESTÄTIGT');
    check(errs.length === 0, '  no page errors ' + errs.join(';')); await ctx.close(); }

  await b.close(); finish();
})();
