/* ------------------------------------------------------------------
   游戏内 HUD 的站内统计（零依赖）
   - 访问数据（PV / UV / 今日）来自自建多站点共享计数 Worker：https://stats.hongmaple.top
     本站 site id = maple-strike-game（与官网 maple-strike 分账，互不串数）
     读写分离：GET /api/stats?site= 纯读；POST /api/hit?site= 才计数；POST /api/ping?site= 只续在线
   - 在线人数保留 WS 会话口径：同源 GET /stats（容器 / 本地 Node 服务用 liveSocketCount 报实时会话数，
     该端点只读不自增——PV 已经归共享 Worker 管，读一次不能把数字顶高一次）
   - Star 数按 GitHub 公开 API 实时读取（失败显示「—」；10 分钟缓存，别把匿名配额打爆）
   - 防污染四道闸：本地预览只读不写 / document.prerendering 不计数 / navigator.webdriver 不计数 /
     同标签页会话用 sessionStorage 只 hit 一次，其余走 60s 缓存；POST 失败退化一次纯 GET
   - 拿不到的项显示「—」（offline 也照实露出来），绝不编数字；data-state=loading→ready|offline
   - 时序提醒：main.js 在开机第一步就调 mountSiteStats()，让请求尽早发出；
     但开机期间 buildMaterials / buildWorld 是长同步任务，fetch 的回调只能等主线程
     放行后才执行。所以数字是「引擎构建完那一刻」出现，而不是首帧就有——
     这不是丢数据，是主线程被占住的必然结果，别改成 await 网络（离线会卡死开机）
------------------------------------------------------------------ */

import { t as tr } from './ui/zh.js';

const TELEMETRY_API = 'https://stats.hongmaple.top';
const TELEMETRY_SITE = 'maple-strike-game';
const REPO_API = 'https://api.github.com/repos/hongmaple0820/maple-strike';
const ONLINE_URL = '/stats';

const TIMEOUT = 12000;
const TTL = 60 * 1000;
const STAR_TTL = 10 * 60 * 1000;

const CACHE_KEY = '{{SECRET_h3kvm3vg}}';
const STAR_KEY = 'maplestrike.game.stars';
const HIT_KEY = TELEMETRY_SITE + ':hit';
const VID_KEY = TELEMETRY_SITE + ':vid';

/* 端点允许运行时改写，验收脚本模拟「端点不可用 / 换桩数据」时改这些全局，
   不必重载整页（重载要再等一次开机）；不写就走上面的真实端点。
   线上这几个全局都不存在 */
function apiBase() {
  try {
    if (window.MAPLESTRIKE_STATS_API) return String(window.MAPLESTRIKE_STATS_API).replace(/\/+$/, '');
  } catch (_) {}
  return TELEMETRY_API;
}
function repoApi() {
  try {
    if (window.MAPLESTRIKE_REPO_API) return String(window.MAPLESTRIKE_REPO_API);
  } catch (_) {}
  return REPO_API;
}
/* 在线接口（WS 会话数）：线上是同源 /stats */
function statsUrl() {
  try {
    if (window.MAPLESTRIKE_STATS_URL) return window.MAPLESTRIKE_STATS_URL;
  } catch (_) {}
  return ONLINE_URL;
}

function isLocal() {
  try {
    if (location.protocol === 'file:') return true;
    const h = location.hostname || '';
    return !h || h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || /\.local$/.test(h);
  } catch (_) { return true; }
}

/* 防污染前三道闸：本地预览只读不写、预渲染快照不计数、无头/自动化不计数。
   无头验收看不到 POST /api/hit、POST /api/ping 属预期（POST 由 Worker 行为测试覆盖） */
function canCount() {
  if (isLocal()) return false;
  try { if (document.prerendering) return false; } catch (_) {}
  try { if (navigator.webdriver) return false; } catch (_) {}
  return true;
}

function uuid() {
  try {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
  } catch (_) {}
  let s = '';
  for (let i = 0; i < 32; i++) s += Math.floor(Math.random() * 16).toString(16);
  return s;
}

/* 访客标识：localStorage 里的随机 UUID（不含任何个人信息），键名带 site；服务端入 KV 前一律哈希 */
function visitorId() {
  try {
    let v = localStorage.getItem(VID_KEY);
    if (v && /^[A-Za-z0-9_-]{8,64}$/.test(v)) return v;
    v = uuid();
    localStorage.setItem(VID_KEY, v);
    return v;
  } catch (_) { return ''; }
}

function fetchWithTimeout(url, opts, ms) {
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = setTimeout(() => { if (ctl) { try { ctl.abort(); } catch (_) {} } }, ms);
  const o = { ...(opts || {}) };
  if (ctl) o.signal = ctl.signal;
  return fetch(url, o).finally(() => clearTimeout(timer));
}

function toNum(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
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
    day: typeof j.day === 'string' ? j.day : '',
    ts: toNum(j.ts) || Date.now()
  };
}

/* kind: 'stats'（纯读）| 'hit'（计数）| 'ping'（只续在线） */
function requestSnapshot(kind) {
  let url, opts;
  if (kind === 'hit' || kind === 'ping') {
    url = apiBase() + (kind === 'hit' ? '/api/hit' : '/api/ping') + '?site=' + encodeURIComponent(TELEMETRY_SITE);
    opts = {
      method: 'POST',
      credentials: 'omit',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ vid: visitorId() })
    };
  } else {
    url = apiBase() + '/api/stats?site=' + encodeURIComponent(TELEMETRY_SITE);
    opts = { method: 'GET', credentials: 'omit', cache: 'no-store' };
  }
  return fetchWithTimeout(url, opts, TIMEOUT)
    .then(res => {
      if (!res || !res.ok) return null;
      return res.json().catch(() => null);
    })
    .then(j => {
      /* 回包必须自证：r.ok、j.ok === true、j.site === 本站；否则宁可按失败显示「—」 */
      if (!j || j.ok !== true) return null;
      if (j.site !== TELEMETRY_SITE) return null;
      return normalize(j);
    })
    .catch(() => null);
}

function readCache() {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const box = JSON.parse(raw);
    if (!box || typeof box.t !== 'number' || !box.snap) return null;
    if (Date.now() - box.t > TTL) return null;
    return normalize(box.snap);
  } catch (_) { return null; }
}

function writeCache(snap) {
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify({ t: Date.now(), snap }));
  } catch (_) {}
}

function readStarCache() {
  try {
    const raw = sessionStorage.getItem(STAR_KEY);
    if (!raw) return null;
    const box = JSON.parse(raw);
    if (!box || typeof box.t !== 'number' || Date.now() - box.t > STAR_TTL) return null;
    return typeof box.n === 'number' ? box.n : null;
  } catch (_) { return null; }
}

async function loadSnapshot(force) {
  if (!force) {
    const hit = readCache();
    if (hit) return hit;
  }
  let first = Promise.resolve(null);
  if (canCount()) {
    /* 第四道闸：同标签页会话只 hit 一次（刷新走缓存或纯读） */
    let hitOnce = false;
    try {
      if (!sessionStorage.getItem(HIT_KEY)) {
        sessionStorage.setItem(HIT_KEY, '1');
        hitOnce = true;
      }
    } catch (_) {}
    first = hitOnce ? requestSnapshot('hit') : Promise.resolve(null);
  }
  const snap = (await first) || (await requestSnapshot('stats')); /* POST 失败退化一次纯 GET */
  if (snap) writeCache(snap);
  return snap;
}

/* 在线人数：WS 会话口径（本地 / 容器 / 反代源站的 /stats 只读端点） */
async function loadOnline() {
  try {
    const res = await fetchWithTimeout(statsUrl(), { cache: 'no-store', credentials: 'omit' }, TIMEOUT);
    if (!res || !res.ok) return null;
    const j = await res.json().catch(() => null);
    if (!j || j.ok !== true) return null;
    const n = toNum(j.online);
    return n === null ? null : n;
  } catch (_) { return null; }
}

async function loadStars() {
  const cached = readStarCache();
  if (cached !== null) return cached;
  try {
    const res = await fetchWithTimeout(repoApi(), {
      credentials: 'omit',
      cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json' }
    }, TIMEOUT);
    if (!res || !res.ok) return null;
    const j = await res.json().catch(() => null);
    const n = toNum(j && j.stargazers_count);
    if (n === null) return null;
    try { sessionStorage.setItem(STAR_KEY, JSON.stringify({ t: Date.now(), n })); } catch (_) {}
    return n;
  } catch (_) { return null; }
}

let lines = [];        /* 大厅顶栏与战斗 HUD 共用一套数字，避免两处各拉一次 */
let stars = null;
let state = { status: 'loading', pv: null, uv: null, todayUv: null, online: null };
let pending = null;
let pingTimer = null;
let retriedSnap = false; /* 开机长阻塞把首取数超时掐掉时，放行后只补读一次，不无限重试 */

function fmt(n) {
  if (n === null || n === undefined || !isFinite(n)) return '—';
  try { return Number(n).toLocaleString('en-US'); } catch (_) { return String(n); }
}

function stopHeartbeat() {
  if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
}

/* 在线心跳：只续共享 Worker 的在线键，不碰 PV / UV；快照带回 heartbeat（秒）才启用 */
function startHeartbeat(seconds) {
  stopHeartbeat();
  const sec = Number(seconds);
  if (!Number.isFinite(sec) || sec < 15) return;
  pingTimer = setInterval(async () => {
    if (state.status !== 'ready') { stopHeartbeat(); return; }
    if (!canCount()) return;
    const snap = await requestSnapshot('ping');
    if (snap) {
      state = { ...state, pv: snap.pv, uv: snap.uv, todayUv: snap.todayUv };
      renderSiteStats();
    }
  }, sec * 1000);
}

/* 求 Star 入口（大厅顶栏金色按钮、关于弹窗引导块）共用同一份实时星数：
   数字来自同一次 GitHub 公开 API 请求，拿不到就显示「—」，绝不写死 */
export function renderStarBadges() {
  try {
    const nodes = document.querySelectorAll('[data-star-count]');
    if (!nodes.length) return;
    const text = fmt(stars);
    for (const node of nodes) {
      if (node.textContent !== text) node.textContent = text;
    }
  } catch (_) {}
}

export function renderSiteStats() {
  renderStarBadges();
  if (!lines.length) return;
  const st = state.status || 'loading';
  const text = st === 'loading' ? '' : tr('statsLine', {
    pv: fmt(state.pv),
    uv: fmt(state.uv),
    today: fmt(state.todayUv),
    online: fmt(state.online),
    stars: fmt(stars)
  });
  for (const node of lines) {
    node.dataset.state = st;
    if (st === 'loading') { node.hidden = true; node.textContent = ''; continue; }
    node.hidden = false;
    node.textContent = text;
    node.title = tr('statsTitle');
  }
}

export function loadSiteStats(force = false) {
  if (!lines.length) return Promise.resolve(null);
  if (!force && state.status === 'ready') return Promise.resolve(state);
  if (pending) return pending;

  pending = (async () => {
    const [snap, online, starN] = await Promise.all([loadSnapshot(force), loadOnline(), loadStars()]);
    if (starN !== null) stars = starN;
    const ready = !!(snap || online !== null);
    state = {
      status: ready ? 'ready' : 'offline',
      pv: snap ? snap.pv : null,
      uv: snap ? snap.uv : null,
      todayUv: snap ? snap.todayUv : null,
      online: online === null ? null : online
    };
    if (ready) startHeartbeat(snap ? snap.heartbeat : null);
    else stopHeartbeat();
    renderSiteStats();
    /* 开机时 buildMaterials / buildWorld 会长时间独占主线程：远程回包其实早就到了，
       但 12s 超时定时器在放行瞬间可能先于响应回调触发，把一次成功的取数中止成「—」。
       放行后补一次纯读即可恢复（只补一次；真离线时仍然照实显示「—」） */
    if (!snap && !retriedSnap) {
      retriedSnap = true;
      setTimeout(async () => {
        const again = await loadSnapshot(true);
        if (!again) return;
        state = {
          status: 'ready',
          pv: again.pv,
          uv: again.uv,
          todayUv: again.todayUv,
          online: state.online
        };
        startHeartbeat(again.heartbeat);
        renderSiteStats();
      }, 1200);
    }
    return state;
  })().finally(() => { pending = null; });

  return pending;
}

export function mountSiteStats() {
  /* 大厅顶栏与战斗 HUD 各一条，用 data-stat-line 标记，缺哪条都不影响另一条 */
  lines = Array.from(document.querySelectorAll('[data-stat-line]'));
  if (!lines.length) return;
  renderSiteStats();
  loadSiteStats(false);
}

/* 调试 / 验收把手（官网侧同样暴露 window.MapleStats，保持一致）：
   「端点拿不到就显示 —」「恢复后重新出数」这两条只能靠外部触发，没有把手就测不到真实路径 */
try {
  window.MapleGameStats = {
    load: loadSiteStats,
    get: () => state,
    render: renderSiteStats,
    url: statsUrl,
    api: apiBase,
    site: TELEMETRY_SITE,
    stars: () => stars
  };
} catch (_) {}
