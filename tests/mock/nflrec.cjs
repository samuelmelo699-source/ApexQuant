// NFL receptions and completions shown a bit lower (Dec 30 2026); Proven follows from Dec 31 on, earlier games keep the old curve
const open = require('./base.cjs');
(async () => { const { page, browser, errors } = await open(1280, { route: () => null }); await page.waitForTimeout(2000);
  const o = await page.evaluate(() => { const old = (p, m) => nflTail(pcPow(p, { ...NFL_K, rec: .57, pass_cmp: .60 }[m] ?? .55), m), now = (p, m) => nflTail(pcPow(p, pcSlope('NFL', m)), m), P = [.5, .55, .6, .65, .7, .77, .8, .9, .97], bad = [];
    for (const p of P) { for (const m of ['rec', 'pass_cmp']) { if (p > .5 && !(now(p, m) < old(p, m) && old(p, m) - now(p, m) < .03)) bad.push(['shown', m, p]); if (pvNflBar(m, p, .63) !== (now(p + .05, m) >= .63 - 1e-9)) bad.push(['bar', m, p]); if (pvNflBar(m, p, .63, '2026-12-30') !== (old(p + .05, m) >= .63 - 1e-9)) bad.push(['past bar', m, p]); }
      for (const m of ['rec_yds', 'rush_yds', 'pass_yds']) if (now(p, m) !== old(p, m)) bad.push([m, p]);
      if (Math.abs(pcUncut('NFL', now(p, 'rec'), 'rec') - p) > 1e-9) bad.push(['uncut', p]); }
    return { bad, shown: P.map(p => [p, +old(p, 'rec').toFixed(3), +now(p, 'rec').toFixed(3)]) }; });
  console.log(JSON.stringify(o.shown)); const bad = o.bad.length + errors.length; console.log(bad ? 'FAIL ' + JSON.stringify([o.bad, errors]) : 'nflrec ok'); await browser.close(); process.exit(bad ? 1 : 0); })();
