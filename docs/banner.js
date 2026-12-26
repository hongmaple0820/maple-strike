/* --------------------------------------------------------------------------
   常驻置顶主站与赞助商轮播（banner.js — Master SCALE OS 纯数据源驱动）
   --------------------------------------------------------------------------
   严格顺位：
   [0] 主站官网（https://scale-os.hongmaple.top/，非赞助、无联盟参数）
   [1..N] 主站 /api/sponsors?surface=subsite 商业赞助商
   [N+1] MapleStrike 站内文档与社区入口（./docs.html）
   [N+2] 赞助与伙伴页（./sponsor.html，在 sponsor.html 本身自动跳过）
   轮播间隔 4500ms，支持左右切换 / 圆点 / 悬停暂停 / 后台暂停 / 减动效瞬切。
-------------------------------------------------------------------------- */
(function () {
  "use strict";

  var DISMISS_KEY = "maplestrike.banner.dismissed";
  var DISMISS_DAYS = 7;
  var ROTATE_MS = 4500;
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

  try {
    var saved = localStorage.getItem(LANG_KEY);
    if (saved === "zh" || saved === "en") lang = saved;
  } catch (_) {}

  try {
    var at = Number(localStorage.getItem(DISMISS_KEY) || 0);
    if (at && Date.now() - at < DISMISS_DAYS * 864e5) return;
  } catch (_) {}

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
    var list = [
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
    return list;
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
    if (dotsEl && dotsEl.children) {
      Array.prototype.forEach.call(dotsEl.children, function (b, i) {
        if (b.classList && b.classList.toggle) b.classList.toggle("on", i === index);
        if (typeof b.setAttribute === "function") b.setAttribute("aria-selected", i === index ? "true" : "false");
      });
    }
  }

  function buildDots() {
    if (!dotsEl) return;
    dotsEl.innerHTML = "";
    if (Array.isArray(dotsEl.children)) dotsEl.children.length = 0;
    slides.forEach(function (s, i) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "tb-dot";
      b.setAttribute("role", "tab");
      b.setAttribute("aria-label", s.name || ("Slide " + (i + 1)));
      b.addEventListener("click", function () {
        index = i;
        paint();
        restart();
      });
      dotsEl.appendChild(b);
    });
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

  function refresh() {
    slides = buildSlides();
    buildDots();
    index = 0;
    paint();
    bar.hidden = false;
    syncTopOffset();
    restart();
  }

  function dismiss() {
    stop();
    bar.hidden = true;
    try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch (_) {}
  }

  refresh();

  if (prevEl) prevEl.addEventListener("click", function () { index = (index - 1 + slides.length) % slides.length; paint(); restart(); });
  if (nextEl) nextEl.addEventListener("click", function () { index = (index + 1) % slides.length; paint(); restart(); });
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
