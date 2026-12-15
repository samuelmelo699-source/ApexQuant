// GET /api/nbapos → each NBA player's starts by position this season, from NBA.com's box scores (see _nbapos.mjs).
// Filled by nbapos-cron.mjs; if the copy is 3+ h old (or empty) this request also reads a few new games itself.
import { requirePro } from './_access.mjs';
import { store, getJSON, json } from './_shared.mjs';
import { nbaPosUpdate, nbaPosPublic } from './_nbapos.mjs';
let busy = null;
export default async (req) => {
  { const g = await requirePro(req); if (g) return g; }   // PRO only when PAYWALL_ON=1 (else no-op)
  const st = await store();
  let S = await getJSON(st, 'nba/pos', null);
  if (!S || Date.now() - (S.checked || 0) > 3 * 3600e3) {
    busy ||= nbaPosUpdate(st, { maxGames: 18, budgetMs: 7000 }).finally(() => { busy = null; });
    S = await busy.catch(() => S);
  }
  return json(nbaPosPublic(S), 200, { 'cache-control': 'public, max-age=600', 'netlify-cdn-cache-control': 'public, s-maxage=600' });
};
export const config = { path: '/api/nbapos' };
