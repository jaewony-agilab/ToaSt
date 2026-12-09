// ToaSt project page: results charts, episode picker, section nav, theme, and the ToaSt mascot.
(function () {
  'use strict';

  // ------------------------------------------------------------------ data
  // Paper, Table 1 (UniVTAC / OpenViTac): success rate (%), mean cost per episode (USD) and VLM time per episode (s).
  // Astra rows: 140 / 220 episodes per setting; Fable rows: subsets of 98 / 148 episodes.
  // est: TacTalent's vision-only and raw-image rows reuse episodes from its published run, whose costs are estimated.
  var CONDITIONS = [
    { key: 'V',  label: 'Vision only',                color: 'var(--c-vision)' },
    { key: 'VT', label: 'Vision + raw tactile images', color: 'var(--c-raw)' },
    { key: 'VI', label: 'Vision + ToaSt',             color: 'var(--c-toast)' }
  ];
  var AGENTS = [
    { key: 'pa', label: 'PyRUA-Lean', sub: 'CaP, Astra',      full: 'PyRUA-Lean (Code-as-Policies), GPT-6 Astra' },
    { key: 'pf', label: 'PyRUA-Lean', sub: 'CaP, Fable 5.2',  full: 'PyRUA-Lean (Code-as-Policies), Claude Fable 5.2' },
    { key: 'tt', label: 'TacTalent',  sub: 'direct, Astra',   full: 'TacTalent (direct action), GPT-6 Astra' }
  ];
  var RESULTS = {
    UniVTAC: {
      pa: { V: { sr: 52.9, c: 0.50, t: 187, n: 140 }, VT: { sr: 79.3, c: 0.59, t: 217, n: 140 }, VI: { sr: 90.7,  c: 0.50, t: 156, n: 140 } },
      pf: { V: { sr: 60.2, c: 1.73, t: 410, n: 98 },  VT: { sr: 86.7, c: 1.27, t: 298, n: 98 },  VI: { sr: 100.0, c: 0.85, t: 200, n: 98 } },
      tt: { V: { sr: 70.7, c: 1.92, t: 287, n: 140, est: true }, VT: { sr: 93.6, c: 2.17, t: 287, n: 140, est: true }, VI: { sr: 95.0, c: 1.78, t: 227, n: 140 } }
    },
    OpenViTac: {
      pa: { V: { sr: 58.2, c: 0.70, t: 294, n: 220 }, VT: { sr: 70.0, c: 0.71, t: 287, n: 220 }, VI: { sr: 81.8, c: 0.61, t: 211, n: 220 } },
      pf: { V: { sr: 56.8, c: 2.88, t: 710, n: 148 }, VT: { sr: 73.6, c: 2.29, t: 576, n: 148 }, VI: { sr: 94.6, c: 1.58, t: 382, n: 148 } },
      tt: { V: { sr: 77.3, c: 2.20, t: 467, n: 220, est: true }, VT: { sr: 81.8, c: 2.69, t: 405, n: 220, est: true }, VI: { sr: 83.2, c: 2.21, t: 363, n: 220 } }
    }
  };

  // Episodes: same agent (ours), same seed; vision only failed, vision + ToaSt succeeded.
  // The task list comes from videos/episodes.json, written by PyRUA-Tac's scripts/video/toast_site_videos.py:
  // only pairs whose replays reproduced the originals (vision only failed, vision + ToaSt succeeded) are listed.
  var EPISODES_URL = './videos/episodes.json';

  // --------------------------------------------------------------- tooltip
  var tip;
  function showTip(evt, html) {
    if (!tip) { tip = document.createElement('div'); tip.className = 'tooltip'; document.body.appendChild(tip); }
    tip.innerHTML = html;
    tip.classList.add('is-on');
    moveTip(evt);
  }
  function moveTip(evt) {
    if (!tip) return;
    var x = evt.clientX + 14, y = evt.clientY + 14;
    var r = tip.getBoundingClientRect();
    if (x + r.width > window.innerWidth - 8) x = evt.clientX - r.width - 14;
    if (y + r.height > window.innerHeight - 8) y = evt.clientY - r.height - 14;
    tip.style.left = x + 'px';
    tip.style.top = y + 'px';
  }
  function hideTip() { if (tip) tip.classList.remove('is-on'); }

  // ---------------------------------------------------------------- charts
  var SVGNS = 'http://www.w3.org/2000/svg';
  function el(name, attrs, parent) {
    var e = document.createElementNS(SVGNS, name);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  // Column with a 4px rounded data end and a square baseline.
  function columnPath(x, y, w, h) {
    var r = Math.min(4, h, w / 2);
    return 'M' + x + ',' + (y + h) + 'V' + (y + r) + 'Q' + x + ',' + y + ' ' + (x + r) + ',' + y +
      'H' + (x + w - r) + 'Q' + (x + w) + ',' + y + ' ' + (x + w) + ',' + (y + r) + 'V' + (y + h) + 'Z';
  }

  // One small-multiple panel: three agent groups x three condition columns, for one benchmark.
  function drawPanel(container, bench, metric) {
    var W = 440, H = 256, m = { t: 24, r: 8, b: 52, l: 42 };
    var iw = W - m.l - m.r, ih = H - m.t - m.b;
    var yMax = metric === 'sr' ? 100 : 3.0;
    var ticks = metric === 'sr' ? [0, 25, 50, 75, 100] : [0, 1, 2, 3];
    var y = function (v) { return m.t + ih - (v / yMax) * ih; };

    var svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img',
      'aria-label': (metric === 'sr' ? 'Success rate' : 'Mean cost per episode') + ', ' + bench });
    var grid = el('g', { class: 'grid' }, svg), axis = el('g', { class: 'axis' }, svg);
    ticks.forEach(function (t) {
      el('line', { x1: m.l, x2: W - m.r, y1: y(t), y2: y(t) }, grid);
      var lab = el('text', { x: m.l - 8, y: y(t) + 4, 'text-anchor': 'end' }, axis);
      lab.textContent = metric === 'sr' ? t + '%' : '$' + t.toFixed(1);
    });

    var groupW = iw / AGENTS.length, barW = 22, gap = 2;
    var clusterW = CONDITIONS.length * barW + (CONDITIONS.length - 1) * gap;
    AGENTS.forEach(function (agent, gi) {
      var gx = m.l + gi * groupW + (groupW - clusterW) / 2;
      CONDITIONS.forEach(function (cond, ci) {
        var d = RESULTS[bench][agent.key][cond.key];
        var v = metric === 'sr' ? d.sr : d.c;
        var x = gx + ci * (barW + gap), top = y(v), h = y(0) - top;
        // colour through style so the CSS variable follows the light / dark theme
        var bar = el('path', { class: 'bar', d: columnPath(x, top, barW, h), style: 'fill:' + cond.color }, svg);
        if (metric === 'cost' && d.est) bar.setAttribute('fill-opacity', '0.55');
        // direct labels only on the ToaSt column (the series the story is about)
        if (cond.key === 'VI') {
          var t = el('text', { class: 'val', x: x + barW / 2, y: top - 6, 'text-anchor': 'middle' }, svg);
          t.textContent = metric === 'sr' ? v.toFixed(1) : '$' + v.toFixed(2);
        }
        // hit target: the full column height of the slot, wider than the mark
        var hit = el('rect', { class: 'hit', x: x - gap / 2, y: m.t, width: barW + gap, height: ih }, svg);
        var body = metric === 'sr'
          ? '<div class="t-val">' + v.toFixed(1) + '%</div><div class="t-sub">success over ' + d.n + ' episodes</div>'
          : '<div class="t-val">$' + v.toFixed(2) + '</div><div class="t-sub">mean cost per episode, ' + d.t + ' s of VLM time' +
            (d.est ? '<br>includes reused episodes with estimated costs' : '') + '</div>';
        var html = '<div class="t-head"><i style="background:' + cond.color + '"></i>' + cond.label + '</div>' +
          '<div class="t-sub">' + agent.full + ', ' + bench + '</div>' + body;
        hit.addEventListener('mouseenter', function (e) {
          container.classList.add('is-hovering'); bar.classList.add('is-hot'); showTip(e, html);
        });
        hit.addEventListener('mousemove', moveTip);
        hit.addEventListener('mouseleave', function () {
          container.classList.remove('is-hovering'); bar.classList.remove('is-hot'); hideTip();
        });
      });
      var gl = el('text', { class: 'group-label', x: m.l + gi * groupW + groupW / 2, y: H - m.b + 22, 'text-anchor': 'middle' }, svg);
      gl.textContent = agent.label;
      var gs = el('text', { class: 'bench-label', x: m.l + gi * groupW + groupW / 2, y: H - m.b + 40, 'text-anchor': 'middle' }, svg);
      gs.textContent = agent.sub;
    });
    el('line', { class: 'baseline', x1: m.l, x2: W - m.r, y1: y(0), y2: y(0) }, svg);
    container.appendChild(svg);
  }

  function drawCharts() {
    document.querySelectorAll('[data-chart]').forEach(function (c) {
      var parts = c.getAttribute('data-chart').split(':');
      drawPanel(c, parts[0], parts[1]);
    });
  }

  // --------------------------------------------------------------- episodes
  function playVideo(v) { var p = v.play(); if (p && p.catch) p.catch(function () {}); }

  function initEpisodes() {
    var root = document.getElementById('episode-viewer');
    if (!root) return;
    var picker = root.querySelector('.task-picker');
    var seedRow = root.querySelector('.seed-row .seeds');
    var vFail = root.querySelector('.video-fail'), vOk = root.querySelector('.video-success');
    var metaFail = root.querySelector('.meta-fail'), metaOk = root.querySelector('.meta-success');
    var TASKS = [], current = null;

    // VIDEO_VERSION changes the videos' addresses whenever the files are re-encoded, so no browser keeps playing a
    // cached copy of the old ones (bump it after re-exporting them).
    var VIDEO_VERSION = '60fps';
    function setVideo(v, src) {
      src += '?v=' + VIDEO_VERSION;
      if (v.getAttribute('src') === src) return;
      v.setAttribute('poster', src.replace(/\.mp4\?/, '.jpg?'));
      v.setAttribute('src', src);
      v.load();
      if (v.dataset.visible === '1') v.addEventListener('loadeddata', function once() {
        v.removeEventListener('loadeddata', once); playVideo(v);
      });
    }
    function pairLabel(p) { return 'Seed ' + p.seed + (p.label ? ' · ' + p.label : ''); }
    function render() {
      var t = current.task, p = current.pair;
      setVideo(vFail, './' + p.stem + '_vision.mp4');
      setVideo(vOk, './' + p.stem + '_toast.mp4');
      metaFail.textContent = metaOk.textContent = t.bench + ' · ' + t.name + ' · ' + pairLabel(p).toLowerCase();
      picker.querySelectorAll('.pill').forEach(function (b) { b.classList.toggle('is-active', b.dataset.task === t.key); });
      seedRow.innerHTML = '';
      t.pairs.forEach(function (q) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'pill' + (q === p ? ' is-active' : ''); b.textContent = pairLabel(q);
        b.addEventListener('click', function () { current.pair = q; render(); });
        seedRow.appendChild(b);
      });
    }
    function build() {
      ['UniVTAC', 'OpenViTac'].forEach(function (bench) {
        var tasks = TASKS.filter(function (t) { return t.bench === bench; });
        if (!tasks.length) return;
        var g = document.createElement('div'); g.className = 'task-group';
        var lab = document.createElement('span'); lab.className = 'bench'; lab.textContent = bench; g.appendChild(lab);
        tasks.forEach(function (t) {
          var b = document.createElement('button');
          b.type = 'button'; b.className = 'pill'; b.dataset.task = t.key; b.textContent = t.name;
          b.addEventListener('click', function () { current = { task: t, pair: t.pairs[0] }; render(); });
          g.appendChild(b);
        });
        picker.appendChild(g);
      });
      current = { task: TASKS[0], pair: TASKS[0].pairs[0] };
      render();
    }

    fetch(EPISODES_URL).then(function (r) { return r.json(); }).then(function (data) {
      TASKS = data.filter(function (t) { return t.pairs && t.pairs.length; });
      if (TASKS.length) build();
    }).catch(function () {
      picker.textContent = 'Episode list unavailable (open the page through a web server, not as a file).';
    });

    // Autoplay while mostly on screen (at least 60% of the video), paused otherwise (not "intersecting at all", which
    // kept them playing while a sliver showed). Note for new videos: encode them at 60 fps. While a video plays, Chrome
    // redraws the whole page at the video's frame rate, so 13 fps videos made the ToaSt mascot stutter at ~17 fps.
    var SHOWN = 0.6;
    [vFail, vOk].forEach(function (v) {
      if (!('IntersectionObserver' in window)) { v.dataset.visible = '1'; playVideo(v); return; }
      new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          var on = e.isIntersecting && e.intersectionRatio >= SHOWN;
          v.dataset.visible = on ? '1' : '';
          if (on) playVideo(v); else v.pause();
        });
      }, { threshold: [0, SHOWN, 1] }).observe(v);
    });
  }

  // ------------------------------------------------------------ section nav
  function initNav() {
    var links = Array.prototype.slice.call(document.querySelectorAll('.section-nav a'));
    if (!links.length || !('IntersectionObserver' in window)) return;
    var byId = {};
    links.forEach(function (a) { byId[a.getAttribute('href').slice(1)] = a; });
    var obs = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        links.forEach(function (a) { a.classList.remove('is-active'); });
        var a = byId[e.target.id]; if (a) a.classList.add('is-active');
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    Object.keys(byId).forEach(function (id) { var s = document.getElementById(id); if (s) obs.observe(s); });
  }

  // ----------------------------------------------------------------- intro
  // The first screen is just "ToaSt", filling the window. The hero is pinned (position: sticky inside .intro) for
  // INTRO.zoom px of scrolling, during which the wordmark shrinks into its place and the rest of the hero fades in.
  // When the zoom is done, ToaSt makes its entrance (see entrance()), in real time.
  var REDUCED = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var INTRO = { zoom: 0, wrap: null, hero: null, word: null, nat: null, k0: 1, fs: 16, layout: null, gone: false };
  var clamp01 = function (x) { return Math.max(0, Math.min(1, x)); };
  var smoothstep = function (a, b, x) { var t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  var easeInOut = function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };

  // The window height for layout: on phones innerHeight changes by the address bar's height as it slides away and back
  // while you scroll. Laying out again for that moves the page under your thumb, so the height only changes with the
  // width (a rotation, a resized window) or by more than a bar or two.
  var VIEW = { w: 0, h: 0 };
  function viewH() {
    var w = document.documentElement.clientWidth, h = window.innerHeight;
    if (w !== VIEW.w || Math.abs(h - VIEW.h) >= 160) { VIEW.w = w; VIEW.h = h; }
    return VIEW.h;
  }

  function initIntro() {
    var wrap = document.querySelector('.intro');
    if (!wrap) return;
    INTRO.wrap = wrap; INTRO.hero = wrap.querySelector('.hero'); INTRO.word = document.getElementById('wordmark');
    var root = document.documentElement, frame = 0;

    function layout() {
      INTRO.zoom = REDUCED || INTRO.gone ? 0 : Math.round(viewH() * 0.9);
      INTRO.fs = parseFloat(getComputedStyle(INTRO.word).fontSize) || 16;
      wrap.style.height = (INTRO.hero.offsetHeight + INTRO.zoom) + 'px';
      INTRO.word.style.transform = '';                       // measure the wordmark where it rests
      var hr = INTRO.hero.getBoundingClientRect(), wr = INTRO.word.getBoundingClientRect();
      INTRO.nat = { cx: wr.left + wr.width / 2 - hr.left, cy: wr.top + wr.height / 2 - hr.top };
      INTRO.k0 = Math.min(window.innerWidth * 0.9 / wr.width, viewH() * 0.72 / wr.height);
      update();
    }
    function update() {
      frame = 0;
      var p = INTRO.zoom ? clamp01(window.scrollY / INTRO.zoom) : 1, e = easeInOut(p);
      if (p >= 1) INTRO.word.style.transform = '';
      else {
        var hr = INTRO.hero.getBoundingClientRect();
        var k = 1 + (INTRO.k0 - 1) * (1 - e);
        var dx = (window.innerWidth / 2 - (hr.left + INTRO.nat.cx)) * (1 - e);
        var dy = (window.innerHeight / 2 - (hr.top + INTRO.nat.cy)) * (1 - e);
        INTRO.word.style.transform = 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px) scale(' + k.toFixed(4) + ') rotate(-2deg)';
      }
      INTRO.hero.style.setProperty('--fade', smoothstep(0.55, 1, p).toFixed(3));
      root.classList.toggle('is-intro', p < 1);
    }
    INTRO.layout = layout;
    window.addEventListener('scroll', function () { if (!frame) frame = requestAnimationFrame(update); }, { passive: true });
    window.addEventListener('resize', layout);
    if ('ResizeObserver' in window) new ResizeObserver(function () { layout(); }).observe(INTRO.hero);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);
    window.addEventListener('load', layout);
    layout();
  }

  // Once you are past the zoom (and the entrance has played or been skipped), the zoom is over for this visit: its
  // scroll distance comes out of the page and the scroll moves up by as much in the same moment, so nothing on screen
  // moves, but the top of the page is now the title rather than the full-screen wordmark.
  function retireIntro() {
    if (INTRO.gone || !INTRO.zoom || !INTRO.wrap || LOCK.on) return;
    if (ENTRANCE.enabled && !ENTRANCE.done) return;
    if (window.scrollY < INTRO.zoom - 1) return;
    var y = window.scrollY - INTRO.zoom, root = document.documentElement, anchor = root.style.overflowAnchor;
    root.style.overflowAnchor = 'none';                     // the browser must not shift the scroll on its own
    INTRO.gone = true;
    INTRO.layout();
    window.scrollTo({ top: y, behavior: 'instant' });
    if (window.toastBuddy) window.toastBuddy.rebuild(false);   // the page moved up under it: start from here
    root.style.overflowAnchor = anchor;
  }
  function retireSoon() { setTimeout(retireIntro, 0); }

  // A reload (or back/forward) brings you back where you were, past the intro. The browser can't do that itself: its
  // saved scroll counts the zoom's distance only if the zoom was still there when you left. So the place is kept in
  // the content's own terms (layout px, measured as if the zoom were gone) and put back here.
  var PLACE_KEY = 'toast-place:' + location.pathname;
  function initRestore() {
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    window.addEventListener('pagehide', function () {
      var b = window.toastBuddy, l = (b ? b.scrollTop() : window.scrollY) - (INTRO.gone ? 0 : INTRO.zoom);
      try { if (l > 0) sessionStorage.setItem(PLACE_KEY, String(Math.round(l))); else sessionStorage.removeItem(PLACE_KEY); } catch (e) {}
    });
    var nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0], l = 0;
    try { l = parseFloat(sessionStorage.getItem(PLACE_KEY)) || 0; sessionStorage.removeItem(PLACE_KEY); } catch (e) {}
    var restore = l > 0 && nav && (nav.type === 'reload' || nav.type === 'back_forward');
    // A link to a section (…/ToaSt/#bibtex) skips the intro the same way and goes to that section. The browser's own
    // jump can't: the intro and the pins change the page's height after it has made it.
    var target = null;
    try { target = location.hash.length > 1 && document.getElementById(decodeURIComponent(location.hash.slice(1))); } catch (e) {}
    if (!restore && !target) return;
    ENTRANCE.done = true;
    if (INTRO.wrap) { INTRO.gone = true; INTRO.layout(); }
    if (window.toastBuddy) window.toastBuddy.rebuild(false);
    // Put it back now, and again once the page has loaded (the browser may still move it to the top as it finishes
    // loading), unless you have started scrolling yourself by then.
    var moved = false, mark = function () { moved = true; };
    ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach(function (k) { window.addEventListener(k, mark, { once: true, passive: true }); });
    function put() {
      var b = window.toastBuddy;
      if (!restore) {                                         // the target's place, in layout px
        var pad = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
        l = target.getBoundingClientRect().top + (b ? b.scrollTop() : window.scrollY) - pad;
      }
      var v = b ? b.toScroll(l) : l;
      if (!moved && Math.abs(window.scrollY - v) > 1) window.scrollTo({ top: v, behavior: 'instant' });
    }
    put();
    var later = function () { requestAnimationFrame(put); setTimeout(put, 300); };
    if (document.readyState === 'complete') later(); else window.addEventListener('load', later);
  }

  // ---------------------------------------------------------------- mascot
  // static/js/toast-buddy.js puts a ToaSt at each element tagged data-toast, standing there until you scroll to it,
  // when it plays its act (data-toast-act) once. The spots are more than a screen apart on a landscape screen, so you
  // see one ToaSt at a time. Where a margin is too narrow for a spot beside its element (small screens, wide figures),
  // it sits on the element's corner on that side instead. On phones only the spots marked data-toast-narrow (or
  // data-toast-narrow-only) are used: they have open space above them, so ToaSt never sits on the text.
  var PHONE = 600;
  function buddySize(w) { return w < PHONE ? 64 : w < 1100 ? 82 : 100; }

  // Entrance, once per page load, in real time, when the zoom has finished: ToaSt rises from behind the wordmark
  // until its eyes peek over it, pops up, waves hello, walks left behind the letters, then down to its first station
  // beside the title, where "poke me!" points at it. It hides behind the wordmark's sticker outline: the hero sits in
  // front of the mascot's canvas meanwhile (html.buddy-behind), and below the outline's bottom edge the mascot is not
  // drawn (clipY). Positions come from the page as it is now, so scrolling meanwhile carries it along; if you have
  // scrolled on by the end, toast-buddy.js walks it over to where the scroll has it.
  var ENTRANCE = { t0: null, k: 0, done: false, enabled: false };

  // While the entrance plays, the page holds still at the end of the zoom, so nobody scrolls past it. A note in the
  // space right of the title says how to skip it: Esc, or a click/tap on the note; a click on an in-page link skips
  // it too. The hold always lets go after 12 s, should the animation ever stall (a lost WebGL context, say).
  var LOCK = { on: false, y: 0, timer: 0, note: null };
  var SCROLL_KEYS = { ' ': 1, PageDown: 1, PageUp: 1, ArrowDown: 1, ArrowUp: 1, Home: 1, End: 1 };
  function lockScroll(y) {
    if (LOCK.on) return;
    LOCK.on = true; LOCK.y = y;
    window.scrollTo({ top: y, behavior: 'instant' });
    clearTimeout(LOCK.timer);
    LOCK.timer = setTimeout(unlockScroll, 12000);
    if (LOCK.note) { placeNote(); LOCK.note.classList.add('is-on'); }
  }
  // Right of the title's text (its longest line), centred on it; if the screen is too narrow for that, centred just
  // above the hand-drawn rule under the nav. The page is held still meanwhile, so a fixed position stays put.
  function placeNote() {
    var n = LOCK.note, h1 = document.querySelector('.paper-title'), nav = document.querySelector('.section-nav');
    if (!n || !h1) return;
    var range = document.createRange(), words = [];
    Array.prototype.forEach.call(h1.childNodes, function (c) { if (!(c.classList && c.classList.contains('poke-me'))) words.push(c); });
    range.setStartBefore(words[0]); range.setEndAfter(words[words.length - 1]);
    var t = range.getBoundingClientRect(), W = document.documentElement.clientWidth, gap = 28;
    n.classList.remove('is-below');
    var free = W - t.right - 16 - n.offsetWidth;             // blank space between the title and the screen edge
    if (free >= gap) {
      n.style.left = (t.right + Math.max(gap, free * 0.42)) + 'px';   // well into it, a little left of its middle
      n.style.top = (t.top + t.height / 2 - n.offsetHeight / 2) + 'px';
    } else {
      var r = nav ? nav.getBoundingClientRect() : t;
      n.classList.add('is-below');
      n.style.left = (W / 2 - n.offsetWidth / 2) + 'px';
      n.style.top = (r.top - n.offsetHeight - 6) + 'px';
    }
  }
  function unlockScroll() { LOCK.on = false; clearTimeout(LOCK.timer); if (LOCK.note) LOCK.note.classList.remove('is-on'); }
  function skipEntrance() { ENTRANCE.done = true; unlockScroll(); retireSoon(); }
  function initScrollLock() {
    var note = document.createElement('button');
    note.type = 'button'; note.className = 'skip-note';
    note.textContent = window.matchMedia && matchMedia('(hover: none)').matches ? 'Tap here to skip\nthe intro' : 'Press Esc to skip\nthe intro';
    note.addEventListener('click', skipEntrance);
    window.addEventListener('resize', function () { if (LOCK.on) placeNote(); });
    document.body.appendChild(note); LOCK.note = note;
    var hold = function (e) { if (LOCK.on) e.preventDefault(); };
    window.addEventListener('wheel', hold, { passive: false });
    window.addEventListener('touchmove', hold, { passive: false });
    window.addEventListener('keydown', function (e) {
      if (!LOCK.on) return;
      if (e.key === 'Escape') { skipEntrance(); return; }
      var t = e.target, editable = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
      if (SCROLL_KEYS[e.key] && !editable) e.preventDefault();
    });
    // the scrollbar, and anything else that moves the page: put it back
    window.addEventListener('scroll', function () {
      if (LOCK.on && Math.abs(window.scrollY - LOCK.y) > 1) window.scrollTo({ top: LOCK.y, behavior: 'instant' });
      // the zoom has just finished: hold here for the entrance (unless you came in further down)
      else if (!LOCK.on && ENTRANCE.enabled && !ENTRANCE.done && INTRO.zoom &&
               window.scrollY >= INTRO.zoom && window.scrollY <= INTRO.zoom + window.innerHeight * 0.6) lockScroll(INTRO.zoom);
      else retireIntro();
    }, { passive: true });
    document.addEventListener('click', function (e) {
      if (LOCK.on && e.target.closest && e.target.closest('a[href^="#"]')) skipEntrance();   // let the link take you there
    }, true);
  }
  function entrance(timeline) {
    var lerp = function (a, b, u) { return a + (b - a) * u; };
    var backOut = function (u) { var c = 1.9; return 1 + (c + 1) * Math.pow(u - 1, 3) + c * Math.pow(u - 1, 2); };
    function spot(r, side, sz, at) {                        // as toast-buddy.js places a station, in screen px
      if (side === 'right') return { x: r.right + sz * 0.5, y: r.top + Math.min(r.height * 0.8, r.height - 6) };
      if (side === 'top') {
        var f = at == null || isNaN(at) ? 0.72 : at;
        return { x: r.left + sz * 0.6 + Math.max(0, r.width - sz * 1.2) * f, y: r.top + sz * 0.07 };
      }
      return { x: r.left - sz * 0.5, y: r.top + Math.min(r.height * 0.8, r.height - 6) };
    }
    // seconds: rise, look around, pop up, wave; then two walks at a walking pace
    var T = { peek: 0.6, look: 1.0, pop: 1.3, wave: 2.5 };
    return function (ctx) {
      if (REDUCED) ENTRANCE.done = true;                      // no entrance: it simply stands by the title
      if (!INTRO.word || ENTRANCE.done) return null;
      if (ctx.sc < INTRO.zoom - 4 && !LOCK.on) { ENTRANCE.t0 = null; return { hidden: true }; }   // still zooming: from the top next time
      if (ctx.sc < INTRO.zoom - 4) return { hidden: true };      // held at the end of the zoom; the scrub is catching up
      if (ENTRANCE.t0 == null) {
        // came in further down (a reload mid-page, a jump to a section): no entrance. The real scroll, not the
        // smoothed one, which passes through here on its way down after a jump.
        if (window.scrollY > INTRO.zoom + window.innerHeight * 0.6) { ENTRANCE.done = true; retireSoon(); return null; }
        ENTRANCE.t0 = ctx.t; ENTRANCE.k = 0;
        lockScroll(INTRO.zoom);
      }
      ENTRANCE.k += ctx.dt;
      var k = ENTRANCE.k, sz = ctx.sz, fs = INTRO.fs, R = INTRO.word.getBoundingClientRect();
      var clip = R.top + fs * 0.97;                           // bottom edge of the sticker outline
      var peekX = R.left + R.width * 0.52;                    // behind the "a"
      var low = clip + sz * 1.02;                             // fully below the word: hidden
      var peekY = R.top + fs * 0.18 + sz * 0.3;               // the eyes just clear the outline over the "a"
      var up = R.top + fs * 0.18 + sz * 0.07;                 // the face and the waving arm clear it; the legs don't
      var exitX = R.left - sz * 0.62;                         // clear of the "T"
      var TL = timeline(), st0 = TL && TL.beats[0], end = ctx.base;
      if (st0 && INTRO.hero.contains(st0.el)) end = spot(st0.el.getBoundingClientRect(), st0.side, sz, parseFloat(st0.el.getAttribute('data-toast-x')));
      var blink = (ctx.t % 2.6) < 0.12 ? 'closed' : 'dot';
      if (k < T.peek) return { x: peekX, y: lerp(low, peekY, smoothstep(0, T.peek, k)), clipY: clip, face: blink };
      if (k < T.look) return { x: peekX, y: peekY, clipY: clip, face: blink };
      if (k < T.pop) return { x: peekX, y: lerp(peekY, up, backOut((k - T.look) / (T.pop - T.look))), clipY: clip, face: 'poked' };
      if (k < T.wave) {
        var wave = smoothstep(T.pop, T.pop + 0.2, k) * (1 - smoothstep(T.wave - 0.2, T.wave, k));
        // the left arm, over the low "o"; the right one would be behind the tall "S"
        return { x: peekX, y: up - Math.max(0, Math.sin(ctx.t * 6)) * sz * 0.025 * wave, clipY: clip, wave: wave, arm: 'left', face: blink };
      }
      var pace = 2.6 * sz;                                    // px per second, a brisk waddle
      var len1 = Math.abs(peekX - exitX), len2 = Math.hypot(end.x - exitX, end.y - up);
      var d1 = len1 / pace, d2 = Math.max(0.7, len2 / pace);
      var gait = function (u) { return smoothstep(0, 0.08, u) * (1 - smoothstep(0.92, 1, u)); };
      var w = k - T.wave;
      if (w < d1) {                                           // walk left behind the letters
        var u1 = w / d1, e1 = smoothstep(0, 1, u1);
        return { x: lerp(peekX, exitX, e1), y: up, w: gait(u1), dist: e1 * len1, tx: -1, ty: 0, clipY: clip, face: blink };
      }
      if (w < d1 + d2) {                                      // and down to the station
        var u2 = (w - d1) / d2, e2 = smoothstep(0, 1, u2);
        return { x: lerp(exitX, end.x, e2), y: lerp(up, end.y, e2), w: gait(u2), dist: len1 + e2 * len2,
                 tx: end.x - exitX, ty: end.y - up, face: blink };
      }
      ENTRANCE.done = true; retireSoon();
      unlockScroll();
      return null;
    };
  }

  // No mascot on phones: a narrow window, or a touch screen whose short side is phone-sized (so not in landscape
  // either). The page is the same without it: no entrance, no holds, no "poke me!".
  function isPhone() {
    var coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches;
    return document.documentElement.clientWidth < PHONE || (coarse && Math.min(screen.width, screen.height) < PHONE);
  }

  function initBuddy() {
    var root = document.documentElement;
    if (isPhone()) { root.classList.add('no-buddy'); return; }
    if (!window.ToastBuddy || !window.THREE) return;
    // every element that can be a station, with the side it was written with (data-toast-wide). Some are stations
    // only on phones (data-toast-narrow-only), where the page is long enough to want them.
    var stations = Array.prototype.slice.call(document.querySelectorAll('[data-toast], [data-toast-narrow-only]'));
    stations.forEach(function (el) {
      el.setAttribute('data-toast-wide', el.getAttribute('data-toast') || el.getAttribute('data-toast-narrow-only') || 'left');
    });
    function fitStations() {
      var W = document.documentElement.clientWidth, room = buddySize(W) * 0.95;
      stations.forEach(function (el) {
        var phoneOnly = el.hasAttribute('data-toast-narrow-only');
        if (W < PHONE ? !(phoneOnly || el.hasAttribute('data-toast-narrow')) : phoneOnly) { el.removeAttribute('data-toast'); return; }
        var side = el.getAttribute('data-toast-wide'), r = el.getBoundingClientRect();
        var fits = side === 'top' || (side === 'left' ? r.left >= room : W - r.right >= room);
        el.setAttribute('data-toast', fits ? side : 'top');
        if (!fits) el.setAttribute('data-toast-x', side === 'right' ? '1' : '0');   // the corner on its side
      });
    }
    fitStations();

    // Stations inside the pinned hero: measure them where they are once the pin lets go.
    function rectOf(el) {
      var r = el.getBoundingClientRect(), top = r.top + (buddy ? buddy.scrollTop() : window.scrollY);
      if (INTRO.hero && INTRO.hero.contains(el)) {
        var h = INTRO.hero.getBoundingClientRect();
        top = r.top - h.top + (INTRO.wrap.offsetTop + INTRO.wrap.offsetHeight - INTRO.hero.offsetHeight);
      }
      return { left: r.left, right: r.right, top: top, width: r.width, height: r.height };
    }

    // "poke me!" beside the title: on while ToaSt stands there after its entrance, if there is room for it
    var title = document.querySelector('.paper-title'), poke = title && title.querySelector('.poke-me');
    var pokeText = poke && poke.querySelector('.pm-text'), pokeT = 0;
    var buddy;
    var play = entrance(function () { return buddy && buddy._timeline(); });
    function override(ctx) {
      var o = play(ctx);
      root.classList.toggle('buddy-behind', !!(o && o.clipY != null));   // the wordmark in front of ToaSt
      if (poke) {
        // the title's ToaSt, standing beside it after its entrance (this runs only while that ToaSt is near the screen)
        var TL = buddy && buddy._timeline(), st0 = TL && TL.beats[0];
        var at = !o && ENTRANCE.done && st0 && st0.el === title && st0.side === 'left';
        var room = title.getBoundingClientRect().left - ctx.sz - 12 > poke.offsetWidth;
        poke.classList.toggle('is-on', !!(at && room));
      }
      return o;
    }
    try {
      buddy = window.ToastBuddy.create({
        size: buddySize,
        // a calm waddle in the acts that walk: longer steps, at most ~3 a second
        stride: 0.4,
        cadence: 3.2,
        ease: 6,
        // while an act plays the page holds still, and scrolling plays it (forward, or back); 0.35 screen heights of
        // scroll per second of act
        page: document.getElementById('page'),
        container: document.getElementById('page'),
        pin: 0.35,
        limbs: function () { return getComputedStyle(document.documentElement).getPropertyValue('--buddy-limbs'); },
        rectOf: rectOf,
        start: function () { return INTRO.zoom; },
        override: override,
        // the entrance moves around the wordmark and down to the title (page px), so the canvas covers that
        overrideBounds: function () {
          var R = INTRO.word.getBoundingClientRect(), z = buddy.size(), y = buddy.scrollTop();
          return { x: R.left - 1.5 * z, y: R.top + y - 1.4 * z, w: R.width + 2.3 * z, h: R.height + 1.6 * z };
        },
        onPoke: function () {
          if (!pokeText) return;
          pokeText.textContent = 'hehe!';
          clearTimeout(pokeT);
          pokeT = setTimeout(function () { pokeText.textContent = 'poke me!'; }, 1400);
        }
      });
    } catch (e) { return; }   // no WebGL: the page works without the mascot
    if (!buddy) return;
    root.style.setProperty('--buddy', buddy.size() + 'px');
    var t;
    window.addEventListener('resize', function () {
      clearTimeout(t);
      t = setTimeout(function () { fitStations(); buddy.rebuild(); root.style.setProperty('--buddy', buddy.size() + 'px'); }, 150);
    });
    window.toastBuddy = buddy;   // handy from the console: toastBuddy.poke(), toastBuddy.sleep(true)
    // the entrance (and the hold that goes with it) only with the mascot, without reduced motion, from the top
    if (!REDUCED) {
      ENTRANCE.enabled = true;
      if (window.scrollY > INTRO.zoom + window.innerHeight * 0.6) { ENTRANCE.done = true; retireSoon(); }   // reloaded further down
      initScrollLock();
    }
    initBuddyToggle(buddy);
  }

  // ----------------------------------------------------------- buddy toggle
  // The round button beside the theme toggle switches the mascot off (and on), remembered per browser. Off: no
  // ToaSt anywhere, no intro hold (and no entrance later: it would only hold the page again), no "poke me!".
  function initBuddyToggle(buddy) {
    var btn = document.querySelector('.buddy-toggle'), root = document.documentElement;
    if (!btn) return;
    btn.hidden = false;
    function set(on, save) {
      buddy.enable(on);
      root.classList.toggle('no-buddy', !on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      var label = on ? 'Hide the ToaSt buddy' : 'Show the ToaSt buddy';
      btn.setAttribute('aria-label', label); btn.setAttribute('title', label);
      if (!on) { ENTRANCE.done = true; unlockScroll(); root.classList.remove('buddy-behind'); retireSoon(); }
      if (save) { try { localStorage.setItem('toast-buddy', on ? 'on' : 'off'); } catch (e) {} }
    }
    var saved = null;
    try { saved = localStorage.getItem('toast-buddy'); } catch (e) {}
    set(saved !== 'off', false);
    btn.addEventListener('click', function () { set(!buddy.enabled, true); });
  }

  // ---------------------------------------------------------- theme toggle
  // Warm paper (light) is the default; the choice is remembered per browser (the <head> script applies it before first paint).
  function initTheme() {
    var btn = document.querySelector('.theme-toggle');
    if (!btn) return;
    var root = document.documentElement;
    function label() {
      var dark = root.getAttribute('data-theme') !== 'light';
      btn.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
      btn.setAttribute('title', dark ? 'Light mode' : 'Dark mode');
    }
    btn.addEventListener('click', function () {
      var next = root.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
      root.setAttribute('data-theme', next);
      try { localStorage.setItem('toast-theme', next); } catch (e) {}
      label();
    });
    label();
  }

  // ------------------------------------------------------------------ copy
  // Buttons with data-copy="<selector>" copy that element's text. The Clipboard API needs https or localhost;
  // elsewhere (e.g. opened as a file) fall back to a hidden textarea.
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) {}
      document.body.removeChild(ta);
      if (ok) resolve(); else reject();
    });
  }
  function initCopy() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-copy]'), function (btn) {
      var src = document.querySelector(btn.getAttribute('data-copy'));
      var label = btn.querySelector('.copy-label');
      if (!src || !label) return;
      var timer;
      btn.addEventListener('click', function () {
        copyText(src.textContent).then(function () {
          label.textContent = 'Copied!';
          btn.classList.add('is-copied');
        }, function () {
          label.textContent = 'Press Ctrl/⌘+C';
          var r = document.createRange(); r.selectNodeContents(src);
          var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
        });
        clearTimeout(timer);
        timer = setTimeout(function () { label.textContent = 'Copy'; btn.classList.remove('is-copied'); }, 1800);
      });
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    initTheme();
    drawCharts();
    initEpisodes();
    initNav();
    initCopy();
    initIntro();
    initBuddy();
    initRestore();
  });
})();
