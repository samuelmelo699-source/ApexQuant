// Payments: Whop (owner's pick, Dec 1 2026). A buyer gets a license key in their Whop orders (the product needs Whop's
// "Software" app so memberships carry a license_key) and signs in to the site with it. The server looks the key up:
//   GET https://api.whop.com/api/v1/memberships/{license key}   (Authorization: Bearer WHOP_API_KEY, permission member:basic:read)
// status trialing / active / past_due (grace after a failed charge) / completed (one-time) = access; canceled / expired = none.
// No webhooks needed: /api/access/me re-checks a member with Whop every 12 h and as soon as the paid period ends.
// ModelCitizen PRO on Whop (Dec 1 2026): product prod_FeJ56qNNFnHkj, monthly plan_hrYB4zXf0q9Nq ($9.99), yearly plan_le7C6v0z2LZxs ($79), both 3-day trial (was 1-day until Dec 7 2026)
const PRODUCT = () => process.env.WHOP_PRODUCT_ID || 'prod_FeJ56qNNFnHkj', ANNUAL = () => process.env.WHOP_PLAN_ANNUAL || 'plan_le7C6v0z2LZxs';
const OK = new Set(['trialing', 'active', 'past_due', 'completed']);
const GRACE_MS = 2 * 864e5;   // past_due / just-renewed members: don't lock them out the minute the period rolls over
export async function verifyWithProvider(key) {
  const k = process.env.WHOP_API_KEY; if (!k) return null;
  key = String(key || '').trim(); if (!/^[\w-]{6,80}$/.test(key)) return { active: false, source: 'whop' };
  const r = await fetch(`https://api.whop.com/api/v1/memberships/${encodeURIComponent(key)}`, { headers: { authorization: `Bearer ${k}`, accept: 'application/json' } });
  if (r.status === 404 || r.status === 403) return { active: false, source: 'whop' };
  if (!r.ok) throw new Error(`Whop ${r.status}`);
  const m = await r.json();
  const prod = PRODUCT();
  const active = OK.has(m.status) && (!prod || m.product_id === prod);
  const end = m.expires_at || m.current_period_end || null;
  return { active, source: 'whop', plan: m.variant_id === ANNUAL() ? 'annual' : m.status === 'trialing' ? 'trial' : 'monthly',
           expires: end ? new Date(Date.parse(end) + GRACE_MS).toISOString() : null, status: m.status, name: await whopNameOf(m, k).catch(() => '') };
}
// The buyer's name (owner, Dec 16 2026: Whop members showed "(no name)"): the membership object carries the buyer under `user`
// ({name, username}) in current API versions, but some versions only give user_id / member_id. Name first, then username; then
// Whop's member record (display_name = name, else username) and the user's public profile. Empty only if Whop has neither.
const pickName = (...xs) => xs.map(x => typeof x === 'string' ? x.trim() : '').find(Boolean) || '';
async function whopGet(path, k) {
  const r = await fetch(`https://api.whop.com/api/v1/${path}`, { headers: { authorization: `Bearer ${k}`, accept: 'application/json' } });
  return r.ok ? r.json() : null;
}
export async function whopNameOf(m, k = process.env.WHOP_API_KEY) {
  let n = pickName(m?.user?.name, m?.user?.username, m?.member?.display_name, m?.member?.user?.name, m?.member?.user?.username, m?.member?.name, m?.member?.username);
  if (n || !k) return n;
  const mid = m?.member_id || (typeof m?.member?.id === 'string' ? m.member.id : null), uid = m?.user_id || m?.user?.id;
  if (mid) { const x = await whopGet(`members/${encodeURIComponent(mid)}`, k).catch(() => null); n = pickName(x?.display_name, x?.user?.name, x?.user?.username); if (n) return n; }
  if (uid) { const x = await whopGet(`users/${encodeURIComponent(uid)}`, k).catch(() => null); n = pickName(x?.name, x?.username); }
  return n;
}
// name only, from a license key (admin list backfill for members saved before names were read)
export async function whopNameForKey(key) {
  const k = process.env.WHOP_API_KEY; if (!k || !key) return '';
  const m = await whopGet(`memberships/${encodeURIComponent(String(key).trim())}`, k).catch(() => null);
  return m ? whopNameOf(m, k).catch(() => '') : '';
}
