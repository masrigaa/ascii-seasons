/* ascii-autumn — autumn leaves falling onto the screen itself.
 *
 * The screen is the forest floor. We look straight down at it. Leaves drift in
 * from above the viewer, grow as they approach the floor (perspective), then
 * settle flat. Left click is a gust of wind: a character ring travels outward
 * and shoves the leaves away, lifting the settled ones back up.
 *
 * Geometry is rasterised into a character-cell grid with sub-samples for
 * soft coverage. Every cell gets a translucent colour tile and a
 * density-ramp glyph pressed into it.
 *
 * Usage: const a = createAutumnLeaves(el, { density: 1 });
 *        a.pause(); a.resume(); a.destroy();
 */
(function (global) {
  'use strict';

  var TAU = Math.PI * 2;
  var RAMP = ' .:-=+*#%@';
  var GLYPHS = RAMP + '|/()~·,' + String.fromCharCode(92);
  var RAMP_MAX = RAMP.length - 1;
  var ALPHAS = [0, 0.38, 0.68, 1];
  var M = 65;
  var MAX_IMPULSES = 6;

  /* tile colour + ink colour, one entry per palette slot. 0 is the shadow. */
  var PALETTE = [
    { t: [18, 12, 9],    i: [0, 0, 0] },
    { t: [219, 148, 52], i: [255, 219, 150] },
    { t: [192, 78, 38],  i: [255, 165, 118] },
    { t: [206, 166, 70], i: [255, 230, 160] },
    { t: [139, 46, 35],  i: [235, 124, 96] },
    { t: [116, 72, 42],  i: [199, 150, 108] },
    { t: [188, 158, 108], i: [255, 238, 196] }
  ];
  var NUM_SLOTS = PALETTE.length;

  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  function h2(a, b) {
    var x = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1);
    x = Math.imul(x ^ (x >>> 15), 0x85ebca6b);
    x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35);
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
  function inPoly(x, y, p) {
    var hit = false;
    for (var i = 0, j = p.length - 1; i < p.length; j = i++) {
      var xi = p[i][0], yi = p[i][1], xj = p[j][0], yj = p[j][1];
      if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) hit = !hit;
    }
    return hit;
  }
  function segDist(px, py, a, b) {
    var dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    if (!l2) return Math.hypot(px - a[0], py - a[1]);
    var t = clamp(((px - a[0]) * dx + (py - a[1]) * dy) / l2, 0, 1);
    return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy));
  }

  /* ---- leaf silhouettes and their veins, in normalised -1..1 (+y down) ---- */
  var SHAPES = [
    { /* maple: five lobes, notched edges, stem */
      p: [[0,-1],[0.10,-0.66],[0.34,-0.82],[0.32,-0.42],[0.72,-0.56],[0.58,-0.20],
          [0.94,0.02],[0.52,0.10],[0.34,0.46],[0.10,0.58],[0.04,0.98],[-0.04,0.98],
          [-0.10,0.58],[-0.34,0.46],[-0.52,0.10],[-0.94,0.02],[-0.58,-0.20],
          [-0.72,-0.56],[-0.32,-0.42],[-0.34,-0.82],[-0.10,-0.66]],
      v: [[[0,0.6],[0,-0.92]],[[0,0.6],[0.68,-0.48]],[[0,0.6],[-0.68,-0.48]],
          [[0,0.6],[0.88,0]],[[0,0.6],[-0.88,0]]]
    },
    { /* birch: long almond with a trailing stem */
      p: [[0,-1],[0.24,-0.74],[0.42,-0.38],[0.46,0],[0.36,0.44],[0.14,0.78],
          [0.05,0.98],[-0.05,0.98],[-0.14,0.78],[-0.36,0.44],[-0.46,0],
          [-0.42,-0.38],[-0.24,-0.74]],
      v: [[[0,0.8],[0,-0.9]],[[0,-0.55],[0.38,-0.3]],[[0,-0.55],[-0.38,-0.3]],
          [[0,-0.12],[0.42,0.12]],[[0,-0.12],[-0.42,0.12]]]
    },
    { /* oak: three rounded lobes each side */
      p: [[0,-1],[0.16,-0.76],[0.40,-0.86],[0.46,-0.52],[0.74,-0.58],[0.72,-0.24],
          [0.88,0.04],[0.58,0.24],[0.55,0.56],[0.22,0.60],[0.05,0.98],[-0.05,0.98],
          [-0.22,0.60],[-0.55,0.56],[-0.58,0.24],[-0.88,0.04],[-0.72,-0.24],
          [-0.74,-0.58],[-0.46,-0.52],[-0.40,-0.86],[-0.16,-0.76]],
      v: [[[0,0.82],[0,-0.9]],[[0,-0.5],[0.66,-0.42]],[[0,-0.5],[-0.66,-0.42]],
          [[0,0],[0.78,0.06]],[[0,0],[-0.78,0.06]]]
    },
    { /* ginkgo: the fan, with its central notch */
      p: [[0.06,0.52],[0.34,0.36],[0.68,0.10],[0.92,-0.30],[0.98,-0.66],
          [0.62,-0.80],[0.24,-0.84],[0,-0.52],[-0.24,-0.84],[-0.62,-0.80],
          [-0.98,-0.66],[-0.92,-0.30],[-0.68,0.10],[-0.34,0.36],[-0.06,0.52],
          [-0.02,0.98],[0.02,0.98]],
      v: [[[0,0.85],[-0.86,-0.6]],[[0,0.85],[-0.6,-0.75]],[[0,0.85],[-0.3,-0.78]],
          [[0,0.85],[0.3,-0.78]],[[0,0.85],[0.6,-0.75]],[[0,0.85],[0.86,-0.6]]]
    },
    { /* five-pointed star */
      p: [[0,-1],[0.22,-0.31],[0.95,-0.31],[0.36,0.12],[0.59,0.81],
          [0,0.38],[-0.59,0.81],[-0.36,0.12],[-0.95,-0.31],[-0.22,-0.31]],
      v: [[[0,0.42],[0,-0.9]],[[0,0.42],[-0.82,-0.3]],[[0,0.42],[0.82,-0.3]]]
    }
  ];

  function buildShape(def) {
    var cover = new Float32Array(M * M);
    var shade = new Uint8Array(M * M);
    var vdir = new Float32Array(M * M);
    var x, y, i;
    for (y = 0; y < M; y++) for (x = 0; x < M; x++) {
      var hits = 0;
      for (var sy = 0; sy < 2; sy++) for (var sx = 0; sx < 2; sx++) {
        var u = ((x + (sx + 0.5) / 2) / (M - 1)) * 2 - 1;
        var v = ((y + (sy + 0.5) / 2) / (M - 1)) * 2 - 1;
        if (inPoly(u, v, def.p)) hits++;
      }
      cover[y * M + x] = hits / 4;
    }
    function at(f, px, py) {
      if (px < 0 || py < 0 || px >= M || py >= M) return 0;
      return f[py * M + px];
    }
    var lx = -0.55, ly = -0.7, lz = 0.62;
    var ll = Math.hypot(lx, ly, lz); lx /= ll; ly /= ll; lz /= ll;
    for (y = 0; y < M; y++) for (x = 0; x < M; x++) {
      i = y * M + x;
      vdir[i] = -1;
      if (cover[i] <= 0) continue;
      var gx = at(cover, x - 1, y) - at(cover, x + 1, y);
      var gy = at(cover, x, y - 1) - at(cover, x, y + 1);
      var nx = gx * 0.95, ny = gy * 0.95, nz = 0.8;
      var nl = Math.hypot(nx, ny, nz) || 1;
      var b = (nx * lx + ny * ly + nz * lz) / nl;
      shade[i] = Math.round(clamp(b, 0, 1) * 14);
      var uu = (x / (M - 1)) * 2 - 1, vv = (y / (M - 1)) * 2 - 1;
      var best = 0.05;
      for (var s = 0; s < def.v.length; s++) {
        var d = segDist(uu, vv, def.v[s][0], def.v[s][1]);
        if (d < best) {
          best = d;
          var a = Math.atan2(def.v[s][1][1] - def.v[s][0][1], def.v[s][1][0] - def.v[s][0][0]);
          vdir[i] = ((a % Math.PI) + Math.PI) % Math.PI;
        }
      }
    }
    return { cover: cover, shade: shade, vdir: vdir };
  }
  var FORMS = SHAPES.map(buildShape);

  function getTarget(t) {
    if (!t) return document.body;
    if (typeof t === 'string') return document.querySelector(t) || document.body;
    return t;
  }

  function createAutumnLeaves(target, options) {
    options = options || {};
    var host = getTarget(target);
    var reduced = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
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
    var bg = options.background || '#080706';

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
    var ground = document.createElement('canvas');
    var gctx = ground.getContext('2d');

    var W = 1, H = 1, dpr = 1, fontSize = 12, cw = 7, ch = 13, cols = 1, rows = 1, n = 1;
    var targetActive = 10, targetTotal = 30;
    var bufC, bufA, gly, glyA, tileB, tileN, glyB, glyN, shB, shN, shSeen;
    var leaves = [], impulses = [], frame = 0, last = 0, raf = 0, running = false, destroyed = false;
    var time = 0, autoCooldown = 4;

    function resize() {
      var r = host.getBoundingClientRect();
      W = Math.max(1, Math.round(r.width));
      H = Math.max(1, Math.round(r.height));
      dpr = Math.min(2, global.devicePixelRatio || 1);
      fontSize = W < 640 ? 10 : 12;
      ctx.font = fontSize + 'px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      gctx.font = ctx.font;
      cw = Math.max(5, ctx.measureText('M').width);
      ch = Math.round(fontSize * 1.14);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      gctx.textAlign = 'center'; gctx.textBaseline = 'middle';
      canvas.width = ground.width = Math.round(W * dpr);
      canvas.height = ground.height = Math.round(H * dpr);
      canvas.style.width = ground.style.width = W + 'px';
      canvas.style.height = ground.style.height = H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      gctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cols = Math.ceil(W / cw); rows = Math.ceil(H / ch); n = cols * rows;

      bufC = new Uint8Array(n); bufA = new Uint8Array(n);
      gly = new Uint8Array(n); glyA = new Uint8Array(n);
      shSeen = new Uint8Array(n);
      tileB = new Array(NUM_SLOTS * 4); glyB = new Array(NUM_SLOTS * 4);
      /* Int32Array, not Uint8Array: one colour bucket can hold well over 255
         cells. Uint8 counters wrapped to zero, so tiles were written to the
         buffer but never drawn — leaving glyph-only "hollow" leaves. */
      tileN = new Int32Array(NUM_SLOTS * 4); glyN = new Int32Array(NUM_SLOTS * 4);
      shB = new Array(4); shN = new Int32Array(4);
      for (var k = 0; k < tileB.length; k++) { tileB[k] = new Int32Array(n); glyB[k] = new Int32Array(n); }
      for (k = 0; k < 4; k++) shB[k] = new Int32Array(n);
      updateGround();

      targetActive = clamp(Math.round((W * H) / 150000 * density), 6, 10);
      targetTotal = targetActive + 14;
      while (leaves.length < targetTotal) leaves.push(resetLeaf({}, true));
      while (leaves.length > targetTotal) leaves.pop();
      draw(); /* first frame even if rAF is throttled */
    }

    function resetLeaf(leaf, initial) {
      leaf.type = (Math.random() * FORMS.length) | 0;
      leaf.color = 1 + ((Math.random() * 5) | 0);
      leaf.x = Math.random() * W;
      leaf.y = Math.random() * H;
      leaf.z = initial ? Math.random() * 0.95 : 1;
      leaf.baseR = 46 + Math.random() * 26;
      leaf.angle = Math.random() * TAU;
      leaf.spin = (Math.random() - 0.5) * 0.5;
      leaf.phase = Math.random() * TAU;
      leaf.fall = 0.22 + Math.random() * 0.2;
      leaf.settled = leaf.z <= 0;
      leaf.vx = 0; leaf.vy = 0;
      leaf.blown = false;
      leaf.fade = 1; leaf.fading = false; leaf.settleAt = 0;
      return leaf;
    }

    function updateGround() {
      gctx.clearRect(0, 0, W, H);
      gctx.fillStyle = 'rgba(139,108,83,0.25)';
      var t = time * 0.06;
      for (var r = 0; r < rows; r++) for (var c = 0; c < cols; c++) {
        var v = noise(c * 0.085 + t, r * 0.085 - t * 0.6, 3);
        if (v > 0.66) {
          var g = v > 0.82 ? '-' : v > 0.75 ? "'" : v > 0.7 ? '.' : '·';
          gctx.fillText(g, (c + 0.5) * cw, (r + 0.5) * ch);
        }
      }
      gctx.fillStyle = 'rgba(94,68,48,0.16)';
      for (r = 0; r < rows; r += 2) for (c = 0; c < cols; c += 2) {
        if (h2(c + 11, r + 5) > 0.86) gctx.fillText('·', (c + 0.5) * cw, (r + 0.5) * ch);
      }
    }

    function putTile(c, r, slot, a) {
      if (c < 0 || r < 0 || c >= cols || r >= rows || a <= 0) return;
      var i = r * cols + c;
      if (bufC[i] !== 255) return;
      bufC[i] = slot; bufA[i] = a;
      var key = slot * 4 + (a - 1);
      tileB[key][tileN[key]++] = i;
    }
    function putGlyph(c, r, glyph, slot, a) {
      if (c < 0 || r < 0 || c >= cols || r >= rows || a <= 0) return;
      var i = r * cols + c;
      if (glyA[i] !== 0) return;
      gly[i] = glyph; glyA[i] = a;
      var key = slot * 4 + (a - 1);
      glyB[key][glyN[key]++] = i;
    }
    function putTilePx(x, y, slot, a) { putTile((x / cw) | 0, (y / ch) | 0, slot, a); }
    function putGlyphPx(x, y, g, slot, a) { putGlyph((x / cw) | 0, (y / ch) | 0, g, slot, a); }
    function putShadow(c, r, a) {
      if (c < 0 || r < 0 || c >= cols || r >= rows || a <= 0) return;
      var i = r * cols + c;
      if (shSeen[i]) return;
      shSeen[i] = 1;
      shB[a - 1][shN[a - 1]++] = i;
    }

    function sampleCover(f, u, v) {
      var x = (u + 1) * 0.5 * (M - 1), y = (v + 1) * 0.5 * (M - 1);
      if (x < 0 || y < 0 || x > M - 1 || y > M - 1) return 0;
      var x0 = x | 0, y0 = y | 0, x1 = Math.min(M - 1, x0 + 1), y1 = Math.min(M - 1, y0 + 1);
      var fx = x - x0, fy = y - y0;
      var a = f[y0 * M + x0] + (f[y0 * M + x1] - f[y0 * M + x0]) * fx;
      var b = f[y1 * M + x0] + (f[y1 * M + x1] - f[y1 * M + x0]) * fx;
      return a + (b - a) * fy;
    }

    function paintLeaf(leaf) {
      var F = FORMS[leaf.type];
      var z = leaf.z;
      var R = leaf.baseR / (1 + z * 2.1);
      var px = leaf.x + Math.sin(leaf.phase) * 12 * z;
      var py = leaf.y + Math.cos(leaf.phase * 0.83) * 9 * z;
      var cs = Math.cos(leaf.angle), sn = Math.sin(leaf.angle);
      var fade = (0.5 + 0.5 * (1 - z)) * (leaf.fading ? leaf.fade : 1);
      var half = R * 1.16 + cw;
      var c0 = Math.max(0, Math.floor((px - half) / cw));
      var c1 = Math.min(cols - 1, Math.ceil((px + half) / cw));
      var r0 = Math.max(0, Math.floor((py - half) / ch));
      var r1 = Math.min(rows - 1, Math.ceil((py + half) / ch));
      if (c0 > c1 || r0 > r1) return;

      for (var r = r0; r <= r1; r++) for (var c = c0; c <= c1; c++) {
        var mdx = (c + 0.5) * cw - px, mdy = (r + 0.5) * ch - py;
        var mu = (mdx * cs + mdy * sn) / R, mv = (-mdx * sn + mdy * cs) / R;
        /* Centre sampling with a small dilation. The old 2x2 sub-sample average
           could round a small/steeply rotated leaf's coverage to zero even at
           its own middle: the vein glyphs still drew a hollow outline while no
           tile was ever written. A direct centre sample cannot miss a solid
           silhouette's interior. */
        var cov = sampleCover(F.cover, mu, mv);
        if (cov < 0.2) {
          var dd = 0.16;
          cov = Math.max(cov,
            sampleCover(F.cover, mu + dd, mv) * 0.9,
            sampleCover(F.cover, mu - dd, mv) * 0.9,
            sampleCover(F.cover, mu, mv + dd) * 0.9,
            sampleCover(F.cover, mu, mv - dd) * 0.9);
        }
        if (mu * mu + mv * mv < 0.45 && cov < 0.85) cov = 0.85;
        if (cov < 0.14) continue;
        var mx = clamp(Math.round((mu + 1) * 0.5 * (M - 1)), 0, M - 1);
        var my = clamp(Math.round((mv + 1) * 0.5 * (M - 1)), 0, M - 1);
        var mi = my * M + mx;
        var b = F.shade[mi] / 14;
        var ta = clamp(Math.round(cov * fade * 3), 0, 3);
        var ga = clamp(Math.round(cov * fade * 2.6), 0, 3);
        if (ta) putTile(c, r, leaf.color, ta);
        if (!ga) continue;

        var gi = clamp(Math.round((1 - b) * 4), 0, 4);
        if (cov < 0.5) gi = Math.min(gi, 1);
        var vd = F.vdir[mi];
        if (vd >= 0) {
          var a2 = vd + leaf.angle;
          a2 = ((a2 % Math.PI) + Math.PI) % Math.PI;
          gi = GLYPHS.indexOf(a2 < Math.PI / 8 || a2 > 7 * Math.PI / 8 ? '-'
            : a2 < 3 * Math.PI / 8 ? String.fromCharCode(92)
            : a2 < 5 * Math.PI / 8 ? '|' : '/');
          ga = 3;
        }
        putGlyph(c, r, gi, leaf.color, ga);
      }

      /* Petiole: a short stalk trailing from the leaf's base, rotated with it.
         Drawn over the silhouette so it reads as attached, and dark enough to
         stay subtle next to the blade. */
      var stemSteps = Math.max(3, Math.round(R * 0.3));
      var stemGlyph = GLYPHS.indexOf('|');
      for (var q = 0; q <= stemSteps; q++) {
        var sv = 0.78 + 0.72 * (q / stemSteps);
        var sx = px - sn * (sv * R), sy = py + cs * (sv * R);
        if (sx < 0 || sy < 0 || sx >= W || sy >= H) continue;
        putTilePx(sx, sy, leaf.color, 2);
        putGlyphPx(sx, sy, stemGlyph, leaf.color, 2);
      }

      /* motion streaks make the sweep legible: the leaf drags a little wake */
      if (leaf.blown && (Math.abs(leaf.vx) + Math.abs(leaf.vy)) > 25) {
        var vl = Math.hypot(leaf.vx, leaf.vy) || 1;
        var ux = -leaf.vx / vl, uy = -leaf.vy / vl;
        var lg = GLYPHS.indexOf('-'), tg = GLYPHS.indexOf('~');
        for (var q2 = 1; q2 <= 5; q2++) {
          var back = q2 * (7 + R * 0.13);
          var tx2 = px + ux * back + Math.sin(time * 11 + q2) * 3;
          var ty2 = py + uy * back + Math.cos(time * 9 + q2) * 3;
          putGlyphPx(tx2, ty2, q2 & 1 ? lg : tg, 6, q2 < 3 ? 3 : 2);
        }
      }

      /* shadow last: leaf tiles win the cells they share, so the silhouette
         stays solid while the shadow only lands on the floor around it */
      var sxp = leaf.x + 5 + z * 34, syp = leaf.y + 4 + z * 26;
      var sr = R * (0.85 + z * 0.25);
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
      var life = im.age / 1.5;
      var rays = 56;
      var gTilde = GLYPHS.indexOf('~'), gDash = GLYPHS.indexOf('-');
      var gDot = GLYPHS.indexOf('·'), gComma = GLYPHS.indexOf(',');
      for (var j = 0; j < rays; j++) {
        if (j % 13 === 12) continue;
        var a = (j / rays) * TAU + im.seed + Math.sin(time * 2 + j * 0.4) * 0.06;
        var ca = Math.cos(a), sa = Math.sin(a);
        var edge = R + (h2(j, (time * 7) | 0) - 0.5) * 22;
        var ex = im.x + ca * edge, ey = im.y + sa * edge;
        putTilePx(ex, ey, 6, j % 4 === 0 ? 3 : 2);
        putGlyphPx(ex, ey, j & 1 ? gTilde : gDash, 6, 3);
        for (var t = 1; t <= 7; t++) {
          var rr = R - t * (10 + (j % 3));
          if (rr < 2) break;
          var wa = Math.sin(time * 12 + j * 1.7 + t * 0.6) * 9;
          var tx = im.x + ca * rr - sa * wa;
          var ty = im.y + sa * rr + ca * wa;
          if (t === 3 || t === 6) putTilePx(tx, ty, 6, 2);
          putGlyphPx(tx, ty, t < 4 ? gTilde : gDash, 6, t < 4 ? 3 : 2);
        }
        if (life > 0.12 && j % 2 === 0) {
          var dr = R + 24 + h2(j + 91, (time * 5) | 0) * 34;
          putGlyphPx(im.x + ca * dr, im.y + sa * dr,
            j % 3 ? gDot : gComma, 6, 2);
        }
      }
      if (im.age < 0.34) {
        var fa = 1 - im.age / 0.34;
        putTilePx(im.x, im.y, 6, fa > 0.5 ? 3 : 2);
        putGlyphPx(im.x, im.y, gDash, 6, 3);
      }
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
      var settledList = [];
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
          /* a tangential bias makes the sweep curl instead of explode */
          L.vx += (nx * 1.0 - ny * 0.38) * f * 1750 * dt;
          L.vy += (ny * 1.0 + nx * 0.38) * f * 1750 * dt;
          L.z = Math.min(1.2, L.z + f * 1.7 * dt);
          L.spin += (Math.random() - 0.5) * f * 4 * dt;
          if (f > 0.045) {
            if (L.settled) {
              L.settled = false;
              L.z = Math.max(L.z, 0.16);
              L.fade = 1; L.fading = false;
            }
            L.blown = true;
          }
        }
        if (L.blown && (L.x < -90 || L.x > W + 90 || L.y < -90 || L.y > H + 90)) {
          leaves.splice(i, 1); i--; continue;
        }
        if (L.settled) {
          settledList.push(L);
          if (L.fading) {
            L.fade -= dt / 1.1;
            if (L.fade <= 0) { leaves.splice(i, 1); i--; continue; }
          }
          continue;
        }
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
          L.settleAt = time; L.fade = 1; L.fading = false;
          settledList.push(L);
        }
      }
      settledList.sort(function (a, b) { return a.settleAt - b.settleAt; });
      var active = 0;
      for (i = 0; i < leaves.length; i++) if (!leaves[i].settled && !leaves[i].fading) active++;
      while (active < targetActive && settledList.length) {
        var donor = settledList.shift();
        if (donor && !donor.fading) { resetLeaf(donor, false); active++; }
      }
      while (active < targetActive && leaves.length < targetTotal) { leaves.push(resetLeaf({}, false)); active++; }
      /* Litter is cleared by the gust, not by fading in place. */
      /* the floor slowly fills, then a gust from the middle sweeps most of it
         off the edges. What is left near the rim stays; fresh leaves arrive. */
      autoCooldown -= dt;
      if (autoCooldown <= 0 && settledList.length >= Math.max(3, (targetTotal - targetActive) * 0.6)) {
        addGust(W * (0.36 + Math.random() * 0.28), H * (0.36 + Math.random() * 0.28), 0.9);
        autoCooldown = 11 + Math.random() * 6;
      }
      while (leaves.length < targetTotal && active <= targetActive) { leaves.push(resetLeaf({}, false)); active++; }
    }

    function draw() {
      bufC.fill(255); bufA.fill(0); gly.fill(0); glyA.fill(0); shSeen.fill(0);
      tileN.fill(0); glyN.fill(0); shN.fill(0);
      for (var i = 0; i < leaves.length; i++) paintLeaf(leaves[i]);
      for (i = 0; i < impulses.length; i++) paintImpulse(impulses[i]);

      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      ctx.drawImage(ground, 0, 0, W, H);

      var gap = Math.min(0.7, cw * 0.08);
      for (var s = 0; s < 4; s++) {
        var sc = shN[s];
        if (!sc) continue;
        ctx.globalAlpha = ALPHAS[s + 1];
        ctx.fillStyle = 'rgb(' + PALETTE[0].t.join(',') + ')';
        var sa = shB[s];
        for (var sq = 0; sq < sc; sq++) {
          var si = sa[sq];
          ctx.fillRect((si % cols) * cw + gap, (((si / cols) | 0)) * ch + gap, cw - gap * 2, ch - gap * 2);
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
          ctx.fillText(GLYPHS[gly[idx]], ((idx % cols) + 0.5) * cw, (((idx / cols) | 0) + 0.5) * ch);
        }
      }
      ctx.globalAlpha = 1;
    }

    function loop(ts) {
      if (!running || destroyed) return;
      var dt = last ? Math.min(0.05, (ts - last) / 1000) : 1 / 60;
      last = ts;
      frame++;
      if (frame % 6 === 0) updateGround();
      step(dt);
      draw();
      raf = requestAnimationFrame(loop);
    }

    function addGust(x, y, power) {
      if (impulses.length >= MAX_IMPULSES) impulses.shift();
      impulses.push({
        x: x, y: y, age: 0, r: 0, power: power,
        maxR: Math.min(420, Math.min(W, H) * 0.72),
        strength: 1, seed: Math.random() * TAU
      });
    }

    function onPointer(e) {
      if (e.button !== undefined && e.button !== 0) return;
      var r = canvas.getBoundingClientRect();
      addGust(e.clientX - r.left, e.clientY - r.top, 1);
    }
    function onVisibility() { if (document.hidden) pause(); else resume(); }
    function pause() { if (!running) return; running = false; cancelAnimationFrame(raf); }
    function resume() { if (running || destroyed) return; running = true; last = 0; raf = requestAnimationFrame(loop); }

    host.addEventListener('pointerdown', onPointer);
    document.addEventListener('visibilitychange', onVisibility);
    var ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    if (ro) ro.observe(host); else global.addEventListener('resize', resize);
    resize();
    resume();

    return {
      destroy: function () {
        if (destroyed) return;
        pause(); destroyed = true;
        host.removeEventListener('pointerdown', onPointer);
        document.removeEventListener('visibilitychange', onVisibility);
        if (ro) ro.disconnect(); else global.removeEventListener('resize', resize);
        if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      },
      pause: pause,
      resume: resume
    };
  }

  global.createAutumnLeaves = createAutumnLeaves;
})(window);
