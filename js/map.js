/*
 * map.js - a small street-map view with no library: OpenStreetMap tiles, drag, wheel and button zoom,
 * and round markers that gather when they would overlap.
 *
 *   var m = KinMap(element, { onPick: function (marker, x, y) {} });
 *   m.show([{ lat, lon, n, label, kind, data }]);   the markers; n is how many it stands for, label its tooltip
 *   m.fit();                                         bring every marker into view
 *
 * The tiles come from tile.openstreetmap.org, which sees the area being looked at and nothing else.
 */
(function (root) {
  'use strict';
  var T = 256, MIN = 2, MAX = 16, NS = 'http://www.w3.org/2000/svg';
  function px(lon, z) { return (lon + 180) / 360 * T * Math.pow(2, z); }
  function py(lat, z) { var s = Math.sin(lat * Math.PI / 180); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * T * Math.pow(2, z); }
  function lonAt(x, z) { return x / (T * Math.pow(2, z)) * 360 - 180; }
  function latAt(y, z) { var n = Math.PI - 2 * Math.PI * y / (T * Math.pow(2, z)); return 180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))); }

  function KinMap(el, opt) {
    opt = opt || {};
    var view = { lat: 30, lon: 10, z: 2 }, points = [], drag = null, M = {};
    el.classList.add('kmap');
    el.innerHTML = '<div class="km-tiles"></div><svg class="km-marks"></svg><div class="km-zoom"><button type="button" aria-label="Zoom in">+</button><button type="button" aria-label="Zoom out">−</button></div>' +
      '<div class="km-credit">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors</div>';
    var tiles = el.children[0], marks = el.children[1], held = {};

    // One tile. A tile the server has not drawn lately can fail or be slow the first time it is asked for, which left
    // the map grey until something made it draw again: a tile that fails is asked for again, four times in all.
    var asked = {};
    function fetchTile(key, url) {
      asked[key] = (asked[key] || 0) + 1;
      var im = held[key] = new Image();
      im.alt = '';
      im.draggable = false;
      im.onerror = function () {
        if (held[key] !== im) return;
        var left = im.style.left, top = im.style.top;
        im.remove();
        delete held[key];
        if (asked[key] < 4) setTimeout(function () { if (!held[key] && el.isConnected) { var again = fetchTile(key, url); again.style.left = left; again.style.top = top; } }, 1200 * asked[key]);
      };
      tiles.appendChild(im);
      im.src = url;
      return im;
    }
    function draw() {
      var w = el.clientWidth, h = el.clientHeight, z = view.z;
      if (!w || !h) return;
      var ox = px(view.lon, z) - w / 2, oy = py(view.lat, z) - h / 2, n = Math.pow(2, z), keep = {};
      for (var tx = Math.floor(ox / T); tx <= Math.floor((ox + w) / T); tx++) {
        for (var ty = Math.max(0, Math.floor(oy / T)); ty <= Math.min(n - 1, Math.floor((oy + h) / T)); ty++) {
          var key = z + '/' + tx + '/' + ty, im = held[key];
          if (!im && (asked[key] || 0) < 4) im = fetchTile(key, 'https://tile.openstreetmap.org/' + z + '/' + ((tx % n) + n) % n + '/' + ty + '.png');
          if (!im) continue;
          im.style.left = Math.round(tx * T - ox) + 'px';
          im.style.top = Math.round(ty * T - oy) + 'px';
          keep[key] = true;
        }
      }
      Object.keys(held).forEach(function (k) { if (!keep[k]) { held[k].remove(); delete held[k]; } });
      // markers: the largest first; a smaller one that would touch it is gathered into it
      var groups = [];
      points.slice().sort(function (a, b) { return b.n - a.n; }).forEach(function (p) {
        var x = px(p.lon, z) - ox, y = py(p.lat, z) - oy, r = size(p.n);
        var g = opt.gather === false ? null : groups.filter(function (q) { return Math.hypot(q.x - x, q.y - y) < (size(q.n) + r) * 0.8; })[0];
        if (g) { g.points.push(p); g.n += p.n; } else groups.push({ x: x, y: y, n: p.n, points: [p] });
      });
      marks.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
      marks.textContent = '';
      groups.filter(function (g) { return g.x > -40 && g.y > -40 && g.x < w + 40 && g.y < h + 40; }).forEach(function (g) {
        var e = document.createElementNS(NS, 'g'), c = document.createElementNS(NS, 'circle'), t = document.createElementNS(NS, 'text'), tip = document.createElementNS(NS, 'title');
        e.setAttribute('class', 'km-mark' + (g.points[0].kind ? ' ' + g.points[0].kind : ''));
        e.setAttribute('transform', 'translate(' + g.x.toFixed(1) + ' ' + g.y.toFixed(1) + ')');
        e.setAttribute('tabindex', '0');
        e.setAttribute('role', 'button');
        c.setAttribute('r', size(g.n));
        t.setAttribute('dy', '0.35em');
        t.textContent = g.points.length === 1 && g.points[0].text ? g.points[0].text : (g.n > 1 ? g.n : '');
        tip.textContent = g.points.slice(0, 6).map(function (p) { return p.label; }).join('\n') + (g.points.length > 6 ? '\nand ' + (g.points.length - 6) + ' more' : '');
        e.appendChild(tip); e.appendChild(c); e.appendChild(t);
        e._group = g;
        marks.appendChild(e);
      });
      if (opt.onMove) opt.onMove(view);
    }
    function size(n) { return opt.size || Math.min(24, 6 + 2.1 * Math.sqrt(n)); }
    function zoomTo(z, x, y) {      // hold the place under (x, y) still
      z = Math.max(MIN, Math.min(MAX, z));
      if (z === view.z) return;
      var w = el.clientWidth, h = el.clientHeight;
      if (x == null) { x = w / 2; y = h / 2; }
      var lon = lonAt(px(view.lon, view.z) - w / 2 + x, view.z), lat = latAt(py(view.lat, view.z) - h / 2 + y, view.z);
      view.z = z;
      view.lon = lonAt(px(lon, z) - x + w / 2, z);
      view.lat = latAt(py(lat, z) - y + h / 2, z);
      draw();
    }
    M.show = function (list) { points = list || []; draw(); };
    M.draw = draw;
    M.view = function (v) { if (v) { view = { lat: v.lat, lon: v.lon, z: v.z }; draw(); } return view; };
    M.fit = function (list) {
      list = list || points;
      if (!list.length) return draw();
      var w = el.clientWidth - 70, h = el.clientHeight - 70, lats = list.map(function (p) { return p.lat; }), lons = list.map(function (p) { return p.lon; });
      var a = Math.min.apply(0, lats), b = Math.max.apply(0, lats), c = Math.min.apply(0, lons), d = Math.max.apply(0, lons), z = opt.maxFit || 12;
      while (z > MIN && (px(d, z) - px(c, z) > w || py(a, z) - py(b, z) > h)) z--;
      view = { z: z, lon: (c + d) / 2, lat: latAt((py(a, z) + py(b, z)) / 2, z) };
      draw();
    };
    // the box can be given its size, or a new one, after the map is first drawn
    if (window.ResizeObserver) new ResizeObserver(function () { draw(); }).observe(el);
    el.addEventListener('pointerdown', function (e) {
      if (e.button || e.target.closest('.km-zoom, .km-credit')) return;
      drag = { x: e.clientX, y: e.clientY, cx: px(view.lon, view.z), cy: py(view.lat, view.z), moved: false, mark: e.target.closest('.km-mark') };
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 4) return;
      drag.moved = true;
      view.lon = lonAt(drag.cx - dx, view.z);
      view.lat = Math.max(-84, Math.min(84, latAt(drag.cy - dy, view.z)));
      draw();
    });
    el.addEventListener('pointerup', function () {
      var d = drag;
      drag = null;
      if (d && !d.moved && opt.onPick) opt.onPick(d.mark ? d.mark._group : null);
    });
    el.addEventListener('pointercancel', function () { drag = null; });
    el.addEventListener('keydown', function (e) {
      var m = e.target.closest && e.target.closest('.km-mark');
      if (m && (e.key === 'Enter' || e.key === ' ') && opt.onPick) { e.preventDefault(); opt.onPick(m._group); }
    });
    var wheelAt = 0;
    el.addEventListener('wheel', function (e) {
      if (opt.wheel === false && !e.ctrlKey && !e.metaKey) return;      // a small map lets the page scroll past it
      e.preventDefault();
      if (Date.now() - wheelAt < 130 || !e.deltaY) return;
      wheelAt = Date.now();
      var r = el.getBoundingClientRect();
      zoomTo(view.z + (e.deltaY < 0 ? 1 : -1), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
    var z = el.querySelectorAll('.km-zoom button');
    z[0].addEventListener('click', function () { zoomTo(view.z + 1); });
    z[1].addEventListener('click', function () { zoomTo(view.z - 1); });
    if (root.ResizeObserver) new ResizeObserver(function () { if (el.isConnected) draw(); }).observe(el);
    return M;
  }
  root.KinMap = KinMap;
})(window);
