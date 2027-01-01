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
await t('Proven uses the same % on the server and in the app, and older days keep the old bar', async () => {
  const V = await import('../netlify/functions/_proven.mjs'), pick = re => { const m = src.match(re); assert.ok(m, String(re)); return m[0]; };
  const app = new Function(`const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));${pick(/const NFL_K=\{[^}]*\};/)}${pick(/const PC_K = [\d.]+/)};${pick(/const pcSlope=.*/)}\n${pick(/const pcPow = .*/)}\n${pick(/function nflTail\([\s\S]*?\n\}/)}
    const PV={d:{p:.63}};${pick(/const PV_NFL_K = .*/)}\n${pick(/const PV_NFL_EASE = .*/)}\nconst etDayOf=t=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York'}).format(t);${pick(/function pvBarOK\([\s\S]*?\n\}/)};return {NFL_K,shown:(sp,m,p)=>{const b=pcPow(p,pcSlope(sp,m));return sp==='NFL'?nflTail(b,m):b},pvBarOK}`)();
  for (const [sp, ms] of [['NBA', ['nba_pts']], ['NFL', [...Object.keys(app.NFL_K), 'other']]]) for (const m of ms) for (let p = .5; p < .999; p += .003) {
    assert.ok(Math.abs(app.shown(sp, m, p) - V.pvShown(sp, m, p)) < 1e-9, `${sp} ${m} ${p}`);
    for (const day of ['2026-12-24', '2026-12-27', '2026-12-28', '2026-12-30', '2026-12-31', '2027-01-03']) { const srv = V.pvBar(sp, m, p, day);
      assert.equal(app.pvBarOK({ sport: sp, market: m, start: day + 'T18:00:00Z' }, p), srv, `${sp} ${m} ${p} ${day}`);
      if (sp === 'NBA' || day < V.PV2_NFL_FROM) assert.equal(srv, p >= V.PV2_RAW); } }
});
await t('first basket by position: free throws skipped, both teams read, shares add to 100%, backfill finishes', async () => {
  const { readFirst, fbTable, nbaFbUpdate } = await import('../netlify/functions/_nbafb.mjs'), real = globalThis.fetch, now = Date.parse('2024-10-26T16:00:00Z');
  const sum = (a, h, seed) => { const L = ['G', 'F', 'C'], ath = t => L.map((l, i) => ({ athlete: { id: `${t}0${i}`, displayName: `P${t}${l}`, position: { abbreviation: l } } })), play = (t, i, x) => ({ scoringPlay: true, scoreValue: 2, team: { id: t }, participants: [{ athlete: { id: `${t}0${i}` } }], text: 'makes layup', ...x });
    return { header: { competitions: [{ status: { type: { completed: true } }, competitors: [{ homeAway: 'home', team: { id: h } }, { homeAway: 'away', team: { id: a } }] }] }, boxscore: { players: [a, h].map(t => ({ team: { id: t }, statistics: [{ athletes: ath(t) }] })) },
      plays: [play(h, 0, { scoreValue: 1, text: 'makes free throw 1 of 2' }), play(h, 2, { scoringPlay: false, text: 'misses' }), play(a, seed % 3), play(a, 2), play(h, 1), play(h, 0)] }; };
  const r = readFirst(sum('5', '9', 1)); assert.deepEqual([r.pa, r.ph, r.first], ['501', '901', 0]); assert.equal(readFirst(sum('99', '9', 1)), null);
  const games = {}; let k = 0; for (const day of ['20241022', '20241023', '20241024', '20241025']) for (let i = 1; i <= 30; i += 2) games[String(++k)] = { day, a: String(i), h: String(i + 1) };
  globalThis.fetch = async u => { const s = new URL(u), ev = s.searchParams.get('event'), d = s.searchParams.get('dates'), body = ev ? sum(games[ev].a, games[ev].h, +ev) : { events: Object.entries(games).filter(([, g]) => g.day === d).map(([id]) => ({ id, date: '2024-10-22T23:00Z', status: { type: { completed: true } }, season: { type: 2 } })) }; return { ok: true, json: async () => body }; };
  try { const mem2 = {}, st = { get: async x => mem2[x] ? JSON.parse(mem2[x]) : null, setJSON: async (x, v) => { mem2[x] = JSON.stringify(v); } }; let o; for (let i = 0; i < 3; i++) o = await nbaFbUpdate(st, { now, maxGames: 25 });
    assert.deepEqual([o.games, o.left, o.days], [60, 0, 0]); assert.equal(o.ready, false); assert.equal(o.teams['2'].s.F[0], 1);   // home side always F
    for (const x of Object.values(o.teams)) for (const z of ['s', 'a']) assert.ok(Math.abs(x[z].G[0] + x[z].F[0] + x[z].C[0] - 1) < .003);
    assert.equal(o.teams['1'].a.F[0], 1); assert.equal(o.teams['1'].a.F[1], 1);
    // this season only: last season's games leave the table (raw kept), and a table built the old way is rebuilt without waiting for a new game
    const raw = await st.get('nba/fb-raw'); raw.games.old = [Date.parse('2024-03-01T23:00Z'), '1', '2', '100', '200', 0]; await st.setJSON('nba/fb-raw', raw);
    const was = await st.get('nba/fb-pos'); delete was.min; was.games = 999; await st.setJSON('nba/fb-pos', was);
    o = await nbaFbUpdate(st, { now }); assert.equal(o.games, 60); assert.equal((await st.get('nba/fb-pos')).games, 60); assert.ok((await st.get('nba/fb-raw')).games.old);
  } finally { globalThis.fetch = real; }
});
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

await t('Citizen Locks: tougher player bar, one NFL lock per player', async () => {
  const { lockOK, lockOne } = await import('../netlify/functions/_proven.mjs'), c = (g, hit, books) => ({ g, hit, books });
  for (const [sp, x, want] of [['NBA', c(12, .65, .55), true], ['NBA', c(11, .8, .5), false], ['NBA', c(20, .64, .5), false], ['NBA', c(20, .66, .57), false], ['NFL', c(6, .65, .55), true], ['NFL', c(5, .8, .5), false], ['NFL', c(6, .6, .5), false], ['NFL', c(7, .66, .57), false], ['NBA', undefined, false]]) assert.equal(lockOK(sp, x), want, `${sp} ${JSON.stringify(x)}`);
  const n = (id, sport, pid, p, y, pv = 1) => ({ id, sport, eid: '9', pid, p, y, pv }), L = [n('a', 'NFL', '1', .58, 1), n('b', 'NFL', '1', .61, 0), n('c', 'NFL', '1', .7, 1, 0), n('d', 'NFL', '2', .55, 1), n('e', 'NBA', '3', .6, 1), n('f', 'NBA', '3', .7, 1)];
  lockOne(L); assert.deepEqual(L.filter(x => x.pv === 1).map(x => x.id), ['b', 'd', 'e', 'f'], 'the higher model % stays even when it lost; NBA has no limit');
});
await t('Citizen Locks: NBA picks need a 65% model chance from Dec 31, started games stay; earlier nights are counted with it, saved picks stay', async () => {
  const { lockP, LOCK_P } = await import('../netlify/functions/_proven.mjs'), n = (sport, p) => ({ sport, p });
  for (const [x, want] of [[n('NBA', .65), true], [n('NBA', .64), false], [n('NBA', null), false], [n('NFL', .55), true]]) assert.equal(lockP(x), want);
  const st = await (await import('../netlify/functions/_shared.mjs')).store(), D = t => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(t), real = Date.now, now = Date.parse('2027-01-02T20:00:00Z'), day = D(now);
  const keep = [await st.get('preds/index', { type: 'json' }), await st.get('preds/pvp', { type: 'json' }), await st.get('pieces/sum', { type: 'json' })];
  await st.setJSON('preds/index', { '2026-12-20': 1 }); await st.setJSON('preds/pvp', { days: { '2026-12-20': { t: { 'NBA|1': [40, 28, 21, 40, 14, 'Strong', 'A'] } } } }); await st.setJSON('pieces/sum', {});
  const x = (mk, p, h) => ({ id: `NBA|9|1|${mk}`, sport: 'NBA', eid: '9', pid: '1', mk, name: 'n', ou: 'o', line: 5.5, price: -200, p, start: new Date(now + h * 36e5).toISOString(), pv: 1, lk: 2 });
  await st.setJSON('pieces/' + day, Object.fromEntries([x('hi', .7, 2), x('lo', .6, 2), x('begun', .6, -1)].map(p => [p.id, p])));
  Date.now = () => now; let r; try { r = await call('pieces?day=' + day); } finally { Date.now = real; }
  assert.deepEqual(r.list.map(p => p.mk).sort(), ['begun', 'hi']); assert.equal(r.sum[day].NBA.n, 2);
  const old = '2026-12-29', y = (mk, p, w) => ({ ...x(mk, p, 0), start: '2026-12-30T01:00:00Z', y: w, act: w ? 9 : 1 }), P = [y('hi', .7, 1), y('lo', .6, 0)]; await st.setJSON('pieces/' + old, Object.fromEntries(P.map(p => [p.id, p])));
  await st.setJSON('pieces/sum', { [old]: { NBA: { n: 2, w: 1, l: 1, v: 0, u: -1 }, pv: 1, lk: 3 } }); Date.now = () => now; try { r = await call('pieces?day=' + old); } finally { Date.now = real; }
  assert.deepEqual([r.list.map(p => p.mk), r.sum[old].NBA.w, r.sum[old].NBA.l], [['hi'], 1, 0]); assert.equal((await st.get('pieces/' + old, { type: 'json' }))['NBA|9|1|lo'].pv, 1, 'the posted pick stays saved'); await st.setJSON('pieces/' + old, {});
  await st.setJSON('preds/index', keep[0] || {}); await st.setJSON('preds/pvp', keep[1] || null); await st.setJSON('pieces/sum', keep[2] || {}); await st.setJSON('pieces/' + day, {});
});
await t('Citizen Locks: an older night is re-scored once, results stay', async () => {
  const st = await (await import('../netlify/functions/_shared.mjs')).store(), day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(Date.now() - 2 * 864e5), before = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(Date.now() - 5 * 864e5);
  const keep = [await st.get('preds/index', { type: 'json' }), await st.get('preds/pvp', { type: 'json' }), await st.get('pieces/sum', { type: 'json' })];
  await st.setJSON('preds/index', { [before]: 1 }); await st.setJSON('preds/pvp', { days: { [before]: { t: { 'NBA|1': [40, 28, 21, 40, 14, 'Strong', 'A'], 'NBA|2': [20, 13, 10, 20, 7, 'Few games', 'B'], 'NFL|3': [20, 13, 10, 20, 7, 'Nfl', 'C'] } } } });
  const x = (sp, pid, y) => ({ id: `${sp}|9|${pid}|m`, sport: sp, eid: '9', pid, mk: 'm', name: 'n' + pid, ou: 'o', line: 5.5, price: -200, p: .7, start: new Date(Date.now() - 2 * 864e5).toISOString(), pv: 1, y, act: y ? 9 : 2 });
  const L = [x('NBA', '1', 1), x('NBA', '2', 0), x('NFL', '3', 1)], S = { n: 2, w: 1, l: 1, v: 0, u: -1 };
  await st.setJSON('pieces/' + day, Object.fromEntries(L.map(p => [p.id, p]))); await st.setJSON('pieces/sum', { [day]: { NBA: S, NFL: { n: 1, w: 1, l: 0, v: 0, u: 1 }, pv: 1 } });
  const other = await call('pieces');   // opening any night re-scores the older ones
  assert.deepEqual(other.sum[day].NBA, { n: 1, w: 1, l: 0, v: 0, u: 1 }); assert.deepEqual(other.sum[day].NFL, { n: 1, w: 1, l: 0, v: 0, u: 1 }); assert.equal(other.sum[day].lk, 4);
  const saved = await st.get('pieces/' + day, { type: 'json' }); assert.equal(Object.keys(saved).length, 3); assert.equal(saved['NBA|9|2|m'].pv, 0); assert.equal(saved['NBA|9|2|m'].y, 0); assert.equal(saved['NBA|9|1|m'].y, 1);
  assert.deepEqual((await call('pieces?day=' + day)).list.map(p => p.id).sort(), ['NBA|9|1|m', 'NFL|9|3|m']);
  await st.setJSON('preds/index', keep[0] || {}); await st.setJSON('preds/pvp', keep[1] || null); await st.setJSON('pieces/sum', keep[2] || {}); await st.setJSON('pieces/' + day, {});
});
await t('proven picks: locked before tip, first line kept, graded once from the stat', async () => {
  const real = Date.now, start = new Date(real() + 36e5).toISOString(), id = 'NBA|1|2|nba_pts', day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(Date.parse(start));
  const pick = x => ({ id, sport: 'NBA', name: 'A', ou: 'o', line: 20.5, price: -300, start, ...x }), get = async () => (await call('pieces?day=' + day)).list;
  await call('pieces', { picks: [pick(), pick({ id: 'NBA|1|3|nba_pts', start: new Date(real() - 6e4).toISOString() }), pick({ id: 'NBA|1|4|nba_pts', price: -900 })] });
  await call('pieces', { picks: [pick({ line: 15.5 })] }); let L = await get(); assert.equal(L.length, 1); assert.equal(L[0].line, 20.5);
  await call('pieces', { day, grades: [{ id, y: 1, act: 25 }] }); assert.equal((await get())[0].y, undefined);
  try { Date.now = () => real() + 5 * 36e5; await call('pieces', { day, grades: [{ id, y: 1, act: 18 }] }); await call('pieces', { day, grades: [{ id, y: 1, act: 30 }] }); } finally { Date.now = real; }
  const r = await call('pieces?day=' + day); assert.equal(r.list[0].y, 0); assert.equal(r.list[0].act, 18); assert.deepEqual(r.sum[day].NBA, { n: 1, w: 0, l: 1, v: 0, u: -3 });
});

await t('OverEdge log: server rows fill the gaps, the earlier look of a game counts once, a final carries over', async () => {
  const c = (id, at, line, x) => ({ id, lg: 'NCAA', m: 'A @ B', cp: '10', at, line, mg: 9, po: .55, y: null, ...x }), n = Date.now() - 36e5;
  mem.set('ue/check', JSON.stringify({ 'NCAA:1|10': c('NCAA:1|10', n, 150.5, { fin: 155, y: 1 }), 'NCAA:2|10': c('NCAA:2|10', n, 140.5) }));
  mem.set('ue/watch/check', JSON.stringify({ 'NCAA:1|10': c('NCAA:1|10', n - 3e4, 156.5, { w: 1 }), 'NCAA:2|10': c('NCAA:2|10', n + 3e4, 141.5, { w: 1 }), 'NCAA:3|10': c('NCAA:3|10', n, 130.5, { w: 1 }) }));
  const L = await call('uecheck'), by = Object.fromEntries(L.map(x => [x.id, x])); assert.equal(L.length, 3);
  assert.deepEqual([by['NCAA:1|10'].line, by['NCAA:1|10'].y, by['NCAA:2|10'].line, by['NCAA:3|10'].w], [156.5, 0, 140.5, 1]);
  mem.delete('ue/check'); mem.delete('ue/watch/check');
});

// ---- the UnderEdge watcher (no screen open) on made-up games, clock and prices
await t('the server runs the same UnderEdge rules as the page', async () => {
  const { build } = await import('../tools/build-ue-rules.mjs');
  assert.equal((await readFile(new URL('../netlify/functions/_ue_rules.mjs', import.meta.url), 'utf8')).replace(/\r/g, ''), await build(), 'run: node tools/build-ue-rules.mjs');
});
{
  const { runWatch } = await import('../netlify/functions/_uewatch.mjs'), realFetch = globalThis.fetch, realNow = Date.now;
  const T0 = Date.parse('2026-12-22T00:00:00Z'), tip = new Date(T0 - 60 * 60e3).toISOString(); let clock = T0, paid = 0, posts = [], G, line, espnDown = false;
  const team = (n, ha, sc, id) => ({ homeAway: ha, score: String(sc), team: { displayName: n, shortDisplayName: n, abbreviation: n.slice(0, 3), conferenceId: id }, linescores: [] });
  const board = lg => ({ events: lg !== 'mens' ? [] : [{ id: '9', date: tip, competitions: [{ date: tip, competitors: [team('Duke Blue Devils', 'home', G.hs, '2'), team('Clemson Tigers', 'away', G.as, '2')], status: { period: G.p, displayClock: G.c, type: { state: G.st, shortDetail: G.c } } }] }] });
  const start = async (mode, g, l) => { mem.clear(); clock = T0; paid = 0; posts = []; espnDown = false; G = g; line = l; if (mode) mem.set('ue/watch/mode', JSON.stringify({ mode })); mem.set('ue/pre2/2026-12-21', JSON.stringify({ 'NCAA:9': 140 })); };
  const step = async (g, l) => { if (g) G = { ...G, ...g }; if (l) line = l; const r = await runWatch(clock); clock += 60e3; return r; }, get = k => mem.has(k) ? JSON.parse(mem.get(k)) : null;
  process.env.ODDS_API_KEY = 'test'; process.env.DISCORD_UE_WEBHOOK = 'https://discord.com/api/webhooks/1/x';
  Date.now = () => clock;
  globalThis.fetch = async u => { u = String(u);
    if (/espn\.com/.test(u)) { if (espnDown) throw new Error('down'); return Response.json(board(/womens/.test(u) ? 'womens' : /mens/.test(u) ? 'mens' : 'nba')); }
    if (/the-odds-api/.test(u)) { paid++; return Response.json([{ id: 'o', commence_time: tip, home_team: 'Duke Blue Devils', away_team: 'Clemson Tigers', bookmakers: [{ key: 'fanduel', title: 'FanDuel', last_update: new Date(clock).toISOString(), markets: [{ key: 'totals', outcomes: [{ name: 'Over', point: line, price: -110 }, { name: 'Under', point: line, price: -108 }] }] }] }], { headers: { 'x-requests-last': '1', 'x-requests-remaining': '90000' } }); }
    if (/discord/.test(u)) { posts.push(u); return new Response('ok'); }
    throw new Error('unexpected ' + u); };
  const quiet = { st: 'in', p: 1, c: '10:00', as: 16, hs: 17 }, hot = { st: 'in', p: 1, c: '6:00', as: 24, hs: 25 };   // hot = TAKE NOW at 150 (opener 140)
  await t('watcher: pays for no line while no total could be a play', async () => { await start(null, { st: 'in', p: 1, c: '12:00', as: 13, hs: 13 }, 138); for (let i = 0; i < 5; i++) await step(); assert.equal(paid, 0); assert.equal(get('ue/watch/state').live, 1); });
  await t('watcher: silent by default, logs the play once and tells nobody', async () => {
    await start(null, quiet, 141); await step(); await step(hot, 150); await step(); await step();
    const L = Object.values(get('ue/watch/log')); assert.equal(L.length, 1); assert.equal(L[0].line, 150); assert.equal(L[0].trig, 'inf'); assert.equal(L[0].price, -108); assert.equal(get('ue/log'), null); assert.equal(posts.length, 0); assert.ok(paid <= 2, 'paid ' + paid);
    await step({ st: 'post', p: 2, c: '0:00', as: 70, hs: 72 }); assert.equal(Object.values(get('ue/watch/log'))[0].y, 1);
  });
  await t('watcher: live goes to the record, one Discord post, and never repeats a screen', async () => {
    await start('live', hot, 150); await step(); assert.equal(Object.values(get('ue/log')).length, 1); assert.equal(posts.length, 1);
    const push = (await import('../netlify/functions/push.mjs')).default, item = { id: 'ue:NCAA:9', g: 'NCAA:9', kind: 'ue', title: 'x', p: .6 };
    await push(new Request('https://x.test/api/push/alert', { method: 'POST', headers: { 'sec-fetch-site': 'same-origin' }, body: JSON.stringify({ items: [item] }) })); assert.equal(posts.length, 1);
    await step({ st: 'post', p: 2, c: '0:00', as: 80, hs: 81 }); assert.equal(Object.values(get('ue/log'))[0].y, 0);
  });
  await t('watcher: a screen that saw the play first keeps its line', async () => { await start('live', hot, 150); mem.set('ue/log', JSON.stringify({ 'NCAA:9': { id: 'NCAA:9', lg: 'NCAA', line: 151.5, at: T0 - 5000, y: null } })); await step(); assert.equal(get('ue/log')['NCAA:9'].line, 151.5); });
  await t('watcher: off spends nothing, an ESPN outage is shown and retried, no run twice in a minute', async () => {
    await start('off', hot, 150); await step(); assert.equal(paid, 0); assert.equal(get('ue/watch/state'), null);
    await start(null, hot, 150); espnDown = true; await step(); assert.match(get('ue/watch/state').err, /down/); assert.equal(paid, 0); espnDown = false; await step(); assert.equal(paid, 1); clock -= 50e3; assert.equal(await runWatch(clock), 'already ran');
  });
  await t('watcher: stops at the daily credit limit', async () => { await start(null, hot, 150); mem.set('ue/watch/state', JSON.stringify({ day: '2026-12-21', credits: 900 })); await step(); assert.equal(paid, 0); assert.match(get('ue/watch/state').err, /daily limit/); });
  await t('watcher: saves the OverEdge checkpoint with no screen open, once, grades it, tells nobody', async () => {
    const at10 = { st: 'in', p: 2, c: '9:40', as: 50, hs: 60 }; await start(null, at10, 141); await step(); await step({ c: '9:00' }); await step({ c: '8:45' });
    let C = Object.values(get('ue/watch/check') || {}); assert.equal(C.length, 1); assert.equal(C[0].id, 'NCAA:9|10'); assert.equal(C[0].mg, 10); assert.equal(C[0].line, 141); assert.equal(C[0].w, 1); assert.ok(C[0].po > 0 && C[0].po < 1); assert.ok(get('ue/watch/state').oeCr <= 1); assert.equal(get('ue/check'), null); assert.equal(posts.length, 0);
    await step({ st: 'post', p: 2, c: '0:00', as: 70, hs: 80 }); C = Object.values(get('ue/watch/check')); assert.equal(C[0].y, 1); assert.equal(C[0].fin, 150);
  });
  await t('watcher: a blowout already a bet at halftime is skipped, one that forms after counts', async () => {
    await start('silent', { p: 2, c: '20:00', as: 20, hs: 42, st: 'in' }, 146.5); await step(); let sh = get('ue/watch/shadow') || {}; assert.equal(Object.keys(sh).length, 1); assert.equal(sh['NCAA:9'].el, 20);
    await step({ c: '12:00', as: 33, hs: 57 }, 146.5); await step({ c: '5:00', as: 44, hs: 68 }, 140.5); assert.deepEqual(get('ue/watch/log') || {}, {}); assert.equal(posts.length, 0);
    await step({ c: '0:00', as: 50, hs: 78, st: 'post' }); assert.equal(get('ue/watch/shadow')['NCAA:9'].y, 1);
    await start('silent', { p: 2, c: '20:00', as: 27, hs: 36, st: 'in' }, 146.5); await step(); assert.equal(get('ue/watch/shadow'), null);
    await step({ c: '15:00', as: 30, hs: 50 }, 146.5); const L = Object.values(get('ue/watch/log') || {}); assert.equal(L.length, 1); assert.equal(L[0].trig, 'blow'); assert.equal(L[0].el, 25);
  });
  await t('watcher: pays nothing for OverEdge when the lead is out of range, the mark has passed or its cap is used', async () => {
    for (const g of [{ c: '9:40', as: 40, hs: 70 }, { c: '9:40', as: 60, hs: 60 }, { c: '7:30', as: 50, hs: 60 }]) { await start(null, { st: 'in', p: 2, ...g }, 141); const before = paid; await step(); assert.ok(!Object.keys(get('ue/watch/check') || {}).some(k => g.c === '7:30'), g.c); if (g.as === g.hs) assert.equal(paid, before); }
    await start(null, { st: 'in', p: 2, c: '9:40', as: 50, hs: 60 }, 141); mem.set('ue/watch/state', JSON.stringify({ day: '2026-12-21', oeDay: '2026-12-21', oeCr: 150, credits: 0 })); await step(); assert.equal(paid, 0);
  });
  globalThis.fetch = realFetch; Date.now = realNow; delete process.env.ODDS_API_KEY; delete process.env.DISCORD_UE_WEBHOOK;
}
await t('research: read-only, refused without the right key', async () => {
  const { default: h } = await import('../netlify/functions/research.mjs'), ask = (k, p = 'index', m = 'GET') => h(new Request('https://x.test/api/research/' + p, { method: m, headers: k ? { authorization: 'Bearer ' + k } : {} }));
  delete process.env.RESEARCH_KEY; assert.equal((await ask('')).status, 403); assert.equal((await ask('undefined')).status, 403);
  process.env.RESEARCH_KEY = 'r'.repeat(40); assert.equal((await ask('r'.repeat(39))).status, 403); assert.equal((await ask('')).status, 403); assert.equal((await ask('r'.repeat(40))).status, 200);
  assert.equal((await ask('r'.repeat(40), 'index', 'POST')).status, 405); for (const p of ['members', 'constructor', '__proto__', 'lineup']) assert.equal((await ask('r'.repeat(40), p)).status, 404); delete process.env.RESEARCH_KEY;
});
await t('robot key: saved odds only, may save picks, nothing else', async () => {
  const { sign, isRobot, isAdmin } = await import('../netlify/functions/_access.mjs'), { default: odds } = await import('../netlify/functions/odds.mjs'), was = globalThis.fetch;
  Object.assign(process.env, { PAYWALL_ON: '1', ACCESS_SECRET: 's'.repeat(40), ODDS_API_KEY: 'test' }); let live = 0;
  globalThis.fetch = async () => { live++; return new Response('{"id":"e1"}', { headers: { 'x-requests-last': '17', 'x-requests-remaining': '9' } }); };
  try {
    const m = { status: 'active', source: 'admin', name: 'Robot', sids: [{ s: 'a' }] }; assert.ok(isRobot(m)); assert.ok(!isAdmin(m)); assert.ok(!isRobot({ ...m, source: 'whop' })); assert.ok(!isRobot({ ...m, admin: true }));
    await globalThis.__AQ_STORE__.setJSON('members/rob', m); await globalThis.__AQ_STORE__.setJSON('members/hum', { ...m, name: 'Sam' });
    const tok = { rob: await sign({ m: 'rob', s: 'a' }), hum: await sign({ m: 'hum', s: 'a' }) };
    const ask = (w, id, x = '') => odds(new Request(`https://x.test/api/odds/basketball_nba/events/${id}/odds?markets=player_points&_c=900${x}`, { headers: { 'sec-fetch-site': 'same-origin', 'x-access': tok[w] } }));
    assert.equal((await ask('rob', 'g1')).status, 409); assert.equal(live, 0); assert.equal((await ask('hum', 'g1')).status, 200); assert.equal(live, 1); assert.equal((await ask('rob', 'g1')).headers.get('x-cache'), 'HIT'); assert.equal(live, 1);
    assert.equal((await ask('rob', 'g2', '&_w=news')).status, 409); process.env.ROBOT_CREDITS_DAY = '17'; assert.equal((await ask('rob', 'g2')).status, 409, 'no news, no spending'); assert.equal((await ask('rob', 'g2', '&_w=news')).status, 200); assert.equal((await ask('hum', 'g2')).headers.get('x-cache'), 'HIT', 'shared with everyone'); assert.equal((await ask('rob', 'g3', '&_w=news')).status, 409); assert.equal(live, 2);
    const post = (w, p) => data(new Request('https://x.test/api/data/' + p, { method: 'POST', headers: { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json', 'x-access': tok[w] }, body: '{}' }));
    assert.equal((await post('rob', 'ue')).status, 403); assert.equal((await post('rob', 'lineup')).status, 403); assert.equal((await post('rob', 'preds')).status, 200); assert.notEqual((await post('hum', 'ue')).status, 403);
  } finally { globalThis.fetch = was; for (const k of ['PAYWALL_ON', 'ACCESS_SECRET', 'ODDS_API_KEY', 'ROBOT_CREDITS_DAY']) delete process.env[k]; }
});
await t('picks after news: dropped on old odds, flipped on fresh ones, old tabs can do neither', async () => {
  const fs = await import('node:fs'), cut = s => { const i = s.indexOf('function settleEntry'); return s.slice(i, s.indexOf('\n}', i) + 2); }, src = f => cut(fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n'));
  assert.equal(src('index.html'), src('netlify/functions/data.mjs'), 'both copies match'); const settle = new Function('return ' + src('index.html'))();
  const now = 1e12, start = new Date(now + 20 * 6e4).toISOString(), obs = o => ({ start, t: now, line: 24.5, oA: -110, oB: -110, p: .6, pr: .6, mu: 27, mn: 36, slot: 'S1', observation: { context: 'b', side: 'O', priceAt: now - 6e4, checkedAt: now, material: true, tier: 'strong', model: .6, ...o } });
  const a = { line: 24.5, side: 'U', at: now - 36e5, oA: -110, oB: -110 }, old = { start, t: now - 36e5, entry: { context: 'a', active: a, first: a, close: { line: 24.5, priceAt: now - 36e5 } } }, bad = { at: a.at, line: 24.5, side: 'U', stillValid: false }, stale = { priceAt: now - 5 * 36e5 };
  const drop = settle(old, obs({ ...stale, original: bad }), now); assert.equal(drop.active, null); assert.equal(drop.action, 'withdrawn'); assert.equal(drop.wait, true);
  assert.equal(settle(old, obs({ ...stale, original: { ...bad, stillValid: true } }), now).active, a, 'still a good pick: stays');
  assert.equal(settle(old, obs({ ...stale, original: bad, checkedAt: undefined }), now).active, a, 'a tab that did not re-check'); assert.equal(settle(old, obs({ ...stale, original: bad, checkedAt: now - 9 * 6e4 }), now).active, a, 'checked too long ago');
  assert.equal(settle(old, obs({ ...stale, original: bad, context: 'a' }), now).active, a, 'no news: stays'); const then = { ...old, entry: drop };
  const flip = settle(then, obs({ material: false }), now); assert.equal(flip.active.side, 'O'); assert.equal(flip.action, 'flipped'); assert.equal(flip.wait, undefined); assert.equal(flip.previous, a);
  const none = settle(then, obs({ side: '' }), now); assert.equal(none.active, null); assert.equal(none.wait, undefined); assert.equal(settle(then, obs({ side: 'U' }), now).active, a, 'same side again: first line stands');
  const now2 = settle(old, obs({ original: bad }), now); assert.equal(now2.active.side, 'O', 'fresh odds: flips at once'); assert.equal(settle(old, obs({ ...stale, original: bad }), now + 30 * 6e4), old.entry, 'after tip: nothing changes');
});
await t('robot start: once per tip time plus a backup, silent without a token, retried when GitHub refuses', async () => {
  const { robotStart } = await import('../netlify/functions/robot-cron.mjs'), st = globalThis.__AQ_STORE__, now = Date.parse('2027-01-02T00:00:00Z'); let sent = [], code = 204;
  const ev = m => ({ date: new Date(now + m * 6e4).toISOString(), status: { type: { state: 'pre' } } }), get = async (u, o) => u.includes('github') ? (sent.push(JSON.parse(o.body).inputs.mode), { ok: code < 300, status: code }) : { ok: true, json: async () => ({ events: u.includes('nba') ? [ev(40), ev(40), ev(200)] : [] }) };
  delete process.env.ROBOT_GH_TOKEN; assert.equal(await robotStart(st, now, get), 'no token'); process.env.ROBOT_GH_TOKEN = 'x';
  try { code = 403; await robotStart(st, now, get); code = 204; await robotStart(st, now, get); await robotStart(st, now + 5 * 6e4, get); assert.deepEqual(sent, ['watch', 'watch'], 'refused, then started once'); await robotStart(st, now + 20 * 6e4, get); await robotStart(st, now + 25 * 6e4, get); await robotStart(st, now + 33 * 6e4, get); assert.equal(sent.length, 3, 'one backup, nothing in the last 10 minutes'); } finally { delete process.env.ROBOT_GH_TOKEN; }
});
await t('soft matchups: last-14-days ranks by position, 1 = allows the most', async () => {
  const { rank14 } = await import('../netlify/functions/_nbadef.mjs'), now = Date.parse('2027-01-01T12:00:00Z'), day = 864e5, R = { ids: ['a', 'b'], pl: { a: ['A', 'PG', 100, 5, 5, 0], b: ['B', 'C', 100, 5, 5, 0] }, games: {} }; let id = 1;
  const g = (ago, def, pts) => { R.games[id++] = [now - ago * day, 'x', def, [[0, 0, 30, pts, 4, pts / 2, 1], [1, 0, 30, 10, 9, 1, 0]]]; };
  for (const d of [1, 3, 5]) { g(d, 'soft', 30); g(d, 'tough', 10); } for (const d of [20, 22, 24, 26]) { g(d, 'tough', 60); g(d, 'rare', 20); }
  const r = rank14(R, null, now); assert.deepEqual([r.soft.PG.pts, r.rare.PG.pts, r.tough.PG.pts], [1, 2, 3], 'old games only count when there are under 3 recent ones'); assert.equal(r.soft.PG.ast, 1);
});
await t('UnderEdge clock: under a minute is read as seconds', () => import('./mock/clock.mjs'));
await t('robot: only runs near a game and only sends sign-in, picks and locks', async () => {
  const { soon, mayWrite, sportsSoon } = await import('../tools/robot/run.mjs'), ev = (h, s = 'pre') => ({ date: new Date(Date.now() + h * 36e5).toISOString(), status: { type: { state: s } } });
  assert.equal(soon([ev(1), ev(3), ev(-1), ev(1, 'in')]), 1); assert.deepEqual(await sportsSoon(async u => ({ events: /nba/.test(u) ? [ev(1)] : [ev(9)] })), ['NBA']);
  assert.ok(mayWrite('https://x.test/api/data/preds')); for (const p of ['push/ue', 'data/ue', 'data/lineup', 'access/admin', 'data/clicks']) assert.ok(!mayWrite('https://x.test/api/' + p));
});
