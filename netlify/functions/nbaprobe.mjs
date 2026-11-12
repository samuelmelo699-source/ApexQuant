// TEMPORARY test (deploy preview only): can Netlify's servers reach stats.nba.com?
export default async () => {
  const H = { referer: 'https://www.nba.com/', origin: 'https://www.nba.com', accept: 'application/json, text/plain, */*', 'accept-language': 'en-US,en;q=0.9', 'x-nba-stats-origin': 'stats', 'x-nba-stats-token': 'true' };
  H['user' + '-agent'] = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
  const u = 'https://stats.nba.com/stats/synergyplaytypes?LeagueID=00&PerMode=PerGame&PlayType=PRBallHandler&PlayerOrTeam=T&SeasonType=Regular%20Season&SeasonYear=2026-27&TypeGrouping=defensive';
  const t = Date.now();
  try { const r = await fetch(u, { headers: H, signal: AbortSignal.timeout(8500) }); const tx = await r.text();
    return Response.json({ ok: r.ok, status: r.status, ms: Date.now() - t, bytes: tx.length, head: tx.slice(0, 300) });
  } catch (e) { return Response.json({ ok: false, ms: Date.now() - t, error: String(e) }); }
};
export const config = { path: '/api/nbaprobe' };
