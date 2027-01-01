// What each NBA defense allows by position, every game of the season (Shuzon, Dec 26 2026). One table on the server, so every
// device's projection uses the same defense numbers. Free ESPN box scores, results only, never betting lines, 0 Odds API credits.
// Blobs: nba/def-raw = { season, days: [YYYYMMDD read and settled], games: { id: [dt, awayId, homeId, [[playerIdx, side 0|1, min, pts, reb, ast, 3pm]…]] },
//                        ids: [playerId], pl: { playerId: [name, ESPN letter, min, reb, ast, blk] }, todo: [[id, dt]] }
//        nba/def5 = the finished table the browser reads
import { getJSON } from './_shared.mjs';
import { normName } from './_nbapos.mjs';

const API = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/';
const S4 = ['pts', 'reb', 'ast', 'tpm'], POS5 = ['PG', 'SG', 'SF', 'PF', 'C'], GRP = { PG: 'G', SG: 'G', SF: 'F', PF: 'F', C: 'C' };
export const DEF_K = 700;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), num = x => { const n = parseFloat(x); return Number.isFinite(n) ? n : 0; };
const getJ = async (path, ms = 9000) => { const r = await fetch(API + path, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(ms) }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };
const etDay = t => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(t).replace(/-/g, '');
export const seasonOf = now => { const d = new Date(now); return d.getUTCMonth() < 8 ? d.getUTCFullYear() - 1 : d.getUTCFullYear(); };

export function readBox(d) {   // ESPN summary → { a, h, lines: [[playerId, name, letter, side, min, pts, reb, ast, tpm]] }
  const c = d?.header?.competitions?.[0]; if (!c?.status?.type?.completed) return null;
  const id = w => { const x = c.competitors?.find(x => x.homeAway === w); return String(x?.team?.id || x?.id || ''); }, a = id('away'), h = id('home'), lines = []; if (!a || !h) return null;
  for (const blk of d.boxscore?.players || []) { const t = String(blk.team?.id || ''), side = t === a ? 0 : t === h ? 1 : -1; if (side < 0) continue;
    for (const st of blk.statistics || []) { const lab = (st.labels || st.names || []).map(x => String(x).toUpperCase()), at = k => lab.indexOf(k);
      if ([at('MIN'), at('PTS'), at('REB'), at('AST'), at('3PT')].some(i => i < 0)) continue;
      for (const p of st.athletes || []) { if (p.didNotPlay || !p.stats?.length || !p.athlete?.id) continue; const v = k => num(p.stats[at(k)]), min = v('MIN'); if (!(min > 0)) continue;
        lines.push([String(p.athlete.id), p.athlete.displayName || '', String(p.athlete.position?.abbreviation || '').toUpperCase(), side, min, v('PTS'), v('REB'), v('AST'), v('3PT'), at('BLK') < 0 ? 0 : v('BLK')]); } } }
  return lines.length >= 10 ? { a, h, lines } : null;
}

// position, the same order as the page (dvpNbaPos0): NBA.com's most-started spot, ESPN's own 5-spot letter, how he plays, his group
export function posOf(p, starts) {
  const s = starts?.[normName(p[0])], best = s && Object.entries(s.c || {}).sort((x, y) => y[1] - x[1] || (y[0] === s.last?.pos) - (x[0] === s.last?.pos))[0]; if (best) return best[0];
  if (POS5.includes(p[1])) return p[1];
  const per = i => p[2] > 0 ? p[i] * 36 / p[2] : 0;
  if (/^C/.test(p[1])) return 'C'; if (/^G/.test(p[1])) return per(4) >= 5 ? 'PG' : 'SG';
  if (/^F/.test(p[1])) return p[2] >= 100 && ((per(5) >= 2.2 && per(3) >= 9) || (/C/.test(p[1]) && per(3) >= 9.5)) ? 'C' : /C/.test(p[1]) || per(3) >= 8 ? 'PF' : 'SF';
  return '';
}

// per minute allowed ÷ league; a position leans on its group, the group on average, each by min / (min + DEF_K)
export function defTable(R, starts) {
  const mk = () => ({ min: 0, pts: 0, reb: 0, ast: 0, tpm: 0 }), T = {}, L = {}, P = R.ids.map(id => posOf(R.pl[id], starts));
  for (const [, a, h, ls] of Object.values(R.games)) { for (const t of [a, h]) (T[t] ||= { n: 0, s: {} }).n++;
    for (const [i, side, min, ...v] of ls) { const p = P[i], G = GRP[p]; if (!G) continue; const D = T[side ? a : h].s;   // the other team is the defense
      for (const k of p === G ? [p] : [p, G]) for (const o of [D[k] ||= mk(), L[k] ||= mk()]) { o.min += min; S4.forEach((s, j) => { o[s] += v[j]; }); } } }
  const r4 = x => Math.round(x * 1e4) / 1e4, teams = {};
  for (const [t, { n, s }] of Object.entries(T)) { const o = teams[t] = { n, f: {}, raw: {} };
    for (const p of ['G', 'F', 'C', 'PG', 'SG', 'SF', 'PF']) { const m = s[p], l = L[p]; if (!(m?.min > 0)) continue; o.f[p] = {}; o.raw[p] = { min: Math.round(m.min) };
      for (const k of S4) { const r = clamp((m[k] / m.min) / (l[k] / l.min || 1), 0.6, 1.6), base = p !== GRP[p] && GRP[p] ? o.f[GRP[p]][k] : 1;
        o.f[p][k] = r4(base + (r - base) * m.min / (m.min + DEF_K)); o.raw[p][k] = { per36: r4(m[k] / m.min * 36), lg36: r4(l[k] / l.min * 36) }; } } }
  return teams;
}

// The Defense vs Position matrix's "Last 14 days" ranks (per game allowed to each position, 1 = allows the most; at least his last 3 games), the same for every
// device: { teamId: { PG: { pts, reb, ast, tpm } } }. Read by the soft-matchup rule on the page (Shuzon, Jan 1 2027).
export function rank14(R, starts, now = Date.now()) {
  const P = R.ids.map(id => posOf(R.pl[id], starts)), by = {}, out = {}, val = {};
  for (const [dt, a, h, ls] of Object.values(R.games)) for (const s of [0, 1]) { const g = {}; for (const [i, side, , ...v] of ls) if (side === s && P[i]) { const o = g[P[i]] ||= [0, 0, 0, 0]; v.forEach((x, j) => { o[j] += x; }); } (by[s ? a : h] ||= []).push([dt, g]); }
  for (const [t, gs] of Object.entries(by)) { gs.sort((x, y) => y[0] - x[0]); let w = gs.filter(g => g[0] >= now - 14 * 864e5); if (w.length < 3) w = gs.slice(0, 3); if (w.length < 2) continue;
    val[t] = {}; for (const p of POS5) val[t][p] = S4.map((_, j) => w.reduce((s, g) => s + (g[1][p]?.[j] || 0), 0) / w.length); }
  for (const t in val) { out[t] = {}; for (const p of POS5) { out[t][p] = {}; S4.forEach((k, j) => { out[t][p][k] = 1 + Object.values(val).filter(o => o[p][j] > val[t][p][j] + 1e-9).length; }); } }
  return out;
}

// One pass: read unread days, then unread games; stops on the time budget and saves. Does almost nothing once it's caught up.
export async function nbaDefUpdate(st, { budgetMs = 20000, now = Date.now(), maxDays = 40, maxGames = 60 } = {}) {
  const t0 = Date.now(), left = () => budgetMs - (Date.now() - t0), season = seasonOf(now); let why = '';
  let R = await getJSON(st, 'nba/def-raw', null); if (!R || R.season !== season) R = { season, days: [], games: {}, ids: [], pl: {}, todo: [] };
  const seen = new Set(R.days), queued = new Set(R.todo.map(x => x[0])), days = [];
  for (let t = Date.UTC(season, 9, 1, 17); t <= now; t += 864e5) { const d = etDay(t); if (!seen.has(d) && d <= etDay(now)) days.push(d); }
  const todayD = etDay(now), pending = days.length, dq = days.slice(-maxDays).reverse(); let changed = false, okDays = 0;
  await Promise.all(Array.from({ length: 5 }, async () => { while (dq.length && left() > 6000) { const d = dq.shift();
    try { const evs = (await getJ(`scoreboard?dates=${d}&limit=100`)).events || []; let open = false;
      for (const e of evs) { const type = e.season?.type, s = e.status?.type; if (type === 1) continue; if (!s?.completed) { if (!/POSTPONED|CANCEL/.test(s?.name || '')) open = true; continue; }
        const id = String(e.id); if (!R.games[id] && !queued.has(id)) { queued.add(id); R.todo.push([id, Date.parse(e.date)]); } }
      okDays++; changed = true; if (!open && d < todayD) R.days.push(d); } catch (e) { why = 'schedule: ' + String(e?.message || e).slice(0, 50); } } }));
  const gq = R.todo.slice(0, maxGames), idx = new Map(R.ids.map((x, i) => [x, i])); let ok = 0;
  await Promise.all(Array.from({ length: 6 }, async () => { while (gq.length && left() > 3000) { const [id, dt] = gq.shift();
    try { const b = readBox(await getJ('summary?event=' + id)); if (!b) { const q = R.todo.find(x => x[0] === id); q[2] = (q[2] || 0) + 1; if (q[2] >= 4) R.todo = R.todo.filter(x => x !== q); changed = true; continue; }   // all-star etc.: give up after 4
      R.games[id] = [dt, b.a, b.h, b.lines.map(([pid, name, letter, side, min, pts, reb, ast, tpm, blk]) => { if (!idx.has(pid)) { idx.set(pid, R.ids.length); R.ids.push(pid); }
        const p = R.pl[pid] ||= [name, letter, 0, 0, 0, 0]; p[0] = name; if (letter) p[1] = letter; p[2] += min; p[3] += reb; p[4] += ast; p[5] += blk; return [idx.get(pid), side, min, pts, reb, ast, tpm]; })];
      R.todo = R.todo.filter(x => x[0] !== id); ok++; changed = true; } catch (e) { why = 'box: ' + String(e?.message || e).slice(0, 50); } } }));
  if (changed) await st.setJSON('nba/def-raw', R);
  const n = Object.keys(R.games).length, unread = Math.max(0, pending - okDays), starts = (await getJSON(st, 'nba/pos', null))?.p, teams = defTable(R, starts), r14 = rank14(R, starts, now), pos = Object.fromEntries(R.ids.map(id => [id, posOf(R.pl[id], starts)]).filter(x => x[1]));
  // ready = the whole season is in (a few stragglers allowed) and every team has 10+ games; until then the page keeps its old numbers
  const ready = n >= 100 && !unread && R.todo.length <= Math.max(3, n * 0.02) && Object.values(teams).filter(t => t.n >= 10).length >= 30;
  const old = await getJSON(st, 'nba/def5', null);
  const out = { t: Date.now(), season, games: n, left: R.todo.length, days: unread, ready: ready || (old?.ready && old.season === season && n >= old.games) || false, why: why || null, teams, r14, pos };
  if (ok || !old || !old.r14 || old.ready !== out.ready || Date.now() - old.t > 3 * 3600e3 || why !== (old.why || '')) await st.setJSON('nba/def5', out);
  return out;
}
