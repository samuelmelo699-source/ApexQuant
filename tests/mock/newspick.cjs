// A pick after lineup news, in the real page: dropped on old odds, one paid refresh for that game, flipped on the fresh line (Shuzon, Jan 1 2027)
const open = require('./base.cjs');
(async () => { const { page, browser, errors } = await open(1280); await page.waitForTimeout(500);
  const r = await page.evaluate(async () => { const now = Date.now(), H = 36e5, ev = { eventId: 'n1', sport: 'NBA', state: 'pre', start: new Date(now + .5 * H).toISOString(), awayAbbr: 'PHI', homeAbbr: 'BOS', awayTeamId: '20', homeTeamId: '2', odds: {} }, id = 'NBA:n1:1:nba_pts';
    const calls = []; SERVER.proxy = true; SERVER.on = false; window.hasOdds = () => true; window.oddsEventList = async () => [{ id: 'o1' }]; window.matchOddsEvent = () => ({ id: 'o1' }); window.dayContext = () => window.__ctx; window.gameMarketRows = () => []; window.pfThin = () => false;
    window.olOddsGet = async (path, params, ttl, why) => { calls.push([path, ttl, why]); return { id: 'o1', bookmakers: [{ key: 'draftkings', title: 'DK', last_update: new Date().toISOString(), markets: [{ key: 'player_points', outcomes: [{ name: 'Over', description: 'Tyrese Guard', price: -110, point: 26.5 }, { name: 'Under', description: 'Tyrese Guard', price: -110, point: 26.5 }] }] }] }; };
    const row = m => ({ id, eventId: 'n1', playerId: '1', name: 'Tyrese Guard', team: 'PHI', game: 'PHI @ BOS', market: 'nba_pts', label: 'Points', slot: 'S1', mean: m, sd: 6, dist: 'normal', rf: 1, nx: { st: 1, lp: m > 25 ? 50 : 0, top: m > 25 ? 28 : 0, lm: m }, mx: { min: m > 25 ? 38 : 34 } }), sim = m => ({ ev, n: 100, P: { lines: {}, ratings: { away: {}, home: {} } }, pr: {}, players: [row(m)] });
    const look = () => { const e = PRED.byK.get(id)?.entry; return e && { side: e.active?.side || null, line: e.active?.line ?? null, action: e.action, wait: !!e.wait }; }, out = {};
    REG.events.set('NBA:n1', ev); window.__ctx = 'before'; STORE.propBook[id] = { line: 24.5, over: -110, under: -110, auto: true, t: now - 6e4 };
    logPredictions([sim(19)]); out.before = look(); PRED.byK.get(id).t -= 5 * H; STORE.propBook[id].t = now - 5 * H; PRED.byK.get(id).entry.close.priceAt = now - 5 * H;   // hours later: old odds
    window.__ctx = 'Embiid out'; logPredictions([sim(33)]); out.oldTab = look(); await new Promise(r => setTimeout(r, 20));
    dayWatch.ok.set('NBA:n1', Date.now()); logPredictions([sim(33)]); out.checked = look(); await new Promise(r => setTimeout(r, 20));
    await dayNews(sim(33), 30); out.after = look(); await dayNews(sim(33), 15); out.calls = calls; return out; });
  await browser.close(); console.log(JSON.stringify(r), 'errors', errors.slice(0, 3));
  const ok = r.before?.side === 'U' && r.oldTab?.side === 'U' && r.checked?.side === null && r.checked.wait && r.after?.side === 'O' && r.after.line === 26.5 && r.after.action === 'flipped' && r.calls.length === 1 && r.calls[0][2] === 'news' && !errors.length;
  console.log(ok ? 'ok' : 'FAIL'); if (!ok) process.exitCode = 1; })();
