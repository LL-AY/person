/* ==========================================================================
   TIDE LOG · 潮汐档案 — works.js
   04 · WORKS
   - Pomodoro timer (focus / short break / long break, start / pause / reset /
     completion prompt, persistence, chime, particle ring)
   - To-do reminders (add / complete / delete / undo / status / due reminder,
     filters, progress, localStorage)
   - Project archive filters & native <dialog> details
   ========================================================================== */
(function () {
  'use strict';

  var doc = document;
  var TL = window.TideLog;
  if (!TL) return;

  var $ = function (s, c) { return (c || doc).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || doc).querySelectorAll(s)); };
  var pad = TL.pad;
  var clamp = TL.clamp;
  var reduce = TL.reduceMotion;

  /* ========================================================================
     Shared modal state
     ======================================================================== */
  function setModalOpen(open) {
    doc.body.classList.toggle('modal-open', !!open);
    doc.documentElement.classList.toggle('modal-open', !!open);
  }

  /* ========================================================================
     POMODORO
     ======================================================================== */
  var POMO_KEY = 'tidelog.pomo.v1';
  var POMO_MODES = {
    focus: { label: '专注', en: 'FOCUS', minutes: 25, secs: 1500, tag: 'FOCUS / 专注' },
    short: { label: '短休息', en: 'SHORT BREAK', minutes: 5, secs: 300, tag: 'SHORT BREAK / 短休息' },
    long:  { label: '长休息', en: 'LONG BREAK', minutes: 15, secs: 900, tag: 'LONG BREAK / 长休息' }
  };
  var POMO_ORDER = ['focus', 'short', 'long'];

  function initPomodoro() {
    var panel = $('#pomo-app');
    if (!panel) return;

    var digits = $('#timer-digits');
    var modeLabel = $('#timer-mode-label');
    var subEl = $('#timer-sub');
    var progress = $('#timer-progress');
    var statusEl = $('#pomo-status');
    var statusText = $('span', statusEl);
    var toggleBtn = $('#timer-toggle');
    var resetBtn = $('#timer-reset');
    var modeBtns = $$('.mode-btn', panel);
    var dots = $$('.round-dots i', panel);
    var todayEl = $('#pomo-today');
    var totalMinEl = $('#pomo-total-min');
    var stage = $('.timer-stage', panel);
    var dialog = $('#timer-dialog');
    var tdBadge = $('#td-badge');
    var tdKicker = $('#td-kicker');
    var tdTitle = $('#td-title');
    var tdText = $('#td-text');
    var tdPrimary = $('#td-primary');
    var tdBack = $('#td-back');

    var baseTitle = doc.title;
    var radius = parseFloat(progress.getAttribute('r')) || 132;
    var C = 2 * Math.PI * radius;
    progress.style.strokeDasharray = C.toFixed(2);
    progress.style.strokeDashoffset = '0';

    function dateKey(d) {
      d = d || new Date();
      return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    }
    function fmt(sec) {
      sec = Math.max(0, Math.round(sec));
      return pad(Math.floor(sec / 60)) + ':' + pad(sec % 60);
    }
    function defaultState() {
      return {
        version: 1, mode: 'focus', remaining: POMO_MODES.focus.secs, running: false, endAt: 0,
        cycle: 0, todayDate: dateKey(), todayCount: 0, todayMinutes: 0, totalRounds: 0, totalMinutes: 0
      };
    }
    function loadState() {
      var base = defaultState();
      var s = TL.store.get(POMO_KEY, null);
      if (s && typeof s === 'object') {
        if (POMO_MODES[s.mode]) base.mode = s.mode;
        base.remaining = isFinite(Number(s.remaining)) ? Math.max(0, Math.round(Number(s.remaining))) : POMO_MODES[base.mode].secs;
        base.running = !!s.running;
        base.endAt = Number(s.endAt) || 0;
        base.cycle = clamp(Math.round(Number(s.cycle) || 0), 0, 4);
        base.todayDate = typeof s.todayDate === 'string' ? s.todayDate : base.todayDate;
        base.todayCount = Math.max(0, Math.round(Number(s.todayCount) || 0));
        base.todayMinutes = Math.max(0, Math.round(Number(s.todayMinutes) || 0));
        base.totalRounds = Math.max(0, Math.round(Number(s.totalRounds) || 0));
        base.totalMinutes = Math.max(0, Math.round(Number(s.totalMinutes) || 0));
      }
      if (base.remaining > POMO_MODES[base.mode].secs) base.remaining = POMO_MODES[base.mode].secs;
      if (base.todayDate !== dateKey()) {
        base.todayDate = dateKey();
        base.todayCount = 0;
        base.todayMinutes = 0;
      }
      if (base.running) {
        if (!base.endAt || base.endAt <= Date.now()) {
          base.remaining = 0;
          base.running = false;
          base.endAt = 0;
          base._restored = true;
        }
      } else {
        base.endAt = 0;
        if (base.remaining <= 0) base.remaining = POMO_MODES[base.mode].secs;
      }
      return base;
    }
    var state = loadState();
    var restoredComplete = !!state._restored;
    delete state._restored;

    function save() {
      TL.store.set(POMO_KEY, {
        version: 1, mode: state.mode, remaining: state.remaining, running: state.running,
        endAt: state.endAt, cycle: state.cycle, todayDate: state.todayDate,
        todayCount: state.todayCount, todayMinutes: state.todayMinutes,
        totalRounds: state.totalRounds, totalMinutes: state.totalMinutes
      });
    }
    function ensureToday() {
      var k = dateKey();
      if (state.todayDate !== k) {
        state.todayDate = k;
        state.todayCount = 0;
        state.todayMinutes = 0;
        save();
      }
    }
    function currentRemaining() {
      if (state.running) return Math.max(0, Math.ceil((state.endAt - Date.now()) / 1000));
      return Math.max(0, Math.round(state.remaining));
    }

    function renderTimer() {
      ensureToday();
      var mode = POMO_MODES[state.mode];
      var full = mode.secs;
      var rem = currentRemaining();
      if (rem > full) rem = full;

      digits.textContent = fmt(rem);
      digits.classList.toggle('is-soon', state.running && rem > 0 && rem <= 60);
      modeLabel.textContent = mode.tag;

      var sub;
      if (state.mode === 'focus') {
        sub = '第 ' + Math.min(4, state.cycle + 1) + ' / 4 轮 · 每轮 25 分钟';
      } else if (state.mode === 'short') {
        sub = (state.cycle > 0 ? '完成 ' + Math.min(4, state.cycle) + ' 轮后的短休息' : '给大脑换个气') + ' · 5 分钟';
      } else {
        sub = '连续 4 轮后的长休息 · 15 分钟';
      }
      subEl.textContent = sub;

      var frac = full > 0 ? clamp(rem / full, 0, 1) : 0;
      progress.style.strokeDashoffset = (C * (1 - frac)).toFixed(2);
      panel.setAttribute('data-mode', state.mode);

      modeBtns.forEach(function (b) {
        var on = b.getAttribute('data-mode') === state.mode;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', String(on));
      });

      panel.classList.toggle('is-running', state.running);
      if (state.running) {
        statusEl.className = 'app-status is-running';
        statusText.textContent = state.mode === 'focus' ? '专注中' : '休息中';
      } else if (rem > 0 && rem < full) {
        statusEl.className = 'app-status is-paused';
        statusText.textContent = '已暂停';
      } else {
        statusEl.className = 'app-status';
        statusText.textContent = '待机中';
      }

      var label, icon;
      if (state.running) { label = '暂停'; icon = 'Ⅱ'; }
      else if (rem <= 0) { label = '再来一轮'; icon = '↻'; }
      else if (rem < full) { label = '继续' + (state.mode === 'focus' ? '专注' : '计时'); icon = '▶'; }
      else {
        label = state.mode === 'focus' ? '开始专注' : (state.mode === 'short' ? '开始休息' : '开始长休息');
        icon = '▶';
      }
      toggleBtn.innerHTML = '<span class="btn-ico" aria-hidden="true">' + icon + '</span><span>' + label + '</span>';
      toggleBtn.setAttribute('aria-label', label + '（' + mode.label + '，剩余 ' + fmt(rem) + '）');
      toggleBtn.setAttribute('data-state', state.running ? 'running' : (rem < full && rem > 0 ? 'paused' : 'idle'));

      dots.forEach(function (d, i) { d.classList.toggle('is-on', i < Math.min(4, state.cycle)); });
      if (todayEl) todayEl.textContent = String(state.todayCount);
      if (totalMinEl) totalMinEl.textContent = String(state.totalMinutes);

      if (state.running) doc.title = '(' + fmt(rem) + ') ' + mode.label + ' · 潮汐专注 | 罗俊濠';
      else doc.title = baseTitle;
    }

    function startTimer() {
      ensureToday();
      if (state.mode === 'focus' && state.cycle >= 4) state.cycle = 0;
      if (state.remaining <= 0) state.remaining = POMO_MODES[state.mode].secs;
      state.running = true;
      state.endAt = Date.now() + state.remaining * 1000;
      save();
      renderTimer();
      TL.sound.ensure();
    }
    function pauseTimer() {
      var rem = currentRemaining();
      if (rem <= 0) { completeSession(false); return; }
      state.running = false;
      state.endAt = 0;
      state.remaining = rem;
      save();
      renderTimer();
    }
    function resetTimer(notify) {
      state.running = false;
      state.endAt = 0;
      state.remaining = POMO_MODES[state.mode].secs;
      save();
      renderTimer();
      if (notify) {
        TL.toast('已重置为「' + POMO_MODES[state.mode].label + '」' + fmt(state.remaining), { type: 'info', duration: 1900 });
        TL.sound.play('tick');
      }
    }
    function selectMode(nextMode) {
      if (!POMO_MODES[nextMode]) return;
      if (nextMode === state.mode) {
        if (!state.running && state.remaining < POMO_MODES[state.mode].secs) resetTimer(true);
        return;
      }
      var wasRunning = state.running;
      state.running = false;
      state.endAt = 0;
      state.mode = nextMode;
      state.remaining = POMO_MODES[nextMode].secs;
      if (nextMode === 'focus' && state.cycle >= 4) state.cycle = 0;
      save();
      renderTimer();
      TL.toast(wasRunning
        ? '已暂停上一段计时，切换到「' + POMO_MODES[nextMode].label + '」' + fmt(state.remaining)
        : '已切换到「' + POMO_MODES[nextMode].label + '」' + POMO_MODES[nextMode].minutes + ' 分钟', { type: 'info', duration: 2000 });
      TL.sound.play('tick');
    }

    var dialogAction = null;
    var dialogNextMode = 'short';
    var completing = false;

    function closeTimerDialog(action) {
      dialogAction = action;
      try {
        if (dialog.open) dialog.close(action);
        else onTimerDialogClosed();
      } catch (e) { onTimerDialogClosed(); }
      setModalOpen(false);
    }
    function onTimerDialogClosed() {
      setModalOpen(false);
      var act = dialogAction;
      dialogAction = null;
      if (act !== 'next') resetTimer(false);
    }

    function showCompletionDialog(finishedMode, nextMode, restored) {
      dialogNextMode = nextMode;
      var isFocus = finishedMode === 'focus';
      tdBadge.textContent = isFocus ? '✓' : '↻';
      tdKicker.textContent = (restored ? 'RESTORED · ' : '') + (isFocus ? 'FOCUS COMPLETE / 专注完成' : 'BREAK COMPLETE / 休息结束');
      if (isFocus) {
        tdTitle.textContent = state.cycle >= 4 ? '四轮坐满，漂亮。' : '这一轮，坐穿了。';
        var msg;
        if (restored) {
          msg = '你离开时这一轮专注已经完成，已补记到今天的记录里。';
        } else {
          msg = '25 分钟专注完成，已记入今天的第 ' + state.todayCount + ' 轮。';
        }
        msg += nextMode === 'long'
          ? '连续完成 4 轮，奖励自己一段 15 分钟的长休息：离开屏幕，真正放松一下。'
          : '接下来用 5 分钟短休息给大脑换个气：起身、喝水、看看远处。';
        tdText.textContent = msg;
        tdPrimary.textContent = nextMode === 'long' ? '开始长休息（15:00）' : '开始短休息（05:00）';
      } else {
        tdTitle.textContent = '休息结束，回来掌舵。';
        tdText.textContent = (restored ? '你离开时这段休息已经结束。' : '') + '把注意力收回来，开始下一轮 25 分钟专注吧。';
        tdPrimary.textContent = '继续专注（25:00）';
      }
      if (!dialog.open) {
        try { dialog.showModal(); } catch (e) { dialog.setAttribute('open', ''); }
        setModalOpen(true);
        window.setTimeout(function () { try { tdPrimary.focus(); } catch (e) {} }, 40);
      }
    }

    function startNextFromDialog() {
      var m = POMO_MODES[dialogNextMode] ? dialogNextMode : 'focus';
      state.running = false;
      state.endAt = 0;
      state.mode = m;
      state.remaining = POMO_MODES[m].secs;
      if (m === 'focus' && state.cycle >= 4) state.cycle = 0;
      startTimer();
      TL.toast('开始' + POMO_MODES[m].label + ' ' + fmt(POMO_MODES[m].secs), { type: 'info', duration: 1900 });
    }

    function completeSession(restored) {
      if (completing) return;
      completing = true;
      ensureToday();
      var finishedMode = state.mode;
      state.running = false;
      state.endAt = 0;
      state.remaining = 0;
      var nextMode;
      if (finishedMode === 'focus') {
        state.todayCount += 1;
        state.todayMinutes += POMO_MODES.focus.minutes;
        state.totalRounds += 1;
        state.totalMinutes += POMO_MODES.focus.minutes;
        state.cycle = Math.min(4, state.cycle + 1);
        nextMode = state.cycle >= 4 ? 'long' : 'short';
      } else {
        state.cycle = 0;
        nextMode = 'focus';
      }
      save();
      renderTimer();
      dialogNextMode = nextMode;

      if (!restored) {
        var rect = stage.getBoundingClientRect();
        var bx = rect.left + rect.width / 2;
        var by = rect.top + rect.height / 2;
        TL.sound.play('alarm');
        TL.fx.puff(bx, by, { count: 48, power: 1.35, ringMax: 92, ringWidth: 3, colors: ['#ff4a1c', '#d3ef3f', '#f2ecdf', '#ffc52e', '#1b3df0'] });
        window.setTimeout(function () {
          TL.fx.puff(bx - 82, by + 26, { count: 22, power: 1.05, upBias: 1.1, colors: ['#ff4a1c', '#d3ef3f', '#f2ecdf'] });
          TL.fx.puff(bx + 82, by - 14, { count: 22, power: 1.05, upBias: 1.1, colors: ['#ffc52e', '#ff4a1c', '#1b3df0'] });
        }, 130);
        window.setTimeout(function () { showCompletionDialog(finishedMode, nextMode, false); }, 560);
        window.setTimeout(function () { if (dialog.open) TL.sound.play('remind'); }, 1300);
      } else {
        showCompletionDialog(finishedMode, nextMode, true);
        TL.sound.play('remind');
      }
      completing = false;
    }

    // ---- events
    toggleBtn.addEventListener('click', function () {
      if (state.running) pauseTimer(); else startTimer();
    });
    resetBtn.addEventListener('click', function () { resetTimer(true); });
    modeBtns.forEach(function (btn) {
      btn.addEventListener('click', function () { selectMode(btn.getAttribute('data-mode')); });
    });
    tdPrimary.addEventListener('click', function () {
      var next = dialogNextMode;
      dialogAction = 'next';
      try { if (dialog.open) dialog.close('next'); } catch (e) {}
      setModalOpen(false);
      startNextFromDialog(next);
      // if close event never fired (very old browsers), clear flag shortly after
      window.setTimeout(function () { if (dialogAction === 'next') dialogAction = null; }, 400);
    });
    tdBack.addEventListener('click', function () { closeTimerDialog('back'); });
    dialog.addEventListener('close', onTimerDialogClosed);
    dialog.addEventListener('cancel', function () {
      // Esc: let the native close happen, then the close handler resets the timer
      setModalOpen(false);
    });
    dialog.addEventListener('click', function (e) {
      if (e.target === dialog) closeTimerDialog('back');
    });

    // keyboard shortcuts: Space toggles, R resets (only outside form fields / buttons / dialogs)
    doc.addEventListener('keydown', function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var t = e.target;
      if (t && t.closest && t.closest('input, textarea, select, button, a, summary, dialog, [contenteditable="true"]')) return;
      if (doc.querySelector('dialog[open]') || doc.body.classList.contains('menu-open')) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (state.running) pauseTimer(); else startTimer();
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        resetTimer(true);
      }
    });

    // ticker (time is computed from endAt so throttled tabs stay accurate)
    var lastShown = -1;
    window.setInterval(function () {
      if (!state.running) return;
      var rem = Math.ceil((state.endAt - Date.now()) / 1000);
      if (rem <= 0) { completeSession(false); return; }
      if (rem !== lastShown) { lastShown = rem; renderTimer(); }
    }, 200);
    window.setInterval(function () { if (!state.running && state.todayDate !== dateKey()) renderTimer(); }, 30000);
    doc.addEventListener('visibilitychange', function () { if (!doc.hidden) renderTimer(); });

    renderTimer();
    initFocusParticles(state);
    if (restoredComplete) window.setTimeout(function () { completeSession(true); }, 260);
  }

  /* orbit particles around the timer ring */
  function initFocusParticles(state) {
    var canvas = $('#focus-canvas');
    var body = $('.pomo-body');
    var stage = $('.timer-stage');
    if (!canvas || !body || !stage) return;
    var ctx = canvas.getContext('2d');
    var W = 0, H = 0, DPR = 1, cxs = 0, cys = 0, baseR = 0;
    var pts = [];
    var visible = true, rafId = null;
    var COLORS = {
      focus: ['#ff4a1c', '#ffc52e', '#f2ecdf', '#ff8b66'],
      short: ['#d3ef3f', '#f2ecdf', '#7fe0ff', '#a9d8ff'],
      long:  ['#ffc52e', '#f2ecdf', '#ff4a1c', '#ffe28a']
    };
    var n = window.innerWidth < 520 ? 24 : 38;
    for (var i = 0; i < n; i++) {
      pts.push({
        a: Math.random() * Math.PI * 2,
        off: TL.rand(-18, 20),
        speed: TL.rand(0.0022, 0.0064) * (Math.random() < 0.5 ? 1 : -1),
        size: TL.rand(1.0, 2.8),
        color: Math.floor(Math.random() * 4),
        phase: Math.random() * Math.PI * 2,
        trail: Math.random() < 0.38
      });
    }

    function measure() {
      var br = body.getBoundingClientRect();
      var sr = stage.getBoundingClientRect();
      if (br.width < 10 || sr.width < 10) return;
      W = br.width;
      H = br.height;
      DPR = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(W * DPR);
      canvas.height = Math.round(H * DPR);
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      cxs = sr.left - br.left + sr.width / 2;
      cys = sr.top - br.top + sr.height / 2;
      baseR = sr.width / 2;
    }

    function draw(now, dt) {
      if (W < 2) return;
      ctx.clearRect(0, 0, W, H);
      var mult = state.running ? (state.mode === 'focus' ? 1.9 : 0.95) : 0.32;
      var colors = COLORS[state.mode] || COLORS.focus;
      var alphaBase = state.running ? 0.92 : 0.55;
      for (var k = 0; k < pts.length; k++) {
        var p = pts[k];
        p.a += p.speed * mult * dt;
        var rad = baseR + p.off + Math.sin(now * 0.0015 + p.phase) * 2.4;
        var x = cxs + Math.cos(p.a) * rad;
        var y = cys + Math.sin(p.a) * rad * 0.985;
        var tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(now * 0.0024 + p.phase));
        var col = colors[p.color % colors.length];
        if (p.trail) {
          ctx.beginPath();
          ctx.arc(cxs, cys, rad, p.a - 0.24 * Math.sign(p.speed), p.a, p.speed < 0);
          ctx.strokeStyle = col;
          ctx.globalAlpha = alphaBase * tw * 0.32;
          ctx.lineWidth = Math.max(1, p.size * 0.65);
          ctx.lineCap = 'round';
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(x, y, p.size * (0.7 + tw * 0.45), 0, Math.PI * 2);
        ctx.fillStyle = col;
        ctx.globalAlpha = alphaBase * tw;
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    var last = performance.now();
    function frame(now) {
      if (!visible) return;
      var dt = clamp((now - last) / 16.667, 0.05, 2.5) || 1;
      last = now;
      draw(now, dt);
    }
    function setVisible(v) {
      visible = v;
      if (reduce) { draw(performance.now(), 0.01); return; }
      if (v && !rafId) rafId = window.requestAnimationFrame(function step(now) { frame(now); rafId = window.requestAnimationFrame(step); });
      if (!v && rafId) { window.cancelAnimationFrame(rafId); rafId = null; }
    }

    function resize() {
      measure();
      if (reduce) draw(performance.now(), 0.01);
    }
    measure();
    if ('ResizeObserver' in window) new ResizeObserver(resize).observe(body);
    else window.addEventListener('resize', resize);

    if (reduce) { draw(performance.now(), 0.01); return; }
    last = performance.now();
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { setVisible(en.isIntersecting); });
      }, { threshold: 0.03 }).observe(body);
    } else {
      setVisible(true);
    }
  }

  /* ========================================================================
     TO-DO REMINDERS
     ======================================================================== */
  var TODO_KEY = 'tidelog.todo.v2';
  var PRIORITY_TEXT = { high: '高', mid: '中', low: '低' };

  function initTodo() {
    var root = $('#todo-app');
    if (!root) return;
    var form = $('#todo-form');
    var input = $('#todo-input');
    var dueInput = $('#todo-due');
    var list = $('#todo-list');
    var live = $('#todo-live');
    var filterBtns = $$('.filter-btn', root);
    var clearBtn = $('#todo-clear');
    var progressFill = $('#todo-progress-fill');
    var doneCountEl = $('#todo-done-count');
    var totalCountEl = $('#todo-total-count');
    var dateEl = $('#todo-date');
    var prioInputs = $$('input[name="priority"]', form);

    var filter = 'all';
    var seed = seedTasks();
    var loaded = TL.store.get(TODO_KEY, null);
    var tasks = normalizeTasks(loaded);
    if (!Array.isArray(loaded)) {
      tasks = seed;
      save();
    }

    function uid() { return 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
    function esc(s) {
      return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    function todayKey(d) { d = d || new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }

    function seedTasks() {
      var now = Date.now();
      function at(offsetDays, h, m) {
        var d = new Date();
        d.setDate(d.getDate() + offsetDays);
        d.setHours(h, m, 0, 0);
        return d.getTime();
      }
      return [
        { id: uid(), title: '示例待办：检查网站链接是否正常', priority: 'high', dueAt: now + 3 * 3600 * 1000, done: false, createdAt: now - 1000, notified: false },
        { id: uid(), title: '示例待办：整理本周的课程作业', priority: 'mid', dueAt: at(1, 19, 30), done: false, createdAt: now - 2000, notified: false },
        { id: uid(), title: '示例待办：把个人经历补充完整', priority: 'low', dueAt: null, done: false, createdAt: now - 3000, notified: false },
        { id: uid(), title: '示例待办：完成一次番茄专注', priority: 'mid', dueAt: null, done: true, createdAt: now - 4000, completedAt: now - 3600 * 1000, notified: false }
      ];
    }

    function normalizeTasks(raw) {
      if (!Array.isArray(raw)) return [];
      var out = [];
      raw.forEach(function (t) {
        if (!t || typeof t !== 'object' || !t.title) return;
        out.push({
          id: typeof t.id === 'string' ? t.id : uid(),
          title: String(t.title).slice(0, 80),
          priority: PRIORITY_TEXT[t.priority] ? t.priority : 'mid',
          dueAt: (t.dueAt === null || t.dueAt === undefined || !isFinite(Number(t.dueAt))) ? null : Number(t.dueAt),
          done: !!t.done,
          createdAt: Number(t.createdAt) || Date.now(),
          completedAt: t.done ? (Number(t.completedAt) || Number(t.createdAt) || Date.now()) : null,
          notified: !!t.notified
        });
      });
      return out;
    }

    function save() {
      TL.store.set(TODO_KEY, tasks.map(function (t) {
        return { id: t.id, title: t.title, priority: t.priority, dueAt: t.dueAt, done: t.done, createdAt: t.createdAt, completedAt: t.completedAt || null, notified: !!t.notified };
      }));
    }
    function announce(msg) { if (live) live.textContent = msg; }

    function toInputValue(ts) {
      var d = new Date(ts);
      return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    }
    function sameDay(a, b) {
      var da = new Date(a), db = new Date(b);
      return da.getFullYear() === db.getFullYear() && da.getMonth() === db.getMonth() && da.getDate() === db.getDate();
    }
    function fmtDue(ts) {
      var d = new Date(ts);
      var now = new Date();
      var hm = pad(d.getHours()) + ':' + pad(d.getMinutes());
      if (sameDay(ts, now.getTime())) return '今天 ' + hm;
      var tmr = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
      if (sameDay(ts, tmr)) return '明天 ' + hm;
      if (d.getFullYear() === now.getFullYear()) return pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + hm;
      return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + hm;
    }
    function fmtRelative(ms) {
      if (ms <= 0) return '现在';
      var mins = Math.ceil(ms / 60000);
      if (mins <= 1) return '不到 1 分钟';
      if (mins < 60) return mins + ' 分钟';
      var h = Math.floor(mins / 60), m = mins % 60;
      return h + ' 小时' + (m ? ' ' + m + ' 分钟' : '');
    }
    function fmtDateTime(ts) {
      var d = new Date(ts);
      return pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    }

    function getStatus(task, now) {
      if (task.done) {
        return { label: '已完成', cls: 'st-done', dueCls: '', dueText: task.dueAt ? fmtDue(task.dueAt) : '' };
      }
      if (!task.dueAt) {
        return { label: '待办中', cls: 'st-todo', dueCls: '', dueText: '' };
      }
      var diff = task.dueAt - now;
      if (diff <= 0) {
        var overdueLong = now - task.dueAt > 24 * 3600 * 1000;
        return {
          label: overdueLong ? '已逾期' : '已到点',
          cls: 'st-over',
          dueCls: 'is-over',
          dueText: (overdueLong ? '已逾期 · ' : '到点了 · ') + fmtDateTime(task.dueAt)
        };
      }
      if (diff <= 3600 * 1000) {
        return { label: '即将到点', cls: 'st-soon', dueCls: 'is-soon', dueText: '还剩 ' + fmtRelative(diff) };
      }
      return { label: '待办中', cls: 'st-todo', dueCls: '', dueText: fmtDue(task.dueAt) };
    }

    var clockIcon = '<svg viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="4.6" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M6 3.3V6l1.8 1.2" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>';

    function itemHTML(t, now) {
      var st = getStatus(t, now);
      var pr = PRIORITY_TEXT[t.priority] || '中';
      return '' +
        '<div class="todo-item' + (t.done ? ' is-done' : '') + '" data-id="' + esc(t.id) + '" role="listitem">' +
          '<button class="todo-check" type="button" data-toggle="' + esc(t.id) + '" aria-pressed="' + (t.done ? 'true' : 'false') + '" aria-label="' + (t.done ? '标记为未完成' : '标记为已完成') + '：' + esc(t.title) + '"></button>' +
          '<div class="todo-content">' +
            '<div class="todo-title">' + esc(t.title) + '</div>' +
            '<div class="todo-meta">' +
              '<span class="prio-tag prio-tag--' + t.priority + '">' + pr + '优先级</span>' +
              (t.dueAt ? '<span class="todo-due ' + st.dueCls + '">' + clockIcon + '<span>' + esc(st.dueText) + '</span></span>' : '') +
              '<span class="todo-status ' + st.cls + '">' + st.label + '</span>' +
            '</div>' +
          '</div>' +
          '<button class="todo-del" type="button" data-del="' + esc(t.id) + '" aria-label="删除待办：' + esc(t.title) + '" title="删除">×</button>' +
        '</div>';
    }

    function emptyHTML() {
      var title, msg;
      if (filter === 'done') {
        title = '0'; msg = '还没有已完成的事项。先从最小的一件开始，做完就勾掉它。';
      } else if (filter === 'active') {
        title = 'OK'; msg = '进行中的待办清空了，干得漂亮。去喝口水，或者再加一件小事。';
      } else {
        title = '0'; msg = '清单是空的。写下一件两分钟就能开始的事吧。';
      }
      return '<div class="todo-empty"><b>' + title + '</b><p>' + msg + '</p></div>';
    }

    function updateDate() {
      if (!dateEl) return;
      var d = new Date();
      var wd = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][d.getDay()];
      dateEl.textContent = pad(d.getMonth() + 1) + '.' + pad(d.getDate()) + ' ' + wd;
    }

    function render(opts) {
      opts = opts || {};
      var now = Date.now();
      var total = tasks.length;
      var done = tasks.filter(function (t) { return t.done; }).length;
      var active = total - done;
      var counts = { all: total, active: active, done: done };

      filterBtns.forEach(function (btn) {
        var f = btn.getAttribute('data-filter');
        var on = f === filter;
        btn.classList.toggle('is-active', on);
        btn.setAttribute('aria-pressed', String(on));
        var b = $('b', btn);
        if (b) b.textContent = counts[f];
      });
      if (clearBtn) {
        clearBtn.hidden = done === 0;
        clearBtn.textContent = '清除已完成（' + done + '）';
      }
      if (progressFill) progressFill.style.width = (total ? Math.round((done / total) * 100) : 0) + '%';
      if (doneCountEl) doneCountEl.textContent = String(done);
      if (totalCountEl) totalCountEl.textContent = String(total);

      var sorted = tasks.slice().sort(function (a, b) {
        if (a.done !== b.done) return a.done ? 1 : -1;
        if (a.done) return (b.completedAt || 0) - (a.completedAt || 0) || b.createdAt - a.createdAt;
        return b.createdAt - a.createdAt;
      });
      var visible = sorted.filter(function (t) {
        if (filter === 'active') return !t.done;
        if (filter === 'done') return t.done;
        return true;
      });
      if (!visible.length) {
        list.innerHTML = emptyHTML();
      } else {
        list.innerHTML = visible.map(function (t) { return itemHTML(t, now); }).join('');
        if (opts.newId) {
          var fresh = list.querySelector('[data-id="' + opts.newId + '"]');
          if (fresh) fresh.classList.add('is-new');
        }
      }
      updateDate();
    }

    function addTask(e) {
      if (e) e.preventDefault();
      var title = input.value.trim().replace(/\s+/g, ' ');
      if (!title) {
        input.classList.add('is-invalid');
        TL.toast('先写下一件要做的事，再点添加。', { type: 'warn' });
        TL.sound.play('error');
        input.focus();
        return;
      }
      if (title.length > 60) title = title.slice(0, 60);
      var dueAt = null;
      if (dueInput.value) {
        var parsed = new Date(dueInput.value).getTime();
        if (!isFinite(parsed) || parsed <= Date.now()) {
          dueInput.classList.add('is-invalid');
          TL.toast('提醒时间需要晚于现在，换一个稍后的时间吧。', { type: 'warn' });
          TL.sound.play('error');
          dueInput.focus();
          return;
        }
        dueAt = parsed;
      }
      var prio = 'mid';
      prioInputs.forEach(function (r) { if (r.checked) prio = r.value; });
      var task = { id: uid(), title: title, priority: prio, dueAt: dueAt, done: false, createdAt: Date.now(), completedAt: null, notified: false };
      tasks.push(task);
      save();
      filter = 'all';
      input.value = '';
      input.classList.remove('is-invalid');
      dueInput.value = '';
      dueInput.classList.remove('is-invalid');
      prioInputs.forEach(function (r) { r.checked = (r.value === 'mid'); });
      render({ newId: task.id });
      announce('已添加待办：' + title + (dueAt ? '，将在 ' + fmtDue(dueAt) + ' 提醒' : ''));
      TL.toast(dueAt ? '已加入清单，' + fmtDue(dueAt) + ' 会提醒你。' : '已加入潮汐清单。', { type: 'success', duration: 2100 });
      TL.sound.play('tick');
      input.focus({ preventScroll: true });
      window.setTimeout(checkReminders, 120);
    }

    function toggleTask(id) {
      var t = tasks.filter(function (x) { return x.id === id; })[0];
      if (!t) return;
      t.done = !t.done;
      t.completedAt = t.done ? Date.now() : null;
      if (t.done) t.notified = true;
      save();
      render();
      if (t.done) {
        announce('已完成：' + t.title);
        var allDone = tasks.length > 0 && tasks.every(function (x) { return x.done; });
        TL.sound.play(allDone ? 'success' : 'tick');
        if (allDone) TL.toast('清单清空，今天收工！', { type: 'success', duration: 2600 });
      } else {
        announce('已恢复为待办：' + t.title);
        TL.sound.play('click');
      }
    }

    function deleteTask(id, itemEl) {
      var idx = -1;
      for (var i = 0; i < tasks.length; i++) if (tasks[i].id === id) { idx = i; break; }
      if (idx < 0) return;
      if (itemEl) itemEl.classList.add('is-removing');
      window.setTimeout(function () {
        var cur = -1;
        for (var k = 0; k < tasks.length; k++) if (tasks[k].id === id) { cur = k; break; }
        if (cur < 0) return;
        var removed = tasks.splice(cur, 1)[0];
        save();
        render();
        announce('已删除待办：' + removed.title);
        var short = removed.title.length > 16 ? removed.title.slice(0, 16) + '…' : removed.title;
        TL.toast('已删除「' + short + '」', {
          type: 'info', duration: 5600, actionLabel: '撤销',
          onAction: function () {
            var dup = tasks.some(function (x) { return x.id === removed.id; });
            if (!dup) {
              tasks.push(removed);
              save();
              filter = 'all';
              render({ newId: removed.id });
              announce('已恢复待办：' + removed.title);
              TL.toast('已恢复这项待办。', { type: 'success', duration: 1900 });
            }
          }
        });
      }, 200);
    }

    function checkReminders() {
      var now = Date.now();
      var fired = [];
      var changed = false;
      tasks.forEach(function (t) {
        if (!t.done && t.dueAt && !t.notified && t.dueAt <= now) {
          t.notified = true;
          changed = true;
          fired.push(t);
        }
      });
      if (!changed) return;
      save();
      render();
      fired.forEach(function (t, i) {
        window.setTimeout(function () {
          if (!tasks.some(function (x) { return x.id === t.id; })) return;
          TL.toast('待办提醒：「' + t.title + '」到点了。', { type: 'remind', duration: 6500 });
          TL.sound.play('remind');
          announce('待办提醒：' + t.title + ' 到点了');
          var r = root.getBoundingClientRect();
          var x = clamp(r.left + r.width * 0.68, 30, window.innerWidth - 30);
          var y = clamp(r.top + 120, 120, window.innerHeight - 120);
          TL.fx.puff(x, y, { count: 28, power: 1.1, upBias: 1.3, ringMax: 46, colors: ['#ff4a1c', '#ffc52e', '#1b3df0', '#14140f'] });
        }, i * 420);
      });
    }

    // ---- events
    form.addEventListener('submit', addTask);
    input.addEventListener('input', function () { input.classList.remove('is-invalid'); });
    dueInput.addEventListener('input', function () { dueInput.classList.remove('is-invalid'); });

    list.addEventListener('click', function (e) {
      var t = e.target.closest('[data-toggle]');
      if (t) {
        var id = t.getAttribute('data-toggle');
        var task = tasks.filter(function (x) { return x.id === id; })[0];
        toggleTask(id);
        if (task && task.done) {
          var r = t.getBoundingClientRect();
          TL.fx.puff(r.left + r.width / 2, r.top + r.height / 2, {
            count: 18, power: 0.95, upBias: 1.1, ringMax: 34,
            colors: task.priority === 'high' ? ['#ff4a1c', '#ffc52e', '#14140f'] : task.priority === 'mid' ? ['#ffc52e', '#1b3df0', '#14140f'] : ['#1b3df0', '#a9c414', '#14140f']
          });
        }
        return;
      }
      var d = e.target.closest('[data-del]');
      if (d) {
        deleteTask(d.getAttribute('data-del'), d.closest('.todo-item'));
      }
    });

    filterBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        filter = btn.getAttribute('data-filter') || 'all';
        render();
        TL.sound.play('click');
      });
    });

    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        var snapshot = tasks.slice();
        var count = tasks.filter(function (t) { return t.done; }).length;
        if (!count) return;
        tasks = tasks.filter(function (t) { return !t.done; });
        save();
        render();
        announce('已清除 ' + count + ' 项已完成待办');
        TL.toast('已清除 ' + count + ' 项已完成待办。', {
          type: 'info', duration: 5600, actionLabel: '撤销',
          onAction: function () {
            tasks = snapshot;
            save();
            render();
            announce('已恢复被清除的待办');
          }
        });
      });
    }

    doc.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (input.classList.contains('is-invalid')) { input.classList.remove('is-invalid'); input.blur(); }
      if (dueInput.classList.contains('is-invalid')) { dueInput.classList.remove('is-invalid'); }
    });

    window.setInterval(checkReminders, 4000);
    // refresh relative statuses (e.g. "即将到点") without touching the inputs
    window.setInterval(function () {
      if (doc.hidden) return;
      if (doc.querySelector('dialog[open]') || doc.body.classList.contains('menu-open')) return;
      if (doc.activeElement && doc.activeElement.closest && doc.activeElement.closest('#todo-form')) return;
      render();
    }, 30000);
    window.setInterval(function () { if (dueInput) dueInput.min = toInputValue(Date.now()); }, 30000);
    doc.addEventListener('visibilitychange', function () { if (!doc.hidden) checkReminders(); });
    window.addEventListener('focus', checkReminders);
    if (dueInput) dueInput.min = toInputValue(Date.now());

    render();
    window.setTimeout(checkReminders, 400);
  }

  /* ========================================================================
     PROJECT ARCHIVE — filters + native dialog
     ======================================================================== */
  function loadProjects() {
    var list = (window.TL_CONTENT && window.TL_CONTENT.works && window.TL_CONTENT.works.projects) || [];
    var map = {};
    var order = [];
    list.forEach(function (p, i) {
      if (!p || typeof p !== 'object') return;
      var id = p.id || ('p' + (i + 1));
      var copy = {};
      Object.keys(p).forEach(function (k) { copy[k] = p[k]; });
      copy.id = id;
      if (['blue', 'orange', 'lime', 'ink'].indexOf(copy.theme) < 0) copy.theme = 'blue';
      if (!copy.cat) copy.cat = 'todo';
      map[id] = copy;
      order.push(id);
    });
    return { map: map, order: order };
  }

  function initProjects() {
    var filterWrap = $('#work-filters');
    var grid = $('#work-grid');
    if (!grid) return;
    var loaded = loadProjects();
    var PROJECTS = loaded.map;
    var PROJECT_ORDER = loaded.order;
    var cards = $$('.work-card', grid);
    var dialog = $('#project-dialog');
    var scrollBox = $('#pd-scroll');
    if (!cards.length || !PROJECT_ORDER.length || !dialog || !scrollBox) return;
    var currentId = null;

    function pe(v) {
      return String(v == null ? '' : v)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/\n/g, '<br>');
    }

    function projectHTML(p) {
      var idx = PROJECT_ORDER.indexOf(p.id);
      var no = pad(idx + 1);
      var nextId = PROJECT_ORDER[(idx + 1) % PROJECT_ORDER.length];
      var next = PROJECTS[nextId] || p;
      var metrics = (p.metrics || []).map(function (m) {
        return '<div class="pd-metric"><b>' + pe(m && m.b) + '</b><small>' + pe(m && m.s) + '</small></div>';
      }).join('');
      var actions = (p.actions || []).map(function (a) { return '<li>' + pe(a) + '</li>'; }).join('');
      var tags = (p.tags || []).map(function (t) { return '<span class="pd-tag">' + pe(t) + '</span>'; }).join('');
      return '' +
        '<div class="pd-hero" data-theme="' + pe(p.theme) + '">' +
          '<div class="pd-no" aria-hidden="true">' + no + '</div>' +
          '<div class="pd-cat-row"><span class="pd-chip">' + pe(p.category) + '</span><span class="pd-year">' + pe(p.year) + ' · ' + pe(p.role) + '</span></div>' +
          '<h2 id="pd-title">' + pe(p.title) + '</h2>' +
          '<p class="pd-sub">' + pe(p.subtitle) + '</p>' +
          '<div class="pd-metrics">' + metrics + '</div>' +
        '</div>' +
        '<div class="pd-section"><h4>01 / 问题与背景</h4><p>' + pe(p.problem) + '</p></div>' +
        '<div class="pd-section"><h4>02 / 我做了什么</h4><ol class="pd-actions-list">' + actions + '</ol></div>' +
        '<div class="pd-result"><small>结果 / RESULT</small><p>' + pe(p.result) + '</p></div>' +
        '<div class="pd-quote"><small>一个发现 / INSIGHT</small><p>' + pe(p.finding) + '</p></div>' +
        '<div class="pd-section"><h4>03 / 带走的</h4><p>' + pe(p.takeaway) + '</p></div>' +
        '<div class="pd-tags">' + tags + '</div>' +
        '<div class="pd-bottom">' +
          '<button class="btn btn-ink btn-sm" type="button" data-close-dialog><span class="arr" aria-hidden="true">←</span> 返回作品列表</button>' +
          '<button class="pd-next" type="button" data-next-project="' + pe(next.id) + '">下一个档案：' + pe(next.title) + ' →</button>' +
        '</div>';
    }

    function renderProject(id) {
      var p = PROJECTS[id];
      if (!p) return;
      currentId = id;
      scrollBox.innerHTML = projectHTML(p);
      scrollBox.scrollTop = 0;
    }

    function openProject(id) {
      renderProject(id);
      if (!dialog.open) {
        try { dialog.showModal(); } catch (e) { dialog.setAttribute('open', ''); }
      }
      setModalOpen(true);
      var backBtn = $('.modal-back-btn', dialog);
      if (backBtn) window.setTimeout(function () { try { backBtn.focus(); } catch (e) {} }, 30);
    }

    function closeDialog() {
      try { if (dialog.open) dialog.close('close'); else dialog.removeAttribute('open'); } catch (e) { dialog.removeAttribute('open'); }
      setModalOpen(false);
    }

    grid.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-project]');
      if (!btn) return;
      var id = btn.getAttribute('data-project');
      if (PROJECTS[id]) openProject(id);
    });

    $$('[data-close-dialog]', dialog).forEach(function (btn) {
      btn.addEventListener('click', closeDialog);
    });
    scrollBox.addEventListener('click', function (e) {
      var close = e.target.closest('[data-close-dialog]');
      if (close) { closeDialog(); return; }
      var next = e.target.closest('[data-next-project]');
      if (next) {
        var nid = next.getAttribute('data-next-project');
        if (PROJECTS[nid]) {
          renderProject(nid);
          TL.sound.play('tick');
          var backBtn = $('.modal-back-btn', dialog);
          if (backBtn) backBtn.focus();
        }
      }
    });
    dialog.addEventListener('click', function (e) {
      if (e.target === dialog) closeDialog();
    });
    dialog.addEventListener('close', function () { setModalOpen(false); });
    dialog.addEventListener('cancel', function () { setModalOpen(false); });

    if (filterWrap) {
      var filterBtns = $$('.wf-btn', filterWrap);
      filterBtns.forEach(function (btn) {
        btn.addEventListener('click', function () {
          var f = btn.getAttribute('data-filter') || 'all';
          filterBtns.forEach(function (b) {
            var on = b === btn;
            b.classList.toggle('is-active', on);
            b.setAttribute('aria-pressed', String(on));
          });
          var shown = 0;
          cards.forEach(function (card) {
            var match = f === 'all' || card.getAttribute('data-cat') === f;
            card.classList.toggle('is-hidden', !match);
            card.classList.remove('is-enter');
            if (match) {
              shown++;
              void card.offsetWidth;
              card.style.animationDelay = (shown - 1) * 55 + 'ms';
              card.classList.add('is-enter');
            }
          });
          TL.sound.play('click');
        });
      });
    }
  }

  /* ========================================================================
     Init
     ======================================================================== */
  function init() {
    initPomodoro();
    initTodo();
    initProjects();
  }

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init);
  else init();
})();
