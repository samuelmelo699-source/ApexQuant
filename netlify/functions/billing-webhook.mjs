// POST /api/billing-webhook → the payment provider's webhooks (new subscription, renewal, cancel, refund).
// Every call must carry a valid signature, so nobody can fake a "paid" message:
//   Standard Webhooks format (used by Whop, Svix and others): headers webhook-id, webhook-timestamp, webhook-signature
//   ("v1,<base64 HMAC-SHA256 of id.timestamp.body>"), secret in env BILLING_WEBHOOK_SECRET ("whsec_…" as the provider
//   gives it). Older than 5 minutes or already seen → refused (stops replays).
// Verified events go to handleProviderEvent() in _billing.mjs, which is still a stub until a provider is chosen.
import crypto from 'node:crypto';
import { json, store } from './_shared.mjs';
import { handleProviderEvent } from './_billing.mjs';
export function verifySignature(secret, id, ts, sigHeader, body, now = Date.now()) {
  if (!secret || !id || !ts || !sigHeader) return 'missing';
  if (!/^\d+$/.test(ts) || Math.abs(now / 1000 - +ts) > 300) return 'stale';
  const key = secret.startsWith('whsec_') ? Buffer.from(secret.slice(6), 'base64') : Buffer.from(secret);
  const want = crypto.createHmac('sha256', key).update(`${id}.${ts}.${body}`).digest();
  const ok = sigHeader.split(' ').some(p => { const [v, s] = p.split(','); if (v !== 'v1' || !s) return false; const got = Buffer.from(s, 'base64'); return got.length === want.length && crypto.timingSafeEqual(got, want); });
  return ok ? null : 'bad_signature';
}
export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const secret = process.env.BILLING_WEBHOOK_SECRET;
  if (!secret) return json({ error: 'billing provider not connected yet' }, 501);
  const body = await req.text(); if (body.length > 1e6) return json({ error: 'too large' }, 413);
  const id = req.headers.get('webhook-id'), bad = verifySignature(secret, id, req.headers.get('webhook-timestamp'), req.headers.get('webhook-signature'), body);
  if (bad) return json({ error: bad }, 401);
  const st = await store(), seenKey = `whk/${String(id).replace(/[^\w-]/g, '').slice(0, 80)}`;
  if (await st.get(seenKey).catch(() => null)) return json({ ok: true, duplicate: true });
  await st.setJSON(seenKey, { t: Date.now() });
  let event; try { event = JSON.parse(body); } catch { return json({ error: 'bad json' }, 400); }
  const r = await handleProviderEvent(event).catch(e => ({ handled: false, error: String(e.message || e) }));
  return json({ ok: true, ...r }, 200);
};
export const config = { path: '/api/billing-webhook', rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
