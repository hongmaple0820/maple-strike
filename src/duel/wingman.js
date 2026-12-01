/* ------------------------------------------------------------------
   2v2 人机协同小队 · 友好 AI 僚机（「猎隼」战术协同单元）
   玩家在战中可通过 Z / X / C / V 实时下达小队指令：
     · Z 跟随掩护（保持 4m 护卫阵型）
     · X 侧翼包抄（切向敌方侧翼拉枪线）
     · C 集火压制（高速推进并提高射速）
     · V 原地固守（在当前位置架枪警戒）
------------------------------------------------------------------ */

import * as THREE from 'three';
import { Soldier } from './soldier.js';
import { segmentBlocked } from '../core/match-state.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const BOUND = 11.4;

export const WINGMAN_ORDERS = Object.freeze({
  follow: { key: 'Z', name: '跟随掩护', radio: '收到，保持在你侧翼护卫！' },
  flank:  { key: 'X', name: '侧翼包抄', radio: '正在绕侧翼拉枪线，准备交叉火力！' },
  push:   { key: 'C', name: '集火压制', radio: '火力全开，压制敌方目标！' },
  hold:   { key: 'V', name: '原地固守', radio: '已在当前点位架枪警戒！' }
});

export class Wingman {
  constructor(scene, M, { team = 'red', name = '猎隼 · 僚机', colliders = [] } = {}) {
    this.team = team;
    this.name = name;
    this.soldier = new Soldier(scene, M, { team, name });
    this.colliders = (colliders || []).filter(c => c.max.y <= 3.0);
    this.pos = new THREE.Vector3(team === 'red' ? -2.2 : 2.2, 0, team === 'red' ? 7.8 : -7.8);
    this.yaw = team === 'red' ? 0 : Math.PI;
    this.soldier.snap(this.pos.x, this.pos.z, this.yaw);
    this.hp = 100;
    this.alive = true;
    this.order = 'follow';
    this.holdPos = this.pos.clone();
    this.fireT = .9;
    this.t = Math.random() * 6;
    this.thought = '等待小队战术指令 (Z/X/C/V)';
  }

  setOrder(ord) {
    if (!WINGMAN_ORDERS[ord]) return null;
    this.order = ord;
    if (ord === 'hold') this.holdPos.copy(this.pos);
    this.thought = `${WINGMAN_ORDERS[ord].name} · 执行中`;
    return WINGMAN_ORDERS[ord];
  }

  damage(d) {
    if (!this.alive) return;
    this.hp = Math.max(0, this.hp - d);
    this.soldier.setHp(this.hp);
    this.soldier.hitFlash();
    if (this.hp <= 0) {
      this.alive = false;
      this.soldier.die();
      this.thought = '僚机已脱离战斗';
    }
  }

  /**
   * targets: [{ id, pos:{x,y,z}, alive, onHit(dmg, hitPoint) }]
   */
  update(dt, t, leaderPos, targets, effects, audio) {
    this.t += dt;
    if (!this.alive) { this.soldier.update(dt, t); return; }

    // 寻找最近存活敌方目标
    let foe = null, bestD = Infinity;
    for (const tg of targets) {
      if (!tg.alive) continue;
      const d = Math.hypot(tg.pos.x - this.pos.x, tg.pos.z - this.pos.z);
      if (d < bestD) { bestD = d; foe = tg; }
    }

    // 根据小队指令计算期望位置
    let tx = this.pos.x, tz = this.pos.z;
    if (this.order === 'hold') {
      tx = this.holdPos.x; tz = this.holdPos.z;
    } else if (this.order === 'flank' && foe) {
      const a = Math.atan2(this.pos.z - foe.pos.z, this.pos.x - foe.pos.x) + .9;
      tx = foe.pos.x + Math.cos(a) * 6.2;
      tz = foe.pos.z + Math.sin(a) * 6.2;
    } else if (this.order === 'push' && foe) {
      const dx = foe.pos.x - this.pos.x, dz = foe.pos.z - this.pos.z;
      const d = Math.hypot(dx, dz) || 1;
      tx = foe.pos.x - (dx / d) * 4.5 + Math.cos(this.t * 1.1) * 1.8;
      tz = foe.pos.z - (dz / d) * 4.5 + Math.sin(this.t * 1.1) * 1.8;
    } else {
      // follow：跟在玩家左后侧 3.4m 处并保持轻微战术走位
      const a = this.t * .5;
      tx = leaderPos.x - 2.6 + Math.cos(a) * 1.4;
      tz = leaderPos.z + 1.8 + Math.sin(a) * 1.4;
    }

    const spd = this.order === 'push' || this.order === 'flank' ? 2.6 : 2.1;
    const k = Math.min(1, dt * spd);
    this.pos.x = clamp(this.pos.x + (clamp(tx, -BOUND, BOUND) - this.pos.x) * k, -BOUND, BOUND);
    this.pos.z = clamp(this.pos.z + (clamp(tz, -BOUND, BOUND) - this.pos.z) * k, -BOUND, BOUND);

    if (foe) {
      this.yaw = Math.atan2(foe.pos.x - this.pos.x, -(foe.pos.z - this.pos.z));
      const blocked = this.colliders.length > 0 && segmentBlocked(this.pos, foe.pos, this.colliders);
      this.thought = blocked
        ? `${WINGMAN_ORDERS[this.order].name} · 视线受阻，绕掩体中`
        : `${WINGMAN_ORDERS[this.order].name} · 锁定目标 (${bestD.toFixed(1)}m)`;

      this.fireT -= dt;
      if (this.fireT <= 0 && !blocked && bestD < 20) {
        this.fireT = (this.order === 'push' ? .85 : 1.25) + Math.random() * .6;
        const from = this.soldier.muzzlePos();
        const to = new THREE.Vector3(foe.pos.x, foe.pos.y || 1.3, foe.pos.z);
        this.soldier.fireFlash();
        effects.tracer(from, to);
        effects.burst(from, new THREE.Vector3(0, 1, 0), new THREE.Color(.45, .85, 1), 6, 2.2, .03, .22, 0);
        audio.enemyShot(from);
        const chance = clamp(.68 - bestD * .02, .22, .68);
        if (Math.random() < chance) {
          const dmg = this.order === 'push' ? 24 : 18;
          foe.onHit?.(dmg, to);
        }
      }
    } else {
      this.yaw = Math.atan2(leaderPos.x - this.pos.x, -(leaderPos.z - this.pos.z));
      this.thought = `${WINGMAN_ORDERS[this.order].name} · 区域清静，警戒中`;
    }

    this.soldier.setPose(this.pos.x, this.pos.z, this.yaw);
    this.soldier.update(dt, t);
  }

  dispose() { this.soldier.dispose(); }
}
