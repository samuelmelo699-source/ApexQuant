import { requirePro, robotReq } from './_access.mjs';
// /api/odds/* → The Odds API with the key kept on the server (set ODDS_API_KEY in Netlify).
// Opt-in shared cache: a request that adds `_c=<seconds>` is answered from Netlify Blobs when an identical request
// (same path + params) was fetched within that many seconds, by any device. Only the Prop Outliers section and its
// moneyline tool send `_c`; every other caller behaves exactly as before (no `_c` → always a live call).
import { sameSite, json, logUsage, savePlines } from './_shared.mjs';
const MAX_TTL = 7200;   // never serve odds older than 2 hours from the shared cache (NBA props reload every 2 h, owner Nov 2026)
const PAID_PER_HOUR = +(process.env.ODDS_PAID_PER_HOUR || 150);
async function underLimit(req) {
  try {
    const ip = req.headers.get('x-nf-client-connection-ip') || req.headers.get('x-forwarded-for')?.split(',')[0].trim() || '';
    if (!ip) return true;
    const st = globalThis.__AQ_STORE__ || (await import('@netlify/blobs')).getStore({ name: 'apexquant', consistency: 'strong' });
    const k = `ratelimit/${await hashKey(ip)}/${Math.floor(Date.now() / 3600e3)}`, n = ((await st.get(k, { type: 'json' })) || 0) + 1;
    await st.setJSON(k, n); return n <= PAID_PER_HOUR;
  } catch { return true; }   // limiter trouble never blocks the app
}
async function robotMay() {
  const cap = +(process.env.ROBOT_CREDITS_DAY || 0); if (!(cap > 0)) return false;
  try { const st = globalThis.__AQ_STORE__ || (await import('@netlify/blobs')).getStore({ name: 'apexquant', consistency: 'strong' });
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date()), u = await st.get(`usage/${day}`, { type: 'json' });
    return Object.entries(u?.by || {}).filter(([k]) => / · robot$/.test(k)).reduce((a, [, n]) => a + n, 0) < cap; } catch { return false; }
}
const hashKey = async s => { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 40); };
const cacheParams = qs => [...qs.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join('&');
// Read-only fast path. Match the normal proxy's cache key exactly, including book selection.
// Never use the closing-line archive here, since it may retain withdrawn quotes.
async function savedBoards(req, qs) {
  if (req.method !== 'GET') return json({ error: 'GET only' }, 405);
  if (process.env.SAVED_BOARDS === '0') return json([]);
  const sk = qs.get('sport'), ids = (qs.get('ids') || '').split(',');
  const markets = qs.get('markets'), books = qs.get('bookmakers'), regions = qs.get('regions');
  const listOK = s => s && s.length <= 1800 && /^[a-z0-9_]+(,[a-z0-9_]+)*$/.test(s);
  if (!['basketball_nba', 'americanfootball_nfl'].includes(sk) ||
      ids.length > 8 || new Set(ids).size !== ids.length || !ids.every(id => /^[a-z0-9]{1,64}$/i.test(id)) ||
      !listOK(markets) || !!books === !!regions || !listOK(books || regions)) return json({error:'Invalid board request'}, 400);
  const params = new URLSearchParams({ ...(books ? {bookmakers:books} : {regions}), markets, oddsFormat:'american' });
  const pub = cacheParams(params);
  try {
    const st = globalThis.__AQ_STORE__ || (await import('@netlify/blobs')).getStore({ name:'apexquant', consistency:'strong' });
    const hits = await Promise.all(ids.map(async id => {
      try {
        const key = await hashKey(`${sk}/events/${id}/odds?${pub}`);
        const v = await st.get('oddscache/' + key, {type:'json'});
        if (!Number.isFinite(v?.t) || v.t > Date.now() || typeof v.body !== 'string' || v.body.length > 3000000) return;
        const data = JSON.parse(v.body), until = Date.parse(data?.commence_time) - Date.now();
        const ttl = until < 90 * 60000 ? 900 : until < 180 * 60000 ? 3600 : MAX_TTL;   // same steps as the page's propTtlMin
        if (!(until > 0) || data.id !== id || data.sport_key !== sk || !Array.isArray(data.bookmakers) ||
            Date.now() - v.t >= ttl * 1000) return;
        return { t:v.t, data };
      } catch { return; }
    }));
    // Omit oversize boards. The regular per-game route handles misses and fallbacks.
    let bytes = 2;
    return json(hits.filter(h => {
      if (!h) return false;
      const n = Buffer.byteLength(JSON.stringify(h), 'utf8') + 1;
      if (bytes + n > 3000000) return false;
      bytes += n;
      return true;
    }));
  } catch { return json([]); }
}
export default async (req, context) => {
import { requirePro, robotReq } from './_access.mjs';
// /api/odds/* → The Odds API with the key kept on the server (set ODDS_API_KEY in Netlify).
// Opt-in shared cache: a request that adds `_c=<seconds>` is answered from Netlify Blobs when an identical request
// (same path + params) was fetched within that many seconds, by any device. Only the Prop Outliers section and its
// moneyline tool send `_c`; every other caller behaves exactly as before (no `_c` → always a live call).
import { sameSite, json, logUsage, savePlines } from './_shared.mjs';
const MAX_TTL = 7200;   // never serve odds older than 2 hours from the shared cache (NBA props reload every 2 h, owner Nov 2026)
const PAID_PER_HOUR = +(process.env.ODDS_PAID_PER_HOUR || 150);
async function underLimit(req) {
  try {
    const ip = req.headers.get('x-nf-client-connection-ip') || req.headers.get('x-forwarded-for')?.split(',')[0].trim() || '';
    if (!ip) return true;
    const st = globalThis.__AQ_STORE__ || (await import('@netlify/blobs')).getStore({ name: 'apexquant', consistency: 'strong' });
    const k = `ratelimit/${await hashKey(ip)}/${Math.floor(Date.now() / 3600e3)}`, n = ((await st.get(k, { type: 'json' })) || 0) + 1;
    await st.setJSON(k, n); return n <= PAID_PER_HOUR;
  } catch { return true; }   // limiter trouble never blocks the app
}
async function robotMay() {
  const cap = +(process.env.ROBOT_CREDITS_DAY || 0); if (!(cap > 0)) return false;
  try { const st = globalThis.__AQ_STORE__ || (await import('@netlify/blobs')).getStore({ name: 'apexquant', consistency: 'strong' });
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date()), u = await st.get(`usage/${day}`, { type: 'json' });
    return Object.entries(u?.by || {}).filter(([k]) => / · robot$/.test(k)).reduce((a, [, n]) => a + n, 0) < cap; } catch { return false; }
}
const hashKey = async s => { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 40); };
const cacheParams = qs => [...qs.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join('&');
// Read-only fast path. Match the normal proxy's cache key exactly, including book selection.
// Never use the closing-line archive here, since it may retain withdrawn quotes.
async function savedBoards(req, qs) {
  if (req.method !== 'GET') return json({ error: 'GET only' }, 405);
  if (process.env.SAVED_BOARDS === '0') return json([]);
  const sk = qs.get('sport'), ids = (qs.get('ids') || '').split(',');
  const markets = qs.get('markets'), books = qs.get('bookmakers'), regions = qs.get('regions');
  const listOK = s => s && s.length <= 1800 && /^[a-z0-9_]+(,[a-z0-9_]+)*$/.test(s);
  if (!['basketball_nba', 'americanfootball_nfl'].includes(sk) ||
      ids.length > 8 || new Set(ids).size !== ids.length || !ids.every(id => /^[a-z0-9]{1,64}$/i.test(id)) ||
      !listOK(markets) || !!books === !!regions || !listOK(books || regions)) return json({error:'Invalid board request'}, 400);
  const params = new URLSearchParams({ ...(books ? {bookmakers:books} : {regions}), markets, oddsFormat:'american' });
  const pub = cacheParams(params);
  try {
    const st = globalThis.__AQ_STORE__ || (await import('@netlify/blobs')).getStore({ name:'apexquant', consistency:'strong' });
    const hits = await Promise.all(ids.map(async id => {
      try {
        const key = await hashKey(`${sk}/events/${id}/odds?${pub}`);
        const v = await st.get('oddscache/' + key, {type:'json'});
        if (!Number.isFinite(v?.t) || v.t > Date.now() || typeof v.body !== 'string' || v.body.length > 3000000) return;
        const data = JSON.parse(v.body), until = Date.parse(data?.commence_time) - Date.now();
        const ttl = until < 90 * 60000 ? 900 : until < 180 * 60000 ? 3600 : MAX_TTL;   // same steps as the page's propTtlMin
        if (!(until > 0) || data.id !== id || data.sport_key !== sk || !Array.isArray(data.bookmakers) ||
            Date.now() - v.t >= ttl * 1000) return;
        return { t:v.t, data };
      } catch { return; }
    }));
    // Omit oversize boards. The regular per-game route handles misses and fallbacks.
    let bytes = 2;
    return json(hits.filter(h => {
      if (!h) return false;
      const n = Buffer.byteLength(JSON.stringify(h), 'utf8') + 1;
      if (bytes + n > 3000000) return false;
      bytes += n;
      return true;
    }));
  } catch { return json([]); }
}
export default async (req, context) => {
  const url = new URL(req.url);
  const key = process.env.ODDS_API_KEY;
  if (url.pathname.endsWith('/ping')) return json({ ok: true, key: Boolean(key) });
  if (!key) return json({ error: 'ODDS_API_KEY is not set' }, 500);
  if (!sameSite(req)) return json({ error: 'forbidden' }, 403);
  { const g = await requirePro(req); if (g) return g; }   // PRO only when PAYWALL_ON=1 (else no-op)
  const path = url.pathname.replace(/^.*\/api\/odds\//, '');
  if (/^(icehockey_nhl|americanfootball_ncaaf|soccer_[a-z0-9_]+)(\/|$)/i.test(path) ||
      (path==='plines' && /^(icehockey_nhl|americanfootball_ncaaf|soccer_)/i.test(url.searchParams.get('sport')||'')))
    return json({error:'sport retired'},410);
  if (path === 'saved-boards') return savedBoards(req, url.searchParams);
  if (path === 'usage') {                            // credit log, last 14 days (see logUsage in _shared.mjs)
    const st = globalThis.__AQ_STORE__ || (await import('@netlify/blobs')).getStore({ name: 'apexquant', consistency: 'strong' }), out = {};
    for (let i = 0; i < 14; i++) { const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(Date.now() - i * 864e5));
      try { const u = await st.get(`usage/${day}`, { type: 'json' }); if (u) out[day] = { ...u, by: Object.fromEntries(Object.entries(u.by).sort((a, b) => b[1] - a[1])) }; } catch {} }
    return json(out);
  }
  if (path === 'sportslist') {                       // list of leagues the feed carries (free: costs no credits)
    const r = await fetch(`https://api.the-odds-api.com/v4/sports/?all=true&apiKey=${key}`);
    return new Response(await r.text(), { status: r.status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  }
  if (path === 'plines') {                          // today's saved pre-game props boards for a sport (free: no Odds API call)
    const sk = (url.searchParams.get('sport') || '').replace(/[^a-z0-9_]/gi, ''), day = url.searchParams.get('day') || '';
    if (!sk || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return json({ error: 'sport + day' }, 400);
    const st = globalThis.__AQ_STORE__ || (await import('@netlify/blobs')).getStore({ name: 'apexquant', consistency: 'strong' }), out = {};
    try { const { blobs } = await st.list({ prefix: `plines/${day}/` });
      for (const b of (blobs || []).slice(0, 40)) { const v = await st.get(b.key, { type: 'json' }).catch(() => null); if (v?.sk === sk && v.data) out[v.data.id] = v; } } catch {}
    return json(out);
  }
  if (!/^[a-z0-9_]+(\/events(\/[a-z0-9]+\/odds)?|\/odds)?$/i.test(path)) return json({ error: 'bad path' }, 400);
  const qs = new URLSearchParams(url.search); qs.delete('apiKey');
  const src = (qs.get('_s') || 'app').replace(/[^a-z0-9_-]/gi, '').slice(0, 20) || 'app'; qs.delete('_s');
  const ttl = Math.min(MAX_TTL, Math.max(0, parseInt(qs.get('_c') || '0', 10) || 0)); qs.delete('_c');
  // _f=<sec> (UnderEdge's fresh-line check, Dec 20 2026): use the shared copy only if it's at most that old, else pull live and refresh it
  const fresh = Math.min(ttl, Math.max(0, parseInt(qs.get('_f') || '0', 10) || 0)); qs.delete('_f');
  const pub = cacheParams(qs), robot = /\/odds$/.test(path) && await robotReq(req);   // the free events list is open to it
  let st = null, ck = null;
  if (ttl) {
    try {
      // strong consistency: an answer stored a second ago is visible to the next request (default reads can lag ~60 s)
      st = globalThis.__AQ_STORE__ || (await import('@netlify/blobs')).getStore({ name: 'apexquant', consistency: 'strong' });
      ck = `oddscache/${await hashKey(`${path}?${pub}`)}`;
      const hit = await st.get(ck, { type: 'json' });
      if (hit && Date.now() - hit.t < (robot ? MAX_TTL : fresh || ttl) * 1000)
        return new Response(hit.body, { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-cache': 'HIT', 'x-cache-age': String(Math.round((Date.now() - hit.t) / 1000)), 'x-requests-remaining': hit.rem || '' } });
    } catch { st = null; }   // cache trouble never blocks a live call
  }
  // 🤖 the cloud robot never spends more than ROBOT_CREDITS_DAY credits a day; unset = 0 = only odds someone already loaded
  if (robot && !(await robotMay())) return json({ error: 'robot: not in the shared cache' }, 409);
  // backstop: each visitor (IP) gets at most PAID_PER_HOUR live paid calls per hour (cache hits and the free events list don't count)
  if (/\/odds$/.test(path) && !(await underLimit(req))) return json({ error: 'Too many live odds requests from this connection, try again later.' }, 429);
  qs.set('apiKey', key);
  const r = await fetch(`https://api.the-odds-api.com/v4/sports/${path}?${qs}`);
  const body = await r.text(), rem = r.headers.get('x-requests-remaining') || '';
  if (st && ck && r.ok) { try { await st.setJSON(ck, { t: Date.now(), body, rem }); } catch {} }
  // Passive copy of already purchased full-game totals only. Never alter proxy responses.
  if (r.ok && context?.waitUntil && process.env.UE_STUDY_OFF!=='1' &&
      /^(basketball_nba|americanfootball_nfl)\/odds$/.test(path) &&
      qs.get('markets')?.split(',').includes('totals') && qs.get('oddsFormat')==='american') {
    const copyStudy = async () => {
      const t=Date.now(), list=JSON.parse(body).filter(x=>Date.parse(x.commence_time)<=t)
        .map(x=>({home_team:x.home_team,away_team:x.away_team,commence_time:x.commence_time,
          bookmakers:(x.bookmakers||[]).map(b=>({key:b.key,last_update:b.last_update,markets:b.markets?.filter(m=>m.key==='totals')}))}))
      if(!list.length)return
      const db=st || globalThis.__AQ_STORE__ || (await import('@netlify/blobs')).getStore({name:'apexquant',consistency:'strong'})
      await db.setJSON('ue-quotes-v1/'+path.split('/')[0],{t,list})
    }
    try { context.waitUntil(copyStudy().catch(()=>{})) } catch {}
  }
  if (r.ok) await logUsage(path, r.headers.get('x-requests-last'), robot ? 'robot' : src);
  if (r.ok && /\/events\/[a-z0-9]+\/odds$/i.test(path) && body.includes('"player_')) {   // keep the day's pre-game player lines (0 credits)
    // after the response (owner, Dec 10 2026: lines were slow): the copy never delays the lines going back to the browser
    const job = (async () => { try { const pst = st || globalThis.__AQ_STORE__ || (await import('@netlify/blobs')).getStore({ name: 'apexquant', consistency: 'strong' }); await savePlines(pst, path.split('/')[0], JSON.parse(body), src); } catch {} })();
    if (context?.waitUntil) context.waitUntil(job);
  }
  return new Response(body, { status: r.status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-cache': ttl ? 'MISS' : 'OFF', 'x-requests-remaining': rem } });
};
export const config = { path: '/api/odds/*' };
  const url = new URL(req.url);
  const key = process.env.ODDS_API_KEY;
  if (url.pathname.endsWith('/ping')) return json({ ok: true, key: Boolean(key) });
  if (!key) return json({ error: 'ODDS_API_KEY is not set' }, 500);
  if (!sameSite(req)) return json({ error: 'forbidden' }, 403);
  { const g = await requirePro(req); if (g) return g; }   // PRO only when PAYWALL_ON=1 (else no-op)
  const path = url.pathname.replace(/^.*\/api\/odds\//, '');
  if (/^(icehockey_nhl|americanfootball_ncaaf|soccer_[a-z0-9_]+)(\/|$)/i.test(path) ||
      (path==='plines' && /^(icehockey_nhl|americanfootball_ncaaf|soccer_)/i.test(url.searchParams.get('sport')||'')))
    return json({error:'sport retired'},410);
  if (path === 'saved-boards') return savedBoards(req, url.searchParams);
  if (path === 'usage') {                            // credit log, last 14 days (see logUsage in _shared.mjs)
    const st = globalThis.__AQ_STORE__ || (await import('@netlify/blobs')).getStore({ name: 'apexquant', consistency: 'strong' }), out = {};
    for (let i = 0; i < 14; i++) { const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(Date.now() - i * 864e5));
      try { const u = await st.get(`usage/${day}`, { type: 'json' }); if (u) out[day] = { ...u, by: Object.fromEntries(Object.entries(u.by).sort((a, b) => b[1] - a[1])) }; } catch {} }
    return json(out);
  }
  if (path === 'sportslist') {                       // list of leagues the feed carries (free: costs no credits)
    const r = await fetch(`https://api.the-odds-api.com/v4/sports/?all=true&apiKey=${key}`);
    return new Response(await r.text(), { status: r.status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  }
  if (path === 'plines') {                          // today's saved pre-game props boards for a sport (free: no Odds API call)
    const sk = (url.searchParams.get('sport') || '').replace(/[^a-z0-9_]/gi, ''), day = url.searchParams.get('day') || '';
    if (!sk || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return json({ error: 'sport + day' }, 400);
    const st = globalThis.__AQ_STORE__ || (await import('@netlify/blobs')).getStore({ name: 'apexquant', consistency: 'strong' }), out = {};
    try { const { blobs } = await st.list({ prefix: `plines/${day}/` });
      for (const b of (blobs || []).slice(0, 40)) { const v = await st.get(b.key, { type: 'json' }).catch(() => null); if (v?.sk === sk && v.data) out[v.data.id] = v; } } catch {}
    return json(out);
  }
  if (!/^[a-z0-9_]+(\/events(\/[a-z0-9]+\/odds)?|\/odds)?$/i.test(path)) return json({ error: 'bad path' }, 400);
  const qs = new URLSearchParams(url.search); qs.delete('apiKey');
  const src = (qs.get('_s') || 'app').replace(/[^a-z0-9_-]/gi, '').slice(0, 20) || 'app'; qs.delete('_s');
  const ttl = Math.min(MAX_TTL, Math.max(0, parseInt(qs.get('_c') || '0', 10) || 0)); qs.delete('_c');
  // _f=<sec> (UnderEdge's fresh-line check, Dec 20 2026): use the shared copy only if it's at most that old, else pull live and refresh it
  const fresh = Math.min(ttl, Math.max(0, parseInt(qs.get('_f') || '0', 10) || 0)); qs.delete('_f');
  const pub = cacheParams(qs), robot = /\/odds$/.test(path) && await robotReq(req);   // the free events list is open to it
  let st = null, ck = null;
  if (ttl) {
    try {
      // strong consistency: an answer stored a second ago is visible to the next request (default reads can lag ~60 s)
      st = globalThis.__AQ_STORE__ || (await import('@netlify/blobs')).getStore({ name: 'apexquant', consistency: 'strong' });
      ck = `oddscache/${await hashKey(`${path}?${pub}`)}`;
      const hit = await st.get(ck, { type: 'json' });
      if (hit && Date.now() - hit.t < (robot ? MAX_TTL : fresh || ttl) * 1000)
        return new Response(hit.body, { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-cache': 'HIT', 'x-cache-age': String(Math.round((Date.now() - hit.t) / 1000)), 'x-requests-remaining': hit.rem || '' } });
    } catch { st = null; }   // cache trouble never blocks a live call
  }
  // 🤖 the cloud robot never spends more than ROBOT_CREDITS_DAY credits a day; unset = 0 = only odds someone already loaded
  if (robot && !(await robotMay())) return json({ error: 'robot: not in the shared cache' }, 409);
  // backstop: each visitor (IP) gets at most PAID_PER_HOUR live paid calls per hour (cache hits and the free events list don't count)
  if (/\/odds$/.test(path) && !(await underLimit(req))) return json({ error: 'Too many live odds requests from this connection, try again later.' }, 429);
  qs.set('apiKey', key);
  const r = await fetch(`https://api.the-odds-api.com/v4/sports/${path}?${qs}`);
  const body = await r.text(), rem = r.headers.get('x-requests-remaining') || '';
  if (st && ck && r.ok) { try { await st.setJSON(ck, { t: Date.now(), body, rem }); } catch {} }
  if (r.ok) await logUsage(path, r.headers.get('x-requests-last'), robot ? 'robot' : src);
  if (r.ok && /\/events\/[a-z0-9]+\/odds$/i.test(path) && body.includes('"player_')) {   // keep the day's pre-game player lines (0 credits)
    // after the response (owner, Dec 10 2026: lines were slow): the copy never delays the lines going back to the browser
    const job = (async () => { try { const pst = st || globalThis.__AQ_STORE__ || (await import('@netlify/blobs')).getStore({ name: 'apexquant', consistency: 'strong' }); await savePlines(pst, path.split('/')[0], JSON.parse(body), src); } catch {} })();
    if (context?.waitUntil) context.waitUntil(job);
  }
  return new Response(body, { status: r.status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-cache': ttl ? 'MISS' : 'OFF', 'x-requests-remaining': rem } });
};
export const config = { path: '/api/odds/*' };
