/* ClassTrack service worker: makes the app open and work with no internet.
   - App files and CDN libraries are cached; they refresh in the background when online.
   - Database calls (Supabase) are never cached; offline changes are queued by the app itself. */
var VERSION = 'ct-v130';
var SHELL = ['./', 'index.html', 'styles.css?v=42', 'app.js', 'importer.js', 'scene3d.js', 'ui.js', 'offline.js', 'config.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/logo.png', 'icons/favicon.png'];
var CDN = ['https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js', 'https://cdn.jsdelivr.net/npm/chart.js@4.4.3/dist/chart.umd.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js'];
function timed(p, ms) { return new Promise(function (res, rej) { var t = setTimeout(function () { rej(new Error('timeout')); }, ms); p.then(function (v) { clearTimeout(t); res(v); }, function (e) { clearTimeout(t); rej(e); }); }); }
var LIBS = /(cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com|fonts\.googleapis\.com|fonts\.gstatic\.com)/;

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) {
    return Promise.all(SHELL.concat(CDN).map(function (u) { return c.add(u).catch(function () { /* optional file */ }); }));
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (/supabase\.(co|in)$/.test(url.hostname) || url.pathname.indexOf('/auth/v1/') >= 0) return; // live data: never cached
  var sameOrigin = url.origin === self.location.origin;
  if (!sameOrigin && !LIBS.test(url.hostname)) return;
  if (req.mode === 'navigate') {   /* newest page when the net is good, saved copy when it is off or slow */
    e.respondWith(caches.match('index.html').then(function (hit) {
      var net = fetch(req).then(function (r) { if (r.ok) { var copy = r.clone(); caches.open(VERSION).then(function (c) { c.put('index.html', copy); }); } return r; });
      if (!hit) return net.catch(function () { return caches.match('./').then(function (r) { return r || new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } }); }); });
      return timed(net, 2500).then(function (r) { return r.ok ? r : hit; }).catch(function () { return hit; });
    }));
    return;
  }
  if (sameOrigin) {   /* app files: newest from the network when it answers fast, otherwise the saved copy */
    e.respondWith(caches.match(req).then(function (hit) {
      var net = fetch(req).then(function (r) { if (r && r.ok) { var cp = r.clone(); caches.open(VERSION).then(function (c) { c.put(req, cp); }); } return r; });
      if (!hit) return net;
      return timed(net, 2500).then(function (r) { return r.ok ? r : hit; }).catch(function () { return hit; });
    }));
    return;
  }
  /* stale-while-revalidate (CDN libraries) */
  e.respondWith(caches.open(VERSION).then(function (c) {
    return c.match(req).then(function (hit) {
      var net = fetch(req).then(function (r) { if (r && (r.ok || r.type === 'opaque')) c.put(req, r.clone()); return r; }).catch(function () { return hit; });
      return hit || timed(net, 6000).then(function (r) { return r || hit; });
    });
  }));
});
