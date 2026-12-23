/* ==========================================================================
   TIDE LOG · 潮汐档案 — core.js
   Global engine: navigation, page transitions, particles, click FX,
   cursor companion, sound, toasts, reveal & helpers. No dependencies.
   ========================================================================== */
(function () {
  'use strict';

  var doc = document;
  var root = doc.documentElement;
  var body = doc.body;
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var finePointer = window.matchMedia('(pointer: fine)').matches;

  var PAGES = {
    home:    { no: '00', cn: '起点', en: 'HOME PORT',    file: 'index.html',   crumb: '00 · 起点' },
    about:   { no: '01', cn: '关于', en: 'PROFILE',      file: 'about.html',   crumb: '01 · 关于我' },
    skills:  { no: '02', cn: '能力', en: 'CAPABILITIES', file: 'skills.html',  crumb: '02 · 能力图谱' },
    journey: { no: '03', cn: '经历', en: 'JOURNEY',      file: 'journey.html', crumb: '03 · 成长经历' },
    works:   { no: '04', cn: '成果', en: 'WORKS',        file: 'works.html',   crumb: '04 · 个人成果' },
    goals:   { no: '05', cn: '目标', en: 'NORTH STAR',   file: 'goals.html',   crumb: '05 · 目标信条' },
    contact: { no: '06', cn: '联系', en: 'SIGNAL',       file: 'contact.html', crumb: '06 · 联系我' }
  };
  var PAGE = body.getAttribute('data-page') || 'home';
  var PAGE_KEYS = ['home', 'about', 'skills', 'journey', 'works', 'goals', 'contact'];
  var EMAIL = (window.TL_CONTENT && window.TL_CONTENT.profile && window.TL_CONTENT.profile.email) || 'liangaiyin@qq.com';
  var TRAIL_KEY = 'tidelog.trail.v1';
  var INDEX_URL = 'index.html';

  /* ------------------------------------------------------------------------
     Storage helper (safe on file:// and private mode)
     ------------------------------------------------------------------------ */
  var store = {
    get: function (key, fallback) {
      try {
        var raw = window.localStorage.getItem(key);
        return raw === null ? fallback : JSON.parse(raw);
      } catch (e) { return fallback; }
    },
    set: function (key, value) {
      try { window.localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
    },
    remove: function (key) {
      try { window.localStorage.removeItem(key); } catch (e) {}
    }
  };

  /* ------------------------------------------------------------------------
     Tiny DOM helpers
     ------------------------------------------------------------------------ */
  function $(sel, ctx) { return (ctx || doc).querySelector(sel); }
  function $$(sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); }
  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
  function rand(min, max) { return min + Math.random() * (max - min); }
  function pad(n, len) { return String(n).padStart(len || 2, '0'); }
  function normPath(p) {
    try { return decodeURIComponent(p).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase(); }
    catch (e) { return String(p).toLowerCase(); }
  }
  function fileFromUrl(url) {
    var clean = String(url).split('#')[0].split('?')[0];
    return clean.substring(clean.lastIndexOf('/') + 1).toLowerCase() || 'index.html';
  }
  function pageKeyFromUrl(url) {
    var f = fileFromUrl(url);
    for (var i = 0; i < PAGE_KEYS.length; i++) {
      if (PAGES[PAGE_KEYS[i]].file === f) return PAGE_KEYS[i];
    }
    return null;
  }

  /* ------------------------------------------------------------------------
     Sound (Web Audio API, generated on the fly — no audio files)
     ------------------------------------------------------------------------ */
  var sound = (function () {
    var ctx = null;
    var enabled = store.get('tidelog.sound', true) !== false;

    function ensure() {
      if (!enabled) return null;
      try {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        if (!ctx) ctx = new AC();
        if (ctx.state === 'suspended') ctx.resume();
        return ctx;
      } catch (e) { return null; }
    }
    function tone(c, freq, when, dur, type, vol) {
      var o = c.createOscillator();
      var g = c.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, when);
      g.gain.setValueAtTime(0.0001, when);
      g.gain.exponentialRampToValueAtTime(vol, when + 0.014);
      g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
      o.connect(g);
      g.connect(c.destination);
      o.start(when);
      o.stop(when + dur + 0.04);
    }
    function play(name) {
      if (!enabled) return;
      var c = ensure();
      if (!c) return;
      var now = c.currentTime + 0.01;
      try {
        if (name === 'click') {
          tone(c, 620, now, 0.055, 'triangle', 0.032);
        } else if (name === 'tick') {
          tone(c, 880, now, 0.075, 'sine', 0.042);
        } else if (name === 'error') {
          tone(c, 196, now, 0.16, 'square', 0.022);
          tone(c, 164.81, now + 0.09, 0.18, 'square', 0.018);
        } else if (name === 'success') {
          [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) {
            tone(c, f, now + i * 0.08, 0.22, 'triangle', 0.055);
          });
        } else if (name === 'alarm') {
          [783.99, 1046.5, 1318.51, 1046.5, 1318.51, 1567.98].forEach(function (f, i) {
            tone(c, f, now + i * 0.17, 0.46, 'sine', 0.105);
          });
          [392, 523.25, 659.25].forEach(function (f, i) {
            tone(c, f, now + i * 0.4, 0.52, 'triangle', 0.04);
          });
        } else if (name === 'remind') {
          [880, 1174.66, 880, 1174.66].forEach(function (f, i) {
            tone(c, f, now + i * 0.16, 0.32, 'triangle', 0.085);
          });
        }
      } catch (e) { /* audio is a nice-to-have, never break interactions */ }
    }
    function syncUI() {
      $$('[data-sound-toggle]').forEach(function (btn) {
        btn.classList.toggle('is-off', !enabled);
        btn.setAttribute('aria-pressed', String(enabled));
        if (btn.classList.contains('mm-sound')) btn.textContent = '音效：' + (enabled ? '开' : '关');
        var lab = $('.snd-label', btn);
        if (lab) lab.textContent = enabled ? 'SFX' : 'OFF';
        btn.setAttribute('title', enabled ? '关闭音效' : '开启音效');
      });
    }
    function setEnabled(v) {
      enabled = !!v;
      store.set('tidelog.sound', enabled);
      syncUI();
    }
    return {
      ensure: ensure,
      play: play,
      syncUI: syncUI,
      setEnabled: setEnabled,
      isEnabled: function () { return enabled; }
    };
  })();

  /* ------------------------------------------------------------------------
     Toast stack
     ------------------------------------------------------------------------ */
  function toast(message, opts) {
    opts = opts || {};
    var stack = $('#toast-stack');
    if (!stack) {
      stack = doc.createElement('div');
      stack.id = 'toast-stack';
      stack.className = 'toast-stack';
      stack.setAttribute('aria-live', 'polite');
      body.appendChild(stack);
    }
    var type = opts.type || 'success';
    var marks = { success: '✓', info: 'i', warn: '!', error: '×', remind: '!' };
    var el = doc.createElement('div');
    el.className = 'toast toast--' + type;
    el.setAttribute('role', type === 'remind' || type === 'warn' ? 'alert' : 'status');

    var mark = doc.createElement('span');
    mark.className = 'toast-mark';
    mark.setAttribute('aria-hidden', 'true');
    mark.textContent = marks[type] || '✓';

    var msg = doc.createElement('span');
    msg.className = 'toast-msg';
    msg.textContent = message;

    el.appendChild(mark);
    el.appendChild(msg);

    var timer = null;
    function dismiss() {
      if (timer) window.clearTimeout(timer);
      if (el.classList.contains('is-out')) return;
      el.classList.remove('is-in');
      el.classList.add('is-out');
      window.setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 280);
    }
    if (opts.actionLabel && typeof opts.onAction === 'function') {
      var act = doc.createElement('button');
      act.type = 'button';
      act.className = 'toast-action';
      act.textContent = opts.actionLabel;
      act.addEventListener('click', function () {
        try { opts.onAction(); } finally { dismiss(); }
      });
      el.appendChild(act);
    }

    stack.appendChild(el);
    while (stack.children.length > 4) stack.removeChild(stack.firstElementChild);
    window.requestAnimationFrame(function () { el.classList.add('is-in'); });
    timer = window.setTimeout(dismiss, opts.duration || (opts.actionLabel ? 5600 : 3400));
    return dismiss;
  }

  /* ------------------------------------------------------------------------
     Copy helper
     ------------------------------------------------------------------------ */
  function copyText(text) {
    return new Promise(function (resolve) {
      function fallback() {
        try {
          var ta = doc.createElement('textarea');
          ta.value = text;
          ta.setAttribute('readonly', '');
          ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
          body.appendChild(ta);
          ta.focus();
          ta.select();
          ta.setSelectionRange(0, ta.value.length);
          var ok = doc.execCommand('copy');
          body.removeChild(ta);
          resolve(!!ok);
        } catch (e) { resolve(false); }
      }
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(function () { resolve(true); }, fallback);
      } else {
        fallback();
      }
    });
  }

  /* ------------------------------------------------------------------------
     Background tide field — flow-field particles with constellation links
     ------------------------------------------------------------------------ */
  function initTideField() {
    var canvas = $('#tide-canvas');
    if (!canvas) return;
    var ctx = canvas.getContext('2d');
    var W = 0, H = 0, DPR = 1;
    var pts = [];
    var t = 0;
    var last = 0;
    var mouse = { x: -9999, y: -9999 };
    var prevScroll = window.pageYOffset || 0;

    var MODES = {
      home:    { angle: -0.32, curl: 0.95, speed: 0.62, link: 138, swirl: 0.00, center: null },
      about:   { angle: 0.55,  curl: 0.70, speed: 0.46, link: 126, swirl: 0.00, center: null },
      skills:  { angle: -1.15, curl: 1.10, speed: 0.56, link: 132, swirl: 0.46, center: [0.44, 0.46] },
      journey: { angle: 1.42,  curl: 0.65, speed: 0.52, link: 132, swirl: 0.00, center: null },
      works:   { angle: 0.05,  curl: 0.34, speed: 0.36, link: 108, swirl: 0.00, center: null },
      goals:   { angle: -0.72, curl: 0.95, speed: 0.56, link: 132, swirl: 0.24, center: [0.82, 0.3] },
      contact: { angle: 2.55,  curl: 0.80, speed: 0.48, link: 128, swirl: 0.00, center: null }
    };
    var mode = MODES[PAGE] || MODES.home;
    var LINK_RGB = ['20,20,15', '27,61,240', '255,74,28', '120,145,20'];

    function makeParticles() {
      var n;
      if (W < 760) n = Math.round(clamp(W * H / 15000, 28, 56));
      else n = Math.round(clamp(W * H / 14000, 60, 118));
      pts = [];
      for (var i = 0; i < n; i++) {
        var r = Math.random();
        var color = r < 0.52 ? 0 : r < 0.76 ? 1 : r < 0.9 ? 2 : 3;
        var roll = Math.random();
        var type = roll < 0.8 ? 0 : roll < 0.93 ? 1 : 2;
        pts.push({
          x: Math.random() * W,
          y: Math.random() * H,
          vx: rand(-0.5, 0.5),
          vy: rand(-0.5, 0.5),
          size: rand(1.1, 2.8),
          depth: rand(0.55, 1.35),
          color: color,
          type: type,
          seed: Math.random() * Math.PI * 2,
          phase: Math.random() * Math.PI * 2,
          alpha: rand(0.26, 0.54),
          spin: rand(-0.012, 0.012)
        });
      }
    }

    function resize() {
      W = window.innerWidth;
      H = window.innerHeight;
      DPR = Math.min(window.devicePixelRatio || 1, 1.75);
      canvas.width = Math.round(W * DPR);
      canvas.height = Math.round(H * DPR);
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      makeParticles();
      if (reduceMotion) drawStatic();
    }

    function update(dt, now) {
      var sy = window.pageYOffset || 0;
      var scrollDelta = sy - prevScroll;
      prevScroll = sy;
      scrollDelta = clamp(scrollDelta, -80, 80) * 0.045;

      for (var i = 0; i < pts.length; i++) {
        var p = pts[i];
        var a = mode.angle +
          Math.sin(p.x * 0.0021 + t * 0.00022 * p.depth + p.seed) * mode.curl * 1.25 +
          Math.cos(p.y * 0.0024 - t * 0.00018 + p.seed * 0.7) * mode.curl * 0.95;
        p.vx += Math.cos(a) * 0.052 * mode.speed * dt;
        p.vy += Math.sin(a) * 0.052 * mode.speed * dt;

        if (mode.center) {
          var cx = W * mode.center[0], cy = H * mode.center[1];
          var ox = p.x - cx, oy = p.y - cy;
          var od = Math.sqrt(ox * ox + oy * oy) + 60;
          var pull = mode.swirl * 0.055 / (1 + od / 520);
          p.vx += (-oy / od) * pull * dt;
          p.vy += (ox / od) * pull * dt;
        }

        var dx = p.x - mouse.x, dy = p.y - mouse.y;
        var d2 = dx * dx + dy * dy;
        if (d2 < 190 * 190) {
          var d = Math.sqrt(d2) + 0.01;
          var f = 1 - d / 190;
          p.vx += ((-dy / d) * 0.3 * mode.speed + (dx / d) * 0.08) * f * dt;
          p.vy += ((dx / d) * 0.3 * mode.speed + (dy / d) * 0.08) * f * dt;
        }

        p.vx *= Math.pow(0.956, dt);
        p.vy *= Math.pow(0.956, dt);
        p.x += p.vx * p.depth * dt;
        p.y += (p.vy * p.depth - scrollDelta * p.depth) * dt;
        p.phase += p.spin * dt;

        var m = 30;
        if (p.x < -m) p.x = W + m; else if (p.x > W + m) p.x = -m;
        if (p.y < -m) p.y = H + m; else if (p.y > H + m) p.y = -m;
      }
    }

    function draw() {
      ctx.clearRect(0, 0, W, H);

      // constellation links
      var linkD = mode.link;
      var linkD2 = linkD * linkD;
      ctx.lineWidth = 1;
      for (var i = 0; i < pts.length; i++) {
        var p = pts[i];
        for (var j = i + 1; j < pts.length; j++) {
          var q = pts[j];
          var dx = p.x - q.x, dy = p.y - q.y;
          var d2 = dx * dx + dy * dy;
          if (d2 < linkD2) {
            var alpha = (1 - Math.sqrt(d2) / linkD) * 0.34 * Math.min(p.depth, q.depth);
            if (alpha < 0.015) continue;
            ctx.strokeStyle = 'rgba(' + LINK_RGB[p.color] + ',' + alpha.toFixed(3) + ')';
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(q.x, q.y);
            ctx.stroke();
          }
        }
      }

      // particles
      for (var k = 0; k < pts.length; k++) {
        var pt = pts[k];
        var a = pt.alpha * (0.68 + 0.32 * Math.sin(pt.phase + t * 0.0022 * pt.depth));
        if (a <= 0) continue;
        var col = ['#14140f', '#1b3df0', '#ff4a1c', '#7d9420'][pt.color];
        var s = pt.size * (0.72 + pt.depth * 0.35);
        ctx.globalAlpha = clamp(a, 0, 1);
        if (pt.type === 0) {
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, s, 0, Math.PI * 2);
          ctx.fill();
        } else if (pt.type === 1) {
          ctx.strokeStyle = col;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, s * 1.7, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.strokeStyle = col;
          ctx.lineWidth = 1.4;
          var l = s * 1.9;
          ctx.beginPath();
          ctx.moveTo(pt.x - l, pt.y);
          ctx.lineTo(pt.x + l, pt.y);
          ctx.moveTo(pt.x, pt.y - l);
          ctx.lineTo(pt.x, pt.y + l);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    }

    function drawStatic() {
      ctx.clearRect(0, 0, W, H);
      draw();
    }

    function frame(now) {
      var dt = clamp((now - last) / 16.667, 0.05, 2.2) || 1;
      last = now;
      t = now;
      update(dt, now);
      draw();
      window.requestAnimationFrame(frame);
    }

    window.addEventListener('resize', function () {
      window.clearTimeout(resize._t);
      resize._t = window.setTimeout(resize, 140);
    });
    if (finePointer) {
      window.addEventListener('pointermove', function (e) {
        if (e.pointerType && e.pointerType !== 'mouse') return;
        mouse.x = e.clientX;
        mouse.y = e.clientY;
      }, { passive: true });
      doc.addEventListener('pointerleave', function () { mouse.x = -9999; mouse.y = -9999; });
    }

    resize();
    if (!reduceMotion) {
      last = performance.now();
      window.requestAnimationFrame(frame);
    }
  }

  /* ------------------------------------------------------------------------
     Foreground FX — click bursts, ripples, cursor trail
     ------------------------------------------------------------------------ */
  var fx = (function () {
    var canvas = doc.createElement('canvas');
    canvas.id = 'fx-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    // canvas element is expected in HTML; create fallback if missing
    var existing = $('#fx-canvas');
    if (!existing) {
      body.insertBefore(canvas, body.firstChild);
    } else {
      canvas = existing;
    }
    var ctx = canvas.getContext('2d');
    var W = 0, H = 0, DPR = 1;
    var parts = [];
    var rings = [];
    var running = false;
    var lastTime = 0;
    var COLORS = ['#ff4a1c', '#1b3df0', '#14140f', '#a9c414', '#ffc52e'];

    function resize() {
      W = window.innerWidth;
      H = window.innerHeight;
      DPR = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(W * DPR);
      canvas.height = Math.round(H * DPR);
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    }
    resize();
    window.addEventListener('resize', resize);

    function kick() {
      if (running) return;
      running = true;
      lastTime = performance.now();
      window.requestAnimationFrame(loop);
    }

    function puff(x, y, opt) {
      opt = opt || {};
      if (reduceMotion && !opt.force) {
        // reduced motion: only a single soft ripple, no confetti storm
        rings.push({ x: x, y: y, r: 4, max: 26, life: 1, decay: 0.07, color: opt.ringColor || '#ff4a1c', width: 2 });
        kick();
        return;
      }
      var count = opt.count == null ? 18 : opt.count;
      var colors = opt.colors || COLORS;
      var power = opt.power == null ? 1 : opt.power;
      var spread = opt.spread == null ? Math.PI * 2 : opt.spread;
      var baseAngle = opt.angle == null ? 0 : opt.angle;
      var gravity = opt.gravity == null ? 0.16 : opt.gravity;
      var upBias = opt.upBias || 0;
      for (var i = 0; i < count; i++) {
        var ang = baseAngle + (Math.random() - 0.5) * spread;
        var v = rand(2.0, 7.0) * power;
        var roll = Math.random();
        var type = roll < 0.5 ? 'dot' : roll < 0.74 ? 'ring' : roll < 0.9 ? 'square' : 'tri';
        parts.push({
          x: x, y: y,
          vx: Math.cos(ang) * v,
          vy: Math.sin(ang) * v - upBias,
          gravity: gravity,
          drag: rand(0.962, 0.982),
          life: 1,
          decay: rand(0.013, 0.027),
          size: rand(2.2, 5.6) * (opt.size || 1),
          color: colors[Math.floor(Math.random() * colors.length)],
          type: type,
          rot: Math.random() * Math.PI * 2,
          vr: rand(-0.28, 0.28)
        });
      }
      rings.push({
        x: x, y: y, r: 4,
        max: Math.max(8, (opt.ringMax == null ? 34 : opt.ringMax) + Math.random() * 18),
        life: 1, decay: opt.ringDecay || 0.05,
        color: opt.ringColor || '#ff4a1c',
        width: opt.ringWidth || 2.2
      });
      if (parts.length > 520) parts.splice(0, parts.length - 520);
      if (rings.length > 16) rings.splice(0, rings.length - 16);
      kick();
    }

    function trail(x, y) {
      if (reduceMotion) return;
      parts.push({
        x: x + rand(-2, 2), y: y + rand(-2, 2),
        vx: rand(-0.5, 0.5), vy: rand(-0.7, 0.2),
        gravity: -0.006, drag: 0.958,
        life: 1, decay: rand(0.04, 0.075),
        size: rand(1.2, 2.8),
        color: Math.random() < 0.55 ? '#14140f' : (Math.random() < 0.5 ? '#ff4a1c' : '#1b3df0'),
        type: Math.random() < 0.22 ? 'ring' : 'dot',
        rot: 0, vr: 0
      });
      if (parts.length > 520) parts.splice(0, parts.length - 520);
      kick();
    }

    function loop(now) {
      var dt = clamp((now - lastTime) / 16.667, 0.05, 2.4) || 1;
      lastTime = now;
      ctx.clearRect(0, 0, W, H);
      if (!parts.length && !rings.length) {
        running = false;
        return;
      }
      // ripples
      for (var r = rings.length - 1; r >= 0; r--) {
        var ring = rings[r];
        ring.r += (ring.max - ring.r) * 0.17 * dt;
        ring.life -= ring.decay * dt;
        if (ring.life <= 0) { rings.splice(r, 1); continue; }
        ctx.save();
        ctx.globalAlpha = Math.max(0, ring.life) * 0.72;
        ctx.strokeStyle = ring.color;
        ctx.lineWidth = Math.max(0.5, ring.width * ring.life);
        ctx.beginPath();
        ctx.arc(ring.x, ring.y, ring.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      // particles
      for (var i = parts.length - 1; i >= 0; i--) {
        var p = parts[i];
        p.vy += p.gravity * dt;
        p.vx *= Math.pow(p.drag, dt);
        p.vy *= Math.pow(p.drag, dt);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        p.life -= p.decay * dt;
        if (p.life <= 0 || p.y > H + 40 || p.y < -80 || p.x < -80 || p.x > W + 80) {
          parts.splice(i, 1);
          continue;
        }
        var alpha = clamp(p.life * 1.45, 0, 1);
        var s = p.size * (0.5 + p.life * 0.6);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.strokeStyle = p.color;
        if (p.type === 'dot') {
          ctx.beginPath();
          ctx.arc(0, 0, s * 0.56, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.type === 'ring') {
          ctx.lineWidth = Math.max(1.2, s * 0.34);
          ctx.beginPath();
          ctx.arc(0, 0, s, 0, Math.PI * 2);
          ctx.stroke();
        } else if (p.type === 'square') {
          ctx.fillRect(-s * 0.58, -s * 0.58, s * 1.16, s * 1.16);
        } else {
          ctx.beginPath();
          ctx.moveTo(0, -s * 0.9);
          ctx.lineTo(s * 0.9, s * 0.72);
          ctx.lineTo(-s * 0.9, s * 0.72);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }
      window.requestAnimationFrame(loop);
    }

    return { puff: puff, trail: trail, canvas: canvas };
  })();

  /* ------------------------------------------------------------------------
     Cursor companion
     ------------------------------------------------------------------------ */
  function initCursor() {
    if (!finePointer) return;
    root.classList.add('has-cursor');

    var ring = doc.createElement('div');
    ring.className = 'cursor-ring';
    ring.setAttribute('aria-hidden', 'true');
    var dot = doc.createElement('div');
    dot.className = 'cursor-dot';
    dot.setAttribute('aria-hidden', 'true');
    var label = doc.createElement('div');
    label.className = 'cursor-label';
    label.setAttribute('aria-hidden', 'true');
    body.appendChild(ring);
    body.appendChild(dot);
    body.appendChild(label);

    var x = window.innerWidth / 2, y = window.innerHeight / 2;
    var rx = x, ry = y;
    var lastTrail = 0;
    var lastX = x, lastY = y;

    function loop() {
      rx += (x - rx) * 0.2;
      ry += (y - ry) * 0.2;
      ring.style.transform = 'translate3d(' + rx.toFixed(2) + 'px,' + ry.toFixed(2) + 'px,0)';
      window.requestAnimationFrame(loop);
    }
    window.requestAnimationFrame(loop);

    doc.addEventListener('pointermove', function (e) {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      x = e.clientX;
      y = e.clientY;
      dot.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
      label.style.transform = 'translate3d(' + (x + 4) + 'px,' + (y + 2) + 'px,0)';
      var now = performance.now();
      var moved = Math.abs(x - lastX) + Math.abs(y - lastY);
      if (now - lastTrail > 36 && moved > 2 && !doc.body.classList.contains('modal-open')) {
        lastTrail = now;
        fx.trail(x, y);
      }
      lastX = x; lastY = y;
    }, { passive: true });

    var INTERACTIVE = 'a, button, summary, label, [role="button"], .skill-node, .bucket-item, .tag-chip, .reason, .mode-btn';
    var TEXTFIELD = 'input[type="text"], input[type="email"], input[type="datetime-local"], textarea, select';

    doc.addEventListener('pointerover', function (e) {
      var t = e.target;
      if (!(t instanceof Element)) return;
      var field = t.closest(TEXTFIELD);
      if (field) {
        root.classList.add('is-hovering-text');
        root.classList.remove('is-hovering');
        label.textContent = '';
        label.style.opacity = '0';
        return;
      }
      var el = t.closest(INTERACTIVE);
      if (el) {
        root.classList.add('is-hovering');
        root.classList.remove('is-hovering-text');
        var carrier = el.closest('[data-cursor]') || el.querySelector('[data-cursor]');
        var txt = (carrier && carrier.getAttribute('data-cursor')) || '';
        label.textContent = txt;
        label.style.opacity = txt ? '1' : '0';
      } else {
        root.classList.remove('is-hovering', 'is-hovering-text');
        label.textContent = '';
        label.style.opacity = '0';
      }
    });
    doc.addEventListener('pointerleave', function () {
      root.classList.remove('is-hovering', 'is-hovering-text');
      label.style.opacity = '0';
    });
    doc.addEventListener('pointerdown', function () { root.classList.add('is-pressed'); }, { passive: true });
    doc.addEventListener('pointerup', function () { root.classList.remove('is-pressed'); }, { passive: true });
    doc.addEventListener('pointercancel', function () { root.classList.remove('is-pressed'); }, { passive: true });
  }

  /* ------------------------------------------------------------------------
     Global pointer feedback (works on every page & inside overlays)
     ------------------------------------------------------------------------ */
  function initPointerFX() {
    var INTERACTIVE = 'a, button, summary, label, [role="button"], input[type="checkbox"], input[type="radio"], .tag-chip, .skill-node, .bucket-item, .reason, .mode-btn, .work-card';
    var TYPING = 'input[type="text"], input[type="email"], input[type="datetime-local"], input[type="number"], textarea, select';

    doc.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      sound.ensure();
      var target = e.target instanceof Element ? e.target : null;
      if (!target) return;
      var typing = target.closest(TYPING);
      if (typing) return;
      var interactive = target.closest(INTERACTIVE);
      if (interactive) {
        fx.puff(e.clientX, e.clientY, { count: 24, power: 1.04, ringMax: 36 });
        if (!target.closest('[data-sound-toggle]')) sound.play('click');
      } else {
        fx.puff(e.clientX, e.clientY, { count: 12, power: 0.8, ringMax: 24, ringColor: '#14140f' });
      }
    }, { passive: true });
  }

  /* ------------------------------------------------------------------------
     Page curtain + internal link interception + back buttons
     ------------------------------------------------------------------------ */
  var curtain = null;
  var leaving = false;

  function setCurtainContent(key) {
    if (!curtain) return;
    var p = PAGES[key];
    if (!p) return;
    var no = $('.curtain-no', curtain);
    var nm = $('.curtain-name', curtain);
    if (no) no.textContent = 'CH.' + p.no + ' / ' + p.en;
    if (nm) nm.textContent = p.cn + ' · ' + p.en;
  }

  function initCurtain() {
    if (reduceMotion) return;
    curtain = doc.createElement('div');
    curtain.className = 'page-curtain is-entering';
    curtain.id = 'page-curtain';
    curtain.setAttribute('aria-hidden', 'true');
    curtain.innerHTML = '<div class="curtain-core"><div class="curtain-no"></div><div class="curtain-name"></div><div class="curtain-line"></div></div>';
    body.appendChild(curtain);
    setCurtainContent(PAGE);
    // force style flush, then slide the curtain up off-screen
    void curtain.offsetWidth;
    window.requestAnimationFrame(function () {
      window.requestAnimationFrame(function () {
        if (!curtain || leaving) return;
        curtain.classList.remove('is-entering');
      });
    });
  }

  function transitionTo(url) {
    if (leaving) return;
    leaving = true;
    if (reduceMotion || !curtain) {
      window.location.href = url;
      return;
    }
    var key = pageKeyFromUrl(url);
    if (key) setCurtainContent(key);
    curtain.classList.remove('is-entering');
    curtain.classList.add('is-leaving');
    window.setTimeout(function () { window.location.href = url; }, 400);
  }

  function scrollToHash(hash, behavior) {
    if (!hash) return;
    var el;
    try { el = doc.querySelector(hash); } catch (e) { el = null; }
    if (el) el.scrollIntoView({ behavior: behavior || (reduceMotion ? 'auto' : 'smooth'), block: 'start' });
  }

  function initNavigation() {
    doc.addEventListener('click', function (e) {
      var anchor = e.target instanceof Element ? e.target.closest('a[href]') : null;
      if (!anchor) return;
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (anchor.target && anchor.target !== '_self') return;
      if (anchor.hasAttribute('download')) return;
      var raw = anchor.getAttribute('href');
      if (!raw || /^(mailto:|tel:|javascript:|data:)/i.test(raw)) return;
      var url;
      try { url = new URL(anchor.href, window.location.href); } catch (err) { return; }
      if (url.origin !== window.location.origin) return;

      if (raw.charAt(0) === '#') {
        e.preventDefault();
        closeMenu();
        scrollToHash(raw);
        try { window.history.replaceState(null, '', raw); } catch (err) {}
        return;
      }
      var same = normPath(url.pathname) === normPath(window.location.pathname);
      if (same) {
        e.preventDefault();
        closeMenu();
        if (url.hash) {
          scrollToHash(url.hash);
          try { window.history.replaceState(null, '', url.hash); } catch (err) {}
        } else {
          window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
        }
        return;
      }
      e.preventDefault();
      closeMenu();
      transitionTo(url.href);
    });

    window.addEventListener('pageshow', function (e) {
      if (e.persisted) {
        leaving = false;
        if (curtain) {
          curtain.style.transition = 'none';
          curtain.classList.remove('is-leaving', 'is-entering');
          curtain.style.transform = 'translateY(-101%)';
          void curtain.offsetWidth;
          curtain.style.transition = '';
          curtain.style.transform = '';
        }
      }
    });

    if (window.location.hash) {
      window.setTimeout(function () { scrollToHash(window.location.hash, 'auto'); }, 180);
    }
  }

  /* trail of visited pages (for a dependable "back" on file:// too) */
  function trailKey() { return window.location.href.split('#')[0]; }

  function pushTrail() {
    var trail = store.get(TRAIL_KEY, []);
    if (!Array.isArray(trail)) trail = [];
    var cur = trailKey();
    var idx = trail.indexOf(cur);
    if (idx >= 0) {
      trail = trail.slice(0, idx + 1);
    } else {
      trail.push(cur);
    }
    if (trail.length > 30) trail = trail.slice(trail.length - 30);
    store.set(TRAIL_KEY, trail);
  }

  function goBack() {
    if (leaving) return;
    var trail = store.get(TRAIL_KEY, []);
    if (!Array.isArray(trail)) trail = [];
    var cur = trailKey();
    var idx = trail.lastIndexOf(cur);
    if (idx >= 0) trail = trail.slice(0, idx + 1);
    else trail.push(cur);

    if (trail.length > 1) {
      var prev = trail[trail.length - 2];
      store.set(TRAIL_KEY, trail.slice(0, trail.length - 1));
      transitionTo(prev);
      return;
    }
    store.set(TRAIL_KEY, trail);
    if (PAGE !== 'home') {
      transitionTo(INDEX_URL);
      return;
    }
    toast('这里就是第一页啦，没有更早的记录。', { type: 'info' });
    sound.play('tick');
    var page = $('.page');
    if (page && !reduceMotion) {
      page.classList.remove('shake');
      void page.offsetWidth;
      page.classList.add('shake');
      window.setTimeout(function () { page.classList.remove('shake'); }, 500);
    }
  }

  /* ------------------------------------------------------------------------
     Mobile menu
     ------------------------------------------------------------------------ */
  var menuEl = null;
  var menuOpenBtn = null;
  function openMenu() {
    if (!menuEl) return;
    menuEl.classList.add('is-open');
    menuEl.setAttribute('aria-hidden', 'false');
    body.classList.add('menu-open');
    if (menuOpenBtn) menuOpenBtn.setAttribute('aria-expanded', 'true');
    var closeBtn = $('#menu-close', menuEl);
    if (closeBtn) closeBtn.focus({ preventScroll: true });
  }
  function closeMenu(returnFocus) {
    if (!menuEl || !menuEl.classList.contains('is-open')) return;
    menuEl.classList.remove('is-open');
    menuEl.setAttribute('aria-hidden', 'true');
    body.classList.remove('menu-open');
    if (menuOpenBtn) {
      menuOpenBtn.setAttribute('aria-expanded', 'false');
      if (returnFocus) menuOpenBtn.focus({ preventScroll: true });
    }
  }
  function initMenu() {
    menuEl = $('#mobile-menu');
    menuOpenBtn = $('#menu-open');
    if (!menuEl || !menuOpenBtn) return;
    menuOpenBtn.addEventListener('click', openMenu);
    var closeBtn = $('#menu-close');
    if (closeBtn) closeBtn.addEventListener('click', function () { closeMenu(true); });
    doc.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeMenu(true);
    });
  }

  /* ------------------------------------------------------------------------
     Global button bindings: back, copy email, to-top, sound
     ------------------------------------------------------------------------ */
  function initGlobalButtons() {
    doc.addEventListener('click', function (e) {
      var t = e.target instanceof Element ? e.target : null;
      if (!t) return;

      var back = t.closest('[data-back]');
      if (back) {
        e.preventDefault();
        closeMenu();
        goBack();
        return;
      }

      var copyBtn = t.closest('[data-copy-email]');
      if (copyBtn) {
        e.preventDefault();
        var email = copyBtn.getAttribute('data-copy-email') || EMAIL;
        copyText(email).then(function (ok) {
          if (ok) {
            toast('邮箱已复制：' + email, { type: 'success' });
            sound.play('success');
            if (e.clientX || e.clientY) fx.puff(e.clientX, e.clientY, { count: 16, power: 0.9, ringMax: 30 });
          } else {
            toast('复制没成功，请手动选择：' + email, { type: 'warn' });
            sound.play('error');
          }
        });
        return;
      }

      var topBtn = t.closest('[data-to-top]');
      if (topBtn) {
        e.preventDefault();
        closeMenu();
        window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
        return;
      }

      var snd = t.closest('[data-sound-toggle]');
      if (snd) {
        e.preventDefault();
        var next = !sound.isEnabled();
        sound.setEnabled(next);
        if (next) sound.play('success');
        toast(next ? '音效已开启' : '音效已关闭', { type: 'info', duration: 1600 });
        return;
      }
    });
  }

  /* ------------------------------------------------------------------------
     Clock labels
     ------------------------------------------------------------------------ */
  function initClock() {
    var todayEls = $$('[data-today]');
    var clockEls = $$('[data-clock]');
    if (!todayEls.length && !clockEls.length) return;
    function tick() {
      var d = new Date();
      var date = d.getFullYear() + '.' + pad(d.getMonth() + 1) + '.' + pad(d.getDate());
      todayEls.forEach(function (el) { el.textContent = date; });
      if (clockEls.length) {
        var time = pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
        clockEls.forEach(function (el) { el.textContent = date + ' / ' + time; });
      }
    }
    tick();
    window.setInterval(tick, 1000);
  }

  /* ------------------------------------------------------------------------
     Scroll reveal & count-up
     ------------------------------------------------------------------------ */
  function animateCount(el) {
    if (el.dataset.counted === '1') return;
    el.dataset.counted = '1';
    var target = parseFloat(el.getAttribute('data-count'));
    if (isNaN(target)) return;
    var decimals = parseInt(el.getAttribute('data-decimals') || '0', 10);
    var padLen = parseInt(el.getAttribute('data-pad') || '0', 10);
    var prefix = el.getAttribute('data-prefix') || '';
    var suffix = el.getAttribute('data-suffix') || '';
    var start = null;
    var dur = 1250;
    function format(v) {
      var s = v.toFixed(decimals);
      if (padLen > 0) s = s.padStart(padLen, '0');
      return prefix + s + suffix;
    }
    if (reduceMotion) { el.textContent = format(target); return; }
    function step(now) {
      if (start === null) start = now;
      var p = clamp((now - start) / dur, 0, 1);
      var eased = 1 - Math.pow(1 - p, 3);
      el.textContent = format(target * eased);
      if (p < 1) window.requestAnimationFrame(step);
    }
    window.requestAnimationFrame(step);
  }

  function initReveal() {
    var els = $$('[data-reveal]');
    var counters = $$('[data-count]');
    if (reduceMotion || !('IntersectionObserver' in window)) {
      els.forEach(function (el) { el.classList.add('in-view'); });
      counters.forEach(animateCount);
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('in-view');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.1, rootMargin: '0px 0px -6% 0px' });
    els.forEach(function (el) { io.observe(el); });

    var cio = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          animateCount(entry.target);
          cio.unobserve(entry.target);
        }
      });
    }, { threshold: 0.35 });
    counters.forEach(function (el) { cio.observe(el); });
  }

  /* ------------------------------------------------------------------------
     Init
     ------------------------------------------------------------------------ */
  function init() {
    sound.syncUI();
    pushTrail();
    initCurtain();
    initNavigation();
    initMenu();
    initGlobalButtons();
    initClock();
    initTideField();
    initPointerFX();
    initCursor();
    initReveal();

    // Replace any "…" year placeholders in footers with the live year if marked
    $$('[data-year]').forEach(function (el) { el.textContent = new Date().getFullYear(); });
  }

  // Public API for pages.js and works.js
  window.TideLog = {
    PAGE: PAGE,
    PAGES: PAGES,
    EMAIL: EMAIL,
    store: store,
    toast: toast,
    sound: sound,
    fx: fx,
    copyText: copyText,
    goBack: goBack,
    transitionTo: transitionTo,
    closeMenu: closeMenu,
    scrollToHash: scrollToHash,
    clamp: clamp,
    rand: rand,
    pad: pad,
    reduceMotion: reduceMotion
  };

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init);
  else init();
})();
