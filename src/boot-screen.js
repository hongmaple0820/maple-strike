/* ------------------------------------------------------------------
   开机加载屏（Boot Screen）
   ---------------------------------------------------------------
   目标：进入大厅前给一段「有信息、可跳过、不闪烁」的开场。

   设计要点
   1. 最短停留 minDuration（默认 5000ms）：即使资源秒就绪也不会一闪而过。
   2. 进度 = min(真实阶段进度, 时间轴进度)，所以永远匀速推进，
      不会出现「99% 卡死」也不会「瞬间拉满」。
   3. 骨架屏复刻大厅结构（顶栏 / 标题 / 按键网格 / 军械条 / 部署键），
      淡出时与真实大厅交叉过渡，视觉上像"骨架长出内容"。
   4. 跳过：资源已就绪 → 立即收尾；仍在装配 → 提示并等装配完再收尾，
      不假装跳过（那样只会进到一个没准备好的画面）。
   5. 收尾前先做一帧热身渲染，避免淡出瞬间露出黑屏。
------------------------------------------------------------------ */
import { t } from './ui/zh.js';

/** 阶段权重之和固定为 100，改权重必须保持总和不变 */
const STAGES = [
  { id: 'renderer', key: 'bootStageRenderer', weight: 12 },
  { id: 'materials', key: 'bootStageMaterials', weight: 14 },
  { id: 'world', key: 'bootStageWorld', weight: 24 },
  { id: 'post', key: 'bootStagePost', weight: 14 },
  { id: 'actors', key: 'bootStageActors', weight: 16 },
  { id: 'net', key: 'bootStageNet', weight: 12 },
  { id: 'ready', key: 'bootStageReady', weight: 8 }
];

const FADE_MS = 460;

export class BootScreen {
  constructor({ minDuration = 5000 } = {}) {
    this.minDuration = Math.max(0, minDuration);
    this.root = document.getElementById('bootOverlay');
    this.barFill = document.getElementById('boBarFill');
    this.pctText = document.getElementById('boPct');
    this.ring = document.getElementById('boRing');
    this.label = document.getElementById('boStage');
    this.elapsedText = document.getElementById('boElapsed');
    this.hintText = document.getElementById('boHint');
    this.skipBtn = document.getElementById('boSkip');
    this.stepList = document.getElementById('boSteps');
    this.failBox = document.getElementById('boFail');
    this.failMsg = document.getElementById('boFailMsg');
    this.skeleton = document.getElementById('boSkeleton');

    this.real = 0;          // 真实阶段进度
    this.shown = 0;         // 显示进度（缓动后）
    this.t0 = 0;
    this.lastTick = 0;
    this.started = false;
    this.finished = false;
    this.failed = false;
    this.skipRequested = false;
    this.doneSet = new Set();
    this.current = null;

    if (!this.root) return;

    this._buildSteps();
    this._bindSkip();
    if (this.hintText) this.hintText.textContent = t('bootHintPace', { n: Math.round(this.minDuration / 1000) });
    this.start();
  }

  /* ---------------- 生命周期 ---------------- */

  start() {
    if (!this.root || this.started || this.finished) return;
    this.started = true;
    this.t0 = performance.now();
    this.lastTick = this.t0;
    this._tick();
  }

  /** 进入某个阶段：之前所有阶段标记完成，当前阶段显示为进行中 */
  setStage(id) {
    if (!this.root || this.finished) return;
    const idx = STAGES.findIndex((s) => s.id === id);
    if (idx < 0) return;
    if (!this.started) this.start();
    for (let i = 0; i < idx; i++) this.doneSet.add(STAGES[i].id);
    this.current = id;
    this.real = Math.max(this.real, this._cum(idx) + STAGES[idx].weight * 0.3);
    if (this.label) this.label.textContent = t(STAGES[idx].key);
    this._syncSteps();
  }

  /** 标记某阶段已完成 */
  done(id) {
    if (!this.root || this.finished) return;
    const idx = STAGES.findIndex((s) => s.id === id);
    if (idx < 0) return;
    this.doneSet.add(id);
    this.real = Math.max(this.real, this._cum(idx + 1));
    this._syncSteps();
  }

  /** 跳过：已就绪立即收尾；未就绪则提示并等装配完成 */
  skip() {
    if (!this.root || this.finished || this.failed) return;
    this.skipRequested = true;
    this.real = 100;
    if (this.label) {
      this.label.textContent = this._assetsReady() ? t('bootSkipNow') : t('bootSkipQueued');
    }
    if (this._resolveSkip) this._resolveSkip();
  }

  /** 失败：停在加载屏给出原因与重试，不静默进入半成品画面 */
  fail(message) {
    if (!this.root || this.finished) return;
    this.failed = true;
    this._setBusy(false);
    if (this.label) this.label.textContent = t('bootFailed');
    if (this.failBox) {
      this.failBox.hidden = false;
      if (this.failMsg) this.failMsg.textContent = String(message || '');
      const retry = this.failBox.querySelector('[data-retry]');
      if (retry) retry.onclick = () => location.reload();
    }
    if (this.skeleton) this.skeleton.style.opacity = '0.25';
  }

  /**
   * 收尾：等满最短时长 → 进度收满 → 热身渲染 → 交叉淡出。
   * resolve 发生在淡出「开始」时，调用方可以立刻启动渲染循环，
   * 让 3D 画面在遮罩褪去的过程中显影。
   * @param {() => void} [warmup] 淡出前执行的同步渲染（出一帧，避免黑屏）
   */
  async finish(warmup) {
    if (!this.root || this.failed) return;
    if (!this.started) this.start();

    this.setStage('ready');
    this.done('ready');
    this.real = 100;

    const remain = Math.max(0, this.minDuration - (performance.now() - this.t0));
    if (remain > 0) {
      await Promise.race([
        new Promise((r) => setTimeout(r, remain)),
        new Promise((r) => { this._resolveSkip = r; })
      ]);
    }

    // 让进度条自然收满（跳过时直接给满）
    const tStart = performance.now();
    while (!this.skipRequested && this.shown < 99.4 && performance.now() - tStart < 420) {
      await new Promise((r) => requestAnimationFrame(r));
    }
    this.shown = 100;
    this._paint();

    if (typeof warmup === 'function') {
      try { warmup(); } catch (_) { /* 热身失败不影响进场 */ }
    }
    this._playExit();
  }

  /* ---------------- 内部：进度 ---------------- */

  _cum(n) {
    let sum = 0;
    for (let i = 0; i < n && i < STAGES.length; i++) sum += STAGES[i].weight;
    return sum;
  }

  _assetsReady() {
    return this.doneSet.has('actors') && this.doneSet.has('net');
  }

  _tick() {
    if (!this.root || this.finished) return;
    const now = performance.now();
    const elapsed = now - this.t0;
    const dt = Math.min(0.05, Math.max(0, (now - this.lastTick) / 1000));
    this.lastTick = now;

    // 时间轴上限：保证进度不会跑得比"至少 5 秒"更快
    const paceCap = this.minDuration > 0 ? (elapsed / this.minDuration) * 100 : 100;
    const cap = this.failed ? this.shown : (this.skipRequested ? 100 : Math.min(100, paceCap));
    const target = Math.min(this.real, cap);

    if (target > this.shown) {
      // 指数缓动 + 最低斜率，弱机掉帧时也不会看起来像卡住
      const k = Math.min(1, dt * 7);
      this.shown += (target - this.shown) * k;
      if (target - this.shown < 0.15) this.shown = target;
    } else if (target < this.shown) {
      this.shown = target;
    }

    this._paint(elapsed);
    this._raf = requestAnimationFrame(() => this._tick());
  }

  _paint(elapsed) {
    const p = Math.max(0, Math.min(100, this.shown));
    if (this.barFill) this.barFill.style.width = p.toFixed(2) + '%';
    if (this.pctText) this.pctText.textContent = String(Math.floor(p + 1e-6));
    if (this.ring) this.ring.style.strokeDashoffset = (251.3 * (1 - p / 100)).toFixed(1);
    if (this.elapsedText && elapsed !== undefined) this.elapsedText.textContent = (elapsed / 1000).toFixed(1) + 's';
    const pctRounded = Math.floor(p + 1e-6);
    if (this.root) this.root.setAttribute('aria-valuenow', String(pctRounded));
  }

  _setBusy(on) {
    if (this.root) this.root.classList.toggle('is-fail', !on);
  }

  /* ---------------- 内部：DOM ---------------- */

  _buildSteps() {
    if (!this.stepList) return;
    this.stepList.innerHTML = STAGES.map(
      (s) => `<li data-bstep="${s.id}"><span>${t(s.key)}</span></li>`
    ).join('');
    this._stepEls = Array.from(this.stepList.querySelectorAll('[data-bstep]'));
  }

  _syncSteps() {
    if (!this._stepEls) return;
    for (const el of this._stepEls) {
      const id = el.dataset.bstep;
      const done = this.doneSet.has(id);
      const on = this.current === id && !done;
      el.classList.toggle('done', done);
      el.classList.toggle('on', on);
      if (!done && !on) el.classList.remove('on');
    }
  }

  _bindSkip() {
    if (!this.skipBtn) return;
    this.skipBtn.textContent = t('bootSkip');
    const kbd = document.createElement('kbd');
    kbd.textContent = 'ESC';
    this.skipBtn.appendChild(kbd);
    this.skipBtn.addEventListener('click', (e) => { e.stopPropagation(); this.skip(); });

    // 点遮罩空白处 / ESC / 空格 都能跳过（鼠标锁定时也能操作）
    this._onKey = (e) => {
      if (this.finished) return;
      if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') { this.skip(); }
    };
    this._onClick = (e) => {
      if (this.finished || !this.root) return;
      if (e.target === this.root || e.target.classList.contains('bo-wrap')) this.skip();
    };
    document.addEventListener('keydown', this._onKey);
    this.root.addEventListener('click', this._onClick);
  }

  _playExit() {
    if (this.finished || !this.root) return;
    this.finished = true;
    if (this._raf) cancelAnimationFrame(this._raf);

    const lobby = document.getElementById('bootscreen');
    if (lobby && !this.failed) lobby.classList.add('bo-reveal');

    this.root.classList.add('is-out');
    if (this._onKey) document.removeEventListener('keydown', this._onKey);
    if (this._onClick && this.root) this.root.removeEventListener('click', this._onClick);

    // 过渡结束再摘除，避免它继续参与布局与命中测试
    setTimeout(() => {
      if (!this.root) return;
      this.root.style.display = 'none';
      this.root.setAttribute('aria-hidden', 'true');
      this.root.remove();
      this.root = null;
    }, FADE_MS + 60);
  }
}

export { STAGES as BOOT_STAGES };
