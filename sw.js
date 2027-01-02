// Network dulu, cache sebagai sandaran bila offline
var C = 'andlites-v6', FILES = ['./','index.html','style.css','config.js','logic.js','ui.js','app.js','manifest.json','order.html','customer.js','manifest-kedai.json','agent.html','agent.js','manifest-agent.json','icon-192.png','icon-512.png'];
self.addEventListener('install', function (e) { e.waitUntil(caches.open(C).then(function (c) { return c.addAll(FILES); })); self.skipWaiting(); });
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(function (r) {
    if (r.ok) { var copy = r.clone(); caches.open(C).then(function (c) { c.put(e.request, copy); }); }
    return r;
  }).catch(function () { return caches.match(e.request); }));
});
