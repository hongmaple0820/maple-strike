/* ------------------------------------------------------------------
   外部 Agent 驱动。跨网络只收低频语义意图；每帧由本类把意图翻译成连续控制。
   租约到期自动 hold —— Agent 掉线不会让实体失控，也不会阻塞 60Hz 主循环。
------------------------------------------------------------------ */

import { CombatDriver, ActionLease, resolveIntent, DEFAULT_LEASE_MS } from '../core/combat-driver.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class AgentDriver extends CombatDriver {
  constructor(seatId, leaseMs = DEFAULT_LEASE_MS) {
    super('agent', seatId);
    this.lease = new ActionLease(leaseMs);
    this.lastAccept = null;
    this.intentCount = 0;
    this.lastLabel = '等待意图';
    this.connected = false;
  }

  get label() { return '外部 AI 对手'; }
  get sourceTag() { return '外部 Agent · 跨网络'; }

  /** 接收网关拉来的意图。返回 { ok, reason }；幂等重放由 ActionLease 处理。 */
  accept(intent, seq = null, nowMs = Date.now()) {
    const r = this.lease.submit(intent, nowMs, seq);
    if (r.ok && !r.duplicate) {
      this.intentCount++;
      this.connected = true;
      this.lastAccept = intent;
      this.lastLabel = labelOf(resolveIntent(intent));
    }
    return r;
  }

  remaining() { return this.lease.remaining(); }
  get expired() { return this.lease.expired; }

  /** 每帧调用：把当前有效意图转成与 EngineDriver 同形状的连续控制。 */
  control(_dt, ctx) {
    const cur = this.lease.current();
    const r = resolveIntent(cur);
    const { playerPos, pos, bound = 11.2, t = 0, phase = 0, radius = 8 } = ctx;
    const hoverY = 2.1 + Math.sin(t * 1.1 + phase) * .42;
    let desired, fireMode = 'normal', accuracy = .55, fireInterval = 1;

    switch (r.mode) {
      case 'move':
        desired = { x: clamp(r.x, -bound, bound), y: hoverY, z: clamp(r.z, -bound, bound) };
        break;
      case 'vector': {
        // bearing 是相对自身朝向的弧度；这里用世界系方位近似，保证语义可执行
        const dx = Math.sin(r.bearing) * r.distance, dz = -Math.cos(r.bearing) * r.distance;
        desired = { x: clamp(pos.x + dx, -bound, bound), y: hoverY, z: clamp(pos.z + dz, -bound, bound) };
        break;
      }
      case 'engage':
        // 压制：贴近到交火距离但保持机动，射速与精度提升
        desired = {
          x: clamp(playerPos.x - Math.cos(t * .55) * Math.min(radius, 8), -bound, bound),
          y: hoverY,
          z: clamp(playerPos.z - Math.sin(t * .55) * Math.min(radius, 8), -bound, bound)
        };
        fireMode = 'aggressive'; accuracy = .32; fireInterval = .72;
        break;
      case 'hold':
      default:
        desired = { x: pos.x, y: hoverY, z: pos.z };
        fireMode = 'defensive'; accuracy = .75; fireInterval = 1.25;
        break;
    }

    if (cur.expired) {
      this.connected = false;
      this.lastLabel = '动作租约到期 · 自动固守';
    }

    return {
      desired, accuracy, fireInterval, fireMode,
      label: this.lastLabel,
      intent: cur.op,
      expired: !!cur.expired,
      remainingMs: this.lease.remaining()
    };
  }

  async decide() { return this.lease.current(); }
}

function labelOf(r) {
  switch (r.mode) {
    case 'move':    return `正在向 ${r.label || '目标点'} 转移`;
    case 'vector':  return `正在机动 ${r.distance ?? 0} 米`;
    case 'engage':  return `正在压制 ${r.seat || '目标'}`;
    case 'reload':  return '正在调整火力';
    case 'signal':  return '正在发信号';
    default:        return '固守当前位置';
  }
}
