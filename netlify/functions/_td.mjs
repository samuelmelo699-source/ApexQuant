// 🏈 Anytime TD inputs (Dec 30 2026): every carry and target gets a TD chance from how close to the end zone it was (this season's play by play, already
// loaded for the scheme data). Built once a day (feed `rush.td`), read by playerMarkets (`nflNewTds`), averaged 50/50 with the older chance.
// No betting lines. Test and record: docs/report-and-record.md.
//   P = players by ESPN id { t: team, m: expected TDs a game before the opponent } · D = what the defense does to that (1 = average)
import { TD_FIT as F, TD_LAST } from './_tdprior.mjs';
const n = v => v === '' || v === 'NA' || v == null || !Number.isFinite(+v) ? 0 : +v, sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
const ABBR = { LA: 'LAR', WAS: 'WSH', OAK: 'LV', SD: 'LAC', STL: 'LAR' }, ab = t => ABBR[t] || t, POS = { QB: 'QB', RB: 'RB', FB: 'RB', HB: 'RB', WR: 'WR', TE: 'TE' };
const BINS = [1, 2, 3, 5, 7, 10, 15, 20, 30, 50, 100], near = y => BINS.find(b => b >= y) ?? 100;
export const TD_SNAP_COLS = ['pfr_player_id', 'team', 'week', 'game_type', 'position', 'offense_snaps', 'offense_pct'];
export function tdBuild(plays, snaps, gsisOf, ids, season) {   // gsisOf = pfr id → gsis id
  const G = new Map(), T = new Map(), D = new Map(), at = (m, k, z) => m.get(k) || m.set(k, z()).get(k);
  for (const p of plays) {
    if (p.season_type !== 'REG' || p.yardline_100 === '' || p.yardline_100 === 'NA') continue; const w = +p.week, y = n(p.yardline_100), add = (id, k, e, td) => {
      const x = F.rate[`${k}|${near(y)}|${e}`] ?? 0, g = at(G, id + '|' + w, () => [0, 0]); g[0] += x; g[1] += td; const t = at(T, ab(p.posteam), () => new Map()); t.set(w, (t.get(w) || 0) + x);
      const d = at(at(D, ab(p.defteam), () => new Map()), w, () => [0, 0]); d[0] += x; d[1] += td; };
    const real = v => v && v !== 'NA';
    if (p.play_type === 'run' && p.qb_kneel !== '1' && real(p.rusher_player_id) || p.qb_scramble === '1' && real(p.rusher_player_id)) add(p.rusher_player_id, p.qb_scramble === '1' ? 's' : 'r', 0, p.rush_touchdown === '1' ? 1 : 0);
    else if (p.pass_attempt === '1' && p.sack !== '1' && real(p.receiver_player_id)) add(p.receiver_player_id, 'p', p.air_yards !== 'NA' && p.air_yards !== '' && +p.air_yards >= y ? 1 : 0, p.pass_touchdown === '1' ? 1 : 0);
  }
  if (!G.size) return null;
  const H = new Map(); for (const r of snaps || []) { const q = POS[r.position], g = gsisOf.get(r.pfr_player_id); if (r.game_type !== 'REG' || !q || !g || !(+r.offense_snaps >= 1)) continue; const w = +r.week, t = ab(r.team), x = G.get(g + '|' + w) || [0, 0];
    at(H, g, () => ({ q, g: [] })).g.push({ w, t, x: x[0], td: x[1], s: x[0] / (T.get(t)?.get(w) || 2.4), sn: +r.offense_pct || 0 }); }
  const out = { P: {}, D: {} }, last = season === F.season + 1 ? TD_LAST : {}, b = F.b;
  for (const [t, W] of D) { const v = [...W.values()], f = (0.6 * sum(v, x => x[0]) + 0.4 * sum(v, x => x[1]) + 6 * F.lg) / (v.length + 6) / F.lg; out.D[t] = +(f ** b[3]).toFixed(3); }
  for (const [g, p] of H) {
    const id = ids.get(g)?.[0]; if (!id) continue; const h = p.g.sort((a, c) => a.w - c.w), t = h[h.length - 1].t, ws = h.map((_, i) => F.d ** (h.length - 1 - i)), W = sum(ws, x => x), l = last[g], avg = F.pos[p.q] * 0.6;
    const ls = l ? (l[1] + 4 * avg) / (l[0] + 4) : avg, sh = (h.reduce((s, x, i) => s + ws[i] * x.s, 0) + F.k * ls) / (W + F.k), tv = [...(T.get(t)?.values() || [])], tx = (sum(tv, x => x) + 5 * F.lg) / (tv.length + 5);
    if (sh * tx < 0.03) continue;
    const X = sum(h, x => x.x) + 0.5 * (l?.[2] || 0), Y = sum(h, x => x.td) + 0.5 * (l?.[3] || 0), fin = (Y + F.ks) / (X + F.ks), sn = (h.reduce((s, x, i) => s + ws[i] * x.sn, 0) + F.k * 0.4) / (W + F.k);
    out.P[id] = { t, m: +Math.exp(b[0] + b[1] * Math.log(sh * tx) + b[2] * Math.log(tx / F.lg) + b[4] * Math.log(fin) + b[5] * Math.log(sn + 0.05) + (p.q === 'QB' ? b[6] : p.q === 'WR' ? b[7] : p.q === 'TE' ? b[8] : 0)).toFixed(4) };
  }
  return out;
}
