/* Family space service worker: caches the app shell so it opens in Airplane Mode.
   Same-origin only. Never caches authenticated API responses. */
const CACHE = "baby-book-shell-v12";
const CORE = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icons/icon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(CORE);
      try {
        const res = await fetch("./index.html", { cache: "reload" });
        const html = await res.text();
        const urls = new Set();
        const re = /(?:src|href)="(\.\/assets\/[^"]+)"/g;
        let m;
        while ((m = re.exec(html))) urls.add(m[1]);
        await Promise.all([...urls].map((u) => cache.add(u).catch(() => undefined)));
      } catch (e) {
        /* offline during install is fine; runtime caching will fill in */
      }
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Data and sign-in calls are never cached. A preview that serves the API from the app's own origin
  // would otherwise get stale rows back, such as a request that has just been sent.
  if (/\/(rest|auth|storage|functions|realtime)\/v\d+\//.test(url.pathname)) return;

  if (req.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const fresh = await fetch(req);
          const cache = await caches.open(CACHE);
          cache.put("./index.html", fresh.clone());
          return fresh;
        } catch (e) {
          const cached = (await caches.match("./index.html")) || (await caches.match("./"));
          return cached || Response.error();
        }
      })()
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cached = await caches.match(req);
      if (cached) return cached;
      try {
        const res = await fetch(req);
        if (res.ok) {
          const cache = await caches.open(CACHE);
          cache.put(req, res.clone());
        }
        return res;
      } catch (e) {
        return Response.error();
      }
    })()
  );
});
