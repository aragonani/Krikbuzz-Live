const cacheName = "krikbuzz-score-v1";
const assets = ["/offline.html", "/krikbuzz-192.png", "/krikbuzz-512.png"];
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(assets)));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});
self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (
    request.method !== "GET" ||
    request.mode !== "navigate" ||
    url.origin !== self.location.origin ||
    url.pathname !== "/"
  )
    return;
  event.respondWith(
    fetch(request).catch(() =>
      caches.open(cacheName).then((cache) => cache.match("/offline.html")),
    ),
  );
});
self.addEventListener("push", (event) => {
  const { title, body, tag } = event.data.json();
  event.waitUntil(
    self.registration.showNotification(title, { body, tag, icon: "/krikbuzz-192.png" }),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const tabs = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const home = tabs.find((tab) => new URL(tab.url).pathname === "/");
      if (home) return home.focus();
      return self.clients.openWindow("/");
    })(),
  );
});
