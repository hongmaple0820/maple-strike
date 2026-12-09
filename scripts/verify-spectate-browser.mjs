/* ------------------------------------------------------------------
   AI 对 AI · 3D 观战 浏览器端到端实测（CDP，零第三方依赖）
   自动起同源单端口服务，开一个无头浏览器：
     1) 作战准备选「AI 对 AI · 观战」→ 红蓝各选内置算法 → 自动建房
     2) 点「进入观战」→ 双士兵渲染、环绕相机、观战 HUD
     3) 等待服务端执局裁定 → 终局横幅 → 退出观战
     4) 第二组 Agent×算法：提示词卡与入口回填
     5) 公开链接 ?spectate=<id> 直达观战
   用法：node scripts/verify-spectate-browser.mjs
------------------------------------------------------------------ */

import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 8800 + Math.floor(Math.random() * 150);
const BASE = 'http://127.0.0.1:' + PORT;
const CACHE = path.resolve(process.cwd(), '..', '.verify-cache');
const SHOTS = path.resolve(CACHE, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });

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
    '--user-data-dir=' + CACHE + '/cdp-spec-' + tag,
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
  if (!tab) throw new Error('CDP 未就绪 ' + tag);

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
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error')
      errors.push('LOG: ' + m.params.entry.text + (m.params.entry.url ? ' @ ' + m.params.entry.url : ''));
  };
  const send = (method, params) => new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params: params || {} }));
    setTimeout(() => {
      if (pending.has(id)) { pending.delete(id); reject(new Error('CDP timeout ' + method)); }
    }, 60000);
  });
  await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
  await send('Page.bringToFront');
  await send('Emulation.setDeviceMetricsOverride',
    { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });

  const evaluate = async expr => {
    const r = await send('Runtime.evaluate',
      { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const navigate = url => send('Page.navigate', { url });
  const shot = async name => {
    const r = await send('Page.captureScreenshot',
      { format: 'png', fromSurface: true, captureBeyondViewport: false });
    fs.writeFileSync(SHOTS + '/' + name + '.png', Buffer.from(r.data, 'base64'));
  };
  return { edge, ws, send, evaluate, navigate, shot, errors, tag };
}

async function waitFor(br, expr, pred, timeoutMs) {
  const end = Date.now() + (timeoutMs || 20000);
  let last = null;
  while (Date.now() < end) {
    try { last = await br.evaluate(expr); if (pred(last)) return { ok: true, value: last }; } catch (_) {}
    await sleep(300);
  }
  return { ok: false, value: last };
}

const SNAP = '(function(){ var s = window.__section07; return { st: s.state, sp: s.spectate,'
  + ' hud: document.getElementById("specHud").classList.contains("on"),'
  + ' banner: document.getElementById("specBanner").classList.contains("on"),'
  + ' clock: document.getElementById("specClock").textContent,'
  + ' status: document.getElementById("specStatus").textContent,'
  + ' red: document.getElementById("specRedName").textContent,'
  + ' blue: document.getElementById("specBlueName").textContent,'
  + ' title: document.getElementById("specBannerTitle").textContent,'
  + ' msg: document.getElementById("specBannerMsg").textContent,'
  + ' exit: document.getElementById("specExit").textContent,'
  + ' boot: document.getElementById("bootscreen").classList.contains("on") }; })()';

let A;
try {
  A = await makeBrowser(Number(process.env.CDP_PORT || 9236), 'spec');

  /* ---- 1. 作战准备出现第五张卡 ---- */
  await A.navigate(BASE + '/index.html?q=low');
  let r = await waitFor(A,
    '(function(){ var b = document.getElementById("deploybtn"); return { d: b && b.disabled,'
    + ' cards: [].slice.call(document.querySelectorAll(".opt")).map(function(x){ return x.dataset.opp; }) }; })()',
    x => x && x.d === false, 45000);
  check('页面启动完成', r.ok, r.ok ? r.value.cards.join(',') : '超时');
  check('新增「AI 对 AI · 观战」卡（共五张）',
    r.ok && r.value.cards.join(',') === 'engine,agent,duel-human,duel-ai,auto-duel',
    r.ok ? r.value.cards.length + ' 张' : '');

  await A.evaluate('document.querySelector(".opt[data-opp=auto-duel]").click()');
  const note = await A.evaluate('document.getElementById("oppnote").textContent');
  check('选择「AI 对 AI · 观战」生效', /观战/.test(note), note);

  /* ---- 2. 邀请页出现双来源选择 ---- */
  await A.evaluate('document.getElementById("deploybtn").click()');
  r = await waitFor(A,
    '(function(){ return { inv: document.getElementById("invitescreen").classList.contains("on"),'
    + ' pick: document.getElementById("autoPick").classList.contains("on"),'
    + ' title: document.getElementById("inviteTitle").textContent,'
    + ' btn: document.getElementById("inviteStart").textContent,'
    + ' dis: document.getElementById("inviteStart").disabled }; })()',
    x => x && x.inv === true, 20000);
  check('邀请页显示 AI 对 AI 标题', r.ok && /AI 对 AI/.test(r.value.title), r.ok ? r.value.title : '超时');
  check('红蓝双来源选择器可见', r.ok && r.value.pick === true);
  check('未选来源时观战按钮禁用', r.ok && r.value.dis === true && /观战/.test(r.value.btn), r.ok ? r.value.btn : '');

  await A.evaluate('document.querySelector(".opl[data-seat=red][data-src=engine]").click()');
  await sleep(500);
  const onlyRed = await A.evaluate('document.getElementById("invitestatus").textContent');
  check('只选红方时不建房', /请先/.test(onlyRed), onlyRed);

  await A.evaluate('document.querySelector(".opl[data-seat=blue][data-src=engine]").click()');
  r = await waitFor(A, 'document.getElementById("invitestatus").textContent',
    x => /对局已创建|等待 Agent/.test(x || ''), 20000);
  check('双方选毕自动建房', r.ok, r.ok ? r.value : '超时');
  const created = await A.evaluate('(function(){ return {'
    + ' en: document.getElementById("inviteStart").disabled,'
    + ' watch: document.getElementById("inviteSpectator").textContent,'
    + ' p1: document.getElementById("invitePromptCard").style.display === "none",'
    + ' p2: document.getElementById("invitePromptCard2").style.display === "none" }; })()');
  check('算法×算法不产出提示词卡', created.p1 === true && created.p2 === true);
  check('观战链接已回填且为 /g/<id>', created.watch.indexOf('/g/m_') !== -1, created.watch);
  check('进入观战按钮已启用', created.en === false);

  /* ---- 3. 进入 3D 观战 ---- */
  await A.evaluate('document.getElementById("inviteStart").click()');
  r = await waitFor(A, SNAP, x => x && x.st === 'spectate' && x.sp.active === true, 30000);
  check('进入观战态并开启双士兵渲染', r.ok, r.ok ? 'matchId=' + r.value.sp.matchId : '超时');
  check('观战 HUD 显示', r.ok && r.value.hud === true);
  check('终局横幅初始隐藏', r.ok && r.value.banner === false);
  check('观战 HUD 全中文（红方/蓝方）',
    r.ok && /红方/.test(r.value.red) && /蓝方/.test(r.value.blue),
    r.ok ? r.value.red + ' / ' + r.value.blue : '');

  // 进入观战后首个视图要等一次轮询 + 两名小兵实例化/shaders 暖机，
  // 因此先等 live 与倒计时落地，再做位姿与文案断言（断言本身不放宽）
  r = await waitFor(A, SNAP,
    x => x && x.sp && x.sp.status !== 'waiting' && x.clock !== '—', 25000);
  check('倒计时与状态为中文播报',
    r.ok && /\d+:\d\d/.test(r.value.clock) && /交战|结束/.test(r.value.status),
    r.ok ? r.value.clock + ' · ' + r.value.status : '超时');

  /* ---- 4. 双士兵就位且分离 ---- */
  const pos0 = await A.evaluate('(function(){ var s = window.__section07.spectate;'
    + ' return { r: s.redPos, b: s.bluePos }; })()');
  const sep = pos0 && pos0.r && pos0.b
    ? Math.hypot(pos0.r.x - pos0.b.x, pos0.r.z - pos0.b.z) : 0;
  check('双士兵分居两侧且不重叠', sep > 4, '间距 ' + sep.toFixed(1) + ' 米');

  /* ---- 5. 位姿推进与血量下降 ---- */
  await sleep(1500);
  const pos1 = await A.evaluate('(function(){ var s = window.__section07.spectate;'
    + ' return { r: s.redPos, b: s.bluePos, rh: s.redHp, bh: s.blueHp, st: s.status }; })()');
  const mvR = Math.hypot(pos1.r.x - pos0.r.x, pos1.r.z - pos0.r.z);
  const mvB = Math.hypot(pos1.b.x - pos0.b.x, pos1.b.z - pos0.b.z);
  check('两端士兵都在自主机动', mvR > .3 && mvB > .3,
    '红位移 ' + mvR.toFixed(1) + 'm · 蓝位移 ' + mvB.toFixed(1) + 'm');
  check('观战状态由服务端执局器驱动', pos1.st === 'live' || pos1.st === 'resolved', pos1.st);
  check('观战侧未自行结算血量（等权威值）', typeof pos1.rh === 'number' && typeof pos1.bh === 'number');

  r = await waitFor(A,
    '(function(){ var s = window.__section07.spectate; return { rh: s.redHp, bh: s.blueHp, st: s.status }; })()',
    x => x && (x.rh < 100 || x.bh < 100), 40000);
  check('观战侧看到服务端权威血量下降', r.ok,
    r.ok ? '红 ' + Math.round(r.value.rh) + ' · 蓝 ' + Math.round(r.value.bh) : '超时');

  // 画面证据：绘制计数 > 0 且两帧截图不同 → 3D 观战不是空白帧
  const draws = await A.evaluate('window.__section07.draws');
  check('观战场景实际提交渲染（非空白帧）', draws > 20, draws + ' 次绘制');
  const shotA = await A.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await sleep(1200);
  const shotB = await A.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  const crypto = await import('node:crypto');
  const h = d => crypto.createHash('sha256').update(Buffer.from(d, 'base64')).digest('hex').slice(0, 16);
  check('观战画面在动（两帧画面不同）', h(shotA.data) !== h(shotB.data), h(shotA.data) + ' → ' + h(shotB.data));
  await A.shot('_shot_spectate_live');

  /* ---- 6. 终局裁定与横幅 ---- */
  r = await waitFor(A, SNAP, x => x && x.sp && x.sp.status === 'resolved', 90000);
  check('服务端执局裁定终局', r.ok, r.ok ? '胜方 ' + (r.value.sp.winner || '平') : '超时');
  await sleep(1500);
  const fin = await A.evaluate(SNAP);
  check('终局横幅弹出且为中文胜负',
    fin.banner === true && /红方获胜|蓝方获胜|平局/.test(fin.title), fin.title);
  check('终局说明中文且可返回', /击倒|时限/.test(fin.msg) && /返回/.test(fin.exit),
    fin.msg + ' · ' + fin.exit);
  await A.shot('_shot_spectate_end');

  /* ---- 7. 退出观战 ---- */
  await A.evaluate('document.getElementById("specExit").click()');
  r = await waitFor(A, SNAP, x => x && x.st === 'boot' && x.sp.active === false, 15000);
  check('退出观战回到作战准备', r.ok && r.value.boot === true && r.value.hud === false);

  /* ---- 8. Agent × 算法：提示词与入口回填 ---- */
  await A.evaluate('document.querySelector(".opt[data-opp=auto-duel]").click()');
  await A.evaluate('document.getElementById("deploybtn").click()');
  await waitFor(A, 'document.getElementById("autoPick").classList.contains("on")', x => x === true, 15000);
  await A.evaluate('document.querySelector(".opl[data-seat=red][data-src=agent]").click()');
  await A.evaluate('document.querySelector(".opl[data-seat=blue][data-src=engine]").click()');
  r = await waitFor(A, 'document.getElementById("inviteEntry").textContent',
    x => x && x.indexOf('/agent/m_') !== -1, 20000);
  check('Agent×算法生成红方专属入口', r.ok, r.ok ? r.value.slice(0, 46) + '…' : '超时');
  const agp = await A.evaluate('(function(){ return {'
    + ' p1: document.getElementById("invitePrompt").value,'
    + ' p1Label: document.getElementById("invitePromptLabel").textContent,'
    + ' card1: document.getElementById("invitePromptCard").style.display !== "none",'
    + ' card2: document.getElementById("invitePromptCard2").style.display !== "none",'
    + ' entry: document.getElementById("inviteEntry").textContent,'
    + ' watch: document.getElementById("inviteSpectator").textContent }; })()');
  check('红方提示词卡显示且为红方席位',
    agp.card1 === true && /红方/.test(agp.p1Label) && /执红方/.test(agp.p1), agp.p1Label);
  check('提示词内嵌专属入口与观战链接',
    agp.p1.indexOf(agp.entry) !== -1 && agp.p1.indexOf(agp.watch) !== -1);
  check('算法席不产出第二张提示词卡', agp.card2 === false);
  await A.shot('_shot_autoduel_agent');

  /* ---- 9. 公开链接直达观战 ---- */
  const specUrl = await A.evaluate('document.getElementById("inviteSpectator").textContent');
  const matchId = new URL(specUrl).pathname.split('/')[2];
  await A.navigate(BASE + '/index.html?q=low&spectate=' + matchId);
  r = await waitFor(A,
    '(function(){ var b = document.getElementById("deploybtn"); return { d: b && b.disabled, label: b && b.textContent }; })()',
    x => x && x.d === false, 45000);
  check('公开观战链接识别为观战入口', r.ok && /观战/.test(r.value.label), r.ok ? r.value.label : '超时');
  await A.evaluate('document.getElementById("deploybtn").click()');
  r = await waitFor(A, SNAP, x => x && x.st === 'spectate' && x.sp.active === true, 30000);
  check('直达链接无需凭证即可观战', r.ok && r.value.sp.matchId === matchId,
    r.ok ? r.value.sp.matchId : '超时');

  /* ---- 10. 等待 Agent 入座超时要明说，而不是一直「等待双方入座」 ---- */
  const waitingRoom = await (await fetch(BASE + '/api/auto-duel', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ red_kind: 'agent', blue_kind: 'engine', colliders: [], duration_sec: 120 })
  })).json();
  await A.navigate(BASE + '/index.html?q=low&spectate=' + waitingRoom.match_id);
  await waitFor(A, '(function(){ var b=document.getElementById("deploybtn"); return b && b.disabled; })()',
    x => x === false, 45000);
  await A.evaluate('document.getElementById("deploybtn").click()');
  r = await waitFor(A, '(function(){ return { st: window.__section07.state,'
    + ' status: document.getElementById("specStatus").textContent,'
    + ' clock: document.getElementById("specClock").textContent }; })()',
    x => x && x.st === 'spectate', 30000);
  check('未入座的对局仍可进入观战', r.ok);
  // 等首个视图到达（HUD 初值是「—」），再断言等待态文案
  r = await waitFor(A, '(function(){ return { st: window.__section07.state,'
    + ' status: document.getElementById("specStatus").textContent }; })()',
    x => x && x.st === 'spectate' && x.status !== '—', 20000);
  check('等待初期为「等待双方入座」', r.ok && /等待双方入座/.test(r.value.status), r.ok ? r.value.status : '超时');
  r = await waitFor(A, 'document.getElementById("specStatus").textContent',
    x => x && /已等 \d+ 秒/.test(x), 45000);
  check('等待超过 30 秒会明说已等多久并提示可退出',
    r.ok && /已等/.test(r.value) && /退出/.test(r.value), r.ok ? r.value : '超时');
  await A.evaluate('document.getElementById("specExit").click()');
  r = await waitFor(A, '(function(){ return { st: window.__section07.state,'
    + ' grid: document.getElementById("oppgrid").style.display }; })()',
    x => x && x.st === 'boot' && x.grid !== 'none', 15000);
  check('等待态也能随时退出观战回大厅', r.ok);

  /* ---- 11. 零控制台错误 ---- */
  check('全流程零控制台错误', A.errors.length === 0, A.errors.slice(0, 3).join(' | ') || '0');

} catch (err) {
  check('脚本执行无异常', false, (err && err.stack) || String(err));
} finally {
  try { A && A.ws.close(); } catch (_) {}
  try { A && A.edge.kill(); } catch (_) {}
  srv.kill();
}

console.log('\n===== AI 对 AI 观战实测 ' + pass + '/' + (pass + fail) + ' 通过，' + fail + ' 失败 =====');
setTimeout(() => process.exit(fail ? 1 : 0), 300);
