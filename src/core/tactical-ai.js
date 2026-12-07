/* ------------------------------------------------------------------
   纯逻辑战术 AI 核心：4 档强度标定、准星威胁感知、真实掩体解算、
   EMP 躲避、提前量弹道预判、小队扇区包抄与 2D 碰撞避障。
   无 DOM / Three.js 依赖，供浏览器端与 Node 服务端裁判共用。
------------------------------------------------------------------ */

import { segmentBlocked } from './match-state.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export const AI_DIFFICULTY = Object.freeze({
  easy: {
    id: 'easy', label: '新兵',
    desc: '慢速反应 · 较少闪避 · 适合练枪',
    accuracy: 0.78, fireInterval: 1.38, speedMul: 0.85,
    dodgeCooldown: 4.8, dodgeChance: 0.25, dodgePower: 5.5,
    coverThreshold: 0.25, coverHoldSec: 0.9, leadFactor: 0.15,
    projSpeed: 13.5, dmgMul: 0.72, scoreMul: 0.8, eloOpp: 920
  },
  normal: {
    id: 'normal', label: '标准',
    desc: '均衡战术 · 感知瞄准并闪避掩护',
    accuracy: 0.50, fireInterval: 1.00, speedMul: 1.02,
    dodgeCooldown: 2.8, dodgeChance: 0.58, dodgePower: 8.2,
    coverThreshold: 0.45, coverHoldSec: 1.35, leadFactor: 0.45,
    projSpeed: 16.5, dmgMul: 0.95, scoreMul: 1.0, eloOpp: 1080
  },
  hard: {
    id: 'hard', label: '老兵',
    desc: '高频变向 · 掩体探头点射 · 提前量预判',
    accuracy: 0.28, fireInterval: 0.78, speedMul: 1.18,
    dodgeCooldown: 1.85, dodgeChance: 0.82, dodgePower: 10.5,
    coverThreshold: 0.55, coverHoldSec: 1.5, leadFactor: 0.74,
    projSpeed: 20.5, dmgMul: 1.15, scoreMul: 1.35, eloOpp: 1280
  },
  nightmare: {
    id: 'nightmare', label: '噩梦',
    desc: '瞬时反制 · 喷射闪避 · 交叉火力压制',
    accuracy: 0.16, fireInterval: 0.62, speedMul: 1.32,
    dodgeCooldown: 1.25, dodgeChance: 0.95, dodgePower: 12.8,
    coverThreshold: 0.65, coverHoldSec: 1.4, leadFactor: 0.92,
    projSpeed: 24.5, dmgMul: 1.35, scoreMul: 1.75, eloOpp: 1520
  }
});

export const AI_DIFFICULTY_LIST = Object.freeze([
  AI_DIFFICULTY.easy,
  AI_DIFFICULTY.normal,
  AI_DIFFICULTY.hard,
  AI_DIFFICULTY.nightmare
]);

export function getDifficulty(id) {
  return AI_DIFFICULTY[id] || AI_DIFFICULTY.normal;
}

/** 过滤有效的室内实体掩体（排除已引爆油桶及过矮/超高围墙）。 */
export function filterInteriorCover(colliders = []) {
  const out = [];
  for (const c of colliders) {
    if (!c || !c.min || !c.max) continue;
    if (c.isBarrel && c.barrel?.exploded) continue;
    if (c.max.y >= 0.85 && c.max.y <= 3.5) out.push(c);
  }
  return out;
}

/** 2D 碰撞用障碍物列表（跳过已爆炸油桶与过矮地面凸起）。 */
function filterWalkColliders(colliders = []) {
  const out = [];
  for (const c of colliders) {
    if (!c || !c.min || !c.max) continue;
    if (c.isBarrel && c.barrel?.exploded) continue;
    if (c.max.y < 0.4) continue;
    out.push(c);
  }
  return out;
}

export function isPointBlocked(x, z, colliders = [], pad = 0.45) {
  for (const c of filterWalkColliders(colliders)) {
    if (x >= c.min.x - pad && x <= c.max.x + pad &&
        z >= c.min.z - pad && z <= c.max.z + pad) {
      return true;
    }
  }
  return false;
}

/** 2D 圆与 AABB 碰撞推出，防止地面作战单位穿墙穿箱。 */
export function resolveCircleColliders(x, z, colliders = [], radius = 0.45, bound = 11.6) {
  let px = x, pz = z;
  for (const c of filterWalkColliders(colliders)) {
    const cx = clamp(px, c.min.x, c.max.x);
    const cz = clamp(pz, c.min.z, c.max.z);
    const dx = px - cx, dz = pz - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 < radius * radius) {
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2), push = radius - d;
        px += (dx / d) * push;
        pz += (dz / d) * push;
      } else {
        const l = px - c.min.x, r = c.max.x - px, b = pz - c.min.z, u = c.max.z - pz;
        const m = Math.min(l, r, b, u);
        if (m === l) px = c.min.x - radius;
        else if (m === r) px = c.max.x + radius;
        else if (m === b) pz = c.min.z - radius;
        else pz = c.max.z + radius;
      }
    }
  }
  return { x: clamp(px, -bound, bound), z: clamp(pz, -bound, bound) };
}

/**
 * 准星威胁感知：检测玩家准星是否正对当前 AI 单位。
 * 返回 0..1 的威胁系数，越高表示越需要立即闪避。
 */
export function computeAimThreat(aiPos, playerPos, playerYaw, playerPitch = 0, playerFiring = false, hasLOS = true) {
  if (!hasLOS || !aiPos || !playerPos) return 0;
  const cp = Math.cos(playerPitch || 0);
  const fx = -Math.sin(playerYaw || 0) * cp;
  const fy = Math.sin(playerPitch || 0);
  const fz = -Math.cos(playerYaw || 0) * cp;

  const ay = aiPos.y ?? 1.3;
  const py = playerPos.y ?? 1.65;
  const dx = aiPos.x - playerPos.x;
  const dy = ay - py;
  const dz = aiPos.z - playerPos.z;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-5) return 1;

  const dot = (dx * fx + dy * fy + dz * fz) / len;
  if (dot <= 0.94) return 0;
  let threat = clamp((dot - 0.94) / (0.996 - 0.94), 0, 1);
  if (playerFiring) threat = clamp(threat * 1.45, 0, 1);
  return threat;
}

/**
 * 真实掩体解算：从室内掩体中选择能真正阻断威胁视线的背面隐藏点 + 最佳探头射击点。
 * 返回 { hide: {x, z}, peek: {x, z}, boxCenter: {x, z} } 或 null。
 */
export function findBestCoverSpot(aiPos, threatPos, colliders = [], bound = 11.2) {
  const covers = filterInteriorCover(colliders);
  if (!covers.length || !aiPos || !threatPos) return null;

  let best = null;
  let bestScore = Infinity;

  for (const c of covers) {
    const cx = (c.min.x + c.max.x) * 0.5;
    const cz = (c.min.z + c.max.z) * 0.5;
    const hx = Math.max(0.25, (c.max.x - c.min.x) * 0.5);
    const hz = Math.max(0.25, (c.max.z - c.min.z) * 0.5);

    const vx = cx - threatPos.x;
    const vz = cz - threatPos.z;
    const vd = Math.hypot(vx, vz);
    if (vd < 1.2) continue;

    const dx = vx / vd, dz = vz / vd;
    const boxRadiusAlongDir = Math.hypot(hx * dx, hz * dz);
    const hideDist = boxRadiusAlongDir + 0.85;
    const hide = {
      x: cx + dx * hideDist,
      z: cz + dz * hideDist
    };

    if (Math.abs(hide.x) > bound || Math.abs(hide.z) > bound) continue;
    if (isPointBlocked(hide.x, hide.z, colliders, 0.36)) continue;

    const distToThreat = Math.hypot(hide.x - threatPos.x, hide.z - threatPos.z);
    if (distToThreat <= 2.8) continue;

    if (!segmentBlocked(hide, threatPos, covers)) continue;

    const distToAi = Math.hypot(hide.x - aiPos.x, hide.z - aiPos.z);
    const score = distToAi + (distToThreat < 5.0 ? 6.0 : 0);
    if (score >= bestScore) continue;

    // 计算左右探头点，选出可获得对玩家视线（且不卡在障碍物内）的一侧
    const px = -dz, pz = dx;
    const sideOffset = Math.hypot(hx * px, hz * pz) + 0.92;
    const candPeeks = [
      { x: clamp(cx + px * sideOffset, -bound, bound), z: clamp(cz + pz * sideOffset, -bound, bound) },
      { x: clamp(cx - px * sideOffset, -bound, bound), z: clamp(cz - pz * sideOffset, -bound, bound) }
    ];

    let chosenPeek = candPeeks[0];
    let bestPeekVal = -Infinity;
    for (const pk of candPeeks) {
      let val = 0;
      if (!isPointBlocked(pk.x, pk.z, colliders, 0.35)) val += 10;
      if (!segmentBlocked(pk, threatPos, covers)) val += 20;
      val -= Math.hypot(pk.x - hide.x, pk.z - hide.z) * 0.1;
      if (val > bestPeekVal) {
        bestPeekVal = val;
        chosenPeek = pk;
      }
    }

    bestScore = score;
    best = {
      hide,
      peek: chosenPeek,
      boxCenter: { x: cx, z: cz }
    };
  }

  return best;
}

/** 提前量弹道预判：根据目标速度与弹丸速度推算拦截点。 */
export function computeLeadAim(fromPos, targetPos, targetVel, projSpeed = 16.5, leadFactor = 0.5) {
  const fx = fromPos.x, fy = fromPos.y ?? 1.3, fz = fromPos.z;
  const tx = targetPos.x, ty = targetPos.y ?? 1.6, tz = targetPos.z;
  const dist = Math.hypot(tx - fx, ty - fy, tz - fz);
  const tHit = clamp(dist / Math.max(1, projSpeed), 0, 1.35);
  const vx = targetVel?.x || 0;
  const vy = targetVel?.y || 0;
  const vz = targetVel?.z || 0;
  return {
    x: tx + vx * tHit * leadFactor,
    y: ty + vy * tHit * leadFactor * 0.35,
    z: tz + vz * tHit * leadFactor
  };
}

const FLANK_SLOTS = [0, 1.1, -1.1, 2.05, -2.05, 2.85, -2.85];

/** 小队扇区偏角：按存活顺位分配不同侧翼角，避免多单位扎堆。 */
export function computeSquadFlankAngle(slotIdx = 0, totalAlive = 1) {
  if (totalAlive <= 1) return 0;
  const idx = ((slotIdx % FLANK_SLOTS.length) + FLANK_SLOTS.length) % FLANK_SLOTS.length;
  return FLANK_SLOTS[idx];
}

/** EMP 手雷威胁检测：若附近有手雷，返回需要逃离的单位矢量与距离。 */
export function findGrenadeThreat(pos, grenades = [], dangerRadius = 6.8) {
  if (!pos || !grenades || !grenades.length) return null;
  let nearest = null;
  let bestD = Infinity;
  for (const g of grenades) {
    if (!g) continue;
    const gx = g.x ?? g.pos?.x;
    const gz = g.z ?? g.pos?.z;
    if (!Number.isFinite(gx) || !Number.isFinite(gz)) continue;
    const dx = pos.x - gx, dz = pos.z - gz;
    const d = Math.hypot(dx, dz);
    if (d <= dangerRadius && d < bestD) {
      bestD = d;
      const inv = d > 1e-5 ? 1 / d : 1;
      nearest = {
        dirX: d > 1e-5 ? dx * inv : 1,
        dirZ: d > 1e-5 ? dz * inv : 0,
        dist: d
      };
    }
  }
  return nearest;
}
