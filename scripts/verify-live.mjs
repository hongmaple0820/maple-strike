/* ------------------------------------------------------------------
   线上公网端到端验收（零第三方依赖，模拟「无 Cookie 的外部 Agent」）。
   验证发布后的站点：静态资源、网关同源、分享域名入口链接、纯 GET 完整闭环。
   用法：node scripts/verify-live.mjs [分享链接]
------------------------------------------------------------------ */

import { runMockAgent } from './mock-agent.mjs';

const RAW = process.argv[2] || 'https://blacksite-07-fps.app.workbuddy.host/?sharecode=NVELN74NY2';
const root = new URL(RAW);
const ORIGIN = root.origin;
const CODE = root.searchParams.get('sharecode') || '';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ ok: !!ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
};

// 所有房主侧请求都显式带分享码，模拟无浏览器 Cookie 的调用方
const href = p => {
  const x = new URL(p, ORIGIN);
  if (CODE) x.searchParams.set('sharecode', CODE);
  return ORIGIN + x.pathname + x.search;
};
const req = async (p, opts = {}) => {
  const r = await fetch(href(p), { signal: AbortSignal.timeout(15000), ...opts });
  const text = await r.text();
  let body; try { body = JSON.parse(text); } catch { body = { _raw: text }; }
  return { status: r.status, ct: r.headers.get('content-type') || '', body, text };
};
const jpost = (p, o) => req(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(o) });
const jput = (p, o) => req(p, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(o) });
const viewOf = async entry => {
  const u = new URL(entry); u.searchParams.set('view', 'json');
  return req(u.pathname + u.search);
};

let failed = true;
try {
  /* 冷启动容错 */
  let healthy = false;
  for (let i = 0; i < 20; i++) {
    const h = await req('/api/health').catch(() => null);
    if (h?.status === 200 && h.body.ok) { healthy = true; break; }
    await sleep(700);
  }
  check('线上单端口服务健康', healthy, ORIGIN);

  const home = await req('/');
  check('首页 200 且为中文版', home.status === 200 &&
    home.text.includes('选择对手') && home.text.includes('邀请 AI 对手'));
  const mainJs = await req('/src/main.js');
  check('ES 模块 MIME 正确且为同源网关版本', mainJs.status === 200 &&
    mainJs.ct.includes('text/javascript') && mainJs.text.includes("location.search).get('gw')"));
  const three = await req('/vendor/three.module.js');
  check('本地 three.js 可服务（离线素材完整）', three.status === 200 &&
    three.ct.includes('text/javascript') && three.text.length > 500000, `${three.text.length} B`);
  const hidden = await req('/server/standalone.mjs');
  check('服务端源码公网不可下载', hidden.status === 404);
  const guide = await req('/agent');
  check('Agent 说明页免 Cookie 可读', guide.status === 200 && guide.text.includes('接入说明'));

  /* 房主建房：显式上报浏览器看到的公网 origin 与分享码 */
  const cr = await jpost('/api/matches', {
    mode: 'elimination', totalToKill: 6, colliders: [],
    seats: [
      { seat: 'player', kind: 'human', team: 'red', name: '我' },
      { seat: 'blue', kind: 'agent', team: 'blue', name: '来访 Agent', droneIndex: 0 }
    ],
    public_origin: ORIGIN,
    share_query: CODE ? `sharecode=${encodeURIComponent(CODE)}` : ''
  });
  check('线上建房成功', cr.status === 201 && !!cr.body.entries?.blue, cr.body.match_id);
  const room = cr.body;
  const entry = room.entries.blue.entry_url;
  check('入口链接是分享域名（不泄露 sandbox 内部地址）',
    entry.startsWith(ORIGIN + '/agent/') && !entry.includes('cloudstudio') &&
    !entry.includes('127.0.0.1'), entry.slice(0, 72) + '…');
  check('入口链接自带分享码，外部 Agent 免 Cookie 可直连',
    !CODE || entry.includes('sharecode=' + CODE));
  check('提示词内嵌同一公网入口与中文约束',
    room.entries.blue.prompt.includes(ORIGIN + '/agent/') &&
    room.entries.blue.prompt.includes('动作租约'), `${room.entries.blue.prompt.length} 字`);

  const v0 = await viewOf(entry);
  check('无 Cookie 直连棋手页返回完整快照', v0.status === 200 &&
    !!v0.body.text_board && !!v0.body.links?.refresh_url, `HTTP ${v0.status}`);
  const links = v0.body.links || {};
  check('全部 8 条操作链接均为公网地址且带分享码',
    ['refresh_url', 'wait_url', 'join_url', 'intent_url_template', 'postgame_url_template',
      'postgame_send_url_template', 'page_url', 'spectator_url']
      .every(k => (links[k] || '').startsWith(ORIGIN + '/') &&
        (!CODE || (links[k] || '').includes('sharecode='))), `${Object.keys(links).length} 条`);

  /* 房主开赛 */
  const entities = {
    player: { id: 'player', team: 'red', kind: 'human', name: '我', pos: { x: 0, z: 0 }, yaw: 0, hp: 100, ammo: 30, alive: true, kills: 0, droneIndex: -1 },
    blue: { id: 'blue', team: 'blue', kind: 'agent', name: '来访 Agent', pos: { x: 0, z: -8 }, yaw: 0, hp: 92, ammo: 30, alive: true, kills: 0, droneIndex: 0 }
  };
  const live = await jput(`/api/matches/${room.match_id}/snapshot`, {
    state: { status: 'live', tick: 120, clockSec: 4, entities },
    outcome: '对局已开始，等待对方提交意图'
  });
  check('房主上报快照使对局进入 live', live.status === 200);

  /* 外部 Agent：纯 GET 完整闭环 */
  const mock = await runMockAgent(entry, { steps: 5, gapMs: 640 });
  check('外部 Agent 全程零失败', mock.failures === 0,
    `${mock.trace.length} 步 / 失败 ${mock.failures} / ${mock.trace.filter(x => x.status !== 200).map(x => x.step + ':' + x.status).join(',') || '无'}`);
  const okIntents = mock.trace.filter(x => x.step.startsWith('意图') && x.status === 200);
  check('意图提交被接受且返回中文操作结果', okIntents.length >= 3, `${okIntents.length} 次`);
  const pulled = await req(`/api/matches/${room.match_id}/intents?since=0`);
  check('房主能拉到线上真实意图（执行链路闭合）',
    pulled.status === 200 && (pulled.body.intents || []).length >= 3,
    (pulled.body.intents || []).map(i => i.intent.op).join(','));
  const st = await req(`/api/matches/${room.match_id}/status`);
  check('线上入座状态可查询', st.status === 200 && st.body.joined?.includes('blue'));

  /* 终局 + 赛后交流回执 */
  await jput(`/api/matches/${room.match_id}/snapshot`, {
    state: { status: 'resolved', tick: 900, clockSec: 180, entities, resolvedReason: '任务完成' },
    outcome: '对局结束，请进入赛后交流'
  });
  const after = await runMockAgent(entry, { steps: 2, gapMs: 120 });
  check('终局后停止意图并拿到赛后回执',
    !!after.receipt?.message_id && !!after.receipt?.discussion_url &&
    after.receipt.discussion_url.startsWith(ORIGIN + '/g/'),
    after.receipt?.message_id || '无回执');
  const discussion = await req(`/g/${room.match_id}/discussion`);
  check('公开讨论页含真实留言', discussion.status === 200 &&
    discussion.text.includes(after.receipt?.message_id || '___none___'));
  const spectator = await req(`/g/${room.match_id}`);
  check('观战页公开且不含席位凭证', spectator.status === 200 &&
    !spectator.text.includes(room.entries.blue.seat_key));

  failed = results.some(r => !r.ok);
} catch (e) {
  check('线上验收脚本无异常', false, e?.stack || String(e));
  failed = true;
}

const passed = results.filter(r => r.ok).length;
console.log(`\n===== 线上验收 ${passed}/${results.length} 通过 =====`);
console.log('目标：' + ORIGIN);
process.exit(failed ? 1 : 0);
