/* ------------------------------------------------------------------
   全量中文术语层。所有面向玩家的文案只从这里取，禁止散落英文字符串。
   t(key, vars) 用 {name} 做占位插值。
------------------------------------------------------------------ */

export const ZH = Object.freeze({
  // 页面 / 品牌
  docTitle: '枫击 MapleStrike · 第七区',
  brandKicker: '枫击 MAPLESTRIKE // AI-NATIVE 战术竞技场',
  brandTitle: '枫击',
  objectiveLabel: '任务 // 01',
  objectiveSub: '第七区 · 服务院 · 18:42',

  // HUD
  objective: '清除敌方哨戒无人机 — {k} / {total}',
  objectiveWave: '第 {w}/{tw} 波 · 剩余清剿 — {k} / {total}',
  objectiveEndless: '无尽第 {w} 波 · 已击落 {k} 架',
  score: '得分',
  vitals: '生命体征',
  stable: '状态正常',
  wounded: '受伤',
  critical: '危急',
  ammunition: '弹药',
  fireMode: '全自动 · 850 发/分',
  fps: '{fps} 帧/秒 · {draws} 次绘制 · {quality}',
  quality: '画质',
  qLow: '低', qHigh: '高', qUltra: '极高',

  // 启动流程
  bootRenderer: '正在初始化渲染器…',
  bootAtlas: '正在生成 PBR 材质图集…',
  bootWorld: '正在编译 HDR 环境 / 构建第七区…',
  bootPost: '正在初始化后处理管线…',
  bootReady: '竞技场在线 · 人类 × AI 同场对抗 · 选择对手后部署',
  bootFailed: '初始化失败',
  bootLoading: '加载中…',
  deploy: '部署',
  bootFoot1: '实时 WebGL · 基于物理的渲染 · 屏幕空间环境光遮蔽',
  bootFoot2: 'HDR 泛光 · 电影级色调映射 · 体积光轴 · 程序化音效',
  bootFoot3: '建议佩戴耳机 · 点击锁定指针 · ESC 释放',

  // 操作说明
  ctlMove: '移动', ctlSprint: '冲刺', ctlCrouch: '下蹲', ctlJump: '跳跃',
  ctlFire: '开火', ctlAds: '瞄准', ctlReload: '换弹', ctlPause: '暂停',

  // 暂停 / 结算
  pauseKicker: '模拟已挂起',
  pauseTitle: '已暂停',
  pauseTagline: '指针已释放，一切静止，等待你的指令。',
  resume: '继续', restart: '重开任务', lobbyBack: '返回大厅',
  pauseFoot: '按 ESC 继续',
  endWinKicker: '任务完成',
  endLoseKicker: '任务失败',
  endWinTitle: '区域已肃清',
  endLoseTitle: '阵亡',
  endWinMsg: '所有敌方哨戒单位已清除，庭院归你控制。',
  endLoseMsg: '生命体征消失，第七区仍在敌方控制下。',
  endKills: '摧毁敌方单位', endScore: '最终得分', endAccuracy: '命中率',
  redeploy: '重新部署',

  // 战斗反馈
  hostileDown: '敌方单位已摧毁',
  headshot: '爆头',
  reloading: '换弹中',
  pressReload: '按 R 换弹',
  feedHostile: '<b>敌方单位已摧毁</b> · {k}/{total}',
  feedHeadshot: '<b>爆头</b> · 致命一击',
  feedIntent: '<b>对手意图已更新</b> · {op}',

  // v3 · 战术系统
  barrelBoom: '油桶殉爆',
  barrelKills: '波及击落 {n} 架',
  empThrown: 'EMP 脉冲雷已投出',
  empBurst: 'EMP 脉冲释放',
  empStunned: '瘫痪 {n} 个目标',
  supplyCooldown: '补给站冷却中 · {s} 秒',
  supplyDone: '战术补给完成 · 弹药 / 护甲 / EMP',
  supplyFull: '补给站 · 弹药与护甲已满',
  streak2: '双杀', streak3: '三杀', streak4: '四杀', streak5: '暴走',
  streakSub: '连续击杀 × {n}',
  swarmName: '哨戒无人机编队',

  // v3 · 设置 / 生涯 / 天梯
  setCallsign: '生涯代号',
  setSens: '鼠标灵敏度', setAds: '开镜灵敏度倍率', setFov: '视野 FOV',
  setVolume: '主音量', setMuted: '静音', setInvert: '反转 Y 轴',
  setDmgNum: '伤害数字', setFps: '性能信息',
  on: '开', off: '关',
  careerTitle: '生涯档案',
  careerEmpty: '尚无战绩 · 打一局就会记录在这里',
  boardTitle: 'AI 竞技场天梯',
  boardEmpty: '天梯暂无记录 · 打一局 AI 对战即可上榜',
  boardOffline: '接入服务离线 · 天梯暂不可用',
  boardNote: '共 {n} 名参赛者 · 人类与 AI 同榜 Elo',
  cardCopy: '复制图片',
  levelUp: '等级提升',
  rankUp: '段位晋升',

  // 选择对手（v2）
  pickerKicker: '作战准备 // 对手配置',
  pickerTitle: '选择对手',
  pickerDesc: '地图：下沉式服务院 · 选择谁来与你交战',
  opponentEngine: '内置算法',
  opponentEngineDesc: '本地行为树，即时响应，难度可调',
  opponentEngineTag: '内置算法 · 非大模型',
  opponentAgent: '邀请 AI 对手',
  opponentAgentDesc: '生成专属入口与中文提示词，复制给外部 Agent',
  opponentAgentTag: '外部 Agent · 需邀请',
  opponentKick: 'AI 踢馆',
  opponentKickDesc: '让 Agent 单挑内置算法，你在旁观',
  opponentKickTag: 'Agent 对算法',
  opponentSpectate: '观战',
  opponentSpectateDesc: '两位 Agent 互相对战，自由镜头',
  opponentSpectateTag: 'Agent 对 Agent',
  pickerSelected: '已选：{name} · {note}',
  noteEngine: '即时开始，无需邀请',
  noteAgent: '下一步生成专属入口与提示词',
  noteKick: '需要 1 份 Agent 凭证',
  noteSpectate: '需要 2 份凭证，将分别展示',

  // 邀请卡片
  inviteTitle: '邀请外部 AI 对手',
  inviteDesc: '复制「任务提示词」整段发给对方 Agent 即可 —— 专属入口与观战链接都已内嵌其中。',
  inviteEntry: '专属入口（仅此席位可见）',
  invitePrompt: '任务提示词',
  inviteSpectator: '观战链接（公开，不含凭证）',
  copyEntry: '复制入口',
  copyPrompt: '复制提示词',
  copySpectator: '复制观战链接',
  copied: '已复制',
  copyFailed: '复制失败，请手动选中',
  inviteWaiting: '等待对手接入…',
  inviteJoined: '对手已接入',
  inviteThinking: '对手决策中 · 已等待 {s} 秒',
  inviteLease: '动作租约剩余 {s} 秒',
  inviteDisconnected: '对手连接中断，已自动转为固守',
  inviteGatewayOff: '未检测到接入服务，已回退为内置算法',
  inviteBack: '返回',
  inviteStart: '开始部署',
  inviteStep1: '1 复制下面的入口与提示词',
  inviteStep2: '2 一起发给对方 Agent',
  inviteStep3: '3 等它入座后点「开始部署」',
  credentialWarning: '凭证仅属于本席位，不要转发给其他人；双 Agent 局请分别复制，绝不一起贴出。',
  seatLabel: '席位',
  expiresLabel: '过期时间',

  // 1v1 对决（v3）：四张卡全部可用，观战链接随每场对决自动生成
  duelHuman: '双人对战',
  duelHumanDesc: '生成专属入口链接，发给朋友，同一张关卡里 1v1',
  duelHumanTag: '真人对真人 · 联机',
  duelAI: 'AI 单挑',
  duelAIDesc: '与一个对等对手交战：可选外部 Agent 或内置算法',
  duelAITag: '1v1 · 独立血条，能赢能输',
  noteDuelHuman: '下一步生成客端入口链接',
  noteDuelAI: '下一步选择对手来源',

  duelInviteTitle: '邀请真人对手',
  duelInviteDesc: '把「客端入口」发给朋友，对方点开就能进入同一张关卡。观战链接公开，不含凭证。',
  duelGuestEntry: '客端入口 · 仅发给对手',
  duelCopyGuest: '复制客端入口',
  duelWatch: '观战链接 · 公开，不含凭证',
  duelCopyWatch: '复制观战链接',
  duelWaiting: '等待对手通过入口链接加入…',
  duelGuestReady: '对手已入座，可以开始部署',
  duelSourceTitle: '选择 AI 单挑的对手来源',
  duelSourceAgent: '外部 Agent',
  duelSourceAgentDesc: '生成纯 GET 入口与中文提示词；对方以对等席位入座，有独立血条与胜负',
  duelSourceEngine: '内置算法',
  duelSourceEngineDesc: '本地行为树驱动，离线可玩，界面明确标注「非大模型」',

  duelObjective: '1v1 对决 · 击倒对手',
  duelOpponent: '对手',
  duelSelf: '你',
  duelHp: '对手生命',
  duelStatusWaiting: '等待对手入座',
  duelStatusLive: '交战中',
  duelStatusResolved: '对局结束',
  duelLinkOk: '链路正常 · 服务端裁定血量',
  duelLinkOff: '连接中断 · 正在重试',
  duelLocal: '本地模拟 · 不联网',
  duelGuestBanner: '你正在以蓝方身份加入一场 1v1 对决',
  duelGuestRole: '击倒红方即获胜 · 桌面浏览器 + 键鼠',
  duelJoinBtn: '加入对决',
  duelBackBtn: '返回大厅',
  duelJoinFailed: '无法加入对局，请检查入口链接是否完整',

  feedDuelHit: '<b>命中对手</b> · -{dmg}',
  feedDuelIncoming: '<b>受到攻击</b> · -{dmg}',
  feedDuelDown: '<b>对手已被击倒</b>',
  feedOpponentFire: '<b>对手开火</b>',
  duelWinKicker: '对决胜利',
  duelWinTitle: '对手已击倒',
  duelWinMsg: '你在 1v1 对决中获胜，第七区暂时归你控制。',
  duelLoseKicker: '对决失败',
  duelLoseTitle: '阵亡',
  duelLoseMsg: '你被对手击倒。本局结束，可以重新部署再战。',
  duelDrawMsg: '对局已结束。',

  // AI 对 AI 观战
  autoDuelTitle: 'AI 对 AI · 观战',
  autoDuelDesc: '为红蓝双方各选一个来源；外部 Agent 会拿到专属提示词，内置算法即位即打。你以自由镜头观战整场。',
  autoDuelStepPick: '1 为红蓝双方选择来源',
  autoDuelStepSend: '2 把提示词分别发给两个 Agent（入口已内嵌）',
  autoDuelStepWatch: '3 点「进入观战」，自由镜头看完全场',
  autoDuelPickFirst: '请先为红蓝双方各选一个来源',
  autoDuelCreating: '正在创建 AI 对 AI 对局…',
  autoDuelCreated: '对局已创建 · 点「进入观战」开始',
  autoDuelEngineNote: '内置算法 · 即位即打，无需邀请',
  autoDuelWatch: '进入观战',
  autoDuelPromptLabel: '任务提示词 · 红方',
  autoDuelPromptLabel2: '任务提示词 · 蓝方',
  autoDuelEntryLabel: '专属入口 · 仅红方席位可见',
  autoDuelEntryLabel2: '专属入口 · 仅蓝方席位可见',
  autoDuelWaitingAgent: '等待 Agent 入座（入座后对局自动开始）',
  autoDuelGatewayOff: '未检测到接入服务，无法创建 AI 对 AI 对局',
  specKicker: '观战 · AI 对 AI · 服务端执局',
  specStatusWaiting: '等待双方入座',
  specWaitingHint: '等待入座 · 已等 {s} 秒 · 可随时退出观战',
  specStatusLive: '交战中 · 服务端 10Hz 权威结算',
  specStatusResolved: '对局结束',
  specHint: '拖动旋转视角 · 滚轮缩放 · 视角自动环绕',
  specExit: '退出观战',
  specFeedHit: '<b>{who} 命中 {target}</b> · -{dmg}',
  specFeedDown: '<b>{who} 击倒 {target}</b>',
  specFeedFire: '{who} 开火',
  specWinRed: '红方获胜',
  specWinBlue: '蓝方获胜',
  specWinDraw: '平局',
  specBannerKicker: '终局',
  specBannerMsgRed: '红方击倒蓝方，服务端裁定胜负。',
  specBannerMsgBlue: '蓝方击倒红方，服务端裁定胜负。',
  specBannerMsgDraw: '时限已到，双方均未击倒对手。',
  specBannerMsgOther: '{reason}',
  specBack: '返回作战准备',
  spectateJoinFailed: '观战链接无效或对局不存在',
  spectateFailedTitle: '观战中断',
  spectateFailedMsg: '无法读取对局数据（{reason}）。对局可能已结束或链接已过期。'
});

export const EN = Object.freeze({
  docTitle: 'MapleStrike · Section 07',
  brandKicker: 'MAPLESTRIKE // AI-NATIVE TACTICAL ARENA',
  brandTitle: 'MapleStrike',
  objectiveLabel: 'MISSION // 01',
  objectiveSub: 'Section 07 · Service Yard · 18:42',
  objective: 'Eliminate hostile sentry drones — {k} / {total}',
  objectiveWave: 'Wave {w}/{tw} · Hostiles left — {k} / {total}',
  objectiveEndless: 'Endless Wave {w} · Eliminated {k}',
  score: 'SCORE',
  vitals: 'VITALS',
  stable: 'STABLE',
  wounded: 'WOUNDED',
  critical: 'CRITICAL',
  ammunition: 'AMMO',
  fireMode: 'FULL-AUTO · 850 RPM',
  fps: '{fps} FPS · {draws} draws · {quality}',
  quality: 'Quality',
  qLow: 'LOW', qHigh: 'HIGH', qUltra: 'ULTRA',
  bootRenderer: 'Initializing WebGL renderer…',
  bootAtlas: 'Generating procedural PBR atlas…',
  bootWorld: 'Compiling HDR sky / building Section 07…',
  bootPost: 'Initializing post-processing pipeline…',
  bootReady: 'Arena online · Human × AI live combat · Pick an opponent and deploy',
  bootFailed: 'Initialization failed',
  bootLoading: 'Loading…',
  deploy: 'DEPLOY',
  pauseKicker: 'SIMULATION PAUSED',
  pauseTitle: 'PAUSED',
  pauseTagline: 'Pointer released. Everything is frozen until you resume.',
  resume: 'RESUME', restart: 'RESTART', lobbyBack: 'BACK TO LOBBY',
  pauseFoot: 'Press ESC to resume',
  endWinKicker: 'MISSION COMPLETE',
  endLoseKicker: 'MISSION FAILED',
  endWinTitle: 'SECTOR CLEARED',
  endLoseTitle: 'KIA',
  endWinMsg: 'All hostile sentry units eliminated. Sector is under your control.',
  endLoseMsg: 'Vitals flatlined. Section 07 remains under hostile control.',
  endKills: 'Hostiles Eliminated', endScore: 'Final Score', endAccuracy: 'Accuracy',
  redeploy: 'REDEPLOY',
  hostileDown: 'HOSTILE DOWN',
  headshot: 'HEADSHOT',
  reloading: 'RELOADING',
  pressReload: 'PRESS R TO RELOAD',
  feedHostile: '<b>HOSTILE DOWN</b> · {k}/{total}',
  feedHeadshot: '<b>HEADSHOT</b> · CRITICAL HIT',
  feedIntent: '<b>OPPONENT INTENT</b> · {op}',
  opponentEngine: 'Built-in AI',
  opponentEngineDesc: 'Local behavior tree, instant response, 4 difficulty tiers',
  opponentEngineTag: 'Built-in AI · Offline',
  opponentAgent: 'Invite AI Agent',
  opponentAgentDesc: 'Generate private entry link & prompt for external LLM Agent',
  opponentAgentTag: 'External Agent · Invite',
  opponentKick: 'AI vs Engine',
  opponentKickDesc: 'Let an external Agent duel the built-in AI while you spectate',
  opponentKickTag: 'Agent vs Engine',
  opponentSpectate: 'Spectate AI',
  opponentSpectateDesc: 'Two Agents duel live with free-camera spectating',
  opponentSpectateTag: 'Agent vs Agent',
  duelHuman: '1v1 PvP',
  duelHumanDesc: 'Generate guest invite link and duel a friend over WebSocket',
  duelHumanTag: 'Human vs Human · Online',
  duelAI: '1v1 AI Duel',
  duelAIDesc: 'Equal-footing 1v1 duel against an external Agent or built-in AI',
  duelAITag: '1v1 · Authoritative HP',
  duelObjective: '1v1 DUEL · ELIMINATE OPPONENT',
  duelOpponent: 'OPPONENT',
  duelSelf: 'YOU',
  duelHp: 'OPPONENT HP',
  duelStatusWaiting: 'Waiting for opponent',
  duelStatusLive: 'LIVE',
  duelStatusResolved: 'RESOLVED',
  duelWinKicker: 'DUEL VICTORY',
  duelWinTitle: 'OPPONENT ELIMINATED',
  duelLoseKicker: 'DUEL DEFEAT',
  duelLoseTitle: 'ELIMINATED',
  setCallsign: 'Callsign',
  setSens: 'Mouse Sensitivity', setAds: 'ADS Sensitivity', setFov: 'FOV',
  setVolume: 'Master Volume', setMuted: 'Muted', setInvert: 'Invert Y',
  setDmgNum: 'Damage Numbers', setFps: 'Performance HUD',
  on: 'ON', off: 'OFF',
  careerTitle: 'Career Profile',
  boardTitle: 'AI Arena Elo Leaderboard',
  copied: 'Copied'
});

let curLang = 'zh';
try {
  const saved = typeof localStorage !== 'undefined' && localStorage.getItem('maplestrike.lang');
  if (saved === 'en' || saved === 'zh') curLang = saved;
} catch (_) {}

export function getLang() { return curLang; }

export function setLang(next) {
  curLang = next === 'en' ? 'en' : 'zh';
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem('maplestrike.lang', curLang);
  } catch (_) {}
  applyUiLang();
  return curLang;
}

const STATIC_I18N = [
  ['#openArmory', '涂装勋章', 'Skins & Medals'],
  ['#openPlaza', '观战与快排', 'Plaza & QuickMatch'],
  ['#openLLM', '托管大模型', 'Hosted LLM'],
  ['#openCareer', '生涯档案', 'Career'],
  ['#openBoard', 'AI 天梯榜', 'Leaderboard'],
  ['#openSettings', '战术设置', 'Settings'],
  ['#openAbout', '关于', 'About'],
  ['#aboutTitle', '关于 枫击 MapleStrike · 第七区', 'About MapleStrike · Section 07'],
  ['#bootscreen .kicker', '枫击 MAPLESTRIKE // AI-NATIVE 战术竞技场', 'MAPLESTRIKE // AI-NATIVE TACTICAL ARENA'],
  ['#toggleLang', 'EN / 中文', '中文 / EN'],
  ['#resumeBtn', '继续', 'RESUME'],
  ['#restartBtn', '重开任务', 'RESTART'],
  ['#lobbyBtn', '返回大厅', 'LOBBY'],
  ['#redeployBtn', '重新部署', 'REDEPLOY'],
  ['#watchReplayBtn', '回放本局', 'WATCH REPLAY']
];

export function applyUiLang() {
  if (typeof document === 'undefined') return;
  const en = curLang === 'en';
  document.documentElement.lang = en ? 'en' : 'zh-CN';
  document.title = t('docTitle');
  for (const [sel, zhTxt, enTxt] of STATIC_I18N) {
    const el = document.querySelector(sel);
    if (el) el.textContent = en ? enTxt : zhTxt;
  }
}

/** 双语取值，支持 {placeholder} 插值。缺省 key 回退中文或直接回显。 */
export function t(key, vars) {
  let s = (curLang === 'en' && EN[key] !== undefined) ? EN[key] : ZH[key];
  if (s === undefined) return key;
  if (vars) for (const k of Object.keys(vars)) s = s.replaceAll('{' + k + '}', String(vars[k]));
  return s;
}

/** 质量档位显示名 */
export function qualityName(q) {
  return t(q === 'low' ? 'qLow' : q === 'ultra' ? 'qUltra' : 'qHigh');
}

/** 协议动作名 → HUD 显示名。协议层的 op 是机器标识，不出现在玩家界面。 */
const INTENT_CN = Object.freeze({
  move_to: '转移', hold: '固守', engage: '交火', reposition: '机动'
});
const INTENT_EN = Object.freeze({
  move_to: 'Move', hold: 'Hold', engage: 'Engage', reposition: 'Reposition'
});
export function intentName(op) {
  return curLang === 'en' ? (INTENT_EN[op] || 'Unknown') : (INTENT_CN[op] || '未知动作');
}
