import { requirePro } from './_access.mjs';
// GET /api/kalshi?lg=NCAA|WNCAA          → every open Kalshi point-total ladder of the league with its implied total (shared 90 s cache)
// GET /api/kalshi/pre?lg=NCAA&day=YYYY-MM-DD → the day's saved readings (snapshot.mjs step 1c, every 30 min): {tk: {a, h, r: [[t, total]]}}
// Free: Kalshi's public market data, no key, no Odds API credits. UnderEdge uses the last reading before tip as the pre-game total
// for games no sportsbook source caught (small schools).
import { store, getJSON, json, sameSite, etDayOf } from './_shared.mjs';
import { kalBoard, KAL_SERIES } from './_kalshi.mjs';
export default async (req) => {
  { const g = await requirePro(req); if (g) return g; }
  if (!sameSite(req)) return json({ error: 'forbidden' }, 403);
  const url = new URL(req.url), lg = url.searchParams.get('lg');
  if (!KAL_SERIES[lg]) return json({ error: 'lg' }, 400);
  const st = await store();
  if (url.pathname.endsWith('/pre')) {
    const day = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get('day') || '') ? url.searchParams.get('day') : etDayOf(new Date().toISOString());
    return json(await getJSON(st, `kal/${lg}/${day}`, {}));
  }
  const key = `kal/live/${lg}`, cur = await getJSON(st, key, null);
  if (cur && Date.now() - cur.t < 90e3) return json(cur);
  try { const d = { t: Date.now(), list: await kalBoard(lg) }; await st.setJSON(key, d); return json(d); }
  catch (e) { return json(cur || { t: 0, list: [], err: String(e?.message || e).slice(0, 120) }); }
};
export const config = { path: ['/api/kalshi', '/api/kalshi/pre'] };
