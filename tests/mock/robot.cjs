// The cloud robot against a fake site: signs in, saves picks, and nothing else gets out
const open = require('./base.cjs');
(async () => {
  process.env.SITE_URL = 'http://app.local'; process.env.ROBOT_KEY = 'fake-robot-key';
  const R = await import('../../tools/robot/run.mjs'), sent = [], J = b => ({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
  const { page, browser, errors } = await open(1280, { route: (u, r) => { if (!u.includes('/api/')) return; const p = new URL(u).pathname; if (r.request().method() === 'POST') sent.push(p);
    if (p === '/api/access') return r.fulfill(J({ paywall: true, plans: {} })); if (p === '/api/access/login') return r.fulfill(J({ token: 'tok' })); if (p === '/api/access/me') return r.fulfill(J({ ok: true, plan: 'comp', name: 'Robot' }));
    if (p === '/api/data/status') return r.fulfill(J({ ok: true, lastRun: Date.now(), creditsLeft: 1 })); if (p === '/api/odds/ping') return r.fulfill(J({ ok: true, key: true })); if (p === '/api/data/preds' && r.request().method() === 'GET') return r.fulfill(J([])); } });
  await R.guard(page); await R.signIn(page);
  await page.evaluate(() => { const now = Date.now(), ev = { eventId: 'g1', sport: 'NBA', state: 'pre', start: new Date(now + 36e5).toISOString(), awayAbbr: 'NYK', homeAbbr: 'BOS', away: 'NYK', home: 'BOS', awayName: 'New York Knicks', homeName: 'Boston Celtics', awayTeamId: '18', homeTeamId: '2', awayColors: [], homeColors: [], odds: {} };
    window.syncSport = async () => {}; window.preloadSlate = async () => {}; window.refreshAllSims = () => {};
    window.__t = setInterval(() => { APP.sport = 'NBA'; REG.events.set('NBA:g1', ev); if (APP.simCache.has('NBA:g1')) return; const P = paramsFor(ev); Object.assign(P.lines, { spread: -3.5, total: 228.5, homeMl: -160, awayMl: 140 }); const s = simulate(ev, P); s.ev = ev; s.gate = { players: true }; s.players = [{ id: 'NBA:g1:1:nba_pts', eventId: 'g1', name: 'Test Guard', playerId: '1', team: 'NYK', slot: 'S1', market: 'nba_pts', label: 'Points', mean: 24, sd: 5, dist: 'normal', fair: 23.5, status: 'verified', sport: 'NBA' }]; STORE.propBook['NBA:g1:1:nba_pts'] = { line: 21.5, over: -110, under: -110, t: Date.now(), auto: true }; APP.simCache.set('NBA:g1', s); }, 300); });
  const r = await R.saveSport(page, 'NBA'); console.log(JSON.stringify(r));
  let asked = 0; const w3 = await R.watch(page, 'NBA', { every: 300, max: 120e3, due: async () => ++asked < 3 ? 1 : 0 }); console.log('stays while ESPN has a tip coming', w3.checks); if (w3.checks !== 3) process.exitCode = 1;   // the page alone said 0 games
  const w = await R.watch(page, 'NBA', { every: 300, max: 5000, due: async () => null }); console.log('watch', JSON.stringify(w)); if (w.checks !== 1 || w.waitingToSave) process.exitCode = 1;   // the game is over 45 min away: one look, then done
  await page.evaluate(() => { fetch('/api/push/ue', { method: 'POST' }).catch(() => {}); fetch('/api/data/lineup', { method: 'POST' }).catch(() => {}); fetch('/api/data/clicks', { method: 'POST' }).catch(() => {}); }); await page.waitForTimeout(400);
  const ways = [...new Set(sent)].sort(); console.log('sent', ways, 'errors', errors.slice(0, 3)); await browser.close();
  if (!r.gamePicks || !r.propPicks || r.waitingToSave || ways.some(p => !/access\/(login|me)|data\/(preds|pieces)$/.test(p))) { console.log('FAIL'); process.exitCode = 1; } else console.log('ok');
})();
