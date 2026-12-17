// POST /api/nba-extra-upload — receives NBA.com's extra stats from the owner's PC (tools/windows/nba-extra.ps1): advanced box
// (season + last 10), tracking, hustle, shot zones, defensive matchups. Keeps only the columns the site shows and saves
// them in Blobs nba/extra. Locked with SCHEME_UPLOAD_TOKEN. No Odds API. GET /api/nbaextra serves it.
import crypto from 'node:crypto';
import { store, json } from './_shared.mjs';
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const ID = ['PLAYER_ID', 'PLAYER_NAME', 'TEAM_ABBREVIATION', 'GP', 'MIN'];
export const NBAX_COLS = {
  adv: [...ID, 'OFF_RATING', 'DEF_RATING', 'NET_RATING', 'AST_PCT', 'OREB_PCT', 'DREB_PCT', 'REB_PCT', 'TM_TOV_PCT', 'EFG_PCT', 'TS_PCT', 'USG_PCT', 'PACE', 'PIE', 'POSS'],
  trk_Drives: ['PLAYER_ID', 'DRIVES', 'DRIVE_FGA', 'DRIVE_FG_PCT', 'DRIVE_PTS', 'DRIVE_AST', 'DRIVE_FTA', 'DRIVE_TOV'],
  trk_Passing: ['PLAYER_ID', 'PASSES_MADE', 'AST', 'SECONDARY_AST', 'POTENTIAL_AST', 'AST_PTS_CREATED', 'AST_TO_PASS_PCT'],
  trk_Possessions: ['PLAYER_ID', 'TOUCHES', 'FRONT_CT_TOUCHES', 'TIME_OF_POSS', 'AVG_SEC_PER_TOUCH', 'AVG_DRIB_PER_TOUCH', 'ELBOW_TOUCHES', 'POST_TOUCHES', 'PAINT_TOUCHES'],
  trk_Rebounding: ['PLAYER_ID', 'REB', 'REB_CONTEST', 'REB_CHANCES', 'REB_CHANCE_PCT', 'REB_CHANCE_DEFER', 'OREB_CHANCES', 'DREB_CHANCES'],
  trk_CatchShoot: ['PLAYER_ID', 'CATCH_SHOOT_FGA', 'CATCH_SHOOT_FG_PCT', 'CATCH_SHOOT_FG3A', 'CATCH_SHOOT_FG3_PCT', 'CATCH_SHOOT_PTS'],
  trk_PullUpShot: ['PLAYER_ID', 'PULL_UP_FGA', 'PULL_UP_FG_PCT', 'PULL_UP_FG3A', 'PULL_UP_FG3_PCT', 'PULL_UP_PTS'],
  hustle: ['PLAYER_ID', 'CONTESTED_SHOTS', 'CONTESTED_SHOTS_2PT', 'CONTESTED_SHOTS_3PT', 'DEFLECTIONS', 'CHARGES_DRAWN', 'SCREEN_ASSISTS', 'SCREEN_AST_PTS', 'LOOSE_BALLS_RECOVERED', 'BOX_OUTS', 'OFF_BOXOUTS', 'DEF_BOXOUTS']
};
NBAX_COLS.adv10 = NBAX_COLS.adv;
const ZONES = ['Restricted Area', 'In The Paint (Non-RA)', 'Mid-Range', 'Left Corner 3', 'Right Corner 3', 'Above the Break 3'];
export function table(raw, want) {   // leaguedash-style answer → {h, r} with the wanted columns that exist
  const rs = Array.isArray(raw?.resultSets) ? raw.resultSets[0] : raw?.resultSet || raw?.resultSets; if (!rs?.headers || !rs.rowSet) return null;
  const H = rs.headers.map(String), keep = want.filter(c => H.includes(c)), ix = keep.map(c => H.indexOf(c));
  return { h: keep, r: rs.rowSet.map(row => ix.map(i => row[i])) };
}
export function zones(raw, opp) {   // shot-location answer: nested headers; per row the zones' [FGM, FGA]
  const rs = raw?.resultSets; if (!rs?.rowSet || !Array.isArray(rs.headers)) return null;
  const top = rs.headers[0]?.columnNames || [], cols = rs.headers[1]?.columnNames || [];
  const first = cols.findIndex(c => /^(OPP_)?FGM$/.test(c)); if (first < 0) return null;
  const idI = cols.indexOf(opp ? 'TEAM_ID' : 'PLAYER_ID'), abI = cols.indexOf(opp ? 'TEAM_NAME' : 'TEAM_ABBREVIATION');
  return { z: ZONES, r: rs.rowSet.map(row => [row[idI], row[abI], ...ZONES.map(zn => { const k = top.indexOf(zn); return k < 0 ? null : [row[first + 3 * k], row[first + 3 * k + 1]]; })]) };
}
export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const want = process.env.SCHEME_UPLOAD_TOKEN;
  if (!want || want.length < 16) return json({ error: 'upload not configured (set SCHEME_UPLOAD_TOKEN in Netlify)' }, 503);
  if (!same(req.headers.get('x-upload-token') || '', want)) return json({ error: 'bad token' }, 401);
  const text = await req.text(); if (text.length > 6e6) return json({ error: 'too large' }, 413);
  let raw; try { raw = JSON.parse(text); } catch { return json({ error: 'bad json' }, 400); }
  const out = { season: raw.season, at: Date.now() }, got = [];
  for (const [k, cols] of Object.entries(NBAX_COLS)) { const t = raw[k] && table(raw[k], cols); if (t?.r?.length) { out[k] = t; got.push(k); } }
  for (const [k, opp] of [['zones', false], ['zonesOpp', true]]) { const t = raw[k] && zones(raw[k], opp); if (t?.r?.length) { out[k] = t; got.push(k); } }
  if (raw.matchups?.rows?.length) { out.matchups = { h: raw.matchups.cols, r: raw.matchups.rows }; got.push('matchups'); }
  if (!got.length) return json({ error: 'nothing readable, not saved' }, 422);
  await (await store()).setJSON('nba/extra', out);
  return json({ ok: true, season: raw.season, parts: got });
};
export const config = { path: '/api/nba-extra-upload' };
