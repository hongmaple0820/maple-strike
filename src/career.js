/* ------------------------------------------------------------------
   生涯档案：等级 / 经验 / Elo 段位 / 战绩历史（本地持久化）。
   这是「玩完即走」→「每局都有成长」的闭环核心。
------------------------------------------------------------------ */

const KEY = 'maplestrike.career.v1';

export const RANKS = Object.freeze([
  { name: '青铜', min: 0, color: '#b0824f' },
  { name: '白银', min: 1050, color: '#b9c2c8' },
  { name: '黄金', min: 1150, color: '#e0b458' },
  { name: '铂金', min: 1260, color: '#7fd0c8' },
  { name: '钻石', min: 1380, color: '#7fb3ff' },
  { name: '大师', min: 1520, color: '#c48cff' },
  { name: '枫击传奇', min: 1700, color: '#ff7a48' }
]);

export const MODE_CN = Object.freeze({
  engine: '清剿战 · 内置算法',
  agent: '清剿战 · 外部 Agent',
  'duel-ai': 'AI 单挑 1v1',
  'duel-human': '真人对战 1v1'
});

export function rankOf(rating) {
  let r = RANKS[0];
  for (const x of RANKS) if (rating >= x.min) r = x;
  return r;
}

export function levelOf(xp) {
  let level = 1, rest = Math.max(0, xp | 0), need = 200;
  while (rest >= need) { rest -= need; level++; need = 200 + (level - 1) * 80; }
  return { level, into: rest, need };
}

function blank() {
  return {
    callsign: '特工-' + String(Math.floor(1000 + Math.random() * 9000)),
    xp: 0, rating: 1000,
    matches: 0, wins: 0, losses: 0, kills: 0, deaths: 0,
    shots: 0, hits: 0, headshots: 0, damage: 0,
    bestScore: 0, timePlayed: 0, aiMatches: 0, aiWins: 0,
    barrelKills: 0, empStuns: 0, highgroundKills: 0,
    bossKills: 0, maxCombo: 0, nightmareWins: 0, sRanks: 0,
    bestEndlessWave: 0, stageRecords: {},
    skinId: 'tactical',
    medals: [],
    history: []
  };
}

export const MEDALS = Object.freeze([
  { id: 'first_win',  name: '首战告捷', desc: '赢得任意一场对局', check: p => p.wins >= 1 },
  { id: 'sharpshot',  name: '爆头专家', desc: '累计达成 5 次致命爆头', check: p => p.headshots >= 5 },
  { id: 'ai_slayer',  name: 'AI 终结者', desc: '击败任意 AI 对手', check: p => p.aiWins >= 1 },
  { id: 'pyro',       name: '爆破艺术', desc: '通过油桶殉爆消灭敌方单位', check: p => (p.barrelKills || 0) >= 1 },
  { id: 'emp_master', name: '电磁战术师', desc: '使用 EMP 脉冲雷命中目标', check: p => (p.empStuns || 0) >= 1 },
  { id: 'highground', name: '制高点主宰', desc: '在高台/二楼达成击杀', check: p => (p.highgroundKills || 0) >= 1 },
  { id: 'nightmare_win', name: '噩梦征服者', desc: '在「噩梦」AI 强度下赢得对局', check: p => (p.nightmareWins || 0) >= 1 },
  { id: 'boss_slayer',   name: '零号终结者', desc: '击败任意指挥官 BOSS', check: p => (p.bossKills || 0) >= 1 },
  { id: 'combo_king',    name: '连击大师',   desc: '单局达成 5 连击或更高战术倍率', check: p => (p.maxCombo || 0) >= 5 },
  { id: 'rank_s',        name: '完美行动',   desc: '获得 S 或 S+ 战术评级', check: p => (p.sRanks || 0) >= 1 }
]);

export class Career {
  constructor() {
    this.profile = blank();
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (raw && typeof raw === 'object') Object.assign(this.profile, raw);
      if (!Array.isArray(this.profile.history)) this.profile.history = [];
      if (!Array.isArray(this.profile.medals)) this.profile.medals = [];
      if (!this.profile.stageRecords || typeof this.profile.stageRecords !== 'object') this.profile.stageRecords = {};
    } catch (_) {}
  }

  save() { try { localStorage.setItem(KEY, JSON.stringify(this.profile)); } catch (_) {} }

  setSkin(id) { this.profile.skinId = id; this.save(); }

  bumpStat(key, n = 1) {
    this.profile[key] = (this.profile[key] || 0) + n;
    const unlocked = this.checkMedals();
    this.save();
    return unlocked;
  }

  checkMedals() {
    const newly = [];
    for (const m of MEDALS) {
      if (!this.profile.medals.includes(m.id) && m.check(this.profile)) {
        this.profile.medals.push(m.id);
        newly.push(m);
      }
    }
    return newly;
  }

  setCallsign(v) {
    const s = String(v || '').replace(/[<>&"'`]/g, '').trim().slice(0, 16);
    if (s) { this.profile.callsign = s; this.save(); }
  }

  snapshot() {
    const p = this.profile;
    return { ...levelOf(p.xp), rank: rankOf(p.rating), rating: p.rating };
  }

  /** 记录一局：返回经验、段位分变化与升级信息。 */
  record(r) {
    const p = this.profile;
    const before = this.snapshot();
    p.matches++;
    if (r.win) p.wins++; else p.losses++;
    p.kills += r.kills | 0; if (r.died) p.deaths++;
    p.shots += r.shots | 0; p.hits += r.hits | 0; p.headshots += r.headshots | 0;
    p.damage += r.dmg | 0; p.bestScore = Math.max(p.bestScore, r.score | 0);
    p.timePlayed += Math.max(0, r.duration || 0);
    if (r.oppKind === 'agent' || r.oppKind === 'engine') { p.aiMatches++; if (r.win) p.aiWins++; }
    if (r.win && r.difficulty === 'nightmare') p.nightmareWins = (p.nightmareWins || 0) + 1;
    if (r.bossKills) p.bossKills = (p.bossKills || 0) + r.bossKills;
    if ((r.maxCombo || 0) > (p.maxCombo || 0)) p.maxCombo = r.maxCombo;
    if (r.grade === 'S+' || r.grade === 'S') p.sRanks = (p.sRanks || 0) + 1;
    if ((r.wavesCleared || 0) > (p.bestEndlessWave || 0)) p.bestEndlessWave = r.wavesCleared;

    if (r.stageId) {
      const rankOrd = { 'S+': 5, S: 4, A: 3, B: 2, C: 1 };
      const prev = p.stageRecords[r.stageId] || { cleared: false, bestScore: 0, bestGrade: 'C', bestWave: 0 };
      const bestGrade = (rankOrd[r.grade] || 0) >= (rankOrd[prev.bestGrade] || 0) ? (r.grade || prev.bestGrade) : prev.bestGrade;
      p.stageRecords[r.stageId] = {
        cleared: prev.cleared || !!r.win,
        bestScore: Math.max(prev.bestScore || 0, r.score | 0),
        bestGrade,
        bestWave: Math.max(prev.bestWave || 0, r.wavesCleared | 0)
      };
    }

    const opp = r.oppRating ?? 1050;
    const exp = 1 / (1 + Math.pow(10, (opp - p.rating) / 400));
    const dR = Math.round(32 * ((r.win ? 1 : 0) - exp));
    p.rating = Math.max(100, p.rating + dR);

    const diffXpMul = r.difficulty === 'nightmare' ? 1.5 : r.difficulty === 'hard' ? 1.25 : r.difficulty === 'easy' ? 0.8 : 1.0;
    const acc = r.shots ? r.hits / r.shots : 0;
    const xpGain = Math.round((40 + (r.kills | 0) * 25 + (r.headshots | 0) * 15 + (r.win ? 120 : 0)
      + Math.round(acc * 60) + Math.min(90, Math.round((r.score | 0) / 100))) * diffXpMul);
    p.xp += xpGain;

    p.history.unshift({
      ts: Date.now(), mode: r.mode, modeCn: MODE_CN[r.mode] || r.mode, win: !!r.win,
      kills: r.kills | 0, score: r.score | 0, acc: Math.round(acc * 100),
      grade: r.grade || '', stageName: r.stageName || '',
      opponent: String(r.opponent || '').slice(0, 24), dR
    });
    p.history = p.history.slice(0, 12);
    const newMedals = this.checkMedals();
    this.save();
    const after = this.snapshot();
    return { xpGain, dR, before, after, levelUp: after.level > before.level, rankUp: after.rank.name !== before.rank.name, newMedals };
  }
}
