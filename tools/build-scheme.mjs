// Builds the free scheme / defense data the Why panel reads (run daily by .github/workflows/scheme-data.yml).
//   node tools/build-scheme.mjs <outDir> [nflSeason] [nbaSeason]
// NFL: nflverse (FTN charting for this season: blitzes, rushers, box counts, play-action/motion/screens faced;
//      NGS participation for last season: man/zone, coverage shells, pressure) joined to nflverse play-by-play.
// NBA: pbpstats.com opponent totals per team (shot zones, possessions, free throws, turnovers…).
// Output: <outDir>/nfl-scheme.json, <outDir>/nba-defense.json. No API keys, no Odds API.
import fs from 'node:fs'; import zlib from 'node:zlib';
const OUT = process.argv[2] || 'out', NFL_S = +(process.argv[3] || 2026), NBA_S = process.argv[4] || '2026-27';
fs.mkdirSync(OUT, { recursive: true });
const T = ms => AbortSignal.timeout(ms), UA = { 'user-agent': 'modelcitizen-scheme-builder' };
const ABBR = { LA: 'LAR', WAS: 'WSH' };   // nflverse → ESPN team codes
const ab = t => ABBR[t] || t;
const r1 = x => Math.round(x * 10) / 10, r3 = x => Math.round(x * 1000) / 1000;

async function assets(tag) { const j = await (await fetch(`https://api.github.com/repos/nflverse/nflverse-data/releases/tags/${tag}`, { headers: UA, signal: T(30000) })).json(); return j.assets || []; }
async function csv(tag, name) {
  const a = (await assets(tag)).find(x => x.name === name || x.name === name + '.gz'); if (!a) { console.log(`missing ${tag}/${name}`); return null; }
  let buf = Buffer.from(await (await fetch(a.browser_download_url, { signal: T(180000) })).arrayBuffer());
  if (a.name.endsWith('.gz')) buf = zlib.gunzipSync(buf);
  const rows = parse(buf.toString('utf8')); console.log(`${a.name}: ${rows.length - 1} rows`); return rows;
}
function parse(t) {   // RFC-4180-ish CSV
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < t.length; i++) { const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(f); f = ''; } else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; } else if (c !== '\r') f += c; }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows;
}
const idx = (rows, cols) => { const h = rows[0], m = {}; for (const c of cols) m[c] = h.indexOf(c); return m; };
const num = v => v === '' || v === 'NA' ? null : +v;

async function nfl() {
  const PBP_COLS = ['play_id', 'game_id', 'season_type', 'posteam', 'defteam', 'play_type', 'qb_dropback', 'qb_scramble', 'rush_attempt', 'pass_attempt', 'sack', 'yards_gained', 'epa', 'complete_pass', 'receiver_player_id', 'receiving_yards', 'rusher_player_id', 'rushing_yards', 'passer_player_id', 'two_point_attempt', 'air_yards'];
  const players = await csv('players', 'players.csv'), P = idx(players, ['gsis_id', 'espn_id', 'display_name']);
  const espn = new Map(), nameOf = new Map(); for (const r of players.slice(1)) { if (r[P.espn_id] && r[P.espn_id] !== 'NA') espn.set(r[P.gsis_id], r[P.espn_id]); nameOf.set(r[P.gsis_id], r[P.display_name]); }
  const plays = rows => { const I = idx(rows, PBP_COLS), out = new Map();
    for (const r of rows.slice(1)) { if (!['REG', 'POST'].includes(r[I.season_type]) || !['pass', 'run'].includes(r[I.play_type]) || r[I.two_point_attempt] === '1') continue;
      const o = {}; for (const c of PBP_COLS) o[c] = r[I[c]]; out.set(`${o.game_id}|${o.play_id}`, o); }
    return out; };
  const blank = () => ({ db: 0, dbY: 0, dbE: 0, dbX: 0, bl: 0, blY: 0, blN: 0, nbY: 0, rush: 0, ru: 0, ruY: 0, ruE: 0, ruX: 0, box: 0, boxN: 0, light: 0, heavy: 0, pa: 0, mo: 0, scr: 0, rpo: 0, tag: 0 });
  // ---- this season: pbp + FTN charting
  const pbp = plays(await csv('pbp', `play_by_play_${NFL_S}.csv`)), ftn = await csv('ftn_charting', `ftn_charting_${NFL_S}.csv`);
  const F = idx(ftn, ['nflverse_game_id', 'nflverse_play_id', 'n_defense_box', 'n_blitzers', 'n_pass_rushers', 'is_play_action', 'is_motion', 'is_screen_pass', 'is_rpo']);
  const teams = {}, L = blank(), pl = {}; let joined = 0;
  const pp = id => { const e = espn.get(id); if (!e) return null; return pl[e] ||= { n: nameOf.get(id) || '', tg: 0, ty: 0, tgB: 0, tyB: 0, car: 0, ry: 0, cL: 0, yL: 0, cH: 0, yH: 0, db: 0, dy: 0, dbB: 0, dyB: 0, tgM: 0, tyM: 0, tgZ: 0, tyZ: 0, dbM: 0, dyM: 0, dbZ: 0, dyZ: 0 }; };
  for (const r of ftn.slice(1)) {
    const p = pbp.get(`${r[F.nflverse_game_id]}|${r[F.nflverse_play_id]}`); if (!p || !p.defteam) continue; joined++;
    const D = (teams[ab(p.defteam)] ||= blank()), y = num(p.yards_gained) || 0, e = num(p.epa) || 0, box = num(r[F.n_defense_box]), bz = num(r[F.n_blitzers]), rushers = num(r[F.n_pass_rushers]);
    for (const X of [D, L]) {
      if (p.qb_dropback === '1') {
        X.db++; X.dbY += y; X.dbE += e; if (y >= 20) X.dbX++;
        if (bz != null) { X.tag++; if (bz > 0) { X.bl++; X.blY += y; } else { X.blN++; X.nbY += y; } }
        if (rushers != null) X.rush += rushers;
        if (r[F.is_play_action] === 'TRUE' || r[F.is_play_action] === '1') X.pa++;
        if (r[F.is_screen_pass] === 'TRUE' || r[F.is_screen_pass] === '1') X.scr++;
      } else if (p.play_type === 'run') {
        X.ru++; X.ruY += y; X.ruE += e; if (y >= 10) X.ruX++;
        if (box != null) { X.box += box; X.boxN++; if (box <= 6) X.light++; if (box >= 8) X.heavy++; }
      }
      if (r[F.is_motion] === 'TRUE' || r[F.is_motion] === '1') X.mo++;
      if (r[F.is_rpo] === 'TRUE' || r[F.is_rpo] === '1') X.rpo++;
    }
    // player splits
    const blitz = bz != null ? bz > 0 : null;
    if (p.pass_attempt === '1' && p.receiver_player_id && p.receiver_player_id !== 'NA' && p.sack !== '1') { const q = pp(p.receiver_player_id); if (q) { const ry = num(p.receiving_yards) || 0; q.tg++; q.ty += ry; if (blitz) { q.tgB++; q.tyB += ry; } } }
    if (p.play_type === 'run' && p.rusher_player_id && p.rusher_player_id !== 'NA') { const q = pp(p.rusher_player_id); if (q) { const ry = num(p.rushing_yards) || 0; q.car++; q.ry += ry; if (box != null && box <= 6) { q.cL++; q.yL += ry; } if (box != null && box >= 8) { q.cH++; q.yH += ry; } } }
    if (p.qb_dropback === '1' && p.passer_player_id && p.passer_player_id !== 'NA') { const q = pp(p.passer_player_id); if (q) { q.db++; q.dy += y; if (blitz) { q.dbB++; q.dyB += y; } } }
  }
  console.log(`NFL ${NFL_S}: joined ${joined} charted plays · ${Object.keys(teams).length} defenses`);
  // ---- last season: pbp + NGS participation (man/zone, coverage shell, pressure)
  const S0 = NFL_S - 1, pbp0 = plays(await csv('pbp', `play_by_play_${S0}.csv`)), part = await csv('pbp_participation', `pbp_participation_${S0}.csv`);
  const Q = idx(part, ['nflverse_game_id', 'play_id', 'defense_man_zone_type', 'defense_coverage_type', 'was_pressure', 'time_to_throw']);
  const cov = {}, CL = { n: 0, man: 0, zone: 0, mY: 0, zY: 0, pr: 0, prN: 0, shell: {} };
  for (const r of part.slice(1)) {
    const p = pbp0.get(`${r[Q.nflverse_game_id]}|${r[Q.play_id]}`); if (!p || !p.defteam || p.qb_dropback !== '1') continue;
    const mz = r[Q.defense_man_zone_type], sh = r[Q.defense_coverage_type], y = num(p.yards_gained) || 0;
    const C = (cov[ab(p.defteam)] ||= { n: 0, man: 0, zone: 0, mY: 0, zY: 0, pr: 0, prN: 0, shell: {} });
    for (const X of [C, CL]) {
      if (mz === 'MAN_COVERAGE' || mz === 'ZONE_COVERAGE') { X.n++; if (mz === 'MAN_COVERAGE') { X.man++; X.mY += y; } else { X.zone++; X.zY += y; } }
      if (sh && sh !== 'NA' && /^(COVER_|2_MAN)/.test(sh)) X.shell[sh] = (X.shell[sh] || 0) + 1;
      if (r[Q.was_pressure] === 'TRUE' || r[Q.was_pressure] === '1') X.pr++; if (r[Q.was_pressure] !== '' && r[Q.was_pressure] !== 'NA') X.prN++;
    }
    const isM = mz === 'MAN_COVERAGE', isZ = mz === 'ZONE_COVERAGE'; if (!isM && !isZ) continue;
    if (p.pass_attempt === '1' && p.receiver_player_id && p.receiver_player_id !== 'NA' && p.sack !== '1') { const q = pp(p.receiver_player_id); if (q) { const ry = num(p.receiving_yards) || 0; if (isM) { q.tgM++; q.tyM += ry; } else { q.tgZ++; q.tyZ += ry; } } }
    if (p.passer_player_id && p.passer_player_id !== 'NA') { const q = pp(p.passer_player_id); if (q) { if (isM) { q.dbM++; q.dyM += y; } else { q.dbZ++; q.dyZ += y; } } }
  }
  const team = X => ({ db: X.db, ydb: r1(X.dbY / Math.max(1, X.db)), epaDb: r3(X.dbE / Math.max(1, X.db)), xpl: r3(X.dbX / Math.max(1, X.db)), blitz: r3(X.bl / Math.max(1, X.tag)), rushers: r1(X.rush / Math.max(1, X.db)),
    yBlitz: r1(X.blY / Math.max(1, X.bl)), yNoBlitz: r1(X.nbY / Math.max(1, X.blN)), pa: r3(X.pa / Math.max(1, X.db)), screen: r3(X.scr / Math.max(1, X.db)), motion: r3(X.mo / Math.max(1, X.db + X.ru)), rpo: r3(X.rpo / Math.max(1, X.db + X.ru)),
    runs: X.ru, ypc: r1(X.ruY / Math.max(1, X.ru)), epaRun: r3(X.ruE / Math.max(1, X.ru)), xrun: r3(X.ruX / Math.max(1, X.ru)), box: r1(X.box / Math.max(1, X.boxN)), light: r3(X.light / Math.max(1, X.boxN)), heavy: r3(X.heavy / Math.max(1, X.boxN)) });
  const covOut = C => { const sh = Object.values(C.shell).reduce((a, b) => a + b, 0) || 1;
    return { n: C.n, man: r3(C.man / Math.max(1, C.n)), zone: r3(C.zone / Math.max(1, C.n)), yMan: r1(C.mY / Math.max(1, C.man)), yZone: r1(C.zY / Math.max(1, C.zone)), pressure: r3(C.pr / Math.max(1, C.prN)),
      shell: Object.fromEntries(Object.entries(C.shell).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, r3(v / sh)])) }; };
  const players = {};
  for (const [id, q] of Object.entries(pl)) {
    const o = { n: q.n };
    if (q.tg >= 8) Object.assign(o, { tg: q.tg, ypt: r1(q.ty / q.tg), tgB: q.tgB, yptB: q.tgB >= 4 ? r1(q.tyB / q.tgB) : null, yptNB: q.tg - q.tgB >= 4 ? r1((q.ty - q.tyB) / (q.tg - q.tgB)) : null });
    if (q.car >= 15) Object.assign(o, { car: q.car, ypc: r1(q.ry / q.car), cL: q.cL, ypcL: q.cL >= 5 ? r1(q.yL / q.cL) : null, cH: q.cH, ypcH: q.cH >= 5 ? r1(q.yH / q.cH) : null });
    if (q.db >= 40) Object.assign(o, { db: q.db, ydb: r1(q.dy / q.db), dbB: q.dbB, ydbB: q.dbB >= 10 ? r1(q.dyB / q.dbB) : null, ydbNB: q.db - q.dbB >= 10 ? r1((q.dy - q.dyB) / (q.db - q.dbB)) : null });
    if (q.tgM >= 8 && q.tgZ >= 8) Object.assign(o, { tgM: q.tgM, yptM: r1(q.tyM / q.tgM), tgZ: q.tgZ, yptZ: r1(q.tyZ / q.tgZ) });
    if (q.dbM >= 40 && q.dbZ >= 40) Object.assign(o, { ydbM: r1(q.dyM / q.dbM), ydbZ: r1(q.dyZ / q.dbZ) });
    if (Object.keys(o).length > 1) players[id] = o;
  }
  const out = { built: new Date().toISOString(), season: NFL_S, coverSeason: S0, source: 'nflverse (FTN charting, NGS participation, play-by-play)',
    league: team(L), teams: Object.fromEntries(Object.entries(teams).map(([k, v]) => [k, team(v)])), coverLeague: covOut(CL), cover: Object.fromEntries(Object.entries(cov).map(([k, v]) => [k, covOut(v)])), players };
  fs.writeFileSync(`${OUT}/nfl-scheme.json`, JSON.stringify(out));
  console.log(`nfl-scheme.json: ${Object.keys(out.teams).length} teams, ${Object.keys(out.cover).length} cover teams, ${Object.keys(players).length} players, ${(JSON.stringify(out).length / 1024).toFixed(0)} KB`);
  console.log('sample', JSON.stringify(out.teams.PHI || Object.values(out.teams)[0]), JSON.stringify(out.cover.PHI || Object.values(out.cover)[0]));
}

async function nba() {
  const get = async type => { const r = await fetch(`https://api.pbpstats.com/get-totals/nba?Season=${NBA_S}&SeasonType=Regular%2BSeason&Type=${type}`, { headers: UA, signal: T(60000) }); return r.json(); };
  const opp = await get('Opponent'), lg = opp.single_row_table_data || {}, rows = opp.multi_row_table_data || [];
  console.log(`pbpstats opponent rows: ${rows.length}; keys: ${Object.keys(rows[0] || {}).join(',')}`);
  const KEEP = /^(Name|TeamAbbreviation|TeamId|ShortName|GamesPlayed|OffPoss|DefPoss|SecondsPerPossOff|SecondsPerPossDef|Points|FG2A|FG2M|FG3A|FG3M|FTA|Turnovers|LiveBallTurnovers|DeadBallTurnovers|Steals|Blocks|Fouls|AtRimFG[AM]|ShortMidRangeFG[AM]|LongMidRangeFG[AM]|Corner3FG[AM]|Arc3FG[AM]|Assists|OffRebounds|DefRebounds|Rebounds|PtsUnassisted2s|PtsAssisted2s|PtsUnassisted3s|PtsAssisted3s|Fg3aPct|AtRimFrequency|ShortMidRangeFrequency|LongMidRangeFrequency|Corner3Frequency|Arc3Frequency|AtRimAccuracy|ShortMidRangeAccuracy|LongMidRangeAccuracy|Corner3Accuracy|Arc3Accuracy|FTDefRate|Pace|PenaltyOffPoss|TransitionPct|TsPct|EfgPct|ShotQualityAvg|SelfOReb|.*Putback.*|.*Transition.*)$/;
  const pick = o => Object.fromEntries(Object.entries(o).filter(([k, v]) => KEEP.test(k) && (typeof v === 'number' || typeof v === 'string')));
  const out = { built: new Date().toISOString(), season: NBA_S, source: 'pbpstats.com opponent totals', league: pick(lg), teams: {} };
  for (const r of rows) out.teams[r.ShortName || r.TeamAbbreviation || r.Name] = pick(r);
  fs.writeFileSync(`${OUT}/nba-defense.json`, JSON.stringify(out));
  console.log(`nba-defense.json: ${Object.keys(out.teams).length} teams, ${(JSON.stringify(out).length / 1024).toFixed(0)} KB · sample ${JSON.stringify(Object.entries(out.teams)[0]).slice(0, 1500)}`);
}

let bad = 0;
for (const [k, f] of [['NBA', nba], ['NFL', nfl]]) { try { await f(); } catch (e) { bad++; console.log(`${k} FAILED: ${e.stack}`); } }
if (bad === 2) process.exit(1);
