/* ClassTrack 3D scenes (Three.js r128) — "Neon Reactor" edition.
   1) Dashboard dial: a neon cyan→violet→pink 3D ring that fills to today's attendance %, tumbling gyro rings, one
      glowing orbiting bead per student (green = present, blue = leave, red = absent, grey = not marked yet).
   2) Login "campus" scene: graduation cap, stacked books, wireframe globe, pencil, orbit rings with a satellite
      and sparkles. Reacts to the mouse (parallax).
   Everything is guarded: without WebGL or Three.js the app keeps its 2D visuals and nothing else changes. */
(function () {
  'use strict';
  var T = window.THREE;
  var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  function hasGL() {
    try {
      var c = document.createElement('canvas');
      return !!(window.WebGLRenderingContext && (c.getContext('webgl') || c.getContext('experimental-webgl')));
    } catch (e) { return false; }
  }
  var noop = function () {};
  var API = { ok: false, dial: { attach: function () { return false; }, detach: noop }, mountCap: function () { return noop; } };
  window.Scene3D = API;
  if (!T || !hasGL()) return;
  API.ok = true;

    var VIOLET = 0x7a3dff, CYAN = 0x00d4ff, AMBER = 0xffb81c, INK = 0x17195a, PAPER = 0xf4f1ff;

  function makeRenderer() {
    var r = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.outputEncoding = T.sRGBEncoding;
    r.setClearColor(0x000000, 0);
    return r;
  }
  function addLights(scene) {
    scene.add(new T.AmbientLight(0x6a5cff, 0.5));
    var key = new T.DirectionalLight(0xffffff, 1.15); key.position.set(3, 5, 6); scene.add(key);
    var rim = new T.PointLight(0xff2e93, 2.0, 40); rim.position.set(-5, -2, 4); scene.add(rim);
    var cool = new T.PointLight(CYAN, 1.8, 40); cool.position.set(5, 3, 3); scene.add(cool);
    var warm = new T.PointLight(AMBER, 0.7, 40); warm.position.set(0, -5, 4); scene.add(warm);
  }
  function glossy(color, emissive) {
    return new T.MeshPhysicalMaterial({ color: color, metalness: 0.35, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.15, emissive: emissive || 0x000000 });
  }
  function gemMat(color) {
    return new T.MeshStandardMaterial({ color: color, emissive: color, emissiveIntensity: 0.35, metalness: 0.2, roughness: 0.18, flatShading: true });
  }
  function disposeTree(obj) {
    obj.traverse(function (o) {
      if (o.geometry) o.geometry.dispose();
      if (o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach(function (m) { m.dispose(); }); }
    });
  }

  /* ------------------------------------------------------------ neon helpers */
  var N_CYAN = 0x00e5ff, N_VIOLET = 0x8a3dff, N_PINK = 0xff2e93, N_GOLD = 0xffc233, N_LIME = 0x2bffa0;
  function glowTex(r, g, b) {
    var c = document.createElement('canvas'); c.width = c.height = 128;
    var x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(' + r + ',' + g + ',' + b + ',0.95)');
    gr.addColorStop(0.35, 'rgba(' + r + ',' + g + ',' + b + ',0.32)');
    gr.addColorStop(1, 'rgba(' + r + ',' + g + ',' + b + ',0)');
    x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
    var tx = new T.CanvasTexture(c); tx.userData = { rgb: r + ',' + g + ',' + b };
    return tx;
  }
  function glowMat(tex, opacity) {
    return new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: opacity == null ? 1 : opacity });
  }
  function glowSprite(tex, scale, opacity) {
    var s = new T.Sprite(glowMat(tex, opacity)); s.scale.set(scale, scale, 1); return s;
  }
  function neonGem(color) {
    return new T.MeshStandardMaterial({ color: color, emissive: color, emissiveIntensity: 0.85, metalness: 0.3, roughness: 0.15, flatShading: true });
  }

  /* torus whose vertices fade cyan -> violet -> hot pink along the arc (t=0 leading edge, t=1 at 12 o'clock) */
  var C_A = new T.Color(N_CYAN), C_M = new T.Color(N_VIOLET), C_B = new T.Color(N_PINK), C_T = new T.Color();
  function setArcColors(light) {
    /* light mode: deeper, richer stops so the ring stays vivid on a pale card */
    C_A.set(light ? 0x00c6ff : N_CYAN); C_M.set(light ? 0x4f46e5 : N_VIOLET); C_B.set(light ? 0xa855f7 : N_PINK);
  }
  function gradTorus(R, r, rs, ts, arc) {
    var g = new T.TorusGeometry(R, r, rs, ts, arc);
    var p = g.attributes.position, col = new Float32Array(p.count * 3);
    for (var i = 0; i < p.count; i++) {
      var a = Math.atan2(p.getY(i), p.getX(i)); if (a < 0) a += Math.PI * 2;
      var t = arc > 0 ? Math.min(1, Math.max(0, a / arc)) : 0;
      if (a > arc + 0.01) t = 1; // seam vertices
      if (t < 0.5) C_T.copy(C_A).lerp(C_M, t * 2); else C_T.copy(C_M).lerp(C_B, (t - 0.5) * 2);
      col[i * 3] = C_T.r; col[i * 3 + 1] = C_T.g; col[i * 3 + 2] = C_T.b;
    }
    g.setAttribute('color', new T.BufferAttribute(col, 3));
    return g;
  }


  /* ------------------------------------------------------------ drag-to-spin (trackball)
     Finger or mouse drag turns the model like a ball, in place (it never moves). Free in every direction, keeps a little
     inertia after release and eases back to the front after a moment so the dial stays readable. */
  function makeSpinner(el, grp, render) {
    var AX = new T.Vector3(1, 0, 0), AY = new T.Vector3(0, 1, 0), ID = new T.Quaternion();
    var qa = new T.Quaternion(), qb = new T.Quaternion(), q = grp.quaternion.clone();
    var drag = false, pid = null, lx = 0, ly = 0, lt = 0, vx = 0, vy = 0, idle = 0, K = 0.011;
    var prevTA = el.style.touchAction, prevPE = el.style.pointerEvents, prevCur = el.style.cursor, prevUS = el.style.userSelect;
    el.style.touchAction = 'none'; el.style.pointerEvents = 'auto'; el.style.cursor = 'grab'; el.style.userSelect = 'none'; el.style.webkitUserSelect = 'none';
    function turn(ax, ay) {
      qa.setFromAxisAngle(AY, ax); qb.setFromAxisAngle(AX, ay);
      q.premultiply(qa).premultiply(qb).normalize();
    }
    function down(e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      drag = true; pid = e.pointerId; lx = e.clientX; ly = e.clientY; lt = performance.now(); vx = vy = 0; idle = 0;
      try { el.setPointerCapture(pid); } catch (x) { /* ignore */ }
      el.style.cursor = 'grabbing';
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
      if (e.cancelable) e.preventDefault();
    }
    function move(e) {
      if (!drag || e.pointerId !== pid) return;
      var dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY; lt = performance.now();
      turn(dx * K, dy * K);
      vx = dx * K; vy = dy * K;
      grp.quaternion.copy(q);
      if (render) render();
      if (e.cancelable) e.preventDefault();
    }
    function up(e) {
      if (!drag || (e && e.pointerId !== pid)) return;
      drag = false; el.style.cursor = 'grab';
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      try { el.releasePointerCapture(pid); } catch (x) { /* ignore */ }
      if (performance.now() - lt > 90) { vx = vy = 0; }   // finger rested before lifting: no fling
    }
    function noScroll(e) { if (e.cancelable) e.preventDefault(); }   // iOS/older browsers: keep the page still while spinning
    el.addEventListener('pointerdown', down);
    el.addEventListener('touchstart', noScroll, { passive: false });
    el.addEventListener('touchmove', noScroll, { passive: false });
    el.addEventListener('dragstart', noScroll);
    return {
      update: function (dt) {
        var f = dt * 60;
        if (drag) { idle = 0; }
        else if (Math.abs(vx) + Math.abs(vy) > 0.0008) {
          turn(vx * f, vy * f);
          var d = Math.pow(0.9, f); vx *= d; vy *= d; idle = 0;
        } else {
          idle += dt;
          if (idle > 2.2) q.slerp(ID, Math.min(1, dt * 1.6));   // drift back to the front view
        }
        grp.quaternion.copy(q);
      },
      dispose: function () {
        el.removeEventListener('pointerdown', down); el.removeEventListener('touchstart', noScroll); el.removeEventListener('touchmove', noScroll); el.removeEventListener('dragstart', noScroll);
        window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
        el.style.touchAction = prevTA; el.style.pointerEvents = prevPE; el.style.cursor = prevCur; el.style.userSelect = prevUS;
      }
    };
  }

  /* ------------------------------------------------------------ dashboard dial: "Neon Reactor" */
  var D = null, dead = false;

  function buildDial() {
    var renderer = makeRenderer();
    var scene = new T.Scene();
    var camera = new T.PerspectiveCamera(36, 1.2, 0.1, 60);
    camera.position.set(0, 0, 7);
    var amb = new T.AmbientLight(0x6a5cff, 0.55); scene.add(amb);
    var key = new T.DirectionalLight(0xffffff, 1.1); key.position.set(3, 5, 6); scene.add(key);
    var lp = new T.PointLight(N_PINK, 2.4, 30); lp.position.set(-4, -2, 4); scene.add(lp);
    var lc = new T.PointLight(N_CYAN, 2.2, 30); lc.position.set(4, 3, 4); scene.add(lc);
    var spin = new T.Group(); scene.add(spin);
    var root = new T.Group(); spin.add(root);

    /* neon backlight */
    var gVio = glowSprite(glowTex(138, 61, 255), 7.6, 0.6); gVio.position.set(0, 0, -1.6); root.add(gVio);
    var gPink = glowSprite(glowTex(255, 46, 147), 5.6, 0.5); gPink.position.set(-1.3, -0.7, -1.2); root.add(gPink);
    var gCyan = glowSprite(glowTex(0, 229, 255), 5.2, 0.42); gCyan.position.set(1.4, 0.9, -1.4); root.add(gCyan);

    /* dark glass track + glowing gradient arc */
    var track = new T.Mesh(
      new T.TorusGeometry(1.5, 0.2, 20, 96),
      new T.MeshPhysicalMaterial({ color: 0x14104a, metalness: 0.5, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.2, emissive: 0x1a1470, emissiveIntensity: 0.5 })
    );
    root.add(track);
    var arc = new T.Mesh(gradTorus(1.5, 0.22, 24, 16, 0.5),
      new T.MeshPhysicalMaterial({ vertexColors: true, metalness: 0.25, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08, emissive: 0x6a22b0, emissiveIntensity: 0.9 }));
    root.add(arc);
    var arcGlow = new T.Mesh(gradTorus(1.5, 0.4, 16, 16, 0.5),
      new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.22, blending: T.AdditiveBlending, depthWrite: false }));
    root.add(arcGlow);
    var tex = { pink: glowTex(255, 46, 147), cyan: glowTex(0, 229, 255), lime: glowTex(0, 210, 70), blue: glowTex(77, 166, 255), red: glowTex(255, 20, 30), gold: glowTex(255, 194, 51) };
    var capGeo = new T.SphereGeometry(0.23, 24, 16);
    var capA = new T.Mesh(capGeo, new T.MeshStandardMaterial({ color: N_PINK, emissive: N_PINK, emissiveIntensity: 0.9, roughness: 0.2 }));
    var capB = new T.Mesh(capGeo, new T.MeshStandardMaterial({ color: N_CYAN, emissive: N_CYAN, emissiveIntensity: 0.9, roughness: 0.2 }));
    var capBGlow = glowSprite(tex.cyan, 1.5, 0.9); capB.add(capBGlow);
    capA.add(glowSprite(tex.pink, 1.2, 0.8));
    root.add(capA); root.add(capB);

    /* centre: dark glass orb (keeps the % readable) + faint wire globe + tumbling gyro rings */
    var orb = new T.Mesh(new T.SphereGeometry(1.08, 40, 30), new T.MeshBasicMaterial({ color: 0x0b0838, transparent: true, opacity: 0.72 }));
    root.add(orb);
    var core = new T.Group(); root.add(core);
    var wire = new T.Mesh(new T.IcosahedronGeometry(1.1, 2), new T.MeshBasicMaterial({ color: 0x7a6bff, wireframe: true, transparent: true, opacity: 0.2 }));
    core.add(wire);
    var gyroA = new T.Mesh(new T.TorusGeometry(1.25, 0.022, 8, 120), new T.MeshBasicMaterial({ color: N_CYAN, transparent: true, opacity: 0.9 }));
    var gyroB = new T.Mesh(new T.TorusGeometry(1.25, 0.022, 8, 120), new T.MeshBasicMaterial({ color: N_PINK, transparent: true, opacity: 0.9 }));
    root.add(gyroA); root.add(gyroB);

    /* tick dial */
    var ticks = new T.Group(); root.add(ticks);
    var tickGeo = new T.BoxGeometry(0.03, 0.11, 0.03);
    for (var q = 0; q < 60; q++) {
      var ta = (q / 60) * Math.PI * 2, big = q % 5 === 0;
      var tk = new T.Mesh(tickGeo, new T.MeshBasicMaterial({ color: big ? 0xffffff : 0x8a7dff, transparent: true, opacity: big ? 0.95 : 0.5 }));
      tk.position.set(Math.cos(ta) * 1.9, Math.sin(ta) * 1.9, 0); tk.rotation.z = ta - Math.PI / 2; tk.scale.y = big ? 1.8 : 1;
      ticks.add(tk);
    }

    /* one bead per student */
    var halo = new T.Group(); halo.rotation.x = 1.0; root.add(halo);
    var beadMat = {}, beadGlow = {};
    var BC = { present: [0x00c93f, tex.lime], leave: [0x2f8dff, tex.blue], absent: [0xf5111e, tex.red], none: [0x5d5fb0, null] };
    Object.keys(BC).forEach(function (k) {
      beadMat[k] = new T.MeshStandardMaterial({
        color: BC[k][0], emissive: BC[k][0], emissiveIntensity: k === 'none' ? 0.15 : 0.45,
        roughness: 0.4, metalness: 0, transparent: k === 'none', opacity: k === 'none' ? 0.6 : 1
      });
      beadGlow[k] = BC[k][1] ? glowMat(BC[k][1], 0.45) : null;
    });

    /* neon crystals */
    var gems = new T.Group(); root.add(gems);
    [
      [new T.OctahedronGeometry(0.22), N_CYAN, -1.7, 1.7, 0.4],
      [new T.IcosahedronGeometry(0.18), N_GOLD, 1.9, 1.5, 0.2],
      [new T.TetrahedronGeometry(0.22), N_PINK, -1.9, -1.65, 0.5],
      [new T.OctahedronGeometry(0.16), N_LIME, 1.7, -1.8, 0.3]
    ].forEach(function (d, i) {
      var m = new T.Mesh(d[0], neonGem(d[1])); m.position.set(d[2], d[3], d[4]); m.userData.seed = i * 1.7; m.userData.y0 = d[3];
      m.add(glowSprite(glowTex((d[1] >> 16) & 255, (d[1] >> 8) & 255, d[1] & 255), 1.1, 0.55));
      gems.add(m);
    });

    /* outer orbit with a glowing satellite */
    var orbit = new T.Group(); orbit.rotation.x = 1.25; orbit.rotation.y = 0.35; root.add(orbit);
    var orbitRing = new T.Mesh(new T.TorusGeometry(2.5, 0.014, 8, 128), new T.MeshBasicMaterial({ color: N_PINK, transparent: true, opacity: 0.55 }));
    orbit.add(orbitRing);
    var sat = new T.Mesh(new T.SphereGeometry(0.12, 16, 12), new T.MeshStandardMaterial({ color: N_GOLD, emissive: N_GOLD, emissiveIntensity: 1, roughness: 0.3 }));
    sat.add(glowSprite(tex.gold, 1.2, 0.9));
    orbit.add(sat);

    /* expanding shockwave rings from the centre */
    var pulses = [0, 1, 2].map(function () {
      var m = new T.Mesh(new T.TorusGeometry(1.12, 0.018, 8, 120), new T.MeshBasicMaterial({ color: N_PINK, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false }));
      root.add(m); return m;
    });
    /* comet trail behind the satellite */
    var trail = [];
    for (var k = 1; k <= 9; k++) {
      var tr = glowSprite(tex.gold, 0.5 * (1 - k / 11), 0.7 * (1 - k / 10)); orbit.add(tr); trail.push(tr);
    }
    /* coloured sparkles */
    var N = 90, pos = new Float32Array(N * 3), cols = new Float32Array(N * 3), pal = [new T.Color(N_PINK), new T.Color(N_CYAN), new T.Color(0xffffff), new T.Color(N_VIOLET)];
    for (var i = 0; i < N; i++) {
      var r = 2.5 + Math.random() * 0.9, th = Math.random() * Math.PI * 2;
      pos[i * 3] = Math.cos(th) * r * 0.95; pos[i * 3 + 1] = (Math.random() - 0.5) * 3.6; pos[i * 3 + 2] = Math.sin(th) * r * 0.5;
      var pc = pal[i % 4]; cols[i * 3] = pc.r; cols[i * 3 + 1] = pc.g; cols[i * 3 + 2] = pc.b;
    }
    var pg = new T.BufferGeometry();
    pg.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); pg.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
    var sparks = new T.Points(pg, new T.PointsMaterial({ vertexColors: true, size: 0.07, transparent: true, opacity: 0.95, blending: T.AdditiveBlending, depthWrite: false }));
    root.add(sparks);

    return {
      spin: spin, spinner: null, amb: amb, keyL: key, lp: lp, lc: lc, orb: orb, wire: wire, track: track, orbitRing: orbitRing, pal: pal, light: false, gk: 1, ek: 0.85,
      renderer: renderer, scene: scene, camera: camera, root: root, arc: arc, arcGlow: arcGlow, capA: capA, capB: capB, capBGlow: capBGlow,
      halo: halo, gems: gems, core: core, gyroA: gyroA, gyroB: gyroB, ticks: ticks, orbit: orbit, sat: sat, pulses: pulses, trail: trail, sparks: sparks, gVio: gVio, gPink: gPink, gCyan: gCyan,
      beadGeo: new T.SphereGeometry(0.115, 18, 14), beadMat: beadMat, beadGlow: beadGlow,
      shown: 0, target: 0, key: '', host: null, hero: null, raf: 0, last: 0, running: false,
      mx: 0, my: 0, tx: 0, ty: 0, ro: null
    };
  }
  /* ------------------------------------------------------------ light / dark theme for the dial */
  var LP = {
    dark:  { amb: [0x6a5cff, 0.55], key: 1.1, lp: 2.4, lc: 2.2, gk: 1, ek: 0.85, track: [0x14104a, 0x1a1470, 0.5], orb: [0x0b0838, 0.72], wire: [0x7a6bff, 0.2],
             gyroA: N_CYAN, gyroB: N_PINK, tickBig: [0xffffff, 0.95], tickSm: [0x8a7dff, 0.5], orbit: [N_PINK, 0.55], none: [0x5d5fb0, 0.15, 0.6], gem: 0.85, white: 0xffffff, spark: [0.07, 0.95], blend: 'add', arcEm: 0x6a22b0 },
    light: { amb: [0xdfe6ff, 0.6], key: 0.75, lp: 1.2, lc: 1.2, gk: 0.8, ek: 0.55, track: [0x8b9bff, 0x5b5bf0, 0.4], orb: [0xf4f6ff, 0.9], wire: [0xffffff, 0.3],
             gyroA: 0x2563eb, gyroB: 0xa855f7, tickBig: [0x1e3a8a, 1], tickSm: [0x6366f1, 0.7], orbit: [0xa855f7, 0.6], none: [0x6b7bd6, 0.1, 0.95], gem: 0.3, white: 0x6366f1, spark: [0.22, 1], blend: 'norm', arcEm: 0x4f46e5 }
  };
  /* light-mode palette swaps for glow textures, beads, gems (dark values are restored exactly) */
  var LTINT = { '255,46,147': [168, 85, 247], '138,61,255': [102, 126, 234], '0,229,255': [0, 198, 255], '0,210,70': [34, 197, 94], '77,166,255': [59, 130, 246], '255,20,30': [239, 68, 68], '255,194,51': [245, 158, 11] };
  var tintCache = {};
  function tintMap(rgb) {
    var t = LTINT[rgb]; if (!t) return null;
    var k = t.join(',');
    return tintCache[k] || (tintCache[k] = glowTex(t[0], t[1], t[2]));
  }
  function tintMat(m, light) {
    if (!m || !m.map || !m.map.userData) return;
    if (!m.userData.m0) m.userData.m0 = m.map;
    var base = m.userData.m0, nm = light ? tintMap(base.userData.rgb) : null;
    m.map = nm || base; m.needsUpdate = true;
  }
  var GEM_L = [0x00b8ff, 0xffa51f, 0xa855f7, 0x22c55e], GEM_D = [N_CYAN, N_GOLD, N_PINK, N_LIME];
  function applyTheme(light) {
    if (!D) return;
    var P = light ? LP.light : LP.dark;
    D.light = light; D.gk = P.gk; D.ek = P.ek;
    setArcColors(light);
    D.amb.color.set(P.amb[0]); D.amb.intensity = P.amb[1];
    D.keyL.intensity = P.key; D.lp.intensity = P.lp; D.lc.intensity = P.lc;
    D.track.material.color.set(P.track[0]); D.track.material.emissive.set(P.track[1]); D.track.material.emissiveIntensity = P.track[2];
    D.arc.material.emissive.set(P.arcEm);
    /* centre orb: original dark glass in dark mode; a soft periwinkle ball in light mode (not white, not black) */
    if (!D.orbDark) D.orbDark = D.orb.material;
    if (light) {
      if (!D.orbLight) {
        /* gradient ball: sky-blue (top-left) -> indigo -> purple (bottom-right) with a soft glossy highlight, painted into the vertices */
        var og = D.orb.geometry, op = og.attributes.position, oc = new Float32Array(op.count * 3);
        var c1 = new T.Color(0x22b8ff).convertSRGBToLinear(), c2 = new T.Color(0x5b5bf0).convertSRGBToLinear(), c3 = new T.Color(0xb05cf7).convertSRGBToLinear(), ct = new T.Color();
        var hd = new T.Vector3(-0.4, 0.5, 0.75).normalize(), ov = new T.Vector3();
        for (var oi = 0; oi < op.count; oi++) {
          var ox = op.getX(oi), oy = op.getY(oi), oz = op.getZ(oi);
          var tt = Math.min(1, Math.max(0, ((ox * 0.55 - oy * 0.75) / 1.08 + 1) / 2));
          if (tt < 0.5) ct.copy(c1).lerp(c2, tt * 2); else ct.copy(c2).lerp(c3, (tt - 0.5) * 2);
          ov.set(ox, oy, oz).normalize();
          var hl = Math.pow(Math.max(0, ov.dot(hd)), 10) * 0.4;
          oc[oi * 3] = ct.r + (1 - ct.r) * hl; oc[oi * 3 + 1] = ct.g + (1 - ct.g) * hl; oc[oi * 3 + 2] = ct.b + (1 - ct.b) * hl;
        }
        og.setAttribute('color', new T.BufferAttribute(oc, 3));
        D.orbLight = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.97 });
      }
      D.orb.material = D.orbLight;
    } else { D.orbDark.color.set(0x0b0838); D.orbDark.opacity = 0.72; D.orb.material = D.orbDark; }
    D.wire.material.color.set(P.wire[0]); D.wire.material.opacity = P.wire[1];
    D.gyroA.material.color.set(P.gyroA); D.gyroB.material.color.set(P.gyroB);
    D.ticks.children.forEach(function (tk, q) {
      var c = q % 5 === 0 ? P.tickBig : P.tickSm; tk.material.color.set(c[0]); tk.material.opacity = c[1];
    });
    D.orbitRing.material.color.set(P.orbit[0]); D.orbitRing.material.opacity = P.orbit[1];
    D.beadMat.none.color.set(P.none[0]); D.beadMat.none.emissive.set(P.none[0]); D.beadMat.none.emissiveIntensity = P.none[1]; D.beadMat.none.opacity = P.none[2];
    var bl = P.blend === 'add' ? T.AdditiveBlending : T.NormalBlending;
    D.root.traverse(function (o) {
      var m = o.material;
      if (o.isSprite || (o.isMesh && m && m.blending === T.AdditiveBlending) || (o.isMesh && m && m.userData && m.userData.glowy)) {
        if (!m.userData) m.userData = {};
        if (m.userData.o0 == null) m.userData.o0 = m.opacity;
        m.blending = bl; m.needsUpdate = true;
        if (o.isSprite) {
          var km = 0.6;
          if (o.parent && o.parent.parent === D.gems) km = 0.38;        // crystal halos: subtler so the facets read
          else if (D.trail.indexOf(o) >= 0) km = 0.95;                  // comet tail: keep it coloured
          else if (o.parent === D.sat) km = 0.55;
          m.opacity = m.userData.o0 * (light ? km : 1);
        }
      }
      if (o.isMesh && m && m.emissiveIntensity != null && o.parent === D.gems) m.emissiveIntensity = P.gem;
    });
    Object.keys(D.beadGlow).forEach(function (k) {
      var bm = D.beadGlow[k]; if (!bm) return;
      if (bm.userData.o0 == null) bm.userData.o0 = bm.opacity;
      bm.blending = bl; bm.opacity = bm.userData.o0 * (light ? 0.22 : 1); bm.needsUpdate = true;
    });
    /* palette: attendance beads, accent bead, gems, sprite glows */
    var BCL = { present: [0x0b8a3e, 0x00c93f], leave: [0x1d4ed8, 0x2f8dff], absent: [0xd1202f, 0xf5111e] };
    Object.keys(BCL).forEach(function (k) { var cc = BCL[k][light ? 0 : 1]; D.beadMat[k].color.set(cc); D.beadMat[k].emissive.set(cc); D.beadMat[k].emissiveIntensity = light ? 0.1 : 0.45; });
    var accent = light ? 0xa855f7 : N_PINK;
    D.capA.material.color.set(accent); D.capA.material.emissive.set(accent);
    D.gems.children.forEach(function (g, gi) { var gc = (light ? GEM_L : GEM_D)[gi]; g.material.color.set(gc); g.material.emissive.set(gc); });
    D.root.traverse(function (o) { if (o.isSprite) tintMat(o.material, light); });
    Object.keys(D.beadGlow).forEach(function (k) { if (D.beadGlow[k]) tintMat(D.beadGlow[k], light); });
    D.arcGlow.material.opacity = light ? 0.3 : 0.22;
    D.arcGlow.material.userData.glowy = true;
    D.pulses.forEach(function (p) { p.material.color.set(light ? 0xa855f7 : N_PINK); p.material.blending = bl; p.material.needsUpdate = true; });
    D.sparks.material.blending = bl; D.sparks.material.size = P.spark[0]; D.sparks.material.opacity = P.spark[1]; D.sparks.material.needsUpdate = true;
    /* sparkles: round, saturated dots on the light card (the dark-mode look is restored exactly) */
    if (!D.dotTex) {
      var dc = document.createElement('canvas'); dc.width = dc.height = 64;
      var dx = dc.getContext('2d'), dgr = dx.createRadialGradient(32, 32, 0, 32, 32, 32);
      dgr.addColorStop(0, 'rgba(255,255,255,1)'); dgr.addColorStop(0.6, 'rgba(255,255,255,0.95)'); dgr.addColorStop(1, 'rgba(255,255,255,0)');
      dx.fillStyle = dgr; dx.fillRect(0, 0, 64, 64);
      D.dotTex = new T.CanvasTexture(dc);
    }
    D.sparks.material.map = light ? D.dotTex : null;
    /* soft coloured halo under every dot so they glow and stay visible on the light card */
    if (!D.sparkHalo) {
      var hc = document.createElement('canvas'); hc.width = hc.height = 64;
      var hx = hc.getContext('2d'), hgr = hx.createRadialGradient(32, 32, 0, 32, 32, 32);
      hgr.addColorStop(0, 'rgba(255,255,255,0.9)'); hgr.addColorStop(0.35, 'rgba(255,255,255,0.45)'); hgr.addColorStop(1, 'rgba(255,255,255,0)');
      hx.fillStyle = hgr; hx.fillRect(0, 0, 64, 64);
      D.sparkHalo = new T.Points(D.sparks.geometry, new T.PointsMaterial({ vertexColors: true, size: 0.5, map: new T.CanvasTexture(hc), transparent: true, opacity: 0.4, depthWrite: false }));
      D.root.add(D.sparkHalo);
    }
    D.sparkHalo.visible = light;
    var SP = light ? [0x9333ea, 0x0ea5e9, 0x4f46e5, 0xf59e0b] : [N_PINK, N_CYAN, 0xffffff, N_VIOLET];
    var ca = D.sparks.geometry.attributes.color, sc = new T.Color();
    for (var i = 0; i < ca.count; i++) { sc.set(SP[i % 4]); ca.setXYZ(i, sc.r, sc.g, sc.b); }
    ca.needsUpdate = true;
    /* crystals: bolder in light mode, with crisp white facet edges */
    D.gems.children.forEach(function (g) {
      if (!g.userData.edges) {
        g.userData.edges = new T.LineSegments(new T.EdgesGeometry(g.geometry), new T.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 }));
        g.add(g.userData.edges);
      }
      g.userData.edges.visible = light; g.scale.setScalar(light ? 1.2 : 1);
    });
    /* satellite */
    D.sat.material.color.set(light ? 0xf59e0b : N_GOLD); D.sat.material.emissive.set(light ? 0xf59e0b : N_GOLD); D.sat.material.emissiveIntensity = light ? 0.6 : 1;
    D.key2 = null; D.arc.material.needsUpdate = true;
    setArc(D.shown);
  }
  function setArc(rate) {
    var a = Math.max(0.02, Math.min(rate, 100) / 100 * Math.PI * 2 * 0.9999);
    var segs = Math.max(8, Math.round(128 * a / (Math.PI * 2)) + 8);
    D.arc.geometry.dispose(); D.arc.geometry = gradTorus(1.5, 0.22, 24, segs, a);
    D.arcGlow.geometry.dispose(); D.arcGlow.geometry = gradTorus(1.5, 0.4, 16, segs, a);
    D.arc.rotation.z = D.arcGlow.rotation.z = Math.PI / 2 - a; // starts at 12 o'clock and fills clockwise
    D.capA.position.set(0, 1.5, 0);
    D.capB.position.set(Math.cos(Math.PI / 2 - a) * 1.5, Math.sin(Math.PI / 2 - a) * 1.5, 0);
    var on = rate > 0.05;
    D.arc.visible = D.arcGlow.visible = D.capA.visible = D.capB.visible = on;
  }
  function setBeads(c) {
    var key = [c.present, c.leave, c.absent, c.unmarked].join();
    if (D.key === key) return;
    D.key = key;
    while (D.halo.children.length) D.halo.remove(D.halo.children[0]);
    var list = [];
    [['present', c.present], ['leave', c.leave], ['absent', c.absent], ['none', c.unmarked]].forEach(function (p) {
      for (var i = 0; i < (p[1] || 0); i++) list.push(p[0]);
    });
    var MAX = 72, pick = list;
    if (list.length > MAX) { pick = []; for (var j = 0; j < MAX; j++) pick.push(list[Math.floor(j * list.length / MAX)]); }
    var n = pick.length;
    for (var i2 = 0; i2 < n; i2++) {
      var ang = (i2 / n) * Math.PI * 2;
      var m = new T.Mesh(D.beadGeo, D.beadMat[pick[i2]]);
      m.position.set(Math.cos(ang) * 2.2, Math.sin(ang) * 2.2, 0);
      if (D.beadGlow[pick[i2]]) { var s = new T.Sprite(D.beadGlow[pick[i2]]); s.scale.set(0.55, 0.55, 1); m.add(s); }
      D.halo.add(m);
    }
  }
  function fit() {
    if (!D || !D.host) return;
    var w = D.host.clientWidth, h = D.host.clientHeight;
    if (!w || !h) return;
    D.renderer.setSize(w, h, false);
    D.camera.aspect = w / h;
    /* pull the camera back on narrow boxes so the bead halo and orbit are never cropped */
    D.camera.position.z = Math.max(6.6, 8.9 / (w / h));
    D.camera.updateProjectionMatrix();
    if (!D.running) D.renderer.render(D.scene, D.camera);
  }
  function onMove(e) {
    if (!D || !D.hero) return;
    var r = D.hero.getBoundingClientRect();
    D.mx = ((e.clientX - r.left) / r.width) * 2 - 1;
    D.my = ((e.clientY - r.top) / r.height) * 2 - 1;
  }
  function onLeave() { if (D) { D.mx = 0; D.my = 0; } }
  function unbind() {
    if (!D) return;
    if (D.hero) { D.hero.removeEventListener('pointermove', onMove); D.hero.removeEventListener('pointerleave', onLeave); }
    if (D.ro) { D.ro.disconnect(); D.ro = null; }
    if (D.spinner) { D.spinner.dispose(); D.spinner = null; }
    D.hero = null;
  }
  function frame(now) {
    if (!D || !D.running) return;
    D.raf = requestAnimationFrame(frame);
    if (document.hidden) return;
    var dt = Math.min(0.05, ((now - D.last) / 1000) || 0.016); D.last = now;
    if (D.shown !== D.target) {
      D.shown += (D.target - D.shown) * Math.min(1, dt * 4.5);
      if (Math.abs(D.target - D.shown) < 0.05) D.shown = D.target;
      setArc(D.shown);
    }
    var t = now / 1000;
    if (D.spinner) D.spinner.update(dt);
    D.halo.rotation.z += dt * 0.32;
    D.tx += (D.mx - D.tx) * 0.06; D.ty += (D.my - D.ty) * 0.06;
    D.root.rotation.y = Math.sin(t * 0.5) * 0.28 + D.tx * 0.55;
    D.root.rotation.x = Math.cos(t * 0.4) * 0.12 - D.ty * 0.45;
    D.gems.children.forEach(function (g) {
      g.rotation.x += dt * 0.8; g.rotation.y += dt * 1.0;
      g.position.y = g.userData.y0 + Math.sin(t * 1.1 + g.userData.seed) * 0.16;
    });
    D.core.rotation.y = t * 0.35; D.core.rotation.x = t * 0.2;
    D.gyroA.rotation.set(t * 0.8, t * 0.5, 0);
    D.gyroB.rotation.set(1.4 - t * 0.6, t * 0.7 + 1, 0.5);
    D.ticks.rotation.z = -t * 0.06;
    D.sat.position.set(Math.cos(t * 0.9) * 2.5, Math.sin(t * 0.9) * 2.5, 0);
    D.pulses.forEach(function (m, i) {
      var p = ((t * 0.32) + i / 3) % 1;
      m.scale.setScalar(1 + p * 1.15);
      m.material.opacity = Math.sin(p * Math.PI) * 0.5 * (1 - p * 0.4);
    });
    D.trail.forEach(function (tr, i) {
      var ta = t * 0.9 - (i + 1) * 0.085;
      tr.position.set(Math.cos(ta) * 2.5, Math.sin(ta) * 2.5, 0);
    });
    D.arc.material.emissiveIntensity = D.ek + Math.sin(t * 2) * 0.2;
    D.capBGlow.material.opacity = (0.8 + Math.sin(t * 3) * 0.15) * (D.light ? 0.6 : 1);
    D.gVio.material.opacity = (0.55 + Math.sin(t * 1.4) * 0.08) * D.gk;
    D.gPink.material.opacity = (0.48 + Math.sin(t * 1.1 + 1) * 0.07) * D.gk;
    D.sparks.rotation.y = t * 0.08;
    if (D.sparkHalo) D.sparkHalo.rotation.y = D.sparks.rotation.y;
    if (D.light) D.sparks.material.opacity = 0.82 + Math.sin(t * 3) * 0.18;   // gentle twinkle (light mode only)
    D.renderer.render(D.scene, D.camera);
  }

  API.dial.attach = function (host, data) {
    if (dead || !host) return false;
    try {
      if (!D) D = buildDial();
      unbind();
      try { applyTheme(document.documentElement.dataset.theme !== 'dark'); } catch (e1) { console.warn('dial theme', e1); }
      D.host = host;
      host.appendChild(D.renderer.domElement);
      try { D.spinner = makeSpinner(host, D.spin, reduce ? function () { D.renderer.render(D.scene, D.camera); } : null); } catch (e2) { console.warn('dial spin', e2); }
      D.target = Math.max(0, Math.min(100, data.rate || 0));
      if (reduce) D.shown = D.target;
      setBeads(data);
      setArc(D.shown);
      D.hero = host.closest ? host.closest('.hero') : null;
      if (D.hero) { D.hero.addEventListener('pointermove', onMove); D.hero.addEventListener('pointerleave', onLeave); }
      if (window.ResizeObserver) { D.ro = new ResizeObserver(fit); D.ro.observe(host); }
      fit();
      if (reduce) { D.renderer.render(D.scene, D.camera); }
      else if (!D.running) { D.running = true; D.last = performance.now(); D.raf = requestAnimationFrame(frame); }
      return true;
    } catch (e) {
      console.warn('3D dial unavailable, using the 2D ring.', e);
      dead = true; API.dial.detach();
      return false;
    }
  };
  API.dial.detach = function () {
    if (!D) return;
    D.running = false; cancelAnimationFrame(D.raf);
    unbind();
    var c = D.renderer.domElement;
    if (c && c.parentNode) c.parentNode.removeChild(c);
    D.host = null;
  };

  /* ------------------------------------------------------------ login: campus scene */
  function buildCap() {
    var navy = new T.MeshStandardMaterial({ color: INK, metalness: 0.4, roughness: 0.38 });
    var gold = glossy(AMBER, 0x3a2600);
    var violet = glossy(VIOLET, 0x1d1560);
    var cap = new T.Group();
    var board = new T.Mesh(new T.BoxGeometry(3, 0.14, 3), navy); board.position.y = 0.55; board.rotation.y = Math.PI / 4; cap.add(board);
    var trim = new T.Mesh(new T.BoxGeometry(3.08, 0.04, 3.08), violet); trim.position.y = 0.47; trim.rotation.y = Math.PI / 4; cap.add(trim);
    var base = new T.Mesh(new T.CylinderGeometry(1.05, 1.2, 0.95, 40), navy); base.position.y = -0.05; cap.add(base);
    var button = new T.Mesh(new T.CylinderGeometry(0.11, 0.11, 0.08, 20), gold); button.position.y = 0.66; cap.add(button);
    var curve = new T.CatmullRomCurve3([
      new T.Vector3(0, 0.68, 0), new T.Vector3(1.0, 0.72, 0), new T.Vector3(1.95, 0.58, 0), new T.Vector3(2.1, 0.2, 0.02)
    ]);
    cap.add(new T.Mesh(new T.TubeGeometry(curve, 40, 0.035, 8, false), gold));
    var knot = new T.Mesh(new T.SphereGeometry(0.09, 16, 12), gold); knot.position.set(2.1, 0.2, 0.02); cap.add(knot);
    var tassel = new T.Mesh(new T.CylinderGeometry(0.04, 0.16, 0.55, 16), gold); tassel.position.set(2.1, -0.12, 0.02); cap.add(tassel);
    return cap;
  }
  function buildBook(color, w, d) {
    var g = new T.Group();
    var cover = new T.Mesh(new T.BoxGeometry(w, 0.42, d), glossy(color, 0x000000));
    var pages = new T.Mesh(new T.BoxGeometry(w - 0.02, 0.3, d - 0.05), new T.MeshStandardMaterial({ color: PAPER, roughness: 0.8 }));
    pages.position.set(0.07, 0, 0);
    var band = new T.Mesh(new T.BoxGeometry(0.12, 0.44, d + 0.02), glossy(AMBER, 0x2a1b00));
    band.position.set(-w / 2 + 0.28, 0, 0);
    g.add(cover); g.add(pages); g.add(band);
    return g;
  }
  function buildGlobe() {
    var g = new T.Group();
    g.add(new T.Mesh(new T.SphereGeometry(0.78, 32, 24), new T.MeshStandardMaterial({ color: 0x1b2a7a, emissive: 0x0d1650, metalness: 0.3, roughness: 0.35, transparent: true, opacity: 0.92 })));
    g.add(new T.Mesh(new T.SphereGeometry(0.8, 18, 14), new T.MeshBasicMaterial({ color: CYAN, wireframe: true, transparent: true, opacity: 0.55 })));
    var ring = new T.Mesh(new T.TorusGeometry(1.0, 0.025, 10, 80), glossy(AMBER, 0x3a2600)); ring.rotation.x = Math.PI / 2.4; ring.rotation.y = 0.3; g.add(ring);
    return g;
  }
  function buildPencil() {
    var g = new T.Group();
    var body = new T.Mesh(new T.CylinderGeometry(0.09, 0.09, 1.5, 6), glossy(AMBER, 0x2a1b00)); g.add(body);
    var wood = new T.Mesh(new T.ConeGeometry(0.09, 0.3, 6), new T.MeshStandardMaterial({ color: 0xf1d3a5, roughness: 0.7 })); wood.position.y = -0.9; wood.rotation.x = Math.PI; g.add(wood);
    var tip = new T.Mesh(new T.ConeGeometry(0.035, 0.1, 6), new T.MeshStandardMaterial({ color: 0x20224a, roughness: 0.5 })); tip.position.y = -1.1; tip.rotation.x = Math.PI; g.add(tip);
    var ferrule = new T.Mesh(new T.CylinderGeometry(0.095, 0.095, 0.14, 12), new T.MeshStandardMaterial({ color: 0xcfd3ff, metalness: 0.8, roughness: 0.25 })); ferrule.position.y = 0.82; g.add(ferrule);
    var eraser = new T.Mesh(new T.CylinderGeometry(0.085, 0.085, 0.16, 12), new T.MeshStandardMaterial({ color: 0xff6b8b, roughness: 0.6 })); eraser.position.y = 0.97; g.add(eraser);
    return g;
  }

  function buildTrophy() {
    var g = new T.Group();
    var gold = glossy(AMBER, 0x4a3000);
    var pts = [[0, 0], [0.55, 0], [0.55, 0.12], [0.3, 0.2], [0.12, 0.4], [0.12, 0.75], [0.45, 0.95], [0.75, 1.35], [0.8, 1.7], [0.7, 1.7], [0.62, 1.38], [0, 1.1]]
      .map(function (p) { return new T.Vector2(p[0], p[1]); });
    var cup = new T.Mesh(new T.LatheGeometry(pts, 36), gold); cup.position.y = 0.3; g.add(cup);
    var base = new T.Mesh(new T.CylinderGeometry(0.62, 0.7, 0.3, 32), glossy(INK, 0x0a0a30)); base.position.y = 0.15; g.add(base);
    var plate = new T.Mesh(new T.BoxGeometry(0.5, 0.12, 0.06), glossy(VIOLET, 0x1d1560)); plate.position.set(0, 0.17, 0.66); g.add(plate);
    [-1, 1].forEach(function (sd) {
      var h = new T.Mesh(new T.TorusGeometry(0.3, 0.045, 10, 24, Math.PI), gold);
      h.position.set(sd * 0.82, 1.55, 0); h.rotation.z = sd > 0 ? -Math.PI / 2 : Math.PI / 2; g.add(h);
    });
    var star = new T.Mesh(new T.OctahedronGeometry(0.18), gemMat(CYAN)); star.position.y = 2.3; star.name = 'star'; g.add(star);
    return g;
  }
  function buildClipboard() {
    var g = new T.Group();
    var board = new T.Mesh(new T.BoxGeometry(1.7, 2.2, 0.12), glossy(INK, 0x0a0a30)); g.add(board);
    var paper = new T.Mesh(new T.BoxGeometry(1.45, 1.9, 0.04), new T.MeshStandardMaterial({ color: PAPER, roughness: 0.85 })); paper.position.z = 0.08; g.add(paper);
    var clip = new T.Mesh(new T.BoxGeometry(0.6, 0.26, 0.14), new T.MeshStandardMaterial({ color: 0xcfd3ff, metalness: 0.85, roughness: 0.25 })); clip.position.set(0, 1.1, 0.04); g.add(clip);
    var tick = new T.CatmullRomCurve3([new T.Vector3(-0.4, 0.35, 0), new T.Vector3(-0.15, 0.05, 0), new T.Vector3(0.42, 0.62, 0)]);
    var ok = new T.Mesh(new T.TubeGeometry(tick, 20, 0.07, 8, false), new T.MeshStandardMaterial({ color: 0x34e0a1, emissive: 0x34e0a1, emissiveIntensity: 0.5, roughness: 0.3 }));
    ok.position.z = 0.14; g.add(ok);
    [-0.15, -0.5, -0.85].forEach(function (y, i) {
      var l = new T.Mesh(new T.BoxGeometry(i === 2 ? 0.7 : 1.1, 0.07, 0.02), new T.MeshStandardMaterial({ color: i === 0 ? VIOLET : 0xb9bde0, roughness: 0.6 }));
      l.position.set(i === 2 ? -0.2 : 0, y, 0.11); g.add(l);
    });
    return g;
  }

  /* small rotating cap for the sidebar logo tile */
  API.mountLogo = function (host) {
    if (!host || !host.clientWidth || !host.clientHeight) return noop;
    var renderer;
    try { renderer = makeRenderer(); } catch (e) { return noop; }
    try {
      var scene = new T.Scene();
      var camera = new T.PerspectiveCamera(32, 1, 0.1, 50);
      camera.position.set(0, 0.5, 9.5);
      addLights(scene);
      var cap = buildCap(); cap.scale.setScalar(0.95); cap.position.y = -0.25; cap.rotation.x = 0.3;
      var wrap = new T.Group(); wrap.add(cap); scene.add(wrap);
      host.appendChild(renderer.domElement);
      renderer.setSize(host.clientWidth, host.clientHeight, false);
      var raf = 0, alive = true;
      function loop(now) {
        if (!alive) return;
        raf = requestAnimationFrame(loop);
        if (document.hidden) return;
        wrap.rotation.y = now / 1000 * 0.9;
        wrap.position.y = Math.sin(now / 700) * 0.08;
        renderer.render(scene, camera);
      }
      if (reduce) renderer.render(scene, camera); else raf = requestAnimationFrame(loop);
      return function () {
        alive = false; cancelAnimationFrame(raf);
        try { disposeTree(scene); renderer.dispose(); } catch (e) { /* ignore */ }
        if (renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
      };
    } catch (e) {
      try { renderer.dispose(); } catch (e2) { /* ignore */ }
      return noop;
    }
  };

  /* ------------------------------------------------------------ login: "Data Globe" scene (professional / premium look) */
  function rrect(x, a, b, w, h, r) {
    x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath();
  }
  var FONT = 'system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif';
  /* a frosted-glass dashboard card drawn on a canvas */
  function panelTex(draw) {
    var c = document.createElement('canvas'); c.width = 640; c.height = 400;
    var x = c.getContext('2d');
    rrect(x, 6, 6, 628, 388, 38);
    var g = x.createLinearGradient(0, 0, 640, 400); g.addColorStop(0, 'rgba(110,100,255,0.34)'); g.addColorStop(1, 'rgba(14,12,70,0.66)');
    x.fillStyle = g; x.fill();
    x.lineWidth = 3; x.strokeStyle = 'rgba(190,180,255,0.5)'; x.stroke();
    var hl = x.createLinearGradient(0, 0, 640, 0); hl.addColorStop(0, 'rgba(255,255,255,0)'); hl.addColorStop(0.5, 'rgba(255,255,255,0.45)'); hl.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = hl; x.fillRect(60, 8, 520, 2);
    draw(x);
    return new T.CanvasTexture(c);
  }
  function drawToday(x) {
    x.textBaseline = 'alphabetic'; x.fillStyle = 'rgba(205,200,255,0.85)'; x.font = '700 24px ' + FONT; x.fillText('TODAY', 36, 60);
    var cx = 172, cy = 236, r = 90;
    x.lineWidth = 24; x.lineCap = 'round'; x.strokeStyle = 'rgba(255,255,255,0.13)'; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.stroke();
    var g = x.createLinearGradient(cx - r, cy + r, cx + r, cy - r); g.addColorStop(0, '#ff2e93'); g.addColorStop(0.5, '#8a3dff'); g.addColorStop(1, '#00e5ff');
    x.strokeStyle = g; x.beginPath(); x.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * 0.92); x.stroke();
    x.fillStyle = '#ffffff'; x.font = '800 54px ' + FONT; x.textAlign = 'center'; x.fillText('92%', cx, cy + 19);
    x.textAlign = 'left';
    [['Present', '43', '#00c93f'], ['Leave', '2', '#2f8dff'], ['Absent', '2', '#f5111e']].forEach(function (r2, i) {
      var y = 160 + i * 66;
      x.fillStyle = r2[2]; x.beginPath(); x.arc(338, y - 9, 10, 0, Math.PI * 2); x.fill();
      x.fillStyle = 'rgba(222,224,255,0.92)'; x.font = '600 27px ' + FONT; x.fillText(r2[0], 364, y);
      x.textAlign = 'right'; x.fillStyle = '#ffffff'; x.font = '800 30px ' + FONT; x.fillText(r2[1], 600, y); x.textAlign = 'left';
    });
  }
  function drawWeekly(x) {
    x.fillStyle = 'rgba(205,200,255,0.85)'; x.font = '700 24px ' + FONT; x.fillText('THIS WEEK', 36, 60);
    var hs = [0.52, 0.68, 0.6, 0.84, 0.76, 0.94, 0.88], days = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
    for (var i = 0; i < 7; i++) {
      var bx = 62 + i * 78, bh = 220 * hs[i], by = 340 - bh;
      var g = x.createLinearGradient(0, by, 0, 340); g.addColorStop(0, '#00e5ff'); g.addColorStop(1, '#8a3dff');
      x.fillStyle = 'rgba(255,255,255,0.07)'; rrect(x, bx, 120, 52, 220, 14); x.fill();
      x.fillStyle = g; rrect(x, bx, by, 52, bh, 14); x.fill();
      x.fillStyle = 'rgba(200,205,255,0.75)'; x.font = '700 21px ' + FONT; x.textAlign = 'center'; x.fillText(days[i], bx + 26, 376); x.textAlign = 'left';
    }
  }
  function drawStudents(x) {
    x.fillStyle = 'rgba(205,200,255,0.85)'; x.font = '700 24px ' + FONT; x.fillText('STUDENTS', 36, 60);
    var cols = [['#00e5ff', '#8a3dff'], ['#ff2e93', '#8a3dff'], ['#ffc233', '#ff2e93'], ['#2bffa0', '#00b7ff']], bw = [210, 170, 240, 190], ok = [1, 1, 0, 1];
    for (var i = 0; i < 4; i++) {
      var y = 92 + i * 74;
      var g = x.createLinearGradient(40, y, 90, y + 50); g.addColorStop(0, cols[i][0]); g.addColorStop(1, cols[i][1]);
      x.fillStyle = g; x.beginPath(); x.arc(66, y + 26, 24, 0, Math.PI * 2); x.fill();
      x.fillStyle = 'rgba(255,255,255,0.78)'; rrect(x, 106, y + 8, bw[i], 15, 7.5); x.fill();
      x.fillStyle = 'rgba(255,255,255,0.28)'; rrect(x, 106, y + 33, 112, 11, 5.5); x.fill();
      var c = ok[i] ? '0,201,63' : '245,17,30';
      x.fillStyle = 'rgba(' + c + ',0.22)'; rrect(x, 468, y + 8, 138, 38, 19); x.fill();
      x.lineWidth = 2; x.strokeStyle = 'rgba(' + c + ',0.9)'; x.stroke();
      x.fillStyle = 'rgb(' + c + ')'; x.beginPath(); x.arc(492, y + 27, 7, 0, Math.PI * 2); x.fill();
      x.fillStyle = '#ffffff'; x.font = '700 20px ' + FONT; x.fillText(ok[i] ? 'Present' : 'Absent', 508, y + 34);
    }
  }

  /* round student avatar with a present / absent status dot */
  function avatarTex(letter, c1, c2, ok) {
    var c = document.createElement('canvas'); c.width = c.height = 128;
    var x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 128, 128);
    g.addColorStop(0, c1); g.addColorStop(1, c2);
    x.fillStyle = g; x.beginPath(); x.arc(64, 64, 52, 0, Math.PI * 2); x.fill();
    x.lineWidth = 6; x.strokeStyle = 'rgba(255,255,255,0.88)'; x.stroke();
    x.fillStyle = '#ffffff'; x.font = '800 54px ' + FONT; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(letter, 64, 68);
    x.fillStyle = ok ? '#00c93f' : '#f5111e'; x.beginPath(); x.arc(100, 100, 15, 0, Math.PI * 2); x.fill();
    x.lineWidth = 5; x.strokeStyle = '#0a0830'; x.stroke();
    return new T.CanvasTexture(c);
  }

  /* small "attendance saved" notification chip */
  function chipTex() {
    var c = document.createElement('canvas'); c.width = 512; c.height = 160;
    var x = c.getContext('2d');
    rrect(x, 6, 6, 500, 148, 74);
    var g = x.createLinearGradient(0, 0, 512, 160); g.addColorStop(0, 'rgba(0,201,63,0.30)'); g.addColorStop(1, 'rgba(14,12,70,0.72)');
    x.fillStyle = g; x.fill(); x.lineWidth = 3; x.strokeStyle = 'rgba(80,255,150,0.55)'; x.stroke();
    x.fillStyle = '#00c93f'; x.beginPath(); x.arc(80, 80, 40, 0, Math.PI * 2); x.fill();
    x.strokeStyle = '#ffffff'; x.lineWidth = 9; x.lineCap = 'round'; x.lineJoin = 'round'; x.beginPath(); x.moveTo(62, 82); x.lineTo(76, 96); x.lineTo(102, 66); x.stroke();
    x.fillStyle = '#ffffff'; x.font = '800 34px ' + FONT; x.fillText('Attendance saved', 144, 76);
    x.fillStyle = 'rgba(215,220,255,0.8)'; x.font = '600 25px ' + FONT; x.fillText('Synced just now', 144, 114);
    return new T.CanvasTexture(c);
  }

  API.mountCap = function (host) {
    if (!host || !host.clientWidth || !host.clientHeight) return noop;
    var renderer;
    try { renderer = makeRenderer(); } catch (e) { return noop; }
    try {
      renderer.outputEncoding = T.LinearEncoding; // colours show exactly as authored (deep, saturated, not washed out)
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5)); // full-screen layer: keep it light on phones
      var texs = [];
      var scene = new T.Scene();
      var camera = new T.PerspectiveCamera(34, host.clientWidth / host.clientHeight, 0.1, 140);
      camera.position.set(0, 0.2, 11);
      scene.add(new T.AmbientLight(0x5a4cff, 0.7));
      var key = new T.DirectionalLight(0xffffff, 1.0); key.position.set(3, 5, 7); scene.add(key);
      var lp = new T.PointLight(N_PINK, 2.4, 40); lp.position.set(-6, -2, 5); scene.add(lp);
      var lc = new T.PointLight(N_CYAN, 2.2, 40); lc.position.set(6, 3, 4); scene.add(lc);

      /* fine starfield */
      var SN = 340, spos = new Float32Array(SN * 3), scol = new Float32Array(SN * 3), spal = [new T.Color(0xffffff), new T.Color(N_CYAN), new T.Color(0xa88bff)];
      for (var si = 0; si < SN; si++) {
        spos[si * 3] = (Math.random() - 0.5) * 90; spos[si * 3 + 1] = (Math.random() - 0.5) * 56; spos[si * 3 + 2] = -4 - Math.random() * 10;
        var sc = spal[si % 3]; scol[si * 3] = sc.r; scol[si * 3 + 1] = sc.g; scol[si * 3 + 2] = sc.b;
      }
      var sg = new T.BufferGeometry();
      sg.setAttribute('position', new T.Float32BufferAttribute(spos, 3)); sg.setAttribute('color', new T.Float32BufferAttribute(scol, 3));
      var stars = new T.Points(sg, new T.PointsMaterial({ vertexColors: true, size: 0.12, transparent: true, opacity: 0.55, blending: T.AdditiveBlending, depthWrite: false }));
      scene.add(stars);

      /* soft backlight */
      var bk1 = glowSprite(glowTex(110, 70, 255), 13, 0.5); bk1.position.set(0, 0, -2.5); scene.add(bk1);
      var bk2 = glowSprite(glowTex(0, 200, 255), 8, 0.28); bk2.position.set(3.4, 1.4, -2); scene.add(bk2);
      var bk3 = glowSprite(glowTex(255, 46, 147), 8, 0.26); bk3.position.set(-3.4, -1.4, -2); scene.add(bk3);
      /* page-wide nebula glows (same scene = same background as the page) */
      var nebs = [glowSprite(glowTex(110, 70, 255), 1, 0.38), glowSprite(glowTex(0, 190, 255), 1, 0.26), glowSprite(glowTex(255, 46, 147), 1, 0.2)];
      nebs.forEach(function (n) { scene.add(n); });
      /* shooting stars */
      var stc = document.createElement('canvas'); stc.width = 256; stc.height = 16;
      var stx = stc.getContext('2d'), stg = stx.createLinearGradient(0, 0, 256, 0);
      stg.addColorStop(0, 'rgba(255,255,255,0)'); stg.addColorStop(1, 'rgba(255,255,255,0.95)');
      stx.fillStyle = stg; stx.fillRect(0, 6, 256, 4);
      var streak = new T.CanvasTexture(stc); texs.push(streak);
      var meteors = [0, 1].map(function (mi) {
        var m = new T.Sprite(new T.SpriteMaterial({ map: streak, transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0, rotation: -0.55 }));
        m.scale.set(3.2, 0.2, 1); m.userData.i = mi; scene.add(m); return m;
      });
      var ext = { x: 8, y: 5 };

      var spinG = new T.Group(); scene.add(spinG);
      var world = new T.Group(); spinG.add(world);

      /* ---- data globe: glossy dark sphere + glowing node network + flowing arcs ---- */
      var GR = 1.55;
      var globe = new T.Group(); world.add(globe);
      globe.add(new T.Mesh(new T.SphereGeometry(GR * 0.985, 64, 48),
        new T.MeshPhysicalMaterial({ color: 0x090726, metalness: 0.55, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.12, emissive: 0x120b48, emissiveIntensity: 0.6 })));
      world.add(new T.Mesh(new T.SphereGeometry(GR * 1.07, 48, 36), new T.MeshBasicMaterial({ color: 0x6a4dff, transparent: true, opacity: 0.16, blending: T.AdditiveBlending, side: T.BackSide, depthWrite: false })));
      world.add(new T.Mesh(new T.SphereGeometry(GR * 1.16, 48, 36), new T.MeshBasicMaterial({ color: 0x00c8ff, transparent: true, opacity: 0.06, blending: T.AdditiveBlending, side: T.BackSide, depthWrite: false })));

      var shell = new T.Mesh(new T.IcosahedronGeometry(GR * 1.3, 2), new T.MeshBasicMaterial({ color: 0x9a8cff, wireframe: true, transparent: true, opacity: 0.1, blending: T.AdditiveBlending, depthWrite: false }));
      world.add(shell);
      var rimMat = new T.ShaderMaterial({
        uniforms: { c1: { value: new T.Color(0x6a4dff) }, c2: { value: new T.Color(0x00e5ff) } },
        vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
        fragmentShader: 'uniform vec3 c1; uniform vec3 c2; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0), 2.6); gl_FragColor = vec4(mix(c1, c2, f) * f * 1.6, f); }',
        transparent: true, blending: T.AdditiveBlending, depthWrite: false
      });
      world.add(new T.Mesh(new T.SphereGeometry(GR * 1.02, 64, 48), rimMat));
      var PN = 560, P = [], gp = new Float32Array(PN * 3), gcol = new Float32Array(PN * 3), CA = new T.Color(N_CYAN), CB = new T.Color(N_VIOLET), CC = new T.Color(N_PINK), tc = new T.Color(), ncol = [];
      for (var i = 0; i < PN; i++) {
        var yy = 1 - (i + 0.5) / PN * 2, rad = Math.sqrt(1 - yy * yy), th = i * 2.399963;
        var v = new T.Vector3(Math.cos(th) * rad * GR, yy * GR, Math.sin(th) * rad * GR); P.push(v);
        var u = (yy + 1) / 2;
        if (u < 0.5) tc.copy(CC).lerp(CB, u * 2); else tc.copy(CB).lerp(CA, (u - 0.5) * 2);
        ncol.push([tc.r, tc.g, tc.b]);
        gp[i * 3] = v.x; gp[i * 3 + 1] = v.y; gp[i * 3 + 2] = v.z; gcol[i * 3] = tc.r; gcol[i * 3 + 1] = tc.g; gcol[i * 3 + 2] = tc.b;
      }
      var pgeo = new T.BufferGeometry();
      pgeo.setAttribute('position', new T.BufferAttribute(gp, 3)); pgeo.setAttribute('color', new T.BufferAttribute(gcol, 3));
      globe.add(new T.Points(pgeo, new T.PointsMaterial({ vertexColors: true, size: 0.05, transparent: true, opacity: 1, blending: T.AdditiveBlending, depthWrite: false })));
      var ep = [], ec = [], maxD2 = 0.36 * 0.36;
      for (var a = 0; a < PN; a++) for (var b = a + 1; b < PN; b++) {
        if (P[a].distanceToSquared(P[b]) < maxD2) {
          ep.push(P[a].x, P[a].y, P[a].z, P[b].x, P[b].y, P[b].z);
          ec.push(ncol[a][0], ncol[a][1], ncol[a][2], ncol[b][0], ncol[b][1], ncol[b][2]);
        }
      }
      var egeo = new T.BufferGeometry();
      egeo.setAttribute('position', new T.Float32BufferAttribute(ep, 3)); egeo.setAttribute('color', new T.Float32BufferAttribute(ec, 3));
      globe.add(new T.LineSegments(egeo, new T.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.4, blending: T.AdditiveBlending, depthWrite: false })));

      /* scanner ring that sweeps over the globe */
      var scan = new T.Group(); globe.add(scan);
      var scanRing = new T.Mesh(new T.TorusGeometry(1, 0.012, 8, 120), new T.MeshBasicMaterial({ color: N_CYAN, transparent: true, opacity: 0.95, blending: T.AdditiveBlending, depthWrite: false }));
      var scanGlow = new T.Mesh(new T.TorusGeometry(1, 0.06, 8, 120), new T.MeshBasicMaterial({ color: N_CYAN, transparent: true, opacity: 0.18, blending: T.AdditiveBlending, depthWrite: false }));
      scanRing.rotation.x = scanGlow.rotation.x = Math.PI / 2; scan.add(scanRing); scan.add(scanGlow);
      /* pulsing hub nodes */
      var hubTex = [glowTex(0, 229, 255), glowTex(255, 46, 147), glowTex(255, 255, 255)], hubs = [];
      for (var hk = 0; hk < 16; hk++) {
        var hs = glowSprite(hubTex[hk % 3], 0.4, 0.9); hs.position.copy(P[(hk * 97 + 13) % PN]).multiplyScalar(1.01); hs.userData.ph = hk * 0.9; globe.add(hs); hubs.push(hs);
      }
      /* data arcs with travelling pulses */
      var arcs = [];
      for (var ak = 0; ak < 6; ak++) {
        var ia = (ak * 113 + 7) % PN, ib = (ia + 90 + ak * 29) % PN, guard = 0;
        while (guard++ < PN && (P[ia].angleTo(P[ib]) < 0.7 || P[ia].angleTo(P[ib]) > 1.7)) ib = (ib + 1) % PN;
        var mid = P[ia].clone().add(P[ib]).multiplyScalar(0.5).normalize().multiplyScalar(GR * 1.65);
        var curve = new T.QuadraticBezierCurve3(P[ia].clone(), mid, P[ib].clone());
        var lg = new T.BufferGeometry().setFromPoints(curve.getPoints(48));
        globe.add(new T.Line(lg, new T.LineBasicMaterial({ color: ak % 2 ? N_PINK : N_CYAN, transparent: true, opacity: 0.55, blending: T.AdditiveBlending, depthWrite: false })));
        var dot = glowSprite(hubTex[2], 0.34, 1); globe.add(dot); arcs.push({ curve: curve, dot: dot, off: ak * 0.17 });
      }

      /* ---- slim orbit rings with glowing nodes ---- */
      var rings = [[2.35, N_CYAN, 1.25, 0.2, 0.0, 0.55, 0.6], [2.8, N_VIOLET, 0.55, -0.3, 0.5, 0.5, -0.45], [3.25, N_PINK, 0.95, 0.5, -0.4, 0.35, 0.33]].map(function (d, ri) {
        var g = new T.Group(); g.rotation.set(d[2], d[3], d[4]); world.add(g);
        g.add(new T.Mesh(new T.TorusGeometry(d[0], 0.011, 8, 160), new T.MeshBasicMaterial({ color: d[1], transparent: true, opacity: d[5] })));
        var rc = d[1];
        var nodeTex = glowTex((rc >> 16) & 255, (rc >> 8) & 255, rc & 255);
        var node = new T.Mesh(new T.SphereGeometry(0.06, 14, 10), new T.MeshBasicMaterial({ color: 0xffffff })); node.add(glowSprite(nodeTex, 0.9, 0.95)); g.add(node);
        var tr = [];
        for (var q = 1; q <= 7; q++) { var ts = glowSprite(nodeTex, 0.5 * (1 - q / 9), 0.6 * (1 - q / 8)); g.add(ts); tr.push(ts); }
        return { g: g, R: d[0], node: node, trail: tr, speed: d[6], ph: ri * 2.1 };
      });

      /* ---- student avatars orbiting the globe (green dot = present, red = absent) ---- */
      var av = new T.Group(); av.rotation.set(0.72, 0.2, 0.3); world.add(av);
      var avData = [['A', '#00e5ff', '#6a4dff', 1], ['S', '#ff2e93', '#8a3dff', 1], ['M', '#ffc233', '#ff2e93', 1], ['Z', '#2bffa0', '#00b7ff', 0], ['H', '#8a3dff', '#00e5ff', 1],
                    ['F', '#ff2e93', '#ffc233', 1], ['R', '#00b7ff', '#6a4dff', 1], ['K', '#2bffa0', '#8a3dff', 1], ['N', '#ffc233', '#00e5ff', 0], ['L', '#6a4dff', '#ff2e93', 1]];
      var avs = avData.map(function (d, i) {
        var tex = avatarTex(d[0], d[1], d[2], d[3]); texs.push(tex);
        var sp = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
        sp.scale.set(0.46, 0.46, 1); sp.userData.a0 = i / avData.length * Math.PI * 2; av.add(sp); return sp;
      });

      /* ---- floating glass dashboard cards (always face the viewer so the content stays readable) ---- */
      var panels = [];
      [[drawToday, -3.05, 1.2, 0.9, 0.0], [drawWeekly, 3.1, -0.15, 1.0, 1.7], [drawStudents, -2.75, -1.6, 1.25, 3.1]].forEach(function (d) {
        var tex = panelTex(d[0]); texs.push(tex);
        var m = new T.Mesh(new T.PlaneGeometry(2.3, 1.44), new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: T.DoubleSide }));
        m.position.set(d[1], d[2], d[3]); m.renderOrder = 5; m.userData = { bx: d[1], by: d[2], ph: d[4] };
        var halo = glowSprite(glowTex(120, 90, 255), 3.8, 0.22); halo.position.z = -0.05; m.add(halo);
        scene.add(m); panels.push(m);
      });

      var chip = new T.Mesh(new T.PlaneGeometry(2.0, 0.625), new T.MeshBasicMaterial({ map: chipTex(), transparent: true, depthWrite: false, side: T.DoubleSide }));
      texs.push(chip.material.map);
      chip.position.set(2.7, 1.95, 1.15); chip.renderOrder = 6; chip.userData = { bx: 2.7, by: 1.95, ph: 2.2, chip: true };
      var chipHalo = glowSprite(glowTex(0, 255, 120), 3.2, 0.2); chipHalo.position.z = -0.05; chip.add(chipHalo);
      scene.add(chip); panels.push(chip);

      /* data beams: globe -> every card, with a travelling pulse */
      var beams = panels.map(function (m) {
        var arr = new Float32Array(33 * 3), geo = new T.BufferGeometry();
        geo.setAttribute('position', new T.BufferAttribute(arr, 3));
        var ln = new T.Line(geo, new T.LineBasicMaterial({ color: N_CYAN, transparent: true, opacity: 0.4, blending: T.AdditiveBlending, depthWrite: false }));
        ln.renderOrder = 2; ln.frustumCulled = false; scene.add(ln);
        var dot = glowSprite(hubTex[0], 0.4, 1); dot.renderOrder = 3; scene.add(dot);
        return { m: m, arr: arr, geo: geo, dot: dot, curve: new T.QuadraticBezierCurve3(new T.Vector3(), new T.Vector3(), new T.Vector3()) };
      });

      /* particle wave floor under everything */
      var WX = 100, WZ = 46, WN = WX * WZ, wpos = new Float32Array(WN * 3), wcol = new Float32Array(WN * 3), wbx = new Float32Array(WN), wbz = new Float32Array(WN);
      var wc1 = new T.Color(N_PINK), wc2 = new T.Color(N_VIOLET), wc3 = new T.Color(N_CYAN), wt = new T.Color();
      for (var iz = 0; iz < WZ; iz++) for (var ix = 0; ix < WX; ix++) {
        var wi = iz * WX + ix, fade = Math.pow(1 - iz / (WZ - 1), 1.5), uu = ix / (WX - 1);
        wbx[wi] = (uu - 0.5) * 80; wbz[wi] = 4 - iz * 0.62;
        wpos[wi * 3] = wbx[wi]; wpos[wi * 3 + 2] = wbz[wi];
        if (uu < 0.5) wt.copy(wc1).lerp(wc2, uu * 2); else wt.copy(wc2).lerp(wc3, (uu - 0.5) * 2);
        wcol[wi * 3] = wt.r * fade; wcol[wi * 3 + 1] = wt.g * fade; wcol[wi * 3 + 2] = wt.b * fade;
      }
      var wgeo = new T.BufferGeometry();
      wgeo.setAttribute('position', new T.BufferAttribute(wpos, 3)); wgeo.setAttribute('color', new T.BufferAttribute(wcol, 3));
      var wave = new T.Points(wgeo, new T.PointsMaterial({ vertexColors: true, size: 0.13, transparent: true, opacity: 0.85, blending: T.AdditiveBlending, depthWrite: false }));
      wave.position.y = -3.9; scene.add(wave);
      function stepWave(t) {
        for (var wj = 0; wj < WN; wj++) {
          var wx = wbx[wj], wz = wbz[wj];
          wpos[wj * 3 + 1] = Math.sin(wx * 0.32 + t * 0.9) * 0.28 + Math.sin(wz * 0.3 - t * 1.1) * 0.3 + Math.sin((wx + wz) * 0.2 + t * 0.6) * 0.2;
        }
        wgeo.attributes.position.needsUpdate = true;
      }
      stepWave(0);

      /* fine drifting dust */
      var N = 160, pos = new Float32Array(N * 3), cols = new Float32Array(N * 3), pal = [new T.Color(N_PINK), new T.Color(N_CYAN), new T.Color(0xffffff), new T.Color(N_VIOLET)];
      for (var di = 0; di < N; di++) {
        var r = 2.4 + Math.random() * 3.2, tt = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
        pos[di * 3] = r * Math.sin(ph) * Math.cos(tt); pos[di * 3 + 1] = r * Math.cos(ph) * 0.75; pos[di * 3 + 2] = r * Math.sin(ph) * Math.sin(tt);
        var pc = pal[di % 4]; cols[di * 3] = pc.r; cols[di * 3 + 1] = pc.g; cols[di * 3 + 2] = pc.b;
      }
      var dg = new T.BufferGeometry();
      dg.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); dg.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
      var dust = new T.Points(dg, new T.PointsMaterial({ vertexColors: true, size: 0.06, transparent: true, opacity: 0.8, blending: T.AdditiveBlending, depthWrite: false }));
      world.add(dust);

      /* the canvas is one full-screen layer behind the whole login page, so the 3D scene and the page share ONE background;
         the model is framed inside the placeholder box (host) with a shifted camera */
      var layer = (host.closest && host.closest('.auth')) || host.parentNode || host;
      var cv = renderer.domElement;
      cv.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:0;display:block';
      layer.insertBefore(cv, layer.firstChild);
      var px = 0, py = 0, raf = 0, alive = true, tx = 0, ty = 0, spread = 1;
      var TANH = Math.tan(camera.fov * Math.PI / 360);
      function fitCap() {
        var W = window.innerWidth || layer.clientWidth, H = window.innerHeight || layer.clientHeight; if (!W || !H) return;
        var r = host.getBoundingClientRect(), bw = r.width, bh = r.height, bx = r.left + bw / 2, by = r.top + bh / 2;
        if (!bw || !bh) { bw = W; bh = H; bx = W / 2; by = H / 2; }
        renderer.setSize(W, H, false); camera.aspect = W / H;
        spread = bw / bh < 1.45 ? 0.8 : 1;                    // pull the cards in on narrow boxes
        var halfW = 3.1 * spread + 1.5, halfH = 3.3;           // what must stay fully visible inside the box
        var sc = Math.max(20, Math.min(bw / (2 * halfW), bh / (2 * halfH)));   // pixels per world unit
        camera.position.z = H / (2 * TANH * sc);
        camera.setViewOffset(W, H, -(bx - W / 2), -(by - H / 2), W, H);        // move the model into the box
        camera.updateProjectionMatrix();
        /* page-wide extents at the nebula depth */
        var dz = camera.position.z + 12, ey = TANH * dz, ex = ey * (W / H);
        ext.x = TANH * (camera.position.z + 3) * (W / H); ext.y = TANH * (camera.position.z + 3);
        nebs[0].position.set(-ex * 0.55, ey * 0.6, -12); nebs[0].scale.set(ex * 2.2, ex * 2.2, 1);
        nebs[1].position.set(ex * 0.7, -ey * 0.55, -12); nebs[1].scale.set(ex * 2.0, ex * 2.0, 1);
        nebs[2].position.set(ex * 0.05, -ey * 1.0, -12); nebs[2].scale.set(ex * 1.7, ex * 1.7, 1);
        renderer.render(scene, camera);
      }
      function move(e) { px = (e.clientX / window.innerWidth) * 2 - 1; py = (e.clientY / window.innerHeight) * 2 - 1; }
      window.addEventListener('pointermove', move);
      window.addEventListener('resize', fitCap);
      layer.addEventListener('scroll', fitCap, { passive: true });
      var ro = window.ResizeObserver ? new ResizeObserver(fitCap) : null; if (ro) ro.observe(host);
      fitCap();
      var vtmp = new T.Vector3(), lastT = 0;
      var spinner = makeSpinner(host, spinG, reduce ? function () { renderer.render(scene, camera); } : null);
      function loop(now) {
        if (!alive) return;
        raf = requestAnimationFrame(loop);
        if (document.hidden) return;
        var dt = Math.min(0.05, ((now - lastT) / 1000) || 0.016); lastT = now;
        spinner.update(dt);
        var t = now / 1000;
        tx += (px - tx) * 0.05; ty += (py - ty) * 0.05;
        world.rotation.y = Math.sin(t * 0.3) * 0.18 + tx * 0.3;
        world.rotation.x = ty * 0.14;
        globe.rotation.y = t * 0.16; globe.rotation.x = 0.35;
        stars.position.x = -tx * 0.8; stars.position.y = ty * 0.5;
        hubs.forEach(function (s) { var p = 0.5 + 0.5 * Math.sin(t * 2 + s.userData.ph); s.material.opacity = 0.35 + 0.65 * p; s.scale.setScalar(0.28 + 0.2 * p); });
        arcs.forEach(function (a2) { a2.dot.position.copy(a2.curve.getPoint(((t * 0.22) + a2.off) % 1)); });
        rings.forEach(function (rg) {
          var ang = t * rg.speed + rg.ph;
          rg.node.position.set(Math.cos(ang) * rg.R, Math.sin(ang) * rg.R, 0);
          rg.trail.forEach(function (s, j) { var aa = ang - Math.sign(rg.speed) * (j + 1) * 0.07; s.position.set(Math.cos(aa) * rg.R, Math.sin(aa) * rg.R, 0); });
        });
        panels.forEach(function (m) {
          m.position.x = m.userData.bx * spread - tx * 0.18;
          m.position.y = m.userData.by + Math.sin(t * 0.9 + m.userData.ph) * 0.07 + ty * 0.1;
          m.rotation.y = tx * 0.12 + (m.userData.bx < 0 ? 0.12 : -0.12);
          if (m.userData.chip) { var cp = 1 + 0.035 * Math.sin(t * 2.4); m.scale.set(cp, cp, 1); }
        });
        var sp = (t * 0.22) % 2, sh = (sp < 1 ? sp : 2 - sp) * 2 - 1, sy = sh * GR * 0.96, sr = Math.sqrt(Math.max(0.01, GR * GR - sy * sy)) * 1.015;
        scan.position.y = sy; scan.scale.set(sr, 1, sr); scanRing.material.opacity = 0.55 + 0.4 * (1 - Math.abs(sh));
        stepWave(t); wave.position.x = -tx * 0.6;
        avs.forEach(function (sp) {
          var aa = sp.userData.a0 + t * 0.2;
          sp.position.set(Math.cos(aa) * 2.55, Math.sin(aa) * 2.55, 0);
        });
        beams.forEach(function (b, bi) {
          var pm = b.m.position, cv = b.curve;
          vtmp.copy(pm).normalize();
          cv.v0.copy(vtmp).multiplyScalar(GR * 1.04);
          cv.v2.copy(pm).multiplyScalar(0.84);
          cv.v1.copy(cv.v0).add(cv.v2).multiplyScalar(0.5); cv.v1.y += 0.55; cv.v1.z += 0.5;
          var pts = cv.getPoints(32);
          for (var bk = 0; bk < 33; bk++) { b.arr[bk * 3] = pts[bk].x; b.arr[bk * 3 + 1] = pts[bk].y; b.arr[bk * 3 + 2] = pts[bk].z; }
          b.geo.attributes.position.needsUpdate = true;
          b.dot.position.copy(cv.getPoint(((t * 0.3) + bi * 0.27) % 1));
        });
        dust.rotation.y = t * 0.05; shell.rotation.y = -t * 0.08; shell.rotation.x = t * 0.05;
        meteors.forEach(function (m) {
          var p = ((t / 7.5) + m.userData.i * 0.47) % 1, u = p / 0.11;
          if (u > 1) { m.material.opacity = 0; return; }
          var sx = (m.userData.i ? 0.1 : -0.7) * ext.x, sy = (m.userData.i ? 0.95 : 0.8) * ext.y;
          m.position.set(sx + Math.cos(-0.55) * u * ext.x * 1.1, sy + Math.sin(-0.55) * u * ext.x * 1.1, -3);
          m.material.opacity = Math.sin(u * Math.PI) * 0.9;
        });
        bk1.material.opacity = 0.45 + Math.sin(t * 1.2) * 0.07;
        renderer.render(scene, camera);
      }
      if (!reduce) raf = requestAnimationFrame(loop);
      return function dispose() {
        alive = false; cancelAnimationFrame(raf); spinner.dispose();
        window.removeEventListener('pointermove', move); window.removeEventListener('resize', fitCap); layer.removeEventListener('scroll', fitCap); if (ro) ro.disconnect();
        try { texs.forEach(function (tx2) { tx2.dispose(); }); disposeTree(scene); if (renderer.forceContextLoss) renderer.forceContextLoss(); renderer.dispose(); } catch (e) { /* ignore */ }
        if (renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
      };
    } catch (e) {
      console.warn('3D login scene unavailable.', e);
      try { renderer.dispose(); } catch (e2) { /* ignore */ }
      return noop;
    }
  };
})();
