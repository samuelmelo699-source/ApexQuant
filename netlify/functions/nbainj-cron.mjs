// Every 15 minutes, a few minutes after each NBA injury report comes out: read it into Blobs so the site always has the
// newest one (see _nbainj.mjs). Skips the overnight hours when no reports matter.
import { store, getJSON } from './_shared.mjs';
import { latestReport } from './_nbainj.mjs';
export default async () => {
  const h = +new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hour12: false }).format(new Date());
  if (h >= 3 && h < 9) return;
  const st = await store(), d = await getJSON(st, 'nba/injrep', null);
  const r = await latestReport().catch(e => { console.log('nbainj', String(e)); return null; });
  if (r && (!d || r.t >= (d.t || 0))) await st.setJSON('nba/injrep', { ...r, checked: new Date().toISOString() });
  console.log('nbainj', r ? `${r.asOf}: ${r.rows.length} rows` : 'no report');
};
export const config = { schedule: '3,18,33,48 * * * *' };
