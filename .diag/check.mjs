// One-off: test a better college-basketball prior on real data and compare model spreads/totals with Vegas.
const j = async u => { for (let k = 0; k < 3; k++) { try { const r = await fetch(u); if (r.ok) return r.json(); } catch {} } throw new Error('fail ' + u); };
const B = 'https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball';
const ymd = d => d.toISOString().slice(0, 10).replace(/-/g, '');
const games = async (from, to) => {
  const out = new Map(), jobs = []; for (let d = new Date(from); d < to; d = new Date(d.getTime() + 864e5)) jobs.push(`${B}/scoreboard?groups=50&limit=400&dates=${ymd(d)}`);
  const t0 = Date.now(); let bytes = 0; const req = jobs.length;
  await Promise.all(Array.from({ length: 6 }, async () => { while (jobs.length) { const u = jobs.shift(); let d; try { const r = await fetch(u); const txt = await r.text(); bytes += txt.length; d = JSON.parse(txt); } catch { continue; }
    for (const ev of d.events || []) { const c = ev.competitions[0]; if (!ev.status?.type?.completed || ev.season?.type === 1) continue; const h = c.competitors.find(x => x.homeAway === 'home'), a = c.competitors.find(x => x.homeAway === 'away');
      out.set(ev.id, { h: h.team.id, a: a.team.id, hs: +h.score, as: +a.score, neutral: c.neutralSite }); } } }));
  return { g: [...out.values()], ms: Date.now() - t0, mb: (bytes / 1e6).toFixed(1), req };
};
const d1 = async season => { const d = await j(`https://site.api.espn.com/apis/v2/sports/basketball/mens-college-basketball/standings?season=${season}`); const s = new Set(); const w = n => { for (const e of n.standings?.entries || []) s.add(e.team.id); (n.children || []).forEach(w); }; w(d); return s; };
function solve(G, D1, prior, lam, hfa, cap, keepTotals) {
  const pool = id => D1.has(id) ? id : 'NON-D1';
  const X = G.map(g => { let { hs, as } = g; const m = hs - as;
    if (Math.abs(m) > cap) { if (keepTotals) { const T = hs + as, mm = Math.sign(m) * cap; hs = (T + mm) / 2; as = (T - mm) / 2; } else if (m > 0) hs = as + cap; else as = hs + cap; }
    return { h: pool(g.h), a: pool(g.a), hs, as, hh: g.neutral ? 0 : hfa / 2 }; });
  const mu = G.reduce((x, g) => x + g.hs + g.as, 0) / (2 * G.length);
  const ids = [...new Set([...X.flatMap(g => [g.h, g.a]), ...(prior ? Object.keys(prior) : [])])];
  const O = {}, D = {}, N = {}, O0 = {}, D0 = {}; for (const i of ids) { O0[i] = prior?.[i]?.o ?? 0; D0[i] = prior?.[i]?.d ?? 0; O[i] = O0[i]; D[i] = D0[i]; N[i] = 0; }
  for (const g of X) { N[g.h]++; N[g.a]++; }
  for (let it = 0; it < 120; it++) { const so = {}, sd = {}; for (const i of ids) { so[i] = lam * O0[i]; sd[i] = lam * D0[i]; }
    for (const g of X) { so[g.h] += g.hs - mu - g.hh + D[g.a]; so[g.a] += g.as - mu + g.hh + D[g.h]; sd[g.a] += mu + O[g.h] + g.hh - g.hs; sd[g.h] += mu + O[g.a] - g.hh - g.as; }
    for (const i of ids) { O[i] = 0.5 * O[i] + 0.5 * so[i] / (N[i] + lam); D[i] = 0.5 * D[i] + 0.5 * sd[i] / (N[i] + lam); } }
  return { O, D, mu };
}
const prev = await games(new Date(Date.UTC(2025, 10, 1)), new Date(Date.UTC(2026, 3, 10)));
console.log('PREV games', prev.g.length, 'requests', prev.req, 'time', prev.ms + 'ms', 'MB', prev.mb);
const D1prev = await d1(2026), D1cur = await d1(2027);
const P = solve(prev.g, D1prev, null, 1, 3, 30, true);
const top = Object.entries(P.O).filter(([i]) => i !== 'NON-D1').map(([i, o]) => [i, o + P.D[i]]).sort((a, b) => b[1] - a[1]);
console.log('PREV top5 net', top.slice(0, 5).map(x => x[0] + ':' + x[1].toFixed(1)).join(' '), '| bottom', top.slice(-3).map(x => x[0] + ':' + x[1].toFixed(1)).join(' '), '| NON-D1', (P.O['NON-D1'] + P.D['NON-D1']).toFixed(1));
console.log('ESPN odds sample', JSON.stringify((await j(`${B}/scoreboard?groups=50&limit=400&dates=${ymd(new Date())}`)).events.find(e => e.competitions[0].odds?.[0]?.overUnder)?.competitions[0].odds[0]).slice(0, 600));
const cur = await games(new Date(Date.UTC(2026, 10, 1)), new Date(Date.UTC(2026, 10, 12)));
console.log('CUR games', cur.g.length);
const today = (await j(`${B}/scoreboard?groups=50&limit=400&dates=${ymd(new Date())}`)).events.filter(e => e.competitions[0].odds?.[0]?.overUnder);
const evalWith = (label, R) => {
  let sAbs = 0, tSum = 0, tAbs = 0, n = 0, flips = 0;
  for (const e of today) { const c = e.competitions[0], o = c.odds[0], h = c.competitors.find(x => x.homeAway === 'home').team.id, a = c.competitors.find(x => x.homeAway === 'away').team.id;
    const sp = typeof o.spread === 'number' ? (o.homeTeamOdds?.favorite ? -Math.abs(o.spread) : o.awayTeamOdds?.favorite ? Math.abs(o.spread) : o.spread) : null; if (sp === null) continue;
    const g = id => ({ o: R.O[id] ?? R.O['NON-D1'] ?? 0, d: R.D[id] ?? R.D['NON-D1'] ?? 0 }), H = g(h), A = g(a);
    const ptsH = R.mu + H.o + A.d + (c.neutralSite ? 0 : 1.5), ptsA = R.mu + A.o + H.d - (c.neutralSite ? 0 : 1.5);
    const mSp = -(ptsH - ptsA), mT = ptsH + ptsA; if (n < 6 && label.startsWith('NOW')) console.log('DBG', e.shortName, 'vegas', sp, o.details, 'model', mSp.toFixed(1), 'H', h, H.o.toFixed(1), H.d.toFixed(1), 'A', a, A.o.toFixed(1), A.d.toFixed(1), 'mu', R.mu.toFixed(1)); sAbs += Math.abs(mSp - sp); tSum += mT - o.overUnder; tAbs += Math.abs(mT - o.overUnder); n++; if (Math.abs(sp) >= 4 && Math.sign(mSp) !== Math.sign(sp)) flips++; }
  console.log(label.padEnd(44), 'games', n, '| spread MAE', (sAbs / n).toFixed(2), '| total bias', (tSum / n).toFixed(2), 'MAE', (tAbs / n).toFixed(2), '| flips', flips);
};
// current app method: half of last season's raw standings per-game edge, margins capped by lowering the winner
const st = await j('https://site.api.espn.com/apis/v2/sports/basketball/mens-college-basketball/standings?season=2026');
const raw = {}; let lg = 0, cnt = 0; const w = n => { for (const e of n.standings?.entries || []) { const s = {}; for (const x of e.stats) if (!(x.name in s) && !String(x.type || '').includes('_')) s[x.name] = +x.value; raw[e.team.id] = s; lg += s.avgPointsFor; cnt++; } (n.children || []).forEach(w); }; w(st); lg /= cnt;
const oldPrior = Object.fromEntries(Object.entries(raw).map(([i, s]) => [i, { o: 0.5 * (s.avgPointsFor - lg), d: 0.5 * (lg - s.avgPointsAgainst) }]));
evalWith('NOW (half raw prior, capped totals)', solve(cur.g, D1cur, oldPrior, 5, 3, 30, false));
for (const r of [0.6, 0.7, 0.8]) for (const lam of [5, 8]) {
  const pr = Object.fromEntries(Object.keys(P.O).map(i => [i, { o: r * P.O[i], d: r * P.D[i] }]));
  evalWith(`NEW adj prior x${r}, lam ${lam}, totals kept`, solve(cur.g, D1cur, pr, lam, 3, 30, true));
}
