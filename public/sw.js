// Caché para que la app instalada abra rápido y funcione sin conexión (las respuestas de la IA sí necesitan internet).
// Estrategia: primero la red (así siempre llega la versión más nueva) y, si no hay conexión, lo guardado.
const C = 'feynman-v2';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((k) => Promise.all(k.filter((x) => x !== C).map((x) => caches.delete(x)))).then(() => self.clients.claim()),
));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  // Motor de la voz natural (WebAssembly en CDN): se guarda para que la voz funcione sin internet.
  const motorVoz = /(^|\.)cdnjs\.cloudflare\.com$|(^|\.)cdn\.jsdelivr\.net$/.test(u.hostname) && /onnxruntime-web|piper-wasm/.test(u.pathname);
  if (e.request.method !== 'GET' || (u.origin !== location.origin && !motorVoz) || u.pathname.includes('/update/')) return;
  e.respondWith(
    fetch(e.request)
      .then((r) => { if (r.ok) { const c = r.clone(); caches.open(C).then((x) => x.put(e.request, c)); } return r; })
      .catch(() => caches.match(e.request).then((m) => m || (e.request.mode === 'navigate' ? caches.match('./index.html').then((h) => h || caches.match('./')) : undefined))),
  );
});
