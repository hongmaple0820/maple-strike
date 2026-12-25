/*
 * 官网数据源：更新记录（Changelog）与路线图（Roadmap）
 * ---------------------------------------------------------------
 * 单一数据源，供 index.html / site.js 渲染。
 * 约束：version 必须与 package.json#version 一致（由 scripts/docs-health.mjs 校验），
 * 官网任意位置需要版本号时用 data-version 占位，禁止硬编码。
 * 同步要求：本文件的 version / changelog 首条与仓库根 CHANGELOG.md、ROADMAP.md 保持一致。
 */
(function () {
  "use strict";

  window.MAPLESTRIKE_RELEASES = {
    version: "2.2.0",
    updated: "2026-12-23",
    changelogUrl: "https://github.com/hongmaple0820/maple-strike/blob/master/CHANGELOG.md",
    roadmapUrl: "https://github.com/hongmaple0820/maple-strike/blob/master/ROADMAP.md",

    changelog: [
      {
        version: "2.2.0",
        date: "2026-12-23",
        titleZh: "自建多站点共享访问统计与五格 HUD",
        titleEn: "Self-hosted multi-site traffic counter & five-cell HUD",
        itemsZh: [
          "官网与游戏一起接入自建多站点共享计数 Worker（stats.hongmaple.top）：一个 Worker + 一个 KV 分账，官网 site=maple-strike、游戏 site=maple-strike-game，KV 键全部带站点段，未知站点 400 且不写任何键。",
          "读写分离：GET /api/stats 纯读不计数；POST /api/hit 才计一次访问；POST /api/ping 只续在线键（短 TTL + 按分钟缓存的 list）。game-worker 与本地服务的 /stats 改为纯读，只报 WebSocket 会话在线数。",
          "游戏旧计数迁到共享 KV（累计 37、当日 2），改造后数字连续不归零。",
          "页头 HUD 升级为五格：第一行累计 PV · UV · 在线，第二行今日（todayUv）· Star；游戏内大厅与战斗两处统计行同步补上访客 UV 与 ★ Star。",
          "统计 HUD 改为双数据源（Vercount 与自建 Worker 都保留）：累计 PV / UV 取 Vercount（events.vercount.one 的 site_pv / site_uv，UV 按 vercount_uv_<host> cookie 去重；GET ?url= 纯读、POST 才计数）；今日访客 / 在线取自建共享计数 Worker；Star 继续实时读 GitHub 公开 API。两边计数都保留、共用四道防污染闸，任一源失败只把该源负责的格子显示「—」，两源都失败才 offline；文案与脚注标明来源。",
          "Star 数由浏览器实时拉 GitHub 公开 API，10 分钟缓存，失败显示「—」。",
          "防污染四道闸：本地预览只读不写、预渲染不计数、无头（navigator.webdriver）不计数、同标签页只 hit 一次其余 60 秒缓存；POST 失败退化一次纯 GET；都失败显示「—」，绝不编数字。Vercount 的计数 POST 与 Worker 的 hit / ping 走同一套闸门。",
          "HUD 状态机：loading → ready | offline；在线 0 人时指示灯置灰停动画；tabular-nums 等宽数字；在线封顶显示 1000+；脚注「累计 PV / UV 来自 Vercount · 今日 / 在线来自自建计数 Worker · 不采集个人信息」。",
          "修复游戏开机长阻塞把首次统计取数超时掐成「—」的问题：主线程放行后自动补读一次纯读。",
          "修复部署脚本读不到 wrangler 4 登录态（.wrangler/config/default.toml）导致凭据报错的问题。",
          "verify:stats 扩到 25 项（双桩用两组不同数字证明 PV / UV 来自 Vercount、今日 / 在线来自 Worker 与本机 /stats，并覆盖单源降级与恢复）；docs:health 将 HUD / 游戏统计契约扩到 28 项 / 26 项，第一方检查改为统计端点白名单（仅自建 Worker、既有 51.LA 与 Vercount 官方 events.vercount.one）；stats-contract 增至 14 个正负向契约单测并纳入 release:test。",
          "保留既有 51.LA 统计（用户要求）与 Vercount（用户要求与 Worker 并存，承担 HUD 累计 PV / UV）；统计端点白名单只放行这两家已批准的第三方，GA / busuanzi / 百度 / cnzz 与非官方 vercount 域名仍拦下。",
          "游戏主域保持 Worker 反代（blacksite.hongmaple.top，/health 带 mode=proxy，源站旧构建）：当日曾切到本机 Cloudflare Tunnel，但隧道在代理 TUN 下周期性丢连接、外网间歇 502，已恢复为 Worker 自定义域；blacksite-game.hongmaple.top 仍由隧道提供最新构建（无 mode=proxy）。保留 TUN 下 TLS EOF 修法（边缘段直连路由 + http2）。",
          "求 Star 引导做显眼：官网 hero 金色主 CTA 与引导卡（实时星数）、文档页 / 伙伴页页顶细条、滚过首屏后的角落浮层（可关闭 7 天）、页头金色 ★ Star 与 HUD Star 格可点；游戏大厅顶栏金色 ★ Star 按钮与关于弹窗引导块；数字统一实时读取，取不到显示「—」，绝不写死。",
          "求 Star 引流增长闭环：官网引导卡 / 细条 / 浮层新增由实时星数动态推算的里程碑进度条（「下一里程碑 100 ★ · 还差 12 人」+ 百分比，星数未知整条隐藏）、一键分享（navigator.share / 剪贴板回退 + 轻提示）、点亮反馈（点 Star 记 tap，回访星数上涨自动致谢一次，数字轻跳与星标脉冲）；游戏胜利结算新增 Star 邀约（仅胜利、每天最多一次、可关 30 天），关于弹窗新增里程碑行，战报分享卡与「复制分享文案」带官网与仓库链接；三份 README 新增动态 Star / Fork / Issues / License 徽章、Star History 趋势图与「3 秒点亮 + 为什么值得 Star」说明。新增 verify:star（18 项 CDP 验收），verify:stats 扩到 26 项，docs:health 59 组，契约单测 16 个。",
          "游戏主域 blacksite.hongmaple.top 线上更新到最新前端：Worker maple-strike-game 接入 Workers Static Assets，index.html / src / vendor / docs/assets 从边缘直出（Cache-Control: no-cache），/api /agent /g /ws 继续反代旧源站；deploy-game.mjs 部署前把静态白名单同步到 game-worker/.public 并随 Worker 上传，/index.html 规范成 / 取资源避免 307 回源出旧首页。",
          "verify:clearwin 稳定通过：自动瞄准改为页面内 16ms 定时循环并以 90px 分段派发 mousemove（绕开 95px 截断），开局前清掉 Star 邀约冷却键保证可重复；无头 Edge 软件渲染下连续两次 13/13。"
        ],
        itemsEn: [
          "The website and the game now share one self-hosted multi-site counter Worker (stats.hongmaple.top): one Worker plus one KV split by site — site=maple-strike for the site, site=maple-strike-game for the game — with site-prefixed keys and a 400 for unknown sites that writes nothing.",
          "Reads and writes are separated: GET /api/stats is read-only, POST /api/hit counts a visit, POST /api/ping only renews presence (short TTL keys plus a per-minute cached list). /stats on the game worker and local server is now read-only and reports live WebSocket sessions only.",
          "Legacy game counts were migrated into the shared KV (37 total, 2 today) so numbers stay continuous instead of resetting to zero.",
          "The header HUD now has five cells: total PV, UV and online on the first row; today (todayUv) and Star on the second. Both in-game stat rows (lobby and combat) also gained unique visitors and GitHub stars.",
          "Stats HUD now uses two data sources (both Vercount and the self-hosted Worker stay): total PV / UV come from Vercount (events.vercount.one site_pv / site_uv, UV deduplicated by the vercount_uv_<host> cookie; GET ?url= is read-only and only POST counts), visitors today / online come from the self-hosted counter Worker, and stars still come live from the public GitHub API. Both counters stay active and share the four anti-pollution gates; if one source fails only its own cells show an em dash, and only when both fail does the HUD go offline. Tooltips and the footnote name each source.",
          "Stars are fetched live from the public GitHub API in the browser, cached for ten minutes and shown as an em dash when unavailable.",
          "Four anti-pollution gates: local previews are read-only, prerendering does not count, headless browsers (navigator.webdriver) do not count, and a tab session only hits once with a 60-second cache afterwards. A failed POST falls back to one plain GET; when everything fails the HUD shows an em dash rather than inventing a number. Vercount's counting POST shares the same gates as the Worker hit / ping calls.",
          "HUD state machine: loading to ready or offline; the online lamp greys out and stops animating at zero; tabular figures; online capped at 1000+; footnote 'Total PV / UV from Vercount · Today / Online from self-hosted counter · No personal data collected'.",
          "Fixed the game's first stats fetch being aborted into an em dash by the boot-time main-thread stall: one read-only retry runs once the thread is free.",
          "Fixed the deploy scripts failing to find wrangler 4's login state (.wrangler/config/default.toml).",
          "verify:stats grew to 25 checks (two stubs with distinct numbers prove PV / UV come from Vercount while today / online come from the Worker and local /stats, plus per-source degradation and recovery); docs:health contracts for the HUD and game stats grew to 28 and 26 checks, the first-party rule became an endpoint allowlist (only the self-hosted Worker, existing 51.LA and Vercount's official events.vercount.one); stats-contract now holds fourteen positive and negative tests in release:test.",
          "Kept the existing 51.LA analytics (per user request) along with Vercount (per user request, coexisting with the Worker and owning HUD total PV / UV); the endpoint allowlist only permits these two approved third parties and still blocks GA, busuanzi, Baidu, cnzz and non-official vercount domains.",
          "Kept the game's main domain on the Worker proxy (blacksite.hongmaple.top, /health returns mode=proxy, origin is the older build): it was briefly moved onto the local Cloudflare Tunnel, but the tunnel periodically loses its edge connections under a TUN proxy and returned intermittent 502s, so it was restored to the Worker custom domain; blacksite-game.hongmaple.top still serves the latest build through the tunnel (no mode=proxy). Kept the TUN fix for TLS handshake EOF (direct routes for the edge ranges plus http2).",
          "Star call-to-action made prominent: a gold hero CTA and guidance card with the live count on the site, a top strip on docs and partner pages, a dismissible corner dock after scrolling, gold header and clickable HUD star cells; the game lobby gets a gold star button and the about modal a star block. Counts come from the live GitHub API and show an em dash when unavailable, never hardcoded.",
          "Star growth loop: the site's guidance card, strip and dock now show a milestone progress bar computed from the live count (next milestone, how many to go, percentage; hidden when the count is unknown), one-click sharing (navigator.share with clipboard fallback and a toast), and star-tap feedback (a tap is recorded, a returning visitor whose star count went up gets one thank-you toast, plus subtle number and icon animations). The game's victory screen adds a star invite (wins only, once a day, dismissible for 30 days), the about modal shows the milestone line, and the battle card plus a new copy-share-text button carry the site and repo links. All three READMEs gain dynamic Star / Fork / Issues / License badges, a Star History link and a three-point why-star note. New verify:star (18 CDP checks), verify:stats at 26 checks, docs:health at 59 groups and 16 contract tests.",
          "The live game on blacksite.hongmaple.top now serves the latest frontend: the maple-strike-game Worker uses Workers Static Assets to serve index.html, src, vendor and docs/assets straight from the edge (Cache-Control: no-cache) while /api, /agent, /g and /ws still proxy the older origin; deploy-game.mjs syncs the static allowlist to game-worker/.public and uploads it with the Worker, and /index.html is normalised to / so a 307 cannot fall back to the old origin page.",
          "verify:clearwin is now stable: aiming moved into an in-page 16 ms loop that dispatches mousemove in 90 px chunks (avoiding the 95 px clamp) and clears the star-invite cooldown keys before each run so it can be repeated; two consecutive 13/13 passes under headless Edge software rendering."
        ]
      },
      {
        version: "2.1.0",
        date: "2026-12-22",
        titleZh: "全站搜索与顶部导航分组",
        titleEn: "Site-wide search & grouped navigation",
        itemsZh: [
          "新增全站搜索：三页统一的搜索入口（头部放大镜 / 斜杠 / Ctrl+K），零第三方依赖、零构建。",
          "索引 = 静态入口（页面区块、4 武器 / 3 地图 / 6 皮肤、伙伴页、试玩）+ 站内文档正文（Tutorials / FAQ / Roadmap / Changelog 按标题分节），首次打开时才拉 Markdown。",
          "中英混排：大小写与全角空格归一、空格分词，先「全部命中」再「部分命中」；标题命中权重远高于正文。",
          "结果带摘要与高亮：围绕最早命中截窗，先转义再包 <mark>，注入不可能发生。",
          "文档结果深链到 ?h=<小节标题>#<文档>，阅读器渲染后滚到该节并一次性高亮。",
          "键盘与无障碍：↑↓ / Enter / Esc / Ctrl+K 全支持，role=listbox + aria-selected，打开时锁定滚动、关闭后焦点归位。",
          "顶部导航收成二级分组：首页 4 组（产品 / 技术 / 版本 / 资源）、文档页 3 组，支持悬停与点击展开、互斥、Esc 与失焦收起。",
          "窄屏不再藏掉整个菜单：≤1080px 收进汉堡抽屉，二级菜单常显、点链接自动收起、遮罩与 Esc 关闭并交还焦点；≤470px 只留必要控件，入口一个不少。",
          "访问统计搬进 HUD：官网页头胶囊显示累计 PV / 今日 PV / 在线；游戏内两处——大厅顶栏（落地就能看到）与战斗 HUD 任务副标题下各一行；页脚与社区区块不再显示访问量。",
          "数据三处同源：自建 /stats 补齐在线人数（存活 WebSocket 会话），取不到就整行收起，不拿 0 或占位数字充数；前端统一 60 秒缓存，避免刷新把 PV 顶高。",
          "顺手修掉大厅在矮屏上的裁切：flex 居中 + overflow 会把顶栏第一行（段位 / 等级 / 统计）切到视口外且滚不上去，改用 auto 外边距居中。",
          "门禁 docs:health 扩到 49 组，单测扩到 48 项（分节切分、标题优先、AND 语义、先转义后高亮、双语句典对齐、窄屏导航抽屉样式等）。",
          "新增 npm run verify:search（44 项）、verify:nav（44 项）与 verify:stats（20 项）：用真实浏览器跑验收，覆盖唤起、键盘导航、锚点原地滚动、文档深链高亮、语言同步、三档视口与抽屉贴边、以及两处统计的渲染、视口内可见、同源一致与端点异常时的收起/恢复。",
          "修复关闭搜索后焦点滞留在隐藏输入框、导致再次按 / 静默失效的问题。"
        ],
        itemsEn: [
          "New site-wide search: one entry point on all three pages (header button, slash, Ctrl+K), with zero third-party dependencies and no build step.",
          "The index merges static entries (page sections, four weapons / three maps / six skins, partner page, play link) with the in-site markdown (Tutorials / FAQ / Roadmap / Changelog split by heading), fetched only when search is first opened.",
          "Mixed Chinese/English matching: lowercased, full-width spaces normalised, all-terms-match ranked before partial-match, and title hits outweigh body hits.",
          "Results carry an excerpt and highlighting: the window is cut around the earliest hit, escaped first and wrapped in <mark> second, so injection is impossible.",
          "Doc results deep-link to ?h=<section>#<doc>; the reader scrolls there after rendering and flashes it once.",
          "Keyboard and accessibility: arrows, Enter, Esc and Ctrl+K all work; role=listbox with aria-selected, scroll locked while open, focus restored on close.",
          "The header navigation folds into two-level groups: four on the home page (Product / Tech / Releases / Resources) and three on the docs page, opening on hover and click, one at a time, dismissed by Esc or focus loss.",
          "Narrow screens no longer drop the menu: below 1080px it collects into a hamburger drawer with sub-menus expanded, auto-close on link pick, scrim and Esc dismissal that returns focus; below 470px only essential controls remain and no entry is lost.",
          "Traffic moved into a HUD: a header pill on every site page, plus two rows in the game — the lobby top bar (visible on the landing screen) and the combat HUD under the mission subtitle; the footer and community block no longer show page views.",
          "All three read the same self-hosted /stats, which now also reports live WebSocket sessions; anything unavailable collapses the row instead of showing 0 or a placeholder, and a 60-second cache stops refreshes from inflating PV.",
          "Also fixed a clipping bug in the lobby on short screens: flex centring with overflow cut the top bar (rank / level / stats) out of the viewport with no way to scroll to it; auto margins now handle the centring.",
          "docs:health grew to 49 groups and tests to 48 (section splitting, title priority, AND semantics, escape-then-highlight, bilingual dictionary parity, narrow-screen drawer styles).",
          "New npm run verify:search (44 checks), verify:nav (44 checks) and verify:stats (20 checks) drive a real browser, covering activation, keyboard navigation, in-page anchors, doc deep-link highlight, language sync, the drawer sitting flush with the header, and both stats rows including their in-viewport geometry, single-source consistency and collapse/recovery when the endpoint fails.",
          "Fixed: after closing search the focus could stay on the hidden input, making the next slash press silently dead."
        ]
      },
      {
        version: "2.0.4",
        date: "2026-12-21",
        titleZh: "开机加载屏、生态伙伴与页顶轮播横幅",
        titleEn: "Boot screen, ecosystem partner & top banner",
        itemsZh: [
          "新增开机加载屏：最短停留 5 秒，进度取「真实阶段进度」与「时间轴进度」的较小值，不会秒满也不会 99% 卡死。",
          "加载屏可随时跳过（按钮 / ESC / 空格 / 点空白处）：资源已就绪立即进场，未就绪只提示「装配完成后立即进入」，不假装跳进半成品画面。",
          "加载屏带骨架屏与交叉过渡：骨架复刻大厅布局（顶栏 / 标题 / 按键网格 / 军械条 / 部署键），淡出时与真实大厅同时显影，收尾前先出一帧热身渲染防黑屏。",
          "新增生态伙伴页：推荐理由锚定项目真实需求（大模型对手需自备 OpenAI 兼容端点），含三步接入、公开口径一览、边界说明与推广披露，不做硬广。",
          "新增页顶轮播横幅：三条内容（伙伴 / 文档 / 版本）自动轮播，可关闭并记忆 7 天，hover 暂停，prefers-reduced-motion 下不自动轮播。",
          "三份 README 与游戏内关于页同步加入生态伙伴推荐，全部标注推广链接，游戏侧只占一行不抢主视觉。",
          "门禁 docs:health 扩到 33 组，单测扩到 35 项（新增伙伴页 i18n 双向对齐、推广链接标注、横幅关闭记忆等契约）。"
        ],
        itemsEn: [
          "New boot screen with a five-second minimum: progress takes the smaller of real stage progress and the timeline, so it neither fills instantly nor stalls at 99%.",
          "Skippable at any time (button / ESC / space / click the backdrop): enters immediately when assets are ready, otherwise states that entry follows assembly — no faking a jump into a half-built scene.",
          "Skeleton screen with a cross-fade: the skeleton mirrors the lobby layout (top bar, title, key grid, armory strip, deploy key) and reveals together with the real lobby; a warm-up frame is rendered before the fade to avoid a black flash.",
          "New ecosystem partner page anchored on a real need (the LLM opponent requires an OpenAI-compatible endpoint), with setup steps, public claims, honest limits and an affiliate disclosure.",
          "New top rotating banner with three items (partner / docs / release), auto-advancing, dismissible with a seven-day memory, paused on hover and static under prefers-reduced-motion.",
          "All three READMEs and the in-game about dialog now carry the partner recommendation, each labelled as an affiliate link; the in-game block stays a single row.",
          "docs:health grew to 33 groups and tests to 35 (bilingual key alignment, sponsored-link labelling, banner dismissal memory)."
        ]
      },
      {
        version: "2.0.3",
        date: "2026-12-21",
        titleZh: "站内文档、社区反馈与真实访问统计",
        titleEn: "In-site docs, community feedback & real page views",
        itemsZh: [
          "新增站内文档中心：零依赖 Markdown 阅读器，中英切换与目录锚点，教程 / FAQ / 路线图 / 更新记录不再需要跳转 GitHub。",
          "新增双语教程 TUTORIALS.md（6 节，每节含前置条件、命令、预期结果、注意事项）与 FAQ.md（21 问，按现象 → 原因 → 处理组织）。",
          "新增社区反馈区块：读取真实 GitHub Issues，接口限流时降级为入口按钮并说明原因，不编造讨论。",
          "新增真实访问统计：game-worker 的 GET /stats 用 Cloudflare KV 记录累计与当日 PV，官网展示 PV / Star / 讨论 / 下载。",
          "新增站内文档自动同步脚本，部署与发版前自动对齐 docs/content，避免文档与仓库根漂移。",
          "门禁 docs:health 扩到 25 组，单测扩到 30 项（新增 Markdown 渲染与文档同步测试）。"
        ],
        itemsEn: [
          "New in-site docs centre: a dependency-free Markdown reader with zh/en switching and a table of contents, so tutorials, FAQ, roadmap and changelog no longer require a jump to GitHub.",
          "New bilingual TUTORIALS.md (six sections, each with prerequisites, commands, expected result and caveats) and FAQ.md (21 questions in symptom → cause → fix form).",
          "New community section reading real GitHub Issues, degrading to entry buttons with an explanation under rate limits instead of inventing discussions.",
          "New real page-view stats: GET /stats on the game worker records total and daily PV in Cloudflare KV; the site shows PV, stars, discussions and downloads.",
          "New docs sync script that realigns docs/content before every deploy and release, preventing drift from the repo root.",
          "docs:health grew to 25 groups and tests to 30 (new Markdown rendering and docs-sync coverage)."
        ]
      },
      {
        version: "2.0.2",
        date: "2026-12-21",
        titleZh: "凭据自动续期与部署健壮性",
        titleEn: "Credential refresh & deploy robustness",
        itemsZh: [
          "新增 cf-auth 凭据解析：环境变量优先，缺失时回落本机 wrangler / cf 登录态并自动续期临期令牌。",
          "修复 Pages 项目被盲目创建：仅 404 才创建，429 或鉴权失败如实报错，部署不再撞限流中断。",
          "部署脚本对 Cloudflare API 的 429 与 5xx 按 Retry-After 指数退避重试，最多 4 次。",
          "新增 npm run auth:check，一条命令确认凭据可用与来源。"
        ],
        itemsEn: [
          "New cf-auth credential resolver: env var first, falling back to the local wrangler / cf login and refreshing an expiring token automatically.",
          "Pages projects are no longer created blindly — only on 404; 429 or auth failures surface as real errors instead of derailing deployment.",
          "Deploy scripts retry Cloudflare API 429 / 5xx responses up to four times with exponential backoff honouring Retry-After.",
          "New npm run auth:check reports whether credentials work and where they came from."
        ]
      },
      {
        version: "2.0.1",
        date: "2026-12-21",
        titleZh: "官网路线图与更新记录",
        titleEn: "Roadmap & changelog on the site",
        itemsZh: [
          "官网新增「更新路线图」区块，按已完成 / 进行中 / 计划中 / 评估中四档展示推进方向。",
          "官网新增「版本更新记录」区块，逐版本渲染双语变更列表并链到 CHANGELOG.md 与 GitHub Releases。",
          "版本徽标与页脚版本统一由 data-version 绑定 docs/releases.js，杜绝硬编码漂移。",
          "新增仓库根 ROADMAP.md 与 CHANGELOG.md，README 中/英/镜像同步补章节。",
          "docs:health 门禁从 10 组扩到 13 组，新增站点区块、渲染函数与版本同步校验。"
        ],
        itemsEn: [
          "New website roadmap section with shipped / in progress / planned / under evaluation states.",
          "New website changelog section rendering bilingual per-version notes, linked to CHANGELOG.md and GitHub Releases.",
          "Version badge and footer version are bound to docs/releases.js through data-version, eliminating hardcoded drift.",
          "New ROADMAP.md and CHANGELOG.md at the repo root, mirrored in all three READMEs.",
          "docs:health grew from 10 to 13 groups covering site sections, renderers and version sync."
        ]
      },
      {
        version: "2.0.0",
        date: "2026-12-21",
        titleZh: "双托管官网与一键发版",
        titleEn: "Dual-hosted site & one-command releases",
        itemsZh: [
          "官网同时发布到 Cloudflare Pages（strike.hongmaple.top）与 GitHub Pages 镜像，同一域名不重复绑定。",
          "游戏支持 Cloudflare Containers 与 Worker 反代双模式，反代备用域 blacksite-proxy.hongmaple.top 常驻可用。",
          "一键发版：本地预检 → push + Tag → 等 CI 绿灯 → 核验 Release 资产 → 最后才部署。",
          "docs:health 十组契约门禁与负向测试，缺 Secrets 的工作流直接失败退出。",
          "新增 /health readiness 探针，供自定义域与部署脚本核验。",
          "官网新增更新记录与路线图，版本号由 package.json 绑定渲染。"
        ],
        itemsEn: [
          "Website now ships to Cloudflare Pages (strike.hongmaple.top) and a GitHub Pages mirror — one domain is never bound to both.",
          "Game supports both Cloudflare Containers and a Worker reverse proxy, with blacksite-proxy.hongmaple.top always available.",
          "One-command release: local preflight → push + tag → wait for CI → verify release assets → deploy last.",
          "A ten-group docs:health contract gate with negative tests; workflows fail hard when secrets are missing.",
          "New /health readiness probe used by custom domains and deploy scripts.",
          "Website gains a changelog and roadmap, with the version badge bound to package.json."
        ]
      }
    ],

    roadmap: [
      {
        status: "done", statusZh: "已完成", statusEn: "Shipped",
        titleZh: "全站搜索", titleEn: "Site-wide search",
        descZh: "三页统一入口，索引静态入口与站内文档正文，支持中英混排、摘要高亮与文档深链。",
        descEn: "One entry point across all pages, indexing static entries and the in-site docs, with mixed-language matching, highlighted excerpts and deep links."
      },
      {
        status: "done", statusZh: "已完成", statusEn: "Shipped",
        titleZh: "开机加载屏与骨架屏过渡", titleEn: "Boot screen & skeleton cross-fade",
        descZh: "最短 5 秒可跳过的开场，进度受时间轴压制，骨架复刻大厅并与真实画面交叉淡入。",
        descEn: "A skippable five-second opening with timeline-capped progress and a skeleton that cross-fades into the real lobby."
      },
      {
        status: "done", statusZh: "已完成", statusEn: "Shipped",
        titleZh: "生态伙伴与页顶轮播横幅", titleEn: "Ecosystem partner & top banner",
        descZh: "伙伴页含接入步骤、公开口径、边界说明与推广披露；页顶三条轮播横幅可关闭并记忆 7 天。",
        descEn: "A partner page with setup steps, public claims, honest limits and disclosure, plus a dismissible three-item top banner."
      },
      {
        status: "done", statusZh: "已完成", statusEn: "Shipped",
        titleZh: "程序化战场", titleEn: "Procedural battlefields",
        descZh: "3 张 3D 立体地图、4 把武器、6 套 Canvas2D PBR 涂装，全部由代码生成。",
        descEn: "3 vertical 3D maps, 4 weapons and 6 Canvas2D PBR skins, all generated in code."
      },
      {
        status: "done", statusZh: "已完成", statusEn: "Shipped",
        titleZh: "原生 30Hz 联机", titleEn: "Native 30Hz multiplayer",
        descZh: "零依赖 RFC 6455 WebSocket、BO1/3/5 回合制、一键速配与观战广场。",
        descEn: "Dependency-free RFC 6455 WebSocket, BO1/3/5 rounds, quick match and spectator plaza."
      },
      {
        status: "done", statusZh: "已完成", statusEn: "Shipped",
        titleZh: "AI 对手接入", titleEn: "AI opponent gateway",
        descZh: "内置战术 AI 四档强度 + 托管 OpenAI 兼容模型 + 纯 GET section07.agent.v1 外部 Agent。",
        descEn: "Four built-in AI tiers plus hosted OpenAI-compatible models and external agents over the pure-GET section07.agent.v1."
      },
      {
        status: "done", statusZh: "已完成", statusEn: "Shipped",
        titleZh: "双托管官网", titleEn: "Dual-hosted website",
        descZh: "Cloudflare Pages 主站 + GitHub Pages 镜像，自定义域名 strike.hongmaple.top。",
        descEn: "Cloudflare Pages primary plus a GitHub Pages mirror on strike.hongmaple.top."
      },
      {
        status: "doing", statusZh: "进行中", statusEn: "In progress",
        titleZh: "Containers 真部署", titleEn: "Real Containers deployment",
        descZh: "代码与镜像已就绪，等待账号开通 Cloudflare Workers Paid 后把主域切到容器。",
        descEn: "Code and image are ready; waiting for a Workers Paid plan to move the primary domain onto the container."
      },
      {
        status: "done", statusZh: "已完成", statusEn: "Shipped",
        titleZh: "站内文档与社区反馈", titleEn: "In-site docs & community",
        descZh: "双语教程与 FAQ 接入站内阅读器，讨论列表基于真实 GitHub Issues。",
        descEn: "Bilingual tutorials and FAQ inside the site, with discussions backed by real GitHub Issues."
      },
      {
        status: "done", statusZh: "已完成", statusEn: "Shipped",
        titleZh: "真实访问统计", titleEn: "Real page-view stats",
        descZh: "game-worker 的 GET /stats + Cloudflare KV 计数，展示累计 PV / 今日 PV / Star / 讨论 / 下载。",
        descEn: "GET /stats on Cloudflare KV records total and daily PV alongside stars, discussions and downloads."
      },
      {
        status: "planned", statusZh: "计划中", statusEn: "Planned",
        titleZh: "武器与地图扩展", titleEn: "More weapons and maps",
        descZh: "新增武器族与第 4 张立体地图，保持零外部素材约束。",
        descEn: "New weapon families and a fourth vertical map under the zero-asset constraint."
      },
      {
        status: "planned", statusZh: "计划中", statusEn: "Planned",
        titleZh: "观战能力增强", titleEn: "Richer spectating",
        descZh: "时间轴拖拽、关键帧书签与多人同步观战。",
        descEn: "Timeline scrubbing, keyframe bookmarks and synced co-watching."
      },
      {
        status: "planned", statusZh: "计划中", statusEn: "Planned",
        titleZh: "移动端适配", titleEn: "Mobile support",
        descZh: "触屏虚拟摇杆与降级渲染，保住 60fps 底线。",
        descEn: "Virtual sticks and degraded rendering while holding the 60fps baseline."
      },
      {
        status: "eval", statusZh: "评估中", statusEn: "Under evaluation",
        titleZh: "段位赛季与自定义房间", titleEn: "Seasons & custom rooms",
        descZh: "赛季制 Elo 重置与奖励；房间口令、地图/武器限制与裁判位。",
        descEn: "Seasonal Elo resets with rewards; passcode rooms with map/weapon limits and a referee slot."
      }
    ]
  };
})();
