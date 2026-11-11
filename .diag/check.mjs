// One-off: run the app's own game matcher (from index.html) on today's real college basketball slate.
import fs from 'fs';
const html = fs.readFileSync('index.html', 'utf8');
const grab = re => { const m = html.match(re); if (!m) throw new Error('missing ' + re); return m[0]; };
const src = [grab(/const normName = [^\n]+/), grab(/const TEAM_ALIAS = [\s\S]*?\];/), grab(/function teamWords[^\n]+/), grab(/function teamSim\(a, b\) \{[\s\S]*?\n\}/), grab(/function glMatch\(ev, list\) \{[\s\S]*?\n\}/)].join('\n');
const { glMatch, teamSim } = new Function(src + '\nreturn { glMatch, teamSim };')();
const j = async u => { const r = await fetch(u); if (!r.ok) throw new Error(r.status + ' ' + u); return r.json(); };
const day = d => d.toISOString().slice(0, 10).replace(/-/g, '');
const B = 'https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball';
const evs = [];
for (const d of [new Date(), new Date(Date.now() + 864e5)]) for (const e of (await j(`${B}/scoreboard?limit=400&groups=50&dates=${day(d)}`)).events) {
  const c = e.competitions[0], h = c.competitors.find(x => x.homeAway === 'home'), a = c.competitors.find(x => x.homeAway === 'away');
  evs.push({ id: e.id, start: c.date || e.date, homeName: h.team.displayName, awayName: a.team.displayName, hasEspnOdds: Boolean(c.odds?.[0]?.details) });
}
const list = await j('https://modelcitizenapp.netlify.app/api/odds/basketball_ncaab/events');   // free endpoint (0 credits)
console.log('ESPN games', evs.length, '| Odds API events', list.length);
let ok = 0, none = 0, wrong = 0; const bad = [], miss = [];
for (const ev of evs) {
  const m = glMatch(ev, list);
  if (!m) { none++; const cand = list.find(o => Math.abs(new Date(o.commence_time) - new Date(ev.start)) < 12 * 3600e3 && [o.home_team, o.away_team].some(n => n.split(' ')[0] === ev.homeName.split(' ')[0] || n.split(' ')[0] === ev.awayName.split(' ')[0])); if (cand) miss.push(`${ev.awayName} @ ${ev.homeName}  ~ odds has: ${cand.away_team} @ ${cand.home_team}`); continue; }
  const H = m.swap ? m.oe.away_team : m.oe.home_team, A = m.swap ? m.oe.home_team : m.oe.away_team;
  const loc = n => n.toLowerCase().replace(/[^a-z ]/g, '').split(' ').slice(0, -1);
  const share = (x, y) => loc(x).some(w => loc(y).includes(w));
  if (share(H, ev.homeName) && share(A, ev.awayName)) ok++; else { wrong++; bad.push(`ESPN: ${ev.awayName} @ ${ev.homeName}  →  ODDS: ${A} @ ${H}`); }
}
console.log(`MATCHED ok ${ok} | WRONG ${wrong} | no match ${none}`);
for (const b of bad) console.log('WRONG ', b);
for (const b of miss.slice(0, 25)) console.log('MISSED', b);
