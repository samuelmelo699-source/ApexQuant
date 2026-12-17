// POST /api/mlb-upload — receives the MLB data job's tables (tools/mlb/build_mlb.py, GitHub Action mlb-data) and saves
// them in Blobs mlb/v1. Locked with SCHEME_UPLOAD_TOKEN (the same secret the NBA play-type upload uses). No Odds API.
import crypto from 'node:crypto';
import { store, json } from './_shared.mjs';
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const want = process.env.SCHEME_UPLOAD_TOKEN;
  if (!want || want.length < 16) return json({ error: 'upload not configured (set SCHEME_UPLOAD_TOKEN in Netlify)' }, 503);
  if (!same(req.headers.get('x-upload-token') || '', want)) return json({ error: 'bad token' }, 401);
  const text = await req.text(); if (text.length > 15e6) return json({ error: 'too large' }, 413);
  let d; try { d = JSON.parse(text); } catch { return json({ error: 'bad json' }, 400); }
  const tables = Object.keys(d?.data || {}); if (!tables.length) return json({ error: 'no tables' }, 422);
  await (await store()).setJSON('mlb/v1', { ...d, at: Date.now() });
  return json({ ok: true, season: d.season, tables, errors: d.errors || {} });
};
export const config = { path: '/api/mlb-upload' };
