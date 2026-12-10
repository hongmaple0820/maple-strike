/* ------------------------------------------------------------------
   1v1 对决 · 双浏览器端到端实测（CDP，零第三方依赖）
   自动起同源服务，开两个独立浏览器：
     房主 A：选「双人对战」→ 生成客端入口 → 开始部署
     客端 B：打开入口 → 以蓝方入座 → 开始部署
   断言：双方互相看见、位姿随移动同步、HUD 中文、命中结算与胜负、零错误。
   用法：GPU=1 node scripts/verify-duel-browser.mjs
------------------------------------------------------------------ */

import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 8600 + Math.floor(Math.random() * 200);
const B = `http://127.0.0.1:${PORT}`;
const CACHE = path.resolve(process.cwd(), '..', '.verify-cache');
const SHOTS = path.resolve(CACHE, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });

const gpu = process.env.GPU === '1';
const glFlags = gpu
  ? ['--use-gl=angle', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist']
  : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log('PASS  ' + name + (detail ? ' — ' + detail : '')); }
  else { fail++; console.log('FAIL  ' + name + (detail ? ' — ' + detail : '')); }
};

const srv = spawn(process.execPath, ['server/standalone.mjs'], {
  cwd: process.cwd(), env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore'
});
let ready = false;
for (let i = 0; i < 60; i++) {
  try { if ((await fetch(B + '/api/health')).ok) { ready = true; break; } } catch (_) {}
  await sleep(200);
}
if (!ready) { console.error('服务未启动'); srv.kill(); process.exit(1); }

async function makeBrowser(cdpPort, tag) {
  const edge = spawn(EDGE, [
    '--headless=new', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--disable-component-extensions-with-background-pages',
    `--remote-debugging-port=${cdpPort}`, '--remote-allow-origins=*',
    `--user-data-dir=${CACHE}/cdp-duel-${tag}${gpu ? '-gpu' : ''}`,
    '--disable-gpu-sandbox', ...glFlags, '--hide-scrollbars',
    // 防后台节流：无头标签页偶发被判定为「被遮挡/后台」，rAF 停摆会让
    // 游戏循环冻结、位姿不再上报，表现为移动同步检查间歇性失败
    '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--disable-background-timer-throttling',
    '--window-size=1280,720', '--disable-features=Translate', 'about:blank'
  ], { stdio: 'ignore', detached: false });

  let tab = null;
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${cdpPort}/json/list`);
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
      errors.push('CONSOLE ' + m.params.type + ': ' + m.params.args.map(a => a.value ?? a.description ?? '').join(' '));
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error')
      errors.push('LOG: ' + m.params.entry.text + (m.params.entry.url ? ' @ ' + m.params.entry.url : ''));
  };
  const send = (method, params = {}) => {
    const id = ++seq;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => {
        if (pending.has(id)) { pending.delete(id); reject(new Error('CDP timeout ' + method)); }
      }, 60000);
    });
  };
  await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
  await send('Page.bringToFront');   // 确保标签页处于可见态，rAF 不被节流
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
    fs.writeFileSync(`${SHOTS}/${name}.png`, Buffer.from(r.data, 'base64'));
  };
  const key = (type, code, vk) => send('Input.dispatchKeyEvent', {
    type, key: code === 'KeyW' ? 'w' : code, code,
    windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk
  });
  return { edge, ws, send, evaluate, navigate, shot, key, errors, tag };
}

/** 轮询等待某个表达式成立，导航期间的 context 销毁错误自动重试。 */
async function waitFor(br, expr, pred, timeoutMs = 20000, label = '') {
  const end = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < end) {
    try {
      last = await br.evaluate(expr);
      if (pred(last)) return { ok: true, value: last };
    } catch (_) {}
    await sleep(300);
  }
  return { ok: false, value: last, label };
}

let A, Bbr;
try {
  A = await makeBrowser(9226, 'host');
  Bbr = await makeBrowser(9227, 'guest');

  /* ---- 1. 房主选「双人对战」 ---- */
  await A.navigate(`${B}/index.html?q=low`);
  let r = await waitFor(A, `(() => ({ d: document.getElementById('deploybtn')?.disabled,
    cards: [...document.querySelectorAll('.opt')].map(x => x.dataset.opp),
    title: document.title }))()`, x => x && x.d === false, 45000);
  check('房主页面启动完成', r.ok, r.ok ? r.value.cards.join(',') : '超时');
  check('五张对手卡全部为可用玩法（含 AI 对 AI · 观战）',
    r.ok && r.value.cards.join(',') === 'engine,agent,duel-human,duel-ai,auto-duel' &&
    /第七区/.test(r.value.title));

  await A.evaluate(`document.querySelector('.opt[data-opp="duel-human"]').click()`);
  const note = await A.evaluate(`document.getElementById('oppnote').textContent`);
  check('选择「双人对战」生效', /双人对战/.test(note), note);

  await A.evaluate(`document.getElementById('deploybtn').click()`);
  r = await waitFor(A, `document.getElementById('invitescreen').classList.contains('on')`,
    x => x === true, 20000);
  check('生成客端邀请面板', r.ok);

  const cred = await A.evaluate(`(() => ({
    title: document.getElementById('inviteTitle').textContent,
    entry: document.getElementById('inviteEntry').textContent,
    spec: document.getElementById('inviteSpectator').textContent,
    promptHidden: document.getElementById('invitePromptCard').style.display === 'none',
    status: document.getElementById('invitestatus').textContent
  }))()`);
  check('邀请页为「真人对手」且只给入口（无提示词）',
    /邀请真人对手/.test(cred.title) && cred.promptHidden, cred.title);
  check('客端入口与公开观战链接均生成',
    /\/duel\/d_/.test(cred.entry) && /\/duel\/d_.*watch/.test(cred.spec));
  check('观战链接不含席位凭证', !cred.spec.includes('seat_key'));

  const guestKey = new URL(cred.entry).pathname.split('/')[4];
  const matchId = new URL(cred.entry).pathname.split('/')[2];

  /* ---- 2. 客端打开入口并加入 ---- */
  await Bbr.navigate(cred.entry);
  r = await waitFor(Bbr, `document.querySelector('a.btn')?.href || ''`, x => !!x && x.includes('index.html?duel='), 20000);
  check('客端入口页可读且含「进入对局」链接', r.ok);
  const playUrl = r.value;
  await Bbr.navigate(playUrl);
  r = await waitFor(Bbr, `(() => ({ d: document.getElementById('deploybtn')?.disabled,
    btn: document.getElementById('deploybtn')?.textContent,
    banner: document.getElementById('duelGuestBanner')?.classList.contains('on') }))()`,
  x => x && x.d === false, 45000);
  check('客端以蓝方身份加载完成', r.ok && /加入对决/.test(r.value.btn), r.ok ? r.value.btn : '超时');
  check('客端显示身份提示横幅', r.ok && r.value.banner === true);

  await Bbr.evaluate(`document.getElementById('deploybtn').click()`);
  r = await waitFor(Bbr, `(() => window.__section07 && ({
    state: window.__section07.state, duel: window.__section07.duel }))()`,
  x => x && x.state === 'playing' && x.duel.active === true, 45000);
  if (!r.ok) {
    const diag = await Bbr.evaluate('(function(){ return { note: document.getElementById("oppnote").textContent,'
      + ' deploy: document.getElementById("deploybtn").textContent, btnDisabled: document.getElementById("deploybtn").disabled,'
      + ' st: window.__section07.state, duelActive: window.__section07.duel.active,'
      + ' banner: document.getElementById("duelGuestBanner").classList.contains("on"),'
      + ' url: location.search.slice(0, 90) }; })()');
    console.log('  [诊断] 客端: ' + JSON.stringify(diag));
    console.log('  [诊断] 客端控制台: ' + (Bbr.errors.slice(0, 4).join(' | ') || '无'));
  }
  check('客端成功入座并进入游戏', r.ok, r.ok ? 'seat=' + r.value.duel.seat : '超时');
  check('客端席位为 blue', r.ok && r.value.duel.seat === 'blue');

  /* ---- 3. 房主看到对手入座 → 开始部署 ---- */
  r = await waitFor(A, `document.getElementById('invitestatus').textContent`,
    x => /已入座|可以开始/.test(x || ''), 15000);
  check('房主界面显示对手已入座', r.ok, r.ok ? r.value : '未更新');
  await A.evaluate(`document.getElementById('inviteStart').click()`);
  r = await waitFor(A, `(() => window.__section07 && ({ state: window.__section07.state,
    duel: window.__section07.duel }))()`,
  x => x && x.state === 'playing' && x.duel.active === true, 25000);
  check('房主开始部署进入对决', r.ok);

  /* ---- 4. 双方互为可见、状态 live ---- */
  r = await waitFor(A, `(() => ({ d: window.__section07.duel,
    obj: document.getElementById('objtext').textContent,
    hp: document.getElementById('duelHpText').textContent,
    bar: document.getElementById('duelBarWrap').classList.contains('on'),
    src: document.getElementById('oppSource').textContent }))()`,
  x => x && x.d.status === 'live' && x.d.oppPose !== null, 20000);
  check('房主侧对局进入 live 且看到蓝方位姿', r.ok,
    r.ok ? `pos=(${r.value.d.oppPose.x.toFixed(1)},${r.value.d.oppPose.z.toFixed(1)})` : '超时');
  check('HUD 切换为 1v1 中文目标', r.ok && /1v1 对决/.test(r.value.obj), r.ok ? r.value.obj : '');
  check('对手血条与来源标签可见', r.ok && r.value.bar && /对手/.test(r.value.hp) && /联机/.test(r.value.src));

  const hostEntity = await A.evaluate(`window.__section07.duel.soldierPos`);
  check('房主场景里确有对手实体且跟随网络位姿',
    !!hostEntity && !!r.value.d.oppPose &&
    Math.hypot(hostEntity.x - r.value.d.oppPose.x, hostEntity.z - r.value.d.oppPose.z) < 2.5,
    hostEntity ? `实体(${hostEntity.x.toFixed(1)},${hostEntity.z.toFixed(1)})` : 'null');

  // 客端靠轮询拿红方位姿：单发采样会与轮询节拍竞态，改为等待收敛（断言不变）
  const bd = await waitFor(Bbr, `(() => ({ d: window.__section07.duel,
    obj: document.getElementById('objtext').textContent }))()`,
  x => x && x.d.status === 'live' && x.d.oppPose !== null && /1v1 对决/.test(x.obj), 20000);
  check('客端也看到红方位姿与中文目标', bd.ok,
    bd.ok ? `pos=(${bd.value.d.oppPose.x.toFixed(1)},${bd.value.d.oppPose.z.toFixed(1)})` : '超时');
  check('双方出生点分离（不重叠）',
    r.ok && Math.abs(r.value.d.oppPose.z - 9.2) > 3,
    '蓝方 z=' + (r.ok ? r.value.d.oppPose.z.toFixed(1) : '?'));

  /* ---- 5. 移动同步：客端按 W，房主侧位姿应变化 ---- */
  const before = r.value.d.oppPose.z;
  await Bbr.key('keyDown', 'KeyW', 87);
  await sleep(1000);
  await Bbr.key('keyUp', 'KeyW', 87);
  r = await waitFor(A, `window.__section07.duel.oppPose?.z`,
    z => typeof z === 'number' && Math.abs(z - before) > .25, 12000);
  check('客端移动后房主侧对手位姿同步变化', r.ok,
    `z ${before.toFixed(2)} → ${r.ok ? r.value.toFixed(2) : '未变'}`);

  await A.shot('_shot_duel_host');
  await Bbr.shot('_shot_duel_guest');

  /* ---- 6. 命中结算：客端打中房主直至终局 ---- */
  const ev = async (damage, rid) => fetch(`${B}/api/duel/${matchId}/event`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ seat: 'blue', key: guestKey, type: 'hit', damage, request_id: rid })
  }).then(async q => ({ s: q.status, b: await q.json() }));

  let e = await ev(34, 'browser_b1');
  check('客端命中房主被服务端结算', e.s === 200 && e.b.opponent_hp === 66, '红方 hp=' + e.b.opponent_hp);
  r = await waitFor(A, `window.__section07.duel.selfHp`, hp => hp === 66, 10000);
  check('房主 HUD 采用服务端权威血量', r.ok, 'hp=' + r.value);

  await ev(34, 'browser_b2');
  e = await ev(40, 'browser_b3');
  check('三次命中后终局 / 胜方 blue', e.b.status === 'resolved' && e.b.winner === 'blue');
  r = await waitFor(A, `(() => ({ state: window.__section07.state,
    kicker: document.getElementById('endkicker').textContent,
    title: document.getElementById('endtitle').textContent,
    again: document.getElementById('againbtn').textContent }))()`,
  x => x && x.state === 'over', 15000);
  check('房主侧出现中文失败结算', r.ok && /对决失败/.test(r.value.kicker) && /阵亡/.test(r.value.title),
    r.ok ? r.value.kicker + ' / ' + r.value.title : '未结算');
  check('结算页提供「返回大厅」', r.ok && /返回大厅/.test(r.value.again), r.ok ? r.value.again : '');

  await A.shot('_shot_duel_end');

  /* ---- 8. 「AI 单挑 / 内置算法」：本地对等对手，离线可玩 ---- */
  const httpJson = async u => {
    const x = new URL(u); x.searchParams.delete('view'); x.searchParams.append('view', 'json');
    const q = await fetch(x.toString(), { signal: AbortSignal.timeout(8000) });
    const txt = await q.text();
    let b; try { b = JSON.parse(txt); } catch { b = { _raw: txt.slice(0, 200) }; }
    return { status: q.status, body: b };
  };
  const bootA = async () => {
    await A.navigate(`${B}/index.html?q=low`);
    return waitFor(A, `document.getElementById('deploybtn')?.disabled`, x => x === false, 45000);
  };
  const pickAI = async () => {
    await A.evaluate(`document.querySelector('.opt[data-opp="duel-ai"]').click()`);
    await A.evaluate(`document.getElementById('deploybtn').click()`);
    return waitFor(A, `document.getElementById('invitescreen').classList.contains('on')`,
      x => x === true, 20000);
  };

  let rr = await bootA();
  check('重新进入作战准备（准备测 AI 单挑）', rr.ok);
  rr = await pickAI();
  check('「AI 单挑」显示对手来源二选一',
    rr.ok && await A.evaluate(`document.getElementById('sourcePick').classList.contains('on')`));

  await A.evaluate(`document.querySelector('[data-src="engine"]').click()`);
  const engineStatus = await A.evaluate(`document.getElementById('invitestatus').textContent`);
  check('选择内置算法后提示离线可玩', /内置算法/.test(engineStatus), engineStatus);
  await A.evaluate(`document.getElementById('inviteStart').click()`);
  rr = await waitFor(A, `(() => ({ d: window.__section07.duel,
    src: document.getElementById('oppSource').textContent }))()`,
  x => x && x.d.active === true && x.d.status === 'live', 20000);
  check('内置算法 1v1 进入交战', rr.ok, rr.ok ? rr.value.src : '超时');
  check('对手来源标注「非大模型」', rr.ok && /非大模型/.test(rr.value.src), rr.ok ? rr.value.src : '');

  const aiPos0 = await A.evaluate(`window.__section07.duel.oppPose`);
  await sleep(1200);
  const aiPos1 = await A.evaluate(`window.__section07.duel.oppPose`);
  check('内置算法对手会自主机动',
    !!aiPos0 && !!aiPos1 && Math.hypot(aiPos1.x - aiPos0.x, aiPos1.z - aiPos0.z) > .3,
    aiPos0 && aiPos1 ? `位移 ${Math.hypot(aiPos1.x - aiPos0.x, aiPos1.z - aiPos0.z).toFixed(2)} 米` : 'null');
  rr = await waitFor(A, `window.__section07.duel.selfHp`, hp => typeof hp === 'number' && hp < 100, 15000);
  check('内置算法会主动开火并对玩家造成伤害（权威血量下降）', rr.ok, 'hp=' + rr.value);
  await A.shot('_shot_duel_ai_engine');

  /* ---- 9. 「AI 单挑 / 外部 Agent」：真正对等的 1v1 席位 ---- */
  rr = await bootA();
  check('再次进入作战准备（准备测外部 Agent）', rr.ok);
  rr = await pickAI();
  check('再次显示对手来源二选一', rr.ok);
  await A.evaluate(`document.querySelector('[data-src="agent"]').click()`);
  rr = await waitFor(A, `document.getElementById('inviteEntry').textContent`,
    x => /\/agent\/m_/.test(x || ''), 20000);
  check('外部 Agent 生成专属入口', rr.ok);
  const agCred = await A.evaluate(`(() => ({
    entry: document.getElementById('inviteEntry').textContent,
    prompt: document.getElementById('invitePrompt').value,
    shown: document.getElementById('invitePromptCard').style.display !== 'none'
  }))()`);
  check('提示词为 1v1 对决版且含动作租约',
    /1v1 对决/.test(agCred.prompt) && /动作租约/.test(agCred.prompt) && agCred.shown,
    agCred.prompt.length + ' 字');

  // Mock Agent：纯 GET 入座
  const av0 = await httpJson(agCred.entry);
  const jr = await httpJson(av0.body.links.join_url);
  check('外部 Agent 纯 GET 入座成功', jr.status === 200 && jr.body.seat_joined === true);

  await A.evaluate(`document.getElementById('inviteStart').click()`);
  rr = await waitFor(A, `(() => ({ d: window.__section07.duel,
    src: document.getElementById('oppSource').textContent }))()`,
  x => x && x.d.active === true && x.d.status === 'live', 20000);
  check('外部 Agent 作为对等对手进入对局', rr.ok, rr.ok ? rr.value.src : '超时');
  check('来源标注为外部 Agent 实时战术通道 / 纯 GET', rr.ok && /纯 GET|实时战术通道/.test(rr.value.src), rr.ok ? rr.value.src : '');

  // 提示词要求「状态为 live 时才提交意图」，这里按真实时序等网关转 LIVE
  const agMatchId = new URL(agCred.entry).pathname.split('/')[2];
  let agLive = false;
  for (let i = 0; i < 30; i++) {
    try {
      const s = await fetch(`${B}/api/matches/${agMatchId}/status`).then(r => r.json());
      if (s.status === 'live') { agLive = true; break; }
    } catch (_) {}
    await sleep(200);
  }
  check('开局即把 LIVE 同步到网关（外部 Agent 可立即提交意图）', agLive);

  // 提交一条真实意图，断言被翻译成对手的行动标签
  const av1 = await httpJson(agCred.entry);
  const iUrl = av1.body.links.intent_url_template
    .replace('{op}', 'move_to').replace('{arg}', 'B').replace('{seq}', '1');
  const ir = await httpJson(iUrl);
  check('意图提交被网关接受', ir.status === 200 && /已接收/.test(ir.body.operation_result || ''),
    ir.body.operation_result || ir.body.error || '');
  rr = await waitFor(A, `(() => ({ think: document.getElementById('oppThink').textContent,
    lease: document.getElementById('oppLease').textContent }))()`,
  x => x && /正在向 B|转移|固守/.test(x.think), 15000);
  check('意图被翻译成对手的连续行动', rr.ok, rr.ok ? rr.value.think : '未更新');
  check('HUD 显示动作租约', rr.ok && /租约|固守/.test(rr.value.lease), rr.ok ? rr.value.lease : '');
  check('对手有独立血条', await A.evaluate(`document.getElementById('duelBarWrap').classList.contains('on')`));
  await A.shot('_shot_duel_ai_agent');

  /* ---- 7. 零控制台错误（覆盖以上全部流程） ---- */
  const allErrors = [...A.errors.map(x => 'A: ' + x), ...Bbr.errors.map(x => 'B: ' + x)];
  check('全部流程零控制台错误（双浏览器 + 两种 AI 单挑）', allErrors.length === 0,
    allErrors.slice(0, 3).join(' | ') || '0');

} catch (err) {
  check('脚本执行无异常', false, err && err.stack || String(err));
} finally {
  try { A?.ws.close(); } catch (_) {}
  try { Bbr?.ws.close(); } catch (_) {}
  try { A?.edge.kill(); } catch (_) {}
  try { Bbr?.edge.kill(); } catch (_) {}
  srv.kill();
}

console.log(`\n===== 双浏览器对决实测 ${pass}/${pass + fail} 通过，${fail} 失败 =====`);
setTimeout(() => process.exit(fail ? 1 : 0), 300);
