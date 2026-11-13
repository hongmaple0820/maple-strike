/* ------------------------------------------------------------------
   AI 对 AI 执局对局 · 协议级验收（零第三方依赖）
   组合覆盖：算法×算法 / Agent×算法 / Agent×Agent。
   断言：建房返回、提示词席位分化、纯 GET 入座与意图、服务端权威
   位姿/血量推进、终局裁定、房主通道关闭、观战页无凭证。
   运行：node scripts/verify-auto-duel.mjs
------------------------------------------------------------------ */

import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PORT = 8131;
const gwPath = fileURLToPath(new URL('../server/agent-gateway.mjs', import.meta.url));
const sleep = ms => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log('PASS  ' + name + (detail ? ' — ' + detail : '')); }
  else { fail++; console.log('FAIL  ' + name + (detail ? ' — ' + detail : '')); }
};

const req = async (path, opts = {}) => {
  const r = await fetch('http://127.0.0.1:' + PORT + path, { signal: AbortSignal.timeout(8000), ...opts });
  const text = await r.text();
  let body; try { body = JSON.parse(text); } catch { body = { _raw: text }; }
  return { status: r.status, body, text };
};
const jpost = (p, o) => req(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(o) });
const jput = (p, o) => req(p, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(o) });

/** 绝对 URL → 相对路径（网关返回的操作链接是绝对地址） */
const toRel = url => { const u = new URL(url); return u.pathname + u.search; };

/** 入口页 → JSON 视图（含 links.join_url / intent_url_template） */
const viewOf = async entry => {
  const u = new URL(entry); u.searchParams.set('view', 'json');
  const r = await req(toRel(u.href));
  return { status: r.status, view: r.body };
};
const spectate = async id => (await req('/g/' + id + '/json')).body;

const waitStatus = async (id, want, notWant = null, ms = 6000) => {
  const t0 = Date.now(); let v = null;
  while (Date.now() - t0 < ms) {
    v = await spectate(id);
    if (notWant ? v.status !== notWant : v.status === want) return { ok: true, v };
    await sleep(150);
  }
  return { ok: false, v };
};
const waitResolve = async (id, ms = 75000) => {
  const t0 = Date.now(); let v = null;
  while (Date.now() - t0 < ms) {
    v = await spectate(id);
    if (v.status === 'resolved') return { ok: true, v };
    await sleep(400);
  }
  return { ok: false, v };
};

// collider 形状与 world.js 一致（Box3 风格 {min,max}，供视线遮挡判定）
const box = (x, z, w, h) => ({
  min: { x: x - w / 2, y: 0, z: z - w / 2 },
  max: { x: x + w / 2, y: h, z: z + w / 2 }
});
const COLLIDERS = [
  box(-7.5, -6.0, 1.4, 2.2), box(7.0, -6.5, 1.4, 2.2),
  box(-7.0, 5.5, 1.4, 2.2), box(7.5, 5.0, 1.4, 2.2),
  box(0.0, 0.0, 2.4, 2.2)
];

const child = spawn('node', [gwPath], {
  env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore'
});

async function waitHealth() {
  for (let i = 0; i < 40; i++) {
    try { const r = await req('/api/health'); if (r.status === 200) return true; } catch (_) {}
    await sleep(200);
  }
  return false;
}

try {
  check('网关可启动并通过健康检查', await waitHealth());

  /* ========== 组合一：算法 × 算法（无 Agent 席，即位即打） ========== */
  const r1 = await jpost('/api/auto-duel', {
    red_kind: 'engine', blue_kind: 'engine',
    red_name: '红方算法', blue_name: '蓝方算法',
    colliders: COLLIDERS, duration_sec: 45
  });
  check('算法×算法建房成功', r1.status === 201 && r1.body.ok === true && r1.body.auto === true,
    r1.body.match_id || JSON.stringify(r1.body).slice(0, 120));
  check('算法×算法不产生 Agent 入口', Object.keys(r1.body.entries || {}).length === 0);
  const id1 = r1.body.match_id;

  const live1 = await waitStatus(id1, 'live');
  check('双方即位即打，无需入座直接进入 live', live1.ok);
  const s0 = live1.v;
  const sep0 = Math.hypot(s0.seats.red.pos[0] - s0.seats.blue.pos[0], s0.seats.red.pos[1] - s0.seats.blue.pos[1]);
  check('开局双方分居庭院两端（出生点分离）', sep0 > 10, '间距 ' + sep0.toFixed(1) + ' 米');

  await sleep(1800);
  const s1 = await spectate(id1);
  const moveOf = (a, b) => Math.hypot(a.pos[0] - b.pos[0], a.pos[1] - b.pos[1]);
  check('两个算法脑都在自主机动',
    moveOf(s1.seats.red, s0.seats.red) > .5 && moveOf(s1.seats.blue, s0.seats.blue) > .5,
    '红位移 ' + moveOf(s1.seats.red, s0.seats.red).toFixed(1) + 'm · 蓝位移 ' + moveOf(s1.seats.blue, s0.seats.blue).toFixed(1) + 'm');

  // AI 对 AI 双方都在机动：机动逻辑必须保持间距，不能被边界钳制到一起
  const sep1 = await (async () => {
    let minSep = Infinity;
    for (let i = 0; i < 8; i++) {
      const st = await spectate(id1);
      if (st.status !== 'live') break;
      minSep = Math.min(minSep, Math.hypot(
        st.seats.red.pos[0] - st.seats.blue.pos[0],
        st.seats.red.pos[1] - st.seats.blue.pos[1]));
      await sleep(250);
    }
    return minSep;
  })();
  check('两个算法脑互不贴身（保持交火间距）', sep1 > 2.5,
    sep1 === Infinity ? '对局已结束' : '最小间距 ' + sep1.toFixed(1) + ' 米');

  const fin1 = await waitResolve(id1, 50000);
  check('算法×算法自然打完并裁定胜负', fin1.ok && !!fin1.v.winner,
    fin1.ok ? '胜方 ' + fin1.v.winner + ' · ' + fin1.v.resolved_reason : '超时未结束');
  check('终局后血量有一方归零', fin1.ok &&
    (fin1.v.seats.red.hp === 0 || fin1.v.seats.blue.hp === 0),
    '红 ' + fin1.v.seats.red.hp + ' · 蓝 ' + fin1.v.seats.blue.hp);

  /* ========== 组合二：Agent × 算法（红方 Agent 入座+意图） ========== */
  const r2 = await jpost('/api/auto-duel', {
    red_kind: 'agent', blue_kind: 'engine',
    red_name: '红方 Agent', blue_name: '蓝方算法',
    colliders: COLLIDERS, duration_sec: 60
  });
  check('Agent×算法建房成功', r2.status === 201 && r2.body.ok === true, r2.body.match_id || '');
  const id2 = r2.body.match_id;
  const redEntry = r2.body.entries?.red;
  check('红方 Agent 获得专属入口与提示词', !!redEntry?.entry_url && !!redEntry?.prompt);
  check('提示词为红方席位版本（执红方 + AI 对 AI + 动作租约）',
    /执红方/.test(redEntry.prompt) && /AI 对 AI/.test(redEntry.prompt) && /动作租约/.test(redEntry.prompt));
  check('提示词内嵌专属入口与观战链接',
    redEntry.prompt.includes(redEntry.entry_url) && redEntry.prompt.includes(r2.body.spectator_url));
  check('算法席无入口（不产生额外凭证）', !r2.body.entries?.blue);

  const wait2 = await waitStatus(id2, null, 'waiting', 2000);
  check('红方未入座前对局停在 waiting', !wait2.ok && wait2.v.status === 'waiting');

  // 纯 GET 入座：入口页给出 join_url，再 GET 它
  const av0 = await viewOf(redEntry.entry_url);
  const jr = await req(toRel(av0.view.links.join_url) + '&view=json');
  check('红方 Agent 纯 GET 入座成功', jr.status === 200 && jr.body.seat_joined === true);

  const live2 = await waitStatus(id2, 'live', null, 5000);
  check('Agent 入座后执局器自动转 live', live2.ok);

  // 提交两条真实意图：move_to A → engage blue（每次读入口页取新签名链接）
  const v1 = await viewOf(redEntry.entry_url);
  const iUrl1 = toRel(v1.view.links.intent_url_template
    .replace('{op}', 'move_to').replace('{arg}', 'A').replace('{seq}', '1')) + '&view=json';
  const ir1 = await req(iUrl1);
  check('红方意图 move_to(A) 被接受', ir1.status === 200 && /已接收/.test(ir1.body.operation_result || ''));
  await sleep(700);
  const v2 = await viewOf(redEntry.entry_url);
  const iUrl2 = toRel(v2.view.links.intent_url_template
    .replace('{op}', 'engage').replace('{arg}', 'blue').replace('{seq}', '2')) + '&view=json';
  const ir2 = await req(iUrl2);
  check('红方意图 engage(blue) 被接受', ir2.status === 200 && /已接收/.test(ir2.body.operation_result || ''));

  // 租约 1.5 秒：在窗口内采样，标签应反映 engage 意图
  await sleep(300);
  const s2 = await spectate(id2);
  check('红方席位标签反映意图执行', /转移|压制/.test(s2.seats.red.label), s2.seats.red.label);

  const fin2 = await waitResolve(id2, 70000);
  check('Agent×算法对局完成裁定', fin2.ok, fin2.ok
    ? '胜方 ' + (fin2.v.winner ?? '平') + ' · ' + fin2.v.resolved_reason : '超时未结束');

  // 房主通道对 auto 对局关闭
  const snap = await jput('/api/matches/' + id2 + '/snapshot', { state: { tick: 999 } });
  check('房主快照通道对 AI 对 AI 对局关闭（409）', snap.status === 409);

  /* ========== 组合三：Agent × Agent ========== */
  const r3 = await jpost('/api/auto-duel', {
    red_kind: 'agent', blue_kind: 'agent',
    red_name: '红方 Agent', blue_name: '蓝方 Agent',
    colliders: COLLIDERS, duration_sec: 30
  });
  check('Agent×Agent 建房成功', r3.status === 201 && r3.body.ok === true, r3.body.match_id || '');
  const id3 = r3.body.match_id;
  check('双方各得一份专属提示词且席位凭证不交叉',
    !!r3.body.entries.red?.prompt && !!r3.body.entries.blue?.prompt &&
    !r3.body.entries.red.prompt.includes(r3.body.entries.blue.entry_url) &&
    !r3.body.entries.blue.prompt.includes(r3.body.entries.red.entry_url));
  check('红蓝提示词席位分化（执红方 / 执蓝方）',
    /执红方/.test(r3.body.entries.red.prompt) && /执蓝方/.test(r3.body.entries.blue.prompt));

  const joinOf = async entry => {
    const av = await viewOf(entry);
    return await req(toRel(av.view.links.join_url) + '&view=json');
  };
  const [ja, jb] = await Promise.all([joinOf(r3.body.entries.red.entry_url), joinOf(r3.body.entries.blue.entry_url)]);
  check('两个 Agent 各自纯 GET 入座', ja.status === 200 && ja.body.seat_joined === true &&
    jb.status === 200 && jb.body.seat_joined === true);

  const live3 = await waitStatus(id3, 'live', null, 5000);
  check('双方入座后执局器转 live', live3.ok);

  // 双方各提交一条意图
  const ia = await viewOf(r3.body.entries.red.entry_url);
  const ib = await viewOf(r3.body.entries.blue.entry_url);
  const uA = toRel(ia.view.links.intent_url_template.replace('{op}', 'engage').replace('{arg}', 'blue').replace('{seq}', '1')) + '&view=json';
  const uB = toRel(ib.view.links.intent_url_template.replace('{op}', 'move_to').replace('{arg}', 'C').replace('{seq}', '1')) + '&view=json';
  const [ra, rb] = await Promise.all([req(uA), req(uB)]);
  check('红蓝意图同时被接受', ra.status === 200 && rb.status === 200 &&
    /已接收/.test(ra.body.operation_result || '') && /已接收/.test(rb.body.operation_result || ''),
    'red=' + ra.status + ' blue=' + rb.status);

  const fin3 = await waitResolve(id3, 50000);
  check('Agent×Agent 完成裁定（KO 或时限判和）', fin3.ok,
    fin3.ok ? '胜方 ' + (fin3.v.winner ?? '平局') + ' · ' + fin3.v.resolved_reason : '超时未结束');

  /* ========== 观战安全与 HTML 页 ========== */
  const sp = await spectate(id3);
  check('观战 JSON 不含席位凭证',
    !JSON.stringify(sp).includes('seat_key') && !JSON.stringify(sp).includes('keyHash'));
  const page = await req('/g/' + id3);
  check('观战 HTML 含位置列与自动刷新（auto 专属）',
    page.status === 200 && /<th>位置<\/th>/.test(page.text) && /refresh/.test(page.text));
  check('观战 HTML 不含任何席位凭证',
    !page.text.includes('seat_key') && !/m_[a-z0-9]{6}\/(red|blue)\/[a-f0-9]{64}/.test(page.text));

  /* ========== 房间注销：离开邀请页不该把空房间挂到 TTL ========== */
  const rClose = await jpost('/api/matches', {
    mode: 'elimination',
    seats: [
      { seat: 'player', kind: 'human', team: 'red', name: '我' },
      { seat: 'blue', kind: 'agent', team: 'blue', name: '来访 Agent' }
    ],
    colliders: COLLIDERS, totalToKill: 6
  });
  check('建房下发 close_token', rClose.status === 201 && !!rClose.body.close_token);
  const cid = rClose.body.match_id;
  const bad = await jpost('/api/matches/' + cid + '/close', { close_token: 'wrong' });
  check('错误的注销凭证被拒（403）', bad.status === 403);
  const okClose = await jpost('/api/matches/' + cid + '/close', { close_token: rClose.body.close_token });
  check('房主可用 close_token 注销房间', okClose.status === 200 && okClose.body.closed === true);
  const gone = await req('/api/matches/' + cid + '/status');
  check('注销后房间立即消失（不必等 TTL）', gone.status === 404);

  const rDuel = await jpost('/api/duel', { host_name: '我', guest_kind: 'human' });
  const did = rDuel.body.match_id;
  const badDuel = await jpost('/api/duel/' + did + '/close', { host_key: 'x' });
  check('对决房间注销需要房主凭证（403）', badDuel.status === 403);
  const okDuel = await jpost('/api/duel/' + did + '/close', { host_key: rDuel.body.host_key });
  check('对决房间可被房主注销', okDuel.status === 200 && okDuel.body.closed === true);

} catch (err) {
  check('脚本执行无异常', false, err && err.stack || String(err));
} finally {
  child.kill();
}

console.log('\n===== AI 对 AI 执局验收 ' + pass + '/' + (pass + fail) + ' 通过，' + fail + ' 失败 =====');
setTimeout(() => process.exit(fail ? 1 : 0), 300);
