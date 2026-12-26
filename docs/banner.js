/* --------------------------------------------------------------------------
   常驻置顶主站与赞助商轮播（banner.js — Master SCALE OS 纯数据源驱动 v2.1）
   --------------------------------------------------------------------------
   统一规范：
   - 严格顺位：[0] 主站官网（非赞助、无联盟参数）-> [1..N] 商业赞助商 -> 站内文档 -> 赞助页
   - 左右箭头 + <=5 滑动窗口圆点 + 文案居中 + 键盘/触屏切换 + 会话级暂关（重进自动恢复）
   - 轮播间隔 4500ms，悬停 / 聚焦 / 后台自动暂停，减动效无过渡照常切帧。
-------------------------------------------------------------------------- */
(function () {
  "use strict";

  var DISMISS_KEY = "maplestrike.banner.dismissed";
  var ROTATE_MS = 4500;
  var MAX_DOTS = 5;
  var LANG_KEY = "maplestrike.site.lang";
  var MASTER_ORIGIN = "https://scale-os.hongmaple.top";

  var bar = document.getElementById("topbar");
  if (!bar) return;

  var chipEl = document.getElementById("tbChip");
  var textEl = document.getElementById("tbText");
  var ctaEl = document.getElementById("tbCta");
  var dotsEl = document.getElementById("tbDots");
  var prevEl = document.getElementById("tbPrev");
  var nextEl = document.getElementById("tbNext");
  var closeEl = document.getElementById("tbClose");
  var pathname = (typeof location !== "undefined" && location && location.pathname) || "";
  var isSponsorPage = /sponsor\.html$/i.test(pathname);

  var lang = "zh";
  var index = 0;
  var timer = null;
  var paused = false;
  var reduced = false;
  var masterPayload = null;
  var slides = [];

  function readSessionDismiss() {
    try {
      if (typeof sessionStorage !== "undefined" && sessionStorage) {
        return sessionStorage.getItem(DISMISS_KEY) === "1";
      }
    } catch (_) {}
    return false;
  }

  function writeSessionDismiss() {
    try {
      if (typeof sessionStorage !== "undefined" && sessionStorage) {
        sessionStorage.setItem(DISMISS_KEY, "1");
      }
    } catch (_) {}
  }

  try {
    var saved = localStorage.getItem(LANG_KEY);
    if (saved === "zh" || saved === "en") lang = saved;
  } catch (_) {}

  if (readSessionDismiss()) return;

  try {
    reduced = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  } catch (_) {}
  if (bar.classList && bar.classList.toggle) bar.classList.toggle("is-instant", reduced);

  var header = document.querySelector ? document.querySelector(".site-header") : null;
  function syncTopOffset() {
    if (header && header.getBoundingClientRect && bar.style) {
      bar.style.top = Math.round(header.getBoundingClientRect().height) + "px";
    }
  }
  syncTopOffset();
  if (typeof window.addEventListener === "function") {
    window.addEventListener("resize", syncTopOffset, { passive: true });
  }

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function computeDotWindow(active, total) {
    var mdc = window.MapleDataClient;
    if (mdc && typeof mdc.computePaginationWindow === "function") {
      return mdc.computePaginationWindow(active, total, MAX_DOTS);
    }
    var count = Math.min(total, MAX_DOTS);
    var start = Math.max(0, active - Math.floor(count / 2));
    if (start + count > total) start = Math.max(0, total - count);
    var indices = [];
    for (var i = 0; i < count; i++) indices.push(start + i);
    return { indices: indices, hasPrevWindow: start > 0, hasNextWindow: start + count < total };
  }

  function buildSlides() {
    var mdc = window.MapleDataClient;
    var src = masterPayload || (mdc ? mdc.getFallback("sponsors") : null);
    if (mdc && src) {
      return mdc.buildSubsiteRailSlides(src, {
        siteId: "maple-strike",
        siteName: "MapleStrike",
        lang: lang,
        isSponsorPage: isSponsorPage,
        aboutGuide: {
          href: "./docs.html",
          name: "MapleStrike · 文档与社区",
          nameEn: "MapleStrike · Docs & Community",
          copy: "查看双语教程、常见问题、WebGL 引擎与 AI 对战协议文档",
          copyEn: "In-site bilingual tutorials, FAQ, WebGL engine & AI duel protocol docs",
          cta: "打开文档中心",
          ctaEn: "Open docs"
        },
        sponsorGuide: {
          href: "./sponsor.html",
          name: "赞助商与伙伴席位",
          nameEn: "Sponsor & Partner Slot",
          copy: "查看生态伙伴推荐与赞助原则 · 付费或分成合作，联系作者本人",
          copyEn: "Partner recommendations & sponsorship principles",
          cta: "前往赞助页",
          ctaEn: "Sponsors"
        }
      });
    }
    var en = lang === "en";
    return [
      {
        id: "author-site",
        kind: "author",
        sponsored: false,
        external: true,
        badge: en ? "Official Site" : "主站官网",
        name: en ? "SCALE OS · Official Site" : "鸿枫 · 主站官网",
        copy: en ? "More works, AI news, engineering blog & software picks" : "更多作品、AI 资讯、原创博客与精选软件推荐",
        cta: en ? "Visit Master" : "访问主站",
        href: MASTER_ORIGIN + "/"
      },
      {
        id: "partner",
        kind: "partner",
        sponsored: false,
        external: false,
        badge: en ? "Partner" : "伙伴",
        name: "OpenDesign Go",
        copy: en ? "One key, many models — a good fit for AI opponents" : "一个 Key 接通多家模型，给 AI 对手用刚好",
        cta: en ? "Why we recommend" : "为什么推荐",
        href: "./sponsor.html"
      },
      {
        id: "docs",
        kind: "community",
        sponsored: false,
        external: false,
        badge: en ? "Docs" : "文档",
        name: en ? "MapleStrike Docs" : "站内文档中心",
        copy: en ? "Tutorials and FAQ sync with every release — no GitHub detour needed" : "使用教程与常见问题随每次发版自动同步，不必再跳 GitHub",
        cta: en ? "Open docs" : "打开文档中心",
        href: "./docs.html"
      }
    ];
  }

  function renderDots() {
    if (!dotsEl) return;
    dotsEl.innerHTML = "";
    if (Array.isArray(dotsEl.children)) dotsEl.children.length = 0;
    if (slides.length < 2) return;
    var win = computeDotWindow(index, slides.length);
    win.indices.forEach(function (dotIdx, pos) {
      var s = slides[dotIdx];
      var isEdge = (pos === 0 && win.hasPrevWindow) || (pos === win.indices.length - 1 && win.hasNextWindow);
      var b = document.createElement("button");
      b.type = "button";
      b.className = "tb-dot";
      if (b.classList && b.classList.toggle) {
        b.classList.toggle("on", dotIdx === index);
        b.classList.toggle("is-edge", isEdge);
      }
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", dotIdx === index ? "true" : "false");
      b.setAttribute("aria-label", (s && s.name) || ("Slide " + (dotIdx + 1)));
      b.addEventListener("click", function () {
        index = dotIdx;
        paint();
        restart();
      });
      dotsEl.appendChild(b);
    });
  }

  function paint() {
    if (!slides.length) return;
    if (index >= slides.length || index < 0) index = 0;
    var s = slides[index];
    if (chipEl) {
      chipEl.textContent = s.badge || (lang === "en" ? "Partner" : "伙伴");
      if (chipEl.classList && chipEl.classList.toggle) {
        chipEl.classList.toggle("is-author", s.kind === "author");
      }
    }
    if (textEl) {
      textEl.innerHTML = "<strong>" + esc(s.name) + "</strong>" + (s.copy ? " — " + esc(s.copy) : "");
      if (!reduced && textEl.classList) {
        textEl.classList.remove("swap");
        void textEl.offsetWidth;
        textEl.classList.add("swap");
      }
    }
    if (ctaEl) {
      ctaEl.textContent = s.cta || (lang === "en" ? "Visit" : "去看看");
      ctaEl.href = s.href;
      if (typeof ctaEl.setAttribute === "function") {
        ctaEl.setAttribute("href", s.href);
        if (s.external) {
          ctaEl.setAttribute("target", "_blank");
          ctaEl.setAttribute("rel", s.sponsored ? "sponsored noopener noreferrer" : "noopener noreferrer");
        } else if (typeof ctaEl.removeAttribute === "function") {
          ctaEl.removeAttribute("target");
          ctaEl.removeAttribute("rel");
        }
      }
    }
    renderDots();
  }

  function stop() {
    if (timer) { clearInterval(timer); timer = null; }
  }

  function start() {
    if (paused || timer || slides.length < 2 || document.hidden) return;
    timer = setInterval(function () {
      index = (index + 1) % slides.length;
      paint();
    }, ROTATE_MS);
  }

  function restart() { stop(); start(); }

  function step(delta) {
    if (slides.length < 2) return;
    index = (index + delta + slides.length) % slides.length;
    paint();
    restart();
  }

  function refresh() {
    slides = buildSlides();
    index = 0;
    paint();
    bar.hidden = false;
    syncTopOffset();
    restart();
  }

  function dismiss() {
    stop();
    bar.hidden = true;
    writeSessionDismiss();
  }

  refresh();

  if (prevEl) prevEl.addEventListener("click", function () { step(-1); });
  if (nextEl) nextEl.addEventListener("click", function () { step(1); });
  bar.addEventListener("keydown", function (e) {
    if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
    else if (e.key === "ArrowRight") { e.preventDefault(); step(1); }
  });
  var touchX = null;
  bar.addEventListener("touchstart", function (e) { touchX = e.touches && e.touches[0] ? e.touches[0].clientX : null; }, { passive: true });
  bar.addEventListener("touchend", function (e) {
    if (touchX == null) return;
    var dx = (e.changedTouches && e.changedTouches[0] ? e.changedTouches[0].clientX : touchX) - touchX;
    touchX = null;
    if (Math.abs(dx) >= 36) step(dx < 0 ? 1 : -1);
  }, { passive: true });
  bar.addEventListener("mouseenter", function () { paused = true; stop(); });
  bar.addEventListener("mouseleave", function () { paused = false; start(); });
  bar.addEventListener("focusin", function () { paused = true; stop(); });
  bar.addEventListener("focusout", function () { paused = false; start(); });
  if (typeof document.addEventListener === "function") {
    document.addEventListener("visibilitychange", function () { document.hidden ? stop() : start(); });
  }
  if (closeEl) closeEl.addEventListener("click", dismiss);

  if (window.MapleDataClient) {
    var onMaster = function (res) {
      if (!res || !res.data) return;
      masterPayload = res.data;
      refresh();
    };
    window.MapleDataClient.loadSponsors(onMaster).then(function (r) {
      if (r && r.source !== "fallback") onMaster(r);
    });
  }

  window.MapleBanner = {
    setLang: function (next) {
      if (next !== "zh" && next !== "en") return;
      if (next === lang) return;
      lang = next;
      refresh();
    },
    dismiss: dismiss
  };
})();
