/* ------------------------------------------------------------------
   移动端（触屏视口）验收：390×844、触屏模拟、无横向溢出，
   对手卡可点选、可部署、HUD 正常、暂停后能返回大厅。
   用法：node scripts/verify-mobile-browser.mjs
------------------------------------------------------------------ */

import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 8860 + Math.floor(Math.random() * 90);
const BASE = 'http://127.0.0.1:' + PORT;
const CACHE = path.resolve(process.cwd(), '..', '.verify-cache');
fs.mkdirSync(CACHE, { recursive: true });

const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const check = (name, ok, detail) => {
  if (ok) { pass++; console.log('PASS  ' + name + (detail ? ' — ' + detail : '')); }
  else { fail++; console.log('FAIL  ' + name + (detail ? ' — ' + detail : '')); }
};

const srv = spawn('node', ['server/standalone.mjs'], {
  cwd: process.cwd(), env: Object.assign({}, process.env, { PORT: String(PORT) }), stdio: 'ignore'
});
let up = false;
for (let i = 0; i < 60; i++) {
  try { if ((await fetch(BASE + '/api/health')).ok) { up = true; break; } } catch (_) {}
  await sleep(200);
}
if (!up) { console.error('服务未启动'); srv.kill(); process.exit(1); }

const edge = spawn(EDGE, [
  '--headless=new', '--no-first-run', '--no-default-browser-check',
  '--remote-debugging-port=9437', '--remote-allow-origins=*',
  '--user-data-dir=' + CACHE + '/cdp-mobile',
  '--disable-gpu-sandbox', '--use-gl=angle', '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader', '--hide-scrollbars',
  '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
  '--disable-background-timer-throttling',
  '--window-size=390,844', '--disable-features=Translate', 'about:blank'
], { stdio: 'ignore', detached: false });

let tab = null;
for (let i = 0; i < 60; i++) {
  try {
    const r = await fetch('http://127.0.0.1:9437/json/list');
    tab = (await r.json()).find(x => x.type === 'page');
    if (tab) break;
  } catch (_) {}
  await sleep(250);
}
if (!tab) { console.error('CDP 未就绪'); edge.kill(); srv.kill(); process.exit(1); }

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
  if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type))
    errors.push('CONSOLE ' + m.params.type + ': ' + m.params.args.map(a => a.value || a.description || '').join(' '));
};
const send = (method, params) => new Promise((resolve, reject) => {
  const id = ++seq;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params: params || {} }));
  setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error('CDP timeout ' + method)); } }, 60000);
});
await send('Runtime.enable'); await send('Page.enable'); await send('Page.bringToFront');
await send('Emulation.setDeviceMetricsOverride',
  { width: 390, height: 844, deviceScaleFactor: 3, mobile: true });
await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
await send('Emulation.setUserAgentOverride', {
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 '
    + '(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
});

const evaluate = async expr => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
async function waitFor(expr, pred, timeoutMs) {
  const end = Date.now() + (timeoutMs || 20000);
  let last = null;
  while (Date.now() < end) {
    try { last = await evaluate(expr); if (pred(last)) return { ok: true, value: last }; } catch (_) {}
    await sleep(250);
  }
  return { ok: false, value: last };
}

// 触屏点按（真实 touch 事件，不靠 element.click）
async function tap(selector) {
  const box = await evaluate('(function(){ var el=document.querySelector(' + JSON.stringify(selector)
    + '); if(!el) return null; var b=el.getBoundingClientRect();'
    + ' return { x: b.x + b.width/2, y: b.y + b.height/2, w: b.width, h: b.height }; })()');
  if (!box) return false;
  const pt = [{ x: Math.round(box.x), y: Math.round(box.y) }];
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt });
  await sleep(60);
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  return true;
}

const LAYOUT = '(function(){ var d=document.documentElement; return {'
  + ' vw: window.innerWidth, vh: window.innerHeight,'
  + ' sw: d.scrollWidth, sh: d.scrollHeight,'
  + ' cards: [].slice.call(document.querySelectorAll(".opt")).map(function(x){'
  + '   var b=x.getBoundingClientRect(); return { k:x.dataset.opp, w:Math.round(b.width), h:Math.round(b.height) }; }),'
  + ' deploy: (function(){ var b=document.getElementById("deploybtn"), r=b.getBoundingClientRect();'
  + '   return { text:b.textContent, disabled:b.disabled, x:Math.round(r.x), y:Math.round(r.y),'
  + '            w:Math.round(r.width), h:Math.round(r.height), inView: r.y >= 0 && r.y + r.height <= window.innerHeight }; })(),'
  + ' hudOn: document.getElementById("hud").classList.contains("on"),'
  + ' ammo: document.getElementById("ammonum").textContent,'
  + ' hp: document.getElementById("hpnum").textContent }; })()';

try {
  await send('Page.navigate', { url: BASE + '/index.html?q=low' });
  let r = await waitFor('(function(){ var b=document.getElementById("deploybtn"); return b && b.disabled; })()',
    x => x === false, 45000);
  check('移动端视口加载完成', r.ok);

  const L0 = await evaluate(LAYOUT);
  check('视口生效（390×844）', L0.vw === 390 && L0.vh === 844, L0.vw + '×' + L0.vh);
  check('大厅无横向溢出', L0.sw <= L0.vw + 1, 'scrollWidth ' + L0.sw + ' / ' + L0.vw);
  check('五张对手卡均渲染出尺寸',
    L0.cards.length === 5 && L0.cards.every(c => c.w > 60 && c.h > 30),
    L0.cards.map(c => c.k + ':' + c.w + '×' + c.h).join(' '));
  check('部署按钮在首屏可见可点',
    L0.deploy.inView && L0.deploy.w > 40 && L0.deploy.disabled === false,
    'y=' + L0.deploy.y + ' ' + L0.deploy.w + '×' + L0.deploy.h);

  // 触屏点选对手卡
  const tappedCard = await tap('.opt[data-opp="duel-ai"]');
  await sleep(500);
  const note = await evaluate('document.getElementById("oppnote").textContent');
  check('触屏可点选对手卡', tappedCard && /AI 单挑/.test(note), note);

  // 换成内置算法再部署（最省时的路径）
  await tap('.opt[data-opp="engine"]');
  await sleep(300);
  const tappedDeploy = await tap('#deploybtn');
  r = await waitFor('window.__section07.state', x => x === 'playing', 35000);
  check('触屏可部署进入战场', tappedDeploy && r.ok);

  const L1 = await evaluate(LAYOUT);
  check('战场 HUD 在移动端可见', L1.hudOn === true && /HP/.test(L1.hp) && /\d/.test(L1.ammo),
    L1.hp + ' · ' + L1.ammo);
  check('战场无横向溢出', L1.sw <= L1.vw + 1, 'scrollWidth ' + L1.sw + ' / ' + L1.vw);

  // 暂停（真实 ESC 键）→ 返回大厅
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
  r = await waitFor('document.getElementById("pausescreen").classList.contains("on")', x => x === true, 10000);
  check('移动端可暂停', r.ok);

  await tap('#lobbybtn');
  r = await waitFor('(function(){ var g=document.getElementById("oppgrid"); return { st: window.__section07.state,'
    + ' grid: g.style.display, cards: g.querySelectorAll(".opt").length,'
    + ' deploy: document.getElementById("deploybtn").textContent }; })()',
    x => x && x.st === 'boot' && x.grid !== 'none' && x.cards === 5, 15000);
  check('移动端「返回大厅」可用且对手卡复原', r.ok, r.ok ? r.value.cards + ' 张' : '超时');

  check('全流程零控制台错误', errors.length === 0, errors.slice(0, 3).join(' | ') || '0');

} catch (err) {
  check('脚本执行无异常', false, (err && err.stack) || String(err));
} finally {
  try { ws.close(); } catch (_) {}
  try { edge.kill(); } catch (_) {}
  srv.kill();
}

console.log('\n===== 移动端验收 ' + pass + '/' + (pass + fail) + ' 通过，' + fail + ' 失败 =====');
setTimeout(() => process.exit(fail ? 1 : 0), 300);
