// Memberships (ModelCitizen PRO). Everything here is OFF until the Netlify env var PAYWALL_ON is "1".
//   PAYWALL_ON          "1" turns the paywall on (anything else: the whole site stays free, exactly as before)
//   ACCESS_SECRET       32+ random characters; signs sign-in tokens (required when the paywall is on; shorter = PRO stays locked)
//   ACCESS_ADMIN_TOKEN  24+ random characters; password for /api/access/admin (add, extend or revoke members by hand)
//   PRICE_MONTHLY / PRICE_ANNUAL          shown on the upgrade screen, e.g. "$9.99" / "$79"
//   TRIAL_TEXT          optional line under the prices, e.g. "3-day free trial" (the trial itself is set on the Whop plan)
//   WHOP_API_KEY        Whop company API key (Developer → API keys, permission member:basic:read); checks license keys
//   WHOP_PRODUCT_ID     optional prod_… id: only license keys of this product count
//   WHOP_PLAN_ANNUAL    optional plan_… id of the yearly plan (to label members 'annual')
//   CHECKOUT_URL_MONTHLY / CHECKOUT_URL_ANNUAL   the payment provider's checkout links (Whop, Stripe, …)
// Members are stored in Netlify Blobs under members/<sha256 of their access key>. A member signs in with the access key
// (a license key from the payment provider, or a code made with the admin endpoint). One device at a time: every sign-in
// starts a new session id, and tokens carrying an older session id are refused ("signed in on another device").
import { json } from './_shared.mjs';

export const paywallOn = () => process.env.PAYWALL_ON === '1';
const enc = new TextEncoder();
const b64u = buf => Buffer.from(buf).toString('base64url');
export const sha = async s => b64u(await crypto.subtle.digest('SHA-256', enc.encode(String(s).trim()))).slice(0, 32);
async function hmac(data) {
  const secret = process.env.ACCESS_SECRET; if (!secret || secret.length < 32) throw new Error('ACCESS_SECRET is not set (32+ random characters)');   // too short → every PRO check fails closed
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64u(await crypto.subtle.sign('HMAC', k, enc.encode(data)));
}
// 🔑 Reveal key (owner, Dec 14 2026: "make the admin keys tab have the keys visible … easier to share"): a key is kept
// encrypted (AES-GCM, key derived from ACCESS_SECRET) next to its hash so the admin page can show it again. Only admins can
// ask for it (/api/access/admin action 'reveal'); the plain key is never stored.
async function vaultKey() {
  const secret = process.env.ACCESS_SECRET; if (!secret || secret.length < 32) throw new Error('ACCESS_SECRET is not set');
  const raw = await crypto.subtle.digest('SHA-256', enc.encode(`${secret}|key-vault`));
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}
export async function sealKey(key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await vaultKey(), enc.encode(String(key).trim()));
  return `${b64u(iv)}.${b64u(ct)}`;
}
export async function openKey(ek) {
  const [iv, ct] = String(ek || '').split('.'); if (!iv || !ct) return null;
  try { return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: Buffer.from(iv, 'base64url') }, await vaultKey(), Buffer.from(ct, 'base64url'))); } catch { return null; }
}
const same = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
export async function sign(payload) { const body = b64u(enc.encode(JSON.stringify(payload))); return `${body}.${await hmac(body)}`; }
export async function unsign(token) {
  const [body, sig] = String(token || '').split('.'); if (!body || !sig) return null;
  if (!same(sig, await hmac(body))) return null;
  try { return JSON.parse(Buffer.from(body, 'base64url').toString()); } catch { return null; }
}
export async function members() {
  if (globalThis.__AQ_STORE__) return globalThis.__AQ_STORE__;
  const { getStore } = await import('@netlify/blobs');
  return getStore({ name: 'apexquant', consistency: 'strong' });   // a sign-in on one device must be seen at once by the others
}
export const memberKey = id => `members/${id}`;
export async function getMember(id) { try { return await (await members()).get(memberKey(id), { type: 'json' }); } catch { return null; } }
export async function putMember(id, m) { await (await members()).setJSON(memberKey(id), m); }
export const activeNow = m => !!m && m.status === 'active' && (!m.expires || Date.parse(m.expires) > Date.now());
// up to MAX_DEVICES signed-in devices per key (owner, Dec 2 2026: 3); a new sign-in past that signs out the oldest one
export const MAX_DEVICES = () => Math.max(1, +(process.env.MAX_DEVICES || 3) || 3);
// admin keys have no device limit (owner, Dec 18 2026); ADMIN_DEVICES is only a safety cap so the record can't grow forever
export const ADMIN_DEVICES = 100;
export const memberSids = m => Array.isArray(m?.sids) ? m.sids.map(x => x.s) : m?.sid ? [m.sid] : [];
export function addSid(m, s) {
  const list = Array.isArray(m.sids) ? m.sids : m.sid ? [{ s: m.sid, at: m.lastLogin || null }] : [];
  list.push({ s, at: new Date().toISOString() }); m.sids = list.slice(-(isAdmin(m) ? ADMIN_DEVICES : MAX_DEVICES())); delete m.sid;
}
export function dropSid(m, s) { m.sids = (Array.isArray(m.sids) ? m.sids : m.sid ? [{ s: m.sid }] : []).filter(x => x.s !== s); delete m.sid; }
export const newSid = () => b64u(crypto.getRandomValues(new Uint8Array(12)));
// read and check the caller's token: { ok, member, id } or { ok: false, reason }
// The token travels in the x-access header (API calls) and in an HttpOnly cookie, so the page's
// <script src="/api/pro.js"> (which can't send headers) can be served the PRO code too.
export const COOKIE = 'mc_acc';
export const cookieTok = req => (req.headers.get('cookie') || '').split(/;\s*/).map(c => c.split('=')).find(([k]) => k === COOKIE)?.[1] || '';
export const setCookie = (tok, days = 30) => `${COOKIE}=${tok}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${tok ? Math.round(days * 86400) : 0}`;
export async function whoIs(req) {
  const tok = req.headers.get('x-access') || cookieTok(req);
  if (!tok) return { ok: false, reason: 'signed_out' };
  let p; try { p = await unsign(tok); } catch { return { ok: false, reason: 'not_configured' }; }
  if (!p?.m || !p?.s) return { ok: false, reason: 'bad_token' };
  if (p.exp && p.exp < Date.now()) return { ok: false, reason: 'expired_session' };
  const m = await getMember(p.m);
  if (!m) return { ok: false, reason: 'no_member' };
  if (!activeNow(m)) return { ok: false, reason: 'inactive' };
  if (!memberSids(m).includes(p.s)) return { ok: false, reason: 'elsewhere' };   // pushed out by sign-ins on more than MAX_DEVICES other devices
  return { ok: true, member: m, id: p.m };
}
// site-wide lineup editors (owner, Dec 7 2026: "only Jawad, Melo and Shuzon's keys"): keys the owner made by hand
// (/api/access/admin, source 'admin') whose name starts with one of these, or any key flagged with the admin 'editor' action.
// Whop buyers can't match by name (their records are source 'whop').
export const LINEUP_EDITORS = ['jawad', 'melo', 'shuzon'];
// owner, Dec 12 2026: "we don't need it to be an editor, just the admin should cover both": lineup editing = admin (see isAdmin below)
export const isEditor = m => isAdmin(m);
// Player statuses and starters are set by Shuzon's key only and apply to everyone (Shuzon, Jan 1 2027). Other admins keep positions and minute limits.
export const isLineupOwner = m => isAdmin(m) && String(m.name || '').trim().toLowerCase().split(/[^a-z]+/)[0] === 'shuzon';
// site admins (owner, Dec 12 2026: "admin keys don't need to enter passwords … only visible for admin keys"): the same three
// hand-made keys by name, or any key flagged with the admin action 'admin' ({on: false} removes one, even a named one).
// A signed-in admin key can use /api/access/admin and /admin.html without the ACCESS_ADMIN_TOKEN password.
export const isAdmin = m => !!m && (m.admin === true || (m.admin !== false && m.source === 'admin' &&
  LINEUP_EDITORS.includes(String(m.name || '').trim().toLowerCase().split(/[^a-z]+/)[0])));
// 🤖 the cloud robot (tools/robot): a key the owner made by hand whose name starts with "Robot". Never an admin. It may only read, save
// predictions and Citizen Locks, and use odds already in the shared cache (odds.mjs; ROBOT_CREDITS_DAY lets it pull some itself).
export const isRobot = m => !!m && m.source === 'admin' && !isAdmin(m) && /^robot\b/i.test(String(m.name || '').trim());
export async function robotReq(req) { if (!paywallOn()) return false; const w = await whoIs(req); return w.ok && isRobot(w.member); }
// gate for paid endpoints: returns a Response to send back, or null when the caller may continue
export async function requirePro(req) {
  if (!paywallOn()) return null;
  const w = await whoIs(req);
  return w.ok ? null : json({ error: 'pro_required', reason: w.reason }, w.reason === 'signed_out' ? 402 : 401);
}
// what the upgrade screen shows
export const plans = () => ({
  // defaults = the Whop product set up Dec 1 2026 (ModelCitizen PRO); env vars override
  monthly: { price: process.env.PRICE_MONTHLY || '$9.99', url: process.env.CHECKOUT_URL_MONTHLY || 'https://whop.com/checkout/plan_hrYB4zXf0q9Nq' },
  annual: { price: process.env.PRICE_ANNUAL || '$79', url: process.env.CHECKOUT_URL_ANNUAL || 'https://whop.com/checkout/plan_le7C6v0z2LZxs' },
  trial: process.env.TRIAL_TEXT ?? '3-day free trial'
});
// Owner, Dec 1 2026: free trial (set on Whop's plan), then the WHOLE site is PRO. 'all' = every tab is locked for signed-out visitors.
export const PRO_VIEWS = 'all';
