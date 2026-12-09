/* ------------------------------------------------------------------
   1v1 对决 · 统一对手源（OpponentSource）
   ------------------------------------------------------------------
   三种驱动产出同一个 view 形状：
   · NetworkOpponent —— 真人（服务端权威血量）
   · LocalOpponent   —— 内置战术 AI（状态机 + 真实掩体 + 碰撞避障 + 4 档强度 + 4 人格）
   · AgentOpponent   —— 外部 LLM（纯 GET 意图通道 + 动作租约）
------------------------------------------------------------------ */

import { AgentDriver } from '../drivers/agent-driver.js';
import { createMatchState, updateEntity, MatchStatus, segmentBlocked } from '../core/match-state.js';
import {
  getDifficulty,
  filterInteriorCover,
  resolveCircleColliders,
  computeAimThreat,
  findBestCoverSpot,
  findGrenadeThreat
} from '../core/tactical-ai.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const BOUND = 11.6;

/** 内置 AI 战术人格（无需外部大模型也能体验差异化战术风格） */
export const AI_PERSONAS = Object.freeze({
  sentinel: { id: 'sentinel', name: '哨卫 · 均衡战术', radius: 7.4, speed: 3.9, fireMul: 1.0, accBonus: 0, desc: '标准侧翼包抄与中距压制' },
  rusher:   { id: 'rusher',   name: '狂猎 · 激进突击', radius: 4.5, speed: 4.8, fireMul: 0.78, accBonus: 0.05, desc: '高速逼近贴脸爆发，高射速压制' },
  bastion:  { id: 'bastion',  name: '铁壁 · 掩体架枪', radius: 9.0, speed: 3.1, fireMul: 1.12, accBonus: 0.14, desc: '远距掩体卡点，单发高精准度' },
  phantom:  { id: 'phantom',  name: '幽灵 · 诡道游击', radius: 6.4, speed: 4.5, fireMul: 0.90, accBonus: 0.08, desc: '高频变向折返，规避预瞄线' }
});

function baseView(extra = {}) {
  return {
    status: 'waiting', winner: null,
    self: { hp: 100, alive: true, joined: true },
    opponent: {
      pose: null, hp: 100, alive: true, joined: false,
      name: '对手', kind: 'human'
    },
    events: [], label: '等待对手接入', lease: null, online: true,
    ...extra
  };
}

/* ---------------- 真人（跨网络，服务端权威血量） ---------------- */

export class NetworkOpponent {
  constructor(session, { name = '对手', kind = 'human' } = {}) {
    this.session = session;
    this.kind = kind;
    this.name = name;
    this.tag = kind === 'human' ? '真人对手 · 联机' : '外部 Agent · 联机';
    this._view = baseView({
      opponent: { pose: null, hp: 100, alive: true, joined: false, name, kind },
      label: '等待对方通过入口链接加入…'
    });
  }

  get isLocal() { return false; }

  tick(dt, self) {
    const v = this.session.tick(dt, self);
    if (!v) return this._view;
    this._view = {
      status: v.status, winner: v.winner,
      round: v.round || 1, bestOf: v.best_of || 1, scores: v.scores || { red: 0, blue: 0 },
      self: v.self,
      opponent: { ...v.opponent, name: v.opponent.name || this.name, kind: this.kind },
      events: v.events || [],
      label: !this.session.online ? '连接中断 · 正在重试'
        : !v.opponent.joined ? '等待对方通过入口链接加入…'
          : v.status === 'resolved' ? '对局结束'
            : v.status === 'live' ? `${v.opponent.name} · 已接入` : '等待双方就绪',
      lease: this.session.online ? `${this.session.transport || '链路正常'} · 服务端裁定血量` : '离线 · 重连中',
      online: this.session.online
    };
    return this._view;
  }

  reportHit(damage) { return this.session.event('hit', damage); }
  reportFire() { return this.session.event('fire'); }
  reportEnd() { return this.session.event('end'); }
  dispose() { try { this.session.close?.(); } catch (_) {} }
}

/* ---------------- 内置战术 AI（本地，状态机 + 真实掩体 + 碰撞） ---------------- */

export class LocalOpponent {
  constructor({ name = '内置算法', seed = 7, persona = 'sentinel', difficulty = 'normal', colliders = [], bestOf = 1 } = {}) {
    this.persona = AI_PERSONAS[persona] || AI_PERSONAS.sentinel;
    this.diff = getDifficulty(difficulty);
    this.name = name === '内置算法' && this.persona.id !== 'sentinel' ? this.persona.name : name;
    this.kind = 'engine';
    this.tag = `内置算法 · 非大模型 · ${this.persona.name.split(' · ')[0]} · ${this.diff.label}`;
    this.bestOf = [1, 3, 5].includes(bestOf) ? bestOf : 1;
    this.round = 1;
    this.scores = { red: 0, blue: 0 };
    this.pendingEvents = [];
    this.allColliders = colliders || [];
    this.colliders = filterInteriorCover(this.allColliders);
    this.selfHp = 100; this.oppHp = 100;
    this.status = 'live'; this.winner = null;
    this.pos = resolveCircleColliders(-3.2, -8.4, this.allColliders, 0.45, BOUND);
    this.vel = { x: 0, z: 0 };
    this.yaw = 0;
    this.crouch = 0;
    this.t = seed * 0.37;
    this.fireT = 1.1;
    this.ammo = 18;
    this.magSize = 18;
    this.reloadT = 0;
    this.stunT = 0;
    this.aiState = 'flank'; // flank | evade | cover | peek | push | reload
    this.stateT = 0;
    this.dodgeCd = 1.0;
    this.coverCd = 0;
    this.strafeDir = 1;
    this.strafeSwitchT = 1.6;
    this.lastHitT = -10;
    this.recentDmg = 0;
    this.coverSpot = null;
    this.dodgeDir = { x: 1, z: 0 };
    this.tacticalLabel = '侧翼机动';
    this.events = [];
  }

  get isLocal() { return true; }

  _roundPoint(winner) {
    const need = Math.ceil(this.bestOf / 2);
    this.scores[winner]++;
    if (this.scores[winner] >= need) {
      this.status = 'resolved'; this.winner = winner;
    } else {
      this.round++;
      this.selfHp = 100; this.oppHp = 100;
      this.ammo = this.magSize; this.reloadT = 0;
      this.aiState = 'flank'; this.coverSpot = null; this.crouch = 0;
      this.pos = resolveCircleColliders(-3.2, -8.4, this.allColliders, 0.45, BOUND);
      this.vel = { x: 0, z: 0 };
      this.pendingEvents.push({ type: 'round_end', winner, round: this.round, scores: { ...this.scores } });
    }
  }

  /** 油桶爆炸 / EMP：范围伤害与瘫痪（本地权威） */
  applyExplosion(center, radius, maxDmg, stunSec = 0) {
    if (this.status === 'resolved') return;
    const dist = Math.hypot(this.pos.x - center.x, this.pos.z - center.z);
    if (dist > radius) return;
    const dmg = Math.round(maxDmg * (1 - (dist / radius) * 0.7));
    this.oppHp = Math.max(0, this.oppHp - dmg);
    this.lastHitT = this.t;
    this.recentDmg += dmg;
    if (stunSec > 0) this.stunT = Math.max(this.stunT, stunSec);
    if (this.oppHp <= 0) this._roundPoint('red');
  }

  tick(dt, self) {
    if (this.status === 'resolved') return this._view([]);
    this.t += dt;
    if (this.stunT > 0) {
      this.stunT -= dt;
      this.crouch = 0.5;
      this.tacticalLabel = '遭受 EMP 震荡 · 传感器重启中';
      return this._view([]);
    }

    this.stateT = Math.max(0, this.stateT - dt);
    this.dodgeCd = Math.max(0, this.dodgeCd - dt);
    this.coverCd = Math.max(0, this.coverCd - dt);
    this.strafeSwitchT -= dt;
    this.recentDmg = Math.max(0, this.recentDmg - dt * 15);

    const dx = self.x - this.pos.x;
    const dz = self.z - this.pos.z;
    const dist = Math.hypot(dx, dz) || 1e-4;
    const toSelfX = dx / dist;
    const toSelfZ = dz / dist;
    const perpX = -toSelfZ;
    const perpZ = toSelfX;

    const blocked = this.colliders.length > 0 && segmentBlocked(this.pos, self, this.colliders);
    const aimThreat = computeAimThreat(
      { x: this.pos.x, y: 1.35 - this.crouch * 0.35, z: this.pos.z },
      { x: self.x, y: self.y ?? 1.7, z: self.z },
      self.yaw || 0,
      self.pitch || 0,
      !!self.firing,
      !blocked
    );

    // 换弹计时
    if (this.reloadT > 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) {
        this.ammo = this.magSize;
        if (this.aiState === 'reload') this.aiState = 'flank';
      }
    }

    // 1. 躲避 EMP 手雷
    const gThreat = findGrenadeThreat(this.pos, self.grenades || [], 6.5);
    if (gThreat && this.aiState !== 'evade') {
      this.aiState = 'evade';
      this.stateT = 0.6;
      this.dodgeDir = { x: gThreat.dirX, z: gThreat.dirZ };
      this.dodgeCd = 0.8;
    }

    // 2. 感知玩家准星瞄准或刚受击 → 触发闪避（含瞬蹲防爆头）
    const justHit = (this.t - this.lastHitT) < 0.25;
    if ((aimThreat > 0.50 || justHit) && this.dodgeCd <= 0 && this.aiState !== 'evade' && this.aiState !== 'reload') {
      const chance = clamp(this.diff.dodgeChance * (this.persona.id === 'phantom' ? 1.2 : 1.0), 0.2, 0.96);
      if (Math.random() < chance) {
        this.strafeDir = Math.random() < 0.72 ? -this.strafeDir : this.strafeDir;
        const sign = this.strafeDir >= 0 ? 1 : -1;
        const bx = perpX * sign + (dist < 5 ? -toSelfX * 0.4 : 0.1 * toSelfX);
        const bz = perpZ * sign + (dist < 5 ? -toSelfZ * 0.4 : 0.1 * toSelfZ);
        const bLen = Math.hypot(bx, bz) || 1;
        this.dodgeDir = { x: bx / bLen, z: bz / bLen };
        this.aiState = 'evade';
        this.stateT = 0.42 + Math.random() * 0.22;
        this.dodgeCd = this.diff.dodgeCooldown * (this.persona.id === 'phantom' ? 0.75 : 1.0);
      } else {
        this.dodgeCd = 0.4;
      }
    }

    // 3. 残血或换弹时寻找真实掩体背面
    if (this.aiState !== 'evade' && this.aiState !== 'cover' && this.aiState !== 'peek') {
      const lowHp = this.oppHp < this.diff.coverThreshold * 100 || this.recentDmg >= 34;
      const needHide = (this.reloadT > 0 || lowHp) && this.coverCd <= 0 && this.colliders.length > 0;
      if (needHide) {
        const spot = findBestCoverSpot(this.pos, self, this.allColliders, BOUND - 0.3);
        if (spot) {
          this.aiState = this.reloadT > 0 ? 'reload' : 'cover';
          this.stateT = this.reloadT > 0 ? Math.max(0.8, this.reloadT) : this.diff.coverHoldSec;
          this.coverSpot = spot;
          this.coverCd = 4.2;
          this.recentDmg = 0;
        }
      }
    }

    // 4. 玩家换弹时激进前压
    if (self.reloading && this.aiState === 'flank' && this.reloadT <= 0 && dist > 4.2 && this.oppHp > 35) {
      this.aiState = 'push';
      this.stateT = 1.25;
    }

    // 周期性 ADAD 变向
    if (this.strafeSwitchT <= 0) {
      this.strafeDir = -this.strafeDir;
      const base = this.persona.id === 'phantom' ? 0.85 : this.persona.id === 'rusher' ? 1.25 : 1.75;
      this.strafeSwitchT = (base + Math.random() * 0.9) / this.diff.speedMul;
    }

    // 5. 计算期望移动向量 + 下蹲动作
    let desiredX = this.pos.x, desiredZ = this.pos.z;
    let speedMul = this.persona.speed * this.diff.speedMul;
    let targetCrouch = 0;
    let wantFire = true;

    if (this.aiState === 'evade') {
      desiredX = this.pos.x + this.dodgeDir.x * 3.5;
      desiredZ = this.pos.z + this.dodgeDir.z * 3.5;
      speedMul *= 1.48;
      targetCrouch = aimThreat > 0.72 ? 0.85 : 0.25;
      this.tacticalLabel = '战术闪避 · 规避瞄准线';
      if (this.stateT <= 0) this.aiState = 'flank';
    } else if ((this.aiState === 'cover' || this.aiState === 'reload') && this.coverSpot) {
      desiredX = this.coverSpot.hide.x;
      desiredZ = this.coverSpot.hide.z;
      speedMul *= 1.15;
      targetCrouch = 0.9;
      wantFire = this.reloadT <= 0 && Math.hypot(this.pos.x - desiredX, this.pos.z - desiredZ) > 2.2;
      this.tacticalLabel = this.reloadT > 0 ? '掩体后换弹中' : '低血量 · 掩体规避';
      if (this.stateT <= 0 && this.reloadT <= 0) {
        this.aiState = 'peek';
        this.stateT = 1.2 + Math.random() * 0.4;
      }
    } else if (this.aiState === 'peek' && this.coverSpot) {
      desiredX = this.coverSpot.peek.x;
      desiredZ = this.coverSpot.peek.z;
      targetCrouch = 0.2;
      this.tacticalLabel = '掩体探头点射';
      if (this.stateT <= 0) {
        this.coverSpot = null;
        this.aiState = 'flank';
      }
    } else if (this.aiState === 'push') {
      desiredX = self.x - toSelfX * 3.8 + perpX * this.strafeDir * 1.4;
      desiredZ = self.z - toSelfZ * 3.8 + perpZ * this.strafeDir * 1.4;
      speedMul *= 1.22;
      this.tacticalLabel = '抓时机前压突击';
      if (this.stateT <= 0) this.aiState = 'flank';
    } else {
      // flank / 常规交战：保持最佳交战距离并做横向 ADAD 走位
      const prefR = this.persona.radius;
      const radialPush = clamp((dist - prefR) * 0.45, -1.0, 1.0);
      const strafeWeight = this.persona.id === 'bastion' ? 0.65 : 1.05;
      const mx = perpX * this.strafeDir * strafeWeight + toSelfX * radialPush;
      const mz = perpZ * this.strafeDir * strafeWeight + toSelfZ * radialPush;
      const mLen = Math.hypot(mx, mz) || 1;
      desiredX = this.pos.x + (mx / mLen) * 3.2;
      desiredZ = this.pos.z + (mz / mLen) * 3.2;
      targetCrouch = this.persona.id === 'bastion' && !blocked ? 0.55 : 0;
      this.tacticalLabel = blocked
        ? '视线受阻 · 绕掩体寻枪线'
        : this.persona.id === 'rusher' ? '狂猎突进 · 贴脸压制'
          : this.persona.id === 'bastion' ? '铁壁架枪 · 精准点射'
            : this.persona.id === 'phantom' ? '幽灵游击 · 高频变向' : '侧翼包抄交火';
    }

    this.crouch += (targetCrouch - this.crouch) * Math.min(1, dt * 10);

    // 速度平滑 + 真实碰撞避障（杜绝穿墙穿箱）
    const tx = desiredX - this.pos.x, tz = desiredZ - this.pos.z;
    const td = Math.hypot(tx, tz);
    const maxStepSpeed = speedMul * (1 - this.crouch * 0.25);
    const targetVx = td > 0.15 ? (tx / td) * Math.min(maxStepSpeed, td * 3.5) : 0;
    const targetVz = td > 0.15 ? (tz / td) * Math.min(maxStepSpeed, td * 3.5) : 0;
    const accel = 1 - Math.exp(-10 * dt);
    this.vel.x += (targetVx - this.vel.x) * accel;
    this.vel.z += (targetVz - this.vel.z) * accel;

    const moved = resolveCircleColliders(
      this.pos.x + this.vel.x * dt,
      this.pos.z + this.vel.z * dt,
      this.allColliders,
      0.45,
      BOUND
    );
    this.pos.x = moved.x;
    this.pos.z = moved.z;
    this.yaw = Math.atan2(self.x - this.pos.x, -(self.z - this.pos.z));

    // 6. 开火与弹匣换弹机制
    const ev = this.pendingEvents.splice(0);
    this.fireT -= dt;
    if (this.fireT <= 0 && this.reloadT <= 0 && wantFire && !blocked) {
      if (this.ammo <= 0) {
        this.reloadT = 1.45;
        this.fireT = 1.5;
        this.tacticalLabel = '弹匣打空 · 战术换弹';
      } else {
        this.ammo--;
        this.fireT = (0.72 + Math.random() * 0.55) * this.persona.fireMul * this.diff.fireInterval;
        const aimSpread = this.diff.accuracy * 0.9;
        const hitTarget = {
          x: self.x + (Math.random() - 0.5) * aimSpread,
          y: (self.y ?? 1.6) - 0.15 + (Math.random() - 0.5) * 0.3,
          z: self.z + (Math.random() - 0.5) * aimSpread
        };
        ev.push({ type: 'opponent_fire', from: 'blue', to: hitTarget });

        const diffAccBonus = (0.55 - this.diff.accuracy) * 0.38;
        const peekBonus = this.aiState === 'peek' ? 0.10 : 0;
        let chance = clamp(0.60 + this.persona.accBonus + diffAccBonus + peekBonus - dist * 0.020, 0.14, 0.80);
        if (this.aiState === 'evade') chance *= 0.72;
        if (Math.random() < chance) {
          const dmg = (8.5 + Math.random() * 6.5) * this.diff.dmgMul;
          this.selfHp = Math.max(0, this.selfHp - dmg);
          ev.push({ type: 'incoming_hit', damage: dmg });
          if (this.selfHp <= 0) this._roundPoint('blue');
        }
        if (this.ammo <= 0) {
          this.reloadT = 1.45;
        }
      }
    }
    return this._view(ev);
  }

  _view(events) {
    return {
      status: this.status, winner: this.winner,
      round: this.round, bestOf: this.bestOf, scores: { ...this.scores },
      self: { hp: this.selfHp, alive: this.selfHp > 0, joined: true },
      opponent: {
        pose: { x: this.pos.x, z: this.pos.z, y: 0, yaw: this.yaw, crouch: this.crouch, firing: false },
        hp: this.oppHp, alive: this.oppHp > 0, joined: true,
        name: this.name, kind: 'engine'
      },
      events,
      label: this.status === 'resolved' ? '对局结束' : this.tacticalLabel,
      lease: `本地模拟 · 不联网 · ${this.persona.name} · ${this.diff.label}`,
      online: true
    };
  }

  reportHit(damage) {
    if (this.status === 'resolved') return Promise.resolve({ duplicate: true });
    const d = Number(damage) || 0;
    this.oppHp = Math.max(0, this.oppHp - d);
    this.lastHitT = this.t;
    this.recentDmg += d;
    if (this.oppHp <= 0) this._roundPoint('red');
    return Promise.resolve({ hit: true, opponent_hp: this.oppHp, status: this.status });
  }
  reportFire() { return Promise.resolve({}); }
  reportEnd() { return Promise.resolve({}); }
  dispose() {}
}

/* ---------------- 外部 Agent（纯 GET / Fast-Path 意图 → 对等完全体对手） ---------------- */

export class AgentOpponent {
  constructor({ session, room, colliders = [], name = '外部 Agent', bestOf = 1 } = {}) {
    this.session = session;
    this.room = room;
    this.name = name;
    this.kind = 'agent';
    this.tag = '外部 Agent · 实时战术通道';
    this.bestOf = [1, 3, 5].includes(bestOf) ? bestOf : 1;
    this.round = 1;
    this.scores = { red: 0, blue: 0 };
    this.pendingEvents = [];
    this.allColliders = colliders || [];
    this.colliders = filterInteriorCover(this.allColliders);
    this.driver = new AgentDriver('blue', room.lease_ms);
    this.state = createMatchState({
      matchId: room.match_id, mode: 'duel',
      seats: [
        { seat: 'player', kind: 'human', team: 'red', name: '我' },
        { seat: 'blue', kind: 'agent', team: 'blue', name }
      ],
      colliders: this.allColliders, totalToKill: 1
    });
    this.state.status = MatchStatus.LIVE;
    this.selfHp = 100; this.oppHp = 100;
    this.status = 'live'; this.winner = null;
    this.pos = resolveCircleColliders(-3.2, -8.4, this.allColliders, 0.45, BOUND);
    this.vel = { x: 0, z: 0 };
    this.crouch = 0;
    this.yaw = 0;
    this.t = 0; this.pullAcc = 0; this.pushAcc = 0;
    this.pullInflight = false; this.pushInflight = false;
    this.fireT = 1.2; this.stunT = 0;
    this.events = [];
    this.lastOutcome = '对局已开始，等待你的第一条意图';
    this.thought = '';
    this.finished = false;
  }

  get isLocal() { return false; }

  start() {
    this.state.status = MatchStatus.LIVE;
    return this.session.push(this.state, this.lastOutcome);
  }

  _roundPoint(winner) {
    const need = Math.ceil(this.bestOf / 2);
    this.scores[winner]++;
    this.state.scores = { ...this.scores };
    if (this.scores[winner] >= need) {
      this._resolve(winner);
    } else {
      this.round++;
      this.selfHp = 100; this.oppHp = 100;
      this.stunT = 0; this.crouch = 0;
      this.pos = resolveCircleColliders(-3.2, -8.4, this.allColliders, 0.45, BOUND);
      this.vel = { x: 0, z: 0 };
      this.lastOutcome = `第 ${this.round - 1} 回合结束（红 ${this.scores.red}:${this.scores.blue} 蓝），进入第 ${this.round} 回合`;
      this.pendingEvents.push({ type: 'round_end', winner, round: this.round, scores: { ...this.scores } });
    }
  }

  tick(dt, self) {
    this.t += dt;
    this.pullAcc += dt; this.pushAcc += dt;
    const ev = this.pendingEvents.splice(0);

    // 带并发互斥锁的拉取/上报，绝不堆积请求造成卡顿
    if (this.pullAcc >= 0.18 && !this.pullInflight) {
      this.pullAcc = 0;
      this.pullInflight = true;
      this.session.pull().then(list => {
        for (const it of list) {
          if (it.seat !== 'blue') continue;
          const r = this.driver.accept(it.intent, it.seq);
          if (it.thought || it.intent?.thought) this.thought = it.thought || it.intent.thought;
          this.lastOutcome = r.ok
            ? `意图已执行：${it.intent.op}${it.intent.arg ? '(' + it.intent.arg + ')' : ''}`
            : `意图被拒绝：${r.reason}`;
        }
      }).catch(() => {}).finally(() => { this.pullInflight = false; });
    }
    if (this.pushAcc >= 0.24 && !this.pushInflight) {
      this.pushAcc = 0;
      this.pushInflight = true;
      updateEntity(this.state, 'player', {
        pos: { x: self.x, z: self.z }, yaw: self.yaw,
        hp: this.selfHp, alive: this.selfHp > 0
      });
      updateEntity(this.state, 'blue', {
        pos: { x: this.pos.x, z: this.pos.z }, yaw: this.yaw,
        hp: this.oppHp, alive: this.oppHp > 0
      });
      this.state.tick++;
      this.state.clockSec = this.t;
      this.session.push(this.state, this.lastOutcome)
        .catch(() => {})
        .finally(() => { this.pushInflight = false; });
    }

    if (this.status !== 'resolved') {
      if (this.stunT > 0) {
        this.stunT -= dt;
        this.crouch += (0.6 - this.crouch) * Math.min(1, dt * 10);
        this.label = '遭受 EMP 震荡 · 传感器重启中';
      } else {
        const ctl = this.driver.control(dt, {
          pos: { x: this.pos.x, z: this.pos.z, y: 0 },
          playerPos: { x: self.x, y: 1.7, z: self.z },
          t: this.t, bound: BOUND, phase: 0, radius: 7.0
        });
        const d = ctl.desired;
        const targetCrouch = ctl.crouch || 0;
        this.crouch += (targetCrouch - this.crouch) * Math.min(1, dt * 10);

        // 平滑速度 + 真实碰撞避障（与内置算法同等级物理手感，杜绝穿墙瞬移）
        const tx = clamp(d.x, -BOUND, BOUND) - this.pos.x;
        const tz = clamp(d.z, -BOUND, BOUND) - this.pos.z;
        const td = Math.hypot(tx, tz);
        const maxSpeed = (ctl.fireMode === 'aggressive' ? 4.4 : 3.9) * (1 - this.crouch * 0.25);
        const targetVx = td > 0.14 ? (tx / td) * Math.min(maxSpeed, td * 3.4) : 0;
        const targetVz = td > 0.14 ? (tz / td) * Math.min(maxSpeed, td * 3.4) : 0;
        const accel = 1 - Math.exp(-9.5 * dt);
        this.vel.x += (targetVx - this.vel.x) * accel;
        this.vel.z += (targetVz - this.vel.z) * accel;

        const moved = resolveCircleColliders(
          this.pos.x + this.vel.x * dt,
          this.pos.z + this.vel.z * dt,
          this.allColliders,
          0.45,
          BOUND
        );
        this.pos.x = moved.x;
        this.pos.z = moved.z;
        this.yaw = Math.atan2(self.x - this.pos.x, -(self.z - this.pos.z));
        this.label = ctl.label;
        if (ctl.thought) this.thought = ctl.thought;
        this.leaseRemain = ctl.remainingMs;
        this.expired = ctl.expired;

        // 视线遮挡判定：绝不隔墙开黑枪，并附带真实弹道落点
        const blocked = this.colliders.length > 0 && segmentBlocked(this.pos, self, this.colliders);
        this.fireT -= dt;
        if (this.fireT <= 0 && !blocked) {
          this.fireT = Math.max(0.65, ctl.fireInterval * (0.95 + Math.random() * 0.45));
          const spread = ctl.accuracy * 0.85;
          const hitTarget = {
            x: self.x + (Math.random() - 0.5) * spread,
            y: (self.y ?? 1.6) - 0.12 + (Math.random() - 0.5) * 0.26,
            z: self.z + (Math.random() - 0.5) * spread
          };
          ev.push({ type: 'opponent_fire', from: 'blue', to: hitTarget });
          const dist = Math.hypot(self.x - this.pos.x, self.z - this.pos.z);
          const chance = clamp((1 - ctl.accuracy) * 0.72 - dist * 0.013, 0.14, 0.68);
          if (Math.random() < chance) {
            const dmg = 9 + Math.random() * 6.5;
            this.selfHp = Math.max(0, this.selfHp - dmg);
            ev.push({ type: 'incoming_hit', damage: dmg });
            if (this.selfHp <= 0) this._roundPoint('blue');
          }
        }
      }
    }

    const rttTxt = this.session.lastRttMs ? ` · ${this.session.lastRttMs}ms` : '';
    const displayLabel = this.status === 'resolved' ? '对局结束'
      : this.thought ? `${this.label || '战术执行'} · 「${this.thought}」`
        : this.driver.connected ? (this.label || '正在执行意图')
          : '等待外部 Agent 提交第一条意图';

    return {
      status: this.status, winner: this.winner,
      round: this.round, bestOf: this.bestOf, scores: { ...this.scores },
      self: { hp: this.selfHp, alive: this.selfHp > 0, joined: true },
      opponent: {
        pose: { x: this.pos.x, z: this.pos.z, y: 0, yaw: this.yaw, crouch: this.crouch, firing: false },
        hp: this.oppHp, alive: this.oppHp > 0,
        joined: this.driver.connected, name: this.name, kind: 'agent'
      },
      events: ev,
      label: displayLabel,
      lease: this.expired ? `动作租约到期 · 自动固守${rttTxt}`
        : this.driver.connected ? `动作租约剩余 ${(this.leaseRemain / 1000).toFixed(1)} 秒${rttTxt}` : `等待指令${rttTxt}`,
      online: this.session.online
    };
  }

  _resolve(winner) {
    if (this.status === 'resolved') return;
    this.status = 'resolved'; this.winner = winner;
  }

  applyExplosion(center, radius, maxDmg, stunSec = 0) {
    if (this.status === 'resolved') return;
    const dist = Math.hypot(this.pos.x - center.x, this.pos.z - center.z);
    if (dist <= radius) {
      if (stunSec > 0) this.stunT = Math.max(this.stunT, stunSec);
      this.reportHit(Math.round(maxDmg * (1 - (dist / radius) * 0.7)));
    }
  }

  reportHit(damage) {
    if (this.status === 'resolved') return Promise.resolve({ duplicate: true });
    this.oppHp = Math.max(0, this.oppHp - (Number(damage) || 0));
    if (this.oppHp <= 0) this._roundPoint('red');
    return Promise.resolve({ hit: true, opponent_hp: this.oppHp, status: this.status });
  }
  reportFire() { return Promise.resolve({}); }

  finish(win) {
    if (this.finished) return;
    this.finished = true;
    this.state.status = MatchStatus.RESOLVED;
    this.state.resolvedReason = win ? '蓝方被击倒' : '红方阵亡';
    try { this.session.finish(this.state, '对局结束，请进入赛后交流'); } catch (_) {}
  }
  dispose() {}
}
