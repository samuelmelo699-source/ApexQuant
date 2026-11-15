// /api/odds/* → The Odds API with the key kept on the server (set ODDS_API_KEY in Netlify).
// Opt-in shared cache: a request that adds `_c=<seconds>` is answered from Netlify Blobs when an identical request
// (same path + params) was fetched within that many seconds, by any device. Only the Prop Outliers section and its
// moneyline tool send longer `_c` values; every other request is cached for at least MIN_TTL (60 s), so the same
// request repeated in a loop costs one credit charge per minute, not one per call.
// Credit brakes (they stop a stranger with a script from emptying the plan):
//   - Netlify per-IP limit (config.rateLimit below), only known query parameters, a cap on markets/bookmakers per call
//   - per-IP budget: ODDS_IP_HOURLY credits per visitor per hour (default 1000)
//   - site-wide daily cap: ODDS_DAILY_CAP credits per UTC day spent through this proxy (default 3000; the background
//     job in snapshot.mjs is not counted). Over a limit → the last cached answer (x-cache: STALE), else 429.
import { sameSite, json } from './_shared.mjs';
import { requirePro } from './_access.mjs';
import { ip, count, peek } from './_guard.mjs';
const MAX_TTL = 3600;   // never serve odds older than 1 hour from the cache (only Sim Breakdown's prop button asks for the full hour)
const MIN_TTL = 60;
const PARAMS = ['regions', 'markets', 'oddsFormat', 'bookmakers', 'dateFormat', 'eventIds', 'commenceTimeFrom', 'commenceTimeTo', 'all', '_c'];
const listLen = v => String(v || '').split(',').filter(Boolean).length;
const hashKey = async s => { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 40); };
export default async (req) => {
  const url = new URL(req.url);
  const key = process.env.ODDS_API_KEY;
  if (url.pathname.endsWith('/ping')) return json({ ok: true, key: Boolean(key) });
  if (!key) return json({ error: 'ODDS_API_KEY is not set' }, 500);
  if (!sameSite(req)) return json({ error: 'forbidden' }, 403);
  const path = url.pathname.replace(/^.*\/api\/odds\//, '');
  if (path === 'sportslist') {                       // list of leagues the feed carries (free: costs no credits)
    const r = await fetch(`https://api.the-odds-api.com/v4/sports/?all=true&apiKey=${key}`);
    return new Response(await r.text(), { status: r.status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  }
  if (!/^[a-z0-9_]+(\/events(\/[a-z0-9]+\/odds)?|\/odds)?$/i.test(path)) return json({ error: 'bad path' }, 400);
  // player props are PRO when the paywall is on (game lines stay free); requirePro() does nothing while it is off
  if (/\/events\/[a-z0-9]+\/odds$/i.test(path) || /player_/.test(url.searchParams.get('markets') || '')) { const deny = await requirePro(req); if (deny) return deny; }
  const qs = new URLSearchParams(url.search);
  for (const k of [...qs.keys()]) if (!PARAMS.includes(k)) qs.delete(k);
  if (listLen(qs.get('markets')) > 40 || listLen(qs.get('bookmakers')) > 40 || listLen(qs.get('regions')) > 4) return json({ error: 'too many markets/books in one call' }, 400);
  const ttl = Math.min(MAX_TTL, Math.max(MIN_TTL, parseInt(qs.get('_c') || '0', 10) || 0)); qs.delete('_c');
  const who = ip(req), DAY = +process.env.ODDS_DAILY_CAP || 3000, HOUR = +process.env.ODDS_IP_HOURLY || 1000;
  const pub = [...qs.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join('&');
  let st = null, ck = null, hit = null;
  {
    try {
      // strong consistency: an answer stored a second ago is visible to the next request (default reads can lag ~60 s)
      st = globalThis.__AQ_STORE__ || (await import('@netlify/blobs')).getStore({ name: 'apexquant', consistency: 'strong' });
      ck = `oddscache/${await hashKey(`${path}?${pub}`)}`;
      hit = await st.get(ck, { type: 'json' });
      if (hit && Date.now() - hit.t < ttl * 1000)
        return new Response(hit.body, { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-cache': 'HIT', 'x-cache-age': String(Math.round((Date.now() - hit.t) / 1000)), 'x-requests-remaining': hit.rem || '' } });
    } catch { st = null; }   // cache trouble never blocks a live call
  }
  const [day, mine] = await Promise.all([peek('oddsday', 'site', DAY, 864e5), peek('oddsip', who, HOUR, 3600e3)]);
  if (day.n >= DAY || mine.n >= HOUR) {
    const why = day.n >= DAY ? 'daily_cap' : 'visitor_cap';
    if (hit) return new Response(hit.body, { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-cache': 'STALE', 'x-limit': why, 'x-requests-remaining': hit.rem || '' } });
    return json({ error: why === 'daily_cap' ? 'The site hit its daily odds limit. Try again tomorrow.' : 'Too many odds requests from this connection. Try again within the hour.', reason: why }, 429);
  }
  qs.set('apiKey', key);
  const r = await fetch(`https://api.the-odds-api.com/v4/sports/${path}?${qs}`);
  const body = await r.text(), rem = r.headers.get('x-requests-remaining') || '';
  if (st && ck && r.ok) { try { await st.setJSON(ck, { t: Date.now(), body, rem }); } catch {} }
  const cost = Math.max(0, +r.headers.get('x-requests-last') || (r.ok ? 1 : 0));
  if (cost) await Promise.all([count('oddsday', 'site', DAY, 864e5, cost), count('oddsip', who, HOUR, 3600e3, cost)]);
  return new Response(body, { status: r.status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-cache': 'MISS', 'x-requests-remaining': rem } });
};
export const config = { path: '/api/odds/*', rateLimit: { windowLimit: 120, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
