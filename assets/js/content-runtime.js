/* ==========================================================================
   TIDE LOG · 潮汐档案 — content-runtime.js
   在页面脚本运行之前，把 assets/data/content.js 里的内容渲染进各个页面。
   · 页面默认读取 content.js（线上已发布版本）；
   · 如果当前浏览器存在后台保存的本机草稿（localStorage），草稿会覆盖默认值，
     方便在本地先改先看，不影响其他访客。
   ========================================================================== */
(function () {
  'use strict';

  var doc = document;
  var DRAFT_KEY = 'tidelog.content.draft.v1';
  var DEFAULT = window.TL_CONTENT_DEFAULT || {};

  /* ------------------------------------------------------------------------
     Helpers
     ------------------------------------------------------------------------ */
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function isPlain(o) { return !!o && typeof o === 'object' && !Array.isArray(o); }

  function merge(base, over) {
    if (Array.isArray(over)) return over.slice();
    if (isPlain(over)) {
      var out = isPlain(base) ? base : {};
      if (isPlain(base)) {
        Object.keys(base).forEach(function (k) { if (!(k in over)) out[k] = base[k]; });
      }
      Object.keys(over).forEach(function (k) {
        var bv = isPlain(base) ? base[k] : undefined;
        var ov = over[k];
        if (isPlain(ov)) out[k] = merge(bv, ov);
        else if (Array.isArray(ov)) out[k] = ov.slice();
        else out[k] = ov;
      });
      return out;
    }
    return over;
  }

  function getPath(obj, path) {
    var parts = String(path).split('.');
    var cur = obj;
    for (var i = 0; i < parts.length; i++) {
      if (cur == null) return undefined;
      cur = cur[parts[i]];
    }
    return cur;
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function isPending(v) {
    if (v == null) return false;
    if (Array.isArray(v)) return v.some(isPending);
    if (typeof v === 'object') {
      return Object.keys(v).some(function (k) {
        if (k === 'id' || k === 'key' || k === 'tone' || k === 'theme' || k === 'color' || k === 'catClass' || k === 'cat') return false;
        return isPending(v[k]);
      });
    }
    return String(v).indexOf('待填写') !== -1;
  }

  /*
     Mini markup:
       **bold**   __thin__   `code`   【placeholder】   newline → <br>
  */
  function rich(s, phClass) {
    var out = esc(s);
    out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
    out = out.replace(/\*\*([\s\S]+?)\*\*/g, '<b>$1</b>');
    out = out.replace(/__([\s\S]+?)__/g, '<span class="thin">$1</span>');
    var cls = 'ph' + (phClass ? ' ' + phClass : '');
    out = out.replace(/【[^】]*】/g, function (m) { return '<span class="' + cls + '">' + m + '</span>'; });
    out = out.replace(/\n/g, '<br>');
    return out;
  }

  function pad2(n) { n = Number(n) || 0; return (n < 10 ? '0' : '') + n; }
  var CN = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
  function cnNum(n) { n = Number(n) || 0; return n >= 0 && n <= 10 ? CN[n] : String(n); }

  function $(s, c) { return (c || doc).querySelector(s); }
  function $$(s, c) { return Array.prototype.slice.call((c || doc).querySelectorAll(s)); }
  function setText(sel, val) {
    if (val == null) return;
    $$(sel).forEach(function (el) { el.textContent = val; });
  }
  function setHTML(sel, html) {
    var el = typeof sel === 'string' ? $(sel) : sel;
    if (el) el.innerHTML = html == null ? '' : html;
    return el;
  }
  function removeAll(sel, ctx) { $$(sel, ctx).forEach(function (el) { el.parentNode.removeChild(el); }); }

  /* ------------------------------------------------------------------------
     Resolve content: default → local draft
     ------------------------------------------------------------------------ */
  var draft = null;
  try {
    var raw = window.localStorage.getItem(DRAFT_KEY);
    if (raw) draft = JSON.parse(raw);
  } catch (e) { draft = null; }

  var C = merge(clone(DEFAULT), draft || {});
  window.TL_CONTENT = C;
  window.TLContent = {
    data: C,
    defaults: DEFAULT,
    DRAFT_KEY: DRAFT_KEY,
    rich: rich,
    esc: esc,
    isPending: isPending,
    get: getPath,
    clone: clone,
    merge: merge,
    pad2: pad2
  };

  var P = C.profile || {};

  /* ------------------------------------------------------------------------
     Global identity bindings (run on every page)
     ------------------------------------------------------------------------ */
  function applyGlobal() {
    var name = P.name || '';
    var nameEn = P.nameEn || '';
    var orig = (DEFAULT.profile && DEFAULT.profile.name) || '';
    var origEn = (DEFAULT.profile && DEFAULT.profile.nameEn) || '';
    var origClass = (DEFAULT.profile && DEFAULT.profile.className) || '';
    var origEmail = (DEFAULT.profile && DEFAULT.profile.email) || '';
    function swap(str) {
      var out = String(str == null ? '' : str);
      if (orig && name && name !== orig) out = out.split(orig).join(name);
      if (origEn && nameEn && nameEn !== origEn) out = out.split(origEn).join(nameEn);
      if (origClass && P.className && P.className !== origClass) out = out.split(origClass).join(P.className);
      if (origEmail && P.email && P.email !== origEmail) out = out.split(origEmail).join(P.email);
      return out;
    }
    if (doc.title) doc.title = swap(doc.title);
    var md = $('meta[name="description"]');
    if (md) md.setAttribute('content', swap(md.getAttribute('content') || ''));
    $$('.ticker-item').forEach(function (ti) {
      Array.prototype.slice.call(ti.childNodes).forEach(function (node) {
        if (node.nodeType === 3) node.nodeValue = swap(node.nodeValue);
      });
    });

    setText('.brand-mark, .foot-mark, .m-brand-mark', P.initials || '');
    setText('.hero-name-cn', name);
    setText('.hero-name-en', nameEn);
    setText('.foot-brand div b', name + ' · 潮汐档案');
    setText('.foot-brand div small', (P.className || '') + ' · ' + (P.course || ''));
    setText('.m-brand small', name + ' · ' + (P.classShort || ''));
    setText('.top-extra span:last-child', 'ONLINE · ' + nameEn);

    // Orb circular text
    var ring = $('.orb-ring-text textPath');
    if (ring) {
      var digits = ((P.classShort || '').match(/\d+/) || ['2501'])[0];
      var unit = 'TIDE LOG · ' + nameEn + ' · ' + digits + ' · 数智编程 · ';
      ring.textContent = unit + unit;
    }

    // Footer note
    $$('.foot-bottom p:first-child').forEach(function (el) {
      el.innerHTML = '© ' + new Date().getFullYear() + ' ' + esc(name) + ' · ' + rich(P.footerNote || '');
    });

    // Emails: mailto links + copy buttons that visibly show the address
    var email = P.email || '';
    if (email) {
      $$('a[href^="mailto:"]').forEach(function (a) {
        var href = a.getAttribute('href') || '';
        var q = href.indexOf('?');
        a.setAttribute('href', 'mailto:' + email + (q >= 0 ? href.slice(q) : ''));
        if (a.textContent.indexOf('@') !== -1) a.textContent = email;
        if (a.classList.contains('mm-mail')) a.textContent = email;
      });
      $$('[data-copy-email]').forEach(function (b) {
        var v = b.getAttribute('data-copy-email');
        if (v && v.indexOf('@') !== -1) b.setAttribute('data-copy-email', email);
        if (b.tagName === 'BUTTON' && b.textContent.indexOf('@') !== -1) b.textContent = email;
      });
    }

    // Roles initial value (pages.js rotates them)
    var roles = P.roles || [];
    if (roles.length) setText('#role-text', roles[0]);
  }

  /* ------------------------------------------------------------------------
     00 · HOME
     ------------------------------------------------------------------------ */
  function renderHome() {
    var h = C.home || {};
    setText('.hero-meta .meta-plain', h.metaPlain || '');
    setHTML('.hero-lead', rich(h.lead || ''));
    var note = $('.hero-note span:last-child');
    if (note) note.innerHTML = rich(h.note || '');
    setHTML('.charge-copy', rich(h.hobbyCopy || ''));

    var ledger = $('.ledger');
    if (ledger) {
      ledger.innerHTML =
        '<div class="ledger-head" aria-hidden="true"><span>NO.</span><span>事项 / 说明</span><span>分类 · 状态 · 时间</span></div>' +
        (h.ledger || []).map(function (it, i) {
          return '<div class="ledger-row">' +
            '<span class="l-no">' + pad2(i + 1) + '</span>' +
            '<div class="l-title"><b>' + esc(it.title || '') + '</b><small>' + rich(it.desc || '') + '</small></div>' +
            '<div class="l-meta"><span class="l-cat">' + esc(it.cat || '') + '</span>' +
              '<span class="l-status ' + esc(it.tone || 's-ink') + '">' + esc(it.status || '') + '</span>' +
              '<span class="l-time">' + esc(it.time || '') + '</span></div>' +
            '</div>';
        }).join('');
    }

    var tiles = $('.charge-tiles');
    if (tiles) {
      tiles.innerHTML = (h.hobbyTiles || []).map(function (t, i) {
        var mod = t.key === 'fit' || i === 1 ? 'charge-tile--lift' : 'charge-tile--game';
        return '<a class="charge-tile ' + mod + '" href="about.html#interest" data-nav data-cursor="去看看">' +
          '<span class="ct-label">' + esc(t.label || '') + '</span>' +
          '<div class="ct-word">' + esc(t.word || '') + '<span>' + rich(t.sub || '') + '</span></div>' +
          '<p class="ct-desc">' + rich(t.desc || '') + '</p>' +
          '<span class="ct-foot">' + esc(t.foot || '去关于页看看') + ' <i aria-hidden="true">→</i></span>' +
        '</a>';
      }).join('');
    }
  }

  /* ------------------------------------------------------------------------
     01 · ABOUT
     ------------------------------------------------------------------------ */
  function renderAbout() {
    var a = C.about || {};
    var lead = $('.chapter-lead');
    if (lead) lead.innerHTML = rich(a.lead || '');

    setHTML('.bio-lead', rich(a.bioLead || ''));
    var snap = $('.snap-list');
    if (snap) {
      removeAll('.bio-copy > p.runtime-bio');
      var paras = (a.bio || []).map(function (par) {
        return '<p class="runtime-bio">' + rich(par) + '</p>';
      }).join('');
      snap.insertAdjacentHTML('beforebegin', paras);
      snap.innerHTML = (a.snap || []).map(function (s) {
        return '<div class="snap-item"><dt>' + esc(s.k || '') + '</dt><dd>' + rich(s.v || '') + '</dd></div>';
      }).join('');
    }

    // ID card
    var initials = $('.id-initials');
    if (initials) initials.innerHTML = esc(P.initials || '') + '<span>.</span>';
    var idName = $('.id-name');
    if (idName) idName.innerHTML = esc(P.name || '') + ' <small>' + esc(P.nameEn || '') + '</small>';
    var meta1 = $('.id-meta > div:nth-child(1) b');
    if (meta1) meta1.textContent = P.className || '';
    var meta2 = $('.id-meta > div:nth-child(2) b');
    if (meta2) meta2.textContent = P.direction || '';
    var meta3 = $('.id-meta > div:nth-child(3) b');
    if (meta3) meta3.textContent = P.status || '';
    setText('.id-caption', a.idCaption || '');

    // Ability / self check
    var ab = a.ability || {};
    var abSub = $('section[aria-labelledby="ability-title"] .sec-sub');
    if (abSub) abSub.textContent = ab.sub || '';
    setHTML('.pending-box h3', esc(ab.pendingTitle || ''));
    setHTML('.pending-box p', rich(ab.pendingText || ''));
    var pillRow = $('.pending-box .pill-row');
    if (pillRow) {
      pillRow.innerHTML = (ab.pills || []).map(function (t, i) {
        return '<span class="pill ' + ['pill--ink', 'pill--orange', 'pill--lime'][i % 3] + '">' + rich(t) + '</span>';
      }).join('');
    }
    var abRows = $('.radar-grid .pending-list');
    if (abRows) {
      abRows.innerHTML = (ab.rows || []).map(function (r) {
        return '<div class="pending-row"><b>' + esc(r.b || '') + '</b><span>' + rich(r.v || '') + '</span></div>';
      }).join('');
    }
    var abNote = $('.radar-note');
    if (abNote) abNote.innerHTML = '<b>怎么补：</b>' + rich(ab.note || '');

    // Hobbies
    var hg = $('.hobby-grid');
    if (hg) {
      hg.innerHTML = (a.hobbies || []).map(function (hb, i) {
        var isGame = hb.key === 'game' || (hb.key !== 'fit' && i === 0);
        var cls = isGame ? 'hobby hobby--game on-dark' : 'hobby hobby--fit';
        var phc = isGame ? 'ph--light' : '';
        var facts = (hb.facts || []).map(function (f) {
          var bv = String(f.b == null ? '' : f.b);
          var bhtml = isPending(bv)
            ? '<span class="ph' + (phc ? ' ' + phc : '') + '">' + esc(bv) + '</span>'
            : esc(bv);
          return '<div class="fact"><b>' + bhtml + '</b><small>' + esc(f.s || '') + '</small></div>';
        }).join('');
        return '<article class="' + cls + '">' +
          '<span class="hobby-word" aria-hidden="true">' + esc(hb.word || '') + '</span>' +
          '<div class="hobby-label"><span>' + esc(hb.label || '') + '</span><b>' + esc(hb.badge || '') + '</b></div>' +
          '<h3>' + rich(hb.title || '') + '</h3>' +
          '<p>' + rich(hb.desc || '') + '</p>' +
          '<div class="hobby-facts">' + facts + '</div>' +
          '<ul class="hobby-list">' + (hb.list || []).map(function (li) { return '<li>' + rich(li, phc) + '</li>'; }).join('') + '</ul>' +
          '<div class="hobby-quote"><span>' + esc(hb.quote || '') + '</span><i aria-hidden="true">→</i></div>' +
        '</article>';
      }).join('');
    }

    // Daily rhythm
    var dailySec = $('section[aria-labelledby="daily-title"]');
    if (dailySec) {
      var pl = $('.pending-list', dailySec);
      if (pl) {
        pl.innerHTML = (a.daily || []).map(function (r) {
          return '<div class="pending-row"><b>' + esc(r.b || '') + '</b><span>' + rich(r.v || '') + '</span></div>';
        }).join('');
      }
    }

    // Tags
    var tags = a.tags || [];
    var tc = $('.tag-cloud');
    if (tc) {
      var rot = [-2, 1.4, -1, 2, -1.6, 1];
      tc.innerHTML = tags.map(function (t, i) {
        return '<button class="tag-chip' + (i === 0 ? ' is-active' : '') + '" type="button" aria-pressed="' + (i === 0 ? 'true' : 'false') +
          '" data-note="' + esc(t.note || '') + '" style="--r:' + rot[i % rot.length] + 'deg">' + esc(t.name || '') + '</button>';
      }).join('');
    }
    var trText = $('#tag-reader-text');
    if (trText) trText.textContent = tags[0] ? (tags[0].note || '') : '';
    var trIdx = $('#tag-reader-idx');
    if (trIdx) trIdx.textContent = '01 / ' + pad2(tags.length);
    var trFoot = $('#tag-reader .tr-foot span:last-child');
    if (trFoot) trFoot.textContent = (P.name || '') + ' · 自述';

    // Quote
    var q = a.quote || {};
    var pq = $('section[aria-labelledby="tag-title"] .pull-quote');
    if (pq) pq.innerHTML = rich(q.text || '') + '<small>' + esc(q.cite || '') + '</small>';
  }

  /* ------------------------------------------------------------------------
     02 · SKILLS
     ------------------------------------------------------------------------ */
  function renderSkills() {
    var s = C.skills || {};
    var lead = $('.chapter-lead');
    if (lead) lead.innerHTML = rich(s.lead || '');

    var hub = s.hub || {};
    var cats = s.categories || [];
    var map = $('#skill-map');

    if (map) {
      var svg = $('.skill-edges', map);
      var hint = $('.skill-map-hint', map);
      removeAll('.skill-node, .skill-edge', map);

      var pos = cats.map(function (c, i) {
        var n = cats.length;
        var ang = n <= 1 ? -Math.PI / 2 : (-Math.PI / 2 + (i / n) * Math.PI * 2);
        return {
          x: Math.round((50 + Math.cos(ang) * 38) * 10) / 10,
          y: Math.round((50 + Math.sin(ang) * 38) * 10) / 10
        };
      });

      if (svg) {
        var lines = '';
        pos.forEach(function (pt, i) {
          lines += '<line class="skill-edge" data-node="' + esc(cats[i].key || ('c' + i)) + '" x1="50" y1="50" x2="' + pt.x + '" y2="' + pt.y + '"></line>';
        });
        if (pos.length > 1) {
          pos.forEach(function (pt, i) {
            var nx = pos[(i + 1) % pos.length];
            lines += '<line class="skill-edge edge-ring" x1="' + pt.x + '" y1="' + pt.y + '" x2="' + nx.x + '" y2="' + nx.y + '"></line>';
          });
        }
        svg.innerHTML = lines;
      }

      var nodes = '<button class="skill-node node--hub" type="button" data-skill="skills" data-color="blue" style="--x:50%;--y:50%" aria-label="' + esc(hub.name || '技能清单') + '" aria-pressed="false">' +
        '<span class="node-dot" aria-hidden="true"></span><span class="node-label">' + esc(hub.shortName || hub.name || '技能清单') + '</span></button>';

      cats.forEach(function (c, i) {
        var pt = pos[i];
        var side = '';
        if (pt.x < 41) side = ' data-side="left"';
        else if (pt.x > 59) side = ' data-side="right"';
        var color = ['blue', 'orange', 'lime'].indexOf(c.color) >= 0 ? c.color : 'blue';
        nodes += '<button class="skill-node" type="button" data-skill="' + esc(c.key || ('c' + i)) + '" data-color="' + color + '"' + side +
          ' style="--x:' + pt.x + '%;--y:' + pt.y + '%" aria-label="' + esc(c.name || '') + '" aria-pressed="false">' +
          '<span class="node-dot" aria-hidden="true"></span><span class="node-label">' + esc(c.name || '') + '</span></button>';
      });

      if (hint) hint.insertAdjacentHTML('beforebegin', nodes);
      else map.insertAdjacentHTML('beforeend', nodes);

      var meta = $('.skill-map-meta', map);
      if (meta) {
        var filled = cats.filter(function (c) { return !isPending(c); }).length;
        meta.textContent = 'NODES ' + pad2(cats.length) + ' / FILLED ' + pad2(filled);
      }
      if (hint && s.mapHint != null) hint.textContent = s.mapHint;
    }

    // Checklist
    setHTML('#kit-title', rich(s.kitTitle || ''));
    var kitSec = $('section[aria-labelledby="kit-title"]');
    if (kitSec) {
      var ksub = $('.sec-sub', kitSec);
      if (ksub) ksub.textContent = s.kitSub || '';
    }
    var kitGrid = $('.kit-grid');
    if (kitGrid) {
      var kitKeys = ['data', 'code', 'think', 'body'];
      kitGrid.innerHTML = (s.kit || []).map(function (col, i) {
        return '<div class="kit-col" data-kit="' + kitKeys[i % kitKeys.length] + '">' +
          '<div class="kit-head"><h3>' + esc(col.title || '') + '</h3><span>' + esc(col.en || '') + '</span></div>' +
          (col.items || []).map(function (it) {
            var val = String(it.value == null ? '' : it.value);
            var badge = isPending(val)
              ? '<span class="kit-pending">' + esc(val) + '</span>'
              : '<span class="kit-value">' + esc(val) + '</span>';
            return '<div class="kit-item"><span>' + esc(it.name || '') + '</span>' + badge + '</div>';
          }).join('') +
        '</div>';
      }).join('');
    }
    var legend = $('.kit-legend');
    if (legend) legend.innerHTML = '<span>' + rich(s.kitLegend || '') + '</span>';

    // To learn
    setHTML('#learn-title', rich(s.learnTitle || ''));
    var learnSec = $('section[aria-labelledby="learn-title"]');
    if (learnSec) {
      var lsub = $('.sec-sub', learnSec);
      if (lsub) lsub.textContent = s.learnSub || '';
      var pl = $('.pending-list', learnSec);
      if (pl) {
        pl.innerHTML = (s.learn || []).map(function (r) {
          return '<div class="pending-row"><b>' + esc(r.b || '') + '</b><span>' + rich(r.v || '') + '</span></div>';
        }).join('');
      }
      var pq = $('.pull-quote', learnSec);
      if (pq && s.quote) pq.innerHTML = rich(s.quote.text || '') + '<small>' + esc(s.quote.cite || '') + '</small>';
    }
  }

  /* ------------------------------------------------------------------------
     03 · JOURNEY
     ------------------------------------------------------------------------ */
  function renderJourney() {
    var j = C.journey || {};
    var lead = $('.chapter-lead');
    if (lead) lead.innerHTML = rich(j.lead || '');

    var track = $('#journey-track');
    if (track) {
      removeAll('.log-entry', track);
      var html = (j.entries || []).map(function (en) {
        return '<article class="log-entry">' +
          '<div class="log-when"><span class="log-year">' + esc(en.when || '') + '</span><span class="log-month">' + esc(en.whenSub || '') + '</span></div>' +
          '<div class="log-node" aria-hidden="true"><span></span></div>' +
          '<div class="log-body">' +
            '<div class="log-meta"><span class="log-cat ' + esc(en.catClass || 'cat-project') + '">' + esc(en.cat || '') + '</span>' +
              '<span class="log-place">' + rich(en.place || '') + '</span></div>' +
            '<h3>' + rich(en.title || '') + '</h3>' +
            '<p>' + rich(en.desc || '') + '</p>' +
            '<ul class="log-points">' + (en.points || []).map(function (pt) { return '<li>' + rich(pt) + '</li>'; }).join('') + '</ul>' +
            '<div class="log-result"><span>' + esc(en.resultLabel || '结果 / RESULT') + '</span><p>' + rich(en.resultText || '') + '</p></div>' +
            '<p class="log-note">' + rich(en.note || '') + '</p>' +
          '</div>' +
        '</article>';
      }).join('');
      track.insertAdjacentHTML('beforeend', html);
    }

    var lg = $('.lesson-grid');
    if (lg) {
      lg.innerHTML = (j.lessons || []).map(function (l, i) {
        return '<div class="lesson"><span class="ls-no">' + pad2(i + 1) + '</span>' +
          '<h3>' + esc(l.title || '') + '</h3><p>' + rich(l.desc || '') + '</p></div>';
      }).join('');
    }
  }

  /* ------------------------------------------------------------------------
     04 · WORKS
     ------------------------------------------------------------------------ */
  function renderWorks() {
    var w = C.works || {};
    var lead = $('.chapter-lead');
    if (lead) lead.innerHTML = rich(w.lead || '');

    var introP = $('.lab-intro .li-copy p');
    if (introP) introP.innerHTML = rich(w.introText || '');
    var disc = $('.app-disclaimer span');
    if (disc) disc.innerHTML = rich(w.disclaimer || '');

    var projects = (w.projects || []).slice();
    var done = projects.filter(function (pr) { return pr.cat === 'done'; }).length;
    var todo = projects.length - done;

    var archTitle = $('#archive-title');
    if (archTitle) {
      var th;
      if (!projects.length) th = '还没有项目记录';
      else if (done && todo) th = '已填写 ' + done + ' 份，<br><span class="thin">其余 ' + todo + ' 份待填写</span>';
      else if (todo === 0) th = '一共 ' + done + ' 份，<br><span class="thin">全部已填写</span>';
      else th = '一共 ' + todo + ' 份，<br><span class="thin">都还待填写</span>';
      archTitle.innerHTML = th;
    }

    var archSec = $('#archive');
    if (archSec) {
      var sub = $('.sec-sub', archSec);
      if (sub) sub.textContent = w.archiveSub || '';
      var aside = $('.sec-aside', archSec);
      if (aside) aside.innerHTML = '已填写 ' + done + ' 份，待填写 ' + todo + ' 份。<br>没内容就继续空着。';
    }

    var counts = { all: projects.length, done: done, todo: todo };
    $$('#work-filters .wf-btn').forEach(function (b) {
      var f = b.getAttribute('data-filter');
      var n = $('b', b);
      if (n && f in counts) n.textContent = counts[f];
    });

    var ACCENT = { blue: 'var(--blue)', orange: 'var(--orange)', lime: 'var(--lime-deep)', ink: 'var(--ink)' };
    var grid = $('#work-grid');
    if (grid) {
      grid.innerHTML = projects.map(function (pr, i) {
        var isDone = pr.cat === 'done';
        var cm = (pr.cardMetrics && pr.cardMetrics.length)
          ? pr.cardMetrics
          : (pr.metrics || []).map(function (m) { return m.b; });
        var metrics = cm.slice(0, 4).map(function (m) { return '<span>' + esc(m == null ? '' : m) + '</span>'; }).join('');
        var tags = (pr.tags || []).map(function (t) { return '<span class="wc-tag">' + esc(t == null ? '' : t) + '</span>'; }).join('');
        return '<article class="work-card" data-cat="' + (isDone ? 'done' : 'todo') + '" style="--accent: ' + (ACCENT[pr.theme] || ACCENT.blue) + '">' +
          '<div class="wc-top"><span class="wc-cat">' + esc(pr.category || '') + '</span><span class="wc-year">' + esc(pr.year || '') + '</span></div>' +
          '<span class="wc-no" aria-hidden="true">' + pad2(i + 1) + '</span>' +
          '<h3 class="wc-title">' + rich(pr.title || '') + '</h3>' +
          '<p class="wc-sub">' + rich(pr.subtitle || '') + '</p>' +
          '<div class="wc-metrics">' + metrics + '</div>' +
          '<div class="wc-tags">' + tags + '</div>' +
          '<div class="wc-foot">' +
            '<span class="wc-hint">' + (isDone ? '已填写' : '占位 · 还没有真实内容') + '</span>' +
            '<button class="btn btn-sm btn-ink wc-open" type="button" data-project="' + esc(pr.id || ('p' + (i + 1))) + '" data-cursor="展开档案">展开档案 <span class="arr" aria-hidden="true">→</span></button>' +
          '</div>' +
        '</article>';
      }).join('');
    }
  }

  /* ------------------------------------------------------------------------
     05 · GOALS
     ------------------------------------------------------------------------ */
  function renderGoals() {
    var g = C.goals || {};
    var lead = $('.chapter-lead');
    if (lead) lead.innerHTML = rich(g.lead || '');

    setHTML('.motto-text', rich(g.motto || ''));
    setHTML('.motto-by', '<b>座右铭</b> · ' + rich(g.mottoBy || ''));
    setHTML('.motto-sub', rich(g.mottoSub || ''));

    var hz = $('.horizon-grid');
    if (hz) {
      hz.innerHTML = (g.horizons || []).map(function (h, i) {
        var key = ['short', 'mid', 'long'].indexOf(h.key) >= 0 ? h.key : ['short', 'mid', 'long'][i % 3];
        return '<article class="horizon horizon--' + key + '">' +
          '<div class="h-top"><span class="h-range">' + esc(h.range || '') + '</span><span class="h-icon">' + esc(h.icon || '') + '</span></div>' +
          '<h3>' + esc(h.title || '') + '</h3>' +
          '<p class="h-desc">' + rich(h.desc || '') + '</p>' +
          (h.items || []).map(function (it) {
            var pend = isPending(it.text);
            return '<div class="goal-item">' +
              '<div class="goal-line"><span>' + esc(it.label || '') + '</span><em>' + (pend ? '待填写' : '已填写') + '</em></div>' +
              '<p class="goal-ph' + (pend ? '' : ' is-filled') + '">' + rich(it.text || '') + '</p>' +
            '</div>';
          }).join('') +
        '</article>';
      }).join('');
    }

    // Bucket list
    var b = g.bucket || {};
    var items = b.items || [];
    var total = items.length;
    var pendingItems = items.filter(function (it) { return isPending(it.text); }).length;

    var bsub = $('section[aria-labelledby="bucket-title"] .sec-sub');
    if (bsub) bsub.innerHTML = rich(b.sub || '');
    var bTitle = $('#bucket-title');
    if (bTitle) {
      var subline;
      if (total > 0 && pendingItems === total) subline = '先留' + cnNum(total) + '个空位';
      else subline = '一共 ' + total + ' 件';
      bTitle.innerHTML = '想做的事，<br><span class="thin">' + subline + '</span>';
    }
    var scoreP = $('.bucket-score p');
    if (scoreP) {
      scoreP.innerHTML = '已点亮 <b id="bucket-done-text">0</b> 个，还有 <b id="bucket-left-text">' + total + '</b> 个' +
        (pendingItems ? '待填写' : '没点亮') + '。<br>不需要为了凑数硬写。';
    }
    var bl = $('.bucket-list');
    if (bl) {
      bl.innerHTML = items.map(function (it, i) {
        var id = it.id || ('b' + (i + 1));
        var tag = it.tag || (isPending(it.text) ? '待填写' : '想做的事');
        return '<button class="bucket-item" type="button" data-bucket="' + esc(id) + '" aria-pressed="false">' +
          '<span class="bi-check" aria-hidden="true"></span>' +
          '<span class="bi-text">' + rich(it.text || '') + '</span>' +
          '<span class="bi-tag">' + esc(tag) + '</span></button>';
      }).join('');
    }
    var allMsg = $('#bucket-all');
    if (allMsg) {
      allMsg.textContent = pendingItems
        ? cnNum(total) + '个空位都点亮了。之后记得把占位换成真正想做的事。'
        : '全部点亮了。想做的事，一件一件来。';
    }

    // Principles
    var pr = $('.principles');
    if (pr) {
      pr.innerHTML = (g.principles || []).map(function (it, i) {
        var pend = isPending(it.title) || isPending(it.desc);
        return '<div class="principle">' +
          '<span class="pr-no">' + pad2(i + 1) + '</span>' +
          '<div class="pr-main"><b>' + rich(it.title || '') + '</b><small>PRINCIPLE ' + pad2(i + 1) + (pend ? ' / 待填写' : '') + '</small></div>' +
          '<p class="pr-desc">' + rich(it.desc || '') + '</p>' +
        '</div>';
      }).join('');
    }

    var ct = $('.closing-note .closing-text');
    if (ct) ct.innerHTML = '<small>NOTE / 备注</small>' + rich(g.closingText || '');
    var cs = $('.closing-note .closing-sign');
    if (cs) cs.innerHTML = esc(g.closingSign || '') + '<b>' + esc(P.name || '') + '</b>';
  }

  /* ------------------------------------------------------------------------
     06 · CONTACT
     ------------------------------------------------------------------------ */
  function renderContact() {
    var c = C.contact || {};
    var lead = $('.chapter-lead');
    if (lead) lead.innerHTML = rich(c.lead || '');

    var sn = $('.signal-note');
    if (sn) sn.innerHTML = rich(c.replyNote || '');

    var rg = $('.reason-grid');
    if (rg) {
      rg.innerHTML = (c.topics || []).map(function (t, i) {
        return '<button class="reason" type="button" data-topic="' + esc(t.topic || '') + '" aria-pressed="false">' +
          '<span class="reason-no">' + pad2(i + 1) + ' / ' + esc(t.en || '') + '</span>' +
          '<b>' + esc(t.topic || '') + '</b>' +
          '<small>' + esc(t.desc || '') + '</small>' +
        '</button>';
      }).join('');
    }

    var wg = $('.where-grid');
    if (wg) {
      wg.innerHTML = (c.where || []).map(function (row) {
        return '<div class="where"><small>' + esc(row.k || '') + '</small><b>' + rich(row.v || '') + '</b><p>' + esc(row.note || '') + '</p></div>';
      }).join('');
    }

    var fl = $('.faq-list');
    if (fl) {
      fl.innerHTML = (c.faq || []).map(function (q, i) {
        return '<details' + (i === 0 ? ' open' : '') + '><summary><span class="faq-no">Q' + (i + 1) + '</span>' + esc(q.q || '') + '</summary>' +
          '<div class="faq-answer">' + rich(q.a || '') + '</div></details>';
      }).join('');
    }
  }

  /* ------------------------------------------------------------------------
     Contact-specific global bits (email button split, postcard)
     ------------------------------------------------------------------------ */
  function applyContactBits() {
    var email = P.email || '';
    if (!email) return;
    var at = email.indexOf('@');
    var local = at >= 0 ? email.slice(0, at) : email;
    var domain = at >= 0 ? email.slice(at + 1) : '';
    var btn = $('.email-btn');
    if (btn) {
      btn.innerHTML = '<span>' + esc(local) + '</span>' + (at >= 0 ? '<span class="email-at">@</span><span>' + esc(domain) + '</span>' : '');
      btn.setAttribute('aria-label', '复制邮箱地址 ' + email);
    }
    var pcName = $('.pc-to b');
    if (pcName) pcName.textContent = (P.name || '') + (P.nameEn ? ' · ' + P.nameEn : '');
    var pcMail = $('.pc-to span');
    if (pcMail) pcMail.textContent = email;
  }

  /* ------------------------------------------------------------------------
     Boot
     ------------------------------------------------------------------------ */
  function boot() {
    applyGlobal();
    var page = doc.body ? doc.body.getAttribute('data-page') : '';
    if (page === 'home') renderHome();
    else if (page === 'about') renderAbout();
    else if (page === 'skills') renderSkills();
    else if (page === 'journey') renderJourney();
    else if (page === 'works') renderWorks();
    else if (page === 'goals') renderGoals();
    else if (page === 'contact') { renderContact(); applyContactBits(); }
  }

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
