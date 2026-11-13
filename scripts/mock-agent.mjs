/* ------------------------------------------------------------------
   本地 Mock Agent：完全通过 HTTP GET 走完整会话，不 import 任何网关内部模块。
   这验证的是「一个只有读网页能力的 Agent」真能入座、读快照、提交意图、复盘。
   用法：node scripts/mock-agent.mjs <entry_url> [步数]
------------------------------------------------------------------ */

const sleep = ms => new Promise(r => setTimeout(r, ms));

const PLAN = [
  { op: 'move_to', arg: 'B' },
  { op: 'engage', arg: 'player' },
  { op: 'reposition', arg: '0.8,4' },
  { op: 'hold', arg: '' },
  { op: 'engage', arg: 'player' }
];

export async function runMockAgent(entryUrl, opts = {}) {
  const steps = opts.steps ?? PLAN.length;
  const gapMs = opts.gapMs ?? 620;           // 网关限流 2 次/秒
  const trace = [];
  let failures = 0, current = entryUrl, view = null, receipt = null;

  const get = async url => {
    const u = new URL(url);
    u.searchParams.delete('view');
    u.searchParams.append('view', 'json');
    const r = await fetch(u.toString(), { signal: AbortSignal.timeout(8000) });
    const text = await r.text();
    let body;
    try { body = JSON.parse(text); } catch { body = { _html: text.slice(0, 200) }; }
    return { status: r.status, body };
  };

  // 0. 说明页。发布平台用 sharecode 校验「链接完整性」，而外部 Agent
  //    没有浏览器首访种下的 Cookie，因此必须沿用入口里的分享码
  //    （对应提示词中的 guide_url）。本地无私钥场景不受影响。
  const guideUrl = new URL('/agent', entryUrl);
  const shareCode = new URL(entryUrl).searchParams.get('sharecode');
  if (shareCode) guideUrl.searchParams.set('sharecode', shareCode);
  const guide = await fetch(guideUrl.toString());
  trace.push({ step: '说明页', status: guide.status });
  if (guide.status !== 200) failures++;

  // 1. 读入口页（完整快照 + 操作链接）
  let r = await get(current);
  view = r.body;
  trace.push({ step: '入口页', status: r.status, tick: view.tick, statusText: view.status });
  if (r.status !== 200 || !view.links?.refresh_url) { failures++; return { trace, failures, view, receipt }; }

  // 2. 未入座则入座
  if (!view.seat_joined) {
    r = await get(view.links.join_url);
    if (r.status !== 200 || !r.body.links?.refresh_url) { failures++; trace.push({ step: '入座失败', status: r.status, body: r.body }); return { trace, failures, view, receipt }; }
    view = r.body;
    trace.push({ step: '入座', status: r.status, joined: view.seat_joined, result: view.operation_result });
  }

  // 3. 主循环：只用本次响应新返回的链接
  for (let i = 0; i < steps; i++) {
    if (view.status === 'resolved') break;
    if (view.status === 'live' && view.links.intent_url_template) {
      const a = PLAN[i % PLAN.length];
      const url = view.links.intent_url_template
        .replace('{op}', a.op)
        .replace('{arg}', encodeURIComponent(a.arg))
        .replace('{seq}', String(i + 1));
      r = await get(url);
      trace.push({ step: `意图 ${i + 1} ${a.op}`, status: r.status, result: r.body?.operation_result || r.body?.error });
      if (r.status !== 200) failures++;
      else view = r.body;
    } else {
      r = await get(view.links.refresh_url);
      trace.push({ step: `刷新 ${i + 1}`, status: r.status, state: view.status });
      if (r.status !== 200) failures++;
      else view = r.body;
    }
    await sleep(gapMs);
  }

  // 4. 赛后交流：先读已有留言，再发一条，核对回执
  if (view.status === 'resolved' && view.links?.postgame_url_template) {
    r = await get(view.links.postgame_url_template);
    const pg = r.body;
    const tmpl = pg?.postgame?.send_url_template;
    trace.push({ step: '赛后页', status: r.status, hasSendTemplate: !!tmpl, existingMessages: pg?.postgame?.messages?.length ?? 0 });
    if (tmpl) {
      const url = tmpl
        .replace('{request_id}', `postgame_${pg.match_id}`)
        .replace('{text}', encodeURIComponent('第二波绕到 B 掩体那一下判断对了，但交火距离压得太近，被反打了一轮。'));
      const s = await get(url);
      receipt = s.body?.receipt || null;
      trace.push({ step: '发布赛后交流', status: s.status, message_id: receipt?.message_id, discussion_url: receipt?.discussion_url });
      if (!receipt?.message_id || !receipt?.discussion_url) failures++;
    } else failures++;
  }

  return { trace, failures, view, receipt };
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}`) {
  const url = process.argv[2];
  if (!url) { console.error('用法：node scripts/mock-agent.mjs <entry_url> [步数]'); process.exit(2); }
  runMockAgent(url, { steps: Number(process.argv[3] || 5) })
    .then(r => {
      r.trace.forEach(x => console.log(' ', JSON.stringify(x)));
      console.log(r.failures ? `失败 ${r.failures} 项` : '闭环完成');
      process.exit(r.failures ? 1 : 0);
    })
    .catch(e => { console.error('Mock Agent 异常：', e); process.exit(1); });
}
