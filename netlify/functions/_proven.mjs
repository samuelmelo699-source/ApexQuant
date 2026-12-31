// Shared by public.mjs (cards, homepage) and data.mjs (Citizen Locks): who is a Proven player on a given day. See docs/report-and-record.md.
// a record's raw model %: since Dec 23 2026 `p` is the shown (lightly cut) prop % and `pr` the raw one; every rule here reads the raw %
export const rawP = r => r.kind === 'ou' && r.pr != null ? r.pr : r.p;
// 🏅 Proven = the PLAYER (owner, Dec 23 2026), from PV2_FROM on: the model's graded leans on him this season, all his props together, hit
// PV2.hit+ over PV2.g+ games and PV2.edge+ over the books' no-vig %, all from days BEFORE that day; and the shown (cut) model % on tonight's
// pick is PV2.p+. NBA + NFL. Days before PV2_FROM keep the old stat × side × line-size spots, so past cards don't change.
export const PV2_FROM = '2026-12-24', PV2 = { from: '2026-10-01', g: 6, hit: 0.6, edge: 0.05, p: 0.63 };
const PC_K = 0.75; export const PV2_RAW = 1 / (1 + Math.pow((1 - PV2.p) / PV2.p, 1 / PC_K));   // PV2.p on the raw % scale (PC_K = index.html)
// The shown % of a raw prop %, same curves as the app (index.html NFL_K / nflTail / PC_K; tests/server.mjs checks they match). NFL has its own,
// much stronger cut since Dec 25 2026, so 63% shown needs a raw % of 81–95 there. The owner set NFL's Proven bar 5 points under that
// (PV2_NFL_EASE, Dec 27 2026: receptions 77, passing / receiving yards 83, rushing yards 90); the NBA bar is 67.
export const PV2_NFL_EASE = 0.05, PV2_NFL_FROM = '2026-12-28';   // games from this day on use the NFL curve; earlier days keep the old bar so past cards and records don't change
const NFL_K = { rush_att: .36, rush_yds: .38, rec_yds: .44, pass_yds: .44, pass_att: .52, pass_td: .55, pass_cmp: .50, pass_int: .60, rec: .45, rush_rec_yds: .42 };
// receptions and completions were cut a little more on Dec 30 2026; games before Dec 31 keep the old curve, so past cards and records don't change
const NFL_K_OLD = { rec: .57, pass_cmp: .60 }; export const NFL_K2_FROM = '2026-12-31';
export function pvShown(sport, market, raw, day = NFL_K2_FROM) {
  const q = Math.min(1 - 1e-4, Math.max(1e-4, raw)), nfl = sport === 'NFL', p = 1 / (1 + Math.pow((1 - q) / q, nfl ? (day < NFL_K2_FROM && NFL_K_OLD[market]) || (NFL_K[market] ?? .55) : PC_K)), d = Math.abs(p - .5);
  return !nfl || d <= .08 ? p : .5 + Math.sign(p - .5) * (.08 + (d - .08) * (market === 'rush_att' || market === 'rush_yds' ? .30 : .40));
}
// is this pick at Proven's 63%? raw = the raw % on the pick's side, day = the game's Eastern day
export const pvBar = (sport, market, raw, day) => sport === 'NFL' && day >= PV2_NFL_FROM ? pvShown(sport, market, raw + PV2_NFL_EASE, day) >= PV2.p - 1e-9 : raw >= PV2_RAW;
export function pvpDay(recs) {   // one day's leans per player: 'NBA|id' → [picks, hits, books' % summed, picks with a books' %, games, name, team]
  const out = {}, gs = {};
  for (const r of recs) {
    if (r.kind !== 'ou' || !(r.y === 0 || r.y === 1) || r.p == null || !r.pid || !(r.sport === 'NBA' || r.sport === 'NFL')) continue;
    const o = r.p >= 0.5; if ((o ? rawP(r) : 1 - rawP(r)) < 0.52) continue;
    const k = `${r.sport}|${r.pid}`, c = out[k] ||= [0, 0, 0, 0, 0, r.player || '', r.team || '']; c[0]++; c[1] += o ? r.y : 1 - r.y; if (r.pm != null) { c[2] += o ? r.pm : 1 - r.pm; c[3]++; }
    (gs[k] ||= new Set()).add(r.eid); c[4] = gs[k].size;
  }
  for (const c of Object.values(out)) c[2] = +c[2].toFixed(4); return out;
}
export function pvpTable(days, before) {   // saved days → the proven players as of `before`
  const T = {}, out = {};
  for (const d of Object.keys(days).sort()) { if (d >= before || d < PV2.from) continue; for (const [k, c] of Object.entries(days[d].t)) { const a = T[k] ||= [0, 0, 0, 0, 0, '', '']; for (let i = 0; i < 5; i++) a[i] += c[i]; a[5] = c[5]; a[6] = c[6]; } }
  for (const [k, [n, h, b, nb, g, who, team]] of Object.entries(T)) { if (g < PV2.g || !nb) continue; const hit = h / n, books = b / nb;
    if (hit >= PV2.hit && hit - books >= PV2.edge) out['P:' + k] = { n, w: h, g, hit: +hit.toFixed(3), books: +books.toFixed(3), who, team }; }
  return out;
}
// 🔒 Citizen Locks, NBA (Shuzon, Dec 28 2026: "50+ picks is a bit too much"): a tougher bar than Proven, only for the locks. On the 137 graded NBA
// locks of Dec 23–27 it kept 32-4 and cut 79-22; on the full log its players' regular props hit 60.8% vs the books' 52.5% (699 picks).
// Every NBA night is scored with it, Dec 23–27 re-scored afterwards (Shuzon, Dec 28: "please grade it retroactively as well"; the card and images say so).
// NFL (Shuzon, Dec 28): the same 65% and 10 pts over 6+ games (nobody has 12 yet), and one lock per player a game, his highest model %. 47-12 → 19-2.
export const LOCK2 = { NBA: { g: 12, hit: 0.65, edge: 0.10 }, NFL: { g: 6, hit: 0.65, edge: 0.10 } };
export const lockOK = (sport, c) => { const b = LOCK2[sport]; return Boolean(c && b) && c.g >= b.g && c.hit >= b.hit && c.hit - c.books >= b.edge - 1e-9; };
// NBA picks from this night on also need this model % at the locked line (Shuzon, Dec 31 2026). Never applied to a started game from then on.
// Earlier NBA nights are shown back-tested with it (data.mjs `counts`): the posted picks stay saved as they were.
export const LOCK_P = { from: '2026-12-31', p: 0.65 };
export const lockP = x => x.sport !== 'NBA' || (x.p || 0) >= LOCK_P.p - 1e-9;
export function lockOne(L) {   // NFL: of each player's locks in a game, only the highest model % stays (pv 1); picked from pre-game numbers, never from results
  const best = {}, k = x => x.eid + '|' + x.pid, A = L.filter(x => x.sport === 'NFL' && x.pv === 1 && !x.retired);
  for (const x of A) { const b = best[k(x)]; if (!b || (x.p || 0) > (b.p || 0) || (x.p || 0) === (b.p || 0) && x.id < b.id) best[k(x)] = x; }
  for (const x of A) if (best[k(x)] !== x) x.pv = 0;
}
// the proven players as of day d, or null while a day before it hasn't been added up yet
export function pvpAsOf(pvp, index, d) {
  const need = Object.keys(index || {}).filter(x => x >= PV2.from && x < d); return need.length && need.every(x => pvp?.days?.[x]) ? pvpTable(pvp.days, d) : null;
}
