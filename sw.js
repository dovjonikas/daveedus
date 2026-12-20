/* Daveedus service worker - offline-first app shell.
   A release is one cache: filled in one go at install, served as it is, and
   replaced whole by the next release (a new CACHE name). */
const CACHE = 'daveedus-v2.38.0';
const PREFIX = 'daveedus-'; /* Dienius lives on the same origin - its caches are not ours to delete */
const ASSETS = [
  './', './index.html', './css/style.css',
  './js/exercises.js', './js/i18n.js', './js/util.js', './js/state.js',
  './js/ui.js', './js/home.js', './js/deload.js', './js/workout.js',
  './js/program.js', './js/exercises-ui.js', './js/stats.js', './js/history.js',
  './js/settings.js', './js/howto.js', './js/data.js', './js/boot.js',
  './manifest.webmanifest',
  './fonts/archivo-latin.woff2', './fonts/archivo-latin-ext.woff2',
  './icons/favicon.png', './icons/pwa-icon.png', './icons/splash-icon.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', e => {
  /* cache:'reload' goes past the browser's HTTP cache: GitHub Pages lets it keep
     a file for ten minutes, and a release filled from it ran the previous
     release's scripts under the new name */
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/* another app on this origin may have emptied our cache (Dienius's worker
   deletes every cache but its own): while online, refill this release whole.
   Cheap when nothing is wrong - one lookup. */
function heal(){
  return caches.open(CACHE)
    .then(c => c.match('./js/boot.js').then(hit => hit || c.addAll(ASSETS.map(u => new Request(u, { cache: 'reload' })))))
    .catch(() => {});
}
/* this release's copy of a request, or of the app shell */
function fromCache(req){
  return caches.open(CACHE).then(c => c.match(req)
    .then(r => r || c.match('./index.html'))
    .then(r => r || c.match('./')));
}

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  /* never intercept cross-origin calls (GitHub API sync must always hit the network) */
  if (new URL(e.request.url).origin !== self.location.origin) return;
  if (e.request.mode === 'navigate') {
    /* network first, so a new release is found on every open; but a 404 or 5xx
       (a broken deploy, an outage, a moved site) gets the cached app, never the
       server's error page - and offline gets it too. The page from the network
       is NOT written into this release's cache: it may already be the next
       release's page, and offline it would then run this release's scripts. */
    e.waitUntil(heal());
    e.respondWith(
      fetch(e.request).then(resp => {
        if (resp.type === 'opaqueredirect' || resp.ok) return resp;
        return fromCache(e.request).then(r => r || resp);
      }).catch(() => fromCache(e.request).then(r => r || Response.error()))
    );
    return;
  }
  /* everything else: this release's cache first. It is never refreshed piece by
     piece, so the scripts on screen always come from ONE release - the old
     background refresh could mix two releases into one offline copy. */
  e.respondWith(
    caches.open(CACHE).then(c => c.match(e.request)).then(hit => hit || fetch(e.request).then(resp => {
      if (resp && resp.ok) {
        const clone = resp.clone();
        caches.open(CACHE).then(c => c.put(e.request, clone));
      }
      return resp;
    })).catch(() => Response.error())
  );
});
