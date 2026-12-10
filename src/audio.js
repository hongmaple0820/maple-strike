import * as THREE from 'three';

/* Fully synthesized sound. No files, no network, no licences.
   v3: HRTF 3D 空间音效（听声辨位）· 武器差异化枪声 · 主音量 / 静音 */

const GUNS = {
  mk18: { hp: 1500, body: 420, thump: 150, gain: 1, tail: 1 },
  mp7: { hp: 2200, body: 600, thump: 190, gain: .78, tail: .75 },
  m24: { hp: 900, body: 300, thump: 92, gain: 1.35, tail: 1.7 },
  m870: { hp: 700, body: 240, thump: 78, gain: 1.42, tail: 1.35 }
};
const _f = new THREE.Vector3(), _u = new THREE.Vector3();

export class AudioEngine {
  constructor() {
    this.ready = false; this.muted = false;
    this.volume = .8; this.sfxVolume = .9; this.ambienceVolume = .45;
  }

  init() {
    if (this.ready) return;
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    const ctx = this.ctx = new C();
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : this.volume * .78;
    this.master.connect(ctx.destination);

    this.sfxGain = ctx.createGain();
    this.sfxGain.gain.value = this.sfxVolume;
    this.sfxGain.connect(this.master);

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 22; comp.ratio.value = 5;
    comp.attack.value = .003; comp.release.value = .22;
    comp.connect(this.sfxGain);
    this.bus = comp;

    const len = Math.floor(ctx.sampleRate * 1.15);
    const imp = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = imp.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 3.1) * (i < 220 ? i / 220 : 1);
      }
    }
    this.reverb = ctx.createConvolver(); this.reverb.buffer = imp;
    const rg = ctx.createGain(); rg.gain.value = .30;
    this.reverb.connect(rg); rg.connect(this.bus);
    this.send = ctx.createGain(); this.send.gain.value = 1;
    this.send.connect(this.reverb);

    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const nd = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    this.startAmbience();
    this.ready = true;
  }

  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }
  get t() { return this.ctx.currentTime; }

  setVolume(v, muted) {
    this.volume = Math.max(0, Math.min(1, Number(v) || 0));
    this.muted = !!muted;
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume * .78, this.ctx.currentTime, .04);
  }

  setMix({ volume, sfxVolume, ambienceVolume, muted } = {}) {
    if (volume !== undefined) this.volume = Math.max(0, Math.min(1, Number(volume) || 0));
    if (sfxVolume !== undefined) this.sfxVolume = Math.max(0, Math.min(1, Number(sfxVolume) || 0));
    if (ambienceVolume !== undefined) this.ambienceVolume = Math.max(0, Math.min(1, Number(ambienceVolume) || 0));
    if (muted !== undefined) this.muted = !!muted;
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume * .78, now, .04);
    if (this.sfxGain) this.sfxGain.gain.setTargetAtTime(this.sfxVolume, now, .04);
    if (this.amb) this.amb.gain.setTargetAtTime(.045 * this.ambienceVolume, now, .05);
    if (this.humGain) this.humGain.gain.setTargetAtTime(.012 * this.ambienceVolume, now, .05);
  }

  /** 每帧同步听者（相机）位姿，HRTF 靠它把声源放到正确方位。 */
  setListener(cam) {
    if (!this.ready) return;
    const L = this.ctx.listener, p = cam.position;
    _f.set(0, 0, -1).applyQuaternion(cam.quaternion);
    _u.set(0, 1, 0).applyQuaternion(cam.quaternion);
    if (L.positionX) {
      L.positionX.value = p.x; L.positionY.value = p.y; L.positionZ.value = p.z;
      L.forwardX.value = _f.x; L.forwardY.value = _f.y; L.forwardZ.value = _f.z;
      L.upX.value = _u.x; L.upY.value = _u.y; L.upZ.value = _u.z;
    } else {
      L.setPosition(p.x, p.y, p.z);
      L.setOrientation(_f.x, _f.y, _f.z, _u.x, _u.y, _u.z);
    }
  }

  /** 为一次性声源创建 HRTF 声像；返回可作为 dest 的节点。 */
  spatial(pos, reverb = true) {
    if (!pos || !this.ready || this.muted) return null;
    const p = this.ctx.createPanner();
    p.panningModel = 'HRTF'; p.distanceModel = 'inverse';
    p.refDistance = 2.2; p.maxDistance = 80; p.rolloffFactor = 1.05;
    if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; }
    else p.setPosition(pos.x, pos.y, pos.z);
    p.connect(this.bus);
    if (reverb) p.connect(this.send);
    return p;
  }

  noise(dur, gain, filterType, freq, q = 1, dest = null, when = 0) {
    if (!this.ready) return;
    const c = this.ctx, t = this.t + when;
    const src = c.createBufferSource(); src.buffer = this.noiseBuf;
    src.loop = true; src.playbackRate.value = .8 + Math.random() * .4;
    const f = c.createBiquadFilter(); f.type = filterType; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(.0002, gain), t + .002);
    g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(dest || this.bus);
    src.start(t); src.stop(t + dur + .02);
    return { src, f, g };
  }

  tone(freq, endFreq, dur, gain, type = 'sine', dest = null, when = 0) {
    if (!this.ready) return;
    const c = this.ctx, t = this.t + when;
    const o = c.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(.0002, gain), t + .004);
    g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g); g.connect(dest || this.bus);
    o.start(t); o.stop(t + dur + .02);
    return o;
  }

  gunshot(kind = 'mk18') {
    if (!this.ready || this.muted) return;
    const g = GUNS[kind] || GUNS.mk18;
    const v = (.92 + Math.random() * .16) * g.gain;
    this.noise(.075 * g.tail, .48 * v, 'highpass', g.hp, .7, this.bus);
    this.noise(.20 * g.tail, .30 * v, 'bandpass', g.body, .8, this.send);
    this.tone(g.thump, 42, .17 * g.tail, .55 * v, 'sine', this.bus);
    this.tone(980, 210, .045, .16 * v, 'square', this.bus);
    this.noise(.42 * g.tail, .075 * g.gain, 'lowpass', 900, .6, this.send, .015);
    this.tone(58, 32, .30 * g.tail, .18 * g.gain, 'sine', this.bus, .01);
    if (kind === 'm870') { this.noise(.06, .14, 'bandpass', 1400, 2, this.bus, .32); this.noise(.06, .14, 'bandpass', 1000, 2, this.bus, .45); }
    if (kind === 'm24') { this.noise(.05, .12, 'bandpass', 2000, 3, this.bus, .30); this.tone(420, 260, .05, .06, 'triangle', this.bus, .42); }
  }

  dryFire() { this.tone(1600, 500, .035, .09, 'square'); this.noise(.04, .06, 'highpass', 3000); }

  reload(stage) {
    if (!this.ready || this.muted) return;
    if (stage === 0) { this.noise(.05, .13, 'bandpass', 1800, 3); this.tone(320, 170, .07, .09, 'triangle'); }
    if (stage === 1) { this.noise(.07, .16, 'bandpass', 900, 2); this.tone(210, 120, .09, .10, 'triangle'); }
    if (stage === 2) { this.noise(.045, .18, 'highpass', 2600, 1); this.tone(520, 300, .05, .10, 'square'); }
  }

  footstep(sprint = false) {
    if (!this.ready || this.muted) return;
    const v = sprint ? 1.25 : .8;
    this.noise(.075, .075 * v, 'lowpass', 420 + Math.random() * 260, .8);
    this.tone(85 + Math.random() * 30, 45, .07, .045 * v, 'sine');
    if (Math.random() < .3) this.noise(.04, .022, 'highpass', 3200);
  }

  impact(metal = false, pos = null) {
    if (!this.ready || this.muted) return;
    const d = this.spatial(pos);
    if (metal) {
      this.tone(1900 + Math.random() * 900, 700, .16, .075, 'triangle', d || this.send);
      this.noise(.06, .06, 'highpass', 3000, 1, d);
    } else {
      this.noise(.10, .10, 'bandpass', 700 + Math.random() * 500, 1.1, d || this.send);
      this.tone(160, 70, .08, .05, 'sine', d);
    }
  }

  hitConfirm(kill = false) {
    if (!this.ready || this.muted) return;
    this.tone(kill ? 1250 : 900, kill ? 760 : 700, .055, .085, 'sine');
    if (kill) this.tone(1700, 1100, .10, .055, 'sine', null, .05);
  }

  enemyShot(pos = null) {
    if (!this.ready || this.muted) return;
    const d = this.spatial(pos);
    this.tone(1300, 240, .18, d ? .14 : .075, 'sawtooth', d || this.send);
    this.noise(.10, d ? .10 : .055, 'bandpass', 2400, 3, d || this.bus);
  }

  explosion(pos = null) {
    if (!this.ready || this.muted) return;
    const d = this.spatial(pos);
    this.noise(.55, .40, 'lowpass', 700, .8, d || this.bus);
    this.noise(.9, .20, 'lowpass', 300, .7, this.send, .02);
    this.tone(95, 28, .62, .42, 'sine', this.bus);
    this.tone(220, 60, .22, .11, 'sawtooth', d || this.bus);
  }

  emp(pos = null) {
    if (!this.ready || this.muted) return;
    const d = this.spatial(pos);
    this.tone(2600, 90, .7, .16, 'sawtooth', d || this.bus);
    this.tone(60, 30, .8, .3, 'sine', this.bus);
    this.noise(.5, .16, 'highpass', 3800, .7, d || this.send);
    for (let i = 0; i < 4; i++) this.noise(.03, .08, 'bandpass', 5000, 6, d || this.bus, .1 + i * .09);
  }

  supply() {
    if (!this.ready || this.muted) return;
    [660, 880, 1320].forEach((f, i) => this.tone(f, f * .98, .12, .07, 'sine', null, i * .07));
    this.noise(.08, .08, 'bandpass', 1600, 2, null, .02);
  }

  streak(n = 2) {
    if (!this.ready || this.muted) return;
    for (let i = 0; i < Math.min(4, n); i++) this.tone(900 + i * 220, 880 + i * 220, .09, .07, 'triangle', null, i * .06);
  }

  hurt() {
    if (!this.ready || this.muted) return;
    this.tone(190, 70, .28, .15, 'sawtooth', this.bus);
    this.noise(.22, .10, 'lowpass', 550, .7, this.bus);
  }

  ui() { this.tone(760, 620, .05, .045, 'sine'); }

  dodge(pos = null) {
    if (!this.ready || this.muted) return;
    const d = this.spatial(pos, false);
    this.noise(.16, d ? .11 : .06, 'bandpass', 1900, 2.2, d || this.bus);
    this.tone(420, 980, .14, d ? .07 : .04, 'triangle', d || this.bus);
  }

  shieldBreak(pos = null) {
    if (!this.ready || this.muted) return;
    const d = this.spatial(pos);
    this.tone(2400, 420, .28, .12, 'sawtooth', d || this.bus);
    this.noise(.22, .14, 'highpass', 3400, 1.4, d || this.send);
  }

  waveStart(isBoss = false) {
    if (!this.ready || this.muted) return;
    if (isBoss) {
      this.tone(110, 82, .45, .14, 'sawtooth', this.bus, 0);
      this.tone(165, 110, .45, .12, 'sawtooth', this.bus, .22);
      this.noise(.35, .08, 'lowpass', 600, 1, this.send, .05);
    } else {
      [520, 780, 1040].forEach((f, i) => this.tone(f, f * 1.02, .12, .065, 'triangle', this.bus, i * .08));
    }
  }

  gradeReveal(grade = 'B') {
    if (!this.ready || this.muted) return;
    const notes = (grade === 'S+' || grade === 'S')
      ? [523, 659, 784, 1046]
      : grade === 'A' ? [440, 554, 659] : [392, 494];
    notes.forEach((f, i) => this.tone(f, f, .18, .08, 'triangle', this.bus, i * .09));
  }

  startAmbience() {
    const c = this.ctx;
    const src = c.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 240; f.Q.value = .4;
    const g = c.createGain(); g.gain.value = .045 * this.ambienceVolume;
    src.connect(f); f.connect(g); g.connect(this.master); src.start();
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = 51;
    const o2 = c.createOscillator(); o2.type = 'sine'; o2.frequency.value = 102.5;
    const hg = c.createGain(); hg.gain.value = .012 * this.ambienceVolume;
    o.connect(hg); o2.connect(hg); hg.connect(this.master); o.start(); o2.start();
    this.amb = g;
    this.humGain = hg;
  }
}
