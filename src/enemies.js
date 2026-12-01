import * as THREE from 'three';
import { EngineDriver } from './drivers/engine-driver.js';

/* ------------------------------------------------------------------
   Hostile sentry drones: hover / strafe / telegraphed shots / destructible.
   v2: 决策来自可替换的 CombatDriver.control()，默认仍是原内置算法，
       外部 Agent 通过 attachDriver() 接管指定席位，行为逐行等价。
------------------------------------------------------------------ */

const BOUND = 11.2;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

const DRONE_TYPES = [
  { role: '侦察型', hp: 90, scale: .92, speedMul: 1.25, fireMul: .92, color: 0xff7b34, trim: 0x2c3133 },
  { role: '突击型', hp: 100, scale: 1.0, speedMul: 1.0, fireMul: .85, color: 0xff3b22, trim: 0x3b2320 },
  { role: '重装型', hp: 125, scale: 1.14, speedMul: .82, fireMul: 1.1, color: 0xffa822, trim: 0x3c3424 }
];

class Drone {
  constructor(scene, M, pos, index) {
    this.index = index;
    this.scene = scene;
    this.archetype = DRONE_TYPES[index % DRONE_TYPES.length];
    this.role = this.archetype.role;
    this.maxHp = this.archetype.hp;
    this.group = new THREE.Group();
    this.group.position.copy(pos);
    scene.add(this.group);

    const body = new THREE.Group();
    body.scale.setScalar(this.archetype.scale);
    this.group.add(body); this.body = body;

    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(.30, 1), M.gunmetal);
    core.castShadow = true; body.add(core);
    // armour petals (detachable on damage!)
    this.petals = [];
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2;
      const plate = new THREE.Mesh(new THREE.BoxGeometry(.20, .34, .055), M.paint);
      plate.position.set(Math.cos(a) * .29, 0, Math.sin(a) * .29);
      plate.rotation.y = -a + Math.PI / 2;
      plate.castShadow = true; body.add(plate);
      this.petals.push(plate);
    }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.48, .022, 6, 28), M.steel);
    ring.rotation.x = Math.PI / 2; body.add(ring); this.ring = ring;
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(.40, .014, 6, 24), M.rust);
    ring2.rotation.y = .6; body.add(ring2); this.ring2 = ring2;

    // eye
    this.eyeMat = new THREE.MeshStandardMaterial({
      color: 0xff5a34, emissive: 0xff3412, emissiveIntensity: 2.6, roughness: .25
    });
    const eye = new THREE.Mesh(new THREE.SphereGeometry(.105, 14, 10), this.eyeMat);
    eye.position.set(0, 0, -.30); body.add(eye);
    const eyeRing = new THREE.Mesh(new THREE.TorusGeometry(.135, .022, 6, 18), M.blackMetal);
    eyeRing.position.set(0, 0, -.30); body.add(eyeRing);
    this.eyeLight = new THREE.PointLight(0xff3a18, 2.2, 4, 2);
    this.eyeLight.position.set(0, 0, -.42); body.add(this.eyeLight);

    // thrusters
    for (const sx of [-1, 1]) {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(.10, .13, .10, 10), M.blackMetal);
      t.position.set(sx * .38, -.10, .16); body.add(t);
      const glow = new THREE.Mesh(new THREE.CircleGeometry(.075, 12),
        new THREE.MeshBasicMaterial({ color: 0xff8a3c, transparent: true, opacity: .85,
          blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      glow.position.set(sx * .38, -.155, .16); glow.rotation.x = -Math.PI / 2; body.add(glow);
    }
    // antennae
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * Math.PI * 2;
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(.008, .014, .30, 5), M.steel);
      ant.position.set(Math.cos(a) * .18, .30, Math.sin(a) * .18);
      ant.rotation.z = Math.cos(a) * .35; ant.rotation.x = -Math.sin(a) * .35;
      body.add(ant);
    }

    // invisible raycast hitboxes (material.visible=false still raycasts)
    const invisible = new THREE.MeshBasicMaterial({ visible: false });
    const hitBody = new THREE.Mesh(new THREE.SphereGeometry(.58, 10, 8), invisible);
    hitBody.userData = { drone: this, head: false };
    this.group.add(hitBody);
    const hitHead = new THREE.Mesh(new THREE.SphereGeometry(.14, 8, 6), invisible);
    hitHead.position.set(0, 0, -.30);
    hitHead.userData = { drone: this, head: true };
    this.group.add(hitHead);
    this.hitMeshes = [hitBody, hitHead];

    // laser telegraph
    const laserGeo = new THREE.BufferGeometry().setFromPoints([V(0, 0, 0), V(0, 0, -1)]);
    this.laser = new THREE.Line(laserGeo, new THREE.LineBasicMaterial({
      color: 0xff3b22, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }));
    this.laser.frustumCulled = false; scene.add(this.laser);

    this.hp = this.maxHp;
    this.stunT = 0;
    this.dead = false; this.deadT = 0;
    this.phase = Math.random() * 6.28;
    this.orbit = index % 2 ? 1 : -1;
    this.radius = 7 + Math.random() * 4.5;
    this.fireTimer = 1.2 + Math.random() * 2.2;
    this.charging = 0;
    this.vel = V(0, 0, 0);
    this.target = pos.clone();
    // 由驱动逐帧标定；normal 难度下与 v1 常量完全一致
    this.accuracy = .55;
    this.fireInterval = 1;
    this.driver = null;

    // 3D floating tactical status bar above drone
    this.barCanvas = document.createElement('canvas');
    this.barCanvas.width = 192; this.barCanvas.height = 48;
    this.barCtx = this.barCanvas.getContext('2d');
    this.barTex = new THREE.CanvasTexture(this.barCanvas);
    this.barTex.colorSpace = THREE.SRGBColorSpace;
    this.barSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.barTex, transparent: true, depthTest: true, depthWrite: false
    }));
    this.barSprite.scale.set(1.35, .34, 1);
    this.barSprite.position.set(0, .72, 0);
    this.group.add(this.barSprite);
    this.drawBar();
  }

  drawBar() {
    if (!this.barCtx) return;
    const c = this.barCtx, w = 192, h = 48;
    c.clearRect(0, 0, w, h);
    c.fillStyle = 'rgba(6,9,12,.72)';
    c.fillRect(0, 0, w, h);
    const isAgent = !!this.driver;
    c.fillStyle = isAgent ? '#49b6ff' : '#e0a458';
    c.fillRect(0, 0, 5, h);
    c.font = '600 16px "Microsoft YaHei",sans-serif';
    c.fillStyle = '#e8e9e6';
    c.textBaseline = 'top';
    const tag = isAgent ? 'AI 接管 · ' + this.role : `哨卫 0${this.index + 1} · ${this.role}`;
    c.fillText(tag, 12, 6);
    c.fillStyle = 'rgba(255,255,255,.15)';
    c.fillRect(12, 29, 168, 9);
    const pct = Math.max(0, Math.min(1, this.hp / this.maxHp));
    c.fillStyle = isAgent ? '#49b6ff' : (pct > .5 ? '#e0a458' : '#d64b3c');
    c.fillRect(12, 29, 168 * pct, 9);
    this.barTex.needsUpdate = true;
  }

  dispose() {
    this.scene.remove(this.group, this.laser);
    this.laser.geometry.dispose(); this.laser.material.dispose();
    if (this.barTex) this.barTex.dispose();
    if (this.barSprite) this.barSprite.material.dispose();
  }
}

export class EnemyManager {
  constructor(scene, effects, audio, M, spawns, hooks) {
    this.scene = scene; this.effects = effects; this.audio = audio;
    this.M = M; this.spawns = spawns; this.hooks = hooks;
    this.drones = []; this.projectiles = [];
    this.totalToKill = 6; this.killed = 0; this.spawned = 0;
    this.respawnTimer = 0;
    this.projGeo = new THREE.SphereGeometry(.085, 8, 6);
    this.projMat = new THREE.MeshBasicMaterial({ color: 0xffb066, fog: false });
    this.active = false;
    this.defaultDriver = new EngineDriver('engine', 'normal');
    this.driverByIndex = new Map();   // 重生后也要恢复被接管的席位
  }

  /** 把某个席位交给外部驱动，并用冷色眼部灯光在画面上标出「这位是 AI 对手」。 */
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
      d.eyeMat.color.setHex(0xff5a34);
      d.eyeMat.emissive.setHex(0xff3412);
      d.eyeLight.color.setHex(0xff3a18);
      d.drawBar();
    }
  }

  reset() {
    for (const d of this.drones) d.dispose();
    for (const p of this.projectiles) this.scene.remove(p.mesh);
    this.drones = []; this.projectiles = [];
    this.killed = 0; this.spawned = 0; this.respawnTimer = 0;
    for (let i = 0; i < 3; i++) this.spawnOne();
  }

  /** 1v1 对决用：清空无人机编队且不重新生成 —— 对决场里只有两个对等席位。 */
  clear() {
    for (const d of this.drones) d.dispose();
    for (const p of this.projectiles) this.scene.remove(p.mesh);
    this.drones = []; this.projectiles = [];
    this.killed = 0; this.spawned = 0; this.respawnTimer = 0;
  }

  spawnOne() {
    if (this.spawned >= this.totalToKill) return;
    const p = this.spawns[this.spawned % this.spawns.length].clone();
    p.x += (Math.random() - .5) * 2; p.z += (Math.random() - .5) * 2;
    const d = new Drone(this.scene, this.M, p, this.spawned);
    if (this.driverByIndex.has(d.index)) {
      const driver = this.driverByIndex.get(d.index);
      d.driver = driver;
      d.eyeMat.color.setHex(0x8fdcff);
      d.eyeMat.emissive.setHex(0x2aa8ff);
      d.eyeLight.color.setHex(0x3aa9ff);
      d.drawBar();
    }
    this.drones.push(d); this.spawned++;
    this.effects.burst(p, V(0, 1, 0), new THREE.Color(.35, .55, .75), 16, 2.2, .045, .8, .1);
  }

  get hitMeshes() { return this.drones.filter(d => !d.dead).flatMap(d => d.hitMeshes); }
  get aliveCount() { return this.drones.filter(d => !d.dead).length; }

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
    d.hp -= dmg;
    d.drawBar();
    if (d.petals?.length) {
      const p = d.petals.pop();
      if (p) p.visible = false;
    }
    this.effects.impact(point, normal, 'drone');
    this.audio.impact(true);
    if (d.hp <= 0) { this.kill(d, point); return { kill: true, head, role: d.role }; }
    return { kill: false, head, role: d.role };
  }

  /** AoE explosion / EMP damage (red barrel or EMP grenade) */
  applyExplosion(center, radius, maxDmg, stunSec = 0) {
    let kills = 0;
    for (const d of this.drones) {
      if (d.dead) continue;
      const dist = d.group.position.distanceTo(center);
      if (dist <= radius) {
        const falloff = 1 - (dist / radius) * .75;
        const dmg = Math.round(maxDmg * falloff);
        d.hp -= dmg;
        if (stunSec > 0) d.stunT = Math.max(d.stunT, stunSec);
        d.drawBar();
        if (d.hp <= 0) { this.kill(d, d.group.position.clone()); kills++; }
      }
    }
    return kills;
  }

  kill(d, point) {
    d.dead = true; d.deadT = 0;
    if (d.barSprite) d.barSprite.visible = false;
    this.killed++;
    d.vel.set((Math.random() - .5) * 2.5, 1.3, (Math.random() - .5) * 2.5);
    this.effects.explosion(point);
    this.audio.explosion(point);
    this.effects.burst(point, V(0, 1, 0), new THREE.Color(1, .45, .12), 30, 6, .05, .65, -5);
    d.laser.material.opacity = 0;
    this.hooks.onKill?.(this.killed, this.totalToKill, d);
    this.respawnTimer = 1.1;
  }

  fire(d, playerPos) {
    const from = d.group.position.clone().add(V(0, -.05, 0));
    const aim = playerPos.clone();
    aim.x += (Math.random() - .5) * d.accuracy;
    aim.y += (Math.random() - .5) * .45;
    aim.z += (Math.random() - .5) * d.accuracy;
    const dir = aim.sub(from).normalize();
    const mesh = new THREE.Mesh(this.projGeo, this.projMat);
    mesh.position.copy(from);
    // Avoid per-projectile dynamic PointLight (saves shader recompilation & GPU fillrate; HDR bloom handles emissive color)
    this.scene.add(mesh);
    this.projectiles.push({ mesh, dir, t: 0, pos: from.clone(), origin: from.clone() });
    this.audio.enemyShot(from);
    this.effects.burst(from, dir, new THREE.Color(1, .55, .2), 8, 2.4, .03, .25, 0);
  }

  update(dt, t, playerPos, playerAlive, colliders = []) {
    if (!this.active) return;
    if (this.respawnTimer > 0) {
      this.respawnTimer -= dt;
      if (this.respawnTimer <= 0 && this.spawned < this.totalToKill && this.aliveCount < 3) this.spawnOne();
    }

    for (let i = this.drones.length - 1; i >= 0; i--) {
      const d = this.drones[i];

      if (d.dead) {
        d.deadT += dt;
        d.vel.y -= 9.0 * dt;
        d.group.position.addScaledVector(d.vel, dt);
        d.body.rotation.x += dt * 6; d.body.rotation.z += dt * 4;
        d.eyeMat.emissiveIntensity = Math.max(0, 2.6 - d.deadT * 8);
        d.eyeLight.intensity = Math.max(0, 2.2 - d.deadT * 5);
        if (d.group.position.y < .35) { d.group.position.y = .35; d.vel.y *= -.25; d.vel.x *= .7; d.vel.z *= .7; }
        if (d.deadT > 1.5) { d.dispose(); this.drones.splice(i, 1); }
        continue;
      }

      if (d.stunT > 0) {
        d.stunT -= dt;
        d.laser.material.opacity = 0;
        d.body.rotation.z = Math.sin(t * 28) * .18;
        continue;
      }

      // 决策来自可替换驱动：默认 EngineDriver（与 v1 公式逐行等价），
      // 被接管席位则是 AgentDriver（语义意图 + 动作租约）。
      const toP = new THREE.Vector3().subVectors(playerPos, d.group.position);
      const flat = new THREE.Vector3(toP.x, 0, toP.z);
      const dist = flat.length();
      const ctl = (d.driver || this.defaultDriver).control(dt, {
        pos: d.group.position, playerPos, t, bound: BOUND,
        radius: d.radius, orbit: d.orbit, phase: d.phase
      });
      const desired = new THREE.Vector3(ctl.desired.x, ctl.desired.y, ctl.desired.z);
      d.accuracy = ctl.accuracy;
      d.fireInterval = ctl.fireInterval * (d.archetype?.fireMul || 1);
      d.controlLabel = ctl.label;
      const steer = desired.sub(d.group.position);
      d.vel.addScaledVector(steer, dt * 1.5 * (d.archetype?.speedMul || 1));
      d.vel.multiplyScalar(Math.exp(-1.9 * dt));
      d.group.position.addScaledVector(d.vel, dt);
      d.group.position.y = THREE.MathUtils.clamp(d.group.position.y, 1.25, 4.6);

      // face player + bank
      const yaw = Math.atan2(-toP.x, -toP.z);
      d.body.rotation.y += (yaw - d.body.rotation.y) * Math.min(1, dt * 4.5);
      d.body.rotation.z = -d.vel.x * .05;
      d.body.rotation.x = d.vel.z * .05;
      d.ring.rotation.z += dt * 1.4;
      d.ring2.rotation.x += dt * .9;

      // firing cycle
      if (playerAlive && dist < 20) {
        if (d.charging > 0) {
          d.charging -= dt;
          const q = 1 - d.charging / .42;
          d.eyeMat.emissiveIntensity = 2.6 + q * 16;
          d.eyeLight.intensity = 2.2 + q * 8;
          d.laser.material.opacity = .18 + q * .55;
          const arr = d.laser.geometry.attributes.position.array;
          const from = d.group.position;
          arr[0] = from.x; arr[1] = from.y; arr[2] = from.z;
          arr[3] = playerPos.x; arr[4] = playerPos.y; arr[5] = playerPos.z;
          d.laser.geometry.attributes.position.needsUpdate = true;
          if (d.charging <= 0) {
            this.fire(d, playerPos);
            d.eyeMat.emissiveIntensity = 2.6; d.eyeLight.intensity = 2.2;
            d.laser.material.opacity = 0;
            d.fireTimer = (1.9 + Math.random() * 2.0) * d.fireInterval;
          }
        } else {
          d.fireTimer -= dt;
          if (d.fireTimer <= 0) d.charging = .42;
        }
      } else {
        d.laser.material.opacity = 0;
      }
    }

    // projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.t += dt;
      p.pos.addScaledVector(p.dir, 15 * dt);
      p.mesh.position.copy(p.pos);
      if (Math.random() < .7)
        this.effects.spawn(p.pos, V(0, 0, 0), new THREE.Color(1, .48, .16), .035, .22, 4, .1);
      const hitPlayer = playerAlive && p.pos.distanceTo(playerPos) < .62;
      const hitGround = p.pos.y < .06;
      // 3D AABB cover occlusion check: interior cover blocks enemy projectiles
      let hitCover = false;
      for (const c of colliders) {
        if (c.max.y > 3.5) continue; // skip perimeter walls
        if (p.pos.x >= c.min.x && p.pos.x <= c.max.x &&
            p.pos.y >= c.min.y && p.pos.y <= c.max.y &&
            p.pos.z >= c.min.z && p.pos.z <= c.max.z) {
          hitCover = true; break;
        }
      }
      const out = p.t > 3.2 || Math.abs(p.pos.x) > 13 || Math.abs(p.pos.z) > 13 || p.pos.y > 8;
      if (hitPlayer || hitGround || hitCover || out) {
        if (hitPlayer) { this.hooks.onPlayerHit?.(9 + Math.random() * 7, p.origin); }
        else if (hitGround || hitCover) this.effects.impact(p.pos, V(0, 1, 0), 'concrete');
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }
}
