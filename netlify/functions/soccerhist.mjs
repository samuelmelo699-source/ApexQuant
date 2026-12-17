// GET /api/soccerhist?lg=EPL&season=2425 → one league season of final scores + closing odds from football-data.co.uk
// (the data source the sports-betting library uses), for the Model Report's soccer backtest. Free, no key.
// Past seasons are saved in Blobs for good (soc/hist/<lg>/<season>); the current season is re-read after 12 h.
// Row: [date ISO, home, away, home goals, away goals, close H, close D, close A, close over 2.5, close under 2.5,
//       open H, open D, open A] — closing = Pinnacle closing (PSC*), else market average closing (AvgC*), else B365;
//       opening = Pinnacle (PS*), else B365.
import { requirePro } from './_access.mjs';
import { store, getJSON, json, sameSite } from './_shared.mjs';
const DIV = { EPL: 'E0', LALIGA: 'SP1', SERIEA: 'I1', BUNDES: 'D1', LIGUE1: 'F1' };
const n = v => { const x = parseFloat(v); return Number.isFinite(x) && x > 1 ? x : null; };
function parseCsv(txt) {
  const lines = txt.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim());
  const head = lines.shift().split(','), ix = k => head.indexOf(k), rows = [];
  const pick = (c, ...ks) => { for (const k of ks) { const i = ix(k); if (i >= 0 && n(c[i])) return n(c[i]); } return null; };
  for (const l of lines) {
    const c = l.split(','); const hg = parseInt(c[ix('FTHG')]), ag = parseInt(c[ix('FTAG')]);
    if (!Number.isFinite(hg) || !Number.isFinite(ag)) continue;
    const [d, m, y] = String(c[ix('Date')] || '').split('/'); if (!y) continue;
    const yy = y.length === 2 ? '20' + y : y;
    rows.push([`${yy}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`, c[ix('HomeTeam')], c[ix('AwayTeam')], hg, ag,
      pick(c, 'PSCH', 'AvgCH', 'B365CH', 'B365H'), pick(c, 'PSCD', 'AvgCD', 'B365CD', 'B365D'), pick(c, 'PSCA', 'AvgCA', 'B365CA', 'B365A'),
      pick(c, 'PC>2.5', 'AvgC>2.5', 'B365C>2.5', 'B365>2.5'), pick(c, 'PC<2.5', 'AvgC<2.5', 'B365C<2.5', 'B365<2.5'),
      pick(c, 'PSH', 'B365H'), pick(c, 'PSD', 'B365D'), pick(c, 'PSA', 'B365A')]);
  }
  return rows;
}
export default async (req) => {
  if (!sameSite(req)) return json({ error: 'forbidden' }, 403);
  { const g = await requirePro(req); if (g) return g; }
  const q = new URL(req.url).searchParams, lg = q.get('lg'), season = q.get('season') || '';
  if (!DIV[lg] || !/^\d{4}$/.test(season)) return json({ error: 'bad league or season' }, 400);
  const st = await store(), key = `soc/hist/${lg}/${season}`, have = await getJSON(st, key, null);
  const now = new Date(), cur = (now.getMonth() < 6 ? now.getFullYear() - 1 : now.getFullYear()) % 100, curS = `${String(cur).padStart(2, '0')}${String(cur + 1).padStart(2, '0')}`;
  if (have && (season !== curS || Date.now() - have.at < 12 * 3600e3)) return json(have, 200, { 'cache-control': 'public, max-age=3600' });
  try {
    const r = await fetch(`https://www.football-data.co.uk/mmz4281/${season}/${DIV[lg]}.csv`, { signal: AbortSignal.timeout(12000), headers: { 'user-agent': 'Mozilla/5.0 ModelCitizens' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const rows = parseCsv(await r.text()); if (!rows.length) throw new Error('no rows');
    const out = { lg, season, at: Date.now(), rows }; await st.setJSON(key, out);
    return json(out, 200, { 'cache-control': 'public, max-age=3600' });
  } catch (e) { return have ? json(have) : json({ error: String(e.message || e) }, 502); }
};
export const config = { path: '/api/soccerhist' };
