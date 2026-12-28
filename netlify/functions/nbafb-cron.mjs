// Every 20 minutes: read newly finished NBA games into the first-basket-by-position table (see _nbafb.mjs). The first day or so backfills
// from October 2024; after that a run reads last night's games, or only today's scoreboard. Free ESPN.
import { store } from './_shared.mjs';
import { nbaFbUpdate } from './_nbafb.mjs';
export default async () => {
  const d = await nbaFbUpdate(await store()).catch(e => ({ why: String(e?.message || e) }));
  console.log('nbafb', `${d.games ?? 0} games, ${d.left ?? '?'} left, ${d.days ?? '?'} days unread, ready ${d.ready ?? false}${d.why ? ' · ' + d.why : ''}`);
};
export const config = { schedule: '9,29,49 * * * *' };
