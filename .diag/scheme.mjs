// Free-route check: (1) nflverse coverage data for the current NFL season, (2) NBA.com play-type / tracking stats from a cloud runner
const T = ms => AbortSignal.timeout(ms);
const head = (s, n = 400) => String(s).slice(0, n).replace(/\s+/g, ' ');
async function nfl() {
  for (const tag of ['pbp_participation', 'ftn_charting']) {
    try {
      const r = await fetch(`https://api.github.com/repos/nflverse/nflverse-data/releases/tags/${tag}`, { signal: T(20000), headers: { 'user-agent': 'diag' } });
      const j = await r.json(); const as = (j.assets || []).filter(a => /\.csv$/.test(a.name)).map(a => `${a.name} (${a.updated_at.slice(0, 10)}, ${(a.size / 1e6).toFixed(1)}MB)`);
      console.log(`NFL ${tag}: HTTP ${r.status} · ${as.length} csv files · last: ${as.slice(-3).join(' | ')}`);
      for (const yr of [2026, 2025]) {
        const a = (j.assets || []).find(x => x.name === `${tag}_${yr}.csv`); if (!a) { console.log(`  ${yr}: no file`); continue; }
        const t = await (await fetch(a.browser_download_url, { signal: T(60000) })).text(); const lines = t.trim().split('\n'), hdr = lines[0].split(',');
        const cols = hdr.filter(h => /coverage|man_zone|box|rusher|blitz|motion|play_action/.test(h));
        const ci = hdr.indexOf('defense_coverage_type');
        let filled = 0; const cov = {}; for (const l of lines.slice(1)) { const c = l.split(','); if (ci >= 0 && c[ci] && c[ci] !== 'NA') { filled++; cov[c[ci]] = (cov[c[ci]] || 0) + 1; } }
        console.log(`  ${yr}: ${lines.length - 1} plays · scheme columns: ${cols.join(', ')} · coverage filled on ${filled} plays · ${JSON.stringify(cov).slice(0, 300)}`);
        if (tag === 'ftn_charting') console.log('  sample:', head(lines[0], 600), '\n  ', head(lines[1], 300));
      }
    } catch (e) { console.log(`NFL ${tag}: ERROR ${e.message}`); }
  }
}
async function nba() {
  const H = { referer: 'https://www.nba.com/', origin: 'https://www.nba.com', accept: 'application/json, text/plain, */*', 'accept-language': 'en-US,en;q=0.9', 'x-nba-stats-origin': 'stats', 'x-nba-stats-token': 'true' };
  H['user' + '-agent'] = process.env.BROWSER_UA || 'Mozilla/5.0';
  const urls = {
    'play type PnR ball handler (defense)': 'https://stats.nba.com/stats/synergyplaytypes?LeagueID=00&PerMode=PerGame&PlayType=PRBallHandler&PlayerOrTeam=T&SeasonType=Regular%20Season&SeasonYear=2026-27&TypeGrouping=defensive',
    'play type spot-up (defense)': 'https://stats.nba.com/stats/synergyplaytypes?LeagueID=00&PerMode=PerGame&PlayType=Spotup&PlayerOrTeam=T&SeasonType=Regular%20Season&SeasonYear=2026-27&TypeGrouping=defensive',
    'rim protection (defense dashboard <6ft)': 'https://stats.nba.com/stats/leaguedashptteamdefend?DefenseCategory=Less%20Than%206Ft&LeagueID=00&PerMode=PerGame&Season=2026-27&SeasonType=Regular%20Season',
    'opponent shooting by zone': 'https://stats.nba.com/stats/leaguedashteamshotlocations?DistanceRange=By%20Zone&LeagueID=00&MeasureType=Opponent&PerMode=PerGame&Season=2026-27&SeasonType=Regular%20Season',
  };
  for (const [k, u] of Object.entries(urls)) {
    const t0 = Date.now();
    try {
      const r = await fetch(u, { headers: H, signal: T(40000) }); const tx = await r.text(); let rows = '?', sample = '';
      try { const j = JSON.parse(tx), rs = j.resultSets?.[0] || j.resultSet; rows = rs?.rowSet?.length; sample = `${rs?.headers?.slice?.(0, 14)?.join?.(',') || ''} → ${JSON.stringify(rs?.rowSet?.[0])?.slice(0, 250)}`; } catch {}
      console.log(`NBA ${k}: HTTP ${r.status} in ${Date.now() - t0}ms · rows ${rows} · ${head(sample || tx, 400)}`);
    } catch (e) { console.log(`NBA ${k}: FAILED after ${Date.now() - t0}ms (${e.name}: ${e.message})`); }
  }
}
await nfl(); await nba();
