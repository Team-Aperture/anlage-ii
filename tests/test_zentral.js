/* Release 1.2 — the Zentralsystem. The coordinates exist only on the server;
   the game earns them with one correct, server-dealt Chapter 8 board and keeps
   a signed key, never the value. This suite runs against the local
   Zentralsystem (tests/tools/zentral-local.js) with SYNTHETIC coordinates.

   [A] the repository holds no coordinates and no server secrets
   [B] the server: what it deals, what it accepts, what it refuses
   [C] a save that merely claims to be finished earns nothing
   [D] no connection: nothing is granted, nothing is lost, retry works
   [E] a run finished before Release 1.2 confirms once in Sektor 08
   [F] a board dealt before Release 1.2 is re-dealt; the sector's progress stays
   [G] the old save is put aside once; export → import keeps the key */
'use strict';
const H = require('./helpers');
const { execSync } = require('child_process');
const { check, finish } = H.checker('zentral');
const saved = p => p.evaluate(() => JSON.parse(localStorage.getItem('ka2_save_v1')));
const hs = async (p, aria) => { await p.locator(`#sceneHotspots [aria-label="${aria}"]`).first().click({ force: true }); await p.waitForTimeout(150); };
const tile = (p, s) => p.locator(`.rk-tile[data-slot="${s}"]`).click();
const ORIGIN = H.BASE;
const post = (path, body, origin = ORIGIN) => fetch(H.ZENTRAL + path, { method: 'POST', headers: { 'Content-Type': 'text/plain', Origin: origin }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const BLOCK = '**://127.0.0.1:8787/**';

async function toBoard(p) {
  await p.waitForTimeout(3000); await H.settled(p); await H.drain(p); await p.waitForTimeout(300); await H.drain(p);
  await hs(p, 'Rekonstruktionstisch'); await H.drain(p);
  const go = p.locator('.choice-btn', { hasText: 'Fragmente sichten' });
  if (await go.count()) { await go.click(); await p.waitForTimeout(200); }
  for (let i = 0; i < 6; i++) { await H.drain(p); await p.waitForTimeout(200); }
  if (!(await p.locator('#rkModal:not(.hidden)').count()) && !(await p.locator('#rkSheet:not(.hidden)').count())) { await hs(p, 'Rekonstruktionstisch'); await H.drain(p); }
  const on = p.locator('.choice-btn', { hasText: 'Weiter rekonstruieren' });
  if (await on.count()) { await on.click(); await p.waitForTimeout(200); }
}
async function seedNearly(p, pool) {           // the dealt board one swap (slots 3 ↔ 8) from solved
  const sol = H.ticketItem(pool, (await saved(p)).ch8_progress.inst.ticket).sol;
  const nearly = sol.slice(); [nearly[3], nearly[8]] = [nearly[8], nearly[3]];
  await p.evaluate(pos => { const s = JSON.parse(localStorage.getItem('ka2_save_v1')); s.ch8_progress.pos = pos; localStorage.setItem('ka2_save_v1', JSON.stringify(s)); }, { board: nearly, rot: sol.map(() => 0) });
}
async function toEndCard(p) {
  for (let i = 0; i < 50 && !(await p.locator('#chapterComplete:not(.hidden) #ccCoords:not(.zd-wait)').count()); i++) { await H.drain(p); await p.waitForTimeout(300); }
  await p.waitForTimeout(400);
  return (await p.locator('#ccCoords').innerText().catch(() => '')).trim();
}
async function titleText(p) {
  await p.goto(H.BASE + '/index.html'); await p.waitForTimeout(1500); await p.keyboard.press('Escape'); await p.waitForTimeout(1500);
  for (let i = 0; i < 20 && await p.locator('.zd-wait').count(); i++) await p.waitForTimeout(200);
  return p.evaluate(() => document.body.innerText);
}

(async () => {
  const b = await H.launch();
  const { pool, coords } = await H.zentralPool();
  const { sign, handle } = await import(H.path.join(H.ROOT, 'zentralsystem/src/core.js'));

  console.log('\n[A] the repository holds no coordinates and no server secrets');
  { const files = execSync('git ls-files --cached --others --exclude-standard', { cwd: H.ROOT, encoding: 'utf8' }).split('\n').filter(Boolean)
      .filter(f => /\.(js|cjs|mjs|html|css|md|json|toml|txt|yml|yaml)$/.test(f) && H.fs.existsSync(H.path.join(H.ROOT, f)));
    const ALLOWED = ['N 00° 00.000 · E 000° 00.000', coords, 'N 99° 99.999 · E 099° 99.999'];
    const shaped = /N\s*0?\d{1,2}\s*°\s*\d{1,2}[.,]\d{3}/g;
    const stray = [];
    for (const f of files) {
      let t = H.fs.readFileSync(H.path.join(H.ROOT, f), 'utf8');
      ALLOWED.forEach(a => { t = t.split(a).join(''); });
      if (shaped.test(t)) stray.push(f);
      shaped.lastIndex = 0;
    }
    check(stray.length === 0, `  no coordinate-shaped text in ${files.length} files beyond the placeholder and the synthetic test value ${stray.join(', ')}`);
    const engine = H.fs.readFileSync(H.path.join(H.ROOT, 'js/engine.js'), 'utf8');
    check(!/const MAIN = \[|reconstructMain|function piece\(/.test(engine), '  no fragment table or decoder in the engine');
    check(!files.includes('zentralsystem/pool.json'), '  the private pool is not part of the repository');
    const ign = H.fs.readFileSync(H.path.join(H.ROOT, 'zentralsystem/.gitignore'), 'utf8');
    check(/^pool\.json$/m.test(ign) && /^\.dev\.vars$/m.test(ign), '  …and git ignores it (and local secrets)');
    const toml = H.fs.readFileSync(H.path.join(H.ROOT, 'zentralsystem/wrangler.toml'), 'utf8');
    check(!/^\s*(COORDS|SIGNING_KEY)\s*=/m.test(toml), '  wrangler.toml names no secret values'); }

  console.log('\n[B] the server: what it deals, what it accepts, what it refuses');
  { let r = await post('/v1/rekonstruktion', {}); const deal = await r.json();
    check(r.status === 200 && typeof deal.ticket === 'string' && deal.puzzle && !('sol' in deal.puzzle), '  a deal: ticket + puzzle, no solution');
    check(deal.puzzle.frags.every(f => f[4] === 0 || f[4] === -1), '  calibration carriers marked, reading order withheld');
    check(!JSON.stringify(deal).includes(coords), '  nothing of the coordinates in a deal');
    check(r.headers.get('access-control-allow-origin') === ORIGIN, '  CORS: the game\'s origin may read it');
    const other = await post('/v1/rekonstruktion', {}, 'https://elsewhere.invalid');
    check(!other.headers.get('access-control-allow-origin'), '  CORS: another origin may not');
    const sol = H.ticketItem(pool, deal.ticket).sol, zero = sol.map(() => 0);
    const wrong = sol.slice(); [wrong[0], wrong[1]] = [wrong[1], wrong[0]];
    r = await post('/v1/abschluss', { ticket: deal.ticket, board: wrong, rot: zero }); let j = await r.json();
    check(j.ok === false && !j.zieldaten && !j.schluessel, '  a wrong board: { ok: false }, nothing else');
    r = await post('/v1/abschluss', { ticket: deal.ticket, board: [1, 2, 3], rot: [] }); j = await r.json();
    check(j.ok === false && !j.zieldaten, '  a malformed board: refused');
    const [pl] = deal.ticket.split('.');
    const forged = b64({ ...JSON.parse(Buffer.from(pl, 'base64').toString()), i: 0 }) + '.' + deal.ticket.split('.')[1];
    r = await post('/v1/abschluss', { ticket: forged, board: sol, rot: zero });
    check(r.status === 401, '  an edited ticket: 401');
    const foreign = await sign('some-other-key', { v: 1, k: 'rk', p: pool.id, i: 0, n: 'x', t: Date.now() });
    r = await post('/v1/abschluss', { ticket: foreign, board: pool.items[0].sol, rot: zero });
    check(r.status === 401, '  a ticket signed with another key: 401');
    const stale = await sign('local-test-key-not-for-production', { v: 1, k: 'rk', p: 'old-pool', i: 0, n: 'x', t: Date.now() });
    r = await post('/v1/abschluss', { ticket: stale, board: pool.items[0].sol, rot: zero });
    check(r.status === 409, '  a ticket from an earlier pool: 409');
    r = await post('/v1/abschluss', { ticket: deal.ticket, board: sol, rot: zero }); j = await r.json();
    check(j.ok === true && j.zieldaten === coords && typeof j.schluessel === 'string', '  the right board: the coordinates and a key');
    r = await post('/v1/zieldaten', { schluessel: j.schluessel }); let z = await r.json();
    check(z.zieldaten === coords, '  the key reads them back');
    r = await post('/v1/zieldaten', { schluessel: deal.ticket });
    check(r.status === 401, '  a ticket is not a key');
    r = await post('/v1/abschluss', { ticket: j.schluessel, board: sol, rot: zero });
    check(r.status === 401, '  a key is not a ticket');
    const madeUp = await sign('some-other-key', { v: 1, k: 'zd', n: 'x', t: Date.now() });
    r = await post('/v1/zieldaten', { schluessel: madeUp }); z = await r.json();
    check(r.status === 401 && !z.zieldaten, '  a key signed elsewhere: 401, nothing else');
    r = await post('/v1/zieldaten', {});
    check(r.status === 401, '  no key: 401');
    r = await post('/v1/abschluss', 'x'.repeat(5000));
    check(r.status === 400, '  an oversized request: 400');
    r = await fetch(H.ZENTRAL + '/v1/abschluss');
    check(r.status === 405, '  GET on a write endpoint: 405');
    const bare = await handle(new Request('http://x/v1/rekonstruktion', { method: 'POST', body: '{}' }), {}, pool);
    check(bare.status === 503 && !(await bare.text()).includes(coords), '  a server without its secrets: 503, nothing dealt'); }

  console.log('\n[C] a save that merely claims to be finished earns nothing');
  { const claim = H.save({ chaptersCompleted: H.ALL, signalsFound: H.SIG, flags: { zieldaten: true, truth_revealed: true },
      achievementsUnlocked: ['ch8_complete', 'signal_all', 'truth'], zentral: { schluessel: 'eyJ2IjoxLCJrIjoiemQifQ.Zm9yZ2Vk' } });
    const { ctx, p, errs } = await H.open(b, '/index.html', claim);
    const body = await titleText(p);
    check(!body.includes(coords) && /ZIELDATEN NICHT BESTÄTIGT/.test(body), '  title: no coordinates, the confirm message instead');
    check(!((await saved(p)).zentral || {}).schluessel, '  the made-up key is dropped');
    await p.goto(H.BASE + '/chapter9/chapter9.html'); await p.waitForTimeout(3000); await H.settled(p); await H.drain(p); await p.waitForTimeout(600); await H.drain(p);
    const z = p.locator('.choice-btn', { hasText: 'ZIELDATEN' }).first();
    if (await z.count()) { await z.click({ force: true }); await p.waitForTimeout(1200); }
    const ch9 = await p.evaluate(() => document.body.innerText);
    check(!ch9.includes(coords), '  Kapitel 9: no coordinates either');
    const html = await p.content();
    check(!html.includes(coords), '  nowhere in the page');
    check(errs.length === 0, '  no page errors ' + errs.join(';')); await ctx.close(); }

  console.log('\n[D] no connection: nothing is granted, nothing is lost, retry works');
  { const { ctx, p, errs } = await H.open(b, '/chapter8/chapter8.html', H.save({ chaptersCompleted: H.done(8) }));
    await p.route(BLOCK, r => r.abort());
    await toBoard(p);
    const sheet = await p.locator('#rkSheet').innerText().catch(() => '');
    check(/VERBINDUNG ZUM ZENTRALSYSTEM UNTERBROCHEN/.test(sheet) && await p.locator('#rkSheet .zd-retry').count() === 1, '  the table cannot deal: the message and [ ERNEUT VERBINDEN ]');
    await p.unroute(BLOCK);
    await p.locator('#rkSheet .zd-retry').click(); await p.waitForTimeout(800); await H.drain(p);
    for (let i = 0; i < 10 && !(await p.locator('#rkModal:not(.hidden) .rk-tile').count()); i++) { await H.drain(p); await p.waitForTimeout(300); }
    check(await p.locator('#rkModal:not(.hidden) .rk-tile').count() === 12, '  reconnected: the board is dealt');
    await seedNearly(p, pool);
    await p.route(BLOCK, r => r.abort());
    await p.reload({ waitUntil: 'domcontentloaded' }); await toBoard(p);
    await tile(p, 3); await tile(p, 8); await p.waitForTimeout(400);
    const shown = await toEndCard(p);
    const hist = await p.evaluate(() => GameEngine.dialogue.history().map(l => l.text).join('\n'));
    check(/VERBINDUNG ZUM ZENTRALSYSTEM UNTERBROCHEN/.test(hist) && !/ZIELDATEN BESTÄTIGT/.test(hist), '  solved offline: the finale says the connection is down');
    check(/VERBINDUNG ZUM ZENTRALSYSTEM UNTERBROCHEN/.test(shown) && /lokal gespeichert/.test(shown) && !shown.includes(coords), '  the card: the message, no coordinates');
    let sv = await saved(p);
    check(sv.chaptersCompleted.includes('ch8') && sv.zentral && sv.zentral.pending && !sv.zentral.schluessel, '  the sector is done; the board waits as "pending"');
    await p.unroute(BLOCK);
    await p.locator('#ccCoords .zd-retry').click();
    for (let i = 0; i < 20 && (await p.locator('#ccCoords').innerText()).trim() !== coords; i++) await p.waitForTimeout(200);
    check((await p.locator('#ccCoords').innerText()).trim() === coords, '  [ ERNEUT VERBINDEN ]: the coordinates appear');
    sv = await saved(p);
    check(sv.zentral.schluessel && !sv.zentral.pending && !JSON.stringify(sv).includes(coords), '  key kept, pending cleared, coordinates not stored');
    check(errs.length === 0, '  no page errors ' + errs.join(';')); await ctx.close(); }
  { // the same, but the player closes the tab and comes back online later
    const { ctx, p, errs } = await H.open(b, '/chapter8/chapter8.html', H.save({ chaptersCompleted: H.done(8) }));
    await toBoard(p); await seedNearly(p, pool);
    await p.route(BLOCK, r => r.abort());
    await p.reload({ waitUntil: 'domcontentloaded' }); await toBoard(p);
    await tile(p, 3); await tile(p, 8); await p.waitForTimeout(400); await toEndCard(p);
    await p.unroute(BLOCK);
    const body = await titleText(p);
    check(body.split(coords).length - 1 === 1, '  next visit online: the pending board goes in by itself, the title shows them');
    check(errs.length === 0, '  no page errors ' + errs.join(';')); await ctx.close(); }

  console.log('\n[E] a run finished before Release 1.2 confirms once in Sektor 08');
  { const old = H.save({ version: '1.1.0', chaptersCompleted: H.ALL, signalsFound: ['sig_01', 'sig_03'], flags: { zieldaten: true },
      achievementsUnlocked: ['ch8_complete', 'signal_first', 'archivar'] });
    const { ctx, p, errs } = await H.open(b, '/index.html', old);
    const body = await titleText(p);
    check(/ZIELDATEN NICHT BESTÄTIGT/.test(body) && await p.locator('.zd-go').count() === 1, '  title: confirm message with [ ZUM ARCHIVSEKTOR ]');
    let deal = null;
    p.on('response', async r => { if (r.url().endsWith('/v1/rekonstruktion')) { try { deal = await r.json(); } catch (_) {} } });
    await p.locator('.zd-go').click(); await p.waitForTimeout(3000); await H.settled(p);
    for (let i = 0; i < 6; i++) { await H.drain(p); await p.waitForTimeout(200); }
    const lines = await p.evaluate(() => GameEngine.dialogue.history().map(l => l.text).join('\n'));
    check(/Zentralsystem wurde umgestellt/.test(lines), '  AGN-H3R explains on the way in');
    await hs(p, 'Die fertige Rekonstruktion'); await H.drain(p);
    const btn = p.locator('.choice-btn', { hasText: 'Zieldaten neu bestätigen' });
    check(await btn.count() === 1, '  the table offers [ Zieldaten neu bestätigen ]');
    await btn.click();
    for (let i = 0; i < 10 && !(await p.locator('#rkModal:not(.hidden) .rk-tile').count()); i++) { await H.drain(p); await p.waitForTimeout(300); }
    check(await p.locator('#rkModal:not(.hidden) .rk-tile').count() === 12 && !!deal, '  one server-dealt board');
    const sol = H.ticketItem(pool, deal.ticket).sol;
    const idOfTs = new Map(deal.puzzle.frags.map(f => [f[3], f[0]]));
    const layout = () => p.evaluate(() => [...document.querySelectorAll('.rk-tile')].map(t => ({
      ts: +t.getAttribute('aria-label').match(/T-(\d+)/)[1],
      rot: Math.round((+((t.querySelector('.rk-art').style.transform.match(/rotate\((-?\d+)deg\)/) || [, 0])[1]) / 90) % 4 + 4) % 4 })));
    // lay it by hand: walk each slot's fragment into place, then turn each upright
    for (let s = 0; s < 12; s++) {
      const order = (await layout()).map(t => idOfTs.get(t.ts));
      if (order[s] === sol[s]) continue;
      await tile(p, s); await tile(p, order.indexOf(sol[s])); await p.waitForTimeout(60);
    }
    const rots = (await layout()).map(t => t.rot);
    for (let s = 0; s < 12 && !(await p.locator('#rkBanner.visible').count()); s++) {
      if (!rots[s]) continue;
      await tile(p, s);
      for (let k = 0; k < (4 - rots[s]) % 4 && !(await p.locator('#rkBanner.visible').count()); k++) { await p.locator('#rkRotate').click(); await p.waitForTimeout(60); }
    }
    for (let i = 0; i < 30 && !(await p.locator('#rkZiel:not(.zd-wait)').count()); i++) { await H.drain(p); await p.waitForTimeout(300); }
    await p.waitForTimeout(500);
    check((await p.locator('#rkZiel').innerText().catch(() => '')).trim() === coords, '  solved: the coordinates, confirmed');
    const sv = await saved(p);
    check(!!sv.zentral.schluessel && sv.signalsFound.join() === 'sig_01,sig_03' && ['ch8_complete', 'signal_first', 'archivar'].every(a => sv.achievementsUnlocked.includes(a)) && sv.chaptersCompleted.length === 9,
          '  key kept; chapters, signals and achievements as they were');
    check(errs.length === 0, '  no page errors ' + errs.join(';')); await ctx.close(); }

  console.log('\n[F] a board dealt before Release 1.2 is re-dealt; the sector\'s progress stays');
  { const item = pool.items[0];
    const legacyInst = { frags: item.frags, masks: item.masks, sol: item.sol, notes: item.notes };
    const { ctx, p, errs } = await H.open(b, '/chapter8/chapter8.html', H.save({ chaptersCompleted: H.done(8),
      ch8_progress: { act: 2, presorted: true, boardIntroSeen: true, hintStep: 1, hintsUsed: 1, inst: legacyInst, pos: { board: item.sol.map((_, i) => i), rot: item.sol.map(() => 0) } } }));
    await toBoard(p);
    const cp = (await saved(p)).ch8_progress;
    check(cp && cp.inst && typeof cp.inst.ticket === 'string' && !('sol' in cp.inst), '  a fresh board from the Zentralsystem, no solution in the save');
    check(cp.presorted === true && cp.hintsUsed === 1, '  the sector\'s own progress is kept');
    check(errs.length === 0, '  no page errors ' + errs.join(';')); await ctx.close(); }

  console.log('\n[G] the old save is put aside once; export → import keeps the key');
  { const old = H.save({ version: '1.1.0', chaptersCompleted: H.done(5), signalsFound: ['sig_01'] });
    const { ctx, p, errs } = await H.open(b, '/index.html', old);
    await p.waitForTimeout(1200);
    const bk = await p.evaluate(() => localStorage.getItem('ka2_save_v1_backup_r11'));
    check(bk && JSON.parse(bk).version === '1.1.0' && JSON.parse(bk).chaptersCompleted.length === 5, '  a verbatim copy of the 1.1 save sits under ka2_save_v1_backup_r11');
    await p.reload(); await p.waitForTimeout(1200);
    check(await p.evaluate(() => localStorage.getItem('ka2_save_v1_backup_r11')) === bk, '  …taken once, never overwritten');
    check((await saved(p)).version === '1.2.0', '  the save itself now says 1.2.0');
    check(errs.length === 0, '  no page errors'); await ctx.close(); }
  { const key = await H.schluessel();
    let r = await H.open(b, '/index.html', H.save({ chaptersCompleted: H.ALL, flags: { zieldaten: true }, zentral: { schluessel: key } }));
    await r.p.waitForTimeout(1200);
    const code = await r.p.evaluate(() => GameEngine.state.exportSave()); await r.ctx.close();
    r = await H.open(b, '/index.html', undefined);
    await r.p.waitForTimeout(1200);
    const rep = await r.p.evaluate(c => GameEngine.state.importSave(c), code);
    check(rep.ok && !rep.edited && (await saved(r.p)).zentral?.schluessel === key, '  the key travels with the code, unflagged');
    const body = await titleText(r.p);
    check(body.split(coords).length - 1 === 1, '  …and the other browser shows the coordinates');
    check(r.errs.length === 0, '  no page errors'); await r.ctx.close(); }

  await b.close(); finish();
})();
