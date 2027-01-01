/* ClassTrack UI polish: 3D card tilt with cursor glow, animated count-up numbers.
   Purely cosmetic; the app works the same without it. */
(function () {
  'use strict';
  var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var fine = !!(window.matchMedia && window.matchMedia('(hover:hover) and (pointer:fine)').matches);

  /* --- tilt: every .card leans toward the pointer and gets a soft light spot --- */
  if (fine && !reduce) {
    var cur = null, MAX = 5;
    document.addEventListener('pointermove', function (e) {
      var card = e.target && e.target.closest ? e.target.closest('.main .card:not(.flush), .main .hero') : null;
      if (cur && cur !== card) reset(cur);
      cur = card;
      if (!card || card.classList.contains('hero')) return;
      var r = card.getBoundingClientRect();
      var x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      card.classList.add('tilting');
      card.style.setProperty('--ry', ((x - 0.5) * 2 * MAX).toFixed(2) + 'deg');
      card.style.setProperty('--rx', ((0.5 - y) * 2 * MAX).toFixed(2) + 'deg');
      card.style.setProperty('--mx', (x * 100).toFixed(1) + '%');
      card.style.setProperty('--my', (y * 100).toFixed(1) + '%');
    }, { passive: true });
    document.addEventListener('pointerleave', function () { if (cur) { reset(cur); cur = null; } });
    function reset(c) {
      c.classList.remove('tilting');
      c.style.setProperty('--rx', '0deg'); c.style.setProperty('--ry', '0deg');
    }
  }

  /* --- count-up for the big dashboard numbers, once per visit to a page (not on every live refresh) --- */
  var lastView = null;
  function countUp() {
    var key = location.hash || '#/dashboard';
    var els = document.querySelectorAll('.stat b, .ring-txt b');
    if (!els.length) return; // skeleton or a page without numbers: wait for real content
    var first = key !== lastView;
    lastView = key;
    if (!first || reduce) return;
    els.forEach(function (el) {
      var raw = el.textContent.trim();
      var m = /^(\d+(?:\.\d+)?)(%?)$/.exec(raw);
      if (!m) return;
      var end = parseFloat(m[1]), dec = (m[1].split('.')[1] || '').length, suffix = m[2];
      if (end === 0) return;
      var t0 = performance.now(), dur = 900;
      (function tick(now) {
        var p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3);
        el.textContent = (end * e).toFixed(dec) + suffix;
        if (p < 1 && el.isConnected) requestAnimationFrame(tick); else el.textContent = raw;
      })(t0);
    });
  }
  var logoDone = false;
  function logo() {
    if (logoDone || !window.Scene3D || !Scene3D.ok || !Scene3D.mountLogo) return;
    var h = null; /* custom image logo: skip 3D tile */
    if (!h || !h.clientWidth) return;
    var c = document.createElement('span'); c.className = 'logo3d'; h.appendChild(c);
    Scene3D.mountLogo(c); h.classList.add('has3d'); logoDone = true;
  }
  function start() {
    var main = document.getElementById('main');
    if (!main || !window.MutationObserver) return;
    var queued = false;
    new MutationObserver(function () {
      if (queued) return; queued = true;
      requestAnimationFrame(function () { queued = false; logo(); countUp(); });
    }).observe(main, { childList: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
