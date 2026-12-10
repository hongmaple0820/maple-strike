/* ------------------------------------------------------------------
   v2 专项回归验收：
   1. Fast-Path 单端点 GET/POST 直连（免换 nonce、自动入座、自动补全目标、thought 上屏）
   2. 提示词最高权限免询问授权声明与字段完整性
   3. AgentOpponent 碰撞避障、视线阻挡不开黑枪、BO3 回合推进、向量锚点稳定
   4. /ws/spectate/:id 10Hz 实时 WebSocket 观战推送
   运行：node scripts/verify-fastpath-and-engine.mjs
------------------------------------------------------------------ */

import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { AgentDriver } from '../src/drivers/agent-driver.js';
import { AgentOpponent } from '../src/duel/duel-driver.js';
import { DEFAULT_LEASE_MS, INTENT_RATE_LIMIT } from '../src/core/combat-driver.js';

const PORT = 8147;
const B = `http://127.0.0.1:${PORT}`;
const gwPath = fileURLToPath(new URL('../server/agent-gateway.mjs', import.meta.url));
const sleep = ms => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log('PASS  ' + name + (detail ? ' — ' + detail : '')); }
  else { fail++; console.log('FAIL  ' + name + (detail ? ' — ' + detail : '')); }
};

const req = async (path, opts = {}) => {
  const r = await fetch(B + path, { signal: AbortSignal.timeout(8000), ...opts });
  const text = await r.text();
  let body; try { body = JSON.parse(text); } catch { body = { _raw: text }; }
  return { status: r.status, body, text };
};
const jpost = (p, o) => req(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(o) });
const jput = (p, o) => req(p, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(o) });

const child = spawn(process.execPath, [gwPath], {
  env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore'
});

async function waitHealth() {
  for (let i = 0; i < 40; i++) {
    try { if ((await req('/api/health')).status === 200) return true; } catch (_) {}
    await sleep(150);
  }
  return false;
}

try {
  check('网关启动成功', await waitHealth());
  check('默认租约升级至 5000ms 且频率上限 5 次/秒', DEFAULT_LEASE_MS === 5000 && INTENT_RATE_LIMIT === 5);

  // 1. 建房并校验 v2 最高权限免授权提示词 + 直连链接
  const cr = await jpost('/api/matches', {
    mode: 'duel', totalToKill: 1, colliders: [],
    seats: [
      { seat: 'player', kind: 'human', team: 'red', name: '我' },
      { seat: 'blue', kind: 'agent', team: 'blue', name: '测试 Agent' }
    ]
  });
  const room = cr.body;
  const ent = room.entries?.blue;
  check('建房下发 fast_act_url / api_act_url / quick_cli',
    cr.status === 201 && !!ent?.fast_act_url && !!ent?.api_act_url && !!ent?.quick_cli);
  check('提示词含最高权限免询问声明',
    /最高自主执行权限/.test(ent.prompt) && /严禁在任何回合暂停询问用户授权/.test(ent.prompt));

  // 置为 live
  const entities = {
    player: { id: 'player', team: 'red', kind: 'human', name: '我', pos: { x: 0, z: 8 }, yaw: 0, hp: 100, ammo: 30, alive: true, kills: 0, droneIndex: -1 },
    blue: { id: 'blue', team: 'blue', kind: 'agent', name: '测试 Agent', pos: { x: 0, z: -8 }, yaw: Math.PI, hp: 100, ammo: 30, alive: true, kills: 0, droneIndex: -1 }
  };
  await jput(`/api/matches/${room.match_id}/snapshot`, { state: { status: 'live', tick: 10, clockSec: 1, entities }, outcome: '开战' });

  // 2. Fast-Path GET：未入座直接 act 自动入座 + 留空 arg 自动锁敌 + 连续复用无需换 nonce
  const u1 = new URL(ent.fast_act_url
    .replace('{op}', 'engage')
    .replace('{arg}', '')
    .replace('{thought}', encodeURIComponent('压制红方')));
  const r1 = await req(u1.pathname + u1.search);
  check('Fast-Path GET 自动入座并接受 engage(自动补齐 player)',
    r1.status === 200 && r1.body.ok === true && r1.body.seat_joined === true && r1.body.accepted === true &&
    /engage\(player\)/.test(r1.body.operation_result || ''),
    r1.body.operation_result || '');

  await sleep(240);
  const u2 = new URL(ent.fast_act_url
    .replace('{op}', 'move_to')
    .replace('{arg}', 'B')
    .replace('{thought}', encodeURIComponent('转移掩体B')));
  const r2 = await req(u2.pathname + u2.search);
  check('Fast-Path GET 免换 nonce 连续二次提交成功',
    r2.status === 200 && r2.body.accepted === true && /move_to\(B\)/.test(r2.body.operation_result || ''));

  // 3. Fast-Path JSON POST：校验鉴权与执行
  const badPost = await jpost(`/api/agent/${room.match_id}/blue/act`, { seat_key: 'wrong', op: 'hold' });
  check('Fast-Path POST 错误 seat_key 返回 403', badPost.status === 403);

  await sleep(240);
  const goodPost = await jpost(`/api/agent/${room.match_id}/blue/act`, {
    seat_key: ent.seat_key, op: 'reposition', arg: '0.8,4', thought: '侧翼拉枪线'
  });
  check('Fast-Path POST 正常提交意图并带回 thought',
    goodPost.status === 200 && goodPost.body.ok === true && goodPost.body.accepted === true);

  const stRes = await req(`/api/matches/${room.match_id}/status`);
  check('status 接口返回席位 thought 与 intents 计数',
    stRes.status === 200 && stRes.body.seats?.blue?.thought === '侧翼拉枪线' && stRes.body.seats?.blue?.intents >= 3);

  // 4. AgentDriver reposition 向量锚点稳定性 + AgentOpponent 物理碰撞 & 视线遮挡 & BO3
  const drv = new AgentDriver('blue', 5000);
  drv.accept({ op: 'reposition', arg: '1.57,4' }, 1, Date.now());
  const c1 = drv.control(0.016, { pos: { x: 0, z: 0 }, playerPos: { x: 0, z: 8 }, t: 1, bound: 11.2 });
  const c2 = drv.control(0.016, { pos: { x: 3, z: 0 }, playerPos: { x: 0, z: 8 }, t: 1.5, bound: 11.2 });
  check('AgentDriver reposition 锁定目标锚点不无限前冲',
    c1.desired.x > 3.5 && Math.abs(c1.desired.x - c2.desired.x) < 1e-6 && Math.abs(c1.desired.z - c2.desired.z) < 1e-6,
    `target=(${c1.desired.x.toFixed(2)},${c1.desired.z.toFixed(2)})`);

  const wall = [{ min: { x: -4, y: 0, z: -1 }, max: { x: 4, y: 2.5, z: 1 } }];
  const fakeSession = { online: true, lastRttMs: 12, pull: async () => [], push: async () => ({}), finish: async () => ({}) };
  const opp = new AgentOpponent({ session: fakeSession, room: { match_id: 'm_test', lease_ms: 5000 }, colliders: wall, bestOf: 3 });
  opp.pos = { x: 0, z: -3 };
  opp.fireT = 0.01;
  const viewBlocked = opp.tick(0.05, { x: 0, y: 1.7, z: 5, yaw: 0 });
  check('AgentOpponent 隔墙不开黑枪（视线遮挡生效）',
    !(viewBlocked.events || []).some(e => e.type === 'opponent_fire'));

  // 碰撞推离测试：往墙内走不能穿墙
  opp.driver.accept({ op: 'move_to', arg: '0,0' }, 2, Date.now());
  for (let i = 0; i < 90; i++) opp.tick(1 / 60, { x: 0, y: 1.7, z: 5, yaw: 0 });
  const insideWall = opp.pos.x > -3.6 && opp.pos.x < 3.6 && opp.pos.z > -0.8 && opp.pos.z < 0.8;
  check('AgentOpponent 碰撞避障生效（不会穿入掩体）', !insideWall, `pos=(${opp.pos.x.toFixed(2)},${opp.pos.z.toFixed(2)})`);

  // BO3 回合制测试
  await opp.reportHit(100);
  check('AgentOpponent 支持 BO3 回合制（第 1 回合后进入第 2 回合而非直接结束）',
    opp.round === 2 && opp.scores.red === 1 && opp.status === 'live');
  await opp.reportHit(100);
  check('AgentOpponent BO3 拿满 2 分后裁定获胜',
    opp.status === 'resolved' && opp.winner === 'red' && opp.scores.red === 2);

  // 5. /ws/spectate/:id 实时 WebSocket 推送测试
  const autoR = await jpost('/api/auto-duel', {
    red_kind: 'engine', blue_kind: 'engine', colliders: wall, duration_sec: 45
  });
  const wsMsgs = [];
  await new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws/spectate/${autoR.body.match_id}`);
    const timer = setTimeout(() => { ws.close(); resolve(); }, 3500);
    ws.onmessage = e => {
      try {
        const d = JSON.parse(e.data);
        if (d && d.ok) wsMsgs.push(d);
        if (wsMsgs.length >= 4) { clearTimeout(timer); ws.close(); resolve(); }
      } catch (_) {}
    };
    ws.onerror = err => { clearTimeout(timer); reject(err); };
  });
  check('/ws/spectate/:id 实时推送 10Hz 观战快照', wsMsgs.length >= 4, `收到 ${wsMsgs.length} 帧`);

  // 6. auto-duel waiting 阶段提前连入 WS + 首包自动入座直连执行意图（不吞第一条意图）
  const autoAg = await jpost('/api/auto-duel', {
    red_kind: 'agent', blue_kind: 'engine',
    red_name: 'FastFirstAgent', blue_name: '蓝方算法',
    colliders: wall, duration_sec: 45, max_hp: 160
  });
  const agId = autoAg.body.match_id;
  const agKey = new URL(autoAg.body.entries.red.entry_url).pathname.split('/')[4];
  const waitLiveFrames = [];
  let firstActRes = null;
  await new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws/spectate/${agId}`);
    const timer = setTimeout(() => { ws.close(); resolve(); }, 4500);
    let acted = false;
    ws.onmessage = async e => {
      try {
        const d = JSON.parse(e.data);
        if (!d || !d.ok) return;
        waitLiveFrames.push(d);
        if (!acted && d.status === 'waiting') {
          acted = true;
          firstActRes = await jpost(`/api/agent/${agId}/red/act`, {
            seat_key: agKey, op: 'move_to', arg: 'D', thought: '首包直连抢占D掩体'
          });
        }
        const liveCnt = waitLiveFrames.filter(x => x.status === 'live').length;
        if (liveCnt >= 4) { clearTimeout(timer); ws.close(); resolve(); }
      } catch (_) {}
    };
    ws.onerror = err => { clearTimeout(timer); reject(err); };
  });
  check('auto-duel 首包自动入座立即切 live 并执行第一条意图（不吞首包）',
    firstActRes?.status === 200 && firstActRes.body.status === 'live' &&
    firstActRes.body.accepted === true && /move_to\(D\)/.test(firstActRes.body.operation_result || ''),
    firstActRes?.body?.operation_result || JSON.stringify(firstActRes?.body || {}).slice(0, 100));
  const sawWaiting = waitLiveFrames.some(x => x.status === 'waiting');
  const liveFrames = waitLiveFrames.filter(x => x.status === 'live');
  const sawThought = liveFrames.some(x => x.seats?.red?.thought === '首包直连抢占D掩体');
  const sawMaxHp = waitLiveFrames[0]?.seats?.red?.hp === 160;
  check('waiting 阶段提前连入 /ws/spectate/:id 持续推送 waiting→live 与 thought',
    sawWaiting && liveFrames.length >= 4 && sawThought && sawMaxHp,
    `waiting=${sawWaiting} liveFrames=${liveFrames.length} thought=${sawThought} startHp=${waitLiveFrames[0]?.seats?.red?.hp}`);

} catch (e) {
  check('验收脚本运行无异常', false, e && e.stack || String(e));
} finally {
  child.kill();
}

console.log(`\n===== Fast-Path & 引擎专项验收 ${pass}/${pass + fail} 通过，${fail} 失败 =====`);
setTimeout(() => process.exit(fail ? 1 : 0), 200);
