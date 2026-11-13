/* ------------------------------------------------------------------
   内置算法驱动。把 EnemyManager 原本内嵌的悬停 / 绕圈 / 开火决策抽到这里，
   与 AgentDriver 实现同一个 control() 接口 —— 不是空壳，是真实的另一种驱动。
   difficulty 可标定并随局固化，供「Agent 对算法」评测复现。
------------------------------------------------------------------ */

import { CombatDriver } from '../core/combat-driver.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export const DIFFICULTY = Object.freeze({
  easy:   { accuracy: .85, fireInterval: 1.35, radiusScale: 1.18, label: '新兵' },
  normal: { accuracy: .55, fireInterval: 1.00, radiusScale: 1.00, label: '标准' },
  hard:   { accuracy: .30, fireInterval: .78, radiusScale: .88, label: '老兵' }
});

export class EngineDriver extends CombatDriver {
  constructor(seatId, difficulty = 'normal') {
    super('engine', seatId);
    this.configure(difficulty);
  }

  configure(d) {
    const k = DIFFICULTY[d] || DIFFICULTY.normal;
    this.difficulty = DIFFICULTY[d] ? d : 'normal';
    this.params = { ...k };
    return this;
  }

  get label() { return `内置算法 · ${this.params.label}`; }
  get sourceTag() { return '内置算法 · 非大模型'; }

  /**
   * 连续控制层输出。返回纯对象，不依赖 three。
   * ctx: { pos, playerPos, t, bound, radius, orbit, phase }
   */
  control(_dt, ctx) {
    const { playerPos, t, bound = 11.2 } = ctx;
    const radius = (ctx.radius ?? 8) * this.params.radiusScale;
    const dx = playerPos.x - ctx.pos.x, dz = playerPos.z - ctx.pos.z;
    const angle = Math.atan2(dz, dx) + (ctx.orbit ?? 1) * .55;
    return {
      desired: {
        x: clamp(playerPos.x - Math.cos(angle) * radius, -bound, bound),
        y: 2.1 + Math.sin(t * 1.1 + (ctx.phase ?? 0)) * .65,
        z: clamp(playerPos.z - Math.sin(angle) * radius, -bound, bound)
      },
      accuracy: this.params.accuracy,
      fireInterval: this.params.fireInterval,
      fireMode: 'normal',
      label: '巡逻警戒'
    };
  }

  async decide() { return null; }   // 本地同步驱动，无跨网络意图
}
