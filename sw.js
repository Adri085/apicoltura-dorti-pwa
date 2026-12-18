const CACHE_PREFIX = 'dorti-shell:' + self.registration.scope + ':';
const CACHE = CACHE_PREFIX + '22d71a193e552ad5';
const SHELL = [
  './index.html', './ios.css', './install.js', './manifest.webmanifest', './logo.png',
  './features.js', './vendor/qrcode.js', './vendor/jsQR.js',
  './icons/apple-touch-icon-180.png', './icons/apple-touch-icon-167.png',
  './icons/apple-touch-icon-152.png', './icons/icon-192.png',
  './icons/icon-512.png', './icons/maskable-512.png', './icons/favicon.svg',
].map(path => new URL(path, self.registration.scope).href);
const INDEX = SHELL[0];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache =>
    cache.addAll(SHELL.map(url => new Request(url, {cache: 'reload'})))
  ));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin) return;
  const home = request.mode === 'navigate' &&
    (url.pathname === scope.pathname || url.pathname === new URL(INDEX).pathname);
  if (!home && !SHELL.includes(url.href)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    return (await cache.match(home ? INDEX : url.href)) || fetch(request);
  })());
});
