import * as THREE from 'three';

/* ------------------------------------------------------------------
   World-space VFX: pooled tracers, GPU point particles, bullet decals,
   muzzle smoke and drone detonations.
------------------------------------------------------------------ */

const MAX_PARTICLES = 900;
const MAX_DECALS = 72;
const MAX_TRACERS = 28;

export class Effects {
  constructor(scene, assets) {
    this.scene = scene;
    this.assets = assets;

    /* ---- particle pool ---- */
    const pos = new Float32Array(MAX_PARTICLES * 3);
    const col = new Float32Array(MAX_PARTICLES * 3);
    const siz = new Float32Array(MAX_PARTICLES);
    const alp = new Float32Array(MAX_PARTICLES);
    this.vel = new Float32Array(MAX_PARTICLES * 3);
    this.life = new Float32Array(MAX_PARTICLES);
    this.maxLife = new Float32Array(MAX_PARTICLES);
    this.drag = new Float32Array(MAX_PARTICLES);
    this.grav = new Float32Array(MAX_PARTICLES);
    this.head = 0;

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(siz, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(alp, 1).setUsage(THREE.DynamicDrawUsage));
    this.pGeo = g; this.pPos = pos; this.pCol = col; this.pSize = siz; this.pAlpha = alp;

    const pMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      uniforms: { uScale: { value: 740 } },
      vertexShader: `
        attribute vec3 aColor; attribute float aSize; attribute float aAlpha;
        uniform float uScale; varying vec3 vC; varying float vA;
        void main(){
          vC = aColor; vA = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position,1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(aSize * uScale / max(0.3, -mv.z), 0.0, 96.0);
        }`,
      fragmentShader: `
        precision highp float; varying vec3 vC; varying float vA;
        void main(){
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.02, d) * vA;
          if (a < 0.004) discard;
          gl_FragColor = vec4(vC * a, a);
        }`
    });
    this.points = new THREE.Points(g, pMat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
    this.pMat = pMat;

    /* ---- tracer pool ---- */
    const tracerGeo = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true);
    tracerGeo.translate(0, .5, 0);
    this.tracers = [];
    for (let i = 0; i < MAX_TRACERS; i++) {
      const m = new THREE.Mesh(tracerGeo, new THREE.MeshBasicMaterial({
        color: 0xffd39a, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
        side: THREE.DoubleSide
      }));
      m.visible = false; m.frustumCulled = false; m.renderOrder = 4;
      scene.add(m);
      this.tracers.push({ mesh: m, t: 0 });
    }
    this.tracerHead = 0;

    /* ---- decal pool ---- */
    const decalMat = new THREE.MeshBasicMaterial({
      map: assets.decal, transparent: true, opacity: .92, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      color: 0xdedad2, fog: true
    });
    this.decals = [];
    const decalGeo = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < MAX_DECALS; i++) {
      const m = new THREE.Mesh(decalGeo, decalMat);
      m.visible = false; m.renderOrder = 2;
      scene.add(m); this.decals.push(m);
    }
    this.decalHead = 0;

    /* ---- detonation flashes ---- */
    this.flashes = [];
    this.flashGeo = new THREE.SphereGeometry(1, 12, 8);
    this.ringGeo = new THREE.RingGeometry(.82, 1, 32);
    // 常驻光源池：动态增删 PointLight 会改变光源数量，触发全场材质重编译（卡顿元凶）
    this.lightPool = [];
    for (let i = 0; i < 3; i++) {
      const l = new THREE.PointLight(0xff9a4a, 0, 10, 2);
      scene.add(l); this.lightPool.push(l);
    }
    this.lightHead = 0;

    this._v = new THREE.Vector3();
    this._q = new THREE.Quaternion();
  }

  setProjection(height, fovDeg) {
    this.pMat.uniforms.uScale.value = height / (2 * Math.tan(fovDeg * Math.PI / 360));
  }

  spawn(pos, vel, color, size, life, drag = 2.0, grav = -3.0) {
    const i = this.head; this.head = (this.head + 1) % MAX_PARTICLES;
    const i3 = i * 3;
    this.pPos[i3] = pos.x; this.pPos[i3 + 1] = pos.y; this.pPos[i3 + 2] = pos.z;
    this.vel[i3] = vel.x; this.vel[i3 + 1] = vel.y; this.vel[i3 + 2] = vel.z;
    this.pCol[i3] = color.r; this.pCol[i3 + 1] = color.g; this.pCol[i3 + 2] = color.b;
    this.pSize[i] = size; this.pAlpha[i] = 1;
    this.life[i] = life; this.maxLife[i] = life;
    this.drag[i] = drag; this.grav[i] = grav;
  }

  burst(p, n, color, count, speed, size = .035, life = .5, grav = -4.5) {
    for (let i = 0; i < count; i++) {
      const v = new THREE.Vector3(
        n.x + (Math.random() - .5) * 1.7,
        n.y + (Math.random() - .5) * 1.7 + .35,
        n.z + (Math.random() - .5) * 1.7
      ).normalize().multiplyScalar(speed * (.35 + Math.random() * .9));
      const c = color.clone().multiplyScalar(.7 + Math.random() * .8);
      this.spawn(p, v, c, size * (.5 + Math.random()), life * (.5 + Math.random()), 2.4, grav);
    }
  }

  tracer(from, to) {
    const e = this.tracers[this.tracerHead];
    this.tracerHead = (this.tracerHead + 1) % MAX_TRACERS;
    const dir = new THREE.Vector3().subVectors(to, from);
    const len = dir.length();
    if (len < .001) return;
    e.mesh.position.copy(from);
    e.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    e.mesh.scale.set(.0075, len, .0075);
    e.mesh.material.opacity = .9;
    e.mesh.visible = true; e.t = .075;
  }

  decal(point, normal, scale = .11) {
    const m = this.decals[this.decalHead];
    this.decalHead = (this.decalHead + 1) % MAX_DECALS;
    m.position.copy(point).addScaledVector(normal, .008);
    this._v.copy(point).add(normal);
    m.lookAt(this._v);
    m.rotation.z = Math.random() * 6.283;
    const s = scale * (.75 + Math.random() * .6);
    m.scale.set(s, s, s);
    m.visible = true;
  }

  impact(point, normal, kind = 'concrete') {
    const n = normal.clone().normalize();
    const metal = kind === 'metal' || kind === 'drone';
    if (metal) {
      this.burst(point, n, new THREE.Color(1.0, .62, .19), 14, 4.2, .024, .34, -8.0);
      this.burst(point, n, new THREE.Color(1.0, .92, .70), 5, 2.4, .035, .18, -3.0);
    } else {
      this.burst(point, n, new THREE.Color(.62, .59, .53), 13, 1.9, .045, .62, -2.2);
      this.burst(point, n, new THREE.Color(.30, .29, .27), 6, 1.1, .075, .9, -.6);
    }
    if (kind !== 'drone') this.decal(point, n, metal ? .085 : .13);
  }

  muzzleSmoke(p, dir) {
    for (let i = 0; i < 5; i++) {
      const v = dir.clone().multiplyScalar(1.0 + Math.random() * 1.4);
      v.x += (Math.random() - .5) * .6; v.y += (Math.random() - .5) * .6 + .25;
      this.spawn(p, v, new THREE.Color(.42, .40, .37), .075, .55, 3.2, .35);
    }
  }

  _light(color, p) {
    const l = this.lightPool[this.lightHead];
    this.lightHead = (this.lightHead + 1) % this.lightPool.length;
    l.color.setHex(color); l.position.copy(p); l.intensity = 0;
    return l;
  }

  explosion(p) {
    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xffcf87, transparent: true, opacity: 1,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    });
    const f = new THREE.Mesh(this.flashGeo, flashMat);
    f.position.copy(p); f.scale.setScalar(.28); sceneAdd(this.scene, f);
    const ring = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({
      color: 0xffa857, transparent: true, opacity: .85, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }));
    ring.position.copy(p); ring.scale.setScalar(.3); sceneAdd(this.scene, ring);
    const light = this._light(0xff9a4a, p);
    this.flashes.push({ f, ring, light, t: 0, peak: 24 });

    this.burst(p, new THREE.Vector3(0, 1, 0), new THREE.Color(1.0, .48, .13), 46, 7.5, .055, .8, -6);
    this.burst(p, new THREE.Vector3(0, 1, 0), new THREE.Color(1.0, .86, .55), 18, 4.0, .04, .35, -2);
    this.burst(p, new THREE.Vector3(0, 1, 0), new THREE.Color(.22, .21, .20), 22, 1.8, .12, 1.7, .5);
  }

  /** EMP 脉冲：地面冲击环 + 冷蓝电弧粒子 */
  emp(p) {
    const ring = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({
      color: 0x6fd2ff, transparent: true, opacity: .9, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }));
    ring.position.copy(p); ring.rotation.x = -Math.PI / 2; ring.scale.setScalar(.3);
    sceneAdd(this.scene, ring);
    const f = new THREE.Mesh(this.flashGeo, new THREE.MeshBasicMaterial({
      color: 0x9fe4ff, transparent: true, opacity: .8,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }));
    f.position.copy(p); f.scale.setScalar(.3); sceneAdd(this.scene, f);
    const light = this._light(0x5fc8ff, p);
    this.flashes.push({ f, ring, light, t: 0, peak: 18, emp: true });
    this.burst(p, new THREE.Vector3(0, 1, 0), new THREE.Color(.45, .85, 1), 60, 8, .045, .7, -1.5);
    this.burst(p, new THREE.Vector3(0, 1, 0), new THREE.Color(.85, .95, 1), 20, 3, .03, .4, 0);
  }

  update(dt, camera) {
    // particles
    const p = this.pPos, v = this.vel;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (this.life[i] <= 0) { if (this.pAlpha[i] !== 0) this.pAlpha[i] = 0; continue; }
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.pAlpha[i] = 0; continue; }
      const i3 = i * 3;
      const d = Math.exp(-this.drag[i] * dt);
      v[i3] *= d; v[i3 + 2] *= d;
      v[i3 + 1] = v[i3 + 1] * d + this.grav[i] * dt;
      p[i3] += v[i3] * dt; p[i3 + 1] += v[i3 + 1] * dt; p[i3 + 2] += v[i3 + 2] * dt;
      if (p[i3 + 1] < .015) { p[i3 + 1] = .015; v[i3 + 1] *= -.24; v[i3] *= .6; v[i3 + 2] *= .6; }
      const q = this.life[i] / this.maxLife[i];
      this.pAlpha[i] = q * q * .95;
    }
    this.pGeo.attributes.position.needsUpdate = true;
    this.pGeo.attributes.aAlpha.needsUpdate = true;
    this.pGeo.attributes.aColor.needsUpdate = true;
    this.pGeo.attributes.aSize.needsUpdate = true;

    // tracers
    for (const e of this.tracers) {
      if (e.t <= 0) continue;
      e.t -= dt;
      e.mesh.material.opacity = Math.max(0, e.t / .075) * .9;
      if (e.t <= 0) e.mesh.visible = false;
    }

    // detonations
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const x = this.flashes[i]; x.t += dt;
      const q = x.t / .55;
      x.f.scale.setScalar(.28 + q * 1.9);
      x.f.material.opacity = Math.max(0, 1 - q * 2.6);
      x.ring.scale.setScalar(.3 + q * (x.emp ? 6.8 : 3.6));
      if (!x.emp) x.ring.lookAt(camera.position);
      x.ring.material.opacity = Math.max(0, .85 - q * 1.1);
      x.light.intensity = (x.peak || 24) * Math.max(0, 1 - q * 2.4);
      if (x.t > .55) {
        x.light.intensity = 0;
        this.scene.remove(x.f, x.ring);
        x.f.material.dispose(); x.ring.material.dispose();
        this.flashes.splice(i, 1);
      }
    }
  }
}

function sceneAdd(scene, o) { scene.add(o); }
