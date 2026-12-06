/* ------------------------------------------------------------------
   1v1 对决的「对手作战单位」。
   与无人机不同，它是和玩家完全对等的一个席位：有独立血量、能被击杀判负，
   也能击杀玩家判胜。程序化几何 + 复用现有 PBR 材质，零外部素材。

   网络同步的位姿只有 10Hz，因此 setPose 做位置/朝向插值；血量来自服务端
   权威结算（setHp），客户端不自行推算。
------------------------------------------------------------------ */

import * as THREE from 'three';

const TEAM = {
  red: { accent: 0xd6503c, glow: 0xff5535, cn: '红方' },
  blue: { accent: 0x3f8fd0, glow: 0x49b6ff, cn: '蓝方' }
};

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (r1, r2, h, s = 10) => new THREE.CylinderGeometry(r1, r2, h, s);

export class Soldier {
  constructor(scene, M, { team = 'blue', name = '对手' } = {}) {
    this.scene = scene;
    this.team = team;
    this.name = String(name || '对手').slice(0, 12);
    this.info = TEAM[team] || TEAM.blue;
    this.group = new THREE.Group();
    this.hitMeshes = [];
    this.hp = 100;
    this.alive = true;
    this.flashT = 0;
    this.flinchT = 0;
    this.fireFlashT = 0;
    this.deadT = 0;
    this.walkPhase = 0;
    this.speed = 0;
    this.target = new THREE.Vector3(0, 0, 0);
    this.targetYaw = 0;
    this.crouchVal = 0;
    this.targetCrouch = 0;

    /* ---- 材质：clone 后独立调整，不污染共享材质库 ---- */
    this.armor = (M.gunmetal || new THREE.MeshStandardMaterial({ color: 0x2c3133 })).clone();
    this.armor.color.setHex(team === 'red' ? 0x3a3330 : 0x2d353a);
    this.armor.roughness = .52; this.armor.metalness = .74;
    this.plate = (M.blackMetal || this.armor).clone();
    this.plate.color.setHex(0x1c2022);
    this.cloth = (M.rubber || this.armor).clone();
    this.cloth.color.setHex(0x1a1d1f);
    // 队伍色发光是远景辨识的主要线索：庭院是逆光低照度场景，
    // 纯深色护甲在 15 米外会糊成剪影。适度提亮但不做成灯泡（避免 bloom 光斑）。
    this.trim = new THREE.MeshStandardMaterial({
      color: this.info.accent, emissive: this.info.glow,
      emissiveIntensity: 2.6, roughness: .35, metalness: .45
    });
    this.visor = new THREE.MeshStandardMaterial({
      color: 0x0b1418, emissive: this.info.glow,
      emissiveIntensity: 1.1, roughness: .12, metalness: .65
    });

    const add = (geo, mat, x, y, z, parent = this.group, hit = true, head = false) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true; m.receiveShadow = true;
      parent.add(m);
      if (hit) {
        m.userData.soldier = this;
        if (head) m.userData.head = true;
        this.hitMeshes.push(m);
      }
      return m;
    };

    /* ---- 躯干 / 战术胸挂 / 无线电背包 ---- */
    this.torso = add(box(.54, .60, .28), this.armor, 0, 1.15, 0);
    add(box(.44, .34, .10), this.plate, 0, 1.22, .16);              // 前防弹插板
    add(box(.10, .28, .04), this.trim, 0, 1.22, .215);              // 队伍识别条
    for (const sx of [-1, 1]) {
      add(box(.13, .14, .10), this.cloth, sx * .15, 1.02, .18, this.group, false); // 三联弹匣包
      add(box(.18, .12, .24), this.plate, sx * .34, 1.43, 0, this.group, false);   // 肩甲
      add(box(.04, .08, .25), this.trim, sx * .43, 1.43, 0, this.group, false);    // 肩部识别灯
    }
    add(box(.50, .11, .32), this.cloth, 0, .86, 0);                 // 战术腰带
    add(box(.38, .40, .18), this.plate, 0, 1.18, -.22);             // 无线电战术背包
    add(cyl(.012, .012, .45, 6), this.plate, -.13, 1.56, -.26, this.group, false); // 背部通信天线
    add(box(.05, .05, .03), this.trim, .10, 1.32, -.32, this.group, false);        // 背部信标灯

    /* ---- 头部（圆顶战术头盔 + 护目镜 + 耳机） ---- */
    this.head = new THREE.Group(); this.head.position.set(0, 1.62, 0);
    this.group.add(this.head);
    add(new THREE.SphereGeometry(.175, 14, 10), this.armor, 0, .01, 0, this.head, true, true);
    add(box(.28, .10, .11), this.visor, 0, .005, .135, this.head, false);
    add(box(.31, .06, .31), this.plate, 0, .145, -.01, this.head, false);
    for (const sx of [-1, 1]) add(cyl(.055, .055, .04, 10), this.plate, sx * .17, 0, 0, this.head, false);
    add(box(.035, .11, .035), this.trim, .16, .08, .08, this.head, false);

    /* ---- 双臂（持枪姿态 + 肘部护具） ---- */
    this.armL = new THREE.Group(); this.armL.position.set(-.38, 1.38, 0);
    this.armR = new THREE.Group(); this.armR.position.set(.38, 1.38, 0);
    this.group.add(this.armL, this.armR);
    add(cyl(.082, .072, .48, 10), this.armor, 0, -.23, .04, this.armL);
    add(cyl(.082, .072, .48, 10), this.armor, 0, -.23, .04, this.armR);
    add(box(.12, .12, .13), this.plate, 0, -.22, .08, this.armL, false);
    add(box(.12, .12, .13), this.plate, 0, -.22, .08, this.armR, false);
    this.armL.rotation.x = -1.05; this.armR.rotation.x = -.75;
    this.armL.rotation.z = .25; this.armR.rotation.z = -.18;

    /* ---- 步枪 + 3D 枪口焰 ---- */
    this.rifle = new THREE.Group();
    this.rifle.position.set(.10, 1.18, .42);
    this.group.add(this.rifle);
    add(box(.085, .095, .72), this.plate, 0, 0, 0, this.rifle, false);
    add(cyl(.026, .026, .38, 10), this.plate, 0, .02, .52, this.rifle, false).rotation.x = Math.PI / 2;
    add(box(.065, .17, .09), this.cloth, 0, -.13, -.12, this.rifle, false);
    add(box(.048, .085, .16), this.plate, 0, .095, -.04, this.rifle, false);
    this.muzzleFlash = new THREE.Mesh(
      new THREE.ConeGeometry(.09, .28, 7, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffc878, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    );
    this.muzzleFlash.rotation.x = Math.PI / 2;
    this.muzzleFlash.position.set(0, .02, .84);
    this.muzzleFlash.visible = false;
    this.rifle.add(this.muzzleFlash);

    /* ---- 双腿 ---- */
    this.legL = new THREE.Group(); this.legL.position.set(-.16, .84, 0);
    this.legR = new THREE.Group(); this.legR.position.set(.16, .84, 0);
    this.group.add(this.legL, this.legR);
    add(cyl(.11, .095, .62), this.cloth, 0, -.31, 0, this.legL);
    add(cyl(.11, .095, .62), this.cloth, 0, -.31, 0, this.legR);
    add(box(.20, .14, .32), this.plate, 0, -.65, .06, this.legL, false);
    add(box(.20, .14, .32), this.plate, 0, -.65, .06, this.legR, false);
    add(box(.23, .10, .34), this.armor, 0, -.22, 0, this.legL, false);
    add(box(.23, .10, .34), this.armor, 0, -.22, 0, this.legR, false);

    /* ---- 头顶血条（Canvas 贴图，尊重深度遮挡，不做透视） ---- */
    this.barCanvas = document.createElement('canvas');
    this.barCanvas.width = 256; this.barCanvas.height = 72;
    this.barCtx = this.barCanvas.getContext('2d');
    this.barTex = new THREE.CanvasTexture(this.barCanvas);
    this.barTex.colorSpace = THREE.SRGBColorSpace;
    this.barSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.barTex, transparent: true, depthTest: true, depthWrite: false
    }));
    this.barSprite.scale.set(2.0, .56, 1);
    this.barSprite.position.set(0, 2.30, 0);
    this.group.add(this.barSprite);
    this.drawBar();

    /* ---- 队伍点光源（弱，只做轮廓提示） ---- */
    this.marker = new THREE.PointLight(this.info.glow, 1.6, 3.2, 2);
    this.marker.position.set(0, 1.35, .25);
    this.group.add(this.marker);

    this.group.traverse(o => { if (o.isMesh) o.frustumCulled = false; });
    scene.add(this.group);
  }

  drawBar() {
    const c = this.barCtx, w = 256, h = 72;
    c.clearRect(0, 0, w, h);
    c.fillStyle = 'rgba(6,9,11,.72)';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#' + this.info.accent.toString(16).padStart(6, '0');
    c.fillRect(0, 0, 6, h);
    c.font = '600 22px "Microsoft YaHei",sans-serif';
    c.fillStyle = '#eef2f2';
    c.textAlign = 'left'; c.textBaseline = 'top';
    c.fillText(this.info.cn + ' · ' + this.name, 16, 8);
    c.fillStyle = 'rgba(255,255,255,.16)';
    c.fillRect(16, 42, 224, 12);
    c.fillStyle = this.hp > 55 ? '#8fd07a' : this.hp > 25 ? '#e0a458' : '#d6503c';
    c.fillRect(16, 42, 224 * Math.max(0, this.hp) / 100, 12);
    c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 1;
    c.strokeRect(16.5, 42.5, 223, 11);
    this.barTex.needsUpdate = true;
  }

  /** 网络同步目标位姿；插值在主循环 update 里完成。 */
  setPose(x, z, yaw, crouch = 0) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    this.target.set(x, 0, z);
    if (Number.isFinite(yaw)) this.targetYaw = yaw;
    this.targetCrouch = Math.max(0, Math.min(1, Number(crouch) || 0));
  }

  snap(x, z, yaw = 0) {
    this.target.set(x, 0, z);
    this.group.position.set(x, 0, z);
    this.group.rotation.y = yaw;
    this.targetYaw = yaw;
    this.crouchVal = 0;
    this.targetCrouch = 0;
  }

  /** 血量只接受服务端权威值。 */
  setHp(hp) {
    const v = Math.max(0, Math.min(100, Number(hp) || 0));
    if (v === this.hp) return;
    this.hp = v;
    this.drawBar();
    this.flashT = .18;
  }

  hitFlash() { this.flashT = .22; this.flinchT = .18; }
  fireFlash() { this.fireFlashT = .09; }

  die() {
    if (!this.alive) return;
    this.alive = false;
    this.deadT = 0;
    this.hp = 0;
    this.drawBar();
    this.barSprite.visible = false;
    this.marker.intensity = 0;
  }

  /** 从对方位置射来的枪口焰端点（大致胸口高度）。 */
  muzzlePos() {
    const p = new THREE.Vector3(.10, 1.22, 1.0);
    return this.group.localToWorld(p);
  }

  update(dt, t) {
    const g = this.group;
    if (!this.alive) {
      this.deadT += dt;
      g.rotation.x = Math.min(1.45, g.rotation.x + dt * 3.2);
      g.position.y = Math.max(0, g.position.y - dt * .9);
      this.visor.emissiveIntensity = Math.max(0, 1.1 - this.deadT * 1.4);
      return;
    }

    // 位置 / 朝向插值（10Hz 网络 → 60Hz 渲染）
    const prev = g.position.clone();
    const k = 1 - Math.exp(-11 * dt);
    g.position.lerp(this.target, k);
    this.speed = dt > 0 ? prev.distanceTo(g.position) / dt : 0;
    let dy = this.targetYaw - g.rotation.y;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    g.rotation.y += dy * Math.min(1, dt * 9);

    // 步态 + 呼吸 + 下蹲掩体姿态
    this.crouchVal += (this.targetCrouch - this.crouchVal) * Math.min(1, dt * 12);
    this.walkPhase += dt * Math.min(12, this.speed * 2.2);
    const swing = Math.min(.42, this.speed * .075) * Math.sin(this.walkPhase);
    this.legL.rotation.x = swing - this.crouchVal * .42;
    this.legR.rotation.x = -swing - this.crouchVal * .42;
    this.armL.rotation.x = -1.05 - swing * .22;
    this.armR.rotation.x = -.75 + swing * .22;
    g.position.y = Math.sin(t * 1.7 + this.walkPhase) * .012 + Math.abs(swing) * .035 - this.crouchVal * .36;

    // 受击闪红 + 受击硬直 + 枪口焰
    if (this.flinchT > 0) {
      this.flinchT = Math.max(0, this.flinchT - dt);
      this.head.rotation.x = -(this.flinchT / .18) * .28;
    } else this.head.rotation.x = 0;

    if (this.muzzleFlash) {
      if (this.fireFlashT > 0) {
        this.fireFlashT -= dt;
        this.muzzleFlash.visible = true;
        this.muzzleFlash.rotation.z = Math.random() * 6.28;
      } else this.muzzleFlash.visible = false;
    }

    if (this.flashT > 0) {
      this.flashT -= dt;
      const f = Math.max(0, this.flashT / .22);
      this.trim.emissiveIntensity = 2.6 + f * 8;
      this.marker.intensity = 1.6 + f * 5;
    } else {
      this.trim.emissiveIntensity = 2.6 + Math.sin(t * 2.4) * .35;
      this.marker.intensity = 1.6;
    }
  }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse(o => { if (o.isMesh) o.geometry.dispose(); });
    this.barTex.dispose();
    this.barSprite.material.dispose();
    [this.armor, this.plate, this.cloth, this.trim, this.visor].forEach(m => m.dispose());
  }
}
