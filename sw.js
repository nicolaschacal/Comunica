// Service worker de Urpi: solo recibe las notificaciones push de avisos (no guarda nada offline).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', ev => ev.waitUntil(self.clients.claim()));

self.addEventListener('push', ev => {
  let m = {};
  try { m = ev.data ? ev.data.json() : {}; } catch (e) { m = { cuerpo: ev.data && ev.data.text() }; }
  const titulo = m.titulo || 'Urpi';
  ev.waitUntil((async () => {
    await self.registration.showNotification(titulo, {
      body: m.cuerpo || '',
      tag: m.tag || undefined,
      icon: '/iconos/icono-192.png?v=3',
      badge: '/iconos/insignia-96.png?v=3',
      data: { url: m.url || '/' },
      silent: !!m.silencio
    });
    // Si la app está abierta, que traiga lo nuevo
    const abiertas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    abiertas.forEach(c => c.postMessage({ tipo: 'datos' }));
  })());
});

self.addEventListener('notificationclick', ev => {
  ev.notification.close();
  const url = (ev.notification.data && ev.notification.data.url) || '/';
  ev.waitUntil((async () => {
    const abiertas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const c = abiertas.find(x => new URL(x.url).origin === self.location.origin);
    if (c) { await c.focus(); c.postMessage({ tipo: 'abrir', url }); return; }
    await self.clients.openWindow(url);
  })());
});
