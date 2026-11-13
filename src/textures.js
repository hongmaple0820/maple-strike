import * as THREE from 'three';

/* ------------------------------------------------------------------
   Procedural, seamlessly-tiling PBR texture atlas.
   Every map is generated on CPU from periodic value-noise so the whole
   game ships with zero binary assets.
------------------------------------------------------------------ */

function hash(ix, iy, seed) {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
const smooth = t => t * t * (3 - 2 * t);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;
const sstep = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };

function vnoise(x, y, period, seed) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const u = smooth(x - xi), v = smooth(y - yi);
  const w = (a, b) => hash(((a % period) + period) % period, ((b % period) + period) % period, seed);
  const a = w(xi, yi), b = w(xi + 1, yi), c = w(xi, yi + 1), d = w(xi + 1, yi + 1);
  return mix(mix(a, b, u), mix(c, d, u), v);
}
function fbm(u, v, oct, seed, basePeriod = 4) {
  let sum = 0, amp = 0.5, norm = 0, p = basePeriod;
  for (let i = 0; i < oct; i++) {
    sum += amp * vnoise(u * p, v * p, p, seed + i * 131);
    norm += amp; amp *= 0.5; p *= 2;
  }
  return sum / norm;
}

function canvasOf(size) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  return { c, ctx, img: ctx.createImageData(size, size) };
}

/**
 * @param size      texture resolution
 * @param sample    (u,v) => {h, r,g,b, rough, metal}  all 0..1
 * @param normalStr strength of derived normal map
 */
function makePBR(size, sample, normalStr = 2.2) {
  const N = size * size;
  const h = new Float32Array(N);
  const cols = new Float32Array(N * 3);
  const rough = new Float32Array(N);
  const metal = new Float32Array(N);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const s = sample(x / size, y / size, x, y);
      h[i] = s.h;
      cols[i * 3] = s.r; cols[i * 3 + 1] = s.g; cols[i * 3 + 2] = s.b;
      rough[i] = s.rough; metal[i] = s.metal;
    }
  }

  // crevice AO: compare height against a 5x5 box average (wrapped)
  const ao = new Float32Array(N);
  const R = 5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let sum = 0;
      for (let dy = -R; dy <= R; dy += 2) for (let dx = -R; dx <= R; dx += 2) {
        sum += h[((y + dy + size) % size) * size + ((x + dx + size) % size)];
      }
      const avg = sum / 36;
      ao[y * size + x] = clamp(0.72 + (h[y * size + x] - avg) * 2.6, 0.4, 1.0);
    }
  }

  const A = canvasOf(size), NR = canvasOf(size), ORM = canvasOf(size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x, p = i * 4;
      const a = ao[i];
      A.img.data[p]     = clamp(cols[i * 3] * a) * 255;
      A.img.data[p + 1] = clamp(cols[i * 3 + 1] * a) * 255;
      A.img.data[p + 2] = clamp(cols[i * 3 + 2] * a) * 255;
      A.img.data[p + 3] = 255;

      const hl = h[y * size + ((x - 1 + size) % size)], hr = h[y * size + ((x + 1) % size)];
      const hu = h[((y - 1 + size) % size) * size + x], hd = h[((y + 1) % size) * size + x];
      let nx = (hl - hr) * normalStr, ny = (hu - hd) * normalStr, nz = 1;
      const il = 1 / Math.hypot(nx, ny, nz); nx *= il; ny *= il; nz *= il;
      NR.img.data[p] = (nx * .5 + .5) * 255;
      NR.img.data[p + 1] = (ny * .5 + .5) * 255;
      NR.img.data[p + 2] = (nz * .5 + .5) * 255;
      NR.img.data[p + 3] = 255;

      ORM.img.data[p] = 255;                 // unused (could be AO)
      ORM.img.data[p + 1] = clamp(rough[i]) * 255;
      ORM.img.data[p + 2] = clamp(metal[i]) * 255;
      ORM.img.data[p + 3] = 255;
    }
  }
  A.ctx.putImageData(A.img, 0, 0);
  NR.ctx.putImageData(NR.img, 0, 0);
  ORM.ctx.putImageData(ORM.img, 0, 0);

  const t = (cv, srgb) => {
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.needsUpdate = true;
    return tex;
  };
  return { map: t(A.c, true), normalMap: t(NR.c, false), orm: t(ORM.c, false) };
}

function material(set, extra = {}) {
  return new THREE.MeshStandardMaterial({
    map: set.map, normalMap: set.normalMap,
    roughnessMap: set.orm, metalnessMap: set.orm,
    roughness: 1, metalness: 1, ...extra
  });
}

/* ------------------------- individual surfaces ------------------------- */

function concrete(seed, tint = 1, scale = 1) {
  return makePBR(512, (u, v, x, y) => {
    const n = fbm(u, v, 6, seed, 4);
    const fine = fbm(u, v, 4, seed + 311, 64);
    const stain = fbm(u, v * 0.16, 4, seed + 71, 8);
    const grit = hash(x, y, seed + 9);

    // horizontal formwork board seams
    const fv = (v * 8) % 1;
    const seam = 1 - sstep(0, 0.014, Math.min(fv, 1 - fv));
    // tie-rod holes on a 4x8 grid
    const cx = (u * 4) % 1 - .5, cy = (v * 8) % 1 - .5;
    const hole = 1 - sstep(0.026, 0.045, Math.hypot(cx * 1.0, cy * 2.0));

    let base = 0.40 + (n - .5) * .24 + (fine - .5) * .105;
    base -= Math.pow(stain, 2.1) * .16;
    if (grit > .965) base += .20;
    if (grit < .045) base -= .22;
    base -= seam * .17 + hole * .35;
    base *= tint;

    // occasional warm rust bleed
    const rust = sstep(.63, .82, fbm(u, v * .3, 4, seed + 513, 6)) * .28;
    return {
      h: n * .62 + fine * .3 - seam * .32 - hole * .38 + (grit > .965 ? .16 : 0),
      r: clamp(base * 1.035 + rust), g: clamp(base * 1.0 + rust * .38), b: clamp(base * .965 + rust * .1),
      rough: clamp(.80 + (fine - .5) * .22 + rust * .15), metal: 0
    };
  }, 2.6);
}

function rustSteel(seed) {
  return makePBR(512, (u, v, x, y) => {
    const n = fbm(u, v, 6, seed, 5);
    const fine = fbm(u, v, 4, seed + 77, 72);
    const rust = sstep(.40, .66, fbm(u, v, 5, seed + 191, 7) * .72 + n * .28);
    const pit = hash(x, y, seed + 43);
    // brushed scratches
    const scratch = sstep(.985, 1, hash(x >> 2, y >> 6, seed + 811)) * .18;
    const steel = .27 + (fine - .5) * .16 + scratch;
    let r = mix(steel, .48 + (fine - .5) * .24, rust);
    let g = mix(steel * 1.02, .225 + (fine - .5) * .14, rust);
    let b = mix(steel * 1.06, .105 + (fine - .5) * .09, rust);
    if (pit < .04) { r *= .55; g *= .55; b *= .55; }
    return {
      h: n * .5 + fine * .32 + rust * .18 - (pit < .04 ? .3 : 0),
      r: clamp(r), g: clamp(g), b: clamp(b),
      rough: clamp(mix(.38 + (fine - .5) * .2, .93, rust)),
      metal: clamp(mix(.88, .12, rust))
    };
  }, 2.0);
}

function paintedSteel(seed, base = [.20, .225, .215]) {
  return makePBR(512, (u, v, x, y) => {
    const n = fbm(u, v, 5, seed, 6);
    const fine = fbm(u, v, 4, seed + 23, 80);
    const chip = sstep(.70, .79, fbm(u, v, 5, seed + 407, 18));
    const scratch = sstep(.978, 1, hash(x >> 1, y >> 5, seed + 93));
    const exposed = clamp(chip + scratch * .8);
    const d = 1 + (n - .5) * .26 + (fine - .5) * .1;
    const metal = .52 + (fine - .5) * .1;
    return {
      h: n * .42 + fine * .28 - exposed * .22,
      r: clamp(mix(base[0] * d, metal, exposed)),
      g: clamp(mix(base[1] * d, metal * 1.02, exposed)),
      b: clamp(mix(base[2] * d, metal * 1.05, exposed)),
      rough: clamp(mix(.62 + (fine - .5) * .18, .38, exposed)),
      metal: clamp(mix(.55, .94, exposed))
    };
  }, 1.7);
}

function wood(seed) {
  return makePBR(512, (u, v, x, y) => {
    const plank = Math.floor(v * 6), lv = (v * 6) % 1;
    const gap = 1 - sstep(0, .022, Math.min(lv, 1 - lv));
    const grain = fbm(u * 1.0, v * .085 + plank * .31, 5, seed + plank * 37, 6);
    const fine = fbm(u, v, 3, seed + 601, 90);
    const knotU = .32 + plank * .11, knotV = (plank + .5) / 6;
    const kr = Math.hypot((u - knotU) * 1.6, (v - knotV) * 6.0);
    const knot = 1 - sstep(.04, .13, kr);
    let base = .40 + (grain - .5) * .34 + (fine - .5) * .09;
    base -= gap * .46 + knot * .30;
    const warm = .90 + hash(plank, 0, seed) * .2;
    return {
      h: grain * .5 + fine * .2 - gap * .5 - knot * .2,
      r: clamp(base * warm * 1.02), g: clamp(base * warm * .70), b: clamp(base * warm * .43),
      rough: clamp(.82 + (fine - .5) * .14), metal: 0
    };
  }, 1.9);
}

function wetGround(seed) {
  return makePBR(512, (u, v, x, y) => {
    const n = fbm(u, v, 6, seed, 5);
    const fine = fbm(u, v, 4, seed + 137, 96);
    const grit = hash(x, y, seed + 3);
    const puddle = sstep(.56, .72, fbm(u, v, 4, seed + 733, 4));
    const oil = sstep(.66, .80, fbm(u, v, 4, seed + 999, 9));
    const crackN = fbm(u, v, 3, seed + 451, 12);
    const crack = 1 - sstep(.012, .028, Math.abs(crackN - .5));
    let base = .235 + (n - .5) * .17 + (fine - .5) * .12;
    if (grit > .955) base += .22;
    if (grit < .05) base -= .13;
    base -= crack * .13;
    base *= 1 - puddle * .26;
    return {
      h: n * .5 + fine * .35 - crack * .22 - puddle * .18,
      r: clamp(base * 1.02 + oil * .02), g: clamp(base + oil * .035), b: clamp(base * .98 + oil * .05),
      rough: clamp(mix(.86, .30, puddle) + (fine - .5) * .12 - oil * .12),
      metal: clamp(puddle * .05)
    };
  }, 2.3);
}

/* ------------------------- 2D art elements ------------------------- */

function grungeOverlay(ctx, size, amount = .22, seed = 1) {
  ctx.save();
  ctx.globalAlpha = amount;
  for (let i = 0; i < 2600; i++) {
    const x = hash(i, 1, seed) * size, y = hash(i, 2, seed) * size;
    const r = hash(i, 3, seed) * 3.2 + .3;
    ctx.fillStyle = hash(i, 4, seed) > .5 ? '#000' : '#c9bda6';
    ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill();
  }
  ctx.restore();
}

function hazardStripe() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d');
  x.fillStyle = '#c9a227'; x.fillRect(0, 0, S, S);
  x.strokeStyle = '#17191a'; x.lineWidth = 26;
  for (let i = -S; i < S * 2; i += 52) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + S, S); x.stroke(); }
  grungeOverlay(x, S, .42, 8);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace; return t;
}

function signage(lines, accent = '#d8b45c', w = 512, h = 256) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d');
  x.fillStyle = '#161a1b'; x.fillRect(0, 0, w, h);
  x.fillStyle = accent; x.fillRect(0, 0, w, 8);
  x.fillStyle = '#c9ccc6';
  x.textBaseline = 'middle';
  lines.forEach((ln, i) => {
    x.font = `${i === 0 ? 'bold ' : ''}${i === 0 ? 54 : 27}px Consolas, monospace`;
    x.fillText(ln, 30, 68 + i * 60);
  });
  x.strokeStyle = 'rgba(255,255,255,.16)'; x.lineWidth = 3; x.strokeRect(6, 6, w - 12, h - 12);
  grungeOverlay(x, w, .30, 4);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

function bulletDecal() {
  const S = 128, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 2, 64, 64, 60);
  g.addColorStop(0, 'rgba(8,8,8,1)'); g.addColorStop(.18, 'rgba(12,11,10,.98)');
  g.addColorStop(.26, 'rgba(96,92,84,.72)'); g.addColorStop(.45, 'rgba(150,145,132,.20)');
  g.addColorStop(1, 'rgba(150,145,132,0)');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  x.strokeStyle = 'rgba(24,22,20,.55)'; x.lineWidth = 1.4;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * 6.283 + hash(i, 2, 5) * .4;
    const len = 16 + hash(i, 3, 5) * 30;
    x.beginPath(); x.moveTo(64, 64);
    x.lineTo(64 + Math.cos(a) * len, 64 + Math.sin(a) * len); x.stroke();
  }
  const t = new THREE.CanvasTexture(c); return t;
}

function softDot(inner = 'rgba(255,240,214,1)', outer = 'rgba(255,220,170,0)') {
  const S = 64, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, inner); g.addColorStop(.35, inner.replace(/,1\)$/, ',.55)')); g.addColorStop(1, outer);
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  return new THREE.CanvasTexture(c);
}

/* ------------------------- public API ------------------------- */

let cache = null;
export function buildMaterials(renderer) {
  if (cache) return cache;
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const sets = {
    concrete: concrete(11, 1.0),
    concreteDark: concrete(29, .68),
    concreteWarm: concrete(53, 1.09),
    rust: rustSteel(83),
    paint: paintedSteel(127, [.20, .225, .215]),
    paintRed: paintedSteel(211, [.34, .13, .105]),
    wood: wood(307),
    ground: wetGround(419)
  };
  const all = [...Object.values(sets).flatMap(s => [s.map, s.normalMap, s.orm])];
  all.forEach(t => { t.anisotropy = Math.min(8, maxAniso); t.needsUpdate = true; });

  const mk = (k, extra) => material(sets[k], extra);
  const M = {
    concrete: mk('concrete'),
    concreteDark: mk('concreteDark'),
    concreteWarm: mk('concreteWarm'),
    rust: mk('rust'),
    paint: mk('paint'),
    paintRed: mk('paintRed'),
    wood: mk('wood'),
    ground: mk('ground'),
    // repeated variants for large surfaces
    groundLarge: mk('ground'),
    concreteLarge: mk('concrete'),
    rustLarge: mk('rust'),
    // utility
    rubber: new THREE.MeshStandardMaterial({ color: 0x141617, roughness: .93, metalness: .02 }),
    blackMetal: new THREE.MeshStandardMaterial({ color: 0x23282a, roughness: .42, metalness: .88 }),
    gunmetal: new THREE.MeshStandardMaterial({ color: 0x2c3133, roughness: .36, metalness: .92 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x6a7175, roughness: .28, metalness: .96 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xa8803c, roughness: .34, metalness: .95 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x9fbac4, roughness: .07, metalness: .0, transmission: .0, transparent: true, opacity: .28, envMapIntensity: 2.2 }),
    emissiveWarm: new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffb765, emissiveIntensity: 2.7, roughness: .4 }),
    emissiveCool: new THREE.MeshStandardMaterial({ color: 0xbfe4ff, emissive: 0x76b8e8, emissiveIntensity: 3.0, roughness: .4 }),
    emissiveRed: new THREE.MeshStandardMaterial({ color: 0xff6b55, emissive: 0xff2a12, emissiveIntensity: 5.0, roughness: .5 }),
    puddle: new THREE.MeshPhysicalMaterial({ color: 0x080b0f, roughness: .14, metalness: .08, transparent: true, opacity: .32, depthWrite: false, envMapIntensity: .55, clearcoat: .5, clearcoatRoughness: .1 }),
    hazard: new THREE.MeshStandardMaterial({ map: hazardStripe(), roughness: .78, metalness: .12 }),
    signA: new THREE.MeshStandardMaterial({ map: signage(['SECTION 07', 'SERVICE YARD  /  LEVEL -2', 'AUTHORIZED PERSONNEL ONLY']), roughness: .82, metalness: .18 }),
    signB: new THREE.MeshStandardMaterial({ map: signage(['DANGER', 'HIGH VOLTAGE  11kV', 'KEEP OUT'], '#d45a3c'), roughness: .82, metalness: .18 })
  };
  // tile large surfaces
  // surface tags drive impact VFX + audio (and survive material.clone)
  const tag = (m, s) => { m.userData.surf = s; return m; };
  tag(M.concrete, 'concrete'); tag(M.concreteDark, 'concrete');
  tag(M.concreteWarm, 'concrete'); tag(M.ground, 'concrete');
  tag(M.rust, 'metal'); tag(M.paint, 'metal'); tag(M.paintRed, 'metal');
  tag(M.wood, 'wood'); tag(M.rubber, 'metal'); tag(M.blackMetal, 'metal');
  tag(M.gunmetal, 'metal'); tag(M.steel, 'metal'); tag(M.brass, 'metal');
  tag(M.hazard, 'metal'); tag(M.puddle, 'concrete');

  // memoise (surface, repeat) so dozens of meshes share one material + texture set
  const tiledCache = new Map();
  M.tiled = (key, rx, ry) => {
    const id = `${key}|${rx}|${ry}`;
    if (tiledCache.has(id)) return tiledCache.get(id);
    const c = M[key].clone();
    ['map', 'normalMap', 'roughnessMap', 'metalnessMap'].forEach(k => {
      if (c[k]) { c[k] = c[k].clone(); c[k].repeat.set(rx, ry); c[k].needsUpdate = true; }
    });
    tiledCache.set(id, c);
    return c;
  };

  cache = { M, sets, decal: bulletDecal(), dot: softDot(), smoke: softDot('rgba(190,190,185,1)', 'rgba(150,150,145,0)') };
  return cache;
}

export { hash, fbm, clamp, sstep, mix };
