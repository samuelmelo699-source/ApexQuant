// Server checks without a browser: node tests/server.mjs
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
const mem = new Map();
globalThis.__AQ_STORE__ = { get: async k => mem.has(k) ? JSON.parse(mem.get(k)) : null, getWithMetadata: async k => mem.has(k) ? { data: JSON.parse(mem.get(k)), etag: '1' } : null, setJSON: async (k, v) => { mem.set(k, JSON.stringify(v)); return { modified: true }; }, delete: async k => mem.delete(k), list: async ({ prefix }) => ({ blobs: [...mem.keys()].filter(k => k.startsWith(prefix)).map(key => ({ key })) }) };
delete process.env.PAYWALL_ON;
const t = async (name, f) => { try { await f(); console.log('ok   ' + name); } catch (e) { console.log('FAIL ' + name + '\n     ' + e.message); process.exitCode = 1; } };
const src = await readFile(new URL('../index.html', import.meta.url), 'utf8');
await t('no two top-level functions share a name (the later one silently wins)', () => {
  const m = src.split('<script>').pop(), c = {}; for (const [, n] of m.matchAll(/^(?:async )?function ([\w$]+)/gm)) c[n] = (c[n] || 0) + 1;
  assert.deepEqual(Object.keys(c).filter(k => c[k] > 1), []);
});
await t('no keys or email addresses in the code', async () => {
  const files = ['index.html', 'admin.html', 'js/clip.js', ...(await readdir(new URL('../netlify/functions/', import.meta.url))).map(f => 'netlify/functions/' + f)];
  for (const f of files) { const s = await readFile(new URL('../' + f, import.meta.url), 'utf8');
    assert.ok(!/discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]{20,}/.test(s), f + ' has a Discord webhook'); assert.ok(!/apiKey=[0-9a-f]{32}/.test(s), f + ' has an Odds API key'); assert.ok(!/[\w.]+@(gmail|yahoo|outlook|icloud|hotmail)\.com/i.test(s), f + ' has an email address'); }
});
await t('every server function loads', async () => { for (const f of await readdir(new URL('../netlify/functions/', import.meta.url))) await import('../netlify/functions/' + f); });
await t('markets taken off the site are off everywhere', async () => {
  const lists = []; for (const f of ['index.html', 'netlify/functions/data.mjs', 'netlify/functions/public.mjs', 'netlify/functions/snapshot.mjs']) lists.push((await readFile(new URL('../' + f, import.meta.url), 'utf8')).match(/REMOVED_MKT\s*=\s*new Set\(\[([^\]]*)\]/)?.[1].replace(/\s/g, ''));
  assert.ok(lists[0]); assert.equal(new Set(lists).size, 1, lists.join(' | '));
});
const { default: data, lineHist } = await import('../netlify/functions/data.mjs');
const call = (p, body) => data(new Request('https://x.test/api/data/' + p, { method: body ? 'POST' : 'GET', headers: { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' }, body: body && JSON.stringify(body) })).then(r => r.json());
await t('the first price of a pick is never overwritten', async () => {
  const start = new Date(Date.now() + 36e5).toISOString(), rec = (t, f, x) => ({ k: 'NBA:1:sp', kind: 'game', mkt: 'sp', sport: 'NBA', eid: '1', start, line: -3, p: .55, t, f: { t: f, line: -f }, ...x });
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(Date.parse(start)), get = async () => (await call('preds?days=' + day))[0];
  await call('preds', { preds: [rec(10, 5)] }); await call('preds', { preds: [rec(20, 9)] }); assert.equal((await get()).f.t, 5); assert.equal((await get()).t, 20);
  await call('preds', { preds: [rec(30, 2)] }); assert.equal((await get()).f.t, 2);
  const g = rec(40, 7, { y: 1 }); delete g.f; await call('preds', { preds: [g] }); assert.equal((await get()).f.t, 2); assert.equal((await get()).y, 1);
});
await t('saved line snapshots boil down to the most-posted number', () => {
  const bk = (key, p) => ({ key, markets: [{ key: 'spreads', outcomes: [{ name: 'H', price: -110, point: p }, { name: 'A', price: -110, point: -p }] }] });
  const [o] = lineHist([{ t: 1, list: [{ id: 'e', home_team: 'H', away_team: 'A', commence_time: 'x', bookmakers: [bk('a', -3), bk('b', -3), bk('pinnacle', -3.5)] }] }]);
  assert.deepEqual(o.s[0].slice(0, 5), [1, -3, 0.5, -110, -110]);
});
