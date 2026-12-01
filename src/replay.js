/* ------------------------------------------------------------------
   3D 局内录像系统（10Hz 轻量关键帧录制 + 本地最近 3 场存档 + 自由视角回放）
   支持倍速播放（0.5x / 1x / 2x）、进度条拖动与 3 种观战机位切换。
------------------------------------------------------------------ */

const KEY = 'maplestrike.replays.v1';
const MAX_REPLAYS = 3;
const MAX_FRAMES = 900; // 最长 90 秒 @ 10Hz

const r2 = n => Math.round((Number(n) || 0) * 100) / 100;

export class ReplayRecorder {
  constructor() { this.reset(); }

  reset(meta = {}) {
    this.meta = {
      id: 'rep_' + Date.now().toString(36),
      ts: Date.now(),
      mapId: meta.mapId || 'section07',
      mode: meta.mode || 'engine',
      modeCn: meta.modeCn || '清剿战',
      opponent: meta.opponent || '对手',
      win: false, kills: 0, score: 0
    };
    this.frames = [];
    this.pendingEvents = [];
    this.acc = 0;
    this.recording = false;
  }

  start(meta) { this.reset(meta); this.recording = true; }

  event(type, data = {}) {
    if (!this.recording) return;
    this.pendingEvents.push({ type, ...data });
  }

  sample(dt, snap) {
    if (!this.recording) return;
    this.acc += dt;
    if (this.acc < .10) return;
    this.acc = 0;
    if (this.frames.length >= MAX_FRAMES) this.frames.shift();
    this.frames.push({
      t: r2(snap.t),
      p: [r2(snap.player.x), r2(snap.player.y), r2(snap.player.z), r2(snap.player.yaw), r2(snap.player.pitch), Math.round(snap.player.hp)],
      u: (snap.units || []).map(u => [u.id, u.team, r2(u.x), r2(u.y), r2(u.z), r2(u.yaw), Math.round(u.hp), u.alive ? 1 : 0]),
      ev: this.pendingEvents.splice(0)
    });
  }

  finish(summary = {}) {
    this.recording = false;
    Object.assign(this.meta, summary, { duration: r2(this.frames.length * .1) });
    if (this.frames.length < 3) return null;
    const data = { meta: this.meta, frames: this.frames };
    saveReplay(data);
    return data;
  }
}

export function loadReplays() {
  try {
    const arr = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}

export function saveReplay(rep) {
  try {
    const list = loadReplays().filter(x => x.meta?.id !== rep.meta.id);
    list.unshift(rep);
    while (list.length > MAX_REPLAYS) list.pop();
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch (_) {}
}
