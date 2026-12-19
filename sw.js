// Guarda a página no aparelho para abrir sem internet no palco (onde o navegador permitir).
const CACHE = 'nano-stage-v46';
const FILES = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/nano.js', 'js/protocol.js', 'js/chocolate.js', 'js/ble.js',
  'js/blemidi.js', 'js/footswitch.js', 'js/fx-models.js', 'js/fx-params.js', 'js/fx-info.js', 'js/param-info.js', 'js/quick.js', 'js/tap.js', 'js/scenes.js', 'js/pedals.js', 'js/show.js', 'js/morph.js', 'css/show.css', 'css/themes.css', 'fonts/BarlowCondensed-Medium.ttf',
  'fonts/BarlowCondensed-SemiBold.ttf', 'fonts/Doto-ROND-wght.ttf', 'fonts/DMSerifDisplay-Regular.ttf', 'fonts/Orbitron-wght.ttf',
  'fonts/VT323-Regular.ttf', 'fonts/Anton-Regular.ttf', 'fonts/Outfit-wght.ttf', 'fonts/Manrope-wght.ttf', 'icon.svg', 'icon-180.png', 'manifest.webmanifest', 'cifras/violeta.bin'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});
// Rede primeiro (pega a versão nova quando há internet); sem rede, o que foi guardado.
// - Só arquivos da própria página, e uma cópia por arquivo: o que vem depois de "?" no endereço não conta
//   (a página abre como "./?v=38" depois de atualizar, ou "./?demo"; sem isso, esses endereços não abririam
//   sem internet).
// - Só resposta boa é guardada: um erro do servidor não apaga a cópia que funcionava, e é ela que abre.
// - Pedidos de conferência ("?t=…": há versão nova?) passam direto, sem guardar: não misturam versões.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || url.searchParams.has('t')) return;
  const key = url.origin + url.pathname;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const r = await fetch(e.request, { cache: 'no-cache' });
      if (r.status === 200) { cache.put(key, r.clone()).catch(() => {}); return r; }
      return (r.status >= 500 && await cache.match(key)) || r;
    } catch (err) {
      const kept = await cache.match(key) || (e.request.mode === 'navigate' && await cache.match('index.html'));
      if (kept) return kept;
      throw err;
    }
  })());
});
