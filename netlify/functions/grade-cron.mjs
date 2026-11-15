// Grades the shared prediction log on the server, every hour, from ESPN's final box scores — with the same rules as the
// page (parseFinal / gradeOne are copied from index.html into _grade_bundle.mjs at build time). Browsers can't grade the
// shared log any more (data.mjs drops results they send), so the Model Report and Daily Recap can't be faked.
// Free: ESPN only, no Odds API. At most 60 games fetched per run; finished games are cached in Blobs (final/<sport>:<eid>).
import { store, getJSON } from './_shared.mjs';
import { gradeOne } from './_grade_bundle.mjs';
import { espnFinal } from './_espn.mjs';
const etDay = t => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(t);
const due = r => Date.now() > Date.parse(r.start) + (r.sport === 'NBA' || r.sport === 'NHL' ? 2.5 : 3.2) * 3600e3;
export async function gradeShared(st, { days = 5, maxGames = 60 } = {}) {
  const want = Array.from({ length: days + 1 }, (_, i) => etDay(Date.now() - (i - 1) * 864e5));   // tomorrow … days ago (ET)
  let graded = 0, games = 0;
  for (const day of want) {
    const cur = await getJSON(st, `preds/${day}`, null); if (!cur) continue;
    const todo = Object.values(cur).filter(r => r.y === undefined && due(r));
    if (!todo.length) continue;
    const finals = new Map();
    for (const r of todo) {
      const k = `${r.sport}:${r.eid}`; if (finals.has(k)) continue;
      if (games >= maxGames) break;
      games++; finals.set(k, await espnFinal(st, r.sport, r.eid).catch(() => null));
    }
    let changed = 0;
    for (const r of todo) {
      const F = finals.get(`${r.sport}:${r.eid}`); if (!F?.done) continue;
      const g = gradeOne(r.sport, F, r.kind === 'game' ? { kind: 'game', mkt: r.mkt === 'ml' ? 'Moneyline' : r.mkt === 'tot' ? 'Total' : 'Spread', sideKey: r.sideKey, line: r.line }
        : { kind: 'prop', market: r.market, pid: r.pid, player: r.player, line: r.line, side: r.side });
      if (g.pending) { if (Date.now() - Date.parse(r.start) > 3 * 864e5) { r.y = null; r.why = g.pending; r.gs = 'server'; changed++; } continue; }
      r.y = g.status === 'won' ? 1 : g.status === 'lost' ? 0 : null; r.act = g.actual; r.res = g.status; r.gs = 'server'; r.gat = Date.now(); changed++;
    }
    if (changed) {   // re-read and merge so picks added meanwhile aren't lost
      const now = await getJSON(st, `preds/${day}`, {});
      for (const r of todo) if (r.gs === 'server' && now[r.k] && now[r.k].y === undefined) now[r.k] = { ...now[r.k], y: r.y, act: r.act, res: r.res, why: r.why, gs: 'server', gat: r.gat };
      await st.setJSON(`preds/${day}`, now); graded += changed;
    }
  }
  return { graded, games };
}
export default async () => { const r = await gradeShared(await store()); console.log('graded', r); };
export const config = { schedule: '41 * * * *' };
