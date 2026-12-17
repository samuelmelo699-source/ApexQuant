// Free defense / scheme data for the Why panel ("Defense he's facing"). No API keys, no Odds API.
//  NBA: pbpstats.com opponent totals per team (shot zones, possessions, turnovers, fouls…)
//  NFL this season: nflverse FTN charting (blitzers, pass rushers, box count, play-action/motion/screens) joined to play-by-play
//  NFL last season: nflverse NGS participation (man/zone, coverage shell, pressure) joined to play-by-play
// Used by netlify/functions/scheme.mjs + scheme-cron.mjs (daily) and tools/build-scheme.mjs (yearly coverage file).
import zlib from 'node:zlib';
const UA = { 'user-agent': 'modelcitizen-scheme' };
const T = ms => AbortSignal.timeout(ms);
const ABBR = { LA: 'LAR', WAS: 'WSH' };   // nflverse → ESPN team codes
const ab = t => ABBR[t] || t;
const r1 = x => Math.round(x * 10) / 10, r3 = x => Math.round(x * 1000) / 1000, dv = (a, b) => a / Math.max(1, b);
export const nflSeasonNow = (d = new Date()) => d.getUTCMonth() >= 7 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
export const nbaSeasonNow = (d = new Date()) => { const y = d.getUTCMonth() >= 8 ? d.getUTCFullYear() : d.getUTCFullYear() - 1; return `${y}-${String((y + 1) % 100).padStart(2, '0')}`; };

// CSV reader that keeps only the wanted columns (the play-by-play has ~370; keeping them all would need ~10× the memory)
export function readCsv(text, want) {
  let i = 0; const n = text.length, header = [];
  { let f = '', q = false; for (; i < n; i++) { const c = text[i]; if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; } else if (c === '"') q = true; else if (c === ',') { header.push(f); f = ''; } else if (c === '\n') { header.push(f); i++; break; } else if (c !== '\r') f += c; } }
  const sel = header.map(h => want.indexOf(h)), rows = [];
  let row = new Array(want.length).fill(''), k = 0, f = '', q = false, keep = sel[0] >= 0;
  for (; i < n; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { if (keep) f += '"'; i++; } else q = false; } else if (keep) f += c; continue; }
    if (c === '"') q = true;
    else if (c === ',') { if (keep) row[sel[k]] = f; f = ''; k++; keep = sel[k] >= 0; }
    else if (c === '\n') { if (keep) row[sel[k]] = f; rows.push(row); row = new Array(want.length).fill(''); f = ''; k = 0; keep = sel[0] >= 0; }
    else if (c !== '\r' && keep) f += c;
  }
  if (k || f) { if (keep) row[sel[k]] = f; rows.push(row); }
  const I = Object.fromEntries(want.map((w, j) => [w, j]));
  return rows.map(r => { const o = {}; for (const w of want) o[w] = r[I[w]]; return o; });
}
async function assets(tag) { const r = await fetch(`https://api.github.com/repos/nflverse/nflverse-data/releases/tags/${tag}`, { headers: UA, signal: T(20000) }); if (!r.ok) throw new Error(`nflverse ${tag} ${r.status}`); return (await r.json()).assets || []; }
async function nflCsv(tag, base, want) {
  const as = await assets(tag), a = as.find(x => x.name === base + '.csv.gz') || as.find(x => x.name === base + '.csv');
  if (!a) return null;
  let buf = Buffer.from(await (await fetch(a.browser_download_url, { signal: T(120000) })).arrayBuffer());
  if (a.name.endsWith('.gz')) buf = zlib.gunzipSync(buf);
  return readCsv(buf.toString('utf8'), want);
}
const PBP = ['play_id', 'game_id', 'season_type', 'defteam', 'play_type', 'qb_dropback', 'pass_attempt', 'sack', 'yards_gained', 'epa', 'receiver_player_id', 'receiving_yards', 'rusher_player_id', 'rushing_yards', 'passer_player_id', 'two_point_attempt', 'posteam', 'pass_location', 'air_yards'];
async function pbpMap(season) {
  const rows = await nflCsv('pbp', `play_by_play_${season}`, PBP); if (!rows) return null;
  const m = new Map(); for (const p of rows) if (['REG', 'POST'].includes(p.season_type) && (p.play_type === 'pass' || p.play_type === 'run') && p.two_point_attempt !== '1') m.set(`${p.game_id}|${p.play_id}`, p);
  return m;
}
async function espnIds() {
  const rows = await nflCsv('players', 'players', ['gsis_id', 'espn_id', 'display_name']), m = new Map();
  for (const r of rows || []) if (r.espn_id && r.espn_id !== 'NA') m.set(r.gsis_id, [r.espn_id, r.display_name]);
  return m;
}
const num = v => v === '' || v === 'NA' || v == null ? null : +v;
// 🏈 snap counts (owner, Dec 17 2026: more nflverse data): each player's share of his team's offensive snaps, by ESPN id:
// sn = [last week, last 3 weeks avg, season avg] (offense_pct, 0–1), wk = last week played. From nflverse's snap_counts release.
async function snapShares(season) {
  const [rows, pl] = await Promise.all([nflCsv('snap_counts', `snap_counts_${season}`, ['pfr_player_id', 'player', 'week', 'game_type', 'offense_snaps', 'offense_pct']), nflCsv('players', 'players', ['pfr_id', 'espn_id', 'display_name'])]);
  if (!rows || !pl) return null;
  const pfr = new Map(); for (const r of pl) if (r.pfr_id && r.pfr_id !== 'NA' && r.espn_id && r.espn_id !== 'NA') pfr.set(r.pfr_id, r.espn_id);
  const by = {}; for (const r of rows) { if (!['REG', 'POST'].includes(r.game_type) || !(+r.offense_snaps > 0)) continue; const id = pfr.get(r.pfr_player_id); if (!id) continue; (by[id] ||= { n: r.player, w: [] }).w.push([+r.week, +r.offense_pct]); }
  const out = {}; for (const [id, o] of Object.entries(by)) { const w = o.w.sort((a, b) => a[0] - b[0]), last3 = w.slice(-3), avg = xs => xs.reduce((a, x) => a + x[1], 0) / xs.length;
    out[id] = { n: o.n, sn: [r3(w[w.length - 1][1]), r3(avg(last3)), r3(avg(w))], wk: w[w.length - 1][0], g: w.length }; }
  return out;
}

const yes = v => v === 'TRUE' || v === '1' || v === 'true';
const has = v => v && v !== 'NA';

// ---------------- NFL, this season (FTN charting) ----------------
export async function buildNflSeason(season = nflSeasonNow()) {
  const [pbp, ftn, ids] = await Promise.all([pbpMap(season), nflCsv('ftn_charting', `ftn_charting_${season}`, ['nflverse_game_id', 'nflverse_play_id', 'n_defense_box', 'n_blitzers', 'n_pass_rushers', 'is_play_action', 'is_motion', 'is_screen_pass', 'is_rpo', 'is_no_huddle']), espnIds()]);
  if (!pbp || !ftn) return null;
  const blank = () => ({ db: 0, dbY: 0, dbE: 0, dbX: 0, tag: 0, bl: 0, blY: 0, nbY: 0, rush: 0, rushN: 0, ru: 0, ruY: 0, ruE: 0, ruX: 0, box: 0, boxN: 0, light: 0, heavy: 0, pa: 0, mo: 0, scr: 0, rpo: 0 });
  const teams = {}, L = blank(), pl = {}, offs = {}, OL = blank();   // offs = the same counts by OFFENSE (posteam): offensive tendencies (Dec 16 2026)
  const P = gsis => { const e = ids.get(gsis); if (!e) return null; return pl[e[0]] ||= { n: e[1], tg: 0, ty: 0, mid: 0, loc: 0, ay: 0, ayN: 0, tgB: 0, tyB: 0, car: 0, ry: 0, cL: 0, yL: 0, cH: 0, yH: 0, db: 0, dy: 0, dbB: 0, dyB: 0 }; };
  for (const r of ftn) {
    const p = pbp.get(`${r.nflverse_game_id}|${r.nflverse_play_id}`); if (!p || !p.defteam || p.defteam === 'NA') continue;
    const D = (teams[ab(p.defteam)] ||= blank()), y = num(p.yards_gained) || 0, e = num(p.epa) || 0, box = num(r.n_defense_box), bz = num(r.n_blitzers), ru = num(r.n_pass_rushers), drop = p.qb_dropback === '1';
    const O = has(p.posteam) ? (offs[ab(p.posteam)] ||= blank()) : null;
    for (const X of O ? [D, L, O, OL] : [D, L]) {
      if (drop) { X.db++; X.dbY += y; X.dbE += e; if (y >= 20) X.dbX++; if (bz != null) { X.tag++; if (bz > 0) { X.bl++; X.blY += y; } else X.nbY += y; } if (ru != null) { X.rush += ru; X.rushN++; } if (yes(r.is_play_action)) X.pa++; if (yes(r.is_screen_pass)) X.scr++; }
      else if (p.play_type === 'run') { X.ru++; X.ruY += y; X.ruE += e; if (y >= 10) X.ruX++; if (box != null) { X.box += box; X.boxN++; if (box <= 6) X.light++; if (box >= 8) X.heavy++; } }
      if (yes(r.is_motion)) X.mo++; if (yes(r.is_rpo)) X.rpo++; if (yes(r.is_no_huddle)) X.nh = (X.nh || 0) + 1;
    }
    const blitz = bz != null && bz > 0;
    if (p.pass_attempt === '1' && p.sack !== '1' && has(p.receiver_player_id)) { const q = P(p.receiver_player_id); if (q) { const v = num(p.receiving_yards) || 0, ay = num(p.air_yards); q.tg++; q.ty += v; if (has(p.pass_location)) { q.loc++; if (p.pass_location === 'middle') q.mid++; } if (ay != null) { q.ay += ay; q.ayN++; } if (blitz) { q.tgB++; q.tyB += v; } } }
    if (p.play_type === 'run' && has(p.rusher_player_id)) { const q = P(p.rusher_player_id); if (q) { const v = num(p.rushing_yards) || 0; q.car++; q.ry += v; if (box != null && box <= 6) { q.cL++; q.yL += v; } if (box != null && box >= 8) { q.cH++; q.yH += v; } } }
    if (drop && has(p.passer_player_id)) { const q = P(p.passer_player_id); if (q) { q.db++; q.dy += y; if (blitz) { q.dbB++; q.dyB += y; } } }
  }
  const team = X => ({ db: X.db, ydb: r1(dv(X.dbY, X.db)), epaDb: r3(dv(X.dbE, X.db)), xpl: r3(dv(X.dbX, X.db)), blitz: r3(dv(X.bl, X.tag)), rushers: r1(dv(X.rush, X.rushN)), yBlitz: r1(dv(X.blY, X.bl)), yNoBlitz: r1(dv(X.nbY, X.tag - X.bl)),
    pa: r3(dv(X.pa, X.db)), screen: r3(dv(X.scr, X.db)), motion: r3(dv(X.mo, X.db + X.ru)), rpo: r3(dv(X.rpo, X.db + X.ru)),
    runs: X.ru, ypc: r1(dv(X.ruY, X.ru)), epaRun: r3(dv(X.ruE, X.ru)), xrun: r3(dv(X.ruX, X.ru)), box: r1(dv(X.box, X.boxN)), light: r3(dv(X.light, X.boxN)), heavy: r3(dv(X.heavy, X.boxN)) });
  const players = {};
  for (const [id, q] of Object.entries(pl)) {
    const o = { n: q.n };
    if (q.tg >= 8) Object.assign(o, { tg: q.tg, ypt: r1(q.ty / q.tg), mid: q.loc >= 8 ? r3(q.mid / q.loc) : null, adot: q.ayN >= 8 ? r1(q.ay / q.ayN) : null, tgB: q.tgB, yptB: q.tgB >= 4 ? r1(q.tyB / q.tgB) : null, yptNB: q.tg - q.tgB >= 4 ? r1((q.ty - q.tyB) / (q.tg - q.tgB)) : null });
    if (q.car >= 15) Object.assign(o, { car: q.car, ypc: r1(q.ry / q.car), cL: q.cL, ypcL: q.cL >= 5 ? r1(q.yL / q.cL) : null, cH: q.cH, ypcH: q.cH >= 5 ? r1(q.yH / q.cH) : null });
    if (q.db >= 40) Object.assign(o, { db: q.db, ydb: r1(q.dy / q.db), dbB: q.dbB, ydbB: q.dbB >= 10 ? r1(q.dyB / q.dbB) : null, ydbNB: q.db - q.dbB >= 10 ? r1((q.dy - q.dyB) / (q.db - q.dbB)) : null });
    if (Object.keys(o).length > 1) players[id] = o;
  }
  try { const sn = await snapShares(season); if (sn) for (const [id, v] of Object.entries(sn)) { const o = (players[id] ||= { n: v.n }); o.sn = v.sn; o.snw = v.wk; o.sng = v.g; } } catch {}
  return { built: new Date().toISOString(), season, source: 'nflverse FTN charting + play-by-play + snap counts', league: team(L), teams: Object.fromEntries(Object.entries(teams).map(([k, v]) => [k, team(v)])), players,
    // offensive tendencies (Dec 16 2026): how each offense plays, from the same charted plays
    offLeague: offT(OL), offense: Object.fromEntries(Object.entries(offs).map(([k, v]) => [k, offT(v)])) };
}
const offT = X => ({ plays: X.db + X.ru, passRate: r3(dv(X.db, X.db + X.ru)), pa: r3(dv(X.pa, X.db)), motion: r3(dv(X.mo, X.db + X.ru)), screen: r3(dv(X.scr, X.db)), rpo: r3(dv(X.rpo, X.db + X.ru)),
  noHuddle: r3(dv(X.nh || 0, X.db + X.ru)), ydb: r1(dv(X.dbY, X.db)), ypc: r1(dv(X.ruY, X.ru)), xpl: r3(dv(X.dbX, X.db)), boxFaced: r1(dv(X.box, X.boxN)), blitzFaced: r3(dv(X.bl, X.tag)) });

// ---------------- NFL, last season (coverage) ----------------
export async function buildNflCover(season) {
  const [pbp, part, ids] = await Promise.all([pbpMap(season), nflCsv('pbp_participation', `pbp_participation_${season}`, ['nflverse_game_id', 'play_id', 'defense_man_zone_type', 'defense_coverage_type', 'was_pressure']), espnIds()]);
  if (!pbp || !part) return null;
  const blank = () => ({ n: 0, man: 0, zone: 0, mY: 0, zY: 0, pr: 0, prN: 0, shell: {} }), cov = {}, CL = blank(), pl = {};
  const P = gsis => { const e = ids.get(gsis); if (!e) return null; return pl[e[0]] ||= { n: e[1], tgM: 0, tyM: 0, tgZ: 0, tyZ: 0, dbM: 0, dyM: 0, dbZ: 0, dyZ: 0 }; };
  for (const r of part) {
    const p = pbp.get(`${r.nflverse_game_id}|${r.play_id}`); if (!p || !p.defteam || p.qb_dropback !== '1') continue;
    const mz = r.defense_man_zone_type, sh = r.defense_coverage_type, y = num(p.yards_gained) || 0, isM = mz === 'MAN_COVERAGE', isZ = mz === 'ZONE_COVERAGE';
    for (const X of [(cov[ab(p.defteam)] ||= blank()), CL]) {
      if (isM || isZ) { X.n++; if (isM) { X.man++; X.mY += y; } else { X.zone++; X.zY += y; } }
      if (/^(COVER_|2_MAN)/.test(sh || '')) X.shell[sh] = (X.shell[sh] || 0) + 1;
      if (has(r.was_pressure) && r.was_pressure !== '') { X.prN++; if (yes(r.was_pressure)) X.pr++; }
    }
    if (!isM && !isZ) continue;
    if (p.pass_attempt === '1' && p.sack !== '1' && has(p.receiver_player_id)) { const q = P(p.receiver_player_id); if (q) { const v = num(p.receiving_yards) || 0; if (isM) { q.tgM++; q.tyM += v; } else { q.tgZ++; q.tyZ += v; } } }
    if (has(p.passer_player_id)) { const q = P(p.passer_player_id); if (q) { if (isM) { q.dbM++; q.dyM += y; } else { q.dbZ++; q.dyZ += y; } } }
  }
  const out = C => { const s = Object.values(C.shell).reduce((a, b) => a + b, 0) || 1;
    return { n: C.n, man: r3(dv(C.man, C.n)), zone: r3(dv(C.zone, C.n)), yMan: r1(dv(C.mY, C.man)), yZone: r1(dv(C.zY, C.zone)), pressure: r3(dv(C.pr, C.prN)), shell: Object.fromEntries(Object.entries(C.shell).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, r3(v / s)])) }; };
  const players = {};
  for (const [id, q] of Object.entries(pl)) {
    const o = { n: q.n };
    if (q.tgM >= 8 && q.tgZ >= 8) Object.assign(o, { tgM: q.tgM, yptM: r1(q.tyM / q.tgM), tgZ: q.tgZ, yptZ: r1(q.tyZ / q.tgZ) });
    if (q.dbM >= 40 && q.dbZ >= 40) Object.assign(o, { dbM: q.dbM, ydbM: r1(q.dyM / q.dbM), dbZ: q.dbZ, ydbZ: r1(q.dyZ / q.dbZ) });
    if (Object.keys(o).length > 1) players[id] = o;
  }
  return { built: new Date().toISOString(), season, source: 'nflverse NGS participation + play-by-play', league: out(CL), teams: Object.fromEntries(Object.entries(cov).map(([k, v]) => [k, out(v)])), players };
}

// ---------------- NBA (pbpstats.com) ----------------
const NBA_KEEP = ['GamesPlayed', 'OffPoss', 'DefPoss', 'Pace', 'Points', 'FG2A', 'FG2M', 'FG3A', 'FG3M', 'FTA', 'Turnovers', 'LiveBallTurnovers', 'Steals', 'Blocks', 'Fouls', 'ShootingFouls', 'Assists', 'OffRebounds', 'DefRebounds', 'Rebounds',
  'AtRimFGA', 'AtRimFGM', 'ShortMidRangeFGA', 'ShortMidRangeFGM', 'LongMidRangeFGA', 'LongMidRangeFGM', 'Corner3FGA', 'Corner3FGM', 'Arc3FGA', 'Arc3FGM', 'PtsAssisted2s', 'PtsUnassisted2s', 'PtsAssisted3s', 'PtsUnassisted3s', 'PtsPutbacks',
  'AtRimFrequency', 'AtRimAccuracy', 'ShortMidRangeFrequency', 'ShortMidRangeAccuracy', 'LongMidRangeFrequency', 'LongMidRangeAccuracy', 'Corner3Frequency', 'Corner3Accuracy', 'Arc3Frequency', 'Arc3Accuracy', 'EfgPct', 'TsPct', 'ShotQualityAvg', 'SecondsPerPossOff', 'SecondsPerPossDef', 'OffFGReboundPct', 'DefFGReboundPct', 'Assisted2sPct', 'Assisted3sPct', 'Fg2aBlocked', 'Fg3aBlocked', 'BlockedAtRim', 'TwoPtShootingFoulsDrawn', 'ThreePtShootingFoulsDrawn'];
// note: these are OPPONENT totals, i.e. what each team allows. The team's own steals = its opponents' LiveBallTurnovers,
// its own blocks = its opponents' Fg2aBlocked + Fg3aBlocked.
export async function buildNba(season = nbaSeasonNow()) {
  const get = async type => { const r = await fetch(`https://api.pbpstats.com/get-totals/nba?Season=${season}&SeasonType=Regular%2BSeason&Type=${type}`, { headers: UA, signal: T(25000) }); if (!r.ok) throw new Error(`pbpstats ${r.status}`); return r.json(); };
  const opp = await get('Opponent'), rows = opp.multi_row_table_data || [];
  if (!rows.length) return null;
  const pick = o => Object.fromEntries(NBA_KEEP.filter(k => typeof o[k] === 'number').map(k => [k, Math.round(o[k] * 10000) / 10000]));
  return { built: new Date().toISOString(), season, source: 'pbpstats.com (opponent totals: what each team allows)', league: pick(opp.single_row_table_data || {}), teams: Object.fromEntries(rows.map(r => [r.TeamAbbreviation || r.ShortName || r.Name, pick(r)])) };
}

// ---------------- NBA play types (NBA.com / Synergy), uploaded once a day from the owner's PC ----------------
// NBA.com blocks cloud servers, so tools/windows/nba-playtypes.ps1 fetches the raw responses on a home connection and
// POSTs them to /api/scheme-upload. This turns them into compact team-defense and player-offense tables.
export const NBA_PT = ['Isolation', 'Transition', 'PRBallHandler', 'PRRollman', 'Postup', 'Spotup', 'Handoff', 'Cut', 'OffScreen', 'OffRebound'];
const ptRows = x => { const rs = x?.resultSets?.[0] || x?.resultSet || x; if (!rs?.headers || !Array.isArray(rs.rowSet)) return []; const h = rs.headers; return rs.rowSet.map(r => Object.fromEntries(h.map((k, i) => [k, r[i]]))); };
export function parseNbaPlaytypes(raw) {
  const out = { built: new Date().toISOString(), season: String(raw?.season || '').slice(0, 9), source: 'NBA.com play types (Synergy)', league: {}, teams: {}, players: {} };
  for (const t of NBA_PT) {
    const T = ptRows(raw?.team?.[t]), P = ptRows(raw?.player?.[t]);
    let poss = 0, pts = 0, n = 0, fq = 0;
    for (const r of T) {
      const ab = String(r.TEAM_ABBREVIATION || '').slice(0, 4); if (!ab || !(r.POSS > 0)) continue;
      (out.teams[ab] ||= {})[t] = [r3(r.POSS_PCT), r3(r.PPP), r3(r.PERCENTILE), Math.round(r.POSS), r3(r.TOV_POSS_PCT), r3(r.FG_PCT)];
      poss += r.POSS; pts += r.PTS; fq += r.POSS_PCT; n++;
    }
    if (n) out.league[t] = { ppp: r3(pts / poss), freq: r3(fq / n), teams: n };
    let pp = 0, ps = 0;
    for (const r of P) {
      const name = String(r.PLAYER_NAME || '').slice(0, 60), ab = String(r.TEAM_ABBREVIATION || '').slice(0, 4); if (!name || !(r.POSS > 0)) continue;
      pp += r.POSS; ps += r.PTS;
      if (r.POSS < 8) continue;
      const k = `${name}|${ab}`; const o = (out.players[k] ||= { n: name, t: ab, pt: {} });
      o.pt[t] = [r3(r.POSS_PCT), r3(r.PPP), Math.round(r.POSS), r3(r.PERCENTILE)];
    }
    if (pp && out.league[t]) out.league[t].offPpp = r3(ps / pp);
  }
  return out;
}
