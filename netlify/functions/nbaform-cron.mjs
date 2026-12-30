// Every 10 minutes: read newly finished NBA games into the projection table (see _nbaform.mjs). The first runs backfill the season. Free ESPN.
import { store } from './_shared.mjs';
import { nbaFormUpdate } from './_nbaform.mjs';
import { NBA_PRIOR } from './_nbaprior.mjs';
export default async () => {
  const d = await nbaFormUpdate(await store(), NBA_PRIOR).catch(e => ({ why: String(e?.message || e) }));
  console.log('nbaform', `${d.games ?? 0} games, ${d.left ?? '?'} left, ${d.days ?? '?'} days unread, ready ${d.ready ?? false}${d.why ? ' · ' + d.why : ''}`);
};
export const config = { schedule: '9,19,29,39,49,59 * * * *' };
