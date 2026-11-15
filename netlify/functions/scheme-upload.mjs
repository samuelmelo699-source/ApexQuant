// POST /api/scheme-upload — receives NBA.com play-type data from the owner's PC (tools/windows/nba-playtypes.ps1).
// Locked with the SCHEME_UPLOAD_TOKEN environment variable (set in Netlify; the same value is saved on the PC). No Odds API.
import crypto from 'node:crypto';
import { store, json } from './_shared.mjs';
import { parseNbaPlaytypes, NBA_PT } from './_scheme.mjs';
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const want = process.env.SCHEME_UPLOAD_TOKEN;
  if (!want || want.length < 16) return json({ error: 'upload not configured (set SCHEME_UPLOAD_TOKEN in Netlify)' }, 503);
  if (!same(req.headers.get('x-upload-token') || '', want)) return json({ error: 'bad token' }, 401);
  const text = await req.text();
  if (text.length > 5e6) return json({ error: 'too large' }, 413);
  let raw; try { raw = JSON.parse(text); } catch { return json({ error: 'bad json' }, 400); }
  const d = parseNbaPlaytypes(raw), nT = Object.keys(d.teams).length, nP = Object.keys(d.players).length, types = Object.keys(d.league);
  if (nT < 20 || types.length < NBA_PT.length - 2) return json({ error: 'incomplete data, not saved', teams: nT, players: nP, types }, 422);
  await (await store()).setJSON('scheme/nbapt', d);
  return json({ ok: true, teams: nT, players: nP, types: types.length, season: d.season, at: d.built });
};
export const config = { path: '/api/scheme-upload', rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
