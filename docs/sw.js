// Keeps a copy of the app on the phone so it works without internet.
// It only ever handles the app's own files listed here, never photos.

const CACHE = "kemptleaf";
const FILES = [
  "index.html", "style.css", "manifest.webmanifest",
  "js/app.js", "js/cleanup.js", "js/files.js", "js/pdf.js", "js/photos.js",
  "js/prep.js", "js/scan.js", "js/theme.js", "js/ui.js",
  "icons/leaf.svg", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
});

// Use the newest version when online, and the saved copy otherwise.
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  const base = new URL("./", self.location).href;
  const file = url.href === base ? "index.html" : url.href.slice(base.length);
  if (event.request.method !== "GET" || !url.href.startsWith(base) || !FILES.includes(file)) return;
  event.respondWith(newest(event.request, file));
});

async function newest(request, file) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(file);
  const fresh = fetch(request, { cache: "no-cache", signal: AbortSignal.timeout(3000) }).then((response) => {
    if (!response.ok) throw new Error("Not available");
    return cache.put(file, response.clone()).then(() => response);
  });
  return saved ? fresh.catch(() => saved) : fresh;
}
