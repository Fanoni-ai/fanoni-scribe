// Retire the previous Workbox PWA cache. The auth pages must always use the
// current bundle because Google GIS is sensitive to stale login code.
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.map((key) => caches.delete(key)))),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => caches.delete(key)));
    await self.registration.unregister();
    const windowClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    await Promise.all(
      windowClients.map((client) => {
        if ('navigate' in client) return client.navigate(client.url);
        return undefined;
      }),
    );
  })());
});
