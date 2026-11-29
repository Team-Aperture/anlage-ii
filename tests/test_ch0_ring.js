/* The seal symbols must not move under the pointer, and each must register on
   a real, separated mouse-down/up — the sequence that failed on Windows. */
const H = require('./helpers');
const { check, finish } = H.checker('ch0_ring');
const KEYS = [['▲','ring-left','Dreieck'],['■','ring-top','Viereck'],['●','ring-right','Punkt'],['⬡','ring-bottom','Hexagon']];
// form values (corners): reading the ring round from any mark, either way, must not spell the order
const VAL = { '●': 1, '▲': 3, '■': 4, '⬡': 6 };
const readings = round => { const out = []; for (let s = 0; s < 4; s++) { out.push([0,1,2,3].map(i => round[(s + i) % 4])); out.push([0,1,2,3].map(i => round[(s - i + 4) % 4])); } return out; };
const ascending = seq => seq.every((m, i) => i === 0 || VAL[m] > VAL[seq[i - 1]]);
(async () => {
  const b = await H.launch();
  for (const vp of [{ width: 1280, height: 900 }, { width: 360, height: 740 }]) {
    console.log(`\n[${vp.width}px]`);
    const { ctx, p, errs } = await H.open(b, '/chapter0/chapter0.html', H.save({}), { viewport: vp, mobile: vp.width < 500 });
    await p.waitForTimeout(4000); await H.drain(p);
    for (let i = 0; i < 25 && !(await p.locator('#puzzleModal:not(.hidden)').count()); i++) {
      const d = p.locator('.door-hotspot'); if (await d.count()) await d.first().click({ force: true });
      await p.waitForTimeout(200); await H.drain(p);
    }
    if (!(await p.locator('#puzzleModal:not(.hidden)').count())) { check(false, 'could not open the seal'); await ctx.close(); continue; }
    { const door = await p.evaluate(() => ['top', 'right', 'bottom', 'left'].map(k => document.querySelector('.ph-sym-' + k).textContent.trim()));
      const ring = await p.evaluate(() => ['top', 'right', 'bottom', 'left'].map(k => document.querySelector('.puzzle-key.ring-' + k).dataset.symbol));
      check(!readings(door).some(ascending) && !readings(ring).some(ascending), `the order cannot be read round the ring (door ${door.join(' ')}, keys ${ring.join(' ')})`);
      check(door.join() === ring.join(), '  and the keys sit where the marks sit on the door'); }
    for (const [sym, cls, name] of KEYS) {
      const r = await p.evaluate(c => { const btn = document.querySelector('.' + c); const a = btn.getBoundingClientRect();
        btn.classList.add('hit'); const d = btn.getBoundingClientRect(); btn.classList.remove('hit');
        return { move: Math.abs(a.x-d.x)+Math.abs(a.y-d.y), size: Math.abs(a.width-d.width)+Math.abs(a.height-d.height), w:a.width, h:a.height }; }, cls);
      check(r.move < 0.5 && r.size < 0.5 && r.w >= 44 && r.h >= 44, `${name} (${sym}): box neither moves nor resizes when pressed, stays ${r.w|0}×${r.h|0}`);
    }
    for (const [sym, cls, name] of KEYS) {
      const box = await p.locator('.' + cls).boundingBox();
      await p.mouse.move(box.x + box.width/2, box.y + box.height/2); await p.mouse.down(); await p.waitForTimeout(120); await p.mouse.up(); await p.waitForTimeout(150);
      const shown = await p.locator('#puzzleDisplay, .puzzle-display, #sequenceDisplay').first().innerText().catch(() => '');
      check(shown.includes(sym), `${name} (${sym}) registers on a real down/up press`);
      await p.locator('#puzzleResetBtn').click({ force: true }); await p.waitForTimeout(150);
    }
    // a wrong order: red at once, and still readable as the ORDER being wrong after the reset
    for (const [sym, cls] of [KEYS[3], KEYS[0], KEYS[1], KEYS[2]]) { await p.locator('.' + cls).click({ force: true }); await p.waitForTimeout(80); }
    const now = await p.locator('#puzzleStatus').innerText();
    await p.waitForTimeout(2600);
    const later = await p.locator('#puzzleStatus').innerText();
    check(/NICHT ERKANNT/.test(now) && /NICHT ERKANNT · MECHANIK ZURÜCKGESETZT/.test(later), `a wrong order says so, and the reset keeps saying it (${later})`);
    await p.locator('.' + KEYS[1][1]).click({ force: true }); await p.waitForTimeout(100);
    check(/EINGABE: 1 \/ 4/.test(await p.locator('#puzzleStatus').innerText()), '  the next symbol starts a fresh entry');
    check(errs.length === 0, 'no page errors'); await ctx.close();
  }
  await b.close(); finish();
})();
