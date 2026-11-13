/* ------------------------------------------------------------------
   1v1 对决 · 统一对手源（OpponentSource）
   ------------------------------------------------------------------
   三种驱动产出同一个 view 形状，主循环永远不知道对面是真人、本地算法
   还是外部大模型 —— 这正是「选择对手」不该写成 if-else 的原因。

   view = {
     status: 'waiting'|'live'|'resolved', winner: null|'red'|'blue',
     self:     { hp, alive, joined },
     opponent: { pose:{x,z,y,yaw,firing}|null, hp, alive, joined, name, kind },
     events:   [{ type:'opponent_fire'|'incoming_hit', ... }],
     label:    string,      // HUD「谁在想」
     lease:    string|null, // HUD 租约/连接状态
     online:   bool
   }

   · NetworkOpponent —— 真人（或未来常驻 Agent 客户端），服务端权威血量
   · LocalOpponent   —— 内置算法，纯本地，离线可玩，明确标注「非大模型」
   · AgentOpponent   —— 外部 LLM，复用已验证的纯 GET 意图通道 + 动作租约，
                        本地执行器把语义意图翻译成连续位姿（不逐帧问模型）
------------------------------------------------------------------ */

import { AgentDriver } from '../drivers/agent-driver.js';
import { createMatchState, updateEntity, MatchStatus } from '../core/match-state.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const BOUND = 11.6;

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
      self: v.self,
      opponent: { ...v.opponent, name: v.opponent.name || this.name, kind: this.kind },
      events: v.events || [],
      label: !this.session.online ? '连接中断 · 正在重试'
        : !v.opponent.joined ? '等待对方通过入口链接加入…'
          : v.status === 'resolved' ? '对局结束'
            : v.status === 'live' ? `${v.opponent.name} · 已接入` : '等待双方就绪',
      lease: this.session.online ? '链路正常 · 服务端裁定血量' : '离线 · 重连中',
      online: this.session.online
    };
    return this._view;
  }

  reportHit(damage) { return this.session.event('hit', damage); }
  reportFire() { return this.session.event('fire'); }
  reportEnd() { return this.session.event('end'); }
  dispose() {}
}

/* ---------------- 内置算法（本地，离线可玩） ---------------- */

export class LocalOpponent {
  constructor({ name = '内置算法', seed = 7 } = {}) {
    this.name = name;
    this.kind = 'engine';
    this.tag = '内置算法 · 非大模型';
    this.selfHp = 100; this.oppHp = 100;
    this.status = 'live'; this.winner = null;
    this.pos = { x: -3.2, z: -8.4 };
    this.yaw = 0;
    this.t = seed * 0.37;
    this.fireT = 1.5;
    this.orbitDir = 1;
    this.events = [];
  }

  get isLocal() { return true; }

  tick(dt, self) {
    if (this.status === 'resolved') return this._view([]);
    this.t += dt;
    const R = 7.4;
    const a = this.t * .42 * this.orbitDir;
    const tx = clamp(self.x + Math.cos(a) * R, -BOUND, BOUND);
    const tz = clamp(self.z + Math.sin(a) * R, -BOUND, BOUND);
    const k = Math.min(1, dt * 1.8);
    this.pos.x += (tx - this.pos.x) * k;
    this.pos.z += (tz - this.pos.z) * k;
    this.yaw = Math.atan2(self.x - this.pos.x, -(self.z - this.pos.z));

    const ev = [];
    this.fireT -= dt;
    if (this.fireT <= 0) {
      this.fireT = 1.15 + Math.random() * .9;
      ev.push({ type: 'opponent_fire', from: 'blue' });
      const dist = Math.hypot(self.x - this.pos.x, self.z - this.pos.z);
      const chance = clamp(.66 - dist * .022, .16, .66);
      if (Math.random() < chance) {
        const dmg = 9 + Math.random() * 7;
        this.selfHp = Math.max(0, this.selfHp - dmg);
        ev.push({ type: 'incoming_hit', damage: dmg });
        if (this.selfHp <= 0) { this.status = 'resolved'; this.winner = 'blue'; }
      }
    }
    return this._view(ev);
  }

  _view(events) {
    return {
      status: this.status, winner: this.winner,
      self: { hp: this.selfHp, alive: this.selfHp > 0, joined: true },
      opponent: {
        pose: { x: this.pos.x, z: this.pos.z, y: 0, yaw: this.yaw, firing: false },
        hp: this.oppHp, alive: this.oppHp > 0, joined: true,
        name: this.name, kind: 'engine'
      },
      events,
      label: this.status === 'resolved' ? '对局结束' : '正在侧翼机动',
      lease: '本地模拟 · 不联网',
      online: true
    };
  }

  reportHit(damage) {
    if (this.status === 'resolved') return Promise.resolve({ duplicate: true });
    this.oppHp = Math.max(0, this.oppHp - (Number(damage) || 0));
    if (this.oppHp <= 0) { this.status = 'resolved'; this.winner = 'red'; }
    return Promise.resolve({ hit: true, opponent_hp: this.oppHp, status: this.status });
  }
  reportFire() { return Promise.resolve({}); }
  reportEnd() { return Promise.resolve({}); }
  dispose() {}
}

/* ---------------- 外部 Agent（纯 GET 意图 → 对等对手） ----------------
   复用已验证 38 项协议的 AgentSession + AgentDriver：
   · Agent 只提交低频语义意图，租约内由本地执行器跑连续控制
   · 房主把双方位姿/血量写进 MatchState 上报，Agent 页面能看到真实文字战场
   · 血量在本地结算（房主权威过渡版），终局通过 finish() 让 Agent 进入赛后交流
---------------------------------------------------------------------- */

export class AgentOpponent {
  constructor({ session, room, colliders = [], name = '外部 Agent' } = {}) {
    this.session = session;             // AgentSession（已 createRoom）
    this.room = room;
    this.name = name;
    this.kind = 'agent';
    this.tag = '外部 Agent · 纯 GET 意图';
    this.driver = new AgentDriver('blue', room.lease_ms);
    this.state = createMatchState({
      matchId: room.match_id, mode: 'duel',
      seats: [
        { seat: 'player', kind: 'human', team: 'red', name: '我' },
        { seat: 'blue', kind: 'agent', team: 'blue', name }
      ],
      colliders, totalToKill: 1
    });
    this.state.status = MatchStatus.LIVE;
    this.selfHp = 100; this.oppHp = 100;
    this.status = 'live'; this.winner = null;
    this.pos = { x: -3.2, z: -8.4 };
    this.yaw = 0;
    this.t = 0; this.pullAcc = 0; this.pushAcc = 0;
    this.fireT = 1.6; this.events = [];
    this.lastOutcome = '对局已开始，等待你的第一条意图';
    this.finished = false;
  }

  get isLocal() { return false; }

  /** 开局立刻把 LIVE 同步给网关：意图通道要求 status=live 才收意图，
      否则外部 Agent 开局第一条意图会被 409 拒绝（等 0.3s 节流太晚）。 */
  start() {
    this.state.status = MatchStatus.LIVE;
    return this.session.push(this.state, this.lastOutcome);
  }

  tick(dt, self) {
    this.t += dt;
    this.pullAcc += dt; this.pushAcc += dt;
    const ev = [];

    if (this.pullAcc >= .25) {
      this.pullAcc = 0;
      this.session.pull().then(list => {
        for (const it of list) {
          if (it.seat !== 'blue') continue;
          const r = this.driver.accept(it.intent, it.seq);
          this.lastOutcome = r.ok
            ? `意图已执行：${it.intent.op}${it.intent.arg ? '(' + it.intent.arg + ')' : ''}`
            : `意图被拒绝：${r.reason}`;
        }
      }).catch(() => {});
    }
    if (this.pushAcc >= .30) {
      this.pushAcc = 0;
      updateEntity(this.state, 'player', {
        pos: { x: self.x, z: self.z }, yaw: self.yaw,
        hp: this.selfHp, alive: this.selfHp > 0
      });
      updateEntity(this.state, 'blue', {
        pos: { x: this.pos.x, z: this.pos.z },
        hp: this.oppHp, alive: this.oppHp > 0
      });
      this.state.tick++;
      this.session.push(this.state, this.lastOutcome).catch(() => {});
    }

    if (this.status !== 'resolved') {
      const ctl = this.driver.control(dt, {
        pos: { x: this.pos.x, z: this.pos.z, y: 0 },
        playerPos: { x: self.x, y: 1.7, z: self.z },
        t: this.t, bound: BOUND, phase: 0, radius: 7
      });
      const d = ctl.desired;
      const k = Math.min(1, dt * 1.9);
      this.pos.x += (clamp(d.x, -BOUND, BOUND) - this.pos.x) * k;
      this.pos.z += (clamp(d.z, -BOUND, BOUND) - this.pos.z) * k;
      this.yaw = Math.atan2(self.x - this.pos.x, -(self.z - this.pos.z));
      this.label = ctl.label;
      this.leaseRemain = ctl.remainingMs;
      this.expired = ctl.expired;

      this.fireT -= dt;
      if (this.fireT <= 0) {
        this.fireT = Math.max(.7, ctl.fireInterval * (1.15 + Math.random() * .8));
        ev.push({ type: 'opponent_fire', from: 'blue' });
        const dist = Math.hypot(self.x - this.pos.x, self.z - this.pos.z);
        const chance = clamp((1 - ctl.accuracy) * .72 - dist * .012, .12, .68);
        if (Math.random() < chance) {
          const dmg = 9 + Math.random() * 7;
          this.selfHp = Math.max(0, this.selfHp - dmg);
          ev.push({ type: 'incoming_hit', damage: dmg });
          if (this.selfHp <= 0) this._resolve('blue');
        }
      }
    }

    return {
      status: this.status, winner: this.winner,
      self: { hp: this.selfHp, alive: this.selfHp > 0, joined: true },
      opponent: {
        pose: { x: this.pos.x, z: this.pos.z, y: 0, yaw: this.yaw, firing: false },
        hp: this.oppHp, alive: this.oppHp > 0,
        joined: this.driver.connected, name: this.name, kind: 'agent'
      },
      events: ev,
      label: this.status === 'resolved' ? '对局结束'
        : this.driver.connected ? (this.label || '正在执行意图')
          : '等待外部 Agent 提交第一条意图',
      lease: this.expired ? '动作租约到期 · 自动固守'
        : this.driver.connected ? `动作租约剩余 ${(this.leaseRemain / 1000).toFixed(1)} 秒` : '尚未接入',
      online: this.session.online
    };
  }

  _resolve(winner) {
    if (this.status === 'resolved') return;
    this.status = 'resolved'; this.winner = winner;
  }

  reportHit(damage) {
    if (this.status === 'resolved') return Promise.resolve({ duplicate: true });
    this.oppHp = Math.max(0, this.oppHp - (Number(damage) || 0));
    if (this.oppHp <= 0) this._resolve('red');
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
