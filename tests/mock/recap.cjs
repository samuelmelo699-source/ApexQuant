// Daily Recap: signals only from Dec 31 on (made-up games); every pick is admin-only; NCAAW never on the X image
const open = require('./base.cjs');
(async () => { let bad = 0; const ok = (n, c, x = '') => { console.log(c ? 'ok  ' : 'FAIL', n, c ? '' : JSON.stringify(x)); if (!c) bad++; };
for (const W of [390, 1280]) { const { page, browser, errors } = await open(W, { route: () => null }); await page.waitForTimeout(2500);
  const o = await page.evaluate(() => { document.querySelectorAll('#boot,.boot,.splash').forEach(e => e.remove()); const o = {}, D = '2027-01-04';
    const g = (id, sport, mkt, p, pm, oA, oB, y, x = {}) => ({ k: `${sport}:${id}:${mkt}`, sport, eid: String(id), kind: 'game', mkt, lab: mkt, game: 'DUKE @ UNC', start: D + 'T23:00Z', line: mkt === 'ml' ? null : mkt === 'sp' ? -4.5 : 150.5, p, pm, oA, oB, y, act: '70-78', hs: sport === 'CBB' ? 1 : undefined, ...x });
    const R = [g(1, 'CBB', 'sp', .46, .5, -110, -110, 0), g(2, 'CBB', 'tot', .45, .5, -110, -110, 1, { game: 'KU @ BAY' }), g(3, 'CBB', 'ml', .69, .65, -180, 150, 1, { game: 'IOWA @ PUR' }), g(4, 'CBB', 'ml', .8, .76, -320, 250, 1), g(5, 'CBB', 'sp', .56, .5, -110, -110, 1),
      g(6, 'NBA', 'sp', .56, .5, -110, -110, 1, { game: 'MIA @ DAL', act: '99-115' }), g(7, 'NBA', 'tot', .7, .5, -110, -110, 1, { game: 'MIA @ DAL' })];
    RECAP.we = [{ eng: 'pre', kind: 'SP', line: 7.5, price: -110, p: .58, y: 1, at: Date.parse(D + 'T22:00Z'), id: 'a', pick: 'Villanova +7.5', m: 'Villanova @ UConn', fin: '61-66' }, { eng: 'pre', kind: 'U', line: 135, y: 0, p: .5, at: Date.parse(D + 'T22:00Z'), id: 'WE:pre:1:UT', pick: 'Under 135', m: 'x' }]; RECAP.weAt = Date.now() + 1e9;
    const names = (d, s) => recapSignals(R.map(r => ({ ...r, start: d + 'T23:00Z' })), d, s).map(x => `${x.r.sport} ${x.pick} ${x.hit ? 'W' : 'L'}`).sort();
    o.sig = names(D); o.old = names('2026-12-20'); o.cbb = names(D, 'CBB'); o.none = rpHtml([], D);
    document.querySelector('[data-view="recap"]').click(); $('recapPlays').innerHTML = rpHtml(recapSignals(R, D), D); return o; });
  ok(`${W} the day's signals, nothing else`, JSON.stringify(o.sig) === JSON.stringify(['CBB DUKE +4.5 W', 'CBB PUR ML W', 'CBB Under 150.5 L', 'NBA DAL -4.5 W', 'WCBB Villanova +7.5 W']), o.sig);
  ok(`${W} older days keep the posted card`, o.old.every(x => /^(CBB|NBA)/.test(x)) && o.old.includes('CBB UNC -4.5 W') && !o.old.some(x => /Under/.test(x)), o.old); ok(`${W} sport filter`, o.cbb.length === 3, o.cbb); ok(`${W} empty day`, /No signals/.test(o.none));
  const v = await page.evaluate(async () => { document.body.classList.remove('adm'); const hid = getComputedStyle($('recapAll')).display; const seen = []; const f = rpImage; rpImage = async (p, d) => { seen.push(...p.map(x => x.r.sport)); return f(p, d); }; await rpOpen(recapSignals([], '2027-01-04').concat({ r: { sport: 'NBA' }, type: 'sp', who: 'A', pick: 'B', hit: true, p: .6, price: -110 }), '2027-01-04'); document.querySelector('#rpModal').remove(); return { hid, seen, sw: document.documentElement.scrollWidth, t: $('recapPlays').innerText }; });
  ok(`${W} every pick is hidden from customers`, v.hid === 'none', v); ok(`${W} no NCAAW on the image`, v.seen.join() === 'NBA', v.seen); ok(`${W} layout`, v.sw <= W && !/undefined|NaN/.test(v.t), v); ok(`${W} no errors`, !errors.length, errors);
  await page.locator('#view-recap').screenshot({ path: `/tmp/recap_${W}.png` }); await browser.close(); }
console.log(bad ? 'FOUND ' + bad : 'recap ok'); process.exit(bad ? 1 : 0); })();
