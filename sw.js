// Guarda a página no aparelho para abrir sem internet no palco (onde o navegador permitir).
const CACHE = 'nano-stage-v38';
const FILES = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/nano.js', 'js/protocol.js', 'js/chocolate.js', 'js/ble.js',
  'js/blemidi.js', 'js/footswitch.js', 'js/fx-models.js', 'js/fx-params.js', 'js/fx-info.js', 'js/quick.js', 'js/tap.js', 'js/scenes.js', 'js/pedals.js', 'js/show.js', 'css/show.css', 'css/themes.css', 'fonts/BarlowCondensed-Medium.ttf',
  'fonts/BarlowCondensed-SemiBold.ttf', 'fonts/Doto-ROND-wght.ttf', 'fonts/DMSerifDisplay-Regular.ttf', 'fonts/Orbitron-wght.ttf',
  'fonts/VT323-Regular.ttf', 'fonts/Anton-Regular.ttf', 'fonts/Outfit-wght.ttf', 'fonts/Manrope-wght.ttf', 'icon.svg', 'icon-180.png', 'manifest.webmanifest'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});
// Rede primeiro (pega a versão nova quando há internet); sem rede, o que foi guardado.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => {
    const copy = r.clone();
    caches.open(CACHE).then(c => c.put(e.request, copy));
    return r;
  }).catch(() => caches.match(e.request)));
});
