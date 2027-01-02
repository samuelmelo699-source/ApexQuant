// Citizen Locks: all-time record covers every night; arrows skip days without picks, per sport
const open = require('./base.cjs');
(async () => { let bad = 0; const ok = (n, c, x = '') => { console.log(c ? 'ok  ' : 'FAIL', n, c ? '' : JSON.stringify(x)); if (!c) bad++; };
for (const W of [390, 1280]) { const { page, browser, errors } = await open(W); await page.waitForTimeout(1500);
  const o = await page.evaluate(() => { document.querySelectorAll('#boot,.boot,.splash').forEach(e => e.remove()); const today = etDayOf(Date.now()), n = (w, l) => ({ n: w + l, w, l, v: 0, u: w - l * 3 }); window.pvrLoad = async () => {}; window.pvrLogsFor = async () => {};
    const d = k => pvrShift(today, -k); PVR.days = {}; PVR.sum = { '2026-12-20': { NFL: n(5, 1) }, '2026-12-23': { NBA: n(20, 1) }, '2026-12-27': { NFL: n(7, 1), NBA: n(4, 0) }, '2026-12-31': { NBA: n(3, 1) }, '2027-01-01': { NBA: n(2, 1) }, [today]: { MLB: n(1, 0) } };
    APP.sport = 'NFL'; STORE.pf = { ...(STORE.pf || {}), sub: 'pieces' }; document.querySelector('#viewNav [data-view="props"]').click();
    const el = document.createElement('div'), draw = () => { el.innerHTML = pvrHtml(); return el; }, tot = () => [...draw().querySelectorAll('.pvr-r b')].map(b => b.textContent).join(), go = k => { const b = draw().querySelector(`[data-pvr="${k}"]`); if (b.disabled) return 'off'; pvrClick(b); return pvrDay(); };
    const o = { today }; PVR.day = null; o.nfl = [pvrDay(), go('prev'), go('prev'), go('next'), go('next'), go('next')]; o.nflAll = tot();
    APP.sport = 'NBA'; PVR.day = '2027-01-01'; o.nba = [go('prev'), go('prev'), go('prev'), go('prev')]; PVR.day = '2027-01-01'; o.nbaAll = tot(); o.bt = draw().querySelector('.pvr-bt')?.textContent; PVR.day = '2026-12-23'; o.bt2 = draw().querySelector('.pvr-bt')?.textContent; o.old = tot();
    PVR.day = '2027-01-01'; APP.sport = 'NFL'; o.sw = pvrDay(); APP.sport = 'NBA'; PVR.day = '2027-01-01'; renderPropFinder(true); o.wide = document.documentElement.scrollWidth > innerWidth; return o; });
  ok(`${W} NFL jumps week to week`, o.nfl.join() === ['2026-12-27', '2026-12-20', 'off', '2026-12-27', o.today, 'off'].join(), o.nfl); ok(`${W} NFL all time`, /12-2$/.test(o.nflAll), o.nflAll);
  ok(`${W} NBA steps`, o.nba.join() === '2026-12-31,2026-12-27,2026-12-23,off', o.nba); ok(`${W} NBA all time covers every night`, /,29-3$/.test(o.nbaAll) && /,29-3$/.test(o.old), [o.nbaAll, o.old]);
  ok(`${W} back-tested part named`, o.bt === 'All time includes back-tested Dec 23–30: 24-1' && o.bt2 === 'Back-tested, Dec 23–30: 24-1', [o.bt, o.bt2]); ok(`${W} sport switch`, o.sw === '2026-12-27', o.sw); ok(`${W} clean`, !o.wide && !errors.length, errors);
  await page.waitForTimeout(300); await page.locator('.pvr').first().screenshot({ path: `/tmp/ld_${W}.png` }).catch(() => {}); await browser.close(); }
console.log(bad ? 'FOUND ' + bad : 'lockdays ok'); process.exit(bad ? 1 : 0); })();
