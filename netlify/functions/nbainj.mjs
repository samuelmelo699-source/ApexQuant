import { requirePro } from './_access.mjs';
// GET /api/nbainj → the latest NBA official injury report, parsed (see _nbainj.mjs). Kept in Blobs; refreshed when
// it is 5+ minutes old (reports come out every 15 min), so every visitor shares one read. Free, no key, no Odds API.
import { store, getJSON, json } from './_shared.mjs';
import { latestReport } from './_nbainj.mjs';
export default async (req) => {
  { const g = await requirePro(req); if (g) return g; }   // PRO only when PAYWALL_ON=1 (else no-op)
  const st = await store(); let d = await getJSON(st, 'nba/injrep', null);
  if (!d || Date.now() - Date.parse(d.checked || 0) > 5 * 60e3) {
    try {
      const r = await Promise.race([latestReport(), new Promise(res => setTimeout(() => res(undefined), 9000))]);
      if (r && (!d || r.t >= (d.t || 0))) d = { ...r, checked: new Date().toISOString() };
      else if (d) d = { ...d, checked: new Date().toISOString() };
      if (d) await st.setJSON('nba/injrep', d);
    } catch (e) { d = d ? { ...d, err: String(e?.message || e).slice(0, 200) } : { rows: [], err: String(e?.message || e).slice(0, 200) }; }
  }
  return json(d || { rows: [] }, 200, { 'cache-control': 'public, max-age=120', 'netlify-cdn-cache-control': 'public, s-maxage=120' });
};
export const config = { path: '/api/nbainj' };
