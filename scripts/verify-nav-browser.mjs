/* ------------------------------------------------------------------
   顶部导航验收（CDP，零第三方依赖）：分组下拉 + 窄屏抽屉。
   覆盖：
     · 桌面（≥1081px）：4 个二级分组，点开/互斥/Esc 关闭，不横向溢出
     · 中屏（≤1080px）：一级菜单不再整块消失，改由汉堡按钮开出抽屉
     · 手机（≤470px）：页头只剩必要控件，抽屉里链接一个不少
     · 抽屉贴住页头下沿（页头高度用 CSS 变量同步）、遮罩点击可关
     · 跨断点自动复位、语言切换后分组标签跟随
   用法：node scripts/verify-nav-browser.mjs [--shots]
------------------------------------------------------------------ */

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const DOCS = path.resolve(process.cwd(), 'docs');
const CACHE = path.resolve(process.cwd(), '..', '.verify-cache');
const SHOTS = path.join(CACHE, 'nav-shots');
const WANT_SHOTS = process.argv.includes('--shots');
fs.mkdirSync(SHOTS, { recursive: true });

const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const check = (name, ok, detail) => {
  if (ok) { pass++; console.log('PASS  ' + name + (detail ? ' — ' + detail : '')); }
  else { fail++; console.log('FAIL  ' + name + (detail ? ' — ' + detail : '')); }
};

/* ---------- 静态站点（官网是纯静态，不能借游戏服务） ---------- */
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.md': 'text/markdown; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.ico': 'image/x-icon'
};
const srv = http.createServer((req, res) => {
  let rel = decodeURIComponent((req.url || '/').split('?')[0]);
  /* 共享计数 Worker 桩：只用于验证「拿到数字后怎么渲染」，数字固定、不写任何真实计数。
     stats-hud.js 在验收时通过全局 MAPLESTRIKE_STATS_API 把请求指到本机桩（见 makeBrowser），
     本地预览本身也只读不写 */
  if (rel === '/api/stats' || rel === '/api/hit' || rel === '/api/ping') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({
      ok: true, site: 'maple-strike', pv: 12345, uv: 6789, todayPv: 234, todayUv: 89,
      online: 3, onlineCapped: false, heartbeat: 60, day: '2026-12-23', ts: Date.now()
    }));
    return;
  }
  if (rel === '/gh-repo.json') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ stargazers_count: 42 }));
    return;
  }
  if (rel === '/' || rel === '') rel = '/index.html';
  const file = path.join(DOCS, path.normalize(rel).replace(/^(\.\.[/\\])+/, ''));
  if (!file.startsWith(DOCS)) { res.writeHead(403).end('forbidden'); return; }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }).end('not found'); return; }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      // 验收必须看当前磁盘上的文件，不能被上一轮的浏览器缓存糊弄
      'Cache-Control': 'no-store'
    });
    res.end(buf);
  });
});

/* 端口交给系统分配：Windows 有一批被 Hyper-V 保留的端口段 */
async function listenOnFreePort(server) {
  for (let i = 0; i < 12; i++) {
    try {
      await new Promise((res, rej) => { server.once('error', rej); server.listen(0, '127.0.0.1', res); });
      return server.address().port;
    } catch (_) { await sleep(60); }
  }
  throw new Error('拿不到可用端口');
}
const PORT = await listenOnFreePort(srv);
const BASE = 'http://127.0.0.1:' + PORT;

/* 起一台无头 Edge：配置目录每次独立（残留实例会锁住同一目录导致 CDP 起不来），
   启动失败就换端口重试 */
async function makeBrowser(tag) {
  let edge = null, tab = null, cdpPort = 0;
  for (let attempt = 0; attempt < 3 && !tab; attempt++) {
    cdpPort = 9600 + Math.floor(Math.random() * 300);
    const dir = CACHE + '/cdp-nav-' + tag + '-' + Date.now() + '-' + attempt;
    edge = spawn(EDGE, [
    '--headless=new', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + cdpPort, '--remote-allow-origins=*',
    '--user-data-dir=' + dir,
    '--disable-gpu-sandbox', '--use-gl=angle', '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader', '--hide-scrollbars',
    '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--disable-background-timer-throttling',
    '--window-size=1280,900', '--disable-features=Translate', 'about:blank'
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
  const send = (method, params) => new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params: params || {} }));
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error('CDP timeout ' + method)); } }, 60000);
  });
  await send('Runtime.enable'); await send('Page.enable'); await send('Page.bringToFront');
  /* 把统计端点 / GitHub 仓库接口指到本机桩，别在验收里打真实计数 Worker 与 GitHub 公开 API */
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: 'window.MAPLESTRIKE_STATS_API = location.origin;'
      + ' window.MAPLESTRIKE_REPO_API = location.origin + "/gh-repo.json";'
  });

  const evaluate = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const viewport = async (width, height) => {
    await send('Emulation.setDeviceMetricsOverride', {
      width: width, height: height || 900, deviceScaleFactor: 1, mobile: width < 600
    });
    /* CDP 的视口覆盖只重排布局、不派发 resize 事件，而真实窗口缩放会派发。
       这里补一次，让「窄屏把 HUD 搬进抽屉」这类监听器走和真人一样的分支。 */
    try { await evaluate('window.dispatchEvent(new Event("resize"))'); } catch (_) {}
  };
  const shot = async name => {
    if (!WANT_SHOTS) return;
    const r = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(r.data, 'base64'));
  };
  return { edge, ws, send, evaluate, viewport, shot, errors, navigate: url => send('Page.navigate', { url }) };
}

async function waitFor(br, expr, pred, timeoutMs) {
  const end = Date.now() + (timeoutMs || 15000);
  let last = null;
  while (Date.now() < end) {
    try { last = await br.evaluate(expr); if (pred(last)) return { ok: true, value: last }; } catch (_) {}
    await sleep(180);
  }
  return { ok: false, value: last };
}

/* 页头快照：溢出、菜单可见性、抽屉状态 */
const SNAP = '(function(){'
  + ' var nav=document.getElementById("siteNav"), tg=document.getElementById("navToggle"),'
  + ' sc=document.getElementById("navScrim"), hd=document.querySelector(".site-header");'
  + ' var isHidden=function(n){ return !n || n.offsetParent===null; };'
  + ' var openMenus=document.querySelectorAll(".nav-group.is-open").length;'
  + ' var dash=getComputedStyle(nav).position==="fixed";'
  + ' var links=nav.querySelectorAll("a").length;'
  + ' var visLinks=0;'
  + ' nav.querySelectorAll("a").forEach(function(a){ if(a.offsetParent!==null) visLinks++; });'
  + ' return {'
  + ' overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,'
  + ' navHidden: isHidden(nav), navFixed: dash,'
  + ' drawer: nav.classList.contains("is-open"),'
  + ' toggleHidden: isHidden(tg),'
  + ' toggleExpanded: tg ? tg.getAttribute("aria-expanded") : "",'
  + ' scrimHidden: !sc || sc.hidden,'
  + ' groups: nav.querySelectorAll(".nav-group").length,'
  + ' openMenus: openMenus,'
  + ' links: links, visLinks: visLinks,'
  + ' navTop: Math.round(nav.getBoundingClientRect().top),'
  + ' headerBottom: hd ? Math.round(hd.getBoundingClientRect().bottom) : 0,'
  + ' navVar: getComputedStyle(document.documentElement).getPropertyValue("--nav-top").trim(),'
  + ' firstLabel: (nav.querySelector(".nav-btn span") || {}).textContent || "",'
  + ' focus: (document.activeElement && (document.activeElement.id || document.activeElement.tagName)) || ""'
  + ' }; })()';

const noOverflow = x => x && x.overflow <= 1;

/* 页头统计 HUD 快照：是否可见、四格 + Star、状态机与在线灯、当前被搬到了哪里 */
const HUD = `(function(){
  var h = document.getElementById("siteHud");
  if (!h) return null;
  var g = function (k) {
    var n = h.querySelector('[data-hs="' + k + '"]');
    return n ? n.textContent : "";
  };
  return {
    hidden: h.hidden, pv: g("pv"), uv: g("uv"), today: g("today"), online: g("online"), stars: g("stars"),
    state: h.getAttribute("data-state"), onlineAttr: h.getAttribute("data-online"),
    inDrawer: !!(h.closest && h.closest("#siteNav")),
    isDrawer: h.classList.contains("is-drawer"),
    visible: h.offsetParent !== null,
    labels: [].map.call(h.querySelectorAll("i"), function (n) { return n.textContent; })
  };
})()`;

let A;
try {
  A = await makeBrowser('nav');

  /* ================= 1. 桌面 1280：4 个分组 + 下拉 ================= */
  await A.viewport(1280, 900);
  await A.navigate(BASE + '/index.html');
  let r = await waitFor(A, SNAP, x => x && x.groups > 0 && x.navHidden === false, 20000);
  check('桌面端一级导航可见', r.ok && r.value.navHidden === false);
  check('一级菜单收成 4 个分组', r.ok && r.value.groups === 4, r.ok ? r.value.groups + ' 组' : '超时');
  check('汉堡按钮在桌面端隐藏', r.ok && r.value.toggleHidden === true);
  check('桌面端页头不横向溢出', noOverflow(r.value), r.ok ? '溢出 ' + r.value.overflow + 'px' : '');
  check('分组默认全部收起', r.ok && r.value.openMenus === 0);
  await A.shot('01-desktop-1280');

  /* 页头统计 HUD：拿到桩数据后必须按真实返回值渲染，不能是占位 */
  let hud = await waitFor(A, HUD, x => x && !x.hidden && x.pv === '12,345' && x.stars === '42', 12000);
  check('页头统计 HUD 渲染 PV / UV / 在线 / 今日 / Star',
    hud.ok && hud.value.uv === '6,789' && hud.value.today === '89' && hud.value.online === '3'
      && hud.value.stars === '42' && hud.value.state === 'ready' && hud.value.onlineAttr === 'live',
    hud.ok ? 'PV ' + hud.value.pv + ' · UV ' + hud.value.uv + ' · 在线 ' + hud.value.online
      + ' · 今日 ' + hud.value.today + ' · Star ' + hud.value.stars + ' · ' + hud.value.state + '/' + hud.value.onlineAttr : '超时');
  check('桌面端统计 HUD 贴页头而不是抽屉', hud.ok && hud.value.visible === true && hud.value.inDrawer === false);

  await A.evaluate('document.getElementById("ngProduct").click()');
  r = await waitFor(A, SNAP, x => x && x.openMenus === 1, 5000);
  let menu = await A.evaluate('(function(){ var m=document.getElementById("nmProduct");'
    + ' return { open: m.querySelectorAll("a").length, shown: m.offsetParent!==null,'
    + ' exp: document.getElementById("ngProduct").getAttribute("aria-expanded") }; })()');
  check('点分组展开二级菜单', r.ok && menu.shown === true, menu.open + ' 项');
  check('展开时 aria-expanded=true', menu.exp === 'true', menu.exp);
  await A.shot('02-desktop-dropdown');

  await A.evaluate('document.getElementById("ngTech").click()');
  r = await waitFor(A, SNAP, x => x && x.openMenus === 1, 5000);
  const tech = await A.evaluate('(function(){ return { p: document.getElementById("ngProduct").getAttribute("aria-expanded"),'
    + ' t: document.getElementById("ngTech").getAttribute("aria-expanded") }; })()');
  check('同时只允许一个分组展开', r.ok && tech.p === 'false' && tech.t === 'true', '产品 ' + tech.p + ' / 技术 ' + tech.t);

  await A.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
  await A.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
  r = await waitFor(A, SNAP, x => x && x.openMenus === 0, 5000);
  check('Esc 收起二级菜单', r.ok);

  /* 二级菜单里的链接都要真实可达（不能只剩空壳） */
  const hrefs = await A.evaluate('(function(){ var out={};'
    + ' document.querySelectorAll("#siteNav .nav-menu a").forEach(function(a){ out[a.getAttribute("href")]=1; });'
    + ' return Object.keys(out).length; })()');
  check('二级菜单覆盖全部原有入口', hrefs >= 12, hrefs + ' 个唯一链接');

  /* ================= 2. 语言切换后分组标签跟随 ================= */
  // 官网默认英文，第一次点击切到中文，再点回英文
  await A.evaluate('document.getElementById("langToggle").click()');
  r = await waitFor(A, '(function(){ return { l: document.documentElement.lang,'
    + ' t: document.querySelector("#ngProduct span").textContent }; })()',
    x => x && /^zh/.test(x.l) && x.t === '产品', 6000);
  check('切中文后分组标签跟随（Product → 产品）', r.ok, r.ok ? r.value.t : JSON.stringify(r.value));
  hud = await A.evaluate(HUD);
  check('切中文后统计标签跟随', hud && hud.labels.join('/') === '累计 PV/UV/在线/今日/Star',
    hud ? hud.labels.join('/') : '未取到');
  await A.evaluate('document.getElementById("langToggle").click()');
  r = await waitFor(A, '(function(){ return { l: document.documentElement.lang,'
    + ' t: document.querySelector("#ngProduct span").textContent }; })()',
    x => x && x.l === 'en' && x.t === 'Product', 6000);
  check('切回英文后分组标签同样跟随', r.ok, r.ok ? r.value.t : JSON.stringify(r.value));
  hud = await A.evaluate(HUD);
  check('切回英文后统计标签同样跟随', hud && hud.labels.join('/') === 'Total PV/UV/Online/Today/Star',
    hud ? hud.labels.join('/') : '未取到');

  /* ================= 3. 中屏 1024：不再隐藏，改抽屉 ================= */
  await A.viewport(1024, 820);
  r = await waitFor(A, SNAP, x => x && x.toggleHidden === false && x.navHidden === true, 8000);
  check('1024px：一级菜单收起，汉堡按钮出现', r.ok, r.ok ? '溢出 ' + r.value.overflow + 'px' : '超时');
  check('1024px：页头仍不横向溢出', noOverflow(r.value), r.ok ? '溢出 ' + r.value.overflow + 'px' : '');
  await A.shot('03-tablet-1024');

  await A.evaluate('document.getElementById("navToggle").click()');
  r = await waitFor(A, SNAP, x => x && x.drawer === true, 6000);
  check('点汉堡按钮打开抽屉', r.ok);
  check('抽屉贴住页头下沿（不漏缝不遮挡）',
    r.ok && Math.abs(r.value.navTop - r.value.headerBottom) <= 2,
    r.ok ? 'navTop ' + r.value.navTop + ' / headerBottom ' + r.value.headerBottom : '');
  check('抽屉用 CSS 变量同步页头高度', r.ok && /px$/.test(r.value.navVar), r.ok ? r.value.navVar : '');
  check('遮罩出现且 aria-expanded=true', r.ok && r.value.scrimHidden === false && r.value.toggleExpanded === 'true');
  check('抽屉里所有入口可见（一个不少）', r.ok && r.value.visLinks === r.value.links && r.value.links >= 12,
    r.ok ? r.value.visLinks + '/' + r.value.links : '');
  hud = await A.evaluate(HUD);
  check('1024px：统计整条搬进抽屉且四格 + Star 齐全',
    hud && hud.inDrawer === true && hud.isDrawer === true && hud.visible === true
      && hud.online === '3' && hud.uv === '6,789' && hud.stars === '42',
    hud ? 'inDrawer ' + hud.inDrawer + ' · 在线 ' + hud.online + ' · UV ' + hud.uv + ' · Star ' + hud.stars : '未取到');
  await A.shot('04-tablet-drawer');

  /* 用站内锚点而不是 ./docs.html：点外链会跳走，后续断言就跑到另一页上了 */
  await A.evaluate('document.querySelector("#nmResources a[href=\'#sponsor\']").click()');
  r = await waitFor(A, SNAP, x => x && x.drawer === false, 8000);
  check('点抽屉里的链接后抽屉自动收起', r.ok);

  await A.evaluate('document.getElementById("navToggle").click()');
  await waitFor(A, SNAP, x => x && x.drawer === true, 6000);
  await A.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
  await A.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
  r = await waitFor(A, SNAP, x => x && x.drawer === false, 6000);
  check('Esc 关闭抽屉并把焦点交还汉堡按钮', r.ok && r.value.focus === 'navToggle', r.ok ? r.value.focus : '');

  /* 遮罩点击关闭 */
  await A.evaluate('document.getElementById("navToggle").click()');
  await waitFor(A, SNAP, x => x && x.drawer === true, 6000);
  await A.evaluate('document.getElementById("navScrim").click()');
  r = await waitFor(A, SNAP, x => x && x.drawer === false, 6000);
  check('点遮罩关闭抽屉', r.ok);

  /* ================= 4. 跨断点复位 ================= */
  await A.evaluate('document.getElementById("navToggle").click()');
  await waitFor(A, SNAP, x => x && x.drawer === true, 6000);
  await A.viewport(1280, 900);
  r = await waitFor(A, SNAP, x => x && x.navHidden === false && x.drawer === false, 8000);
  check('抽屉开着放大窗口：自动回到桌面分组、遮罩清掉', r.ok && r.value.scrimHidden === true,
    r.ok ? 'drawer ' + r.value.drawer + ' / scrimHidden ' + r.value.scrimHidden : '超时');

  /* ================= 5. 手机 400：只留必要控件 ================= */
  await A.viewport(400, 780);
  r = await waitFor(A, SNAP, x => x && x.toggleHidden === false, 8000);
  const small = await A.evaluate('(function(){ return {'
    + ' ghost: [].filter.call(document.querySelectorAll(".controls .btn-ghost"), function(n){ return n.offsetParent!==null; }).length,'
    + ' ver: [].filter.call(document.querySelectorAll(".brand .ver"), function(n){ return n.offsetParent!==null; }).length,'
    + ' overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth }; })()');
  check('400px：页头不横向溢出', small.overflow <= 1, '溢出 ' + small.overflow + 'px');
  check('400px：次要按钮让位（抽屉与页脚仍有入口）', small.ghost === 0, 'ghost ' + small.ghost + ' / ver ' + small.ver);
  await A.shot('05-phone-400');

  await A.evaluate('document.getElementById("navToggle").click()');
  r = await waitFor(A, SNAP, x => x && x.drawer === true, 6000);
  check('400px：抽屉打开后全部入口可见', r.ok && r.value.visLinks === r.value.links && r.value.links >= 12,
    r.ok ? r.value.visLinks + '/' + r.value.links : '');
  const group2 = await A.evaluate('(function(){ var g=document.querySelector(".nav-group"),'
    + ' m=g.querySelector(".nav-menu");'
    + ' return { menuShown: m.offsetParent!==null, pe: getComputedStyle(g.querySelector(".nav-btn")).pointerEvents,'
    + ' upper: getComputedStyle(g.querySelector(".nav-btn")).textTransform }; })()');
  check('抽屉里二级菜单常显（不用二次点击）', group2.menuShown === true);
  check('抽屉里分组标题退化为分区标签', group2.pe === 'none', 'pointer-events ' + group2.pe + ' / ' + group2.upper);
  hud = await A.evaluate(HUD);
  check('400px：统计仍在抽屉里可见（没被挤掉）',
    hud && hud.inDrawer === true && hud.visible === true && hud.pv === '12,345',
    hud ? 'PV ' + hud.pv + ' · inDrawer ' + hud.inDrawer : '未取到');
  await A.shot('06-phone-drawer');
  await A.evaluate('document.getElementById("navScrim").click()');
  await waitFor(A, SNAP, x => x && x.drawer === false, 6000);

  /* ================= 6. 另外两页同样接上 ================= */
  for (const page of ['docs.html', 'sponsor.html']) {
    await A.viewport(1024, 820);
    await A.navigate(BASE + '/' + page);
    r = await waitFor(A, SNAP, x => x && x.toggleHidden === false, 20000);
    check(page + '：窄屏有汉堡按钮且不溢出', r.ok && r.value.navHidden === true && noOverflow(r.value),
      r.ok ? '溢出 ' + r.value.overflow + 'px / ' + r.value.links + ' 个链接' : '超时');
    await A.evaluate('document.getElementById("navToggle").click()');
    r = await waitFor(A, SNAP, x => x && x.drawer === true, 6000);
    check(page + '：抽屉里入口全部可见', r.ok && r.value.visLinks === r.value.links && r.value.links >= 5,
      r.ok ? r.value.visLinks + '/' + r.value.links : '');
    hud = await A.evaluate(HUD);
    check(page + '：统计 HUD 同样接上并进抽屉',
      hud && hud.inDrawer === true && hud.pv === '12,345',
      hud ? 'PV ' + hud.pv : '未取到');
    await A.shot('07-' + page.replace('.html', '') + '-drawer');
    await A.viewport(1280, 900);
    r = await waitFor(A, SNAP, x => x && x.navHidden === false, 6000);
    check(page + '：桌面端恢复一级导航且不溢出', r.ok && noOverflow(r.value),
      r.ok ? '溢出 ' + r.value.overflow + 'px' : '超时');
  }

  /* 文档页的顶部文档切换必须还活着（class 不能被搬丢） */
  await A.viewport(1280, 900);
  await A.navigate(BASE + '/docs.html');
  await waitFor(A, 'document.querySelectorAll("#siteNav .doc-top-link").length', x => x === 4, 20000);
  await A.evaluate('document.getElementById("ngDocTabs").click()');
  await waitFor(A, SNAP, x => x && x.openMenus === 1, 5000);
  await A.evaluate('document.querySelector("#siteNav .doc-top-link[href=\'#faq\']").click()');
  r = await waitFor(A, '(function(){ return { hash: location.hash, title: (document.getElementById("docTitle")||{}).textContent || "" }; })()',
    x => x && x.hash === '#faq', 15000);
  check('文档页二级菜单里的「常见问题」仍能切换文档', r.ok, r.ok ? r.value.hash + ' · ' + r.value.title : '超时');

  check('全流程零控制台错误', A.errors.length === 0, A.errors.slice(0, 3).join(' | ') || '0');

} catch (err) {
  check('脚本执行无异常', false, (err && err.stack) || String(err));
} finally {
  try { A && A.ws.close(); } catch (_) {}
  try { A && A.edge.kill(); } catch (_) {}
  try { srv.close(); } catch (_) {}
}

if (WANT_SHOTS) console.log('\n截图：' + SHOTS);
console.log('\n===== 顶部导航验收 ' + pass + '/' + (pass + fail) + ' 通过，' + fail + ' 失败 =====');
setTimeout(() => process.exit(fail ? 1 : 0), 300);
