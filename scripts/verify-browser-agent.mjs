/* ------------------------------------------------------------------
   浏览器端 Agent 模式端到端实测（CDP，无第三方依赖）。
   真实点选「邀请 AI 对手」→ 生成凭证 → 外部 Agent 纯 GET 入座并提交意图
   → 断言浏览器把意图应用到被接管的无人机（HUD 可见）→ 截图。
   运行前二选一：
   · 分离模式：静态服务 8123 + 网关 8124 均在线（默认 URL 带 ?gw=）
   · 同源模式：PORT=8181 node server/standalone.mjs，传入不带 ?gw= 的 URL
   用法：GPU=1 node scripts/verify-browser-agent.mjs [url]
------------------------------------------------------------------ */

import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9224;
const OUT = process.cwd();
const CACHE = path.resolve(OUT, '..', '.verify-cache');
const SHOTS = path.resolve(CACHE, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });   // 验证产物不污染静态发布目录
const URL_ = process.argv[2] || 'http://127.0.0.1:8123/index.html?q=low&gw=http://127.0.0.1:8124';
const gpu = process.env.GPU === '1';
const glFlags = gpu
  ? ['--use-gl=angle', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist']
  : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

const edge = spawn(EDGE, [
  '--headless=new', '--no-first-run', '--no-default-browser-check',
  `--remote-debugging-port=${PORT}`, '--remote-allow-origins=*',
  `--user-data-dir=${CACHE}/cdp-agent${gpu ? '-gpu' : ''}`,
  '--disable-gpu-sandbox', ...glFlags, '--hide-scrollbars',
  // 防后台节流：否则无头标签页的 setInterval 被压到很低频率，
  // 「等待对手接入」这类 1.5s 轮询的断言会假失败
  '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
  '--disable-background-timer-throttling',
  '--window-size=1280,720', '--disable-features=Translate', 'about:blank'
], { stdio: 'ignore', detached: false });

const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
};

let seq = 0;
const pending = new Map();
const errors = [];
const send = (ws, method, params = {}) => {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error('CDP timeout ' + method)); } }, 60000);
  });
};

async function getTab() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const t = (await r.json()).find(x => x.type === 'page');
      if (t) return t;
    } catch (_) {}
    await sleep(250);
  }
  throw new Error('CDP 未就绪');
}

const tab = await getTab();
const ws = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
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
    errors.push('CONSOLE ' + m.params.type + ': ' + m.params.args.map(a => a.value ?? a.description ?? '').join(' '));
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error')
    errors.push('LOG: ' + m.params.entry.text);
};

await send(ws, 'Runtime.enable');
await send(ws, 'Log.enable');
await send(ws, 'Page.enable');
await send(ws, 'Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
await send(ws, 'Page.navigate', { url: URL_ });

const evaluate = async expr => {
  const r = await send(ws, 'Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const shot = async name => {
  const r = await send(ws, 'Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
  fs.writeFileSync(`${SHOTS}/${name}.png`, Buffer.from(r.data, 'base64'));
};

const httpJson = async u => {
  const x = new URL(u); x.searchParams.delete('view'); x.searchParams.append('view', 'json');
  const r = await fetch(x.toString(), { signal: AbortSignal.timeout(8000) });
  const txt = await r.text();
  let b; try { b = JSON.parse(txt); } catch { b = { _raw: txt.slice(0, 200) }; }
  return { status: r.status, body: b };
};

try {
  // 1. 启动
  let booted = false;
  for (let i = 0; i < 90; i++) {
    await sleep(500);
    const s = await evaluate(`(() => ({ d: document.getElementById('deploybtn')?.disabled,
      text: document.getElementById('bootload')?.textContent }))()`).catch(() => null);
    if (s && s.d === false) { booted = true; check('中文启动完成', true, s.text); break; }
  }
  if (!booted) check('中文启动完成', false, '超时');

  const ui = await evaluate(`(() => ({
    title: document.title,
    cards: [...document.querySelectorAll('.opt')].map(x => x.dataset.opp),
    obj: document.getElementById('objtext').textContent,
    note: document.getElementById('oppnote').textContent
  }))()`);
  check('界面全中文且五种对手可见', /第七区/.test(ui.title) && ui.cards.length === 5 && /清除敌方/.test(ui.obj),
    ui.cards.join(','));

  // 2. 选「邀请 AI 对手」并部署
  await evaluate(`document.querySelector('.opt[data-opp="agent"]').click()`);
  const note = await evaluate(`document.getElementById('oppnote').textContent`);
  check('选择对手面板生效', /邀请 AI 对手/.test(note), note);

  await evaluate(`document.getElementById('deploybtn').click()`);
  let invited = false;
  for (let i = 0; i < 30; i++) {
    await sleep(400);
    const on = await evaluate(`document.getElementById('invitescreen').classList.contains('on')`).catch(() => false);
    if (on) { invited = true; break; }
  }
  check('生成邀请凭证面板', invited);

  const cred = await evaluate(`(() => ({
    entry: document.getElementById('inviteEntry').textContent,
    prompt: document.getElementById('invitePrompt').value,
    spec: document.getElementById('inviteSpectator').textContent,
    status: document.getElementById('invitestatus').textContent
  }))()`);
  check('入口 / 提示词 / 观战链接三件齐全',
    /\/agent\/m_/.test(cred.entry) && cred.prompt.includes('动作租约') && /\/g\/m_/.test(cred.spec),
    `提示词 ${cred.prompt.length} 字`);
  check('提示词与凭证未出现在观战链接里', !cred.spec.includes('seat_key'));

  // 3. 外部 Agent 纯 GET 入座
  const v0 = await httpJson(cred.entry);
  check('Agent 能 GET 到中文战场简报', v0.status === 200 && !!v0.body.text_board, `HTTP ${v0.status}`);
  const joined = await httpJson(v0.body.links.join_url);
  check('外部 Agent 入座成功', joined.status === 200 && joined.body.seat_joined === true);
  // 房主靠轮询更新入座状态：等它收敛，而不是假设固定定时器节奏
  let joinStatus = '';
  for (let i = 0; i < 40; i++) {
    joinStatus = await evaluate(`document.getElementById('invitestatus').textContent`);
    if (/已接入/.test(joinStatus)) break;
    await sleep(300);
  }
  check('房主界面显示「对手已接入」', /已接入/.test(joinStatus), joinStatus);

  // 4. 开始部署 → 状态 live
  await evaluate(`document.getElementById('inviteStart').click()`);
  await sleep(1400);
  const hud = await evaluate(`(() => ({
    hud: document.getElementById('hud').classList.contains('on'),
    opp: document.getElementById('oppHud').classList.contains('on'),
    src: document.getElementById('oppSource').textContent,
    perf: document.getElementById('perf').textContent
  }))()`);
  check('进入游戏且对手状态可见', hud.hud && hud.opp && /外部 Agent/.test(hud.src), hud.perf);

  // 5. 提交一个真实意图，断言被浏览器应用到无人机
  const v1 = await httpJson(cred.entry);
  const intentUrl = v1.body.links.intent_url_template
    .replace('{op}', 'move_to').replace('{arg}', 'B').replace('{seq}', '1');
  const ir = await httpJson(intentUrl);
  check('意图提交被网关接受', ir.status === 200 && /已接收/.test(ir.body.operation_result || ''),
    `HTTP ${ir.status} ${ir.body.operation_result || ir.body.error || ''}`);

  let applied = false, think = '';
  for (let i = 0; i < 12; i++) {
    await sleep(400);
    think = await evaluate(`document.getElementById('oppThink').textContent`).catch(() => '');
    if (/正在向 B/.test(think)) { applied = true; break; }
  }
  check('浏览器把意图应用到被接管的无人机', applied, think);

  const leaseTxt = await evaluate(`document.getElementById('oppLease').textContent`);
  check('HUD 显示动作租约状态', /租约|固守/.test(leaseTxt), leaseTxt);

  await shot('_shot_agent');
  await shot('_shot_zh_hud');

  check('零控制台错误', errors.length === 0, errors.slice(0, 3).join(' | ') || '0');
} catch (e) {
  check('脚本执行无异常', false, e && e.stack || String(e));
} finally {
  ws.close(); edge.kill();
}

const failed = results.filter(r => !r.ok);
console.log(`\n===== 浏览器实测 ${results.length - failed.length}/${results.length} 通过 =====`);
console.log('ERRORS (' + errors.length + '):');
errors.slice(0, 20).forEach(e => console.log('  ' + e));
setTimeout(() => process.exit(failed.length ? 1 : 0), 300);
