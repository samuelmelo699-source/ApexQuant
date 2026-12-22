// Sending phone alerts (Web Push) and the UnderEdge Discord post. Used by push.mjs (an open copy of the site) and ue-watch.mjs (the server watcher).
import webpush from 'web-push';
const PUSH_TOTALS = false, PUSH_SIDES = false;   // totals-zone / spread-ML phone alerts (owner turned them off Dec 12 2026: only UnderEdge TAKE NOW); true brings them back
// strong consistency: a phone saved a second ago must be readable right away (the default is eventual, up to ~60 s stale)
export async function store() { if (globalThis.__AQ_STORE__) return globalThis.__AQ_STORE__; const { getStore } = await import('@netlify/blobs'); return getStore({ name: 'apexquant', consistency: 'strong' }); }
export async function getJSON(st, key, fb) { try { const v = await st.get(key, { type: 'json', consistency: 'strong' }); return v ?? fb; } catch { return fb; } }
const MAX_ITEMS = 20;
const etDay = t => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(t);
const etHour = t => +new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hour12: false }).format(t) % 24;
const quiet = (p, h) => { const a = p?.quietFrom, b = p?.quietTo; if (!Number.isInteger(a) || !Number.isInteger(b) || a === b) return false; return a < b ? h >= a && h < b : h >= a || h < b; };
export async function keys(st) {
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
export async function send(sub, payload) {
  try { await webpush.sendNotification(sub, JSON.stringify(payload), { TTL: 3 * 3600 }); return 'ok'; }
  catch (e) { return e.statusCode === 404 || e.statusCode === 410 ? 'gone' : 'err'; }
}
export async function sendAlerts(st, list, subs) {
  subs ||= await getJSON(st, 'push/subs', {});
  const now = Date.now(), day = etDay(now), h = etHour(now);
  const items = (Array.isArray(list) ? list : []).slice(0, MAX_ITEMS).filter(x => x && x.id && x.title);
  const sent = await getJSON(st, `push/sent/${day}`, { ids: {}, per: {} }); sent.ue ||= {};
  const fresh = items.filter(x => !sent.ids[x.id]);
  let n = 0, gone = 0; sent.dc ||= {};
  // marked as sent BEFORE sending, so an open screen and the server watcher posting the same play seconds apart don't both send it
  const post = new Set();
  for (const x of fresh) { sent.ids[x.id] = now; if (x.kind === 'ue') { const gk = String(x.g || x.id).slice(0, 80); if (!sent.dc[gk]) { sent.dc[gk] = now; post.add(x); } } }
  if (fresh.length) await st.setJSON(`push/sent/${day}`, sent);
  for (const x of fresh) {
    if (post.has(x)) await discordUe(x);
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
  return { items: fresh.length, pushed: n };
}
