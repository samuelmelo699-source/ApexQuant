// NBA projection table (Melo, Dec 30 2026: new points, rebounds, assists, threes, combos and game lines). Every box score of the season plus each game's
// assists (ESPN, free), rolled into what the page needs to project tonight with tonight's lineups and injuries (nbaForm in index.html).
// Never betting lines, 0 Odds API credits. Weights and last season's numbers: _nbaprior.mjs, made by tools/research/nba-form-export.py (yearly).
// Blobs: nba/form-raw = { season, days, ids, nm: [name], ps: [G|F|C], games: { id: [ET day, awayId, homeId, awayPts, homePts, rows, cd, pairs, threes] }, todo }
//          rows = [playerIdx, side, min, start, fgm, fga, 3pm, 3pa, ftm, fta, oreb, reb, ast, stl, blk, to, pf, pts]; cd = players left out by the coach
//          pairs = [passer, shooter, n]; threes = [shooter, made, assisted]
//        nba/form = the finished table
import { getJSON } from './_shared.mjs';
import { seasonOf } from './_nbadef.mjs';
const API = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/', K4 = ['pts', 'reb', 'ast', 'tpm'], IX = { pts: 17, reb: 11, ast: 12, tpm: 6 };
const num = x => { const n = parseFloat(x); return Number.isFinite(n) ? n : 0; }, r4 = x => Math.round(x * 1e4) / 1e4, sum = (a, f = x => x) => { let s = 0; for (const x of a) s += f(x); return s; }, avg = (a, f) => a.length ? sum(a, f) / a.length : 0;
const getJ = async (path, ms = 9000) => { const r = await fetch(API + path, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(ms) }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };
const etDay = t => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(t);   // YYYY-MM-DD
const tens = x => { const f = Math.floor(x / 10), q = x / 10 - f; return 10 * (q === .5 ? f + f % 2 : Math.round(x / 10)); };   // halves go to the even ten, as in the tested version
export const POS3 = p => ({ PG: 'G', SG: 'G', G: 'G', SF: 'F', PF: 'F', F: 'F', C: 'C' })[p] || 'F', dayNo = d => Math.round(Date.parse(d + 'T00:00:00Z') / 864e5);

export function readGame(d) {   // ESPN summary → { a, h, sa, sh, rows: [[pid, name, pos, side, ...numbers]], cd, pairs, threes }
  const c = d?.header?.competitions?.[0]; if (!c?.status?.type?.completed) return null;
  const T = w => c.competitors?.find(x => x.homeAway === w), id = w => String(T(w)?.team?.id || T(w)?.id || ''), a = id('away'), h = id('home'), rows = [], cd = [], who = new Set(); if (!a || !h) return null;
  for (const blk of d.boxscore?.players || []) { const t = String(blk.team?.id || ''), side = t === a ? 0 : t === h ? 1 : -1; if (side < 0) continue;
    for (const st of blk.statistics || []) { const lab = (st.labels || st.names || []).map(x => String(x).toUpperCase()), at = k => lab.indexOf(k); if (['MIN', 'PTS', 'FG', '3PT', 'FT', 'REB', 'AST'].some(k => at(k) < 0)) return null;
      for (const p of st.athletes || []) { const pid = String(p.athlete?.id || ''); if (!pid) continue; const v = k => num(p.stats?.[at(k)]), two = k => String(p.stats?.[at(k)] ?? '').split('-').map(num), min = p.didNotPlay || !p.stats?.length ? 0 : v('MIN');
        if (!(min > 0)) { if (/COACH'?S DECISION/i.test(p.reason || '')) cd.push(pid); continue; }
        const [fm, fa] = two('FG'), [tm, ta] = two('3PT'), [ftm, fta] = two('FT'); who.add(pid);
        rows.push([pid, p.athlete.displayName || '', POS3(p.athlete.position?.abbreviation), side, min, p.starter ? 1 : 0, fm, fa || 0, tm, ta || 0, ftm, fta || 0, v('OREB'), v('REB'), v('AST'), v('STL'), v('BLK'), v('TO'), v('PF'), v('PTS')]); } } }
  if (rows.length < 10) return null;
  const pr = {}, th = {}; for (const p of d.plays || []) { if (!p.scoringPlay || /free throw/i.test(p.type?.text || '') || p.scoreValue === 1) continue; const [s, x] = (p.participants || []).map(q => String(q.athlete?.id || '')); if (!s || !who.has(s)) continue; const as = x && who.has(x) && /assist/i.test(p.text || '');
    if (as) pr[x + '|' + s] = (pr[x + '|' + s] || 0) + 1; if (p.scoreValue === 3) { const z = th[s] ||= [0, 0]; z[0]++; if (as) z[1]++; } }
  return { a, h, sa: num(T('away').score), sh: num(T('home').score), rows, cd, pairs: Object.entries(pr).map(([k, n]) => [...k.split('|'), n]), threes: Object.entries(th).map(([s, z]) => [s, ...z]) };
}
export function addGame(R, id, day, b) {
  const ix = pid => { let i = R.ids.indexOf(pid); if (i < 0) { i = R.ids.length; R.ids.push(pid); R.nm[i] = ''; R.ps[i] = 'F'; } return i; };
  const rows = b.rows.map(([pid, name, pos, ...v]) => { const i = ix(pid); if (name) R.nm[i] = name; R.ps[i] = pos; return [i, ...v]; });
  R.games[id] = [day, b.a, b.h, b.sa, b.sh, rows, b.cd.map(ix), b.pairs.map(([x, s, n]) => [ix(x), ix(s), n]), b.threes.map(([s, m, n]) => [ix(s), m, n])];
}

// Replays the season in order and returns the table. `until` (YYYY-MM-DD) = only games before that day, for checking against the tested numbers
export function buildForm(R, P, until = null) {
  const pid = R.ids, TE = {}, PL = {}, PA = {}, CR = {}, SP = {}, PV = {}, last = {}, AR = {}, A3 = {}, La = [...P.L.ast], L3 = [...P.L.lp3], Lp = { G: [...P.L.lpos.G], F: [...P.L.lpos.F], C: [...P.L.lpos.C] };
  const S = {}, rt = t => S[t] ||= (P.gp.t[t] || [0, 0, 0]).map(x => x * .6), lg = [...P.gp.lg], pr = a => P.p[pid[a]];
  const pa = a => PA[a] ||= new Map((pr(a)?.[5] || []).map(([k, v]) => [String(k), v])), cr = a => CR[a] ||= [...(pr(a)?.[2] || [0, 0, 0, 0])], spp = a => SP[a] ||= [...(pr(a)?.[3] || [0, 0])], pv = a => PV[a] ||= pr(a)?.[4] ? [...pr(a)[4]] : null;
  const te = t => TE[t] ||= [];
  const rec = (t, n = 10) => { const H = te(t).slice(-n), o = new Map(); for (const x of H) for (const [a, m] of x.min) o.set(a, (o.get(a) || 0) + m); const k = Math.min(10, H.length) || 1; for (const [a, m] of o) o.set(a, m / k); return o; };
  const mean25 = (t, a, i) => { let s = 0, n = 0; for (const x of te(t).slice(-25)) { const l = x.row.get(a); if (l) { s += l[i]; n++; } } return n ? s / n : 0; };
  const off = (t, here) => { const r = rec(t), out = [...r].filter(([a, m]) => !here.has(a) && m >= 4).map(x => x[0]), f = i => sum(out, a => mean25(t, a, i)); return { out: new Set(out), la: f(12), l3: f(7), lf: f(5) }; };
  const vo = a => { const p = pv(a); return p ? (p[1] - .28 * p[0]) / (p[2] + 4) : 0; }, po = a => { const p = pv(a); return p ? p[3] / (p[2] + 2) : 0; };
  const past = (t, i) => { const H = te(t); let s = 0, w = 0; H.forEach((x, j) => { const q = .95 ** (H.length - 1 - j); s += q * x[i]; w += q; }); return w ? s / w : 0; };
  const roster = (t, gone) => { const r = [...rec(t)].filter(([a, m]) => !gone.has(a) || m < 6), tm = sum(r, x => x[1]) || 1; return sum(r, ([a, m]) => { const p = pv(a); return p ? p[1] / (p[0] + 150) * m * 240 / tm : 0; }); };
  const arena = h => { const l = La[0] / La[1], z = AR[h] ||= [...(P.L.arA[h] || [0, 0])]; return (z[0] + l * 1500) / (z[1] + 1500) / l; };
  const games = Object.entries(R.games).filter(([, g]) => !until || g[0] < until).sort((x, y) => x[1][0] < y[1][0] ? -1 : x[1][0] > y[1][0] ? 1 : +x[0] - +y[0]);
  for (const [, [day, A, H, sa, sh, rows, cd, pairs, threes]] of games) { const dn = dayNo(day), tm = [A, H], I = {}, by = [new Map(), new Map()]; for (const l of rows) by[l[1]].set(l[0], l);
    const cds = new Set(cd), arn = arena(H);
    tm.forEach((t, s) => { const here = new Set([...by[s].keys(), ...cds]); I[t] = off(t, here); const gone = [...rec(t)].filter(([a, m]) => !here.has(a) && m >= 6).map(x => x[0]); I[t].vo = sum(gone, vo); I[t].po = sum(gone, po); I[t].dv = I[t].vo - past(t, 'vo'); });
    // team ratings
    const tot = s => { const o = Array(18).fill(0); for (const l of by[s].values()) for (let i = 2; i < 18; i++) o[i] += l[i]; return o; }, X = [tot(0), tot(1)], poss = X.map(x => x[5] + .44 * x[9] + x[15] - x[10]), mn = Math.min(320, Math.max(240, tens(X[1][2]))), pos = (poss[0] + poss[1]) / 2, ps = pos * 240 / mn;
    { const h = rt(H), a = rt(A), eh = lg[0] + h[0] - a[1], ea = lg[0] + a[0] - h[1], pace = lg[1] + h[2] + a[2], n = Math.min(te(H).length, te(A).length), rr = s => 100 * ((s ? sh : sa) - .4 * 3 * (X[s][6] - .36 * X[s][7])) / pos, rh = rr(1), ra = rr(0);
      const eH = rh - (eh + 1.1 - .35 * I[H].dv), eA = ra - (ea - 1.1 - .35 * I[A].dv), f = Math.exp(-n / 8), k = .045 * (1 + 1.2 * f), e = ps - pace, kp = .1 * (1 + f) * .65; h[0] += k * eH; a[1] -= k * eH; a[0] += k * eA; h[1] -= k * eA; h[2] += kp * e; a[2] += kp * e; lg[0] += .004 * ((rh + ra) / 2 - lg[0]); lg[1] += .006 * (ps - lg[1]); }
    // team and player logs
    tm.forEach((t, s) => { const o = 1 - s, op = { G: [0, 0, 0, 0, 0, 0], F: [0, 0, 0, 0, 0, 0], C: [0, 0, 0, 0, 0, 0] };   // min, pts, reb, ast, 3pm, 3pa allowed to each position
      for (const l of by[o].values()) { const z = op[R.ps[l[0]]]; [2, 17, 11, 12, 6, 7].forEach((i, j) => z[j] += l[i]); }
      te(t).push({ d: dn, min: [...by[s]].map(([a, l]) => [a, l[2]]), row: by[s], pf: s ? sh : sa, pa: s ? sa : sh, poss: poss[s], fgm: X[s][4], a3: X[s][7], oast: X[o][12], ofgm: X[o][4], o3: X[o][7], op, vo: I[t].vo, po: I[t].po });
      for (const p of 'GFC') Lp[p] = [.9998 * Lp[p][0] + op[p][5], .9998 * Lp[p][1] + op[p][0]]; });
    for (const l of rows) { const a = l[0], t = tm[l[1]], fg = X[l[1]][4]; (PL[a] ||= []).push({ d: dn, t, l, ch: Math.max(.5, fg * l[2] / 48 - l[4]), ab: I[t].out, la: I[t].la, l3: I[t].l3, lf: I[t].lf, ar: arn }); last[a] = dn;
      const c = cr(a); CR[a] = [.995 * c[0] + l[6], .995 * c[1] + l[7], .995 * c[2] + l[8], .995 * c[3] + l[9]];
      const gs = l[17] + .4 * l[4] - .7 * l[5] - .4 * (l[9] - l[8]) + .7 * l[10] + .3 * (l[11] - l[10]) + l[13] + .7 * l[12] + .7 * l[14] - .4 * l[16] - l[15], q = pv(a) || [0, 0, 0, 0]; PV[a] = [.96 * q[0] + l[2], .96 * q[1] + gs, .96 * q[2] + 1, .96 * q[3] + l[17]]; }
    for (const [s, m, n] of threes) { const z = spp(s); z[0] += m; z[1] += n; }
    { const g = {}; for (const [x, s, n] of pairs) (g[x] ||= []).push([s, n]); for (const [x, L] of Object.entries(g)) { const c = pa(x); for (const [k, v] of c) c.set(k, v * .985); for (const [s, n] of L) c.set(pid[s], (c.get(pid[s]) || 0) + n); } }
    const as = X[0][12] + X[1][12], fg = X[0][4] + X[1][4], m3 = X[0][6] + X[1][6], a3 = X[0][7] + X[1][7], z3 = A3[H] ||= [...(P.L.ar3[H] || [0, 0])];
    AR[H] = [.9985 * AR[H][0] + as, .9985 * AR[H][1] + fg]; La[0] = .9998 * La[0] + as; La[1] = .9998 * La[1] + fg; A3[H] = [.998 * z3[0] + m3, .998 * z3[1] + a3]; L3[0] = .9998 * L3[0] + m3; L3[1] = .9998 * L3[1] + a3;
  }
  // ---- the table
  const la = La[0] / La[1], l3 = L3[0] / L3[1], teams = {}, players = {}, ids = Object.keys(TE);
  for (const t of ids) { const H = TE[t], r = rec(t), d = {}, op3 = {}; for (const p of 'GFC') { const m = sum(H, x => x.op[p][0]); d[p] = [m, ...[1, 2, 3, 4].map(j => sum(H, x => x.op[p][j]) / Math.max(1, m))]; const q = Lp[p][0] / Lp[p][1]; op3[p] = r4((sum(H, x => x.op[p][5]) + 1500 * q) / (m + 1500) / q); }
    teams[t] = { n: H.length, pf: avg(H, x => x.pf), pa: avg(H, x => x.pa), poss: avg(H, x => x.poss), fgm: avg(H, x => x.fgm), oaf: (sum(H, x => x.oast) + .62 * 400) / (sum(H, x => x.ofgm) + 400) / la, off: (sum(H, x => x.ofgm) + 336) / (H.length + 8), t3: avg(H, x => x.a3), o3: (sum(H, x => x.o3) + 216) / (H.length + 6), op3, d, arn: arena(t), ar3: (() => { const z = A3[t] || P.L.ar3[t] || [0, 0]; return (z[0] + l3 * 2500) / (z[1] + 2500) / l3; })(),
      days: H.map(x => x.d), g: rt(t).map(r4), vo: past(t, 'vo'), po: past(t, 'po'), rec: Object.fromEntries([...r].map(([a, m]) => [pid[a], [m, mean25(t, a, 17), mean25(t, a, 12), mean25(t, a, 7), mean25(t, a, 5), vo(a), po(a), pv(a) ? pv(a)[1] / (pv(a)[0] + 150) : 0].map(r4)])) }; }
  const L = ids.map(t => teams[t]), M = f => avg(L, f), mean = { poss: M(x => x.poss), pf: M(x => x.pf), pa: M(x => x.pa), off: M(x => x.off), o3: M(x => x.o3) };
  for (const x of L) { x.f = {}; for (const p of 'GFC') { x.f[p] = {}; K4.forEach((k, j) => { const l = avg(L, y => y.d[p][j + 1]) || 1; x.f[p][k] = r4((x.d[p][j + 1] * x.d[p][0] + l * 1500) / (x.d[p][0] + 1500) / l); }); } }
  for (const x of L) { delete x.d; for (const k of ['pf', 'pa', 'poss', 'fgm', 'oaf', 'off', 't3', 'o3', 'arn', 'ar3', 'vo', 'po']) x[k] = r4(x[k]); }
  for (const [a, h] of Object.entries(PL)) { const n = h.length, w = h.map((x, i) => .94 ** (n - 1 - i)), w5 = h.map((x, i) => .8 ** (n - 1 - i)), W = (q, f) => { let s = 0; for (let i = 0; i < n; i++) s += q[i] * f(h[i]); return s; }, one = () => 1, m = x => x.l[2], wm = W(w, m), sw = W(w, one), sw5 = W(w5, one), mt = sum(h, m), z = pr(a) || [], ly = z[0]?.length ? z[0] : null, ps = R.ps[a], cap = Math.min(900, mt);
    const o = players[pid[a]] = { t: h[n - 1].t, p: ps, n, d: h[n - 1].d, m5: W(w5, m) / sw5, m20: wm / sw, mS: mt / n, mL: m(h[n - 1]), sr: avg(h.slice(-10), x => x.l[3]), lm: ly ? ly[0] / ly[1] : null, M: mt, fga: W(w, x => x.l[5]) / wm, fta: W(w, x => x.l[9]) / wm };
    for (const s of [1, 0]) { const g = h.filter(x => x.l[3] === s).slice(-10); o['ms' + s] = g.length ? avg(g, m) : null; }
    K4.forEach((k, j) => { const i = IX[k], K = k === 'tpm' ? 500 : 250, b = P.posRate[k][ps], ry = W(w, x => x.l[i]) / wm, p0 = ly && ly[0] > 200 ? .75 * ly[2 + j] / ly[0] + .25 * b : b; o['r_' + k] = (ry * cap + p0 * K) / (cap + K); o['s_' + k] = sum(h, x => x.l[i]) / Math.max(1, mt); o['a_' + k] = W(w5, x => x.l[i]) / sw5; });
    { const ch = sum(h, x => x.ch), c = Math.min(900, ch), b = P.ast.apPos[ps], y = z[1]?.[0] > 150 ? z[1][1] / z[1][0] : null, p0 = y != null ? .75 * y + .25 * b : b; o.apr = (W(w, x => x.l[12]) / Math.max(1e-9, W(w, x => x.ch)) * c + p0 * 250) / (c + 250); o.fgr = W(w, x => x.l[4]) / wm; o.a10 = avg(h.slice(-10), x => x.l[12]); o.pla = W(w, x => x.la) / sw; o.par = W(w, x => x.ar) / sw;
      const g = pa(a), tt = sum(g.values()); if (tt >= 15) { const sh = new Map([...g].map(([k, v]) => [k, v / tt])); o.past = W(w, x => sum(x.ab, k => sh.get(pid[k]) || 0)) / sw; o.pr = Object.fromEntries([...sh].filter(x => x[1] >= .01).map(([k, v]) => [k, r4(v)])); } else { o.past = 0; o.pr = {}; } }
    { const b = P.tpm.arPos[ps], y = ly && ly[0] > 200 ? ly[6] / ly[0] : null, p0 = y != null ? .8 * y + .2 * b : b, c = cr(a), s = spp(a); o.arr = (W(w, x => x.l[7]) / wm * cap + p0 * 130) / (cap + 130); o.ar5 = W(w5, x => x.l[7]) / W(w5, m); o.pct = (c[0] + l3 * 220) / (c[1] + 220) + .1 * ((c[2] + .77 * 60) / (c[3] + 60) - .77) * 220 / (c[1] + 220); o.asd = (s[1] + .83 * 15) / (s[0] + 15); o.a3m = avg(h.slice(-10), x => x.l[7]); o.pl3 = W(w, x => x.l3) / sw; o.plf = W(w, x => x.lf) / sw; }
    for (const k of Object.keys(o)) if (typeof o[k] === 'number') o[k] = Math.round(o[k] * 1e5) / 1e5; }
  const W = {}; for (const k of ['MIN', 'pts', 'reb', 'ast', 'tpm', 'margin', 'total', 'combo']) W[k] = P[k].w ? { x: P[k].x, w: P[k].w, q: P[k].q } : P[k];
  return { games: games.length, mean, lg, teams, players, W };
}

// One pass: unread days, then unread games, inside the time budget. The first runs backfill the season (60 games each)
export async function nbaFormUpdate(st, P, { budgetMs = 22000, now = Date.now(), maxGames = 60 } = {}) {
  const t0 = Date.now(), left = () => budgetMs - (Date.now() - t0), season = seasonOf(now); let why = '';
  if (season !== P.season) return { ready: false, why: `last season's numbers are for ${P.season}` };
  let R = await getJSON(st, 'nba/form-raw', null); if (!R || R.season !== season) R = { season, days: [], ids: [], nm: [], ps: [], games: {}, todo: [] };
  const seen = new Set(R.days), have = new Set(R.todo.map(x => x[0])), today = etDay(now), days = []; let changed = false, okDays = 0, ok = 0;
  for (let t = Date.UTC(season, 9, 1, 17); t <= now + 6e7; t += 864e5) { const d = etDay(t); if (!seen.has(d) && d <= today) days.push(d); }
  const dq = days.slice().reverse(), pending = days.length;
  await Promise.all(Array.from({ length: 5 }, async () => { while (dq.length && left() > 8000) { const d = dq.shift();
    try { const evs = (await getJ(`scoreboard?dates=${d.replace(/-/g, '')}&limit=100`)).events || []; let open = false;
      for (const e of evs) { const s = e.status?.type; if (e.season?.type !== 2) continue; if (!s?.completed) { if (!/POSTPONED|CANCEL/.test(s?.name || '')) open = true; continue; } const id = String(e.id); if (!R.games[id] && !have.has(id)) { have.add(id); R.todo.push([id, d, 0]); } }
      okDays++; changed = true; if (!open && d < today) R.days.push(d); } catch (e) { why = 'schedule: ' + String(e?.message || e).slice(0, 50); } } }));
  const gq = R.todo.slice(0, maxGames);
  await Promise.all(Array.from({ length: 6 }, async () => { while (gq.length && left() > 4000) { const q = gq.shift(), [id, d] = q;
    try { const b = readGame(await getJ('summary?event=' + id)); changed = true; if (!b) { if (++q[2] >= 4) R.todo = R.todo.filter(x => x !== q); continue; } addGame(R, id, d, b); R.todo = R.todo.filter(x => x !== q); ok++; } catch (e) { why = 'box: ' + String(e?.message || e).slice(0, 50); } } }));
  if (changed) await st.setJSON('nba/form-raw', R);
  const old = await getJSON(st, 'nba/form', null), n = Object.keys(R.games).length, unread = Math.max(0, pending - okDays);
  if (!ok && old?.season === season && old.games === n && old.left === R.todo.length && old.days === unread && now - old.t < 12 * 3600e3) return old;   // rewritten at least daily: the page drops a table over 60 h old (All-Star break)
  const T = n ? buildForm(R, P) : { teams: {}, players: {} };
  const full = n >= 75 && !unread && R.todo.length <= Math.max(3, n * .02) && Object.values(T.teams).filter(t => t.n >= 5).length >= 30;
  const out = { ...T, t: Date.now(), season, games: n, left: R.todo.length, days: unread, ready: full || (old?.ready && old.season === season && n >= old.games) || false, why: why || null };
  await st.setJSON('nba/form', out); return out;
}
