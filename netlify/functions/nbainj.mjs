import { requirePro } from './_access.mjs';
// GET /api/nbainj → the latest NBA official injury report, parsed (see _nbainj.mjs). Kept in Blobs; refreshed when
// it is 5+ minutes old (reports come out every 15 min), so every visitor shares one read. Free, no key, no Odds API.
import { store, getJSON, json } from './_shared.mjs';
import { latestReport } from './_nbainj.mjs';
// One small league-wide response shared by all Simulator users. Keep the
// report route independent so a lineup outage cannot delay injury updates.
const pending = new Map();
async function lineupFeed(st, day) {
  const k='nba/lineups/'+day;
  const now=Date.now();
  const cached=await getJSON(st,k,null);
  if (cached && now-cached.checked<5*60e3) return cached;
  try {
    const response=await fetch('https://stats.nba.com/js/data/leaders/00_daily_lineups_'+day+'.json',{
      // stats.nba.com stalls or refuses requests that don't look like they come from nba.com's own pages
      signal:AbortSignal.timeout(6000),headers:{accept:'application/json, text/plain, */*','accept-language':'en-US,en;q=0.9',
        referer:'https://www.nba.com/',origin:'https://www.nba.com',
        'user-agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'}
    });
    if (!response.ok) throw Error('HTTP '+response.status);
    const body=await response.json();
    if (!Array.isArray(body.games)) throw Error('Bad lineup response');
    const teams=[];
    for (const game of body.games) {
      for (const [team,opponent] of [[game.awayTeam,game.homeTeam],[game.homeTeam,game.awayTeam]]) {
        if (!team?.teamAbbreviation || !opponent?.teamAbbreviation || !Array.isArray(team.players)) continue;
        const players=team.players.filter(p=>p.playerName && /^(PG|SG|SF|PF|C)$/.test(p.position));
        if (players.length!==5 || new Set(players.map(p=>p.personId)).size!==5) continue;
        teams.push({team:team.teamAbbreviation,opp:opponent.teamAbbreviation,
          confirmed:players.every(p=>p.lineupStatus==='Confirmed'),
          players:players.map(p=>({name:p.playerName,pos:p.position}))});
      }
    }
    const result={day,checked:now,teams};
    await st.setJSON(k,result);
    return result;
  } catch (e) {
    // why = timeout / HTTP code / bad JSON, so /api/nbainj?lineups=<day> on the live site shows whether NBA.com blocks Netlify
    const failed={day,checked:now,teams:[],unavailable:true,why:String(e?.name==='TimeoutError'?'timeout':e?.message||e).slice(0,80)};
    await st.setJSON(k,failed).catch(()=>{});
    return failed;
  }
}
async function dailyLineups(day) {
  const today=new Date().toLocaleDateString('en-CA',{timeZone:'America/New_York'});
  const allowed=[-1,0,1].map(offset=>new Date(Date.parse(today+'T12:00:00Z')+offset*864e5).toISOString().slice(0,10).replaceAll('-',''));
  if (!allowed.includes(day)) return json({error:'Invalid slate date'},400);
  if (!pending.has(day)) pending.set(day,Promise.resolve(store()).then(st=>lineupFeed(st,day)).finally(()=>pending.delete(day)));
  return json(await pending.get(day),200,{'cache-control':'private, max-age=60'});
}

export default async (req) => {
  { const g = await requirePro(req); if (g) return g; }   // PRO only when PAYWALL_ON=1 (else no-op)
  const day = new URL(req.url).searchParams.get('lineups');
  if (day!==null) return dailyLineups(day);
  const st = await store(); let d = await getJSON(st, 'nba/injrep', null);
  if (!d || Date.now() - Date.parse(d.checked || 0) > 5 * 60e3) {
    try {
      const r = await Promise.race([latestReport(), new Promise(res => setTimeout(() => res(undefined), 9000))]);
      if (r && (!d || r.t >= (d.t || 0))) d = { ...r, checked: new Date().toISOString() };
      else if (d) d = { ...d, checked: new Date().toISOString() };
      if (d) await st.setJSON('nba/injrep', d);
    } catch (e) { d = d ? { ...d, err: String(e?.message || e).slice(0, 200) } : { rows: [], err: String(e?.message || e).slice(0, 200) }; }
  }
  return json(d || { rows: [] }, 200, { 'cache-control': 'public, max-age=120', 'netlify-cdn-cache-control': 'public, s-maxage=120' });
};
export const config = { path: '/api/nbainj' };

