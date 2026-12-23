/* MapleStrike static site — zero dependencies, works from file:// */
(function () {
  "use strict";

  var REPO_URL = "https://github.com/hongmaple0820/maple-strike";
  var GITEE_URL = "https://gitee.com/hongmaple/maple-strike";

  var ARSENAL_DATA = {
    weapons: [
      { id: "MK18 MOD 1", clsEn: "Assault Rifle · 5.56×45", clsZh: "突击步枪 · 5.56×45", rpm: "850 RPM", dmg: "42 / 125", mag: "30 / 120", descEn: "Balanced full-auto rifle for mid-range control.", descZh: "全自动均衡主战步枪，适合中距离点射与压制。" },
      { id: "MP7A2", clsEn: "SMG · 4.6×30", clsZh: "冲锋枪 · 4.6×30", rpm: "950 RPM", dmg: "30 / 86", mag: "40 / 160", descEn: "High-RPM CQB weapon with tight moving spread.", descZh: "高射速近战冲锋枪，移动散布极小，适合绕后突击。" },
      { id: "M24 SWS", clsEn: "Marksman Rifle · 7.62×51", clsZh: "精确射手步枪 · 7.62×51", rpm: "52 RPM", dmg: "96 / 260", mag: "5 / 25", descEn: "Bolt-action precision rifle with 22° ADS zoom.", descZh: "栓动高倍镜狙击步枪，开镜零散布，一枪爆头。" },
      { id: "M870 MCS", clsEn: "Shotgun · 12 Gauge", clsZh: "霰弹枪 · 12 Gauge", rpm: "70 RPM", dmg: "17×8 / 32×8", mag: "6 / 30", descEn: "8-pellet pump shotgun devastating in tight corridors.", descZh: "8 弹丸泵动霰弹枪，近距离拐角爆发力极强。" }
    ],
    maps: [
      { id: "section07", clsEn: "Dusk Industrial · Default", clsZh: "黄昏工业区 · 默认", rpm: "2F West Catwalk", dmg: "Red Barrels", mag: "Supply Stations", descEn: "Sunken courtyard with 2F catwalk stairs, red explosive barrels & tactical cover.", descZh: "经典下沉式工业庭院、西侧二楼高架楼梯、红油桶殉爆点与战术补给站。" },
      { id: "harbor", clsEn: "Stormy Night · Dynamic Rain", clsZh: "暴雨夜战 · 动态雨丝", rpm: "Dual Containers", dmg: "Sniper Perches", mag: "Fog 0.011", descEn: "Cold cyan rainy container port with elevated sniper lanes.", descZh: "冷青暴雨集装箱码头，双层集装箱迷宫与高位狙击平台。" },
      { id: "datacenter", clsEn: "Cyber Core · Symmetric", clsZh: "赛博核心 · 对称竞技", rpm: "4-Way Ramps", dmg: "Central Pillar", mag: "Neon Rim", descEn: "Symmetric quantum server arena built for 1v1 & AI tournaments.", descZh: "赛博黑金/冰蓝对称量子机房，中央算力柱与四向斜坡高台。" }
    ],
    skins: [
      { id: "Tactical Black", clsEn: "Standard · Default", clsZh: "制式 · 默认拥有", rpm: "Metal 0.88", dmg: "Rough 0.38", mag: "Free", descEn: "Matte gunmetal finish.", descZh: "经典哑光战术黑涂装。" },
      { id: "Arctic Camo", clsEn: "Fine · 6 Kills / Lv.2", clsZh: "精良 · 6 击杀 / Lv.2", rpm: "Metal 0.32", dmg: "Rough 0.62", mag: "Unlock", descEn: "Procedural digital snow camouflage.", descZh: "Canvas2D 实时生成的雪原数码迷彩。" },
      { id: "Carbon Race", clsEn: "Rare · 2 Wins / Lv.3", clsZh: "稀有 · 2 胜场 / Lv.3", rpm: "Metal 0.65", dmg: "Rough 0.32", mag: "Unlock", descEn: "Woven carbon-fiber weave with amber stripe.", descZh: "碳纤维编织纹理配琥珀竞赛条纹。" },
      { id: "Maple Gold", clsEn: "Epic · 5 Headshots / Lv.4", clsZh: "史诗 · 5 爆头 / Lv.4", rpm: "Metal 0.82", dmg: "Rough 0.26", mag: "Unlock", descEn: "Crimson lacquer with gold filigree.", descZh: "枫红底漆配鎏金雕花典藏工艺。" },
      { id: "Cyber Circuit", clsEn: "Epic · 1 AI Win / Lv.5", clsZh: "史诗 · 战胜 AI / Lv.5", rpm: "Metal 0.76", dmg: "Rough 0.28", mag: "Unlock", descEn: "Glowing cyan PCB circuit traces.", descZh: "发光冰蓝算力电路脉络。" },
      { id: "Obsidian Chrome", clsEn: "Legendary · Elo 1150 / 10 Wins", clsZh: "传奇 · 黄金段位 / 10 胜", rpm: "Metal 0.96", dmg: "Rough 0.14", mag: "Unlock", descEn: "Mirror-polished obsidian hex chrome.", descZh: "镜面黑曜六边形镀铬工艺。" }
    ]
  };

  var I18N = {
    en: {
      navFeatures: "Features", navArsenal: "Arsenal", navInstall: "Quick Start",
      navProtocol: "Protocol", navRoadmap: "Roadmap", navChangelog: "Changelog",
      navCommunity: "Community", navDocs: "Docs",
      navLicense: "License", navSponsor: "Support",
      roadmapTitle: "Roadmap",
      roadmapSub: "Where the project is heading — shipped, in progress, planned and under evaluation.",
      roadmapFull: "Read the full roadmap",
      changelogTitle: "Changelog",
      changelogSub: "Version-by-version notes; the version badge is bound to package.json.",
      changelogFull: "Read the full changelog",
      changelogFullDocs: "Read in-site docs",
      communityTitle: "Community & live numbers",
      communitySub: "Discussions, stars and downloads are read from real endpoints, and live page views run in the header HUD — nothing here is mocked.",
      commIssuesTitle: "Public discussions",
      commIssuesSub: "Pulled live from GitHub Issues with the public read-only API (no token).",
      commNewIssue: "Start a discussion",
      commAllIssues: "All issues",
      commDocsBtn: "Docs center & FAQ",
      commStatsTitle: "Live numbers",
      commStatsSub: "Repository numbers below come from the GitHub public API. Page views (total / today / online) live in the header HUD on every page.",
      footerVersion: "Version",
      heroEyebrow: "Zero External Assets · Zero npm Runtime Deps · AI-Native FPS",
      heroTitle: "AI-Native WebGL Tactical Arena",
      heroLede: "Play against built-in tactical AI, OpenAI-compatible LLMs with live CoT telemetry, or real players over native 30Hz WebSocket — every map, gun, skin and HRTF sound is synthesized in code.",
      heroCta: "Quick start", heroArsenal: "Explore arsenal", heroStar: "Star on GitHub", heroGithub: "View on GitHub", heroSite: "Author website",
      statAssets: "External binary assets", statDeps: "Third-party npm deps", statSync: "Native WebSocket sync", statMaps: "Procedural 3D maps",
      featuresTitle: "Core architecture",
      featuresSub: "Built from scratch with Three.js r160 and Node.js built-ins only.",
      f1Tag: "Zero Assets", f1Title: "100% Procedural World & Audio", f1Desc: "3D vertical arenas, 4 weapons, 6 Canvas2D PBR skins, dynamic rain, barrel explosions and Web Audio HRTF spatial sound generated at runtime.",
      f2Tag: "LLM Arena", f2Title: "Human vs. LLM & CoT Telemetry", f2Desc: "Connect OpenAI-compatible models via the hosted runner or external agents via pure-GET section07.agent.v1, with live reasoning telemetry.",
      f3Tag: "Netcode", f3Title: "30Hz Native WebSocket & Plaza", f3Desc: "Zero-dependency RFC 6455 WebSocket server powering BO1/3/5 duels, Quick Match, authoritative referee, and public Spectator Plaza.",
      f4Tag: "2v2 Co-op", f4Title: "AI Wingman Falcon", f4Desc: "Issue real-time tactical orders (Z Follow / X Flank / C Push / V Hold) to your friendly AI squadmate in 2v2 skirmishes.",
      f5Tag: "Progression", f5Title: "Campaign, Endless & Elo", f5Desc: "4 AI difficulty levels, 5-stage campaign, endless waves, combo S/A/B/C rating, 6 medals, Battle Card export & Elo leaderboard.",
      f6Tag: "Replay", f6Title: "10Hz 3D Match Replay", f6Desc: "Record matches locally and review plays with free/follow cameras and 0.5x / 1x / 2x playback speed.",
      arsenalTitle: "Weapons, maps & procedural skins",
      arsenalSub: "Switch tabs to inspect the procedural arsenal, 3D arenas, and unlockable PBR finishes.",
      tabWeapons: "4 Weapons", tabMaps: "3 Maps", tabSkins: "6 PBR Skins",
      installTitle: "Zero-dependency quick start",
      installSub: "Requires Node.js >= 18.0.0. No npm install needed.",
      lblShell: "Shell", lblPort: "Port", btnCopy: "Copy", btnCopied: "Copied",
      protoTitle: "Gateway API & controls",
      protoSub: "Authoritative server endpoints and in-game tactical bindings.",
      thEndpoint: "Endpoint / Key", thPurpose: "Description",
      licTitle: "MapleStrike Community License v1.0",
      licSub: "Free for noncommercial use · Derivative works allowed · Attribution & upstream link required · Commercial use requires paid authorization.",
      licCanTitle: "Noncommercial & Attribution",
      licCanDesc: "Download, study, modify, and share noncommercially for free. Derivatives must retain LICENSE, THIRD-PARTY-NOTICES.md, author credit (鸿枫 / hongmaple), and the upstream GitHub link.",
      licBizTitle: "Commercial Licensing",
      licBizDesc: "Any direct or indirect commercial use requires written permission and a paid license. Contact 2496155694@qq.com (WeChat: mapleCx330 / QQ: 2496155694) or visit scale-os.hongmaple.top.",
      btnCopyAttr: "Copy attribution notice",
      sponsorTitle: "Author, Sponsorship & Community",
      sponsorSub: "Voluntary sponsorship supports ongoing map, weapon, and AI arena updates. It never restricts your noncommercial license rights.",
      qrWxTitle: "WeChat Pay", qrWxDesc: "Voluntary sponsorship",
      qrAliTitle: "Alipay", qrAliDesc: "Voluntary sponsorship",
      qrPlanetTitle: "Knowledge Planet", qrPlanetDesc: "枫琳agent社群 · Scan to join",
      qrMpTitle: "WeChat Official Account", qrMpDesc: "鸿枫技术栈 · Scan to follow",
      commTitle: "Official Channels",
      navPartners: "Partners",
      partnerBadge: "Ecosystem partner",
      partnerDesc: "One key, many models — a routing gateway we use ourselves when wiring the LLM opponent.",
      partnerMore: "Why we recommend it",
      partnerVisit: "Visit official site",
      partnerDisclose: "Affiliate link — signing up earns the author a small commission at no extra cost to you.",
      footerLeft: "MapleStrike · Section 07 — Community License v1.0 · Author: 鸿枫 (hongmaple)"
    },
    zh: {
      navFeatures: "核心特性", navArsenal: "军械地图", navInstall: "快速启动",
      navProtocol: "协议按键", navRoadmap: "路线图", navChangelog: "更新记录",
      navCommunity: "社区反馈", navDocs: "文档中心",
      navLicense: "开源协议", navSponsor: "支持交流",
      roadmapTitle: "更新路线图",
      roadmapSub: "项目推进方向——已完成、进行中、计划中与评估中。",
      roadmapFull: "查看完整路线图",
      changelogTitle: "版本更新记录",
      changelogSub: "逐版本变更说明，站内版本号由 package.json 绑定。",
      changelogFull: "查看完整更新记录",
      changelogFullDocs: "在站内阅读全文",
      communityTitle: "社区反馈与真实数据",
      communitySub: "讨论、Star 与下载量读取真实接口，访问量实时显示在页头 HUD，页面上没有任何造假数字。",
      commIssuesTitle: "公开讨论",
      commIssuesSub: "通过 GitHub Issues 公开只读接口实时拉取（无需 Token）。",
      commNewIssue: "发起讨论",
      commAllIssues: "查看全部议题",
      commDocsBtn: "文档中心与常见问题",
      commStatsTitle: "实时数据",
      commStatsSub: "下列仓库指标来自 GitHub 公开接口；访问量（累计 / 今日 / 在线）在每个页面的页头 HUD 实时显示。",
      footerVersion: "版本",
      heroEyebrow: "零外部素材 · 零第三方 npm 依赖 · AI-Native 战术竞技场",
      heroTitle: "AI-Native WebGL 第一人称战术竞技场",
      heroLede: "支持与内置战术 AI、托管 OpenAI 兼容大模型（实时 CoT 思考遥测）或真人玩家通过 30Hz 原生 WebSocket 同场对抗——全部地图、武器、涂装与 HRTF 音效均由代码实时合成。",
      heroCta: "快速启动", heroArsenal: "查看军械库", heroStar: "给个 Star", heroGithub: "GitHub 仓库", heroSite: "作者官网",
      statAssets: "外部二进制素材", statDeps: "第三方 npm 依赖", statSync: "原生 WebSocket 同步", statMaps: "程序化 3D 地图",
      featuresTitle: "核心架构与玩法",
      featuresSub: "仅依赖内置 Three.js r160 与 Node.js 原生标准库构建，开箱即跑。",
      f1Tag: "零素材", f1Title: "100% 程序化场景与声场", f1Desc: "立体高低差地图、4 把差异化武器、6 套 Canvas2D PBR 涂装、动态雨丝、红油桶殉爆与 Web Audio HRTF 3D 音效全部由代码生成。",
      f2Tag: "大模型", f2Title: "人类 × LLM 与 CoT 思考遥测", f2Desc: "支持服务端托管 OpenAI 兼容大模型，或通过纯 GET 协议 section07.agent.v1 接入外部 Agent，局内实时展示 AI 战术思考。",
      f3Tag: "联机", f3Title: "30Hz 原生 WebSocket 与观战广场", f3Desc: "零依赖 RFC 6455 WebSocket 服务端，支持 BO1/3/5 回合制、一键速配、权威裁判与公开观战大厅。",
      f4Tag: "2v2 协同", f4Title: "AI 僚机「猎隼」小队指令", f4Desc: "2v2 协同模式可携友好 AI 僚机出战，战中按 Z 跟随 / X 包抄 / C 压制 / V 固守实时指挥。",
      f5Tag: "成长", f5Title: "战役、无尽波次与 Elo 天梯", f5Desc: "4 档 AI 强度、5 级战役关卡与无尽波次、连击积分 S/A/B/C 评级、6 枚勋章、战报海报导出与 Elo 排行榜。",
      f6Tag: "回放", f6Title: "10Hz 3D 对局录像与多机位", f6Desc: "自动录制最近对局，支持自由/跟随视角切换与 0.5x / 1x / 2x 倍速回放。",
      arsenalTitle: "武器、地图与程序化涂装",
      arsenalSub: "点击下方标签切换浏览 4 把武器、3 张程序化地图与 6 套可解锁 PBR 涂装。",
      tabWeapons: "4 把武器", tabMaps: "3 张地图", tabSkins: "6 套涂装",
      installTitle: "零依赖快速启动",
      installSub: "仅需 Node.js >= 18.0.0，无需执行 npm install。",
      lblShell: "终端环境", lblPort: "服务端口", btnCopy: "复制命令", btnCopied: "已复制",
      protoTitle: "网关接口与操作按键",
      protoSub: "服务端权威接口与局内战术快捷键一览。",
      thEndpoint: "接口 / 按键", thPurpose: "说明",
      licTitle: "MapleStrike 社区许可协议 v1.0",
      licSub: "非商业使用免费 · 允许二次开发 · 须保留署名与上游链接 · 商用须联系作者付费授权。",
      licCanTitle: "非商业使用与强制署名",
      licCanDesc: "可免费下载、学习、修改与非商业分发；任何衍生作品须保留 LICENSE、THIRD-PARTY-NOTICES.md、原作者「鸿枫 (hongmaple)」署名及 GitHub 上游链接。",
      licBizTitle: "商业授权",
      licBizDesc: "任何直接或间接商业使用须事先取得作者书面授权并支付授权费用，请联系 2496155694@qq.com（微信：mapleCx330 / QQ：2496155694）或访问 scale-os.hongmaple.top。",
      btnCopyAttr: "复制署名声明",
      sponsorTitle: "作者、自愿赞赏与交流社群",
      sponsorSub: "赞赏完全自愿，不影响你依许可证享有的任何非商业权利；欢迎加入知识星球与 QQ 群交流。",
      qrWxTitle: "微信赞赏", qrWxDesc: "自愿赞赏支持",
      qrAliTitle: "支付宝赞赏", qrAliDesc: "自愿赞赏支持",
      qrPlanetTitle: "知识星球 · 枫琳agent社群", qrPlanetDesc: "扫码加入社群交流",
      qrMpTitle: "微信公众号 · 鸿枫技术栈", qrMpDesc: "扫码关注最新技术分享",
      commTitle: "官方交流与仓库渠道",
      navPartners: "生态伙伴",
      partnerBadge: "生态伙伴",
      partnerDesc: "一个 Key 接通多家模型——给 AI 对手配端点时我们自己也在用的模型路由网关。",
      partnerMore: "为什么推荐它",
      partnerVisit: "访问官网",
      partnerDisclose: "含推广链接：通过该链接注册作者会获得少量返利，你的价格不变。",
      footerLeft: "枫击 MapleStrike · 第七区 — Community License v1.0 · 作者：鸿枫 (hongmaple)"
    }
  };

  var lang = "en";
  var activeTab = "weapons";

  /* 数据源：docs/releases.js 暴露 window.MAPLESTRIKE_RELEASES
     缺失时降级为空数据，页面不报错、不留空白区块 */
  var SITE_DATA = window.MAPLESTRIKE_RELEASES || { version: "", changelog: [], roadmap: [] };
  var STATUS_CLASS = { done: "st-done", doing: "st-doing", planned: "st-planned", eval: "st-eval" };

  try {
    var savedLang = localStorage.getItem("maplestrike.site.lang");
    if (savedLang === "zh" || savedLang === "en") lang = savedLang;
    var savedTheme = localStorage.getItem("maplestrike.site.theme");
    if (savedTheme === "light" || savedTheme === "dark") {
      document.documentElement.setAttribute("data-theme", savedTheme);
    }
  } catch (_) {}

  function applyLang() {
    var dict = I18N[lang];
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
    document.getElementById("langToggle").textContent = lang === "zh" ? "EN" : "中文";
    document.querySelectorAll("[data-i18n]").forEach(function (el) {
      var k = el.getAttribute("data-i18n");
      if (dict[k] !== undefined) el.textContent = dict[k];
    });
    renderArsenal();
    renderRoadmap();
    renderChangelog();
    renderVersion();
    updateCommand();
    /* 社区区块由 community.js 渲染，切换语言时同步重绘其中的动态标签 */
    if (window.MapleCommunity && typeof window.MapleCommunity.setLang === "function") {
      window.MapleCommunity.setLang(lang);
    }
    /* 页顶轮播横幅文案由 banner.js 自带词典，这里只同步语言 */
    if (window.MapleBanner && typeof window.MapleBanner.setLang === "function") {
      window.MapleBanner.setLang(lang);
    }
    /* 全站搜索的占位文案与索引同样跟随语言 */
    if (window.MapleSearch && typeof window.MapleSearch.setLang === "function") {
      window.MapleSearch.setLang(lang);
    }
    /* 顶部导航的标签与分组文案同样跟随语言 */
    if (window.MapleNav && typeof window.MapleNav.setLang === "function") {
      window.MapleNav.setLang(lang);
    }
    /* 页头统计 HUD 的标签同样跟随语言 */
    if (window.MapleStats && typeof window.MapleStats.setLang === "function") {
      window.MapleStats.setLang(lang);
    }
    /* 求 Star 引导文案同样跟随语言 */
    if (window.MapleStarCta && typeof window.MapleStarCta.setLang === "function") {
      window.MapleStarCta.setLang(lang);
    }
  }

  /* 版本号统一由 data-version 占位渲染，禁止在 HTML 里硬编码 */
  function renderVersion() {
    var v = SITE_DATA.version ? "v" + SITE_DATA.version : "";
    if (!v) return;
    document.querySelectorAll("[data-version]").forEach(function (el) {
      el.textContent = v;
    });
  }

  function renderRoadmap() {
    var grid = document.getElementById("roadmapGrid");
    if (!grid) return;
    var list = SITE_DATA.roadmap || [];
    if (!list.length) {
      grid.innerHTML = '<article class="card"><p>—</p></article>';
      return;
    }
    grid.innerHTML = list.map(function (item) {
      var title = lang === "zh" ? item.titleZh : item.titleEn;
      var desc = lang === "zh" ? item.descZh : item.descEn;
      var st = lang === "zh" ? item.statusZh : item.statusEn;
      var cls = STATUS_CLASS[item.status] || "";
      return '<article class="card road-card">' +
        '<span class="tag state ' + cls + '">' + st + '</span>' +
        '<h3>' + title + '</h3>' +
        '<p>' + desc + '</p></article>';
    }).join("");
  }

  function renderChangelog() {
    var box = document.getElementById("changelogList");
    if (!box) return;
    var list = SITE_DATA.changelog || [];
    if (!list.length) {
      box.innerHTML = '<article class="card"><p>—</p></article>';
      return;
    }
    box.innerHTML = list.map(function (rel) {
      var title = lang === "zh" ? rel.titleZh : rel.titleEn;
      var items = (lang === "zh" ? rel.itemsZh : rel.itemsEn) || [];
      var li = items.map(function (i) { return "<li>" + i + "</li>"; }).join("");
      return '<article class="card release-card">' +
        '<header class="release-head">' +
          '<span class="ver-badge">v' + rel.version + '</span>' +
          '<strong>' + title + '</strong>' +
          '<time datetime="' + rel.date + '">' + rel.date + '</time>' +
        '</header>' +
        '<ul class="release-list">' + li + '</ul></article>';
    }).join("");
  }

  function renderArsenal() {
    var grid = document.getElementById("arsenalGrid");
    if (!grid) return;
    var list = ARSENAL_DATA[activeTab] || [];
    grid.innerHTML = list.map(function (item) {
      var cls = lang === "zh" ? item.clsZh : item.clsEn;
      var desc = lang === "zh" ? item.descZh : item.descEn;
      return '<article class="card">' +
        '<span class="tag">' + cls + '</span>' +
        '<h3>' + item.id + '</h3>' +
        '<p style="margin-bottom:10px">' + desc + '</p>' +
        '<p style="font-family:var(--mono);font-size:12.5px;color:var(--muted)">' +
        item.rpm + ' · ' + item.dmg + ' · ' + item.mag +
        '</p></article>';
    }).join("");
  }

  function updateCommand() {
    var shell = document.getElementById("shellSelect").value;
    var port = (document.getElementById("portInput").value || "3107").replace(/[^0-9]/g, "") || "3107";
    var cmd = "git clone " + REPO_URL + ".git\ncd maple-strike\n";
    if (shell === "ps") {
      cmd += "$env:PORT='" + port + "'; node server/standalone.mjs\n";
    } else {
      cmd += "PORT=" + port + " node server/standalone.mjs\n";
    }
    cmd += "# Open http://localhost:" + port + "\n";
    cmd += "# Run checks: npm run verify:protocol && npm run verify:duel";
    document.getElementById("installCmd").textContent = cmd;
  }

  function copyText(text, btn) {
    var done = function () {
      var old = btn.textContent;
      btn.textContent = I18N[lang].btnCopied;
      setTimeout(function () { btn.textContent = old; }, 1400);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(done);
    } else {
      var ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch (_) {}
      document.body.removeChild(ta);
      done();
    }
  }

  document.getElementById("langToggle").addEventListener("click", function () {
    lang = lang === "en" ? "zh" : "en";
    try { localStorage.setItem("maplestrike.site.lang", lang); } catch (_) {}
    applyLang();
  });

  document.getElementById("themeToggle").addEventListener("click", function () {
    var cur = document.documentElement.getAttribute("data-theme") || "dark";
    var next = cur === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try { localStorage.setItem("maplestrike.site.theme", next); } catch (_) {}
  });

  document.querySelectorAll("[data-tab]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      activeTab = btn.getAttribute("data-tab");
      document.querySelectorAll("[data-tab]").forEach(function (b) {
        b.classList.toggle("active", b === btn);
      });
      renderArsenal();
    });
  });

  document.getElementById("shellSelect").addEventListener("change", updateCommand);
  document.getElementById("portInput").addEventListener("input", updateCommand);

  document.getElementById("copyInstall").addEventListener("click", function () {
    copyText(document.getElementById("installCmd").textContent, this);
  });

  document.getElementById("copyAttr").addEventListener("click", function () {
    var notice = "This project is a derivative of 枫击 MapleStrike · 第七区\n" +
      "Original author: 鸿枫 (hongmaple)\n" +
      "Upstream repository: " + REPO_URL + "\n" +
      "Gitee mirror: " + GITEE_URL + "\n" +
      "Licensed under the MapleStrike Community License v1.0 — see the LICENSE file";
    copyText(notice, this);
  });

  applyLang();
})();
