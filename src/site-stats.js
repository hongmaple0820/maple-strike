/* ------------------------------------------------------------------
   游戏内 HUD 的站内统计（零依赖）
   - 数据来自同源 GET /stats（线上 Cloudflare Worker + KV；本地为 Node 进程内计数）
   - 只读到真实值才显示；端点 404 / 被拦 / file:// 预览时整行收起，不编数
   - 页面加载计一次 PV，所以用 sessionStorage 缓存，避免刷新把数字顶高
   - 时序提醒：main.js 在开机第一步就调 mountSiteStats()，让请求尽早发出；
     但开机期间 buildMaterials / buildWorld 是长同步任务，fetch 的回调只能等主线程
     放行后才执行。所以数字是「引擎构建完那一刻」出现，而不是首帧就有——
     这不是丢数据，是主线程被占住的必然结果，别改成 await 网络（离线会卡死开机）
------------------------------------------------------------------ */

import { t as tr } from './ui/zh.js';

const STATS_URL = '/stats';
const CACHE_KEY = 'maplestrike.game.stats';
const TTL = 60 * 1000;

/* 端点允许运行时改写，与官网 docs/stats-hud.js 同一套约定：
   验收脚本要模拟「端点不可用」时直接改这个全局，不必重载整页（重载要再等一次开机）。
   不写就走同源 /stats */
function statsUrl() {
  try {
    if (window.MAPLESTRIKE_STATS_URL) return window.MAPLESTRIKE_STATS_URL;
  } catch (_) {}
  return STATS_URL;
}

let lines = [];        /* 大厅顶栏与战斗 HUD 共用一套数字，避免两处各拉一次 */
let state = null;      /* { pv, today, online } | null */
let pending = null;

function fmt(n) {
  if (n === null || n === undefined || !isFinite(n)) return '—';
  try { return Number(n).toLocaleString('en-US'); } catch (_) { return String(n); }
}

function readCache() {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const box = JSON.parse(raw);
    if (!box || typeof box.t !== 'number') return null;
    if (Date.now() - box.t > TTL) return null;
    return { pv: box.pv, today: box.today, online: box.online };
  } catch (_) { return null; }
}

function writeCache(v) {
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify({ t: Date.now(), ...v }));
  } catch (_) {}
}

export function renderSiteStats() {
  if (!lines.length) return;
  const has = !!state && (state.pv !== null || state.today !== null || state.online !== null);
  const text = has
    ? tr('statsLine', { pv: fmt(state.pv), today: fmt(state.today), online: fmt(state.online) })
    : '';
  for (const node of lines) {
    if (!has) { node.hidden = true; node.textContent = ''; continue; }
    node.hidden = false;
    node.textContent = text;
    node.title = tr('statsTitle');
  }
}

export function loadSiteStats(force = false) {
  if (!lines.length) return Promise.resolve(null);
  if (!force && state) return Promise.resolve(state);
  const hit = force ? null : readCache();
  if (hit) { state = hit; renderSiteStats(); return Promise.resolve(state); }
  if (pending) return pending;

  pending = fetch(statsUrl(), { cache: 'no-store' })
    .then(res => {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    })
    .then(data => {
      const ok = !!(data && data.ok !== false);
      state = ok
        ? {
            pv: data.pv === null || data.pv === undefined ? null : Number(data.pv),
            today: data.today === null || data.today === undefined ? null : Number(data.today),
            online: data.online === null || data.online === undefined ? null : Number(data.online)
          }
        : null;
      if (state) writeCache(state);
      renderSiteStats();
      return state;
    })
    .catch(() => {
      /* 拿不到就不显示：HUD 里挂一个「—」比不挂更容易让人以为在算 */
      state = null;
      renderSiteStats();
      return null;
    })
    .finally(() => { pending = null; });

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
   「端点拿不到就整行收起」这条只能靠外部触发，没有把手就测不到真实路径 */
try {
  window.MapleGameStats = {
    load: loadSiteStats,
    get: () => state,
    render: renderSiteStats,
    url: statsUrl
  };
} catch (_) {}
