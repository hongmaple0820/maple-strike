/* ------------------------------------------------------------------
   访问统计验收：游戏内两处统计行 + 双数据源契约（CDP，零第三方依赖）
   数据源分工：累计 PV / UV ← Vercount 桩（site_pv=5432 / site_uv=432），
               今日 / 在线 ← 共享计数 Worker 桩（todayUv=9，online=1 但不采用）与 /stats（WS 口径 0）
   覆盖：
     · 游戏内两处（大厅顶栏 / 战斗 HUD）：引擎就绪后渲染出 PV · UV · 今日 · 在线 · ★，
       文案一字不差（同一次取数），大厅那条真的在视口内（不是有文本 ≠ 看得见）
     · 五格来源分明：PV / UV 显示 Vercount 桩的 5,432 / 432（不是 Worker 桩的 4,321 / 321）；
       今日显示 Worker 桩的 9；在线保留 WS 会话口径（本机 /stats 的 0，不是 Worker 桩的 1）
     · 本地预览只读不写 + 无头不计数：Worker 桩收到过 GET，但 POST /api/hit、/api/ping 必须是 0 次；
       Vercount 桩收到过带当前页 url 的 GET，POST（计数）也必须是 0 次
     · 请求一律带 ?site=maple-strike-game（分账）；/stats 在线端点只读（GET 不自增、不回 PV）
     · 切英文两处标签都跟随，切回中文同样跟随
     · 双源互相独立降级：Vercount 挂了只 PV / UV 显示「—」；Worker 挂了只今日显示「—」；
       Vercount + Worker + /stats 全挂才 data-state=offline、全列「—」（照实显示、不编数字）；
       端点恢复后重新出数
   注意：开机期间 buildMaterials / buildWorld 是长同步任务，fetch 回调要等主线程放行，
   数字必然晚于引擎就绪出现；因此先等「部署」按钮可用，再断言大厅那行（软渲染下要 90 秒）。
   用法：node scripts/verify-stats-hud.mjs [--shots]
------------------------------------------------------------------ */

import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const CACHE = path.resolve(process.cwd(), '..', '.verify-cache');
const SHOTS = path.join(CACHE, 'stats-shots');
const WANT_SHOTS = process.argv.includes('--shots');
fs.mkdirSync(SHOTS, { recursive: true });

const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const check = (name, ok, detail) => {
  if (ok) { pass++; console.log('PASS  ' + name + (detail ? ' — ' + detail : '')); }
  else { fail++; console.log('FAIL  ' + name + (detail ? ' — ' + detail : '')); }
};

/* 端口交给系统挑一个空闲的再释放：Windows 有 Hyper-V 保留段，写死容易 EACCES */
async function freePort() {
  const s = net.createServer();
  await new Promise((res, rej) => { s.once('error', rej); s.listen(0, '127.0.0.1', res); });
  const p = s.address().port;
  await new Promise(r => s.close(r));
  return p;
}

/* ---------- 双数据源桩（只验证前端渲染契约，数字固定、不碰真实计数） ----------
   Worker 桩给 pv/uv/today；Vercount 桩给一组不同的 pv/uv，用来证明 HUD 的累计 PV/UV 真的取自 Vercount、
   今日/在线真的取自 Worker（而不是两边各取一份混着显示） */
const FIXTURE = {
  ok: true, site: 'maple-strike-game', pv: 4321, uv: 321, todayPv: 35, todayUv: 9,
  online: 1, onlineCapped: false, heartbeat: 60, day: '2026-12-23', ts: Date.now()
};
const VC_FIXTURE = {
  status: 'success', message: 'Data retrieved successfully',
  data: { site_pv: 5432, site_uv: 432, page_pv: 77 }
};
const stubLog = [];
const vcLog = [];
/* 桩和游戏页面不同端口，属于跨域请求：必须像真实端点一样回 CORS 头，否则 fetch 会被浏览器拦掉 */
const STUB_CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Vary': 'Origin'
};
const readReqBody = req => new Promise(resolve => {
  let raw = '';
  req.on('data', c => { raw += c; });
  req.on('end', () => resolve(raw));
  req.on('error', () => resolve(''));
});
const stubSrv = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (req.method === 'OPTIONS') {
    res.writeHead(204, STUB_CORS);
    res.end();
    return;
  }
  /* Vercount 桩：POST 计数、GET 纯读，与真实端点一样都回 { status, data:{ site_pv, site_uv, page_pv } } */
  if (u.pathname === '/vercount') {
    let parsed = {};
    if (req.method === 'POST') {
      const raw = await readReqBody(req);
      try { parsed = JSON.parse(raw || '{}'); } catch (_) { parsed = {}; }
    }
    vcLog.push({
      method: req.method,
      url: req.method === 'POST' ? (parsed.url || '') : (u.searchParams.get('url') || ''),
      isNewUv: req.method === 'POST' ? parsed.isNewUv : null
    });
    res.writeHead(200, { ...STUB_CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(VC_FIXTURE));
    return;
  }
  const isApi = u.pathname === '/api/stats' || u.pathname === '/api/hit' || u.pathname === '/api/ping';
  stubLog.push({ method: req.method, path: u.pathname, site: u.searchParams.get('site') || '' });
  if (isApi) {
    if (u.searchParams.get('site') !== 'maple-strike-game') {
      res.writeHead(400, { ...STUB_CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ ok: false, error: 'unknown_site' }));
      return;
    }
    res.writeHead(200, { ...STUB_CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(FIXTURE));
    return;
  }
  if (u.pathname === '/repo') {
    res.writeHead(200, { ...STUB_CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ stargazers_count: 88 }));
    return;
  }
  res.writeHead(404, { ...STUB_CORS, 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({ ok: false, error: 'not_found' }));
});
const stubPort = await freePort();
await new Promise(r => stubSrv.listen(stubPort, '127.0.0.1', r));
const STUB = 'http://127.0.0.1:' + stubPort;

const PORT = await freePort();
const BASE = 'http://127.0.0.1:' + PORT;
const srv = spawn(process.execPath, ['server/standalone.mjs'], {
  cwd: process.cwd(), env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore'
});

let ready = false;
for (let i = 0; i < 80; i++) {
  try { if ((await fetch(BASE + '/health')).ok) { ready = true; break; } } catch (_) {}
  await sleep(200);
}
if (!ready) { console.error('本地服务未启动'); srv.kill(); stubSrv.close(); process.exit(1); }

async function makeBrowser(tag) {
  let edge = null, tab = null, cdpPort = 0;
  for (let attempt = 0; attempt < 3 && !tab; attempt++) {
    cdpPort = 9800 + Math.floor(Math.random() * 300);
    const dir = CACHE + '/cdp-stats-' + tag + '-' + Date.now() + '-' + attempt;
    edge = spawn(EDGE, [
      '--headless=new', '--no-first-run', '--no-default-browser-check',
      '--remote-debugging-port=' + cdpPort, '--remote-allow-origins=*',
      '--user-data-dir=' + dir,
      '--disable-gpu-sandbox', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--hide-scrollbars',
      '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
      '--disable-background-timer-throttling',
      '--window-size=1280,800', '--disable-features=Translate', 'about:blank'
    ], { stdio: 'ignore', detached: false });

    for (let i = 0; i < 60 && !tab; i++) {
      try {
        const r = await fetch('http://127.0.0.1:' + cdpPort + '/json/list');
        tab = (await r.json()).find(x => x.type === 'page');
        if (tab) break;
      } catch (_) {}
      await sleep(250);
    }
    if (!tab) { try { edge.kill(); } catch (_) {} }
  }
  if (!tab) throw new Error('CDP 未就绪（三次重试都失败）');

  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let seq = 0;
  const pending = new Map();
  const errors = [];
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id); pending.delete(m.id);
      m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result);
      return;
    }
    if (m.method === 'Runtime.exceptionThrown')
      errors.push('EXCEPTION: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error')
      errors.push('CONSOLE error: ' + m.params.args.map(a => a.value || a.description || '').join(' '));
  };
  /* 120s：软渲染下游戏渲染循环很吃主线程，导航指令偶尔要排很久才被处理 */
  const send = (method, params) => new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params: params || {} }));
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error('CDP timeout ' + method)); } }, 120000);
  });
  await send('Runtime.enable'); await send('Page.enable'); await send('Page.bringToFront');
  /* 把共享计数 Worker、Vercount 与 GitHub 仓库接口都指到本机桩（不然验收会打真实计数端点） */
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: 'window.MAPLESTRIKE_STATS_API = ' + JSON.stringify(STUB) + ';'
      + ' window.MAPLESTRIKE_VERCOUNT_API = ' + JSON.stringify(STUB + '/vercount') + ';'
      + ' window.MAPLESTRIKE_REPO_API = ' + JSON.stringify(STUB + '/repo') + ';'
  });

  const evaluate = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const shot = async name => {
    if (!WANT_SHOTS) return;
    const r = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(r.data, 'base64'));
  };
  return { edge, ws, send, evaluate, shot, errors, navigate: url => send('Page.navigate', { url }) };
}

async function waitFor(br, expr, pred, timeoutMs) {
  const end = Date.now() + (timeoutMs || 15000);
  let last = null;
  while (Date.now() < end) {
    try { last = await br.evaluate(expr); if (pred(last)) return { ok: true, value: last }; } catch (_) {}
    await sleep(200);
  }
  return { ok: false, value: last };
}

/* 统计行的状态：文案、是否隐藏、数字、状态机。
   大厅顶栏（落地页可见）与战斗 HUD（#hud 默认 opacity:0，只有开局才亮）各一条，
   同一个模板按 id 取，两处都要验——只验战斗那条等于漏掉用户第一眼看到的位置 */
const lineExpr = id => `(function(){
  var n = document.getElementById("${id}");
  if (!n) return null;
  var txt = (n.textContent || "").replace(/\\s+/g, " ").trim();
  var nums = txt.match(/[0-9][0-9,]*/g) || [];
  var cs = getComputedStyle(n);
  return { hidden: n.hidden, text: txt, nums: nums, title: n.title || "",
    state: n.getAttribute("data-state") || "",
    sep: cs.borderLeftWidth, pad: cs.paddingLeft };
})()`;
const LINE = lineExpr('statLine');
const LOBBY = lineExpr('lobbyStatLine');
const BOTH = `(function(){
  var ids = ["lobbyStatLine", "statLine"], out = {};
  for (var i = 0; i < ids.length; i++) {
    var n = document.getElementById(ids[i]);
    if (!n) { out[ids[i]] = null; continue; }
    out[ids[i]] = {
      hidden: n.hidden,
      text: (n.textContent || "").trim(),
      state: n.getAttribute("data-state") || ""
    };
  }
  return out;
})()`;

/* ================= 1. 在线端点（WS 会话口径）纯读、不自增、不报 PV ================= */
const s1res = await fetch(BASE + '/stats').catch(() => null);
const s1 = s1res ? await s1res.json().catch(() => null) : null;
const s2 = await fetch(BASE + '/stats').then(r => r.json()).catch(() => null);
check('GET /stats 返回 200 且带真实在线数',
  !!s1res && s1res.ok === true && !!(s1 && typeof s1.online === 'number'),
  s1 ? JSON.stringify({ online: s1.online }) : '');
check('GET /stats 只读：连续两次 online 不变、且不再返回 pv/today（读写分离）',
  !!(s1 && s2 && s1.online === s2.online && s1.pv === undefined && s1.today === undefined && s2.pv === undefined),
  s1 && s2 ? 'online ' + s1.online + ' → ' + s2.online + ' / pv ' + String(s1.pv) : '');

let A;
try {
  A = await makeBrowser('stats');
  await A.navigate(BASE + '/');

  /* 一次等到底：「引擎就绪」与「大厅数字出现」放在同一次轮询里。
     开机期间 buildMaterials / buildWorld 是长同步任务，一次 evaluate 可能被堵几十秒，
     分两段串行等待就会被单次长阻塞整段拖死（负载高时必现） */
  const settled = await waitFor(A, `(function(){
    var b = document.getElementById("deploybtn");
    var n = document.getElementById("lobbyStatLine");
    return {
      d: b ? b.disabled : null,
      st: window.__section07 && window.__section07.state,
      lbHidden: n ? n.hidden : null,
      lbText: n ? (n.textContent || "").replace(/\\s+/g, " ").trim() : "",
      lbState: n ? (n.getAttribute("data-state") || "") : ""
    };
  })()`, x => x && (x.d === false || x.st === 'ready') && x.lbHidden === false, 300000);
  check('游戏本体初始化完成（大厅可用）', settled.ok,
    settled.ok ? 'state ' + settled.value.st + ' / deploy.disabled ' + settled.value.d : '超时');
  if (!settled.ok) {
    const diag = await A.evaluate(`(function(){
      var n = document.getElementById("lobbyStatLine");
      return {
        exists: !!n,
        html: n ? n.outerHTML.slice(0, 200) : null,
        api: window.MapleGameStats && window.MapleGameStats.api && window.MapleGameStats.api(),
        reqs: performance.getEntriesByType("resource")
          .filter(function (e) { return e.name.indexOf("stats") >= 0 || e.name.indexOf("__") >= 0; })
          .map(function (e) { return e.name.split("/").slice(-2).join("/") + ":" + Math.round(e.duration); })
      };
    })()`);
    console.log('DIAG', JSON.stringify(diag));
  }

  /* ================= 2. 大厅顶栏统计（落地页就是这一屏，不必进战斗） ================= */
  const lb = await waitFor(A, LOBBY, x => x && x.hidden === false && x.state === 'ready', 60000);
  check('大厅顶栏显示站内统计（落地不用进战斗就能看到）', lb.ok, lb.ok ? lb.value.text : '超时');
  check('大厅统计行五格齐全（PV / UV ← Vercount 的 5,432 / 432；今日 ← Worker 的 9；★ 88）',
    lb.ok && lb.value.nums.length >= 5
      && lb.value.nums[0] === '5,432' && lb.value.nums[1] === '432'
      && lb.value.nums[2] === '9' && lb.value.nums[4] === '88',
    lb.ok ? lb.value.nums.join(' / ') : '');
  /* 在线保留 WS 会话口径：桩里共享 Worker 的 online=1，页面必须显示本机 /stats 的 0 */
  check('在线人数保留 WS 会话口径（Worker 桩 online=1，页面显示本机 /stats 的 0）',
    lb.ok && lb.value.nums[3] === '0',
    lb.ok ? '在线 ' + lb.value.nums[3] : '');
  /* 样式也得在：桌面态必须有左侧分隔，否则和 Lv./Elo 糊成一句 */
  check('大厅统计行样式生效（左侧分隔线 + 缩进）',
    lb.ok && lb.value.sep !== '0px' && parseFloat(lb.value.pad) > 0,
    lb.ok ? 'border-left ' + lb.value.sep + ' / padding-left ' + lb.value.pad : '');
  /* 有文本 ≠ 看得见：大厅是滚动容器，窗口又矮，行被推到视口外就白写了 */
  const vis = await A.evaluate(`(function(){
    var n = document.getElementById("lobbyStatLine");
    if (!n) return null;
    var r = n.getBoundingClientRect();
    var cs = getComputedStyle(n);
    var sc = document.getElementById("bootscreen");
    return {
      top: Math.round(r.top), bottom: Math.round(r.bottom),
      left: Math.round(r.left), right: Math.round(r.right),
      w: Math.round(r.width), h: Math.round(r.height),
      vw: innerWidth, vh: innerHeight,
      display: cs.display, visibility: cs.visibility, opacity: cs.opacity,
      scrollTop: sc ? sc.scrollTop : null,
      scrollH: sc ? sc.scrollHeight : null
    };
  })()`);
  check('大厅统计行真的在视口内（有文本 ≠ 看得见）',
    !!vis && vis.w > 0 && vis.h > 0 && vis.top >= 0 && vis.bottom <= vis.vh
      && vis.display !== 'none' && vis.visibility !== 'hidden' && Number(vis.opacity) > 0.5,
    vis ? JSON.stringify(vis) : '取不到几何');
  await A.shot('02-lobby-stats');

  /* ================= 3. 战斗 HUD 渲染 ================= */
  let r = await waitFor(A, LINE, x => x && x.hidden === false && x.state === 'ready' && x.nums.length >= 5, 30000);
  check('游戏 HUD 显示站内统计（不是空壳）', r.ok, r.ok ? r.value.text : '超时');
  /* 两处是同一份 state 渲染出来的，文案必须一字不差；不一致说明拉了两遍数 */
  const lobbyText = lb.ok ? lb.value.text : (settled.ok ? settled.value.lbText : '');
  check('大厅与战斗 HUD 文案完全一致（同一次取数）',
    !!(lobbyText && r.ok && lobbyText === r.value.text),
    lobbyText && r.ok ? lobbyText : '缺数据');
  check('HUD 带说明性 title（悬停可读口径）', !!(r.value && r.value.title),
    r.value ? r.value.title.slice(0, 48) : '');
  await A.shot('01-game-hud');

  /* ================= 4. 请求契约：带 ?site=、本地只读不写、Vercount 同样只读不写 ================= */
  const hits = stubLog.filter(x => x.method === 'POST' && x.path === '/api/hit').length;
  const pings = stubLog.filter(x => x.method === 'POST' && x.path === '/api/ping').length;
  const gets = stubLog.filter(x => x.method === 'GET' && x.path === '/api/stats').length;
  const wrongSite = stubLog.filter(x => x.path.indexOf('/api/') === 0 && x.site !== 'maple-strike-game').length;
  check('共享 Worker 收到纯读 GET 且带 ?site=maple-strike-game', gets >= 1 && wrongSite === 0,
    'GET ' + gets + ' 次 · 错站 ' + wrongSite + ' 次');
  check('本地预览 + 无头下不计数：POST /api/hit 与 POST /api/ping 均为 0 次',
    hits === 0 && pings === 0, 'hit ' + hits + ' · ping ' + pings);
  const vcGets = vcLog.filter(x => x.method === 'GET').length;
  const vcPosts = vcLog.filter(x => x.method === 'POST').length;
  const vcBadUrl = vcLog.filter(x => !/^http:\/\/127\.0\.0\.1:\d+\//.test(x.url || '')).length;
  check('Vercount 收到带当前页 url 的纯读 GET，本地预览 + 无头下 POST（计数）为 0 次',
    vcGets >= 1 && vcPosts === 0 && vcBadUrl === 0,
    'GET ' + vcGets + ' 次 · POST ' + vcPosts + ' 次 · 非法 url ' + vcBadUrl + ' 次');
  const meta = await A.evaluate('(function(){ var g = window.MapleGameStats;'
    + ' return g ? { site: g.site, api: g.api(), url: g.url(), vc: g.vercountApi() } : null; })()');
  check('前端 site id 与端点指向正确（Worker / 在线 / Vercount）',
    !!meta && meta.site === 'maple-strike-game' && meta.url === '/stats'
      && meta.api === STUB && meta.vc === STUB + '/vercount',
    meta ? JSON.stringify(meta) : '取不到把柄');

  /* ================= 4.5 求 Star 入口（大厅顶栏金色按钮 + 关于弹窗引导块） ================= */
  const starUi = await A.evaluate(`(function(){
    var a = document.getElementById("openStar");
    var c = a ? a.querySelector("[data-star-count]") : null;
    return a ? { href: a.href || "", text: (a.textContent || "").replace(/\\s+/g, " ").trim(),
      count: c ? (c.textContent || "").trim() : null, visible: a.offsetParent !== null } : null;
  })()`);
  check('大厅顶栏求 Star 按钮可见且带实时星数（88）', !!starUi && starUi.visible === true
    && /github\.com\/[^/]+\/maple-strike/.test(starUi.href) && starUi.count === '88',
    starUi ? (starUi.text + ' → ' + starUi.href) : '找不到 #openStar');
  await A.evaluate('document.getElementById("openAbout").click()');
  const aboutStar = await waitFor(A, `(function(){
    var m = document.getElementById("aboutModal");
    var b = document.getElementById("aboutStarBtn");
    var t = document.getElementById("aboutStarTitle");
    var c = b ? b.querySelector("[data-star-count]") : null;
    var ml = document.querySelector("#aboutModal [data-star-mile]");
    return m ? { open: m.classList.contains("on"), href: b ? (b.href || "") : "",
      title: t ? (t.textContent || "").trim() : "", count: c ? (c.textContent || "").trim() : null,
      mile: ml ? (ml.textContent || "").trim() : "", mileHidden: ml ? !!ml.hidden : null } : null;
  })()`, x => x && x.open === true && x.count === '88', 8000);
  check('关于弹窗求 Star 引导块：标题词条 + 实时星数 + 仓库链接',
    aboutStar.ok && /github\.com\/[^/]+\/maple-strike/.test(aboutStar.value.href) && (aboutStar.value.title || '').length > 4,
    aboutStar.ok ? (aboutStar.value.title + ' · ' + aboutStar.value.count) : JSON.stringify(aboutStar.value));
  check('关于弹窗 Star 里程碑行：由实时星数动态推算（88 → 下一里程碑 100★ 还差 12 人）',
    aboutStar.ok && aboutStar.value.mileHidden === false &&
    aboutStar.value.mile === '已有 88 人 Star · 下一里程碑 100★ 还差 12 人',
    aboutStar.ok ? aboutStar.value.mile : JSON.stringify(aboutStar.value));
  await A.evaluate(`(function(){ var b = document.querySelector('#aboutModal [data-close="aboutModal"]'); if (b) b.click(); })()`);

  /* ================= 5. 语言切换（游戏默认中文，点一次切英文，再点回中文） ================= */
  const clickLang = () => A.evaluate(`(function(){
    var btn = document.getElementById("toggleLang");
    if (!btn) return false;
    btn.click();
    return true;
  })()`);
  const hasBtn = await clickLang();
  r = await waitFor(A, LINE, x => x && x.hidden === false && /VISITS|TODAY|ONLINE/i.test(x.text || ''), 8000);
  check('切英文后 HUD 标签跟随（VISITS / UNIQUE / TODAY / ONLINE）',
    hasBtn === true && r.ok && /UNIQUE/.test(r.value.text),
    r.ok ? r.value.text : (hasBtn ? '仍是中文' : '没有语言按钮'));
  /* 大厅那条也走一次，别只给战斗 HUD 加了监听 */
  const lbEn = await waitFor(A, LOBBY, x => x && x.hidden === false && /VISITS|TODAY|ONLINE/i.test(x.text || ''), 8000);
  check('切英文后大厅顶栏同样跟随', lbEn.ok, lbEn.ok ? lbEn.value.text : '仍是中文');
  await clickLang();
  r = await waitFor(A, LINE, x => x && x.hidden === false && /访问|今日|在线/.test(x.text || ''), 8000);
  check('切回中文后 HUD 标签同样跟随', r.ok, r.ok ? r.value.text : '仍是英文');

  /* ================= 6. 降级：两源互相独立，拿不到的显示「—」，绝不编数字 ================= */
  /* 用运行时改写端点来复现，而不是重载整页——重载要再等一遍开机（软渲染下 1 分钟起），
     判定还会误把「首屏还没加载完」当成「拿不到就收起了」 */
  const bothText = (box, re, state) => !!box && ['lobbyStatLine', 'statLine'].every(k => {
    const x = box[k];
    return x && x.hidden === false && (!state || x.state === state) && re.test(x.text);
  });

  /* 6.1 只挂 Vercount：累计 PV / UV 显示「—」，今日 / 在线（WS）/ Star 仍真实 */
  const degVc = await A.evaluate(`(async function(){
    window.MAPLESTRIKE_VERCOUNT_API = "/__vercount_missing__";
    await window.MapleGameStats.load(true);
    return ${BOTH};
  })()`);
  check('Vercount 不可用：累计 PV / UV 显示「—」，今日 9 / 在线 0 / ★ 88 仍真实',
    bothText(degVc, /访问 — · 访客 — · 今日 9 · 在线 0 · ★ 88/, 'ready'), JSON.stringify(degVc));

  /* 6.2 只挂 Worker 快照（Vercount 恢复）：今日显示「—」，累计 PV / UV 与在线（WS）/ Star 仍真实 */
  const degWorker = await A.evaluate(`(async function(){
    window.MAPLESTRIKE_VERCOUNT_API = ${JSON.stringify(STUB + '/vercount')};
    window.MAPLESTRIKE_STATS_API = "/__stats_missing__";
    await window.MapleGameStats.load(true);
    return ${BOTH};
  })()`);
  check('Worker 不可用：今日显示「—」，累计 PV / UV（5,432 / 432）与在线（WS）0 / ★ 88 仍真实',
    bothText(degWorker, /访问 5,432 · 访客 432 · 今日 — · 在线 0 · ★ 88/, 'ready'), JSON.stringify(degWorker));

  /* 6.3 两个统计源与在线端点都挂：data-state=offline、全列「—」照实显示（不编数字） */
  const offSnap = await A.evaluate(`(async function(){
    window.MAPLESTRIKE_VERCOUNT_API = "/__vercount_missing__";
    window.MAPLESTRIKE_STATS_API = "/__stats_missing__";
    window.MAPLESTRIKE_STATS_URL = "/__online_missing__";
    await window.MapleGameStats.load(true);
    return ${BOTH};
  })()`);
  check('两个统计源与在线端点都不可用：data-state=offline、全列「—」照实显示（不编数字）',
    bothText(offSnap, /访问 — · 访客 — · 今日 — · 在线 — · ★ 88/, 'offline'), JSON.stringify(offSnap));

  /* 端点回来还得能自己恢复：只测「降级」不测「恢复」，很容易漏掉状态没重置。
     恢复时把地址指回本机桩而不是删掉全局——删掉就回落到线上真实计数端点/域名了 */
  const back = await A.evaluate(`(async function(){
    window.MAPLESTRIKE_VERCOUNT_API = ${JSON.stringify(STUB + '/vercount')};
    window.MAPLESTRIKE_STATS_API = ${JSON.stringify(STUB)};
    delete window.MAPLESTRIKE_STATS_URL;
    await window.MapleGameStats.load(true);
    return ${BOTH};
  })()`);
  check('端点恢复后两处重新出数（状态没有卡死）',
    bothText(back, /访问 5,432 · 访客 432 · 今日 9 · 在线 0 · ★ 88/, 'ready'), JSON.stringify(back));

  check('全流程零控制台错误', A.errors.length === 0, A.errors.slice(0, 2).join(' | ') || '0');
} catch (err) {
  check('脚本执行无异常', false, (err && err.stack) || String(err));
} finally {
  try { A && A.ws.close(); } catch (_) {}
  try { A && A.edge.kill(); } catch (_) {}
  try { srv.kill(); } catch (_) {}
  try { stubSrv.close(); } catch (_) {}
}

console.log('\n===== 访问统计验收 ' + pass + '/' + (pass + fail) + ' 通过，' + fail + ' 失败 =====');
if (WANT_SHOTS) console.log('截图：' + SHOTS);
process.exit(fail ? 1 : 0);
