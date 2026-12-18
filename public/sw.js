// Offline shell. The page itself always comes from the network first, so a new build is
// picked up on the next open; the cache only answers when the network is gone.
const CACHE = 'boda-v3';

self.addEventListener('install', () => {
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
    const isPage = req.mode === 'navigate' || (req.headers.get('accept') || '').indexOf('text/html') >= 0;
    event.respondWith(
        caches.open(CACHE).then((cache) =>
            fetch(isPage ? new Request(req.url, { cache: 'no-store', credentials: 'same-origin' }) : req)
                .then((res) => {
                    if (res && res.status === 200) cache.put(req, res.clone());
                    return res;
                })
                .catch(() => cache.match(req).then((hit) => hit || cache.match('./index.html')))
        )
    );
});
