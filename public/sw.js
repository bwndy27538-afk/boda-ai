// Minimal offline shell: cache the built files, serve them from cache when the network fails.
const CACHE = 'boda-v1';

self.addEventListener('install', (event) => {
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
    event.respondWith(
        caches.open(CACHE).then((cache) =>
            fetch(req)
                .then((res) => {
                    if (res && res.status === 200) cache.put(req, res.clone());
                    return res;
                })
                .catch(() => cache.match(req).then((hit) => hit || caches.match('./index.html')))
        )
    );
});
