/* ascii-spring - sakura petals falling onto the screen itself.
 *
 * Same screen-as-floor, same left-click gust as ascii-autumn, but the leaves
 * are small pale sakura petals: two silhouettes (single petal and blossom),
 * smaller on screen and far more numerous. A gust sweeps them off the edges;
 * the floor refills, and an automatic gust clears the litter now and then.
 *
 * Character-cell rendering: translucent colour tiles + density-ramp glyphs,
 * batched by colour bucket. Vanilla JS, no dependencies.
 *
 * Usage: const s = createSpring(document.body, { density: 1 });
 *        s.pause(); s.resume(); s.destroy();
 */
(function (global) {
  'use strict';

  var TAU = Math.PI * 2;
  var GLYPHS = ' .,·:-=+*#%@|/()~' + String.fromCharCode(92);
  var ALPHAS = [0, 0.34, 0.62, 1];
  var NUM_SLOTS = 7;
  var MAX_LEAVES = 96;
  var MAX_IMPULSES = 6;

  var PALETTE = [
    { t: [11, 9, 11],      i: [0, 0, 0] },       /* 0 soil */
    { t: [232, 176, 190],  i: [255, 236, 241] }, /* 1 pale pink */
    { t: [255, 240, 242],  i: [255, 255, 255] }, /* 2 white */
    { t: [214, 120, 152],  i: [255, 196, 214] }, /* 3 deep pink */
    { t: [112, 140, 96],   i: [186, 214, 158] }, /* 4 calyx */
    { t: [48, 32, 36],     i: [120, 88, 96] },   /* 5 shadow */
    { t: [255, 214, 230],  i: [255, 245, 250] }  /* 6 gust */
  ];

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

  /* two silhouettes, sampled in the cell's rotated local space */
  function cover(type, u, v) {
    var best = 0, k, a, cx, cy, d;
    if (type === 0) {
      var x = u / 0.62, y = (v - 0.06) / 0.92;
      if (x * x + y * y > 1) return 0;
      if (v < -0.5 && Math.abs(u) < 0.2) return 0;
      return 1;
    }
    for (k = 0; k < 5; k++) {
      a = (k / 5) * TAU;
      cx = Math.cos(a) * 0.42; cy = Math.sin(a) * 0.42;
      d = Math.hypot(u - cx, v - cy) / 0.52;
      if (d < 1) best = Math.max(best, 1 - d);
    }
    return best;
  }

  function createSpring(target, options) {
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
    if (reduced) density *= 0.55;
    var speed = reduced ? 0.55 : 1;
    var bg = options.background || '#0b090b';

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
    var bufC, bufA, gly, glyA, shSeen, shB, shN, tileB, tileN, glyB, glyN;
    var leaves = [], impulses = [], litter = [];
    var time = 0, last = 0, raf = 0, running = false, destroyed = false;
    var targetActive = 14, autoCooldown = 5;
    var gDot, gStar, gMid, gTilde, gDash;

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
      shSeen = new Uint8Array(n);
      tileB = new Array(NUM_SLOTS * 4); glyB = new Array(NUM_SLOTS * 4);
      /* Int32Array counters: a bucket can hold far more than 255 cells. */
      tileN = new Int32Array(NUM_SLOTS * 4); glyN = new Int32Array(NUM_SLOTS * 4);
      shB = new Array(4); shN = new Int32Array(4);
      for (var k = 0; k < tileB.length; k++) {
        tileB[k] = new Int32Array(n); glyB[k] = new Int32Array(n);
      }
      for (k = 0; k < 4; k++) shB[k] = new Int32Array(n);
      targetActive = clamp(Math.round((W * H) / 42000 * density), 14, 24);
      while (leaves.length < targetActive + 20) leaves.push(resetLeaf({}, true));
      while (leaves.length > targetActive + 20) leaves.pop();
      draw(); /* first frame even if rAF is throttled */
    }

    function resetLeaf(leaf, initial) {
      leaf.type = (Math.random() * 2) | 0;
      leaf.color = 1 + ((Math.random() * 3) | 0);
      leaf.x = Math.random() * W;
      leaf.y = Math.random() * H;
      leaf.z = initial ? Math.random() : 1;
      leaf.baseR = 26 + Math.random() * 13; /* smaller than the autumn leaves */
      leaf.angle = Math.random() * TAU;
      leaf.spin = (Math.random() - 0.5) * 0.5;
      leaf.phase = Math.random() * TAU;
      leaf.fall = 0.24 + Math.random() * 0.2;
      leaf.settled = leaf.z <= 0;
      leaf.vx = 0; leaf.vy = 0;
      leaf.blown = false;
      return leaf;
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
    function putShadow(c, r, a) {
      if (c < 0 || r < 0 || c >= cols || r >= rows || a <= 0) return;
      var i = r * cols + c;
      if (shSeen[i]) return;
      shSeen[i] = 1; shB[a - 1][shN[a - 1]++] = i;
    }

    function addGust(x, y, power) {
      if (impulses.length >= MAX_IMPULSES) impulses.shift();
      impulses.push({
        x: x, y: y, age: 0, r: 0, power: power,
        maxR: Math.min(400, Math.min(W, H) * 0.72),
        strength: 1, seed: Math.random() * TAU
      });
    }

    function step(dt) {
      time += dt;
      var i, j;
      for (i = impulses.length - 1; i >= 0; i--) {
        var im = impulses[i];
        im.age += dt;
        var k = clamp(im.age / 0.55, 0, 1);
        im.r = (1 - Math.pow(1 - k, 3)) * im.maxR;
        im.strength = Math.max(0, 1 - im.age / 1.5);
        if (im.age > 1.5) impulses.splice(i, 1);
      }
      litter.length = 0;
      for (i = 0; i < leaves.length; i++) {
        var L = leaves[i];
        for (j = 0; j < impulses.length; j++) {
          im = impulses[j];
          if (im.r < 3) continue;
          var dx = L.x - im.x, dy = L.y - im.y;
          var dist = Math.hypot(dx, dy);
          if (dist > im.r + 24 || dist < 0.01) continue;
          var f = (1 - clamp(dist / (im.r + 24), 0, 1)) * im.strength * im.power;
          var nx = dx / dist, ny = dy / dist;
          L.vx += (nx - ny * 0.38) * f * 1750 * dt;
          L.vy += (ny + nx * 0.38) * f * 1750 * dt;
          L.z = Math.min(1.2, L.z + f * 1.7 * dt);
          L.spin += (Math.random() - 0.5) * f * 4 * dt;
          if (f > 0.045 && L.settled) {
            L.settled = false;
            L.z = Math.max(L.z, 0.16);
            L.blown = true;
          }
        }
        if (L.blown && (L.x < -90 || L.x > W + 90 || L.y < -90 || L.y > H + 90)) {
          leaves.splice(i, 1); i--; continue;
        }
        if (L.settled) { litter.push(L); continue; }
        if (L.blown) {
          L.vx *= Math.pow(0.88, dt);
          L.vy *= Math.pow(0.88, dt);
          L.x += L.vx * dt;
          L.y += L.vy * dt;
          L.z -= L.fall * dt * speed * 0.6;
          L.phase += dt * 4 * speed;
          L.angle += (L.spin + L.vx * 0.005) * dt * speed;
          L.spin *= Math.pow(0.8, dt);
        } else {
          L.z -= L.fall * dt * speed;
          L.phase += dt * 2.3 * speed;
          L.angle += (L.spin + Math.sin(L.phase) * 0.55) * dt * speed;
          L.spin *= Math.pow(0.72, dt);
        }
        if (L.z <= 0) {
          L.z = 0; L.settled = true; L.blown = false;
          L.vx = 0; L.vy = 0;
          litter.push(L);
        }
      }
      litter.sort(function (a, b) { return a.z - b.z; });
      var active = 0;
      for (i = 0; i < leaves.length; i++) if (!leaves[i].settled) active++;
      while (active < targetActive && litter.length) {
        var donor = litter.shift();
        resetLeaf(donor, false); active++;
      }
      while (active < targetActive && leaves.length < MAX_LEAVES) {
        leaves.push(resetLeaf({}, false)); active++;
      }
      autoCooldown -= dt;
      if (autoCooldown <= 0 && litter.length >= Math.max(5, (MAX_LEAVES - targetActive) * 0.4)) {
        addGust(W * (0.36 + Math.random() * 0.28), H * (0.36 + Math.random() * 0.28), 0.9);
        autoCooldown = 11 + Math.random() * 6;
      }
      while (leaves.length < MAX_LEAVES && active <= targetActive) {
        leaves.push(resetLeaf({}, false)); active++;
      }
    }

    function paintLeaf(leaf) {
      var F = leaf.type;
      var z = leaf.z;
      var R = leaf.baseR / (1 + z * 2.1);
      var px = leaf.x + Math.sin(leaf.phase) * 12 * z;
      var py = leaf.y + Math.cos(leaf.phase * 0.83) * 9 * z;
      var cs = Math.cos(leaf.angle), sn = Math.sin(leaf.angle);
      var fade = 0.5 + 0.5 * (1 - z);
      var half = R * 1.25 + cw;
      var c0 = Math.max(0, Math.floor((px - half) / cw));
      var c1 = Math.min(cols - 1, Math.ceil((px + half) / cw));
      var r0 = Math.max(0, Math.floor((py - half) / ch));
      var r1 = Math.min(rows - 1, Math.ceil((py + half) / ch));
      if (c0 > c1 || r0 > r1) return;

      for (var r = r0; r <= r1; r++) for (var c = c0; c <= c1; c++) {
        var mdx = (c + 0.5) * cw - px, mdy = (r + 0.5) * ch - py;
        var mu = (mdx * cs + mdy * sn) / R;
        var mv = (-mdx * sn + mdy * cs) / R;
        var cov = cover(F, mu, mv);
        if (cov < 0.14) continue;
        var a = clamp(Math.round(cov * fade * 3), 0, 3);
        if (!a) continue;
        putTile(c, r, leaf.color, a);
        putGlyph(c, r, cov > 0.8 ? gStar : cov > 0.5 ? gMid : gDot, leaf.color, a);
      }
      var gx = px - sn * (R * 0.8), gy = py + cs * (R * 0.8);
      putTilePx(gx, gy, 4, 1);
      putGlyphPx(gx, gy, gDot, 4, 1);

      if (leaf.blown && (Math.abs(leaf.vx) + Math.abs(leaf.vy)) > 25) {
        var vl = Math.hypot(leaf.vx, leaf.vy) || 1;
        var ux = -leaf.vx / vl, uy = -leaf.vy / vl;
        for (var q = 1; q <= 4; q++) {
          var back = q * (7 + R * 0.13);
          putGlyphPx(px + ux * back, py + uy * back,
            q & 1 ? gDash : gTilde, 6, q < 3 ? 3 : 2);
        }
      }
      var sxp = leaf.x + 5 + z * 30, syp = leaf.y + 4 + z * 24;
      var sr = R * 0.85;
      var sc0 = Math.max(0, Math.floor((sxp - sr) / cw));
      var sc1 = Math.min(cols - 1, Math.ceil((sxp + sr) / cw));
      var sr0 = Math.max(0, Math.floor((syp - sr) / ch));
      var sr1 = Math.min(rows - 1, Math.ceil((syp + sr) / ch));
      for (var rr = sr0; rr <= sr1; rr++) for (var cc = sc0; cc <= sc1; cc++) {
        var ddx = ((cc + 0.5) * cw - sxp) / sr;
        var ddy = ((rr + 0.5) * ch - syp) / (sr * 0.8);
        if (ddx * ddx + ddy * ddy > 1) continue;
        putShadow(cc, rr, clamp(Math.round((1 - z * 0.6) * 2), 0, 3));
      }
    }

    function paintImpulse(im) {
      var R = im.r;
      if (R < 4) return;
      var steps = clamp(Math.floor(R * 0.42), 24, 170);
      var a = im.strength > 0.5 ? 3 : 2;
      for (var j = 0; j < steps; j++) {
        if (j % 15 === 14) continue;
        var t = (j / steps) * TAU + im.seed;
        putGlyphPx(im.x + Math.cos(t) * R, im.y + Math.sin(t) * R,
          j % 3 === 0 ? gStar : gTilde, 6, a);
      }
    }

    function draw() {
      bufC.fill(255); bufA.fill(0); gly.fill(0); glyA.fill(0);
      shSeen.fill(0); tileN.fill(0); glyN.fill(0); shN.fill(0);
      for (var i = 0; i < leaves.length; i++) paintLeaf(leaves[i]);
      for (i = 0; i < impulses.length; i++) paintImpulse(impulses[i]);

      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      var gap = Math.min(0.7, cw * 0.08);
      for (var s = 0; s < 4; s++) {
        if (!shN[s]) continue;
        ctx.globalAlpha = ALPHAS[s + 1];
        ctx.fillStyle = 'rgb(' + PALETTE[5].t.join(',') + ')';
        for (var sq = 0; sq < shN[s]; sq++) {
          var si = shB[s][sq];
          ctx.fillRect((si % cols) * cw + gap, ((si / cols) | 0) * ch + gap,
            cw - gap * 2, ch - gap * 2);
        }
      }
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
      addGust(e.clientX - r.left, e.clientY - r.top, 1);
    }
    function onVisibility() { if (document.hidden) pause(); else resume(); }

    gDot = GLYPHS.indexOf('·');
    gStar = GLYPHS.indexOf('*');
    gMid = GLYPHS.indexOf(':');
    gTilde = GLYPHS.indexOf('~');
    gDash = GLYPHS.indexOf('-');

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

  global.createSpring = createSpring;
})(window);
