/* ------------------------------------------------------------------
   可序列化对局状态 / 席位视图（感知过滤） / 中文文字战场
   纯逻辑，无 DOM 与 three 依赖。房主权威过渡版：状态在浏览器，
   由网关持有副本供外部 Agent 读取；接口形状与未来 30Hz 权威核心一致。
------------------------------------------------------------------ */

export const MatchStatus = Object.freeze({
  WAITING: 'waiting', READY: 'ready', LIVE: 'live',
  PAUSED: 'paused', RESOLVED: 'resolved', ARCHIVED: 'archived'
});

export const TERMINAL = Object.freeze({
  WIN: 'win', LOSS: 'loss', DRAW: 'draw',
  RESIGNED: 'resigned', TIMEOUT: 'timeout', ABORTED: 'aborted'
});

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function createMatchState({ matchId, mode = 'elimination', seats = [], colliders = [], totalToKill = 6 } = {}) {
  const entities = {};
  for (const s of seats) {
    entities[s.seat] = {
      id: s.seat, team: s.team || 'blue', kind: s.kind || 'engine',
      name: s.name || s.seat, pos: { x: 0, z: 0 }, yaw: 0,
      hp: 100, ammo: 30, alive: true, kills: 0, droneIndex: s.droneIndex ?? -1
    };
  }
  return {
    matchId, mode, status: MatchStatus.WAITING, tick: 0,
    clockSec: 0, durationSec: 300, totalToKill,
    entities, colliders, events: [], scores: {},
    result: null, resolvedReason: null, lastOutcome: '尚无操作结果',
    postgame: { messages: [], receipts: [] }
  };
}

export function updateEntity(state, seat, patch) {
  const e = state.entities[seat];
  if (!e) return null;
  Object.assign(e, patch);
  return e;
}

export function pushEvent(state, type, payload = {}) {
  const ev = { tick: state.tick, ts: Date.now(), type, ...payload };
  state.events.push(ev);
  if (state.events.length > 200) state.events.shift();
  return ev;
}

/* ---------- 感知过滤：绝不给参赛席位墙后实体的精确坐标 ---------- */

/** 2D 线段与 AABB 相交测试（slab method），只把高度够高的掩体当遮挡。 */
export function segmentBlocked(a, b, colliders) {
  const dx = b.x - a.x, dz = b.z - a.z;
  for (const c of colliders) {
    if (c.max && c.max.y < 1.2) continue;
    let t0 = 0, t1 = 1;
    for (const [o, d, lo, hi] of [[a.x, dx, c.min.x, c.max.x], [a.z, dz, c.min.z, c.max.z]]) {
      if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) { t0 = 2; break; } continue; }
      let ta = (lo - o) / d, tb = (hi - o) / d;
      if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
      if (t0 > t1) { t0 = 2; break; }
    }
    if (t0 <= t1 && t0 >= 0 && t0 <= 1) return true;
  }
  return false;
}

function bearingOf(self, other) {
  const dx = other.pos.x - self.pos.x, dz = other.pos.z - self.pos.z;
  const world = Math.atan2(dx, -dz);
  let b = world - (self.yaw || 0);
  while (b > Math.PI) b -= Math.PI * 2;
  while (b < -Math.PI) b += Math.PI * 2;
  return b;
}

/** 方位角转中文方向词。 */
export function bearingText(rad) {
  const deg = rad * 180 / Math.PI;
  const a = Math.abs(deg);
  let where;
  if (a < 18) where = '正前';
  else if (a < 70) where = deg < 0 ? '左前' : '右前';
  else if (a < 115) where = deg < 0 ? '左侧' : '右侧';
  else if (a < 160) where = deg < 0 ? '左后' : '右后';
  else where = '正后';
  return `${where} ${Math.round(a)}°`;
}

/**
 * 生成某一席位「本应能知道」的视图。
 * 观战者传 viewerSeat = null 得到全知视图（仅用于观战页与回放）。
 */
export function makeSeatView(state, viewerSeat, opts = {}) {
  const spectator = viewerSeat === null || viewerSeat === undefined;
  const self = spectator ? null : state.entities[viewerSeat];
  const visible = [];
  const heard = [];

  for (const [id, e] of Object.entries(state.entities)) {
    if (spectator) continue;
    if (id === viewerSeat || !e.alive) continue;
    const blocked = segmentBlocked(self.pos, e.pos, state.colliders || []);
    if (blocked) {
      // 被遮挡时只给最近一次声源方位，不给精确坐标
      const ev = [...state.events].reverse().find(x => x.by === id && x.sound);
      if (ev && Date.now() - ev.ts < 2500)
        heard.push({ type: ev.sound, bearing: Number(bearingOf(self, e).toFixed(2)), ageMs: Date.now() - ev.ts });
      continue;
    }
    visible.push({
      id, team: e.team, name: e.name,
      pos: [Number(e.pos.x.toFixed(2)), Number(e.pos.z.toFixed(2))],
      hp: Math.round(e.hp),
      bearing: Number(bearingOf(self, e).toFixed(2)),
      distance: Number(Math.hypot(e.pos.x - self.pos.x, e.pos.z - self.pos.z).toFixed(1)),
      inCover: !!opts.coverOf?.(e)
    });
  }

  const enemySeat = Object.keys(state.entities).find(id => id !== viewerSeat && state.entities[id]?.team !== self?.team)
    || Object.keys(state.entities).find(id => id !== viewerSeat) || 'player';

  return {
    match_id: state.matchId, seat: viewerSeat, enemy_seat: enemySeat, tick: state.tick,
    status: state.status, clock_sec: Math.round(state.clockSec),
    mode: state.mode,
    self: self ? {
      pos: [Number(self.pos.x.toFixed(2)), Number(self.pos.z.toFixed(2))],
      yaw: Number((self.yaw || 0).toFixed(2)),
      hp: Math.round(self.hp), ammo: Math.round(self.ammo),
      alive: self.alive, kills: self.kills
    } : null,
    visible, heard,
    score: state.scores || {},
    // 静态地图公开，避免 Agent 靠猜；掩体节点来自 combat-driver.js 的定义
    map: {
      bounds: 12.4,
      cover_nodes: ['A', 'B', 'C', 'D', 'E'],
      cover_coords: { A: [-7.5, -6.0], B: [7.0, -6.5], C: [-7.0, 5.5], D: [7.5, 5.0], E: [0.0, 0.0] }
    },
    lease: opts.lease ?? null,
    operation_result: state.lastOutcome,
    links: opts.links || {}
  };
}

/** 中文文字战场：纯 GET 轻量页必须在首屏就给出全部决策所需信息。 */
export function renderTextBoard(view, state) {
  if (view.status === MatchStatus.WAITING)
    return '【战场简报】对局尚未开始，等待双方入座。';
  if (view.status === MatchStatus.RESOLVED)
    return `【战场简报】对局已结束（${state.resolvedReason || '已裁定'}）。请停止提交意图，转入赛后交流。`;

  const s = view.self;
  const lines = [];
  lines.push(`【战场简报】第 ${view.tick} tick · 状态：交战中 · 敌方席位：${view.enemy_seat || 'player'} · 剩余 ${Math.max(0, Math.round((state.durationSec || 300) - view.clock_sec))} 秒`);
  if (s) lines.push(`你在 (${s.pos[0]}, ${s.pos[1]})，朝向 ${s.yaw}，血量 ${s.hp}，弹药 ${s.ammo}，击杀 ${s.kills}。`);
  lines.push('掩体坐标：A(-7.5,-6) · B(7,-6.5) · C(-7,5.5) · D(7.5,5) · E(0,0)');
  if (view.visible.length) {
    lines.push('视野内：');
    for (const e of view.visible)
      lines.push(`  · ${e.id}（${e.team}） · 坐标 (${e.pos[0]}, ${e.pos[1]}) · ${bearingText(e.bearing)} · ${e.distance} 米 · 血量 ${e.hp}${e.inCover ? ' · 掩体后' : ''}`);
  } else lines.push('视野内：无可见目标（可移向掩体绕线或依声源搜索）。');
  if (view.heard.length)
    for (const h of view.heard)
      lines.push(`声源：${bearingText(h.bearing)} · ${h.type} · ${(h.ageMs / 1000).toFixed(2)} 秒前（仅有方位，无精确坐标）`);
  if (view.lease)
    lines.push(`当前意图：${view.lease.intent || 'hold'}，租约剩余 ${(view.lease.remainingMs / 1000).toFixed(1)} 秒；到期自动固守。`);
  lines.push(`操作结果：${state.lastOutcome || '尚无操作结果'}`);
  return lines.join('\n');
}

/** 唯一终局出口。未来由 GameMode.judge 替换，协议层只认 resolved。 */
export function judge(state) {
  if (state.status === MatchStatus.RESOLVED) return state.result;
  const player = state.entities.player;
  const kills = Object.values(state.entities).reduce((a, e) => a + (e.kills || 0), 0);
  if (player && !player.alive) return { winner: 'blue', reason: TERMINAL.LOSS };
  if (kills >= state.totalToKill) return { winner: 'red', reason: TERMINAL.WIN };
  if (state.clockSec >= state.durationSec) return { winner: null, reason: TERMINAL.TIMEOUT };
  return 'ongoing';
}

/** 只保留可 JSON 序列化的字段，零深拷贝开销，供高频快照上报。 */
export function serialize(state) {
  const entities = {};
  for (const [k, e] of Object.entries(state.entities || {})) {
    entities[k] = {
      id: e.id, team: e.team, kind: e.kind, name: e.name,
      pos: { x: Number((e.pos?.x || 0).toFixed(3)), z: Number((e.pos?.z || 0).toFixed(3)) },
      yaw: Number((e.yaw || 0).toFixed(3)),
      hp: Math.round(e.hp ?? 100), ammo: Math.round(e.ammo ?? 30),
      alive: !!e.alive, kills: e.kills || 0, droneIndex: e.droneIndex ?? -1
    };
  }
  return {
    matchId: state.matchId, mode: state.mode, status: state.status,
    tick: state.tick, clockSec: Number((state.clockSec || 0).toFixed(2)),
    durationSec: state.durationSec, totalToKill: state.totalToKill,
    entities, scores: state.scores ? { ...state.scores } : {},
    result: state.result ? { ...state.result } : null,
    resolvedReason: state.resolvedReason,
    lastOutcome: state.lastOutcome,
    events: (state.events || []).slice(-32)
  };
}

export function hydrate(target, plain) {
  for (const k of ['matchId', 'mode', 'status', 'tick', 'clockSec', 'durationSec',
                   'totalToKill', 'entities', 'scores', 'result', 'resolvedReason',
                   'lastOutcome', 'events']) {
    if (plain[k] !== undefined) target[k] = plain[k];
  }
  return target;
}

export { clamp };
