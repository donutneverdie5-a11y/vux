const CACHE_NAME = 'vux-v14';
const APP_SHELL_ASSETS = [
  '/',
  '/index.html',
  '/huong-dan.html',
  '/huong-dan.js',
  '/ui-3d.js',
  '/style.css',
  '/app.js',
  '/vux-auth.js',
  '/vux-teacher.js',
  '/vux-miniapp-local.js',
  '/share-codec.js',
  '/student-excel.js',
  '/physics-engine.js',
  '/exam-grader.js',
  '/exam-session.js',
  '/math-render.js',
  '/online-fetcher.js',
  '/text-parser.js',
  '/ai-helper.js',
  '/manifest.webmanifest',
  '/icon.png'
];

function resolveScopeUrl(assetPath) {
  const scope = self.registration?.scope || self.location.href;
  const rel = assetPath === '/' ? './' : '.' + assetPath;
  return new URL(rel, scope).href;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.allSettled(
        APP_SHELL_ASSETS.map((url) => cache.add(new Request(resolveScopeUrl(url), { cache: 'reload' })))
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never cache API endpoints, live server discovery/feed metadata, or range/video media requests
  if (
    url.pathname.includes('/api/') ||
    url.pathname.endsWith('/server-discovery.json') ||
    url.pathname.endsWith('/exams-feed.json')
  ) {
    return;
  }
  if (req.headers.has('range') || url.pathname.endsWith('.webm') || url.pathname.endsWith('.mp4')) return;

  // Network-first strategy for HTML, JS, CSS, and static shell with cache fallback
  event.respondWith(
    (async () => {
      try {
        const networkResponse = await fetch(req);
        if (networkResponse && networkResponse.ok && networkResponse.type === 'basic') {
          const cache = await caches.open(CACHE_NAME);
          cache.put(req, networkResponse.clone());
        }
        return networkResponse;
      } catch {
        const cached = await caches.match(req);
        if (cached) return cached;
        if (req.mode === 'navigate') {
          const indexFallback = await caches.match(resolveScopeUrl('/index.html'));
          if (indexFallback) return indexFallback;
        }
        return new Response('Offline', {
          status: 503,
          statusText: 'Service Unavailable',
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      }
    })()
  );
});
