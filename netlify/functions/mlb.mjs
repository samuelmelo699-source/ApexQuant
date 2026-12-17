// GET /api/mlb[?t=batXstats,arsenal] → the MLB data job's latest tables (Blobs mlb/v1). PRO only when the paywall is on.
import { requirePro } from './_access.mjs';
import { store, getJSON, json } from './_shared.mjs';
export default async (req) => {
  { const g = await requirePro(req); if (g) return g; }
  const d = await getJSON(await store(), 'mlb/v1', null);
  if (!d) return json({ error: 'no MLB data yet (run the mlb-data GitHub Action)' }, 404);
  const want = (new URL(req.url).searchParams.get('t') || '').split(',').filter(Boolean);
  const data = want.length ? Object.fromEntries(want.filter(k => d.data?.[k]).map(k => [k, d.data[k]])) : d.data;
  return json({ season: d.season, built: d.built, at: d.at, errors: d.errors, tables: Object.keys(d.data || {}), data }, 200, { 'cache-control': 'public, max-age=1800' });
};
export const config = { path: '/api/mlb' };
