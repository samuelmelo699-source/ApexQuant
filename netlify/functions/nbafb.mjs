// GET /api/nbafb → first baskets by position, scored and allowed, per NBA team (see _nbafb.mjs). `ready: false` = still being built.
import { requirePro } from './_access.mjs';
import { store, getJSON, json, sameSite } from './_shared.mjs';
export default async (req) => {
  if (!sameSite(req)) return json({ error: 'forbidden' }, 403);
  { const g = await requirePro(req); if (g) return g; }
  const d = await getJSON(await store(), 'nba/fb-pos', null);
  return json(d?.ready ? d : { ready: false, games: d?.games || 0, left: d?.left ?? null, days: d?.days ?? null }, 200, { 'cache-control': 'private, max-age=600' });
};
export const config = { path: '/api/nbafb' };
