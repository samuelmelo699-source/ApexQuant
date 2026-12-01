// Payments: Whop (owner's pick, Dec 1 2026). A buyer gets a license key in their Whop orders (the product needs Whop's
// "Software" app so memberships carry a license_key) and signs in to the site with it. The server looks the key up:
//   GET https://api.whop.com/api/v1/memberships/{license key}   (Authorization: Bearer WHOP_API_KEY, permission member:basic:read)
// status trialing / active / past_due (grace after a failed charge) / completed (one-time) = access; canceled / expired = none.
// No webhooks needed: /api/access/me re-checks a member with Whop every 12 h and as soon as the paid period ends.
const OK = new Set(['trialing', 'active', 'past_due', 'completed']);
const GRACE_MS = 2 * 864e5;   // past_due / just-renewed members: don't lock them out the minute the period rolls over
export async function verifyWithProvider(key) {
  const k = process.env.WHOP_API_KEY; if (!k) return null;
  key = String(key || '').trim(); if (!/^[\w-]{6,80}$/.test(key)) return { active: false, source: 'whop' };
  const r = await fetch(`https://api.whop.com/api/v1/memberships/${encodeURIComponent(key)}`, { headers: { authorization: `Bearer ${k}`, accept: 'application/json' } });
  if (r.status === 404 || r.status === 403) return { active: false, source: 'whop' };
  if (!r.ok) throw new Error(`Whop ${r.status}`);
  const m = await r.json();
  const prod = process.env.WHOP_PRODUCT_ID;
  const active = OK.has(m.status) && (!prod || m.product_id === prod);
  const end = m.expires_at || m.current_period_end || null;
  return { active, source: 'whop', plan: process.env.WHOP_PLAN_ANNUAL && m.variant_id === process.env.WHOP_PLAN_ANNUAL ? 'annual' : m.status === 'trialing' ? 'trial' : 'monthly',
           expires: end ? new Date(Date.parse(end) + GRACE_MS).toISOString() : null, status: m.status, name: m.member?.username || m.member?.name || '' };
}
