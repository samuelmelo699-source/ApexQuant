import { requirePro, robotReq } from './_access.mjs';
// /api/push/* : phone alerts (Web Push). No env vars needed: the VAPID key pair is made on first use and kept in Blobs.
//   GET  key      → public key for subscribing
//   POST sub      { sub, prefs }  save/update a phone (prefs: sports[], sides, quietFrom, quietTo (ET hours), cap per day)
//   POST unsub    { endpoint }
//   POST test     { endpoint }    send a test alert to that phone
//   POST alert    { items: [{ id, sport, kind: 'total'|'side', title, body, url }] }  sent by an open copy of the site
//                 (the model runs in the browser); each id goes out once per day, filtered by every phone's prefs.
import { store, getJSON, keys, send, sendAlerts } from './_alerts.mjs';
import { sameSite, json } from './_shared.mjs';
export default async (req) => {
  const url = new URL(req.url), what = url.pathname.replace(/^.*\/api\/push\//, '');
  if (!sameSite(req)) return json({ error: 'forbidden' }, 403);
  { const g = await requirePro(req); if (g) return g; }   // PRO only when PAYWALL_ON=1 (else no-op)
  if (await robotReq(req)) return json({ error: 'robot' }, 403);
  const st = await store(), k = await keys(st);
  if (what === 'key') return json({ key: k.publicKey });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const body = await req.json().catch(() => ({}));
  const subs = await getJSON(st, 'push/subs', {});
  if (what === 'sub') {
    const s = body.sub; if (!s?.endpoint || !s?.keys?.p256dh) return json({ error: 'bad subscription' }, 400);
    const p = body.prefs || {};
    subs[s.endpoint] = { sub: s, t: Date.now(), prefs: { sports: Array.isArray(p.sports) ? p.sports.slice(0, 12).map(String) : ['NBA', 'NFL'], sides: Boolean(p.sides),
      quietFrom: Number.isInteger(p.quietFrom) ? p.quietFrom : null, quietTo: Number.isInteger(p.quietTo) ? p.quietTo : null, cap: Math.max(1, Math.min(30, +p.cap || 8)), ue: p.ue !== false, ueMin: Math.max(0, Math.min(95, +p.ueMin || 0)) } };
    if (Object.keys(subs).length > 200) return json({ error: 'too many phones' }, 400);
    await st.setJSON('push/subs', subs); return json({ ok: true, phones: Object.keys(subs).length });
  }
  if (what === 'unsub') { delete subs[body.endpoint]; await st.setJSON('push/subs', subs); return json({ ok: true }); }
  if (what === 'test') {
    const s = subs[body.endpoint]; if (!s) return json({ error: 'this phone isn\'t subscribed' }, 404);
    const r = await send(s.sub, { title: '🔔 ModelCitizens alerts are on', body: 'You\'ll get a ping when a bet hits the betting zone.', url: '/?view=slate' });
    return json({ ok: r === 'ok', result: r });
  }
  if (what === 'alert') {
    return json({ ok: true, ...await sendAlerts(st, body.items, subs) });
  }
  return json({ error: 'bad path' }, 400);
};
export const config = { path: '/api/push/*' };
