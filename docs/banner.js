/* --------------------------------------------------------------------------
   顶部轮播横幅（banner.js）
   --------------------------------------------------------------------------
   设计约束
   1. in-flow：参与布局而不是浮层，绝不遮挡 hero 主 CTA 与导航。
   2. 可关闭：关闭后 7 天内不再出现（localStorage），不反复骚扰。
   3. 可暂停：hover / focus 时暂停轮播，键盘用户可用圆点手动切换。
   4. 降级友好：prefers-reduced-motion 下不自动轮播；无 JS 时整条横幅不渲染（hidden）。
   5. 文案与链接全部集中在本文件，页面只放骨架，避免三页各写一份文案。
-------------------------------------------------------------------------- */
(function () {
  "use strict";

  var DISMISS_KEY = "maplestrike.banner.dismissed";
  var DISMISS_DAYS = 7;
  var ROTATE_MS = 6500;
  var LANG_KEY = "maplestrike.site.lang";

  /* 轮播内容：第 1 条是生态伙伴，其余是站内入口（避免整条横幅像广告位） */
  var SLIDES = [
    {
      id: "partner",
      href: "./sponsor.html",
      chip: { zh: "伙伴", en: "Partner" },
      text: {
        zh: '生态伙伴 <strong>OpenDesign Go</strong> —— 一个 Key 接通多家模型，给 AI 对手用刚好',
        en: 'Ecosystem partner <strong>OpenDesign Go</strong> — one key, many models, a good fit for AI opponents'
      },
      cta: { zh: "为什么推荐", en: "Why we recommend" }
    },
    {
      id: "docs",
      href: "./docs.html",
      chip: { zh: "文档", en: "Docs" },
      text: {
        zh: "站内文档中心：使用教程与常见问题随每次发版自动同步，不必再跳 GitHub",
        en: "In-site docs: tutorials and FAQ sync with every release — no GitHub detour needed"
      },
      cta: { zh: "打开文档中心", en: "Open docs" }
    },
    {
      id: "release",
      href: "./index.html#changelog",
      chip: { zh: "更新", en: "Update" },
      text: {
        zh: "本版本新增：开机加载屏、生态伙伴页与站内文档中心",
        en: "New in this release: boot screen, ecosystem page and in-site docs"
      },
      cta: { zh: "查看更新记录", en: "See changelog" }
    }
  ];

  var bar = document.getElementById("topbar");
  if (!bar) return;

  var chipEl = document.getElementById("tbChip");
  var textEl = document.getElementById("tbText");
  var ctaEl = document.getElementById("tbCta");
  var dotsEl = document.getElementById("tbDots");
  var closeEl = document.getElementById("tbClose");

  var lang = "zh";
  var index = 0;
  var timer = null;
  var paused = false;
  var reduced = false;

  try {
    var saved = localStorage.getItem(LANG_KEY);
    if (saved === "zh" || saved === "en") lang = saved;
  } catch (_) {}

  try {
    var at = Number(localStorage.getItem(DISMISS_KEY) || 0);
    if (at && Date.now() - at < DISMISS_DAYS * 864e5) return; /* 静默不渲染 */
  } catch (_) {}

  try {
    reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch (_) {}

  function paint() {
    var s = SLIDES[index];
    if (chipEl) chipEl.textContent = s.chip[lang];
    if (textEl) {
      textEl.innerHTML = s.text[lang];
      textEl.classList.remove("swap");
      /* 触发重排以重启动画（降级环境下仅一次轻微样式变更） */
      void textEl.offsetWidth;
      textEl.classList.add("swap");
    }
    if (ctaEl) {
      ctaEl.textContent = s.cta[lang];
      ctaEl.href = s.href;
    }
    if (dotsEl) {
      Array.prototype.forEach.call(dotsEl.children, function (b, i) {
        b.classList.toggle("on", i === index);
        b.setAttribute("aria-selected", i === index ? "true" : "false");
      });
    }
  }

  function buildDots() {
    if (!dotsEl) return;
    dotsEl.innerHTML = "";
    SLIDES.forEach(function (s, i) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "tb-dot";
      b.setAttribute("role", "tab");
      b.setAttribute("aria-label", s.chip.zh + " / " + s.chip.en);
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
    if (reduced || paused || timer) return;
    timer = setInterval(function () {
      index = (index + 1) % SLIDES.length;
      paint();
    }, ROTATE_MS);
  }

  function restart() { stop(); start(); }

  function dismiss() {
    stop();
    bar.hidden = true;
    try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch (_) {}
  }

  buildDots();
  paint();
  bar.hidden = false;
  start();

  bar.addEventListener("mouseenter", function () { paused = true; stop(); });
  bar.addEventListener("mouseleave", function () { paused = false; start(); });
  bar.addEventListener("focusin", function () { paused = true; stop(); });
  bar.addEventListener("focusout", function () { paused = false; start(); });

  if (closeEl) closeEl.addEventListener("click", dismiss);

  /* 语言切换：与 site.js / docs.js / sponsor.js 共用 maplestrike.site.lang */
  window.MapleBanner = {
    setLang: function (next) {
      if (next !== "zh" && next !== "en") return;
      if (next === lang) return;
      lang = next;
      paint();
    },
    dismiss: dismiss
  };
})();
