// Abuse brakes shared by the API functions (on top of Netlify's own per-IP rateLimit in each function's config).
// Counters live in Netlify Blobs (strong consistency) so they hold across every server instance.
import crypto from 'node:crypto';
import { store } from './_shared.mjs';
export const ip = req => req.headers.get('x-nf-client-connection-ip') || req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown';
export const hash = s => crypto.createHash('sha256').update(String(s)).digest('base64url').slice(0, 22);
// constant-time compare for passwords/tokens
export const sameSecret = (a, b) => { const x = crypto.createHash('sha256').update(String(a)).digest(), y = crypto.createHash('sha256').update(String(b)).digest(); return crypto.timingSafeEqual(x, y) && String(a) === String(b); };
async function st() { return globalThis.__AQ_STORE__ || (await import('@netlify/blobs')).getStore({ name: 'apexquant', consistency: 'strong' }); }
// fixed-window counter: add `cost` to bucket/key for the current window; { ok, n, limit } (ok=false once over the limit)
export async function count(bucket, key, limit, windowMs, cost = 1) {
  const w = Math.floor(Date.now() / windowMs), k = `guard/${bucket}/${hash(key)}`;
  try {
    const s = await st(); const cur = await s.get(k, { type: 'json' }).catch(() => null);
    const n = (cur && cur.w === w ? cur.n : 0) + cost;
    if (cost) await s.setJSON(k, { w, n });
    return { ok: n <= limit, n, limit };
  } catch { return { ok: true, n: 0, limit }; }   // storage trouble never blocks the site
}
// read without adding
export const peek = (bucket, key, limit, windowMs) => count(bucket, key, limit, windowMs, 0);
// Per-IP limits that Netlify enforces before a function even runs (all plans) are written as plain objects in each
// function's `config.rateLimit` (Netlify reads that config without running the code, so it must stay a literal).
