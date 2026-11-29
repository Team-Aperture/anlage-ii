/* A beta tester found the Archivarm in Sektor 08 half hidden behind a shelf
   stack: its highlight and its label sat under a decorative prop. Every
   clickable object in every sector's room must be on top where it is
   clicked — its centre and its label take the pointer, while pointed at.
   Checked in each sector's revisit room (all objects present, no intro in
   the way) and in the unregistered chamber. */
'use strict';
const H = require('./helpers');
const { check, finish } = H.checker('hotspots_front');

(async () => {
  const b = await H.launch();
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {   // Sektor 00 draws its room without scene props
    const sv = n === 9 ? H.save({ chaptersCompleted: H.ALL, signalsFound: H.SIG }) : H.save({ chaptersCompleted: H.done(9) });
    const { ctx, p, errs } = await H.open(b, `/chapter${n}/chapter${n}.html`, sv);
    await p.waitForTimeout(2500); await H.settled(p);
    for (let i = 0; i < 6; i++) { await H.drain(p); await p.waitForTimeout(250); }
    // each object as the player meets it: pointed at, highlight and label up
    const targets = await p.evaluate(() => [...document.querySelectorAll('#sceneHotspots [aria-label]')]
      .map(e => ({ aria: e.getAttribute('aria-label'), q: e.getBoundingClientRect().toJSON(), vis: getComputedStyle(e).visibility }))
      .filter(t => t.q.width > 4 && t.q.height > 4 && t.vis !== 'hidden'));
    const covered = [];
    for (const t of targets) {
      const cx = t.q.left + t.q.width / 2, cy = t.q.top + t.q.height / 2;
      if (cx < 0 || cy < 0 || cx > 1280 || cy > 800) continue;
      await p.mouse.move(cx, cy); await p.waitForTimeout(140);
      const hit = await p.evaluate(({ aria }) => {
        // decoration ignores the pointer, so a plain hit test looks straight
        // through it; make it pickable for the test so paint order decides
        const st = document.createElement('style'); st.textContent = '#sceneHotspots * { pointer-events: auto !important; }';
        document.head.appendChild(st);
        const e = [...document.querySelectorAll('#sceneHotspots [aria-label]')].find(x => x.getAttribute('aria-label') === aria);
        const out = [];
        const pts = []; const q = e.getBoundingClientRect(); pts.push([q.left + q.width / 2, q.top + q.height / 2, 'centre']);
        const lab = e.querySelector('.prop-label, .hotspot-label'); if (lab) { const l = lab.getBoundingClientRect(); if (l.width) pts.push([l.left + l.width / 2, l.top + l.height / 2, 'label']); }
        for (const [x, y, what] of pts) {
          const top = document.elementFromPoint(x, y);
          if (top && top !== e && !e.contains(top) && top.closest('#sceneHotspots'))
            out.push(`${what} under ${(top.closest('[aria-label]') && top.closest('[aria-label]').getAttribute('aria-label')) || 'decoration'}`);
        }
        st.remove();
        return out;
      }, { aria: t.aria });
      if (hit.length) covered.push(t.aria + ': ' + hit.join(', '));
    }
    await p.mouse.move(2, 2);
    const r = { n: targets.length, covered };
    check(r.covered.length === 0, `Sektor ${n}: ${r.n} objects, none hidden behind decoration${r.covered.length ? ' — ' + r.covered.join(' | ') : ''}`);
    check(errs.length === 0, '  no page errors ' + errs.join(';'));
    await ctx.close();
  }
  await b.close(); finish();
})();
