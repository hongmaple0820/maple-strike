/* ------------------------------------------------------------------
   求 Star 引导组件（star-cta.js）——零依赖、零构建
   ------------------------------------------------------------------
   设计约束
   1. 不写死数字：实时 Star 数一律从 window.MapleStats.stars() / maplestats:stars
      事件读取；GitHub 匿名 API 限额或断网时显示「—」，绝不编一个好看的数字。
      里程碑目标由当前星数动态推算（MILESTONES 阶梯），同样不写死某个固定目标。
   2. 三处入口复用同一份词典与同一个链接：hero 引导卡（#starRamp）、页顶细条
      （#starStrip，docs / sponsor 页）、右下角滚动浮层（#starDock），页面只放
      <div id="starRamp" hidden></div> 这样的空壳。
   3. 可关闭：浮层「×」关闭后 7 天内不再出现（localStorage），不反复骚扰。
   4. 空壳默认 hidden：脚本没跑起来时不占位、不露出半截文案；页面里的静态
      Star 按钮（hero / 页头 / 支持卡片）仍然可点。
   5. 语言：与 site.js / banner.js 共用 maplestrike.site.lang，三页 applyLang()
      都会转调 MapleStarCta.setLang(lang)。
   6. 增长闭环（本版新增）：
      · 里程碑进度条：下一里程碑 + 还差几人 + 进度百分比（星数未知时整条隐藏）
      · 一键分享：优先 navigator.share，回退剪贴板复制带官网与仓库链接的文案
      · 点亮反馈：点击 Star 链接记一笔 tap；下次回访若星数真的涨了，自动致谢一次
      · 微动效：星数变化时数字轻跳、点 Star / 分享时星标脉冲（reduced-motion 停用）
------------------------------------------------------------------ */
(function () {
  "use strict";

  var REPO_URL = "https://github.com/hongmaple0820/maple-strike";
  var SITE_URL = "https://strike.hongmaple.top/";
  var LANG_KEY = "maplestrike.site.lang";
  var DOCK_KEY = "maplestrike.star.dock";
  var TAP_KEY = "maplestrike.star.tap";
  var THANK_KEY = "maplestrike.star.thank";
  var DOCK_DAYS = 7;
  var TAP_DAYS = 14;
  var SHOW_AT = 620;        /* 滚过 hero 差不多这个位置才浮出角落提示 */

  /* 里程碑阶梯：取「大于当前星数的最小一档」当目标；超过最后一档后按整万向上取整。
     目标完全由实时星数算出来，不是写死的 KPI 数字 */
  var MILESTONES = [50, 100, 200, 300, 500, 1000, 1500, 2000, 3000, 5000, 8000, 10000, 20000, 30000, 50000, 100000];
  function nextMilestone(n) {
    if (n === null || n === undefined || !isFinite(n)) return null;
    for (var i = 0; i < MILESTONES.length; i++) if (MILESTONES[i] > n) return MILESTONES[i];
    return Math.ceil((n + 1) / 10000) * 10000;
  }
  function milestoneInfo(n) {
    var next = nextMilestone(n);
    if (next === null) return null;
    var left = Math.max(0, next - n);
    var pct = Math.max(0, Math.min(100, Math.round(n / next * 100)));
    return { next: next, left: left, pct: pct };
  }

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
      dockBtn: "★ Star",
      mileLabel: "下一里程碑 {next} ★ · 还差 {left} 人",
      mileShort: "还差 {left} 人到 {next}★",
      shareBtn: "分享给朋友",
      shareBtnShort: "分享",
      shareText: "枫击 MapleStrike —— 浏览器里就能玩的 AI 原生 3D 射击游戏，人类 × 大模型同场竞技，还支持 1v1 联机。免费试玩：{site} 喜欢的话去 GitHub 点个 Star：{repo}",
      shareCopied: "已复制分享文案，发给朋友一起玩吧",
      shareFailed: "复制失败，请手动分享链接",
      tapNote: "已打开 GitHub · 点亮 Star 后回来，数字会实时 +1",
      thankNote: "🎉 谢谢你的 Star！项目又前进了一步",
      closeAria: "关闭",
      shareAria: "分享或复制项目文案"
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
      dockBtn: "★ Star",
      mileLabel: "Next milestone {next} ★ · {left} to go",
      mileShort: "{left} to go to {next}★",
      shareBtn: "Share with friends",
      shareBtnShort: "Share",
      shareText: "MapleStrike — an AI-native 3D shooter that runs in your browser, human vs. LLM and 1v1 online. Play free: {site} If you like it, star it on GitHub: {repo}",
      shareCopied: "Share text copied — paste it to a friend",
      shareFailed: "Copy failed — please share the link manually",
      tapNote: "GitHub opened · after you star it, come back and watch the count tick up",
      thankNote: "🎉 Thanks for your star! It helps the project move forward",
      closeAria: "Close",
      shareAria: "Share or copy the project blurb"
    }
  };

  var lang = "zh";
  var count = null;      /* GitHub Star 数；null 就是「—」 */
  var dock = null;
  var toastEl = null;
  var toastTimer = 0;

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

  function fill(tpl, info) {
    return String(tpl)
      .replace(/\{next\}/g, fmt(info.next))
      .replace(/\{left\}/g, fmt(info.left));
  }

  function paint() {
    var d = t();
    var nodes = document.querySelectorAll("[data-sct]");
    for (var i = 0; i < nodes.length; i++) {
      var key = nodes[i].getAttribute("data-sct");
      if (d[key] !== undefined && nodes[i].textContent !== d[key]) nodes[i].textContent = d[key];
    }
    var arias = document.querySelectorAll("[data-sct-aria]");
    for (var j = 0; j < arias.length; j++) {
      var ak = arias[j].getAttribute("data-sct-aria");
      if (d[ak] !== undefined) arias[j].setAttribute("aria-label", d[ak]);
    }
  }

  function paintCount() {
    var text = fmt(count);
    var nodes = document.querySelectorAll("[data-star-count]");
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].textContent !== text) nodes[i].textContent = text;
    }
  }

  function paintMilestone() {
    var info = milestoneInfo(count);
    var d = t();
    var full = info ? fill(d.mileLabel, info) : "";
    var shortTxt = info ? fill(d.mileShort, info) : "";

    var fullNodes = document.querySelectorAll("[data-star-mile]");
    for (var i = 0; i < fullNodes.length; i++) {
      if (fullNodes[i].textContent !== full) fullNodes[i].textContent = full;
      if (info) fullNodes[i].removeAttribute("hidden");
      else fullNodes[i].setAttribute("hidden", "");
    }
    var shortNodes = document.querySelectorAll("[data-star-mile-short]");
    for (var j = 0; j < shortNodes.length; j++) {
      if (shortNodes[j].textContent !== shortTxt) shortNodes[j].textContent = shortTxt;
      if (info) shortNodes[j].removeAttribute("hidden");
      else shortNodes[j].setAttribute("hidden", "");
    }
    var goals = document.querySelectorAll("[data-star-goal]");
    for (var k = 0; k < goals.length; k++) {
      if (info) goals[k].removeAttribute("hidden");
      else goals[k].setAttribute("hidden", "");
    }
    var pctNodes = document.querySelectorAll("[data-star-pct]");
    for (var p = 0; p < pctNodes.length; p++) {
      var pt = info ? info.pct + "%" : "";
      if (pctNodes[p].textContent !== pt) pctNodes[p].textContent = pt;
    }
    var bars = document.querySelectorAll("[data-star-bar]");
    for (var b = 0; b < bars.length; b++) {
      var w = info ? info.pct + "%" : "0%";
      if (bars[b].style.width !== w) bars[b].style.width = w;
      var track = bars[b].parentNode;
      if (track && track.getAttribute && track.getAttribute("role") === "progressbar") {
        track.setAttribute("aria-valuenow", String(info ? info.pct : 0));
      }
    }
  }

  function pulse() {
    var icons = document.querySelectorAll(".sr-star, .sd-ico");
    for (var i = 0; i < icons.length; i++) {
      (function (el) {
        el.classList.remove("is-pulse");
        void el.offsetWidth;
        el.classList.add("is-pulse");
        setTimeout(function () { el.classList.remove("is-pulse"); }, 900);
      })(icons[i]);
    }
  }

  function bumpCounts() {
    var nums = document.querySelectorAll(".star-count");
    for (var i = 0; i < nums.length; i++) {
      (function (el) {
        el.classList.remove("is-bump");
        void el.offsetWidth;
        el.classList.add("is-bump");
        setTimeout(function () { el.classList.remove("is-bump"); }, 600);
      })(nums[i]);
    }
  }

  function toast(msg) {
    if (!msg) return;
    if (!toastEl || !toastEl.parentNode) {
      toastEl = document.createElement("div");
      toastEl.className = "star-toast";
      toastEl.setAttribute("role", "status");
      toastEl.setAttribute("aria-live", "polite");
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.classList.add("is-on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      if (toastEl) toastEl.classList.remove("is-on");
    }, 4200);
  }

  /* 点过 Star 链接记一笔（仅本地时间戳 + 当时的星数），下次回访若星数真的涨了再致谢一次 */
  function noteTap() {
    try {
      localStorage.setItem(TAP_KEY, JSON.stringify({ at: Date.now(), n: count }));
    } catch (_) {}
    toast(t().tapNote);
    pulse();
  }

  function checkThank() {
    if (count === null) return;
    try {
      var raw = localStorage.getItem(TAP_KEY);
      if (!raw) return;
      var tap = JSON.parse(raw);
      if (!tap || typeof tap.at !== "number") return;
      if (Date.now() - tap.at > TAP_DAYS * 864e5) return;
      var thanked = Number(localStorage.getItem(THANK_KEY) || 0);
      if (thanked === tap.at) return;
      if (typeof tap.n === "number" && count > tap.n) {
        localStorage.setItem(THANK_KEY, String(tap.at));
        toast(t().thankNote);
      }
    } catch (_) {}
  }

  function shareText() {
    var d = t();
    return String(d.shareText)
      .replace(/\{site\}/g, SITE_URL)
      .replace(/\{repo\}/g, REPO_URL);
  }

  function legacyCopy(text) {
    try {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand && document.execCommand("copy");
      document.body.removeChild(ta);
      toast(ok ? t().shareCopied : t().shareFailed);
    } catch (_) { toast(t().shareFailed); }
  }

  function copyShare(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () {
          toast(t().shareCopied);
        }, function () { legacyCopy(text); });
        return;
      }
    } catch (_) {}
    legacyCopy(text);
  }

  function doShare() {
    var text = shareText();
    try {
      if (navigator.share) {
        navigator.share({ title: "枫击 MapleStrike", text: text, url: SITE_URL }).catch(function (e) {
          if (e && e.name === "AbortError") return;
          copyShare(text);
        });
        return;
      }
    } catch (_) {}
    copyShare(text);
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
        '<div class="sr-btns">' +
          '<a class="btn btn-star btn-star-lg" href="' + REPO_URL + '" target="_blank" rel="noopener">' +
            '<span aria-hidden="true">★</span><span data-sct="rampBtn"></span>' +
          '</a>' +
          '<button class="btn btn-ghost btn-star-share" type="button" data-star-share data-sct-aria="shareAria">' +
            '<span aria-hidden="true">↗</span><span data-sct="shareBtn"></span>' +
          '</button>' +
        '</div>' +
        '<p class="sr-count"><span data-sct="countPre"></span> <b class="mono" data-star-count>—</b> <span data-sct="countSuf"></span></p>' +
      '</div>' +
      '<div class="sr-goal" data-star-goal hidden>' +
        '<div class="sr-goal-top">' +
          '<span data-star-mile></span>' +
          '<b class="mono sr-goal-pct" data-star-pct></b>' +
        '</div>' +
        '<div class="sr-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i data-star-bar></i></div>' +
      '</div>';
    el.hidden = false;
  }

  function buildStrip(el) {
    el.innerHTML =
      '<span class="ss-ico" aria-hidden="true">★</span>' +
      '<span class="ss-text" data-sct="strip"></span>' +
      '<span class="ss-mile mono" data-star-mile-short hidden></span>' +
      '<span class="ss-btns">' +
        '<a class="btn btn-star btn-star-sm" href="' + REPO_URL + '" target="_blank" rel="noopener">' +
          '<span data-sct="stripBtn"></span><span class="star-count mono" data-star-count>—</span>' +
        '</a>' +
        '<button class="btn btn-ghost btn-star-share btn-star-sm" type="button" data-star-share data-sct-aria="shareAria">' +
          '<span data-sct="shareBtnShort"></span>' +
        '</button>' +
      '</span>';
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
      '<button class="sd-close" type="button" data-sct-aria="closeAria">×</button>' +
      '<span class="sd-ico" aria-hidden="true">★</span>' +
      '<div class="sd-copy">' +
        '<strong data-sct="dockTitle"></strong>' +
        '<span data-sct="dockSub"></span>' +
        '<span class="sd-goal mono" data-star-mile-short hidden></span>' +
      '</div>' +
      '<div class="sd-act">' +
        '<a class="btn btn-star btn-star-sm" href="' + REPO_URL + '" target="_blank" rel="noopener">' +
          '<span data-sct="dockBtn"></span><span class="star-count mono" data-star-count>—</span>' +
        '</a>' +
        '<button class="sd-share" type="button" data-star-share data-sct-aria="shareAria"><span data-sct="shareBtnShort"></span></button>' +
      '</div>';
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

  function onDocClick(e) {
    var node = e.target;
    if (!node || !node.closest) return;
    if (node.closest("[data-star-share]")) {
      e.preventDefault();
      doShare();
      return;
    }
    var link = node.closest("a");
    if (!link) return;
    var href = link.getAttribute("href") || "";
    if (href.indexOf(REPO_URL) !== 0) return;
    var base = href.replace(/[?#].*$/, "").replace(/\/+$/, "");
    if (base === REPO_URL) noteTap();
  }

  function setLang(next) {
    if (next !== "zh" && next !== "en") return;
    if (next === lang) return;
    lang = next;
    paint();
    paintMilestone();
  }

  function setCount(n) {
    var next = (typeof n === "number" && isFinite(n)) ? n : null;
    var prev = count;
    count = next;
    paintCount();
    paintMilestone();
    if (next !== null && prev !== null && next !== prev) bumpCounts();
    checkThank();
  }

  function boot() {
    var ramps = document.querySelectorAll("#starRamp, [data-star-ramp]");
    for (var i = 0; i < ramps.length; i++) buildRamp(ramps[i]);
    var strips = document.querySelectorAll("#starStrip, [data-star-strip]");
    for (var j = 0; j < strips.length; j++) buildStrip(strips[j]);

    buildDock();
    document.addEventListener("click", onDocClick);

    /* 数字来自 stats-hud.js 的那一次 GitHub 公开 API 请求；拿不到就是「—」 */
    if (window.MapleStats && typeof window.MapleStats.stars === "function") {
      setCount(window.MapleStats.stars());
    }
    document.addEventListener("maplestats:stars", function (e) {
      setCount(e && e.detail ? e.detail.stars : null);
    });

    paint();
    paintCount();
    paintMilestone();
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
  }

  window.MapleStarCta = {
    setLang: setLang,
    count: function () { return count; },
    milestone: function () { return milestoneInfo(count); },
    share: shareText,
    repo: REPO_URL,
    site: SITE_URL
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
