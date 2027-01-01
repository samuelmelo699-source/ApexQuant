// /api/access          GET  → { paywall, plans, proViews }  (the page asks this once at start; paywall:false = all free)
// /api/access/login    POST { key } → { token, plan, expires }   starts a new session: any other device gets signed out
// /api/access/me       GET  (header x-access) → { ok, plan, expires } or 401 { reason }   ("elsewhere" = signed in on another device)
// /api/access/account  GET → the signed-in member's plan, renewal, devices; POST → his own key
// /api/access/logout   POST (header x-access) → ends this session
// login and me set an HttpOnly cookie with the same token (it unlocks /api/pro.js); logout and a refused me clear it
// /api/access/admin    POST (header x-admin-token = ACCESS_ADMIN_TOKEN)
//      { action: 'add', key, plan: 'monthly'|'annual'|'comp', days?, name? }   add or extend a member (days → expiry)
//      { action: 'revoke', key }   { action: 'get', key }   { action: 'reset', key }  (signs every device out)
//      { action: 'list' } every member (hash id, name, plan, status, expiry, devices, last login, key's last 4); revoke/reset/get/editor/add also take { id } in place of key
//      { action: 'rename', id, name }   set a member's name exactly as typed (empty = clear, Whop's name comes back); never overwritten by Whop
//      { action: 'reveal', id } the key itself (kept encrypted, ek; Whop keys from lk); keys made before Dec 14 2026 show up after their next sign-in
//      { action: 'delete', id, force? }   remove a member record for good (never an admin key or your own; an active key needs force)
//      { action: 'purge', days = 30, dry? }   delete every non-admin key that's been off (expired / revoked) with no sign-in for `days` days; dry = just count
//      { action: 'trace', code }   who a leaked copy of the PRO code belongs to (code = the watermark found in it)
// Brakes: sign-in 10 tries / 10 min per IP; admin 5 wrong passwords / 15 min per IP (and 30 site-wide per hour)
// lock the admin endpoint for everyone. ACCESS_ADMIN_TOKEN must be 24+ characters or the admin endpoint stays shut.
import { json, sameSite } from './_shared.mjs';
import { paywallOn, plans, PRO_VIEWS, sha, sign, unsign, whoIs, getMember, putMember, activeNow, newSid, setCookie, cookieTok, members, memberKey, addSid, dropSid, memberSids, isEditor, isAdmin, isLineupOwner, sealKey, openKey, MAX_DEVICES } from './_access.mjs';
import { verifyWithProvider, whopNameForKey } from './_billing.mjs';
import { ip, count, peek, sameSecret } from './_guard.mjs';
const SESSION_DAYS = 30;
// Third failed charge (owner, Dec 17 2026): the key is revoked for good. `blocked` stops Whop's own "still past due / active" answer from
// switching it back on at the next sign-in or re-check; only the admin page's "+ time" (action 'add') clears it.
function cutOff(m, v) {
  m.status = 'revoked'; m.blocked = { at: new Date().toISOString(), reason: 'payment_failed', fails: v.fails || 0 };
  delete m.sid; m.sids = []; m.checked = new Date().toISOString();
}
// re-check a Whop member's license key (kept server-side, encrypted-at-rest by Netlify Blobs) and update the member
async function recheck(req, w) {
  const tok = req.headers.get('x-access') || cookieTok(req); let p = null; try { p = await unsign(tok); } catch {}
  const m = p?.m && await getMember(p.m); if (!m || m.source !== 'whop' || !m.lk) return w;
  if (m.blocked) return w;   // revoked after failed payments: stays off until an admin adds time
  const v = await verifyWithProvider(m.lk).catch(() => null); if (!v) return w;   // Whop unreachable: keep what we had
  if (v.cut) { cutOff(m, v); await putMember(p.m, m); return whoIs(req); }
  Object.assign(m, { status: v.active ? 'active' : 'inactive', plan: v.plan || m.plan, expires: v.expires || null, checked: new Date().toISOString(), pastDue: !!v.pastDue, fails: v.fails || 0, periodEnd: v.periodEnd || null, canceling: !!v.canceling, manage: v.manage || null });
  if (!m.nameSet && v.name) m.name = v.name;   // Whop name, unless an admin set one by hand
  await putMember(p.m, m);
  return whoIs(req);
}
const tries = new Map();   // light brute-force brake per instance: 10 sign-in attempts / 10 min / IP
export default async (req) => {
  const url = new URL(req.url), what = url.pathname.replace(/^.*\/api\/access\/?/, '');
  if (!what) return json({ paywall: paywallOn(), plans: plans(), proViews: PRO_VIEWS, oneDevice: true });
  if (!sameSite(req)) return json({ error: 'forbidden' }, 403);
  if (what === 'login' && req.method === 'POST') {
    if (!paywallOn()) return json({ error: 'paywall_off' }, 400);
    const who = ip(req), now = Date.now(), t = (tries.get(who) || []).filter(x => now - x < 600e3);
    if (t.length >= 10) return json({ error: 'too_many_tries' }, 429); t.push(now); tries.set(who, t);
    if (!(await count('login', who, 10, 600e3)).ok) return json({ error: 'too_many_tries' }, 429);   // across all server instances
    const { key } = await req.json().catch(() => ({}));
    if (!key || String(key).trim().length < 6) return json({ error: 'missing_key' }, 400);
    const id = await sha(key);
    let m = await getMember(id);
    if (m?.blocked) return json({ error: 'inactive' }, 401);   // revoked after failed payments
    if (!activeNow(m)) {   // not in our list (or lapsed): ask the payment provider, if one is connected
      const v = await verifyWithProvider(String(key).trim()).catch(() => null);
      if (v?.cut && m) { cutOff(m, v); await putMember(id, m); return json({ error: 'inactive' }, 401); }
      if (v?.active) { m = { ...(m || {}), periodEnd: v.periodEnd || null, canceling: !!v.canceling, manage: v.manage || null, plan: v.plan || 'monthly', status: 'active', expires: v.expires || null, source: v.source, name: m?.nameSet ? m.name : (v.name || m?.name || ''), lk: v.source === 'whop' ? String(key).trim() : undefined, checked: new Date().toISOString(), pastDue: !!v.pastDue, fails: v.fails || 0 }; }
    }
    if (!activeNow(m)) return json({ error: m ? 'inactive' : 'unknown_key' }, 401);
    if (!m.ek && !m.lk) { try { m.ek = await sealKey(key); } catch {} }   // older keys become revealable on their next sign-in
    const sid = newSid(); addSid(m, sid); m.lastLogin = new Date().toISOString(); m.logins = (m.logins || 0) + 1;
    await putMember(id, m);
    const token = await sign({ m: id, s: sid, iat: now, exp: now + SESSION_DAYS * 864e5 });
    return json({ token, plan: m.plan, expires: m.expires || null, name: m.name || '' }, 200, { 'set-cookie': setCookie(token, SESSION_DAYS) });
  }
  if (what === 'me') {
    if (!paywallOn()) return json({ ok: true, plan: 'free_for_all' });
    let w = await whoIs(req);
    // Whop members: ask Whop again every 12 h (every hour while a renewal is past due), and right away once the paid period ran out (renewal / cancel / refund)
    if (!w.ok && w.reason === 'inactive' || w.ok && w.member.source === 'whop' && Date.now() - Date.parse(w.member.checked || 0) > (w.member.pastDue ? 3600e3 : 12 * 3600e3)) w = await recheck(req, w);
    // keep the cookie in step with the token the page holds (it's what unlocks /api/pro.js); drop a stale one
    const tok = req.headers.get('x-access') || cookieTok(req);
    return w.ok ? json({ ok: true, plan: w.member.plan, expires: w.member.expires || null, name: w.member.name || '', editor: isEditor(w.member), admin: isAdmin(w.member), lineup: isLineupOwner(w.member) }, 200, { 'set-cookie': setCookie(tok, SESSION_DAYS) })
      : json({ ok: false, reason: w.reason }, 401, cookieTok(req) ? { 'set-cookie': setCookie('') } : {});
  }
  // My account (owner, Dec 21 2026): the signed-in member's own plan, renewal, devices and, on POST, his own key.
  // Only ever the key of the session that asks; nothing about anyone else.
  if (what === 'account') {
    if (!paywallOn()) return json({ ok: false, reason: 'paywall_off' });
    const w = await whoIs(req); if (!w.ok) return json({ ok: false, reason: w.reason }, 401);
    const m = w.member;
    if (req.method === 'POST') {
      const k = m.lk || (m.ek && await openKey(m.ek).catch(() => null));
      return k ? json({ key: k }, 200, { 'cache-control': 'no-store' }) : json({ error: 'not_saved' }, 404);
    }
    return json({ ok: true, name: m.name || '', plan: m.plan || '', source: m.source || '', expires: m.expires || null,
      pastDue: !!m.pastDue, devices: memberSids(m).length, maxDevices: isAdmin(m) ? null : MAX_DEVICES(),
      hasKey: !!(m.lk || m.ek), whop: m.source === 'whop',
      periodEnd: m.periodEnd || null, canceling: !!m.canceling, manage: m.manage || null }, 200, { 'cache-control': 'no-store' });
  }
  if (what === 'logout' && req.method === 'POST') {
    const w = await whoIs(req); if (w.ok) { const p = await unsign(req.headers.get('x-access') || cookieTok(req)).catch(() => null); dropSid(w.member, p?.s); await putMember(w.id, w.member); }
    return json({ ok: true }, 200, { 'set-cookie': setCookie('') });
  }
  if (what === 'admin' && req.method === 'POST') {
    const adm = process.env.ACCESS_ADMIN_TOKEN, who = ip(req);
    // tolerate copy/paste slips: spaces and the console's surrounding quotes, on either side
    const clean = s => String(s || '').trim().replace(/^['"`]+|['"`]+$/g, '').trim();
    const sent = clean(req.headers.get('x-admin-token'));
    // a signed-in admin key needs no password (owner, Dec 12 2026); with no password sent and no admin session, say so
    // without counting it as a wrong try, so the admin page can ask first
    const sess = sent ? null : await whoIs(req);
    if (!sent && !(sess?.ok && isAdmin(sess.member))) return json({ error: 'not_admin', reason: sess?.ok ? 'not_admin_key' : sess?.reason }, 403);
    if (sent && (!adm || adm.length < 24)) return json({ error: 'admin not configured (ACCESS_ADMIN_TOKEN needs 24+ characters)' }, 503);
    if (sent && ((await peek('admin', who, 5, 900e3)).n >= 5 || (await peek('admin', 'site', 30, 3600e3)).n >= 30)) return json({ error: 'locked, try later' }, 429);
    if (sent && !sameSecret(sent, clean(adm))) {
      await Promise.all([count('admin', who, 5, 900e3), count('admin', 'site', 30, 3600e3)]);
      // lengths only (never the token): a pair of UUIDs is 72 characters
      return json({ error: 'forbidden', sentLength: sent.length, savedLength: clean(adm).length }, 403);
    }
    const b = await req.json().catch(() => ({}));
    if (b.action === 'trace') {
      const id = b.code && await (await members()).get(`wm/${String(b.code).replace(/[^\w-]/g, '')}`, { type: 'json' }).catch(() => null);
      const m = id && await getMember(id.id);
      return json({ found: !!m, member: m ? { name: m.name || '', plan: m.plan, status: m.status, expires: m.expires || null, lastLogin: m.lastLogin || null, logins: m.logins || 0, servedAt: id.at } : null });
    }
    // admin page (owner, Dec 12 2026: /admin.html): every member, newest first. Keys themselves are never stored (only their hash),
    // so rows carry the hash id (actions below accept it in place of the key) and the key's last 4 (hint) for admin-made keys.
    if (b.action === 'list') {
      const st = await members(), { blobs = [] } = await st.list({ prefix: 'members/' });
      const out = [], raw = [];
      for (let i = 0; i < blobs.length && i < 2000; i += 25)
        raw.push(...(await Promise.all(blobs.slice(i, i + 25).map(async x => [x.key.slice(8), await st.get(x.key, { type: 'json' }).catch(() => null)]))).filter(x => x[1]));
      // Whop members saved before names were read (owner, Dec 16 2026): look their name up once (up to 30 per load), keep it
      const miss = raw.filter(([, m]) => m.source === 'whop' && !m.nameSet && !String(m.name || '').trim() && m.lk && !(m.nameTry && Date.now() - Date.parse(m.nameTry) < 6 * 3600e3)).slice(0, 30);
      for (let i = 0; i < miss.length; i += 6) await Promise.all(miss.slice(i, i + 6).map(async ([mid, m]) => {
        const n = await whopNameForKey(m.lk).catch(() => ''); if (n) { m.name = n; delete m.nameTry; } else m.nameTry = new Date().toISOString();
        await putMember(mid, m).catch(() => {});
      }));
      for (const [mid, m] of raw) out.push({ id: mid, name: m.name || '', nameSet: !!m.nameSet, plan: m.plan || '', status: m.status || '', source: m.source || '', expires: m.expires || null,
        active: activeNow(m), devices: memberSids(m).length, lastLogin: m.lastLogin || null, logins: m.logins || 0, editor: isEditor(m), admin: isAdmin(m), hint: m.hint || '', made: m.made || null, blocked: m.blocked?.reason || '', fails: m.blocked?.fails ?? m.fails ?? 0, has: !!(m.ek || m.lk) });
      out.sort((a, b) => String(b.made || b.lastLogin || '').localeCompare(String(a.made || a.lastLogin || '')));
      return json({ members: out });
    }
    // delete keys to keep the list short (owner, Dec 19 2026: "delete keys off the site … so inactive users are not taking up a lot of the space").
    // Admin keys are never deleted (remove admin first), and a Whop buyer who is still paying can sign in again with his key (a new record).
    const lastSeen = m => Math.max(...[m.lastLogin, m.expires, m.made, m.blocked?.at, m.checked].map(x => Date.parse(x || '') || 0));
    if (b.action === 'purge') {
      const days = Math.max(7, Math.min(365, Number(b.days) || 30)), cut = Date.now() - days * 864e5;
      const st = await members(), { blobs = [] } = await st.list({ prefix: 'members/' }), del = [];
      for (let i = 0; i < blobs.length && i < 4000; i += 25)
        for (const [k, m] of await Promise.all(blobs.slice(i, i + 25).map(async x => [x.key, await st.get(x.key, { type: 'json' }).catch(() => null)])))
          if (m && !activeNow(m) && !isAdmin(m) && lastSeen(m) < cut && k.slice(8) !== sess?.id) del.push([k, m.name || '']);
      if (!b.dry) for (let i = 0; i < del.length; i += 25) await Promise.all(del.slice(i, i + 25).map(([k]) => st.delete(k).catch(() => {})));
      return json({ ok: true, dry: !!b.dry, days, n: del.length, names: del.slice(0, 40).map(x => x[1] || '(no name)') });
    }
    if (!b.key && !b.id) return json({ error: 'missing_key' }, 400);
    const id = b.key ? await sha(b.key) : String(b.id).replace(/[^\w-]/g, '').slice(0, 40); let m = await getMember(id);
    if (!b.key && !m) return json({ error: 'no_member' }, 404);
    if (b.action === 'get') return json({ member: m ? { ...m, sid: undefined, sids: undefined, ek: undefined, devices: memberSids(m).length, lk: m.lk ? 'set' : undefined } : null });
    if (b.action === 'reveal') { const k = m?.lk || (m?.ek && await openKey(m.ek)); return k ? json({ key: k }) : json({ error: 'not_saved' }, 404); }
    if (b.action === 'delete') {
      if (!m) return json({ ok: true, gone: true });
      if (isAdmin(m)) return json({ error: 'is_admin' }, 409);
      if (sess?.id === id) return json({ error: 'own_key' }, 409);
      if (activeNow(m) && !b.force) return json({ error: 'active' }, 409);
      await (await members()).delete(memberKey(id)); return json({ ok: true });
    }
    if (b.action === 'revoke') { if (m) { m.status = 'revoked'; delete m.sid; m.sids = []; await putMember(id, m); } return json({ ok: true }); }
    if (b.action === 'reset') { if (m) { delete m.sid; m.sids = []; await putMember(id, m); } return json({ ok: true }); }
    // lineup editor (owner, Dec 7 2026): this key's manual lineup picks / status changes apply to the whole site
    if (b.action === 'admin') { if (!m) return json({ error: 'no_member' }, 404); m.admin = b.on !== false; await putMember(id, m); return json({ ok: true, admin: isAdmin(m) }); }
    if (b.action === 'editor') { if (!m) return json({ error: 'no_member' }, 404); m.admin = b.on !== false; delete m.editor; await putMember(id, m); return json({ ok: true, admin: isAdmin(m) }); }   // old name for 'admin'
    // edit a member's name from the admin page (owner, Dec 16 2026): saved exactly as typed (casing kept), and never overwritten by
    // Whop afterwards (nameSet). Admin status is pinned first, because hand-made keys named Jawad / Melo / Shuzon are admins by name.
    if (b.action === 'rename') {
      if (!m) return json({ error: 'no_member' }, 404);
      const nm = String(b.name ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 60);
      if (m.admin === undefined) m.admin = isAdmin(m);
      m.name = nm; if (nm) m.nameSet = true; else { delete m.nameSet; delete m.nameTry; }
      await putMember(id, m); return json({ ok: true, name: m.name, nameSet: !!m.nameSet, admin: isAdmin(m) });
    }
    if (b.action === 'add') {
      const base = m?.expires && Date.parse(m.expires) > Date.now() ? Date.parse(m.expires) : Date.now();
      if (m?.blocked) { m = { ...m }; delete m.blocked; delete m.fails; delete m.pastDue; }   // an admin adding time lifts a payment-failure revoke
      m = { ...(m || {}), plan: b.plan || m?.plan || 'comp', status: 'active', name: b.name || m?.name || '', nameSet: b.name ? true : m?.nameSet, source: m?.source || 'admin',
            made: m?.made || new Date().toISOString(), hint: m?.hint || (b.key ? String(b.key).trim().slice(-4) : ''), ek: m?.ek || (b.key ? await sealKey(b.key).catch(() => undefined) : undefined),
            expires: b.days ? new Date(base + b.days * 864e5).toISOString() : (b.plan === 'comp' ? null : m?.expires || null) };
      await putMember(id, m); return json({ ok: true, member: { ...m, sid: undefined, sids: undefined, ek: undefined } });
    }
    return json({ error: 'bad_action' }, 400);
  }
  return json({ error: 'not_found' }, 404);
};
export const config = { path: ['/api/access', '/api/access/*'], rateLimit: { windowLimit: 40, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
