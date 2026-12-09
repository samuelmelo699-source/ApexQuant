// Shared helpers for the APEXQUANT background functions.
export const SPORTS = { NFL: 'americanfootball_nfl', NBA: 'basketball_nba', NHL: 'icehockey_nhl', CFB: 'americanfootball_ncaaf', CBB: 'basketball_ncaab' };
export const BOOKS = 'draftkings,fanduel,betmgm,williamhill_us,espnbet,fanatics,betrivers,bovada,betonlineag,pinnacle';
export const PROP_MARKETS = {
  NBA: 'player_points,player_rebounds,player_assists,player_threes,player_points_rebounds_assists',
  NFL: 'player_pass_yds,player_rush_yds,player_reception_yds,player_receptions,player_anytime_td'
};
// 🧊 Pre-game player lines of the day (owner, Dec 8 2026: "searchable no matter what as long as it doesn't go past the same day"):
// every per-game props board that passes through the server before tip (the proxy's paid pulls and the background backstop)
// is kept, alternates stripped, at `plines/<Eastern day of the game>/<odds event id>`. A device opened after tip reads it
// (/api/odds/plines) to show each started game's pre-game lines. 0 extra credits for the proxy copies.
export const PROP_BACKSTOP = {   // background pull ~1 h before tip when nobody loaded the game's props in the last 3 h (1 credit per market)
  NBA: 'player_points,player_rebounds,player_assists,player_threes,player_points_rebounds_assists,player_points_rebounds,player_points_assists,player_rebounds_assists',
  NFL: 'player_pass_yds,player_pass_tds,player_pass_completions,player_pass_attempts,player_rush_yds,player_rush_attempts,player_receptions,player_reception_yds,player_rush_reception_yds,player_anytime_td'
};
export const etDayOf = t => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(t));
export async function savePlines(st, sk, data, src) {
  try {
    const ct = Date.parse(data?.commence_time); if (!data?.id || !(ct > Date.now()) || !Array.isArray(data.bookmakers)) return false;
    const bookmakers = data.bookmakers.map(b => ({ key: b.key, title: b.title, markets: (b.markets || []).filter(m => /^player_/.test(m.key) && !/_alternate$/.test(m.key))
      .map(m => ({ key: m.key, outcomes: (m.outcomes || []).map(o => ({ name: o.name, description: o.description, point: o.point, price: o.price })) })) })).filter(b => b.markets.length);
    if (!bookmakers.length) return false;
    const k = `plines/${etDayOf(ct)}/${data.id}`, old = await getJSON(st, k, null);
    // keep markets the old copy had and the new one lacks (books pull rows as tip nears)
    if (old?.data?.bookmakers) for (const ob of old.data.bookmakers) { let nb = bookmakers.find(b => b.key === ob.key); if (!nb) { bookmakers.push(ob); continue; }
      for (const om of ob.markets) if (!nb.markets.some(m => m.key === om.key)) nb.markets.push(om); }
    await st.setJSON(k, { t: Date.now(), sk, src: src || '', data: { id: data.id, sport_key: sk, commence_time: data.commence_time, home_team: data.home_team, away_team: data.away_team, bookmakers } });
    return true;
  } catch { return false; }
}
// Storage: Netlify Blobs in production; tests inject globalThis.__AQ_STORE__.
export async function store() {
  if (globalThis.__AQ_STORE__) return globalThis.__AQ_STORE__;
  const { getStore } = await import('@netlify/blobs');
  return getStore('apexquant');
}
export async function getJSON(st, key, fallback = null) { try { const v = await st.get(key, { type: 'json' }); return v ?? fallback; } catch { return fallback; } }
// Credit log: every paid Odds API call adds its cost (x-requests-last) to Blobs `usage/<Eastern day>`,
// split by sport, kind (props / game lines / other) and source (the app tab that asked, or "background").
// Read it at /api/odds/usage. Best-effort: logging trouble never blocks a call.
const SPORT_OF = Object.fromEntries(Object.entries(SPORTS).map(([k, v]) => [v, k]));
export async function logUsage(path, cost, src) {
  cost = +cost || 0; if (!cost) return;
  try {
    const st = globalThis.__AQ_STORE__ || (await import('@netlify/blobs')).getStore({ name: 'apexquant', consistency: 'strong' });
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
    const sp = SPORT_OF[path.split('/')[0]] || path.split('/')[0], kind = /\/events\/[^/]+\/odds$/.test(path) ? 'props' : /\/odds$/.test(path) ? 'game lines' : 'other';
    const k = `usage/${day}`, u = (await st.get(k, { type: 'json' })) || { total: 0, calls: 0, by: {} };
    const b = `${sp} · ${kind} · ${src || 'unknown'}`;
    u.total += cost; u.calls++; u.by[b] = (u.by[b] || 0) + cost; u.last = Date.now();
    await st.setJSON(k, u);
  } catch {}
}
export async function odds(path, params = {}) {
  const key = process.env.ODDS_API_KEY;
  if (!key) throw new Error('ODDS_API_KEY is not set in Netlify environment variables');
  const qs = new URLSearchParams({ ...params, apiKey: key });
  const r = await fetch(`https://api.the-odds-api.com/v4/sports/${path}?${qs}`);
  if (!r.ok) throw new Error(`Odds API ${r.status} for ${path}`);
  await logUsage(path, r.headers.get('x-requests-last'), 'background');
  return { data: await r.json(), remaining: r.headers.get('x-requests-remaining') };
}
// only the site itself may use the proxy / write endpoints (blocks other sites and scripts from spending your credits).
// A request must come from the site's own pages: the browser's Sec-Fetch-Site says same-origin, or its Referer/Origin is
// one of this site's addresses. Requests with no such header (curl, bots, scripts) are refused (Nov 2026; they used to pass).
export function sameSite(req) {
  if (req.headers.get('sec-fetch-site') === 'same-origin') return true;
  const ref = req.headers.get('referer') || req.headers.get('origin') || '';
  if (!ref) return false;
  const ok = [process.env.URL, process.env.DEPLOY_PRIME_URL, process.env.DEPLOY_URL].filter(Boolean);
  if (!ok.length) return true;   // local dev / tests without Netlify env
  return ok.some(u => ref.startsWith(u));
}
export const json = (obj, status = 200, extra = {}) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...extra } });
const devig = (o, u) => { const imp = x => x > 0 ? 100 / (x + 100) : -x / (-x + 100); const a = imp(o), b = imp(u); return a / (a + b); };
const payout = x => x > 0 ? x / 100 : 100 / -x;
const W = { pinnacle: 3, circasports: 3, betonlineag: 1.5, lowvig: 1.5 };
function wMedian(vals, ws) { const v = vals.map((x, i) => [x, ws[i]]).sort((a, b) => a[0] - b[0]); const half = v.reduce((a, x) => a + x[1], 0) / 2; let acc = 0; for (let i = 0; i < v.length; i++) { acc += v[i][1]; if (Math.abs(acc - half) < 1e-9 && i + 1 < v.length) return (v[i][0] + v[i + 1][0]) / 2; if (acc > half) return v[i][0]; } return v[v.length - 1][0]; }
// Market outliers: a book's price vs the no-vig consensus of the OTHER books at the same line.
export function propOutliers(ev, sport, minEV = 0.08, minBooks = 4) {
  const by = new Map();
  for (const bm of ev.bookmakers || []) for (const m of bm.markets || []) for (const o of m.outcomes || []) {
    if (!o.description || o.point === undefined || !/^(over|under)$/i.test(o.name)) continue;
    const k = `${o.description}|${m.key}|${o.point}`;
    if (!by.has(k)) by.set(k, new Map());
    const b = by.get(k); if (!b.has(bm.key)) b.set(bm.key, { title: bm.title });
    b.get(bm.key)[o.name.toLowerCase()] = +o.price;
  }
  const out = [];
  for (const [k, books] of by) {
    const both = [...books.entries()].filter(([, x]) => x.over && x.under);
    if (both.length < minBooks) continue;
    for (const [bk, x] of both) for (const side of ['over', 'under']) {
      const others = both.filter(([b]) => b !== bk);
      const pOver = wMedian(others.map(([, y]) => devig(y.over, y.under)), others.map(([b]) => W[b] || 1));
      const p = side === 'over' ? pOver : 1 - pOver, ev$ = p * payout(x[side]) - (1 - p);
      if (ev$ >= minEV) { const [player, market, line] = k.split('|'); out.push({ sport, game: `${ev.away_team} @ ${ev.home_team}`, start: ev.commence_time, player, market, line: +line, side, price: x[side], book: x.title, ev: +ev$.toFixed(4), fair: +p.toFixed(4), books: both.length }); }
    }
  }
  return out;
}
