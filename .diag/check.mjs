// One-off: pull this week's college basketball data from ESPN and print what the app would read from it.
const j = async u => { const r = await fetch(u); if (!r.ok) throw new Error(r.status + ' ' + u); return r.json(); };
const B = 'https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball';
const day = d => d.toISOString().slice(0, 10).replace(/-/g, '');
const now = new Date();
const today = await j(`${B}/scoreboard?limit=400&groups=50&dates=${day(now)}`);
console.log('TODAY games:', today.events.length);
for (const e of today.events.slice(0, 12)) {
  const c = e.competitions[0], o = c.odds?.[0] || {}, h = c.competitors.find(x => x.homeAway === 'home'), a = c.competitors.find(x => x.homeAway === 'away');
  console.log(JSON.stringify({ g: `${a.team.abbreviation}@${h.team.abbreviation}`, neutral: c.neutralSite, details: o.details, spread: o.spread, ou: o.overUnder, homeFav: o.homeTeamOdds?.favorite, awayFav: o.awayTeamOdds?.favorite, mlA: o.awayTeamOdds?.moneyLine ?? o.moneyline?.away?.close?.odds, mlH: o.homeTeamOdds?.moneyLine ?? o.moneyline?.home?.close?.odds, ovOdds: o.overOdds ?? o.total?.over?.close?.odds, prov: o.provider?.name }));
}
// standings (last season prior + this season)
for (const s of ['', '?season=2026']) {
  try { const d = await j(`https://site.api.espn.com/apis/v2/sports/basketball/mens-college-basketball/standings${s}`);
    const ents = []; const walk = n => { if (n.standings?.entries) ents.push(...n.standings.entries); (n.children || []).forEach(walk); }; walk(d);
    const st = ents[0]?.stats?.map(x => `${x.name}=${x.value}`).join(' ');
    console.log('STANDINGS', s || 'current', 'season', d.season?.year, 'teams', ents.length, '| first:', ents[0]?.team?.displayName, st?.slice(0, 400));
  } catch (e) { console.log('STANDINGS', s, 'ERR', e.message); }
}
// results so far this season: non-D1 opponents and score sizes
let games = 0, nonD1 = 0, big = 0, tot = 0; const teams = new Map();
for (let d = new Date(Date.UTC(2026, 10, 1)); d < now; d = new Date(d.getTime() + 864e5)) {
  const b = await j(`${B}/scoreboard?limit=400&groups=50&dates=${day(d)}`);
  for (const e of b.events) { if (!e.status?.type?.completed) continue; const c = e.competitions[0]; games++;
    const sc = c.competitors.map(x => +x.score); tot += sc[0] + sc[1]; if (Math.abs(sc[0] - sc[1]) >= 30) big++;
    for (const x of c.competitors) teams.set(x.team.id, (teams.get(x.team.id) || 0) + 1); }
}
const once = [...teams.values()].filter(n => n === 1).length;
console.log('RESULTS games', games, 'avg total', (tot / games).toFixed(1), 'margin>=30:', big, 'teams', teams.size, 'teams seen once:', once);
