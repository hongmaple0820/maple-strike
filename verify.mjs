/* Headless CDP verification harness — no third-party deps (Node 22 WebSocket). */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9223;
// Resolve from cwd so this file carries no machine-specific absolute paths
// (the whole directory is published to a public URL).
const OUT = process.cwd();
const CACHE = path.resolve(OUT, '..', '.verify-cache');
const SHOTS = path.resolve(CACHE, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });   // 验证产物不污染静态发布目录
const URL = process.argv[2] || 'http://127.0.0.1:8123/index.html?q=low';
const MODE = process.argv[3] || 'boot';   // boot | play

const gpu = process.env.GPU === '1';
const glFlags = gpu
  ? ['--use-gl=angle', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist']
  : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

const edge = spawn(EDGE, [
  '--headless=new', '--no-first-run', '--no-default-browser-check',
  `--remote-debugging-port=${PORT}`, '--remote-allow-origins=*',
  `--user-data-dir=${CACHE}/cdp-profile${gpu ? '-gpu' : ''}`,
  '--disable-gpu-sandbox', ...glFlags, '--hide-scrollbars',
  '--window-size=1280,720', '--disable-features=Translate',
  'about:blank'
], { stdio: 'ignore', detached: false });

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function getTab() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const tabs = await r.json();
      const t = tabs.find(x => x.type === 'page');
      if (t) return t;
    } catch (_) {}
    await sleep(250);
  }
  throw new Error('CDP endpoint never came up');
}

let seq = 0;
const pending = new Map();
const events = [];

function send(ws, method, params = {}) {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error('CDP timeout: ' + method)); } }, 60000);
  });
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
    events.push('EXCEPTION: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
  if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type))
    events.push('CONSOLE ' + m.params.type + ': ' + m.params.args.map(a => a.value ?? a.description ?? '').join(' '));
  if (m.method === 'Log.entryAdded' && ['error', 'warning'].includes(m.params.entry.level))
    events.push('LOG ' + m.params.entry.level + ': ' + m.params.entry.text);
};

await send(ws, 'Runtime.enable');
await send(ws, 'Log.enable');
await send(ws, 'Page.enable');
await send(ws, 'Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
await send(ws, 'Page.navigate', { url: URL });

const evaluate = async expr => {
  const r = await send(ws, 'Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const shot = async name => {
  const r = await send(ws, 'Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
  fs.writeFileSync(`${SHOTS}/${name}.png`, Buffer.from(r.data, 'base64'));
  return name;
};

// wait for boot
let booted = false;
for (let i = 0; i < 90; i++) {
  await sleep(500);
  try {
    const s = await evaluate(`(() => ({ disabled: document.getElementById('deploybtn')?.disabled,
      text: document.getElementById('bootload')?.textContent,
      perf: document.getElementById('perf')?.textContent }))()`);
    if (s && s.disabled === false) { booted = true; console.log('BOOT OK:', s.text); break; }
    if (i % 10 === 0) console.log('waiting boot…', s);
  } catch (e) { console.log('eval err', e.message); }
  if (events.length > 6) break;
}
if (!booted) console.log('BOOT FAILED/TIMEOUT');

await sleep(2500);
await shot(MODE === 'play' ? '_shot_boot' : '_shot_boot');

const diag = await evaluate(`(() => {
  const c = document.getElementById('gl');
  const gl = c.getContext('webgl2') || c.getContext('webgl');
  return {
    canvas: [c.width, c.height],
    glVersion: gl ? gl.getParameter(gl.VERSION) : 'NO GL',
    renderer: gl ? (gl.getExtension('WEBGL_debug_renderer_info') ? gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) : '-',
    boot: document.getElementById('bootload').textContent,
    perf: document.getElementById('perf').textContent,
    hudOn: document.getElementById('hud').classList.contains('on')
  };
})()`);
console.log('DIAG:', JSON.stringify(diag));

if (MODE === 'play' && booted) {
  // click DEPLOY with a real input event (pointer lock needs user activation)
  const btn = await evaluate(`(() => { const b=document.getElementById('deploybtn').getBoundingClientRect(); return {x:b.x+b.width/2,y:b.y+b.height/2}; })()`);
  await send(ws, 'Input.dispatchMouseEvent', { type: 'mousePressed', x: btn.x, y: btn.y, button: 'left', clickCount: 1 });
  await send(ws, 'Input.dispatchMouseEvent', { type: 'mouseReleased', x: btn.x, y: btn.y, button: 'left', clickCount: 1 });
  await sleep(1800);
  await shot('_shot_play');
  const st = await evaluate(`(() => ({hud:document.getElementById('hud').classList.contains('on'),
    boot:document.getElementById('bootscreen').classList.contains('on'),
    pause:document.getElementById('pausescreen').classList.contains('on'),
    lock: document.pointerLockElement?.id || null,
    ammo: document.getElementById('ammonum').textContent,
    hp: document.getElementById('hpnum').textContent,
    perf: document.getElementById('perf').textContent }))()`);
  console.log('PLAY STATE:', JSON.stringify(st));

  // fire a few shots + move
  for (let i = 0; i < 8; i++) {
    await send(ws, 'Input.dispatchMouseEvent', { type: 'mousePressed', x: 640, y: 360, button: 'left', clickCount: 1 });
    await sleep(90);
    await send(ws, 'Input.dispatchMouseEvent', { type: 'mouseReleased', x: 640, y: 360, button: 'left', clickCount: 1 });
    await sleep(90);
  }
  await send(ws, 'Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyW', key: 'w', windowsVirtualKeyCode: 87 });
  await sleep(900);
  await send(ws, 'Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyW', key: 'w', windowsVirtualKeyCode: 87 });
  await sleep(500);
  await shot('_shot_fire');
  const after = await evaluate(`(() => ({ammo: document.getElementById('ammonum').textContent,
    score: document.getElementById('scoreval').textContent,
    perf: document.getElementById('perf').textContent }))()`);
  console.log('AFTER FIRE:', JSON.stringify(after));
}

console.log('ERRORS (' + events.length + '):');
events.slice(0, 40).forEach(e => console.log('  ' + e));

ws.close();
edge.kill();
setTimeout(() => process.exit(0), 400);
