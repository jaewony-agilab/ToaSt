// ToaSt project page: results charts, episode picker, section nav.
(function () {
  'use strict';

  // ------------------------------------------------------------------ data
  // docs/handoff/final_results.md, Table 1 (GPT-6 Astra xhigh, 20 episodes per task; insert_block_v2: 60).
  // n = episodes, s = successes, c = mean cost of a success (USD), est = cost estimated from TacTalent's published
  // token counts.
  var CONDITIONS = [
    { key: 'V',  label: 'Vision only',                color: 'var(--c-vision)' },
    { key: 'VT', label: 'Vision + raw tactile images', color: 'var(--c-raw)' },
    { key: 'VI', label: 'Vision + ToaSt',             color: 'var(--c-toast)' }
  ];
  var AGENTS = [
    { key: 'tt',   label: 'TacTalent', sub: 'direct action' },
    { key: 'ours', label: 'Ours',      sub: 'code as policy' }
  ];
  var RESULTS = {
    UniVTAC: {
      tt:   { V: { s: 99,  n: 140, c: 1.452, est: true }, VT: { s: 131, n: 140, c: 1.874, est: true }, VI: { s: 133, n: 140, c: 1.645 } },
      ours: { V: { s: 74,  n: 140, c: 0.437 },            VT: { s: 111, n: 140, c: 0.453 },            VI: { s: 127, n: 140, c: 0.421 } }
    },
    OpenViTac: {
      tt:   { V: { s: 170, n: 220, c: 1.647, est: true }, VT: { s: 180, n: 220, c: 1.998, est: true }, VI: { s: 183, n: 220, c: 1.699 } },
      ours: { V: { s: 128, n: 220, c: 0.574 },            VT: { s: 154, n: 220, c: 0.565 },            VI: { s: 180, n: 220, c: 0.464 } }
    }
  };

  // Episodes: same agent (ours), same seed; vision only failed, vision + ToaSt succeeded.
  var TASKS = [
    { bench: 'UniVTAC',   key: 'lift_bottle',         name: 'Lift Bottle',         seeds: ['2010003', '2010008'] },
    { bench: 'UniVTAC',   key: 'pull_out_key',        name: 'Pull-out Key',        seeds: ['2010002', '2010003'] },
    { bench: 'UniVTAC',   key: 'put_bottle_in_shelf', name: 'Put Bottle in Shelf', seeds: ['2010001', '2010003'] },
    { bench: 'UniVTAC',   key: 'insert_hole',         name: 'Insert Hole',         seeds: ['2010001', '2010002'] },
    { bench: 'UniVTAC',   key: 'insert_HDMI',         name: 'Insert HDMI',         seeds: ['2010004', '2010009'] },
    { bench: 'OpenViTac', key: 'grasp_fragile_chip',  name: 'Grasp Fragile Chip',  seeds: ['10057', '10061'] },
    { bench: 'OpenViTac', key: 'hardness_classify',   name: 'Hardness Classify',   seeds: ['10003', '10013'] },
    { bench: 'OpenViTac', key: 'roughness_classify',  name: 'Roughness Classify',  seeds: ['10013', '10049'] },
    { bench: 'OpenViTac', key: 'roughness_regrasp',   name: 'Roughness Regrasp',   seeds: ['10002', '10007'] },
    { bench: 'OpenViTac', key: 'pull_drawer',         name: 'Pull Drawer',         seeds: ['10066'] },
    { bench: 'OpenViTac', key: 'turn_gear_pair',      name: 'Turn Gear Pair',      seeds: ['10011', '10030'] },
    { bench: 'OpenViTac', key: 'insert_USB',          name: 'Insert USB',          seeds: ['10009', '10047'] },
    { bench: 'OpenViTac', key: 'insert_block_v1',     name: 'Insert Block (v1)',   seeds: ['10003', '10008'] },
    { bench: 'OpenViTac', key: 'insert_block_v2',     name: 'Insert Block (v2)',   seeds: ['10002', '10005'] }
  ];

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

  // One small-multiple panel: two agent groups x three condition columns, for one benchmark.
  function drawPanel(container, bench, metric) {
    var W = 440, H = 250, m = { t: 22, r: 8, b: 46, l: 40 };
    var iw = W - m.l - m.r, ih = H - m.t - m.b;
    var yMax = metric === 'sr' ? 100 : 2.0;
    var ticks = metric === 'sr' ? [0, 25, 50, 75, 100] : [0, 0.5, 1.0, 1.5, 2.0];
    var y = function (v) { return m.t + ih - (v / yMax) * ih; };

    var svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img',
      'aria-label': (metric === 'sr' ? 'Success rate' : 'Mean cost per success') + ', ' + bench });
    var grid = el('g', { class: 'grid' }, svg), axis = el('g', { class: 'axis' }, svg);
    ticks.forEach(function (t) {
      el('line', { x1: m.l, x2: W - m.r, y1: y(t), y2: y(t) }, grid);
      var lab = el('text', { x: m.l - 8, y: y(t) + 4, 'text-anchor': 'end' }, axis);
      lab.textContent = metric === 'sr' ? t + '%' : '$' + t.toFixed(1);
    });

    var groupW = iw / AGENTS.length, barW = 24, gap = 2;
    var clusterW = CONDITIONS.length * barW + (CONDITIONS.length - 1) * gap;
    AGENTS.forEach(function (agent, gi) {
      var gx = m.l + gi * groupW + (groupW - clusterW) / 2;
      CONDITIONS.forEach(function (cond, ci) {
        var d = RESULTS[bench][agent.key][cond.key];
        var v = metric === 'sr' ? (100 * d.s / d.n) : d.c;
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
          ? '<div class="t-val">' + v.toFixed(1) + '%</div><div class="t-sub">' + d.s + ' / ' + d.n + ' episodes</div>'
          : '<div class="t-val">$' + v.toFixed(2) + '</div><div class="t-sub">mean cost of a successful episode' +
            (d.est ? '<br>estimated from TacTalent\'s published token counts' : '') + '</div>';
        var html = '<div class="t-head"><i style="background:' + cond.color + '"></i>' + cond.label + '</div>' +
          '<div class="t-sub">' + agent.label + ' (' + agent.sub + '), ' + bench + '</div>' + body;
        hit.addEventListener('mouseenter', function (e) {
          container.classList.add('is-hovering'); bar.classList.add('is-hot'); showTip(e, html);
        });
        hit.addEventListener('mousemove', moveTip);
        hit.addEventListener('mouseleave', function () {
          container.classList.remove('is-hovering'); bar.classList.remove('is-hot'); hideTip();
        });
      });
      var gl = el('text', { class: 'group-label', x: m.l + gi * groupW + groupW / 2, y: H - m.b + 20, 'text-anchor': 'middle' }, svg);
      gl.textContent = agent.label;
      var gs = el('text', { class: 'bench-label', x: m.l + gi * groupW + groupW / 2, y: H - m.b + 35, 'text-anchor': 'middle' }, svg);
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
    var current = { task: TASKS[0], seed: TASKS[0].seeds[0] };

    function setVideo(v, src) {
      if (v.getAttribute('src') === src) return;
      v.setAttribute('poster', src.replace(/\.mp4$/, '.jpg'));
      v.setAttribute('src', src);
      v.load();
      if (v.dataset.visible === '1') v.addEventListener('loadeddata', function once() {
        v.removeEventListener('loadeddata', once); playVideo(v);
      });
    }
    function render() {
      var t = current.task, s = current.seed, base = './videos/' + t.key + '/' + s;
      setVideo(vFail, base + '_vision.mp4');
      setVideo(vOk, base + '_toast.mp4');
      metaFail.textContent = metaOk.textContent = t.bench + ' · ' + t.name + ' · seed ' + s;
      picker.querySelectorAll('.pill').forEach(function (p) { p.classList.toggle('is-active', p.dataset.task === t.key); });
      seedRow.innerHTML = '';
      t.seeds.forEach(function (sd) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'pill' + (sd === s ? ' is-active' : ''); b.textContent = 'Seed ' + sd;
        b.addEventListener('click', function () { current.seed = sd; render(); });
        seedRow.appendChild(b);
      });
    }

    ['UniVTAC', 'OpenViTac'].forEach(function (bench) {
      var g = document.createElement('div'); g.className = 'task-group';
      var lab = document.createElement('span'); lab.className = 'bench'; lab.textContent = bench; g.appendChild(lab);
      TASKS.filter(function (t) { return t.bench === bench; }).forEach(function (t) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'pill'; b.dataset.task = t.key; b.textContent = t.name;
        b.addEventListener('click', function () { current = { task: t, seed: t.seeds[0] }; render(); });
        g.appendChild(b);
      });
      picker.appendChild(g);
    });
    render();

    // autoplay while on screen
    [vFail, vOk].forEach(function (v) {
      if (!('IntersectionObserver' in window)) { v.dataset.visible = '1'; playVideo(v); return; }
      new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          v.dataset.visible = e.isIntersecting ? '1' : '';
          if (e.isIntersecting) playVideo(v); else v.pause();
        });
      }, { threshold: 0.35 }).observe(v);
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

  // ---------------------------------------------------------- theme toggle
  // Dark is the default; the choice is remembered per browser (the <head> script applies it before first paint).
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

  document.addEventListener('DOMContentLoaded', function () {
    initTheme();
    drawCharts();
    initEpisodes();
    initNav();
  });
})();
