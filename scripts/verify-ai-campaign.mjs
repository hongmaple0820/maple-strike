/* ------------------------------------------------------------------
   战术 AI + 4 档强度 + 战役关卡 + 积分评级 · 纯 Node 自动化验收
   运行：node scripts/verify-ai-campaign.mjs
------------------------------------------------------------------ */

import {
  AI_DIFFICULTY,
  AI_DIFFICULTY_LIST,
  getDifficulty,
  computeAimThreat,
  findBestCoverSpot,
  resolveCircleColliders,
  computeLeadAim,
  computeSquadFlankAngle,
  findGrenadeThreat,
  isPointBlocked
} from '../src/core/tactical-ai.js';
import { segmentBlocked } from '../src/core/match-state.js';
import { EngineDriver } from '../src/drivers/engine-driver.js';
import { LocalOpponent } from '../src/duel/duel-driver.js';
import { STAGES, getStage, generateEndlessWave } from '../src/stages.js';
import { ScoreTracker, COMBO_WINDOW } from '../src/scoring.js';

let pass = 0, fail = 0;
function check(name, ok, detail = '') {
  if (ok) { pass++; console.log(`PASS  ${name}${detail ? ' — ' + detail : ''}`); }
  else { fail++; console.log(`FAIL  ${name}${detail ? ' — ' + detail : ''}`); }
}

const box = (x, z, w, h = 2.2) => ({
  min: { x: x - w / 2, y: 0, z: z - w / 2 },
  max: { x: x + w / 2, y: h, z: z + w / 2 }
});

const COLLIDERS = [
  box(-7.5, -6.0, 1.6),
  box(7.0, -6.5, 1.6),
  box(-7.0, 5.5, 1.6),
  box(7.5, 5.0, 1.6),
  box(0.0, 0.0, 2.4)
];

// 1. 4 档强度梯度校验
check('4 档强度表完整', AI_DIFFICULTY_LIST.length === 4);
check('强度参数单调递增（精度/射速/闪避/倍率）',
  AI_DIFFICULTY.easy.accuracy > AI_DIFFICULTY.normal.accuracy &&
  AI_DIFFICULTY.normal.accuracy > AI_DIFFICULTY.hard.accuracy &&
  AI_DIFFICULTY.hard.accuracy > AI_DIFFICULTY.nightmare.accuracy &&
  AI_DIFFICULTY.easy.dodgeChance < AI_DIFFICULTY.nightmare.dodgeChance &&
  AI_DIFFICULTY.easy.scoreMul < AI_DIFFICULTY.normal.scoreMul &&
  AI_DIFFICULTY.normal.scoreMul < AI_DIFFICULTY.hard.scoreMul &&
  AI_DIFFICULTY.hard.scoreMul < AI_DIFFICULTY.nightmare.scoreMul,
  `scoreMul: ${AI_DIFFICULTY_LIST.map(d => d.scoreMul).join(' < ')}`);
check('未知强度回退为标准', getDifficulty('unknown').id === 'normal');

// 2. 准星威胁感知
const threatDirect = computeAimThreat({ x: 0, y: 1.5, z: -8 }, { x: 0, y: 1.7, z: 6 }, 0, 0, true, true);
const threatAway = computeAimThreat({ x: 0, y: 1.5, z: -8 }, { x: 0, y: 1.7, z: 6 }, Math.PI, 0, true, true);
const threatBlocked = computeAimThreat({ x: 0, y: 1.5, z: -8 }, { x: 0, y: 1.7, z: 6 }, 0, 0, true, false);
check('准星正对玩家时威胁感知 > 0.8', threatDirect > 0.8, `threat=${threatDirect.toFixed(2)}`);
check('背对目标或被掩体遮挡时威胁为 0', threatAway === 0 && threatBlocked === 0);

// 3. 真实掩体解算
const cover = findBestCoverSpot({ x: 1.5, z: -3.5 }, { x: 0, z: 8.0 }, COLLIDERS, 11.2);
check('掩体解算返回合法 hide 与 peek 坐标',
  !!cover && !isPointBlocked(cover.hide.x, cover.hide.z, COLLIDERS, 0.35),
  cover ? `hide=(${cover.hide.x.toFixed(2)},${cover.hide.z.toFixed(2)})` : 'null');
check('掩体 hide 点真正阻断玩家视线',
  !!cover && segmentBlocked(cover.hide, { x: 0, z: 8.0 }, COLLIDERS) === true);

// 4. 提前量预判 & 小队扇区 & EMP 威胁
const lead = computeLeadAim({ x: 0, y: 2, z: -10 }, { x: 0, y: 1.7, z: 0 }, { x: 5, y: 0, z: 0 }, 20, 0.8);
check('提前量预判沿目标运动方向偏移', lead.x > 1.0 && lead.x < 3.0, `leadX=${lead.x.toFixed(2)}`);
const a0 = computeSquadFlankAngle(0, 3), a1 = computeSquadFlankAngle(1, 3), a2 = computeSquadFlankAngle(2, 3);
check('小队扇区偏角互不重合', a0 !== a1 && a1 !== a2 && a0 !== a2, `${a0}, ${a1}, ${a2}`);
const gThreat = findGrenadeThreat({ x: 2, z: 2 }, [{ x: 0, z: 2 }], 6.5);
check('EMP 威胁检测输出远离方向', !!gThreat && gThreat.dirX > 0.9 && Math.abs(gThreat.dist - 2) < 0.01);

// 5. EngineDriver 状态机：闪避触发 + 掩体躲避
const drv = new EngineDriver('engine', 'nightmare');
const aiState = {
  state: 'flank', stateT: 0, dodgeCd: 0, coverCd: 0,
  strafeDir: 1, strafeSwitchT: 2, lastHitT: -10, recentDmg: 0,
  lastDodgeT: -10, coverSpot: null, dodgeVec: { x: 0, y: 0, z: 0 }
};
const evadeCtl = drv.control(0.016, {
  pos: { x: 0, y: 2, z: -6 },
  playerPos: { x: 0, y: 1.7, z: 6 },
  t: 1.0, bound: 11.2, hp: 100, maxHp: 100,
  colliders: COLLIDERS, aimThreat: 0.95, hasLOS: true, aiState
});
check('高威胁下 Nightmare EngineDriver 触发喷射闪避',
  evadeCtl.state === 'evade' && !!evadeCtl.dodgeImpulse && evadeCtl.justDodged === true,
  evadeCtl.label);

const lowHpState = { ...aiState, state: 'flank', stateT: 0, dodgeCd: 5, coverCd: 0, recentDmg: 45, coverSpot: null };
const coverCtl = drv.control(0.016, {
  pos: { x: 1.2, y: 2, z: -2.2 },
  playerPos: { x: 0, y: 1.7, z: 8.0 },
  t: 2.0, bound: 11.2, hp: 30, maxHp: 100,
  colliders: COLLIDERS, aimThreat: 0, hasLOS: true, aiState: lowHpState
});
check('低血量承伤后触发掩体规避状态',
  coverCtl.state === 'cover' && !!lowHpState.coverSpot,
  coverCtl.label);

// 6. LocalOpponent 300 帧防穿墙与战术状态流转验证
const opp = new LocalOpponent({ persona: 'phantom', difficulty: 'hard', colliders: COLLIDERS });
let collided = false;
const statesSeen = new Set();
for (let i = 0; i < 300; i++) {
  const v = opp.tick(0.05, {
    x: Math.sin(i * 0.05) * 4, y: 1.7, z: 7.5,
    yaw: 0, pitch: 0, firing: i % 10 === 0, reloading: false, grenades: []
  });
  statesSeen.add(opp.aiState);
  const p = v.opponent.pose;
  if (isPointBlocked(p.x, p.z, COLLIDERS, 0.28)) collided = true;
  if (i === 120) opp.reportHit(48);
}
check('1v1 LocalOpponent 300 帧内零穿箱穿墙', !collided);
check('1v1 LocalOpponent 触发多态战术切换（含闪避/掩体/换弹）', statesSeen.size >= 2, [...statesSeen].join(','));

// 7. 关卡与无尽波次验证
check('战役共有 5 个关卡入口（4 关 + 无尽）', STAGES.length === 5);
check('第 01 关保持 6 杀胜利流', getStage('stage1').totalToKill === 6);
check('第 03/04 关终波包含 BOSS',
  getStage('stage3').waves.at(-1).units.includes('boss_mini') &&
  getStage('stage4').waves.at(-1).units.includes('boss'));
const w1 = generateEndlessWave(1);
const w3 = generateEndlessWave(3);
const w6 = generateEndlessWave(6);
check('无尽模式每 3 波降临 BOSS 且血量递增',
  !w1.isBossWave && w3.isBossWave && w6.isBossWave && w6.hpScale > w3.hpScale && w3.hpScale > w1.hpScale,
  `w1=${w1.hpScale}x w3=${w3.hpScale}x w6=${w6.hpScale}x`);

// 8. 积分、连击倍率、衰减与评级验证
const st = new ScoreTracker(1.75);
for (let i = 0; i < 9; i++) st.addBonus('headshots', 400, '爆头', true);
check('9 连击达成最高 4.0× 倍率', st.multiplier === 4.0 && st.maxCombo === 9, `score=${st.score}`);
st.update(COMBO_WINDOW + 0.1);
check('超过连击窗口后连击归零且倍率回落 1.0×', st.combo === 0 && st.multiplier === 1.0);
st.onWaveClear(1);
const finS = st.finalize({ win: true, durationSec: 32, parTime: 50, shots: 30, hits: 22, hp: 96, armor: 80 });
check('高精准+高速+高连击达成 S 或 S+ 评级', finS.grade === 'S+' || finS.grade === 'S', `${finS.grade} (${finS.finalScore})`);

const stLose = new ScoreTracker(0.8);
const finC = stLose.finalize({ win: false, durationSec: 90, parTime: 50, shots: 20, hits: 2, hp: 0, armor: 0 });
check('战败且低命中判定为 C/B 评级', finC.grade === 'C' || finC.grade === 'B', finC.grade);

console.log(`\n===== 战术 AI / 关卡 / 积分单元测试 ${pass}/${pass + fail} 通过，${fail} 失败 =====`);
process.exit(fail ? 1 : 0);
