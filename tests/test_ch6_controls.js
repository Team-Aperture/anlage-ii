/* Chapter 6, Diagnosestufe 2 (a beta tester needed outside help here): the
   stage now says what it is after — WHEN the box switches and HOW — and each
   control pair is read back in the panel: both runs, the changed position
   marked, each run tagged against rule 1, and what that means. The rule
   itself is never named. */
'use strict';
const H = require('./helpers');
const { check, finish } = H.checker('ch6_controls');
const saved = p => p.evaluate(() => JSON.parse(localStorage.getItem('ka2_save_v1')));
const hs = async (p, aria) => { await p.locator(`#sceneHotspots [aria-label="${aria}"]`).first().click({ force: true }); await p.waitForTimeout(250); };
const drained = async p => { for (let i = 0; i < 4; i++) { await H.drain(p); await p.waitForTimeout(200); } };
const PERMS = { pa:[1,2,0], pb:[2,0,1], pc:[2,1,0], pd:[1,0,2], pe:[0,2,1] };   // as in chapter6.js

(async () => {
  const b = await H.launch();
  const { ctx, p, errs } = await H.open(b, '/chapter6/chapter6.html', H.save({ chaptersCompleted: H.done(6) }));
  await p.waitForTimeout(2500); await H.settled(p); await drained(p);
  await hs(p, 'Blackbox bedienen'); await drained(p);
  // straight to stage 2 with the instance the game rolled
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('ka2_save_v1')); s.ch6_progress.phase = 2; localStorage.setItem('ka2_save_v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(2500); await H.settled(p); await drained(p);
  await hs(p, 'Blackbox bedienen'); await drained(p);
  const rule = (await saved(p)).ch6_progress.rule;
  const permSrc = await p.evaluate(() => null);
  console.log('\n[A] the stage says what it is after');
  const body = await p.locator('#bbModal, .bb-card, [id*=bb]').first().innerText().catch(() => '');
  check(/wann/i.test(body) && /wie er dann umstellt/i.test(body), '  "wann … und wie er dann umstellt" is on the panel');

  console.log('\n[B] every kind of control pair is read back and judged correctly');
  let shown = 0, right = 0, marked = 0;
  for (const k of ['order', 'kind', 'dupe', 'count', 'kind', 'kind']) {
    await p.locator(`[data-act="hyp"][data-k="${k}"]`).click(); await p.waitForTimeout(150); await drained(p);
    const r = await p.evaluate(() => {
      const box = document.querySelector('.bb-ctrl'); if (!box) return null;
      return { cap: box.querySelector('.bb-cap').textContent, tags: [...box.querySelectorAll('.bb-ctrl-tag')].map(t => t.textContent),
               marks: box.querySelectorAll('.bb-cg.changed').length, verdict: box.querySelector('.bb-hypo-note').textContent };
    });
    if (!r) continue; shown++;
    const st = (await saved(p)).ch6_progress.tests.slice(-2);
    const same = st.map(t => { const q = PERMS[rule.p1] || null; return q ? JSON.stringify([t.inp[q[0]], t.inp[q[1]], t.inp[q[2]]]) === JSON.stringify(t.out) : null; });
    const tagsOk = same.every(x => x === null) || same.every((x, i) => (x ? 'WIE REGEL 1' : 'ANDERS') === r.tags[i]);
    const vOk = (r.tags[0] === r.tags[1]) === /schaltet nichts um/.test(r.verdict);
    if (tagsOk && vOk) right++;
    if (r.marks >= 1 && /GEÄNDERT: STELLE \d/.test(r.cap)) marked++;
  }
  check(shown === 6, `  a readout after every control pair (${shown}/6)`);
  check(right === 6, `  tags and verdict match what the runs did (${right}/6)`);
  check(marked === 6, `  the changed position is named and marked (${marked}/6)`);
  check(!/(rund|round|Stelle 1 ist|erste Stelle)/i.test(await p.locator('.bb-ctrl').innerText()), '  the readout never names the rule');
  check(errs.length === 0, '  no page errors ' + errs.join(';'));
  await ctx.close(); await b.close(); finish();
})();
