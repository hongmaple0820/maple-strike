/* ------------------------------------------------------------------
   玩家设置：画面亮度 / 暗部提亮 / 暗角 / 准星 / 灵敏度 / FOV / 分轨音量 / 显示项
   持久化到 localStorage，支持范围校验与一键恢复默认。
------------------------------------------------------------------ */

const KEY = 'maplestrike.settings.v1';
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export const CROSSHAIR_COLORS = Object.freeze([
  { id: '#f0f4f0', name: '战术白' },
  { id: '#5dff8a', name: '荧光绿' },
  { id: '#5ce1ff', name: '冰晶青' },
  { id: '#ffd15c', name: '琥珀黄' },
  { id: '#ff5a4f', name: '烈焰红' }
]);

export const DEFAULTS = Object.freeze({
  sens: 1, adsMul: .85, invertY: false, fov: 74,
  brightness: 1.35, shadowLift: 1.15, vignette: .22,
  crosshairColor: '#f0f4f0',
  volume: .8, sfxVolume: .9, ambienceVolume: .45,
  muted: false, showFps: true, dmgNumbers: true,
  quality: null, difficulty: 'normal', stageId: 'stage1'
});

export function loadSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    const s = { ...DEFAULTS };
    for (const k of Object.keys(DEFAULTS)) if (k in raw && typeof raw[k] === typeof DEFAULTS[k]) s[k] = raw[k];
    s.sens = clamp(Number(s.sens) || 1, 0.2, 2.5);
    s.adsMul = clamp(Number(s.adsMul) || .85, 0.3, 1.2);
    s.fov = clamp(Number(s.fov) || 74, 60, 105);
    s.brightness = clamp(Number(s.brightness) || 1.35, 0.7, 2.2);
    s.shadowLift = clamp(Number(s.shadowLift) || 1.15, 0.8, 1.6);
    s.vignette = clamp(Number(s.vignette) ?? .22, 0, 0.85);
    s.volume = clamp(Number(s.volume) ?? .8, 0, 1);
    s.sfxVolume = clamp(Number(s.sfxVolume) ?? .9, 0, 1);
    s.ambienceVolume = clamp(Number(s.ambienceVolume) ?? .45, 0, 1);
    if (!CROSSHAIR_COLORS.some(c => c.id === s.crosshairColor)) s.crosshairColor = DEFAULTS.crosshairColor;
    if (['low', 'high', 'ultra'].includes(raw.quality)) s.quality = raw.quality;
    if (!['easy', 'normal', 'hard', 'nightmare'].includes(s.difficulty)) s.difficulty = 'normal';
    if (!['stage1', 'stage2', 'stage3', 'stage4', 'endless'].includes(s.stageId)) s.stageId = 'stage1';
    return s;
  } catch { return { ...DEFAULTS }; }
}

export function saveSettings(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (_) {}
}
