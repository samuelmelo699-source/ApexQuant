// 🏀 First basket by position (owner, Dec 27 2026): in every NBA game since the 2024-25 season, which position (guard / forward / center) made
// each team's first field goal, so how each team spreads its own and what it allows. Free ESPN play-by-play, results only, never betting lines,
// 0 Odds API credits. Display only, never a model input.
// Blobs: nba/fb-raw = { days: [YYYYMMDD read and settled], games: { id: [dt, awayId, homeId, awayPid, homePid, first 0 away | 1 home] }, pl: { pid: [name, ESPN letter] }, todo: [[id, dt, tries]] }
//        nba/fb-pos = the finished table the browser reads
import { getJSON } from './_shared.mjs';
import { posOf } from './_nbadef.mjs';

const API = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/', FROM = '20241022', GRP = { PG: 'G', SG: 'G', SF: 'F', PF: 'F', C: 'C' };
export const FB_POS = ['G', 'F', 'C'], FB_MIN = 10;   // a team needs this many games before it's shown
// owner, Dec 30 2026: this season only ("I want to see if this helps"). false = every game since October 2024 again; the raw games are all kept either way
export const FB_SEASON_ONLY = true;
const seasonStart = now => { const d = etDay(now), y = +d.slice(0, 4); return Date.parse(`${+d.slice(4, 6) >= 9 ? y : y - 1}-09-01T12:00Z`); };
const getJ = async (path, ms = 9000) => { const r = await fetch(API + path, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(ms) }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };
const etDay = t => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(t).replace(/-/g, '');
const nbaTeam = id => +id >= 1 && +id <= 30;   // ESPN's NBA teams; leaves out All-Star and exhibition sides

export function readFirst(d) {   // ESPN summary → { a, h, pa, ph, first, pl: { pid: [name, letter] } } or null
  const c = d?.header?.competitions?.[0]; if (!c?.status?.type?.completed) return null;
  const id = w => { const x = c.competitors?.find(x => x.homeAway === w); return String(x?.team?.id || x?.id || ''); }, a = id('away'), h = id('home'); if (!nbaTeam(a) || !nbaTeam(h)) return null;
  const who = {}, got = {}; let first = null;
  for (const b of d.boxscore?.players || []) for (const st of b.statistics || []) for (const p of st.athletes || []) if (p.athlete?.id) who[String(p.athlete.id)] = [p.athlete.displayName || '', String(p.athlete.position?.abbreviation || '').toUpperCase(), String(b.team?.id || '')];
  for (const p of d.plays || []) {
    if (!p.scoringPlay || (p.scoreValue ?? 2) < 2 || /free throw/i.test(`${p.type?.text || ''} ${p.text || ''}`)) continue;
    const pid = String(p.participants?.[0]?.athlete?.id || ''), t = who[pid]?.[2] || String(p.team?.id || ''); if (t !== a && t !== h) continue;
    first ??= t === h ? 1 : 0; got[t] ??= pid; if (got[a] !== undefined && got[h] !== undefined) break;
  }
  if (!who[got[a]] || !who[got[h]]) return null;
  return { a, h, pa: got[a], ph: got[h], first, pl: { [got[a]]: who[got[a]].slice(0, 2), [got[h]]: who[got[h]].slice(0, 2) } };
}
// each team: share of its own first baskets by position (s) and of the ones it allowed (a), with the league rank (1 = most)
export function fbTable(R, starts) {
  const T = {}, pos = {}, of = pid => pos[pid] ??= GRP[posOf([...(R.pl[pid] || ['', '']), 0, 0, 0, 0], starts)] || '';
  for (const [, a, h, pa, ph] of Object.values(R.games)) for (const [t, o, pid] of [[a, h, pa], [h, a, ph]]) { const g = of(pid); if (!g) continue;
    const A = T[t] ||= { s: {}, a: {}, ns: 0, na: 0 }, B = T[o] ||= { s: {}, a: {}, ns: 0, na: 0 }; A.s[g] = (A.s[g] || 0) + 1; A.ns++; B.a[g] = (B.a[g] || 0) + 1; B.na++; }
  const ids = Object.keys(T), out = Object.fromEntries(ids.map(t => [t, { n: T[t].ns, s: {}, a: {} }]));
  for (const [k, n] of [['s', 'ns'], ['a', 'na']]) for (const g of FB_POS) { const v = Object.fromEntries(ids.map(t => [t, (T[t][k][g] || 0) / (T[t][n] || 1)]));
    for (const t of ids) out[t][k][g] = [+v[t].toFixed(3), 1 + ids.filter(x => v[x] > v[t] + 1e-9).length]; }
  return out;
}
// one pass: read unread days (newest first), then unread games, inside the time budget. Almost nothing to do once it's caught up.
export async function nbaFbUpdate(st, { budgetMs = 20000, now = Date.now(), maxDays = 40, maxGames = 60 } = {}) {
  const t0 = Date.now(), left = () => budgetMs - (Date.now() - t0), R = await getJSON(st, 'nba/fb-raw', null) || { days: [], games: {}, pl: {}, todo: [] }; let why = '', changed = false, ok = 0, okDays = 0;
  const seen = new Set(R.days), queued = new Set(R.todo.map(x => x[0])), todayD = etDay(now), days = [];
  for (let t = now; ; t -= 864e5) { const d = etDay(t); if (d < FROM) break; const m = +d.slice(4, 6); if (m >= 7 && m <= 9) continue; if (!seen.has(d)) days.push(d); }
  const dq = days.slice(0, maxDays);
  await Promise.all(Array.from({ length: 5 }, async () => { while (dq.length && left() > 6000) { const d = dq.shift();
    try { let open = false; for (const e of (await getJ(`scoreboard?dates=${d}&limit=100`)).events || []) { const s = e.status?.type; if (e.season?.type === 1) continue; if (!s?.completed) { if (!/POSTPONED|CANCEL/.test(s?.name || '')) open = true; continue; }
        const id = String(e.id); if (!R.games[id] && !queued.has(id)) { queued.add(id); R.todo.push([id, Date.parse(e.date), 0]); changed = true; } }
      okDays++; if (!open && d < todayD) { R.days.push(d); changed = true; } } catch (e) { why = 'schedule: ' + String(e?.message || e).slice(0, 50); } } }));
  R.todo.sort((x, y) => y[1] - x[1]); const gq = R.todo.slice(0, maxGames), done = new Set();
  await Promise.all(Array.from({ length: 5 }, async () => { while (gq.length && left() > 3000) { const q = gq.shift();
    try { const b = readFirst(await getJ('summary?event=' + q[0])); changed = true; if (!b) { if (++q[2] >= 3) done.add(q[0]); continue; }   // no play-by-play, All-Star: give up after 3
      R.games[q[0]] = [q[1], b.a, b.h, b.pa, b.ph, b.first]; Object.assign(R.pl, b.pl); done.add(q[0]); ok++; } catch (e) { why = 'game: ' + String(e?.message || e).slice(0, 50); } } }));
  R.todo = R.todo.filter(x => !done.has(x[0])); if (changed) await st.setJSON('nba/fb-raw', R);
  const old = await getJSON(st, 'nba/fb-pos', null), min = FB_SEASON_ONLY ? seasonStart(now) : 0, games = Object.fromEntries(Object.entries(R.games).filter(([, g]) => g[0] >= min));
  const redo = !old || (old.min || 0) !== min, teams = ok || redo ? fbTable({ ...R, games }, (await getJSON(st, 'nba/pos', null))?.p) : old.teams, dts = Object.values(games).map(g => g[0]);
  const out = { t: Date.now(), min, games: dts.length, left: R.todo.length, days: Math.max(0, days.length - okDays), from: dts.length ? Math.min(...dts) : null, ready: Object.values(teams).filter(t => t.n >= FB_MIN).length >= 30, why: why || null, teams };
  if (ok || redo || out.left !== old.left || out.days !== old.days || out.why !== old.why) await st.setJSON('nba/fb-pos', out);
  return out;
}
