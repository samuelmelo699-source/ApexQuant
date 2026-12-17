// GET /api/nbaextra → NBA.com extra stats uploaded by the owner's PC (Blobs nba/extra). PRO only when the paywall is on.
import { requirePro } from './_access.mjs';
import { store, getJSON, json } from './_shared.mjs';
export default async (req) => {
  { const g = await requirePro(req); if (g) return g; }
  const d = await getJSON(await store(), 'nba/extra', null);
  return d ? json(d, 200, { 'cache-control': 'public, max-age=1800' }) : json({ error: 'no data yet (the PC job uploads it daily)' }, 404);
};
export const config = { path: '/api/nbaextra' };
