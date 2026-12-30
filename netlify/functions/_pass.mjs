// 🏈 NFL passing yards inputs (Dec 30 2026), from nflverse's weekly stats; built once a day with the rushing numbers (feed `rush.pass`) and read by
// playerMarkets (`nflPass`), which averages this version 50/50 with the older projection. No betting lines. Test and record: docs/report-and-record.md.
//   P = QBs by ESPN id { o: his own attempts a start, y: yards an attempt }, `q0` = a QB with no history · T = team attempts a game
//   A = extra attempts a game this defense faces · D = yards an attempt it allows (1 = average)
// Interceptions: P.i = INTs an attempt · I = the defense on INTs an attempt (1 = average)
// Passing TDs: P.r = TDs an attempt · R = the defense on TDs an attempt (1 = average) · F / G = passing + rushing TDs a game the team
//   scores / allows (1 = average), already raised to the power fitted on 2024–25 · TD.c, TD.k = the constant and the power on the QB's own part
const n = v => v === '' || v === 'NA' || v == null || !Number.isFinite(+v) ? 0 : +v, sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
const ABBR = { LA: 'LAR', WAS: 'WSH', OAK: 'LV', SD: 'LAC', STL: 'LAR' }, ab = t => ABBR[t] || t;
export const PASS_COLS = ['player_id', 'position', 'week', 'season_type', 'team', 'opponent_team', 'attempts', 'passing_yards', 'passing_tds', 'rushing_tds', 'passing_interceptions'];
export const ATT = 32.82, YPA = 7.06, QB_SH = 0.97, TD_A = 0.04432, INT_A = 0.02235, TD = { c: 1.1413, k: 0.6753 }, TDF = [0.4533, 0.1890];   // league attempts a team game and yards an attempt, 2023–25; the starter's share of them
function season(rows) {
  const P = new Map(), TA = new Map(), D = new Map(), F = new Map(), G = new Map(), get = (m, k) => m.get(k) || m.set(k, new Map()).get(k);
  for (const r of rows || []) {
    if (r.season_type !== 'REG') continue; const w = +r.week, a = n(r.attempts), y = n(r.passing_yards), T = get(TA, ab(r.team)), d = get(D, ab(r.opponent_team));
    T.set(w, (T.get(w) || 0) + a); const e = d.get(w) || d.set(w, [0, 0]).get(w); e[0] += a; e[1] += y;
    const td = n(r.passing_tds), all = td + n(r.rushing_tds), f = get(F, ab(r.team)), g = get(G, ab(r.opponent_team)); f.set(w, (f.get(w) || 0) + all); g.set(w, (g.get(w) || 0) + all); e[2] = (e[2] || 0) + td; e[3] = (e[3] || 0) + n(r.passing_interceptions);
    if (r.position === 'QB' && a >= 15) (P.get(r.player_id) || P.set(r.player_id, []).get(r.player_id)).push({ w, a, y, td, i: n(r.passing_interceptions) });
  }
  for (const g of P.values()) g.sort((a, b) => a.w - b.w); return { P, TA, D, F, G };
}
export function passBuild(now, past, ids) {   // past = last season first, up to three
  const S = season(now), O = past.slice(0, 3).map(season), out = { P: {}, T: {}, A: {}, D: {}, R: {}, I: {}, F: {}, G: {}, TD }; if (!S.TA.size) return null;
  for (const [t, W] of S.TA) { const v = [...W.values()].filter(x => x > 0); out.T[t] = +((sum(v, x => x) + 10 * ATT) / (v.length + 10)).toFixed(2); }
  for (const [t, W] of S.D) { const v = [...W.values()], a = sum(v, x => x[0]), y = sum(v, x => x[1]); out.A[t] = +((a / v.length - ATT) * v.length / (v.length + 20)).toFixed(2); out.D[t] = +((y + 500 * YPA) / (a + 500) / YPA).toFixed(3); out.R[t] = +((sum(v, x => x[2] || 0) + 2000 * TD_A) / (a + 2000) / TD_A).toFixed(3); out.I[t] = +((sum(v, x => x[3] || 0) + 300 * INT_A) / (a + 300) / INT_A).toFixed(3); }
  for (const [k, m, pw] of [['F', S.F, TDF[0]], ['G', S.G, TDF[1]]]) for (const [t, W] of m) { const v = [...W.values()]; out[k][t] = +(((sum(v, x => x) + 4 * 2.4) / (v.length + 4) / 2.4) ** pw).toFixed(3); }
  const one = (h, p) => {
    let pw = 0, pc = 0, A = sum(h, x => x.a), Y = sum(h, x => x.y), Z = sum(h, x => x.td), N = sum(h, x => x.i); p.forEach((v, j) => { const q = 0.5 ** j; pw += q * v.length; pc += q * sum(v, x => x.a); A += q / 2 * sum(v, x => x.a); Y += q / 2 * sum(v, x => x.y); Z += q / 2 * sum(v, x => x.td); N += q / 2 * sum(v, x => x.i); });
    const pr = (pc + 4 * ATT * QB_SH) / (pw + 4), ws = h.map((_, i) => 0.85 ** (h.length - 1 - i)), starts = h.length + sum(p, v => v.length);
    return { o: +((h.reduce((s, x, i) => s + ws[i] * x.a, 0) + 8 * pr) / (sum(ws, x => x) + 8)).toFixed(2), y: +((Y + 100 * (YPA - (starts < 6 ? 0.2 : 0))) / (A + 100)).toFixed(3), r: +((Z + 300 * TD_A) / (A + 300)).toFixed(5), i: +((N + 1600 * INT_A) / (A + 1600)).toFixed(5) };
  };
  for (const gs of new Set([S, ...O].flatMap(s => [...s.P.keys()]))) { const id = ids.get(gs)?.[0]; if (id) out.P[id] = one(S.P.get(gs) || [], O.map(o => o.P.get(gs) || [])); }
  out.P.q0 = one([], []); return out;
}
