// UnderEdge watcher, every minute from 10 AM to 4 AM Eastern (an hour later in summer time). Off / silent / live is set in Model Report. See _uewatch.mjs.
import { runWatch } from './_uewatch.mjs';
export default async () => { console.log('ue-watch', await runWatch().catch(e => 'failed: ' + e.message)); };
export const config = { schedule: '* 0-8,15-23 * * *' };
