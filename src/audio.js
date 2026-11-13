/* Fully synthesized sound. No files, no network, no licences. */

export class AudioEngine {
  constructor() { this.ready = false; this.muted = false; }

  init() {
    if (this.ready) return;
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    const ctx = this.ctx = new C();
    this.master = ctx.createGain(); this.master.gain.value = .55;
    this.master.connect(ctx.destination);

    // gentle bus compression so gunfire doesn't clip
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 22; comp.ratio.value = 5;
    comp.attack.value = .003; comp.release.value = .22;
    comp.connect(this.master);
    this.bus = comp;

    // algorithmic room reverb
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

  gunshot() {
    if (!this.ready || this.muted) return;
    const v = .92 + Math.random() * .16;
    this.noise(.075, .48 * v, 'highpass', 1500, .7, this.bus);
    this.noise(.20, .30 * v, 'bandpass', 420, .8, this.send);
    this.tone(150, 42, .17, .55 * v, 'sine', this.bus);
    this.tone(980, 210, .045, .16 * v, 'square', this.bus);
    this.noise(.42, .075, 'lowpass', 900, .6, this.send, .015);
    this.tone(58, 32, .30, .18, 'sine', this.bus, .01);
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

  impact(metal = false) {
    if (!this.ready || this.muted) return;
    if (metal) {
      this.tone(1900 + Math.random() * 900, 700, .16, .075, 'triangle', this.send);
      this.noise(.06, .06, 'highpass', 3000);
    } else {
      this.noise(.10, .10, 'bandpass', 700 + Math.random() * 500, 1.1, this.send);
      this.tone(160, 70, .08, .05, 'sine');
    }
  }

  hitConfirm(kill = false) {
    if (!this.ready || this.muted) return;
    this.tone(kill ? 1250 : 900, kill ? 760 : 700, .055, .085, 'sine');
    if (kill) this.tone(1700, 1100, .10, .055, 'sine', null, .05);
  }

  enemyShot() {
    if (!this.ready || this.muted) return;
    this.tone(1300, 240, .18, .075, 'sawtooth', this.send);
    this.noise(.10, .055, 'bandpass', 2400, 3, this.bus);
  }

  explosion() {
    if (!this.ready || this.muted) return;
    this.noise(.55, .40, 'lowpass', 700, .8, this.bus);
    this.noise(.9, .20, 'lowpass', 300, .7, this.send, .02);
    this.tone(95, 28, .62, .42, 'sine', this.bus);
    this.tone(220, 60, .22, .11, 'sawtooth', this.bus);
  }

  hurt() {
    if (!this.ready || this.muted) return;
    this.tone(190, 70, .28, .15, 'sawtooth', this.bus);
    this.noise(.22, .10, 'lowpass', 550, .7, this.bus);
  }

  ui() { this.tone(760, 620, .05, .045, 'sine'); }

  startAmbience() {
    const c = this.ctx;
    // distant wind / ventilation
    const src = c.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 240; f.Q.value = .4;
    const g = c.createGain(); g.gain.value = .045;
    src.connect(f); f.connect(g); g.connect(this.bus); src.start();
    // low electrical hum
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = 51;
    const o2 = c.createOscillator(); o2.type = 'sine'; o2.frequency.value = 102.5;
    const hg = c.createGain(); hg.gain.value = .012;
    o.connect(hg); o2.connect(hg); hg.connect(this.bus); o.start(); o2.start();
    this.amb = g;
  }
}
