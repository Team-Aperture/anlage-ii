/* The fire behind L-UX. In Kapitel 3 the player can ask „Brennt das hinter
   dir?" — „Schon seit vorhin." … „Doch." Nothing more is said there. A player
   who asked finds the report filed on AGN-H3R's shelf in Kapitel 8, once:
   „Aus." — „Seit vorhin." — filed under V. A player who did not, never sees it. */
const H = require('./helpers');
const { check, finish } = H.checker('lux_fire');
const saved = p => p.evaluate(() => JSON.parse(localStorage.getItem('ka2_save_v1')));
const hist = p => p.evaluate(() => GameEngine.dialogue.history().map(l => l.text));
const drainAll = async p => { await H.drain(p); await p.waitForTimeout(350); await H.drain(p); };
const shelf = async p => { await p.locator('#sceneHotspots [aria-label="Aktenregal"]').first().click({ force: true }); await p.waitForTimeout(200); await drainAll(p); };
const cards = async p => (await hist(p)).filter(t => /STÖRUNGSMELDUNG: BRAND/.test(t)).length;

async function reply(b, label) {
  const r = await H.open(b, '/chapter3/chapter3.html', H.save({ chaptersCompleted: H.done(3) }));
  await r.p.waitForTimeout(2200);
  for (let i = 0; i < 40 && !(await r.p.locator('#choiceOverlay.visible .choice-btn').count()); i++) { await H.drain(r.p); await r.p.waitForTimeout(150); }
  await r.p.locator('#choiceOverlay .choice-btn', { hasText: label }).first().click();
  await r.p.waitForTimeout(150);
  return r;
}

(async () => {
  const b = await H.launch();

  console.log('\n[A] Kapitel 3: asking about the fire is remembered — at once, not only after the lines');
  { const { ctx, p, errs } = await reply(b, 'Brennt das');
    check((await saved(p)).flags.lux_fire === true, '  lux_fire is in the save while L-UX is still answering');
    await drainAll(p);
    check((await hist(p)).includes('„Schon seit vorhin."'), '  (and the exchange plays as before)');
    check(errs.length === 0, '  no page errors ' + errs.join(';')); await ctx.close(); }
  { const { ctx, p, errs } = await reply(b, 'Bist du L-UX');
    check(!(await saved(p)).flags.lux_fire, '  another reply sets nothing');
    check(errs.length === 0, '  no page errors'); await ctx.close(); }

  console.log('\n[B] Kapitel 8: the report is on the shelf — once');
  { const { ctx, p, errs } = await H.open(b, '/chapter8/chapter8.html', H.save({ chaptersCompleted: H.done(8), flags: { lux_fire: true } }));
    await p.waitForTimeout(2600); await H.settled(p); await drainAll(p); await p.waitForTimeout(300); await drainAll(p);
    await shelf(p);
    const h = await hist(p);
    check(h.some(t => /Manchmal dauert eine Akte ein Jahr/.test(t)), '  the shelf still describes itself first');
    check(h.includes('„Aus."') === false && h.some(t => /Kürzel: „Aus\."/.test(t)) && h.some(t => /„Seit vorhin\."/.test(t)) && h.includes('„Wie vorhin."'), '  then the card: „Aus." — „Seit vorhin." — filed under V');
    check((await saved(p)).flags.lux_fire_filed === true, '  and it is latched');
    await shelf(p);
    check(await cards(p) === 1, '  the next look at the shelf does not repeat it');
    await p.reload(); await p.waitForTimeout(2600); await H.settled(p); await drainAll(p); await p.waitForTimeout(300); await drainAll(p);
    await shelf(p);
    check(await cards(p) === 0, '  nor does a reload');
    check(errs.length === 0, '  no page errors ' + errs.join(';')); await ctx.close(); }

  console.log('\n[C] without the question in Kapitel 3 there is no card');
  { const { ctx, p, errs } = await H.open(b, '/chapter8/chapter8.html', H.save({ chaptersCompleted: H.done(8) }));
    await p.waitForTimeout(2600); await H.settled(p); await drainAll(p); await p.waitForTimeout(300); await drainAll(p);
    await shelf(p);
    check(await cards(p) === 0 && (await hist(p)).some(t => /Manchmal dauert eine Akte ein Jahr/.test(t)), '  the shelf says only what it always said');
    check(!(await saved(p)).flags.lux_fire_filed, '  nothing latched');
    check(errs.length === 0, '  no page errors'); await ctx.close(); }

  await b.close(); finish();
})();
