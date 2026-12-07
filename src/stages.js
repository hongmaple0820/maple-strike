/* ------------------------------------------------------------------
   战役关卡与无尽波次编排（纯数据驱动，无 DOM / Three.js 依赖）。
   · stage1：兼容原有 6 架清剿战胜利流，分两波（哨戒侦察 → 重装增援）
   · stage2-4：逐级引入激光狙击、能量护盾与双阶段指挥官 BOSS
   · endless：无限生存模式，每 3 波降临 BOSS 且血量随波次递增
------------------------------------------------------------------ */

export const STAGES = Object.freeze([
  {
    id: 'stage1',
    index: 1,
    name: '第 01 关 · 外围哨戒',
    short: '01 哨戒',
    mapId: 'section07',
    desc: '下沉庭院基础清剿 · 侦察与突击编队（6 机 · 2 波）',
    parTime: 50,
    totalToKill: 6,
    waveDelay: 0.85,
    endless: false,
    waves: [
      { title: '第一波 · 哨戒侦察', sub: '侦察型 ×2 · 突击型 ×1', maxAlive: 3, units: ['scout', 'assault', 'scout'] },
      { title: '第二波 · 重装增援', sub: '突击型 ×1 · 侦察型 ×1 · 重装护盾 ×1', maxAlive: 3, units: ['assault', 'scout', 'heavy'] }
    ]
  },
  {
    id: 'stage2',
    index: 2,
    name: '第 02 关 · 交叉火力',
    short: '02 交叉',
    mapId: 'harbor',
    desc: '凛冬港雨夜伏击 · 首次遭遇高空激光狙击无人机（10 机 · 3 波）',
    parTime: 82,
    totalToKill: 10,
    waveDelay: 1.4,
    endless: false,
    waves: [
      { title: '第一波 · 雨夜伏击', sub: '首次出现激光狙击无人机 · 注意掩体遮蔽', maxAlive: 3, units: ['scout', 'assault', 'sniper'] },
      { title: '第二波 · 立体夹击', sub: '突击 ×1 · 狙击 ×1 · 重装护盾 ×1', maxAlive: 3, units: ['assault', 'sniper', 'heavy'] },
      { title: '终波 · 交叉火力网', sub: '全兵种协同压制 · 善用 EMP 破盾', maxAlive: 4, units: ['scout', 'assault', 'sniper', 'heavy'] }
    ]
  },
  {
    id: 'stage3',
    index: 3,
    name: '第 03 关 · 铁幕突围',
    short: '03 铁幕',
    mapId: 'datacenter',
    desc: '算力核心立体防线 · 终波精英指挥官降临（12 机 · 3 波）',
    parTime: 100,
    totalToKill: 12,
    waveDelay: 1.5,
    endless: false,
    waves: [
      { title: '第一波 · 核心外围', sub: '四兵种混编协同推进', maxAlive: 4, units: ['assault', 'sniper', 'heavy', 'scout'] },
      { title: '第二波 · 游击围剿', sub: '高机动侦察群配合远距狙击', maxAlive: 4, units: ['scout', 'scout', 'sniper', 'heavy'] },
      { title: '终波 · 精英指挥官降临', sub: '击破指挥官能量护盾 · 小心扇形弹幕', maxAlive: 4, isBossWave: true, units: ['boss_mini', 'scout', 'assault', 'sniper'] }
    ]
  },
  {
    id: 'stage4',
    index: 4,
    name: '第 04 关 · 零号核心',
    short: '04 决战',
    mapId: 'datacenter',
    desc: '最终防线决战 · 双重装压迫与「零号指挥官」终极 BOSS（13 机 · 3 波）',
    parTime: 120,
    totalToKill: 13,
    waveDelay: 1.6,
    endless: false,
    waves: [
      { title: '第一波 · 先锋肃清', sub: '高密度侦察与激光狙击阵列', maxAlive: 4, units: ['scout', 'scout', 'assault', 'sniper'] },
      { title: '第二波 · 铁壁推进', sub: '双重装护盾编队正面压境', maxAlive: 4, units: ['heavy', 'heavy', 'sniper', 'assault', 'scout'] },
      { title: '最终决战 · 零号指挥官', sub: '五连发扇形弹幕 · 半血进入狂暴二阶段', maxAlive: 4, isBossWave: true, units: ['boss', 'scout', 'sniper', 'heavy'] }
    ]
  },
  {
    id: 'endless',
    index: 5,
    name: '无尽模式 · 极限生存',
    short: '∞ 无尽',
    mapId: null,
    desc: '无限波次极限对抗 · 每 3 波降临 BOSS · 波间战术回充',
    parTime: 0,
    totalToKill: Infinity,
    waveDelay: 1.8,
    endless: true,
    waves: []
  }
]);

export const STAGE_MAP = Object.freeze(
  Object.fromEntries(STAGES.map(s => [s.id, s]))
);

export function getStage(id) {
  return STAGE_MAP[id] || STAGES[0];
}

const ENDLESS_POOL = ['scout', 'assault', 'sniper', 'heavy'];

export function generateEndlessWave(waveNum = 1) {
  const n = Math.max(1, waveNum | 0);
  const count = Math.min(7, 3 + n);
  const maxAlive = n >= 4 ? 5 : 4;
  const isBossWave = n % 3 === 0;
  const units = [];

  if (isBossWave) {
    units.push(n >= 6 ? 'boss' : 'boss_mini');
  }

  for (let i = units.length; i < count; i++) {
    // 前两波平滑起步，第 2 波起逐步混入狙击与重装
    const poolLimit = n === 1 ? 2 : ENDLESS_POOL.length;
    const pick = ENDLESS_POOL[(i + n * 2) % poolLimit];
    units.push(pick);
  }

  return {
    title: isBossWave ? `第 ${n} 波 · 指挥官降临` : `第 ${n} 波 · 无尽狂潮`,
    sub: isBossWave ? `BOSS 带队 · 敌方总数 ${count} 架` : `混编突袭 · 敌方总数 ${count} 架`,
    maxAlive,
    units,
    isBossWave,
    hpScale: Number((1 + (n - 1) * 0.08).toFixed(2))
  };
}
