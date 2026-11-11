// One-off: open the live site in a real browser (paid odds calls blocked), switch to college basketball and
// compare the model's numbers with ESPN's free Vegas lines for every game that has one.
import { chromium } from 'playwright';
const b = await chromium.launch(), p = await b.newPage();
await p.route('**/api/odds/**', r => r.request().url().includes('/ping') ? r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"key":false}' }) : r.abort());
await p.goto('https://modelcitizenapp.netlify.app/', { waitUntil: 'domcontentloaded' });
await p.waitForTimeout(6000);
await p.click('#sportPills [data-sport="CBB"]');
for (let i = 0; i < 40; i++) { await p.waitForTimeout(3000); const ok = await p.evaluate(() => Boolean(REG.autoAt?.CBB) && !APP.loading); if (ok) break; }
await p.waitForTimeout(3000);
const out = await p.evaluate(() => {
  const res = { meta: REG.autoMeta?.CBB, lgTotal: REG.leagueTotal?.CBB, teams: Object.keys(REG.auto).filter(k => k.startsWith('CBB:')).length, rows: [] };
  const evs = [...REG.events.values()].filter(e => e.sport === 'CBB' && e.state === 'pre');
  for (const ev of evs) {
    const P = paramsFor(ev), L = P.lines; if (L.total == null && L.spread == null && L.homeMl == null) continue;
    const s = simulate(ev, P), nv = L.awayMl && L.homeMl ? noVig(L.awayMl, L.homeMl) : null;
    const ra = REG.auto[teamKey('CBB', ev.awayTeamId)], rh = REG.auto[teamKey('CBB', ev.homeTeamId)];
    res.rows.push({ g: `${ev.awayAbbr}@${ev.homeAbbr}${ev.neutral ? ' (N)' : ''}`, vSpread: L.spread, mSpread: +(-s.pr.muMargin).toFixed(1), vTot: L.total, mTot: +s.pr.muTotal.toFixed(1), vHome: nv ? +(nv.home * 100).toFixed(1) : null, mHome: +(s.pHome * 100).toFixed(1),
      away: ra ? `${ra.rec} gp${ra.gp} pf${ra.pf?.toFixed(0)} pa${ra.pa?.toFixed(0)} O${ra.r.o1} D${ra.r.d1}` : 'NO RATING', home: rh ? `${rh.rec} gp${rh.gp} pf${rh.pf?.toFixed(0)} pa${rh.pa?.toFixed(0)} O${rh.r.o1} D${rh.r.d1}` : 'NO RATING' });
  }
  return res;
});
console.log('META', out.meta, '| league total', out.lgTotal, '| teams', out.teams, '| games with a line', out.rows.length);
for (const r of out.rows) console.log('ROW', JSON.stringify(r));
const d = out.rows.filter(r => r.vTot != null), s = out.rows.filter(r => r.vSpread != null);
const avg = a => a.length ? (a.reduce((x, y) => x + y, 0) / a.length).toFixed(2) : '-';
console.log('SUMMARY total: model-vegas avg', avg(d.map(r => r.mTot - r.vTot)), 'abs', avg(d.map(r => Math.abs(r.mTot - r.vTot))), '| spread: avg abs diff', avg(s.map(r => Math.abs(r.mSpread - r.vSpread))), '| sign flips', s.filter(r => r.vSpread && Math.sign(r.mSpread) !== Math.sign(r.vSpread) && Math.abs(r.vSpread) >= 4).length);
await b.close();
