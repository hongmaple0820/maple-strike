/* ------------------------------------------------------------------
   战报分享卡：纯 Canvas 2D 绘制 1200×630（社交平台标准分享尺寸）。
------------------------------------------------------------------ */

export function renderBattleCard(b, profile, snap) {
  const W = 1200, H = 630;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  const FONT = '"Microsoft YaHei","PingFang SC",sans-serif';

  const bg = x.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#06080a'); bg.addColorStop(1, '#151c22');
  x.fillStyle = bg; x.fillRect(0, 0, W, H);
  x.strokeStyle = 'rgba(255,255,255,.035)'; x.lineWidth = 2;
  for (let i = -H; i < W; i += 26) { x.beginPath(); x.moveTo(i, H); x.lineTo(i + H, 0); x.stroke(); }
  const accent = b.win ? '#e0a458' : '#d64b3c';
  x.fillStyle = accent; x.fillRect(0, 0, 10, H);

  x.fillStyle = '#e0a458'; x.font = `600 20px ${FONT}`;
  x.fillText('枫击 MAPLESTRIKE  //  AI-NATIVE 战术竞技场', 60, 70);
  x.fillStyle = '#8b908c'; x.font = `18px ${FONT}`;
  const metaParts = [b.modeCn, b.stageName, b.diffLabel ? `强度：${b.diffLabel}` : '', `对手：${b.opponent}`].filter(Boolean);
  x.fillText(metaParts.join(' · '), 60, 104);

  x.fillStyle = accent; x.font = `200 120px ${FONT}`;
  x.fillText(b.win ? '胜利' : '战败', 52, 250);
  x.fillStyle = '#e8e9e6'; x.font = `22px ${FONT}`;
  x.fillText(b.title || '', 60, 296);

  if (b.grade) {
    const gc = b.gradeColor || '#e0a458';
    x.fillStyle = 'rgba(255,255,255,.04)';
    x.fillRect(1020, 44, 120, 86);
    x.strokeStyle = gc; x.lineWidth = 2;
    x.strokeRect(1020, 44, 120, 86);
    x.fillStyle = '#8b908c'; x.font = `12px ${FONT}`;
    x.fillText('战术评级', 1054, 66);
    x.fillStyle = gc; x.font = `700 46px Consolas,monospace`;
    x.fillText(String(b.grade), b.grade.length > 1 ? 1050 : 1066, 114);
  }

  const stats = [
    ['击杀', b.kills], ['爆头', b.headshots], ['命中率', b.acc + '%'],
    ['伤害', b.dmg], ['得分', String(b.score).padStart(6, '0')], ['用时', b.time]
  ];
  stats.forEach(([k, v], i) => {
    const cx = 60 + (i % 3) * 230, cy = 380 + Math.floor(i / 3) * 110;
    x.fillStyle = '#8b908c'; x.font = `16px ${FONT}`; x.fillText(k, cx, cy);
    x.fillStyle = '#e8e9e6'; x.font = `300 46px Consolas,monospace`; x.fillText(String(v), cx, cy + 50);
  });

  // 右侧档案卡
  x.fillStyle = 'rgba(255,255,255,.04)'; x.fillRect(800, 150, 340, 380);
  x.strokeStyle = 'rgba(255,255,255,.12)'; x.strokeRect(800.5, 150.5, 339, 379);
  x.fillStyle = '#8b908c'; x.font = `15px ${FONT}`; x.fillText('生涯代号', 830, 192);
  x.fillStyle = '#e8e9e6'; x.font = `600 30px ${FONT}`; x.fillText(profile.callsign, 830, 232);
  x.fillStyle = snap.rank.color || '#e0a458'; x.font = `600 40px ${FONT}`;
  x.fillText(snap.rank.name, 830, 310);
  x.fillStyle = '#e8e9e6'; x.font = `300 26px Consolas,monospace`;
  x.fillText(`段位分 ${snap.rating}  ${b.dR >= 0 ? '+' : ''}${b.dR}`, 830, 352);
  x.fillText(`Lv.${snap.level}   +${b.xpGain} XP`, 830, 396);
  x.fillStyle = 'rgba(255,255,255,.12)'; x.fillRect(830, 420, 280, 6);
  x.fillStyle = '#e0a458'; x.fillRect(830, 420, 280 * Math.min(1, snap.into / snap.need), 6);
  x.fillStyle = '#8b908c'; x.font = `15px ${FONT}`;
  x.fillText(`生涯 ${profile.matches} 场 · ${profile.wins} 胜 · ${profile.kills} 杀`, 830, 470);
  x.fillText(`战胜 AI ${profile.aiWins} / ${profile.aiMatches}`, 830, 500);

  x.fillStyle = 'rgba(255,255,255,.28)'; x.font = `14px ${FONT}`;
  x.fillText(new Date().toLocaleString('zh-CN') + ' · 第七区 · 浏览器即玩，人类 × 大模型同场竞技', 60, H - 34);
  /* 分享卡天然会被转发：底部带官网与仓库，给看到图的人一个试玩 / 点 Star 的入口 */
  x.textAlign = 'right';
  x.fillStyle = 'rgba(255,255,255,.34)'; x.font = `13px ${FONT}`;
  x.fillText('strike.hongmaple.top', W - 60, H - 56);
  x.fillStyle = '#f6c453'; x.font = `600 14px ${FONT}`;
  x.fillText('★ github.com/hongmaple0820/maple-strike', W - 60, H - 34);
  x.textAlign = 'left';
  return c.toDataURL('image/png');
}
