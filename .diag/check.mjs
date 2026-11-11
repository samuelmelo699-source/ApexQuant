// Live site, real data: does college basketball get game lines? (server snapshots + one direct Odds API call)
import { chromium } from 'playwright';
const SITE = 'https://modelcitizenapp.netlify.app';
const et = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
try { const s = await (await fetch(`${SITE}/api/data/lines?sport=CBB&day=${et}`)).json(); console.log('SERVER snapshots CBB', et, Array.isArray(s) ? s.length : s, Array.isArray(s) && s.length ? `last ${new Date(s[s.length - 1].t).toISOString()} games ${s[s.length - 1].list.length}` : ''); } catch (e) { console.log('SERVER err', e.message); }
try { const ev = await (await fetch(`${SITE}/api/odds/basketball_ncaab/events`)).json(); console.log('ODDSAPI events (free)', ev.length, 'next 6h:', ev.filter(e => Date.parse(e.commence_time) - Date.now() < 6 * 3600e3).length); } catch (e) { console.log('events err', e.message); }
const b = await chromium.launch(), p = await b.newPage(); let oddsCalls = [];
await p.route('**/*', async r => { const u = r.request().url();
  if (u.startsWith(SITE + '/api/')) { if (u.includes('/api/odds/') && !u.includes('/ping') && !u.includes('/events')) oddsCalls.push(u.replace(SITE, '').slice(0, 120));
    try { const res = await fetch(u, { method: r.request().method(), body: r.request().postData() || undefined, headers: { 'content-type': 'application/json' } }); return r.fulfill({ status: res.status, headers: { 'content-type': res.headers.get('content-type') || 'application/json' }, body: Buffer.from(await res.arrayBuffer()) }); } catch { return r.abort(); } }
  if (/espn\.com/.test(u)) { try { const res = await fetch(u); return r.fulfill({ status: res.status, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' }, body: Buffer.from(await res.arrayBuffer()) }); } catch { return r.abort(); } }
  return r.continue(); });
await p.goto(SITE + '/'); await p.waitForTimeout(6000);
await p.evaluate(() => document.querySelector('#sportPills [data-sport="CBB"]').click());
for (let i = 0; i < 40; i++) { await p.waitForTimeout(3000); if (await p.evaluate(() => !APP.loading && [...REG.events.values()].some(e => e.sport === 'CBB'))) break; }
await p.waitForTimeout(8000);
const r = await p.evaluate(() => { const evs = [...REG.events.values()].filter(e => e.sport === 'CBB' && e.state === 'pre').sort((a, b) => new Date(a.start) - new Date(b.start));
  const today = evs.filter(e => new Date(e.start).toLocaleDateString('en-US', { timeZone: 'America/New_York' }) === new Date().toLocaleDateString('en-US', { timeZone: 'America/New_York' }));
  const has = e => { const L = linesFor(e); return L.spread != null || L.total != null || L.homeMl != null; };
  return { hasOdds: hasOdds(), server: SERVER.on, gameLinesSetting: STORE.ol.gameLines, glMsg: GL.msg?.CBB, glData: GL.data?.CBB ? { t: new Date(GL.data.CBB.t).toISOString(), n: GL.data.CBB.list.length, server: GL.data.CBB.server } : null,
    today: today.length, todayWithLine: today.filter(has).length, espnLine: today.filter(e => e.odds?.spread != null || e.odds?.total != null).length,
    sample: today.slice(0, 14).map(e => { const L = linesFor(e); return `${new Date(e.start).toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' })} ${e.awayName} @ ${e.homeName}: ${L.spread ?? '-'} / ${L.total ?? '-'} / ML ${L.awayMl ?? '-'} ${L.homeMl ?? '-'} ${L.provider || ''}`; }),
    log: (window.REQ_LOG || window.LOG || []).slice?.(-6) }; });
console.log('APP', JSON.stringify({ ...r, sample: undefined }));
for (const s of r.sample) console.log('GAME', s);
console.log('PAID ODDS CALLS', oddsCalls);
await b.close();
