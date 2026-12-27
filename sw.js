// TrapPadd Sheets offline cache (generated)
const CACHE = "trappadd-sheets-471c2b3f5d7b";
const FILES = ["./","./assets/index-BYwZoAPx.css","./assets/index-CfCY5D7o.js","./assets/web-CLxKCUPR.js","./assets/web-DqplKvry.js","./download.html","./favicon.svg","./icons/icon-180.png","./icons/icon-192.png","./icons/icon-512.png","./icons/maskable-512.png","./index.html","./manifest.webmanifest"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("trappadd-sheets-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.endsWith("/version.json")) return; // update checks always ask the network
  e.respondWith(
    caches.match(req, { ignoreSearch: true, ignoreVary: true }).then((hit) => {
      if (hit) return hit;
      if (req.mode === "navigate") return caches.match("./");
      return fetch(req);
    }),
  );
});
