/* Chapter 7: every station shares one status line. Opening a station must
   not show the previous station's last message — the Riegelbank's lying
   „SCHALTER 3 BETÄTIGT." used to sit under the three exits of the
   Echtheitsprüfung. The lies are the sector's; a stale line is not one. */
'use strict';
const H = require('./helpers');
const { check, finish } = H.checker('ch7_status');
const cp = { act: 5, fakeCompleteSeen: true, metFaxn: true, anchors: { labels: true, displays: true, actions: true }, bsodSeen: true, integritySeen: true, sigFound: false, luxSeen: false };

(async () => {
  const b = await H.launch();
  console.log('\n[A] the exits open with a clean status line');
  { const { ctx, p, errs } = await H.open(b, '/chapter7/chapter7.html', H.save({ chaptersCompleted: H.done(7), ch7_progress: cp }));
    await p.waitForTimeout(2000); await H.settled(p); await H.drain(p); await p.waitForTimeout(500); await H.drain(p);
    await p.evaluate(() => { document.getElementById('vxStatus').textContent = 'SCHALTER 3 BETÄTIGT.'; });   // what the Riegelbank leaves behind
    await p.locator('#sceneHotspots [aria-label="Echtheitsprüfung durchführen"]').first().click({ force: true });
    await p.waitForTimeout(300); await H.drain(p); await p.waitForTimeout(200);
    check(await p.locator('#vxModal:not(.hidden) [data-act="exit"]').count() === 3, '  (the Echtheitsprüfung is open)');
    const st = (await p.locator('#vxStatus').innerText()).trim();
    check(!/SCHALTER/.test(st), `  no leftover from the Riegelbank (status: "${st}")`);
    check(errs.length === 0, '  no page errors ' + errs.join(';')); await ctx.close(); }
  await b.close(); finish();
})();
