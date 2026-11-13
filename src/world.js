import * as THREE from 'three';
import { buildMaterials, hash, clamp } from './textures.js';

/* ------------------------------------------------------------------
   SECTION 07 — sunken concrete service yard, 26 x 26 m.
   Everything is authored from primitives + procedural PBR, no assets.
------------------------------------------------------------------ */

const YARD = 13;          // half extent
const WALL_H = 7.2;

function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

function bevelBox(w, h, d, b = .045) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2 + b, -h / 2); s.lineTo(w / 2 - b, -h / 2);
  s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + b);
  s.lineTo(w / 2, h / 2 - b);
  s.quadraticCurveTo(w / 2, h / 2, w / 2 - b, h / 2);
  s.lineTo(-w / 2 + b, h / 2);
  s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - b);
  s.lineTo(-w / 2, -h / 2 + b);
  s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + b, -h / 2);
  const g = new THREE.ExtrudeGeometry(s, {
    depth: d - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b,
    bevelSegments: 2, curveSegments: 3, steps: 1
  });
  g.translate(0, 0, -(d - 2 * b) / 2);
  g.computeVertexNormals();
  return g;
}

function stencil(text, sub = '') {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const x = c.getContext('2d');
  x.clearRect(0, 0, 256, 256);
  x.fillStyle = 'rgba(206,202,186,.62)';
  x.font = 'bold 42px Consolas, monospace'; x.textAlign = 'center';
  x.fillText(text, 128, 112);
  x.font = '22px Consolas, monospace'; x.fillText(sub, 128, 152);
  x.strokeStyle = 'rgba(206,202,186,.45)'; x.lineWidth = 3; x.strokeRect(20, 20, 216, 216);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function dripDecal() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d');
  for (let i = 0; i < 42; i++) {
    const px = hash(i, 3, 77) * S, w = 1 + hash(i, 4, 77) * 7;
    const len = 30 + hash(i, 5, 77) * 210;
    const g = x.createLinearGradient(0, 0, 0, len);
    g.addColorStop(0, 'rgba(18,20,18,.42)'); g.addColorStop(1, 'rgba(18,20,18,0)');
    x.fillStyle = g; x.fillRect(px, 0, w, len);
  }
  return new THREE.CanvasTexture(c);
}

/* ------------------------------------------------------------------ */

export function buildWorld(renderer, scene, quality = 'high') {
  const { M } = buildMaterials(renderer);
  const rand = rng(20261110);
  const hitMeshes = [], colliders = [], animated = [], flickers = [];
  const _dbSize = new THREE.Vector2();

  /* ---------------- environment / IBL ---------------- */
  const sunDir = new THREE.Vector3(.62, .46, -.64).normalize();
  const sunPos = sunDir.clone().multiplyScalar(150);

  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uSun: { value: sunDir.clone() } },
    vertexShader: `varying vec3 vD; void main(){ vD=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `
      precision highp float; varying vec3 vD; uniform vec3 uSun;
      void main(){
        vec3 d = normalize(vD);
        float h = d.y;
        vec3 zen = vec3(0.040,0.092,0.195) * 0.82;
        vec3 hor = vec3(0.255,0.315,0.410) * 0.74;
        vec3 c = mix(hor, zen, smoothstep(-0.10, 0.68, h));
        c = mix(c * 0.52, c, smoothstep(-0.30, 0.02, h));
        float s = max(dot(d, normalize(uSun)), 0.0);
        c += vec3(1.0,0.62,0.32) * pow(s, 9.0) * 0.42;   // warm atmospheric halo
        c += vec3(1.0,0.78,0.55) * pow(s, 48.0) * 1.10;
        c += vec3(1.0,0.88,0.72) * pow(s, 2200.0) * 15.0; // sun disc
        gl_FragColor = vec4(c, 1.0);
      }`
  });

  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(70, 32, 20), skyMat));
  const bounce = new THREE.Mesh(new THREE.PlaneGeometry(300, 300),
    new THREE.MeshBasicMaterial({ color: 0x2a2925, side: THREE.DoubleSide }));
  bounce.rotation.x = -Math.PI / 2; bounce.position.y = -14; envScene.add(bounce);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(envScene, 0.035, 0.1, 180);
  pmrem.dispose();
  scene.environment = envRT.texture;

  const sky = new THREE.Mesh(new THREE.SphereGeometry(320, 32, 20), skyMat);
  sky.frustumCulled = false; sky.renderOrder = -1000;
  sky.castShadow = false; sky.receiveShadow = false;
  scene.add(sky);

  scene.fog = new THREE.FogExp2(0x515d69, 0.0042);

  const sun = new THREE.DirectionalLight(0xffe2be, 2.55);
  sun.position.copy(sunDir.clone().multiplyScalar(42));
  sun.target.position.set(0, 0, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(quality === 'ultra' ? 4096 : quality === 'low' ? 1024 : 2048,
                         quality === 'ultra' ? 4096 : quality === 'low' ? 1024 : 2048);
  const sc = sun.shadow.camera;
  sc.left = -22; sc.right = 22; sc.top = 22; sc.bottom = -22; sc.near = 1; sc.far = 110;
  sun.shadow.bias = -0.00018; sun.shadow.normalBias = 0.022;
  sun.shadow.radius = 2.2;
  scene.add(sun, sun.target);

  scene.add(new THREE.HemisphereLight(0xa8c0da, 0x585c62, 1.02));
  const fill = new THREE.DirectionalLight(0x9dbcda, 0.72);
  fill.position.set(-18, 12, 16); scene.add(fill);

  /* ---------------- helpers ---------------- */
  function put(geo, mat, x, y, z, o = {}) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (o.r) m.rotation.set(o.r[0], o.r[1], o.r[2]);
    if (o.s) m.scale.set(o.s[0], o.s[1], o.s[2]);
    m.castShadow = o.cast !== false;
    m.receiveShadow = o.recv !== false;
    scene.add(m);
    if (o.hit !== false) hitMeshes.push(m);
    if (o.collide) {
      m.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(m);
      colliders.push({ min: bb.min.clone(), max: bb.max.clone() });
    }
    return m;
  }
  const cyl = (r1, r2, h, seg = 12) => new THREE.CylinderGeometry(r1, r2, h, seg, 1);
  function pipe(a, b, r, mat, seg = 10) {
    const dir = new THREE.Vector3().subVectors(b, a);
    const g = new THREE.CylinderGeometry(r, r, dir.length(), seg, 1);
    const m = put(g, mat, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    return m;
  }
  function cable(a, b, sag, r, mat) {
    const mid = a.clone().add(b).multiplyScalar(.5); mid.y -= sag;
    const curve = new THREE.CatmullRomCurve3([a, a.clone().lerp(mid, .35).setY(a.y - sag * .55), mid,
      b.clone().lerp(mid, .35).setY(b.y - sag * .55), b]);
    return put(new THREE.TubeGeometry(curve, 20, r, 5, false), mat, 0, 0, 0, { cast: false });
  }

  /* ---------------- ground ---------------- */
  const ground = put(new THREE.PlaneGeometry(YARD * 2, YARD * 2), M.tiled('ground', 7, 7),
    0, 0, 0, { r: [-Math.PI / 2, 0, 0], cast: false, hit: true });
  ground.name = 'ground';

  // expansion joints + faded painted lines
  const jointMat = new THREE.MeshStandardMaterial({ color: 0x0e1011, roughness: .96 });
  for (let i = -2; i <= 2; i++) {
    put(new THREE.BoxGeometry(26, .012, .035), jointMat, 0, .009, i * 5.2, { cast: false, hit: false });
    put(new THREE.BoxGeometry(.035, .012, 26), jointMat, i * 5.2, .009, 0, { cast: false, hit: false });
  }
  const paintLine = new THREE.MeshStandardMaterial({ color: 0x9a8547, roughness: .94 });
  for (const z of [-8.6, 8.6]) {
    for (let x = -11; x < 11; x += 1.9)
      put(new THREE.BoxGeometry(1.15, .008, .13), paintLine, x, .012, z, { cast: false, hit: false });
  }

  // wet puddles — polished, reflect the HDR sky
  const puddleMat = M.puddle;
  for (let i = 0; i < 11; i++) {
    const r = .65 + rand() * 1.9;
    const g = new THREE.CircleGeometry(r, 20);
    const pos = g.attributes.position;
    for (let v = 0; v < pos.count; v++) {
      if (v === 0) continue;
      const k = 1 + (rand() - .5) * .38;
      pos.setXY(v, pos.getX(v) * k, pos.getY(v) * k);
    }
    g.computeVertexNormals();
    const px = (rand() - .5) * 21, pz = (rand() - .5) * 21;
    put(g, puddleMat, px, .017 + i * .0006, pz, { r: [-Math.PI / 2, 0, rand() * 6.28], cast: false, hit: false, recv: false });
  }

  // floor drains
  for (const [dx, dz] of [[-6, -6], [6, 6], [-6, 6], [6, -6]]) {
    put(new THREE.BoxGeometry(.85, .03, .85), M.blackMetal, dx, .012, dz, { cast: false, hit: false });
    for (let k = -3; k <= 3; k++)
      put(new THREE.BoxGeometry(.82, .035, .035), M.steel, dx, .032, dz + k * .11, { cast: false, hit: false });
  }

  // scattered rubble (instanced — one draw call)
  const debrisGeo = new THREE.IcosahedronGeometry(1, 0);
  const debris = new THREE.InstancedMesh(debrisGeo, M.concreteDark, 220);
  debris.castShadow = false; debris.receiveShadow = true;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 220; i++) {
    const s = .025 + Math.pow(rand(), 2.4) * .16;
    dummy.position.set((rand() - .5) * 24, s * .45, (rand() - .5) * 24);
    dummy.rotation.set(rand() * 6, rand() * 6, rand() * 6);
    dummy.scale.set(s, s * (.4 + rand() * .5), s * (.7 + rand() * .6));
    dummy.updateMatrix(); debris.setMatrixAt(i, dummy.matrix);
  }
  debris.instanceMatrix.needsUpdate = true;
  scene.add(debris);

  /* ---------------- perimeter walls ---------------- */
  const wallMat = M.tiled('concrete', 5, 1.6);
  const pilMat = M.tiled('concreteDark', 1, 2);
  const capMat = M.tiled('concreteWarm', 6, .5);
  for (let side = 0; side < 4; side++) {
    const rot = side * Math.PI / 2;
    const cx = side === 0 ? 0 : side === 1 ? -YARD : side === 2 ? 0 : YARD;
    const cz = side === 0 ? -YARD : side === 1 ? 0 : side === 2 ? YARD : 0;
    const isX = side === 0 || side === 2;
    const w = isX ? 26.6 : .7, d = isX ? .7 : 26.6;
    put(new THREE.BoxGeometry(w, WALL_H, d), wallMat, cx, WALL_H / 2, cz, { rotate: rot, collide: true });
    // pilasters
    for (let k = -2; k <= 2; k++) {
      const off = k * 5.0;
      const px = isX ? off : cx, pz = isX ? cz : off;
      put(bevelBox(isX ? .62 : .95, WALL_H - .1, isX ? .95 : .62, .06), pilMat,
        px, (WALL_H - .1) / 2, pz, { collide: true });
      // hazard band at base
      put(new THREE.BoxGeometry(isX ? .70 : 1.02, .42, isX ? 1.02 : .70), M.tiled('hazard', 1, 1),
        px, .22, pz, { cast: false, hit: false });
    }
    // coping
    put(new THREE.BoxGeometry(isX ? 27 : 1.0, .34, isX ? 1.0 : 27), capMat,
      cx, WALL_H + .17, cz, { hit: false });
  }

  // recessed wall panels, vents & signage
  const panelMat = M.tiled('paint', 2, 1);
  for (let side = 0; side < 4; side++) {
    for (let k = 0; k < 3; k++) {
      const off = -8 + k * 8;
      const x = side === 0 ? off : side === 1 ? -YARD + .38 : side === 2 ? off : YARD - .38;
      const z = side === 0 ? -YARD + .38 : side === 1 ? off : side === 2 ? YARD - .38 : off;
      const rotY = side === 0 ? 0 : side === 1 ? Math.PI / 2 : side === 2 ? Math.PI : -Math.PI / 2;
      const rot = [0, rotY, 0];
      put(new THREE.BoxGeometry(2.5, 1.9, .09), panelMat, x, 3.3, z, { r: rot, cast: false });
      // vent louvres
      for (let q = 0; q < 7; q++)
        put(new THREE.BoxGeometry(2.15, .055, .13), M.blackMetal,
          x + Math.sin(rotY) * .055, 2.62 + q * .2, z + Math.cos(rotY) * .055,
          { r: rot, cast: false, hit: false });
    }
  }
  // signs
  put(new THREE.PlaneGeometry(3.2, 1.6), M.signA, -9.4, 3.6, -YARD + .40, { cast: false, hit: false });
  put(new THREE.PlaneGeometry(2.2, 1.1), M.signB, YARD - .40, 2.4, 5.2,
    { r: [0, -Math.PI / 2, 0], cast: false, hit: false });

  // wall grime streaks
  const drip = dripDecal();
  const dripMat = new THREE.MeshBasicMaterial({ map: drip, transparent: true, opacity: .55, depthWrite: false, fog: true });
  for (let i = 0; i < 14; i++) {
    const side = i % 4, off = (rand() - .5) * 22;
    const x = side === 0 ? off : side === 1 ? -YARD + .37 : side === 2 ? off : YARD - .37;
    const z = side === 0 ? -YARD + .37 : side === 1 ? off : side === 2 ? YARD - .37 : off;
    const ry = side === 0 ? 0 : side === 1 ? Math.PI / 2 : side === 2 ? Math.PI : -Math.PI / 2;
    const m = put(new THREE.PlaneGeometry(1.4 + rand() * 2.4, 3.2 + rand() * 2.2), dripMat,
      x, 3.0 + rand(), z, { r: [0, ry, 0], cast: false, hit: false, recv: false });
    m.renderOrder = 1;
  }

  /* ---------------- industrial pipework ---------------- */
  const rustM = M.tiled('rust', 2, 1);
  const paintM = M.tiled('paint', 2, 1);
  for (const [z, y, r] of [[-YARD + .72, 5.55, .17], [-YARD + .95, 5.15, .11], [-YARD + .72, 1.35, .24]]) {
    pipe(new THREE.Vector3(-12.6, y, z), new THREE.Vector3(12.6, y, z), r, rustM, 12);
    for (let k = -2; k <= 2; k++) {
      const f = put(cyl(r * 1.32, r * 1.32, .09, 14), M.blackMetal, k * 5, y, z,
        { r: [Math.PI / 2, 0, 0], cast: false, hit: false });
      f.rotation.set(Math.PI / 2, 0, 0);
    }
  }
  // right wall vertical risers + elbows
  for (let k = 0; k < 4; k++) {
    const z = -8 + k * 5.2;
    pipe(new THREE.Vector3(YARD - .8, .35, z), new THREE.Vector3(YARD - .8, 6.2, z), .13, paintM, 10);
    const el = put(new THREE.TorusGeometry(.42, .13, 8, 12, Math.PI / 2), paintM,
      YARD - 1.22, 6.2, z, { r: [0, 0, -Math.PI / 2], cast: false, hit: false });
    pipe(new THREE.Vector3(YARD - 1.22, 6.62, z), new THREE.Vector3(YARD - 4.2, 6.62, z), .13, paintM, 10);
  }
  // valve handwheels
  for (const [x, y, z] of [[-4.5, 1.35, -YARD + .72], [5.5, 1.35, -YARD + .72]]) {
    const hub = put(cyl(.12, .12, .26, 10), M.brass, x, y + .30, z, { r: [Math.PI / 2, 0, 0], cast: false, hit: false });
    const wheel = put(new THREE.TorusGeometry(.34, .045, 8, 18), M.paintRed, x, y + .30, z + .18,
      { r: [0, 0, 0], cast: false, hit: false });
    for (let s = 0; s < 4; s++)
      put(new THREE.BoxGeometry(.65, .035, .035), M.paintRed, x, y + .30, z + .18,
        { r: [0, 0, s * Math.PI / 4], cast: false, hit: false });
  }

  // overhead cable trays and sagging cables
  for (const z of [-9.8, 9.8]) {
    put(new THREE.BoxGeometry(24, .12, .72), M.blackMetal, 0, 6.35, z, { hit: false });
    for (const sx of [-1, 1])
      put(new THREE.BoxGeometry(24, .20, .06), M.blackMetal, 0, 6.45, z + sx * .34, { hit: false });
    for (let c = 0; c < 4; c++)
      put(new THREE.CylinderGeometry(.032, .032, 24, 6), M.rubber, 0, 6.48, z - .24 + c * .16,
        { r: [0, 0, Math.PI / 2], cast: false, hit: false });
  }
  for (let k = 0; k < 7; k++) {
    const x = -10 + k * 3.3;
    cable(new THREE.Vector3(x, 6.3, -9.8), new THREE.Vector3(x + .4, 5.5, 9.8), .85, .018, M.rubber);
  }

  /* ---------------- catwalk + stairs (west side) ---------------- */
  const walkX = -YARD + 2.1, WALK_Y = 3.55;
  put(new THREE.BoxGeometry(2.1, .18, 21), M.tiled('rust', 4, 1), walkX, WALK_Y, 0, { collide: true });
  for (const sx of [-1, 1])
    put(new THREE.BoxGeometry(.07, .07, 21), M.blackMetal, walkX + sx * 1.0, WALK_Y + .12, 0, { hit: false });
  for (let z = -10; z <= 10; z += 1.6) {
    put(new THREE.BoxGeometry(.06, 1.05, .06), M.blackMetal, walkX - 1.0, WALK_Y + .65, z, { cast: false, hit: false });
    for (const yy of [.55, 1.05])
      put(new THREE.BoxGeometry(.05, .05, 1.6), M.blackMetal, walkX - 1.0, WALK_Y + yy, z + .8,
        { cast: false, hit: false });
    put(new THREE.BoxGeometry(2.2, .10, .12), M.steel, walkX, WALK_Y - .10, z, { hit: false });
  }
  // stairs at south end
  for (let i = 0; i < 9; i++) {
    const sy = (i + 1) * (WALK_Y / 9);
    put(new THREE.BoxGeometry(1.5, .10, .48), M.tiled('rust', 1, 1), walkX + 1.6, sy, -9.4 + i * .48,
      { hit: false });
  }
  // support columns
  for (const z of [-9, 0, 9]) {
    put(new THREE.BoxGeometry(.26, WALK_Y, .26), M.blackMetal, walkX + .9, WALK_Y / 2, z, { collide: true });
  }

  /* ---------------- hanging work lamps ---------------- */
  const lampShade = M.tiled('paint', 1, 1);
  for (const [x, z] of [[-7.5, -6], [-7.5, 5], [7.5, -6], [7.5, 5], [0, 0]]) {
    put(new THREE.CylinderGeometry(.015, .015, 1.1, 6), M.blackMetal, x, 6.85, z, { cast: false, hit: false });
    put(new THREE.ConeGeometry(.48, .34, 16, 1, true), lampShade, x, 6.18, z, { cast: false, hit: false });
    const bulb = put(new THREE.CircleGeometry(.36, 20), M.emissiveWarm, x, 6.02, z,
      { r: [Math.PI / 2, 0, 0], cast: false, hit: false, recv: false });
    const pl = new THREE.PointLight(0xffbb77, 7.0, 11, 2);
    pl.position.set(x, 5.9, z); scene.add(pl);
    animated.push({ bulb, pl, base: 7.0, seed: rand() * 20, flicker: rand() < .4 });
  }

  /* ---------------- electrical boxes / details ---------------- */
  for (const [x, z, ry] of [[-YARD + .55, -3, Math.PI / 2], [-YARD + .55, 7, Math.PI / 2],
                            [YARD - .55, -8, -Math.PI / 2], [YARD - .55, 3, -Math.PI / 2]]) {
    put(bevelBox(1.0, 1.35, .34, .035), M.tiled('paint', 1, 1), x, 1.9, z, { r: [0, ry, 0], collide: true });
    put(new THREE.BoxGeometry(.055, .055, .02), M.emissiveRed,
      x + Math.cos(ry) * .19, 2.35, z - Math.sin(ry) * .19, { cast: false, hit: false, recv: false });
    pipe(new THREE.Vector3(x, 1.2, z), new THREE.Vector3(x, .12, z), .045, M.blackMetal, 6);
  }
  // conduit runs
  for (let k = 0; k < 5; k++) {
    const z = -10 + k * 5;
    pipe(new THREE.Vector3(YARD - .42, .3, z), new THREE.Vector3(YARD - .42, 4.6, z), .035, M.rubber, 6);
  }

  /* ---------------- cover: concrete jersey barriers ---------------- */
  const barrierGeo = bevelBox(2.5, 1.05, .72, .07);
  for (const [x, z, ry] of [[-2.5, -4.5, 0], [3.4, -3.4, .22], [-5.5, 3.2, -0.5],
                            [5.0, 4.4, 1.2], [-6.8, 7.6, .35], [-8.5, -1.0, 1.57]]) {
    put(barrierGeo, M.tiled('concreteWarm', 1.5, 1), x, .53, z, { r: [0, ry, 0], collide: true });
    for (const s of [-1, 1])
      put(new THREE.BoxGeometry(.36, .20, .74), M.tiled('hazard', 1, 1),
        x + s * .95, .93, z, { r: [0, ry, 0], cast: false, hit: false });
  }

  /* ---------------- crates ---------------- */
  const woodM = M.tiled('wood', 1, 1);
  const labelMats = [stencil('MUNITIONS', 'LOT 07-A'), stencil('FRAGILE', 'DO NOT DROP'),
                     stencil('SECTOR 07', 'SUPPLY'), stencil('CAUTION', 'CLASS III')]
    .map(t => new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: .9, depthWrite: false }));
  function crate(x, y, z, s, ry) {
    const g = new THREE.BoxGeometry(s, s, s);
    put(g, woodM, x, y + s / 2, z, { r: [0, ry, 0], collide: true });
    // plank ribs + metal corner straps
    for (const sx of [-1, 1]) for (const sz of [-1, 1])
      put(new THREE.BoxGeometry(.055, s * 1.005, .055), M.blackMetal,
        x + sx * s * .48 * Math.cos(ry) - sz * s * .48 * Math.sin(ry), y + s / 2,
        z + sx * s * .48 * Math.sin(ry) + sz * s * .48 * Math.cos(ry),
        { r: [0, ry, 0], cast: false, hit: false });
    for (const sy of [-1, 1])
      put(new THREE.BoxGeometry(s * 1.01, .05, s * 1.01), M.rust, x, y + s / 2 + sy * s * .44, z,
        { r: [0, ry, 0], cast: false, hit: false });
    const lab = labelMats[Math.floor(rand() * labelMats.length)];
    put(new THREE.PlaneGeometry(s * .72, s * .72), lab,
      x + Math.sin(ry) * (s / 2 + .006), y + s / 2, z + Math.cos(ry) * (s / 2 + .006),
      { r: [0, ry, 0], cast: false, hit: false, recv: false });
  }
  for (const [x, z, s, ry] of [[-9, -8, 1.15, .12], [-7.7, -8.2, 1.05, -.2], [-8.4, -8, .85, .3],
                               [8.4, -8.5, 1.2, -.15], [9.7, -8.3, .95, .25], [8.9, -8.4, .78, -.1],
                               [-10, 8.5, 1.1, .4], [10.3, 7.4, 1.25, -.3], [2.0, -9.5, 1.0, .6]]) crate(x, 0, z, s, ry);
  crate(-9, 1.15, -8, .8, .08); crate(8.4, 1.2, -8.5, .82, -.05); crate(10.3, 1.25, 7.4, .7, .2);

  /* ---------------- barrels ---------------- */
  function barrel(x, z, ry = 0, tipped = false) {
    const body = put(cyl(.42, .42, 1.12, 18), M.tiled('paintRed', 1, 1), x, .56, z,
      { r: [tipped ? Math.PI / 2 : 0, ry, 0], collide: true });
    for (const yy of [.22, .56, .90])
      put(new THREE.TorusGeometry(.425, .028, 6, 18), M.steel,
        x, tipped ? .56 : yy, z, { r: [Math.PI / 2, 0, 0], cast: false, hit: false });
    put(cyl(.40, .40, .025, 18), M.blackMetal, x, tipped ? .56 : 1.13, z,
      { r: [tipped ? Math.PI / 2 : 0, 0, 0], cast: false, hit: false });
  }
  for (const [x, z] of [[-3.2, 8.2], [-2.3, 8.6], [6.3, -7.5], [7.2, -7.9], [10.6, -2.2],
                        [-11, 2.0], [3.9, 1.3]]) barrel(x, z, rand() * 6.28, rand() < .18);

  /* ---------------- bollards + misc ---------------- */
  for (const [x, z] of [[-11.5, -11.5], [11.5, -11.5], [-11.5, 11.5], [11.5, 11.5]]) {
    put(cyl(.13, .15, 1.0, 10), M.tiled('hazard', 1, 1), x, .5, z, { collide: true });
    put(cyl(.16, .16, .07, 10), M.blackMetal, x, 1.02, z, { cast: false, hit: false });
  }
  // pallet stacks
  for (const [x, z] of [[-4.5, -9.5], [5.6, 8.8]]) {
    put(new THREE.BoxGeometry(1.5, .14, 1.2), M.tiled('wood', 1, 1), x, .07, z, { hit: false });
    for (let k = -1; k <= 1; k++)
      put(new THREE.BoxGeometry(.16, .14, 1.2), M.rust, x + k * .6, .07, z, { hit: false });
  }
  // loose pipes on ground
  for (let i = 0; i < 5; i++) {
    const x = (rand() - .5) * 16, z = (rand() - .5) * 16;
    pipe(new THREE.Vector3(x - 1.1, .12, z), new THREE.Vector3(x + 1.1, .12, z + .3), .075, rustM, 8);
  }

  /* ---------------- dust motes in the light ---------------- */
  const DUST = 420;
  const dp = new Float32Array(DUST * 3), ds = new Float32Array(DUST);
  for (let i = 0; i < DUST; i++) {
    dp[i * 3] = (rand() - .5) * 26;
    dp[i * 3 + 1] = rand() * 8;
    dp[i * 3 + 2] = (rand() - .5) * 26;
    ds[i] = rand();
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dp, 3));
  dustGeo.setAttribute('aSeed', new THREE.BufferAttribute(ds, 1));
  const dustMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { uTime: { value: 0 }, uScale: { value: 740 } },
    vertexShader: `
      attribute float aSeed; uniform float uTime; uniform float uScale; varying float vA;
      void main(){
        vec3 p = position;
        p.x += sin(uTime*0.21 + aSeed*31.0)*0.55;
        p.z += cos(uTime*0.17 + aSeed*17.0)*0.55;
        p.y = mod(position.y + uTime*(0.055 + aSeed*0.10) + aSeed*8.0, 8.0);
        vec4 mv = modelViewMatrix * vec4(p,1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp((0.006 + aSeed*0.012) * uScale / max(0.6, -mv.z), 0.0, 7.0);
        vA = 0.05 + aSeed*0.11;
      }`,
    fragmentShader: `
      precision highp float; varying float vA;
      void main(){
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d) * vA;
        if (a < 0.002) discard;
        gl_FragColor = vec4(vec3(0.92,0.93,0.95) * a, a * 0.55);
      }`
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.frustumCulled = false; dust.castShadow = false;
  scene.add(dust);

  // subtle steam from a vent
  const steam = [];
  const steamMat = new THREE.MeshBasicMaterial({
    map: buildMaterials(renderer).smoke, transparent: true, opacity: .10,
    depthWrite: false, blending: THREE.AdditiveBlending, color: 0xb9bec0, fog: true
  });
  for (let i = 0; i < 7; i++) {
    const s = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.4), steamMat.clone());
    s.position.set(YARD - 1.6, .5 + i * .55, -8);
    s.userData = { t: i / 7 };
    scene.add(s); steam.push(s);
  }

  /* ---------------- spawn positions for hostiles ---------------- */
  const spawns = [
    [8, -2], [-7, -6], [6, 6], [-6, 6], [0, -9], [10, 9], [-10, -1]
  ].map(([x, z]) => new THREE.Vector3(x, 1.7 + rand() * 1.3, z));

  function update(t, dt, camera) {
    dustMat.uniforms.uTime.value = t;
    renderer.getDrawingBufferSize(_dbSize);
    dustMat.uniforms.uScale.value = _dbSize.y / (2 * Math.tan(camera.fov * Math.PI / 360));
    sky.position.copy(camera.position);
    for (const a of animated) {
      let k = 1;
      if (a.flicker) k = .78 + .22 * Math.sin(t * 9 + a.seed) * Math.sin(t * 23.7 + a.seed * 2.1)
        + (rand() < .008 ? -.55 : 0);
      else k = .96 + .04 * Math.sin(t * 2.1 + a.seed);
      a.pl.intensity = a.base * Math.max(.25, k);
      a.bulb.material.emissiveIntensity = 2.7 * Math.max(.3, k);
    }
    for (const s of steam) {
      s.userData.t = (s.userData.t + dt * .075) % 1;
      const q = s.userData.t;
      s.position.y = .4 + q * 4.2;
      s.position.x = YARD - 1.6 - q * .8 + Math.sin(t * .6 + q * 4) * .22;
      s.scale.setScalar(.6 + q * 2.3);
      s.material.opacity = .13 * Math.sin(q * Math.PI);
      s.lookAt(camera.position);
    }
  }

  return {
    hitMeshes, colliders, spawns, update, sunDir, sunPos, skyMat,
    setShadowQuality(q) {
      const s = q === 'ultra' ? 4096 : q === 'low' ? 1024 : 2048;
      if (sun.shadow.mapSize.x !== s) {
        sun.shadow.mapSize.set(s, s);
        if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
      }
    }
  };
}
