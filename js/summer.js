/* ascii-summer - paper lanterns rising over a warm night sky.
 *
 * The screen is the night sky. Lanterns drift slowly upward, small and dim
 * when far, large and bright when near. Left click ignites the nearest one:
 * its flame flares, the paper glows, then it tumbles and falls in a trail of
 * embers and smoke until it burns out. The others drift away from the heat.
 *
 * Character-cell rendering: translucent colour tiles + density-ramp glyphs,
 * batched by colour bucket. Vanilla JS, no dependencies.
 *
 * Usage: const s = createSummer(document.body, { density: 1 });
 *        s.pause(); s.resume(); s.destroy();
 */
(function (global) {
  'use strict';

  var TAU = Math.PI * 2;
  var GLYPHS = ' .,·:-=+*#%@|/()~' + String.fromCharCode(92);
  var ALPHAS = [0, 0.34, 0.62, 1];
  var NUM_SLOTS = 7;
  var MAX_LANTERNS = 18;

  var PALETTE = [
    { t: [7, 8, 14],      i: [0, 0, 0] },       /* 0 night */
    { t: [255, 190, 104], i: [255, 240, 198] }, /* 1 amber */
    { t: [255, 154, 112], i: [255, 220, 190] }, /* 2 warm peach */
    { t: [255, 222, 148], i: [255, 250, 220] }, /* 3 gold */
    { t: [178, 186, 255], i: [230, 232, 255] }, /* 4 lavender */
    { t: [82, 66, 62],    i: [168, 142, 132] }, /* 5 ribs */
    { t: [52, 60, 92],    i: [196, 208, 240] }  /* 6 moon / stars / smoke */
  ];
  var LIGHTS = [1, 2, 3, 4];

  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  function h2(a, b) {
    var x = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1);
    x = Math.imul(x ^ (x >>> 15), 0x85ebca6b);
    x ^= x >>> 13; x = Math.imul(x ^ (x >>> 16), 0xc2b2ae35);
    return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
  }
  function noise(x, y, seed) {
    var xi = Math.floor(x), yi = Math.floor(y);
    var u = x - xi, v = y - yi;
    u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    var a = h2(xi + seed * 131, yi), b = h2(xi + 1 + seed * 131, yi);
    var c = h2(xi + seed * 131, yi + 1), d = h2(xi + 1 + seed * 131, yi + 1);
    var top = a + (b - a) * u;
    return top + ((c + (d - c) * u) - top) * v;
  }
  function getTarget(t) {
    if (!t) return document.body;
    if (typeof t === 'string') return document.querySelector(t) || document.body;
    return t;
  }

  /* tapered paper balloon in local -1..1 coordinates (+y down) */
  function lanternCover(u, v) {
    if (v < -0.64 || v > 0.58) return 0;
    var t = (v + 0.64) / 1.22;
    var taper = 0.7 + 0.3 * Math.sin(t * Math.PI);
    return Math.abs(u) <= 0.58 * taper ? 1 : 0;
  }

  function createSummer(target, options) {
    options = options || {};
    var host = getTarget(target);
    var reduced = global.matchMedia &&
      global.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var density = options.density;
    if (density == null) {
      try {
        var q = new URLSearchParams(global.location ? global.location.search : '');
        if (q.has('density')) density = parseFloat(q.get('density'));
      } catch (e) { /* ignore */ }
    }
    if (!isFinite(density)) density = 1;
    density = clamp(density, 0.15, 2);
    if (reduced) density *= 0.6;
    var speed = reduced ? 0.55 : 1;
    var bg = options.background || '#08070a';

    /* pastel backgrounds need dark ink so the glyphs still read */
    var light = (function (c) {
      var h = String(c).replace('#', '');
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      var r = parseInt(h.slice(0, 2), 16) / 255;
      var g = parseInt(h.slice(2, 4), 16) / 255;
      var b = parseInt(h.slice(4, 6), 16) / 255;
      return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.6;
    })(bg);
    var ink = PALETTE.map(function (p) {
      return p.i.map(function (v) { return Math.round(v * 0.2); });
    });

    var canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;' +
      'pointer-events:none;background:' + bg;
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    host.appendChild(canvas);
    var ctx = canvas.getContext('2d', { alpha: false });

    var W = 1, H = 1, dpr = 1, cw = 7, ch = 13, cols = 1, rows = 1, n = 1;
    var bufC, bufA, gly, glyA, tileB, tileN, glyB, glyN;
    var lanterns = [], sparks = [], smoke = [], stars = [];
    var time = 0, last = 0, raf = 0, running = false, destroyed = false;
    var spawnTimer = 1, targetCount = 9;
    var gDot, gStar, gMid, gTilde, gDash, gV, gPlus;

    function resize() {
      var r = host.getBoundingClientRect();
      W = Math.max(1, r.width); H = Math.max(1, r.height);
      dpr = Math.min(2, global.devicePixelRatio || 1);
      var fontSize = clamp(Math.round(Math.min(W, H) / 62), 9, 14);
      cw = Math.max(4, Math.round(fontSize * 0.62));
      ch = Math.max(8, Math.round(fontSize * 1.14));
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cols = Math.ceil(W / cw); rows = Math.ceil(H / ch); n = cols * rows;

      bufC = new Uint8Array(n); bufA = new Uint8Array(n);
      gly = new Uint8Array(n); glyA = new Uint8Array(n);
      tileB = new Array(NUM_SLOTS * 4); glyB = new Array(NUM_SLOTS * 4);
      /* Int32Array counters: a colour bucket can hold far more than 255 cells. */
      tileN = new Int32Array(NUM_SLOTS * 4); glyN = new Int32Array(NUM_SLOTS * 4);
      for (var k = 0; k < tileB.length; k++) {
        tileB[k] = new Int32Array(n); glyB[k] = new Int32Array(n);
      }
      var starCount = clamp(Math.round(W * H / 7000 * density), 70, 240);
      stars.length = 0;
      for (k = 0; k < starCount; k++) {
        stars.push({ x: Math.random() * W, y: Math.random() * H * 0.9,
                     phase: Math.random() * TAU, tier: (Math.random() * 5) | 0 });
      }
      targetCount = clamp(Math.round(W * H / 65000 * density), 10, 16);
      while (countFloating() < targetCount && lanterns.length < MAX_LANTERNS) {
        lanterns.push(resetLantern({}, true));
      }
      draw(); /* first frame even if rAF is throttled */
    }

    function countFloating() {
      var c = 0;
      for (var i = 0; i < lanterns.length; i++) {
        if (lanterns[i].state === 'float') c++;
      }
      return c;
    }

    function resetLantern(L, initial) {
      L.x = Math.random() * W;
      L.y = initial ? Math.random() * H : H + 90;
      L.z = 0.35 + Math.random() * 0.65;
      L.baseR = 48 + Math.random() * 26;
      L.angle = (Math.random() - 0.5) * 0.35;
      L.swing = (Math.random() - 0.5) * 0.5;
      L.phase = Math.random() * TAU;
      L.vy = -(7 + Math.random() * 11);
      L.vx = (Math.random() - 0.5) * 7;
      L.color = LIGHTS[(Math.random() * LIGHTS.length) | 0];
      L.state = 'float';
      L.age = 0; L.sparkAt = 0;
      return L;
    }

    function putTile(c, r, slot, a) {
      if (c < 0 || r < 0 || c >= cols || r >= rows || a <= 0) return;
      var i = r * cols + c;
      if (bufC[i] !== 255) return;
      bufC[i] = slot; bufA[i] = a;
      var key = slot * 4 + (a - 1);
      tileB[key][tileN[key]++] = i;
    }
    function putGlyph(c, r, g, slot, a) {
      if (c < 0 || r < 0 || c >= cols || r >= rows || a <= 0) return;
      var i = r * cols + c;
      if (glyA[i] !== 0) return;
      gly[i] = g; glyA[i] = a;
      var key = slot * 4 + (a - 1);
      glyB[key][glyN[key]++] = i;
    }
    function putTilePx(x, y, slot, a) { putTile((x / cw) | 0, (y / ch) | 0, slot, a); }
    function putGlyphPx(x, y, g, slot, a) { putGlyph((x / cw) | 0, (y / ch) | 0, g, slot, a); }

    function ignite(x, y) {
      var best = null, bestD = Infinity;
      for (var i = 0; i < lanterns.length; i++) {
        var L = lanterns[i];
        if (L.state !== 'float') continue;
        var d = Math.hypot(L.x - x, L.y - y);
        if (d < bestD) { bestD = d; best = L; }
      }
      if (!best) return;
      best.state = 'burn'; best.age = 0;
      best.vy = 5; best.vx *= 0.4;
      for (i = 0; i < lanterns.length; i++) {
        var o = lanterns[i];
        if (o === best || o.state !== 'float') continue;
        var dx = o.x - x, dy = o.y - y;
        var dd = Math.hypot(dx, dy);
        if (dd > 0 && dd < 180) {
          o.vx += (dx / dd) * 55;
          o.vy -= 12;
        }
      }
    }

    function spawnSparks(x, y, count, slot, force) {
      for (var i = 0; i < count; i++) {
        var a = Math.random() * TAU;
        var v = force * (0.35 + Math.random() * 0.9);
        sparks.push({
          x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 20,
          age: 0, life: 0.5 + Math.random() * 0.85,
          slot: slot, tier: (Math.random() * 3) | 0
        });
      }
      smoke.push({ x: x, y: y, age: 0, life: 1.8 + Math.random(),
                   r: 22 + Math.random() * 26 });
      if (smoke.length > 10) smoke.shift();
    }

    function step(dt) {
      time += dt;
      var i, j;
      for (i = lanterns.length - 1; i >= 0; i--) {
        var L = lanterns[i];
        L.age += dt * speed;
        L.phase += dt * 2 * speed;
        if (L.state === 'float') {
          L.vy = -(7 + L.z * 8);
          L.x += (L.vx + Math.sin(L.phase) * 6) * dt * speed;
          L.y += L.vy * dt * speed;
          L.angle += (L.swing * 0.12 * Math.sin(L.phase) - L.angle * 0.4) * dt;
          L.z = Math.max(0.05, L.z - 0.006 * dt);
          if (L.y < -140 || L.x < -140 || L.x > W + 140) {
            lanterns.splice(i, 1);
          }
        } else if (L.state === 'burn') {
          L.x += L.vx * dt; L.y += L.vy * dt;
          L.angle += 0.4 * dt;
          L.sparkAt += dt;
          if (L.sparkAt > 0.045) {
            L.sparkAt = 0;
            spawnSparks(L.x, L.y + L.baseR * 0.7, 2, L.color, 45);
          }
          if (L.age > 0.38) {
            L.state = 'fall'; L.age = 0;
            L.vy = 30 + Math.random() * 40;
            L.vx += (Math.random() - 0.5) * 60;
            spawnSparks(L.x, L.y, 16, 3, 130);
          }
        } else {
          L.vy += 175 * dt;
          L.vx *= Math.pow(0.96, dt);
          L.x += L.vx * dt;
          L.y += L.vy * dt;
          L.angle += dt * (2.4 + L.vx * 0.004);
          L.sparkAt += dt;
          if (L.sparkAt > 0.07) {
            L.sparkAt = 0;
            spawnSparks(L.x, L.y, 3, L.color, 32);
          }
          if (L.age > 2.1 || L.y > H + 90) lanterns.splice(i, 1);
        }
      }
      for (i = sparks.length - 1; i >= 0; i--) {
        var s = sparks[i];
        s.age += dt;
        s.vy += 95 * dt;
        s.vx *= Math.pow(0.95, dt);
        s.x += s.vx * dt; s.y += s.vy * dt;
        if (s.age >= s.life) sparks.splice(i, 1);
      }
      for (i = smoke.length - 1; i >= 0; i--) {
        smoke[i].age += dt;
        smoke[i].y -= 11 * dt;
        if (smoke[i].age >= smoke[i].life) smoke.splice(i, 1);
      }
      spawnTimer -= dt;
      if (spawnTimer <= 0) {
        spawnTimer = 1.5 + Math.random() * 2;
        if (countFloating() < targetCount && lanterns.length < MAX_LANTERNS) {
          lanterns.push(resetLantern({}, false));
        }
      }
    }

    function paintSky() { /* flat black sky: the lanterns are the only subject */ }

    function paintLantern(L) {
      var scale = 0.45 + L.z * 0.78;
      var R = L.baseR * scale;
      var burning = L.state === 'burn' || L.state === 'fall';
      var px = L.x, py = L.y;
      var cs = Math.cos(L.angle), sn = Math.sin(L.angle);
      var half = R * 1.6 + cw;
      var c0 = Math.max(0, Math.floor((px - half) / cw));
      var c1 = Math.min(cols - 1, Math.ceil((px + half) / cw));
      var r0 = Math.max(0, Math.floor((py - half) / ch));
      var r1 = Math.min(rows - 1, Math.ceil((py + half) / ch));
      if (c0 > c1 || r0 > r1) return;

      for (var r = r0; r <= r1; r++) for (var c = c0; c <= c1; c++) {
        var mdx = (c + 0.5) * cw - px, mdy = (r + 0.5) * ch - py;
        var u = (mdx * cs + mdy * sn) / (R * 0.85);
        var v = (-mdx * sn + mdy * cs) / R;
        if (!lanternCover(u, v)) continue;
        var a = burning ? 3 : L.z > 0.35 ? 3 : 2;
        /* paper ribs read as a real object rather than a blurry blob */
        var rib = Math.abs(Math.abs(u) - 0.34) < 0.055 || Math.abs(v + 0.12) < 0.045;
        if (rib) {
          putTile(c, r, 5, 1);
          putGlyph(c, r, Math.abs(v + 0.12) < 0.045 ? gDash : gV, 5, 2);
        } else {
          var bright = burning || (v < -0.25 && L.z > 0.4);
          putTile(c, r, L.color, a);
          putGlyph(c, r, (bright || (c + r) % 3 === 0) ? gStar : v > 0.25 ? gMid : gPlus,
            L.color, a);
        }
      }
      if (burning || L.z > 0.45) {
        putTilePx(px, py, 3, 3);
        putGlyphPx(px, py, gStar, 3, 3);
      }
      /* flame below the paper, flickering */
      var flick = 1 + Math.sin(time * 19 + L.phase) * 0.3;
      var fx = px - sn * (R * 0.82), fy = py + cs * (R * 0.82);
      putTilePx(fx, fy, burning ? 2 : 3, 3);
      putGlyphPx(fx, fy, gStar, burning ? 2 : 3, 3);
      putGlyphPx(fx + (Math.random() - 0.5) * 7 * flick, fy + 7 * flick,
        gDot, 1, 2);
      /* a soft halo of sparse glyphs */
      var steps = burning ? 18 : 10;
      for (var j = 0; j < steps; j++) {
        var t = (j / steps) * TAU + L.phase;
        var rr = R * (0.95 + (j % 3) * 0.12);
        putGlyphPx(px + Math.cos(t) * rr, py + Math.sin(t) * rr,
          gDot, L.color, burning || L.z > 0.5 ? 2 : 1);
      }
    }

    function paintDetails() {
      for (var i = 0; i < sparks.length; i++) {
        var s = sparks[i];
        if (s.x < 0 || s.y < 0 || s.x >= W || s.y >= H) continue;
        var fade = 1 - s.age / s.life;
        var a = fade > 0.55 ? 3 : fade > 0.25 ? 2 : 1;
        putTilePx(s.x, s.y, s.slot, a);
        putGlyphPx(s.x, s.y, s.tier === 2 ? gStar : fade > 0.4 ? gDot : gMid,
          s.slot, a);
      }
      for (i = 0; i < smoke.length; i++) {
        var sm = smoke[i];
        var f = 1 - sm.age / sm.life;
        var rr = sm.r * (0.6 + (1 - f) * 1.1);
        var steps = 16;
        for (var j = 0; j < steps; j++) {
          if (j % 4 === 3) continue;
          var t = (j / steps) * TAU + i;
          putGlyphPx(sm.x + Math.cos(t) * rr, sm.y + Math.sin(t) * rr,
            j % 3 === 0 ? gTilde : gDot, 6, f > 0.5 ? 2 : 1);
        }
      }
    }

    function draw() {
      bufC.fill(255); bufA.fill(0); gly.fill(0); glyA.fill(0);
      tileN.fill(0); glyN.fill(0);
      paintSky();
      for (var i = 0; i < lanterns.length; i++) paintLantern(lanterns[i]);
      paintDetails();

      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      /* each lantern lights the air around it */
      for (var li = 0; li < lanterns.length; li++) {
        var LL = lanterns[li];
        var LR = LL.baseR * (0.45 + LL.z * 0.78);
        var la = LL.state === 'float' ? 0.09 + LL.z * 0.13 : 0.3;
        var glow = ctx.createRadialGradient(LL.x, LL.y, LR * 0.2, LL.x, LL.y, LR * 2.3);
        glow.addColorStop(0, 'rgba(255,206,148,' + la + ')');
        glow.addColorStop(1, 'rgba(255,178,120,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(LL.x - LR * 2.3, LL.y - LR * 2.3, LR * 4.6, LR * 4.6);
      }
      var gap = Math.min(0.7, cw * 0.08);
      for (var k = 0; k < tileB.length; k++) {
        var cnt = tileN[k];
        if (!cnt) continue;
        ctx.globalAlpha = ALPHAS[(k & 3) + 1] || 1;
        ctx.fillStyle = 'rgb(' + PALETTE[k >> 2].t.join(',') + ')';
        var arr = tileB[k];
        for (var q = 0; q < cnt; q++) {
          var idx = arr[q], cc = idx % cols, rr = (idx / cols) | 0;
          ctx.fillRect(cc * cw + gap, rr * ch + gap, cw - gap * 2, ch - gap * 2);
        }
      }
      for (k = 0; k < glyB.length; k++) {
        cnt = glyN[k];
        if (!cnt) continue;
        ctx.globalAlpha = ALPHAS[(k & 3) + 1] || 1;
        ctx.fillStyle = 'rgb(' + (light ? ink[k >> 2] : PALETTE[k >> 2].i).join(',') + ')';
        arr = glyB[k];
        for (q = 0; q < cnt; q++) {
          idx = arr[q];
          ctx.fillText(GLYPHS[gly[idx]], ((idx % cols) + 0.5) * cw,
            (((idx / cols) | 0) + 0.5) * ch);
        }
      }
      ctx.globalAlpha = 1;
    }

    function loop(ts) {
      if (!running || destroyed) return;
      var dt = last ? Math.min(0.05, (ts - last) / 1000) : 1 / 60;
      last = ts;
      step(dt); draw();
      raf = requestAnimationFrame(loop);
    }
    function pause() { if (!running) return; running = false; cancelAnimationFrame(raf); }
    function resume() { if (running || destroyed) return; running = true; last = 0; raf = requestAnimationFrame(loop); }
    function onPointer(e) {
      if (e.button !== undefined && e.button !== 0) return;
      var r = canvas.getBoundingClientRect();
      ignite(e.clientX - r.left, e.clientY - r.top);
    }
    function onVisibility() { if (document.hidden) pause(); else resume(); }

    gDot = GLYPHS.indexOf('·');
    gStar = GLYPHS.indexOf('*');
    gMid = GLYPHS.indexOf(':');
    gTilde = GLYPHS.indexOf('~');
    gDash = GLYPHS.indexOf('-');
    gV = GLYPHS.indexOf('|');
    gPlus = GLYPHS.indexOf('+');

    host.addEventListener('pointerdown', onPointer);
    document.addEventListener('visibilitychange', onVisibility);
    var ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    if (ro) ro.observe(host); else global.addEventListener('resize', resize);
    resize(); resume();

    return {
      destroy: function () {
        if (destroyed) return;
        destroyed = true; pause();
        host.removeEventListener('pointerdown', onPointer);
        document.removeEventListener('visibilitychange', onVisibility);
        if (ro) ro.disconnect(); else global.removeEventListener('resize', resize);
        if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      },
      pause: pause,
      resume: resume
    };
  }

  global.createSummer = createSummer;
})(window);
