/* ==========================================================================
   TIDE LOG · 潮汐档案 — pages.js
   Page-specific interactions: 3D tide sphere, radar, tag cloud,
   skill constellation, journey progress, compass, countdown, bucket list,
   contact postcard & mail composer.
   ========================================================================== */
(function () {
  'use strict';

  var doc = document;
  var TL = window.TideLog;
  if (!TL) return;

  var $ = function (s, c) { return (c || doc).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || doc).querySelectorAll(s)); };
  var reduce = TL.reduceMotion;
  var clamp = TL.clamp;
  var pad = TL.pad;

  function rafLoop(fn) {
    var id = null;
    function step(now) { fn(now); id = window.requestAnimationFrame(step); }
    id = window.requestAnimationFrame(step);
    return { stop: function () { if (id) window.cancelAnimationFrame(id); } };
  }

  /* ========================================================================
     00 · HOME — role rotator, live clock, 3D particle sphere
     ======================================================================== */
  function initRoles() {
    var el = $('#role-text');
    if (!el) return;
    var roles = (window.TL_CONTENT && window.TL_CONTENT.profile && window.TL_CONTENT.profile.roles) || [];
    roles = roles.filter(function (r) { return String(r || '').trim(); });
    if (!roles.length) roles = ['数字经济2501班学生'];
    el.textContent = roles[0];
    var idx = 0;
    var busy = false;
    window.setInterval(function () {
      if (busy || doc.hidden) return;
      busy = true;
      idx = (idx + 1) % roles.length;
      el.classList.remove('is-in');
      el.classList.add('is-out');
      window.setTimeout(function () {
        el.textContent = roles[idx];
        el.classList.remove('is-out');
        el.classList.add('is-in');
        void el.offsetWidth;
        window.requestAnimationFrame(function () {
          el.classList.remove('is-in');
          window.setTimeout(function () { busy = false; }, 300);
        });
      }, 230);
    }, 2700);
  }

  function initSphere() {
    var stage = $('#orb-stage');
    var canvas = $('#sphere-canvas');
    if (!stage || !canvas) return;
    var ctx = canvas.getContext('2d');
    var W = 0, H = 0, DPR = 1, cxp = 0, cyp = 0, R = 0;
    var yaw = 0.6, pitch = -0.24, targetPitch = -0.24, yawSpeed = 0.0032;
    var dragging = false, dragStart = null, lastDragX = 0, moved = 0;
    var pulseStart = -9999;
    var visible = true;
    var loop = null;

    var SPHERE_COLORS = ['#f2ecdf', '#f2ecdf', '#f2ecdf', '#f2ecdf', '#f2ecdf', '#f2ecdf', '#f2ecdf', '#ff4a1c', '#ff4a1c', '#d3ef3f', '#ffc52e', '#a9bcff'];
    var pts = [];
    var wires = [];
    var N = 430;
    var ga = Math.PI * (3 - Math.sqrt(5));
    var i;

    for (i = 0; i < N; i++) {
      var y = 1 - (i / (N - 1)) * 2;
      var rr = Math.sqrt(Math.max(0, 1 - y * y));
      var th = ga * i;
      var rj = 1 + (Math.random() - 0.5) * 0.03;
      pts.push({
        x: Math.cos(th) * rr * rj,
        y: y * rj,
        z: Math.sin(th) * rr * rj,
        color: SPHERE_COLORS[Math.floor(Math.random() * SPHERE_COLORS.length)],
        size: 0.8 + Math.random() * 1.5,
        phase: Math.random() * Math.PI * 2,
        orbit: false,
        big: Math.random() < 0.035
      });
    }
    // two tilted orbit rings
    var ringDefs = [{ count: 86, rad: 1.36, tilt: -0.5, colorA: '#d3ef3f', colorB: '#f2ecdf' }, { count: 58, rad: 1.62, tilt: 0.62, colorA: '#ff4a1c', colorB: '#ffc52e' }];
    ringDefs.forEach(function (def) {
      var ct = Math.cos(def.tilt), st = Math.sin(def.tilt);
      for (var k = 0; k < def.count; k++) {
        var a = (k / def.count) * Math.PI * 2 + def.tilt;
        var lx = Math.cos(a) * def.rad;
        var lz = Math.sin(a) * def.rad;
        pts.push({
          x: lx,
          y: -lz * st,
          z: lz * ct,
          color: k % 4 === 0 ? def.colorA : def.colorB,
          size: 0.9 + Math.random() * 1.3,
          phase: Math.random() * Math.PI * 2,
          orbit: true,
          big: false
        });
      }
    });
    // wireframe: latitudes + longitudes
    function addWire(pts3) { wires.push(pts3); }
    for (var lat = -2; lat <= 2; lat++) {
      var phi = (lat / 3) * (Math.PI / 2) + 0.32; // avoid exact poles overlapping
      if (Math.abs(phi) > 1.42) continue;
      var cy = Math.sin(phi);
      var cr = Math.cos(phi);
      var ring1 = [];
      for (var s = 0; s <= 44; s++) {
        var aa = (s / 44) * Math.PI * 2;
        ring1.push([Math.cos(aa) * cr, cy, Math.sin(aa) * cr]);
      }
      addWire(ring1);
    }
    for (var lon = 0; lon < 6; lon++) {
      var off = (lon / 6) * Math.PI;
      var ring2 = [];
      for (var t = 0; t <= 44; t++) {
        var bb = (t / 44) * Math.PI * 2;
        ring2.push([Math.cos(bb) * Math.cos(off), Math.sin(bb), Math.cos(bb) * Math.sin(off)]);
      }
      addWire(ring2);
    }

    function resize() {
      var rect = stage.getBoundingClientRect();
      if (rect.width < 10) return;
      W = rect.width;
      H = rect.height;
      DPR = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(W * DPR);
      canvas.height = Math.round(H * DPR);
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      cxp = W / 2;
      cyp = H / 2;
      R = Math.min(W, H) * 0.335;
      if (reduce) draw(performance.now());
    }

    function projectPoint(px, py, pz, pulse, now) {
      var cyaw = Math.cos(yaw), syaw = Math.sin(yaw);
      var x1 = px * cyaw - pz * syaw;
      var z1 = px * syaw + pz * cyaw;
      var cp = Math.cos(pitch), sp = Math.sin(pitch);
      var y2 = py * cp - z1 * sp;
      var z2 = py * sp + z1 * cp;
      var expand = 1 + pulse * 0.13;
      var persp = 3.4 / (3.4 + z2 * 0.62);
      return {
        x: cxp + x1 * expand * R * persp,
        y: cyp + y2 * expand * R * persp,
        z: z2,
        depth: clamp((1 - z2 / 1.45) / 2, 0, 1)
      };
    }

    function draw(now) {
      ctx.clearRect(0, 0, W, H);
      // soft glow behind the sphere
      var grd = ctx.createRadialGradient(cxp, cyp, R * 0.15, cxp, cyp, R * 1.55);
      grd.addColorStop(0, 'rgba(255,255,255,0.16)');
      grd.addColorStop(0.55, 'rgba(160,185,255,0.06)');
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.arc(cxp, cyp, R * 1.6, 0, Math.PI * 2);
      ctx.fill();

      var pt = now - pulseStart;
      var pulse = (pt >= 0 && pt < 950) ? Math.sin((pt / 950) * Math.PI) * (1 - (pt / 950) * 0.25) : 0;

      // wireframe
      ctx.lineWidth = 0.8;
      for (var w = 0; w < wires.length; w++) {
        var wire = wires[w];
        ctx.beginPath();
        for (var q = 0; q < wire.length; q++) {
          var pr = projectPoint(wire[q][0], wire[q][1], wire[q][2], pulse, now);
          if (q === 0) ctx.moveTo(pr.x, pr.y); else ctx.lineTo(pr.x, pr.y);
        }
        ctx.strokeStyle = 'rgba(242,236,223,0.2)';
        ctx.stroke();
      }

      // projected & depth sorted points
      var arr = [];
      for (var k = 0; k < pts.length; k++) {
        var p = pts[k];
        var proj = projectPoint(p.x, p.y, p.z, pulse, now);
        proj.p = p;
        arr.push(proj);
      }
      arr.sort(function (a, b) { return b.z - a.z; });

      for (var m = 0; m < arr.length; m++) {
        var o = arr[m];
        var po = o.p;
        var shimmer = 0.72 + 0.28 * Math.sin(now * 0.002 + po.phase);
        var alpha = (0.25 + o.depth * 0.75) * shimmer;
        var rad = (po.orbit ? 1.05 : 0.95) * po.size * (0.65 + o.depth * 0.95) + (po.big ? 1.3 : 0);
        ctx.globalAlpha = clamp(alpha, 0, 1);
        ctx.fillStyle = po.color;
        ctx.beginPath();
        ctx.arc(o.x, o.y, rad, 0, Math.PI * 2);
        ctx.fill();
        if (po.big) {
          ctx.globalAlpha = clamp(alpha * 0.35, 0, 1);
          ctx.strokeStyle = po.color;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(o.x, o.y, rad + 4 + Math.sin(now * 0.003 + po.phase) * 1.2, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    }

    function frame(now) {
      if (!visible) return;
      if (!dragging) {
        yaw += yawSpeed;
        pitch += (targetPitch - pitch) * 0.055;
      }
      draw(now);
    }

    function startLoop() {
      if (reduce) { draw(performance.now()); return; }
      if (loop) loop.stop();
      loop = rafLoop(frame);
    }

    resize();
    if ('ResizeObserver' in window) {
      new ResizeObserver(function () { resize(); }).observe(stage);
    } else {
      window.addEventListener('resize', resize);
    }
    if ('IntersectionObserver' in window && !reduce) {
      new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { visible = en.isIntersecting; });
      }, { threshold: 0.02 }).observe(stage);
    }
    startLoop();

    function pulseAt(e) {
      pulseStart = performance.now();
      yawSpeed = 0.008;
      window.setTimeout(function () { yawSpeed = 0.0032; }, 420);
      if (e && typeof e.clientX === 'number') {
        TL.fx.puff(e.clientX, e.clientY, {
          count: 26, power: 1.1, ringMax: 44,
          colors: ['#f2ecdf', '#d3ef3f', '#ff4a1c', '#1c3ff0', '#ffc52e', '#a9bcff']
        });
      }
    }

    stage.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      dragging = true;
      moved = 0;
      dragStart = { x: e.clientX, y: e.clientY, yaw: yaw, pitch: pitch };
      lastDragX = e.clientX;
      try { stage.setPointerCapture(e.pointerId); } catch (err) {}
      pulseAt(e);
      TL.sound.ensure();
      TL.sound.play('tick');
    });
    stage.addEventListener('pointermove', function (e) {
      var rect = stage.getBoundingClientRect();
      if (dragging && dragStart) {
        var dx = e.clientX - dragStart.x;
        var dy = e.clientY - dragStart.y;
        moved = Math.max(moved, Math.abs(dx) + Math.abs(dy));
        yaw = dragStart.yaw + dx * 0.0085;
        pitch = clamp(dragStart.pitch + dy * 0.006, -1.05, 1.05);
        targetPitch = pitch;
      } else {
        var ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
        var nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        targetPitch = -0.24 + ny * 0.42;
        yawSpeed = 0.0032 + nx * 0.0026;
      }
    });
    function endDrag(e) {
      if (!dragging) return;
      dragging = false;
      dragStart = null;
      yawSpeed = 0.0032;
      targetPitch = -0.24;
      try { stage.releasePointerCapture(e.pointerId); } catch (err) {}
    }
    stage.addEventListener('pointerup', endDrag);
    stage.addEventListener('pointercancel', endDrag);
    stage.addEventListener('pointerleave', function () {
      if (!dragging) { targetPitch = -0.24; yawSpeed = 0.0032; }
    });
    stage.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        pulseAt(null);
        var rect = stage.getBoundingClientRect();
        TL.fx.puff(rect.left + rect.width / 2, rect.top + rect.height / 2, { count: 30, power: 1.2, ringMax: 50, colors: ['#f2ecdf', '#d3ef3f', '#ff4a1c', '#1c3ff0'] });
      }
    });
    stage.setAttribute('tabindex', '0');
  }

  /* ========================================================================
     01 · ABOUT — tag cloud reader
     ======================================================================== */
  function initTags() {
    var chips = $$('.tag-chip');
    var reader = $('#tag-reader');
    var textEl = $('#tag-reader-text');
    var idxEl = $('#tag-reader-idx');
    if (!chips.length || !reader || !textEl) return;
    var timer = null;
    chips.forEach(function (chip, idx) {
      chip.addEventListener('click', function () {
        chips.forEach(function (c) { c.classList.remove('is-active'); c.setAttribute('aria-pressed', 'false'); });
        chip.classList.add('is-active');
        chip.setAttribute('aria-pressed', 'true');
        reader.classList.add('is-swap');
        if (timer) window.clearTimeout(timer);
        timer = window.setTimeout(function () {
          textEl.textContent = chip.getAttribute('data-note') || '';
          if (idxEl) idxEl.textContent = pad(idx + 1) + ' / ' + pad(chips.length);
          reader.classList.remove('is-swap');
        }, 180);
      });
    });
  }

  /* ========================================================================
     02 · SKILLS — interactive capability constellation
     ======================================================================== */
  function getSkillData() {
    var c = window.TL_CONTENT;
    var out = {};
    if (!c || !c.skills) return out;
    var s = c.skills;
    var hub = s.hub || {};
    var util = window.TLContent || {};
    var isPending = util.isPending || function (v) { return JSON.stringify(v || '').indexOf('待填写') !== -1; };
    out.skills = {
      idx: '00',
      name: hub.name || '技能清单（总览）',
      colorLabel: hub.colorLabel || '',
      summary: hub.summary || '',
      can: hub.can || [],
      evidence: hub.evidence || '',
      next: hub.next || '',
      pending: isPending(hub)
    };
    (s.categories || []).forEach(function (cat, i) {
      var pend = isPending(cat);
      out[cat.key] = {
        idx: pad(i + 1),
        name: cat.name || '',
        colorLabel: (cat.group || '分类') + (pend ? ' · 待填写' : ''),
        summary: cat.summary || '',
        can: cat.can || [],
        evidence: cat.evidence || '',
        next: cat.next || '',
        pending: pend
      };
    });
    return out;
  }

  function initSkills() {
    var panel = $('#skill-panel-inner');
    var nodes = $$('.skill-node');
    var edges = $$('.skill-edge');
    var map = $('#skill-map');
    if (!panel || !nodes.length) return;
    var SKILL_DATA = getSkillData();
    var swapTimer = null;
    var content = window.TL_CONTENT || {};
    var skillsCfg = content.skills || {};
    var hubCfg = skillsCfg.hub || {};
    var util = window.TLContent || {};
    var isPending = util.isPending || function (v) { return JSON.stringify(v || '').indexOf('待填写') !== -1; };
    var rich = util.rich || function (s) { return String(s == null ? '' : s); };
    var esc = util.esc || function (s) { return String(s == null ? '' : s); };

    function overviewHTML() {
      var cats = skillsCfg.categories || [];
      var filled = cats.filter(function (c) { return !isPending(c); }).length;
      var total = cats.length;
      var hub = SKILL_DATA.skills || {};
      var num = filled > 0 ? String(filled) + '/' + total : '?';
      var idxLabel = filled > 0 ? 'FILLED ' + pad(filled) + ' / ' + pad(total) : 'PENDING';
      var hint = (hubCfg.hint || '点一个分类看看，\n所有内容都待填写。').replace(/\n/g, '<br>');
      return '' +
        '<div class="panel-overview">' +
          '<div class="panel-overline"><span>ABILITY MAP</span><span class="idx">' + idxLabel + '</span></div>' +
          '<div class="ov-num">' + num + '</div>' +
          '<h3>' + esc(hub.name || '能力清单') + '</h3>' +
          '<p>' + rich(hub.summary || '') + '</p>' +
          '<div class="ov-legend">' +
            '<div><i style="background:#1b3df0"></i><b>技能类</b><span>办公软件 / 编程 / 数据分析</span></div>' +
            '<div><i style="background:#ff4a1c"></i><b>通用能力</b><span>英语 / 写作 / 协作 / 课程项目</span></div>' +
            '<div><i style="background:#b8d525"></i><b>其他</b><span>还没归类的技能</span></div>' +
          '</div>' +
          '<div class="ov-hint"><i>↗</i><span>' + hint + '</span></div>' +
        '</div>';
    }

    function overviewHTMLWithBack() {
      return '<button class="panel-back" type="button" data-skill-back hidden>← 返回星图总览</button>' + overviewHTML();
    }

    function detailHTML(d) {
      return '' +
        '<button class="panel-back" type="button" data-skill-back>← 返回星图总览</button>' +
        '<div class="panel-overline"><span>' + esc(d.colorLabel) + '</span><span class="idx">NODE ' + d.idx + '</span></div>' +
        '<h3>' + esc(d.name) + '</h3>' +
        (d.pending ? '<div class="panel-pending"><b>待填写</b><span>这一项还没有填完，自评和结论先空着。</span></div>' : '') +
        '<p class="panel-summary">' + rich(d.summary) + '</p>' +
        '<div class="panel-block"><h4>' + (d.pending ? '可以补充什么' : '具体会什么') + '</h4><ul>' + (d.can || []).map(function (x) { return '<li>' + rich(x) + '</li>'; }).join('') + '</ul></div>' +
        '<div class="panel-block"><h4>相关经历或作品</h4><p>' + rich(d.evidence) + '</p></div>' +
        '<div class="panel-next"><span>下一步</span>' + rich(d.next) + '</div>';
    }

    function swapPanel(html) {
      panel.classList.add('is-swapping');
      if (swapTimer) window.clearTimeout(swapTimer);
      swapTimer = window.setTimeout(function () {
        panel.innerHTML = html;
        panel.classList.remove('is-swapping');
      }, 160);
    }

    function setEdges(key) {
      edges.forEach(function (line) {
        var to = line.getAttribute('data-node');
        var on = key && (key === 'skills' || to === key);
        line.classList.toggle('is-lit', !!on);
      });
    }

    function showOverview() {
      nodes.forEach(function (n) { n.classList.remove('is-active'); n.setAttribute('aria-pressed', 'false'); });
      setEdges(null);
      swapPanel(overviewHTMLWithBack());
    }

    function showSkill(key, fromClick) {
      var d = SKILL_DATA[key];
      if (!d) return;
      nodes.forEach(function (n) {
        var on = n.getAttribute('data-skill') === key;
        n.classList.toggle('is-active', on);
        n.setAttribute('aria-pressed', String(on));
      });
      setEdges(key);
      swapPanel(detailHTML(d));
      if (fromClick && window.innerWidth <= 1120 && panel.parentElement) {
        window.setTimeout(function () {
          panel.parentElement.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
        }, 80);
      }
    }

    panel.innerHTML = overviewHTMLWithBack();

    nodes.forEach(function (node) {
      node.addEventListener('click', function () {
        var key = node.getAttribute('data-skill');
        showSkill(key, true);
      });
    });

    panel.addEventListener('click', function (e) {
      var back = e.target.closest('[data-skill-back]');
      if (!back) return;
      showOverview();
      if (window.innerWidth <= 1120 && map) {
        map.style.scrollMarginTop = '128px';
        map.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
      }
    });
  }

  /* ========================================================================
     03 · JOURNEY — scroll progress line
     ======================================================================== */
  function initJourney() {
    var track = $('#journey-track');
    var fill = $('#journey-fill');
    if (!track || !fill) return;
    var ticking = false;
    function update() {
      ticking = false;
      var rect = track.getBoundingClientRect();
      var marker = window.innerHeight * 0.55;
      var h = clamp(marker - rect.top, 0, rect.height - 8);
      fill.style.height = h.toFixed(1) + 'px';
    }
    function onScroll() {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(update);
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    update();
  }

  /* ========================================================================
     05 · GOALS — compass, countdown, bucket list
     ======================================================================== */
  function initCompass() {
    var canvas = $('#compass-canvas');
    if (!canvas) return;
    var box = canvas.parentElement;
    var ctx = canvas.getContext('2d');
    var bearingEl = $('#compass-bearing');
    var W = 0, H = 0, DPR = 1, cxp = 0, cyp = 0, R = 60;
    var pointer = null;
    var angle = -Math.PI / 2;
    var rafId = null, visible = true, start = performance.now();

    function resize() {
      var rect = box.getBoundingClientRect();
      if (rect.width < 10) return;
      W = rect.width;
      H = rect.height;
      DPR = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(W * DPR);
      canvas.height = Math.round(H * DPR);
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      cxp = W / 2;
      cyp = H / 2;
      R = Math.min(W, H) * 0.355;
      draw(performance.now());
    }

    function draw(now) {
      if (W < 2) return;
      ctx.clearRect(0, 0, W, H);
      var t = now - start;

      // target angle
      var target = -Math.PI / 2 + Math.sin(t * 0.00055) * 0.2;
      if (pointer) {
        target = Math.atan2(pointer.y - cyp, pointer.x - cxp);
      }
      // smooth shortest-path interpolation
      var diff = target - angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      angle += diff * 0.09;
      var wobble = Math.sin(t * 0.003) * 0.018;
      var drawAngle = angle + wobble;

      // outer dashed ring
      ctx.save();
      ctx.strokeStyle = 'rgba(242,236,223,0.24)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.arc(cxp, cyp, R * 1.16, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      // main ring
      ctx.strokeStyle = 'rgba(242,236,223,0.72)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(cxp, cyp, R, 0, Math.PI * 2);
      ctx.stroke();
      // inner rings
      ctx.strokeStyle = 'rgba(242,236,223,0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cxp, cyp, R * 0.72, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cxp, cyp, R * 0.38, 0, Math.PI * 2);
      ctx.stroke();

      // ticks
      for (var i = 0; i < 60; i++) {
        var a = (i / 60) * Math.PI * 2 - Math.PI / 2;
        var major = i % 5 === 0;
        var r1 = R * (major ? 0.88 : 0.93);
        var r2 = R * 0.99;
        ctx.beginPath();
        ctx.moveTo(cxp + Math.cos(a) * r1, cyp + Math.sin(a) * r1);
        ctx.lineTo(cxp + Math.cos(a) * r2, cyp + Math.sin(a) * r2);
        ctx.strokeStyle = major ? 'rgba(242,236,223,0.8)' : 'rgba(242,236,223,0.32)';
        ctx.lineWidth = major ? 2 : 1;
        ctx.stroke();
      }

      // rotating accent arc
      var arcStart = (t * 0.0004) % (Math.PI * 2);
      ctx.beginPath();
      ctx.arc(cxp, cyp, R * 1.07, arcStart, arcStart + 0.82);
      ctx.strokeStyle = '#d3ef3f';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.stroke();
      var arcEndX = cxp + Math.cos(arcStart + 0.82) * R * 1.07;
      var arcEndY = cyp + Math.sin(arcStart + 0.82) * R * 1.07;
      ctx.beginPath();
      ctx.arc(arcEndX, arcEndY, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = '#ff4a1c';
      ctx.fill();

      // cardinal labels
      var cardinals = [
        { t: 'N', a: -Math.PI / 2, c: '#d3ef3f', s: 15 },
        { t: 'E', a: 0, c: 'rgba(242,236,223,0.86)', s: 12 },
        { t: 'S', a: Math.PI / 2, c: 'rgba(242,236,223,0.86)', s: 12 },
        { t: 'W', a: Math.PI, c: 'rgba(242,236,223,0.86)', s: 12 }
      ];
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      cardinals.forEach(function (c) {
        var lx = cxp + Math.cos(c.a) * R * 0.79;
        var ly = cyp + Math.sin(c.a) * R * 0.79;
        ctx.font = '700 ' + c.s + 'px "Consolas", monospace';
        ctx.fillStyle = c.c;
        ctx.fillText(c.t, lx, ly);
      });

      // needle
      ctx.save();
      ctx.translate(cxp, cyp);
      ctx.rotate(drawAngle);
      // north half
      ctx.beginPath();
      ctx.moveTo(R * 0.74, 0);
      ctx.lineTo(0, -R * 0.105);
      ctx.lineTo(0, R * 0.105);
      ctx.closePath();
      ctx.fillStyle = '#ff4a1c';
      ctx.fill();
      ctx.strokeStyle = 'rgba(20,20,15,0.55)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      // south half
      ctx.beginPath();
      ctx.moveTo(-R * 0.4, 0);
      ctx.lineTo(0, -R * 0.105);
      ctx.lineTo(0, R * 0.105);
      ctx.closePath();
      ctx.fillStyle = '#f2ecdf';
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // hub
      ctx.beginPath();
      ctx.arc(cxp, cyp, R * 0.09, 0, Math.PI * 2);
      ctx.fillStyle = '#14140f';
      ctx.fill();
      ctx.strokeStyle = '#d3ef3f';
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cxp, cyp, R * 0.028, 0, Math.PI * 2);
      ctx.fillStyle = '#f2ecdf';
      ctx.fill();

      // readout
      var deg = ((drawAngle + Math.PI / 2) * 180 / Math.PI + 360) % 360;
      ctx.font = '700 9px "Consolas", monospace';
      ctx.fillStyle = 'rgba(211,239,63,0.85)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pad(Math.round(deg) % 360, 3) + '°', cxp, cyp + R * 0.54);
      if (bearingEl) bearingEl.textContent = pad(Math.round(deg) % 360, 3) + '°';
      ctx.restore();
    }

    function frame(now) {
      draw(now);
    }

    function setVisible(v) {
      visible = v;
      if (reduce) { draw(0); return; }
      if (v && !rafId) rafId = window.requestAnimationFrame(function step(now) { frame(now); rafId = window.requestAnimationFrame(step); });
      if (!v && rafId) { window.cancelAnimationFrame(rafId); rafId = null; }
    }

    box.addEventListener('pointermove', function (e) {
      if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      var rect = box.getBoundingClientRect();
      pointer = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    });
    box.addEventListener('pointerleave', function () { pointer = null; });

    resize();
    if ('ResizeObserver' in window) new ResizeObserver(resize).observe(box);
    else window.addEventListener('resize', resize);

    if (reduce) {
      draw(0);
      return;
    }
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { setVisible(en.isIntersecting); });
      }, { threshold: 0.08 }).observe(box);
    } else {
      setVisible(true);
    }
  }

  function initBucket() {
    var items = $$('.bucket-item');
    var ring = $('#bucket-ring');
    var fraction = $('#bucket-fraction');
    var doneText = $('#bucket-done-text');
    var leftText = $('#bucket-left-text');
    var allMsg = $('#bucket-all');
    var widget = $('#bucket-widget');
    if (!items.length) return;
    var KEY = 'tidelog.bucket.v2';
    var saved = TL.store.get(KEY, []);
    var set = {};
    if (Array.isArray(saved)) {
      saved.forEach(function (id) { set[id] = true; });
    }

    function update(animate) {
      var done = 0;
      items.forEach(function (item) {
        var id = item.getAttribute('data-bucket');
        var on = !!set[id];
        item.classList.toggle('is-done', on);
        item.setAttribute('aria-pressed', String(on));
        if (on) done++;
      });
      var total = items.length;
      var pct = total ? Math.round((done / total) * 100) : 0;
      if (ring) ring.style.setProperty('--v', String(pct));
      if (fraction) fraction.textContent = done + ' / ' + total;
      if (doneText) doneText.textContent = String(done);
      if (leftText) leftText.textContent = String(total - done);
      if (allMsg) allMsg.classList.toggle('is-on', done === total);
      if (widget) widget.setAttribute('data-done', String(done));
      return done;
    }

    items.forEach(function (item) {
      item.addEventListener('click', function (e) {
        var id = item.getAttribute('data-bucket');
        var wasDone = !!set[id];
        if (wasDone) delete set[id]; else set[id] = true;
        TL.store.set(KEY, Object.keys(set));
        var done = update(true);
        var total = items.length;
        if (!wasDone) {
          TL.fx.puff(e.clientX || window.innerWidth / 2, e.clientY || 200, {
            count: 18, power: 1.0, upBias: 1.2,
            colors: ['#ff4a1c', '#1b3df0', '#a9c414', '#ffc52e', '#14140f']
          });
          if (done === total) {
            TL.sound.play('success');
            TL.fx.puff(window.innerWidth / 2, window.innerHeight * 0.45, {
              count: 46, power: 1.35, spread: Math.PI * 2, ringMax: 80, ringWidth: 3,
              colors: ['#ff4a1c', '#1b3df0', '#a9c414', '#ffc52e', '#14140f']
            });
            TL.toast('全部点亮了，剩下的就交给行动。', { type: 'success', duration: 3600 });
          } else {
            TL.sound.play('tick');
          }
        } else {
          TL.sound.play('click');
        }
      });
    });
    update(false);
  }

  /* ========================================================================
     06 · CONTACT — letter composer + live postcard + FAQ accordion
     ======================================================================== */
  function initContact() {
    var form = $('#letter-form');
    if (!form) return;
    var nameEl = $('#letter-name');
    var topicEl = $('#letter-topic');
    var bodyEl = $('#letter-body');
    var countEl = $('#letter-count');
    var pvName = $('#pv-name');
    var pvTopic = $('#pv-topic');
    var pvBody = $('#pv-body');
    var pvDate = $('#pv-date');
    var reasons = $$('.reason');
    var copyBtn = $('#copy-letter');
    var EMAIL = TL.EMAIL;

    var DEF_TOPIC = '想和你聊聊……';
    var DEF_BODY = '在这里写下你想说的话，\n旁边的明信片会同步更新。\n\n也可以先选上面的一个主题，\n或者直接点「复制邮箱」把话发到我的收件箱。';
    var DEF_FROM = '—— 一位路过的朋友';

    function setText(el, value, placeholder, fallback) {
      if (!el) return;
      var v = (value || '').trim();
      el.textContent = v || fallback;
      el.classList.toggle('is-placeholder', !v);
    }

    function updatePreview() {
      var n = (nameEl.value || '').trim();
      if (pvName) {
        pvName.textContent = n ? '—— ' + n : DEF_FROM;
        pvName.classList.toggle('is-placeholder', !n);
      }
      setText(pvTopic, topicEl.value, '', DEF_TOPIC);
      setText(pvBody, bodyEl.value, '', DEF_BODY);
      if (countEl) countEl.textContent = bodyEl.value.length + ' / 300';
    }

    function validate() {
      var ok = true;
      [topicEl, bodyEl].forEach(function (el) {
        var bad = !el.value.trim();
        el.classList.toggle('is-invalid', bad);
        if (bad) ok = false;
      });
      return ok;
    }

    function composeText() {
      var name = nameEl.value.trim();
      var topic = topicEl.value.trim();
      var body = bodyEl.value.trim();
      var toName = (window.TL_CONTENT && window.TL_CONTENT.profile && window.TL_CONTENT.profile.name) || '罗俊濠';
      return '收件人：' + toName + ' <' + EMAIL + '>\n主题：[潮汐档案] ' + topic + '\n\n' + body + '\n\n—— ' + (name || '一位访客');
    }

    function syncReasonState() {
      reasons.forEach(function (r) {
        r.classList.toggle('is-active', r.getAttribute('data-topic') === topicEl.value.trim());
      });
    }

    reasons.forEach(function (chip) {
      chip.addEventListener('click', function () {
        topicEl.value = chip.getAttribute('data-topic') || '';
        topicEl.classList.remove('is-invalid');
        syncReasonState();
        updatePreview();
      });
    });

    [nameEl, topicEl, bodyEl].forEach(function (el) {
      if (!el) return;
      el.addEventListener('input', function () {
        el.classList.remove('is-invalid');
        if (el === topicEl) syncReasonState();
        updatePreview();
      });
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!validate()) {
        TL.toast('主题和正文都还空着，先写两句吧。', { type: 'warn' });
        TL.sound.play('error');
        (topicEl.value.trim() ? bodyEl : topicEl).focus();
        return;
      }
      var name = nameEl.value.trim();
      var subject = '[潮汐档案] ' + topicEl.value.trim();
      var body = bodyEl.value.trim() + '\n\n—— ' + (name || '一位访客');
      var href = 'mailto:' + EMAIL + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
      TL.sound.play('success');
      TL.toast('正在唤起邮件应用；没反应的话，可以点「复制信件」直接粘贴到邮箱。', { type: 'info', duration: 4600 });
      window.setTimeout(function () { window.location.href = href; }, 180);
    });

    if (copyBtn) {
      copyBtn.addEventListener('click', function (e) {
        if (!topicEl.value.trim() || !bodyEl.value.trim()) {
          validate();
          TL.toast('先把主题和正文补全，再复制哦。', { type: 'warn' });
          TL.sound.play('error');
          return;
        }
        TL.copyText(composeText()).then(function (ok) {
          if (ok) {
            TL.toast('信件内容已复制，去邮箱粘贴发送吧。', { type: 'success' });
            TL.sound.play('success');
            TL.fx.puff(e.clientX || 0, e.clientY || 0, { count: 16, power: 0.9, ringMax: 30 });
          } else {
            TL.toast('复制失败了，请手动选择文本复制。', { type: 'warn' });
          }
        });
      });
    }

    if (pvDate) {
      var d = new Date();
      pvDate.textContent = d.getFullYear() + '.' + pad(d.getMonth() + 1) + '.' + pad(d.getDate());
    }
    updatePreview();
    syncReasonState();

    // exclusive FAQ accordion
    var faqs = $$('.faq-list details');
    faqs.forEach(function (det) {
      det.addEventListener('toggle', function () {
        if (det.open) {
          faqs.forEach(function (other) { if (other !== det) other.open = false; });
        }
      });
    });
  }

  /* ========================================================================
     Init
     ======================================================================== */
  function init() {
    initRoles();
    initSphere();
    initTags();
    initSkills();
    initJourney();
    initCompass();
    initBucket();
    initContact();
  }

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init);
  else init();
})();
