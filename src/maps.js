/* ------------------------------------------------------------------
   三张差异化程序化战术地图配置：
     · section07  — 第七区 · 下沉式服务院（默认，经典工业黄昏 + 西侧二楼高架）
     · harbor     — 凛冬港 · 雨夜集装箱码头（冷青雨夜 + 双层集装箱迷宫 + 动态雨丝）
     · datacenter — 穹顶 · 立体算力核心（赛博黑金/冰蓝 + 中央核心塔 + 四向斜坡桥）
------------------------------------------------------------------ */

export const MAPS = Object.freeze({
  section07: {
    id: 'section07',
    name: '第七区 · 服务院',
    short: '第七区',
    sub: '第七区 · 服务院 · 18:42',
    desc: '经典工业下沉庭院 · 西侧二楼高架 · 红油桶殉爆点',
    weather: 'dusk',
    fogColor: 0x515d69, fogDensity: 0.0042,
    sunColor: 0xffe2be, sunIntensity: 2.55,
    hemiSky: 0xa8c0da, hemiGround: 0x585c62, hemiIntensity: 1.02,
    skyZen: [0.040, 0.092, 0.195], skyHor: [0.255, 0.315, 0.410],
    sunDir: [0.62, 0.46, -0.64],
    redSpawn: [0, 9.2], blueSpawn: [2.4, -7.6]
  },
  harbor: {
    id: 'harbor',
    name: '凛冬港 · 雨夜码头',
    short: '凛冬港',
    sub: '凛冬港 · 4 号集装箱泊位 · 23:15',
    desc: '暴雨夜战 · 双层集装箱通道 · 高位集装箱狙击台',
    weather: 'rain',
    fogColor: 0x16222c, fogDensity: 0.011,
    sunColor: 0x7cb0d8, sunIntensity: 1.45,
    hemiSky: 0x537a9c, hemiGround: 0x1b242c, hemiIntensity: 0.92,
    skyZen: [0.014, 0.032, 0.065], skyHor: [0.075, 0.135, 0.195],
    sunDir: [-0.45, 0.55, -0.70],
    redSpawn: [0, 9.6], blueSpawn: [0, -9.2]
  },
  datacenter: {
    id: 'datacenter',
    name: '穹顶 · 算力核心',
    short: '穹顶核心',
    sub: '穹顶 · 量子机房 B2 · 02:40',
    desc: '立体对称竞技场 · 中央算力核心柱 · 双侧高台回廊',
    weather: 'cyber',
    fogColor: 0x101822, fogDensity: 0.0075,
    sunColor: 0x8fd4ff, sunIntensity: 1.85,
    hemiSky: 0x6eaad6, hemiGround: 0x26201a, hemiIntensity: 1.05,
    skyZen: [0.018, 0.038, 0.082], skyHor: [0.095, 0.145, 0.215],
    sunDir: [0.15, 0.85, -0.45],
    redSpawn: [0, 9.5], blueSpawn: [0, -9.5]
  }
});

export const MAP_LIST = Object.freeze([MAPS.section07, MAPS.harbor, MAPS.datacenter]);
export function getMapConfig(id) { return MAPS[id] || MAPS.section07; }
