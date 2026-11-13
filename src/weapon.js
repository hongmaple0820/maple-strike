import * as THREE from 'three';

/* ------------------------------------------------------------------
   First-person viewmodel. Rendered in a separate scene / camera so it
   never intersects world geometry and keeps its own FOV.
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

    // camera-relative lighting: strong key + cool rim so the viewmodel reads
    // as a solid object instead of a black silhouette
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

    /* ---- receivers ---- */
    box(.078, .095, .255, 0, .005, -.10, M.gunmetal);
    box(.080, .058, .245, 0, .070, -.105, M.gunmetal);
    box(.084, .012, .250, 0, .102, -.105, M.blackMetal);   // top rail base
    // rail teeth
    for (let i = 0; i < 13; i++)
      box(.082, .011, .009, 0, .112, -.222 + i * .019, M.blackMetal);
    // ejection port + charging handle
    box(.006, .034, .072, .042, .068, -.075, M.rubber);
    box(.014, .012, .040, .046, .068, -.045, M.steel);
    box(.014, .014, .055, -.046, .055, -.195, M.steel);
    // selector + mag release + trigger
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
    box(.068, .065, .175, 0, .012, .170, M.gunmetal);        // buffer tube
    box(.055, .130, .050, 0, -.005, .262, M.gunmetal, gun, [.10, 0, 0]); // stock
    box(.060, .145, .020, 0, -.005, .290, M.rubber, gun, [.10, 0, 0]);   // buttpad
    for (let i = 0; i < 6; i++)
      box(.070, .010, .030, 0, .048, .125 + i * .027, M.blackMetal);      // stock comb
    box(.048, .155, .072, 0, -.110, -.080, M.gunmetal, gun, [.16, 0, 0]); // mag
    box(.050, .018, .076, 0, -.190, -.066, M.blackMetal, gun, [.16, 0, 0]);
    for (let i = 0; i < 4; i++)
      box(.050, .004, .074, 0, -.060 - i * .030, -.085 + i * .004, M.blackMetal, gun, [.16, 0, 0]);

    /* ---- handguard + barrel ---- */
    box(.066, .060, .225, 0, .055, -.335, M.blackMetal);
    for (const sx of [-1, 1]) {
      box(.006, .040, .225, sx * .036, .053, -.335, M.gunmetal);
      for (let i = 0; i < 9; i++)
        box(.008, .010, .010, sx * .040, .053, -.435 + i * .025, M.gunmetal);
    }
    for (let i = 0; i < 10; i++)
      box(.068, .009, .009, 0, .089, -.435 + i * .022, M.gunmetal);
    tube(.012, .300, 0, .060, -.505, M.steel);
    tube(.021, .075, 0, .060, -.630, M.gunmetal);          // gas block
    tube(.018, .070, 0, .060, -.690, M.blackMetal);        // flash hider
    for (let i = 0; i < 4; i++)
      box(.004, .030, .040, 0, .060, -.690, M.gunmetal, gun, [i * Math.PI / 4, 0, 0]);
    tube(.008, .180, -.026, .080, -.400, M.blackMetal);    // gas tube

    /* ---- optic (holographic) ---- */
    box(.052, .012, .052, 0, .130, -.120, M.blackMetal);
    box(.046, .052, .030, 0, .162, -.120, M.gunmetal);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(.019, 20), M.glass);
    lens.position.set(0, .162, -.137); gun.add(lens);
    const reticle = new THREE.Mesh(new THREE.RingGeometry(.002, .0035, 16),
      new THREE.MeshBasicMaterial({ color: 0xff5533, side: THREE.DoubleSide, transparent: true, opacity: .9 }));
    reticle.position.set(0, .162, -.1365); gun.add(reticle);
    this.reticle = reticle;
    tube(.021, .034, 0, .162, -.104, M.blackMetal, gun, 16);
    // front iron sight
    box(.010, .045, .014, 0, .108, -.432, M.steel);

    /* ---- gloved support hand + forearm ---- */
    const skin = new THREE.MeshStandardMaterial({ color: 0x1b2022, roughness: .92, metalness: .02 });
    const fabric = new THREE.MeshStandardMaterial({ color: 0x24292a, roughness: .96, metalness: 0 });
    const hand = new THREE.Group(); hand.position.set(-.015, -.012, -.325); gun.add(hand);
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
    this.casingMat = M.brass;

    /* ---- viewmodel materials: damp IBL so the gun reads as dark machined
       metal shaped by the key/rim lights instead of a bright grey slab ---- */
    const clones = new Map();
    this.gun.traverse(o => {
      if (!o.isMesh || !o.material) return;
      let m = clones.get(o.material);
      if (!m) {
        m = o.material.clone();
        if (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial) {
          m.envMapIntensity = .28;
          if (m.color) m.color.multiplyScalar(.52);
        }
        clones.set(o.material, m);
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
    this.reloadT = 0; this.reloading = false;
    this.root.position.copy(this.basePos);
  }

  fire() {
    this.recoilVel += 3.7;
    this.flashTime = .052 + Math.random() * .018;
    this.flash.visible = true;
    this.flash.rotation.z = Math.random() * 6.28;
    this.flash.scale.setScalar(.8 + Math.random() * .55);
    this.flashLight.intensity = 9 + Math.random() * 5;
    this.root.position.z += .022;

    // spawn a casing
    const c = new THREE.Mesh(this.casingGeo, this.casingMat);
    c.position.set(.052, .065, -.075);
    c.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    this.gun.add(c);
    this.casings.push({
      mesh: c, t: 0,
      v: new THREE.Vector3(.55 + Math.random() * .35, .55 + Math.random() * .3, .12 + Math.random() * .3),
      spin: new THREE.Vector3(Math.random() * 16 - 8, Math.random() * 16 - 8, Math.random() * 16 - 8)
    });
  }

  startReload() { this.reloading = true; this.reloadT = 0; }
  endReload() { this.reloading = false; this.reloadT = 0; }

  update(dt, t, s) {
    const k = Math.min(1, dt * 60);
    this.adsTarget = s.ads ? 1 : 0;
    this.ads += (this.adsTarget - this.ads) * Math.min(1, dt * 13);

    // recoil spring
    this.recoilVel -= this.recoil * 78 * dt;
    this.recoilVel *= Math.exp(-11 * dt);
    this.recoil += this.recoilVel * dt;
    this.recoil = Math.max(0, this.recoil);

    // mouse sway (opposing lag)
    this.swayX += ((-s.mouseDX * .00022) - this.swayX) * Math.min(1, dt * 9);
    this.swayY += ((-s.mouseDY * .00022) - this.swayY) * Math.min(1, dt * 9);

    // walk bob
    this.bob += dt * s.speed * 8.5;
    const bobAmt = Math.min(1, s.speed / 4.4) * (1 - this.ads * .78);
    const bx = Math.cos(this.bob) * .010 * bobAmt;
    const by = Math.abs(Math.sin(this.bob)) * .011 * bobAmt;

    // breathing
    const br = Math.sin(t * 1.55) * .0026 + Math.sin(t * .73) * .0018;

    // reload pose
    if (this.reloading) this.reloadT += dt;
    const rp = this.reloading ? Math.sin(Math.min(1, this.reloadT / 1.85) * Math.PI) : 0;

    const p = this.basePos.clone().lerp(this.adsPos, this.ads);
    p.x += this.swayX + bx;
    p.y += this.swayY + by + br - rp * .16;
    p.z += this.recoil * .055 - rp * .04;
    p.x += rp * .075;

    this.root.position.lerp(p, Math.min(1, dt * 22));
    this.rot.x = -this.recoil * .30 + this.swayY * 1.6 + rp * .55;
    this.rot.y = -.14 + this.swayX * 1.9 - rp * .32;
    this.rot.z = .045 + this.swayX * .9 - Math.cos(this.bob) * .010 * bobAmt + rp * .42;
    this.root.rotation.set(this.rot.x, this.rot.y, this.rot.z);

    // muzzle flash
    if (this.flashTime > 0) {
      this.flashTime -= dt;
      this.flash.visible = true;
      this.flashLight.intensity *= Math.exp(-48 * dt);
      const f = Math.max(.01, this.flashTime / .06);
      this.flash.children.forEach(c => { if (c.material.opacity !== undefined) c.material.opacity = f; });
      if (this.flashTime <= 0) { this.flash.visible = false; this.flashLight.intensity = 0; }
    }

    // casings
    for (let i = this.casings.length - 1; i >= 0; i--) {
      const c = this.casings[i];
      c.t += dt; c.v.y -= 3.4 * dt;
      c.mesh.position.addScaledVector(c.v, dt);
      c.mesh.rotation.x += c.spin.x * dt; c.mesh.rotation.y += c.spin.y * dt; c.mesh.rotation.z += c.spin.z * dt;
      if (c.t > 1.1) { this.gun.remove(c.mesh); this.casings.splice(i, 1); }
    }

    this.reticle.material.opacity = .35 + this.ads * .6;
  }
}
