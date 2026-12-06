import * as THREE from 'three';
import { EngineDriver } from './drivers/engine-driver.js';
import {
  getDifficulty,
  filterInteriorCover,
  computeAimThreat,
  computeLeadAim
} from './core/tactical-ai.js';
import { segmentBlocked } from './core/match-state.js';
import { getStage, generateEndlessWave } from './stages.js';

/* ------------------------------------------------------------------
   敌方战术无人机编队（5 种差异化兵种 + 能量护盾 + 双阶段 BOSS + 多波次）
   · scout（侦察）：高速高闪避，2 连发点射
   · assault（突击）：贴脸压制，3 连发点射
   · sniper（狙击）：高空远距，紫红蓄力激光 + 超高速穿甲弹
   · heavy（重装）：青色能量护盾 + 3 发扇形散射（EMP 可瞬间破盾）
   · boss_mini / boss（指挥官）：双旋转光环 + 护盾 + 半血二阶段狂暴
------------------------------------------------------------------ */

const BOUND = 11.2;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

export const DRONE_ARCHETYPES = Object.freeze({
  scout: {
    id: 'scout', role: '侦察型', hp: 85, shield: 0, scale: 0.90,
    speedMul: 1.32, fireMul: 0.90, dodgeMul: 1.35, burst: 2, burstGap: 0.14,
    fanShot: 1, chargeSec: 0.36, projSpeedMul: 1.05, dmgMul: 0.90,
    radius: 7.4, prefY: 2.5, eyeHex: 0xff7b34, projColor: 0xffa855, isBoss: false
  },
  assault: {
    id: 'assault', role: '突击型', hp: 105, shield: 0, scale: 1.00,
    speedMul: 1.05, fireMul: 0.88, dodgeMul: 1.00, burst: 3, burstGap: 0.12,
    fanShot: 1, chargeSec: 0.40, projSpeedMul: 1.00, dmgMul: 1.00,
    radius: 6.4, prefY: 1.9, eyeHex: 0xff3b22, projColor: 0xff5a36, isBoss: false
  },
  sniper: {
    id: 'sniper', role: '狙击型', hp: 80, shield: 0, scale: 0.94,
    speedMul: 0.95, fireMul: 1.38, dodgeMul: 1.15, burst: 1, burstGap: 0,
    fanShot: 1, chargeSec: 0.82, projSpeedMul: 2.05, dmgMul: 1.55,
    radius: 10.8, prefY: 3.3, eyeHex: 0xff33aa, projColor: 0xff44aa, isBoss: false
  },
  heavy: {
    id: 'heavy', role: '重装护盾', hp: 135, shield: 75, scale: 1.18,
    speedMul: 0.82, fireMul: 1.15, dodgeMul: 0.65, burst: 1, burstGap: 0,
    fanShot: 3, chargeSec: 0.50, projSpeedMul: 0.92, dmgMul: 0.85,
    radius: 7.8, prefY: 2.0, eyeHex: 0xffa822, projColor: 0xffcc44, isBoss: false
  },
  boss_mini: {
    id: 'boss_mini', role: '精英指挥官', hp: 300, shield: 130, scale: 1.45,
    speedMul: 1.02, fireMul: 0.85, dodgeMul: 1.10, burst: 2, burstGap: 0.16,
    fanShot: 3, chargeSec: 0.46, projSpeedMul: 1.15, dmgMul: 1.05,
    radius: 7.6, prefY: 2.5, eyeHex: 0xff2255, projColor: 0xff3e66, isBoss: true
  },
  boss: {
    id: 'boss', role: '零号指挥官', hp: 460, shield: 200, scale: 1.62,
    speedMul: 1.08, fireMul: 0.78, dodgeMul: 1.25, burst: 2, burstGap: 0.15,
    fanShot: 5, chargeSec: 0.45, projSpeedMul: 1.22, dmgMul: 1.15,
    radius: 7.4, prefY: 2.6, eyeHex: 0xff1133, projColor: 0xff2644, isBoss: true
  }
});

const DEFAULT_ORDER = ['scout', 'assault', 'heavy'];

class Drone {
  constructor(scene, M, pos, index, archetypeId = null, hpScale = 1.0) {
    this.index = index;
    this.scene = scene;
    const archKey = archetypeId && DRONE_ARCHETYPES[archetypeId]
      ? archetypeId
      : DEFAULT_ORDER[index % DEFAULT_ORDER.length];
    this.archetype = DRONE_ARCHETYPES[archKey];
    this.archetypeId = this.archetype.id;
    this.role = this.archetype.role;
    this.isBoss = !!this.archetype.isBoss;
    this.maxHp = Math.round(this.archetype.hp * hpScale);
    this.maxShield = Math.round((this.archetype.shield || 0) * (this.isBoss ? Math.min(1.5, hpScale) : 1));
    this.hp = this.maxHp;
    this.shield = this.maxShield;
    this.shieldRegenDelay = 0;
    this.phase2 = false;

    this.group = new THREE.Group();
    this.group.position.copy(pos);
    scene.add(this.group);

    const body = new THREE.Group();
    body.scale.setScalar(this.archetype.scale);
    this.group.add(body); this.body = body;

    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.30, 1), M.gunmetal);
    core.castShadow = true; body.add(core);
    // 装甲花瓣（受击逐片脱落）
    this.petals = [];
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2;
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.34, 0.055), M.paint);
      plate.position.set(Math.cos(a) * 0.29, 0, Math.sin(a) * 0.29);
      plate.rotation.y = -a + Math.PI / 2;
      plate.castShadow = true; body.add(plate);
      this.petals.push(plate);
    }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.022, 6, 28), M.steel);
    ring.rotation.x = Math.PI / 2; body.add(ring); this.ring = ring;
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.40, 0.014, 6, 24), M.rust);
    ring2.rotation.y = 0.6; body.add(ring2); this.ring2 = ring2;

    // BOSS 专属双倾斜指挥官光环
    this.bossRings = [];
    if (this.isBoss) {
      for (const tilt of [0.55, -0.55]) {
        const bMat = new THREE.MeshBasicMaterial({
          color: this.archetype.eyeHex, transparent: true, opacity: 0.72,
          blending: THREE.AdditiveBlending, depthWrite: false
        });
        const bRing = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.024, 6, 36), bMat);
        bRing.rotation.x = Math.PI / 2 + tilt;
        bRing.rotation.z = tilt * 0.7;
        body.add(bRing);
        this.bossRings.push(bRing);
      }
    }

    // 能量护盾球体（重装 / BOSS 专属）
    this.shieldMesh = null;
    this.shieldFlashT = 0;
    if (this.maxShield > 0) {
      const sGeo = new THREE.SphereGeometry(0.66, 16, 12);
      const sMat = new THREE.MeshBasicMaterial({
        color: 0x4fd2ff, wireframe: true, transparent: true, opacity: 0.32,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      this.shieldMesh = new THREE.Mesh(sGeo, sMat);
      body.add(this.shieldMesh);
    }

    // 传感器眼部
    this.eyeMat = new THREE.MeshStandardMaterial({
      color: this.archetype.eyeHex, emissive: this.archetype.eyeHex,
      emissiveIntensity: 2.6, roughness: 0.25
    });
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 10), this.eyeMat);
    eye.position.set(0, 0, -0.30); body.add(eye);
    const eyeRing = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.022, 6, 18), M.blackMetal);
    eyeRing.position.set(0, 0, -0.30); body.add(eyeRing);
    this.eyeLight = new THREE.PointLight(this.archetype.eyeHex, 2.2, 4.5, 2);
    this.eyeLight.position.set(0, 0, -0.42); body.add(this.eyeLight);

    // 推进器
    for (const sx of [-1, 1]) {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.13, 0.10, 10), M.blackMetal);
      t.position.set(sx * 0.38, -0.10, 0.16); body.add(t);
      const glow = new THREE.Mesh(
        new THREE.CircleGeometry(0.075, 12),
        new THREE.MeshBasicMaterial({
          color: 0xff8a3c, transparent: true, opacity: 0.85,
          blending: THREE.AdditiveBlending, depthWrite: false, fog: false
        })
      );
      glow.position.set(sx * 0.38, -0.155, 0.16); glow.rotation.x = -Math.PI / 2; body.add(glow);
    }
    // 天线
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * Math.PI * 2;
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.014, 0.30, 5), M.steel);
      ant.position.set(Math.cos(a) * 0.18, 0.30, Math.sin(a) * 0.18);
      ant.rotation.z = Math.cos(a) * 0.35; ant.rotation.x = -Math.sin(a) * 0.35;
      body.add(ant);
    }

    // 不可见射线命中盒
    const invisible = new THREE.MeshBasicMaterial({ visible: false });
    const hitR = 0.58 * this.archetype.scale;
    const hitBody = new THREE.Mesh(new THREE.SphereGeometry(hitR, 10, 8), invisible);
    hitBody.userData = { drone: this, head: false };
    this.group.add(hitBody);
    const headR = 0.15 * this.archetype.scale;
    const hitHead = new THREE.Mesh(new THREE.SphereGeometry(headR, 8, 6), invisible);
    hitHead.position.set(0, 0, -0.30 * this.archetype.scale);
    hitHead.userData = { drone: this, head: true };
    this.group.add(hitHead);
    this.hitMeshes = [hitBody, hitHead];

    // 瞄准预警激光（狙击型更锐利显眼）
    const laserGeo = new THREE.BufferGeometry().setFromPoints([V(0, 0, 0), V(0, 0, -1)]);
    this.laser = new THREE.Line(laserGeo, new THREE.LineBasicMaterial({
      color: this.archetype.eyeHex, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }));
    this.laser.frustumCulled = false; scene.add(this.laser);

    this.stunT = 0;
    this.dead = false; this.deadT = 0;
    this.phase = Math.random() * 6.28;
    this.orbit = index % 2 ? 1 : -1;
    this.radius = (this.archetype.radius || 7.5) + (Math.random() - 0.5) * 2.2;
    this.fireTimer = 1.0 + Math.random() * 1.4;
    this.charging = 0;
    this.chargeDur = this.archetype.chargeSec || 0.42;
    this.burstLeft = 0;
    this.burstT = 0;
    this.vel = V(0, 0, 0);
    this.target = pos.clone();
    this.accuracy = 0.50;
    this.fireInterval = 1;
    this.driver = null;
    this.controlLabel = '警戒中';

    // 每机独立的战术状态机上下文
    this.aiState = {
      state: 'flank',
      stateT: 0,
      dodgeCd: 0.9 + Math.random() * 1.1,
      coverCd: 0,
      strafeDir: index % 2 ? 1 : -1,
      strafeSwitchT: 1.5 + Math.random() * 1.5,
      lastHitT: -10,
      recentDmg: 0,
      lastDodgeT: -10,
      coverSpot: null,
      dodgeVec: { x: 0, y: 0, z: 0 }
    };

    // 3D 头顶浮动战术状态条（名称 / 护盾 / 血量 / 状态标签）
    this.barCanvas = document.createElement('canvas');
    this.barCanvas.width = 224; this.barCanvas.height = 56;
    this.barCtx = this.barCanvas.getContext('2d');
    this.barTex = new THREE.CanvasTexture(this.barCanvas);
    this.barTex.colorSpace = THREE.SRGBColorSpace;
    this.barSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.barTex, transparent: true, depthTest: true, depthWrite: false
    }));
    const barScale = this.isBoss ? 1.85 : 1.42;
    this.barSprite.scale.set(barScale, barScale * 0.25, 1);
    this.barSprite.position.set(0, 0.72 * this.archetype.scale + 0.12, 0);
    this.group.add(this.barSprite);
    this.drawBar();
  }

  drawBar() {
    if (!this.barCtx) return;
    const c = this.barCtx, w = 224, h = 56;
    c.clearRect(0, 0, w, h);
    c.fillStyle = 'rgba(6,9,12,.76)';
    c.fillRect(0, 0, w, h);
    const isAgent = !!this.driver;
    const accent = isAgent ? '#49b6ff' : (this.isBoss ? '#ff3e66' : '#e0a458');
    c.fillStyle = accent;
    c.fillRect(0, 0, 6, h);

    c.font = '600 16px "Microsoft YaHei",sans-serif';
    c.fillStyle = '#e8e9e6';
    c.textBaseline = 'top';
    const numStr = String(this.index + 1).padStart(2, '0');
    const tag = isAgent ? `AI 接管 · ${this.role}` : (this.isBoss ? `★ ${this.role}` : `${numStr} · ${this.role}`);
    c.fillText(tag, 12, 6);

    if (this.controlLabel && !isAgent) {
      c.font = '400 12px "Microsoft YaHei",sans-serif';
      c.fillStyle = this.aiState?.state === 'evade' ? '#7fb3c8' : '#9aa0a6';
      c.textAlign = 'right';
      c.fillText(String(this.controlLabel).slice(0, 5), w - 10, 9);
      c.textAlign = 'left';
    }

    // 护盾条
    if (this.maxShield > 0) {
      c.fillStyle = 'rgba(79,210,255,.18)';
      c.fillRect(12, 27, 200, 5);
      const spct = Math.max(0, Math.min(1, this.shield / this.maxShield));
      c.fillStyle = '#4fd2ff';
      c.fillRect(12, 27, 200 * spct, 5);
    }

    // 生命条
    const hpY = this.maxShield > 0 ? 35 : 31;
    const hpH = this.maxShield > 0 ? 11 : 12;
    c.fillStyle = 'rgba(255,255,255,.15)';
    c.fillRect(12, hpY, 200, hpH);
    const pct = Math.max(0, Math.min(1, this.hp / this.maxHp));
    c.fillStyle = isAgent ? '#49b6ff' : (this.isBoss ? '#ff3e66' : (pct > 0.5 ? '#e0a458' : '#d64b3c'));
    c.fillRect(12, hpY, 200 * pct, hpH);
    this.barTex.needsUpdate = true;
  }

  dispose() {
    this.scene.remove(this.group, this.laser);
    this.group.traverse(o => {
      if (o.isMesh) {
        o.geometry?.dispose?.();
      }
    });
    this.laser.geometry.dispose(); this.laser.material.dispose();
    if (this.eyeMat) this.eyeMat.dispose();
    if (this.shieldMesh) this.shieldMesh.material.dispose();
    for (const r of this.bossRings) r.material.dispose();
    if (this.barTex) this.barTex.dispose();
    if (this.barSprite) this.barSprite.material.dispose();
  }
}

export class EnemyManager {
  constructor(scene, effects, audio, M, spawns, hooks) {
    this.scene = scene; this.effects = effects; this.audio = audio;
    this.M = M; this.spawns = spawns; this.hooks = hooks;
    this.drones = []; this.projectiles = [];
    this.projGeo = new THREE.SphereGeometry(0.085, 8, 6);
    this.projMats = new Map();
    this.active = false;
    this.difficultyId = 'normal';
    this.defaultDriver = new EngineDriver('engine', 'normal');
    this.driverByIndex = new Map(); // 重生或接管时保留外部驱动映射
    this.stageConfig = getStage('stage1');
    this.agentMode = false;
    this.waveIndex = 0;
    this.waveQueue = [];
    this.waveMaxAlive = 3;
    this.waveHpScale = 1.0;
    this.waveWaitT = 0;
    this.pendingNextWave = false;
    this.totalToKill = this.stageConfig.totalToKill;
    this.killed = 0;
    this.spawned = 0;
    this.respawnTimer = 0;
    this.lastT = 0;
  }

  _projMat(hex) {
    if (!this.projMats.has(hex)) {
      this.projMats.set(hex, new THREE.MeshBasicMaterial({ color: hex, fog: false }));
    }
    return this.projMats.get(hex);
  }

  /** 配置当前关卡与 AI 强度；外部 Agent 模式强制兼容 6 架单波编队。 */
  configureStage(stageConfig, difficultyId = 'normal', agentMode = false) {
    this.stageConfig = stageConfig || getStage('stage1');
    this.difficultyId = getDifficulty(difficultyId).id;
    this.defaultDriver.configure(this.difficultyId);
    this.agentMode = !!agentMode;
    this.totalToKill = this.agentMode ? 6 : this.stageConfig.totalToKill;
  }

  setDifficulty(difficultyId) {
    this.difficultyId = getDifficulty(difficultyId).id;
    this.defaultDriver.configure(this.difficultyId);
  }

  /** 把某个席位交给外部驱动，并用冷色眼部灯光标出「这位是 AI 对手」。 */
  attachDriver(index, driver) {
    this.driverByIndex.set(index, driver);
    const d = this.drones.find(x => x.index === index);
    if (!d) return false;
    d.driver = driver;
    d.eyeMat.color.setHex(0x8fdcff);
    d.eyeMat.emissive.setHex(0x2aa8ff);
    d.eyeLight.color.setHex(0x3aa9ff);
    d.drawBar();
    return true;
  }

  detachDrivers() {
    this.driverByIndex.clear();
    for (const d of this.drones) {
      d.driver = null;
      const hex = d.archetype?.eyeHex ?? 0xff5a34;
      d.eyeMat.color.setHex(hex);
      d.eyeMat.emissive.setHex(hex);
      d.eyeLight.color.setHex(hex);
      d.drawBar();
    }
  }

  reset() {
    for (const d of this.drones) d.dispose();
    for (const p of this.projectiles) this.scene.remove(p.mesh);
    this.drones = []; this.projectiles = [];
    this.killed = 0; this.spawned = 0; this.respawnTimer = 0;
    this.waveIndex = 0; this.waveWaitT = 0; this.pendingNextWave = false;
    this._startWave(0, true);
  }

  /** 1v1 对决用：清空无人机编队且不重新生成。 */
  clear() {
    for (const d of this.drones) d.dispose();
    for (const p of this.projectiles) this.scene.remove(p.mesh);
    this.drones = []; this.projectiles = [];
    this.killed = 0; this.spawned = 0; this.respawnTimer = 0;
    this.waveQueue = []; this.pendingNextWave = false;
  }

  _waveDef(idx) {
    if (this.agentMode) {
      return {
        title: '外部 Agent 协同清剿',
        sub: '共 6 架哨戒无人机（Agent 接管 01 号席位）',
        maxAlive: 3,
        units: ['scout', 'assault', 'heavy', 'scout', 'assault', 'heavy'],
        isBossWave: false,
        hpScale: 1.0
      };
    }
    if (this.stageConfig.endless) {
      return generateEndlessWave(idx + 1);
    }
    return this.stageConfig.waves[idx] || null;
  }

  _startWave(idx, silent = false) {
    const def = this._waveDef(idx);
    if (!def) return false;
    this.waveIndex = idx;
    this.waveQueue = [...def.units];
    this.waveMaxAlive = def.maxAlive || 3;
    this.waveHpScale = def.hpScale || 1.0;
    this.pendingNextWave = false;
    this.respawnTimer = 0;

    while (this.aliveCount < this.waveMaxAlive && this.waveQueue.length > 0) {
      this.spawnOne();
    }
    if (!silent) {
      this.hooks.onWaveStart?.(idx + 1, this.stageConfig.endless ? Infinity : this.stageConfig.waves.length, def);
    }
    return true;
  }

  spawnOne() {
    if (this.waveQueue.length === 0) return;
    if (!this.stageConfig.endless && this.spawned >= this.totalToKill) return;
    const archId = this.waveQueue.shift();
    const p = this.spawns[this.spawned % this.spawns.length].clone();
    p.x += (Math.random() - 0.5) * 2;
    p.z += (Math.random() - 0.5) * 2;
    const d = new Drone(this.scene, this.M, p, this.spawned, archId, this.waveHpScale);
    if (this.driverByIndex.has(d.index)) {
      const driver = this.driverByIndex.get(d.index);
      d.driver = driver;
      d.eyeMat.color.setHex(0x8fdcff);
      d.eyeMat.emissive.setHex(0x2aa8ff);
      d.eyeLight.color.setHex(0x3aa9ff);
      d.drawBar();
    }
    this.drones.push(d);
    this.spawned++;
    this.effects.burst(p, V(0, 1, 0), new THREE.Color(0.35, 0.55, 0.75), 16, 2.2, 0.045, 0.8, 0.1);
  }

  get hitMeshes() { return this.drones.filter(d => !d.dead).flatMap(d => d.hitMeshes); }
  get aliveCount() { return this.drones.filter(d => !d.dead).length; }
  get currentWaveNumber() { return this.waveIndex + 1; }

  getActiveBoss() {
    return this.drones.find(d => !d.dead && d.isBoss) || null;
  }

  /** 供 HUD 显示「谁在想」：当前意图的可解释标签与租约状态。 */
  driverStatus(index) {
    const d = this.drones.find(x => x.index === index);
    if (!d || !d.driver) return null;
    return {
      label: d.controlLabel || '等待意图',
      kind: d.driver.kind,
      expired: !!d.driver.expired,
      remainingMs: d.driver.remaining?.() ?? 0,
      intents: d.driver.intentCount ?? 0
    };
  }

  hit(mesh, point, normal, customDmg = null) {
    const d = mesh.userData.drone;
    if (!d || d.dead) return null;
    const head = !!mesh.userData.head;
    const dmg = customDmg !== null ? customDmg : (head ? 125 : 42);
    const prevTotal = d.hp + d.shield;
    const wasEvading = d.aiState.state === 'evade' || (this.lastT - (d.aiState.lastDodgeT ?? -10) < 0.85);
    const wasStunned = d.stunT > 0;

    let shieldBroken = false;
    let remain = dmg;
    if (d.shield > 0) {
      const absorbed = Math.min(d.shield, remain);
      d.shield -= absorbed;
      remain -= absorbed;
      d.shieldFlashT = 0.22;
      d.shieldRegenDelay = 5.0;
      if (d.shield <= 0) {
        shieldBroken = true;
        if (d.shieldMesh) d.shieldMesh.visible = false;
        this.effects.burst(d.group.position, V(0, 1, 0), new THREE.Color(0.3, 0.85, 1.0), 22, 4.5, 0.05, 0.45, -2);
        this.audio.shieldBreak?.(d.group.position);
      }
    }

    if (remain > 0) {
      d.hp -= remain;
      if (d.petals?.length) {
        const p = d.petals.pop();
        if (p) p.visible = false;
      }
    }

    // 触发战术受击反应
    d.aiState.lastHitT = this.lastT;
    d.aiState.recentDmg = (d.aiState.recentDmg || 0) + dmg;
    d.drawBar();

    this.effects.impact(point, normal, d.shield > 0 ? 'metal' : 'drone');
    this.audio.impact(true, point);

    if (d.hp <= 0) {
      const res = {
        kill: true,
        head,
        role: d.role,
        archetypeId: d.archetypeId,
        isBoss: d.isBoss,
        shieldBroken,
        wasStunned,
        wasEvading,
        oneShot: prevTotal >= d.maxHp + d.maxShield && dmg >= prevTotal
      };
      this.kill(d, point, res);
      return res;
    }
    return {
      kill: false,
      head,
      role: d.role,
      archetypeId: d.archetypeId,
      isBoss: d.isBoss,
      shieldBroken,
      wasStunned,
      wasEvading,
      oneShot: false
    };
  }

  /** AoE 爆炸 / EMP 脉冲雷伤害：EMP 可直接震碎能量护盾并瘫痪目标。 */
  applyExplosion(center, radius, maxDmg, stunSec = 0) {
    let kills = 0, stunned = 0, shieldBreaks = 0, killedBoss = 0;
    for (const d of this.drones) {
      if (d.dead) continue;
      const dist = d.group.position.distanceTo(center);
      if (dist <= radius) {
        const falloff = 1 - (dist / radius) * 0.72;
        let dmg = Math.round(maxDmg * falloff);
        const wasStunned = d.stunT > 0;
        if (stunSec > 0) {
          d.stunT = Math.max(d.stunT, stunSec);
          d.charging = 0;
          d.burstLeft = 0;
          stunned++;
          if (d.shield > 0) {
            d.shield = 0;
            shieldBreaks++;
            if (d.shieldMesh) d.shieldMesh.visible = false;
            this.effects.burst(d.group.position, V(0, 1, 0), new THREE.Color(0.3, 0.85, 1.0), 22, 4.5, 0.05, 0.45, -2);
            this.audio.shieldBreak?.(d.group.position);
          }
        } else if (d.shield > 0) {
          const abs = Math.min(d.shield, dmg);
          d.shield -= abs;
          dmg -= abs;
          if (d.shield <= 0) {
            shieldBreaks++;
            if (d.shieldMesh) d.shieldMesh.visible = false;
          }
        }
        d.hp -= dmg;
        d.aiState.lastHitT = this.lastT;
        d.aiState.recentDmg = (d.aiState.recentDmg || 0) + dmg;
        d.drawBar();
        if (d.hp <= 0) {
          const res = {
            kill: true, head: false, role: d.role, archetypeId: d.archetypeId,
            isBoss: d.isBoss, shieldBroken: false, wasStunned: stunSec > 0 || wasStunned,
            wasEvading: false, oneShot: false,
            source: stunSec > 0 ? 'emp' : 'barrel'
          };
          this.kill(d, d.group.position.clone(), res);
          kills++;
          if (d.isBoss) killedBoss++;
        }
      }
    }
    return { kills, stunned, shieldBreaks, killedBoss };
  }

  kill(d, point, res = null) {
    d.dead = true; d.deadT = 0;
    if (d.barSprite) d.barSprite.visible = false;
    if (d.shieldMesh) d.shieldMesh.visible = false;
    this.killed++;
    d.vel.set((Math.random() - 0.5) * 2.5, 1.3, (Math.random() - 0.5) * 2.5);
    this.effects.explosion(point);
    this.audio.explosion(point);
    this.effects.burst(point, V(0, 1, 0), new THREE.Color(1, 0.45, 0.12), d.isBoss ? 48 : 30, 6.2, 0.055, 0.7, -5);
    d.laser.material.opacity = 0;
    this.hooks.onKill?.(this.killed, this.totalToKill, d, res || { kill: true, role: d.role, isBoss: d.isBoss });
    this.respawnTimer = 0.75;
  }

  fire(d, playerPos, playerCtx = null) {
    const diff = getDifficulty(this.difficultyId);
    const from = d.group.position.clone().add(V(0, -0.05, 0));
    const projSpeed = diff.projSpeed * (d.archetype?.projSpeedMul || 1.0);
    const lead = computeLeadAim(from, playerPos, playerCtx?.vel, projSpeed, diff.leadFactor);
    const aim = V(lead.x, lead.y, lead.z);
    aim.x += (Math.random() - 0.5) * d.accuracy;
    aim.y += (Math.random() - 0.5) * (0.28 + d.accuracy * 0.25);
    aim.z += (Math.random() - 0.5) * d.accuracy;

    const baseDir = aim.sub(from).normalize();
    const fan = d.archetype?.fanShot || 1;
    const spreadStep = fan >= 5 ? 0.095 : 0.115;
    const mat = this._projMat(d.archetype?.projColor || 0xffb066);

    for (let k = 0; k < fan; k++) {
      const offset = fan === 1 ? 0 : (k - (fan - 1) * 0.5) * spreadStep;
      const dir = baseDir.clone();
      if (offset !== 0) dir.applyAxisAngle(V(0, 1, 0), offset);
      const mesh = new THREE.Mesh(this.projGeo, mat);
      if (d.isBoss || d.archetypeId === 'sniper') mesh.scale.setScalar(1.22);
      mesh.position.copy(from);
      this.scene.add(mesh);
      this.projectiles.push({
        mesh, dir, t: 0, pos: from.clone(), origin: from.clone(),
        speed: projSpeed,
        dmgMul: diff.dmgMul * (d.archetype?.dmgMul || 1.0),
        color: d.archetypeId === 'sniper' ? new THREE.Color(1, 0.28, 0.7) : new THREE.Color(1, 0.48, 0.16)
      });
    }
    this.audio.enemyShot(from);
    this.effects.burst(from, baseDir, new THREE.Color(1, 0.55, 0.2), 8, 2.4, 0.03, 0.25, 0);
  }

  update(dt, t, playerPos, playerAlive, colliders = [], playerCtx = null) {
    this.lastT = t;
    if (!this.active) return;

    // 同一波次内的补位刷新
    if (this.respawnTimer > 0) {
      this.respawnTimer -= dt;
      if (this.respawnTimer <= 0 && this.waveQueue.length > 0 && this.aliveCount < this.waveMaxAlive) {
        this.spawnOne();
        if (this.waveQueue.length > 0 && this.aliveCount < this.waveMaxAlive) this.respawnTimer = 0.55;
      }
    }

    // 波次清场推进逻辑
    if (this.waveQueue.length === 0 && this.aliveCount === 0 && !this.pendingNextWave) {
      const hasMore = this.stageConfig.endless || (this.waveIndex + 1 < this.stageConfig.waves.length);
      if (hasMore) {
        this.pendingNextWave = true;
        this.waveWaitT = this.stageConfig.waveDelay ?? 1.4;
        const nextDef = this._waveDef(this.waveIndex + 1);
        this.hooks.onWaveClear?.(this.waveIndex + 1, this.stageConfig.endless ? Infinity : this.stageConfig.waves.length, nextDef);
      }
    }

    if (this.pendingNextWave) {
      this.waveWaitT -= dt;
      if (this.waveWaitT <= 0) {
        this._startWave(this.waveIndex + 1, false);
      }
    }

    const interiorCover = filterInteriorCover(colliders);
    const aliveList = this.drones.filter(x => !x.dead);
    const totalAlive = aliveList.length;

    for (let i = this.drones.length - 1; i >= 0; i--) {
      const d = this.drones[i];

      if (d.dead) {
        d.deadT += dt;
        d.vel.y -= 9.0 * dt;
        d.group.position.addScaledVector(d.vel, dt);
        d.body.rotation.x += dt * 6; d.body.rotation.z += dt * 4;
        d.eyeMat.emissiveIntensity = Math.max(0, 2.6 - d.deadT * 8);
        d.eyeLight.intensity = Math.max(0, 2.2 - d.deadT * 5);
        if (d.group.position.y < 0.35) { d.group.position.y = 0.35; d.vel.y *= -0.25; d.vel.x *= 0.7; d.vel.z *= 0.7; }
        if (d.deadT > 1.5) { d.dispose(); this.drones.splice(i, 1); }
        continue;
      }

      if (d.stunT > 0) {
        d.stunT -= dt;
        d.laser.material.opacity = 0;
        d.body.rotation.z = Math.sin(t * 28) * 0.18;
        continue;
      }

      // 护盾受击闪白与脱战恢复
      if (d.maxShield > 0) {
        if (d.shieldRegenDelay > 0) d.shieldRegenDelay -= dt;
        else if (d.shield > 0 && d.shield < d.maxShield) {
          d.shield = Math.min(d.maxShield, d.shield + dt * 10);
          if (Math.random() < 0.15) d.drawBar();
        }
        if (d.shieldMesh) {
          d.shieldMesh.visible = d.shield > 0;
          if (d.shieldFlashT > 0) {
            d.shieldFlashT -= dt;
            d.shieldMesh.material.opacity = 0.65;
          } else {
            d.shieldMesh.material.opacity = 0.24 + Math.sin(t * 3.5 + d.phase) * 0.08;
          }
          d.shieldMesh.rotation.y += dt * 0.9;
        }
      }

      // BOSS 二阶段狂暴切换
      if (d.isBoss && !d.phase2 && d.hp < d.maxHp * 0.5) {
        d.phase2 = true;
        if (!d.driver) {
          d.eyeMat.color.setHex(0xff1a00);
          d.eyeMat.emissive.setHex(0xff1a00);
          d.eyeLight.color.setHex(0xff2200);
          for (const br of d.bossRings) br.material.color.setHex(0xff3300);
        }
        this.effects.burst(d.group.position, V(0, 1, 0), new THREE.Color(1, 0.2, 0.1), 24, 5.0, 0.05, 0.5, -2);
        this.hooks.onBossEnrage?.(d);
      }

      const toP = new THREE.Vector3().subVectors(playerPos, d.group.position);
      const flat = new THREE.Vector3(toP.x, 0, toP.z);
      const dist = flat.length();

      const hasLOS = !interiorCover.length || !segmentBlocked(d.group.position, playerPos, interiorCover);
      const aimThreat = playerCtx
        ? computeAimThreat(d.group.position, playerPos, playerCtx.yaw, playerCtx.pitch, playerCtx.firing, hasLOS)
        : 0;
      const aliveRank = Math.max(0, aliveList.indexOf(d));

      const ctl = (d.driver || this.defaultDriver).control(dt, {
        pos: d.group.position,
        playerPos,
        playerVel: playerCtx?.vel,
        t,
        bound: BOUND,
        radius: d.radius,
        orbit: d.orbit,
        phase: d.phase,
        hp: d.hp,
        maxHp: d.maxHp,
        shield: d.shield,
        roleId: d.archetypeId,
        isBoss: d.isBoss,
        colliders,
        aimThreat,
        hasLOS,
        aliveRank,
        aliveTotal: totalAlive,
        grenades: playerCtx?.grenades || [],
        dodgeMul: d.archetype?.dodgeMul || 1.0,
        aiState: d.aiState
      });

      const desired = new THREE.Vector3(ctl.desired.x, ctl.desired.y, ctl.desired.z);
      d.accuracy = ctl.accuracy;
      d.fireInterval = ctl.fireInterval * (d.archetype?.fireMul || 1) * (d.phase2 ? 0.80 : 1);
      if (d.controlLabel !== ctl.label) {
        d.controlLabel = ctl.label;
        if (Math.random() < 0.35) d.drawBar();
      }

      if (ctl.justDodged && ctl.dodgeImpulse) {
        d.vel.set(ctl.dodgeImpulse.x, ctl.dodgeImpulse.y, ctl.dodgeImpulse.z);
        this.effects.burst(d.group.position, V(-ctl.dodgeImpulse.x, 0.2, -ctl.dodgeImpulse.z).normalize(),
          new THREE.Color(0.35, 0.85, 1.0), 12, 3.8, 0.04, 0.32, 0);
        this.audio.dodge?.(d.group.position);
      }

      const steer = desired.sub(d.group.position);
      d.vel.addScaledVector(steer, dt * 1.95 * (d.archetype?.speedMul || 1) * (d.phase2 ? 1.18 : 1));
      d.vel.multiplyScalar(Math.exp(-2.05 * dt));
      d.group.position.addScaledVector(d.vel, dt);

      // 与低矮掩体柔和水平排斥，避免无人机穿入箱子
      for (const c of interiorCover) {
        if (d.group.position.y > c.max.y + 0.35) continue;
        const cx = THREE.MathUtils.clamp(d.group.position.x, c.min.x, c.max.x);
        const cz = THREE.MathUtils.clamp(d.group.position.z, c.min.z, c.max.z);
        const rx = d.group.position.x - cx, rz = d.group.position.z - cz;
        const rd2 = rx * rx + rz * rz;
        if (rd2 < 0.36) {
          const rd = Math.sqrt(rd2) || 0.01;
          const push = 0.6 - rd;
          d.group.position.x += (rx / rd) * push;
          d.group.position.z += (rz / rd) * push;
        }
      }
      d.group.position.x = THREE.MathUtils.clamp(d.group.position.x, -BOUND, BOUND);
      d.group.position.z = THREE.MathUtils.clamp(d.group.position.z, -BOUND, BOUND);
      d.group.position.y = THREE.MathUtils.clamp(d.group.position.y, 1.25, 4.6);

      // 朝向玩家 + 飞行侧倾
      const yaw = Math.atan2(-toP.x, -toP.z);
      let dyaw = yaw - d.body.rotation.y;
      while (dyaw > Math.PI) dyaw -= Math.PI * 2;
      while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      d.body.rotation.y += dyaw * Math.min(1, dt * 6.0);
      d.body.rotation.z = THREE.MathUtils.clamp(-d.vel.x * 0.06, -0.45, 0.45);
      d.body.rotation.x = THREE.MathUtils.clamp(d.vel.z * 0.06, -0.45, 0.45);
      d.ring.rotation.z += dt * (d.phase2 ? 2.4 : 1.4);
      d.ring2.rotation.x += dt * (d.phase2 ? 1.8 : 0.9);
      for (let bi = 0; bi < d.bossRings.length; bi++) {
        d.bossRings[bi].rotation.z += dt * (bi === 0 ? 1.6 : -1.9) * (d.phase2 ? 1.5 : 1);
      }

      // 火力循环：有视线且状态允许开火时才蓄力（连发 / 单发 / 激光狙击）
      const canShoot = playerAlive && dist < 24 && hasLOS && (ctl.wantFire !== false);
      if (canShoot) {
        if (d.burstLeft > 0) {
          d.burstT -= dt;
          if (d.burstT <= 0) {
            this.fire(d, playerPos, playerCtx);
            d.burstLeft--;
            d.burstT = d.archetype?.burstGap || 0.12;
            if (d.burstLeft <= 0) {
              d.fireTimer = (1.55 + Math.random() * 1.45) * d.fireInterval;
            }
          }
        } else if (d.charging > 0) {
          d.charging -= dt;
          const q = 1 - Math.max(0, d.charging) / d.chargeDur;
          d.eyeMat.emissiveIntensity = 2.6 + q * 16;
          d.eyeLight.intensity = 2.2 + q * 8;
          d.laser.material.opacity = (d.archetypeId === 'sniper' ? 0.35 : 0.18) + q * 0.62;
          const arr = d.laser.geometry.attributes.position.array;
          const from = d.group.position;
          arr[0] = from.x; arr[1] = from.y; arr[2] = from.z;
          arr[3] = playerPos.x; arr[4] = playerPos.y - 0.06; arr[5] = playerPos.z;
          d.laser.geometry.attributes.position.needsUpdate = true;
          if (d.charging <= 0) {
            this.fire(d, playerPos, playerCtx);
            d.eyeMat.emissiveIntensity = 2.6; d.eyeLight.intensity = 2.2;
            d.laser.material.opacity = 0;
            const totalBurst = (d.archetype?.burst || 1) - 1;
            if (totalBurst > 0) {
              d.burstLeft = totalBurst;
              d.burstT = d.archetype?.burstGap || 0.12;
            } else {
              d.fireTimer = (1.65 + Math.random() * 1.65) * d.fireInterval;
            }
          }
        } else {
          d.fireTimer -= dt;
          if (d.fireTimer <= 0) d.charging = d.chargeDur;
        }
      } else {
        d.charging = 0;
        d.burstLeft = 0;
        d.laser.material.opacity = 0;
        d.eyeMat.emissiveIntensity = 2.6;
        d.eyeLight.intensity = 2.2;
      }
    }

    // 敌方弹丸更新与掩体遮挡判定
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.t += dt;
      p.pos.addScaledVector(p.dir, p.speed * dt);
      p.mesh.position.copy(p.pos);
      if (Math.random() < 0.7) {
        this.effects.spawn(p.pos, V(0, 0, 0), p.color, 0.035, 0.22, 4, 0.1);
      }
      const hitPlayer = playerAlive && p.pos.distanceTo(playerPos) < 0.62;
      const hitGround = p.pos.y < 0.06;
      let hitCover = false;
      for (const c of interiorCover) {
        if (p.pos.x >= c.min.x && p.pos.x <= c.max.x &&
            p.pos.y >= c.min.y && p.pos.y <= c.max.y &&
            p.pos.z >= c.min.z && p.pos.z <= c.max.z) {
          hitCover = true; break;
        }
      }
      const out = p.t > 3.2 || Math.abs(p.pos.x) > 13 || Math.abs(p.pos.z) > 13 || p.pos.y > 8;
      if (hitPlayer || hitGround || hitCover || out) {
        if (hitPlayer) {
          this.hooks.onPlayerHit?.((8.5 + Math.random() * 6.5) * p.dmgMul, p.origin);
        } else if (hitGround || hitCover) {
          this.effects.impact(p.pos, V(0, 1, 0), 'concrete');
        }
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }
}
