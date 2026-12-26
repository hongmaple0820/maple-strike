/* --------------------------------------------------------------------------
   MapleStrike 游戏本体联邦模块（src/game-federation.js）
   --------------------------------------------------------------------------
   1. 大厅统一居中双轮播（挂载在 #bootscreen 内，进入战斗自动随大厅隐藏，零遮挡）：
      - 赞助商轮播 #gameSponsorRail（首位固定主站官网，左右箭头 + <=5 滑动圆点 + 居中 + 4500ms）
      - 本地公告轮播 #gameNoticeBar（不置顶，MapleStrike 游戏本地公告 6 条 + 左右箭头 + <=5 滑动圆点 + 居中）
      - 关闭仅存内存变量（刷新或重新进入游戏自动恢复，大厅顶栏保留极简「恢复横幅」微标）
   2. 关于弹窗 #aboutModal 接入主站数据源：
      - 主站三频道引流入口（AI 资讯 / 博客 / 软件推荐）
      - 3 张社群二维码（微信群 / 知识星球 / 微信公众号）主站优先 + 本地发版兜底
      - 赞助商、作品矩阵（标记当前站）、友情链接（自动过滤本站）
-------------------------------------------------------------------------- */

const MASTER_ORIGIN = 'https://scale-os.hongmaple.top';
const OFFICIAL_SITE_ORIGIN = 'https://strike.hongmaple.top';
const RAIL_INTERVAL_MS = 4500;
const NOTICE_INTERVAL_MS = 5500;
const MAX_DOTS = 5;

let railDismissed = false;
let noticeDismissed = false;
let currentLang = 'zh';
let callbacks = { openAbout: null, openUpdates: null, getLang: null };

let sponsorsPayload = null;
let worksPayload = null;
let friendsPayload = null;

let railTimer = 0;
let railIdx = 0;
let railSlides = [];
let noticeTimer = 0;
let noticeIdx = 0;
let worksGroup = 'all';

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function getMdc() {
  return (typeof window !== 'undefined' && window.MapleDataClient) || null;
}

function isEn() {
  return currentLang === 'en';
}

function computeDots(active, total) {
  const mdc = getMdc();
  if (mdc && typeof mdc.computePaginationWindow === 'function') {
    return mdc.computePaginationWindow(active, total, MAX_DOTS);
  }
  const cap = Math.min(total, MAX_DOTS);
  let start = Math.max(0, active - Math.floor(cap / 2));
  if (start + cap > total) start = Math.max(0, total - cap);
  const indices = [];
  for (let i = 0; i < cap; i++) indices.push(start + i);
  return { indices, hasPrevWindow: start > 0, hasNextWindow: start + cap < total };
}

function renderDotsHtml(active, total, labels, attrName) {
  if (total < 2) return '';
  const win = computeDots(active, total);
  return '<div class="gm-car-dots" role="tablist">' +
    win.indices.map((dotIdx, pos) => {
      const isEdge = (pos === 0 && win.hasPrevWindow) || (pos === win.indices.length - 1 && win.hasNextWindow);
      const cls = 'gm-car-dot' + (dotIdx === active ? ' is-active' : '') + (isEdge ? ' is-edge' : '');
      return '<button type="button" class="' + cls + '" ' + attrName + '="' + dotIdx + '" role="tab" aria-selected="' + String(dotIdx === active) + '" aria-label="' + esc(labels[dotIdx] || ('Slide ' + (dotIdx + 1))) + '"></button>';
    }).join('') +
  '</div>';
}

function syncRestoreBtn() {
  const btn = document.getElementById('restoreGameBanners');
  if (!btn) return;
  btn.hidden = !(railDismissed || noticeDismissed);
  btn.textContent = isEn() ? 'Restore Bars' : '恢复横幅';
}

/* ── 1. 大厅赞助商轮播（首位固定主站）────────────────────────────────────── */
function stopRail() {
  if (railTimer) { clearInterval(railTimer); railTimer = 0; }
}

function startRail() {
  stopRail();
  if (railDismissed || railSlides.length < 2 || document.hidden) return;
  railTimer = window.setInterval(() => {
    railIdx = (railIdx + 1) % railSlides.length;
    paintRail();
  }, RAIL_INTERVAL_MS);
}

function stepRail(delta) {
  if (railSlides.length < 2) return;
  railIdx = (railIdx + delta + railSlides.length) % railSlides.length;
  paintRail();
  startRail();
}

function rebuildRailSlides() {
  const mdc = getMdc();
  const src = sponsorsPayload || (mdc ? mdc.getFallback('sponsors') : null);
  const en = isEn();
  if (mdc && src) {
    railSlides = mdc.buildSubsiteRailSlides(src, {
      siteId: 'maple-strike',
      siteName: 'MapleStrike',
      lang: en ? 'en' : 'zh',
      aboutGuide: {
        href: '#about',
        name: '关于枫击 · 社群与生态',
        nameEn: 'About MapleStrike · Community',
        copy: '查看微信交流群、知识星球、公众号、鸿枫作品矩阵与友情链接',
        copyEn: 'WeChat group, Knowledge Planet, Official Account, Works & Friends',
        cta: '打开关于',
        ctaEn: 'About',
        onClick: () => callbacks.openAbout && callbacks.openAbout(),
      },
      sponsorGuide: {
        href: OFFICIAL_SITE_ORIGIN + '/sponsor.html',
        name: '赞助商与伙伴席位',
        nameEn: 'Sponsor & Partner Slot',
        copy: '查看生态伙伴推荐与赞助原则 · 付费或分成合作，联系作者本人',
        copyEn: 'Partner recommendations & sponsorship disclosure',
        cta: '赞助说明',
        ctaEn: 'Sponsors',
      },
    });
  } else {
    railSlides = [
      {
        id: 'author-site',
        kind: 'author',
        sponsored: false,
        external: true,
        badge: en ? 'Official Site' : '主站官网',
        name: en ? 'SCALE OS · Official Site' : '鸿枫 · 主站官网',
        copy: en ? 'More works, AI news, engineering blog & software picks' : '更多作品、AI 资讯、原创博客与精选软件推荐',
        cta: en ? 'Visit Master' : '访问主站',
        href: MASTER_ORIGIN + '/',
      },
    ];
  }
}

function paintRail() {
  const host = document.getElementById('gameSponsorRail');
  if (!host) return;
  if (railDismissed || !railSlides.length) {
    host.hidden = true;
    syncRestoreBtn();
    return;
  }
  if (railIdx < 0 || railIdx >= railSlides.length) railIdx = 0;
  const en = isEn();
  const labels = railSlides.map((s) => s.name);
  host.hidden = false;
  host.innerHTML =
    '<div class="gm-car-inner">' +
      '<div class="gm-car-side">' +
        '<span class="gm-car-tag">' + (en ? 'PARTNER' : '主站与伙伴') + '</span>' +
        (railSlides.length > 1 ? '<button type="button" class="gm-car-arrow" data-gm-rail-prev aria-label="' + (en ? 'Previous' : '上一条') + '">&#8249;</button>' : '') +
      '</div>' +
      '<div class="gm-car-center">' +
        railSlides.map((item, k) => {
          const ext = item.external
            ? (' target="_blank" rel="' + (item.sponsored ? 'sponsored noopener noreferrer' : 'noopener noreferrer') + '"')
            : '';
          const badgeCls = item.kind === 'author' ? 'gm-car-badge is-author' : item.kind === 'partner' ? 'gm-car-badge is-partner' : 'gm-car-badge';
          return '<a class="gm-car-slide' + (k === railIdx ? ' is-active' : '') + '" href="' + esc(item.href) + '"' + ext + ' data-gm-slide-idx="' + k + '">' +
            '<span class="' + badgeCls + '">' + esc(item.badge) + '</span>' +
            '<span class="gm-car-name">' + esc(item.name) + '</span>' +
            '<span class="gm-car-copy">' + esc(item.copy) + '</span>' +
            '<span class="gm-car-cta">' + esc(item.cta) + ' ↗</span>' +
          '</a>';
        }).join('') +
      '</div>' +
      '<div class="gm-car-side">' +
        renderDotsHtml(railIdx, railSlides.length, labels, 'data-gm-rail-dot') +
        (railSlides.length > 1 ? '<button type="button" class="gm-car-arrow" data-gm-rail-next aria-label="' + (en ? 'Next' : '下一条') + '">&#8250;</button>' : '') +
        '<button type="button" class="gm-car-close" data-gm-rail-close aria-label="' + (en ? 'Hide for now' : '暂时收起') + '" title="' + (en ? 'Hide for now (auto-restores on reload)' : '暂时收起（刷新或重进自动恢复）') + '">×</button>' +
      '</div>' +
    '</div>';

  host.querySelectorAll('[data-gm-slide-idx]').forEach((a) => {
    const k = Number(a.getAttribute('data-gm-slide-idx'));
    const slide = railSlides[k];
    if (slide && typeof slide.onClick === 'function') {
      a.addEventListener('click', (e) => { e.preventDefault(); slide.onClick(); });
    }
  });
  const prevBtn = host.querySelector('[data-gm-rail-prev]');
  const nextBtn = host.querySelector('[data-gm-rail-next]');
  const closeBtn = host.querySelector('[data-gm-rail-close]');
  if (prevBtn) prevBtn.addEventListener('click', () => stepRail(-1));
  if (nextBtn) nextBtn.addEventListener('click', () => stepRail(1));
  if (closeBtn) closeBtn.addEventListener('click', () => {
    stopRail();
    railDismissed = true;
    host.hidden = true;
    syncRestoreBtn();
  });
  host.querySelectorAll('[data-gm-rail-dot]').forEach((dot) => {
    dot.addEventListener('click', () => {
      const n = Number(dot.getAttribute('data-gm-rail-dot'));
      if (Number.isFinite(n)) { railIdx = n; paintRail(); startRail(); }
    });
  });
  syncRestoreBtn();
}

/* ── 2. 大厅本地公告轮播（MapleStrike 游戏本地公告，不拉主站公告）──────────── */
function getLocalNotices() {
  const en = isEn();
  return [
    {
      tag: 'v2.2.0',
      text: en
        ? 'Dual-source traffic HUD live: total PV/UV + real-time WebSocket online count & GitHub Stars.'
        : 'v2.2.0 已上线：双源统计 HUD、实时 WebSocket 在线会话与 GitHub 实时星数同步。',
      action: () => callbacks.openUpdates && callbacks.openUpdates(),
    },
    {
      tag: en ? '2v2 AI' : '2v2 僚机',
      text: en
        ? 'Toggle 2v2 AI Wingman in lobby loadout for tactical callouts, flank support & team combos.'
        : '大厅协同栏可切换「2v2 AI 僚机」，体验实时战术推演、侧翼支援与协同清剿。',
      action: () => callbacks.openUpdates && callbacks.openUpdates(),
    },
    {
      tag: en ? 'AGENT API' : 'Agent 接入',
      text: en
        ? 'Pure-GET Agent gateway lets external LLMs battle in real time with CoT thought streams.'
        : '纯 GET 接入网关支持外部大模型直接入座对战，观战视角实时展示双方思维链推演。',
      action: () => callbacks.openUpdates && callbacks.openUpdates(),
    },
    {
      tag: en ? 'MAPS' : '三大战区',
      text: en
        ? 'Three procedural PBR arenas (Section 07 / Harbor Rain / Dome Core) with BO1/BO3/BO5 formats.'
        : '三大程序化 PBR 战区（第七区 / 凛冬港·雨夜 / 穹顶·核心）与 BO1/BO3/BO5 赛制全开放。',
      action: () => callbacks.openUpdates && callbacks.openUpdates(),
    },
    {
      tag: en ? 'REPLAY' : '3D 录像',
      text: en
        ? 'Built-in 3D match replay with free orbit, POV & top-down tactical camera switching.'
        : '内置 3D 战局录像回放：支持自由环绕、主视角与战术俯视多机位进度拖拽。',
      action: () => callbacks.openUpdates && callbacks.openUpdates(),
    },
    {
      tag: en ? 'FREE AI' : '免密即玩',
      text: en
        ? 'Built-in 4-tier tactical AI (Rookie to Nightmare) works offline with zero API keys.'
        : '内置 4 档战术 AI（新兵至噩梦）离线即玩无需 API Key，进入战斗自动隐藏大厅横幅。',
      action: () => callbacks.openAbout && callbacks.openAbout(),
    },
  ];
}

function stopNotice() {
  if (noticeTimer) { clearInterval(noticeTimer); noticeTimer = 0; }
}

function startNotice() {
  stopNotice();
  const list = getLocalNotices();
  if (noticeDismissed || list.length < 2 || document.hidden) return;
  noticeTimer = window.setInterval(() => {
    noticeIdx = (noticeIdx + 1) % list.length;
    paintNotice();
  }, NOTICE_INTERVAL_MS);
}

function stepNotice(delta) {
  const list = getLocalNotices();
  if (list.length < 2) return;
  noticeIdx = (noticeIdx + delta + list.length) % list.length;
  paintNotice();
  startNotice();
}

function paintNotice() {
  const host = document.getElementById('gameNoticeBar');
  if (!host) return;
  const items = getLocalNotices();
  if (noticeDismissed || !items.length) {
    host.hidden = true;
    syncRestoreBtn();
    return;
  }
  if (noticeIdx < 0 || noticeIdx >= items.length) noticeIdx = 0;
  const en = isEn();
  const labels = items.map((i) => i.tag);
  host.hidden = false;
  host.innerHTML =
    '<div class="gm-car-inner">' +
      '<div class="gm-car-side">' +
        '<span class="gm-car-tag is-notice">' + (en ? 'NOTICE' : '站内公告') + '</span>' +
        '<button type="button" class="gm-car-arrow" data-gm-ln-prev aria-label="' + (en ? 'Previous notice' : '上一条公告') + '">&#8249;</button>' +
      '</div>' +
      '<div class="gm-car-center" role="status" aria-live="polite">' +
        items.map((it, k) =>
          '<button type="button" class="gm-car-slide gm-car-btn-slide' + (k === noticeIdx ? ' is-active' : '') + '" data-gm-ln-open="' + k + '">' +
            '<span class="gm-car-badge is-notice">[' + esc(it.tag) + ']</span>' +
            '<span class="gm-car-copy">' + esc(it.text) + '</span>' +
          '</button>'
        ).join('') +
      '</div>' +
      '<div class="gm-car-side">' +
        renderDotsHtml(noticeIdx, items.length, labels, 'data-gm-ln-dot') +
        '<button type="button" class="gm-car-arrow" data-gm-ln-next aria-label="' + (en ? 'Next notice' : '下一条公告') + '">&#8250;</button>' +
        '<button type="button" class="gm-car-close" data-gm-ln-close aria-label="' + (en ? 'Hide notice for now' : '暂时收起公告') + '" title="' + (en ? 'Hide for now (auto-restores on reload)' : '暂时收起（刷新或重进自动恢复）') + '">×</button>' +
      '</div>' +
    '</div>';

  host.querySelectorAll('[data-gm-ln-open]').forEach((btn) => {
    const k = Number(btn.getAttribute('data-gm-ln-open'));
    btn.addEventListener('click', () => {
      if (items[k] && typeof items[k].action === 'function') items[k].action();
    });
  });
  host.querySelector('[data-gm-ln-prev]')?.addEventListener('click', () => stepNotice(-1));
  host.querySelector('[data-gm-ln-next]')?.addEventListener('click', () => stepNotice(1));
  host.querySelector('[data-gm-ln-close]')?.addEventListener('click', () => {
    stopNotice();
    noticeDismissed = true;
    host.hidden = true;
    syncRestoreBtn();
  });
  host.querySelectorAll('[data-gm-ln-dot]').forEach((dot) => {
    dot.addEventListener('click', () => {
      const n = Number(dot.getAttribute('data-gm-ln-dot'));
      if (Number.isFinite(n)) { noticeIdx = n; paintNotice(); startNotice(); }
    });
  });
  syncRestoreBtn();
}

/* ── 3. 关于弹窗接入：3 频道入口 / 3 码主站源容错 / 赞助 / 作品矩阵 / 友链 ── */
function bindMasterQrsInAbout(mdc) {
  const qrs = mdc.resolveCommunityQrUrls(sponsorsPayload, {
    localWechatQr: './docs/assets/wechat-group-qr.webp',
    localZsxqQr: './docs/assets/knowledge-planet-poster.webp',
    localWechatPublicQr: './docs/assets/wechat-public-qr.jpg',
  });
  const wxGroupImg = document.getElementById('aboutQrGroupImg');
  const zsxqImg = document.getElementById('aboutQrZsxqImg');
  const wxMpImg = document.getElementById('aboutQrMpImg');
  if (wxGroupImg) mdc.bindResilientImg(wxGroupImg, qrs.wechat);
  if (zsxqImg) mdc.bindResilientImg(zsxqImg, qrs.zsxq.concat(['./docs/assets/zsxq.jpg']));
  if (wxMpImg) mdc.bindResilientImg(wxMpImg, qrs.wechatPublic.concat(['./docs/assets/wxMp.png']));
  const groupLbl = document.getElementById('aboutQrGroup');
  if (groupLbl) groupLbl.textContent = isEn() ? 'WeChat Tech Group' : '微信技术交流群';
}

function renderAboutFederation(mdc) {
  const en = isEn();

  const masterLinksHost = document.getElementById('aboutMasterLinks');
  if (masterLinksHost) {
    const links = (mdc && Array.isArray(mdc.MASTER_NAV_LINKS)) ? mdc.MASTER_NAV_LINKS : [
      { label: 'AI 资讯', labelEn: 'AI News', url: MASTER_ORIGIN + '/ai-news' },
      { label: '博客', labelEn: 'Blog', url: MASTER_ORIGIN + '/blog' },
      { label: '软件推荐', labelEn: 'Software', url: MASTER_ORIGIN + '/software' },
    ];
    masterLinksHost.innerHTML =
      '<span class="gm-ml-tag mono">' + (en ? 'SCALE OS MASTER' : '主站频道直达') + '</span>' +
      links.map((l) =>
        '<a class="gm-ml-link" href="' + esc(l.url) + '" target="_blank" rel="noopener noreferrer">' + esc(en ? l.labelEn : l.label) + ' ↗</a>'
      ).join('') +
      '<a class="gm-ml-link" href="' + OFFICIAL_SITE_ORIGIN + '/" target="_blank" rel="noopener noreferrer">' + (en ? 'Official Site ↗' : '游戏官网 ↗') + '</a>';
  }

  if (!mdc) return;

  const commercial = mdc.getCommercialSponsors(sponsorsPayload);
  const primary = commercial.find((s) => /opendesign/i.test(String(s.id || s.name || ''))) || commercial[0];
  if (primary && primary.url) {
    const cta = document.getElementById('aboutPartnerCta');
    if (cta) cta.setAttribute('href', primary.url);
  }
  const extraHost = document.getElementById('aboutExtraSponsors');
  if (extraHost) {
    const extras = commercial.filter((s) => s !== primary);
    extraHost.innerHTML = extras.map((s) =>
      '<div class="aboutpartner" style="margin-top:8px">' +
        '<div class="apmain"><b>' + esc(en ? (s.nameEn || s.name) : s.name) + '</b><p>' + esc(en ? (s.taglineEn || s.bannerTextEn || s.tagline || '') : (s.tagline || s.bannerText || '')) + '</p></div>' +
        '<a class="apbtn" href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer sponsored">' + esc(en ? (s.ctaLabelEn || 'Try Now') : (s.ctaLabel || '立即体验')) + ' ↗</a>' +
      '</div>'
    ).join('');
  }

  bindMasterQrsInAbout(mdc);

  const fedHost = document.getElementById('aboutFederationArea');
  if (!fedHost) return;

  const allWorks = (worksPayload && Array.isArray(worksPayload.works)) ? worksPayload.works : [];
  const groups = [
    { id: 'all', label: en ? 'All' : '全部' },
    { id: 'flagship', label: en ? 'Flagship' : '旗舰' },
    { id: 'opensource', label: en ? 'Open Source' : '开源' },
    { id: 'online', label: en ? 'Online' : '在线' },
  ];
  const filteredWorks = worksGroup === 'all' ? allWorks : allWorks.filter((w) => w.group === worksGroup);
  const friends = mdc.filterFriendsForSubsite(friendsPayload, 'maple-strike');

  fedHost.innerHTML =
    (allWorks.length
      ? ('<div class="gm-fed-sec">' +
          '<div class="gm-fed-head">' +
            '<div class="lbl">' + (en ? 'HONGMAPLE WORKS MATRIX · SCALE OS SSOT' : '鸿枫作品矩阵 · 数据源同步自主站') + '</div>' +
            '<a class="gm-fed-more mono" href="' + MASTER_ORIGIN + '/works" target="_blank" rel="noopener noreferrer">' + (en ? 'All Works ↗' : '主站完整矩阵 ↗') + '</a>' +
          '</div>' +
          '<div class="gm-fed-tabs">' +
            groups.map((g) => {
              const cnt = g.id === 'all' ? allWorks.length : allWorks.filter((w) => w.group === g.id).length;
              return '<button type="button" class="gm-fed-tab' + (g.id === worksGroup ? ' sel' : '') + '" data-gm-wgroup="' + g.id + '">' + esc(g.label) + ' (' + cnt + ')</button>';
            }).join('') +
          '</div>' +
          '<div class="gm-fed-grid">' +
            filteredWorks.map((w) => {
              const self = mdc.isCurrentWork(w, 'maple-strike');
              return '<div class="gm-fed-card' + (self ? ' is-self' : '') + '">' +
                '<div class="gm-fed-top"><span class="gm-fed-badge mono">' + esc(self ? (en ? 'CURRENT' : '当前站点') : (w.badge || w.group || '')) + '</span><b>' + esc(w.name) + '</b></div>' +
                '<p>' + esc(w.tagline || w.category || '') + '</p>' +
                '<div class="gm-fed-actions">' +
                  (self
                    ? '<span class="gm-fed-pill">' + (en ? 'Current Game' : '当前游玩中') + '</span>'
                    : '<a class="gm-fed-link" href="' + esc(w.siteUrl) + '" target="_blank" rel="noopener noreferrer">' + (en ? 'Visit ↗' : '访问官网 ↗') + '</a>') +
                '</div>' +
              '</div>';
            }).join('') +
          '</div>' +
        '</div>')
      : '') +
    (friends.length
      ? ('<div class="gm-fed-sec">' +
          '<div class="gm-fed-head">' +
            '<div class="lbl">' + (en ? 'FRIEND LINKS · SCALE OS SSOT' : '友情链接 · 数据源同步自主站') + '</div>' +
            '<a class="gm-fed-more mono" href="' + MASTER_ORIGIN + '/friends" target="_blank" rel="noopener noreferrer">' + (en ? 'Master Friends ↗' : '申请友链 / 主站 ↗') + '</a>' +
          '</div>' +
          '<div class="gm-fed-grid">' +
            friends.map((f) =>
              '<div class="gm-fed-card">' +
                '<div class="gm-fed-top"><span class="gm-fed-badge mono">' + esc(en ? (f.badgeEn || f.badge || 'Friend') : (f.badge || '友链')) + '</span><a class="gm-fed-title-link" href="' + esc(f.url) + '" target="_blank" rel="noopener noreferrer">' + esc(f.name) + ' ↗</a></div>' +
                '<p>' + esc(en ? (f.taglineEn || f.tagline || '') : (f.tagline || '')) + '</p>' +
              '</div>'
            ).join('') +
          '</div>' +
        '</div>')
      : '');

  fedHost.querySelectorAll('[data-gm-wgroup]').forEach((btn) => {
    btn.addEventListener('click', () => {
      worksGroup = btn.getAttribute('data-gm-wgroup') || 'all';
      renderAboutFederation(mdc);
    });
  });
}

export function hydrateGameAboutModal(lang) {
  if (lang === 'en' || lang === 'zh') currentLang = lang;
  renderAboutFederation(getMdc());
}

export function setGameFederationLang(lang) {
  currentLang = lang === 'en' ? 'en' : 'zh';
  rebuildRailSlides();
  paintRail();
  paintNotice();
  syncRestoreBtn();
  const aboutModal = document.getElementById('aboutModal');
  if (aboutModal && aboutModal.classList.contains('on')) {
    renderAboutFederation(getMdc());
  }
}

export function initGameFederation(opts = {}) {
  callbacks = { ...callbacks, ...opts };
  if (typeof callbacks.getLang === 'function') {
    currentLang = callbacks.getLang() === 'en' ? 'en' : 'zh';
  }

  const mdc = getMdc();
  if (mdc) {
    sponsorsPayload = mdc.getFallback('sponsors');
    worksPayload = mdc.getFallback('works');
    friendsPayload = mdc.getFallback('friends');
  }

  rebuildRailSlides();
  paintRail();
  startRail();
  paintNotice();
  startNotice();

  const railEl = document.getElementById('gameSponsorRail');
  if (railEl) {
    railEl.addEventListener('pointerenter', stopRail);
    railEl.addEventListener('pointerleave', startRail);
    railEl.addEventListener('focusin', stopRail);
    railEl.addEventListener('focusout', startRail);
    railEl.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') { e.preventDefault(); stepRail(-1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); stepRail(1); }
    });
    let touchX = null;
    railEl.addEventListener('touchstart', (e) => { touchX = e.touches && e.touches[0] ? e.touches[0].clientX : null; }, { passive: true });
    railEl.addEventListener('touchend', (e) => {
      if (touchX == null) return;
      const dx = (e.changedTouches && e.changedTouches[0] ? e.changedTouches[0].clientX : touchX) - touchX;
      touchX = null;
      if (Math.abs(dx) >= 36) stepRail(dx < 0 ? 1 : -1);
    }, { passive: true });
  }

  const noticeEl = document.getElementById('gameNoticeBar');
  if (noticeEl) {
    noticeEl.addEventListener('pointerenter', stopNotice);
    noticeEl.addEventListener('pointerleave', startNotice);
    noticeEl.addEventListener('focusin', stopNotice);
    noticeEl.addEventListener('focusout', startNotice);
    noticeEl.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') { e.preventDefault(); stepNotice(-1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); stepNotice(1); }
    });
    let touchX = null;
    noticeEl.addEventListener('touchstart', (e) => { touchX = e.touches && e.touches[0] ? e.touches[0].clientX : null; }, { passive: true });
    noticeEl.addEventListener('touchend', (e) => {
      if (touchX == null) return;
      const dx = (e.changedTouches && e.changedTouches[0] ? e.changedTouches[0].clientX : touchX) - touchX;
      touchX = null;
      if (Math.abs(dx) >= 36) stepNotice(dx < 0 ? 1 : -1);
    }, { passive: true });
  }

  const restoreBtn = document.getElementById('restoreGameBanners');
  if (restoreBtn) {
    restoreBtn.addEventListener('click', () => {
      railDismissed = false;
      noticeDismissed = false;
      paintRail();
      startRail();
      paintNotice();
      startNotice();
      syncRestoreBtn();
    });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { stopRail(); stopNotice(); }
    else { startRail(); startNotice(); }
  });

  if (mdc) {
    const onSponsors = (res) => {
      if (!res || !res.data) return;
      sponsorsPayload = res.data;
      rebuildRailSlides();
      paintRail();
      startRail();
      const aboutModal = document.getElementById('aboutModal');
      if (aboutModal && aboutModal.classList.contains('on')) renderAboutFederation(mdc);
    };
    mdc.loadSponsors(onSponsors).then((r) => { if (r && r.source !== 'fallback') onSponsors(r); });

    const onWorks = (res) => {
      if (!res || !res.data) return;
      worksPayload = res.data;
      const aboutModal = document.getElementById('aboutModal');
      if (aboutModal && aboutModal.classList.contains('on')) renderAboutFederation(mdc);
    };
    mdc.loadWorks(onWorks).then((r) => { if (r && r.source !== 'fallback') onWorks(r); });

    const onFriends = (res) => {
      if (!res || !res.data) return;
      friendsPayload = res.data;
      const aboutModal = document.getElementById('aboutModal');
      if (aboutModal && aboutModal.classList.contains('on')) renderAboutFederation(mdc);
    };
    mdc.loadFriends(onFriends).then((r) => { if (r && r.source !== 'fallback') onFriends(r); });
  }
}
