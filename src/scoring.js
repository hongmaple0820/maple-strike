/* ------------------------------------------------------------------
   深度战术积分系统：动态连击倍率（×1.0 → ×4.0）、9 类风格加分、
   终局速度/精准/生存/难度倍率加分与 S+ / S / A / B / C 评级引擎。
------------------------------------------------------------------ */

export const COMBO_WINDOW = 6.0;

export const GRADE_STYLE = Object.freeze({
  'S+': { color: '#ff7a48', note: '传奇统御 · 零失误巅峰战术执行' },
  S:    { color: '#e0a458', note: '王牌特工 · 火力与机动完美协同' },
  A:    { color: '#7fb3c8', note: '精锐表现 · 战术节奏稳健高效' },
  B:    { color: '#6fcf97', note: '合格完成 · 仍可提升连击与精准度' },
  C:    { color: '#8b908c', note: '艰难突围 · 建议多利用掩体与爆头线' }
});

export class ScoreTracker {
  constructor(difficultyMul = 1.0) {
    this.reset(difficultyMul);
  }

  reset(difficultyMul = 1.0) {
    this.score = 0;
    this.combatScore = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.comboT = 0;
    this.difficultyMul = Number(difficultyMul) || 1.0;
    this.waveDmg = 0;
    this.stats = {
      headshots: 0,
      oneShots: 0,
      highgroundKills: 0,
      dodgeKills: 0,
      empKills: 0,
      barrelKills: 0,
      shieldBreaks: 0,
      bossKills: 0,
      flawlessWaves: 0
    };
  }

  get multiplier() {
    if (this.combo >= 9) return 4.0;
    if (this.combo >= 7) return 3.5;
    if (this.combo >= 5) return 3.0;
    if (this.combo === 4) return 2.5;
    if (this.combo === 3) return 2.0;
    if (this.combo === 2) return 1.5;
    return 1.0;
  }

  update(dt) {
    if (this.comboT > 0) {
      this.comboT = Math.max(0, this.comboT - dt);
      if (this.comboT <= 0) this.combo = 0;
    }
  }

  recordHit(base = 15) {
    const pts = Math.round(base);
    this.score += pts;
    this.combatScore += pts;
    return pts;
  }

  addBonus(kind, basePoints, label, bumpCombo = true) {
    if (bumpCombo) {
      this.combo++;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;
      this.comboT = COMBO_WINDOW;
    }
    if (kind && Object.prototype.hasOwnProperty.call(this.stats, kind)) {
      this.stats[kind]++;
    }
    const mult = bumpCombo ? this.multiplier : 1.0;
    const awarded = Math.round(basePoints * mult * this.difficultyMul);
    this.score += awarded;
    this.combatScore += awarded;
    return {
      awarded,
      label,
      multiplier: mult,
      combo: this.combo,
      kind
    };
  }

  onPlayerDamage(hpDmg) {
    const d = Math.max(0, Number(hpDmg) || 0);
    this.waveDmg += d;
    if (d >= 12 && this.comboT > 0) {
      this.comboT = Math.max(0, this.comboT - 1.2);
      if (this.comboT <= 0) this.combo = 0;
    }
  }

  onWaveClear(waveNum = 1) {
    const events = [];
    const basePts = Math.round(400 * waveNum * this.difficultyMul);
    this.score += basePts;
    events.push({ kind: 'waveClear', awarded: basePts, label: `第 ${waveNum} 波肃清` });

    if (this.waveDmg === 0) {
      this.stats.flawlessWaves++;
      const flawPts = Math.round(500 * this.difficultyMul);
      this.score += flawPts;
      events.push({ kind: 'flawlessWaves', awarded: flawPts, label: '无伤清波' });
    }
    this.waveDmg = 0;
    return events;
  }

  finalize({
    win = false,
    durationSec = 30,
    parTime = 50,
    shots = 0,
    hits = 0,
    hp = 100,
    armor = 100,
    wavesCleared = 0,
    isDuel = false
  } = {}) {
    const breakdown = [];
    let bonusTotal = 0;
    const acc = shots > 0 ? hits / shots : 0;

    if (win && parTime > 0) {
      const ratio = Math.max(0, (parTime * 1.4 - durationSec) / (parTime * 1.4));
      const speedPts = Math.round(ratio * 800 * this.difficultyMul);
      if (speedPts > 0) {
        bonusTotal += speedPts;
        breakdown.push({ label: '速度加分', points: speedPts });
      }
    }

    let accBase = 0;
    if (acc >= 0.65) accBase = 600;
    else if (acc >= 0.48) accBase = 380;
    else if (acc >= 0.32) accBase = 180;
    if (accBase > 0) {
      const accPts = Math.round(accBase * this.difficultyMul);
      bonusTotal += accPts;
      breakdown.push({ label: `精准加分 (${Math.round(acc * 100)}%)`, points: accPts });
    }

    if (win) {
      const survPts = Math.round((Math.max(0, hp) * 4 + Math.max(0, armor) * 2) * this.difficultyMul);
      if (survPts > 0) {
        bonusTotal += survPts;
        breakdown.push({ label: '生存状态', points: survPts });
      }
      if (hp >= 99.5) {
        const perfPts = Math.round(400 * this.difficultyMul);
        bonusTotal += perfPts;
        breakdown.push({ label: '完美无伤', points: perfPts });
      }
    }

    if (wavesCleared > 0 && parTime === 0) {
      const wavePts = Math.round(wavesCleared * 350 * this.difficultyMul);
      bonusTotal += wavePts;
      breakdown.push({ label: `波次推进 (${wavesCleared}波)`, points: wavePts });
    }

    const finalScore = this.score + bonusTotal;
    this.score = finalScore;

    let grade = 'C';
    if (!win) {
      grade = finalScore >= 2400 || wavesCleared >= 3 ? 'B' : 'C';
    } else {
      let pts = 0;
      if (acc >= 0.52) pts += 2;
      else if (acc >= 0.35) pts += 1;

      if (this.maxCombo >= 5) pts += 2;
      else if (this.maxCombo >= 3) pts += 1;

      if (hp >= 85) pts += 2;
      else if (hp >= 50) pts += 1;

      if (parTime > 0 && durationSec <= parTime) pts += 2;
      else if (parTime > 0 && durationSec <= parTime * 1.25) pts += 1;
      else if (isDuel && durationSec <= 40) pts += 2;

      if (this.difficultyMul >= 1.35) pts += 1;
      if (this.stats.flawlessWaves > 0 || this.stats.headshots >= 2) pts += 1;

      if (pts >= 8 && this.difficultyMul >= 1.0 && hp >= 70) grade = 'S+';
      else if (pts >= 6) grade = 'S';
      else if (pts >= 4) grade = 'A';
      else if (pts >= 2) grade = 'B';
      else grade = 'C';
    }

    const style = GRADE_STYLE[grade] || GRADE_STYLE.C;
    return {
      finalScore,
      grade,
      gradeColor: style.color,
      gradeNote: style.note,
      breakdown,
      maxCombo: this.maxCombo,
      bonusTotal
    };
  }
}
