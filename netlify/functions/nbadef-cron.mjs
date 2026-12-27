// Every 10 minutes: read newly finished NBA games into the by-position defense table (see _nbadef.mjs). The first runs backfill
// the season; after that a run reads last night's games, or only today's scoreboard. Free ESPN.
import { store } from './_shared.mjs';
import { nbaDefUpdate } from './_nbadef.mjs';
export default async () => {
  const d = await nbaDefUpdate(await store()).catch(e => ({ why: String(e?.message || e) }));
  console.log('nbadef', `${d.games ?? 0} games, ${d.left ?? '?'} left, ${d.days ?? '?'} days unread, ready ${d.ready ?? false}${d.why ? ' · ' + d.why : ''}`);
};
export const config = { schedule: '4,14,24,34,44,54 * * * *' };
