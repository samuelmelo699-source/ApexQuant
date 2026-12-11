// Kalshi college basketball point totals (owner, Dec 11 2026: "pull for all games no matter what … even small schools using
// information like kalshi"). Kalshi lists a ladder of "Over X points" markets for almost every D-I men's and women's game, small
// schools included, and its market data is public (no key, no Odds API credits). Each game's implied total = where the ladder's
// over price crosses 50% (straight line between the two strikes around it). Display / pre-game total only: never a model input.
const BASE = 'https://api.elections.kalshi.com/trade-api/v2';
export const KAL_SERIES = { NCAA: 'KXNCAAMBTOTAL', WNCAA: 'KXNCAAWBTOTAL' };
const num = v => { const x = parseFloat(v); return Number.isFinite(x) ? x : null; };
// "Kansas City vs Florida A&M: Point Total" → ['Kansas City', 'Florida A&M']
export const kalTeams = title => String(title || '').replace(/:\s*(first half )?point total.*$/i, '').split(/\s+(?:vs\.?|at|@)\s+/i).map(s => s.trim()).filter(Boolean);
// one event → { tk, a, h, total, strike, over, under, vol }
export function kalImplied(ev) {
  const pts = [];
  let vol = 0;
  for (const m of ev.markets || []) {
    const k = num(m.floor_strike); if (k == null || !/^greater/.test(m.strike_type || 'greater')) continue;
    const bid = num(m.yes_bid_dollars), ask = num(m.yes_ask_dollars), last = num(m.last_price_dollars);
    let p = bid != null && ask != null && ask > 0 && ask - bid <= 0.25 ? (bid + ask) / 2 : last;
    if (p == null || p <= 0 || p >= 1) continue;
    pts.push({ k, p, ask, nask: num(m.no_ask_dollars) }); vol += num(m.volume_fp) || 0;
  }
  if (pts.length < 2) return null;
  pts.sort((a, b) => a.k - b.k);
  let total = null;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    if (a.p >= 0.5 && b.p <= 0.5) { total = a.p === b.p ? (a.k + b.k) / 2 : a.k + (a.p - 0.5) / (a.p - b.p) * (b.k - a.k); break; }
  }
  if (total == null) return null;                     // the ladder doesn't straddle 50%: can't tell
  const near = pts.reduce((x, y) => Math.abs(y.p - 0.5) < Math.abs(x.p - 0.5) ? y : x);
  const [a, h] = kalTeams(ev.title);
  return { tk: ev.event_ticker, a: a || '', h: h || '', total: Math.round(total * 2) / 2, strike: near.k, over: near.ask, under: near.nask, vol: Math.round(vol) };
}
// every open game of a league (up to 3 pages of 200 events), with an implied total
export async function kalBoard(lg) {
  const series = KAL_SERIES[lg]; if (!series) return [];
  const out = []; let cursor = '';
  for (let page = 0; page < 3; page++) {
    const u = `${BASE}/events?series_ticker=${series}&status=open&with_nested_markets=true&limit=200${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
    const r = await fetch(u, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`Kalshi ${r.status}`);
    const j = await r.json();
    for (const ev of j.events || []) { const x = kalImplied(ev); if (x) out.push(x); }
    cursor = j.cursor || ''; if (!cursor || !(j.events || []).length) break;
  }
  return out;
}
