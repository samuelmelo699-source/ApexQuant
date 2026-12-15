// NBA positions from NBA.com's own box scores (owner, Dec 15 2026: "when ESPN and NBA are conflicting … go to NBA data",
// e.g. Wembanyama / Holmgren, whom ESPN's roster lists as F). Every final game's box score names each STARTER's spot
// (PG / SG / SF / PF / C); we count each player's starts per spot this season. Free public CDN files, no key, 0 Odds API.
// Blobs: nba/pos = { season, t, done: [gameId], p: { normName: { n, id, tm, c: {POS: starts}, last: {pos, g} } }, why? }
//        nba/pos-sched = { t, season, finals: [gameId] }   (schedule re-read every 2 h)
import { getJSON } from './_shared.mjs';

const SCHED = 'https://cdn.nba.com/static/json/staticData/scheduleLeagueV2.json';
const BOX = id => `https://cdn.nba.com/static/json/liveData/boxscore/boxscore_${id}.json`;
const POS5 = ['PG', 'SG', 'SF', 'PF', 'C'];
// look like a visit from nba.com's own pages (stats.nba.com refuses bare requests; the CDN may too)
const HDR = { accept: 'application/json, text/plain, */*', 'accept-language': 'en-US,en;q=0.9', referer: 'https://www.nba.com/', origin: 'https://www.nba.com',
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36' };

export const normName = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, '').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();

async function getJ(url, ms) {
  const r = await fetch(url, { headers: HDR, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

// regular season (002), NBA Cup knockout (006) and playoffs (004); finished games only (gameStatus 3)
async function finals(st) {
  const c = await getJSON(st, 'nba/pos-sched', null);
  if (c && Date.now() - c.t < 2 * 3600e3) return c;
  const d = await getJ(SCHED, 15000), L = d?.leagueSchedule || {};
  const out = [];
  for (const day of L.gameDates || []) for (const g of day.games || []) if (/^00[246]/.test(String(g.gameId)) && +g.gameStatus === 3) out.push(String(g.gameId));
  const v = { t: Date.now(), season: String(L.seasonYear || ''), finals: out };
  await st.setJSON('nba/pos-sched', v);
  return v;
}

function addBox(P, box, gid) {
  const G = box?.game || {};
  for (const T of [G.homeTeam, G.awayTeam]) {
    const tm = String(T?.teamTricode || '');
    for (const pl of T?.players || []) {
      const pos = String(pl.position || '').toUpperCase();
      if (String(pl.starter) !== '1' || !POS5.includes(pos)) continue;
      const name = pl.name || `${pl.firstName || ''} ${pl.familyName || ''}`, k = normName(name);
      if (!k) continue;
      const e = (P[k] ||= { n: name, id: String(pl.personId || ''), tm, c: {}, last: null });
      e.c[pos] = (e.c[pos] || 0) + 1; e.tm = tm; e.n = name;
      if (!e.last || String(gid) > String(e.last.g)) e.last = { pos, g: String(gid) };
    }
  }
}

// Read up to `maxGames` new finals (6 at a time) within `budgetMs`; safe to call often (does nothing when up to date).
export async function nbaPosUpdate(st, { maxGames = 60, budgetMs = 22000 } = {}) {
  const t0 = Date.now();
  let S = await getJSON(st, 'nba/pos', null);
  let F;
  try { F = await finals(st); }
  catch (e) { S = { ...(S || { done: [], p: {} }), why: 'schedule: ' + (e?.name === 'TimeoutError' ? 'timeout' : String(e?.message || e)).slice(0, 60), checked: Date.now() }; await st.setJSON('nba/pos', S); return S; }
  if (!S || (F.season && S.season !== F.season)) S = { season: F.season, t: 0, done: [], p: {} };
  const done = new Set(S.done), todo = F.finals.filter(id => !done.has(id)).slice(0, maxGames);
  let ok = 0, bad = 0, why = '';
  for (let i = 0; i < todo.length && Date.now() - t0 < budgetMs; i += 6) {
    await Promise.all(todo.slice(i, i + 6).map(async id => {
      try { addBox(S.p, await getJ(BOX(id), 8000), id); S.done.push(id); ok++; }
      catch (e) { bad++; why = (e?.name === 'TimeoutError' ? 'timeout' : String(e?.message || e)).slice(0, 60); }
    }));
  }
  S.checked = Date.now();
  if (ok) S.t = Date.now();
  S.why = bad && !ok ? 'box scores: ' + why : undefined;
  S.left = Math.max(0, F.finals.length - S.done.length);
  await st.setJSON('nba/pos', S);
  return S;
}

// what the browser needs: name → most-started spot, counts and team
export function nbaPosPublic(S) {
  const players = {};
  for (const [k, e] of Object.entries(S?.p || {})) players[k] = { n: e.n, tm: e.tm, c: e.c, last: e.last?.pos || null };
  return { season: S?.season || '', t: S?.t || 0, games: S?.done?.length || 0, left: S?.left ?? null, why: S?.why || null, players };
}
