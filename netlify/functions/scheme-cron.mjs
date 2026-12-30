// Once a day: rebuild the free defense / scheme data (pbpstats.com for NBA, nflverse for NFL) and keep it in Blobs.
// No Odds API, no keys. The site reads it through /api/scheme (scheme.mjs).
import { store, getJSON } from './_shared.mjs';
import { buildNba, buildNflSeason } from './_scheme.mjs';
export default async () => {
  const st = await store(), cur = await getJSON(st, 'scheme/v1', {}), t0 = Date.now();
  const [nba, nfl] = await Promise.allSettled([buildNba(), buildNflSeason(undefined, cur.nfl)]);
  const next = { ...cur, at: new Date().toISOString() };
  if (nba.status === 'fulfilled' && nba.value) next.nba = nba.value;
  if (nfl.status === 'fulfilled' && nfl.value) next.nfl = nfl.value;
  next.log = { ms: Date.now() - t0, nba: nba.status === 'fulfilled' ? (nba.value ? 'ok' : 'empty') : String(nba.reason).slice(0, 200), nfl: nfl.status === 'fulfilled' ? (nfl.value ? 'ok' : 'empty') : String(nfl.reason).slice(0, 200) };
  await st.setJSON('scheme/v1', next);
  console.log('scheme', JSON.stringify(next.log));
};
export const config = { schedule: '17 10 * * *' };
