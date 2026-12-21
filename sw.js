// ModelCitizenApp service worker: push notifications + an image / font cache (owner, Dec 21 2026). The app page itself and every
// /api/ call are never cached here, so the app is never stale; only pictures (team logos, headshots, the crest) and web fonts are
// kept on the phone so they show at once on the next visit.
self.addEventListener('install', () => self.skipWaiting());
const IMG_CACHE = 'mc-img-v1', IMG_MAX = 700;
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('mc-img-') && k !== IMG_CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
const imgLike = u => (u.origin === self.location.origin && (/^\/img\//.test(u.pathname) || u.pathname === '/api/hs'))
  || (u.hostname === 'a.espncdn.com' && (/^\/i\/(headshots|teamlogos)\//.test(u.pathname) || u.pathname === '/combiner/i'))
  || u.hostname === 'fonts.gstatic.com';
let trimAt = 0; const noCors = new Set();   // hosts that refused a CORS copy: don't ask again this session (it would download twice)
async function trim(c) { if (Date.now() - trimAt < 60e3) return; trimAt = Date.now(); const ks = await c.keys(); for (let i = 0; i < ks.length - IMG_MAX; i++) await c.delete(ks[i]); }
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  let u; try { u = new URL(req.url); } catch { return; }
  if (!imgLike(u)) return;
  e.respondWith((async () => {
    const c = await caches.open(IMG_CACHE);
    const hit = await c.match(req.url); if (hit) return hit;
    // ask for a CORS copy first (cacheable without the huge quota padding opaque responses get); else the plain request, not cached
    let res = null;
    if (!noCors.has(u.hostname)) { try { res = await fetch(req.url, { mode: 'cors', credentials: 'omit' }); } catch { noCors.add(u.hostname); } }
    if (res && res.ok && res.type !== 'opaque') { c.put(req.url, res.clone()).then(() => trim(c)).catch(() => {}); return res; }
    return fetch(req);
  })());
});
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch { d = { title: 'ModelCitizens', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'ModelCitizens', {
    body: d.body || '', icon: 'img/logo-192.png', badge: 'img/favicon-64.png', tag: d.tag || undefined, renotify: Boolean(d.tag),
    data: { url: d.url || '/' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/', self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    for (const c of cs) if (c.url.startsWith(self.location.origin)) { c.navigate(url); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
