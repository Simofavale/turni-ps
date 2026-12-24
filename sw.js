// Prima la rete, poi la copia: l'app si apre anche senza connessione. I turni stanno nel dispositivo, non qui.
const V = 'turni-10';
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(V).then(c => c.addAll(['./', 'styles.css', 'core.js', 'app.js'].map(u => new Request(u, { cache: 'reload' }))))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('turni-') && x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // no-cache: chiede sempre se c'è una versione nuova, così pagina e codice non si mescolano (GitHub li fa conservare 10 minuti)
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
