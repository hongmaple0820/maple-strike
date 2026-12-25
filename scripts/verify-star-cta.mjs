/* ------------------------------------------------------------------
   求 Star 引流验收：官网三页的 Star 进度 / 一键分享 / 点亮反馈（CDP，零第三方依赖）
   覆盖：
     · 首页 hero 引导卡渲染：实时星数 88、里程碑「下一里程碑 100 ★ · 还差 12 人」、
       进度 88% 且进度条宽度 88%（里程碑由星数动态推算，不写死）
     · 页顶细条（docs / sponsor）：短里程碑文案「还差 12 人到 100★」+ 分享按钮
     · 角落浮层：滚过 620px 才出现，带短里程碑与分享按钮
     · 一键分享：优先 navigator.share（捕获文案含官网与仓库链接）；
       无 share 时回退剪贴板并弹「已复制分享文案」轻提示
     · 点亮反馈：点 Star 链接写入 maplestrike.star.tap 并提示；
       回访时星数从 80 → 88 自动致谢一次，再次刷新不重复道谢
     · 中英切换：里程碑、分享按钮文案跟随 MapleStarCta.setLang
     · 星数拿不到：显示「—」、进度条整条隐藏、milestone() 为 null，绝不编数字
   用法：node scripts/verify-star-cta.mjs
------------------------------------------------------------------ */

import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const ROOT = path.resolve(process.cwd(), 'docs');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const check = (name, ok, detail) => {
  if (ok) { pass++; console.log('PASS  ' + name + (detail ? ' — ' + detail : '')); }
  else { fail++; console.log('FAIL  ' + name + (detail ? ' — ' + detail : '')); }
};

async function freePort() {
  const s = net.createServer();
  await new Promise((res, rej) => { s.once('error', rej); s.listen(0, '127.0.0.1', res); });
  const p = s.address().port;
  await new Promise(r => s.close(r));
  return p;
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.md': 'text/markdown; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.json': 'application/json'
};
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type'
};
const STUB_SRC = { status: 'success', data: { site_pv: 12345, site_uv: 678, page_pv: 9 } };
const STATS = {
  ok: true, site: 'maple-strike', pv: 1, uv: 1, todayPv: 3, todayUv: 7,
  online: 2, onlineCapped: false, heartbeat: 60, day: '2026-12-24'
};
const STUB_STARS = 88;

const stubSrv = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (req.method === 'OPTIONS') { res.writeHead(204, CORS); res.end(); return; }
  if (u.pathname === '/vercount') {
    res.writeHead(200, { ...CORS, 'Content-Type': 'application/json' });
    res.end(JSON.stringify(STUB_SRC));
    return;
  }
  if (u.pathname === '/api/stats' || u.pathname === '/api/hit' || u.pathname === '/api/ping') {
    res.writeHead(200, { ...CORS, 'Content-Type': 'application/json' });
    res.end(JSON.stringify(STATS));
    return;
  }
  if (u.pathname === '/repo') {
    res.writeHead(200, { ...CORS, 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ stargazers_count: STUB_STARS }));
    return;
  }
  if (u.pathname === '/repo-empty') {
    res.writeHead(200, { ...CORS, 'Content-Type': 'application/json' });
    res.end(JSON.stringify({}));
    return;
  }
  res.writeHead(404, CORS); res.end('nope');
});
const stubPort = await freePort();
await new Promise(r => stubSrv.listen(stubPort, '127.0.0.1', r));
const STUB = 'http://127.0.0.1:' + stubPort;

const siteSrv = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  const rel = decodeURIComponent(u.pathname === '/' ? '/index.html' : u.pathname);
  const p = path.resolve(ROOT, '.' + rel);
  if (!p.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
  fs.readFile(p, (err, buf) => {
    if (err) { res.writeHead(404); res.end('nope'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' });
    res.end(buf);
  });
});
const sitePort = await freePort();
await new Promise(r => siteSrv.listen(sitePort, '127.0.0.1', r));
const SITE = 'http://127.0.0.1:' + sitePort;

const cdpPort = 9900 + Math.floor(Math.random() * 300);
const dir = path.resolve(process.cwd(), '.data', 'cdp-star-cta-' + Date.now());
const edge = spawn(EDGE, [
  '--headless=new', '--no-first-run', '--no-default-browser-check',
  '--remote-debugging-port=' + cdpPort, '--remote-allow-origins=*',
  '--user-data-dir=' + dir, '--window-size=1280,820', 'about:blank'
], { stdio: 'ignore' });

let tab = null;
for (let i = 0; i < 80 && !tab; i++) {
  try {
    const r = await fetch('http://127.0.0.1:' + cdpPort + '/json/list');
    tab = (await r.json()).find(x => x.type === 'page');
  } catch (_) {}
  if (!tab) await sleep(250);
}
if (!tab) { console.error('无法连接无头 Edge CDP'); edge.kill(); process.exit(1); }

const ws = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let seq = 0; const pending = new Map(); const errors = [];
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) {
    const p = pending.get(m.id); pending.delete(m.id);
    m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result);
    return;
  }
  if (m.method === 'Runtime.exceptionThrown') {
    errors.push('EXC ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
  }
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
    errors.push('CONSOLE ' + m.params.args.map(a => a.value || a.description || '').join(' '));
  }
};
const send = (method, params) => new Promise((resolve, reject) => {
  const id = ++seq; pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params: params || {} }));
  setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error('timeout ' + method)); } }, 60000);
});
await send('Runtime.enable');
await send('Page.enable');
await send('Network.enable');
// 不碰真实外网：只留本机桩；51.LA / GitHub / 真实统计全部拦掉
await send('Network.setBlockedURLs', {
  urls: ['*sdk.51.la*', '*api.github.com*', '*stats.hongmaple.top*', '*events.vercount.one*']
});
const bootScript = 'try{localStorage.setItem("maplestrike.site.lang","zh");}catch(_){}' +
  ';window.MAPLESTRIKE_STATS_API=' + JSON.stringify(STUB) +
  ';window.MAPLESTRIKE_VERCOUNT_API=' + JSON.stringify(STUB + '/vercount') +
  ';window.MAPLESTRIKE_REPO_API=' + JSON.stringify(STUB + '/repo') + ';';
await send('Page.addScriptToEvaluateOnNewDocument', { source: bootScript });

const evaluate = async expr => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};

const nav = async url => {
  /* 给旧文档打个标记：新文档里标记消失才算真的导航完成，避免在旧页面上断言 */
  try { await evaluate('window.__navMark = 1'); } catch (_) {}
  await send('Page.navigate', { url });
  for (let i = 0; i < 60; i++) {
    await sleep(150);
    try {
      const ready = await evaluate('window.__navMark !== 1 && document.readyState === "complete" && !!window.MapleStarCta');
      if (ready) return;
    } catch (_) {}
  }
};

const waitStars = async (expected, ms = 9000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const c = await evaluate('window.MapleStarCta ? window.MapleStarCta.count() : null');
      if (c === expected) return true;
    } catch (_) {}
    await sleep(150);
  }
  return false;
};

const snapRamp = () => evaluate(`(function(){
  var ramp = document.getElementById('starRamp');
  var first = ramp ? ramp.querySelector('[data-star-count]') : null;
  var goal = ramp ? ramp.querySelector('.sr-goal') : null;
  var bar = ramp ? ramp.querySelector('[data-star-bar]') : null;
  var mile = ramp ? ramp.querySelector('[data-star-mile]') : null;
  var pct = ramp ? ramp.querySelector('[data-star-pct]') : null;
  var share = ramp ? ramp.querySelector('[data-star-share]') : null;
  var dock = document.getElementById('starDock');
  var toast = document.querySelector('.star-toast.is-on');
  return {
    rampHidden: ramp ? ramp.hidden : null,
    count: first ? first.textContent : null,
    mile: mile ? mile.textContent : null,
    mileHidden: mile ? mile.hidden : null,
    pct: pct ? pct.textContent : null,
    barW: bar ? bar.style.width : null,
    goalHidden: goal ? goal.hidden : null,
    share: !!share,
    dockOn: dock ? dock.classList.contains('is-on') : null,
    dockMile: dock ? (dock.querySelector('[data-star-mile-short]') || {}).textContent : null,
    dockMileHidden: dock ? (dock.querySelector('[data-star-mile-short]') || {}).hidden : null,
    toast: toast ? toast.textContent : null,
    api: window.MapleStarCta ? { count: window.MapleStarCta.count(), milestone: window.MapleStarCta.milestone(), share: window.MapleStarCta.share() } : null
  };
})()`);

/* ================= 首页：进度 / 分享 / 点亮反馈 / 双语 ================= */
await nav(SITE + '/index.html');
const got88 = await waitStars(88);
check('首页星数实时到位（桩 88）', got88, 'count=' + (await evaluate('window.MapleStarCta.count()')));
let s = await snapRamp();
check('hero 引导卡可见且星数显示 88', s.rampHidden === false && s.count === '88', JSON.stringify({ hidden: s.rampHidden, count: s.count }));
check('里程碑文案：下一里程碑 100 ★ · 还差 12 人', s.mile === '下一里程碑 100 ★ · 还差 12 人', s.mile);
check('里程碑百分比与进度条宽度 88%', s.pct === '88%' && s.barW === '88%', `pct=${s.pct} bar=${s.barW}`);
check('milestone() 返回动态推算目标 {next:100,left:12,pct:88}',
  s.api && s.api.milestone && s.api.milestone.next === 100 && s.api.milestone.left === 12 && s.api.milestone.pct === 88,
  JSON.stringify(s.api && s.api.milestone));
check('引导卡带一键分享按钮', s.share === true);
check('角落浮层初始未滑出（滚过首屏才出现）', s.dockOn === false, 'dockOn=' + s.dockOn);
await evaluate('window.scrollTo(0, 900)');
await sleep(160);
const s2 = await snapRamp();
check('滚动后角落浮层出现且带短里程碑', s2.dockOn === true && s2.dockMile === '还差 12 人到 100★', JSON.stringify({ on: s2.dockOn, mile: s2.dockMile }));
await evaluate('window.scrollTo(0, 0)');

// 一键分享：优先 navigator.share
const shareProbe = await evaluate(`(function(){
  try {
    Object.defineProperty(navigator, 'share', { value: function(o){ window.__shared = o; return Promise.resolve(); }, configurable: true });
    document.querySelector('#starRamp [data-star-share]').click();
    return window.__shared || null;
  } catch (e) { return String(e); }
})()`);
check('navigator.share 收到文案（含官网与 GitHub 仓库链接）',
  shareProbe && typeof shareProbe.text === 'string' && shareProbe.text.indexOf('https://strike.hongmaple.top/') >= 0 &&
  shareProbe.text.indexOf('https://github.com/hongmaple0820/maple-strike') >= 0 && shareProbe.url === 'https://strike.hongmaple.top/',
  shareProbe && shareProbe.text ? shareProbe.text.slice(0, 42) + '…' : String(shareProbe));

// 无 share 时回退剪贴板
const copyResult = await evaluate(`(function(){
  return (function(){
    try {
      Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: function(s){ window.__clip = s; return Promise.resolve(); } }, configurable: true });
      document.querySelector('#starRamp [data-star-share]').click();
      return 'ok';
    } catch (e) { return String(e); }
  })();
})()`);
await sleep(150);
const s3 = await snapRamp();
check('剪贴板回退：文案已复制并弹轻提示', copyResult === 'ok' &&
  (await evaluate('window.__clip || ""')).indexOf('maple-strike') >= 0 &&
  s3.toast === '已复制分享文案，发给朋友一起玩吧', JSON.stringify({ copy: copyResult, toast: s3.toast }));

// 点亮反馈：点 Star 链接 → 记 tap + 提示
const tapText = await evaluate(`(function(){
  document.addEventListener('click', function(e){ if (e.target && e.target.closest && e.target.closest('a[href^="https://github.com/"]')) e.preventDefault(); }, true);
  document.querySelector('#starRamp a.btn-star').click();
  try { return JSON.parse(localStorage.getItem('maplestrike.star.tap') || 'null'); } catch (_) { return null; }
})()`);
await sleep(120);
const s4 = await snapRamp();
check('点击 Star 链接：记录 tap（含当时星数）并提示「已打开 GitHub」',
  tapText && tapText.n === 88 && typeof tapText.at === 'number' &&
  s4.toast === '已打开 GitHub · 点亮 Star 后回来，数字会实时 +1', JSON.stringify({ tap: tapText, toast: s4.toast }));

// 回访致谢：tap 时 80 星，现在 88 星 → 致谢一次；再刷新不重复
await evaluate(`(function(){
  localStorage.setItem('maplestrike.star.tap', JSON.stringify({ at: Date.now(), n: 80 }));
  sessionStorage.clear();
})()`);
await nav(SITE + '/index.html');
const got88b = await waitStars(88);
await sleep(200);
const thankToast = await evaluate('(document.querySelector(".star-toast.is-on") || {}).textContent || ""');
const thankKey = await evaluate('localStorage.getItem("maplestrike.star.thank") || ""');
check('回访星数 80 → 88：自动致谢一次并记下已谢', got88b && thankToast === '🎉 谢谢你的 Star！项目又前进了一步' && !!thankKey,
  JSON.stringify({ got88: got88b, toast: thankToast, key: thankKey }));

await evaluate('sessionStorage.clear()');
await nav(SITE + '/index.html');
await waitStars(88);
await sleep(250);
const secondToast = await evaluate('(document.querySelector(".star-toast.is-on") || {}).textContent || ""');
check('再次刷新不重复致谢', secondToast !== '🎉 谢谢你的 Star！项目又前进了一步', 'toast=' + JSON.stringify(secondToast));

// 双语切换
const enSnap = await evaluate(`(function(){
  window.MapleStarCta.setLang('en');
  return {
    title: (document.querySelector('#starRamp [data-sct="rampTitle"]') || {}).textContent,
    mile: (document.querySelector('#starRamp [data-star-mile]') || {}).textContent,
    share: (document.querySelector('#starRamp [data-sct="shareBtn"]') || {}).textContent,
    dockMile: (document.querySelector('#starDock [data-star-mile-short]') || {}).textContent
  };
})()`);
check('英文切换：里程碑 / 分享按钮文案跟随', enSnap.mile === 'Next milestone 100 ★ · 12 to go' &&
  enSnap.share === 'Share with friends' && enSnap.dockMile === '12 to go to 100★', JSON.stringify(enSnap));
await evaluate("window.MapleStarCta.setLang('zh')");

/* ================= docs / sponsor：页顶细条 + 分享 + 星数 ================= */
for (const [file, label] of [['docs.html', '文档页'], ['sponsor.html', '伙伴页']]) {
  await evaluate('sessionStorage.clear()');
  await nav(SITE + '/' + file);
  const ok88 = await waitStars(88);
  const strip = await evaluate(`(function(){
    var el = document.getElementById('starStrip');
    var mile = el ? el.querySelector('[data-star-mile-short]') : null;
    return {
      hidden: el ? el.hidden : null,
      text: el ? el.textContent : '',
      mile: mile ? mile.textContent : null,
      mileHidden: mile ? mile.hidden : null,
      share: !!(el && el.querySelector('[data-star-share]')),
      count: el ? (el.querySelector('[data-star-count]') || {}).textContent : null,
      dock: !!document.getElementById('starDock')
    };
  })()`);
  check(`${label}：页顶求 Star 细条可见 + 短里程碑 + 分享按钮 + 角落浮层`,
    ok88 && strip.hidden === false && strip.mile === '还差 12 人到 100★' && strip.mileHidden === false &&
    strip.share === true && strip.count === '88' && strip.dock === true, JSON.stringify(strip));
}

/* ================= 星数拿不到：不写死、不露假进度 ================= */
await evaluate('sessionStorage.clear()');
await send('Page.addScriptToEvaluateOnNewDocument', {
  source: 'window.MAPLESTRIKE_REPO_API=' + JSON.stringify(STUB + '/repo-empty') + ';'
});
await nav(SITE + '/index.html?empty=1');
const noStars = await waitStars(null, 5000);
await sleep(300);
const empty = await evaluate(`(function(){
  var ramp = document.getElementById('starRamp');
  var first = ramp ? ramp.querySelector('[data-star-count]') : null;
  var goal = ramp ? ramp.querySelector('.sr-goal') : null;
  var bar = ramp ? ramp.querySelector('[data-star-bar]') : null;
  var mile = ramp ? ramp.querySelector('[data-star-mile]') : null;
  var dockMile = document.querySelector('#starDock [data-star-mile-short]');
  return {
    count: first ? first.textContent : null,
    goalHidden: goal ? goal.hidden : null,
    barW: bar ? bar.style.width : null,
    mileHidden: mile ? mile.hidden : null,
    mileText: mile ? mile.textContent : null,
    dockMileHidden: dockMile ? dockMile.hidden : null,
    milestone: window.MapleStarCta.milestone()
  };
})()`);
check('星数不可用：显示「—」+ 进度条整条隐藏 + milestone() 为 null（绝不编数字）',
  noStars && empty.count === '—' && empty.goalHidden === true && empty.barW === '0%' &&
  empty.mileHidden === true && empty.mileText === '' && empty.dockMileHidden === true && empty.milestone === null,
  JSON.stringify(empty));

check('全流程零控制台错误 / 未捕获异常', errors.length === 0, errors.length ? errors.join(' | ') : '0');

console.log(`\n=== verify:star · ${pass} 通过 / ${fail} 失败 ===`);
try { ws.close(); } catch (_) {}
try { edge.kill(); } catch (_) {}
stubSrv.close(); siteSrv.close();
process.exit(fail ? 1 : 0);
