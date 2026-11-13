/* ------------------------------------------------------------------
   大厅闭环验收（CDP，零第三方依赖）：任何玩法都必须能走回大厅。
   覆盖：
     · 清剿战：部署 → 暂停 → 返回大厅（对手卡复原、按钮复位）
     · 暂停页 ESC 再按一次回到游戏（不必非点按钮）
     · AI 对 AI 观战：大厅进入 → ESC 退出 → 大厅复原
     · 观战直达链接 → 退出观战 → 大厅复原且 URL 已清理
     · 双人对局结算 → 返回大厅（对手卡复原、可换玩法）
   用法：node scripts/verify-lobby-browser.mjs
------------------------------------------------------------------ */

import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 8900 + Math.floor(Math.random() * 90);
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
let ready = false;
for (let i = 0; i < 60; i++) {
  try { if ((await fetch(BASE + '/api/health')).ok) { ready = true; break; } } catch (_) {}
  await sleep(200);
}
if (!ready) { console.error('服务未启动'); srv.kill(); process.exit(1); }

async function makeBrowser(cdpPort, tag) {
  const edge = spawn(EDGE, [
    '--headless=new', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + cdpPort, '--remote-allow-origins=*',
    '--user-data-dir=' + CACHE + '/cdp-lobby-' + tag,
    '--disable-gpu-sandbox', '--use-gl=angle', '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader', '--hide-scrollbars',
    '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--disable-background-timer-throttling',
    '--window-size=1280,720', '--disable-features=Translate', 'about:blank'
  ], { stdio: 'ignore', detached: false });

  let tab = null;
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch('http://127.0.0.1:' + cdpPort + '/json/list');
      tab = (await r.json()).find(x => x.type === 'page');
      if (tab) break;
    } catch (_) {}
    await sleep(250);
  }
  if (!tab) throw new Error('CDP 未就绪');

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
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });

  const evaluate = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const navigate = url => send('Page.navigate', { url });
  const key = (type, code, vk) => send('Input.dispatchKeyEvent', {
    type: type, key: code === 'Escape' ? 'Escape' : code, code: code,
    windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk
  });
  return { edge, ws, send, evaluate, navigate, key, errors };
}

async function waitFor(br, expr, pred, timeoutMs) {
  const end = Date.now() + (timeoutMs || 20000);
  let last = null;
  while (Date.now() < end) {
    try { last = await br.evaluate(expr); if (pred(last)) return { ok: true, value: last }; } catch (_) {}
    await sleep(250);
  }
  return { ok: false, value: last };
}

// 大厅健康度：对手卡可见 + 部署按钮回到默认流程 + 无遗留横幅
const LOBBY = '(function(){ var g = document.getElementById("oppgrid"), d = document.getElementById("deploybtn");'
  + ' return { st: window.__section07.state,'
  + ' boot: document.getElementById("bootscreen").classList.contains("on"),'
  + ' grid: g.style.display, cards: g.querySelectorAll(".opt").length,'
  + ' deploy: d.textContent, disabled: d.disabled, hasHandler: typeof d.onclick === "function",'
  + ' note: document.getElementById("oppnote").textContent,'
  + ' spec: document.getElementById("specHud").classList.contains("on"),'
  + ' banner: document.getElementById("duelGuestBanner").classList.contains("on"),'
  + ' over: document.getElementById("deathscreen").classList.contains("on"),'
  + ' pause: document.getElementById("pausescreen").classList.contains("on"),'
  + ' url: location.search }; })()';

const lobbyOk = v => v && v.st === 'boot' && v.boot === true &&
  v.grid !== 'none' && v.cards === 5 && v.deploy === '部署' && v.disabled === false &&
  v.hasHandler === true && v.spec === false && v.banner === false && v.over === false;

const waitReady = async (br) => waitFor(br, '(function(){ var b=document.getElementById("deploybtn");'
  + ' return { d: b && b.disabled }; })()', x => x && x.d === false, 45000);

let A;
try {
  A = await makeBrowser(9446, 'lobby');

  /* ================= 1. 清剿战：暂停 → 返回大厅 ================= */
  await A.navigate(BASE + '/index.html?q=low');
  let r = await waitReady(A);
  check('大厅启动完成', r.ok);
  let v0 = await A.evaluate(LOBBY);
  check('初始大厅：五张对手卡 + 部署按钮', lobbyOk(v0), v0.cards + ' 张 · ' + v0.deploy);

  await A.evaluate('document.querySelector(".opt[data-opp=engine]").click()');
  await A.evaluate('document.getElementById("deploybtn").click()');
  r = await waitFor(A, 'window.__section07.state', x => x === 'playing', 30000);
  check('清剿战进入战场', r.ok);

  await A.key('keyDown', 'Escape', 27);
  await A.key('keyUp', 'Escape', 27);
  r = await waitFor(A, '(function(){ var p=document.getElementById("pausescreen");'
    + ' return { on: p.classList.contains("on"), st: window.__section07.state,'
    + ' restart: document.getElementById("restartbtn").style.display,'
    + ' lobby: document.getElementById("lobbybtn").textContent }; })()',
    x => x && x.on === true, 8000);
  check('ESC 暂停并出现「返回大厅」', r.ok && /返回大厅/.test(r.value.lobby), r.ok ? r.value.lobby : '超时');
  check('清剿战保留「重开任务」', r.ok && r.value.restart !== 'none');

  await A.evaluate('document.getElementById("lobbybtn").click()');
  r = await waitFor(A, LOBBY, lobbyOk, 12000);
  check('暂停页「返回大厅」回到干净大厅', r.ok, r.ok ? '' : JSON.stringify(r.value));
  check('返回后对手卡可再次选择', r.ok && r.value.cards === 5 && r.value.grid !== 'none');
  check('返回后提示语复位为选卡提示', r.ok && /已选/.test(r.value.note), r.ok ? r.value.note : '');

  /* ================= 2. 暂停页 ESC 再按一次回到游戏 ================= */
  await A.evaluate('document.getElementById("deploybtn").click()');
  await waitFor(A, 'window.__section07.state', x => x === 'playing', 30000);
  await A.key('keyDown', 'Escape', 27); await A.key('keyUp', 'Escape', 27);
  await waitFor(A, 'window.__section07.state', x => x === 'paused', 8000);
  await A.key('keyDown', 'Escape', 27); await A.key('keyUp', 'Escape', 27);
  r = await waitFor(A, '(function(){ return { st: window.__section07.state,'
    + ' on: document.getElementById("pausescreen").classList.contains("on") }; })()',
    x => x && x.st === 'playing' && x.on === false, 8000);
  check('暂停后 ESC 可继续（不必点按钮）', r.ok, r.ok ? r.value.st : '超时');
  await A.evaluate('document.getElementById("lobbybtn").click()');
  await waitFor(A, LOBBY, lobbyOk, 12000);

  /* ================= 3. 观战：大厅进入 → ESC 退出 ================= */
  await A.evaluate('document.querySelector(".opt[data-opp=auto-duel]").click()');
  await A.evaluate('document.getElementById("deploybtn").click()');
  await waitFor(A, 'document.getElementById("autoPick").classList.contains("on")', x => x === true, 15000);
  await A.evaluate('document.querySelector(".opl[data-seat=red][data-src=engine]").click()');
  await A.evaluate('document.querySelector(".opl[data-seat=blue][data-src=engine]").click()');
  r = await waitFor(A, 'document.getElementById("inviteStart").disabled', x => x === false, 20000);
  await A.evaluate('document.getElementById("inviteStart").click()');
  r = await waitFor(A, 'window.__section07.state', x => x === 'spectate', 30000);
  check('进入 AI 对 AI 观战', r.ok);

  await A.key('keyDown', 'Escape', 27); await A.key('keyUp', 'Escape', 27);
  r = await waitFor(A, LOBBY, lobbyOk, 15000);
  check('观战中 ESC 直接退回大厅', r.ok, r.ok ? '' : JSON.stringify(r.value));
  check('退出观战后观战 HUD 已关闭', r.ok && r.value.spec === false);

  /* ================= 4. 观战直达链接 → 退出 → 大厅复原 ================= */
  const room = await (await fetch(BASE + '/api/auto-duel', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ red_kind: 'engine', blue_kind: 'engine', colliders: [], duration_sec: 120 })
  })).json();
  await A.navigate(BASE + '/index.html?q=low&spectate=' + room.match_id);
  r = await waitReady(A);
  const direct = await A.evaluate(LOBBY);
  check('直达观战链接：大厅让位给观战入口', direct.over === false && /观战/.test(direct.deploy), direct.deploy);

  await A.evaluate('document.getElementById("deploybtn").click()');
  await waitFor(A, 'window.__section07.state', x => x === 'spectate', 30000);
  await A.evaluate('document.getElementById("specExit").click()');
  r = await waitFor(A, LOBBY, lobbyOk, 15000);
  check('直达观战退出后对手卡全部恢复', r.ok && r.value.cards === 5 && r.value.grid !== 'none',
    r.ok ? r.value.cards + ' 张' : JSON.stringify(r.value));
  check('直达观战退出后 URL 已清掉 spectate 参数', r.ok && !/spectate=/.test(r.value.url), r.ok ? r.value.url : '');
  check('直达观战退出后「部署」回到选卡流程', r.ok && r.value.deploy === '部署');

  /* ================= 5. 双人对局结算 → 返回大厅 ================= */
  const room2 = await (await fetch(BASE + '/api/duel', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ host_name: '我', guest_kind: 'human', guest_name: '朋友' })
  })).json();
  const mid = room2.match_id, hostKey = room2.host_key;
  const guestKey = new URL(room2.guest_entry_url).pathname.split('/')[4];

  // 以红方席位加载（房主凭证），验证结算页与返回大厅
  await A.navigate(BASE + '/index.html?q=low&duel=' + mid + '&seat=red&k=' + hostKey);
  r = await waitReady(A);
  check('席位链接可加载为对战身份', r.ok);
  await A.evaluate('document.getElementById("deploybtn").click()');
  r = await waitFor(A, 'window.__section07.state', x => x === 'playing', 30000);
  check('席位身份进入对决', r.ok);

  // 蓝方席位必须先上报位姿入座，对局才会转 live（否则命中会被拒）
  const pose = (seat, key, x, z) => fetch(BASE + '/api/duel/' + mid + '/pose', {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ seat: seat, key: key, since: 0, pose: { x: x, z: z, y: 1.7, yaw: .4, firing: false } })
  }).then(q => q.json());
  await pose('red', hostKey, 0, 9.2);
  const pv = await pose('blue', guestKey, 2.4, -7.6);
  check('双席位入座后对局转 live', pv.status === 'live', pv.status);

  // 蓝方（HTTP 模拟）连打三枪把红方打倒
  const hit = (damage, rid) => fetch(BASE + '/api/duel/' + mid + '/event', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ seat: 'blue', key: guestKey, type: 'hit', damage: damage, request_id: rid })
  }).then(q => q.json());
  await hit(34, 'lobby_h1'); await hit(34, 'lobby_h2');
  const last = await hit(40, 'lobby_h3');
  check('对局被服务端裁定终局', last.status === 'resolved', '胜方 ' + last.winner);

  r = await waitFor(A, '(function(){ var d = document.getElementById("deathscreen");'
    + ' return { on: d.classList.contains("on"), st: window.__section07.state,'
    + ' again: document.getElementById("againbtn").textContent,'
    + ' lobby: document.getElementById("lobbyendbtn").style.display }; })()',
    x => x && x.on === true, 25000);
  check('结算页出现', r.ok);
  check('对决结算页主按钮即「返回大厅」', r.ok && /返回大厅/.test(r.value.again), r.ok ? r.value.again : '超时');

  await A.evaluate('document.getElementById("againbtn").click()');
  r = await waitFor(A, LOBBY, lobbyOk, 15000);
  check('结算后返回大厅且对手卡复原', r.ok, r.ok ? '' : JSON.stringify(r.value));
  check('结算后 URL 已清掉 duel 参数', r.ok && !/duel=/.test(r.value.url), r.ok ? r.value.url : '');

  /* ================= 6. 返回大厅后仍可换玩法开新局 ================= */
  await A.evaluate('document.querySelector(".opt[data-opp=auto-duel]").click()');
  const note = await A.evaluate('document.getElementById("oppnote").textContent');
  check('返回大厅后可切换玩法（换成 AI 对 AI）', /观战/.test(note), note);
  await A.evaluate('document.querySelector(".opt[data-opp=engine]").click()');
  await A.evaluate('document.getElementById("deploybtn").click()');
  r = await waitFor(A, 'window.__section07.state', x => x === 'playing', 30000);
  check('返回大厅后可立即用另一种玩法开局', r.ok);

  /* ================= 6b. 邀请页返回要注销房间 ================= */
  await A.evaluate('document.querySelector(".opt[data-opp=agent]").click()');
  await A.evaluate('document.getElementById("deploybtn").click()');
  r = await waitFor(A, 'document.getElementById("inviteEntry").textContent',
    x => x && x.indexOf("/agent/m_") !== -1, 25000);
  const inviteId = r.ok ? new URL(r.value).pathname.split("/")[2] : null;
  check('邀请页生成房间', !!inviteId, inviteId || '超时');
  const beforeClose = inviteId
    ? (await fetch(BASE + '/api/matches/' + inviteId + '/status')).status : 0;
  check('返回前房间存在（status 200）', beforeClose === 200, 'HTTP ' + beforeClose);
  await A.evaluate('document.getElementById("inviteBack").click()');
  await sleep(1500);
  const afterClose = inviteId
    ? (await fetch(BASE + '/api/matches/' + inviteId + '/status')).status : 0;
  check('邀请页返回后房间已注销（status 404，不等 TTL）', afterClose === 404, 'HTTP ' + afterClose);

  /* ================= 7. 失效链接不得把玩家困死 ================= */
  await A.navigate(BASE + '/index.html?q=low&duel=d_bogus123&seat=blue&k=' + 'a'.repeat(64));
  await waitReady(A);
  await A.evaluate('document.getElementById("deploybtn").click()');
  r = await waitFor(A, LOBBY, x => lobbyOk(x) && /无法加入/.test(x.note || ''), 20000);
  check('失效客端链接：自动退回大厅并说明原因', r.ok, r.ok ? r.value.note : JSON.stringify(r.value));
  check('失效客端链接：对手卡已恢复可选', r.ok && r.value.cards === 5 && r.value.grid !== 'none');

  await A.navigate(BASE + '/index.html?q=low&spectate=m_notexist');
  await waitReady(A);
  await A.evaluate('document.getElementById("deploybtn").click()');
  r = await waitFor(A, '(function(){ return { st: window.__section07.state,'
    + ' banner: document.getElementById("specBanner").classList.contains("on"),'
    + ' title: document.getElementById("specBannerTitle").textContent,'
    + ' msg: document.getElementById("specBannerMsg").textContent,'
    + ' exit: document.getElementById("specExit").textContent }; })()',
    x => x && x.banner === true, 20000);
  check('失效观战链接：明确提示观战中断', r.ok && /观战/.test(r.value.title) && /无法读取/.test(r.value.msg),
    r.ok ? r.value.title + ' · ' + r.value.msg : '超时');
  await A.evaluate('document.getElementById("specExit").click()');
  r = await waitFor(A, LOBBY, lobbyOk, 15000);
  check('失效观战退出后回到可用大厅', r.ok, r.ok ? '' : JSON.stringify(r.value));

  check('全流程零控制台错误', A.errors.length === 0, A.errors.slice(0, 3).join(' | ') || '0');

} catch (err) {
  check('脚本执行无异常', false, (err && err.stack) || String(err));
} finally {
  try { A && A.ws.close(); } catch (_) {}
  try { A && A.edge.kill(); } catch (_) {}
  srv.kill();
}

console.log('\n===== 大厅闭环验收 ' + pass + '/' + (pass + fail) + ' 通过，' + fail + ' 失败 =====');
setTimeout(() => process.exit(fail ? 1 : 0), 300);
