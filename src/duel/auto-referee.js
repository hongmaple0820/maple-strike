/* ------------------------------------------------------------------
   AutoReferee · 服务端执局器（AI 对 AI / Agent 对内置算法 · 人类只观战）
   ------------------------------------------------------------------
   纯 Node 模块：无 DOM、无 three 依赖，可被网关直接 import。
   与浏览器执局完全同参，保证「同一颗大脑」在两边行为一致：
   · 内置算法脑 = LocalOpponent 的轨道 / 射速 / 命中公式（R=7.4 · k=dt*1.8
     · fireT 1.15+rand*.9 · chance clamp(.66-dist*.022,.16,.66)）
   · Agent 席   = AgentDriver.control 的「意图→连续控制」翻译（动作租约
     到期自动固守，Agent 掉线不会冻结对局）
   · 命中与血量服务端权威：唯一的写路径是 Agent 的纯 GET 意图链接。
------------------------------------------------------------------ */

import { AgentDriver } from '../drivers/agent-driver.js';
import { resolveIntent } from '../core/combat-driver.js';
import { pushEvent, updateEntity, MatchStatus, TERMINAL, segmentBlocked } from '../core/match-state.js';
import { findBestCoverSpot, resolveCircleColliders } from '../core/tactical-ai.js';

export const REFEREE_STEP_MS = 100;          // 10Hz 执局
const DT = REFEREE_STEP_MS / 1000;
const BOUND = 11.6;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/**
 * 内置算法脑。射速与命中公式与浏览器 LocalOpponent 逐项对齐，
 * 但机动改为绕场地中心：AI 对 AI 时双方都在动，若各自绕对手机动，
 * 两个目标点会互相追逐并被边界钳制到同一角落（实测间距 0.4 米）。
 * 因此改为同向圆周 + 相位对侧，再叠加贴身分离力。
 */
class EngineBrain {
  constructor(seed = 0) {
    this.t = .37 + seed;
    this.phase = seed ? Math.PI : 0;   // 圆周对侧站位
    this.strafeDir = seed ? -1 : 1;
    this.switchT = 2.0 + (seed % 1.2);
    this.coverSpot = null;
    this.coverT = 0;
  }
  control(dt, self, foe, selfHp = 100, colliders = []) {
    this.t += dt;
    this.switchT -= dt;
    this.coverT = Math.max(0, this.coverT - dt);
    if (this.switchT <= 0) {
      this.strafeDir = -this.strafeDir;
      this.switchT = 1.6 + Math.random() * 1.1;
    }

    const ORBIT = 5.2, MIN_GAP = 3.8;
    let tx, tz, label = '正在侧翼机动';

    const dx = self.x - foe.x, dz = self.z - foe.z;
    const d = Math.hypot(dx, dz) || 1e-6;
    const losBlk = segmentBlocked(self, foe, (colliders || []).filter(c => (c.max?.y ?? 3) <= 3.2));

    if (selfHp < 42 && this.coverT <= 0 && colliders.length > 0 && !losBlk) {
      this.coverSpot = findBestCoverSpot(self, foe, colliders, BOUND - 0.3);
      if (this.coverSpot) this.coverT = 1.3;
    }

    if (this.coverT > 0 && this.coverSpot) {
      tx = this.coverSpot.hide.x;
      tz = this.coverSpot.hide.z;
      label = '掩体战术规避';
    } else if (losBlk) {
      // 视线被中心柱/掩体遮挡时，沿垂直方向主动拉枪线，避免双方在柱子两侧僵持
      tx = self.x + (-dz / d) * 5.8 * this.strafeDir;
      tz = self.z + (dx / d) * 5.8 * this.strafeDir;
      label = '绕掩体拉枪线';
    } else {
      const a = this.t * .46 * this.strafeDir + this.phase;
      tx = Math.cos(a) * ORBIT;
      tz = Math.sin(a) * ORBIT;
    }

    if (d < MIN_GAP) {                 // 贴身时沿背离方向推开
      const push = (MIN_GAP - d) * 1.5;
      tx += dx / d * push; tz += dz / d * push;
    }
    const k = Math.min(1, dt * 2.2);
    const next = resolveCircleColliders(
      self.x + (tx - self.x) * k,
      self.z + (tz - self.z) * k,
      colliders,
      0.45,
      BOUND
    );
    return {
      desired: next,
      fireInterval: this.coverT > 0 ? 1.15 : 0.92,
      accuracy: this.coverT > 0 ? .52 : .64,
      label
    };
  }
}

export class AutoReferee {
  /** m 为网关 matches Map 的对局条目（见 createAutoDuel）。 */
  constructor(m) {
    this.m = m;
    this.brains = new Map();
    this.fireT = new Map();
    let i = 0;
    for (const [seat, s] of m.seats) {
      if (s.kind === 'agent') {
        const brain = new AgentDriver(seat);
        // 意图路由写的是席位对象上的 s.lease；驱动必须读同一个租约实例，
        // 否则外部意图永远到不了驱动（驱动会一直按固守处理）。
        brain.lease = s.lease;
        this.brains.set(seat, brain);
      } else {
        this.brains.set(seat, new EngineBrain(i * 2.6));
      }
      this.fireT.set(seat, 1.5 + i * .4);    // 错开首发，避免同帧互射
      i++;
    }
    this.t = 0;
    this.timer = setInterval(() => {
      try { this.step(); }
      catch (e) { console.error('[referee]', e); this.stop(); }
    }, REFEREE_STEP_MS);
  }

  step() {
    const m = this.m, st = m.state;
    if (st.status === MatchStatus.RESOLVED) { this.stop(); return; }

    // 所有席位入座 → LIVE（agent 席靠 GET join，engine 席创建即就位）
    if (st.status === MatchStatus.WAITING) {
      if ([...m.seats.values()].every(s => s.joined)) {
        st.status = MatchStatus.LIVE;
        st.lastOutcome = '双方已就位，对局开始';
        pushEvent(st, 'duel_start', {});
      } else return;
    }
    if (st.status !== MatchStatus.LIVE) return;

    st.tick++; st.clockSec += DT; this.t += DT;
    const seats = [...m.seats.keys()];
    const e = st.entities;
    const posOf = seat => ({ x: e[seat].pos.x, z: e[seat].pos.z });

    // 1) 每席位：驱动 → 期望位姿 → 收敛写入实体（Agent 席复用租约翻译）
    for (const seat of seats) {
      if (!e[seat].alive) continue;
      const s = m.seats.get(seat);
      const foe = seats.find(x => x !== seat);
      const self = posOf(seat), foePos = posOf(foe);
      let desired, accuracy, fireInterval, label;
      if (s.kind === 'agent') {
        const brain = this.brains.get(seat);
        const ctl = brain.control(DT, {
          pos: { x: self.x, z: self.z, y: 0 },
          playerPos: { x: foePos.x, y: 1.7, z: foePos.z },
          t: this.t, bound: BOUND, phase: seat === 'red' ? 0 : 1.7, radius: 7
        });
        // 平滑移动 + 真实碰撞避障（修复过去直接瞬移到目标掩体的 bug）
        const tx = clamp(ctl.desired.x, -BOUND, BOUND) - self.x;
        const tz = clamp(ctl.desired.z, -BOUND, BOUND) - self.z;
        const td = Math.hypot(tx, tz);
        const maxStep = (ctl.fireMode === 'aggressive' ? 4.8 : 4.3) * DT;
        let nx = self.x, nz = self.z;
        if (td > 0.08) {
          const step = Math.min(maxStep, td);
          nx = self.x + (tx / td) * step;
          nz = self.z + (tz / td) * step;
        }
        desired = resolveCircleColliders(nx, nz, st.colliders || [], 0.45, BOUND);
        accuracy = ctl.accuracy;
        fireInterval = ctl.fireInterval;
        // control() 只在租约到期时更新 lastLabel；活跃意图按模式现算观战标签
        const r = resolveIntent(brain.lease.current());
        label = ctl.expired ? '动作租约到期 · 自动固守'
          : r.mode === 'move' ? '正在向 ' + (r.label || '目标点') + ' 转移'
          : r.mode === 'engage' ? '正在压制 ' + (r.seat || '目标')
          : r.mode === 'vector' ? '正在机动 ' + (r.distance ?? 0) + ' 米'
          : r.mode === 'reload' ? '正在换弹调整火力'
          : '固守当前位置';
      } else {
        const ctl = this.brains.get(seat).control(DT, self, foePos, e[seat].hp, st.colliders || []);
        desired = ctl.desired; accuracy = ctl.accuracy;
        fireInterval = ctl.fireInterval; label = ctl.label;
      }
      // 防止对局双方长期互卡死角：若连续无视线，引擎侧提前结束躲掩体并加速绕柱拉枪线
      const preLosBlk = segmentBlocked(self, foePos, (st.colliders || []).filter(c => (c.max?.y ?? 3) <= 3.2));
      if (s.kind !== 'agent' && preLosBlk) {
        const eb = this.brains.get(seat);
        if (eb) {
          if (eb.coverT > 0) eb.coverT = Math.max(0, eb.coverT - DT * 3.5);
          eb.t += DT * 1.4;
        }
      }
      updateEntity(st, seat, {
        pos: { x: clamp(desired.x, -BOUND, BOUND), z: clamp(desired.z, -BOUND, BOUND) },
        yaw: Math.atan2(foePos.x - desired.x, -(foePos.z - desired.z))
      });
      s.brainLabel = label || '';
      const distNow = Math.hypot(foePos.x - self.x, foePos.z - self.z);
      const losBlk = segmentBlocked(self, foePos, (st.colliders || []).filter(c => (c.max?.y ?? 3) <= 3.2));
      if (s.kind !== 'agent') {
        s.thought = e[seat].hp < 40
          ? `血量告急(${Math.round(e[seat].hp)}HP) · 距敌 ${distNow.toFixed(1)}m · 拉扯规避`
          : losBlk
            ? `视线被掩体遮挡 · 距敌 ${distNow.toFixed(1)}m · 绕侧翼寻找枪线`
            : `视野开阔(${distNow.toFixed(1)}m) · 锁定对手持续压制`;
      } else if (!s.thought) {
        s.thought = `${label || '等待意图'} · 距敌 ${distNow.toFixed(1)}m`;
      }
      s.lastCtl = { accuracy, fireInterval };
    }

    // 2) 开火与命中：Agent 与内置算法采用完全对等的射速、命中与视线掩体判定
    for (const seat of seats) {
      if (!e[seat].alive) continue;
      const foe = seats.find(x => x !== seat);
      if (!e[foe].alive) continue;
      const self = posOf(seat), foePos = posOf(foe);
      const dist = Math.hypot(foePos.x - self.x, foePos.z - self.z);
      const losBlk = segmentBlocked(self, foePos, (st.colliders || []).filter(c => (c.max?.y ?? 3) <= 3.2));
      let ft = (this.fireT.get(seat) ?? 1.5) - DT;
      if (ft <= 0) {
        if (losBlk) {
          // 视线被掩体完全遮挡时不开黑枪，保留短检测间隔以便一探头即开火（tick 持续推进不冻结）
          this.fireT.set(seat, 0.25);
          continue;
        }
        const s = m.seats.get(seat);
        // AgentDriver 在 engage 下传 accuracy=0.32(低散布)、fireInterval=0.72；统一映射为公平对等参数
        let baseIv = s.lastCtl?.fireInterval ?? 0.92;
        let baseAcc = s.lastCtl?.accuracy ?? 0.64;
        if (s.kind === 'agent') {
          const curOp = this.brains.get(seat)?.lease?.current?.()?.op;
          if (curOp === 'engage') { baseIv = 0.88; baseAcc = 0.66; }
          else if (curOp === 'hold') { baseIv = 1.04; baseAcc = 0.62; }
          else { baseIv = 1.02; baseAcc = 0.58; }
        }
        const iv = clamp(baseIv * (0.85 + Math.random() * 0.30), 0.70, 1.45);
        ft = iv;
        pushEvent(st, 'fire', { by: seat, at: foe, sound: 'gunfire' });
        const foeInCover = m.seats.get(foe)?.kind !== 'agent' && (this.brains.get(foe)?.coverT ?? 0) > 0;
        const coverPenalty = foeInCover ? 0.08 : 0;
        const chance = clamp(baseAcc - dist * 0.011 - coverPenalty, 0.25, 0.74);
        if (Math.random() < chance) {
          const dmg = Math.round(14 + Math.random() * 8);
          const hp = Math.max(0, Math.round(e[foe].hp - dmg));
          updateEntity(st, foe, { hp, alive: hp > 0 });
          pushEvent(st, 'hit', { by: seat, at: foe, damage: dmg, hp });
          if (hp <= 0) { this.resolve(foe); return; }
        }
      }
      this.fireT.set(seat, ft);
    }

    // 3) 时限判和
    if (st.clockSec >= st.durationSec) { this.resolve(null, TERMINAL.TIMEOUT); return; }
    try { this.m.onTick?.(); } catch (_) {}
  }

  resolve(loser, reason = TERMINAL.WIN) {
    const st = this.m.state;
    if (st.status === MatchStatus.RESOLVED) return;
    st.status = MatchStatus.RESOLVED;
    if (reason === TERMINAL.TIMEOUT) {
      st.result = { winner: null, reason };
      st.resolvedReason = '时限已到，判定平局';
    } else {
      const winner = loser === null ? null : [...this.m.seats.keys()].find(x => x !== loser);
      st.result = { winner, reason };
      st.resolvedReason = (st.entities[winner]?.name || winner) + ' 击倒对手获胜';
    }
    st.lastOutcome = '对局结束：' + st.resolvedReason;
    pushEvent(st, 'resolved', st.result);
    try { this.m.onTick?.(); } catch (_) {}
    try { this.m.onResolved?.(st.result); } catch (_) {}
    this.stop();
  }

  stop() {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    if (this.m && this.m.referee === this) this.m.referee = null;
  }
}
