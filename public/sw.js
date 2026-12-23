// Lets the app open without network: app files are fetched fresh when online and
// served from this cache when offline. API data is never cached here (see offline.js).
const CACHE = "ourhome-shell-v17";
const SHELL = ["/", "/styles.css?v=17", "/app.js?v=17", "/i18n.js?v=17", "/offline.js?v=17", "/products.js?v=17",
  "/mascots/freia.svg", "/mascots/panda.svg", "/mascots/owl.svg"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  const tgScript = url.href.startsWith("https://telegram.org/js/telegram-web-app.js");
  if (e.request.method !== "GET" || (url.origin !== location.origin && !tgScript)) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/telegram/")) return;
  // Network first (always the newest version), cache as fallback.
  e.respondWith(
    fetch(e.request).then((res) => {
      if (res.ok || res.type === "opaque") { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: url.pathname === "/" }).then((r) => r || caches.match("/")))
  );
});
