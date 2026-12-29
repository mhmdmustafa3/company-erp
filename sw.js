// حفظ ملفات الموقع على الجهاز لفتح أسرع. بيانات قاعدة البيانات لا تُحفظ أبداً
const CACHE = 'erp-files-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

async function save(request) {
  const response = await fetch(request);
  if (response.ok) (await caches.open(CACHE)).put(request, response.clone());
  return response;
}

self.addEventListener('fetch', e => {
  const { request } = e;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.hostname.endsWith('supabase.co')) return;
  if (request.mode === 'navigate') {
    // الصفحة من الشبكة، ولو بطيئة جداً أو مقطوعة فمن المحفوظ
    const network = save(request);
    const slow = new Promise(done => setTimeout(done, 3000)).then(() => caches.match(request));
    e.respondWith(Promise.race([network, slow.then(saved => saved || network)]).catch(() => caches.match(request)));
  } else if ((url.origin === location.origin && url.search.startsWith('?v=')) || /jsdelivr|fonts\.(googleapis|gstatic)/.test(url.hostname)) {
    e.respondWith(caches.match(request).then(saved => saved || save(request)));
  }
});
