import * as THREE from 'three';
import { buildMaterials, hash, clamp } from './textures.js';
import { getMapConfig } from './maps.js';

/* ------------------------------------------------------------------
   三张零外部素材程序化战术竞技场（支持运行时热切换与完整 dispose）：
     · section07  — 第七区 · 下沉式服务院（默认，黄昏工业风 + 西侧二楼高架）
     · harbor     — 凛冬港 · 雨夜集装箱码头（冷青暴雨 + 双层集装箱通道 + 动态雨丝）
     · datacenter — 穹顶 · 立体算力核心（赛博黑金/冰蓝 + 中央核心塔 + 双侧对称高台）
------------------------------------------------------------------ */

const YARD = 13;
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

export function buildWorld(renderer, scene, quality = 'high', mapId = 'section07') {
  const cfg = getMapConfig(mapId);
  const { M } = buildMaterials(renderer);
  const rand = rng(mapId === 'harbor' ? 20261201 : mapId === 'datacenter' ? 20261309 : 20261110);
  const root = new THREE.Group();
  scene.add(root);

  const hitMeshes = [], colliders = [], animated = [], barrels = [], supplyCrates = [], beacons = [], spinners = [];
  const decks = [];  // { minX, maxX, minZ, maxZ, y, minFeet }
  const ramps = [];  // { minX, maxX, minZ, maxZ, axis:'z'|'x', a, b, y0, y1 }
  const _dbSize = new THREE.Vector2();

  /* ---------------- environment / IBL ---------------- */
  const sunDir = new THREE.Vector3(...cfg.sunDir).normalize();
  const sunPos = sunDir.clone().multiplyScalar(150);

  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uSun: { value: sunDir.clone() },
      uZen: { value: new THREE.Vector3(...cfg.skyZen) },
      uHor: { value: new THREE.Vector3(...cfg.skyHor) }
    },
    vertexShader: `varying vec3 vD; void main(){ vD=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `
      precision highp float; varying vec3 vD; uniform vec3 uSun, uZen, uHor;
      void main(){
        vec3 d = normalize(vD);
        float h = d.y;
        vec3 c = mix(uHor, uZen, smoothstep(-0.10, 0.68, h));
        c = mix(c * 0.52, c, smoothstep(-0.30, 0.02, h));
        float s = max(dot(d, normalize(uSun)), 0.0);
        c += vec3(1.0,0.62,0.32) * pow(s, 9.0) * 0.34;
        c += vec3(1.0,0.78,0.55) * pow(s, 48.0) * 0.85;
        c += vec3(1.0,0.88,0.72) * pow(s, 2200.0) * 12.0;
        gl_FragColor = vec4(c, 1.0);
      }`
  });

  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(70, 32, 20), skyMat));
  const bounce = new THREE.Mesh(new THREE.PlaneGeometry(300, 300),
    new THREE.MeshBasicMaterial({ color: cfg.hemiGround, side: THREE.DoubleSide }));
  bounce.rotation.x = -Math.PI / 2; bounce.position.y = -14; envScene.add(bounce);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(envScene, 0.035, 0.1, 180);
  pmrem.dispose();
  scene.environment = envRT.texture;

  const sky = new THREE.Mesh(new THREE.SphereGeometry(320, 32, 20), skyMat);
  sky.frustumCulled = false; sky.renderOrder = -1000;
  root.add(sky);

  scene.fog = new THREE.FogExp2(cfg.fogColor, cfg.fogDensity);

  const sun = new THREE.DirectionalLight(cfg.sunColor, cfg.sunIntensity);
  sun.position.copy(sunDir.clone().multiplyScalar(42));
  sun.target.position.set(0, 0, 0);
  sun.castShadow = true;
  const smap = quality === 'ultra' ? 4096 : quality === 'low' ? 1024 : 2048;
  sun.shadow.mapSize.set(smap, smap);
  const sc = sun.shadow.camera;
  sc.left = -22; sc.right = 22; sc.top = 22; sc.bottom = -22; sc.near = 1; sc.far = 110;
  sun.shadow.bias = -0.00018; sun.shadow.normalBias = 0.022; sun.shadow.radius = 2.2;
  root.add(sun, sun.target);

  root.add(new THREE.HemisphereLight(cfg.hemiSky, cfg.hemiGround, cfg.hemiIntensity));
  const fill = new THREE.DirectionalLight(cfg.hemiSky, 0.96);
  fill.position.set(-18, 12, 16); root.add(fill);

  /* ---------------- shared helpers ---------------- */
  function put(geo, mat, x, y, z, o = {}) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (o.r) m.rotation.set(o.r[0], o.r[1], o.r[2]);
    if (o.s) m.scale.set(o.s[0], o.s[1], o.s[2]);
    m.castShadow = o.cast !== false;
    m.receiveShadow = o.recv !== false;
    root.add(m);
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

  const barrelWarnMat = new THREE.MeshStandardMaterial({ map: stencil('DANGER', 'FLAMMABLE'), transparent: true, roughness: .85, depthWrite: false });
  function addBarrel(x, z, ry = 0, tipped = false, mat = null) {
    const grp = new THREE.Group();
    grp.position.set(x, 0, z);
    root.add(grp);
    const body = new THREE.Mesh(cyl(.42, .42, 1.12, 18), mat || M.tiled('paintRed', 1, 1));
    body.position.set(0, .56, 0);
    body.rotation.set(tipped ? Math.PI / 2 : 0, ry, 0);
    body.castShadow = true; body.receiveShadow = true;
    grp.add(body);
    hitMeshes.push(body);
    const bObj = { group: grp, mesh: body, pos: new THREE.Vector3(x, .58, z), hp: 65, exploded: false, tipped };
    body.userData.barrel = bObj;
    barrels.push(bObj);
    for (const yy of [.22, .56, .90]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(.425, .028, 6, 18), M.steel);
      ring.position.set(0, tipped ? .56 : yy, 0); ring.rotation.x = Math.PI / 2; grp.add(ring);
    }
    const lid = new THREE.Mesh(cyl(.40, .40, .025, 18), M.blackMetal);
    lid.position.set(0, tipped ? .56 : 1.13, 0); lid.rotation.x = tipped ? Math.PI / 2 : 0; grp.add(lid);
    if (!tipped) {
      const lbl = new THREE.Mesh(new THREE.PlaneGeometry(.46, .46), barrelWarnMat);
      lbl.position.set(Math.sin(ry) * .426, .58, Math.cos(ry) * .426); lbl.rotation.y = ry; grp.add(lbl);
    }
    const col = { min: new THREE.Vector3(x - .44, 0, z - .44), max: new THREE.Vector3(x + .44, 1.15, z + .44), isBarrel: true };
    Object.defineProperty(col, 'barrel', { value: bObj, enumerable: false });
    colliders.push(col);
  }

  const supplyLblMat = new THREE.MeshStandardMaterial({ map: stencil('SUPPLY', 'AMMO / ARMOR'), transparent: true, roughness: .7, depthWrite: false });
  function addSupplyStation(x, y, z, tag) {
    const grp = new THREE.Group(); grp.position.set(x, y, z); root.add(grp);
    const base = new THREE.Mesh(bevelBox(1.1, .52, .68, .04), M.gunmetal);
    base.position.y = .26; base.castShadow = true; base.receiveShadow = true; grp.add(base);
    const lid = new THREE.Mesh(bevelBox(1.14, .12, .72, .03), M.blackMetal);
    lid.position.y = .54; grp.add(lid);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(.92, .045, .04), M.emissiveCool);
    strip.position.set(0, .54, .36); grp.add(strip);
    const strip2 = strip.clone(); strip2.position.z = -.36; grp.add(strip2);
    const holo = new THREE.Mesh(new THREE.OctahedronGeometry(.16, 0),
      new THREE.MeshBasicMaterial({ color: 0x6fd2ff, wireframe: true, transparent: true, opacity: .85 }));
    holo.position.y = .92; grp.add(holo);
    const ring = new THREE.Mesh(new THREE.RingGeometry(.38, .44, 24),
      new THREE.MeshBasicMaterial({ color: 0x6fd2ff, side: THREE.DoubleSide, transparent: true, opacity: .45 }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = .02; grp.add(ring);
    const lbl = new THREE.Mesh(new THREE.PlaneGeometry(.75, .36), supplyLblMat);
    lbl.position.set(0, .28, .345); grp.add(lbl);
    supplyCrates.push({ tag, group: grp, holo, ring, strip, pos: new THREE.Vector3(x, y, z), cooldown: 0 });
  }

  function addPerimeterWalls(wallMat, pilMat, capMat) {
    for (let side = 0; side < 4; side++) {
      const cx = side === 0 ? 0 : side === 1 ? -YARD : side === 2 ? 0 : YARD;
      const cz = side === 0 ? -YARD : side === 1 ? 0 : side === 2 ? YARD : 0;
      const isX = side === 0 || side === 2;
      put(new THREE.BoxGeometry(isX ? 26.6 : .7, WALL_H, isX ? .7 : 26.6), wallMat, cx, WALL_H / 2, cz, { collide: true });
      for (let k = -2; k <= 2; k++) {
        const off = k * 5.0, px = isX ? off : cx, pz = isX ? cz : off;
        put(bevelBox(isX ? .62 : .95, WALL_H - .1, isX ? .95 : .62, .06), pilMat, px, (WALL_H - .1) / 2, pz, { collide: true });
        put(new THREE.BoxGeometry(isX ? .70 : 1.02, .42, isX ? 1.02 : .70), M.tiled('hazard', 1, 1), px, .22, pz, { cast: false, hit: false });
      }
      put(new THREE.BoxGeometry(isX ? 27 : 1.0, .34, isX ? 1.0 : 27), capMat, cx, WALL_H + .17, cz, { hit: false });
    }
  }

  function addSkyline(winColor = 0x7ba7c2, beaconColor = 0xff3b22) {
    const towerMat = new THREE.MeshStandardMaterial({ color: 0x11161b, roughness: .88, metalness: .32 });
    const winMat = new THREE.MeshBasicMaterial({ color: winColor, transparent: true, opacity: .35 });
    const beaconMat = new THREE.MeshBasicMaterial({ color: beaconColor });
    const skylineData = [
      [-36, -42, 11, 44, 11], [-20, -48, 14, 58, 12], [6, -52, 16, 66, 14], [32, -44, 12, 48, 12],
      [46, -18, 13, 52, 13], [48, 16, 15, 62, 14], [38, 42, 12, 42, 11], [-44, 14, 14, 54, 14],
      [-40, 38, 12, 46, 12], [0, 50, 18, 56, 13]
    ];
    for (const [tx, tz, tw, th, td] of skylineData) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(tw, th, td), towerMat);
      m.position.set(tx, th / 2 - 2, tz); root.add(m);
      const spire = new THREE.Mesh(cyl(.12, .25, 7, 6), towerMat);
      spire.position.set(tx, th + 1.5, tz); root.add(spire);
      const b = new THREE.Mesh(new THREE.SphereGeometry(.38, 8, 6), beaconMat.clone());
      b.position.set(tx, th + 5.1, tz); root.add(b);
      beacons.push({ mesh: b, phase: rand() * 6.28 });
      for (let wy = 14; wy < th - 4; wy += 6.5) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(tw * .72, .45, td + .12), winMat);
        strip.position.set(tx, wy, tz); root.add(strip);
      }
    }
  }

  /* ---------------- ground ---------------- */
  const ground = put(new THREE.PlaneGeometry(YARD * 2, YARD * 2), M.tiled('ground', 7, 7),
    0, 0, 0, { r: [-Math.PI / 2, 0, 0], cast: false, hit: true });
  ground.name = 'ground';

  const jointMat = new THREE.MeshStandardMaterial({ color: 0x0e1011, roughness: .96 });
  for (let i = -2; i <= 2; i++) {
    put(new THREE.BoxGeometry(26, .012, .035), jointMat, 0, .009, i * 5.2, { cast: false, hit: false });
    put(new THREE.BoxGeometry(.035, .012, 26), jointMat, i * 5.2, .009, 0, { cast: false, hit: false });
  }

  // wet puddles (larger on harbor rain map)
  const puddleCount = mapId === 'harbor' ? 18 : 10;
  for (let i = 0; i < puddleCount; i++) {
    const r = (mapId === 'harbor' ? 1.1 : .65) + rand() * 1.9;
    const g = new THREE.CircleGeometry(r, 18);
    const px = (rand() - .5) * 21, pz = (rand() - .5) * 21;
    put(g, M.puddle, px, .017 + i * .0005, pz, { r: [-Math.PI / 2, 0, rand() * 6.28], cast: false, hit: false, recv: false });
  }

  /* ---------------- MAP-SPECIFIC ARCHITECTURE ---------------- */
  let spawns;
  const steam = [];

  if (mapId === 'harbor') {
    /* ============ MAP 2: 凛冬港 · 雨夜集装箱码头 ============ */
    addPerimeterWalls(M.tiled('concreteDark', 5, 1.6), M.tiled('rust', 1, 2), M.tiled('concrete', 6, .5));
    addSkyline(0x52a8d8, 0x3ec6ff);

    const cRed = M.tiled('paintRed', 2, 1), cTeal = M.tiled('paint', 2, 1), cRust = M.tiled('rust', 2, 1);
    function container(x, y, z, w, h, d, mat, ry = 0, walkableTop = false) {
      put(bevelBox(w, h, d, .05), mat, x, y + h / 2, z, { r: [0, ry, 0], collide: true });
      // corrugated ribs along long side
      const ribs = Math.max(3, Math.floor(Math.max(w, d) * 1.1));
      for (let i = 0; i < ribs; i++) {
        const off = -((ribs - 1) / 2) * .62 + i * .62;
        if (w >= d) put(new THREE.BoxGeometry(.09, h - .24, d + .05), M.blackMetal, x + off, y + h / 2, z, { cast: false, hit: false });
        else put(new THREE.BoxGeometry(w + .05, h - .24, .09), M.blackMetal, x, y + h / 2, z + off, { cast: false, hit: false });
      }
      if (walkableTop) {
        decks.push({ minX: x - w / 2 - .2, maxX: x + w / 2 + .2, minZ: z - d / 2 - .2, maxZ: z + d / 2 + .2, y: y + h, minFeet: y + h - .9 });
      }
    }
    // 3-lane shipping container layout + central crossfire deck
    container(-6.8, 0, -4.8, 2.5, 2.55, 5.8, cTeal, 0, true);
    container(6.8, 0, -4.4, 2.5, 2.55, 5.8, cRed, 0, true);
    container(-6.6, 0, 4.6, 2.5, 2.55, 5.6, cRust, 0, true);
    container(6.6, 0, 4.8, 2.5, 2.55, 5.4, cTeal, 0, true);
    // central stacked containers (lower + upper overhang)
    container(0, 0, -0.5, 4.6, 2.55, 2.4, cRed, 0, true);
    container(-1.0, 2.55, -0.5, 2.5, 2.4, 2.3, cRust, 0, false);

    // East steel ramp leading up onto east container sniper deck (y = 2.55)
    for (let i = 0; i < 9; i++) {
      const sy = (i + 1) * (2.55 / 9);
      put(new THREE.BoxGeometry(1.7, .12, .52), cRust, 9.2, sy, 2.2 - i * .46, { hit: true });
    }
    ramps.push({ minX: 8.2, maxX: 10.2, minZ: -2.2, maxZ: 2.5, axis: 'z', a: 2.4, b: -2.0, y0: 0, y1: 2.55 });
    // Bridge connecting east ramp top to east-north container
    put(new THREE.BoxGeometry(2.4, .16, 2.2), M.tiled('rust', 2, 1), 8.2, 2.55, -2.5, { hit: true });
    decks.push({ minX: 6.8, maxX: 9.8, minZ: -3.7, maxZ: -1.3, y: 2.55, minFeet: 1.6 });

    // Port floodlight towers
    for (const [lx, lz] of [[-11, -11], [11, -11], [-11, 11], [11, 11]]) {
      put(cyl(.14, .18, 9.5, 8), M.blackMetal, lx, 4.75, lz, { collide: true });
      const bulb = put(new THREE.BoxGeometry(1.1, .35, .25), M.emissiveCool, lx, 9.4, lz, { cast: false, hit: false });
      const pl = new THREE.PointLight(0x88d4ff, 9.0, 16, 2);
      pl.position.set(lx * .88, 8.8, lz * .88); root.add(pl);
      animated.push({ bulb, pl, base: 9.0, seed: rand() * 20, flicker: false });
    }
    // Low jersey barriers & explosive drums
    const bGeo = bevelBox(2.4, 1.02, .68, .06);
    for (const [bx, bz, ry] of [[-2.6, 5.2, .15], [2.8, 5.0, -.2], [-2.8, -5.6, -.15], [2.6, -5.8, .25]]) {
      put(bGeo, M.tiled('concreteWarm', 1.5, 1), bx, .51, bz, { r: [0, ry, 0], collide: true });
    }
    for (const [bx, bz] of [[-3.4, .5], [3.5, .4], [-2.2, 7.6], [3.2, -7.2], [9.6, 5.5], [-9.8, -1.0]]) addBarrel(bx, bz, rand() * 6.28);
    addSupplyStation(0, 0, 6.2, '码头南侧补给站');
    addSupplyStation(6.8, 2.55, -4.4, '集装箱高位狙击补给站');

    spawns = [[9, -6], [-9, -6], [9, 6], [-9, 6], [0, -9.5], [3.5, 2], [-3.5, -2.5]]
      .map(([x, z]) => new THREE.Vector3(x, 2.2 + rand() * 1.4, z));

  } else if (mapId === 'datacenter') {
    /* ============ MAP 3: 穹顶 · 立体算力核心 ============ */
    addPerimeterWalls(M.tiled('concreteDark', 6, 2), M.blackMetal, M.gunmetal);
    addSkyline(0x49b6ff, 0xe0a458);

    // Central Quantum Core Pillar + spinning holographic rings
    put(cyl(1.45, 1.65, 8.2, 8), M.gunmetal, 0, 4.1, 0, { collide: true });
    put(cyl(1.62, 1.62, .45, 8), M.emissiveCool, 0, 1.6, 0, { cast: false, hit: false });
    put(cyl(1.62, 1.62, .35, 8), M.emissiveWarm, 0, 5.4, 0, { cast: false, hit: false });
    for (let i = 0; i < 2; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(2.35 + i * .55, .055, 8, 36), i === 0 ? M.emissiveCool : M.emissiveWarm);
      ring.position.set(0, 3.6 + i * 1.4, 0);
      ring.rotation.x = Math.PI / 2 + (i === 0 ? .28 : -.25);
      root.add(ring);
      spinners.push({ mesh: ring, speed: i === 0 ? .9 : -.65 });
    }
    const coreLight = new THREE.PointLight(0x5ac8ff, 12, 15, 2);
    coreLight.position.set(0, 4.0, 0); root.add(coreLight);

    // Dual symmetrical East & West elevated balconies (y = 3.0m) + 4 ramps!
    const DECK_Y = 3.0;
    for (const sx of [-1, 1]) {
      const dx = sx * 9.8;
      put(new THREE.BoxGeometry(2.6, .18, 17), M.gunmetal, dx, DECK_Y, 0, { hit: true });
      put(new THREE.BoxGeometry(.08, .08, 17), M.emissiveCool, dx - sx * 1.28, DECK_Y + .08, 0, { cast: false, hit: false });
      decks.push({ minX: dx - 1.45, maxX: dx + 1.45, minZ: -8.7, maxZ: 8.7, y: DECK_Y, minFeet: DECK_Y - .9 });
      // Support columns
      for (const cz of [-7.5, 0, 7.5]) put(new THREE.BoxGeometry(.32, DECK_Y, .32), M.blackMetal, dx - sx * 1.0, DECK_Y / 2, cz, { collide: true });
      // North & South ramps up to balcony
      for (const sz of [-1, 1]) {
        for (let i = 0; i < 8; i++) {
          const sy = (i + 1) * (DECK_Y / 8);
          put(new THREE.BoxGeometry(1.7, .12, .52), M.steel, dx - sx * .2, sy, sz * (11.6 - i * .42), { hit: true });
        }
        ramps.push({
          minX: dx - 1.2, maxX: dx + 1.2,
          minZ: sz > 0 ? 8.2 : -11.9, maxZ: sz > 0 ? 11.9 : -8.2,
          axis: 'z', a: sz * 11.7, b: sz * 8.4, y0: 0, y1: DECK_Y
        });
      }
    }

    // Illuminated server rack rows providing clean 3-lane cover
    for (const [rx, rz] of [[-4.8, -4.6], [4.8, -4.6], [-4.8, 4.6], [4.8, 4.6]]) {
      put(bevelBox(2.2, 2.1, .95, .04), M.blackMetal, rx, 1.05, rz, { collide: true });
      put(new THREE.BoxGeometry(1.85, .08, 1.0), M.emissiveCool, rx, 1.75, rz, { cast: false, hit: false });
      put(new THREE.BoxGeometry(1.85, .06, 1.0), M.emissiveWarm, rx, .65, rz, { cast: false, hit: false });
    }
    // Cryo-capacitors (explosive barrels) & supply stations
    for (const [bx, bz] of [[-3.2, 0], [3.2, 0], [0, 5.2], [0, -5.2], [-6.5, 7.4], [6.5, -7.4]]) addBarrel(bx, bz, rand() * 6.28);
    addSupplyStation(-9.8, DECK_Y, 0, '西侧算力高台补给站');
    addSupplyStation(9.8, DECK_Y, 0, '东侧算力高台补给站');

    spawns = [[5.5, -8.5], [-5.5, -8.5], [6, 7.5], [-6, 7.5], [0, -9.5], [7, 0], [-7, 0]]
      .map(([x, z]) => new THREE.Vector3(x, 2.0 + rand() * 1.5, z));

  } else {
    /* ============ MAP 1 (DEFAULT): 第七区 · 下沉式服务院 ============ */
    const paintLine = new THREE.MeshStandardMaterial({ color: 0x9a8547, roughness: .94 });
    for (const z of [-8.6, 8.6]) {
      for (let x = -11; x < 11; x += 1.9)
        put(new THREE.BoxGeometry(1.15, .008, .13), paintLine, x, .012, z, { cast: false, hit: false });
    }
    for (const [dx, dz] of [[-6, -6], [6, 6], [-6, 6], [6, -6]]) {
      put(new THREE.BoxGeometry(.85, .03, .85), M.blackMetal, dx, .012, dz, { cast: false, hit: false });
      for (let k = -3; k <= 3; k++)
        put(new THREE.BoxGeometry(.82, .035, .035), M.steel, dx, .032, dz + k * .11, { cast: false, hit: false });
    }
    const debris = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), M.concreteDark, 200);
    debris.receiveShadow = true;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 200; i++) {
      const s = .025 + Math.pow(rand(), 2.4) * .16;
      dummy.position.set((rand() - .5) * 24, s * .45, (rand() - .5) * 24);
      dummy.rotation.set(rand() * 6, rand() * 6, rand() * 6);
      dummy.scale.set(s, s * (.4 + rand() * .5), s * (.7 + rand() * .6));
      dummy.updateMatrix(); debris.setMatrixAt(i, dummy.matrix);
    }
    debris.instanceMatrix.needsUpdate = true;
    root.add(debris);

    addPerimeterWalls(M.tiled('concrete', 5, 1.6), M.tiled('concreteDark', 1, 2), M.tiled('concreteWarm', 6, .5));
    addSkyline(0x7ba7c2, 0xff3b22);

    const panelMat = M.tiled('paint', 2, 1);
    for (let side = 0; side < 4; side++) {
      for (let k = 0; k < 3; k++) {
        const off = -8 + k * 8;
        const x = side === 0 ? off : side === 1 ? -YARD + .38 : side === 2 ? off : YARD - .38;
        const z = side === 0 ? -YARD + .38 : side === 1 ? off : side === 2 ? YARD - .38 : off;
        const rotY = side === 0 ? 0 : side === 1 ? Math.PI / 2 : side === 2 ? Math.PI : -Math.PI / 2;
        put(new THREE.BoxGeometry(2.5, 1.9, .09), panelMat, x, 3.3, z, { r: [0, rotY, 0], cast: false });
      }
    }
    put(new THREE.PlaneGeometry(3.2, 1.6), M.signA, -9.4, 3.6, -YARD + .40, { cast: false, hit: false });
    put(new THREE.PlaneGeometry(2.2, 1.1), M.signB, YARD - .40, 2.4, 5.2, { r: [0, -Math.PI / 2, 0], cast: false, hit: false });

    const dripMat = new THREE.MeshBasicMaterial({ map: dripDecal(), transparent: true, opacity: .55, depthWrite: false, fog: true });
    for (let i = 0; i < 12; i++) {
      const side = i % 4, off = (rand() - .5) * 22;
      const x = side === 0 ? off : side === 1 ? -YARD + .37 : side === 2 ? off : YARD - .37;
      const z = side === 0 ? -YARD + .37 : side === 1 ? off : side === 2 ? YARD - .37 : off;
      const ry = side === 0 ? 0 : side === 1 ? Math.PI / 2 : side === 2 ? Math.PI : -Math.PI / 2;
      put(new THREE.PlaneGeometry(1.4 + rand() * 2.4, 3.2 + rand() * 2.2), dripMat, x, 3.0 + rand(), z, { r: [0, ry, 0], cast: false, hit: false, recv: false }).renderOrder = 1;
    }

    const rustM = M.tiled('rust', 2, 1), paintM = M.tiled('paint', 2, 1);
    for (const [z, y, r] of [[-YARD + .72, 5.55, .17], [-YARD + .95, 5.15, .11], [-YARD + .72, 1.35, .24]]) {
      pipe(new THREE.Vector3(-12.6, y, z), new THREE.Vector3(12.6, y, z), r, rustM, 12);
    }
    for (let k = 0; k < 4; k++) {
      const z = -8 + k * 5.2;
      pipe(new THREE.Vector3(YARD - .8, .35, z), new THREE.Vector3(YARD - .8, 6.2, z), .13, paintM, 10);
    }
    for (const z of [-9.8, 9.8]) put(new THREE.BoxGeometry(24, .12, .72), M.blackMetal, 0, 6.35, z, { hit: false });
    for (let k = 0; k < 7; k++) cable(new THREE.Vector3(-10 + k * 3.3, 6.3, -9.8), new THREE.Vector3(-9.6 + k * 3.3, 5.5, 9.8), .85, .018, M.rubber);

    // West Catwalk + South Stairs (walkable!)
    const walkX = -YARD + 2.1, WALK_Y = 3.55;
    put(new THREE.BoxGeometry(2.1, .18, 21), M.tiled('rust', 4, 1), walkX, WALK_Y, 0, { collide: false });
    for (const sx of [-1, 1]) put(new THREE.BoxGeometry(.07, .07, 21), M.blackMetal, walkX + sx * 1.0, WALK_Y + .12, 0, { hit: false });
    for (const [z0, len] of [[-3.1, 3.6], [5.8, 9.0]]) put(new THREE.BoxGeometry(.06, 1.02, len), M.blackMetal, walkX + 1.0, WALK_Y + .55, z0, { cast: false, hit: false });
    for (let i = 0; i < 10; i++) {
      const sy = (i + 1) * (WALK_Y / 10);
      put(new THREE.BoxGeometry(1.65, .12, .50), M.tiled('rust', 1, 1), walkX + 1.55, sy, -9.6 + i * .48, { hit: true });
    }
    for (const z of [-9, 0, 9]) put(new THREE.BoxGeometry(.26, WALK_Y, .26), M.blackMetal, walkX + .9, WALK_Y / 2, z, { collide: true });
    decks.push({ minX: -12.15, maxX: -9.75, minZ: -10.6, maxZ: 10.6, y: WALK_Y, minFeet: 2.35 });
    ramps.push({ minX: -10.25, maxX: -8.35, minZ: -10.1, maxZ: -4.4, axis: 'z', a: -9.75, b: -4.95, y0: 0, y1: WALK_Y });

    // Hanging work lamps
    const lampShade = M.tiled('paint', 1, 1);
    for (const [x, z] of [[-7.5, -6], [-7.5, 5], [7.5, -6], [7.5, 5], [0, 0]]) {
      put(new THREE.CylinderGeometry(.015, .015, 1.1, 6), M.blackMetal, x, 6.85, z, { cast: false, hit: false });
      put(new THREE.ConeGeometry(.48, .34, 16, 1, true), lampShade, x, 6.18, z, { cast: false, hit: false });
      const bulb = put(new THREE.CircleGeometry(.36, 20), M.emissiveWarm, x, 6.02, z, { r: [Math.PI / 2, 0, 0], cast: false, hit: false, recv: false });
      const pl = new THREE.PointLight(0xffbb77, 7.0, 11, 2);
      pl.position.set(x, 5.9, z); root.add(pl);
      animated.push({ bulb, pl, base: 7.0, seed: rand() * 20, flicker: rand() < .4 });
    }

    // Barriers + Crates + Barrels + Supply Stations + Overhead Gantry
    const barrierGeo = bevelBox(2.5, 1.05, .72, .07);
    for (const [x, z, ry] of [[-2.5, -4.5, 0], [3.4, -3.4, .22], [-5.5, 3.2, -0.5], [5.0, 4.4, 1.2], [-6.8, 7.6, .35], [-8.5, -1.0, 1.57]]) {
      put(barrierGeo, M.tiled('concreteWarm', 1.5, 1), x, .53, z, { r: [0, ry, 0], collide: true });
      for (const s of [-1, 1]) put(new THREE.BoxGeometry(.36, .20, .74), M.tiled('hazard', 1, 1), x + s * .95, .93, z, { r: [0, ry, 0], cast: false, hit: false });
    }
    const woodM = M.tiled('wood', 1, 1);
    const labelMats = [stencil('MUNITIONS', 'LOT 07-A'), stencil('SECTOR 07', 'SUPPLY')]
      .map(t => new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: .9, depthWrite: false }));
    function crate(x, y, z, s, ry) {
      put(new THREE.BoxGeometry(s, s, s), woodM, x, y + s / 2, z, { r: [0, ry, 0], collide: true });
      put(new THREE.PlaneGeometry(s * .72, s * .72), labelMats[Math.floor(rand() * labelMats.length)],
        x + Math.sin(ry) * (s / 2 + .006), y + s / 2, z + Math.cos(ry) * (s / 2 + .006), { r: [0, ry, 0], cast: false, hit: false, recv: false });
    }
    for (const [x, z, s, ry] of [[-9, -8, 1.15, .12], [-7.7, -8.2, 1.05, -.2], [8.4, -8.5, 1.2, -.15], [9.7, -8.3, .95, .25], [-10, 8.5, 1.1, .4], [10.3, 7.4, 1.25, -.3], [2.0, -9.5, 1.0, .6]]) crate(x, 0, z, s, ry);
    crate(-9, 1.15, -8, .8, .08); crate(8.4, 1.2, -8.5, .82, -.05);

    for (const [x, z] of [[-3.2, 8.2], [-2.3, 8.6], [6.3, -7.5], [7.2, -7.9], [10.6, -2.2], [-11, 2.0], [3.9, 1.3]]) addBarrel(x, z, rand() * 6.28, rand() < .18);
    addSupplyStation(0, 0, 4.8, '庭院前线补给站');
    addSupplyStation(walkX, WALK_Y, 1.5, '西侧高台战术补给站');

    for (const gz of [-3.5, 4.2]) {
      put(new THREE.BoxGeometry(30, .45, .55), M.blackMetal, 0, 11.4, gz, { cast: true, hit: false });
      put(new THREE.BoxGeometry(30, .35, .42), M.blackMetal, 0, 12.6, gz, { cast: false, hit: false });
    }

    const steamMat = new THREE.MeshBasicMaterial({ map: buildMaterials(renderer).smoke, transparent: true, opacity: .10, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xb9bec0, fog: true });
    for (let i = 0; i < 6; i++) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.4), steamMat.clone());
      s.position.set(YARD - 1.6, .5 + i * .55, -8); s.userData = { t: i / 6 };
      root.add(s); steam.push(s);
    }

    spawns = [[8, -2], [-7, -6], [6, 6], [-6, 6], [0, -9], [10, 9], [-10, -1]]
      .map(([x, z]) => new THREE.Vector3(x, 1.7 + rand() * 1.3, z));
  }

  /* ---------------- atmospheric particles (dust OR rain!) ---------------- */
  const isRain = mapId === 'harbor';
  const COUNT = isRain ? 750 : 380;
  const dp = new Float32Array(COUNT * 3), ds = new Float32Array(COUNT);
  for (let i = 0; i < COUNT; i++) {
    dp[i * 3] = (rand() - .5) * 26; dp[i * 3 + 1] = rand() * 10; dp[i * 3 + 2] = (rand() - .5) * 26;
    ds[i] = rand();
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dp, 3));
  dustGeo.setAttribute('aSeed', new THREE.BufferAttribute(ds, 1));
  const dustMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { uTime: { value: 0 }, uScale: { value: 740 }, uRain: { value: isRain ? 1.0 : 0.0 } },
    vertexShader: `
      attribute float aSeed; uniform float uTime, uScale, uRain; varying float vA;
      void main(){
        vec3 p = position;
        if (uRain > 0.5) {
          p.y = mod(position.y - uTime * (11.0 + aSeed * 5.0) + aSeed * 10.0, 10.0);
          p.x += sin(uTime * 0.6 + aSeed * 10.0) * 0.25;
        } else {
          p.x += sin(uTime*0.21 + aSeed*31.0)*0.55;
          p.z += cos(uTime*0.17 + aSeed*17.0)*0.55;
          p.y = mod(position.y + uTime*(0.055 + aSeed*0.10) + aSeed*8.0, 8.0);
        }
        vec4 mv = modelViewMatrix * vec4(p,1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp((uRain > 0.5 ? 0.012 : (0.006 + aSeed*0.012)) * uScale / max(0.6, -mv.z), 0.0, 8.0);
        vA = uRain > 0.5 ? (0.14 + aSeed * 0.18) : (0.05 + aSeed*0.11);
      }`,
    fragmentShader: `
      precision highp float; varying float vA; uniform float uRain;
      void main(){
        vec2 uv = gl_PointCoord - 0.5;
        if (uRain > 0.5) uv.x *= 3.8;
        float d = length(uv);
        float a = smoothstep(0.5, 0.0, d) * vA;
        if (a < 0.002) discard;
        vec3 col = uRain > 0.5 ? vec3(0.62,0.82,0.96) : vec3(0.92,0.93,0.95);
        gl_FragColor = vec4(col * a, a * 0.55);
      }`
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.frustumCulled = false; root.add(dust);

  function update(t, dt, camera) {
    dustMat.uniforms.uTime.value = t;
    renderer.getDrawingBufferSize(_dbSize);
    dustMat.uniforms.uScale.value = _dbSize.y / (2 * Math.tan(camera.fov * Math.PI / 360));
    sky.position.copy(camera.position);
    for (const a of animated) {
      let k = 1;
      if (a.flicker) k = .78 + .22 * Math.sin(t * 9 + a.seed) * Math.sin(t * 23.7 + a.seed * 2.1) + (rand() < .008 ? -.55 : 0);
      else k = .96 + .04 * Math.sin(t * 2.1 + a.seed);
      a.pl.intensity = a.base * Math.max(.25, k);
      a.bulb.material.emissiveIntensity = 2.7 * Math.max(.3, k);
    }
    for (const s of steam) {
      s.userData.t = (s.userData.t + dt * .075) % 1;
      const q = s.userData.t;
      s.position.y = .4 + q * 4.2; s.position.x = YARD - 1.6 - q * .8 + Math.sin(t * .6 + q * 4) * .22;
      s.scale.setScalar(.6 + q * 2.3); s.material.opacity = .13 * Math.sin(q * Math.PI); s.lookAt(camera.position);
    }
    for (const sc of supplyCrates) {
      if (sc.cooldown > 0) sc.cooldown = Math.max(0, sc.cooldown - dt);
      const ready = sc.cooldown <= 0;
      sc.holo.visible = ready; sc.holo.rotation.y = t * 1.8;
      sc.holo.position.y = .88 + Math.sin(t * 2.6) * .07;
      sc.ring.material.opacity = ready ? (.35 + Math.sin(t * 3.2) * .15) : .08;
    }
    for (const b of beacons) b.mesh.material.opacity = .35 + .65 * Math.max(0, Math.sin(t * 2.8 + b.phase));
    for (const sp of spinners) sp.mesh.rotation.z += dt * sp.speed;
  }

  function floorHeightAt(px, pz, feetY = 0) {
    let h = 0;
    for (const d of decks) {
      if (px >= d.minX && px <= d.maxX && pz >= d.minZ && pz <= d.maxZ && feetY >= d.minFeet) {
        h = Math.max(h, d.y);
      }
    }
    for (const r of ramps) {
      if (px >= r.minX && px <= r.maxX && pz >= r.minZ && pz <= r.maxZ) {
        const coord = r.axis === 'z' ? pz : px;
        const q = clamp((coord - r.a) / (r.b - r.a), 0, 1);
        const ry = r.y0 + q * (r.y1 - r.y0);
        if (feetY >= ry - 0.9) h = Math.max(h, ry);
      }
    }
    for (const c of colliders) {
      if (c.isBarrel && c.barrel?.exploded) continue;
      if (c.max.y <= 2.65 && px >= c.min.x - .22 && px <= c.max.x + .22 && pz >= c.min.z - .22 && pz <= c.max.z + .22) {
        if (feetY >= c.max.y - .38) h = Math.max(h, c.max.y);
      }
    }
    return h;
  }

  return {
    mapId: cfg.id, mapConfig: cfg,
    hitMeshes, colliders, spawns, barrels, supplyCrates, floorHeightAt,
    resetBarrels() {
      for (const b of barrels) {
        b.hp = 65;
        if (b.exploded) {
          b.exploded = false; b.group.visible = true;
          if (!hitMeshes.includes(b.mesh)) hitMeshes.push(b.mesh);
        }
      }
      for (const sc of supplyCrates) sc.cooldown = 0;
    },
    dispose() {
      scene.remove(root);
      root.traverse(o => { if (o.geometry) o.geometry.dispose(); });
      if (sun.shadow.map) sun.shadow.map.dispose();
      envRT.dispose();
    },
    update, sunDir, sunPos, skyMat,
    setShadowQuality(q) {
      const s = q === 'ultra' ? 4096 : q === 'low' ? 1024 : 2048;
      if (sun.shadow.mapSize.x !== s) {
        sun.shadow.mapSize.set(s, s);
        if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
      }
    }
  };
}
