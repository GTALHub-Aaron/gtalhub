/* Sling Smash offline support.
   First visit with internet: saves the game on the device.
   After that it opens without internet. When online, it still fetches the newest page first,
   so updates show up right away. Bump VERSION whenever these files change. */
const VERSION = 'sling-smash-v1';
const CORE = ['./', './index.html'];
const LIBS = [];
const FONT_HOSTS = [];
const LIB_HOSTS = LIBS.map(u => new URL(u).hostname);
const timeout = ms => new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms));

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(async c => {
    await c.addAll(CORE.map(u => new Request(u, { cache: 'reload' })));
    await Promise.all(LIBS.map(u => fetch(u, { mode: 'cors' }).then(r => r.ok && c.put(u, r)).catch(() => {})));
  }).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('sling-smash-v') && k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Code libraries (none yet): use the saved copy, fetch and save it if missing
  if (FONT_HOSTS.includes(url.hostname) || LIB_HOSTS.includes(url.hostname)) {
    e.respondWith(caches.open(VERSION).then(async c => (await c.match(req)) ||
      fetch(req).then(r => { if (r.ok || r.type === 'opaque') c.put(req, r.clone()); return r; })));
    return;
  }
  if (url.origin !== location.origin) return;

  // The page: newest version when online (gives up after 4 s), saved copy when offline
  if (req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('index.html')) {
    e.respondWith(caches.open(VERSION).then(c =>
      Promise.race([fetch(req, { cache: 'no-cache' }), timeout(4000)])
        .then(r => { if (r.ok) c.put('./index.html', r.clone()); return r; })
        .catch(async () => (await c.match('./index.html')) || (await c.match('./')) || Response.error())));
    return;
  }

  // Everything else (icons, manifest): saved copy first, saved on first use
  e.respondWith(caches.open(VERSION).then(async c => {
    const hit = await c.match(req, { ignoreSearch: true });
    const net = fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => hit || Response.error());
    return hit || net;
  }));
});
