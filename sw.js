// Service worker : l'app fonctionne hors connexion (la recherche Open Food Facts reste en ligne).
const VERSION = 'life-v17';
const MEDIA_CACHE = 'life-media-v2';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/style.css',
  'js/app.js', 'js/store.js', 'js/ui.js', 'js/icons.js', 'js/data.js', 'js/off.js', 'js/exmedia.js', 'js/sync.js', 'js/body.js', 'js/share.js', 'js/share-session.js', 'js/fin.js', 'js/mascot.js', 'js/health.js', 'js/coach.js', 'js/ciqual.js', 'assets/ciqual.json', 'js/views/budget.js',
  'js/views/journal.js', 'js/views/gym.js', 'js/views/focus.js', 'js/views/progress.js', 'js/views/profile.js',
  'assets/icon.svg', 'assets/logo.svg', 'assets/mascot.png', 'assets/mascot-gourmand.png', 'assets/mascot-coach.png', 'assets/mascot-champion.png', 'assets/mascot-tirelire.png', 'assets/mascot-pause.png', 'assets/icon-192.png', 'assets/icon-512.png', 'assets/icon-180.png', 'assets/icon-maskable-512.png',
];

self.addEventListener('install', e => {
  // « reload » : ignore le cache HTTP du navigateur, sinon on risque de remettre l'ancienne version en cache
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== MEDIA_CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

// Réseau d'abord pour les fichiers de l'app (mises à jour immédiates), cache en secours hors ligne.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.origin !== location.origin || url.pathname.includes('/api/')) return;
  // Photos d'exercices : cache d'abord (elles ne changent jamais, et restent dispo hors ligne à la salle)
  if (url.pathname.includes('/assets/ex/')) {
    e.respondWith(caches.open(MEDIA_CACHE).then(c => c.match(e.request).then(hit => hit || fetch(e.request).then(res => {
      if (res.ok) c.put(e.request, res.clone());
      return res;
    }))));
    return;
  }
  // Toujours revalider auprès du serveur (l'hébergeur demande 7 jours de cache sur les .js)
  const fresh = e.request.mode === 'navigate' ? fetch(e.request) : fetch(e.request, { cache: 'no-cache' });
  e.respondWith(
    fresh.then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html')))
  );
});
