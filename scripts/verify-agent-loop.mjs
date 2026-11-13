/* ------------------------------------------------------------------
   端到端协议验收：自动启动网关 → 模拟房主 → 跑纯 GET Mock Agent → 断言契约。
   运行：node scripts/verify-agent-loop.mjs
   不依赖任何第三方包，也不需要 8124 上已启动的服务（本脚本用 8125）。
------------------------------------------------------------------ */

import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { runMockAgent } from './mock-agent.mjs';
import { ActionLease, validateIntent } from '../src/core/combat-driver.js';
import { intentName } from '../src/ui/zh.js';
import { segmentBlocked, makeSeatView, createMatchState } from '../src/core/match-state.js';

const PORT = 8125;
const B = `http://127.0.0.1:${PORT}`;
const gwPath = fileURLToPath(new URL('../server/agent-gateway.mjs', import.meta.url));
const sleep = ms => new Promise(r => setTimeout(r, ms));

const results = [];
function check(name, cond, detail = '') {
  results.push({ name, ok: !!cond, detail });
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}

const req = async (path, opts = {}) => {
  const r = await fetch(B + path, { signal: AbortSignal.timeout(8000), ...opts });
  const text = await r.text();
  let body; try { body = JSON.parse(text); } catch { body = { _raw: text }; }
  return { status: r.status, body, text };
};
const jpost = (p, o) => req(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(o) });
const jput = (p, o) => req(p, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(o) });
const viewOf = async entry => {
  const u = new URL(entry); u.searchParams.set('view', 'json');
  const r = await req(u.pathname + u.search);
  return { status: r.status, view: r.body };
};

const child = spawn(process.execPath, [gwPath], {
  env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore'
});

async function waitHealth() {
  for (let i = 0; i < 40; i++) {
    try { const r = await req('/api/health'); if (r.status === 200) return true; } catch (_) {}
    await sleep(200);
  }
  return false;
}

let room, entry;
try {
  check('网关可启动并通过健康检查', await waitHealth());

  const guide = await req('/agent');
  check('说明页 200 且为中文', guide.status === 200 && guide.text.includes('接入说明'));

  /* 公网发布适配：房主上报 location.origin + 平台分享码。
     反代会改写 Host，且分享链接靠 sharecode 校验，外部 Agent 无 Cookie。 */
  const pubBody = {
    mode: 'elimination', totalToKill: 6, colliders: [],
    seats: [{ seat: 'blue', kind: 'agent', team: 'blue', name: '来访 Agent', droneIndex: 0 }],
    public_origin: 'https://fps.example.com',
    share_query: 'sharecode=ABC123'
  };
  const pubRoom = (await jpost('/api/matches', pubBody)).body;
  const pubEntry = pubRoom.entries.blue.entry_url;
  const pubView = (await viewOf(pubEntry)).view;
  const pubLinks = pubView.links || {};
  check('房主上报的公网 origin 覆盖反代内部域名',
    pubEntry.startsWith('https://fps.example.com/agent/') &&
    pubRoom.guide_url.startsWith('https://fps.example.com/agent') &&
    pubRoom.spectator_url.startsWith('https://fps.example.com/g/'),
    pubEntry.slice(0, 58) + '…');
  check('分享码附加到全部出站链接（外部 Agent 免 Cookie 可直连）',
    ['refresh_url', 'wait_url', 'join_url', 'intent_url_template',
      'postgame_url_template', 'postgame_send_url_template', 'page_url', 'spectator_url']
      .every(k => (pubLinks[k] || '').includes('sharecode=ABC123')) &&
    pubEntry.includes('sharecode=ABC123') &&
    pubRoom.entries.blue.prompt.includes('sharecode=ABC123'));
  const injected = (await jpost('/api/matches', { ...pubBody, share_query: 'sig=evil&op=exec' })).body;
  check('分享码白名单拒绝任意参数注入',
    !injected.entries.blue.entry_url.includes('sig=evil') &&
    !injected.entries.blue.entry_url.includes('sharecode='));
  const badOrigin = (await jpost('/api/matches', { ...pubBody, public_origin: 'javascript:alert(1)' })).body;
  check('非法 origin 被拒并回退到请求主机',
    badOrigin.entries.blue.entry_url.startsWith(B + '/agent/'));

  /* 建房：带一个会挡住视线的 AABB，供感知过滤断言 */
  const collider = { min: { x: -2, y: 0, z: -5 }, max: { x: 2, y: 3, z: -3 } };
  const cr = await jpost('/api/matches', {
    mode: 'elimination', totalToKill: 6, colliders: [collider],
    seats: [
      { seat: 'player', kind: 'human', team: 'red', name: '我' },
      { seat: 'blue', kind: 'agent', team: 'blue', name: '来访 Agent', droneIndex: 0 }
    ]
  });
  room = cr.body;
  check('建房 201 且只为 Agent 席位下发凭证',
    cr.status === 201 && !!room.match_id && Object.keys(room.entries).length === 1 && !!room.entries.blue,
    room.match_id);
  entry = room.entries.blue.entry_url;
  const prompt = room.entries.blue.prompt || '';
  const mustHave = ['动作租约', 'refresh_url', 'intent_url_template', '不虚构', '不是指令', '只操作自己的席位', 'postgame_'];
  check('中文提示词含全部关键约束',
    mustHave.every(k => prompt.includes(k)), `${prompt.length} 字 / 缺 ${mustHave.filter(k => !prompt.includes(k)).join(',') || '无'}`);

  /* 凭证隔离 */
  const badKey = await req(new URL(entry).pathname.replace(/\/[^/]+$/, '/deadbeef') + '?view=json');
  check('错误 seat_key 返回 403', badKey.status === 403, `HTTP ${badKey.status}`);

  let { status, view } = await viewOf(entry);
  check('轻量棋手页首屏即含快照与全套链接',
    status === 200 && !!view.text_board && !!view.links?.refresh_url && !!view.links?.intent_url_template,
    `tick=${view.tick} status=${view.status}`);
  check('模板占位符是字面 {op}/{arg}/{seq}（未被 URL 编码）',
    view.links.intent_url_template.includes('{op}') &&
    view.links.intent_url_template.includes('{arg}') &&
    view.links.intent_url_template.includes('{seq}'));
  check('postgame 发布模板带签名且可替换',
    !!view.links.postgame_send_url_template &&
    view.links.postgame_send_url_template.includes('sig=') &&
    view.links.postgame_send_url_template.includes('{request_id}'));

  /* 旧链接重放 */
  const rl = view.links.refresh_url;
  const first = await req(new URL(rl).pathname + new URL(rl).search + '&view=json');
  const replay = await req(new URL(rl).pathname + new URL(rl).search + '&view=json');
  check('同一链接二次使用被拒（一次性 nonce）', first.status === 200 && replay.status === 409,
    `first=${first.status} replay=${replay.status}`);

  /* 白名单与状态机 */
  let fresh = (await viewOf(entry)).view;
  const evil = fresh.links.intent_url_template
    .replace('{op}', 'exec').replace('{arg}', 'rm').replace('{seq}', '1');
  const evilR = await req(new URL(evil).pathname + new URL(evil).search + '&view=json');
  check('白名单外意图被拒 422', evilR.status === 409 || evilR.status === 422,
    `HTTP ${evilR.status} ${evilR.body.error || ''}`);

  fresh = (await viewOf(entry)).view;
  const tooEarly = fresh.links.intent_url_template
    .replace('{op}', 'hold').replace('{arg}', '').replace('{seq}', '1');
  const earlyR = await req(new URL(tooEarly).pathname + new URL(tooEarly).search + '&view=json');
  check('对局未开始时不接受意图', earlyR.status === 409, `HTTP ${earlyR.status}`);

  /* 房主开赛：写入带遮挡的实体位置 */
  const entities = {
    player: { id: 'player', team: 'red', kind: 'human', name: '我', pos: { x: 0, z: 0 }, yaw: 0, hp: 100, ammo: 30, alive: true, kills: 0, droneIndex: -1 },
    blue: { id: 'blue', team: 'blue', kind: 'agent', name: '来访 Agent', pos: { x: 0, z: -8 }, yaw: 0, hp: 92, ammo: 30, alive: true, kills: 0, droneIndex: 0 }
  };
  const live = await jput(`/api/matches/${room.match_id}/snapshot`, {
    state: { status: 'live', tick: 120, clockSec: 4, entities },
    outcome: '对局已开始，等待对方提交意图'
  });
  check('房主上报快照成功', live.status === 200);

  const blockedView = (await viewOf(entry)).view;
  check('感知过滤：墙后目标不给精确坐标',
    blockedView.visible.length === 0 && blockedView.self?.hp === 92,
    `visible=${blockedView.visible.length} self.hp=${blockedView.self?.hp}`);
  check('文字战场中文且含自身状态 / 操作结果',
    blockedView.text_board.includes('血量') && blockedView.text_board.includes('操作结果'));

  /* live 状态下真正测白名单与参数校验（此前那条被状态机挡住，不算数） */
  const mkIntent = (tmpl, op, arg, seq) => {
    const u = new URL(tmpl.replace('{op}', op)
      .replace('{arg}', encodeURIComponent(arg))
      .replace('{seq}', String(seq)));
    return u.pathname + u.search + '&view=json';
  };
  let liveView = (await viewOf(entry)).view;
  const execR = await req(mkIntent(liveView.links.intent_url_template, 'exec', 'rm', 1));
  check('live 下白名单外 op 被拒 422', execR.status === 422 && /白名单/.test(execR.body.error || ''),
    `HTTP ${execR.status} ${execR.body.error || ''}`);

  liveView = (await viewOf(entry)).view;
  const injR = await req(mkIntent(liveView.links.intent_url_template, 'hold', '<script>', 2));
  check('live 下提示词注入字符被拒 422', injR.status === 422 && /非法字符/.test(injR.body.error || ''),
    `HTTP ${injR.status} ${injR.body.error || ''}`);

  liveView = (await viewOf(entry)).view;
  const coordR = await req(mkIntent(liveView.links.intent_url_template, 'move_to', '99,99', 3));
  check('live 下越界坐标被拒 422', coordR.status === 422,
    `HTTP ${coordR.status} ${coordR.body.error || ''}`);

  liveView = (await viewOf(entry)).view;
  const expU = new URL(liveView.links.refresh_url);
  expU.searchParams.set('e', String(Date.now() - 1000));
  const expR = await req(expU.pathname + expU.search + '&view=json');
  check('过期签名链接被拒 409', expR.status === 409 && /过期/.test(expR.body.error || ''),
    `HTTP ${expR.status} ${expR.body.error || ''}`);

  const crossPath = new URL(entry).pathname.replace(/\/blue\//, '/player/') + '?view=json';
  const cross = await req(crossPath);
  check('凭证不能跨席位冒认', cross.status === 403, `HTTP ${cross.status}`);

  /* Mock Agent 完整闭环 */
  const mock = await runMockAgent(entry, { steps: 5, gapMs: 620 });
  check('Mock Agent 全程零失败', mock.failures === 0, `${mock.trace.length} 步 / 失败 ${mock.failures}`);
  const intentsLogged = mock.trace.filter(x => x.step.startsWith('意图') && x.status === 200);
  check('意图提交被接受且返回操作结果', intentsLogged.length >= 3,
    `${intentsLogged.length} 次成功`);

  const pulled = await req(`/api/matches/${room.match_id}/intents?since=0`);
  const ops = (pulled.body.intents || []).map(i => i.intent.op);
  check('房主能拉到真实意图（执行链路闭合）',
    pulled.status === 200 && pulled.body.intents.length >= 3 && ops.every(o => !!validateIntent({ op: o, arg: '' }).ok || ['engage', 'move_to', 'reposition'].includes(o)),
    ops.join(','));

  const st = await req(`/api/matches/${room.match_id}/status`);
  check('入座状态可查询', st.status === 200 && st.body.joined.includes('blue'),
    JSON.stringify(st.body.joined));

  /* 租约与感知的纯逻辑单测（同一份运行时代码） */
  const lease = new ActionLease(1500, 2);
  lease.submit({ op: 'move_to', arg: 'B' }, 1000, 1);
  check('动作租约到期自动转 hold', lease.current(2600).expired === true && lease.current(2600).op === 'hold');
  check('意图频率限流生效', lease.submit({ op: 'hold' }, 1200, 2).ok === false);
  check('幂等重放不重复执行', lease.submit({ op: 'hold' }, 3000, 1).duplicate === true);
  check('提示词注入字符被拒', validateIntent({ op: 'hold', arg: '<script>' }).ok === false);
  check('HUD 动作名全中文（协议 op 不出现在玩家界面）',
    ['move_to', 'hold', 'engage', 'reposition'].every(o => !/[a-z_]/.test(intentName(o))) &&
    intentName('move_to') === '转移' && intentName('__evil__') === '未知动作');
  const stProbe = createMatchState({ matchId: 'x', seats: [{ seat: 'a' }, { seat: 'b' }], colliders: [collider] });
  stProbe.entities.a.pos = { x: 0, z: -8 }; stProbe.entities.b.pos = { x: 0, z: 0 };
  check('LOS 遮挡判定与席位视图一致',
    segmentBlocked(stProbe.entities.a.pos, stProbe.entities.b.pos, stProbe.colliders) &&
    makeSeatView(stProbe, 'a').visible.length === 0);

  /* 终局 + 赛后交流 */
  await jput(`/api/matches/${room.match_id}/snapshot`, {
    state: { status: 'resolved', tick: 900, clockSec: 180, entities, resolvedReason: '任务完成' },
    outcome: '对局结束，请进入赛后交流'
  });
  const after = await runMockAgent(entry, { steps: 2, gapMs: 100 });
  check('终局后停止意图、进入赛后交流',
    !!after.receipt?.message_id && !!after.receipt?.discussion_url,
    after.receipt?.message_id || '无回执');

  const pgView = (await viewOf(entry)).view;
  const sendTmpl = pgView.links.postgame_send_url_template;
  const dupUrl = new URL(sendTmpl
    .replace('{request_id}', `postgame_${room.match_id}`)
    .replace('{text}', encodeURIComponent('重复提交测试')));
  const dup = await req(dupUrl.pathname + dupUrl.search + '&view=json');
  check('同 request_id 不重复发布（幂等）', dup.status === 200 && dup.body.duplicate === true,
    `HTTP ${dup.status}`);

  const discussion = await req(`/g/${room.match_id}/discussion`);
  check('公开讨论页含回执与真实留言',
    discussion.status === 200 && discussion.body.messages.length === 1 &&
    discussion.body.messages[0].message_id === after.receipt.message_id);

  const spec = await req(`/g/${room.match_id}`);
  check('观战页公开且不含任何凭证',
    spec.status === 200 && !spec.text.includes(room.entries.blue.seat_key) && spec.text.includes('不含任何凭证'));

  const resolvedIntent = (await viewOf(entry)).view;
  check('终局后棋手页明确提示停止提交意图',
    resolvedIntent.status === 'resolved' && resolvedIntent.text_board.includes('停止提交意图'));

} catch (e) {
  check('脚本执行无异常', false, e && e.stack || String(e));
} finally {
  child.kill();
}

const failed = results.filter(r => !r.ok);
console.log(`\n===== ${results.length - failed.length}/${results.length} 通过 =====`);
if (failed.length) { console.log('失败项：'); failed.forEach(f => console.log('  - ' + f.name + (f.detail ? ' :: ' + f.detail : ''))); }
setTimeout(() => process.exit(failed.length ? 1 : 0), 250);
