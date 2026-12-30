// 🏈 NFL receiving yards inputs (Dec 30 2026), from nflverse's weekly stats; built once a day with the rushing numbers (feed `rush.rec`) and read by
// playerMarkets (`nflRecv`), which averages this version 50/50 with the older projection. No betting lines. Test and record: docs/report-and-record.md.
//   P = players by ESPN id { t: team, g: RB / WR / TE, n: targets a game, y: yards a target } · D = 'TEAM|WR' → how the defense does against that position (1 = average)
const n = v => v === '' || v === 'NA' || v == null || !Number.isFinite(+v) ? 0 : +v, sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
const ABBR = { LA: 'LAR', WAS: 'WSH', OAK: 'LV', SD: 'LAC', STL: 'LAR' }, ab = t => ABBR[t] || t, POS = { RB: 'RB', FB: 'RB', HB: 'RB', WR: 'WR', TE: 'TE' };
export const RECV_COLS = ['player_id', 'position', 'week', 'season_type', 'team', 'opponent_team', 'targets', 'receiving_yards', 'receiving_air_yards'];
export const YPT = { RB: 5.79, WR: 7.93, TE: 7.30 }, DEPTH = { RB: 0, WR: 10.8, TE: 7.5 }, TEAM_T = 32;   // league yards a target and target depth by position, 2023–25
function season(rows) {
  const P = new Map(), TT = new Map(), D = new Map(), W = new Map();
  for (const r of rows || []) {
    if (r.season_type !== 'REG') continue; const w = +r.week, t = ab(r.team), o = ab(r.opponent_team), g = n(r.targets), y = n(r.receiving_yards), k = t + '|' + w, q = POS[r.position];
    TT.set(k, (TT.get(k) || 0) + g); (W.get(t) || W.set(t, new Set()).get(t)).add(w); if (!q) continue;
    const dk = o + '|' + q, d = D.get(dk) || D.set(dk, [0, 0]).get(dk); d[0] += g; d[1] += y;
    (P.get(r.player_id) || P.set(r.player_id, { q, g: [] }).get(r.player_id)).g.push({ w, t, g, y, a: n(r.receiving_air_yards) });
  }
  for (const p of P.values()) { p.g.sort((a, b) => a.w - b.w); for (const x of p.g) x.s = x.g / Math.max(1, TT.get(x.t + '|' + x.w)); }
  return { P, TT, D, W };
}
export function recvBuild(now, last, ids) {
  const S = season(now), O = season(last), out = { P: {}, D: {} }; if (!S.P.size) return null;
  for (const [k, [g, y]] of S.D) { const l = YPT[k.split('|')[1]]; out.D[k] = +((y + 1000 * l) / (g + 1000) / l).toFixed(3); }
  for (const [gs, p] of S.P) {
    const id = ids.get(gs)?.[0]; if (!id) continue; const h = p.g, l = O.P.get(gs)?.g || [], t = h[h.length - 1].t, ws = h.map((_, i) => 0.85 ** (h.length - 1 - i)), W = sum(ws, x => x);
    const own = h.reduce((s, x, i) => s + ws[i] * x.s, 0) / W, sh = (W * own + (l.length ? sum(l, x => x.s) / l.length : own)) / (W + 1);
    const wk = [...S.W.get(t)], tm = (sum(wk, w => S.TT.get(t + '|' + w) || 0) + 6 * TEAM_T) / (wk.length + 6), T = sum(h, x => x.g) + 0.5 * sum(l, x => x.g);
    const depth = (sum(h, x => x.a) + 0.5 * sum(l, x => x.a) + 30 * DEPTH[p.q]) / (T + 30), base = YPT[p.q] + (T ? 0.1 * (depth - DEPTH[p.q]) : 0);
    if (sh * tm < 0.5) continue;
    out.P[id] = { t, g: p.q, n: +(sh * tm).toFixed(2), y: +((sum(h, x => x.y) + 0.5 * sum(l, x => x.y) + 80 * base) / (T + 80)).toFixed(2) };
  }
  return out;
}
