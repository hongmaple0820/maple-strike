/* ------------------------------------------------------------------
   程序化军械涂装（6 套 PBR 表面工艺，零外部贴图，纯 Canvas2D 实时合成）
   与生涯等级 / 战绩 / 段位解锁深度绑定，构成「打对局 → 解锁涂装 → F 键检视」闭环。
------------------------------------------------------------------ */

import * as THREE from 'three';

export const SKINS = Object.freeze([
  {
    id: 'tactical', name: '标准战术黑', rarity: '制式', color: '#8b908c',
    unlockText: '默认拥有',
    isUnlocked: () => true,
    tint: 0x2c3133, accent: 0x1b1f21, metal: .88, rough: .38, emissive: 0x000000, pattern: 'none'
  },
  {
    id: 'arctic', name: '雪原数码迷彩', rarity: '精良', color: '#7fb3c8',
    unlockText: '累计击杀 ≥ 6 或 Lv.2 解锁',
    isUnlocked: (p, snap) => p.kills >= 6 || snap.level >= 2,
    tint: 0xd0dce2, accent: 0x4b5c68, metal: .32, rough: .62, emissive: 0x000000, pattern: 'camo'
  },
  {
    id: 'carbon', name: '碳纤竞赛涂装', rarity: '稀有', color: '#6fcf97',
    unlockText: '累计获胜 ≥ 2 或 Lv.3 解锁',
    isUnlocked: (p, snap) => p.wins >= 2 || snap.level >= 3,
    tint: 0x1a1e22, accent: 0xe0a458, metal: .65, rough: .32, emissive: 0x000000, pattern: 'carbon'
  },
  {
    id: 'maple', name: '枫红鎏金典藏', rarity: '史诗', color: '#e0a458',
    unlockText: '累计爆头 ≥ 5 或 Lv.4 解锁',
    isUnlocked: (p, snap) => p.headshots >= 5 || snap.level >= 4,
    tint: 0x7c1f1a, accent: 0xd9a84e, metal: .82, rough: .26, emissive: 0x1a0402, pattern: 'filigree'
  },
  {
    id: 'cyber', name: '赛博算力脉络', rarity: '史诗', color: '#49b6ff',
    unlockText: '战胜 AI ≥ 1 场或 Lv.5 解锁',
    isUnlocked: (p, snap) => p.aiWins >= 1 || snap.level >= 5,
    tint: 0x121d2b, accent: 0x3ec6ff, metal: .76, rough: .28, emissive: 0x0a3b5c, pattern: 'circuit'
  },
  {
    id: 'obsidian', name: '黑曜传奇镀铬', rarity: '传奇', color: '#c48cff',
    unlockText: '段位达到黄金（Elo 1150）或 10 胜解锁',
    isUnlocked: (p, snap) => snap.rating >= 1150 || p.wins >= 10,
    tint: 0x181422, accent: 0xb788ff, metal: .96, rough: .14, emissive: 0x1e0e38, pattern: 'hex'
  }
]);

const texCache = new Map();

export function getSkin(id) { return SKINS.find(s => s.id === id) || SKINS[0]; }

/** 生成 256×256 程序化无缝涂装纹理 */
export function buildSkinTexture(skin) {
  if (skin.pattern === 'none') return null;
  if (texCache.has(skin.id)) return texCache.get(skin.id);
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d');
  const hex = n => '#' + n.toString(16).padStart(6, '0');
  x.fillStyle = hex(skin.tint); x.fillRect(0, 0, S, S);

  if (skin.pattern === 'camo') {
    const cols = ['#eef3f6', '#9bb0be', '#4b5c68', '#2a343c'];
    for (let i = 0; i < 140; i++) {
      x.fillStyle = cols[i % cols.length];
      const px = ((i * 53) % 16) * 16, py = ((i * 97) % 16) * 16;
      x.fillRect(px, py, ((i % 3) + 1) * 16, (((i + 1) % 2) + 1) * 16);
    }
  } else if (skin.pattern === 'carbon') {
    for (let y = 0; y < S; y += 8) {
      for (let gx = 0; gx < S; gx += 8) {
        x.fillStyle = ((gx + y) / 8) % 2 === 0 ? '#24292e' : '#111417';
        x.fillRect(gx, y, 8, 8);
        x.fillStyle = 'rgba(255,255,255,.06)';
        x.fillRect(gx, y, 4, 2);
      }
    }
    x.fillStyle = hex(skin.accent);
    x.fillRect(0, 112, S, 10); x.fillRect(0, 128, S, 3);
  } else if (skin.pattern === 'filigree') {
    x.strokeStyle = hex(skin.accent); x.lineWidth = 3;
    for (let i = -S; i < S * 2; i += 28) {
      x.beginPath(); x.moveTo(i, 0); x.lineTo(i + S, S); x.stroke();
    }
    x.fillStyle = 'rgba(217,168,78,.28)';
    for (let y = 16; y < S; y += 48) for (let gx = 16; gx < S; gx += 48) {
      x.beginPath(); x.arc(gx, y, 8, 0, 6.28); x.fill();
    }
  } else if (skin.pattern === 'circuit') {
    x.strokeStyle = hex(skin.accent); x.lineWidth = 2;
    for (let i = 0; i < 24; i++) {
      const y = (i * 19) % S, x0 = (i * 41) % S;
      x.beginPath(); x.moveTo(x0, y); x.lineTo(x0 + 44, y); x.lineTo(x0 + 60, y + 16); x.stroke();
      x.fillStyle = '#9fe4ff'; x.beginPath(); x.arc(x0 + 60, y + 16, 3, 0, 6.28); x.fill();
    }
  } else if (skin.pattern === 'hex') {
    x.strokeStyle = 'rgba(183,136,255,.48)'; x.lineWidth = 1.6;
    const r = 18, h = r * Math.sqrt(3);
    for (let row = -1; row < 12; row++) {
      for (let col = -1; col < 12; col++) {
        const cx = col * r * 1.5, cy = row * h + (col % 2 ? h / 2 : 0);
        x.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = k * Math.PI / 3;
          k === 0 ? x.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r)
            : x.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
        }
        x.closePath(); x.stroke();
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 2);
  t.colorSpace = THREE.SRGBColorSpace;
  texCache.set(skin.id, t);
  return t;
}
