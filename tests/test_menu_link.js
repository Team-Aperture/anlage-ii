/* A beta tester asked how to get back to the menu without the browser's back
   button. Sektor 00 and the access page always had [ ZURÜCK ZUM MENÜ ]; every
   other sector's header now carries [ MENÜ ] next to the reactivation readout,
   on the first visit too, on a phone as well, and the readout still updates. */
'use strict';
const H = require('./helpers');
const { check, finish } = H.checker('menu_link');

(async () => {
  const b = await H.launch();
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
    const sv = n === 9 ? H.save({ chaptersCompleted: H.ALL, signalsFound: H.SIG }) : H.save({ chaptersCompleted: H.done(n) });
    const { ctx, p, errs } = await H.open(b, `/chapter${n}/chapter${n}.html`, sv);
    await p.waitForTimeout(2500); await H.settled(p);   // the title card covers everything for its few seconds
    const r = await p.evaluate(() => {
      const bar = document.querySelector('.sys-bar'), links = bar ? [...bar.querySelectorAll('a.back-link')] : [];
      const a = links[0]; if (!a) return { none: true };
      const q = a.getBoundingClientRect(), top = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
      return { none: false, count: links.length, text: a.textContent.trim(), href: a.getAttribute('href'), hit: !!top && (top === a || a.contains(top)),
               prog: !!document.getElementById('reactProgress'), inBar: q.right <= innerWidth + 0.5 };
    });
    check(!r.none && r.count === 1 && /MENÜ/.test(r.text) && r.href === '../index.html', `Sektor ${n}: one [ MENÜ ] link to the menu (${r.text || '—'})`);
    check(r.hit && r.inBar && r.prog, `  it takes the pointer, sits inside the window, and the readout is still there`);
    await p.evaluate(() => GameEngine.chapter && GameEngine.chapter.setProgress && GameEngine.chapter.setProgress(42));
    check(errs.length === 0, '  no page errors ' + errs.join(';'));
    await ctx.close();
  }
  console.log('\n[phone]');
  { const { ctx, p, errs } = await H.open(b, '/chapter3/chapter3.html', H.save({ chaptersCompleted: H.done(3) }), { viewport: { width: 360, height: 740 }, mobile: true });
    await p.waitForTimeout(2500); await H.settled(p);
    const r = await p.evaluate(() => { const a = document.querySelector('.sys-bar a.back-link'); const q = a.getBoundingClientRect();
      return { right: q.right, w: innerWidth, sx: document.scrollingElement.scrollWidth - innerWidth }; });
    check(r.right <= r.w + 0.5 && r.sx <= 0, `  360 px: the link fits and nothing scrolls sideways (${JSON.stringify(r)})`);
    check(errs.length === 0, '  no page errors'); await ctx.close(); }
  { const { ctx, p } = await H.open(b, '/chapter0/chapter0.html', H.save({}));
    await p.waitForTimeout(2000);
    check(await p.locator('.sys-bar a.back-link').count() === 1, 'Sektor 00 keeps its own [ ZURÜCK ZUM MENÜ ] and gets no second one');
    await ctx.close(); }
  await b.close(); finish();
})();
