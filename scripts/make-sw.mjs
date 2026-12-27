// After `vite build`: write dist/sw.js, a service worker that stores every file of the app on the
// device so the installed web app opens and works with no internet.
import { readdirSync, statSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, relative } from "node:path";

const DIST = "dist";
const files = [];
(function walk(d) {
  for (const n of readdirSync(d)) {
    const p = join(d, n);
    if (statSync(p).isDirectory()) walk(p);
    else if (n !== "sw.js" && n !== "version.json") files.push(relative(DIST, p).split("\\").join("/"));
  }
})(DIST);
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
writeFileSync(join(DIST, "version.json"), JSON.stringify({ version: pkg.version, published: new Date().toISOString() }) + "\n");
const hash = createHash("sha256");
hash.update(pkg.version);
for (const f of files.sort()) hash.update(f).update(readFileSync(join(DIST, f)));
const version = hash.digest("hex").slice(0, 12);
const list = ["./", ...files.map((f) => `./${f}`)];

writeFileSync(join(DIST, "sw.js"), `// TrapPadd Sheets offline cache (generated)
const CACHE = "trappadd-sheets-${version}";
const FILES = ${JSON.stringify(list)};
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
`);
console.log(`sw.js: ${list.length} files, version ${version}`);
