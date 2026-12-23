/* ------------------------------------------------------------------
   求 Star 引导组件（star-cta.js）——零依赖、零构建
   ------------------------------------------------------------------
   设计约束
   1. 不写死数字：实时 Star 数一律从 window.MapleStats.stars() / maplestats:stars
      事件读取；GitHub 匿名 API 限额或断网时显示「—」，绝不编一个好看的数字。
   2. 三处入口复用同一份词典与同一个链接：hero 引导卡（#starRamp）、页顶细条
      （#starStrip，docs / sponsor 页）、右下角滚动浮层（#starDock），页面只放
      <div id="starRamp" hidden></div> 这样的空壳。
   3. 可关闭：浮层「×」关闭后 7 天内不再出现（localStorage），不反复骚扰。
   4. 空壳默认 hidden：脚本没跑起来时不占位、不露出半截文案；页面里的静态
      Star 按钮（hero / 页头 / 支持卡片）仍然可点。
   5. 语言：与 site.js / banner.js 共用 maplestrike.site.lang，三页 applyLang()
      都会转调 MapleStarCta.setLang(lang)。
------------------------------------------------------------------ */
(function () {
  "use strict";

  var REPO_URL = "https://github.com/hongmaple0820/maple-strike";
  var LANG_KEY = "maplestrike.site.lang";
  var DOCK_KEY = "maplestrike.star.dock";
  var DOCK_DAYS = 7;
  var SHOW_AT = 620;        /* 滚过 hero 差不多这个位置才浮出角落提示 */

  var I18N = {
    zh: {
      rampTitle: "喜欢枫击？点个 Star 支持一下",
      rampSub: "Star 完全免费，却能让更多人看到这个项目，也是作者持续更新地图、武器与 AI 玩法的最大动力。",
      rampBtn: "去 GitHub 点亮 Star",
      countPre: "已有", countSuf: "人 Star",
      strip: "如果这个项目对你有帮助，欢迎去 GitHub 点个 Star —— 让更多人看到它。",
      stripBtn: "★ Star 支持",
      dockTitle: "给枫击点个 Star？",
      dockSub: "只要 10 秒，免费帮项目被更多人发现",
      dockBtn: "★ Star"
    },
    en: {
      rampTitle: "Enjoying MapleStrike? Give it a star",
      rampSub: "Stars are free, help more people discover the project, and are the biggest motivation to keep shipping new maps, weapons and AI modes.",
      rampBtn: "Star on GitHub",
      countPre: "Starred by", countSuf: "developers",
      strip: "If this project helps you, a star on GitHub goes a long way — it helps others find it.",
      stripBtn: "★ Star on GitHub",
      dockTitle: "Star MapleStrike?",
      dockSub: "10 seconds, free, helps the project get seen",
      dockBtn: "★ Star"
    }
  };

  var lang = "zh";
  var count = null;      /* GitHub Star 数；null 就是「—」 */
  var dock = null;

  try {
    var saved = localStorage.getItem(LANG_KEY);
    if (saved === "zh" || saved === "en") lang = saved;
    else if (localStorage.getItem("maplestrike.lang") === "en") lang = "en";
    else if ((document.documentElement.lang || "").toLowerCase().indexOf("zh") !== 0) lang = "en";
  } catch (_) {
    lang = (document.documentElement.lang || "").toLowerCase().indexOf("zh") === 0 ? "zh" : "en";
  }

  function t() { return I18N[lang] || I18N.zh; }

  function fmt(n) {
    if (n === null || n === undefined || !isFinite(n)) return "—";
    try { return Number(n).toLocaleString("en-US"); } catch (_) { return String(n); }
  }

  function paint() {
    var d = t();
    var nodes = document.querySelectorAll("[data-sct]");
    for (var i = 0; i < nodes.length; i++) {
      var key = nodes[i].getAttribute("data-sct");
      if (d[key] !== undefined && nodes[i].textContent !== d[key]) nodes[i].textContent = d[key];
    }
  }

  function paintCount() {
    var text = fmt(count);
    var nodes = document.querySelectorAll("[data-star-count]");
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].textContent !== text) nodes[i].textContent = text;
    }
  }

  function setCount(n) {
    count = (typeof n === "number" && isFinite(n)) ? n : null;
    paintCount();
  }

  /* ---------- 三个入口：hero 引导卡 / 页顶细条 / 角落浮层 ---------- */

  function buildRamp(el) {
    el.innerHTML =
      '<div class="sr-main">' +
        '<span class="sr-star" aria-hidden="true">★</span>' +
        '<div class="sr-copy">' +
          '<p class="sr-title" data-sct="rampTitle"></p>' +
          '<p class="sr-sub" data-sct="rampSub"></p>' +
        '</div>' +
      '</div>' +
      '<div class="sr-act">' +
        '<a class="btn btn-star btn-star-lg" href="' + REPO_URL + '" target="_blank" rel="noopener">' +
          '<span aria-hidden="true">★</span><span data-sct="rampBtn"></span>' +
        '</a>' +
        '<p class="sr-count"><span data-sct="countPre"></span> <b class="mono" data-star-count>—</b> <span data-sct="countSuf"></span></p>' +
      '</div>';
    el.hidden = false;
  }

  function buildStrip(el) {
    el.innerHTML =
      '<span class="ss-ico" aria-hidden="true">★</span>' +
      '<span class="ss-text" data-sct="strip"></span>' +
      '<a class="btn btn-star btn-star-sm" href="' + REPO_URL + '" target="_blank" rel="noopener">' +
        '<span data-sct="stripBtn"></span><span class="star-count mono" data-star-count>—</span>' +
      '</a>';
    el.hidden = false;
  }

  function dismissed() {
    try {
      var at = Number(localStorage.getItem(DOCK_KEY) || 0);
      return !!(at && Date.now() - at < DOCK_DAYS * 864e5);
    } catch (_) { return false; }
  }

  function buildDock() {
    if (dismissed()) return;
    var d = document.createElement("aside");
    d.className = "star-dock";
    d.id = "starDock";
    d.setAttribute("aria-label", "GitHub Star");
    d.innerHTML =
      '<button class="sd-close" type="button" aria-label="Close">×</button>' +
      '<span class="sd-ico" aria-hidden="true">★</span>' +
      '<div class="sd-copy"><strong data-sct="dockTitle"></strong><span data-sct="dockSub"></span></div>' +
      '<a class="btn btn-star btn-star-sm" href="' + REPO_URL + '" target="_blank" rel="noopener">' +
        '<span data-sct="dockBtn"></span><span class="star-count mono" data-star-count>—</span>' +
      '</a>';
    document.body.appendChild(d);
    dock = d;
    d.querySelector(".sd-close").addEventListener("click", function () {
      d.classList.remove("is-on");
      try { localStorage.setItem(DOCK_KEY, String(Date.now())); } catch (_) {}
      setTimeout(function () {
        if (d.parentNode) d.parentNode.removeChild(d);
        if (dock === d) dock = null;
      }, 320);
    });
  }

  function onScroll() {
    if (!dock) return;
    var y = window.scrollY || document.documentElement.scrollTop || 0;
    dock.classList.toggle("is-on", y > SHOW_AT);
  }

  function setLang(next) {
    if (next !== "zh" && next !== "en") return;
    if (next === lang) return;
    lang = next;
    paint();
  }

  function boot() {
    var ramps = document.querySelectorAll("#starRamp, [data-star-ramp]");
    for (var i = 0; i < ramps.length; i++) buildRamp(ramps[i]);
    var strips = document.querySelectorAll("#starStrip, [data-star-strip]");
    for (var j = 0; j < strips.length; j++) buildStrip(strips[j]);

    buildDock();

    /* 数字来自 stats-hud.js 的那一次 GitHub 公开 API 请求；拿不到就是「—」 */
    if (window.MapleStats && typeof window.MapleStats.stars === "function") {
      setCount(window.MapleStats.stars());
    }
    document.addEventListener("maplestats:stars", function (e) {
      setCount(e && e.detail ? e.detail.stars : null);
    });

    paint();
    paintCount();
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
  }

  window.MapleStarCta = {
    setLang: setLang,
    count: function () { return count; },
    repo: REPO_URL
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
