/* ------------------------------------------------------------------
   玩家设置：灵敏度 / FOV / 音量 / 显示项，持久化到 localStorage。
   默认值与 v2 手感逐项一致（灵敏度 1.0 = 0.00205 rad/px，FOV 74°）。
------------------------------------------------------------------ */

const KEY = 'maplestrike.settings.v1';

export const DEFAULTS = Object.freeze({
  sens: 1, adsMul: .85, invertY: false, fov: 74,
  volume: .8, muted: false, showFps: true, dmgNumbers: true,
  quality: null, difficulty: 'normal', stageId: 'stage1'
});

export function loadSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    const s = { ...DEFAULTS };
    for (const k of Object.keys(DEFAULTS)) if (k in raw && typeof raw[k] === typeof DEFAULTS[k]) s[k] = raw[k];
    if (['low', 'high', 'ultra'].includes(raw.quality)) s.quality = raw.quality;
    if (!['easy', 'normal', 'hard', 'nightmare'].includes(s.difficulty)) s.difficulty = 'normal';
    if (!['stage1', 'stage2', 'stage3', 'stage4', 'endless'].includes(s.stageId)) s.stageId = 'stage1';
    return s;
  } catch { return { ...DEFAULTS }; }
}

export function saveSettings(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (_) {}
}
