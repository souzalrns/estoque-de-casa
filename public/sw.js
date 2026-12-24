// VERSION e SHELL são preenchidos por scripts/finish-web.mjs a cada construção.
const VERSION = '__VERSION__';
const SHELL = ['__SHELL__'];
const PREFIX = 'estoque-casa-shell-';
const CACHE = PREFIX + VERSION;
const HOME = new URL('./', self.registration.scope).href;

self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      const urls = SHELL.map((path) => new URL(path, self.registration.scope).href);
      const responses = await Promise.all(urls.map((url) => fetch(url, { cache: 'reload', credentials: 'same-origin' })));
      // Um redirecionamento seria a página de entrada, não a app.
      if (responses.some((r) => !r.ok || r.redirected)) throw Error('Aplicação indisponível');
      const cache = await caches.open(CACHE);
      await Promise.all(responses.map((r, i) => cache.put(urls[i], r)));
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  const clean = url.origin + url.pathname;
  if (request.mode === 'navigate') {
    if (clean === HOME || clean === HOME + 'index.html') event.respondWith(fetch(request).catch(() => caches.match(HOME)));
  } else if (SHELL.some((path) => new URL(path, HOME).href === clean)) {
    event.respondWith(caches.match(clean).then((hit) => hit || fetch(request)));
  }
});
