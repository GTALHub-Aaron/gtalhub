/* Immune Response offline support.
   First visit with internet: saves the game, its icons and its font on the device.
   After that it opens without internet. When online, it still fetches the newest page first,
   so updates show up right away. Bump VERSION whenever these files change.
   Music tracks are saved the first time each one plays online. */
const VERSION = 'immune-response-v1';
const CORE = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png', './apple-touch-icon.png', './music/title.mp3'];
const LIBS = [];
const FONT_CSS = 'https://fonts.googleapis.com/css2?family=Lilita+One&family=Nunito:wght@600;700;800&family=IBM+Plex+Mono:wght@500;600&display=swap';
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];
const LIB_HOSTS = LIBS.map(u => new URL(u).hostname);
const timeout = ms => new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms));

async function cacheFont(cache) {
  try {
    const res = await fetch(FONT_CSS);
    if (!res.ok) return;
    const css = await res.clone().text();
    await cache.put(FONT_CSS, res);
    const files = [...css.matchAll(/url\((https:[^)]+)\)/g)].map(m => m[1]);
    await Promise.all(files.map(u => fetch(u, { mode: 'cors' }).then(r => r.ok && cache.put(u, r)).catch(() => {})));
  } catch (e) { /* offline during install: the font is picked up on a later online visit */ }
}

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(async c => {
    await c.addAll(CORE.map(u => new Request(u, { cache: 'reload' })));
    await Promise.all(LIBS.map(u => fetch(u, { mode: 'cors' }).then(r => r.ok && c.put(u, r)).catch(() => {})));
    await cacheFont(c);
  }).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('immune-response-v') && k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Google Fonts and code libraries: use the saved copy, fetch and save it if missing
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

  // Everything else (icons, manifest, music): saved copy first, saved on first use
  e.respondWith(caches.open(VERSION).then(async c => {
    const hit = await c.match(req, { ignoreSearch: true });
    const net = fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => hit || Response.error());
    return hit || net;
  }));
});
