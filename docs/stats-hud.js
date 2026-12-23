/* ------------------------------------------------------------------
   页头第一方访问统计 HUD（零依赖、零构建）
   - 数据来自自建多站点共享计数 Worker：https://stats.hongmaple.top
     （一个 Worker + 一个 KV 给多个项目分账；它独立部署、独立回滚，不随静态站发布——
      静态站本身仍是纯静态，Worker 挂了只把这排读数显示成「—」，正文与交互不受影响）
   - 本站 site id = maple-strike；读写分离：
       GET  /api/stats?site=maple-strike  纯读快照，绝不计数
       POST /api/hit?site=maple-strike    计一次访问（每标签页会话一次），body { vid }
       POST /api/ping?site=maple-strike   只续在线（不涨 PV / UV），快照带回 heartbeat 才启用
   - 四格：PV · UV · 在线（第一行）+ 今日（todayUv，第二行）；另按 GitHub 公开 API 实时显示 Star 数
   - 防污染四道闸：本地预览只读不写 / document.prerendering 不计数 / navigator.webdriver 不计数 /
     同标签页会话用 sessionStorage 只 hit 一次，其余走 60s 缓存；POST 失败退化一次纯 GET
   - 任何一项拿不到都显示「—」，绝不编数字；data-state=loading→ready|offline；
     在线 0 人 data-online="idle"（指示点置灰、停动画）
   - 窄屏页头放不下，整个节点搬进导航抽屉（不是再复制一份，避免两份 DOM 走神）
   - 同时对外暴露 window.MapleStats，供 community.js 复用同一次快照
------------------------------------------------------------------ */
(function () {
  "use strict";

  var TELEMETRY_API = "https://stats.hongmaple.top";
  var TELEMETRY_SITE = "maple-strike";
  var REPO_API = "https://api.github.com/repos/hongmaple0820/maple-strike";
  var REPO_URL = "https://github.com/hongmaple0820/maple-strike";

  var TIMEOUT = 12000;
  var TTL = 60 * 1000;
  var STAR_TTL = 10 * 60 * 1000;

  var CACHE_KEY = "maplestrike.stats.snapshot.v2";
  var STAR_KEY = "maplestrike.stats.stars";
  var HIT_KEY = TELEMETRY_SITE + ":hit";
  var VID_KEY = TELEMETRY_SITE + ":vid";

  /* 验收脚本要模拟「端点不可用 / 换桩数据」时改这两个全局，不必改源码；
     线上两者都未定义，永远走上面的真实端点 */
  function apiBase() {
    try {
      if (window.MAPLESTRIKE_STATS_API) return String(window.MAPLESTRIKE_STATS_API).replace(/\/+$/, "");
    } catch (e) {}
    return TELEMETRY_API;
  }
  function repoApi() {
    try {
      if (window.MAPLESTRIKE_REPO_API) return String(window.MAPLESTRIKE_REPO_API);
    } catch (e) {}
    return REPO_API;
  }

  function isLocal() {
    if (location.protocol === "file:") return true;
    var h = location.hostname || "";
    return !h || h === "localhost" || h === "127.0.0.1" || h === "[::1]" || /\.local$/.test(h);
  }

  /* 防污染前三道闸：本地预览只读不写、预渲染快照不计数、无头/自动化不计数。
     无头验收看不到 POST /api/hit、POST /api/ping 属预期，POST 由 Worker 行为测试覆盖 */
  function canCount() {
    if (isLocal()) return false;
    if (document.prerendering) return false;
    if (navigator.webdriver) return false;
    return true;
  }

  function uuid() {
    try {
      if (window.crypto && typeof window.crypto.randomUUID === "function") return window.crypto.randomUUID();
    } catch (e) {}
    var s = "";
    for (var i = 0; i < 32; i++) s += Math.floor(Math.random() * 16).toString(16);
    return s;
  }

  /* 访客标识：localStorage 里的随机 UUID（不含任何个人信息），键名带 site；
     服务端入 KV 前一律哈希，不落原始值。取不到就返回空串，交给服务端按 IP+UA+当日 兜底去重 */
  function visitorId() {
    try {
      var v = localStorage.getItem(VID_KEY);
      if (v && /^[A-Za-z0-9_-]{8,64}$/.test(v)) return v;
      v = uuid();
      localStorage.setItem(VID_KEY, v);
      return v;
    } catch (e) { return ""; }
  }

  var I18N = {
    zh: {
      pv: "累计 PV", uv: "UV", online: "在线", today: "今日", stars: "Star",
      pvTip: "累计浏览（PV）", uvTip: "独立访客（UV）",
      onlineTip: "当前在线（近 5 分钟有心跳）", todayTip: "今日访客（UV）",
      starsTip: "GitHub Star 数（GitHub 公开 API 实时读取）· 点击去 GitHub 点亮 Star",
      note: "自建聚合计数 · 无 Cookie · 不采集个人信息"
    },
    en: {
      pv: "Total PV", uv: "UV", online: "Online", today: "Today", stars: "Star",
      pvTip: "Total page views", uvTip: "Unique visitors",
      onlineTip: "Online now (heartbeat in last 5 minutes)", todayTip: "Visitors today (UV)",
      starsTip: "GitHub stars (live from the public GitHub API) · click to star it on GitHub",
      note: "Self-hosted aggregate counting · No cookies · No personal data collected"
    }
  };

  var lang = (function () {
    try {
      var saved = localStorage.getItem("maplestrike.lang");
      if (saved === "zh" || saved === "en") return saved;
    } catch (e) {}
    return (document.documentElement.lang || "").toLowerCase().indexOf("zh") === 0 ? "zh" : "en";
  })();

  /* status: loading → ready | offline；四格全为 null 时渲染成「—」，绝不编数 */
  var state = { status: "loading", pv: null, uv: null, todayPv: null, todayUv: null, online: null, onlineCapped: false, heartbeat: null, day: "" };
  var stars = null;      /* GitHub Star 数；取不到就是 null → 显示「—」 */
  var pending = null;    /* 快照请求去重 */
  var starsPending = null;
  var hud = null;
  var noteNodes = [];    /* 页脚脚注：自建聚合计数 · 无 Cookie · 不采集个人信息 */
  var anchor = null;     /* 宽屏时用来记住原位，搬回来时插它后面 */
  var drawer = null;
  var mqNarrow = null;
  var pingTimer = null;

  function el(id) { return document.getElementById(id); }

  function fmt(n) {
    if (n === null || n === undefined || !isFinite(n)) return "—";
    try { return Number(n).toLocaleString("en-US"); } catch (e) { return String(n); }
  }

  function toNum(v) {
    if (v === null || v === undefined || v === "") return null;
    var n = Number(v);
    return isFinite(n) ? n : null;
  }

  function t() { return I18N[lang] || I18N.en; }

  /* ---------- 请求（统一走一个函数，读写都带 ?site=） ---------- */

  function fetchWithTimeout(url, opts, ms) {
    var ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) { try { ctl.abort(); } catch (e) {} } }, ms);
    var o = opts || {};
    if (ctl) o.signal = ctl.signal;
    return fetch(url, o).then(function (res) {
      clearTimeout(timer);
      return res;
    }, function (err) {
      clearTimeout(timer);
      throw err;
    });
  }

  function normalize(j) {
    return {
      ok: true,
      site: j.site,
      pv: toNum(j.pv),
      uv: toNum(j.uv),
      todayPv: toNum(j.todayPv),
      todayUv: toNum(j.todayUv),
      online: toNum(j.online),
      onlineCapped: j.onlineCapped === true,
      heartbeat: toNum(j.heartbeat),
      day: typeof j.day === "string" ? j.day : "",
      ts: toNum(j.ts) || Date.now()
    };
  }

  /* kind: 'stats'（纯读）| 'hit'（计数）| 'ping'（只续在线） */
  function request(kind) {
    var url, opts;
    if (kind === "hit" || kind === "ping") {
      url = apiBase() + (kind === "hit" ? "/api/hit" : "/api/ping") + "?site=" + encodeURIComponent(TELEMETRY_SITE);
      opts = {
        method: "POST",
        credentials: "omit",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vid: visitorId() })
      };
    } else {
      url = apiBase() + "/api/stats?site=" + encodeURIComponent(TELEMETRY_SITE);
      opts = { method: "GET", credentials: "omit", cache: "no-store" };
    }
    return fetchWithTimeout(url, opts, TIMEOUT)
      .then(function (res) {
        if (!res || !res.ok) return null;
        return res.json().then(function (j) { return j; }, function () { return null; });
      })
      .then(function (j) {
        /* 回包必须自证：r.ok、j.ok === true、j.site === 本站。
           白名单配错时宁可显示「—」，也绝不把别人的数字画到自己页面上 */
        if (!j || j.ok !== true) return null;
        if (j.site !== TELEMETRY_SITE) return null;
        return normalize(j);
      })
      .catch(function () { return null; });
  }

  /* ---------- 缓存（sessionStorage，60s） ---------- */

  function readCache() {
    try {
      var raw = sessionStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      var box = JSON.parse(raw);
      if (!box || typeof box.t !== "number" || !box.snap) return null;
      if (Date.now() - box.t > TTL) return null;
      return normalize(box.snap);
    } catch (e) { return null; }
  }

  function writeCache(snap) {
    try {
      sessionStorage.setItem(CACHE_KEY, JSON.stringify({ t: Date.now(), snap: snap }));
    } catch (e) {}
  }

  /* ---------- 取数 ---------- */

  function settle() {
    var first;
    if (canCount()) {
      /* 第四道闸：同标签页会话只 hit 一次（刷新、切页都走缓存或纯读） */
      var hitOnce = false;
      try {
        if (!sessionStorage.getItem(HIT_KEY)) {
          sessionStorage.setItem(HIT_KEY, "1");
          hitOnce = true;
        }
      } catch (e) {}
      first = hitOnce ? request("hit") : Promise.resolve(null);
    } else {
      first = Promise.resolve(null);
    }
    return first.then(function (snap) {
      if (snap) return snap;
      /* POST 失败（或这道闸本来就不让写）退化为一次纯 GET：GET 绝不计数 */
      return request("stats");
    });
  }

  function load(force) {
    if (!force && state.status === "ready") return Promise.resolve(state);
    if (!force) {
      var hit = readCache();
      if (hit) {
        applySnapshot(hit);
        startHeartbeat(hit.heartbeat);
        return Promise.resolve(state);
      }
    }
    if (pending) return pending;

    pending = settle().then(function (snap) {
      pending = null;
      if (snap) {
        applySnapshot(snap);
        startHeartbeat(snap.heartbeat);
      } else {
        stopHeartbeat();
        state = { status: "offline", pv: null, uv: null, todayPv: null, todayUv: null, online: null, onlineCapped: false, heartbeat: null, day: "" };
        try { console.warn("[stats-hud] 统计端点不可用，读数显示「—」"); } catch (e) {}
        render();
      }
      return state;
    });

    return pending;
  }

  function applySnapshot(snap) {
    state = {
      status: "ready",
      pv: snap.pv,
      uv: snap.uv,
      todayPv: snap.todayPv,
      todayUv: snap.todayUv,
      online: snap.online,
      onlineCapped: snap.onlineCapped,
      heartbeat: snap.heartbeat,
      day: snap.day
    };
    if (snap.ts) writeCache(snap);
    render();
  }

  /* ---------- 在线心跳（只续在线键，不碰 PV / UV） ---------- */

  function stopHeartbeat() {
    if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
  }

  function startHeartbeat(seconds) {
    stopHeartbeat();
    var sec = Number(seconds);
    /* 老版 Worker 不回 heartbeat：字段缺失 = 关掉这项能力，静默不发 ping（前后部署顺序颠倒也不报错） */
    if (!isFinite(sec) || sec < 15) return;
    pingTimer = setInterval(function () {
      if (state.status !== "ready") { stopHeartbeat(); return; }
      if (!canCount()) return;
      request("ping").then(function (snap) { if (snap) applySnapshot(snap); });
    }, sec * 1000);
  }

  /* ---------- GitHub Star（公开 API、无 Token；失败显示「—」，不缓存失败） ---------- */

  function readStarCache() {
    try {
      var raw = sessionStorage.getItem(STAR_KEY);
      if (!raw) return null;
      var box = JSON.parse(raw);
      if (!box || typeof box.t !== "number" || Date.now() - box.t > STAR_TTL) return null;
      return typeof box.n === "number" ? box.n : null;
    } catch (e) { return null; }
  }

  /* 星数变化时广播给 star-cta.js：求 Star 引导卡 / 细条 / 浮层共用这一次请求，
     不再各自多打一份匿名 API 配额（GitHub 匿名限额 60 次/小时/IP） */
  function announceStars() {
    try {
      document.dispatchEvent(new CustomEvent("maplestats:stars", { detail: { stars: stars } }));
    } catch (e) {}
  }

  function loadStars() {
    var cached = readStarCache();
    if (cached !== null) { stars = cached; render(); announceStars(); return Promise.resolve(stars); }
    if (starsPending) return starsPending;
    starsPending = fetchWithTimeout(repoApi(), {
      credentials: "omit",
      cache: "no-store",
      headers: { Accept: "application/vnd.github+json" }
    }, TIMEOUT)
      .then(function (res) { return res && res.ok ? res.json() : null; })
      .then(function (j) {
        var n = j ? toNum(j.stargazers_count) : null;
        if (n !== null) {
          stars = n;
          try { sessionStorage.setItem(STAR_KEY, JSON.stringify({ t: Date.now(), n: n })); } catch (e) {}
        }
        starsPending = null;
        render();
        announceStars();
        return stars;
      })
      .catch(function () { starsPending = null; render(); announceStars(); return null; });
    return starsPending;
  }

  /* ---------- 渲染 ---------- */

  function setText(key, text) {
    var node = hud.querySelector('[data-hs="' + key + '"]');
    if (node && node.textContent !== text) node.textContent = text;
  }

  function setLabel(key, text, title) {
    var node = hud.querySelector('[data-hs-lab="' + key + '"]');
    if (!node) return;
    if (node.textContent !== text) node.textContent = text;
    var holder = node.parentNode || hud;
    holder.title = title || text;
    holder.setAttribute("aria-label", title || text);
  }

  function render() {
    if (!hud) return;
    var d = t();
    var st = state.status || "loading";

    hud.setAttribute("data-state", st);
    /* 在线灯只在真有在线人数时亮：0 人还闪绿点，首屏立刻没人信 */
    var live = st === "ready" && state.online !== null && state.online > 0;
    hud.setAttribute("data-online", live ? "live" : "idle");
    hud.title = d.note;
    /* 首次 settle（ready 或 offline）之前先不占页头；offline 也要露出来给「—」，不藏起来假装没这功能 */
    hud.hidden = st === "loading";

    setText("pv", st === "ready" ? fmt(state.pv) : "—");
    setText("uv", st === "ready" ? fmt(state.uv) : "—");
    setText("online", st === "ready" ? (state.onlineCapped && state.online !== null ? "1000+" : fmt(state.online)) : "—");
    setText("today", st === "ready" ? fmt(state.todayUv) : "—");
    setText("stars", fmt(stars));

    setLabel("pv", d.pv, d.pv + " · " + d.pvTip);
    setLabel("uv", d.uv, d.uv + " · " + d.uvTip);
    setLabel("online", d.online, d.online + " · " + d.onlineTip);
    setLabel("today", d.today, d.today + " · " + d.todayTip);
    setLabel("stars", d.stars, d.stars + " · " + d.starsTip);

    for (var i = 0; i < noteNodes.length; i++) {
      if (noteNodes[i].textContent !== d.note) noteNodes[i].textContent = d.note;
    }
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
    noteNodes = Array.prototype.slice.call(document.querySelectorAll("[data-stats-note]"));

    anchor = document.createComment("siteHud-anchor");
    if (hud.parentNode) hud.parentNode.insertBefore(anchor, hud);

    /* HUD 里的 Star 格直接可点：点了就去 GitHub 点 Star（只显示数字太可惜） */
    var starItem = hud.querySelector('[data-hs-item="stars"]');
    if (starItem) {
      starItem.setAttribute("role", "link");
      starItem.setAttribute("tabindex", "0");
      var goStar = function (ev) {
        try {
          if (ev) ev.preventDefault();
          window.open(REPO_URL, "_blank", "noopener");
        } catch (e) {}
      };
      starItem.addEventListener("click", goStar);
      starItem.addEventListener("keydown", function (ev) {
        if (ev.key === "Enter" || ev.key === " ") goStar(ev);
      });
    }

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
    loadStars();

    /* 切回标签页：在线补一次心跳（只续在线），没数或缓存过期就重新取一次 */
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState !== "visible") return;
      if (state.status === "ready" && canCount() && state.heartbeat) {
        request("ping").then(function (snap) { if (snap) applySnapshot(snap); });
        return;
      }
      if (state.status !== "ready" || !readCache()) load(false);
    });

    /* 预渲染页被用户真正打开：补一次 hit（预渲染期间按设计不计数） */
    document.addEventListener("prerenderingchange", function () {
      if (!document.prerendering) load(true);
    });
  }

  window.MapleStats = {
    load: load,
    get: function () { return state; },
    setLang: setLang,
    refresh: function () { return load(true); },
    api: apiBase,
    site: TELEMETRY_SITE,
    stars: function () { return stars; }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
