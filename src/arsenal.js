/* ------------------------------------------------------------------
   军械库：四把差异化武器（数据驱动，渲染/音效/弹道共用一份定义）。
   伤害对齐：无人机血量 90–125，步枪身体 3 枪、爆头 1 枪。
------------------------------------------------------------------ */

export const ARSENAL = Object.freeze([
  {
    id: 'mk18', short: 'MK18', name: 'MK18 MOD 1', caliber: '5.56×45', cls: '突击步枪', mode: '全自动',
    rpm: 850, auto: true, mag: 30, reserve: 120, reload: 1.85,
    body: 42, head: 125, pellets: 1,
    spread: .0075, adsSpread: .0013, moveSpread: .0045, recoil: .0105, recoilYaw: .010
  },
  {
    id: 'mp7', short: 'MP7', name: 'MP7A2', caliber: '4.6×30', cls: '冲锋枪', mode: '全自动',
    rpm: 950, auto: true, mag: 40, reserve: 160, reload: 1.55,
    body: 30, head: 86, pellets: 1, range: 60,
    spread: .0095, adsSpread: .0035, moveSpread: .0018, recoil: .0072, recoilYaw: .013
  },
  {
    id: 'm24', short: 'M24', name: 'M24 SWS', caliber: '7.62×51', cls: '精确射手步枪', mode: '栓动单发',
    rpm: 52, auto: false, mag: 5, reserve: 25, reload: 2.6,
    body: 96, head: 260, pellets: 1, adsFov: 22,
    spread: .022, adsSpread: 0, moveSpread: .02, recoil: .045, recoilYaw: .006
  },
  {
    id: 'm870', short: 'M870', name: 'M870 MCS', caliber: '12 Gauge', cls: '霰弹枪', mode: '泵动 · 8 弹丸',
    rpm: 70, auto: false, mag: 6, reserve: 30, reload: 2.3,
    body: 17, head: 32, pellets: 8, range: 28,
    spread: .065, adsSpread: .045, moveSpread: .01, recoil: .036, recoilYaw: .012
  }
]);

export const MAX_GRENADES = 2;
