import * as THREE from 'three';

/* ------------------------------------------------------------------
   Hand-rolled HDR post stack (no addons):
   scene -> HalfFloat RT (+ depth texture)
         -> SSAO (half res, depth-reconstructed normals) -> separable blur
         -> bright extract (quarter res) -> gaussian bloom / radial god rays
         -> HDR composite (AO, weapon overlay, ACES, grade)
         -> FXAA + chromatic aberration + vignette + grain -> screen
------------------------------------------------------------------ */

const QUAD_VS = /* glsl */`
  varying vec2 vUv;
  void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const SSAO_FS = /* glsl */`
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D tDepth;
  uniform mat4 uProj, uProjInv;
  uniform vec2 uRes;
  uniform float uRadius, uBias, uIntensity, uTime;

  vec3 viewPos(vec2 uv, float d){
    vec4 clip = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
    vec4 v = uProjInv * clip;
    return v.xyz / v.w;
  }
  float rnd(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

  void main(){
    float d = texture2D(tDepth, vUv).x;
    if (d > 0.9995) { gl_FragColor = vec4(1.0); return; }
    vec3 P = viewPos(vUv, d);
    vec3 dx = dFdx(P), dy = dFdy(P);
    vec3 N = normalize(cross(dx, dy));
    if (N.z < 0.0) N = -N;

    float rot = rnd(gl_FragCoord.xy) * 6.2831853;
    vec3 up = abs(N.z) < 0.98 ? vec3(0.0,0.0,1.0) : vec3(1.0,0.0,0.0);
    vec3 T = normalize(cross(up, N));
    vec3 B = cross(N, T);

    float occ = 0.0;
    for (int i = 0; i < SSAO_SAMPLES; i++){
      float fi = float(i);
      float ang = fi * 2.39996323 + rot;
      float rr = sqrt((fi + 0.5) / float(SSAO_SAMPLES)) * uRadius;
      vec2 dir = vec2(cos(ang), sin(ang));
      vec3 S = P + (T * dir.x + B * dir.y + N * 0.42) * rr;
      vec4 off = uProj * vec4(S, 1.0);
      vec2 suv = off.xy / off.w * 0.5 + 0.5;
      if (suv.x < 0.001 || suv.x > 0.999 || suv.y < 0.001 || suv.y > 0.999) continue;
      float sd = texture2D(tDepth, suv).x;
      if (sd > 0.9995) continue;
      vec3 Sp = viewPos(suv, sd);
      float rangeCheck = smoothstep(0.0, 1.0, uRadius / max(0.0001, abs(P.z - Sp.z)));
      occ += step(uBias, Sp.z - S.z) * rangeCheck;
    }
    float ao = 1.0 - (occ / float(SSAO_SAMPLES)) * uIntensity;
    ao = pow(clamp(ao, 0.0, 1.0), 1.35);
    gl_FragColor = vec4(ao, ao, ao, 1.0);
  }
`;

const BLUR_FS = /* glsl */`
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D tSrc;
  uniform vec2 uDir;       // texel-sized direction
  uniform float uRadius;
  void main(){
    vec3 sum = vec3(0.0);
    float wsum = 0.0;
    for (int i = -6; i <= 6; i++){
      float fi = float(i);
      float w = exp(-fi*fi / 18.0);
      sum += texture2D(tSrc, vUv + uDir * fi * uRadius).rgb * w;
      wsum += w;
    }
    gl_FragColor = vec4(sum / wsum, 1.0);
  }
`;

const BRIGHT_FS = /* glsl */`
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D tScene, tWeapon;
  uniform float uThreshold, uKnee;
  void main(){
    vec3 w = texture2D(tWeapon, vUv).rgb;
    float wa = texture2D(tWeapon, vUv).a;
    vec3 c = mix(texture2D(tScene, vUv).rgb, w, wa);
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float soft = clamp(l - uThreshold + uKnee, 0.0, 2.0 * uKnee);
    soft = soft * soft / (4.0 * uKnee + 0.0001);
    float contrib = max(soft, l - uThreshold) / max(l, 0.0001);
    gl_FragColor = vec4(c * contrib, 1.0);
  }
`;

// Depth-occlusion light shafts. March toward the sun in screen space and
// accumulate only where the depth buffer says "sky". This is continuous, so
// it cannot produce the beaded streaks of a naive radial bright-buffer blur.
const GOD_FS = /* glsl */`
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D tDepth;
  uniform vec2 uSun;
  uniform float uDensity, uDecay, uWeight, uVisible;
  void main(){
    vec2 delta = (vUv - uSun) * uDensity / float(GOD_SAMPLES);
    vec2 uv = vUv;
    float decay = 1.0;
    float acc = 0.0;
    float jitter = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233))) * 43758.5453);
    uv -= delta * jitter;
    for (int i = 0; i < GOD_SAMPLES; i++){
      uv -= delta;
      float d = texture2D(tDepth, clamp(uv, 0.0, 1.0)).x;
      acc += step(0.9992, d) * decay;      // sky = unoccluded
      decay *= uDecay;
    }
    acc /= float(GOD_SAMPLES);
    float falloff = exp(-distance(vUv, uSun) * 2.9);
    float v = acc * falloff * uWeight * uVisible;
    gl_FragColor = vec4(vec3(v), 1.0);
  }
`;

const COMPOSITE_FS = /* glsl */`
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D tScene, tWeapon, tAO, tBloom, tGod;
  uniform float uExposure, uBloomStr, uGodStr, uAOStr, uSaturation, uGamma;
  uniform vec3 uGodTint;

  vec3 ACES(vec3 x){
    const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }
  vec3 lin2srgb(vec3 c){
    c = clamp(c, 0.0, 1.0);
    return mix(c * 12.92, 1.055 * pow(c, vec3(1.0/2.4)) - 0.055, step(vec3(0.0031308), c));
  }
  void main(){
    float ao = mix(1.0, texture2D(tAO, vUv).r, uAOStr);
    vec3 world = texture2D(tScene, vUv).rgb * ao;
    vec4 wp = texture2D(tWeapon, vUv);
    vec3 hdr = mix(world, wp.rgb, wp.a);
    hdr += texture2D(tBloom, vUv).rgb * uBloomStr;
    hdr += texture2D(tGod, vUv).rgb * uGodTint * uGodStr;

    vec3 col = ACES(hdr * uExposure);
    // 暗部提亮 / 伽马曲线（让阴影与掩体轮廓清晰通透）
    col = pow(max(col, vec3(0.0)), vec3(1.0 / max(0.5, uGamma)));
    // restrained split-tone: cool shadows, faintly warm highlights
    float l = dot(col, vec3(0.2126,0.7152,0.0722));
    col = mix(vec3(l), col, uSaturation);
    col += vec3(-0.006, 0.002, 0.014) * (1.0 - l);
    col += vec3(0.013, 0.004, -0.008) * l;
    col = clamp(col, 0.0, 1.0);
    gl_FragColor = vec4(lin2srgb(col), 1.0);
  }
`;

const PRESENT_FS = /* glsl */`
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D tSrc;
  uniform vec2 uRes;
  uniform float uTime, uCA, uVignette, uGrain, uFade;

  float luma(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
  float rnd(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }

  void main(){
    vec2 px = 1.0 / uRes;
    // --- FXAA (console-quality luma edge filter) ---
    vec3 rgbNW = texture2D(tSrc, vUv + vec2(-1.0,-1.0)*px).rgb;
    vec3 rgbNE = texture2D(tSrc, vUv + vec2( 1.0,-1.0)*px).rgb;
    vec3 rgbSW = texture2D(tSrc, vUv + vec2(-1.0, 1.0)*px).rgb;
    vec3 rgbSE = texture2D(tSrc, vUv + vec2( 1.0, 1.0)*px).rgb;
    vec3 rgbM  = texture2D(tSrc, vUv).rgb;
    float lNW=luma(rgbNW), lNE=luma(rgbNE), lSW=luma(rgbSW), lSE=luma(rgbSE), lM=luma(rgbM);
    float lMin = min(lM, min(min(lNW,lNE), min(lSW,lSE)));
    float lMax = max(lM, max(max(lNW,lNE), max(lSW,lSE)));
    vec2 dir = vec2(-((lNW+lNE)-(lSW+lSE)), ((lNW+lSW)-(lNE+lSE)));
    float dirReduce = max((lNW+lNE+lSW+lSE)*0.25*(1.0/8.0), 1.0/128.0);
    float rcp = 1.0 / (min(abs(dir.x),abs(dir.y)) + dirReduce);
    dir = clamp(dir * rcp, -8.0, 8.0) * px;
    vec3 A = 0.5*(texture2D(tSrc, vUv + dir*(1.0/3.0-0.5)).rgb + texture2D(tSrc, vUv + dir*(2.0/3.0-0.5)).rgb);
    vec3 B = A*0.5 + 0.25*(texture2D(tSrc, vUv + dir*-0.5).rgb + texture2D(tSrc, vUv + dir*0.5).rgb);
    float lB = luma(B);
    vec3 col = (lB < lMin || lB > lMax) ? A : B;

    // --- chromatic aberration (radial, subtle) ---
    vec2 off = (vUv - 0.5) * uCA;
    col.r = texture2D(tSrc, vUv + off).r * 0.35 + col.r * 0.65;
    col.b = texture2D(tSrc, vUv - off).b * 0.35 + col.b * 0.65;

    // --- vignette ---
    vec2 q = vUv * (1.0 - vUv.yx);
    float vig = pow(clamp(q.x * q.y * 17.0, 0.0, 1.0), 0.28);
    col *= mix(1.0, vig, uVignette);

    // --- film grain + slight highlight bloom of grain ---
    float g = rnd(vUv * uRes + fract(uTime) * 137.0) - 0.5;
    col += g * uGrain * (0.55 + 0.45 * (1.0 - luma(col)));
    col *= uFade;
    gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  }
`;

function rt(w, h, opts = {}) {
  const t = new THREE.WebGLRenderTarget(Math.max(2, w | 0), Math.max(2, h | 0), {
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat, type: THREE.UnsignedByteType,
    depthBuffer: false, stencilBuffer: false, ...opts
  });
  t.texture.colorSpace = THREE.NoColorSpace;
  return t;
}

export class PostFX {
  constructor(renderer, scene, camera, weaponScene, weaponCamera) {
    this.r = renderer; this.scene = scene; this.camera = camera;
    this.weaponScene = weaponScene; this.weaponCamera = weaponCamera;
    this.quadScene = new THREE.Scene();
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);

    const sm = (fs, uniforms, defines = {}) => new THREE.ShaderMaterial({
      vertexShader: QUAD_VS, fragmentShader: fs, uniforms, defines,
      depthTest: false, depthWrite: false, blending: THREE.NoBlending
    });

    this.mSSAO = sm(SSAO_FS, {
      tDepth: { value: null }, uProj: { value: new THREE.Matrix4() },
      uProjInv: { value: new THREE.Matrix4() }, uRes: { value: new THREE.Vector2() },
      uRadius: { value: .62 }, uBias: { value: .022 }, uIntensity: { value: 1.55 },
      uTime: { value: 0 }
    }, { SSAO_SAMPLES: 16 });
    this.mSSAO.extensions = { derivatives: true };

    this.mBlur = sm(BLUR_FS, {
      tSrc: { value: null }, uDir: { value: new THREE.Vector2() }, uRadius: { value: 1 }
    });
    this.mBright = sm(BRIGHT_FS, {
      tScene: { value: null }, tWeapon: { value: null },
      uThreshold: { value: 1.18 }, uKnee: { value: .34 }
    });
    this.mGod = sm(GOD_FS, {
      tDepth: { value: null }, uSun: { value: new THREE.Vector2(.5, .5) },
      uDensity: { value: .92 }, uDecay: { value: .972 }, uWeight: { value: 1.0 },
      uVisible: { value: 0 }
    }, { GOD_SAMPLES: 32 });
    this.mComposite = sm(COMPOSITE_FS, {
      tScene: { value: null }, tWeapon: { value: null }, tAO: { value: null },
      tBloom: { value: null }, tGod: { value: null },
      uExposure: { value: 1.35 }, uBloomStr: { value: .26 }, uGodStr: { value: .14 },
      uAOStr: { value: 1 }, uSaturation: { value: 1.08 }, uGamma: { value: 1.15 },
      uGodTint: { value: new THREE.Color(1.0, .87, .70) }
    });
    this.mPresent = sm(PRESENT_FS, {
      tSrc: { value: null }, uRes: { value: new THREE.Vector2() },
      uTime: { value: 0 }, uCA: { value: .0013 }, uVignette: { value: .22 },
      uGrain: { value: .012 }, uFade: { value: 1 }
    });

    this.sun = new THREE.Vector3(0, 1, 0);
    this._sunNDC = new THREE.Vector3();
    this.quality = 'high';
    this.baseExposure = 1.35;
    this.punchCA = 0; this.punchExp = 0;
    this.resize();
  }

  /** 运行时调整玩家自定义画面参数（曝光亮度 / 暗部提亮 / 暗角） */
  setVisuals({ brightness, shadowLift, vignette } = {}) {
    if (Number.isFinite(brightness)) {
      this.baseExposure = Math.min(2.4, Math.max(0.6, Number(brightness)));
      this.mComposite.uniforms.uExposure.value = this.baseExposure + this.punchExp;
    }
    if (Number.isFinite(shadowLift)) {
      this.mComposite.uniforms.uGamma.value = Math.min(1.8, Math.max(0.7, Number(shadowLift)));
    }
    if (Number.isFinite(vignette)) {
      this.mPresent.uniforms.uVignette.value = Math.min(0.9, Math.max(0, Number(vignette)));
    }
  }

  /** 爆炸 / EMP / 重创瞬间的电影级色差与曝光冲击反馈 */
  pulsePunch(ca = .008, exp = .28) {
    this.punchCA = Math.max(this.punchCA, ca);
    this.punchExp = Math.max(this.punchExp, exp);
  }

  setQuality(q) {
    this.quality = q;
    const defs = { low: 6, high: 10, ultra: 16 }[q] ?? 10;
    this.mSSAO.defines.SSAO_SAMPLES = defs;
    this.mSSAO.needsUpdate = true;
    this.mGod.defines.GOD_SAMPLES = q === 'low' ? 12 : q === 'ultra' ? 32 : 20;
    this.mGod.needsUpdate = true;
    this.mComposite.uniforms.uAOStr.value = q === 'low' ? 0 : 1;
    this.mPresent.uniforms.uGrain.value = q === 'low' ? .010 : .014;
    this.resize();
  }

  resize() {
    const size = this.r.getDrawingBufferSize(new THREE.Vector2());
    const W = size.x, H = size.y;
    this.W = W; this.H = H;
    const halfW = Math.ceil(W / 2), halfH = Math.ceil(H / 2);
    const qW = Math.ceil(W / 4), qH = Math.ceil(H / 4);
    this.disposeTargets();

    this.sceneRT = rt(W, H, { type: THREE.HalfFloatType, depthBuffer: true });
    this.sceneRT.depthTexture = new THREE.DepthTexture(W, H, THREE.UnsignedIntType);
    this.sceneRT.depthTexture.format = THREE.DepthFormat;
    this.sceneRT.depthTexture.type = THREE.UnsignedIntType;

    // 取消高开销 4x MSAA HalfFloat RT，交由末尾 FXAA 统一抗锯齿，显著提升帧率稳定性
    this.weaponRT = rt(W, H, { type: THREE.HalfFloatType, depthBuffer: true });
    this.aoRT = rt(halfW, halfH);
    this.aoTmp = rt(halfW, halfH);
    this.brightRT = rt(qW, qH, { type: THREE.HalfFloatType });
    this.blurA = rt(qW, qH, { type: THREE.HalfFloatType });
    this.blurB = rt(qW, qH, { type: THREE.HalfFloatType });
    this.godRT = rt(qW, qH, { type: THREE.HalfFloatType });
    this.ldrRT = rt(W, H);

    this.mSSAO.uniforms.uRes.value.set(halfW, halfH);
    this.mPresent.uniforms.uRes.value.set(W, H);
  }

  disposeTargets() {
    ['sceneRT','weaponRT','aoRT','aoTmp','brightRT','blurA','blurB','godRT','ldrRT']
      .forEach(k => { if (this[k]) { this[k].dispose(); this[k] = null; } });
  }

  blit(mat, target) {
    this.quad.material = mat;
    this.r.setRenderTarget(target || null);
    this.r.clear();
    this.r.render(this.quadScene, this.quadCam);
  }

  render(time, sunVisible = 1) {
    const r = this.r, q = this.quality;

    // ---------- 1. world (HDR linear) ----------
    r.setRenderTarget(this.sceneRT);
    r.setClearColor(0x000000, 1); r.clear(true, true, true);
    r.render(this.scene, this.camera);

    // ---------- 2. weapon viewmodel in its own layer ----------
    r.setRenderTarget(this.weaponRT);
    r.setClearColor(0x000000, 0); r.clear(true, true, true);
    r.render(this.weaponScene, this.weaponCamera);
    r.setClearColor(0x000000, 1);

    // ---------- 3. SSAO ----------
    if (q !== 'low') {
      const u = this.mSSAO.uniforms;
      u.tDepth.value = this.sceneRT.depthTexture;
      u.uProj.value.copy(this.camera.projectionMatrix);
      u.uProjInv.value.copy(this.camera.projectionMatrixInverse);
      u.uTime.value = time;
      this.blit(this.mSSAO, this.aoRT);
      this.mBlur.uniforms.tSrc.value = this.aoRT.texture;
      this.mBlur.uniforms.uDir.value.set(1 / this.aoRT.width, 0);
      this.mBlur.uniforms.uRadius.value = 1.1;
      this.blit(this.mBlur, this.aoTmp);
      this.mBlur.uniforms.tSrc.value = this.aoTmp.texture;
      this.mBlur.uniforms.uDir.value.set(0, 1 / this.aoRT.height);
      this.blit(this.mBlur, this.aoRT);
    }

    // ---------- 4. HDR bright pass ----------
    this.mBright.uniforms.tScene.value = this.sceneRT.texture;
    this.mBright.uniforms.tWeapon.value = this.weaponRT.texture;
    this.blit(this.mBright, this.brightRT);

    // ---------- 5. bloom: separable gaussian rounds ----------
    let src = this.brightRT, dstA = this.blurA, dstB = this.blurB;
    const bloomRounds = q === 'ultra' ? 2 : 1;
    for (let i = 0; i < bloomRounds; i++) {
      const rad = i === 0 ? .75 : 1.15;
      this.mBlur.uniforms.tSrc.value = src.texture;
      this.mBlur.uniforms.uDir.value.set(1 / dstA.width, 0);
      this.mBlur.uniforms.uRadius.value = rad;
      this.blit(this.mBlur, dstA);
      this.mBlur.uniforms.tSrc.value = dstA.texture;
      this.mBlur.uniforms.uDir.value.set(0, 1 / dstA.height);
      this.mBlur.uniforms.uRadius.value = rad;
      this.blit(this.mBlur, dstB);
      src = dstB;
    }
    this.bloomTex = src.texture;

    // ---------- 6. volumetric god rays ----------
    const sunNDC = this._sunNDC.copy(this.sun).project(this.camera);
    const sx = sunNDC.x * .5 + .5, sy = sunNDC.y * .5 + .5;
    const onScreen = sunNDC.z < 1 && sx > -.35 && sx < 1.35 && sy > -.35 && sy < 1.35;
    this.mGod.uniforms.uSun.value.set(sx, sy);
    this.mGod.uniforms.uVisible.value = onScreen ? sunVisible : 0;
    this.mGod.uniforms.tDepth.value = this.sceneRT.depthTexture;
    this.blit(this.mGod, this.godRT);

    // ---------- 7. HDR composite -> LDR sRGB ----------
    this.punchCA *= .88; this.punchExp *= .88;
    const c = this.mComposite.uniforms;
    c.uExposure.value = this.baseExposure + this.punchExp;
    c.tScene.value = this.sceneRT.texture;
    c.tWeapon.value = this.weaponRT.texture;
    c.tAO.value = this.aoRT.texture;
    c.tBloom.value = this.bloomTex;
    c.tGod.value = this.godRT.texture;
    c.uBloomStr.value = q === 'low' ? .20 : .28;
    c.uGodStr.value = q === 'low' ? .09 : .15;
    this.blit(this.mComposite, this.ldrRT);

    // ---------- 8. present ----------
    this.mPresent.uniforms.tSrc.value = this.ldrRT.texture;
    this.mPresent.uniforms.uTime.value = time;
    this.mPresent.uniforms.uCA.value = .0013 + this.punchCA;
    this.blit(this.mPresent, null);
  }
}
