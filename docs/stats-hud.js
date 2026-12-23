/* ------------------------------------------------------------------
   页头访问统计 HUD（零依赖、零构建）
   - 数据来自自建计数器 GET /stats（Cloudflare Worker + KV；本地为 Node 内存计数）
   - 只在页头显示「累计 PV · 今日 PV · 在线」；任何一项拿不到就显示「—」，绝不编数
   - 窄屏页头放不下，整个节点搬进导航抽屉（不是再复制一份，避免两份 DOM 走神）
   - 同时对外暴露 window.MapleStats，供 community.js 复用同一次请求，避免重复计数
------------------------------------------------------------------ */
(function () {
  "use strict";

  var PROD_STATS_URL = "https://blacksite.hongmaple.top/stats";

  /* 本地预览走同源 /stats（本地 Node 服务提供），线上才跨到游戏域名取数；
     file:// 下同源也没有端点，请求会失败并整条收起，这是预期降级 */
  function statsUrl() {
    if (window.MAPLESTRIKE_STATS_URL) return window.MAPLESTRIKE_STATS_URL;
    var h = location.hostname;
    if (location.protocol === "file:") return PROD_STATS_URL;
    if (!h || h === "localhost" || h === "127.0.0.1" || /\.local$/.test(h)) return "/stats";
    return PROD_STATS_URL;
  }
  var CACHE_KEY = "maplestrike.stats.hud";
  var TTL = 60 * 1000;

  var I18N = {
    zh: { pv: "累计 PV", today: "今日", online: "在线", pvShort: "PV", live: "实时" },
    en: { pv: "Total PV", today: "Today", online: "Online", pvShort: "PV", live: "Live" }
  };

  var lang = (function () {
    try {
      var saved = localStorage.getItem("maplestrike.lang");
      if (saved === "zh" || saved === "en") return saved;
    } catch (e) {}
    return (document.documentElement.lang || "").toLowerCase().indexOf("zh") === 0 ? "zh" : "en";
  })();

  var state = null;      /* { pv, today, online, ok } */
  var pending = null;    /* Promise，去重并发调用 */
  var hud = null;
  var anchor = null;     /* 宽屏时用来记住原位，搬回来时插它后面 */
  var drawer = null;
  var mqNarrow = null;

  function el(id) { return document.getElementById(id); }

  function fmt(n) {
    if (n === null || n === undefined || !isFinite(n)) return "—";
    try { return Number(n).toLocaleString("en-US"); } catch (e) { return String(n); }
  }

  function t() { return I18N[lang] || I18N.en; }

  /* ---------- 取数 ---------- */

  function readCache() {
    try {
      var raw = sessionStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      var box = JSON.parse(raw);
      if (!box || typeof box.t !== "number") return null;
      if (Date.now() - box.t > TTL) return null;
      return { pv: box.pv, today: box.today, online: box.online, ok: !!box.ok };
    } catch (e) { return null; }
  }

  function writeCache(v) {
    try {
      sessionStorage.setItem(CACHE_KEY, JSON.stringify({
        t: Date.now(), pv: v.pv, today: v.today, online: v.online, ok: v.ok
      }));
    } catch (e) {}
  }

  /* /stats 每被请求一次就 +1，所以这里必须缓存：否则刷新一次页面就把 PV 顶高一次 */
  function load(force) {
    if (!force && state) return Promise.resolve(state);
    var hit = force ? null : readCache();
    if (hit) { state = hit; render(); return Promise.resolve(state); }
    if (pending) return pending;

    pending = fetch(statsUrl(), { cache: "no-store" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (data) {
        var ok = !!(data && data.ok !== false);
        state = {
          ok: ok,
          pv: ok ? Number(data.pv) : null,
          today: ok ? Number(data.today) : null,
          online: ok && data.online !== null && data.online !== undefined ? Number(data.online) : null
        };
        writeCache(state);
        render();
        return state;
      })
      .catch(function (err) {
        /* 端点不可用：不伪造，留「—」并把整条收起来，控制台留一句原因 */
        state = { ok: false, pv: null, today: null, online: null };
        try { console.warn("[stats-hud] /stats 不可用：" + err.message); } catch (e) {}
        render();
        return state;
      })
      .then(function (out) { pending = null; return out; });

    return pending;
  }

  /* ---------- 渲染 ---------- */

  function label(node, text, title) {
    if (!node) return;
    if (node.textContent !== text) node.textContent = text;
    node.title = title || text;
    node.setAttribute("aria-label", title || text);
  }

  function render() {
    if (!hud) return;
    var d = t();
    var v = state || { ok: false };

    var pv = hud.querySelector('[data-hs="pv"]');
    var today = hud.querySelector('[data-hs="today"]');
    var online = hud.querySelector('[data-hs="online"]');

    if (pv) pv.textContent = fmt(v.pv);
    if (today) today.textContent = fmt(v.today);
    if (online) online.textContent = fmt(v.online);

    label(hud.querySelector('[data-hs-lab="pv"]'), d.pv, d.pv + " · Total page views");
    label(hud.querySelector('[data-hs-lab="today"]'), d.today, d.today + " · Page views today");
    label(hud.querySelector('[data-hs-lab="online"]'), d.online, d.online + " · Live WebSocket sessions");

    /* 完全拿不到数（端点 404 / 被拦）就把整条收起来，别在页头挂三个问号 */
    var any = v.pv !== null && v.pv !== undefined || v.today !== null && v.today !== undefined || v.online !== null && v.online !== undefined;
    hud.hidden = !any;
  }

  /* ---------- 窄屏搬进抽屉 ---------- */

  function isNarrow() { return mqNarrow ? mqNarrow.matches : false; }

  function place() {
    if (!hud || !anchor) return;
    drawer = el("siteNav");
    if (isNarrow() && drawer) {
      if (hud.parentNode !== drawer) drawer.appendChild(hud);
      hud.classList.add("is-drawer");
    } else {
      if (anchor.parentNode && hud.previousElementSibling !== anchor) anchor.after(hud);
      hud.classList.remove("is-drawer");
    }
  }

  function setLang(next) {
    if (next !== "zh" && next !== "en") return;
    if (next === lang) return;
    lang = next;
    render();
  }

  /* ---------- 初始化 ---------- */

  function boot() {
    hud = el("siteHud");
    if (!hud) return;

    anchor = document.createComment("siteHud-anchor");
    if (hud.parentNode) hud.parentNode.insertBefore(anchor, hud);

    if (window.matchMedia) {
      mqNarrow = window.matchMedia("(max-width: 1080px)");
      var onChange = function () { place(); };
      if (mqNarrow.addEventListener) mqNarrow.addEventListener("change", onChange);
      else if (mqNarrow.addListener) mqNarrow.addListener(onChange);
    }
    /* 不能只靠媒体查询的 change 事件：DevTools 设备模拟与部分浏览器在视口变化时
       只派发 resize，MQL 的 matches 已经变了却不通知，HUD 会卡在页头把页头撑爆 */
    window.addEventListener("resize", place);

    place();
    render();
    load(false);

    /* 切回标签页时若缓存过期再看一眼，避免一直挂着旧数字 */
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState !== "visible") return;
      if (!state || !readCache()) load(false);
    });
  }

  window.MapleStats = {
    load: load,
    get: function () { return state; },
    setLang: setLang,
    refresh: function () { return load(true); }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
