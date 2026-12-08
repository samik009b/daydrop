"use strict";
const PREFIX = "daydrop-shell-";
const CACHE = PREFIX + "v2";
self.addEventListener("install", event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  const root = self.registration.scope;
  const pageUrl = new URL("index.html", root);
  const page = await fetch(pageUrl);
  const html = await page.clone().text();
  await cache.put(pageUrl, page);
  const linked = [...html.matchAll(/(?:src|href)=["']([^"']+)["']/g)]
    .map(match => match[1]).filter(path => !/^(?:[a-z]+:|#|data:)/i.test(path))
    .map(path => new URL(path, root).href);
  await cache.addAll([root, ...linked]);
  const manifestUrl = linked.find(url => url.includes("manifest"));
  if (manifestUrl) {
    try {
      const manifest = await (await cache.match(manifestUrl)).json();
      await cache.addAll((manifest.icons || []).map(icon => new URL(icon.src, manifestUrl).href));
    } catch (_) {}
  }
  await self.skipWaiting();
})()));
self.addEventListener("activate", event => event.waitUntil(caches.keys()
  .then(keys => Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== CACHE).map(key => caches.delete(key))))
  .then(() => self.clients.claim())));
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    event.respondWith(caches.open(CACHE).then(cache => cache.match(new URL("index.html", self.registration.scope))).then(cached => cached || fetch(request)));
    return;
  }
  event.respondWith(caches.open(CACHE).then(cache => cache.match(request)).then(cached => cached || fetch(request)));
});
