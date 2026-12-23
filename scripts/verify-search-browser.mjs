/* ------------------------------------------------------------------
   全站搜索验收（CDP，零第三方依赖）：官网三页的搜索必须真的能用。
   覆盖：
     · 静态站点可用（index.html / docs.html / content/*.md 均 200）
     · 索引构建：MapleSearch 导出 + 条目数 > 0
     · `/` 唤起、Ctrl+K 唤起、搜索按钮唤起、Esc 关闭且焦点归位
     · 空查询给 6 条常用入口（不留空白）
     · 搜「发版」命中站内文档并带 <mark> 高亮与结果计数
     · ↓ + Enter 深链落地 docs.html?h=...#<doc>，小节被 .doc-hit 高亮
     · 语言切换：占位文案与索引同步（en: release 也能命中）
     · file:// 降级：正文拉不到仍能搜站点内容
   用法：node scripts/verify-search-browser.mjs
------------------------------------------------------------------ */

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const DOCS = path.resolve(process.cwd(), 'docs');
const CACHE = path.resolve(process.cwd(), '..', '.verify-cache');
fs.mkdirSync(CACHE, { recursive: true });

const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const check = (name, ok, detail) => {
  if (ok) { pass++; console.log('PASS  ' + name + (detail ? ' — ' + detail : '')); }
  else { fail++; console.log('FAIL  ' + name + (detail ? ' — ' + detail : '')); }
};

/* ---------- 1. 静态站点（官网是纯静态，不能借游戏服务） ---------- */
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.md': 'text/markdown; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8'
};

const srv = http.createServer((req, res) => {
  let rel = decodeURIComponent((req.url || '/').split('?')[0]);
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
/* 端口交给系统分配：Windows 有一批被 Hyper-V 保留的端口段，随机撞上会 EACCES */
async function listenOnFreePort(server) {
  for (let i = 0; i < 12; i++) {
    try {
      await new Promise((res, rej) => {
        server.once('error', rej);
        server.listen(0, '127.0.0.1', res);
      });
      return server.address().port;
    } catch (_) { await sleep(60); }
  }
  throw new Error('拿不到可用端口');
}
const PORT = await listenOnFreePort(srv);
const BASE = 'http://127.0.0.1:' + PORT;

const head = async p => { try { return (await fetch(BASE + p)).status; } catch (_) { return 0; } };
check('官网首页可访问', await head('/index.html') === 200);
check('文档页可访问', await head('/docs.html') === 200);
check('搜索索引源 content/tutorials.md 可访问', await head('/content/tutorials.md') === 200);
check('四份文档全部可取', (await Promise.all(
  ['tutorials.md', 'faq.md', 'roadmap.md', 'changelog.md'].map(f => head('/content/' + f))
)).every(s => s === 200));

/* ---------- 2. 浏览器 ---------- */
/* 每次用独立的配置目录 + 随机端口：残留的 Edge 实例会锁住同一个 user-data-dir，
   固定端口又可能与上一条 TIME_WAIT 撞上，表现为 CDP 永远起不来 */
async function makeBrowser(tag) {
  let edge = null, tab = null, cdpPort = 0;
  for (let attempt = 0; attempt < 3 && !tab; attempt++) {
    cdpPort = 9500 + Math.floor(Math.random() * 400);
    const dir = CACHE + '/cdp-search-' + tag + '-' + Date.now() + '-' + attempt;
    edge = spawn(EDGE, [
      '--headless=new', '--no-first-run', '--no-default-browser-check',
      '--remote-debugging-port=' + cdpPort, '--remote-allow-origins=*',
      '--user-data-dir=' + dir,
      '--disable-gpu-sandbox', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--hide-scrollbars',
      '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
      '--disable-background-timer-throttling', '--allow-file-access-from-files',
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
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });

  const evaluate = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const navigate = async url => {
    await send('Page.navigate', { url });
    await sleep(150);
  };
  /* 按键：char 用于输入文本（'/'），keyDown 用于功能键 */
  const press = async (key, code, vk) => {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  };
  const typeText = async text => {
    /* 直接写值再派发 input，避免 IME 差异；与真实输入走同一监听 */
    await evaluate('(function(){ var i=document.getElementById("searchInput"); i.value=' + JSON.stringify(text) +
      '; i.dispatchEvent(new Event("input",{bubbles:true})); return i.value; })()');
  };
  return { edge, ws, send, evaluate, navigate, press, typeText, errors };
}

async function waitFor(br, expr, pred, timeoutMs) {
  const end = Date.now() + (timeoutMs || 20000);
  let last = null;
  while (Date.now() < end) {
    try { last = await br.evaluate(expr); if (pred(last)) return { ok: true, value: last }; } catch (_) {}
    await sleep(200);
  }
  return { ok: false, value: last };
}

/* 搜索面板状态快照 */
const SNAP = '(function(){'
  + ' var box=document.getElementById("searchOverlay"), inp=document.getElementById("searchInput");'
  + ' var items=document.querySelectorAll("#searchResults .search-item");'
  + ' return {'
  + ' open: !box.hidden && box.classList.contains("is-open"),'
  + ' ph: inp.getAttribute("placeholder"),'
  + ' hint: document.getElementById("searchHint").textContent,'
  + ' count: document.getElementById("searchCount").textContent,'
  + ' n: items.length,'
  + ' marks: document.querySelectorAll("#searchResults mark").length,'
  + ' first: items.length ? items[0].querySelector("strong").textContent : "",'
  + ' firstHref: items.length ? items[0].querySelector("a").getAttribute("href") : "",'
  + ' docLinks: document.querySelectorAll(\'#searchResults a[href*="docs.html?h="]\').length,'
  + ' empty: !document.getElementById("searchEmpty").hidden,'
  + ' focus: (document.activeElement && document.activeElement.id) || "",'
  + ' overflow: document.body.style.overflow'
  + ' }; })()';

let A, B;
try {
  A = await makeBrowser('search');

  /* ================= 1. 载入首页：索引就位 ================= */
  await A.navigate(BASE + '/index.html');
  let r = await waitFor(A, '(function(){ return {'
    + ' api: typeof (window.MapleSearch && window.MapleSearch.count),'
    + ' n: window.MapleSearch ? window.MapleSearch.count() : -1,'
    + ' ver: (document.querySelector("[data-version]")||{}).textContent || "",'
    + ' ph: (document.getElementById("searchInput")||{getAttribute:function(){return ""}}).getAttribute("placeholder")'
    + ' }; })()', x => x && x.api === 'function' && x.n > 0, 25000);
  check('搜索脚本已加载并建好索引', r.ok, r.ok ? r.value.n + ' 条' : '超时');
  const version = r.ok ? r.value.ver : '';
  check('首屏索引先给出站点条目（不依赖网络）', r.ok && r.value.n >= 25, r.ok ? r.value.n + ' 条' : '—');
  /* 占位文案由 site.js 的 applyLang 写入，晚于 search.js 建索引；
     不能用上面那帧快照判定，单独再等一次（否则会误报「还是中文」） */
  const phEn = await waitFor(A,
    '(document.getElementById("searchInput")||{getAttribute:function(){return ""}}).getAttribute("placeholder")',
    x => /Search docs/i.test(x || ''), 8000);
  check('默认语言下占位文案为英文', phEn.ok, phEn.value || '');

  /* ================= 2. `/` 唤起 + 空查询入口 ================= */
  await A.evaluate('document.body.focus()');
  await A.press('/', 'Slash', 191);
  r = await waitFor(A, SNAP, x => x && x.open === true, 6000);
  check('按 / 唤起搜索面板', r.ok);
  check('打开时锁定页面滚动', r.ok && r.value.overflow === 'hidden', r.ok ? r.value.overflow : '');
  check('空查询给出 6 条常用入口（不留空白）', r.ok && r.value.n === 6, r.ok ? r.value.n + ' 条' : '');
  check('空查询显示用法提示', r.ok && /M24/.test(r.value.hint || ''), r.ok ? r.value.hint : '');

  // 焦点由 setTimeout 后置，单独等一次，避免拿到刚打开那一帧的旧快照
  r = await waitFor(A, '(function(){ return (document.activeElement && document.activeElement.id) || ""; })()',
    x => x === 'searchInput', 6000);
  check('输入框自动聚焦', r.ok, r.ok ? 'searchInput' : r.value || '未聚焦');

  // Markdown 正文是打开面板后才拉的，等索引扩充再断言文档命中
  r = await waitFor(A, 'window.MapleSearch ? window.MapleSearch.count() : -1', x => x > 40, 20000);
  check('打开后加载站内文档并扩充索引', r.ok, r.ok ? r.value + ' 条（含四份文档分节）' : '仍有 ' + r.value + ' 条');

  /* ================= 3. 切到中文，搜「发版」：命中文档 + 高亮 ================= */
  await A.evaluate('document.getElementById("langToggle").click()');
  r = await waitFor(A, '(function(){ return {'
    + ' lang: document.documentElement.lang,'
    + ' ph: document.getElementById("searchInput").getAttribute("placeholder"),'
    + ' btn: document.getElementById("searchBtn").getAttribute("aria-label")'
    + ' }; })()', x => x && /^zh/.test(x.lang), 8000);
  check('切到中文后占位文案同步', r.ok && /搜索文档/.test(r.value.ph || ''), r.ok ? r.value.ph : '');
  check('切到中文后按钮 aria-label 同步', r.ok && /搜索/.test(r.value.btn || ''), r.ok ? r.value.btn : '');

  await A.typeText('发版');
  r = await waitFor(A, SNAP, x => x && x.n > 0 && x.marks > 0, 15000);
  check('搜「发版」有结果', r.ok, r.ok ? r.value.n + ' 条 · 首条「' + r.value.first + '」' : '未命中');
  check('结果带 <mark> 高亮', r.ok && r.value.marks > 0, r.ok ? r.value.marks + ' 处' : '');
  check('结果计数文案正确', r.ok && /条结果/.test(r.value.count || ''), r.ok ? r.value.count : '');
  check('文档结果指向 docs.html 深链', r.ok && r.value.docLinks > 0,
    r.ok ? r.value.docLinks + ' 条深链 · 首条 ' + r.value.firstHref : '');

  /* ================= 4. ↓ + Enter：站内锚点留在本页，文档结果才跳转 ================= */
  await A.press('ArrowDown', 'ArrowDown', 40);
  let sel = await A.evaluate('(function(){ var n=document.querySelector("#searchResults .search-item.on");'
    + ' return n ? { on:true, href:n.querySelector("a").getAttribute("href") } : { on:false }; })()');
  check('↓ 可选中条目', sel && sel.on === true, sel && sel.href ? sel.href : '');
  await A.press('Enter', 'Enter', 13);

  // 首条是版本条目（./index.html#changelog）：必须原地滚动，不能整页跳走
  r = await waitFor(A, '(function(){ var c=document.getElementById("changelog");'
    + ' return { path: location.pathname, hash: location.hash,'
    + ' open: !document.getElementById("searchOverlay").hidden,'
    + ' at: Math.round(c.getBoundingClientRect().top) }; })()',
    x => x && x.open === false && Math.abs(x.at) < 160, 12000);
  check('站内锚点结果原地滚动（不整页跳转）', r.ok && /index\.html$/.test(r.value.path),
    r.ok ? '滚动到 #changelog，位置 ' + r.value.at + 'px' : '超时 · top=' + (r.value && r.value.at));
  check('跳转后搜索面板已关闭', r.ok && r.value.open === false);

  // 文档类结果：真正跳到 docs.html 并落到小节
  await A.press('/', 'Slash', 191);
  await waitFor(A, SNAP, x => x && x.open === true, 6000);
  await A.typeText('EADDRINUSE');
  r = await waitFor(A, SNAP, x => x && x.n > 0 && /docs\.html\?h=/.test(x.firstHref || ''), 15000);
  check('文档专属关键词首条即为文档深链', r.ok, r.ok ? r.value.firstHref : '首条 ' + (r.value && r.value.firstHref));
  await A.press('ArrowDown', 'ArrowDown', 40);
  await A.press('Enter', 'Enter', 13);
  r = await waitFor(A, '(function(){ return { path: location.pathname, search: location.search, hash: location.hash,'
    + ' hit: document.querySelectorAll("#docBody .doc-hit").length,'
    + ' body: (document.getElementById("docBody")||{}).textContent || "" }; })()',
    x => x && /docs\.html$/.test(x.path) && x.hit > 0, 20000);
  check('Enter 打开并跳到文档页', r.ok && /docs\.html$/.test(r.value.path),
    r.ok ? r.value.path + r.value.search : '超时 · ' + JSON.stringify(r.value));
  check('深链带 ?h= 与 #文档key', r.ok && /\?h=/.test(r.value.search) && /^#[a-z]+$/.test(r.value.hash),
    r.ok ? r.value.search + r.value.hash : '');
  check('落地小节被一次性高亮', r.ok && r.value.hit === 1, r.ok ? r.value.hit + ' 处' : '');
  check('文档正文真的渲染出来了', r.ok && (r.value.body || '').length > 200, r.ok ? r.value.body.length + ' 字符' : '');
  check('hash 落在四份站内文档之一',
    r.ok && /^#(tutorials|faq|roadmap|changelog)$/.test(r.value.hash), r.ok ? r.value.hash : '');
  check('落地的确实是 EADDRINUSE 所在小节', r.ok && /EADDRINUSE/.test(r.value.body), r.ok ? '正文含关键词' : '');

  /* ================= 5. Ctrl+K 唤起 / Esc 关闭 + 焦点归位 ================= */
  await A.navigate(BASE + '/index.html');
  await waitFor(A, 'window.MapleSearch ? window.MapleSearch.count() : -1', x => x > 0, 20000);
  await A.evaluate('document.getElementById("searchBtn").focus()');
  await A.send('Input.dispatchKeyEvent', {
    type: 'keyDown', key: 'k', code: 'KeyK', windowsVirtualKeyCode: 75, nativeVirtualKeyCode: 75, modifiers: 2
  });
  await A.send('Input.dispatchKeyEvent', {
    type: 'keyUp', key: 'k', code: 'KeyK', windowsVirtualKeyCode: 75, nativeVirtualKeyCode: 75, modifiers: 2
  });
  r = await waitFor(A, SNAP, x => x && x.open === true, 6000);
  check('Ctrl+K 唤起搜索面板', r.ok);
  await A.press('Escape', 'Escape', 27);
  r = await waitFor(A, SNAP, x => x && x.open === false, 6000);
  check('Esc 关闭搜索面板', r.ok);
  check('关闭后焦点回到搜索按钮', r.ok && r.value.focus === 'searchBtn', r.ok ? r.value.focus : '');
  check('关闭后恢复页面滚动', r.ok && r.value.overflow === '', r.ok ? '"' + r.value.overflow + '"' : '');

  /* 按钮点击也能开 */
  await A.evaluate('document.getElementById("searchBtn").click()');
  r = await waitFor(A, SNAP, x => x && x.open === true, 6000);
  check('搜索按钮点击可打开', r.ok);
  await A.press('Escape', 'Escape', 27);
  await waitFor(A, SNAP, x => x && x.open === false, 4000);

  /* ================= 6. 关闭后仍能被 / 再次唤起（焦点不得滞留隐藏输入框） ================= */
  await A.press('/', 'Slash', 191);
  r = await waitFor(A, SNAP, x => x && x.open === true, 6000);
  check('关闭后按 / 可再次唤起（焦点已归位）', r.ok,
    r.ok ? '焦点 ' + r.value.focus : '未唤起 · 焦点 ' + (r.value && r.value.focus));
  await A.typeText('霰弹枪');
  r = await waitFor(A, SNAP, x => x && x.n > 0, 12000);
  check('中文搜武器名命中站点条目', r.ok && /霰弹枪|M870/.test(r.value.first || ''), r.ok ? r.value.first : '未命中');
  await A.typeText('harbor');
  r = await waitFor(A, SNAP, x => x && x.n > 0, 12000);
  check('中文界面下英文关键词同样可用', r.ok, r.ok ? r.value.first : '未命中');
  await A.press('Escape', 'Escape', 27);
  await waitFor(A, SNAP, x => x && x.open === false, 4000);

  /* 切回英文，验证英文索引不是空壳 */
  await A.evaluate('document.getElementById("langToggle").click()');
  await waitFor(A, '(function(){ return document.documentElement.lang; })()', x => x === 'en', 8000);
  await A.press('/', 'Slash', 191);
  await waitFor(A, SNAP, x => x && x.open === true, 6000);
  await A.typeText('release');
  r = await waitFor(A, SNAP, x => x && x.n > 0, 12000);
  check('英文界面搜 release 命中版本记录', r.ok && /v?\d|Changelog|release/i.test(r.value.first || ''),
    r.ok ? r.value.first : '未命中');
  await A.typeText('zzzznothing');
  r = await waitFor(A, SNAP, x => x && x.n === 0 && x.empty === true, 8000);
  check('无结果时给出空白提示而不是白屏', r.ok);
  await A.press('Escape', 'Escape', 27);

  /* ================= 7. 另外两页也接上了搜索 ================= */
  for (const page of ['docs.html', 'sponsor.html']) {
    await A.navigate(BASE + '/' + page);
    r = await waitFor(A, '(function(){ var b=document.getElementById("searchBtn"),'
      + ' o=document.getElementById("searchOverlay");'
      + ' return { btn: !!b, overlay: !!o, api: typeof (window.MapleSearch && window.MapleSearch.count),'
      + ' n: window.MapleSearch ? window.MapleSearch.count() : -1 }; })()',
      x => x && x.api === 'function' && x.n > 0, 20000);
    check(page + ' 已接入搜索并建好索引', r.ok, r.ok ? r.value.n + ' 条' : '超时');
  }

  check('HTTP 阶段零控制台错误', A.errors.length === 0, A.errors.slice(0, 3).join(' | ') || '0');

  /* ================= 8. file:// 降级：拉不到正文也不崩 ================= */
  B = await makeBrowser('file');
  const fileUrl = 'file:///' + path.join(DOCS, 'index.html').replace(/\\/g, '/');
  await B.navigate(fileUrl);
  r = await waitFor(B, '(function(){ return { api: typeof (window.MapleSearch && window.MapleSearch.count),'
    + ' n: window.MapleSearch ? window.MapleSearch.count() : -1, href: location.href,'
    + ' btn: !!document.getElementById("searchBtn") }; })()',
    x => x && x.api === 'function' && x.n > 0 && x.btn === true, 20000);
  check('file:// 预览下搜索仍初始化', r.ok,
    r.ok ? r.value.n + ' 条' : '超时 · ' + (r.value ? r.value.href : ''));
  await B.evaluate('document.getElementById("searchBtn").click()');
  await waitFor(B, SNAP, x => x && x.open === true, 8000);
  await B.typeText('M24');
  r = await waitFor(B, SNAP, x => x && x.n > 0, 8000);
  check('file:// 下仍能搜站点内容（仅正文降级）', r.ok && /M24/.test(r.value.first || ''), r.ok ? r.value.first : '未命中');

} catch (err) {
  check('脚本执行无异常', false, (err && err.stack) || String(err));
} finally {
  try { A && A.ws.close(); } catch (_) {}
  try { A && A.edge.kill(); } catch (_) {}
  try { B && B.ws.close(); } catch (_) {}
  try { B && B.edge.kill(); } catch (_) {}
  try { srv.close(); } catch (_) {}
}

console.log('\n===== 全站搜索验收 ' + pass + '/' + (pass + fail) + ' 通过，' + fail + ' 失败 =====');
setTimeout(() => process.exit(fail ? 1 : 0), 300);
