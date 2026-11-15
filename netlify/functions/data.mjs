// Read what the background job collected, and tell it which bets to watch.
//   GET  /api/data/lines?sport=NBA&day=2026-11-02   game-line snapshots of that day
//   GET  /api/data/close?event=<odds event id>        closing prices captured ~30 min before start
//   GET  /api/data/alerts                             latest outlier alerts
//   GET  /api/data/status                             last run, credits left, settings
//   POST /api/data/bets   { bets: [{ eventId, sportKey, market, alt, start }] }
import { store, getJSON, sameSite, json } from './_shared.mjs';
import { ip, count, sameSecret } from './_guard.mjs';
import { espnGames } from './_espn.mjs';
const etDay = t => Number.isFinite(t) ? new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(t) : null;
const graded = r => r && (r.y === 0 || r.y === 1 || r.y === null);
// what a browser may send for one pick (results, timestamps and anything unknown are dropped; grade-cron.mjs grades)
const SPORT_OK = /^(NFL|CFB|NBA|CBB|NHL|EPL|LALIGA|SERIEA|BUNDES|LIGUE1|MLS|UCL|UEL|UECL|CHAMP|ERED|PRIM|LIGAMX|SPL|BRA)$/;
const fin = v => v === null || v === undefined ? null : Number.isFinite(+v) ? +v : NaN;
const str = (v, n = 80) => v === null || v === undefined ? undefined : String(v).slice(0, n);
function cleanPred(r) {
  if (!r || typeof r !== 'object' || typeof r.k !== 'string' || r.k.length > 200 || !SPORT_OK.test(r.sport || '')) return null;
  const eid = String(r.eid || ''); if (!/^\d{3,14}$/.test(eid) || !r.k.startsWith(`${r.sport}:${eid}:`) || !Number.isFinite(Date.parse(r.start))) return null;
  if (!['game', 'ou', 'yes'].includes(r.kind)) return null;
  const p = fin(r.p), pm = fin(r.pm), pd = fin(r.pd), line = fin(r.line), oA = fin(r.oA), oB = fin(r.oB);
  if (!(p >= 0 && p <= 1) || [pm, pd, line, oA, oB].some(Number.isNaN) || (pm !== null && !(pm >= 0 && pm <= 1))) return null;
  const out = { k: r.k, sport: r.sport, eid, start: r.start, kind: r.kind, p, pm, line, oA, oB, game: str(r.game, 24), lab: str(r.lab), mkt: str(r.mkt, 8),
    sideKey: str(r.sideKey, 8), market: str(r.market, 48), pid: str(r.pid, 16), player: str(r.player), team: str(r.team, 8), side: str(r.side, 8) };
  if (pd !== null) out.pd = pd;
  if (Array.isArray(r.proj) && r.proj.length === 2 && r.proj.every(Number.isFinite)) out.proj = r.proj.map(Number);
  if (r.sl && typeof r.sl === 'object' && JSON.stringify(r.sl).length < 1500) out.sl = r.sl;
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out;
}
export default async (req) => {
  const url = new URL(req.url), st = await store(), what = url.pathname.split('/').pop();
  if (req.method === 'POST' && what === 'bets') {
    if (!sameSite(req)) return json({ error: 'forbidden' }, 403);
    const body = await req.json().catch(() => ({}));
    const now = Date.now(), cur = await getJSON(st, 'tracked', []);
    const byEv = new Map(cur.map(t => [t.eventId, t]));
    for (const b of (body.bets || []).slice(0, 200)) {
      if (!b.eventId || !b.sportKey || !b.market || !b.start) continue;
      const t = byEv.get(b.eventId) || { eventId: b.eventId, sportKey: b.sportKey, start: b.start, markets: [], closed: false };
      for (const m of [b.market, ...(b.alt ? [b.market + '_alternate'] : [])]) if (!t.markets.includes(m)) { t.markets.push(m); t.closed = false; }
      byEv.set(b.eventId, t);
    }
    const list = [...byEv.values()].filter(t => now - Date.parse(t.start) < 2 * 864e5 && Date.parse(t.start) - now < 14 * 864e5).slice(-400);
    await st.setJSON('tracked', list);
    return json({ ok: true, watching: list.length });
  }
  // shared prediction log (daily recap + report card on every device)
  //   POST /api/data/preds { preds: [...] }      add/update picks for games that haven't started (checked against ESPN)
  //   GET  /api/data/preds?days=2026-11-02,...   records of those days
  //   GET  /api/data/predsindex                  { day: count } for the recap's day list
  // Tamper-proofing: the server ignores any result a browser sends (grade-cron.mjs grades every pick from ESPN's final
  // box score), takes the start time from ESPN, refuses picks once the game has started, stamps its own time, never
  // changes a graded pick, and caps writes per connection. With PREDS_WRITE_TOKEN set, only devices that hold that
  // token (Model Report → "Logger key") can add picks, and their picks can't be overwritten by anyone else.
  if (req.method === 'POST' && what === 'preds') {
    if (!sameSite(req)) return json({ error: 'forbidden' }, 403);
    const body = await req.json().catch(() => ({}));
    const want = process.env.PREDS_WRITE_TOKEN, trusted = !!want && sameSecret(req.headers.get('x-preds-token') || '', want);
    const all = Array.isArray(body.preds) ? body.preds.slice(0, 5000) : [];
    if (want && !trusted) return json({ ok: true, merged: 0, refused: all.length, readOnly: true });
    if (!(await count('predw', ip(req), 30000, 864e5, all.length)).ok) return json({ error: 'too many picks from this connection today' }, 429);
    const now = Date.now(), recs = all.map(cleanPred).filter(Boolean);
    const games = new Map(), retry = [];
    let refused = all.length - recs.length;
    for (const r of recs) { const k = `${r.sport}|${Math.floor(Date.parse(r.start) / 864e5)}`; if (!games.has(k)) games.set(k, null); }
    let lookups = 0;
    for (const k of games.keys()) { if (++lookups > 12) break; const [sp, d] = k.split('|'); games.set(k, await espnGames(st, sp, +d * 864e5 + 12 * 3600e3).catch(() => null)); }
    const byDay = new Map();
    for (const r of recs) {
      const G = games.get(`${r.sport}|${Math.floor(Date.parse(r.start) / 864e5)}`);
      if (!G) { retry.push(r.k); continue; }                    // ESPN unreachable: the page tries again later
      const ev = G[r.eid];
      if (!ev || ev.state !== 'pre' || !(Date.parse(ev.start) > now)) { refused++; continue; }
      r.start = ev.start; r.t = now; r.src = trusted ? 'owner' : 'web';
      const day = etDay(Date.parse(r.start)); if (!day) { refused++; continue; }
      if (!byDay.has(day)) byDay.set(day, []); byDay.get(day).push(r);
    }
    const index = await getJSON(st, 'preds/index', {});
    let n = 0;
    for (const [day, list] of byDay) {
      const cur = await getJSON(st, `preds/${day}`, {});
      for (const r of list) {
        const old = cur[r.k];
        if (old && (graded(old) || (old.src === 'owner' && r.src !== 'owner'))) continue;
        cur[r.k] = old ? { ...old, ...r } : r; n++;
      }
      await st.setJSON(`preds/${day}`, cur);
      index[day] = Object.keys(cur).length;
    }
    const keep = Object.keys(index).sort().slice(-400); const idx = Object.fromEntries(keep.map(d => [d, index[d]]));
    if (byDay.size) await st.setJSON('preds/index', idx);
    return json({ ok: true, merged: n, refused, retry });
  }
  if (what === 'predsindex') return json(await getJSON(st, 'preds/index', {}));
  if (what === 'preds') {
    const days = String(url.searchParams.get('days') || '').split(',').filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).slice(0, 10);
    const out = [];
    for (const d of days) out.push(...Object.values(await getJSON(st, `preds/${d}`, {})));
    return json(out);
  }
  if (what === 'lines') return json(await getJSON(st, `lines/${url.searchParams.get('sport')}/${url.searchParams.get('day')}`, []));
  if (what === 'close') return json(await getJSON(st, `close/${url.searchParams.get('event')}`, null));
  if (what === 'alerts') return json(await getJSON(st, 'alerts', { t: null, list: [] }));
  if (what === 'status') return json({ ...(await getJSON(st, 'state', {})), key: Boolean(process.env.ODDS_API_KEY), alertHours: process.env.ALERT_HOURS || '', ntfy: Boolean(process.env.NTFY_TOPIC) });
  return json({ error: 'unknown' }, 404);
};
export const config = { path: '/api/data/*', rateLimit: { windowLimit: 90, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
