// Matcher on today's real NCAAB slate: fixed branch vs live
import fs from 'fs';
const load = f => { const html = fs.readFileSync(f, 'utf8'), g = re => html.match(re)[0];
  return new Function([g(/const normName = [^\n]+/), g(/const TEAM_ALIAS = [\s\S]*?\]\];/), g(/function teamWords[^\n]+/), g(/function teamSim\(a, b\) \{[\s\S]*?\n\}/), g(/function glMatch\(ev, list\) \{[\s\S]*?\n\}/)].join('\n') + '\nreturn { glMatch };')(); };
const j = async u => (await fetch(u)).json(), day = d => d.toISOString().slice(0, 10).replace(/-/g, '');
const B = 'https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball';
const evs = []; for (const d of [new Date(), new Date(Date.now() + 864e5)]) for (const e of (await j(`${B}/scoreboard?limit=400&groups=50&dates=${day(d)}`)).events) { const c = e.competitions[0], h = c.competitors.find(x => x.homeAway === 'home'), a = c.competitors.find(x => x.homeAway === 'away'); if (e.status.type.state === 'pre') evs.push({ sport: 'CBB', start: c.date, homeName: h.team.displayName, awayName: a.team.displayName }); }
const list = await j('https://modelcitizenapp.netlify.app/api/odds/basketball_ncaab/events');
const used = new Set(), loc = n => n.toLowerCase().replace(/[^a-z ]/g, '').split(' ');
for (const [lab, f] of [['LIVE', 'live/index.html'], ['FIXED', 'fix/index.html']]) { const { glMatch } = load(f); let m = 0; const pairs = [];
  for (const ev of evs) { const r = glMatch(ev, list); if (r) { m++; const H = r.swap ? r.oe.away_team : r.oe.home_team, A = r.swap ? r.oe.home_team : r.oe.away_team; pairs.push(`${ev.awayName} @ ${ev.homeName}  =  ${A} @ ${H}`); } }
  const unmatchedOdds = list.filter(o => !evs.some(ev => { const r = load(f).glMatch(ev, [o]); return r; }));
  console.log(`${lab}: ESPN upcoming ${evs.length} | sportsbook games ${list.length} | matched ${m} | sportsbook games left unmatched ${unmatchedOdds.length}`);
  if (lab === 'FIXED') { for (const p of pairs) if (!loc(p.split('  =  ')[0]).some(w => w.length > 3 && loc(p.split('  =  ')[1]).includes(w))) console.log('  CHECK', p); for (const o of unmatchedOdds) console.log('  NO ESPN MATCH', o.away_team, '@', o.home_team, o.commence_time); }
}
