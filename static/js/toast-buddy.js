/*!
 * toast-buddy.js — the ToaSt mascot, waiting for you at spots down your project page.
 * Each tagged element gets its own ToaSt, standing beside it; when you scroll to it, it plays its act (once per page
 * load). Spots more than a screen apart look like one ToaSt that is always just ahead of you.
 *
 *   <script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>
 *   <script src="toast-buddy.js"></script>
 *   <script>ToastBuddy.create();</script>
 *
 * Then tag the spots:
 *   <figure data-toast="left" data-toast-point>   stand left of it, point at it when you get there
 *   <table  data-toast="top">                      sit on top of it, legs dangling
 *   <div    data-toast="right" data-toast-sleep>   stand right of it and doze off
 *   <div    data-toast="top" data-toast-x="0">     sit on top of it, at its left corner (0) .. right corner (1);
 *                                                  default 0.72
 *
 * Acts: short clips a station plays once (per page load) when you scroll to it, at a fixed place beside its element,
 * then rests in the act's end pose. If there is no room beside the element, the station is a plain one.
 *   <figure data-toast="right" data-toast-act="fall">  walks off this figure's corner, lands flat, gets buttered
 *   <div data-toast="left" data-toast-act="cannon">      fired from a toaster in the left margin to the right one
 *   data-toast-flip                                       plays the act mirrored (cannon: right margin to the left one)
 *   <div data-toast="right" data-toast-act="spatula">    a robot arm out of the wall smacks it with a spatula (right margin)
 *   <h2><span data-toast="right" data-toast-act="crawl">  climbs into a toaster just right of it for a nap
 *
 * Coming and going, for spots close to each other: a spot with data-toast-exit turns side-on and walks straight off
 * the nearer screen edge once you scroll on (after its act); one with data-toast-enter is empty until you reach it,
 * then ToaSt walks in from the screen edge nearest it (after any walk-out still under way), turns to face you, and
 * plays its act. Exit on one side and enter on the other reads as walking out one side and in the other.
 *
 * Optional hooks (all default off):
 *   rectOf(el)    page-space rect {left, right, top, width, height} of a station or scene element, for layouts where
 *                 getBoundingClientRect() + scrollY is not where the element ends up (e.g. a pinned header)
 *   start()       scroll position before which no spot counts as reached
 *   override(ctx) take over the first spot's ToaSt for this frame (an entrance): ctx = {sc, t, dt, sz, W, H,
 *                 base: {x, y, w}} (base: where it would stand, screen px). Return null to keep the timeline, or {hidden: true}, or
 *                 {x, y, w, dist, tx, ty, wave, arm, clipY, face}: screen px for the feet; w how hard it walks (0..1);
 *                 dist the distance walked (drives the legs); tx/ty the walking direction; wave 0..1 swings an arm
 *                 out and waves, arm 'left' or 'right' (default) as you see it; clipY draws only above that screen
 *                 line (to hide behind something); face one of 'dot', 'closed', 'poked', 'sleepy'.
 *   onPoke()      called when someone clicks ToaSt
 *   overrideBounds() the page rect (page px) an override (the entrance) moves in, so the canvas covers it
 */
(function () {
  'use strict';

  const OUTER = 'M42,122 Q41,112 34,108 C17,100 12,80 22,58 C34,30 70,22 92,30 C104,18 136,16 150,28 C175,22 210,35 216,62 C224,86 214,101 205,107 Q197,112 196,122 L196,214 C196,226 188,234 176,234 L62,234 C50,234 42,226 42,214 Z';
  const INNER = 'M54,114 C38,110 32,88 40,70 C50,48 76,42 94,48 C106,38 134,36 148,46 C170,42 196,52 200,72 C205,90 196,104 184,112 L183,208 C183,216 178,221 170,221 L68,221 C60,221 55,216 55,208 Z';
  const MOUTH = 'M86,166 Q88,174 98,174 L150,174 Q160,174 162,166';
  const INK_CSS = '#3B2416';
  const INK = 0x3B2416, CRUST = 0xC47A35, GEL = 0x6FA9E3, BUTTER = 0xFFE07A;
  const MODEL_H = 2.45;                       // model height in its own units, butter included

  const X = x => (x - 120) / 100, Y = y => (234 - y) / 100;

  function toShape(d) {
    const T = window.THREE, t = d.match(/[MLCQZ]|-?[\d.]+/g), s = new T.Shape();
    let i = 0, c; const n = () => parseFloat(t[i++]);
    while (i < t.length) {
      if (/[MLCQZ]/.test(t[i])) c = t[i++];
      if (c === 'M') s.moveTo(X(n()), Y(n()));
      else if (c === 'L') s.lineTo(X(n()), Y(n()));
      else if (c === 'C') s.bezierCurveTo(X(n()), Y(n()), X(n()), Y(n()), X(n()), Y(n()));
      else if (c === 'Q') s.quadraticCurveTo(X(n()), Y(n()), X(n()), Y(n()));
      else if (c === 'Z') s.closePath();
    }
    return s;
  }

  /* ---------- marker lines on the textures: sample the path, wobble it, vary the width ---------- */
  const SVGNS = 'http://www.w3.org/2000/svg';
  function samplePath(d, step) {
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('style', 'position:absolute;width:0;height:0;overflow:hidden;visibility:hidden');
    const p = document.createElementNS(SVGNS, 'path'); p.setAttribute('d', d); svg.appendChild(p);
    document.body.appendChild(svg);
    const L = p.getTotalLength(), pts = [];
    for (let s = 0; s <= L; s += step) { const q = p.getPointAtLength(s); pts.push([q.x, q.y]); }
    svg.remove(); return pts;
  }
  function marker(ctx, pts, w, seed) {
    ctx.strokeStyle = INK_CSS; ctx.lineCap = ctx.lineJoin = 'round';
    const j = k => Math.sin(k * 0.11 + seed) * 0.55 + Math.sin(k * 0.031 + seed * 2.3) * 0.45;
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
      const l = Math.hypot(x1 - x0, y1 - y0) || 1, nx = -(y1 - y0) / l, ny = (x1 - x0) / l;
      ctx.lineWidth = w * (1 + 0.28 * Math.sin(i * 0.07 + seed * 3));
      ctx.beginPath();
      ctx.moveTo(x0 + nx * j(i - 1), y0 + ny * j(i - 1));
      ctx.lineTo(x1 + nx * j(i), y1 + ny * j(i));
      ctx.stroke();
    }
  }

  function create(opts) {
    const T = window.THREE;
    if (!T) { console.warn('ToastBuddy: load three.js (r128) first'); return null; }
    const o = Object.assign({
      size: 96,               // height in CSS px
      zIndex: 40,
      stride: 0.22,           // ground covered per step, in body heights (smaller = busier little legs)
      cadence: Infinity,      // most steps per second; past it the legs skip whole steps instead of speeding up
      ease: 10,               // how quickly the scroll is judged settled at a spot (higher = sooner)
      page: null,             // the element holding all of the page's content (see pin)
      pin: 0,                 // > 0: while an act plays, the page holds still and the scroll plays the act instead, this
                              // many screen heights of scroll per second of act (needs page); 0: acts play once, in time
      turn: 45,               // degrees it turns toward where it walks (0 = always faces you, 90 = side on)
      boil: true,             // marker lines shimmer a little, like hand-drawn animation
      selector: '[data-toast]',
      container: document.body,
      rectOf: null,
      start: null,
      override: null,
      onPoke: null,
      overrideBounds: null,
      limbs: null,            // () => a CSS colour for the arms and legs (re-read when <html>'s theme changes); default ink
    }, opts || {});
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Where the page is scrolled to, in layout px: window.scrollY less the scroll spent holding the page still for
    // acts (see pins below). Everything glued to the page works in these.
    let scrollY = window.scrollY;
    if (reduced) o.boil = false;

    /* ---------- the canvas: only as big as what it draws, in the page ----------
       It covers just the ToaSts on screen and what their acts use (S.R, in page px), not the screen: a transparent canvas
       redrawn every frame on top of the page forces the browser to blend it with everything under it, every frame. Over
       a playing video that is expensive (on a Mac the video can no longer go straight to the display), and the mascot
       stutters. Kept small and beside the content, it never covers the videos. It scrolls with the page, so it moves
       on the browser's own scrolling path; a layer as tall as the page clips it, so it never adds to the page's height.
       It is resized and moved only when what is drawn no longer fits (or fits in much less). */
    const layer = document.createElement('div');
    layer.setAttribute('aria-hidden', 'true');
    layer.style.cssText = `position:absolute;left:0;top:0;width:100%;height:100%;overflow:hidden;pointer-events:none;z-index:${o.zIndex}`;
    if (getComputedStyle(o.container).position === 'static') o.container.style.position = 'relative';
    o.container.appendChild(layer);
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;will-change:transform';
    layer.appendChild(canvas);
    const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    const scene = new T.Scene();
    const camera = new T.OrthographicCamera(0, 1, 0, -1, -4000, 4000);
    camera.position.z = 1000;
    scene.add(new T.AmbientLight(0xffffff, 0.5));
    const sun = new T.DirectionalLight(0xffffff, 0.52); sun.position.set(0.4, 0.8, 1); scene.add(sun);

    const grad = new T.DataTexture(new Uint8Array([110, 110, 110, 190, 190, 190, 255, 255, 255]), 3, 1, T.RGBFormat);
    grad.minFilter = grad.magFilter = T.NearestFilter; grad.needsUpdate = true;
    const toon = (color, extra) => new T.MeshToonMaterial(Object.assign({ color, gradientMap: grad }, extra || {}));
    const inkMat = new T.MeshBasicMaterial({ color: INK, side: T.BackSide });
    const inkFlat = new T.MeshBasicMaterial({ color: INK });
    // the arms and legs are bare lines, so on a dark page they take a light colour (o.limbs) to stay visible
    const limbMat = new T.MeshBasicMaterial({ color: INK });
    function paintLimbs() { const c = o.limbs && String(o.limbs() || '').trim(); limbMat.color.set(c ? new T.Color(c) : new T.Color(INK)); }
    paintLimbs();
    if (o.limbs) new MutationObserver(paintLimbs).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });
    const hiddenMat = new T.MeshBasicMaterial({ visible: false });

    function smoothSides(geo, all) {
      geo.computeVertexNormals();
      const p = geo.attributes.position, n = geo.attributes.normal, groups = new Map();
      for (let i = 0; i < p.count; i++) {
        if (!all && Math.abs(n.getZ(i)) > 0.95) continue;
        const k = p.getX(i).toFixed(4) + ',' + p.getY(i).toFixed(4) + ',' + p.getZ(i).toFixed(4);
        (groups.get(k) || groups.set(k, []).get(k)).push(i);
      }
      const v = new T.Vector3();
      for (const ids of groups.values()) {
        v.set(0, 0, 0);
        for (const i of ids) { v.x += n.getX(i); v.y += n.getY(i); v.z += n.getZ(i); }
        v.normalize();
        for (const i of ids) n.setXYZ(i, v.x, v.y, v.z);
      }
      n.needsUpdate = true; return geo;
    }

    // marker outline: an inverted hull whose thickness wobbles, re-drawn a few times a second ("line boil")
    // Only ToaSt's own outlines boil. A prop's outline stays put: on a big object that sits still (the toaster it
    // sleeps in, for as long as you look at it) a boil 8 times a second reads as the picture stuttering at 8 fps.
    const hulls = [];
    let boils = true;                                   // set false where the props start
    function hullOf(geo, t) {
      const h = smoothSides(geo.clone(), true);
      const base = h.attributes.position.array.slice(), nrm = h.attributes.normal.array.slice();
      const m = new T.Mesh(h, geo.type === 'ExtrudeGeometry' ? [hiddenMat, inkMat] : inkMat);
      const hull = { m, base, nrm, t };
      if (boils) hulls.push(hull);
      wobble(hull, 0); return m;
    }
    function wobble(hull, seed) {
      const a = hull.m.geometry.attributes.position.array, b = hull.base, n = hull.nrm;
      for (let i = 0; i < a.length; i += 3) {
        const x = b[i], y = b[i + 1], z = b[i + 2];
        const k = 1 + 0.45 * (Math.sin(x * 4.1 + y * 1.3 + seed * 1.9) * 0.5 + Math.sin(y * 5.7 - z * 2.1 + seed * 2.7) * 0.35 + Math.sin(x * 9.3 + y * 7.1 + seed) * 0.15);
        a[i] = x + n[i] * hull.t * k; a[i + 1] = y + n[i + 1] * hull.t * k; a[i + 2] = z + n[i + 2] * hull.t * k;
      }
      hull.m.geometry.attributes.position.needsUpdate = true;
    }

    /* ---------- textures ---------- */
    const PORES = [];
    for (let j = 0; j < 8; j++) for (let i = 0; i < 7; i++) {
      const x = 68 + 17.5 * i, y = 66 + 19.5 * j;
      if (x >= 60 && x <= 188 && y >= 136 && y <= 186) continue;
      if (y < 74 && (x < 76 || (x > 110 && x < 130) || x > 168)) continue;
      PORES.push([x, y]);
    }
    const innerPts = samplePath(INNER, 1.6), outerPts = samplePath(OUTER, 1.6), mouthPts = samplePath(MOUTH, 1.2);
    function crumb(ctx, s, rim) {
      ctx.setTransform(s, 0, 0, s, 0, 0); ctx.clearRect(0, 0, 240, 260);
      if (rim) { ctx.fillStyle = '#C47A35'; ctx.fillRect(0, 0, 240, 260); }
      ctx.fillStyle = '#F5D493'; ctx.fill(new Path2D(INNER));
      ctx.globalAlpha = 0.7; ctx.fillStyle = '#E9B464';
      ctx.fill(new Path2D('M64,170 C70,160 90,162 92,174 C94,186 76,192 68,186 C62,182 60,176 64,170 Z'));
      ctx.fill(new Path2D('M150,62 C158,56 176,60 176,72 C176,82 160,84 154,78 C148,74 146,66 150,62 Z'));
      ctx.globalAlpha = 1; ctx.fillStyle = '#B07A3F';
      for (const [x, y] of PORES) { ctx.beginPath(); ctx.arc(x, y, 2.5, 0, 7); ctx.fill(); }
      ctx.globalAlpha = 0.8; marker(ctx, innerPts, 2.4, 1.3); ctx.globalAlpha = 1;
      if (rim) marker(ctx, outerPts, 5, 4.2);
    }
    const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
    const faceCv = mk(960, 1040), faceCtx = faceCv.getContext('2d'), faceTex = new T.CanvasTexture(faceCv);
    const backCv = mk(480, 520); crumb(backCv.getContext('2d'), 2, false); const backTex = new T.CanvasTexture(backCv);
    const capCv = mk(960, 1040); crumb(capCv.getContext('2d'), 4, true); const capTex = new T.CanvasTexture(capCv);
    function drawFace(kind) {
      const g = faceCtx; crumb(g, 4, false);
      g.fillStyle = 'rgba(242,154,132,.75)';
      for (const x of [72, 176]) { g.beginPath(); g.ellipse(x, 165, 6.5, 4, 0, 0, 7); g.fill(); }
      g.strokeStyle = g.fillStyle = INK_CSS; g.lineCap = 'round';
      if (kind === 'closed' || kind === 'sleepy') {
        g.lineWidth = 3.8;
        for (const x of [96, 152]) { g.beginPath(); g.moveTo(x - 5, 152); g.lineTo(x + 5, 152); g.stroke(); }
      } else {
        const r = kind === 'poked' ? 5.6 : 4.4;
        g.beginPath(); g.arc(96, 152, r, 0, 7); g.fill(); g.beginPath(); g.arc(152, 150, r, 0, 7); g.fill();
      }
      if (kind === 'poked') { g.lineWidth = 3.6; g.beginPath(); g.ellipse(124, 172, 4, 4.5, 0, 0, 7); g.stroke(); }
      else marker(g, mouthPts, 4.2, 0.6);
      faceTex.needsUpdate = true;
    }
    function uvFromSvg(geo) {
      const p = geo.attributes.position, uv = geo.attributes.uv;
      for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) * 100 + 120) / 240, 1 - (234 - p.getY(i) * 100) / 260);
      uv.needsUpdate = true;
    }

    /* ---------- model ---------- */
    const D = 0.36, BT = 0.06, LEG = 0.21;
    const root = new T.Group(), tilt = new T.Group(), pivot = new T.Group(), squash = new T.Group();
    root.add(tilt); tilt.add(pivot); pivot.add(squash); scene.add(root);
    tilt.rotation.x = 0.2;                                  // look down on it a little

    const bodyGeo = new T.ExtrudeGeometry(toShape(OUTER), { depth: D, bevelEnabled: true, bevelThickness: BT, bevelSize: 0.022, bevelSegments: 3, curveSegments: 28 });
    bodyGeo.translate(0, 0, -D / 2); smoothSides(bodyGeo, false); uvFromSvg(bodyGeo);
    const body = new T.Mesh(bodyGeo, [toon(0xffffff, { map: capTex }), toon(CRUST)]);
    squash.add(body, hullOf(bodyGeo, 0.065));

    const off = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 };
    const faceGeo = new T.ShapeGeometry(toShape(INNER), 28); uvFromSvg(faceGeo);
    const front = new T.Mesh(faceGeo, toon(0xffffff, Object.assign({ map: faceTex }, off)));
    front.position.z = D / 2 + BT + 0.01; squash.add(front);
    const back = new T.Mesh(faceGeo, toon(0xffffff, Object.assign({ map: backTex, side: T.BackSide }, off)));
    back.position.z = -(D / 2 + BT + 0.01); squash.add(back);

    function tube(pts, r) {
      const geo = new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p => new T.Vector3(p[0], p[1], p[2]))), 24, r, 10, false);
      const m = new T.Mesh(geo, limbMat);
      for (const p of [pts[0], pts[pts.length - 1]]) { const cap = new T.Mesh(new T.SphereGeometry(r, 12, 8), limbMat); cap.position.set(p[0], p[1], p[2]); m.add(cap); }
      return m;
    }
    function ball(r, color) {
      const m = new T.Mesh(new T.SphereGeometry(r, 20, 14), toon(color));
      m.add(hullOf(new T.SphereGeometry(r, 20, 14), 0.03)); return m;
    }
    const arms = [-1, 1].map(sx => {
      const a = new T.Group(); a.position.set(sx * 0.79, 0.64, 0.02);
      a.add(tube([[0, 0, 0], [sx * 0.1, 0, 0.01], [sx * 0.155, -0.05, 0.03], [sx * 0.16, -0.13, 0.04]], 0.032));
      const hand = ball(0.075, GEL); hand.position.set(sx * 0.16, -0.2, 0.05); a.add(hand);
      squash.add(a); return a;
    });
    const legs = [-1, 1].map(sx => {
      const l = new T.Group(); l.position.set(sx * 0.24, 0.02, 0);
      l.add(tube([[0, 0, 0], [0, -LEG * 0.6, 0], [0, -LEG, 0.01], [sx * 0.06, -LEG - 0.005, 0.12]], 0.038));
      pivot.add(l); return l;
    });

    // butter pat on a spring
    const butterPivot = new T.Group(); butterPivot.position.set(0.08, 2.13, 0.02); squash.add(butterPivot);
    const bw = 0.23, bh = 0.085, br = 0.04, bs = new T.Shape();
    bs.moveTo(-bw + br, -bh); bs.lineTo(bw - br, -bh); bs.quadraticCurveTo(bw, -bh, bw, -bh + br); bs.lineTo(bw, bh - br);
    bs.quadraticCurveTo(bw, bh, bw - br, bh); bs.lineTo(-bw + br, bh); bs.quadraticCurveTo(-bw, bh, -bw, bh - br);
    bs.lineTo(-bw, -bh + br); bs.quadraticCurveTo(-bw, -bh, -bw + br, -bh);
    const butterGeo = new T.ExtrudeGeometry(bs, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.015, bevelSegments: 3 });
    butterGeo.translate(0, 0, -0.15); smoothSides(butterGeo, false);
    const butter = new T.Mesh(butterGeo, toon(BUTTER)); butter.add(hullOf(butterGeo, 0.03));
    butter.position.y = bh + 0.012; butter.rotation.set(0, 0.35, -0.06);
    butterPivot.add(butter);

    /* ---------- props for the scenes, same toon + marker style (their outlines don't boil) ---------- */
    boils = false;
    const props = new T.Group(); scene.add(props);
    function rrect(w, h, r, x0, y0) {           // rounded rectangle, bottom-left at (x0, y0)
      const s = new T.Shape(), x1 = x0 + w, y1 = y0 + h;
      s.moveTo(x0 + r, y0); s.lineTo(x1 - r, y0); s.quadraticCurveTo(x1, y0, x1, y0 + r); s.lineTo(x1, y1 - r);
      s.quadraticCurveTo(x1, y1, x1 - r, y1); s.lineTo(x0 + r, y1); s.quadraticCurveTo(x0, y1, x0, y1 - r);
      s.lineTo(x0, y0 + r); s.quadraticCurveTo(x0, y0, x0 + r, y0); return s;
    }
    function solid(shape, depth, color, outline, bevel) {
      const geo = new T.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel || 0.04, bevelSize: bevel || 0.04, bevelSegments: 3, curveSegments: 16 });
      geo.translate(0, 0, -depth / 2); smoothSides(geo, false);
      const m = new T.Mesh(geo, toon(color)); if (outline) m.add(hullOf(geo, outline)); return m;
    }
    const box = (w, h, d, color) => new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshBasicMaterial({ color }));

    // toaster: tilt -> aim (pivots on its back-right foot) -> body
    const toaster = new T.Group(), tTilt = new T.Group(), tAim = new T.Group(), tBody = new T.Group();
    toaster.add(tTilt); tTilt.add(tAim); tAim.add(tBody); props.add(toaster);
    tTilt.rotation.x = 0.2; tAim.position.x = 1.45; tBody.position.x = -1.45;
    tBody.add(solid(rrect(2.9, 1.9, 0.4, -1.45, 0), 1.5, 0xC9D3DD, 0.06, 0.07));
    const slotMat = new T.MeshBasicMaterial({ color: 0x2A1E18 });
    for (const z of [-0.36, 0.36]) { const sl = new T.Mesh(new T.BoxGeometry(2.3, 0.05, 0.34), slotMat); sl.position.set(0, 1.955, z); tBody.add(sl); }
    const shine = box(2.1, 0.07, 0.02, 0xFFFFFF); shine.position.set(-0.1, 1.5, 0.83); tBody.add(shine);
    const track = box(0.05, 1.0, 0.08, 0x2A1E18); track.position.set(1.52, 1.0, 0.35); tBody.add(track);
    const lever = solid(rrect(0.34, 0.16, 0.06, -0.17, -0.08), 0.24, 0xE0663F, 0.03, 0.02); lever.position.set(1.62, 1.35, 0.35); tBody.add(lever);
    const knob = new T.Mesh(new T.CylinderGeometry(0.15, 0.15, 0.1, 20), toon(0x3B2416)); knob.rotation.x = Math.PI / 2; knob.position.set(1.0, 0.5, 0.82); tBody.add(knob);
    for (const [x, z] of [[-1.15, 0.5], [1.15, 0.5], [-1.15, -0.5], [1.15, -0.5]]) { const f = new T.Mesh(new T.SphereGeometry(0.11, 10, 8), inkFlat); f.position.set(x, 0.02, z); tBody.add(f); }

    // spatula, side view, held by a robot gripper. Group origin = the grip, so rotating it swings from the wrist.
    const GRIP = [3.39, 1.36], HANDLE_A = Math.atan2(1.2, 2.9);
    const spat = new T.Group(), spatBody = new T.Group(); spat.add(spatBody); props.add(spat);
    spatBody.position.set(-GRIP[0], -GRIP[1], 0);
    function cyl(a, b, r, color, outline) {          // a closed cylinder between two points
      const A = new T.Vector3(...a), B = new T.Vector3(...b), d = B.clone().sub(A);
      const geo = new T.CylinderGeometry(r, r, d.length(), 20, 1);
      const m = new T.Mesh(geo, toon(color)); if (outline) m.add(hullOf(geo, outline));
      m.position.copy(A).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()); return m;
    }
    function rod(pts, r, color, outline) {
      const geo = new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p => new T.Vector3(p[0], p[1], p[2]))), 24, r, 12, false);
      const m = new T.Mesh(geo, toon(color)); if (outline) m.add(hullOf(geo, outline));
      for (const p of [pts[0], pts[pts.length - 1]]) { const c = new T.Mesh(new T.SphereGeometry(r, 14, 10), toon(color)); c.position.set(p[0], p[1], p[2]); if (outline) c.add(hullOf(c.geometry, outline)); m.add(c); }
      return m;
    }
    {
      const bl = rrect(1.7, 1.2, 0.22, -0.85, -0.6);
      for (const x of [-0.55, -0.2, 0.15]) bl.holes.push(rrect(0.26, 0.1, 0.05, x, -0.05));
      const bg = new T.ExtrudeGeometry(bl, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2, curveSegments: 12 });
      bg.rotateX(-Math.PI / 2); bg.translate(0, 0.02, 0); smoothSides(bg, false);   // lies flat, bottom at y = 0
      const bladeM = new T.Mesh(bg, toon(0xE0663F)); bladeM.add(hullOf(bg, 0.035)); spatBody.add(bladeM);
      spatBody.add(rod([[0.8, 0.05, 0], [1.05, 0.22, 0], [1.3, 0.5, 0]], 0.065, 0xB9C2CB, 0.03));
      spatBody.add(rod([[1.3, 0.5, 0], [4.2, 1.7, 0]], 0.13, 0xB8874D, 0.04));
      // the hand: a Franka-style parallel gripper clamping the handle, arm links running off screen
      const WHITE = 0xF4F3EF, DARK = 0x34343A, hand = new T.Group();
      hand.position.set(GRIP[0], GRIP[1], 0); hand.rotation.z = HANDLE_A; spatBody.add(hand);
      for (const z of [-0.2, 0.2]) {                                                           // two fingers either side of the handle
        const f = solid(rrect(0.26, 0.52, 0.05, -0.13, -0.14), 0.08, DARK, 0.03, 0.015); f.position.z = z; hand.add(f);
        const pad = box(0.2, 0.16, 0.02, 0x15151A); pad.position.set(0, -0.06, z + (z > 0 ? 0.05 : -0.05)); hand.add(pad);
      }
      // the housing's long side runs along the opening direction (toward/away from us), so from the side we see its narrow end
      const housing = solid(rrect(0.68, 0.44, 0.16, -0.34, 0.38), 1.3, WHITE, 0.045, 0.05); hand.add(housing);
      const plate = box(0.62, 0.06, 1.22, DARK); plate.position.set(0, 0.39, 0); hand.add(plate);
      const seam = box(0.5, 0.025, 0.02, 0xC9C7C0); seam.position.set(0, 0.62, 0.7); hand.add(seam);
      hand.add(cyl([0, 0.8, 0], [0, 0.95, 0], 0.22, DARK, 0.03));                              // flange
      hand.add(cyl([0, 0.93, 0], [0, 1.58, 0], 0.29, WHITE, 0.035));                           // link 7
      hand.add(cyl([0, 1.18, 0], [0, 1.27, 0], 0.3, DARK));
      hand.add(cyl([0, 1.86, -0.42], [0, 1.86, 0.42], 0.43, WHITE, 0.04));                     // joint 6, axis toward us
      hand.add(cyl([0, 1.86, 0.42], [0, 1.86, 0.47], 0.31, DARK));
      // link 6, joint 5 and link 5 in one straight line up to the elbow (joint 5 spins about the link, so it doesn't kink it)
      hand.add(cyl([0.12, 1.95, 0], [0.827, 2.585, 0], 0.32, WHITE, 0.04));                       // link 6
      hand.add(cyl([0.79, 2.551, 0], [1.125, 2.852, 0], 0.39, WHITE, 0.04));                     // joint 5
      hand.add(cyl([0.924, 2.672, 0], [0.983, 2.725, 0], 0.4, DARK));
      hand.add(cyl([1.087, 2.819, 0], [1.868, 3.52, 0], 0.32, WHITE, 0.04));                      // link 5
      hand.add(cyl([1.98, 3.62, -0.46], [1.98, 3.62, 0.46], 0.5, WHITE, 0.04));                // joint 4, the elbow
      hand.add(cyl([1.98, 3.62, 0.46], [1.98, 3.62, 0.51], 0.36, DARK));
      hand.add(cyl([2.12, 3.69, 0], [5.8, 5.5, 0], 0.37, WHITE, 0.04));                        // link 4, elbow bent back the other way, off screen
      hand.add(cyl([2.7, 3.97, 0], [2.84, 4.04, 0], 0.38, DARK));
    }

    // puffs (smoke, dust), crumbs, dizzy stars, z's
    const puffs = [...Array(7)].map(() => { const g = new T.SphereGeometry(0.45, 16, 12), m = new T.Mesh(g, toon(0xFFFBF2)); m.add(hullOf(g, 0.035)); props.add(m); return m; });
    const crumbs = [...Array(6)].map((_, i) => { const m = new T.Mesh(new T.SphereGeometry(0.07 + 0.02 * (i % 3), 8, 6), toon(CRUST)); props.add(m); return m; });
    const star = new T.Shape();
    for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.1 : 0.24; (i ? star.lineTo : star.moveTo).call(star, Math.cos(a) * r, Math.sin(a) * r); }
    const starG = new T.Group(); starG.position.set(0, 2.45, 0); squash.add(starG);
    const stars = [0, 1, 2].map(() => { const m = solid(star, 0.06, 0xFFD23F, 0.025, 0.015); starG.add(m); return m; });
    const zCv = mk(128, 128), zx = zCv.getContext('2d');
    zx.fillStyle = INK_CSS; zx.font = '700 104px Gaegu, "Comic Sans MS", cursive'; zx.textAlign = 'center'; zx.textBaseline = 'middle'; zx.fillText('z', 64, 70);
    const zMat = new T.MeshBasicMaterial({ map: new T.CanvasTexture(zCv), transparent: true, depthWrite: false });
    const zzz = [0, 1, 2].map(() => { const m = new T.Mesh(new T.PlaneGeometry(1.5, 1.5), zMat); props.add(m); return m; });

    // butter that leaves the head, and the smear it becomes on the back
    const flyButter = new T.Group(); props.add(flyButter);
    const fb = new T.Mesh(butterGeo, toon(BUTTER)); fb.add(hullOf(butterGeo, 0.03)); flyButter.add(fb);
    const blob = new T.Shape();
    for (let i = 0; i <= 24; i++) {
      const a = i / 24 * Math.PI * 2, r = 1 + 0.1 * Math.sin(3 * a + 0.4) + 0.06 * Math.sin(5 * a + 1.3);
      (i ? blob.lineTo : blob.moveTo).call(blob, Math.cos(a) * 0.62 * r, Math.sin(a) * 0.8 * r);
    }
    const smearG = new T.Group(); smearG.position.set(0, 1.08, -(D / 2 + BT + 0.012)); smearG.rotation.y = Math.PI; squash.add(smearG);
    const smearInk = new T.Mesh(new T.ShapeGeometry(blob, 24), new T.MeshBasicMaterial({ color: INK })); smearInk.scale.setScalar(1.07);
    const smear = new T.Mesh(new T.ShapeGeometry(blob, 24), toon(BUTTER, off)); smear.position.z = 0.006;
    const smearShine = new T.Mesh(new T.ShapeGeometry(rrect(0.34, 0.08, 0.04, -0.3, 0.3), 4), new T.MeshBasicMaterial({ color: 0xFFFFFF })); smearShine.position.z = 0.012;
    smearG.add(smearInk, smear, smearShine);

    const shadow = new T.Mesh(new T.CircleGeometry(0.85, 40), new T.MeshBasicMaterial({ color: INK, transparent: true, opacity: 0.12, depthWrite: false }));
    shadow.position.z = -400; scene.add(shadow);

    /* ---------- little animation helpers ---------- */
    const clamp01 = x => Math.max(0, Math.min(1, x));
    const ease = u => u * u * (3 - 2 * u);
    const seg = (p, a, b) => clamp01((p - a) / (b - a));
    const smooth = (a, b, x) => ease(seg(x, a, b));
    const bell = (p, a, b) => { const u = seg(p, a, b); return Math.sin(u * Math.PI); };
    function K(p, keys) {                         // eased keyframes: [[p, value], ...]
      if (p <= keys[0][0]) return keys[0][1];
      for (let i = 1; i < keys.length; i++) if (p <= keys[i][0]) {
        const [a, va] = keys[i - 1], [b, vb] = keys[i]; return va + (vb - va) * ease((p - a) / (b - a));
      }
      return keys[keys.length - 1][1];
    }
    const lerp = (a, b, u) => a + (b - a) * u;

    /* ---------- state ---------- */
    // shared state; each mascot on the page (one per spot) also has its own: see newBuddy()
    const S = { sc: scrollY, scV: 0, vs: window.scrollY, vV: 0, face: '', forceSleepy: false, enabled: true, R: null };
    const newBuddy = () => ({ gait: 0, poke: 0, sqV: 0, sqA: 0, blinkAt: 1 + Math.random() * 3, blinkUntil: 0, melt: 0, yaw: 0 });
    let W = 1, H = 1, px = 1, sz = 1;                  // screen width and height
    const LH = LEG + 0.02, MID = 1.1;               // pivot height above the feet, body centre above the pivot (model units)
    // On phones the address bar slides away and back as you scroll, changing innerHeight by a bar's height, many times
    // a second. Rebuilding for that would move the spots and the pins (and the scroll) under your thumb, so a change
    // of height alone, by less than a bar or two, is ignored: only a new width or a real change of height counts.
    function resize() {
      const w = document.documentElement.clientWidth, h = innerHeight;
      if (built && w === W && Math.abs(h - H) < 160) return;
      W = w; H = h;
      S.R = null; fitCanvas({ x: 0, y: scrollY, w: W, h: H }); aimCamera();
      sz = typeof o.size === 'function' ? o.size(W) : (W < 600 ? o.size * 0.75 : o.size);
      px = sz / MODEL_H; root.scale.setScalar(px);
      build();
    }
    function setFace(k) { if (k !== S.face) { S.face = k; drawFace(k); } }
    // Make the canvas cover the page rect R (page px): resize and move it only if R does not fit in it, or it is more
    // than twice the size R needs.
    function fitCanvas(R) {
      const pad = 0.15 * sz;
      const x = Math.max(0, Math.floor(R.x - pad)), y = Math.max(0, Math.floor(R.y - pad));
      const r = Math.min(W, Math.ceil(R.x + R.w + pad)), b = Math.ceil(R.y + R.h + pad);
      const C = S.R;
      if (C && x >= C.x && y >= C.y && r <= C.r && b <= C.b && C.w * C.h <= 2 * (r - x) * (b - y)) return;
      S.R = { x, y, r, b, w: Math.max(1, r - x), h: Math.max(1, b - y) };
      renderer.setSize(S.R.w, S.R.h, false);
      canvas.style.width = S.R.w + 'px'; canvas.style.height = S.R.h + 'px';
      canvas.style.transform = `translate3d(${S.R.x}px, ${S.R.y}px, 0)`;
    }
    // Everything is worked out in screen px (scene y = -screen y); the camera looks at the screen rect the canvas sits
    // on now, so what is glued to the page stays put on the canvas while the page scrolls.
    function aimCamera() {
      const C = S.R;
      camera.left = C.x; camera.right = C.r; camera.top = scrollY - C.y; camera.bottom = camera.top - C.h;
      camera.updateProjectionMatrix();
    }
    const unionR = (a, b) => { const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y); return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }; };
    const idleBox = p => ({ x: p.x - 0.95 * sz, y: p.y - 1.75 * sz, w: 1.9 * sz, h: 2.15 * sz });   // a ToaSt standing at p, pointing or waving
    // feet position that puts the body's centre at (cx, cy) when rolled by r (for spins and flips)
    const feetFor = (cx, cy, r) => ({ x: cx + MID * Math.sin(r) * px, y: cy + (LH + MID * Math.cos(r)) * px });
    const base = (x, y) => ({ x, y, w: 0, dist: 0, yawT: 0, roll: 0, pitch: 0, tilt: 0, sx: 1, sy: 1, lift: 0, hidden: false,
      arms: null, armsW: 0, legs: null, legsW: 0, face: null, butter: 'head', butterIn: 1, smear: 0, dizzy: 0, floorY: y, at: null, dwell: 0, butterWob: 0 });

    /* ---------- acts: short clips that play once, in real time, at a fixed place on the page ----------
       A station with data-toast-act="..." plays its act when you scroll to it (the first time per page load), then
       rests in the act's end pose. Each act is a function of its own progress p (0..1) and a geometry g in page px,
       taken from the station's element; start(g) is where ToaSt walks to before it, end(g) where it rests after.
       fits(r) says whether the act has room beside the element (r: its rect, page px); if not, the station is a
       plain one. */
    const ACTS = {
      // walks off the edge of a figure, falls flat on its face; the butter lands on its back and spreads
      fall: {
        dur: 3.8,
        fits: r => W - r.right >= sz * 1.4,
        // lands below the figure, or for a figure taller than the screen, two thirds of a screen down the margin
        geom(r) { const b = r.top + r.height; return { l: r.left, r: r.right, t: r.top, b, floor: Math.min(b + 0.95 * sz, r.top + 0.62 * H), land: r.right + 0.8 * sz }; },
        trigger: g => g.t - 0.2 * H,               // starts with the top corner near the top of the screen
        // lying flat on its face, the slice reaches well below where it lands; the puffs spread either side
        bounds: g => ({ x: g.r - 1.2 * sz, y: g.t - 2.6 * sz, w: g.land - g.r + 2.4 * sz, h: g.floor - g.t + 4.0 * sz }),
        start: g => ({ x: g.r - 0.75 * sz, y: g.t }),
        end: g => ({ x: g.land, y: g.floor }),
        pose(p, g, P, A, t) {
          P.floorY = g.t;
          if (p < 0.18) { const u = seg(p, 0, 0.18); Object.assign(P, { x: lerp(g.r - 0.75 * sz, g.r - 0.15 * sz, u), y: g.t, dist: 0.6 * sz * u, w: smooth(0, 0.15, u) * (1 - smooth(0.8, 1, u)), yawT: 1 }); return; }
          P.dist = 0.6 * sz;
          if (p < 0.34) {                            // teetering on the edge, arms windmilling
            const a = seg(p, 0.18, 0.34);
            Object.assign(P, { x: g.r - 0.15 * sz, y: g.t, roll: -Math.sin(p * 70) * 0.3 * a - 0.12 * a, face: 'poked' });
            P.arms = [-1.5 + Math.sin(p * 120) * 1.4, 1.5 + Math.sin(p * 120 + 2) * 1.4]; P.armsW = smooth(0.18, 0.22, p); return;
          }
          const u = seg(p, 0.34, 0.6), down = u * u, flat = smooth(0.38, 0.6, p);
          const rise = K(p, [[0.88, 0], [1, 1]]);
          const pitch = Math.PI / 2 * (p < 0.88 ? flat : 1 - rise);
          Object.assign(P, { x: lerp(g.r - 0.15 * sz, g.land, ease(u)), y: lerp(g.t, g.floor, down), pitch, tilt: 0.75 * (p < 0.88 ? flat : 1 - rise), floorY: g.floor });
          P.roll = -0.2 * (1 - u) * (1 - rise);
          P.face = p < 0.88 ? 'poked' : (p < 0.95 ? 'closed' : null);
          if (p < 0.6) { P.arms = [-2.4 + Math.sin(p * 90) * 0.8, 2.4 + Math.sin(p * 90 + 1) * 0.8]; P.armsW = 1; P.legs = [-0.5, -0.5]; P.legsW = 1; }
          else if (p < 0.88) { P.arms = [-1.4, 1.4]; P.armsW = 1; P.sy = K(p, [[0.6, 0.75], [0.63, 1.08], [0.66, 1]]); }
          else { P.dizzy = bell(p, 0.9, 1) * 0.8; P.sy = K(p, [[0.95, 1], [0.97, 1.12], [1, 1]]); }
          if (p > 0.6 && p < 0.72) { const d = bell(p, 0.6, 0.72); A.puffs.push({ x: g.land - 0.6 * sz, y: g.floor - 0.1 * sz, s: 0.8 * d }, { x: g.land + 0.6 * sz, y: g.floor - 0.1 * sz, s: 0.7 * d }); }
          // butter: pops off at the start of the fall, flies up, lands on the back, then spreads
          if (p >= 0.36 && p < 0.86) {
            const v = seg(p, 0.36, 0.74), sx = g.r - 0.05 * sz, sy0 = g.t - 0.95 * sz;
            P.butter = 'fly';
            P.fly = { x: lerp(sx, g.land, ease(v)), y: lerp(sy0, g.floor - 0.4 * sz, v * v) - Math.sin(v * Math.PI) * 1.4 * sz, rot: v * Math.PI * 2.5, s: 1 - smooth(0.76, 0.86, p), toSmear: smooth(0.62, 0.74, p), flat: K(p, [[0.74, 1], [0.76, 0.55], [0.86, 0.3]]) };
          } else if (p >= 0.86) P.butter = p < 0.93 ? 'gone' : 'head';
          // as it gets up, the smear fades and the pat hops back onto its head (it always wears it, everywhere else)
          P.smear = smooth(0.74, 0.88, p) * (1 - smooth(0.9, 0.96, p));
          if (p >= 0.93) P.butterIn = K(p, [[0.93, 0], [0.965, 1.25], [0.99, 1]]);
        },
      },

      // shot out of a toaster in the left margin that aims and recoils like a cannon, over the content to the right margin
      cannon: {
        dur: 4.4,
        fits: r => r.left >= sz * 1.85 && W - r.right >= sz * 0.95,
        geom(r) {
          const Fy = r.top + Math.min(r.height * 0.8, r.height - 6), xS = r.left - 0.5 * sz;
          return { Fy, xS, xT: xS - 2.7 * px, xR: r.right + 0.5 * sz };
        },
        start: g => ({ x: g.xS, y: g.Fy }),
        end: g => ({ x: g.xR, y: g.Fy }),
        trigger: g => g.Fy - 0.38 * H,             // launch point 38% down the screen: room for the arc above it
        bounds: g => ({ x: 0, y: g.Fy - 0.62 * H, w: W, h: 0.62 * H + 0.5 * sz }),   // the flight crosses the page
        toasterAt(p, g) {
          const x = g.xT + K(p, [[0, -0.45 * W], [0.07, 0], [0.42, 0], [0.445, -0.45 * sz], [0.62, -0.2 * sz], [0.75, 0], [0.92, 0], [1, -0.45 * W]]);
          const aimT = seg(p, 0.24, 0.42);
          const aim = K(p, [[0.24, 0], [0.42, -0.55], [0.445, -0.78], [0.56, -0.08], [0.62, 0]]) + 0.06 * Math.sin(aimT * 40) * bell(p, 0.25, 0.42);
          const hop = -0.07 * sz * Math.abs(Math.sin(aimT * Math.PI * 4)) * bell(p, 0.25, 0.42) - 0.1 * sz * bell(p, 0, 0.07) * Math.abs(Math.sin(p * 90));
          return { x, y: g.Fy + hop, aim, sy: K(p, [[0.3, 1], [0.42, 0.82], [0.44, 1.25], [0.5, 0.94], [0.56, 1]]),
            lever: K(p, [[0.2, 0], [0.24, 1], [0.42, 1], [0.44, 0]]), glow: K(p, [[0.24, 0], [0.42, 1], [0.47, 0]]) };
        },
        pose(p, g, P, A, t) {
          const Tt = this.toasterAt(p, g); A.toaster = Tt;
          const slot = (ly, tt) => {                 // a point in the toaster's front slot, page px
            const ax = -1.45, c = Math.cos(tt.aim), s = Math.sin(tt.aim);
            const X = ax * c - ly * s + 1.45, Y = ax * s + ly * c;
            return { x: tt.x + X * px, y: tt.y - Y * px * tt.sy };
          };
          const S0 = this.start(g);
          P.floorY = g.Fy;
          if (p < 0.08) { Object.assign(P, { x: S0.x, y: S0.y }); return; }
          if (p < 0.2) {                             // hop into the slot
            const u = seg(p, 0.08, 0.2), inSlot = slot(0.1, Tt);
            P.x = lerp(S0.x, inSlot.x, ease(u)); P.y = lerp(S0.y, inSlot.y, u) - Math.sin(u * Math.PI) * 1.2 * sz;
            P.z = 0.36 * px * ease(u); P.sy = 1 - 0.18 * bell(u, 0, 0.18) + 0.1 * bell(u, 0.2, 0.6);
            P.arms = [-2.4, 2.4]; P.armsW = bell(u, 0, 1); P.legs = [-0.7, -0.7]; P.legsW = bell(u, 0.1, 1);
            return;
          }
          if (p < 0.42) {                            // inside, waiting to be fired
            const sink = K(p, [[0.2, 0.2], [0.24, 0.05]]), q = slot(sink, Tt);
            P.x = q.x; P.y = q.y; P.z = 0.36 * px; P.roll = Tt.aim; P.face = p > 0.33 ? 'poked' : null;
            P.butterWob = 0.25 * Math.sin(p * 140) * bell(p, 0.26, 0.42); return;
          }
          const M = slot(1.0, this.toasterAt(0.42, g)), L = this.end(g);
          if (p < 0.78) {                            // flight: ballistic arc, one full spin, kept on screen
            const u = seg(p, 0.42, 0.78), apex = Math.max(scrollY + 0.1 * H, Math.min(M.y, L.y - MID * px) - 0.3 * H);
            const cx = lerp(M.x, L.x, u);
            const cy0 = lerp(M.y, L.y - (LH + MID) * px, u), lift = 4 * (Math.min(M.y, L.y) - apex) * u * (1 - u);
            const roll = lerp(-0.55, -Math.PI * 2, ease(u)), f = feetFor(cx, cy0 - lift, roll);
            Object.assign(P, { x: f.x, y: f.y, z: 0.36 * px * (1 - seg(u, 0, 0.15)), roll, face: 'poked', shadowS: 1 - 0.6 * Math.sin(u * Math.PI) });
            P.floorY = lerp(g.Fy, L.y, u);
            P.arms = [-1.6 + Math.sin(p * 90) * 1.2, 1.6 + Math.sin(p * 90 + 1.5) * 1.2]; P.armsW = 1;
            P.legs = [Math.sin(p * 110) * 0.9, -Math.sin(p * 110) * 0.9]; P.legsW = 1; P.butterWob = 0.35 * Math.sin(p * 60);
            A.crumbs = [...Array(6)].map((_, k) => {
              const uk = u - 0.045 * (k + 1); if (uk < 0) return null;
              return { x: lerp(M.x, L.x, uk) - 0.1 * sz * Math.sin(k * 2), y: lerp(M.y, L.y - (LH + MID) * px, uk) - 4 * (Math.min(M.y, L.y) - apex) * uk * (1 - uk) + 0.15 * sz * Math.cos(k * 3), s: 1 - k / 7 };
            });
          } else {                                   // landing, dizzy, shake it off
            Object.assign(P, { x: L.x, y: L.y, floorY: L.y });
            P.sy = K(p, [[0.78, 0.55], [0.8, 1.22], [0.83, 0.9], [0.86, 1.04], [0.89, 1]]);
            P.dizzy = bell(p, 0.8, 0.96); P.face = p < 0.84 ? 'poked' : (p < 0.92 ? 'closed' : null);
            P.roll = 0.12 * Math.sin(p * 120) * bell(p, 0.86, 0.94);
            const d = bell(p, 0.78, 0.9);
            A.puffs.push({ x: L.x - 0.4 * sz, y: L.y - 0.1 * sz, s: 0.9 * d }, { x: L.x + 0.4 * sz, y: L.y - 0.1 * sz, s: 0.8 * d });
          }
          const sm = bell(p, 0.42, 0.62), dir = { x: Math.sin(0.78), y: -Math.cos(0.78) };
          for (let k = 0; k < 4; k++) A.puffs.push({ x: M.x + dir.x * k * 0.32 * sz + (k % 2 ? 0.18 : -0.18) * sz, y: M.y + dir.y * k * 0.32 * sz, s: sm * (1.5 - k * 0.22) * (1 + 0.6 * seg(p, 0.42, 0.62)) });
        },
      },

      // it stands in the right margin; a robot arm sticks out of the wall (the screen's right edge) with a spatula,
      // smacks it on the head and goes back into the wall. The arm is sized so its gripper shows but its far end stays
      // past the edge.
      spatula: {
        dur: 3.4,
        fits: r => W - r.right >= sz * 1.6,
        // out in the margin, well clear of the content (but leaving the arm room to show its gripper)
        geom(r) { return { x: Math.min(r.right + 1.2 * sz + 60, W - 0.7 * sz), Fy: r.top + Math.min(r.height * 0.8, r.height - 6) }; },
        start: g => ({ x: g.x, y: g.Fy }),
        end: g => ({ x: g.x, y: g.Fy }),
        trigger: g => g.Fy - 0.78 * H,             // as soon as it is in the lower part of the screen
        // from ToaSt to the wall, and up as far as the arm reaches before it leaves the screen
        bounds: g => { const top = g.Fy - (LH + 2) * px - 16 * px - 1.5 * sz; return { x: g.x - 1.1 * sz, y: top, w: W - g.x + 1.1 * sz, h: g.Fy - top + 0.5 * sz }; },
        pose(q, g, P, A, t) {
          const p = lerp(0.28, 0.78, q);             // the smack part of the original scene; it is already standing here
          const xm = g.x, HIT = 0.465;
          P.x = xm; P.y = g.Fy; P.floorY = g.Fy;
          // smack: flattened in one frame, then a quick damped bounce back up (no holding it down)
          let sy = 1;
          if (p >= HIT) { const k = p - HIT; sy = 1 - 0.5 * Math.exp(-k * 38) * Math.cos(k * 150); }
          P.sy = sy; P.sx = 1 + (1 - sy) * 0.55;
          if (p >= HIT && p < 0.62) P.face = 'poked';
          P.dizzy = bell(p, 0.48, 0.74);
          const head = Ht => g.Fy - (LH + 2.0 * Ht) * px;     // top of the head at squash Ht
          // the spatula: s = screen px per spatula unit; the grip sits so that at angle 0 the blade lands flat on the head.
          // Big enough that the arm's far end (3.3 units right of the grip) is past the wall, small enough that the
          // gripper itself is in view.
          const lo = (W + 0.5 * sz - xm) / (GRIP[0] + 3.3), hi = (W - 0.3 * sz - xm) / GRIP[0];
          // never smaller than 0.9 px: close to the wall the gripper itself stays past the edge, and only the spatula
          // sticks out of the wall
          const s = Math.max(lo, Math.min(hi, px * 1.3), px * 0.9), gx = xm + GRIP[0] * s, gy = head(1) - GRIP[1] * s;
          let rot;
          if (p < 0.445) rot = K(p, [[0.3, -1.25], [0.4, -0.8], [0.445, -1.1]]);                   // in, wind up, pull back
          else if (p < HIT) { const u = seg(p, 0.445, HIT); rot = lerp(-1.1, 0, u * u * u); }          // whip down, accelerating
          else rot = K(p, [[HIT, 0], [0.49, -0.6], [0.51, -0.48], [0.62, -1.1]]);                     // bounce off, leave
          const ox = K(p, [[0.3, W - gx + 1.6 * s], [0.4, 0.15 * sz], [0.445, 0.3 * sz], [HIT, 0], [0.5, 0.2 * sz], [0.63, W - gx + 2 * s]]);
          const oy = K(p, [[0.3, -1.4 * sz], [0.4, -0.2 * sz], [0.445, -0.35 * sz], [HIT, 0], [0.5, -0.25 * sz], [0.63, -1.4 * sz]]);
          if (p > 0.29 && p < 0.64) A.spat = { x: gx + ox, y: gy + oy, rot, s };
          if (p > HIT && p < 0.67) {                 // butter pops off and drops back on
            const u = seg(p, HIT, 0.66), y0 = head(0.5), y1 = head(1);
            P.butter = 'fly';
            P.fly = { x: xm + 0.1 * sz + 0.2 * sz * Math.sin(u * Math.PI), y: lerp(y0, y1, u) - Math.sin(u * Math.PI) * 1.4 * sz - 0.05 * sz, rot: u * Math.PI * 3, s: 1 };
          }
          if (p > HIT && p < 0.5) {
            const d = bell(p, HIT, 0.5), y = head(sy);
            A.puffs.push({ x: xm - 0.6 * sz, y, s: 0.7 * d }, { x: xm + 0.62 * sz, y: y + 0.05 * sz, s: 0.6 * d }, { x: xm - 0.15 * sz, y: y - 0.35 * sz, s: 0.45 * d });
          }
        },
      },

      // a toaster rolls in beside the element (from off the right of the screen); ToaSt climbs on and squeezes in head
      // first, and the toaster switches itself on. It stays asleep in there (rest), z's rising.
      crawl: {
        dur: 4.4,
        fits: r => W - r.right >= sz * 3.4,
        geom(r) {                                   // just right of its element, standing on its baseline
          const xb = r.right + 0.75 * sz;
          return { xb, tx: xb + 2.6 * px, Fy: r.top + r.height * 0.86 };
        },
        start: g => ({ x: g.xb, y: g.Fy }),
        end: g => ({ x: g.xb, y: g.Fy }),
        // ToaSt, the toaster (rolling in from the right edge) and the z's above it; it stays below the content above
        bounds: g => { const top = g.Fy - 1.97 * px - 1.7 * sz; return { x: g.xb - 0.9 * sz, y: top, w: W - g.xb + 0.9 * sz, h: g.Fy - top + 0.45 * sz }; },
        pose(q, g, P, A, t) {
          // the original scene without its walk up to the toaster: the toaster rolls in, then the climb
          const p = q < 0.12 ? lerp(0, 0.1, q / 0.12) : lerp(0.27, 1, (q - 0.12) / 0.88);
          const tx = g.tx + K(p, [[0, 0.5 * W], [0.08, 0]]), top = g.Fy - 1.97 * px;
          const wig = 0.05 * Math.sin(p * 90) * bell(p, 0.6, 0.9);
          // the toaster gulps as it swallows the last of ToaSt, then the lever goes down and the slot glows
          const gulp = K(p, [[0.88, 1], [0.905, 0.88], [0.93, 1.06], [0.955, 1]]);
          A.toaster = { x: tx, y: g.Fy, aim: wig, sy: gulp, lever: K(p, [[0.92, 0], [0.95, 1]]), glow: K(p, [[0.94, 0], [0.99, 0.85]]) };
          P.floorY = g.Fy;
          const xb = tx - 2.6 * px;
          if (p < 0.3) { Object.assign(P, { x: g.xb, y: g.Fy }); return; }
          if (p < 0.46) {                            // scramble up onto the top
            const u = seg(p, 0.3, 0.46);
            Object.assign(P, { x: lerp(xb, tx - 0.55 * px, ease(u)), y: lerp(g.Fy, top, ease(u)) - Math.sin(u * Math.PI) * 0.35 * sz, roll: 0.2 * bell(u, 0, 1) });
            P.arms = [-2.6, 2.6]; P.armsW = bell(u, 0, 0.9); P.legs = [Math.sin(p * 160) * 0.9, -Math.sin(p * 160) * 0.9]; P.legsW = bell(u, 0, 1);
            P.floorY = lerp(g.Fy, top, ease(u)); return;
          }
          if (p < 0.53) { Object.assign(P, { x: tx - 0.55 * px, y: top, pitch: 0.35 * bell(p, 0.46, 0.53), floorY: top }); return; }
          // flip head-first over the slot, then squeeze in, legs kicking. It is taller than the toaster, so it squashes
          // as it goes, all the way in before it is hidden (no half of it vanishing at once); a puff covers the gulp.
          const flip = smooth(0.53, 0.6, p), sink = smooth(0.6, 0.9, p);
          const roll = Math.PI * flip, cx = lerp(tx - 0.55 * px, tx, flip);
          const cy = lerp(top - (LH + MID) * px, top - (MID + 0.15) * px, flip) + sink * 2.1 * px;
          const f = feetFor(cx, cy, roll);
          Object.assign(P, { x: f.x, y: f.y, roll, z: 0.36 * px * flip, sy: 1 - 0.35 * sink, sx: 1 - 0.12 * sink, floorY: top, hidden: p > 0.9 });
          P.legs = [Math.sin(p * 150) * 0.8, -Math.sin(p * 150) * 0.8]; P.legsW = bell(p, 0.6, 0.9);
          P.arms = [-2.8, 2.8]; P.armsW = smooth(0.55, 0.6, p);
          const pf = bell(p, 0.88, 0.95);
          if (pf > 0.01) A.puffs.push({ x: tx - 0.35 * sz, y: top - 0.05 * sz, s: 0.45 * pf }, { x: tx + 0.4 * sz, y: top - 0.1 * sz, s: 0.4 * pf }, { x: tx, y: top - 0.25 * sz, s: 0.35 * pf });
          // z's: one loop on the clock, the same during the act and after it, so nothing jumps when it falls asleep;
          // each rises and fades out at the top, and the three are a third of a cycle apart
          const zIn = smooth(0.93, 0.99, p);
          A.zzz = [0, 1, 2].map(k => {
            if (zIn <= 0) return null;
            const u = (t * 0.3 + k / 3) % 1;
            return { x: tx + (0.3 + 0.25 * k) * px + 0.2 * sz * Math.sin(u * 5 + k), y: top - (0.25 + u * 0.95) * sz, s: Math.sin(u * Math.PI) * zIn };
          });
        },
        rest(g, P, A, t) { this.pose(1, g, P, A, t); },
      },
    };
    // data-toast-flip plays an act mirrored left to right: it is worked out on the mirrored page, then reflected back
    const flipR = r => ({ left: W - r.right, right: W - r.left, top: r.top, width: r.width, height: r.height });
    const flipPt = q => ({ x: W - q.x, y: q.y });
    const flipBox = q => ({ x: W - q.x - q.w, y: q.y, w: q.w, h: q.h });
    const actRect = b => (b.flip ? flipR(pageRect(b.el)) : pageRect(b.el));
    const actOf = (el, r) => {                         // the act a station plays, if it has room for it here
      if (reduced) return null;
      const a = ACTS[el.getAttribute('data-toast-act')];
      return a && a.fits(el.hasAttribute('data-toast-flip') ? flipR(r) : r) ? a : null;
    };
    function flipAll(P, A) {                           // reflect a pose and its props (screen px) left to right
      P.flip = true; P.x = W - P.x; if (P.fly) { P.fly.x = W - P.fly.x; P.fly.rot = -P.fly.rot; }
      if (A.toaster) A.toaster.x = W - A.toaster.x;
      if (A.spat) { A.spat.x = W - A.spat.x; A.spat.rot = -A.spat.rot; }
      for (const L of [A.puffs, A.crumbs, A.zzz]) for (const q of L) if (q) q.x = W - q.x;
    }
    // page px -> screen px for a pose and its props (acts are glued to the page)
    function toScreenAll(P, A) {
      const dy = scrollY;
      P.y -= dy; P.floorY -= dy; if (P.fly) P.fly.y -= dy;
      if (A.toaster) A.toaster = Object.assign({}, A.toaster, { y: A.toaster.y - dy });
      if (A.spat) A.spat = Object.assign({}, A.spat, { y: A.spat.y - dy });
      for (const L of [A.puffs, A.crumbs, A.zzz]) for (const q of L) if (q) q.y -= dy;
    }

    /* ---------- spots: one ToaSt per station ([data-toast]), standing there until you scroll to it ----------
       Each spot has its own ToaSt, glued to the page. Spots are far enough apart that a landscape screen shows one at
       a time; a tall screen may show more, and that's fine. When you scroll to a spot (its element's middle reaches
       the middle of the screen, and the scroll has settled), its act plays once per page load, in real time; before
       that it stands at the act's start, after it rests in the act's end pose. A spot without an act just stands
       there (sits, if it's on top of its element), and points at its element for a moment when you reach it. */
    let TL = { beats: [] };
    // where ToaSt stands at a station: r in page px (or screen px: the result is in the same space)
    function spotOf(r, side, at) {
      if (side === 'right') return { x: r.right + sz * 0.5, y: r.top + Math.min(r.height * 0.8, r.height - 6) };
      if (side === 'top') {                         // at: 0 = left corner .. 1 = right corner, keeping the body on the element
        const f = at == null || isNaN(at) ? 0.72 : at;
        return { x: r.left + sz * 0.6 + Math.max(0, r.width - sz * 1.2) * f, y: r.top + sz * 0.07 };
      }
      return { x: r.left - sz * 0.5, y: r.top + Math.min(r.height * 0.8, r.height - 6) };
    }
    function pageRect(el) {
      if (o.rectOf) return o.rectOf(el);
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top + scrollY, width: r.width, height: r.height };
    }
    const mem = new WeakMap();                        // per element, across rebuilds: { I, played, t0 (playing), reached }
    function build(keepPlace) {                       // keepPlace false: the page has been moved; take the scroll as it is
      const keep = built && keepPlace !== false ? pinWhere() : null;
      const maxS = Math.max(0, (o.page ? o.page.offsetHeight : document.documentElement.scrollHeight) - H), first = o.start ? o.start() : 0;
      const beats = [];
      for (const el of document.querySelectorAll(o.selector)) {
        const r = pageRect(el), side = el.getAttribute('data-toast') || 'left', act = actOf(el, r), flip = !!act && el.hasAttribute('data-toast-flip');
        if (!mem.has(el)) mem.set(el, { I: newBuddy(), played: false, t0: null, reached: null, entered: false, entering: null, exited: false, exiting: null });
        const b = { kind: 'station', el, side, act, flip, r, m: mem.get(el), point: el.hasAttribute('data-toast-point') && !act, sleep: el.hasAttribute('data-toast-sleep') && !act,
          enter: el.hasAttribute('data-toast-enter') && !reduced, exit: el.hasAttribute('data-toast-exit') && !reduced };
        if (act) { b.g = act.geom(flip ? flipR(r) : r); b.a = act.start(b.g); b.z = act.end(b.g); if (flip) { b.a = flipPt(b.a); b.z = flipPt(b.z); } }
        else b.a = b.z = spotOf(r, side, parseFloat(el.getAttribute('data-toast-x')));
        b.x = b.z.x; b.y = b.z.y;
        // reached when its element's middle comes to the middle of the screen, or when its act says
        b.s0 = Math.min(maxS, Math.max(0, first, act && act.trigger ? act.trigger(b.g) : r.top + r.height / 2 - H * 0.5));
        b.s1 = b.s0 + 1;
        beats.push(b);
      }
      beats.sort((a, b) => a.s0 - b.s0);
      beats.forEach((b, i) => { b.index = i; });
      TL = { beats };
      // each act holds the page still where it starts, for o.pin screen heights of scroll per second of act
      PINS = [];
      if (o.page && o.pin > 0 && S.enabled) {
        let extra = 0;
        // (an act within half a screen of the page's end plays in time instead: nobody keeps scrolling there)
        for (const b of beats) if (b.act && b.s0 < maxS - 0.5 * H) {
          const q = { b, at: b.s0, len: Math.round(b.act.dur * o.pin * H) };
          q.v0 = q.at + extra; extra += q.len; b.sa = q.v0; b.sb = q.v0 + q.len; PINS.push(q);
        }
      }
      layoutPins(keep);
      if (built && keepPlace === false) { S.sc = scrollY; S.scV = 0; S.vs = window.scrollY; S.vV = 0; }
      built = true;
    }

    /* ---------- pins: while an act plays, the page holds still and scrolling plays the act ----------
       The page's content (o.page) is taken out of the flow; a spacer after it is as tall as the content plus every
       pin's stretch of scroll. Between pins the content sits further down by the pins already scrolled through
       (position absolute), so it scrolls as usual; in a pin it is fixed to the screen where the pin started, and the
       scroll only moves the act along. Scrolling back up plays it backwards. */
    let PINS = [], spacer = null, placed = { mode: '', top: NaN }, built = false;
    const lToV = l => PINS.reduce((v, q) => v + (q.at < l ? q.len : 0), l);       // layout px -> scroll px
    function place() {
      const v = window.scrollY; let off = 0, pin = null;
      for (const q of PINS) { if (v <= q.v0) break; if (v < q.v0 + q.len) { pin = q; off += v - q.v0; break; } off += q.len; }
      scrollY = v - off;
      if (!PINS.length) return;
      const mode = pin ? 'fixed' : 'absolute', top = pin ? -pin.at : off;
      if (mode !== placed.mode || top !== placed.top) { o.page.style.position = mode; o.page.style.top = top + 'px'; placed = { mode, top }; }
    }
    // where the scroll is, in terms a rebuild keeps (part way through a pin, or a layout position)
    function pinWhere() {
      const v = window.scrollY;
      for (const q of PINS) if (v > q.v0 && v < q.v0 + q.len) return { el: q.b.el, f: (v - q.v0) / q.len, l: scrollY };
      return { l: scrollY };
    }
    function layoutPins(keep) {
      const PG = o.page; if (!PG) return;
      const total = PINS.reduce((s, q) => s + q.len, 0);
      if (total) {                                   // the spacer first, so the page never gets shorter in between
        if (!spacer) { spacer = document.createElement('div'); spacer.setAttribute('aria-hidden', 'true'); PG.after(spacer); }
        spacer.style.height = (PG.offsetHeight + total) + 'px';
        PG.style.left = '0'; PG.style.right = '0';
        document.documentElement.style.overflowAnchor = 'none';    // the browser must not "correct" the scroll for us
      } else if (placed.mode) {                      // back in the flow
        PG.style.position = 'relative'; PG.style.top = PG.style.left = PG.style.right = '';
        if (spacer) spacer.style.height = '0px';
        document.documentElement.style.overflowAnchor = '';
      }
      if (!total) placed = { mode: '', top: NaN };
      if (keep) {                                    // stay where you were
        const q = keep.el && PINS.find(q => q.b.el === keep.el);
        const v = q ? q.v0 + keep.f * q.len : lToV(keep.l);
        if (Math.abs(v - window.scrollY) > 1) window.scrollTo({ top: v, behavior: 'instant' });
      }
      place();
    }
    addEventListener('scroll', place, { passive: true });
    // in-page links: the browser would take the page's current offset for the target's; go where the target really is
    document.addEventListener('click', e => {
      const a = PINS.length && !e.defaultPrevented && e.target.closest && e.target.closest('a[href^="#"]');
      const el = a && document.getElementById(decodeURIComponent(a.getAttribute('href').slice(1)));
      if (!el) return;
      e.preventDefault();
      const pad = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      window.scrollTo({ top: lToV(el.getBoundingClientRect().top + scrollY - pad), behavior: reduced ? 'instant' : 'smooth' });
      history.pushState(null, '', '#' + el.id);
    });
    // walking in and out: horizontal, side-on (turned a quarter), at a waddling pace; px per second
    const WALK = () => 2.4 * sz, TURN = 0.4;
    const edgeX = x => (x < W / 2 ? -0.8 * sz : W + 0.8 * sz);              // just past the screen edge nearer x
    const standAt = b => (b.act && !b.m.played ? b.a : b.z);                 // where it stands now (page px)
    const scrubbing = b => b.p != null && b.p > 0 && b.p < 1;               // a scrubbed act part way through
    const playing = b => b.m.t0 != null || scrubbing(b);
    // walking in: at a waddling pace, but never more than 2.4 s however far it is (wide screens)
    const enterWalk = b => { const L = Math.abs(standAt(b).x - edgeX(standAt(b).x)); return Math.min(L / WALK(), 2.4); };
    // side-on walking covers ground fast for such short legs: longer steps, and a quick cartoon cadence, so the feet
    // keep up with the ground instead of sliding (the general cadence cap is for the calm waddle)
    const SIDE = { stride: 0.5, cadence: 8 };
    const enterDur = b => enterWalk(b) + TURN;
    const exitDur = b => TURN + Math.abs(edgeX(b.z.x) - b.z.x) / WALK();
    // the pose of a spot's ToaSt, on screen, and its props; null when nobody is there
    function spotPose(b, t) {
      const A = { toaster: null, spat: null, puffs: [], crumbs: [], zzz: [] }, m = b.m;
      let P;
      if (b.enter && !m.entered) {                  // not here yet, or walking in from the edge
        if (m.entering == null) return null;
        const to = standAt(b), x0 = edgeX(to.x), L = Math.abs(to.x - x0), tw = enterWalk(b), k = t - m.entering;
        const dir = Math.sign(to.x - x0);
        if (k < tw) {                                // walks in at a steady pace, easing to a stop over the last quarter
          const u = k / tw, a = 0.75, v = 2 / (1 + a);
          const ue = u <= a ? v * u : v * a + v * (u - a) - v * (u - a) * (u - a) / (2 * (1 - a));
          P = base(lerp(x0, to.x, ue), to.y - scrollY); P.w = 1 - smooth(0.8, 1, u); P.dist = ue * L; P.yaw = dir * Math.PI / 2;
          Object.assign(P, SIDE);
        } else {                                     // turns to face you
          P = base(to.x, to.y - scrollY); P.yaw = dir * Math.PI / 2 * (1 - ease(Math.min(1, (k - tw) / TURN))); P.dist = L;
        }
        P.floorY = P.y; return { P, A };
      }
      if (m.exited) return null;
      if (m.exiting != null) {                       // turns a quarter and walks straight off the nearer edge
        const from = b.z, x1 = edgeX(from.x), L = Math.abs(x1 - from.x), tw = L / WALK(), k = t - m.exiting;
        const dir = Math.sign(x1 - from.x);
        if (k < TURN) { P = base(from.x, from.y - scrollY); P.yaw = dir * Math.PI / 2 * ease(k / TURN); }
        else {
          const u = Math.min(1, (k - TURN) / tw), ue = u < 0.25 ? 2 * u * u : u - 0.125;   // gets going, then a steady walk
          P = base(from.x + dir * L * ue / 0.875, from.y - scrollY); P.w = smooth(0, 0.15, u); P.dist = ue / 0.875 * L; P.yaw = dir * Math.PI / 2;
          Object.assign(P, SIDE);
        }
        P.floorY = P.y;
        return { P, A };
      }
      if (playing(b)) {                              // its act is playing (in time, or following the scroll)
        const g = b.act.geom(actRect(b)); P = base(0, 0);
        b.act.pose(scrubbing(b) ? b.p : Math.min(1, (t - m.t0) / b.act.dur), g, P, A, t); toScreenAll(P, A); if (b.flip) flipAll(P, A);
      } else if (b.act && m.played && b.act.rest) {  // resting in the act's end pose, with its props
        P = base(0, 0); b.act.rest(b.g, P, A, t); toScreenAll(P, A); if (b.flip) flipAll(P, A);
      } else {
        const spot = b.act && !m.played ? b.a : b.z;
        P = base(spot.x, spot.y - scrollY); P.floorY = P.y; P.at = b;
        // sit there (top), or point at the element for a few seconds after you reach it
        P.dwell = b.point && m.reached != null ? Math.min(1, (t - m.reached) / 3.2) : (b.point ? 0 : 0.5);
      }
      return { P, A };
    }

    let rebuildT = 0;
    const ro = new ResizeObserver(() => { clearTimeout(rebuildT); rebuildT = setTimeout(build, 120); });
    ro.observe(document.body); if (o.page) ro.observe(o.page);
    addEventListener('resize', resize); addEventListener('load', build);
    resize();

    /* ---------- put a pose on the rig ---------- */
    const v3 = new T.Vector3();
    function apply(P, A, t, dt, I) {
      root.visible = !P.hidden;
      const w = reduced ? 0 : P.w;
      // One step per stride of distance, but no faster than o.cadence steps per second: when the scroll outruns
      // the legs they skip whole cycles (invisible, the gait repeats) rather than spinning.
      const want = reduced ? 0 : P.dist / ((P.stride || o.stride) * sz) * Math.PI, cyc = 2 * Math.PI;
      let lag = want - I.gait;
      if (Math.abs(lag) > cyc) { const k = Math.trunc(lag / cyc); I.gait += k * cyc; lag -= k * cyc; }
      const most = (P.cadence || o.cadence) * Math.PI * dt;
      I.gait += Math.max(-most, Math.min(most, lag));
      const phase = I.gait, s = Math.sin(phase);
      const g = -0.16 * s * w, fx = s >= 0 ? 0.24 : -0.24;
      pivot.position.set(fx - (fx * Math.cos(g) + LH * Math.sin(g)), -fx * Math.sin(g) + LH * Math.cos(g), 0);
      pivot.rotation.set(0.07 * w + P.pitch, 0.12 * s * w, g + P.roll);
      tilt.rotation.x = 0.2 + P.tilt;

      const at = P.at, sleepy = S.forceSleepy || (at && at.sleep);
      const sit = at && at.side === 'top' ? smooth(0, 0.2, P.dwell) * (1 - smooth(0.85, 1, P.dwell)) : 0;
      const kick = sit * 0.25 * Math.sin(t * 3);
      const mixL = (a, b) => P.legs ? lerp(a, P.legs[b], P.legsW) : a;
      legs[0].rotation.set(mixL(-0.55 * s * w - 1.35 * sit + kick, 0), 0, -0.08 * Math.max(0, s) * w);
      legs[1].rotation.set(mixL(0.55 * s * w - 1.35 * sit - kick, 1), 0, 0.08 * Math.max(0, -s) * w);
      pivot.position.y -= sit * (LEG - 0.02);

      const pAmt = at && at.point && !sleepy ? (smooth(0, 0.18, P.dwell) * (1 - smooth(0.82, 1, P.dwell))) : 0;
      const right = at && at.side !== 'right', pr = right ? pAmt : 0, pl = right ? 0 : pAmt;
      const mixA = (a, k) => P.arms ? lerp(a, P.arms[k], P.armsW) : a;
      arms[0].rotation.set(0.45 * s * w, 0, mixA(-0.25 * w - 0.18 * s * w - 1.25 * pl + 0.35 * sit, 0));
      arms[1].rotation.set(-0.45 * s * w, 0, mixA(0.25 * w - 0.18 * s * w + 1.25 * pr - 0.35 * sit, 1));

      I.sqV += (-90 * I.sqA - 9 * I.sqV) * dt; I.sqA += I.sqV * dt;
      const sy = (1 - 0.035 * Math.cos(2 * phase) * w + (1 - w) * 0.012 * Math.sin(t * 2.2) + I.sqA) * P.sy;
      const sxz = 1 / Math.sqrt(Math.max(0.2, sy / P.sy)) * P.sx;
      squash.scale.set(sxz, sy, 1 / Math.sqrt(Math.max(0.2, sy / P.sy)));

      // butter on the head: lags the gait, wobbles when asked, melts when sleepy
      butterPivot.visible = P.butter === 'head';
      butterPivot.rotation.z = Math.max(-0.6, Math.min(0.6, 0.2 * w * Math.sin(phase - 0.7) + P.butterWob));
      I.melt += ((sleepy ? 1 : 0) - I.melt) * Math.min(1, dt * 3);
      const bi = P.butterIn;
      butterPivot.scale.set((1 + 0.2 * I.melt) * bi, (1 - 0.45 * I.melt) * bi, (1 + 0.15 * I.melt) * bi);

      // face
      if (I.poke > 0) setFace('poked');
      else if (P.face) setFace(P.face);
      else if (sleepy) setFace('sleepy');
      else {
        if (t > I.blinkAt) { I.blinkUntil = t + 0.12; I.blinkAt = t + 2.2 + Math.random() * 3; }
        setFace(t < I.blinkUntil ? 'closed' : 'dot');
      }

      // dizzy stars orbit the head
      starG.visible = P.dizzy > 0.01;
      stars.forEach((m, k) => { const a = t * 5 + k * Math.PI * 2 / 3; m.position.set(Math.cos(a) * 0.62, 0.08 * Math.sin(a * 2), Math.sin(a) * 0.62); m.rotation.z = t * 4; m.scale.setScalar(P.dizzy); });

      if (P.yaw != null) I.yaw = P.yaw;             // walking in or out: told exactly (side-on)
      else I.yaw += (P.yawT * (o.turn / 90) * Math.PI / 2 * w - I.yaw) * Math.min(1, dt * 12);
      root.rotation.y = I.yaw;
      root.position.set(P.x, -P.y, P.z || 0);
      root.scale.set(P.flip ? -px : px, px, px);      // a mirrored act (three.js flips the winding itself)

      // butter smear on the back
      smearG.visible = P.smear > 0.01;
      smearG.scale.set(lerp(0.3, 1, ease(P.smear)), lerp(0.15, 1, P.smear), 1);
      smearG.position.y = 1.08 + 0.45 * (1 - P.smear);

      // flying butter (in screen space), aimed at the smear spot once ToaSt is lying down
      flyButter.visible = P.butter === 'fly' && P.fly.s > 0.01;
      if (flyButter.visible) {
        let fx2 = P.fly.x, fy2 = P.fly.y;
        if (P.fly.toSmear) { root.updateMatrixWorld(true); smearG.getWorldPosition(v3); fx2 = lerp(fx2, v3.x, P.fly.toSmear); fy2 = lerp(fy2, -v3.y, P.fly.toSmear); }
        flyButter.position.set(fx2, -fy2, 60 * px);
        flyButter.rotation.set(0.2 + 0.35 * (P.fly.toSmear || 0), 0.35, P.fly.rot % (Math.PI * 2) * (1 - (P.fly.toSmear || 0)));
        const fl = P.fly.flat || 1;
        flyButter.scale.set((P.flip ? -px : px) * P.fly.s * (2 - fl), px * P.fly.s * fl, px * P.fly.s * (2 - fl));
      }

      // shadow on the floor (not while hiding behind something)
      shadow.visible = !P.hidden && P.clipY == null;
      const air = Math.max(0, (P.floorY - P.y) / sz);
      shadow.position.set(P.x, -(P.floorY - 0.02 * sz), -400);
      shadow.scale.set(px * (P.shadowS || 1) * (1 - Math.min(0.6, air * 0.3)), px * 0.3 * (P.shadowS || 1), 1);
      shadow.material.opacity = 0.12 * (1 - Math.min(0.7, air * 0.4));

      // props
      toaster.visible = !!A.toaster;
      if (A.toaster) {
        const q = A.toaster;
        toaster.position.set(q.x, -q.y, 0); toaster.scale.set((P.flip ? -px : px) / Math.sqrt(q.sy), px * q.sy, px);
        tAim.rotation.z = q.aim; lever.position.y = 1.35 - 0.75 * q.lever;
        slotMat.color.setRGB(lerp(0.165, 1, q.glow), lerp(0.118, 0.48, q.glow), lerp(0.094, 0.24, q.glow));
      }
      spat.visible = !!A.spat;
      if (A.spat) { spat.position.set(A.spat.x, -A.spat.y, 30 * px); spat.rotation.set(0.2, 0, A.spat.rot); const ss = A.spat.s || px * 1.5; spat.scale.set(P.flip ? -ss : ss, ss, ss); }
      puffs.forEach((m, k) => { const q = A.puffs[k]; m.visible = !!q && q.s > 0.01; if (m.visible) { m.position.set(q.x, -q.y, 80 * px); m.scale.setScalar(px * q.s); } });
      crumbs.forEach((m, k) => { const q = A.crumbs[k]; m.visible = !!q && q.s > 0.01; if (m.visible) { m.position.set(q.x, -q.y, 10 * px); m.scale.setScalar(px * q.s); } });
      zzz.forEach((m, k) => { const q = A.zzz[k]; m.visible = !!q && q.s > 0.01; if (m.visible) { m.position.set(q.x, -q.y, 90 * px); m.scale.setScalar(px * q.s * (1 + 0.2 * k)); m.rotation.z = 0.25 * Math.sin(t * 2 + k); } });
    }

    /* ---------- animation loop ---------- */
    let canvasOn = true;
    function showCanvas(on) { if (on !== canvasOn) { canvasOn = on; canvas.style.visibility = on ? '' : 'hidden'; } }
    const clock = new T.Clock();
    let boilT = 0, boilSeed = 0, running = true;
    const shown = [];                                // the ToaSts drawn last frame: { b, P, box } for poking
    function tick() {
      if (!running) return;
      requestAnimationFrame(tick);
      const dt = Math.min(clock.getDelta(), 1 / 20), t = clock.elapsedTime;
      if (dt < 1e-4) return;
      if (!S.enabled) { shown.length = 0; S.hidden = true; showCanvas(false); return; }   // switched off
      place();
      // the scrub (a spring on the scrollbar) only decides when you have settled at a spot
      if (reduced) { S.sc = scrollY; S.scV = 0; }
      else { const k = o.ease * o.ease, c = 2 * o.ease; S.scV += (k * (scrollY - S.sc) - c * S.scV) * dt; S.sc += S.scV * dt; }
      if (Math.abs(scrollY - S.sc) < 0.5 && Math.abs(S.scV) < 2) { S.sc = scrollY; S.scV = 0; }
      const settled = Math.abs(S.sc - scrollY) < H * 0.3;
      // and a spring on the real scroll moves the pinned acts along, smoothly however the scroll comes in
      const v = window.scrollY;
      if (reduced) { S.vs = v; S.vV = 0; }
      else { const k = o.ease * o.ease, c = 2 * o.ease; S.vV += (k * (v - S.vs) - c * S.vV) * dt; S.vs += S.vV * dt; }
      if (Math.abs(v - S.vs) < 0.5 && Math.abs(S.vV) < 2) { S.vs = v; S.vV = 0; }

      // spots: reach, walk in, play, finish, walk out
      const exiting = TL.beats.some(b => b.m.exiting != null);
      for (const b of TL.beats) {
        const m = b.m, near = scrollY >= b.s0 - 2 && scrollY <= b.s0 + H * 0.6;
        if (settled && near && m.reached == null) m.reached = t;
        // walks in as you come up to it (a quarter screen early, so it has arrived by the time you stop), after any
        // walk-out under way has finished
        if (b.enter && !m.entered && m.entering == null && !exiting && scrollY >= b.s0 - H * 0.25 && scrollY <= b.s0 + H * 0.6) m.entering = t;
        if (m.entering != null && t - m.entering >= enterDur(b)) { m.entering = null; m.entered = true; }
        const here = !b.enter || m.entered;
        if (b.sa != null) {                          // pinned: how far the (smoothed) scroll is through its pin
          b.p = Math.max(0, Math.min(1, (S.vs - b.sa) / (b.sb - b.sa))); m.played = b.p >= 1; m.t0 = null;
        }
        if (here && b.act && b.sa == null && !m.played && m.t0 == null && settled && near && !(b.index === 0 && o.override)) m.t0 = t;
        // walks out once you have scrolled on past it (and its act is done)
        if (b.exit && here && !m.exited && m.exiting == null && m.t0 == null && (!b.act || m.played) && scrollY > b.s0 + H * 0.3) m.exiting = t;
        if (m.exiting != null && t - m.exiting >= exitDur(b)) { m.exiting = null; m.exited = true; }
        if (m.t0 != null) {
          if (Math.abs(scrollY - b.s0) > H * 0.9) { m.t0 = null; m.reached = null; }     // scrolled away: next time
          else if (t - m.t0 >= b.act.dur) {
            m.t0 = null; m.played = true;
          }
        }
        if (Math.abs(scrollY - b.s0) > H * 1.5) m.reached = null;                      // pointing again next visit
      }

      // which ToaSts to draw: those whose spot (or act) is near the screen
      const list = [];
      TL.beats.forEach(b => {
        const top = Math.min(b.a.y, b.z.y) - scrollY, bottom = Math.max(b.a.y, b.z.y) - scrollY;
        if (!playing(b) && (bottom < -sz * 1.5 || top > H + sz * 2.5)) return;
        const SP = spotPose(b, t); if (!SP) return;
        let { P, A } = SP, O = null;
        if (b.index === 0 && o.override) {          // the first spot can be taken over (the entrance)
          O = o.override({ sc: S.sc, t, dt, sz, W, H, base: { x: P.x, y: P.y, w: P.w } });
          if (O && O.hidden) return;
          if (O) { P = overridePose(O, t); A = { toaster: null, spat: null, puffs: [], crumbs: [], zzz: [] }; }
        }
        list.push({ b, P, A, region: regionOf(b, !!O) });
      });
      shown.length = 0;
      if (!list.length) { S.hidden = true; showCanvas(false); return; }
      S.hidden = false; showCanvas(true);   // hide the canvas itself rather than clearing it: a cleared, never-drawn canvas can composite as black
      if (o.boil) { boilT += dt; if (boilT > 0.125) { boilT = 0; boilSeed = (boilSeed + 1) % 3; for (const h of hulls) wobble(h, boilSeed * 2.1); } }
      fitCanvas(list.map(q => q.region).reduce(unionR)); aimCamera();
      renderer.setScissorTest(false); renderer.clear(); renderer.autoClear = false;
      for (const { b, P, A } of list) {
        const I = b.m.I;
        if (I.poke > 0) I.poke -= dt;
        apply(P, A, t, dt, I);
        if (P.clipY != null) {                       // hidden behind something: draw only above the screen line clipY
          const cy = P.clipY + scrollY - S.R.y;     // the line, in canvas px (the scissor box counts from the bottom)
          renderer.setScissorTest(true); renderer.setScissor(0, S.R.h - cy, S.R.w, Math.max(0, cy));
          renderer.render(scene, camera); renderer.setScissorTest(false);
        } else renderer.render(scene, camera);
        if (!P.hidden || A.toaster) shown.push({ b, P, A, box: P.hidden ? { l: 0, r: -1, t: 0, b: -1 } : { l: P.x - sz * 0.45, r: P.x + sz * 0.45, t: P.y - sz * 1.02, b: P.y + 2 } });
      }
      renderer.autoClear = true;
      S.x = list[0].P.x; S.y = list[0].P.y;
    }
    // the page rect a spot's ToaSt needs this frame: standing, walking in or out, or its act (or act's rest)
    function regionOf(b, overridden) {
      const m = b.m;
      if (overridden && o.overrideBounds) return unionR(idleBox(b.z), o.overrideBounds());
      if (m.entering != null || m.exiting != null) { const p = m.exiting != null ? b.z : standAt(b); return { x: 0, y: p.y - 1.75 * sz, w: W, h: 2.15 * sz }; }
      if (b.act && (playing(b) || (m.played && b.act.rest))) {
        const R = b.act.bounds(b.act.geom(actRect(b)));
        return unionR(b.flip ? flipBox(R) : R, idleBox(standAt(b)));
      }
      return idleBox(standAt(b));
    }
    // an override's pose on the rig's terms
    function overridePose(O, t) {
      const P = base(O.x, O.y);
      P.w = O.w || 0; P.dist = O.dist || 0; P.face = O.face || null; P.clipY = O.clipY == null ? null : O.clipY;
      const tx = O.tx || 0, ty = O.ty == null ? 1 : O.ty;
      P.yawT = (tx || ty) ? Math.atan2(tx, Math.abs(ty) * 1.5 + 1e-6) / (Math.PI / 2) : 0;
      const wv = O.wave || 0;
      if (wv) {                                     // one arm out to the side and waving (the arms are short and low on the slice)
        const z = 1.75 + 0.6 * Math.sin(t * 11);
        P.arms = O.arm === 'left' ? [-z, 0] : [0, z]; P.armsW = wv;
        P.roll = -0.07 * wv * Math.sin(t * 5.5);    // sway along with it
      }
      return P;
    }
    // Warm up: draw everything once, props included, on the still-hidden canvas, so the first time an act shows its
    // props there is no pause while their shaders compile and textures upload.
    (function warmUp() {
      showCanvas(false);
      const vis = [];
      scene.traverse(m => { vis.push([m, m.visible]); m.visible = true; });
      // inside the view (the renderer skips anything outside it), on the hidden canvas
      root.position.set(W / 2, camera.top - H / 2, 0); props.position.set(W / 2, camera.top - H / 2, 0);
      renderer.compile(scene, camera);
      for (const k of ['dot', 'closed', 'poked', 'sleepy']) { drawFace(k); renderer.render(scene, camera); }
      renderer.clear();
      S.face = 'sleepy';
      for (const [m, v] of vis) m.visible = v;
      props.position.set(0, 0, 0);
    })();
    requestAnimationFrame(tick);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) running = false; else if (!running) { running = true; clock.getDelta(); requestAnimationFrame(tick); }
    });

    /* ---------- poke: the canvas ignores the mouse, so hit-test clicks ourselves (against each ToaSt drawn) ---------- */
    function pokeBuddy(I) { I.poke = 0.9; I.sqV = -2.6; if (o.onPoke) o.onPoke(); }
    function onPointer(e) {
      if (!canvasOn) return;
      const hit = shown.find(q => e.clientX >= q.box.l && e.clientX <= q.box.r && e.clientY >= q.box.t && e.clientY <= q.box.b);
      if (hit) pokeBuddy(hit.b.m.I);
    }
    addEventListener('pointerdown', onPointer, { passive: true });

    /* ---------- public API ---------- */
    const api = {
      poke() { const q = shown[0]; if (q) pokeBuddy(q.b.m.I); },        // the first ToaSt on screen
      size: () => sz,                                   // current height in CSS px
      _timeline: () => TL,                              // for debugging and page scripts: the beats in page order
      _pose: () => ({ x: S.x, y: S.y, sc: S.sc, hidden: S.hidden }),   // for debugging: where it is on screen
      _shown: () => shown.filter(q => !q.P.hidden).map(q => ({ spot: q.b.index, x: Math.round(q.P.x), y: Math.round(q.P.y) })),   // for debugging: the ToaSts on screen
      _trace: () => shown.map(q => ({ spot: q.b.index, x: q.P.x, y: q.P.y, roll: q.P.roll || 0, hidden: !!q.P.hidden, toaster: q.A.toaster ? { x: q.A.toaster.x, y: q.A.toaster.y, sy: q.A.toaster.sy } : null })),
      sleep(on) { S.forceSleepy = !!on; },
      enable(on) { if (S.enabled !== !!on) { S.enabled = !!on; build(); } },   // switch every ToaSt (and its pins) off, and back on
      scrollTop: () => scrollY,                         // the scroll in layout px (window.scrollY less the pins scrolled through)
      toScroll: l => lToV(l),                           // layout px -> the window.scrollY that shows it (pins counted in)
      get enabled() { return S.enabled; },
      rebuild: keep => build(keep),                     // call after you change the page layout yourself (false: and the scroll with it)
      set(key, value) { o[key] = value; if (key === 'size') resize(); },
      acts: Object.keys(ACTS),
      destroy() { running = false; ro.disconnect(); removeEventListener('pointerdown', onPointer); removeEventListener('resize', resize); renderer.dispose(); layer.remove(); },
    };
    return api;
  }

  window.ToastBuddy = { create };
})();
