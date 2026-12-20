import { requirePro } from './_access.mjs';
// /api/push/* : phone alerts (Web Push). No env vars needed: the VAPID key pair is made on first use and kept in Blobs.
//   GET  key      → public key for subscribing
//   POST sub      { sub, prefs }  save/update a phone (prefs: sports[], sides, quietFrom, quietTo (ET hours), cap per day)
//   POST unsub    { endpoint }
//   POST test     { endpoint }    send a test alert to that phone
//   POST alert    { items: [{ id, sport, kind: 'total'|'side', title, body, url }] }  sent by an open copy of the site
//                 (the model runs in the browser); each id goes out once per day, filtered by every phone's prefs.
import webpush from 'web-push';
import { sameSite, json } from './_shared.mjs';
const PUSH_TOTALS = false, PUSH_SIDES = false;   // totals-zone / spread-ML phone alerts (owner turned them off Dec 12 2026: only UnderEdge TAKE NOW); true brings them back
// strong consistency: a phone saved a second ago must be readable right away (the default is eventual, up to ~60 s stale)
async function store() { if (globalThis.__AQ_STORE__) return globalThis.__AQ_STORE__; const { getStore } = await import('@netlify/blobs'); return getStore({ name: 'apexquant', consistency: 'strong' }); }
async function getJSON(st, key, fb) { try { const v = await st.get(key, { type: 'json', consistency: 'strong' }); return v ?? fb; } catch { return fb; } }
const MAX_ITEMS = 20;
const etDay = t => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(t);
const etHour = t => +new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hour12: false }).format(t) % 24;
const quiet = (p, h) => { const a = p?.quietFrom, b = p?.quietTo; if (!Number.isInteger(a) || !Number.isInteger(b) || a === b) return false; return a < b ? h >= a && h < b : h >= a || h < b; };
async function keys(st) {
  let k = await getJSON(st, 'push/vapid', null);
  if (!k?.publicKey) { k = webpush.generateVAPIDKeys(); await st.setJSON('push/vapid', k); }
  webpush.setVapidDetails('https://modelcitizensapp.com', k.publicKey, k.privateKey);
  return k;
}
// 💬 UnderEdge TAKE NOW → Discord (owner, Dec 18 2026: "discord can auto post underedge plays in the underedge section once
// the play has been TAKE NOW"). Env DISCORD_UE_WEBHOOK = the channel's webhook URL (secret, Netlify only). One post per game per
// Eastern day (sent.dc), whichever open copy of the site sends it first. No mentions are ever allowed. 0 Odds API credits.
const clip = (v, n) => String(v ?? '').replace(/@(everyone|here)/gi, '@\u200b$1').slice(0, n);
async function discordUe(x) {
  const hook = process.env.DISCORD_UE_WEBHOOK; if (!hook || !/^https:\/\/(?:\w+\.)?discord(?:app)?\.com\/api\/webhooks\//.test(hook)) return false;
  const d = x.d && typeof x.d === 'object' ? x.d : {};
  const pct = Number.isFinite(+x.p) ? `${Math.round(+x.p * 100)}%` : '';
  const fields = [
    d.bet && { name: 'Bet', value: clip(d.bet, 100), inline: true },
    pct && { name: 'Model', value: pct, inline: true },
    d.proj && { name: 'Model total', value: clip(d.proj, 20), inline: true },
    d.score && { name: 'Score', value: clip(d.score, 60), inline: true },
    d.clock && { name: 'Clock', value: clip(d.clock, 40), inline: true },
    d.age && { name: 'Line age', value: clip(d.age, 40), inline: true },
    d.trig && { name: 'Trigger', value: clip(d.trig, 200), inline: false },
  ].filter(Boolean);
  const embed = { title: clip(d.game || x.title, 200), description: d.game ? clip(`${d.lg || x.sport || ''} · TAKE NOW`, 200) : clip(x.body, 1000),
    color: 0x22c55e, fields, url: 'https://modelcitizensapp.com/?view=ue', footer: { text: 'ModelCitizens · UnderEdge' }, timestamp: new Date().toISOString() };
  try {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 5000);
    const r = await fetch(hook, { method: 'POST', headers: { 'content-type': 'application/json' }, signal: ctl.signal,
      body: JSON.stringify({ username: 'UnderEdge', content: clip(`🟢 **TAKE NOW** · ${d.bet || x.title}`, 300), embeds: [embed], allowed_mentions: { parse: [] } }) });
    clearTimeout(t); return r.ok;
  } catch { return false; }
}
async function send(sub, payload) {
  try { await webpush.sendNotification(sub, JSON.stringify(payload), { TTL: 3 * 3600 }); return 'ok'; }
  catch (e) { return e.statusCode === 404 || e.statusCode === 410 ? 'gone' : 'err'; }
}
export default async (req) => {
  const url = new URL(req.url), what = url.pathname.replace(/^.*\/api\/push\//, '');
  if (!sameSite(req)) return json({ error: 'forbidden' }, 403);
  { const g = await requirePro(req); if (g) return g; }   // PRO only when PAYWALL_ON=1 (else no-op)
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
    const now = Date.now(), day = etDay(now), h = etHour(now);
    const items = (Array.isArray(body.items) ? body.items : []).slice(0, MAX_ITEMS).filter(x => x && x.id && x.title);
    const sent = await getJSON(st, `push/sent/${day}`, { ids: {}, per: {} }); sent.ue ||= {};
    const fresh = items.filter(x => !sent.ids[x.id]);
    let n = 0, gone = 0; sent.dc ||= {};
    for (const x of fresh) {
      sent.ids[x.id] = now;
      if (x.kind === 'ue') { const gk = String(x.g || x.id).slice(0, 80); if (!sent.dc[gk]) { sent.dc[gk] = now; await discordUe(x); } }
      for (const [ep, s] of Object.entries(subs)) {
        const p = s.prefs || {};
        // UnderEdge TAKE NOW (live, time-sensitive): its own switch; not filtered by sport, quiet hours or the daily cap
        // owner, Dec 12 2026: "turn off the push notifications for the over / under zone alerts" — dropped here too, so open tabs
        // still running the old page can't send them
        if ((x.kind === 'total' && !PUSH_TOTALS) || (x.kind === 'side' && !PUSH_SIDES)) continue;
        // UnderEdge: the phone's own minimum model % (owner, Dec 13 2026), and at most one alert per game per phone
        if (x.kind === 'ue') { if (p.ue === false) continue; if (Number.isFinite(+x.p) && +x.p * 100 < (p.ueMin || 0) - 1e-9) continue;
          const gk = String(x.g || x.id).slice(0, 80), seen = (sent.ue[ep] ||= {}); if (seen[gk]) continue; seen[gk] = now; }
        else {
          if (p.sports?.length && !p.sports.includes(x.sport)) continue;
          if (x.kind === 'side' && !p.sides) continue;
          if (quiet(p, h)) continue;
        }
        const used = sent.per[ep] || 0; if (x.kind !== 'ue' && used >= (p.cap || 8)) continue;
        const r = await send(s.sub, { title: String(x.title).slice(0, 90), body: String(x.body || '').slice(0, 220), url: x.url || '/?view=slate', tag: String(x.id).slice(0, 60) });
        if (r === 'ok') { if (x.kind !== 'ue') sent.per[ep] = used + 1; n++; } else if (r === 'gone') { delete subs[ep]; gone++; }
      }
    }
    await st.setJSON(`push/sent/${day}`, sent); if (gone) await st.setJSON('push/subs', subs);
    return json({ ok: true, items: fresh.length, pushed: n });
  }
  return json({ error: 'bad path' }, 400);
};
export const config = { path: '/api/push/*' };
