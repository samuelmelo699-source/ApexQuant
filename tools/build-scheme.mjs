// Builds the NFL coverage file the app ships with: data/nfl-cover-<season>.json (man/zone, coverage shells, pressure,
// and players' yards vs man / vs zone) from nflverse. Run once a year after the season's participation data is published
// (usually February), e.g. `node tools/build-scheme.mjs 2026`, then commit the JSON and deploy.
// Also: `node tools/build-scheme.mjs <season> --all <outDir>` dumps the daily NBA / NFL data too (for testing).
import fs from 'node:fs';
import { buildNflCover, buildNflSeason, buildNba } from '../netlify/functions/_scheme.mjs';
const season = +(process.argv[2] || new Date().getFullYear() - 1), all = process.argv.includes('--all'), out = process.argv[process.argv.indexOf('--all') + 1] || 'out';
const time = async (k, f) => { const t = Date.now(); const v = await f(); console.log(`${k}: ${Date.now() - t} ms · heap ${(process.memoryUsage().rss / 1e6).toFixed(0)} MB · ${v ? (JSON.stringify(v).length / 1024).toFixed(0) + ' KB' : 'no data'}`); return v; };
const cov = await time(`NFL coverage ${season}`, () => buildNflCover(season));
if (cov) { fs.mkdirSync('data', { recursive: true }); fs.writeFileSync(`data/nfl-cover-${season}.json`, JSON.stringify(cov)); console.log(`wrote data/nfl-cover-${season}.json: ${Object.keys(cov.teams).length} teams, ${Object.keys(cov.players).length} players`); }
if (all) {
  fs.mkdirSync(out, { recursive: true });
  const nfl = await time('NFL this season', () => buildNflSeason()); if (nfl) fs.writeFileSync(`${out}/nfl.json`, JSON.stringify(nfl));
  const nba = await time('NBA', () => buildNba()); if (nba) fs.writeFileSync(`${out}/nba.json`, JSON.stringify(nba));
  console.log('NBA teams', Object.keys(nba?.teams || {}).join(','));
  console.log('NFL sample', JSON.stringify(nfl?.teams?.PHI), JSON.stringify(Object.entries(nfl?.players || {}).slice(0, 3)));
}
