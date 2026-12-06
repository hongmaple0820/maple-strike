/* ------------------------------------------------------------------
   内置战术算法驱动（状态机 AI）：
   · 感知玩家准星瞄准威胁 → 触发侧滑/喷射闪避（evade）
   · 受击/低血量 → 解算真实掩体背面躲避（cover）→ 探头点射（peek）
   · 躲避 EMP 手雷爆炸圈
   · 小队扇区包抄 + ADAD 折返机动，避免多机扎堆或死板绕圈
   · 4 档强度（新兵 / 标准 / 老兵 / 噩梦）全面标定反应与命中参数
   注意：多个无人机共享同一个 EngineDriver 实例，所有每机独立 FSM
   状态均存储在 ctx.aiState 中，互不串扰。
------------------------------------------------------------------ */

import { CombatDriver } from '../core/combat-driver.js';
import {
  AI_DIFFICULTY,
  getDifficulty,
  findBestCoverSpot,
  computeSquadFlankAngle,
  findGrenadeThreat
} from '../core/tactical-ai.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export const DIFFICULTY = AI_DIFFICULTY;

function ensureAiState(ctx) {
  if (ctx.aiState) return ctx.aiState;
  return {
    state: 'flank',
    stateT: 0,
    dodgeCd: 1.2,
    coverCd: 0,
    strafeDir: ctx.orbit ?? 1,
    strafeSwitchT: 2.0,
    lastHitT: -10,
    recentDmg: 0,
    lastDodgeT: -10,
    coverSpot: null,
    dodgeVec: { x: 0, y: 0, z: 0 }
  };
}

export class EngineDriver extends CombatDriver {
  constructor(seatId, difficulty = 'normal') {
    super('engine', seatId);
    this.configure(difficulty);
  }

  configure(d) {
    const k = getDifficulty(d);
    this.difficulty = k.id;
    this.params = { ...k };
    return this;
  }

  get label() { return `内置算法 · ${this.params.label}`; }
  get sourceTag() { return '内置算法 · 非大模型'; }

  /**
   * 连续控制层输出。返回纯对象，不依赖 three。
   * ctx: { pos, playerPos, playerVel, t, bound, radius, orbit, phase, hp, maxHp,
   *        shield, roleId, isBoss, colliders, aimThreat, hasLOS, aliveRank,
   *        aliveTotal, grenades, dodgeMul, aiState }
   */
  control(dt, ctx) {
    const {
      pos,
      playerPos,
      t = 0,
      bound = 11.2,
      hp = 100,
      maxHp = 100,
      roleId = 'assault',
      isBoss = false,
      colliders = [],
      aimThreat = 0,
      hasLOS = true,
      aliveRank = 0,
      aliveTotal = 1,
      grenades = [],
      dodgeMul = 1.0
    } = ctx;

    const p = this.params;
    const st = ensureAiState(ctx);
    st.stateT = Math.max(0, (st.stateT || 0) - dt);
    st.dodgeCd = Math.max(0, (st.dodgeCd || 0) - dt);
    st.coverCd = Math.max(0, (st.coverCd || 0) - dt);
    st.strafeSwitchT = (st.strafeSwitchT || 0) - dt;
    st.recentDmg = Math.max(0, (st.recentDmg || 0) - dt * 16);

    const dx = playerPos.x - pos.x;
    const dz = playerPos.z - pos.z;
    const dist = Math.hypot(dx, dz) || 1e-4;
    const toPlayerX = dx / dist;
    const toPlayerZ = dz / dist;
    const perpX = -toPlayerZ;
    const perpZ = toPlayerX;

    let dodgeImpulse = null;
    let justDodged = false;

    const bossOverdrive = isBoss && hp < maxHp * 0.5;
    const hpRatio = maxHp > 0 ? hp / maxHp : 1;

    // 1. 最高优先级：躲避 EMP 脉冲手雷
    const gThreat = findGrenadeThreat(pos, grenades, 6.8);
    if (gThreat && st.state !== 'evade') {
      const power = p.dodgePower * Math.max(1.0, dodgeMul);
      st.state = 'evade';
      st.stateT = 0.55;
      st.dodgeCd = Math.max(0.6, p.dodgeCooldown * 0.65);
      st.lastDodgeT = t;
      st.dodgeVec = { x: gThreat.dirX * power, y: 2.2, z: gThreat.dirZ * power };
      dodgeImpulse = { ...st.dodgeVec };
      justDodged = true;
    }

    // 2. 次高优先级：准星瞄准威胁或刚受击 → 触发侧滑/喷射闪避
    const justHit = (t - (st.lastHitT ?? -10)) < 0.25;
    const threatened = aimThreat > 0.52 || justHit;
    if (!justDodged && threatened && st.dodgeCd <= 0 && st.state !== 'evade') {
      const chance = clamp(p.dodgeChance * (bossOverdrive ? 1.2 : 1.0) * (justHit ? 1.15 : 1.0), 0.15, 0.98);
      if (Math.random() < chance) {
        st.strafeDir = Math.random() < 0.7 ? -(st.strafeDir || 1) : (st.strafeDir || 1);
        const dirSign = st.strafeDir >= 0 ? 1 : -1;
        const backBias = dist < 5.5 ? -0.45 : 0.15;
        const vx = perpX * dirSign + toPlayerX * backBias;
        const vz = perpZ * dirSign + toPlayerZ * backBias;
        const vLen = Math.hypot(vx, vz) || 1;
        const power = p.dodgePower * dodgeMul * (bossOverdrive ? 1.18 : 1.0);
        const vertKick = pos.y < 2.2 ? 2.4 : (Math.random() - 0.35) * 2.2;

        st.state = 'evade';
        st.stateT = 0.45 + Math.random() * 0.2;
        st.dodgeCd = p.dodgeCooldown * (bossOverdrive ? 0.72 : 1.0);
        st.lastDodgeT = t;
        st.dodgeVec = { x: (vx / vLen) * power, y: vertKick, z: (vz / vLen) * power };
        dodgeImpulse = { ...st.dodgeVec };
        justDodged = true;
      } else {
        // 未触发闪避也稍微冷却，避免每帧反复掷骰
        st.dodgeCd = 0.45;
      }
    }

    // 3. 掩体战术：低血量或短时承伤过高时寻找真实掩体背面
    if (st.state !== 'evade' && st.state !== 'cover' && st.state !== 'peek') {
      const needCover = (hpRatio < p.coverThreshold || st.recentDmg >= 38) && st.coverCd <= 0 && (roleId !== 'assault' || hpRatio < 0.35);
      if (needCover && colliders.length > 0) {
        const spot = findBestCoverSpot(pos, playerPos, colliders, bound);
        if (spot) {
          st.state = 'cover';
          st.stateT = p.coverHoldSec;
          st.coverSpot = spot;
          st.coverCd = 4.6;
          st.recentDmg = 0;
        }
      }
    }

    // 4. 状态转换与目标点计算
    let desiredX = pos.x;
    let desiredY = 2.1 + Math.sin(t * 1.35 + (ctx.phase ?? 0)) * 0.6;
    let desiredZ = pos.z;
    let fireMode = 'normal';
    let accMul = 1.0;
    let fireMul = 1.0;
    let wantFire = true;
    let label = '侧翼机动';

    // 周期性 ADAD 折返
    if (st.strafeSwitchT <= 0) {
      st.strafeDir = -(st.strafeDir || 1);
      const baseCycle = roleId === 'scout' ? 1.3 : roleId === 'sniper' ? 2.6 : 1.9;
      st.strafeSwitchT = (baseCycle + Math.random() * 1.1) / p.speedMul;
    }

    if (st.state === 'evade') {
      desiredX = clamp(pos.x + (st.dodgeVec?.x || perpX * 4) * 0.45, -bound, bound);
      desiredZ = clamp(pos.z + (st.dodgeVec?.z || perpZ * 4) * 0.45, -bound, bound);
      desiredY = clamp(pos.y + (st.dodgeVec?.y || 0) * 0.25, 1.45, 4.3);
      fireMode = 'evasive';
      accMul = 1.12; // 闪避中精度略降，保证公平手感
      label = '喷射闪避';
      if (st.stateT <= 0) {
        st.state = roleId === 'sniper' ? 'sniper_hold' : (bossOverdrive ? 'boss_overdrive' : 'flank');
      }
    } else if (st.state === 'cover' && st.coverSpot) {
      desiredX = st.coverSpot.hide.x;
      desiredZ = st.coverSpot.hide.z;
      desiredY = 1.45; // 压低高度贴近掩体后方
      wantFire = Math.hypot(pos.x - desiredX, pos.z - desiredZ) > 2.2;
      fireMode = 'defensive';
      label = '掩体规避';
      if (st.stateT <= 0) {
        st.state = 'peek';
        st.stateT = 1.15 + Math.random() * 0.45;
      }
    } else if (st.state === 'peek' && st.coverSpot) {
      desiredX = st.coverSpot.peek.x;
      desiredZ = st.coverSpot.peek.z;
      desiredY = 2.05;
      fireMode = 'peek';
      accMul = 0.88; // 探头点射更准
      fireMul = 0.85;
      label = '探头点射';
      if (st.stateT <= 0) {
        st.coverSpot = null;
        st.state = roleId === 'sniper' ? 'sniper_hold' : 'flank';
      }
    } else {
      // 常规交战姿态分化
      if (bossOverdrive) st.state = 'boss_overdrive';
      else if (roleId === 'sniper') st.state = 'sniper_hold';
      else if (roleId === 'assault' && dist > 6.0 && hasLOS) st.state = 'push';
      else st.state = 'flank';

      const flankOffset = computeSquadFlankAngle(aliveRank, aliveTotal);
      const baseAngle = Math.atan2(pos.z - playerPos.z, pos.x - playerPos.x);
      const stepAngle = st.strafeDir * (roleId === 'scout' ? 0.82 : 0.56) + flankOffset * 0.35;

      let targetRadius = (ctx.radius ?? 8.0);
      if (st.state === 'sniper_hold') {
        targetRadius = Math.max(10.5, targetRadius);
        desiredY = 3.25 + Math.sin(t * 0.9 + (ctx.phase ?? 0)) * 0.45;
        accMul = 0.72;
        label = '高空狙击';
      } else if (st.state === 'push') {
        targetRadius = Math.max(4.4, targetRadius * 0.68);
        desiredY = 1.9 + Math.sin(t * 1.6 + (ctx.phase ?? 0)) * 0.55;
        fireMul = 0.88;
        fireMode = 'aggressive';
        label = '突击压制';
      } else if (st.state === 'boss_overdrive') {
        targetRadius = 6.2;
        desiredY = 2.55 + Math.sin(t * 2.4 + (ctx.phase ?? 0)) * 0.85;
        accMul = 0.85;
        fireMul = 0.78;
        fireMode = 'aggressive';
        label = '狂暴歼灭';
      } else {
        targetRadius = targetRadius * (roleId === 'heavy' ? 0.96 : 0.88);
        desiredY = (roleId === 'scout' ? 2.55 : 2.05) + Math.sin(t * 1.45 + (ctx.phase ?? 0)) * 0.65;
        label = hasLOS ? '扇区包抄' : '绕掩寻线';
      }

      const desiredAngle = baseAngle + stepAngle;
      desiredX = clamp(playerPos.x + Math.cos(desiredAngle) * targetRadius, -bound, bound);
      desiredZ = clamp(playerPos.z + Math.sin(desiredAngle) * targetRadius, -bound, bound);
    }

    return {
      desired: { x: desiredX, y: desiredY, z: desiredZ },
      accuracy: clamp(p.accuracy * accMul, 0.08, 0.95),
      fireInterval: Math.max(0.45, p.fireInterval * fireMul),
      fireMode,
      label,
      state: st.state,
      wantFire,
      dodgeImpulse,
      justDodged
    };
  }

  async decide() { return null; } // 本地同步驱动，无跨网络意图
}
