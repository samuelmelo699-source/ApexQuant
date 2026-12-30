// 🏈 NFL passing yards inputs (Dec 30 2026), from nflverse's weekly stats; built once a day with the rushing numbers (feed `rush.pass`) and read by
// playerMarkets (`nflPass`), which averages this version 50/50 with the older projection. No betting lines. Test and record: docs/report-and-record.md.
//   P = QBs by ESPN id { o: his own attempts a start, y: yards an attempt }, `q0` = a QB with no history · T = team attempts a game
//   A = extra attempts a game this defense faces · D = yards an attempt it allows (1 = average)
const n = v => v === '' || v === 'NA' || v == null || !Number.isFinite(+v) ? 0 : +v, sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
const ABBR = { LA: 'LAR', WAS: 'WSH', OAK: 'LV', SD: 'LAC', STL: 'LAR' }, ab = t => ABBR[t] || t;
export const PASS_COLS = ['player_id', 'position', 'week', 'season_type', 'team', 'opponent_team', 'attempts', 'passing_yards'];
export const ATT = 32.82, YPA = 7.06, QB_SH = 0.97;   // league attempts a team game and yards an attempt, 2023–25; the starter's share of them
function season(rows) {
  const P = new Map(), TA = new Map(), D = new Map(), get = (m, k) => m.get(k) || m.set(k, new Map()).get(k);
  for (const r of rows || []) {
    if (r.season_type !== 'REG') continue; const w = +r.week, a = n(r.attempts), y = n(r.passing_yards), T = get(TA, ab(r.team)), d = get(D, ab(r.opponent_team));
    T.set(w, (T.get(w) || 0) + a); const e = d.get(w) || d.set(w, [0, 0]).get(w); e[0] += a; e[1] += y;
    if (r.position === 'QB' && a >= 15) (P.get(r.player_id) || P.set(r.player_id, []).get(r.player_id)).push({ w, a, y });
  }
  for (const g of P.values()) g.sort((a, b) => a.w - b.w); return { P, TA, D };
}
export function passBuild(now, past, ids) {   // past = last season first, up to three
  const S = season(now), O = past.slice(0, 3).map(season), out = { P: {}, T: {}, A: {}, D: {} }; if (!S.TA.size) return null;
  for (const [t, W] of S.TA) { const v = [...W.values()].filter(x => x > 0); out.T[t] = +((sum(v, x => x) + 10 * ATT) / (v.length + 10)).toFixed(2); }
  for (const [t, W] of S.D) { const v = [...W.values()], a = sum(v, x => x[0]), y = sum(v, x => x[1]); out.A[t] = +((a / v.length - ATT) * v.length / (v.length + 20)).toFixed(2); out.D[t] = +((y + 500 * YPA) / (a + 500) / YPA).toFixed(3); }
  const one = (h, p) => {
    let pw = 0, pc = 0, A = sum(h, x => x.a), Y = sum(h, x => x.y); p.forEach((v, j) => { const q = 0.5 ** j; pw += q * v.length; pc += q * sum(v, x => x.a); A += q / 2 * sum(v, x => x.a); Y += q / 2 * sum(v, x => x.y); });
    const pr = (pc + 4 * ATT * QB_SH) / (pw + 4), ws = h.map((_, i) => 0.85 ** (h.length - 1 - i)), starts = h.length + sum(p, v => v.length);
    return { o: +((h.reduce((s, x, i) => s + ws[i] * x.a, 0) + 8 * pr) / (sum(ws, x => x) + 8)).toFixed(2), y: +((Y + 100 * (YPA - (starts < 6 ? 0.2 : 0))) / (A + 100)).toFixed(3) };
  };
  for (const gs of new Set([S, ...O].flatMap(s => [...s.P.keys()]))) { const id = ids.get(gs)?.[0]; if (id) out.P[id] = one(S.P.get(gs) || [], O.map(o => o.P.get(gs) || [])); }
  out.P.q0 = one([], []); return out;
}
