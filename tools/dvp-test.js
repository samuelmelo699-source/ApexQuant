// Does the model give defense vs position enough weight? (Shuzon, Dec 26 2026). Paste into the live site's page (Claude in Chrome or
// the console) on a signed-in computer; it only reads. Needs the season's NBA box scores on that computer (open Prop Finder → Defense vs Position once).
//   await dvpTest()   → 1) is today's adjustment too small, 2) do full-season five-position numbers miss by less
// Method: NBA props graded since Dec 7 carry `df` (defense factor used), `mu` (projection), `act` (result). Defense numbers are
// rebuilt with games BEFORE each game only. The old position factor is estimated from the last 6 games (what a fresh device had).
const DVPT_K = 700, DVPT_GRP = { PG: 'G', SG: 'G', SF: 'F', PF: 'F', C: 'C' };
function dvptPos(T, posOf, teamId, t1 = Infinity, K = DVPT_K) {
  const S = ['pts', 'reb', 'ast', 'tpm'], mk = () => ({ min: 0, pts: 0, reb: 0, ast: 0, tpm: 0 }), me = {}, lg = {}; let n = 0;
  for (const [tid, gs] of Object.entries(T)) for (const g of gs) { if (!(g.dt < t1)) continue; const own = tid === String(teamId); if (own) n++;
    for (const l of g.against) { const p = posOf(l), G = DVPT_GRP[p]; if (!G || !(l.min > 0)) continue;
      for (const k of p === G ? [p] : [p, G]) for (const o of own ? [lg[k] ||= mk(), me[k] ||= mk()] : [lg[k] ||= mk()]) { o.min += l.min; for (const s of S) o[s] += l[s] || 0; } } }
  if (n < 2) return null;
  const out = { n, five: true, f: {}, raw: {} };
  for (const p of ['G', 'F', 'C', 'PG', 'SG', 'SF', 'PF']) { const m = me[p], L = lg[p]; if (!(m?.min > 0)) continue; out.f[p] = {}; out.raw[p] = { min: m.min };
    for (const s of S) { const r = clamp((m[s] / m.min) / (L[s] / L.min || 1), 0.6, 1.6), base = DVPT_GRP[p] && p !== 'C' ? out.f[DVPT_GRP[p]][s] : 1;
      out.f[p][s] = base + (r - base) * m.min / (m.min + K); out.raw[p][s] = { per36: m[s] / m.min * 36, lg36: L[s] / L.min * 36 }; } }
  return out;
}
const dvptMean = a => a.reduce((x, y) => x + y, 0) / a.length;
// rows: { gid, t, mk: 'pts'|'reb'|'ast'|'tpm', mu, act, df, p5, opp }. P(opp, t, n) = defense profile from games before t (last n games when given)
function dvptEval(rows, P) {
  const cl = (x, a, b) => Math.min(b, Math.max(a, x)), out = { n: rows.length, slope: {}, miss: {} };
  const boot = (R, f, B = 400) => { const by = new Map(); for (const r of R) by.has(r.gid) ? by.get(r.gid).push(r) : by.set(r.gid, [r]); const G = [...by.values()]; let s = 7;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, v = []; for (let b = 0; b < B; b++) { const S = []; for (let i = 0; i < G.length; i++) S.push(...G[Math.floor(rnd() * G.length)]); v.push(f(S)); }
    v.sort((a, b) => a - b); return [v[Math.floor(B * .05)], v[Math.floor(B * .95)]].map(x => +x.toFixed(3)); };
  // 1) slope: share of the defense effect still missing. 0 = weight right, +0.5 = should be half again as big, below 0 = too big already
  const slope = k => R => { let a = 0, b = 0, w = 0, mx = 0, my = 0; for (const r of R) { w += r.mu; mx += r.mu * (r[k] - 1); my += r.act - r.mu; } mx /= w; my /= w;
    for (const r of R) { const x = r[k] - 1 - mx; a += r.mu * x * ((r.act / r.mu - 1) - my); b += r.mu * x * x; } return a / b; };
  for (const r of rows) { const N = P(r.opp, r.t), O = P(r.opp, r.t, 6), g = DVPT_GRP[r.p5]; r.full = N?.f?.[r.p5]?.[r.mk]; r.six = O?.f?.[g]?.[r.mk]; r.fullG = N?.f?.[g]?.[r.mk];
    if (!(r.full > 0) || !(r.six > 0)) continue;
    const base = r.mu / r.df, sch = r.df / r.six;                       // projection without defense · the play-style part
    r.newF = cl(r.full * sch, .8, 1.2); r.newMu = base * r.newF; r.grpMu = base * cl(r.fullG * sch, .8, 1.2); r.noMu = base; r.bigMu = base * cl(1 + (r.df - 1) * 1.5, .7, 1.3); r.gapF = r.full / r.six; }
  const ok = rows.filter(r => r.newMu > 0), T = ok.map(r => r.t).sort((a, b) => a - b), mid = T[T.length >> 1];
  for (const mk of ['all', 'pts', 'reb', 'ast', 'tpm']) { const R = ok.filter(r => mk === 'all' || r.mk === mk); if (R.length < 60) continue;
    out.slope[mk] = { n: R.length, used: +slope('df')(R).toFixed(3), used90: boot(R, slope('df')), full: +slope('gapF')(R).toFixed(3), full90: boot(R, slope('gapF')) };
    const mae = k => S => dvptMean(S.map(r => Math.abs(r.act - r[k]))), d = k => S => mae(k)(S) - mae('mu')(S);
    out.miss[mk] = { now: +mae('mu')(R).toFixed(3), noDefense: +d('noMu')(R).toFixed(4), x1_5: +d('bigMu')(R).toFixed(4), season3pos: +d('grpMu')(R).toFixed(4), season5pos: +d('newMu')(R).toFixed(4), season5pos90: boot(R, d('newMu')),
      half1: +d('newMu')(R.filter(r => r.t < mid)).toFixed(4), half2: +d('newMu')(R.filter(r => r.t >= mid)).toFixed(4) }; }
  // soft / neutral / tough by full-season factor: actual vs projected
  out.bands = Object.fromEntries([['tough', r => r.full < .95], ['neutral', r => r.full >= .95 && r.full <= 1.05], ['soft', r => r.full > 1.05]].map(([k, f]) => { const R = ok.filter(f), m = R.reduce((a, r) => a + r.mu, 0); return [k, { n: R.length, actualVsProj: m ? +(100 * (R.reduce((a, r) => a + r.act, 0) / m - 1)).toFixed(1) + '%' : null }]; }));
  return out;
}
async function dvpTest(from = '2026-12-07') {
  const J = async u => (await fetch(u)).json(), idx = await J('/api/data/predsindex'), days = Object.keys(idx).filter(d => d >= from).sort(), recs = [];
  for (let i = 0; i < days.length; i += 6) recs.push(...(await J('/api/data/preds?days=' + days.slice(i, i + 6).join(','))).filter(r => r.sport === 'NBA'));
  const ids = {}; for (const r of recs) if (r.aid && r.hid) { const [a, h] = r.game.split(' @ '); ids[a] = String(r.aid); ids[h] = String(r.hid); }
  const { T } = msData(), posOf = l => l.id == null ? '' : dvpNbaPos(l.id, NBA_POS5.includes(l.pos) ? l.pos : '', l.pos), M = { nba_pts: 'pts', nba_reb: 'reb', nba_ast: 'ast', nba_3pm: 'tpm' }, memo = new Map();
  const P = (o, t, n) => { const k = o + t + '|' + (n || ''); if (!memo.has(k)) { let X = T; if (n) X = Object.fromEntries(Object.entries(T).map(([id, g]) => [id, g.filter(x => x.dt < t).sort((a, b) => b.dt - a.dt).slice(0, n)])); memo.set(k, dvptPos(X, posOf, o, t)); } return memo.get(k); };
  const rows = []; for (const r of recs) { const mk = M[r.market]; if (r.kind !== 'ou' || !mk || !(r.df > 0) || !(r.mu > 0) || !Number.isFinite(r.act) || !(r.y === 0 || r.y === 1 || r.act === r.line)) continue;
    const [a, h] = r.game.split(' @ '), opp = ids[r.team === a ? h : a], p5 = dvpNbaPos(String(r.pid), '', ''); if (opp && p5) rows.push({ gid: String(r.eid), t: Date.parse(r.start), mk, mu: r.mu, act: r.act, df: r.df, p5, opp }); }
  return { teams: Object.keys(T).length, gamesPerTeam: Math.round(dvptMean(Object.values(T).map(x => x.length))), graded: rows.length, ...dvptEval(rows, P) };
}
