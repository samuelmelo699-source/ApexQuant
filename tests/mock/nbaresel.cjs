// Selective NBA props: live from Jan 2 2027, Dec 31 and Jan 1 re-scored with the same rule (recap, report, NBA card)
const open = require('./base.cjs');
(async () => { let bad = 0; const ok = (n, c, x = '') => { console.log(c ? 'ok  ' : 'FAIL', n, c ? '' : JSON.stringify(x)); if (!c) bad++; };
  const { page, browser, errors } = await open(+process.env.W || 430, { route: () => null }); await page.waitForTimeout(2200);
  const o = await page.evaluate(() => { document.querySelectorAll('#boot,.boot,.splash').forEach(e => e.remove()); const o = {};
    // a saved ticket: over at -110 (52.4%), model m. Gap 2.5-3 = watch, 3-8 = pick
    const r = (k, pid, day, market, m, act, x = {}) => ({ k: 'NBA:' + k, sport: 'NBA', eid: 'e', kind: 'ou', market, lab: 'NBA ' + ({ nba_pts: 'Points', nba_reb: 'Rebounds', nba_ast: 'Assists' })[market], player: 'P' + pid, pid, game: 'BOS @ NY', start: day + 'T23:30Z', t: 1, line: 20.5, p: m, pr: m, oA: -110, oB: -110, y: +(act > 20.5), act, nx: {},
      entry: { action: 'original', active: { side: 'O', line: 20.5, oA: -110, oB: -110, model: m, tier: 'lean', at: 1, priceAt: 1 }, ...x } });
    const D = '2026-12-31', J = '2027-01-01', N = '2027-01-02';
    const R = [r('a', '1', D, 'nba_pts', .58, 25), r('b', '1', D, 'nba_ast', .57, 10), r('c', '2', D, 'nba_reb', .58, 10), r('d', '3', D, 'nba_pts', .65, 10), r('e', '4', D, 'nba_pts', .5515, 25),
      r('f', '1', J, 'nba_pts', .57, 10), r('g', '5', N, 'nba_pts', .58, 25, { pool: 'pick' }), r('h', '6', N, 'nba_pts', .58, 10, { pool: 'projection' }), r('i', '7', N, 'nba_pts', .58, 10)];
    SRC.recs = R; SRC.at = Date.now(); o.pool = R.map(x => nbaPoolOf(x) || ''); o.pick = R.map(x => !!nbaPick(x));
    SRC.recs = R; SRC.at = Date.now(); o.rc = [D, J, N].map(d => recapSignals(R.filter(x => x.start.startsWith(d)), d).length);
    o.top = [D, N].map(d => selRecap(d, '', R.filter(x => x.start.startsWith(d))).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '));
    o.img = [D, N].map(d => /data-rpx/.test(rpHtml(recapSignals(R.filter(x => x.start.startsWith(d)), d), d)));
    o.card = nbaCardHtml(R).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '); o.none = nbaCardHtml([]).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    SRC.out = srcCompute(); document.querySelector('[data-view="tracker"]').click(); cbsPaint(); o.w = document.documentElement.scrollWidth <= innerWidth; return o; });
  const w = JSON.stringify;
  ok('old nights are re-scored, new ones use the server pool', w(o.pool) === w(['pick', 'projection', 'projection', 'projection', 'watch', 'pick', 'pick', 'projection', '']), o.pool);
  ok('only picks count', w(o.pick) === w([true, false, false, false, false, true, true, false, false]), o.pick); ok('recap lists them', w(o.rc) === '[1,1,1]', o.rc);
  ok('recap says back-tested and keeps the first record', /Back-tested/.test(o.top[0]) && /Official signals 1–0/.test(o.top[0]) && /watchlist 2–0/.test(o.top[0]) && /As first posted: 2–3/.test(o.top[0]) && o.top[1] === '', o.top);
  ok('no share image on re-scored nights', w(o.img) === '[false,true]', o.img);
  ok('NBA card', /Live from Jan 2, 2027 Official signals 1–0/.test(o.card) && /Back-tested Official signals 1–1/.test(o.card), o.card.slice(0, 500)); ok('stored numbers until both nights load', /52–27/.test(o.none), o.none.slice(0, 300));
  ok('no sideways scroll', o.w); ok('no errors', !errors.length, errors); await browser.close(); console.log(bad ? 'FOUND ' + bad : 'nbaresel ok'); process.exit(bad ? 1 : 0); })();
