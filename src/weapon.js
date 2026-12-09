import * as THREE from 'three';
import { getSkin, buildSkinTexture } from './skins.js';

/* ------------------------------------------------------------------
   First-person viewmodel. Rendered in a separate scene / camera so it
   never intersects world geometry and keeps its own FOV.
   v3: 四套程序化武器套件（MK18 / MP7 / M24 / M870）共享机匣骨架，
       切枪动画、泵动 / 拉栓动作、弹壳差异化，零外部素材。
------------------------------------------------------------------ */

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export class Weapon {
  constructor(M, scene, camera) {
    this.scene = scene; this.camera = camera;
    this.root = new THREE.Group();
    scene.add(this.root);

    const gun = new THREE.Group();
    gun.scale.setScalar(.70);
    this.root.add(gun);
    this.gun = gun;

    // camera-relative lighting: strong key + cool rim
    const key = new THREE.PointLight(0xfff0d8, 5.0, 4, 2);
    key.position.set(.45, .48, .30); scene.add(key);
    const fillL = new THREE.PointLight(0xc8d8e8, 2.4, 4, 2);
    fillL.position.set(-.45, .05, .30); scene.add(fillL);
    const rim = new THREE.PointLight(0x8fb6dd, 3.2, 4, 2);
    rim.position.set(-.35, .30, -.65); scene.add(rim);
    scene.add(new THREE.AmbientLight(0x6c7a88, .85));

    const box = (w, h, d, x, y, z, mat, parent = gun, rot = null) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
      m.castShadow = false; m.receiveShadow = false;
      parent.add(m); return m;
    };
    const tube = (r, len, x, y, z, mat, parent = gun, seg = 12) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), mat);
      m.position.set(x, y, z); m.rotation.x = Math.PI / 2;
      m.castShadow = false; parent.add(m); return m;
    };
    this.optic = []; this.mag = []; this.stock = []; this.handguard = [];
    const tag = (list, m) => { list.push(m); return m; };

    /* ---- receivers ---- */
    box(.078, .095, .255, 0, .005, -.10, M.gunmetal);
    box(.080, .058, .245, 0, .070, -.105, M.gunmetal);
    box(.084, .012, .250, 0, .102, -.105, M.blackMetal);
    for (let i = 0; i < 13; i++)
      box(.082, .011, .009, 0, .112, -.222 + i * .019, M.blackMetal);
    box(.006, .034, .072, .042, .068, -.075, M.rubber);
    box(.014, .012, .040, .046, .068, -.045, M.steel);
    box(.014, .014, .055, -.046, .055, -.195, M.steel);
    box(.010, .026, .026, .045, -.010, -.035, M.steel, gun, [0, 0, .5]);
    tube(.008, .012, .045, -.022, -.012, M.steel);
    const guard = new THREE.Mesh(new THREE.TorusGeometry(.030, .005, 6, 14, Math.PI), M.blackMetal);
    guard.position.set(0, -.052, -.030); guard.rotation.set(0, Math.PI / 2, Math.PI);
    gun.add(guard);
    box(.012, .042, .014, 0, -.045, -.020, M.steel);

    /* ---- grip + stock + magazine ---- */
    box(.052, .125, .060, 0, -.105, .015, M.rubber, gun, [.30, 0, 0]);
    for (let i = 0; i < 5; i++)
      box(.054, .007, .062, 0, -.055 - i * .021, .018 + i * .006, M.blackMetal, gun, [.30, 0, 0]);
    tag(this.stock, box(.068, .065, .175, 0, .012, .170, M.gunmetal));
    tag(this.stock, box(.055, .130, .050, 0, -.005, .262, M.gunmetal, gun, [.10, 0, 0]));
    tag(this.stock, box(.060, .145, .020, 0, -.005, .290, M.rubber, gun, [.10, 0, 0]));
    for (let i = 0; i < 6; i++)
      tag(this.stock, box(.070, .010, .030, 0, .048, .125 + i * .027, M.blackMetal));
    tag(this.mag, box(.048, .155, .072, 0, -.110, -.080, M.gunmetal, gun, [.16, 0, 0]));
    tag(this.mag, box(.050, .018, .076, 0, -.190, -.066, M.blackMetal, gun, [.16, 0, 0]));
    for (let i = 0; i < 4; i++)
      tag(this.mag, box(.050, .004, .074, 0, -.060 - i * .030, -.085 + i * .004, M.blackMetal, gun, [.16, 0, 0]));

    /* ---- handguard + barrel ---- */
    tag(this.handguard, box(.066, .060, .225, 0, .055, -.335, M.blackMetal));
    for (const sx of [-1, 1]) {
      tag(this.handguard, box(.006, .040, .225, sx * .036, .053, -.335, M.gunmetal));
      for (let i = 0; i < 9; i++)
        tag(this.handguard, box(.008, .010, .010, sx * .040, .053, -.435 + i * .025, M.gunmetal));
    }
    for (let i = 0; i < 10; i++)
      tag(this.handguard, box(.068, .009, .009, 0, .089, -.435 + i * .022, M.gunmetal));
    tube(.012, .300, 0, .060, -.505, M.steel);
    tube(.021, .075, 0, .060, -.630, M.gunmetal);
    tube(.018, .070, 0, .060, -.690, M.blackMetal);
    for (let i = 0; i < 4; i++)
      box(.004, .030, .040, 0, .060, -.690, M.gunmetal, gun, [i * Math.PI / 4, 0, 0]);
    tag(this.handguard, tube(.008, .180, -.026, .080, -.400, M.blackMetal));

    /* ---- optic (holographic) ---- */
    tag(this.optic, box(.052, .012, .052, 0, .130, -.120, M.blackMetal));
    tag(this.optic, box(.046, .052, .030, 0, .162, -.120, M.gunmetal));
    const lens = new THREE.Mesh(new THREE.CircleGeometry(.019, 20), M.glass);
    lens.position.set(0, .162, -.137); gun.add(lens); this.optic.push(lens);
    const reticle = new THREE.Mesh(new THREE.RingGeometry(.002, .0035, 16),
      new THREE.MeshBasicMaterial({ color: 0xff5533, side: THREE.DoubleSide, transparent: true, opacity: .9 }));
    reticle.position.set(0, .162, -.1365); gun.add(reticle); this.optic.push(reticle);
    this.reticle = reticle;
    tag(this.optic, tube(.021, .034, 0, .162, -.104, M.blackMetal, gun, 16));
    box(.010, .045, .014, 0, .108, -.432, M.steel);

    /* ---- variant kits ---- */
    this.kits = {};
    const kit = id => { const g = new THREE.Group(); g.visible = false; gun.add(g); this.kits[id] = g; return g; };

    // M24：长枪管 + 制退器 + 10 倍镜 + 拉栓柄 + 双脚架
    const k24 = kit('m24');
    tube(.014, .44, 0, .060, -.86, M.steel, k24);
    tube(.021, .08, 0, .060, -1.10, M.blackMetal, k24);
    for (let i = 0; i < 3; i++) box(.046, .006, .016, 0, .060, -1.08 + i * .022, M.gunmetal, k24);
    tube(.024, .34, 0, .192, -.13, M.blackMetal, k24, 18);
    tube(.034, .075, 0, .192, -.33, M.gunmetal, k24, 18);
    tube(.030, .055, 0, .192, .065, M.gunmetal, k24, 18);
    const lens24 = new THREE.Mesh(new THREE.CircleGeometry(.031, 20), M.glass);
    lens24.position.set(0, .192, -.369); lens24.rotation.y = Math.PI; k24.add(lens24);
    for (const z of [-.05, -.21]) {
      box(.034, .05, .026, 0, .148, z, M.blackMetal, k24);
      tube(.028, .03, 0, .192, z, M.blackMetal, k24, 14);
    }
    box(.026, .022, .04, 0, .23, -.13, M.gunmetal, k24);            // 密位轮
    const boltArm = new THREE.Group(); boltArm.position.set(.042, .07, -.02); k24.add(boltArm);
    box(.05, .012, .012, .022, 0, 0, M.steel, boltArm);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(.014, 10, 8), M.blackMetal);
    knob.position.set(.05, 0, 0); boltArm.add(knob);
    this.boltArm = boltArm;
    for (const sx of [-1, 1]) box(.010, .16, .010, sx * .025, -.03, -.62, M.blackMetal, k24, [-.5, 0, sx * .25]);

    // M870：管式弹仓 + 带纹泵动护木 + 长枪管 + 准星珠
    const k870 = kit('m870');
    tube(.017, .44, 0, .012, -.45, M.blackMetal, k870);
    tube(.018, .32, 0, .068, -.64, M.steel, k870);
    box(.009, .012, .009, 0, .09, -.79, M.brass, k870);
    box(.05, .014, .32, 0, .093, -.40, M.blackMetal, k870);          // 通风胋
    const pump = new THREE.Group(); k870.add(pump); this.pump = pump;
    tube(.036, .18, 0, .028, -.37, M.rubber, pump, 14);
    for (let i = 0; i < 6; i++) tube(.038, .010, 0, .028, -.30 - i * .028, M.blackMetal, pump, 14);
    box(.05, .085, .06, 0, -.08, -.06, M.rubber, k870, [.12, 0, 0]);   // 侧弹仓替代弹匣位

    // MP7：垂直前握把 + 折叠枪托 + 短枪口
    const k7 = kit('mp7');
    box(.034, .095, .036, 0, -.03, -.30, M.rubber, k7);
    for (let i = 0; i < 4; i++) box(.036, .006, .038, 0, -.005 - i * .02, -.30, M.blackMetal, k7);
    box(.05, .022, .16, 0, .03, .12, M.blackMetal, k7);
    box(.05, .09, .02, 0, -.01, .2, M.rubber, k7);
    box(.038, .11, .05, 0, -.14, -.08, M.gunmetal, k7, [.08, 0, 0]);   // 长弹匣延伸

    /* ---- gloved support hand + forearm ---- */
    const skin = new THREE.MeshStandardMaterial({ color: 0x1b2022, roughness: .92, metalness: .02 });
    const fabric = new THREE.MeshStandardMaterial({ color: 0x24292a, roughness: .96, metalness: 0 });
    const hand = new THREE.Group(); hand.position.set(-.015, -.012, -.325); gun.add(hand);
    this.hand = hand;
    const palm = new THREE.Mesh(new THREE.SphereGeometry(.043, 12, 8), skin);
    palm.scale.set(1.05, .78, 1.35); hand.add(palm);
    for (let i = 0; i < 4; i++) {
      const f = new THREE.Mesh(new THREE.CapsuleGeometry(.010, .042, 3, 6), skin);
      f.rotation.x = Math.PI / 2;
      f.position.set(.034, .022 - i * .014, -.012 + i * .003);
      hand.add(f);
    }
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(.012, .034, 3, 6), skin);
    thumb.rotation.z = -.7; thumb.position.set(-.032, -.012, .010); hand.add(thumb);
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(.052, .065, .24, 10), fabric);
    sleeve.rotation.set(Math.PI / 2 - .25, 0, .30);
    sleeve.position.set(-.045, -.115, -.235); gun.add(sleeve);
    this.sleeve = sleeve;

    /* ---- muzzle flash ---- */
    const flash = new THREE.Group();
    flash.position.set(0, .060, -.735);
    gun.add(flash);
    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xffd9a1, transparent: true, opacity: .95,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false
    });
    const cone = new THREE.Mesh(new THREE.ConeGeometry(.055, .17, 7, 1, true), flashMat);
    cone.rotation.x = -Math.PI / 2; cone.position.z = -.075; flash.add(cone);
    for (let i = 0; i < 3; i++) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(.16, .16), flashMat.clone());
      p.rotation.z = i * Math.PI / 3; flash.add(p);
    }
    const flashLight = new THREE.PointLight(0xffb066, 0, 2.6, 2);
    flashLight.position.set(0, .060, -.78); gun.add(flashLight);
    flash.visible = false;
    this.flash = flash; this.flashLight = flashLight; this.flashTime = 0;

    /* ---- ejected casings ---- */
    this.casings = [];
    this.casingGeo = new THREE.CylinderGeometry(.006, .006, .022, 8);
    this.shellGeo = new THREE.CylinderGeometry(.011, .011, .034, 10);
    this.casingMat = M.brass;
    this.shellMat = new THREE.MeshStandardMaterial({ color: 0x8a1f1a, roughness: .5, metalness: .2 });

    /* ---- viewmodel materials: damp IBL & track receiver meshes for skins ---- */
    const clones = new Map();
    this.skinMats = [];
    this.gun.traverse(o => {
      if (!o.isMesh || !o.material) return;
      const orig = o.material;
      let m = clones.get(orig);
      if (!m) {
        m = orig.clone();
        if (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial) {
          m.envMapIntensity = .28;
          if (m.color) m.color.multiplyScalar(.52);
          if (orig === M.gunmetal || orig === M.blackMetal) this.skinMats.push(m);
        }
        clones.set(orig, m);
      }
      o.material = m;
    });

    /* ---- animation state ---- */
    this.basePos = V(.205, -.195, -.285);
    this.adsPos = V(0, -.113, -.215);
    this.pos = this.basePos.clone();
    this.rot = V(0, -.14, .045);
    this.recoil = 0; this.recoilVel = 0;
    this.swayX = 0; this.swayY = 0;
    this.bob = 0;
    this.ads = 0; this.adsTarget = 0;
    this.reloadT = 0; this.reloading = false; this.reloadDur = 1.85;
    this.drawT = 0; this.actionT = 0; this.inspectT = 0;
    this.variant = 'mk18';
    this.root.position.copy(this.basePos);
  }

  /** 运行时切换程序化 PBR 武器涂装 */
  setSkin(skinId) {
    const sk = getSkin(skinId);
    const tex = buildSkinTexture(sk);
    this.skinMats.forEach((m, i) => {
      m.map = i === 0 ? tex : null;
      m.color.setHex(i === 0 ? (tex ? 0xffffff : sk.tint) : sk.accent).multiplyScalar(tex && i === 0 ? .85 : .65);
      m.metalness = sk.metal;
      m.roughness = sk.rough;
      if (m.emissive) m.emissive.setHex(sk.emissive || 0x000000);
      m.needsUpdate = true;
    });
  }

  /** 切换程序化武器套件：共用机匣，按型号显隐部件与调整比例。 */
  setVariant(id) {
    this.variant = id;
    for (const [k, g] of Object.entries(this.kits)) g.visible = k === id;
    this.optic.forEach(m => { m.visible = id !== 'm24' && id !== 'm870'; });
    this.mag.forEach(m => { m.visible = id !== 'm870'; });
    this.stock.forEach(m => { m.visible = id !== 'mp7'; });
    this.handguard.forEach(m => { m.visible = id !== 'm870'; });
    const sz = id === 'mp7' ? .56 : id === 'm24' ? .74 : .70;
    this.gun.scale.set(.70, .70, sz);
    const fz = id === 'm24' ? -1.15 : id === 'm870' ? -.81 : -.735;
    this.flash.position.z = fz; this.flashLight.position.z = fz - .045;
    this.flash.scale.setScalar(id === 'm870' ? 1.6 : id === 'm24' ? 1.3 : id === 'mp7' ? .8 : 1);
    this.hand.position.z = id === 'm870' ? -.37 : id === 'mp7' ? -.30 : -.325;
    this.hand.position.y = id === 'mp7' ? -.07 : -.012;
    // 开镜位：瞄具高度不同（全息 / 高倍镜 / 准星珠）
    this.adsPos.set(0, id === 'm24' ? -.135 : id === 'm870' ? -.068 : -.113, -.215);
  }

  draw() { this.drawT = .34; this.inspectT = 0; }
  inspect() { if (!this.reloading) this.inspectT = 2.4; }

  fire(id = this.variant) {
    this.inspectT = 0;
    const kick = id === 'm24' ? 7.5 : id === 'm870' ? 8.5 : id === 'mp7' ? 2.9 : 3.7;
    this.recoilVel += kick;
    this.flashTime = .052 + Math.random() * .018;
    this.flash.visible = true;
    this.flash.rotation.z = Math.random() * 6.28;
    this.flashLight.intensity = (id === 'm870' || id === 'm24' ? 16 : 9) + Math.random() * 5;
    this.root.position.z += .022 * (kick / 3.7);
    if (id === 'm24' || id === 'm870') this.actionT = .62;

    const shell = id === 'm870';
    const c = new THREE.Mesh(shell ? this.shellGeo : this.casingGeo, shell ? this.shellMat : this.casingMat);
    c.position.set(.052, .065, -.075);
    c.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    this.gun.add(c);
    this.casings.push({
      mesh: c, t: 0, delay: shell || id === 'm24' ? .28 : 0,
      v: new THREE.Vector3(.55 + Math.random() * .35, .55 + Math.random() * .3, .12 + Math.random() * .3),
      spin: new THREE.Vector3(Math.random() * 16 - 8, Math.random() * 16 - 8, Math.random() * 16 - 8)
    });
    if (shell || id === 'm24') c.visible = false;
  }

  startReload(dur = 1.85) { this.reloading = true; this.reloadT = 0; this.reloadDur = dur; }
  endReload() { this.reloading = false; this.reloadT = 0; }

  update(dt, t, s) {
    const step = Math.min(Math.max(dt || 0, 0), 0.05);
    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    this.adsTarget = s.ads ? 1 : 0;
    this.ads += (this.adsTarget - this.ads) * Math.min(1, step * 13);

    this.recoilVel -= this.recoil * 78 * step;
    this.recoilVel *= Math.exp(-11 * step);
    this.recoil = clamp(this.recoil + this.recoilVel * step, 0, 0.35);

    const mdx = clamp(s.mouseDX || 0, -45, 45);
    const mdy = clamp(s.mouseDY || 0, -45, 45);
    const swayScale = 1 - this.ads * 0.65;
    const targetSwayX = clamp(-mdx * .00022 * swayScale, -0.042, 0.042);
    const targetSwayY = clamp(-mdy * .00022 * swayScale, -0.032, 0.032);
    this.swayX += (targetSwayX - this.swayX) * Math.min(1, step * 10);
    this.swayY += (targetSwayY - this.swayY) * Math.min(1, step * 10);

    this.bob += step * Math.min(s.speed || 0, 8) * 8.5;
    const bobAmt = Math.min(1, (s.speed || 0) / 4.4) * (1 - this.ads * .78);
    const bx = Math.cos(this.bob) * .010 * bobAmt;
    const by = Math.abs(Math.sin(this.bob)) * .011 * bobAmt;
    const br = Math.sin(t * 1.55) * .0026 + Math.sin(t * .73) * .0018;

    if (this.reloading) this.reloadT += step;
    const rp = this.reloading ? Math.sin(Math.min(1, this.reloadT / this.reloadDur) * Math.PI) : 0;
    if (this.drawT > 0) this.drawT = Math.max(0, this.drawT - step);
    const dp = this.drawT / .34;
    if (this.inspectT > 0) {
      this.inspectT = (s.ads || this.reloading) ? 0 : Math.max(0, this.inspectT - step);
    }
    const iq = this.inspectT > 0 ? Math.sin(Math.min(1, (2.4 - this.inspectT) / 2.4) * Math.PI) : 0;
    const ip = this.inspectT > 0 ? Math.sin(Math.min(1, (2.4 - this.inspectT) / 2.4) * Math.PI * 2) : 0;

    // 泵动 / 拉栓动作
    if (this.actionT > 0) this.actionT = Math.max(0, this.actionT - step);
    const aq = this.actionT > 0 ? Math.sin(Math.min(1, (0.62 - this.actionT) / .42) * Math.PI) : 0;
    if (this.pump) this.pump.position.z = this.variant === 'm870' ? aq * .085 : 0;
    if (this.boltArm) {
      this.boltArm.rotation.z = this.variant === 'm24' ? aq * 1.1 : 0;
      this.boltArm.position.z = -.02 + (this.variant === 'm24' ? aq * .05 : 0);
    }

    const p = this.basePos.clone().lerp(this.adsPos, this.ads);
    p.x += this.swayX + bx - iq * .09;
    p.y += this.swayY + by + br - rp * .16 - dp * .22 + iq * .045;
    p.z += this.recoil * .055 - rp * .04 + iq * .04;
    p.x += rp * .075;

    this.root.position.lerp(p, Math.min(1, step * 22));
    this.rot.x = -this.recoil * .30 + this.swayY * 1.6 + rp * .55 + dp * .9 + aq * .06 + iq * .22;
    this.rot.y = -.14 + this.swayX * 1.9 - rp * .32 + iq * .82 + ip * .26;
    this.rot.z = .045 + this.swayX * .9 - Math.cos(this.bob) * .010 * bobAmt + rp * .42 + aq * .08 - iq * .55;
    this.root.rotation.set(this.rot.x, this.rot.y, this.rot.z);

    if (this.flashTime > 0) {
      this.flashTime -= step;
      this.flash.visible = true;
      this.flashLight.intensity *= Math.exp(-48 * step);
      const f = Math.max(.01, this.flashTime / .06);
      this.flash.children.forEach(c => { if (c.material.opacity !== undefined) c.material.opacity = f; });
      if (this.flashTime <= 0) { this.flash.visible = false; this.flashLight.intensity = 0; }
    }

    for (let i = this.casings.length - 1; i >= 0; i--) {
      const c = this.casings[i];
      if (c.delay > 0) { c.delay -= step; if (c.delay <= 0) c.mesh.visible = true; continue; }
      c.t += step; c.v.y -= 3.4 * step;
      c.mesh.position.addScaledVector(c.v, step);
      c.mesh.rotation.x += c.spin.x * step; c.mesh.rotation.y += c.spin.y * step; c.mesh.rotation.z += c.spin.z * step;
      if (c.t > 1.1) { this.gun.remove(c.mesh); this.casings.splice(i, 1); }
    }

    this.reticle.material.opacity = .35 + this.ads * .6;
  }
}
