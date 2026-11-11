// Run a given index.html (fixed branch vs live) in a real browser on today's NCAAB slate and compare with Vegas.
import { chromium } from 'playwright';
import fs from 'fs';
const runOne = async (label, html, dataDir) => {
  const b = await chromium.launch(), p = await b.newPage();
  await p.route('**/*', async r => { const u = r.request().url();
    if (u === 'http://app.local/') return r.fulfill({ status: 200, contentType: 'text/html', body: html });
    const m = u.match(/app\.local\/(data\/[\w.-]+)/); if (m) return fs.existsSync(dataDir + '/' + m[1]) ? r.fulfill({ status: 200, contentType: 'application/json', body: fs.readFileSync(dataDir + '/' + m[1]) }) : r.fulfill({ status: 404, body: '' });
    if (u.includes('/api/odds/ping')) return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"key":false}' });
    if (u.includes('app.local/api/')) return r.fulfill({ status: 404, body: '' });
    if (/espn\.com/.test(u)) { try { const res = await fetch(u); return r.fulfill({ status: res.status, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' }, body: Buffer.from(await res.arrayBuffer()) }); } catch { return r.abort(); } }
    return r.abort(); });
  await p.goto('http://app.local/'); await p.waitForTimeout(5000);
  await p.evaluate(() => document.querySelector('#sportPills [data-sport="CBB"]').click());
  for (let i = 0; i < 60; i++) { await p.waitForTimeout(3000); if (await p.evaluate(() => Boolean(REG.autoAt?.CBB) && !APP.loading)) break; }
  await p.waitForTimeout(2000);
  const out = await p.evaluate(() => { const rows = [];
    for (const ev of [...REG.events.values()].filter(e => e.sport === 'CBB' && e.state === 'pre')) { const P = paramsFor(ev), L = P.lines; if (L.spread == null || L.total == null) continue; const s = simulate(ev, P);
      rows.push({ g: `${ev.awayAbbr}@${ev.homeAbbr}`, vS: L.spread, mS: -s.pr.muMargin, vT: L.total, mT: s.pr.muTotal, mH: s.pHome }); }
    return { meta: REG.autoMeta.CBB, lg: REG.leagueTotal.CBB, rows }; });
  const n = out.rows.length, avg = f => (out.rows.reduce((a, r) => a + f(r), 0) / n).toFixed(2);
  console.log(`${label.padEnd(8)} ${out.meta} | league total ${out.lg?.toFixed(1)} | games ${n} | spread MAE ${avg(r => Math.abs(r.mS - r.vS))} | total bias ${avg(r => r.mT - r.vT)} MAE ${avg(r => Math.abs(r.mT - r.vT))} | flips ${out.rows.filter(r => Math.abs(r.vS) >= 4 && Math.sign(r.mS) !== Math.sign(r.vS)).length}`);
  for (const r of out.rows.filter(r => ['HOU', 'NEB', 'ND', 'ORE', 'BYU', 'NAVY', 'CAL'].some(t => r.g.endsWith('@' + t)))) console.log(`  ${label} ${r.g.padEnd(11)} spread model ${r.mS.toFixed(1).padStart(6)} vegas ${String(r.vS).padStart(6)} | total model ${r.mT.toFixed(1)} vegas ${r.vT} | home win ${(r.mH * 100).toFixed(1)}%`);
  await b.close();
};
await runOne('BEFORE', fs.readFileSync('live/index.html', 'utf8'), 'live');
await runOne('AFTER', fs.readFileSync('fix/index.html', 'utf8'), 'fix');
