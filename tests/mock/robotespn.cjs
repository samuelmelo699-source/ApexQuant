// The robot fetches ESPN's feed for the page: cross-site answers arrive, at most 8 at once, errors pass through, nothing but GET, other sites untouched
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
(async () => { let bad = 0; const ok = (n, c, x = '') => { console.log(c ? 'ok  ' : 'FAIL', n, c ? '' : JSON.stringify(x)); if (!c) bad++; }, R = await import('../../tools/robot/run.mjs');
  const b = await chromium.launch(), page = await b.newPage(); let now = 0, top = 0, n = 0;
  await page.route('http://app.local/**', r => r.fulfill({ contentType: 'text/html', body: '<p>x' }));
  await R.espnDirect(page, async u => { n++; top = Math.max(top, ++now); await new Promise(f => setTimeout(f, 30)); now--; if (/gone/.test(u)) return new Response('{}', { status: 404 }); if (/down/.test(u)) throw new Error('no'); return new Response(JSON.stringify({ u }), { headers: { 'content-type': 'application/json' } }); });
  await page.goto('http://app.local/'); const o = await page.evaluate(async () => { const B = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/', g = (u, x) => fetch(u, x).then(async r => [r.status, (await r.json()).u], e => 'failed');
    return { many: (await Promise.all(Array.from({ length: 40 }, (_, i) => g(B + 'x' + i)))).filter(x => x[0] === 200).length, web: await g('https://site.web.api.espn.com/apis/a'), gone: (await g(B + 'gone'))[0], down: await g(B + 'down'), post: await g(B + 'y', { method: 'POST', body: 'a' }), after: (await g(B + 'z'))[0] }; });
  ok('40 answers reach the page', o.many === 40 && o.web[0] === 200, o); ok('8 at a time', top === 8, top); ok('errors pass through and the line keeps moving', o.gone === 404 && o.down === 'failed' && o.after === 200, o); ok('only GET', o.post === 'failed' && n === 44, [o.post, n]);
  await b.close(); console.log(bad ? 'FOUND ' + bad : 'robotespn ok'); process.exit(bad ? 1 : 0); })();
