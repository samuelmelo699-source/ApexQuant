// Starts the GitHub robot before NBA and NFL tips, so late lineup and injury news updates picks with nobody's page open (Shuzon, Jan 1 2027).
// GitHub's own timer only fired a few times a day. Every 5 minutes: a game 10-45 min from tip → one start at 45-26 min and a backup at 25-10 min
// (GitHub queues the backup; it finds nothing left to do if the first one worked). The robot stays open until the last close tip (tools/robot/run.mjs watch).
// Needs ROBOT_GH_TOKEN (fine-grained token, this repo only, Actions: read and write). No token = does nothing. Free ESPN schedule, 0 odds credits.
import { store, getJSON } from './_shared.mjs';
const REPO = 'samuelmelo699-source/ApexQuant', ESPN = ['basketball/nba', 'football/nfl'], MIN = 60e3;
export async function robotStart(st, now = Date.now(), get = fetch) {
  const token = process.env.ROBOT_GH_TOKEN; if (!token) return 'no token';
  const tips = new Set();
  for (const p of ESPN) { const r = await get(`https://site.api.espn.com/apis/site/v2/sports/${p}/scoreboard`, { signal: AbortSignal.timeout(8e3) }).catch(() => null); if (!r?.ok) continue;
    for (const e of (await r.json()).events || []) { const t = Date.parse(e.date), m = (t - now) / MIN; if (e.status?.type?.state === 'pre' && m >= 10 && m <= 45) tips.add(t + (m > 25 ? '|first' : '|backup')); } }
  const done = Object.fromEntries(Object.entries(await getJSON(st, 'robot/starts', {})).filter(([k]) => parseInt(k, 10) > now - 864e5)), todo = [...tips].filter(k => !done[k]);
  if (!todo.length) return 'nothing to start';
  const r = await get(`https://api.github.com/repos/${REPO}/actions/workflows/robot.yml/dispatches`, { method: 'POST', signal: AbortSignal.timeout(8e3),
    headers: { authorization: 'Bearer ' + token, accept: 'application/vnd.github+json', 'user-agent': 'modelcitizens-robot', 'content-type': 'application/json' }, body: JSON.stringify({ ref: 'main', inputs: { mode: 'watch' } }) });
  if (!r.ok) return 'GitHub refused: ' + r.status;   // not marked as done: tried again in 5 minutes
  for (const k of todo) done[k] = now; await st.setJSON('robot/starts', done); return `started for ${todo.length} tip time(s)`;
}
export default async () => { console.log('robot-cron', await robotStart(await store()).catch(e => 'failed: ' + e.message)); };
export const config = { schedule: '*/5 0-4,15-23 * * *' };
