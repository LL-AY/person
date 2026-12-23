/* ==========================================================================
   TIDE LOG · 潮汐档案 — admin.js
   后台管理：本机口令 → 编辑内容 → 存本机草稿 → 导出 / 发布到 GitHub
   ========================================================================== */
(function () {
  'use strict';

  var doc = document;
  var U = window.TLContent || {};
  var $ = function (s, c) { return (c || doc).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || doc).querySelectorAll(s)); };

  /* ------------------------------------------------------------------------
     Storage helpers
     ------------------------------------------------------------------------ */
  var LS = {
    draft: U.DRAFT_KEY || 'tidelog.content.draft.v1',
    pass: 'tidelog.admin.pass.v1',
    session: 'tidelog.admin.session.v1',
    gh: 'tidelog.admin.gh.v1',
    token: 'tidelog.admin.token.v1',
    savedAt: 'tidelog.admin.savedAt.v1',
    lastPublish: 'tidelog.admin.lastPublish.v1'
  };

  function readLS(key, fallback) {
    try {
      var raw = window.localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (e) { return fallback; }
  }
  function writeLS(key, value) {
    try { window.localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
  }
  function removeLS(key) { try { window.localStorage.removeItem(key); } catch (e) {} }

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function merge(base, over) {
    if (U.merge) return U.merge(base, over);
    return over;
  }
  function esc(s) {
    if (U.esc) return U.esc(s);
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function isPending(v) {
    if (U.isPending) return U.isPending(v);
    return JSON.stringify(v == null ? '' : v).indexOf('待填写') !== -1;
  }
  function pad2(n) { n = Number(n) || 0; return (n < 10 ? '0' : '') + n; }

  function getPath(obj, path) {
    var parts = String(path).split('.');
    var cur = obj;
    for (var i = 0; i < parts.length; i++) {
      if (cur == null) return undefined;
      cur = cur[parts[i]];
    }
    return cur;
  }
  function setPath(obj, path, value) {
    var parts = String(path).split('.');
    var cur = obj;
    for (var i = 0; i < parts.length - 1; i++) {
      var k = parts[i];
      if (cur[k] == null || typeof cur[k] !== 'object') cur[k] = /^\d+$/.test(parts[i + 1]) ? [] : {};
      cur = cur[k];
    }
    cur[parts[parts.length - 1]] = value;
  }

  /* ------------------------------------------------------------------------
     State
     ------------------------------------------------------------------------ */
  var DEFAULTS = clone(U.defaults || window.TL_CONTENT_DEFAULT || {});
  var state = merge(clone(DEFAULTS), readLS(LS.draft, null) || {});
  var currentView = 'overview';
  var lastRenderedView = null;
  var saveTimer = null;
  var saving = false;
  var toastTimer = null;
  var toastAction = null;

  /* ------------------------------------------------------------------------
     Toast
     ------------------------------------------------------------------------ */
  function toast(msg, opts) {
    opts = opts || {};
    var el = $('#adm-toast');
    if (!el) return;
    toastAction = opts.onAction || null;
    el.innerHTML = '<span>' + esc(msg) + '</span>' +
      (opts.actionLabel ? ' <button type="button" class="adm-toast-act" id="adm-toast-act">' + esc(opts.actionLabel) + '</button>' : '');
    el.classList.toggle('is-warn', opts.warn === true);
    el.classList.add('is-on');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      el.classList.remove('is-on');
      toastAction = null;
      window.setTimeout(function () { if (!el.classList.contains('is-on')) el.innerHTML = ''; }, 260);
    }, opts.duration || 2600);
  }
  function flash(msg) { toast(msg, { duration: 1500 }); }

  /* ------------------------------------------------------------------------
     Gate
     ------------------------------------------------------------------------ */
  function fallbackHash(str) {
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0; i < str.length; i++) {
      var ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return ('00000000' + (h2 >>> 0).toString(16)).slice(-8) + ('00000000' + (h1 >>> 0).toString(16)).slice(-8) + '-fallback';
  }
  function hashStr(str) {
    try {
      if (window.crypto && window.crypto.subtle && window.TextEncoder) {
        return window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(str)).then(function (buf) {
          return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
        }).catch(function () { return fallbackHash(str); });
      }
    } catch (e) {}
    return Promise.resolve(fallbackHash(str));
  }

  function shakeGate() {
    var card = $('.gate-card');
    if (!card) return;
    card.classList.remove('is-shake');
    void card.offsetWidth;
    card.classList.add('is-shake');
  }

  function initGate() {
    var gate = $('#gate');
    var shell = $('#shell');
    var pubTop = $('#btn-publish-top');
    if (window.sessionStorage.getItem(LS.session) === '1') {
      openShell();
      return;
    }
    gate.hidden = false;
    shell.hidden = true;
    pubTop.hidden = true;

    var stored = readLS(LS.pass, '');
    var setup = !stored;
    gate.dataset.mode = setup ? 'setup' : 'login';
    $('#gate-title').textContent = setup ? '设置本机管理口令' : '进入后台管理';
    $('#gate-desc').textContent = setup
      ? '第一次使用后台：先给这台设备设一个管理口令（至少 4 位）。之后在这台浏览器打开后台，都要先输入它。'
      : '输入这台设备上设置过的管理口令。它不是网站访客的登录，访客只看公开页面。';
    $('#gate-pass-label').textContent = setup ? '设置管理口令' : '本机管理口令';
    $('#gate-confirm-wrap').hidden = !setup;
    $('#gate-forgot').hidden = setup;
    $('#gate-submit').textContent = setup ? '设置并进入' : '进入后台';
    $('#gate-pass').value = '';
    $('#gate-pass2').value = '';
    $('#gate-err').textContent = '';
    $('#gate-pass').setAttribute('autocomplete', setup ? 'new-password' : 'current-password');
    window.setTimeout(function () { try { $('#gate-pass').focus(); } catch (e) {} }, 60);
  }

  function openShell() {
    var gate = $('#gate');
    gate.hidden = true;
    $('#shell').hidden = false;
    $('#btn-publish-top').hidden = false;
    buildNav();
    var view = viewFromHash();
    if (!window.location.hash) {
      try { window.history.replaceState(null, '', '#/overview'); } catch (e) {}
    }
    renderView(view);
  }

  function logout() {
    try { window.sessionStorage.removeItem(LS.session); } catch (e) {}
    lastRenderedView = null;
    initGate();
  }

  /* ------------------------------------------------------------------------
     Save / draft status
     ------------------------------------------------------------------------ */
  function updateSavedLabel() {
    var el = $('#saved-at');
    if (!el) return;
    var ts = readLS(LS.savedAt, 0);
    if (!ts) { el.textContent = ''; return; }
    var d = new Date(ts);
    el.textContent = '上次保存 ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
  }
  function updatePill() {
    var pill = $('#save-pill');
    if (!pill) return;
    pill.classList.remove('is-clean', 'is-draft', 'is-saving');
    if (saving) {
      pill.classList.add('is-saving');
      pill.textContent = '正在保存…';
      return;
    }
    var hasDraft = readLS(LS.draft, null) !== null;
    if (hasDraft) {
      pill.classList.add('is-draft');
      pill.textContent = '本机草稿生效中';
    } else {
      pill.classList.add('is-clean');
      pill.textContent = '与线上内容一致';
    }
  }
  function saveDraftNow() {
    saveTimer = null;
    saving = false;
    try {
      var same = JSON.stringify(state) === JSON.stringify(DEFAULTS);
      if (same) removeLS(LS.draft); else writeLS(LS.draft, state);
      writeLS(LS.savedAt, Date.now());
    } catch (e) {
      toast('保存到本机失败：浏览器存储可能已满或被禁用。', { warn: true, duration: 4200 });
    }
    updatePill();
    updateSavedLabel();
  }
  function markDirty() {
    saving = true;
    updatePill();
    if (saveTimer) window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(saveDraftNow, 320);
  }

  /* ------------------------------------------------------------------------
     HTML field helpers
     ------------------------------------------------------------------------ */
  function field(o) {
    var val = getPath(state, o.path);
    var id = 'f_' + String(o.path).replace(/[^\w]/g, '_');
    var input;
    if (o.type === 'textarea') {
      input = '<textarea class="adm-in adm-in--area" id="' + id + '" data-bind="' + esc(o.path) + '" rows="' + (o.rows || 3) + '" placeholder="' + esc(o.placeholder || '') + '">' + esc(val == null ? '' : val) + '</textarea>';
    } else if (o.type === 'select') {
      input = '<select class="adm-in adm-in--sel" id="' + id + '" data-bind="' + esc(o.path) + '">' +
        (o.options || []).map(function (opt) {
          var v = Array.isArray(opt) ? opt[0] : opt.value;
          var l = Array.isArray(opt) ? opt[1] : opt.label;
          return '<option value="' + esc(v) + '"' + (String(val) === String(v) ? ' selected' : '') + '>' + esc(l) + '</option>';
        }).join('') + '</select>';
    } else {
      input = '<input class="adm-in" id="' + id + '" type="' + (o.type || 'text') + '" data-bind="' + esc(o.path) + '" value="' + esc(val == null ? '' : val) + '" placeholder="' + esc(o.placeholder || '') + '"' + (o.attrs || '') + '>';
    }
    return '<div class="adm-field' + (o.cls ? ' ' + o.cls : '') + '">' +
      '<label class="adm-label" for="' + id + '">' + esc(o.label || '') + (o.hint ? ' <em>' + esc(o.hint) + '</em>' : '') + '</label>' +
      input +
      (o.note ? '<p class="adm-note">' + esc(o.note) + '</p>' : '') +
    '</div>';
  }

  function addBtn(listPath, template, label) {
    var tpl = template == null ? '' : ' data-tpl="' + esc(JSON.stringify(template)) + '"';
    return '<button class="adm-btn adm-btn--sm adm-btn--blue" type="button" data-act="add" data-list="' + esc(listPath) + '"' + tpl + '>＋ ' + esc(label || '添加一条') + '</button>';
  }
  function addMini(listPath, template) {
    var tpl = template == null ? '' : ' data-tpl="' + esc(JSON.stringify(template)) + '"';
    return '<button class="adm-mini adm-mini--add" type="button" data-act="add" data-list="' + esc(listPath) + '"' + tpl + ' title="添加一条" aria-label="添加一条">＋</button>';
  }
  function delMini(listPath, index, label) {
    return '<button class="adm-mini adm-mini--danger" type="button" data-act="del" data-list="' + esc(listPath) + '" data-index="' + index + '" title="' + esc(label || '删除这一条') + '" aria-label="' + esc(label || '删除这一条') + '">×</button>';
  }

  /* string array editor (inside list items or cards) */
  function stringList(o) {
    var arr = getPath(state, o.path) || [];
    var html = '<div class="adm-subfields">' +
      '<div class="adm-subhead"><span class="adm-sublabel">' + esc(o.label) + '</span>' + (o.hint ? '<em>' + esc(o.hint) + '</em>' : '') +
      addMini(o.path, null) + '</div>';
    if (!arr.length) html += '<p class="adm-note">暂时没有条目，点右上角 ＋ 添加。</p>';
    html += arr.map(function (val, j) {
      var p = o.path + '.' + j;
      var input = o.multiline
        ? '<textarea class="adm-in adm-in--area" data-bind="' + esc(p) + '" rows="2" placeholder="' + esc(o.placeholder || '') + '">' + esc(val == null ? '' : val) + '</textarea>'
        : '<input class="adm-in" type="text" data-bind="' + esc(p) + '" value="' + esc(val == null ? '' : val) + '" placeholder="' + esc(o.placeholder || '') + '">';
      return '<div class="adm-srow' + (o.multiline ? ' adm-srow--area' : '') + '">' + input + delMini(o.path, j) + '</div>';
    }).join('');
    return html + '</div>';
  }

  /* array of small objects: { key: value } */
  function pairList(o) {
    var arr = getPath(state, o.path) || [];
    var colCls = o.keys.length >= 3 ? ' adm-pair--3' : '';
    var html = '<div class="adm-subfields">' +
      '<div class="adm-subhead"><span class="adm-sublabel">' + esc(o.label) + '</span>' + (o.hint ? '<em>' + esc(o.hint) + '</em>' : '') +
      addMini(o.path, o.template) + '</div>';
    if (!arr.length) html += '<p class="adm-note">暂时没有条目，点右上角 ＋ 添加。</p>';
    html += arr.map(function (item, j) {
      var cols = o.keys.map(function (k) {
        var p = o.path + '.' + j + '.' + k.key;
        var val = item ? item[k.key] : '';
        if (val == null) val = '';
        var aria = ' aria-label="' + esc(k.label || k.key) + '"';
        if (k.textarea) {
          return '<textarea class="adm-in adm-in--area" data-bind="' + esc(p) + '" rows="2" placeholder="' + esc(k.placeholder || '') + '"' + aria + '>' + esc(val) + '</textarea>';
        }
        return '<input class="adm-in" type="text" data-bind="' + esc(p) + '" value="' + esc(val) + '" placeholder="' + esc(k.placeholder || '') + '"' + aria + '>';
      }).join('');
      var rowCls = o.keys.length === 1 ? 'adm-srow' : ('adm-pair' + colCls);
      return '<div class="' + rowCls + '">' + cols + delMini(o.path, j) + '</div>';
    }).join('');
    return html + '</div>';
  }

  function itemBar(path, i, len, title) {
    return '<div class="adm-item-bar">' +
      '<span class="adm-item-no">' + pad2(i + 1) + '</span>' +
      '<strong class="adm-item-title">' + esc(title || '未命名') + '</strong>' +
      '<span class="adm-item-ctrls">' +
        '<button class="adm-mini" type="button" data-act="up" data-list="' + esc(path) + '" data-index="' + i + '" title="上移" aria-label="上移"' + (i === 0 ? ' disabled' : '') + '>↑</button>' +
        '<button class="adm-mini" type="button" data-act="down" data-list="' + esc(path) + '" data-index="' + i + '" title="下移" aria-label="下移"' + (i === len - 1 ? ' disabled' : '') + '>↓</button>' +
        '<button class="adm-mini adm-mini--danger" type="button" data-act="del" data-list="' + esc(path) + '" data-index="' + i + '" title="删除这一条" aria-label="删除这一条">×</button>' +
      '</span>' +
    '</div>';
  }

  function listEditor(o) {
    var arr = getPath(state, o.path) || [];
    var html = '<div class="adm-listblock">' +
      '<div class="adm-listhead">' +
        '<div><h3 class="adm-subtitle">' + esc(o.label) + '</h3>' + (o.desc ? '<p class="adm-note">' + o.desc + '</p>' : '') + '</div>' +
        (o.noAdd ? '' : addBtn(o.path, o.template, o.addLabel || '添加一条')) +
      '</div>';
    if (!arr.length) html += '<div class="adm-empty">' + esc(o.empty || '还没有内容，点右上角按钮添加一条。') + '</div>';
    arr.forEach(function (item, i) {
      var title = o.itemTitle ? o.itemTitle(item, i) : ('第 ' + (i + 1) + ' 条');
      html += '<div class="adm-item">' + itemBar(o.path, i, arr.length, title) +
        '<div class="adm-item-body' + (o.cols2 ? ' adm-cols-2' : '') + '">' + o.fields(item, i) + '</div>' +
      '</div>';
    });
    return html + '</div>';
  }

  function sectionTitle(title, desc) {
    return '<div class="adm-cardhead"><h2>' + esc(title) + '</h2>' + (desc ? '<p>' + desc + '</p>' : '') + '</div>';
  }

  var MARKUP_TIP = '<p class="adm-rule-note"><b>文案小规则：</b><code>**文字**</code> 加粗 · <code>__文字__</code> 用在标题里变细体 · <code>`文字`</code> 等宽样式 · <code>【……】</code> 会自动套上「待填写」虚线下划线 · 直接回车就是换行。</p>';

  function statCard(v, label, en) {
    return '<div class="adm-stat"><b>' + esc(v) + '</b><span>' + esc(label) + '</span><small>' + esc(en) + '</small></div>';
  }
  function quickBtn(view, title, sub) {
    return '<button class="adm-quickbtn" type="button" data-act="goto" data-view="' + view + '"><span><b>' + esc(title) + '</b><br><small>' + esc(sub) + '</small></span><i>→</i></button>';
  }

  /* ------------------------------------------------------------------------
     View: overview
     ------------------------------------------------------------------------ */
  function publishMetaHTML(lastPub) {
    if (!lastPub) {
      return '<p class="adm-note" style="margin-top:0">这台设备还没有发布记录。到「发布设置」填好 GitHub 仓库信息和令牌后，就能把本机草稿直接发布到公开仓库；也可以在发布设置里导出 JSON 备份。</p>';
    }
    var d = new Date(lastPub.at);
    return '<div class="adm-pubmeta">' +
      '上次发布：<b>' + esc(d.toLocaleString('zh-CN', { hour12: false })) + '</b><br>' +
      '仓库：<b>' + esc(lastPub.owner + '/' + lastPub.repo) + '</b> · 分支 ' + esc(lastPub.branch) + ' · 文件 ' + esc(lastPub.path) +
      (lastPub.commit ? '<br>提交：<b>' + esc(String(lastPub.commit).slice(0, 7)) + '</b>' : '') +
      (lastPub.siteUrl ? '<br>公开网址：<b>' + esc(lastPub.siteUrl) + '</b>' : '') +
      (lastPub.commitUrl ? ' · <a href="' + esc(lastPub.commitUrl) + '" target="_blank" rel="noopener">查看提交 ↗</a>' : '') +
      '</div>';
  }

  function renderOverview() {
    var pending = (JSON.stringify(state).match(/待填写/g) || []).length;
    var cats = state.skills.categories || [];
    var doneCats = cats.filter(function (c) { return !isPending(c); }).length;
    var projects = state.works.projects || [];
    var doneProj = projects.filter(function (p) { return p.cat === 'done'; }).length;
    var lastPub = readLS(LS.lastPublish, null);
    var hobbyFacts = (state.about.hobbies || []).reduce(function (n, hb) { return n + ((hb.facts || []).length); }, 0);

    var html = '<div class="adm-hero">' +
      '<div class="adm-hero-main">' +
        '<span class="adm-hero-kicker">DASHBOARD / 值班台</span>' +
        '<h2>网站内容，<em>随时可改。</em></h2>' +
        '<p>左边每个板块对应网站的一个页面或一类信息。改动会先保存在这台设备的浏览器里，点「查看对应页面」就能看到效果；满意之后到「发布设置」发布到 GitHub，公开网址上的内容才会更新。</p>' +
      '</div>' +
      '<div class="adm-hero-side"><small>STILL TO FILL</small><b>' + pending + '</b><span>处「待填写」占位等待补充</span></div>' +
    '</div>';

    html += '<div class="adm-stats">' +
      statCard(state.journey.entries.length, '经历条目', 'JOURNEY') +
      statCard(doneProj + ' / ' + projects.length, '已填写项目', 'WORKS') +
      statCard(doneCats + ' / ' + cats.length, '已填写能力分类', 'SKILLS') +
      statCard(state.about.tags.length, '个人标签', 'TAGS') +
      statCard(state.goals.bucket.items.length, '愿望清单', 'WISH LIST') +
      statCard(state.contact.faq.length, '常见问题', 'FAQ') +
      statCard(hobbyFacts, '爱好细节', 'HOBBIES') +
      statCard((state.profile.roles || []).length, '首页轮播句', 'ROLES') +
    '</div>';

    html += '<div class="adm-card">' + sectionTitle('从哪里开始', '不确定写什么时，先处理带【待填写】的占位；每填好一处，就去对应页面看一眼。') +
      '<div class="adm-quick">' +
        quickBtn('profile', '基本信息', '姓名 / 班级 / 邮箱 / 页脚') +
        quickBtn('about', '关于页', '自述 / 能力自评 / 爱好 / 标签') +
        quickBtn('skills', '能力页', '能力分类 / 技能清单 / 想学的') +
        quickBtn('journey', '经历页', '时间线 / 经历条目 / 填写建议') +
        quickBtn('works', '成果页', '项目记录 / 成果说明') +
        quickBtn('goals', '目标页', '座右铭 / 目标 / 愿望 / 原则') +
        quickBtn('contact', '联系页', '主题 / 联系信息 / FAQ') +
        quickBtn('home', '首页', '首屏文案 / 当前状态 / 爱好卡片') +
        quickBtn('publish', '发布与备份', '导出 JSON / 发布到 GitHub') +
      '</div>' +
    '</div>';

    html += '<div class="adm-card">' + sectionTitle('发布状态', '') + '<div id="pub-meta">' + publishMetaHTML(lastPub) + '</div></div>';
    return html;
  }

  /* ------------------------------------------------------------------------
     View: profile
     ------------------------------------------------------------------------ */
  function renderProfile() {
    return '<div class="adm-card">' +
      sectionTitle('全站基本信息', '下面这些会同步到全站：顶部与页脚、首页、学生卡、联系页、明信片等。改完保存后，点右上角「查看网站」或本页「查看对应页面」确认效果。') +
      '<div class="adm-grid2">' +
        field({ label: '姓名', path: 'profile.name' }) +
        field({ label: '英文名 / 拼音', path: 'profile.nameEn' }) +
        field({ label: '缩写标记', path: 'profile.initials', hint: '左上角与页脚的小方块', note: '例如 LJH。最多 3～4 个字符比较好看。' }) +
        field({ label: '爱好', path: 'profile.hobbies', note: '一句话写法，例如：游戏、健身。' }) +
        field({ label: '班级全称', path: 'profile.className' }) +
        field({ label: '班级简称', path: 'profile.classShort', note: '用在移动端顶栏和首页粒子球文字，例如「数字经济2501」。' }) +
        field({ label: '邮箱', path: 'profile.email', type: 'email', note: '所有「复制邮箱」「打开邮件应用」都会跟着改。' }) +
        field({ label: '专业方向', path: 'profile.direction', hint: '显示在关于页学生卡上' }) +
        field({ label: '身份状态', path: 'profile.status', hint: '学生卡右下' }) +
        field({ label: '课程 / 站点说明', path: 'profile.course', hint: '页脚副标题' }) +
      '</div>' +
      '<div class="adm-subblock">' +
        sectionTitle('首页大标题下方轮播的身份', '每隔几秒轮换一行；短的、真实的比长的好看。') +
        stringList({ path: 'profile.roles', label: '轮播句子', placeholder: '例如：数字经济2501班学生' }) +
      '</div>' +
      field({ label: '页脚说明', path: 'profile.footerNote', type: 'textarea', rows: 3, hint: '全站页脚', note: '支持上面的文案小规则。如果以后把经历都填完了，可以在这里删掉「待填写」「未编造」的说法。' }) +
    '</div>' + MARKUP_TIP;
  }

  /* ------------------------------------------------------------------------
     View: home
     ------------------------------------------------------------------------ */
  function renderHome() {
    return '<div class="adm-card">' +
      sectionTitle('首页首屏文案', '首页第一屏的自我介绍与标签。') +
      field({ label: '眉标（姓名上方的说明）', path: 'home.metaPlain', hint: '第一行小字' }) +
      field({ label: '自我介绍', path: 'home.lead', type: 'textarea', rows: 3, note: '显示在姓名和轮播身份的下面。' }) +
      field({ label: '底部提示', path: 'home.note', type: 'textarea', rows: 2, note: '首屏按钮下方、时钟上面的那一句。' }) +
    '</div>' +
    '<div class="adm-card">' +
      sectionTitle('首页「当前状态」列表', '「目前能确定的就这些」下面的四行状态。可以增删，也可以改成你最近真正在做的事。') +
      listEditor({
        path: 'home.ledger',
        label: '状态条目',
        addLabel: '添加一条状态',
        template: { title: '新的事项', desc: '', cat: '课程', status: '待填写', tone: 's-ink', time: '—' },
        itemTitle: function (it) { return it.title || '未命名事项'; },
        fields: function (it, i) {
          var b = 'home.ledger.' + i;
          return '<div class="adm-grid2">' +
            field({ label: '事项', path: b + '.title' }) +
            field({ label: '分类', path: b + '.cat', placeholder: '课程 / 经历 / 能力 / 生活' }) +
            field({ label: '状态文字', path: b + '.status' }) +
            field({ label: '状态颜色', path: b + '.tone', type: 'select', options: [['s-orange', '橙色'], ['s-ink', '墨黑'], ['s-blue', '蓝色'], ['s-lime', '黄绿']] }) +
            field({ label: '时间', path: b + '.time', placeholder: '2026.12 或 —' }) +
          '</div>' +
          field({ label: '说明', path: b + '.desc', type: 'textarea', rows: 2 });
        }
      }) +
    '</div>' +
    '<div class="adm-card">' +
      sectionTitle('首页「两个普通爱好」', '左侧段落和右侧两张彩色卡片。卡片的蓝 / 黄绿配色是固定的，改文字就行。') +
      field({ label: '左侧段落', path: 'home.hobbyCopy', type: 'textarea', rows: 3 }) +
      listEditor({
        path: 'home.hobbyTiles',
        label: '爱好卡片',
        noAdd: true,
        empty: '建议保留两张卡片。',
        itemTitle: function (it) { return it.label || '爱好卡片'; },
        fields: function (it, i) {
          var b = 'home.hobbyTiles.' + i;
          return '<div class="adm-grid2">' +
            field({ label: '顶部标签', path: b + '.label' }) +
            field({ label: '大字', path: b + '.word' }) +
            field({ label: '大字旁边的小字', path: b + '.sub' }) +
            field({ label: '底部链接文字', path: b + '.foot' }) +
          '</div>' +
          field({ label: '描述', path: b + '.desc', type: 'textarea', rows: 2 });
        }
      }) +
    '</div>';
  }

  /* ------------------------------------------------------------------------
     View: about
     ------------------------------------------------------------------------ */
  function hobbyEditor(hb, idx) {
    var base = 'about.hobbies.' + idx;
    return '<div class="adm-subblock">' +
      sectionTitle(idx === 0 ? '爱好一 · 游戏卡片（深色）' : '爱好二 · 健身卡片（亮色）', '卡片样式是固定的；这里只改文字。') +
      '<div class="adm-grid2">' +
        field({ label: '顶部标签', path: base + '.label' }) +
        field({ label: '右上角短语', path: base + '.badge' }) +
        field({ label: '背景大字', path: base + '.word' }) +
        field({ label: '右下角引号句', path: base + '.quote' }) +
      '</div>' +
      field({ label: '标题', path: base + '.title', type: 'textarea', rows: 2, hint: '可换行' }) +
      field({ label: '描述', path: base + '.desc', type: 'textarea', rows: 2 }) +
      pairList({
        path: base + '.facts', label: '三个小事实', hint: '左边是值，右边是说明',
        template: { b: '待填写', s: '说明' },
        keys: [{ key: 'b', placeholder: '待填写 或 真实值' }, { key: 's', placeholder: '说明，例如：训练频率' }]
      }) +
      stringList({ path: base + '.list', label: '三条补充说明', placeholder: '【待填写：补充说明】', multiline: true }) +
    '</div>';
  }

  function renderAbout() {
    var hbs = state.about.hobbies || [];
    var html = '<div class="adm-card">' +
      sectionTitle('关于页开头与自述', '章节导语、档案卡旁边的自述段落。') +
      field({ label: '章节导语', path: 'about.lead', type: 'textarea', rows: 2 }) +
      field({ label: '自述导语', path: 'about.bioLead', type: 'textarea', rows: 2 }) +
      stringList({ path: 'about.bio', label: '自述段落', hint: '每一段一条', placeholder: '写一段真实的介绍，或留【待填写：……】', multiline: true }) +
    '</div>';

    html += '<div class="adm-card">' +
      sectionTitle('学生卡与基本信息表', '学生卡上的方向、状态在「基本信息」里改；这里改基本信息表的行和右下角说明。') +
      pairList({
        path: 'about.snap', label: '基本信息行', hint: '左边英文标签，右边内容',
        template: { k: 'KEY', v: '【待填写】' },
        keys: [{ key: 'k', placeholder: 'NAME / CLASS / MAJOR…' }, { key: 'v', placeholder: '内容', textarea: false }]
      }) +
      field({ label: '学生卡下方说明', path: 'about.idCaption' }) +
    '</div>';

    html += '<div class="adm-card">' +
      sectionTitle('能力自评占位块', '关于页中间「能力介绍，先空着」这一节：左边一张待填写卡片，右边一组待填写行。') +
      field({ label: '小标题', path: 'about.ability.sub', type: 'textarea', rows: 2, hint: '标题下的说明' }) +
      '<div class="adm-grid2">' +
        field({ label: '卡片标题', path: 'about.ability.pendingTitle' }) +
        field({ label: '卡片正文', path: 'about.ability.pendingText', type: 'textarea', rows: 2 }) +
      '</div>' +
      stringList({ path: 'about.ability.pills', label: '卡片底部三个小标签', placeholder: '待填写：会的工具', multiline: false }) +
      pairList({
        path: 'about.ability.rows', label: '右侧待填写清单', hint: '左边分类，右边说明',
        template: { b: '新分类', v: '【待填写：具体内容】' },
        keys: [{ key: 'b', placeholder: '分类' }, { key: 'v', placeholder: '【待填写：具体说明】' }]
      }) +
      field({ label: '底部「怎么补」说明', path: 'about.ability.note', type: 'textarea', rows: 2 }) +
    '</div>';

    html += '<div class="adm-card">' + sectionTitle('两个爱好（完整卡片）', '') +
      (hbs[0] ? hobbyEditor(hbs[0], 0) : '') +
      (hbs[1] ? hobbyEditor(hbs[1], 1) : '') +
    '</div>';

    html += '<div class="adm-card">' +
      sectionTitle('「平时的节奏」', '关于页下半部分的日常安排表。') +
      pairList({
        path: 'about.daily', label: '日常行', hint: '左边标签，右边说明',
        template: { b: '新的一项', v: '【待填写：日常安排】' },
        keys: [{ key: 'b', placeholder: '标签' }, { key: 'v', placeholder: '【待填写：具体说明】' }]
      }) +
    '</div>';

    html += '<div class="adm-card">' +
      sectionTitle('标签云', '关于页「关于我的几个词」：点一个标签，右边会显示它的说明。') +
      listEditor({
        path: 'about.tags',
        label: '标签',
        addLabel: '添加标签',
        cols2: true,
        template: { name: '#新标签', note: '这个标签的说明。' },
        itemTitle: function (it) { return it.name || '新标签'; },
        fields: function (it, i) {
          return field({ label: '标签名', path: 'about.tags.' + i + '.name', placeholder: '#标签' }) +
            field({ label: '说明', path: 'about.tags.' + i + '.note', type: 'textarea', rows: 2 });
        }
      }) +
    '</div>';

    html += '<div class="adm-card">' +
      sectionTitle('引用句', '关于页底部的引号句子。') +
      field({ label: '句子', path: 'about.quote.text', type: 'textarea', rows: 2, hint: '可换行' }) +
      field({ label: '落款', path: 'about.quote.cite' }) +
    '</div>';
    return html + MARKUP_TIP;
  }

  /* ------------------------------------------------------------------------
     View: skills
     ------------------------------------------------------------------------ */
  function newCategory() {
    return {
      key: 'c' + Date.now().toString(36) + Math.floor(Math.random() * 1000),
      name: '新分类',
      group: '技能类',
      color: 'blue',
      summary: '【待填写：这个分类还没写，按真实情况补充。】',
      can: ['【待填写：具体会什么】'],
      evidence: '【待填写：相关经历或作品】',
      next: '【待填写：接下来想补的部分】'
    };
  }

  function renderSkills() {
    var html = '<div class="adm-card">' +
      sectionTitle('能力页导语', '章节标题下的一段说明。') +
      field({ label: '章节导语', path: 'skills.lead', type: 'textarea', rows: 2 }) +
    '</div>';

    html += '<div class="adm-card">' +
      sectionTitle('星图总览（中心节点）', '点到中心「技能清单」节点或右侧面板默认状态时显示的内容。') +
      '<div class="adm-grid2">' +
        field({ label: '总览标题', path: 'skills.hub.name' }) +
        field({ label: '中心节点短标签', path: 'skills.hub.shortName', note: '圆点下面那行字，建议 4 个字以内。' }) +
        field({ label: '面板左上小标签', path: 'skills.hub.colorLabel' }) +
        field({ label: '星图提示条', path: 'skills.mapHint' }) +
      '</div>' +
      field({ label: '总览说明', path: 'skills.hub.summary', type: 'textarea', rows: 3 }) +
      field({ label: '右侧面板提示', path: 'skills.hub.hint', type: 'textarea', rows: 2, hint: '黄色箭头旁的小字，可换行' }) +
      stringList({ path: 'skills.hub.can', label: '总览 · 可以补充什么', placeholder: '【待填写：……】', multiline: true }) +
      field({ label: '总览 · 相关经历或作品', path: 'skills.hub.evidence', type: 'textarea', rows: 2 }) +
      field({ label: '总览 · 下一步', path: 'skills.hub.next', type: 'textarea', rows: 2 }) +
    '</div>';

    html += '<div class="adm-card">' +
      sectionTitle('能力分类（星图上的圆点）', '每个分类是星图上的一个节点，按这里的顺序绕中心排一圈；点节点后右侧面板显示的内容也在这里改。全部填上真实内容后，待填写标记会自动消失。') +
      listEditor({
        path: 'skills.categories',
        label: '分类列表',
        addLabel: '添加分类',
        template: newCategory(),
        itemTitle: function (it) { return (it.name || '未命名分类') + (isPending(it) ? ' · 待填写' : ''); },
        fields: function (it, i) {
          var b = 'skills.categories.' + i;
          return '<div class="adm-grid2">' +
            field({ label: '分类名称', path: b + '.name', placeholder: '例如：办公软件' }) +
            field({ label: '归类', path: b + '.group', type: 'select', options: [['技能类', '技能类'], ['通用能力', '通用能力'], ['其他', '其他']], hint: '显示在面板左上' }) +
            field({ label: '圆点颜色', path: b + '.color', type: 'select', options: [['blue', '蓝色'], ['orange', '橙色'], ['lime', '黄绿']] }) +
          '</div>' +
          field({ label: '分类说明', path: b + '.summary', type: 'textarea', rows: 2 }) +
          stringList({ path: b + '.can', label: '具体会什么 / 可以补充什么', placeholder: '【待填写：……】', multiline: true }) +
          field({ label: '相关经历或作品', path: b + '.evidence', type: 'textarea', rows: 2 }) +
          field({ label: '下一步', path: b + '.next', type: 'textarea', rows: 2 });
        }
      }) +
      '<p class="adm-note">分类内部的 <code>key</code> 由系统自动生成，不需要手动改；调整顺序用每条右上角的 ↑ ↓。</p>' +
    '</div>';

    html += '<div class="adm-card">' +
      sectionTitle('技能清单（四列卡片）', '能力页中段「目前能确定会的」四列清单。右边一栏原来都是「待填写」，填上真实内容后会变成黄绿色实线标签。') +
      '<div class="adm-grid2">' +
        field({ label: '小节标题', path: 'skills.kitTitle', hint: '可用 __文字__ 变细体' }) +
        field({ label: '小节说明', path: 'skills.kitSub', type: 'textarea', rows: 2 }) +
      '</div>' +
      listEditor({
        path: 'skills.kit',
        label: '清单列',
        addLabel: '添加一列',
        template: { title: '新的一列', en: '05 / NEW', items: [{ name: '新条目', value: '待填写' }] },
        itemTitle: function (it) { return it.title || '清单列'; },
        fields: function (it, i) {
          var b = 'skills.kit.' + i;
          return '<div class="adm-grid2">' +
            field({ label: '列标题', path: b + '.title' }) +
            field({ label: '右上角编号', path: b + '.en', placeholder: '01 / DATA' }) +
          '</div>' +
          pairList({
            path: b + '.items', label: '这一列的条目', hint: '左边是条目名，右边是状态或程度',
            template: { name: '新条目', value: '待填写' },
            keys: [{ key: 'name', placeholder: '条目名' }, { key: 'value', placeholder: '待填写 或 真实情况' }]
          });
        }
      }) +
      field({ label: '清单底部说明', path: 'skills.kitLegend', type: 'textarea', rows: 2 }) +
    '</div>';

    html += '<div class="adm-card">' +
      sectionTitle('「正在学与想学的」', '能力页靠下的三行占位与引用句。') +
      '<div class="adm-grid2">' +
        field({ label: '小节标题', path: 'skills.learnTitle', hint: '可用 __文字__ 变细体' }) +
        field({ label: '小节说明', path: 'skills.learnSub', type: 'textarea', rows: 2 }) +
      '</div>' +
      pairList({
        path: 'skills.learn', label: '学习条目', hint: '左边标签，右边内容',
        template: { b: '新的一项', v: '【待填写：……】' },
        keys: [{ key: 'b', placeholder: '标签' }, { key: 'v', placeholder: '【待填写：具体说明】' }]
      }) +
      field({ label: '引用句', path: 'skills.quote.text', type: 'textarea', rows: 2 }) +
      field({ label: '引用落款', path: 'skills.quote.cite' }) +
    '</div>';
    return html + MARKUP_TIP;
  }

  /* ------------------------------------------------------------------------
     View: journey
     ------------------------------------------------------------------------ */
  function newJourneyEntry() {
    return {
      when: '时间',
      whenSub: '待填',
      cat: '学习 / STUDY',
      catClass: 'cat-study',
      place: '【待填写：学校 / 课程 / 活动】',
      title: '【待填写：经历标题】',
      desc: '【待填写：用两三句话写清楚发生了什么】',
      points: ['【待填写：具体做了什么】'],
      resultLabel: '结果 / RESULT',
      resultText: '【待填写：完成情况或自己的收获】',
      note: '【待填写：一句真实的感受】'
    };
  }

  function renderJourney() {
    var html = '<div class="adm-card">' +
      sectionTitle('经历页开关与导语', '页面顶部说明文字。') +
      field({ label: '章节导语', path: 'journey.lead', type: 'textarea', rows: 2 }) +
    '</div>';

    html += '<div class="adm-card">' +
      sectionTitle('经历时间线', '按页面从上到下的顺序排列。往上 / 往下调顺序即可改变时间线顺序；没有真实内容的那几条，可以直接点 × 删掉。') +
      listEditor({
        path: 'journey.entries',
        label: '经历条目',
        addLabel: '添加一段经历',
        template: newJourneyEntry(),
        itemTitle: function (it) { return it.title || '未命名经历'; },
        fields: function (it, i) {
          var b = 'journey.entries.' + i;
          return '<div class="adm-grid2">' +
            field({ label: '左侧年份', path: b + '.when', placeholder: '现在 / 2026 / 平时' }) +
            field({ label: '年份下面小字', path: b + '.whenSub', placeholder: '进行中 / 待填 / 日常' }) +
            field({ label: '分类标签文字', path: b + '.cat', placeholder: '学习 / STUDY' }) +
            field({ label: '分类颜色', path: b + '.catClass', type: 'select', options: [['cat-project', '墨黑（课程 / 项目）'], ['cat-study', '蓝色（学习）'], ['cat-practice', '橙色（实践）'], ['cat-life', '黄绿（生活）']] }) +
            field({ label: '地点 / 场景', path: b + '.place', cls: 'adm-full', placeholder: '《数智编程》课程 · 个人网站作业' }) +
            field({ label: '标题', path: b + '.title', cls: 'adm-full' }) +
          '</div>' +
          field({ label: '正文描述', path: b + '.desc', type: 'textarea', rows: 2 }) +
          stringList({ path: b + '.points', label: '要点列表', placeholder: '【待填写：具体做了什么】', multiline: true }) +
          '<div class="adm-grid2">' +
            field({ label: '结果栏标题', path: b + '.resultLabel', placeholder: '结果 / RESULT' }) +
            field({ label: '结果内容', path: b + '.resultText', type: 'textarea', rows: 2 }) +
          '</div>' +
          field({ label: '底部备注', path: b + '.note', type: 'textarea', rows: 2 });
        }
      }) +
    '</div>';

    html += '<div class="adm-card">' +
      sectionTitle('「怎么补充」三条建议', '经历页下方的方法卡片。') +
      listEditor({
        path: 'journey.lessons',
        label: '建议条目',
        addLabel: '添加一条建议',
        template: { title: '新的一条建议', desc: '' },
        itemTitle: function (it) { return it.title || '建议'; },
        fields: function (it, i) {
          return field({ label: '标题', path: 'journey.lessons.' + i + '.title' }) +
            field({ label: '说明', path: 'journey.lessons.' + i + '.desc', type: 'textarea', rows: 2 });
        }
      }) +
    '</div>';
    return html + MARKUP_TIP;
  }

  /* ------------------------------------------------------------------------
     View: works
     ------------------------------------------------------------------------ */
  function newProject() {
    var rnd = Math.floor(Math.random() * 900 + 100);
    return {
      id: 'p' + Date.now().toString(36) + rnd,
      cat: 'todo',
      category: '项目 / 待填写',
      theme: 'orange',
      year: '时间待填',
      role: '角色待填写',
      title: '【待填写：项目或作品名称】',
      subtitle: '【待填写：用一句话说清楚这是什么】',
      cardMetrics: ['待填写：时间', '待填写：做了什么', '待填写：结果或感受'],
      metrics: [{ b: '待填写', s: '时间' }, { b: '待填写', s: '做了什么' }, { b: '待填写', s: '结果或感受' }],
      problem: '【待填写：为什么做这个项目，想解决什么问题】',
      actions: ['【待填写：具体做了什么】', '【待填写：负责哪一部分】'],
      result: '【待填写：最后的完成情况】',
      finding: '【待填写：做完之后的发现】',
      takeaway: '【待填写：如果再做一次，会改哪里】',
      tags: ['待填写']
    };
  }

  function renderWorks() {
    var html = '<div class="adm-card">' +
      sectionTitle('成果页说明文字', '章节导语，以及小工具区域和下方项目记录区的说明文字。两个小工具（番茄闹钟、待办提醒）的数据保存在访客自己的浏览器里，不在后台管理范围内。') +
      field({ label: '章节导语', path: 'works.lead', type: 'textarea', rows: 2 }) +
      field({ label: '小工具区域导语', path: 'works.introText', type: 'textarea', rows: 2 }) +
      field({ label: '小工具下方说明', path: 'works.disclaimer', type: 'textarea', rows: 3, note: '支持 `等宽` 与 **加粗**。' }) +
      field({ label: '项目记录区副标题', path: 'works.archiveSub', type: 'textarea', rows: 2, note: '大标题和「已填写 X 份，待填写 Y 份」会根据下面的项目自动计算，不用手动改。' }) +
    '</div>';

    html += '<div class="adm-card">' +
      sectionTitle('项目记录（卡片 + 展开档案）', '这里的每一条对应成果页的一张卡片；点「展开档案」看到的内容也在同一条里。状态选「已填写」会归入已填写，选「待填写」会保留占位提示。') +
      listEditor({
        path: 'works.projects',
        label: '项目记录',
        addLabel: '添加一份项目记录',
        template: newProject(),
        itemTitle: function (it) { return (it.title || '未命名项目') + (it.cat === 'done' ? '' : ' · 待填写'); },
        fields: function (it, i) {
          var b = 'works.projects.' + i;
          return '<div class="adm-grid2">' +
            field({ label: '卡片标题', path: b + '.title', cls: 'adm-full' }) +
            field({ label: '填写状态', path: b + '.cat', type: 'select', options: [['done', '已填写'], ['todo', '待填写']] }) +
            field({ label: '卡片右上角分类', path: b + '.category', placeholder: '课程作业 / COURSEWORK' }) +
            field({ label: '时间', path: b + '.year', placeholder: '2026.12' }) +
            field({ label: '担任角色', path: b + '.role', placeholder: '角色待填写' }) +
            field({ label: '档案主色', path: b + '.theme', type: 'select', options: [['blue', '蓝色'], ['orange', '橙色'], ['lime', '黄绿'], ['ink', '墨黑']] }) +
          '</div>' +
          field({ label: '一句话简介', path: b + '.subtitle', type: 'textarea', rows: 2 }) +
          stringList({ path: b + '.cardMetrics', label: '卡片上的三个短标签', hint: '最多显示 4 个', placeholder: '例如：7 个页面' }) +
          pairList({
            path: b + '.metrics', label: '档案顶部的数字 / 标签', hint: '左边大字，右边小字说明',
            template: { b: '待填写', s: '说明' },
            keys: [{ key: 'b', placeholder: '大字，例如 7 个页面' }, { key: 's', placeholder: '小字说明' }]
          }) +
          field({ label: '01 问题与背景', path: b + '.problem', type: 'textarea', rows: 2 }) +
          stringList({ path: b + '.actions', label: '02 我做了什么（列表）', placeholder: '【待填写：具体做了什么】', multiline: true }) +
          field({ label: '结果 / RESULT', path: b + '.result', type: 'textarea', rows: 2 }) +
          field({ label: '一个发现 / INSIGHT', path: b + '.finding', type: 'textarea', rows: 2 }) +
          field({ label: '03 带走的', path: b + '.takeaway', type: 'textarea', rows: 2 }) +
          stringList({ path: b + '.tags', label: '底部标签', placeholder: '例如：HTML' });
        }
      }) +
    '</div>';
    return html + MARKUP_TIP;
  }

  /* ------------------------------------------------------------------------
     View: goals
     ------------------------------------------------------------------------ */
  function horizonIndex(key) {
    var arr = state.goals.horizons || [];
    for (var i = 0; i < arr.length; i++) if (arr[i].key === key) return i;
    return -1;
  }
  function horizonEditor(key, label, hint) {
    var idx = horizonIndex(key);
    if (idx < 0) return '';
    var b = 'goals.horizons.' + idx;
    var h = state.goals.horizons[idx];
    return '<div class="adm-subblock">' +
      sectionTitle(label, hint) +
      '<div class="adm-grid2">' +
        field({ label: '时间标签', path: b + '.range', placeholder: 'SHORT / 最近一学期' }) +
        field({ label: '右侧字母', path: b + '.icon', placeholder: 'S / M / L' }) +
        field({ label: '卡片标题', path: b + '.title' }) +
        field({ label: '卡片说明', path: b + '.desc' }) +
      '</div>' +
      pairList({
        path: b + '.items', label: '目标条目', hint: '左边是类别，右边是内容；填上真实内容后右边会变成「已填写」',
        template: { label: '新的一项', text: '【待填写：具体内容】' },
        keys: [{ key: 'label', placeholder: '类别，例如：课程学习' }, { key: 'text', placeholder: '【待填写：具体内容】', textarea: true }]
      }) +
    '</div>';
  }

  function renderGoals() {
    var html = '<div class="adm-card">' +
      sectionTitle('座右铭', '目标页开头的座右铭与说明。') +
      field({ label: '座右铭', path: 'goals.motto', type: 'textarea', rows: 2, hint: '可换行；留【待填写】就保持占位样式' }) +
      '<div class="adm-grid2">' +
        field({ label: '落款', path: 'goals.mottoBy', placeholder: '待填写' }) +
        field({ label: '说明', path: 'goals.mottoSub', type: 'textarea', rows: 2 }) +
      '</div>' +
    '</div>';

    html += '<div class="adm-card">' +
      sectionTitle('三个时间尺度的目标', '短期 / 中期 / 长期三张卡片。每个条目填上真实内容后，「待填写」字样会自动变成「已填写」。') +
      field({ label: '章节导语', path: 'goals.lead', type: 'textarea', rows: 2 }) +
      horizonEditor('short', '短期 · 最近一学期', '') +
      horizonEditor('mid', '中期 · 一年左右', '') +
      horizonEditor('long', '长期 · 毕业后', '') +
    '</div>';

    html += '<div class="adm-card">' +
      sectionTitle('愿望清单', '页面上的「想做的事」清单。标题里的「先留 N 个空位 / 一共 N 件」和 0 / N 计数会自动按这里算；访客点亮的状态存在他们自己的浏览器里，不会回传到这里。') +
      field({ label: '说明文字', path: 'goals.bucket.sub', type: 'textarea', rows: 2 }) +
      listEditor({
        path: 'goals.bucket.items',
        label: '愿望条目',
        addLabel: '添加一个愿望',
        template: { id: 'b' + Date.now().toString(36) + Math.floor(Math.random() * 900 + 100), text: '【待填写：想完成的一件小事】', tag: '待填写' },
        itemTitle: function (it) { return it.text || '愿望'; },
        fields: function (it, i) {
          var b = 'goals.bucket.items.' + i;
          return '<div class="adm-grid2">' +
            field({ label: '内容', path: b + '.text', cls: 'adm-full' }) +
            field({ label: '右侧小标签', path: b + '.tag', placeholder: '待填写 / 想做的事 / 已实现' }) +
          '</div>';
        }
      }) +
    '</div>';

    html += '<div class="adm-card">' +
      sectionTitle('做事的原则', '目标页下方的编号原则。没有就删掉，留一两条也行。') +
      listEditor({
        path: 'goals.principles',
        label: '原则条目',
        addLabel: '添加一条原则',
        template: { title: '【待填写：一条你真正认可的原则】', desc: '【待填写：为什么认同，或者平时怎么做】' },
        itemTitle: function (it) { return it.title || '原则'; },
        fields: function (it, i) {
          return field({ label: '原则', path: 'goals.principles.' + i + '.title' }) +
            field({ label: '说明', path: 'goals.principles.' + i + '.desc', type: 'textarea', rows: 2 });
        }
      }) +
    '</div>';

    html += '<div class="adm-card">' +
      sectionTitle('页尾备注', '目标页「NOTE / 备注」手写框。') +
      '<div class="adm-grid2">' +
        field({ label: '备注文字', path: 'goals.closingText', type: 'textarea', rows: 2 }) +
        field({ label: '落款日期', path: 'goals.closingSign', placeholder: '2026.12' }) +
      '</div>' +
    '</div>';
    return html + MARKUP_TIP;
  }

  /* ------------------------------------------------------------------------
     View: contact
     ------------------------------------------------------------------------ */
  function renderContact() {
    var html = '<div class="adm-card">' +
      sectionTitle('联系页导语与回复说明', '邮箱在「基本信息」里改，这里改文字。') +
      field({ label: '章节导语', path: 'contact.lead', type: 'textarea', rows: 2 }) +
      field({ label: '回复时间说明', path: 'contact.replyNote', type: 'textarea', rows: 2, note: '黑色大卡片底部的一句话；【待填写：……】会自动套用浅色占位样式。' }) +
    '</div>';

    html += '<div class="adm-card">' +
      sectionTitle('可选的写信主题', '点一个主题，写信区的「主题」会自动填上。') +
      listEditor({
        path: 'contact.topics',
        label: '主题按钮',
        addLabel: '添加主题',
        template: { topic: '新主题', en: 'TOPIC', desc: '想聊什么，简单说明一下。' },
        itemTitle: function (it) { return it.topic || '主题'; },
        fields: function (it, i) {
          var b = 'contact.topics.' + i;
          return '<div class="adm-grid2">' +
            field({ label: '主题文字', path: b + '.topic', cls: 'adm-full' }) +
            field({ label: '英文小标签', path: b + '.en', placeholder: 'COURSE / TEAM UP' }) +
            field({ label: '说明', path: b + '.desc', type: 'textarea', rows: 2 }) +
          '</div>';
        }
      }) +
    '</div>';

    html += '<div class="adm-card">' +
      sectionTitle('三栏补充信息', '常驻坐标、回复时间、其他联系方式。') +
      listEditor({
        path: 'contact.where',
        label: '信息栏',
        addLabel: '添加一栏',
        template: { k: 'KEY / 标题', v: '【待填写：内容】', note: '补充说明。' },
        itemTitle: function (it) { return it.k || '信息栏'; },
        fields: function (it, i) {
          var b = 'contact.where.' + i;
          return field({ label: '小标题', path: b + '.k', placeholder: 'BASE / 常驻坐标' }) +
            field({ label: '内容', path: b + '.v', type: 'textarea', rows: 2 }) +
            field({ label: '补充说明', path: b + '.note', type: 'textarea', rows: 2 });
        }
      }) +
    '</div>';

    html += '<div class="adm-card">' +
      sectionTitle('写信之前 · 常见问题', '就是页面底部的 Q1、Q2…… 折叠问答；第一个默认展开。') +
      listEditor({
        path: 'contact.faq',
        label: '问答',
        addLabel: '添加一个问题',
        template: { q: '新问题？', a: '【待填写：回答】' },
        itemTitle: function (it) { return it.q || '问题'; },
        fields: function (it, i) {
          var b = 'contact.faq.' + i;
          return field({ label: '问题', path: b + '.q' }) +
            field({ label: '回答', path: b + '.a', type: 'textarea', rows: 3 });
        }
      }) +
    '</div>';
    return html + MARKUP_TIP;
  }

  /* ------------------------------------------------------------------------
     View: publish
     ------------------------------------------------------------------------ */
  function siteUrlFor(owner, repo) {
    if (!owner || !repo) return '';
    var o = owner.toLowerCase(), r = repo.toLowerCase();
    return 'https://' + o + '.github.io/' + (r === o + '.github.io' ? '' : repo + '/');
  }

  function renderPublish() {
    var cfg = readLS(LS.gh, {}) || {};
    var owner = cfg.owner || '';
    var repo = cfg.repo || '';
    var branch = cfg.branch || 'main';
    var path = cfg.path || 'assets/data/content.js';
    var token = readLS(LS.token, '') || '';
    var lastPub = readLS(LS.lastPublish, null);
    var url = siteUrlFor(owner, repo);

    var html = '<div class="adm-card">' +
      sectionTitle('三种生效方式', '先弄清楚「改哪里」和「谁能看到」，再决定用哪一种。') +
      '<ol class="adm-steps">' +
        '<li><b>本机草稿 · 立即预览</b>编辑时自动保存在这台设备的浏览器里，用「查看网站」打开就能看到；换设备、换浏览器或清除站点数据就没了，访客看不到。</li>' +
        '<li><b>导出 / 导入 JSON · 留个备份</b>把当前全部内容下载成一个 JSON 文件，以后可以导入回来，也方便手动替换 <code>assets/data/content.js</code> 后提交到仓库。</li>' +
        '<li><b>发布到 GitHub · 所有访客可见</b>用你自己的 GitHub 令牌，把内容直接提交到仓库的 <code>assets/data/content.js</code>，GitHub Pages 重新部署后公开网址就会更新。</li>' +
      '</ol>' +
    '</div>';

    html += '<div class="adm-card">' +
      sectionTitle('本机草稿与预览', '改动已经自动保存；这里可以快速预览、查看线上状态，或者丢弃未发布的改动。') +
      '<div class="adm-btnrow">' +
        '<button class="adm-btn adm-btn--blue" type="button" data-act="preview-site">在新窗口打开网站 ↗</button>' +
        '<button class="adm-btn" type="button" data-act="export">下载 JSON 备份</button>' +
        '<button class="adm-btn" type="button" data-act="import">导入 JSON 备份</button>' +
      '</div>' +
      '<p class="adm-note">预览提示：通过本地服务器（例如 <code>python -m http.server</code>）或 GitHub Pages 打开时，后台保存的草稿会自动出现在网站页面上；直接双击 HTML 文件（<code>file://</code>）时，不同页面可能无法共享浏览器存储，建议用本地服务器预览本机草稿。</p>' +
      '<div class="adm-btnrow" style="margin-top:12px">' +
        '<button class="adm-btn adm-btn--danger" type="button" data-act="reset-draft">清除本机草稿，恢复为线上文件版本</button>' +
      '</div>' +
    '</div>';

    html += '<div class="adm-card">' +
      sectionTitle('发布到 GitHub', '不需要服务器：令牌只在你点击发布时，从浏览器直接请求 GitHub 官方 API。仓库需要开启 GitHub Pages（Actions 或 main 分支均可）。') +
      '<div class="adm-grid2">' +
        '<div class="adm-field"><label class="adm-label" for="gh-owner">仓库所有者 <em>GitHub 用户名或组织名</em></label><input class="adm-in" id="gh-owner" type="text" value="' + esc(owner) + '" placeholder="例如：luojunhao" autocomplete="off" spellcheck="false"></div>' +
        '<div class="adm-field"><label class="adm-label" for="gh-repo">仓库名 <em>Repository name</em></label><input class="adm-in" id="gh-repo" type="text" value="' + esc(repo) + '" placeholder="例如：tide-log" autocomplete="off" spellcheck="false"></div>' +
        '<div class="adm-field"><label class="adm-label" for="gh-branch">分支 <em>Branch</em></label><input class="adm-in" id="gh-branch" type="text" value="' + esc(branch) + '" placeholder="main" autocomplete="off" spellcheck="false"></div>' +
        '<div class="adm-field"><label class="adm-label" for="gh-path">内容文件路径 <em>一般不用改</em></label><input class="adm-in" id="gh-path" type="text" value="' + esc(path) + '" placeholder="assets/data/content.js" autocomplete="off" spellcheck="false"></div>' +
      '</div>' +
      '<div class="adm-field"><label class="adm-label" for="gh-token">GitHub 令牌 <em>Personal Access Token</em></label><input class="adm-in" id="gh-token" type="password" value="' + esc(token) + '" placeholder="github_pat_… 或 gh*_…" autocomplete="off" spellcheck="false"></div>' +
      '<label class="adm-check"><input type="checkbox" id="gh-remember"' + (token ? ' checked' : '') + '><span>在这台设备记住令牌（保存在本浏览器 localStorage，明文；公用电脑请不要勾选，每次发布时再输入）。</span></label>' +
      '<p class="adm-rule-note"><b>令牌怎么来：</b>GitHub → Settings → Developer settings → Personal access tokens。可以用 <b>Fine-grained token</b>，只授权这一个仓库，权限只开 <code>Contents: Read and write</code>（够发布用）；也可以再勾 <code>Pages: Read</code> 方便查看状态。<b>不要</b>把令牌写进代码文件或发给别人。发布后如果仓库的 Pages 来源是「GitHub Actions」，工作流会在收到提交后自动重新部署；如果是「main 分支 / root」，GitHub 也会自动构建。</p>' +
      '<div class="adm-btnrow">' +
        '<button class="adm-btn" type="button" id="gh-test-btn" data-act="gh-test">测试仓库连接</button>' +
        '<button class="adm-btn adm-btn--primary" type="button" id="gh-publish-btn" data-act="gh-publish">发布到 GitHub（提交内容文件）</button>' +
      '</div>' +
      '<pre class="adm-log" id="gh-log" aria-live="polite"></pre>' +
      '<div id="pub-meta">' + publishMetaHTML(lastPub) + '</div>' +
      (url ? '<p class="adm-note">按上面的仓库信息，公开网址应为：<b>' + esc(url) + '</b>（仓库首次部署可能需要 1～3 分钟）。</p>' : '') +
    '</div>';

    html += '<div class="adm-card">' +
      sectionTitle('不开后台也能改：手动方式', '如果暂时不想用令牌，也可以走手动流程，效果一样：') +
      '<p class="adm-note" style="margin-top:0">在后台改好内容 → 点上面的「下载 JSON 备份」或复制下面命令生成的内容 → 把仓库里的 <code>assets/data/content.js</code> 替换成新内容（也可以在 GitHub 网页端直接编辑该文件并粘贴）→ Commit → 等 Pages 重新部署。下面这段可以直接粘到 content.js 的默认导出里：</p>' +
      '<pre class="adm-code" id="json-preview"></pre>' +
      '<div class="adm-btnrow" style="margin-top:10px">' +
        '<button class="adm-btn adm-btn--sm" type="button" data-act="copy-json">复制当前内容 JSON</button>' +
      '</div>' +
    '</div>';
    return html;
  }

  function afterPublishRender() {
    // fill JSON preview when publish view renders
    var pre = $('#json-preview');
    if (pre) {
      try { pre.textContent = JSON.stringify(state, null, 2); } catch (e) { pre.textContent = ''; }
    }
  }

  /* ------------------------------------------------------------------------
     Publish actions (GitHub API)
     ------------------------------------------------------------------------ */
  function ghHeaders(token) {
    return {
      'Authorization': 'Bearer ' + token,
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    };
  }
  function ghFields() {
    return {
      owner: (($('#gh-owner') || {}).value || '').trim(),
      repo: (($('#gh-repo') || {}).value || '').trim(),
      branch: ((($('#gh-branch') || {}).value || 'main').trim() || 'main'),
      path: ((($('#gh-path') || {}).value || 'assets/data/content.js').trim() || 'assets/data/content.js').replace(/^\/+/, ''),
      token: (($('#gh-token') || {}).value || '').trim(),
      remember: !!($('#gh-remember') && $('#gh-remember').checked)
    };
  }
  function persistGh(f) {
    writeLS(LS.gh, { owner: f.owner, repo: f.repo, branch: f.branch, path: f.path });
    if (f.remember && f.token) writeLS(LS.token, f.token);
    if (!f.remember) removeLS(LS.token);
  }
  function explainGhError(status, data) {
    var msg = data && data.message ? data.message : '';
    if (status === 401) return '令牌无效或已过期' + (msg ? '（' + msg + '）' : '');
    if (status === 403) return '没有权限或触发了限制' + (msg ? '（' + msg + '）' : '') + '。确认令牌对这个仓库有 Contents 读写权限。';
    if (status === 404) return '找不到仓库或文件' + (msg ? '（' + msg + '）' : '') + '。检查所有者、仓库名是否写对，以及令牌是否有权限访问它。';
    if (status === 409) return '远端文件刚被改动，发生冲突' + (msg ? '（' + msg + '）' : '') + '。稍等几秒再发布一次。';
    if (status === 422) return '提交被拒绝' + (msg ? '（' + msg + '）' : '') + '。检查分支名是否正确、分支是否已存在。';
    return msg || ('HTTP ' + status);
  }
  function ghLog(lines, clear) {
    var el = $('#gh-log');
    if (!el) return;
    if (clear) el.innerHTML = '';
    (lines || []).forEach(function (l) {
      var d = doc.createElement('div');
      if (l.k === 'ok') d.className = 'ok';
      if (l.k === 'err') d.className = 'err';
      d.textContent = l.t;
      el.appendChild(d);
    });
    el.scrollTop = el.scrollHeight;
  }
  function toBase64(str) {
    var bytes = new TextEncoder().encode(str);
    var bin = '';
    for (var i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return window.btoa(bin);
  }
  function buildContentJs() {
    var stamp = new Date().toLocaleString('zh-CN', { hour12: false });
    return '/* ==========================================================================\n' +
      '   TIDE LOG · 潮汐档案 — 站点内容数据（assets/data/content.js）\n' +
      '   --------------------------------------------------------------------------\n' +
      '   由后台管理页（admin.html）于 ' + stamp + ' 生成。\n' +
      '   可以直接手动编辑；也可以继续在后台修改后再次发布。\n' +
      '   文案约定：**加粗**、__细体__、`等宽`、【待填写】自动占位、换行即换行。\n' +
      '   ========================================================================== */\n' +
      'window.TL_CONTENT_DEFAULT = ' + JSON.stringify(state, null, 2) + ';\n';
  }

  function testGithub() {
    var f = ghFields();
    if (!f.owner || !f.repo) { toast('先填写仓库所有者和仓库名。', { warn: true }); return; }
    if (!f.token) { toast('先填写 GitHub 令牌。', { warn: true }); return; }
    persistGh(f);
    ghLog([{ t: '→ 正在连接 GitHub：' + f.owner + '/' + f.repo }], true);
    window.fetch('https://api.github.com/repos/' + encodeURIComponent(f.owner) + '/' + encodeURIComponent(f.repo), { headers: ghHeaders(f.token) })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) { return { res: res, data: data }; });
      })
      .then(function (r) {
        if (r.res.status === 200) {
          var d = r.data;
          var canPush = !!(d.permissions && d.permissions.push);
          ghLog([
            { t: '✓ 连接成功：' + d.full_name, k: 'ok' },
            { t: '  默认分支：' + d.default_branch + '；可见性：' + (d.private ? '私有仓库（Pages 需要公开仓库或付费方案）' : '公开仓库') },
            { t: '  当前令牌权限：' + (canPush ? '可写入，可以发布' : '只读或未知 —— 发布需要 Contents 读写权限'), k: canPush ? 'ok' : 'err' }
          ]);
          toast('连接成功' + (canPush ? '，可以发布。' : '，但令牌可能没有写入权限。'), { warn: !canPush });
        } else {
          ghLog([{ t: '✗ 连接失败（HTTP ' + r.res.status + '）：' + explainGhError(r.res.status, r.data), k: 'err' }]);
          toast('连接失败，查看日志。', { warn: true });
        }
      })
      .catch(function (err) {
        ghLog([{ t: '✗ 网络错误：' + (err && err.message ? err.message : err) + '（检查网络，或浏览器是否拦截了 api.github.com）', k: 'err' }]);
        toast('网络请求失败，查看日志。', { warn: true });
      });
  }

  function publishGithub() {
    var f = ghFields();
    if (!f.owner || !f.repo) { toast('先填写仓库所有者和仓库名。', { warn: true }); return; }
    if (!f.token) { toast('先填写 GitHub 令牌。', { warn: true }); return; }
    var btn = $('#gh-publish-btn');
    if (btn) btn.disabled = true;
    persistGh(f);
    ghLog([{ t: '→ 准备内容…' }], true);

    var js, b64;
    try {
      js = buildContentJs();
      b64 = toBase64(js);
    } catch (e) {
      ghLog([{ t: '✗ 生成内容失败：' + e.message, k: 'err' }]);
      if (btn) btn.disabled = false;
      return;
    }
    var api = 'https://api.github.com/repos/' + encodeURIComponent(f.owner) + '/' + encodeURIComponent(f.repo) + '/contents/' + f.path.split('/').map(encodeURIComponent).join('/');
    var headers = ghHeaders(f.token);
    var sha = null;

    ghLog([{ t: '→ 读取远端文件：' + f.path + '（分支 ' + f.branch + '）' }]);

    window.fetch(api + '?ref=' + encodeURIComponent(f.branch), { headers: headers })
      .then(function (res) {
        if (res.status === 200) {
          return res.json().then(function (d) {
            sha = d.sha;
            ghLog([{ t: '  远端已有该文件，将更新内容（当前提交 ' + String(sha).slice(0, 7) + '）' }]);
          });
        }
        if (res.status === 404) {
          ghLog([{ t: '  远端还没有这个文件，将新建。' }]);
          return null;
        }
        return res.json().catch(function () { return {}; }).then(function (d) {
          throw new Error('读取远端文件失败（HTTP ' + res.status + '）：' + explainGhError(res.status, d));
        });
      })
      .then(function () {
        ghLog([{ t: '→ 正在提交到 GitHub…' }]);
        var body = {
          message: 'content: update via admin · ' + new Date().toLocaleString('zh-CN', { hour12: false }),
          content: b64,
          branch: f.branch
        };
        if (sha) body.sha = sha;
        var h = {};
        Object.keys(headers).forEach(function (k) { h[k] = headers[k]; });
        h['Content-Type'] = 'application/json';
        return window.fetch(api, { method: 'PUT', headers: h, body: JSON.stringify(body) });
      })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (d) { return { res: res, data: d }; });
      })
      .then(function (r) {
        if (r.res.status !== 200 && r.res.status !== 201) {
          throw new Error('写入失败（HTTP ' + r.res.status + '）：' + explainGhError(r.res.status, r.data));
        }
        var d = r.data || {};
        var commit = d.commit && d.commit.sha ? d.commit.sha : '';
        var commitUrl = d.commit && d.commit.html_url ? d.commit.html_url : '';
        var siteUrl = siteUrlFor(f.owner, f.repo);
        var rec = {
          at: new Date().toISOString(),
          owner: f.owner, repo: f.repo, branch: f.branch, path: f.path,
          commit: commit, commitUrl: commitUrl, siteUrl: siteUrl
        };
        writeLS(LS.lastPublish, rec);
        ghLog([
          { t: '✓ 发布成功！' + (commit ? '提交 ' + commit.slice(0, 7) : '文件已创建'), k: 'ok' },
          { t: '  公开网址（Pages 通常 1–3 分钟后更新）：' + siteUrl, k: 'ok' },
          { t: '  如果仓库还没开启 Pages：仓库 Settings → Pages → Source 选 GitHub Actions（或 Deploy from a branch → ' + f.branch + ' → /root）。' }
        ]);
        var meta = $('#pub-meta');
        if (meta) meta.innerHTML = publishMetaHTML(rec);
        toast('已发布到 GitHub，等 Pages 重新部署（约 1–3 分钟）。本机草稿仍保留用于预览。', { duration: 4600 });
      })
      .catch(function (err) {
        ghLog([{ t: '✗ ' + (err && err.message ? err.message : err), k: 'err' }]);
        toast('发布没有成功，看一下发布日志。', { warn: true, duration: 3600 });
      })
      .then(function () {
        var b = $('#gh-publish-btn');
        if (b) b.disabled = false;
      });
  }

  function exportJSON() {
    try {
      var blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var d = new Date();
      var stamp = d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '-' + pad2(d.getHours()) + pad2(d.getMinutes());
      var a = doc.createElement('a');
      a.href = url;
      a.download = 'tidelog-content-' + stamp + '.json';
      doc.body.appendChild(a);
      a.click();
      doc.body.removeChild(a);
      window.setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
      toast('已导出 JSON 备份文件。', { duration: 2400 });
    } catch (e) {
      toast('导出失败：' + e.message, { warn: true });
    }
  }

  function importJSONFile(file) {
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var parsed = JSON.parse(String(reader.result));
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || !parsed.profile) {
          throw new Error('这不是本站的内容 JSON（缺少 profile 字段）');
        }
        state = merge(clone(DEFAULTS), parsed);
        saving = true;
        updatePill();
        if (saveTimer) window.clearTimeout(saveTimer);
        saveDraftNow();
        renderView(currentView);
        toast('已导入备份，并保存为本机草稿。', { duration: 2800 });
      } catch (err) {
        toast('导入失败：' + (err && err.message ? err.message : err), { warn: true, duration: 3800 });
      }
    };
    reader.onerror = function () { toast('读取文件失败。', { warn: true }); };
    reader.readAsText(file, 'utf-8');
  }

  function clearDraft() {
    var ok = window.confirm('清除本机草稿，恢复成当前网站文件里的内容？\n\n已经发布到 GitHub 的内容不受影响；本机未发布的修改会丢失。');
    if (!ok) return;
    removeLS(LS.draft);
    removeLS(LS.savedAt);
    saving = false;
    if (saveTimer) { window.clearTimeout(saveTimer); saveTimer = null; }
    state = clone(DEFAULTS);
    updatePill();
    updateSavedLabel();
    renderView(currentView);
    toast('已清除本机草稿，内容恢复为线上文件版本。', { duration: 2600 });
  }

  function copyJson() {
    var text = JSON.stringify(state, null, 2);
    var done = function (ok) { toast(ok ? '当前内容 JSON 已复制。' : '复制没成功，请手动选择预览里的文本。', { warn: !ok }); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }).catch(function () { done(false); });
    } else {
      done(false);
    }
  }

  /* ------------------------------------------------------------------------
     Sections + render
     ------------------------------------------------------------------------ */
  var ORDER = ['overview', 'profile', 'home', 'about', 'skills', 'journey', 'works', 'goals', 'contact', 'publish'];
  var SECTIONS = {
    overview: { title: '工作台', eyebrow: 'TIDE LOG / CONTROL ROOM', desc: '先看整体状态，再决定改哪一块。', page: null, render: renderOverview },
    profile: { title: '基本信息', eyebrow: 'SECTION 00 / PROFILE', desc: '姓名、班级、邮箱、页脚说明等全站通用信息。', page: 'index.html', pageLabel: '首页', render: renderProfile },
    home: { title: '首页', eyebrow: 'SECTION 01 / HOME', desc: '首屏自我介绍、当前状态列表、两个爱好卡片。', page: 'index.html', pageLabel: '首页', render: renderHome },
    about: { title: '关于页', eyebrow: 'SECTION 02 / ABOUT', desc: '自述、学生卡信息表、能力自评占位、爱好、日常、标签与引用句。', page: 'about.html', pageLabel: '关于页', render: renderAbout },
    skills: { title: '能力页', eyebrow: 'SECTION 03 / ABILITY', desc: '星图分类（可增删）、技能清单四列、正在学与想学的、引用句。', page: 'skills.html', pageLabel: '能力页', render: renderSkills },
    journey: { title: '经历页', eyebrow: 'SECTION 04 / JOURNEY', desc: '时间线经历条目（可增删排序）、填写建议。', page: 'journey.html', pageLabel: '经历页', render: renderJourney },
    works: { title: '成果页', eyebrow: 'SECTION 05 / WORKS', desc: '两个小工具区域的说明文字，以及项目记录卡片与展开档案（可增删）。', page: 'works.html', pageLabel: '成果页', render: renderWorks },
    goals: { title: '目标页', eyebrow: 'SECTION 06 / GOALS', desc: '座右铭、三个时间尺度的目标、愿望清单、做事原则与页尾备注。', page: 'goals.html', pageLabel: '目标页', render: renderGoals },
    contact: { title: '联系页', eyebrow: 'SECTION 07 / CONTACT', desc: '写信主题、三栏补充信息、常见问题；邮箱在「基本信息」里改。', page: 'contact.html', pageLabel: '联系页', render: renderContact },
    publish: { title: '发布设置', eyebrow: 'SECTION 08 / PUBLISH', desc: '本机草稿、JSON 备份与 GitHub 发布。', page: null, render: renderPublish }
  };

  function buildNav() {
    var nav = $('#adm-nav');
    if (!nav) return;
    nav.innerHTML = ORDER.map(function (key, i) {
      var s = SECTIONS[key];
      return '<button class="adm-navbtn" type="button" data-view="' + key + '">' +
        '<span class="nb-no">' + pad2(i) + '</span><span>' + esc(s.title) + '</span></button>';
    }).join('');
  }

  function viewFromHash() {
    var m = String(window.location.hash || '').match(/^#\/([a-z]+)/);
    return m && SECTIONS[m[1]] ? m[1] : 'overview';
  }
  function goto(view) {
    if (!SECTIONS[view]) view = 'overview';
    if (viewFromHash() === view && window.location.hash) {
      renderView(view);
      window.scrollTo(0, 0);
    } else {
      window.location.hash = '#/' + view;
    }
  }

  function renderView(view) {
    if (!SECTIONS[view]) view = 'overview';
    currentView = view;
    $$('.adm-navbtn').forEach(function (b) {
      var on = b.getAttribute('data-view') === view;
      b.classList.toggle('is-active', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    var sec = SECTIONS[view];
    var head = '<div class="adm-view-title">' +
      '<span class="vh-eyebrow">' + esc(sec.eyebrow) + '</span>' +
      '<h1>' + esc(sec.title) + '</h1>' +
      (sec.desc ? '<p>' + esc(sec.desc) + '</p>' : '') +
    '</div>';
    var actions = '';
    if (sec.page) {
      actions += '<a class="adm-btn adm-btn--ghost" href="' + sec.page + '" target="_blank" rel="noopener">查看' + esc(sec.pageLabel || '对应页面') + ' ↗</a>';
      actions += '<button class="adm-btn adm-btn--blue" type="button" data-act="goto" data-view="publish">去发布 ↗</button>';
    }
    $('#view-head').innerHTML = head + '<div class="vh-actions">' + actions + '</div>';
    $('#view-body').innerHTML = sec.render();

    if (view === 'publish') afterPublishRender();
    updatePill();
    updateSavedLabel();

    if (lastRenderedView !== view) {
      lastRenderedView = view;
      window.scrollTo(0, 0);
    }
  }

  /* ------------------------------------------------------------------------
     Events: editing
     ------------------------------------------------------------------------ */
  function onBindEvent(e) {
    var el = e.target;
    if (!el || !el.closest) return;
    el = el.closest('[data-bind]');
    if (!el) return;
    var path = el.getAttribute('data-bind');
    var val = el.type === 'checkbox' ? el.checked : el.value;
    setPath(state, path, val);
    markDirty();
  }

  function onViewClick(e) {
    var btn = e.target.closest ? e.target.closest('[data-act]') : null;
    if (!btn) return;
    var act = btn.getAttribute('data-act');

    if (act === 'goto') {
      goto(btn.getAttribute('data-view'));
      return;
    }
    if (act === 'add') {
      var path = btn.getAttribute('data-list');
      var arr = getPath(state, path);
      if (!Array.isArray(arr)) { arr = []; setPath(state, path, arr); }
      var tpl = btn.getAttribute('data-tpl');
      arr.push(tpl ? JSON.parse(tpl) : '');
      markDirty();
      renderView(currentView);
      flash('已添加一条');
      return;
    }
    if (act === 'del') {
      var dpath = btn.getAttribute('data-list');
      var di = Number(btn.getAttribute('data-index'));
      var darr = getPath(state, dpath);
      if (!Array.isArray(darr) || di < 0 || di >= darr.length) return;
      var removed = darr.splice(di, 1)[0];
      var removedCopy = clone(removed);
      markDirty();
      renderView(currentView);
      toast('已删除一条。', {
        actionLabel: '撤销',
        duration: 5000,
        onAction: function () {
          var cur = getPath(state, dpath);
          if (!Array.isArray(cur)) { cur = []; setPath(state, dpath, cur); }
          cur.splice(Math.min(di, cur.length), 0, removedCopy);
          markDirty();
          renderView(currentView);
          toast('已恢复。', { duration: 1600 });
        }
      });
      return;
    }
    if (act === 'up' || act === 'down') {
      var mpath = btn.getAttribute('data-list');
      var mi = Number(btn.getAttribute('data-index'));
      var marr = getPath(state, mpath);
      if (!Array.isArray(marr)) return;
      var to = act === 'up' ? mi - 1 : mi + 1;
      if (to < 0 || to >= marr.length) return;
      var tmp = marr[mi]; marr[mi] = marr[to]; marr[to] = tmp;
      markDirty();
      renderView(currentView);
      return;
    }
    if (act === 'export') { exportJSON(); return; }
    if (act === 'import') { var fi = $('#import-file'); if (fi) { fi.value = ''; fi.click(); } return; }
    if (act === 'reset-draft') { clearDraft(); return; }
    if (act === 'preview-site') { window.open('index.html', '_blank'); return; }
    if (act === 'gh-test') { testGithub(); return; }
    if (act === 'gh-publish') { publishGithub(); return; }
    if (act === 'copy-json') { copyJson(); return; }
  }

  function onViewInput(e) {
    onBindEvent(e);
    var el = e.target;
    if (!el || !el.id) return;
    if (el.id.indexOf('gh-') === 0) {
      // persist repo settings (not the token unless "remember" is ticked)
      var f = ghFields();
      writeLS(LS.gh, { owner: f.owner, repo: f.repo, branch: f.branch, path: f.path });
      if (el.id === 'gh-remember' || el.id === 'gh-token') {
        if (f.remember && f.token) writeLS(LS.token, f.token);
        if (!f.remember) removeLS(LS.token);
      }
    }
  }

  /* ------------------------------------------------------------------------
     Init
     ------------------------------------------------------------------------ */
  function init() {
    // brand mark follows profile initials
    var mark = $('#adm-brand-mark');
    if (mark && state.profile && state.profile.initials) mark.textContent = state.profile.initials;

    // top back
    var back = $('#btn-back');
    if (back) {
      back.addEventListener('click', function () {
        if (window.history.length > 1) window.history.back();
        else window.location.href = 'index.html';
      });
    }
    var pubTop = $('#btn-publish-top');
    if (pubTop) pubTop.addEventListener('click', function () { goto('publish'); });

    // gate
    var form = $('#gate-form');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var gate = $('#gate');
        var mode = gate.dataset.mode || (readLS(LS.pass, '') ? 'login' : 'setup');
        var p1 = $('#gate-pass').value;
        var p2 = $('#gate-pass2').value;
        var err = $('#gate-err');
        if (mode === 'setup') {
          if (p1.length < 4) { err.textContent = '口令至少 4 位。'; shakeGate(); return; }
          if (p1 !== p2) { err.textContent = '两次输入的口令不一致。'; shakeGate(); return; }
          hashStr(p1).then(function (h) {
            writeLS(LS.pass, h);
            try { window.sessionStorage.setItem(LS.session, '1'); } catch (e2) {}
            openShell();
            toast('本机管理口令已设置。', { duration: 2200 });
          });
        } else {
          var stored = readLS(LS.pass, '');
          hashStr(p1).then(function (h) {
            if (h === stored) {
              try { window.sessionStorage.setItem(LS.session, '1'); } catch (e2) {}
              err.textContent = '';
              openShell();
            } else {
              err.textContent = '口令不对，再试一次。';
              shakeGate();
              $('#gate-pass').select();
            }
          });
        }
      });
    }
    var forgot = $('#gate-forgot');
    if (forgot) {
      forgot.addEventListener('click', function () {
        var ok = window.confirm('清除这台设备上的本机管理口令？\n\n这不会影响已发布的网站内容、本机草稿和 GitHub 令牌；清除后可以重新设置一个新口令。');
        if (!ok) return;
        removeLS(LS.pass);
        try { window.sessionStorage.removeItem(LS.session); } catch (e) {}
        initGate();
      });
    }
    var logoutBtn = $('#btn-logout');
    if (logoutBtn) logoutBtn.addEventListener('click', logout);

    // nav
    var nav = $('#adm-nav');
    if (nav) {
      nav.addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('[data-view]') : null;
        if (!b) return;
        goto(b.getAttribute('data-view'));
      });
    }
    window.addEventListener('hashchange', function () {
      if (!$('#shell').hidden) renderView(viewFromHash());
    });

    // view interactions
    var main = $('#adm-main');
    if (main) {
      main.addEventListener('click', onViewClick);
      main.addEventListener('input', onViewInput);
    }

    // toast action
    var toastEl = $('#adm-toast');
    if (toastEl) {
      toastEl.addEventListener('click', function (e) {
        if (e.target.closest('#adm-toast-act') && toastAction) {
          var fn = toastAction;
          toastAction = null;
          toastEl.classList.remove('is-on');
          fn();
        }
      });
    }

    // import file
    var importInput = $('#import-file');
    if (importInput) {
      importInput.addEventListener('change', function (e) {
        var file = e.target.files && e.target.files[0];
        if (file) importJSONFile(file);
      });
    }

    // first save state pill
    updateSavedLabel();
    initGate();

    // warn if there are unsaved changes when leaving (only if save timer pending)
    window.addEventListener('beforeunload', function (e) {
      if (saveTimer) {
        e.preventDefault();
        e.returnValue = '';
      }
    });
  }

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init);
  else init();
})();
