// Every 15 minutes: read any newly finished NBA games' box scores from NBA.com into Blobs nba/pos (see _nbapos.mjs).
// The first runs backfill the season 60 games at a time; after that each run reads only last night's games, or nothing.
import { store } from './_shared.mjs';
import { nbaPosUpdate } from './_nbapos.mjs';
export default async () => {
  const S = await nbaPosUpdate(await store()).catch(e => ({ why: String(e?.message || e) }));
  console.log('nbapos', `${S.done?.length ?? 0} games, ${S.left ?? '?'} left${S.why ? ' · ' + S.why : ''}`);
};
export const config = { schedule: '7,22,37,52 * * * *' };
