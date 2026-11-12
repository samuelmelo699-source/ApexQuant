// Probe: nflverse file names/columns + free NBA sources reachable from a cloud runner
const T = ms => AbortSignal.timeout(ms);
const H = { 'user-agent': 'diag' };
async function rel(tag) {
  const j = await (await fetch(`https://api.github.com/repos/nflverse/nflverse-data/releases/tags/${tag}`, { headers: H, signal: T(20000) })).json();
  return j.assets || [];
}
async function firstLine(url) {
  const r = await fetch(url, { signal: T(60000) }); const rd = r.body.getReader(); let s = '';
  while (!s.includes('\n')) { const { value, done } = await rd.read(); if (done) break; s += Buffer.from(value).toString(); }
  rd.cancel(); return s.split('\n')[0];
}
for (const tag of ['pbp', 'players']) {
  try { const as = await rel(tag); console.log(`REL ${tag}: ${as.filter(a => /2026|2025|players/.test(a.name)).map(a => `${a.name} ${(a.size / 1e6).toFixed(1)}MB ${a.updated_at.slice(0, 10)}`).join(' | ')}`);
    const a = as.find(x => x.name === (tag === 'pbp' ? 'play_by_play_2026.csv' : 'players.csv'));
    if (a) console.log(`COLS ${tag}: ${(await firstLine(a.browser_download_url)).slice(0, 4000)}`);
  } catch (e) { console.log(`REL ${tag}: ERROR ${e.message}`); }
}
try { const a = (await rel('pbp_participation')).find(x => x.name === 'pbp_participation_2025.csv'); console.log(`COLS participation: ${await firstLine(a.browser_download_url)}`); } catch (e) { console.log('part ERR', e.message); }
// NBA alternatives
const tries = {
  'pbpstats team totals': 'https://api.pbpstats.com/get-totals/nba?Season=2026-27&SeasonType=Regular%2BSeason&Type=Opponent',
  'pbpstats team totals 2025-26': 'https://api.pbpstats.com/get-totals/nba?Season=2025-26&SeasonType=Regular%2BSeason&Type=Opponent',
  'nba cdn schedule': 'https://cdn.nba.com/static/json/staticData/scheduleLeagueV2.json',
  'stats.nba.com (again)': 'https://stats.nba.com/stats/synergyplaytypes?LeagueID=00&PerMode=PerGame&PlayType=PRBallHandler&PlayerOrTeam=T&SeasonType=Regular%20Season&SeasonYear=2026-27&TypeGrouping=defensive',
};
for (const [k, u] of Object.entries(tries)) {
  const t0 = Date.now();
  try { const r = await fetch(u, { headers: { referer: 'https://www.nba.com/', origin: 'https://www.nba.com', 'x-nba-stats-origin': 'stats', 'x-nba-stats-token': 'true' }, signal: T(30000) }); const tx = await r.text();
    console.log(`NBA ${k}: HTTP ${r.status} ${Date.now() - t0}ms ${tx.length}B · ${tx.slice(0, 700).replace(/\s+/g, ' ')}`);
  } catch (e) { console.log(`NBA ${k}: FAILED ${Date.now() - t0}ms ${e.message}`); }
}
