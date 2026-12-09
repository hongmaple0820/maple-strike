/* ------------------------------------------------------------------
   统一驱动契约 / 意图白名单 / 动作租约
   纯逻辑模块，不依赖 DOM 与 three.js：浏览器、网关、验收脚本共用同一份实现。
   这是「一次决策管多帧」的支点：外部 Agent 不能逐帧控制，只能续约一个语义意图。
------------------------------------------------------------------ */

export const DEFAULT_LEASE_MS = 5000;
export const INTENT_RATE_LIMIT = 5;              // 每席位每秒最多 5 次
export const HOLD_INTENT = Object.freeze({ op: 'hold', arg: '', expired: true });

/** 意图白名单。arg 由 validateIntent 逐项校验，服务端绝不执行表外操作。 */
export const INTENT_OPS = Object.freeze({
  move_to:    { arg: 'cover_or_xy', desc: '移动到掩体节点或坐标' },
  hold:       { arg: 'empty',       desc: '固守当前位置' },
  engage:     { arg: 'seat',        desc: '压制指定席位' },
  reposition: { arg: 'bearing_dist',desc: '按方位与距离机动' },
  reload:     { arg: 'empty',       desc: '换弹' },
  signal:     { arg: 'short_text',  desc: '向队友发信号' }
});

/** 掩体节点：与 world.js 的庭院布局对应，供提示词与快照共用。 */
export const COVER_NODES = Object.freeze({
  A: { x: -7.5, z: -6.0 }, B: { x: 7.0, z: -6.5 }, C: { x: -7.0, z: 5.5 },
  D: { x: 7.5, z: 5.0 },   E: { x: 0.0, z: 0.0 }
});

const SAFE_ARG = /^[\p{L}\p{N}_.,:\-\s]{0,64}$/u;
const SEAT_ARG = /^[a-z0-9_]{1,32}$/;

function num(v, lo, hi) {
  const n = Number(v);
  return Number.isFinite(n) && n >= lo && n <= hi;
}

/** 清洗可选的战术思考字段（仅供 HUD / 观战展示，不参与执行）。 */
export function sanitizeThought(v) {
  if (v === undefined || v === null) return '';
  return String(v).replace(/[<>&"'`\r\n]/g, '').trim().slice(0, 64);
}

/**
 * 校验并归一化意图。返回 { ok, intent, reason }。
 * 任何来自 URL / 网络的意图都必须先过这里；这也是防提示词注入的最后一道兜底。
 */
export function validateIntent(raw) {
  if (!raw || typeof raw !== 'object') return { ok: false, reason: '意图格式无效' };
  const op = String(raw.op ?? '').trim().toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(INTENT_OPS, op))
    return { ok: false, reason: '意图不在白名单内：' + op };
  const arg = String(raw.arg ?? '').trim();
  if (!SAFE_ARG.test(arg)) return { ok: false, reason: '参数含非法字符或超长' };
  const thought = sanitizeThought(raw.thought);
  const attach = intent => (thought ? { ...intent, thought } : intent);

  if (INTENT_OPS[op].arg === 'empty' && arg !== '')
    return { ok: false, reason: '该意图不接受参数' };

  if (op === 'move_to') {
    if (arg === '') return { ok: false, reason: 'move_to 需要掩体节点 A—E 或坐标 x,z' };
    if (Object.prototype.hasOwnProperty.call(COVER_NODES, arg.toUpperCase())) {
      return { ok: true, intent: attach({ op, arg: arg.toUpperCase() }) };
    }
    const p = arg.split(',').map(s => s.trim());
    if (p.length !== 2 || !num(p[0], -12.4, 12.4) || !num(p[1], -12.4, 12.4))
      return { ok: false, reason: 'move_to 参数应为 A—E 或 x,z（±12.4）' };
    return { ok: true, intent: attach({ op, arg: `${Number(p[0])},${Number(p[1])}` }) };
  }

  if (op === 'engage') {
    const target = arg.toLowerCase();
    if (!SEAT_ARG.test(target))
      return { ok: false, reason: 'engage 需要合法席位标识' };
    return { ok: true, intent: attach({ op, arg: target }) };
  }

  if (op === 'reposition') {
    const p = arg.split(',').map(s => s.trim());
    if (p.length !== 2 || !num(p[0], -3.15, 3.15) || !num(p[1], 0, 18))
      return { ok: false, reason: 'reposition 参数应为 弧度,米' };
    return { ok: true, intent: attach({ op, arg: `${Number(p[0])},${Number(p[1])}` }) };
  }

  return { ok: true, intent: attach({ op, arg }) };
}

/** 把意图解析成执行器可直接用的目标点 / 布尔标志。 */
export function resolveIntent(intent) {
  if (!intent) return { mode: 'hold', expired: true };
  switch (intent.op) {
    case 'move_to': {
      const c = COVER_NODES[intent.arg];
      if (c) return { mode: 'move', x: c.x, z: c.z, label: intent.arg };
      if (intent.arg) {
        const [x, z] = intent.arg.split(',').map(Number);
        return { mode: 'move', x, z, label: '坐标点' };
      }
      return { mode: 'hold' };
    }
    case 'reposition': {
      const [b, d] = intent.arg.split(',').map(Number);
      return { mode: 'vector', bearing: b, distance: d };
    }
    case 'engage':  return { mode: 'engage', seat: intent.arg, aggressive: true };
    case 'reload':  return { mode: 'reload' };
    case 'signal':  return { mode: 'signal', text: intent.arg };
    case 'hold':
    default:        return { mode: 'hold', expired: !!intent.expired };
  }
}

/**
 * 动作租约：一次提交管 1.5 秒，期间执行器自主跑连续控制。
 * 到期未续约自动降级 hold —— Agent 掉线不会让实体失控。
 */
export class ActionLease {
  constructor(leaseMs = DEFAULT_LEASE_MS, rateLimit = INTENT_RATE_LIMIT) {
    this.leaseMs = leaseMs;
    this.minIntervalMs = 1000 / rateLimit;
    this.intent = null;
    this.submittedAt = -Infinity;
    this.lastSubmitAt = -Infinity;
    this.seq = 0;
    this.lastSeq = -1;
  }

  /** 返回 { ok, reason, duplicate }。duplicate 表示幂等重放，不重复计费。 */
  submit(intent, nowMs = Date.now(), seq = null) {
    if (seq !== null && seq !== undefined) {
      if (!Number.isInteger(Number(seq))) return { ok: false, reason: '序号无效' };
      if (Number(seq) <= this.lastSeq) return { ok: true, duplicate: true, intent: this.intent };
    }
    if (nowMs - this.lastSubmitAt < this.minIntervalMs)
      return { ok: false, reason: '意图频率超限（最多 ' + INTENT_RATE_LIMIT + ' 次/秒）' };
    this.intent = intent;
    this.submittedAt = nowMs;
    this.lastSubmitAt = nowMs;
    if (seq !== null && seq !== undefined) this.lastSeq = Number(seq);
    return { ok: true, intent, seq: this.seq++ };
  }

  remaining(nowMs = Date.now()) {
    return Math.max(0, this.leaseMs - (nowMs - this.submittedAt));
  }

  /** 当前有效意图；过期返回 hold 且带 expired 标记。 */
  current(nowMs = Date.now()) {
    if (!this.intent || this.remaining(nowMs) <= 0) return HOLD_INTENT;
    return this.intent;
  }

  get expired() { return this.remaining() <= 0; }
  reset() {
    this.intent = null; this.submittedAt = -Infinity;
    this.lastSubmitAt = -Infinity; this.lastSeq = -1; this.seq = 0;
  }
}

/**
 * 席位驱动基类。MatchCore 只认 decide() 返回的 Intent，
 * 永远不知道对面是人、内置算法还是跨网络的 Agent。
 */
export class CombatDriver {
  constructor(kind, seatId) {
    if (!['human', 'engine', 'agent'].includes(kind)) throw new Error('未知驱动类型：' + kind);
    this.kind = kind;
    this.seatId = seatId;
    this.lease = new ActionLease();
  }
  async decide(_seatView) { throw new Error('CombatDriver.decide 必须由子类实现'); }
  onEvent(_event) {}
  get label() { return this.kind; }
}
