const CACHE_NAME = 'prefecture-game-v3';
const ASSETS = [
  './',
  './index.html',
  './style.css?v=3',
  './prefectures.js?v=3',
  './audio.js?v=3',
  './multi.js?v=3',
  './game.js?v=3',
  './lib/matter.min.js?v=3',
  './manifest.json?v=3',
  './icon.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = event.request.url;
  // Never cache ntfy.sh SSE/POST or Google Apps Script ranking API calls
  if (
    event.request.method !== 'GET' ||
    url.includes('ntfy.sh') ||
    url.includes('script.google.com') ||
    url.includes('script.googleusercontent.com')
  ) {
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => {
      const fetchPromise = fetch(event.request)
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || fetchPromise;
    })
  );
});
