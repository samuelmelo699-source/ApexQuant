// GET /api/scheme → the defense / scheme data the Why panel shows (built daily by scheme-cron.mjs).
// If nothing is stored yet (first day after deploy), it builds the quick NBA part right away; the NFL part comes with the daily job.
import { store, getJSON, json } from './_shared.mjs';
import { buildNba, buildNflSeason } from './_scheme.mjs';
import { requirePro, paywallOn } from './_access.mjs';
export default async (req) => {
  { const deny = await requirePro(req); if (deny) return deny; }   // Why panel data is PRO when the paywall is on
  const st = await store(); let d = await getJSON(st, 'scheme/v1', null);
  const want = new URL(req.url).searchParams.get('sport');
  if (!d || (want === 'NBA' && !d.nba) || (want === 'NFL' && !d.nfl)) {
    const race = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r(null), ms))]);
    d ||= {};
    try { if (!d.nba) d.nba = await race(buildNba(), 6000) || undefined; } catch {}
    try { if (!d.nfl && want === 'NFL') d.nfl = await race(buildNflSeason(), 8000) || undefined; } catch {}
    if (d.nba || d.nfl) { d.at ||= new Date().toISOString(); try { await st.setJSON('scheme/v1', d); } catch {} }
  }
  let pt = null; if (want === 'NBA' || !want) { try { pt = await getJSON(st, 'scheme/nbapt', null); } catch {} }
  const out = want === 'NBA' ? { at: d?.at, nba: d?.nba || null, nbapt: pt } : want === 'NFL' ? { at: d?.at, nfl: d?.nfl || null } : { ...(d || {}), nbapt: pt };
  // shared CDN caching only while everything is free (a cached copy would skip the membership check)
  return json(out, 200, paywallOn() ? { 'cache-control': 'private, max-age=1800' } : { 'cache-control': 'public, max-age=1800', 'netlify-cdn-cache-control': 'public, s-maxage=1800' });
};
export const config = { path: '/api/scheme', rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
