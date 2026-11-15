// ESPN lookups for the server (free, public). Used to check that a logged prediction is for a real game that hasn't
// started, and to fetch final box scores for grading. Answers are kept in Blobs so many requests share one ESPN call.
import { urlFor, parseFinal } from './_grade_bundle.mjs';
const GRP = { CFB: '&groups=80', CBB: '&groups=50' };
async function getJ(url, ms = 9000) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  try { const r = await fetch(url, { signal: ctl.signal }); if (!r.ok) throw new Error(`ESPN ${r.status}`); return await r.json(); } finally { clearTimeout(t); }
}
const etYmd = t => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(t).replace(/-/g, '');
// { eventId: { start, state } } for the ESPN days around time t (cached 10 min); null if ESPN couldn't be reached
export async function espnGames(st, sport, t) {
  const days = [...new Set([etYmd(t), etYmd(t - 864e5), etYmd(t + 864e5)])], out = {};
  let ok = false;
  for (const d of days) {
    const ck = `espnsb/${sport}/${d}`;
    let c = await st.get(ck, { type: 'json' }).catch(() => null);
    if (!c || Date.now() - c.t > 600e3) {
      try {
        const j = await getJ(`${urlFor(sport, 'scoreboard')}?dates=${d}&limit=400${GRP[sport] || ''}`);
        c = { t: Date.now(), ev: Object.fromEntries((j.events || []).map(e => [String(e.id), { start: e.date, state: e.status?.type?.state || e.competitions?.[0]?.status?.type?.state || '' }])) };
        await st.setJSON(ck, c).catch(() => {});
      } catch { if (!c) continue; }
    }
    ok = true; Object.assign(out, c.ev);
  }
  return ok ? out : null;
}
// final box score (parsed exactly like the page does); finished games are kept for good
export async function espnFinal(st, sport, eid) {
  const ck = `final/${sport}:${eid}`;
  const c = await st.get(ck, { type: 'json' }).catch(() => null);
  if (c?.done || (c && Date.now() - c.t < 20 * 60e3)) return c;
  const F = parseFinal(sport, await getJ(urlFor(sport, `summary?event=${eid}`), 12000));
  await st.setJSON(ck, F).catch(() => {});
  return F;
}
