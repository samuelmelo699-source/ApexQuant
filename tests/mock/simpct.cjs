// Simulator → "Every sim, by final margin": the big % must equal the model's win % everywhere else; the raw count sits under it
const open = require('./base.cjs');
(async () => { for (const W of [390, 1280]) { const { page, browser, errors } = await open(W);
  const r = await page.evaluate(async () => { document.querySelectorAll('#boot,.boot,.splash').forEach(e => e.remove());
    const ev = { eventId: 't1', sport: 'NFL', state: 'pre', start: '2099-01-01T00:00:00Z', awayAbbr: 'CIN', homeAbbr: 'IND', awayName: 'Bengals', homeName: 'Colts', awayTeamId: 'a', homeTeamId: 'h', odds: { spread: 8.5 }, awayColors: [], homeColors: [] };
    REG.events.set('NFL:t1', ev); const P = paramsFor(ev); P.ratings = { away: { ...P.ratings.away, off: 4, def: 0 }, home: { ...P.ratings.home, off: 0, def: 0 } }; const s = simulate(ev, P); s.mar ||= Int16Array.from({ length: s.n }, (_, i) => s.simH[i] - s.simA[i]); s.marSorted = Int16Array.from(s.mar).sort();
    const hw = s.simH.reduce((a, h, i) => a + (h > s.simA[i]), 0) / s.n; s.pHome = hw - (hw - .5) * .15; s.pAway = 1 - s.pHome;
    const v = document.querySelector('#view-breakdown'); document.querySelector('#viewNav [data-view="breakdown"]').click(); await new Promise(r => setTimeout(r, 500));
    v.innerHTML = '<div class="card stack sb-sec" id="pic"><div class="sb-h"><span class="sb-n">3</span><h3>Every sim, by final margin</h3></div><div id="sbHist"></div></div>'; sbHist(ev, s); await new Promise(r => setTimeout(r, 3200));
    return { a: sbPa.textContent, model: pct(s.pAway), h: sbPh.textContent, modelH: pct(s.pHome), raw: sbCa.textContent, side: document.documentElement.scrollWidth > innerWidth + 1 }; });
  await page.locator('#pic').screenshot({ path: `/tmp/simpct_${W}.png` }); console.log(W, r, r.a === r.model && r.h === r.modelH ? 'MATCH' : 'DIFFERENT', errors); await browser.close(); } })();
