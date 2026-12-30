// 🏈 NFL rushing inputs (Dec 30 2026): what each QB and back should get on the ground, from nflverse's weekly stats. Built once a day with the
// scheme data (feed `rush`), read by playerMarkets (`nflRush`). No betting lines. Tests and records: docs/report-and-record.md.
//   T = carries a game by team · D = how the defense does against the run (1 = average) · P = players by ESPN id:
//   backs { t, k:'R', s: share of the team's carries, y: yards a carry, r: average share over the team's last 5 games }
//   QBs   { t, k:'Q', c: carries a game, y: yards a carry }
const n = v => v === '' || v === 'NA' || v == null || !Number.isFinite(+v) ? 0 : +v, sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
const ABBR = { LA: 'LAR', WAS: 'WSH', OAK: 'LV', SD: 'LAC', STL: 'LAR' }, ab = t => ABBR[t] || t;
export const RUSH_COLS = ['player_id', 'position', 'week', 'season_type', 'team', 'opponent_team', 'attempts', 'carries', 'rushing_yards'];
export const RB_Y = 4.3, QB_C = 3.9, QB_Y = 4.5, TEAM_C = 27;
function season(rows) {
  const P = new Map(), TC = new Map(), D = new Map(), W = new Map();
  for (const r of rows || []) {
    if (r.season_type !== 'REG') continue; const w = +r.week, t = ab(r.team), o = ab(r.opponent_team), c = n(r.carries), y = n(r.rushing_yards), k = t + '|' + w;
    TC.set(k, (TC.get(k) || 0) + c); const d = D.get(o) || D.set(o, [0, 0]).get(o); d[0] += c; d[1] += y;
    if (!/^(QB|RB|FB|HB)$/.test(r.position)) continue;
    if (!P.has(r.player_id)) P.set(r.player_id, { q: r.position === 'QB', g: [] }); P.get(r.player_id).g.push({ w, t, a: n(r.attempts), c, y });
    if (r.position !== 'QB') { if (!W.has(t)) W.set(t, new Set()); }
    if (!W.has(t)) W.set(t, new Set()); W.get(t).add(w);
  }
  for (const p of P.values()) p.g.sort((a, b) => a.w - b.w);
  return { P, TC, D, W };
}
// carries a game a new QB should start with, from his college totals (sacks count as rushes there, so they come out): fitted on 2021–24 debuts
export const collegeQB = (att, sacks, rush, yds) => { if (!(att >= 100)) return null; const c = 1.19 + 0.5 * Math.max(0, rush - sacks) / att * 30, y = 5.68 + 0.36 * (yds + 6.5 * sacks) / att * 30; return { c, y: Math.max(3, Math.min(6.5, y / Math.max(1, c))) }; };
export function rushBuild(now, past, ids, college = new Map()) {   // past = [last season, the one before, …]; ids = gsis → [espn id]
  const S = season(now), O = past.map(season), out = { wk: 0, T: {}, D: {}, P: {} };
  for (const s of S.W.values()) for (const w of s) out.wk = Math.max(out.wk, w); if (!out.wk) return null;
  for (const [t, ws] of S.W) { const g = [...ws]; out.T[t] = +((sum(g, w => S.TC.get(t + '|' + w) || 0) + 6 * TEAM_C) / (g.length + 6)).toFixed(2); const d = S.D.get(t) || [0, 0]; out.D[t] = +((d[1] + 600 * RB_Y) / (d[0] + 600) / RB_Y).toFixed(3); }
  for (const [gs, p] of S.P) {
    const id = ids.get(gs)?.[0]; if (!id) continue;
    if (p.q) {
      const h = p.g.filter(x => x.a >= 10), last = O.map(o => (o.P.get(gs)?.g || []).filter(x => x.a >= 10)).find(g => g.length >= 2) || [], starts = sum(O, o => (o.P.get(gs)?.g || []).filter(x => x.a >= 10).length);
      const col = starts < 6 ? college.get(String(id)) : null; if (!h.length && !last.length && !col) continue;
      const pc = (sum(last, x => x.c) + 2 * (col?.c ?? QB_C)) / (last.length + 2), ws = h.map((_, i) => 0.8 ** (h.length - 1 - i)), W = sum(ws, x => x), all = [...h, ...last];
      const c = (sum(h, x => x.c * ws[h.indexOf(x)]) + 4 * pc) / (W + 4), y = (sum(all, x => x.y) + 40 * (col?.y ?? QB_Y)) / (sum(all, x => x.c) + 40);
      out.P[id] = { t: p.g[p.g.length - 1].t, k: 'Q', c: +c.toFixed(2), y: +y.toFixed(2) }; continue;
    }
    const h = p.g.map(x => ({ ...x, s: x.c / Math.max(1, S.TC.get(x.t + '|' + x.w)) })), l = O[0]?.P.get(gs)?.g || [], t = h[h.length - 1].t; if (!sum(h, x => x.c)) continue;
    const ws = h.map((_, i) => 0.7 ** (h.length - 1 - i)), W = sum(ws, x => x), own = h.reduce((s, x, i) => s + ws[i] * x.s, 0) / W, ls = l.length ? sum(l, x => x.c) / l.length / TEAM_C : own;
    const lc = sum(h, x => x.c) + sum(l, x => x.c), ly = sum(h, x => x.y) + sum(l, x => x.y), rec = [...(S.W.get(t) || [])].sort((a, b) => a - b).slice(-5);
    out.P[id] = { t, k: 'R', s: +((W * own + 0.5 * ls) / (W + 0.5)).toFixed(3), y: +((ly + 200 * RB_Y) / (lc + 200)).toFixed(2), r: +(sum(h.filter(x => x.t === t && rec.includes(x.w)), x => x.s) / Math.max(1, rec.length)).toFixed(3) };
  }
  return out;
}
