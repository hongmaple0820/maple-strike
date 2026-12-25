/* ------------------------------------------------------------------
   清剿战「胜利」路径端到端实测（CDP，零第三方依赖）
   真打，不造假：授予指针锁 → 自动瞄准最近无人机 → 持续射击，
   直到 6 架全灭触发胜利结算，再验证结算文案与「返回大厅」。
   用法：node scripts/verify-clear-win-browser.mjs
------------------------------------------------------------------ */

import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 8880 + Math.floor(Math.random() * 90);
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

const EDGE_ARGS = [
  '--headless=new', '--no-first-run', '--no-default-browser-check',
  '--remote-debugging-port=9436', '--remote-allow-origins=*',
  '--user-data-dir=' + CACHE + '/cdp-clearwin',
  '--disable-gpu-sandbox', '--use-gl=angle', '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader', '--hide-scrollbars',
  '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
  '--disable-background-timer-throttling',
  '--window-size=1280,720', '--disable-features=Translate', 'about:blank'
];
const edge = spawn(EDGE, EDGE_ARGS, { stdio: 'ignore', detached: false });

let tab = null;
for (let i = 0; i < 60; i++) {
  try {
    const r = await fetch('http://127.0.0.1:9436/json/list');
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
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });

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

const SNAP = '(function(){ var s = window.__section07; return { state: s.state,'
  + ' kills: s.player.kills, alive: s.player.alive, ammo: s.player.ammo,'
  + ' x: s.player.x, z: s.player.z, yaw: s.player.yaw, pitch: s.player.pitch,'
  + ' enemies: s.enemies }; })()';

// 与游戏内一致：yaw 由 movementX 驱动，pitch 由 movementY 驱动，系数 0.00205
const SENS = 0.00205;
const norm = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

try {
  await send('Page.navigate', { url: BASE + '/index.html?q=low' });
  let r = await waitFor('(function(){ var b=document.getElementById("deploybtn"); return b && b.disabled; })()',
    x => x === false, 45000);
  check('大厅就绪', r.ok);

  // 清掉上一轮可能残留的邀约冷却键（1 天内不重复出现 / 30 天静默），保证脚本可重复运行
  await evaluate('(function(){ try { localStorage.removeItem("maplestrike.star.invite"); localStorage.removeItem("maplestrike.star.invite.off"); } catch(_){} return 1; })()');

  await evaluate('document.querySelector(".opt[data-opp=engine]").click()');
  await evaluate('document.getElementById("deploybtn").click()');
  r = await waitFor('window.__section07.state', x => x === 'playing', 30000);
  check('进入清剿战战场', r.ok);

  // 授予指针锁（userGesture 让 requestPointerLock 生效），否则无法转动视角
  await evaluate('(function(){ var p=document.getElementById("gl").requestPointerLock(); if(p&&p.catch)p.catch(function(){}); return 1; })()');
  await sleep(900);
  const locked = await evaluate('document.pointerLockElement ? document.pointerLockElement.id : null');
  check('指针锁已授予（真实视角控制）', locked === 'gl', String(locked));

  const seen0 = await evaluate(SNAP);
  check('诊断快照可见敌人列表', Array.isArray(seen0.enemies) && seen0.enemies.length > 0,
    (seen0.enemies || []).length + ' 架');

  /* 按住开火 + 页面内自动瞄准（setInterval 16ms，不经过 CDP 往返）。
     软件渲染（SwiftShader）下主线程很忙，CDP evaluate 每轮要 ~1s：视角还没转到无人机，
     它已经飞走、护盾也回满了，才会出现「玩家被击落 / 六杀超时」的时序抖动。
     放到页面里跑既保留了真实的鼠标事件与射击判定，又能以 ~60Hz 稳定跟枪。 */
  await evaluate(`(function(){
    var SENS = 0.00205;
    var norm = function(a){ while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
    var ctl = { running: true, dead: false, maxKills: 0, ticks: 0 };
    window.__cwAuto = ctl;
    var timer = setInterval(function(){
      if (!ctl.running) { clearInterval(timer); return; }
      var s = window.__section07;
      if (!s) return;
      if (s.state !== 'playing') { ctl.running = false; clearInterval(timer); return; }
      var p = s.player;
      if (!p.alive) { ctl.dead = true; ctl.running = false; clearInterval(timer); return; }
      if (p.kills > ctl.maxKills) ctl.maxKills = p.kills;
      ctl.ticks++;
      var alive = (s.enemies || []).filter(function(e){ return e.alive; });
      if (!alive.length) return;
      var best = null, bd = 1e9;
      for (var i = 0; i < alive.length; i++) {
        var e = alive[i];
        var d = Math.hypot(e.x - p.x, e.z - p.z);
        if (d < bd) { bd = d; best = e; }
      }
      var dx = best.x - p.x, dz = best.z - p.z, dy = best.y - 1.70;   // 眼高 1.70
      var targetYaw = Math.atan2(-dx, -dz);
      var targetPitch = Math.atan2(dy, Math.hypot(dx, dz));
      var needX = -norm(targetYaw - p.yaw) / SENS;
      var needY = -(targetPitch - p.pitch) / SENS;
      // 单次事件超过 95px 会被视角逻辑截断，拆成多段发
      for (var n = 0; n < 8 && (Math.abs(needX) > 0.5 || Math.abs(needY) > 0.5); n++) {
        var mx = Math.max(-90, Math.min(90, needX));
        var my = Math.max(-90, Math.min(90, needY));
        window.dispatchEvent(new MouseEvent('mousemove', { movementX: mx, movementY: my, bubbles: true }));
        needX -= mx; needY -= my;
      }
    }, 16);
    return 1;
  })()`);
  await evaluate('document.getElementById("gl").dispatchEvent(new MouseEvent("mousedown",{button:0,bubbles:true}))');
  let dead = false, kills = 0, ticks = 0, lastKills = 0;
  const t0 = Date.now();
  while (Date.now() - t0 < 180000) {
    const st = await evaluate('(function(){ var s=window.__section07, a=window.__cwAuto;'
      + ' return { state: s.state, kills: s.player.kills, alive: s.player.alive, hp: s.player.hp,'
      + ' dead: !!(a && a.dead), ticks: a ? a.ticks : 0 }; })()');
    kills = st.kills;
    ticks = st.ticks;
    if (kills > lastKills) { console.log('  · 已击落 ' + kills + '/6（' + ((Date.now() - t0) / 1000).toFixed(1) + 's）'); lastKills = kills; }
    if (st.state !== 'playing') break;
    if (!st.alive || st.dead) { dead = true; break; }
    if (kills >= 6) break;
    await sleep(300);
  }
  await evaluate('document.getElementById("gl").dispatchEvent(new MouseEvent("mouseup",{button:0,bubbles:true}))');

  check('玩家未先阵亡（胜利路径可达）', !dead, dead ? '玩家被击落' : '存活');
  check('真打完六架无人机（服务端无关，纯前端击杀）', kills >= 6,
    kills + '/6 · 瞄准轮次 ' + ticks + ' · 用时 ' + ((Date.now() - t0) / 1000).toFixed(1) + 's');

  r = await waitFor('(function(){ var s=window.__section07; return { state: s.state,'
    + ' kicker: document.getElementById("endkicker").textContent,'
    + ' title: document.getElementById("endtitle").textContent,'
    + ' msg: document.getElementById("endmsg").textContent,'
    + ' again: document.getElementById("againbtn").textContent,'
    + ' lobby: document.getElementById("lobbyendbtn").style.display,'
    + ' over: document.getElementById("deathscreen").classList.contains("on") }; })()',
    x => x && x.state === 'over' && x.over === true, 20000);
  check('六杀后触发胜利结算', r.ok, r.ok ? r.value.state : '超时');
  check('胜利文案正确（任务完成 / 区域已肃清）',
    r.ok && /任务完成/.test(r.value.kicker) && /区域已肃清/.test(r.value.title),
    r.ok ? r.value.kicker + ' / ' + r.value.title : '');
  check('胜利结算提供重新部署与返回大厅',
    r.ok && /重新部署/.test(r.value.again) && r.value.lobby !== 'none',
    r.ok ? r.value.again + ' · lobby=' + (r.value.lobby || 'show') : '');

  /* 胜利结算的 Star 邀约：只在胜利出现、带仓库链接与实时星数占位，关闭后写入 30 天静默期 */
  const endStar = await evaluate(`(function(){
    var box = document.getElementById('endStarCta');
    if (!box) return { exists: false };
    var a = box.querySelector('.es-btn');
    var c = box.querySelector('[data-star-count]');
    var t = box.querySelector('.es-copy b');
    return { exists: true, href: a ? a.href : '', title: t ? t.textContent : '', count: c ? c.textContent : '' };
  })()`);
  check('胜利结算出现 Star 邀约（标题 + 仓库链接 + 实时星数占位）',
    endStar.exists && /github\.com\/[^/]+\/maple-strike/.test(endStar.href) &&
    (endStar.title || '').length > 4 && !!endStar.count, JSON.stringify(endStar));
  if (endStar.exists) {
    await evaluate('document.querySelector("#endStarCta .es-close").click()');
    const starClosed = await evaluate('({ slot: document.getElementById("endStarSlot").innerHTML, off: localStorage.getItem("maplestrike.star.invite.off") })');
    check('关闭 Star 邀约后 30 天内不再出现（写入静默期）',
      starClosed.slot === '' && !!starClosed.off && Number(starClosed.off) > Date.now(), JSON.stringify(starClosed));
  } else {
    check('关闭 Star 邀约后 30 天内不再出现（写入静默期）', false, '本局未胜利，邀约未出现（符合只在胜利出现的预期）');
  }

  await evaluate('document.getElementById("lobbyendbtn").click()');
  r = await waitFor('(function(){ var g=document.getElementById("oppgrid"); return { st: window.__section07.state,'
    + ' boot: document.getElementById("bootscreen").classList.contains("on"),'
    + ' grid: g.style.display, cards: g.querySelectorAll(".opt").length,'
    + ' deploy: document.getElementById("deploybtn").textContent }; })()',
    x => x && x.st === 'boot' && x.boot === true, 15000);
  check('胜利后返回大厅且对手卡复原',
    r.ok && r.value.grid !== 'none' && r.value.cards === 5 && r.value.deploy === '部署',
    r.ok ? r.value.cards + ' 张 · ' + r.value.deploy : '超时');

  check('全流程零控制台错误', errors.length === 0, errors.slice(0, 3).join(' | ') || '0');

} catch (err) {
  check('脚本执行无异常', false, (err && err.stack) || String(err));
} finally {
  try { ws.close(); } catch (_) {}
  try { edge.kill(); } catch (_) {}
  srv.kill();
}

console.log('\n===== 清剿战胜利路径 ' + pass + '/' + (pass + fail) + ' 通过，' + fail + ' 失败 =====');
setTimeout(() => process.exit(fail ? 1 : 0), 300);
