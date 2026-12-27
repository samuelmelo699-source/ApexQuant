// GET /api/nbadef → what each NBA defense allows by position this season (see _nbadef.mjs). `ready: false` = still being built.
import { requirePro } from './_access.mjs';
import { store, getJSON, json, sameSite } from './_shared.mjs';
export default async (req) => {
  if (!sameSite(req)) return json({ error: 'forbidden' }, 403);
  { const g = await requirePro(req); if (g) return g; }
  const d = await getJSON(await store(), 'nba/def5', null);
  return json(d?.ready ? d : { ready: false, games: d?.games || 0, left: d?.left ?? null, days: d?.days ?? null, why: d?.why || null }, 200, { 'cache-control': 'private, max-age=300' });
};
export const config = { path: '/api/nbadef' };
