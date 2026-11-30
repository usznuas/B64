// Меняйте номер версии при каждом обновлении файлов, чтобы телефон забрал свежую копию
const CACHE = 'b64-screenshots-v2';
const SHARE_CACHE = 'b64-shared'; // временное хранилище файлов, пришедших из меню «Поделиться»
const FILES = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== SHARE_CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Приём изображений из системного меню «Поделиться»: сохраняем и перенаправляем на страницу
async function handleShare(request) {
  const back = n => new URL('index.html?shared=' + n, self.registration.scope).href;
  try {
    const form = await request.formData();
    const files = form.getAll('images').filter(f => typeof f !== 'string');
    const cache = await caches.open(SHARE_CACHE);
    for (const k of await cache.keys()) await cache.delete(k);
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      await cache.put(
        new URL('shared/' + i, self.registration.scope).href,
        new Response(f, { headers: {
          'Content-Type': f.type || 'application/octet-stream',
          'X-Name': encodeURIComponent(f.name || ('image-' + (i + 1)))
        } })
      );
    }
    return Response.redirect(back(files.length), 303);
  } catch (err) {
    return Response.redirect(back(0), 303);
  }
}

// Сначала кэш (работает офлайн), параллельно тихо обновляем копию из сети
self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method === 'POST' && url.pathname === new URL('share-target', self.registration.scope).pathname) {
    e.respondWith(handleShare(req));
    return;
  }
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    caches.open(CACHE).then(async cache => {
      const cached = await cache.match(req, { ignoreSearch: true });
      const network = fetch(req).then(res => {
        if (res && res.ok && !url.search) cache.put(req, res.clone());
        return res;
      }).catch(() => null);
      return cached || (await network) || (req.mode === 'navigate' ? cache.match('./index.html') : Response.error());
    })
  );
});
