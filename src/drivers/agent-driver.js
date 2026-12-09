/* ------------------------------------------------------------------
   外部 Agent 驱动。跨网络只收低频语义意图；每帧由本类把意图翻译成连续控制。
   分层架构：Agent 负责战术级决策，底层连续执行器负责平滑走位、交火拉扯、
   固定向量锚点（防 reposition 撞墙）与租约兜底，绝不阻塞 60Hz 主循环。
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
    this.lastThought = '';
    this.connected = false;
    this._anchorKey = null;
    this._anchorTarget = null;
    this._strafeDir = 1;
    this._strafeT = 1.6;
  }

  get label() { return '外部 AI 对手'; }
  get sourceTag() { return '外部 Agent · 实时战术通道'; }

  /** 接收网关拉来的意图。返回 { ok, reason }；幂等重放由 ActionLease 处理。 */
  accept(intent, seq = null, nowMs = Date.now()) {
    const r = this.lease.submit(intent, nowMs, seq);
    if (r.ok && !r.duplicate) {
      this.intentCount++;
      this.connected = true;
      this.lastAccept = intent;
      this.lastLabel = labelOf(resolveIntent(intent));
      if (intent.thought) this.lastThought = intent.thought;
      this._anchorKey = null;
      this._anchorTarget = null;
    }
    return r;
  }

  remaining() { return this.lease.remaining(); }
  get expired() { return this.lease.expired; }

  /** 每帧调用：把当前有效意图转成与 EngineDriver 同形状的连续控制。 */
  control(dt, ctx) {
    const cur = this.lease.current();
    const r = resolveIntent(cur);
    const { playerPos, pos, bound = 11.2, t = 0, phase = 0, radius = 7.4 } = ctx;
    const hoverY = 2.1 + Math.sin(t * 1.1 + phase) * .42;
    let desired, fireMode = 'normal', accuracy = .50, fireInterval = .95, crouch = 0;

    this._strafeT -= (dt || 0.016);
    if (this._strafeT <= 0) {
      this._strafeDir = -this._strafeDir;
      this._strafeT = 1.4 + Math.random() * 0.9;
    }

    const dxP = playerPos.x - pos.x;
    const dzP = playerPos.z - pos.z;
    const distP = Math.hypot(dxP, dzP) || 1e-4;
    const toX = dxP / distP, toZ = dzP / distP;
    const perpX = -toZ, perpZ = toX;

    switch (r.mode) {
      case 'move':
        desired = { x: clamp(r.x, -bound, bound), y: hoverY, z: clamp(r.z, -bound, bound) };
        fireMode = 'moving'; accuracy = .56; fireInterval = 1.05;
        break;
      case 'vector': {
        // 锁定本次意图的目标锚点，避免每帧叠加 pos + dx 导致撞墙无限前冲
        const key = `${cur.op}:${cur.arg}:${this.lease.submittedAt}`;
        if (this._anchorKey !== key || !this._anchorTarget) {
          const dx = Math.sin(r.bearing) * r.distance;
          const dz = -Math.cos(r.bearing) * r.distance;
          this._anchorTarget = {
            x: clamp(pos.x + dx, -bound, bound),
            z: clamp(pos.z + dz, -bound, bound)
          };
          this._anchorKey = key;
        }
        desired = { x: this._anchorTarget.x, y: hoverY, z: this._anchorTarget.z };
        fireMode = 'flank'; accuracy = .48; fireInterval = .95;
        break;
      }
      case 'engage': {
        // 压制：维持理想交战半径 + 顺滑横向 ADAD 拉扯，避免原地站桩或撞墙
        const prefR = Math.min(radius, 6.8);
        const radial = clamp((distP - prefR) * 0.55, -1, 1);
        const mx = perpX * this._strafeDir * 1.15 + toX * radial;
        const mz = perpZ * this._strafeDir * 1.15 + toZ * radial;
        const mLen = Math.hypot(mx, mz) || 1;
        desired = {
          x: clamp(pos.x + (mx / mLen) * 3.0, -bound, bound),
          y: hoverY,
          z: clamp(pos.z + (mz / mLen) * 3.0, -bound, bound)
        };
        fireMode = 'aggressive'; accuracy = .34; fireInterval = .76;
        break;
      }
      case 'reload':
        desired = {
          x: clamp(pos.x - toX * 1.8 + perpX * this._strafeDir * 1.2, -bound, bound),
          y: hoverY,
          z: clamp(pos.z - toZ * 1.8 + perpZ * this._strafeDir * 1.2, -bound, bound)
        };
        fireMode = 'defensive'; accuracy = .70; fireInterval = 1.35; crouch = 0.7;
        break;
      case 'hold':
      default:
        desired = { x: pos.x, y: hoverY, z: pos.z };
        fireMode = 'defensive'; accuracy = .62; fireInterval = 1.10; crouch = 0.45;
        break;
    }

    if (cur.expired) {
      this.connected = false;
      this.lastLabel = '动作租约到期 · 自动固守';
    } else if (cur.op) {
      this.lastLabel = labelOf(r);
    }

    return {
      desired, accuracy, fireInterval, fireMode, crouch,
      label: this.lastLabel,
      thought: cur.thought || this.lastThought || '',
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
    case 'reload':  return '正在换弹调整火力';
    case 'signal':  return `战术信号：${r.text || ''}`;
    default:        return '固守当前位置';
  }
}
