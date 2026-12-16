// Offline support: precache the whole (small) app, then serve cache-first and refresh in the background.
const VERSION = "fpl-v1";
const ASSETS = [
  "./", "index.html", "css/styles.css", "manifest.webmanifest", "icons/icon.svg",
  "js/app.js", "js/state.js", "js/share.js", "js/review.js", "js/sound.js", "js/card.js", "js/store.js",
  "missions/index.json", "missions/habit.json", "missions/budget.json", "missions/study.json", "missions/techbug.json",
  "missions/career.json", "missions/kid-cereal.json", "missions/kid-plane.json",
  "data/breakers.json", "data/gallery.json", "data/review.json"
];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(caches.open(VERSION).then(async (cache) => {
    const hit = await cache.match(req, { ignoreSearch: true });
    const net = fetch(req).then((res) => { if (res && res.ok) cache.put(req, res.clone()); return res; }).catch(() => null);
    if (hit) return hit;
    const res = await net;
    return res || (req.mode === "navigate" ? cache.match("index.html") : new Response("", { status: 504, statusText: "offline" }));
  }));
});
