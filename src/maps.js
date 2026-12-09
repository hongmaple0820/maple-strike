/* ------------------------------------------------------------------\n   三张差异化程序化战术地图配置（均衡通透照明，兼顾氛围与敌我辨识度）：
     · section07  — 第七区 · 下沉式服务院（默认，清晰工业黄昏 + 西侧二楼高架）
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
    fogColor: 0x5c6a78, fogDensity: 0.0036,
    sunColor: 0xffe6c6, sunIntensity: 2.85,
    hemiSky: 0xc2d8ee, hemiGround: 0x707780, hemiIntensity: 1.25,
    skyZen: [0.055, 0.115, 0.235], skyHor: [0.305, 0.365, 0.465],
    sunDir: [0.62, 0.46, -0.64],
    redSpawn: [0, 9.2], blueSpawn: [2.4, -7.6]
  },
  harbor: {
    id: 'harbor',
    name: '凛冬港 · 雨夜码头',
    short: '凛冬港',
    sub: '凛冬港 · 4 号集装箱泊位 · 23:15',
    desc: '冷青夜战 · 双层集装箱通道 · 高位集装箱狙击台',
    weather: 'rain',
    fogColor: 0x203140, fogDensity: 0.0085,
    sunColor: 0x98c8ec, sunIntensity: 1.95,
    hemiSky: 0x76a2c8, hemiGround: 0x2c3946, hemiIntensity: 1.22,
    skyZen: [0.025, 0.052, 0.098], skyHor: [0.115, 0.185, 0.260],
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
    fogColor: 0x182433, fogDensity: 0.0060,
    sunColor: 0xa6dcff, sunIntensity: 2.25,
    hemiSky: 0x8cc4ec, hemiGround: 0x35312c, hemiIntensity: 1.25,
    skyZen: [0.028, 0.058, 0.115], skyHor: [0.135, 0.200, 0.285],
    sunDir: [0.15, 0.85, -0.45],
    redSpawn: [0, 9.5], blueSpawn: [0, -9.5]
  }
});

export const MAP_LIST = Object.freeze([MAPS.section07, MAPS.harbor, MAPS.datacenter]);
export function getMapConfig(id) { return MAPS[id] || MAPS.section07; }
