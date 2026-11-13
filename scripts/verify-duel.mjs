/* ------------------------------------------------------------------
   1v1 对决 · 协议层端到端验收（自动起服务，零第三方依赖）
   node scripts/verify-duel.mjs
   覆盖：建房 / 席位凭证隔离 / 双向位姿中继 / 服务端权威血量 /
        request_id 幂等 / 事件转发 / 终局 / 观战 / 静态白名单 / 反代链接
------------------------------------------------------------------ */

import { spawn } from 'node:child_process';

const PORT = 8300 + Math.floor(Math.random() * 300);
const B = `http://127.0.0.1:${PORT}`;
const H = { 'Content-Type': 'application/json' };
const sleep = ms => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log('PASS  ' + name + (detail ? ' — ' + detail : '')); }
  else { fail++; console.log('FAIL  ' + name + (detail ? ' — ' + detail : '')); }
};

const srv = spawn(process.execPath, ['server/standalone.mjs'], {
  cwd: process.cwd(),
  env: { ...process.env, PORT: String(PORT) },
  stdio: 'ignore'
});

let ready = false;
for (let i = 0; i < 60; i++) {
  try { const r = await fetch(B + '/api/health'); if (r.ok) { ready = true; break; } } catch (_) {}
  await sleep(200);
}
if (!ready) { console.error('服务未启动'); srv.kill(); process.exit(1); }

const req = async (p, o = {}) => {
  const r = await fetch(B + p, { ...o, signal: AbortSignal.timeout(8000) });
  const txt = await r.text();
  let b; try { b = JSON.parse(txt); } catch { b = { _raw: txt }; }
  return { s: r.status, b, ct: r.headers.get('content-type') || '', raw: txt };
};
const J = (body) => ({ method: 'POST', headers: H, body: JSON.stringify(body) });

try {
  /* 基础与静态白名单 */
  let r = await req('/api/health');
  check('健康检查含对决计数', r.s === 200 && r.b.ok === true && 'duels' in r.b);
  r = await req('/');
  check('首页 200 且中文', r.s === 200 && r.raw.includes('选择对手'));
  r = await req('/src/duel/soldier.js');
  check('新增模块 JS MIME 正确', r.s === 200 && r.ct.includes('text/javascript') && r.raw.includes('export class Soldier'));
  r = await req('/src/duel/duel-driver.js');
  check('对手源模块可服务', r.s === 200 && r.raw.includes('AgentOpponent'));
  r = await req('/server/standalone.mjs');
  check('服务端源码不可下载', r.s === 404);
  r = await req('/server/agent-gateway.mjs');
  check('网关源码不可下载', r.s === 404);

  /* 建房与凭证隔离 */
  r = await req('/api/duel', J({
    guest_kind: 'human', host_name: '我', guest_name: '朋友',
    public_origin: B
  }));
  const room = r.b;
  check('建房 201 并返回房主凭证与客端入口', r.s === 201 && !!room.host_key && !!room.guest_entry_url,
    'id=' + room.match_id);
  const eu = new URL(room.guest_entry_url);
  const seg = eu.pathname.split('/');
  const guestKey = seg[4];
  check('客端入口为 /duel/<id>/blue/<key>', seg[2] === room.match_id && seg[3] === 'blue' && guestKey.length === 64);
  // 凭证必须嵌在客端入口 URL 里（房主靠它邀请），但不能作为独立字段下发，
  // 更不能把房主凭证混进客端入口。
  check('房主响应不单独下发 guest_key 字段',
    room.guest_key === undefined && !('seat_key' in room));
  check('房主凭证不出现在客端入口里', !room.guest_entry_url.includes(room.host_key));

  r = await req(eu.pathname + eu.search);
  check('客端入口页 200 且为中文', r.s === 200 && r.raw.includes('加入 1v1 对决') && r.raw.includes('/index.html?duel='));
  check('客端入口页不含房主凭证', !r.raw.includes(room.host_key));
  check('客端入口页带本局参数', r.raw.includes('duel=' + room.match_id) && r.raw.includes('seat=blue'));

  r = await req(new URL(room.spectator_url).pathname);
  check('观战页 200 且不含任何凭证', r.s === 200 && !r.raw.includes(guestKey) && !r.raw.includes(room.host_key));

  /* 双席位入座与双向位姿中继 */
  const id = room.match_id;
  const pose = (seat, key, x, z, since = 0, extra = {}) =>
    req(`/api/duel/${id}/pose`, {
      method: 'PUT', headers: H,
      body: JSON.stringify({ seat, key, since, pose: { x, z, y: 1.7, yaw: .4, firing: false, ...extra } })
    });

  let v = await pose('red', room.host_key, 0, 9.2);
  check('红方上报位姿 200 且状态 waiting', v.s === 200 && v.b.status === 'waiting');
  check('服务端忽略客户端自报血量（权威 hp=100）', v.b.self.hp === 100);

  v = await pose('blue', guestKey, 2.4, -7.6);
  check('双席位入座后状态 live', v.b.status === 'live' && v.b.opponent.joined === true);
  check('蓝方能看到红方位姿', v.b.opponent.pose?.z === 9.2);

  v = await pose('red', room.host_key, 0, 9.2);
  check('红方能看到蓝方位姿（双向中继）', v.b.opponent.pose?.x === 2.4 && v.b.opponent.pose?.z === -7.6);
  check('对手名称/类型随状态下发', v.b.opponent.name === '朋友' && v.b.opponent.kind === 'human');

  /* 凭证边界 */
  v = await pose('red', guestKey + 'x', 0, 9.2);
  check('错误席位凭证 403', v.s === 403);
  v = await pose('blue', room.host_key, 0, 0);
  check('跨席位冒认 403', v.s === 403);
  v = await pose('red', room.host_key, 999, -999);
  check('越界坐标被 clamp 到边界', v.b.ok === true);
  const st0 = await req(`/api/duel/${id}/state`);
  check('state 端点不含 keyHash / 凭证', st0.s === 200 && !JSON.stringify(st0.b).includes('keyHash'));

  /* 命中结算与幂等 */
  const ev = (seat, key, type, damage, rid) =>
    req(`/api/duel/${id}/event`, J({ seat, key, type, damage, request_id: rid }));
  let e = await ev('red', room.host_key, 'hit', 34, 'r1');
  check('命中结算：蓝方 100→66', e.s === 200 && e.b.opponent_hp === 66, e.b.status);
  e = await ev('red', room.host_key, 'hit', 34, 'r1');
  check('同 request_id 重放不重复扣血', e.b.duplicate === true);
  v = await pose('blue', guestKey, 2.4, -7.6);
  check('蓝方拉回自身权威血量 66', v.b.self.hp === 66);

  e = await ev('red', room.host_key, 'fire', 0, 'f1');
  check('开火事件被接受', e.b.fired === true);
  v = await pose('blue', guestKey, 2.4, -7.6, 0);
  check('蓝方收到对方开火事件', (v.b.events || []).some(x => x.type === 'opponent_fire'));
  v = await pose('blue', guestKey, 2.4, -7.6, v.b.cursor);
  check('游标去重：同一事件不再重复下发', !(v.b.events || []).some(x => x.type === 'opponent_fire'));

  e = await ev('blue', guestKey, 'hit', 34, 'b1');
  check('蓝方也能打中红方', e.b.opponent_hp === 66);
  v = await pose('red', room.host_key, 0, 9.2);
  check('红方拉回自身权威血量 66', v.b.self.hp === 66);

  /* 参数校验 */
  e = await ev('red', room.host_key, 'hit', 34, '');
  check('缺少 request_id 被拒 422', e.s === 422);
  e = await ev('red', room.host_key, 'delete_all', 0, 'bad1');
  check('未知事件类型被拒 422', e.s === 422);

  /* 终局 */
  await ev('red', room.host_key, 'hit', 34, 'r2');
  e = await ev('red', room.host_key, 'hit', 40, 'r3');
  check('蓝方血量归零 → resolved / 胜方 red', e.b.status === 'resolved' && e.b.winner === 'red',
    'hp=' + e.b.opponent_hp);
  e = await ev('blue', guestKey, 'hit', 34, 'b2');
  check('终局后拒绝新的命中', e.b.duplicate === true);
  v = await pose('blue', guestKey, 2.4, -7.6);
  check('终局状态与胜方同步给双方', v.b.status === 'resolved' && v.b.winner === 'red' && v.b.self.alive === false);
  const st1 = await req(`/api/duel/${id}/state`);
  check('观战状态反映终局', st1.b.status === 'resolved' && st1.b.winner === 'red' && st1.b.seats.blue.hp === 0);
  r = await req(new URL(room.spectator_url).pathname);
  check('观战页显示胜方', r.raw.includes('胜方'));

  /* 反代场景：公网 origin + 分享码透传 */
  r = await req('/api/duel', J({
    guest_kind: 'human', public_origin: 'https://fps.example.com',
    share_query: 'sharecode=ABC123'
  }));
  const room2 = r.b;
  check('反代下入口使用房主上报的公网 origin',
    room2.guest_entry_url.startsWith('https://fps.example.com/duel/'),
    room2.guest_entry_url.slice(0, 66) + '…');
  check('反代下观战链接同域且带分享码',
    room2.spectator_url.startsWith('https://fps.example.com/duel/') &&
    room2.spectator_url.includes('sharecode=ABC123'));
  const p2 = new URL(room2.guest_entry_url);
  r = await req(p2.pathname + p2.search);
  check('入口页的「进入对局」链接也带分享码',
    r.s === 200 && r.raw.includes('index.html?duel=') && r.raw.includes('sharecode=ABC123'));

  /* 非法 origin 回退 */
  r = await req('/api/duel', J({ guest_kind: 'human', public_origin: 'javascript:alert(1)' }));
  check('非法 public_origin 被忽略并回退同源',
    r.b.guest_entry_url.startsWith(B + '/duel/'), r.b.guest_entry_url.slice(0, 50));

  /* 客端凭错误 key 打不开入口页 */
  r = await req(`/duel/${room.match_id}/blue/${'0'.repeat(64)}?view=html`);
  check('伪造客端凭证的入口页 403', r.s === 403);

  /* 三种对手来源均被接受 */
  for (const k of ['human', 'agent', 'engine']) {
    r = await req('/api/duel', J({ guest_kind: k, public_origin: B }));
    check(`建房接受 guest_kind=${k}`, r.s === 201 && r.b.guest_kind === k);
  }
  r = await req('/api/duel', J({ guest_kind: 'unknown_thing', public_origin: B }));
  check('非法对手来源回退为 human', r.b.guest_kind === 'human');

} catch (err) {
  check('脚本执行无异常', false, err && err.stack || String(err));
} finally {
  srv.kill();
}

console.log(`\n===== 对决协议验收 ${pass}/${pass + fail} 通过，${fail} 失败 =====`);
setTimeout(() => process.exit(fail ? 1 : 0), 200);
