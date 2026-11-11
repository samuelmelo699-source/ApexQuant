// Builds data/cbb-prior-<season>.json: last season's opponent-adjusted college basketball ratings (points per game
// above/below an average Division I team, offence and defence), used as the starting point for this season.
// Last season never changes, so this runs once a year (each November): node tools/build-cbb-prior.mjs 2026
// It downloads every day of that season from ESPN (~160 requests), so it's done here instead of in each browser.
import fs from 'fs';
const season = +(process.argv[2] || new Date().getFullYear());          // ESPN season label: 2026 = the 2025-26 season
const B = 'https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball';
const ymd = d => d.toISOString().slice(0, 10).replace(/-/g, '');
const j = async u => { for (let k = 0; k < 4; k++) { try { const r = await fetch(u); if (r.ok) return r.json(); } catch {} await new Promise(r => setTimeout(r, 800)); } throw new Error('ESPN failed: ' + u); };
const st = await j(`https://site.api.espn.com/apis/v2/sports/basketball/mens-college-basketball/standings?season=${season}`);
const d1 = new Map(); (function walk(n) { for (const e of n.standings?.entries || []) d1.set(String(e.team.id), { name: e.team.displayName, abbr: e.team.abbreviation }); (n.children || []).forEach(walk); })(st);
const games = new Map(), days = [];
for (let d = new Date(Date.UTC(season - 1, 10, 1)); d < new Date(Date.UTC(season, 3, 12)); d = new Date(d.getTime() + 864e5)) days.push(d);
await Promise.all(Array.from({ length: 6 }, async () => { while (days.length) { const d = days.shift(); const b = await j(`${B}/scoreboard?groups=50&limit=400&dates=${ymd(d)}`);
  for (const ev of b.events || []) { const c = ev.competitions[0]; if (!ev.status?.type?.completed || ev.season?.type === 1) continue;
    const h = c.competitors.find(x => x.homeAway === 'home'), a = c.competitors.find(x => x.homeAway === 'away');
    games.set(ev.id, { h: String(h.team.id), a: String(a.team.id), hs: +h.score, as: +a.score, neutral: Boolean(c.neutralSite) }); } } }));
// the same opponent-adjusted model the app uses (ridge, home edge, blowouts capped at 30 without changing the total)
const HFA = 3, CAP = 30, LAM = 1, pool = id => d1.has(id) ? id : 'NON-D1';
const G = [...games.values()].map(g => { let { hs, as } = g, m = hs - as; if (Math.abs(m) > CAP) { const T = hs + as, mm = Math.sign(m) * CAP; hs = (T + mm) / 2; as = (T - mm) / 2; }
  return { h: pool(g.h), a: pool(g.a), hs, as, hh: g.neutral ? 0 : HFA / 2 }; });
const mu = [...games.values()].reduce((x, g) => x + g.hs + g.as, 0) / (2 * games.size);
const ids = [...new Set(G.flatMap(g => [g.h, g.a]))], O = {}, D = {}, N = {};
for (const i of ids) { O[i] = 0; D[i] = 0; N[i] = 0; } for (const g of G) { N[g.h]++; N[g.a]++; }
for (let it = 0; it < 150; it++) { const so = {}, sd = {}; for (const i of ids) { so[i] = 0; sd[i] = 0; }
  for (const g of G) { so[g.h] += g.hs - mu - g.hh + D[g.a]; so[g.a] += g.as - mu + g.hh + D[g.h]; sd[g.a] += mu + O[g.h] + g.hh - g.hs; sd[g.h] += mu + O[g.a] - g.hh - g.as; }
  for (const i of ids) { O[i] = 0.5 * O[i] + 0.5 * so[i] / (N[i] + LAM); D[i] = 0.5 * D[i] + 0.5 * sd[i] / (N[i] + LAM); } }
const r1 = x => Math.round(x * 10) / 10;
const teams = Object.fromEntries(ids.map(i => [i, i === 'NON-D1' ? { o: r1(O[i]), d: r1(D[i]), n: N[i] } : { o: r1(O[i]), d: r1(D[i]), n: N[i], name: d1.get(i)?.name, abbr: d1.get(i)?.abbr }]));
const out = { sport: 'CBB', season, built: new Date().toISOString().slice(0, 10), games: games.size, lg: r1(mu), note: 'o = points scored above an average D-I team per game, d = points prevented (positive = good defence), opponent- and home-adjusted', teams };
fs.mkdirSync('data', { recursive: true }); fs.writeFileSync(`data/cbb-prior-${season}.json`, JSON.stringify(out));
const top = Object.entries(teams).filter(([i]) => i !== 'NON-D1').sort((a, b) => (b[1].o + b[1].d) - (a[1].o + a[1].d));
console.log(`built data/cbb-prior-${season}.json: ${games.size} games, ${ids.length} teams, lg ${mu.toFixed(1)}; top: ${top.slice(0, 5).map(([, t]) => `${t.abbr} ${(t.o + t.d).toFixed(1)}`).join(', ')}`);
console.log('PRIORJSON ' + JSON.stringify(out));
