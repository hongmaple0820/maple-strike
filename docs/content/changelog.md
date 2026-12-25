# 更新记录 · Changelog

枫击 MapleStrike · 第七区 — 版本更新说明（双语）。
本文件是仓库根的唯一更新记录源，官网「更新记录」区块读 `docs/releases.js`，两者须与 `package.json#version` 保持同步。

格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [SemVer](https://semver.org/lang/zh-CN/)。

---

---

## [2.2.0] — 2026-12-23

### 新增 / Added

- **接入自建多站点共享计数 Worker**：官网与游戏一起迁到 `https://stats.hongmaple.top`（一个 Worker + 一个 KV 给多个项目分账），不再各自维护计数。两站独立记账——官网 `site=maple-strike`，游戏 `site=maple-strike-game`，KV 键全部带站点段，未知站点直接 400 `unknown_site` 且不写任何键。
- **读写分离**：`GET /api/stats?site=` 纯读不计数；`POST /api/hit?site=`（body `{ vid }`）才计一次访问；`POST /api/ping?site=` 只续在线键（短 TTL + 按分钟缓存的 `list`，禁止每次请求裸 `list`）。`game-worker/worker.mjs` 与 `server/standalone.mjs` 的 `/stats` 改为**纯读**，只报 WS 会话在线数，不再每次 GET 顶高 PV；旧 `MAPLESTRIKE_STATS` KV 保留用于历史数值迁移。游戏旧计数已迁到共享 KV（`pv:total:maple-strike-game` 37、当日 2），改造后数字连续不归零。
- **页头 HUD 升级为五格**：第一行 `累计 PV · UV · 在线`，第二行 `今日（todayUv）· Star`；游戏内两处统计行同步补上 `访客 UV` 与 `★ Star`。Star 数由浏览器实时拉 GitHub 公开 API（10 分钟 `sessionStorage` 缓存，失败显示 `—`）。
- **统计 HUD 改为双数据源（Vercount 与自建 Worker 都保留）**：按用户要求——累计 PV / UV 取 **Vercount**（`https://events.vercount.one/api/v2/log` 的 `site_pv` / `site_uv`，UV 按 `vercount_uv_<host>` cookie 去重，与官方脚本口径一致），**今日访客 / 在线**取自建共享计数 Worker（`todayUv` / `online`），Star 仍实时读 GitHub 公开 API。两边计数都保留（Worker 的 `/api/hit`、`/api/ping` 照旧；Vercount 每标签页会话只 `POST` 计一次）；Vercount 的 `GET ?url=` 纯读不计数、`POST { url, isNewUv }` 才自增，和 Worker 共用同一套四道防污染闸与 60 秒缓存；HUD 悬停说明与脚注同步标明来源。任一源失败只把该源负责的格子显示「—」，两个源都失败才 `data-state="offline"`。
- **防污染四道闸**：本地预览只读不写；`document.prerendering` 不计数；`navigator.webdriver` 不计数；同标签页会话 `sessionStorage` 只 `hit` 一次、其余走 60 秒缓存；`POST` 失败退化一次纯 `GET`；都失败显示 `—`（`data-state="offline"`），绝不编数字。Vercount 的计数 `POST` 与 Worker 的 `hit` / `ping` 走同一套闸门。
- **HUD 状态机与无障碍**：`data-state="loading" → ready | offline`、`data-online="live | idle"`（0 人在线时指示灯置灰停动画）、`tabular-nums` 等宽数字、`onlineCapped` 时显示 `1000+`、脚注「累计 PV / UV 来自 Vercount · 今日 / 在线来自自建计数 Worker · 不采集个人信息」；`prefers-reduced-motion` 下停动画。
- **运行时端点覆盖把手**：`window.MAPLESTRIKE_STATS_API`（共享 Worker 基址）/ `MAPLESTRIKE_STATS_URL`（游戏在线端点）/ `MAPLESTRIKE_VERCOUNT_API`（Vercount 端点）/ `MAPLESTRIKE_REPO_API`（GitHub 接口）只供验收脚本把端点指向本机桩（线上不定义），验收过程绝不打真实计数端点、也不会把无头流量灌进 PV / UV。
- **游戏取数补读**：开机时 `buildMaterials / buildWorld` 长任务独占主线程，12 秒超时定时器可能在放行瞬间先于响应回调触发、把已到手的回包中止成 `—`；放行后补一次纯读（只补一次，真离线仍照实显示 `—`）。
- **求 Star 引导做显眼**：官网首页 hero 新增金色主 CTA「★ 给个 Star · 实时星数」，hero 下方新增金色引导卡（`#starRamp`，「已有 N 人 Star」+ 去 GitHub 点亮 Star）、文档页 / 伙伴页页顶求 Star 细条（`#starStrip`）、滚过 hero 后右下角浮层（`#starDock`，`×` 关闭后 7 天不再弹）；页头 GitHub 按钮改为金色「★ Star」；页头 HUD 的 Star 格可点击直接跳仓库；游戏大厅顶栏新增金色「★ Star 支持」按钮、关于弹窗新增求 Star 引导块。全部数字复用同一次 GitHub 公开 API 请求（`maplestats:stars` 广播 / `renderStarBadges()`），取不到显示 `—`，绝不写死；`docs/star-cta.js` 零依赖、自带双语词典，三页 `applyLang` 同步 `MapleStarCta.setLang`。
- **求 Star 引流增长闭环（官网 + 游戏 + README）**：
  - **里程碑进度条**：由实时星数动态推算下一目标（`MILESTONES` 阶梯：50 / 100 / 200 / 300 / 500 / 1000 …，超过最后一档按整万向上取整），引导卡显示「下一里程碑 100 ★ · 还差 12 人」+ 百分比 + 进度条，细条与角落浮层显示短文案「还差 12 人到 100★」；星数拿不到时整条隐藏，绝不编目标数字。
  - **一键分享裂变**：引导卡 / 细条 / 浮层都带分享按钮，优先 `navigator.share`，回退剪贴板复制带官网与仓库链接的分享文案，并弹底部轻提示（`star-toast`）。
  - **点亮反馈**：点击任意 Star 链接记一笔 `maplestrike.star.tap`（时间戳 + 当时星数）并提示「已打开 GitHub」；下次回访若星数真的涨了自动致谢一次（`maplestrike.star.thank` 去重），星数变化时数字轻跳、点 Star 时星标脉冲（`prefers-reduced-motion` 停用）。
  - **游戏场景化邀约**：胜利结算页新增 Star 邀约（`#endStarCta`，只在胜利且非 1v1 对战出现，两次至少间隔 1 天，关闭或点过 Star 后 30 天静默）；关于弹窗新增里程碑行（`已有 88 人 Star · 下一里程碑 100★ 还差 12 人`，与官网同一套阶梯）；战报分享卡底部加官网与仓库地址，战报弹窗新增「复制分享文案」按钮（带试玩 / 官网 / 仓库链接）。
  - **README 三语版**：顶部新增动态 Star / Fork / Issues / License 徽章、Star History 趋势图链接与「3 秒点亮 + 为什么值得 Star」三点说明（不写死星数）。
  - **验收与门禁**：新增 `npm run verify:star`（`scripts/verify-star-cta.mjs`，18 项 CDP 验收：里程碑文案与进度条、三页细条 / 浮层、`navigator.share` 与剪贴板回退、点亮 tap 与回访致谢去重、双语切换、星数不可用时隐藏进度且显示「—」、零控制台错误）；`verify:stats` 扩到 26 项（新增关于弹窗里程碑行）；`docs:health` 扩到 59 组（`STAR_CTA_CONTRACT` 8 → 19 项、README 求 Star 引流、游戏侧增长闭环契约）；`stats-contract.test.mjs` 增至 16 个正/负向用例（里程碑 / 分享 / 点亮反馈 / 结算邀约 / 战报引流缺一即失败）。
- **`npm run verify:stats` 扩到 26 项**：本机双桩分别模拟共享 Worker（`todayUv` / `online`）、Vercount（`site_pv` / `site_uv`）与 GitHub 接口，用两组不同的数字证明五格来源分明（PV / UV 显示 Vercount 桩的 `5,432 / 432` 而不是 Worker 桩的 `4,321 / 321`，今日显示 Worker 桩的 `9`，在线保留本机 `/stats` 的 WS 口径 `0`）；覆盖 `?site=maple-strike-game`、本地无头下 Worker 的 `POST /api/hit` / `/api/ping` 与 Vercount 的 `POST` 均为 0 次、Vercount `GET` 带当前页 `url`、双语标签、单源降级（只挂 Vercount / 只挂 Worker）/ 全挂 `offline` / 恢复、零控制台错误，以及大厅星标按钮、关于弹窗求 Star 引导块与里程碑行（`已有 88 人 Star · 下一里程碑 100★ 还差 12 人`）。
- **契约门禁**：`docs:health` 将 `docs/stats-hud.js` 扩到 28 项、`src/site-stats.js` 扩到 26 项（新增 Vercount 端点、`site_pv` / `site_uv` 解析、`isNewUv`、`vercount_uv_` cookie 等代码级锚点），新增三页 HUD 骨架、`docs/site.css` HUD 样式、求 Star 引导、`game-worker` / `standalone` `/stats` 只读断言；第一方禁回流检查改为**统计端点白名单**（只放行自建 Worker、既有 51.LA 与 Vercount 官方端点 `events.vercount.one`，`vercount.one`、`events.vercount.one.evil.example`、GA / busuanzi / 百度 / cnzz 仍拦下）并纳入 `src/site-stats.js`；`scripts/stats-contract.test.mjs` 增至 16 个正/负向用例（含 `isNewUv` 变异与求 Star 增长闭环负向），已加入 `release:test`；`docs:health` 共 59 组。

### 修复 / Fixed

- **游戏主域线上更新到最新前端（Worker Static Assets 直出 + 旧源站反代动态请求）**：`blacksite.hongmaple.top` 仍由 Worker `maple-strike-game` 反代 WorkBuddy 旧源站，前端因此停在旧构建（缺开机加载屏、关于弹窗里程碑行、结算 Star 邀约、战报复制按钮与双源 HUD）。现在 `worker.mjs` 接入 Workers Static Assets（`env.ASSETS`）：`/`、`/index.html`、`/src/**`、`/vendor/**`、`/docs/assets/**` 从 Cloudflare 边缘直出最新构建（`Cache-Control: no-cache`、`X-Content-Type-Options: nosniff`），`/api`、`/agent`、`/g`、`/ws` 原样透传源站；`scripts/deploy-game.mjs` 部署前把静态白名单同步到 `game-worker/.public`（不入库）并随 Worker 上传；`/index.html` 规范成 `/` 再取资源，避免 Static Assets 的 307 被当成未命中而回源出旧首页。
- **`verify:clearwin` 稳定通过**：无头 Edge 软件渲染（SwiftShader）下主线程繁忙，原先每轮 CDP `evaluate` 要 ~1s，视角还没转到无人机它就飞走/护盾回满，出现「玩家被击落 / 六杀超时」的时序抖动。改为把自动瞄准放进页面内 `setInterval(16ms)` 运行（真实鼠标事件与射击判定不变，单次位移按 90px 分段绕开 95px 截断），并在开局前清掉 `maplestrike.star.invite` / `maplestrike.star.invite.off` 冷却键保证可重复运行；实测连续两次 13/13（约 51 秒完成六杀，零控制台错误）。
- **共享计数 Worker 放行隧道预览子域**：在 `blacksite-game.hongmaple.top` 上游戏 HUD 全显示「—」，控制台报 `blocked by CORS policy: No 'Access-Control-Allow-Origin' header`——共享 Worker（`stats.hongmaple.top`）的 `SITES['maple-strike-game'].origins` 只登记了主域 `blacksite` 与备用 `blacksite-proxy`，漏了隧道预览域。已补 `https://blacksite-game.hongmaple.top` 并重新部署（`aigv-stats` 版本 `0de23c8c`）；三个入口域名均回显 ACAO，非法来源仍不回显，浏览器内实测取数 200。
- **部署脚本读不到 wrangler 新版登录态**：`scripts/cf-auth.mjs` 原先只认 cf CLI 的 `cloudflare/config/default.json`，在 `wrangler whoami` 可用时仍报「刷新令牌失败 HTTP 400」。现在同时识别 wrangler 4 的 `.wrangler/config/default.toml`（含 TOML 读写），挑未过期的一份使用，两份过期时逐份尝试续期。

### 变更 / Changed

- **保留既有第三方统计 51.LA 与 Vercount**：官网三页与游戏入口页原有的 `sdk.51.la` 统计按用户要求保留；Vercount 按用户 2026-12-24 要求与自建 Worker **都保留**，并承担 HUD 累计 PV / UV 的计数与读数（今日 / 在线仍只来自自建 Worker，Star 仍来自 GitHub 公开 API）；`docs:health` 的第一方检查改为**统计端点白名单**，单测同步放行 51.LA 与 Vercount 官方端点 `events.vercount.one`，仍拦 GA / busuanzi / 百度 / cnzz 与非官方 vercount 域名。
- **游戏主域保持 Worker 反代，隧道只作最新构建预览**：当日曾把 `blacksite.hongmaple.top` 从 Worker 自定义域（`maple-strike-game`，`"mode":"proxy"`，源站为旧构建）临时切到本机 `server/standalone.mjs` + Cloudflare Tunnel，但隧道在本机 FlClash TUN 下周期性 `Lost connection with the edge`，重连窗口外网直接 502（无头浏览器首屏只拿到 502 错误页），两个域名都进不去；已恢复：`cf dns records delete` 删隧道 CNAME → `PUT /accounts/{id}/workers/domains` 重挂主域（生成 `AAAA 100::`）→ `deploy/cloudflared.yml` 去掉主域 ingress 并重启隧道。主域 `/health` 回到 `"mode":"proxy"`、边缘直出稳定；`blacksite-game.hongmaple.top` 仍由隧道提供最新构建。保留 TUN 下 `TLS handshake with edge error: EOF` 的修法（`198.41.192.0/24`、`198.41.200.0/24` 持久化直连路由 + `--protocol http2`）。`DEPLOY.md` 地址表、5.2、验收与故障表同步。
- **修正 51.LA 初始化脚本损坏**：上次提交的脚本替换把四个入口页（`index.html`、`docs/index.html`、`docs/docs.html`、`docs/sponsor.html`）里的 `id:"…",ck:"…"` 误写成正则字面量，并在 `</head>` 前留下字面量 `/n`（页面顶部会露出 `/n` 文本）；已全部修回字符串参数与正常换行。
- `docs/site.css` 页头统计条重排为两行五格，窄屏（≤1080px）整节点搬进抽屉时保持五格齐全；页脚新增统计脚注。
- `docs/community.js` 复用页头 HUD 的快照（`MapleStats.load()`），不再自己请求计数端点。

---

## [2.1.0] — 2026-12-22

### 新增 / Added

- **全站搜索 `docs/search.js`**：官网三页统一入口（头部放大镜按钮 / `/` / `Ctrl+K`）。索引由两部分合成——静态入口（9 个页面区块、4 武器 / 3 地图 / 6 皮肤、生态伙伴页、试玩入口）与站内文档正文（Tutorials / FAQ / Roadmap / Changelog 按标题层级分节）。首次唤起时才拉取 Markdown，零第三方依赖、零构建步骤，没有 DOM 时只导出纯函数。
- **中英混排与两级排序**：查询做大小写与全角空格归一，空格分词后先按「全部命中」再按「部分命中」排序；标题命中权重远高于正文，整串命中额外加成，同分时短标题优先。
- **结果摘要与安全高亮**：围绕最早命中位置截取窗口并两端补省略号；命中词用 `<mark>` 标注。做法是**先转义再高亮**，因此天然免疫 HTML 注入。
- **文档深链**：文档结果指向 `./docs.html?h=<小节标题>#<文档>`，阅读器渲染完成后滚动到对应小节并做一次性高亮（`doc-hit`），不必再自己翻目录。
- **键盘与无障碍**：`↑` `↓` 选择、`Enter` 打开、`Esc` 关闭、`/` 或 `Ctrl+K` 随时唤起；结果列表用 `role="listbox"` + `aria-selected`，搜索框与标题对读屏器可见（`.sr-only`），打开时锁定页面滚动、关闭后焦点回到原处。
- **空查询不空白**：未输入时给 6 条常用入口与示例关键词，避免一片空白。`prefers-reduced-motion` 下关闭遮罩与面板动画。
- **`npm run verify:search`**：新增 `scripts/verify-search-browser.mjs`，用 CDP 驱动真实浏览器跑 44 项验收——自带零依赖静态服务（官网是纯静态站，不借游戏服务）、系统分配端口（避开 Windows 保留段）、三页接入、`/` 与 `Ctrl+K` 唤起、`↑↓`/`Enter` 导航、站内锚点原地滚动、文档深链与一次性高亮、语言同步、`file://` 降级。
- **顶部导航二级菜单 `docs/nav.js`**：首页 10 条一级入口收成 4 个分组下拉（产品 / 技术 / 版本 / 资源），文档页 3 个分组（站内文档 / 站点 / 更多），伙伴页因链接只有 6 条仍保持一级平铺。支持点击与精确指针 `hover` 展开、同一时间只展开一个、`focusout` 与 `Esc` 收起、点分组外任意处收起；键盘可完整操作（`aria-expanded` / `aria-haspopup` / `aria-controls` 齐备）。仍在 `nav.js` 里统一维护中英文案，做语言切换时由三页 `applyLang` 调 `MapleNav.setLang` 同步。
- **窄屏改为汉堡抽屉，入口一个不少**：≤1080px 不再把整个 `.nav` 藏掉，而是收进右侧抽屉——抽屉里二级菜单常显（不再需要悬停）、分组标题只作标签不可点、点任一链接自动收起，配半透明遮罩、`aria-expanded` 同步、`Esc` 关闭并把焦点交还按钮、跨断点自动复位；≤470px 只留搜索 / 语言 / 主题 / 汉堡四个控件，其余入口仍在抽屉与页脚。
- **访问统计搬进 HUD**：页脚 / 社区区块不再显示访问量。官网三页新增页头胶囊 `#siteHud`（`docs/stats-hud.js`），显示累计 PV · 今日 PV · 在线；游戏内两处——大厅顶栏 `#lobbyStatLine`（落地页就能看到，不必进战斗）与战斗 HUD 任务副标题下的 `#statLine`（`src/site-stats.js` 按 `data-stat-line` 批量渲染、只取一次数）。三处都读同一个 `GET /stats`，拿不到就整行收起，不用 `0` 或占位数字充数。
- **`/stats` 补齐在线人数**：`server/ws.mjs` 维护存活 WebSocket 会话计数；`server/standalone.mjs` 新增 `/stats`（进程内 PV + 真实在线，`source: "memory"` 如实标注）；`game-worker` 的 `/stats` 在容器模式向容器要 `online`、反代模式问 `GAME_ORIGIN`，取不到返回 `null` 而不是猜。
- **统计的响应式与缓存**：页头胶囊 1081–1240px 只留累计 PV，≤1080px 整条搬进导航抽屉；游戏大厅那条 ≤560px 去掉竖分隔线（换行时会悬在行首）；`/stats` 每请求一次就 +1，所以前端统一 60 秒 `sessionStorage` 缓存，`community.js` 复用 `MapleStats.load()` 而不是自己再拉一遍。
- **`npm run verify:stats`**：新增 `scripts/verify-stats-hud.mjs`，17 项——端点字段齐全、连续请求真实自增、`Access-Control-Allow-Origin`、大厅顶栏落地即渲染且分隔线样式生效、战斗 HUD 数字与端点同源一致、两处文案一字不差（证明同一次取数）、中英标签两处都跟随、端点异常时两处都收起。`#hud` 默认 `opacity: 0`，只验战斗那条会漏掉用户第一眼看到的位置，所以先验大厅再等游戏就绪。
- **`npm run verify:nav`**：新增 `scripts/verify-nav-browser.mjs`，CDP 真实浏览器跑 44 项验收——1280 / 1024 / 400 三档视口（`Emulation.setDeviceMetricsOverride`）逐一核对横向溢出为 0、分组数量与链接总数（12）、汉堡按钮显示/隐藏、抽屉贴住页头下沿（`navTop ≈ headerBottom`）、遮罩与 `aria-expanded` 联动、`Esc` 焦点归位、跨断点复位、`docs`/`sponsor` 两页接入，并补页头统计 HUD 的渲染、双语标签与「窄屏搬进抽屉」断言；`--shots` 会额外落盘 8 张截图供人工复核。CDP 的视口覆盖只重排布局、不派发 `resize`，脚本里补发一次，让监听器走和真人缩放一样的分支。

### 修复 / Fixed

- **搜索关闭后 `/` 失效**：关闭面板时焦点可能滞留在隐藏的搜索框上，下一次按 `/` 会被当成「正在输入」而静默不响应。现在关闭时把焦点交还打开前的元素，若其不可聚焦（如 `body`）或本身就在面板内，则退回搜索按钮。

### 变更 / Changed

- **`docs:health` 35 → 49 组**：新增 `docs/search.js` 全站搜索契约（索引、深链、双语键、键盘处理）、三页搜索骨架（`role="dialog"` 与六个必需 id）、三处 `MapleSearch.setLang` 语言同步钩子；`docs/search.js` 同时进入文件清单与 `release.mjs` 语法自检（15 → 16 文件）。再加导航 4 组：`docs/nav.js` 分组与抽屉契约、三页导航骨架（`siteNav` / `navToggle` / `navScrim` / `nav-group` / `aria-haspopup`）、三处 `MapleNav.setLang` 语言同步、窄屏抽屉样式（剥掉 `@media` 后不得再有裸的 `.nav{display:none}`，且必须有 `.nav.is-open{display:flex}`），`docs/nav.js` 进入文件清单与语法自检（16 → 17 文件）。再加统计 7 组：`docs/stats-hud.js` 契约、三页 HUD 骨架、三处 `MapleStats.setLang`、游戏 `#statLine` 与 `src/site-stats.js`、`src/main.js` 接线、以及「ZH / EN 词典都必须有 `statsLine`」（切语言不能露出 key），`docs/stats-hud.js` 进入文件清单与语法自检（17 → 18 文件）。
- **单测 35 → 48 项**：新增分节切分、代码围栏里的伪标题不被误判、标题命中优先于正文、AND 语义、大小写与首尾空格归一、先转义后高亮、摘要截窗、词典中英键对齐、静态条目英文对照等用例。
- **站内文档阅读器**：`docs.js` 增加 `?h=` 深链跳转与一次性高亮，供搜索结果落地。

---

---

## [2.0.4] — 2026-12-21

### 新增 / Added

- **开机加载屏 `src/boot-screen.js`**：进入大厅前的最短 5 秒开场。进度取「真实阶段进度」与「时间轴进度」的较小值，因此既不会资源秒就绪就瞬间拉满，也不会在 99% 卡死；七个装配阶段（渲染器 / 材质 / 世界 / 后处理 / 单位 / 网络 / 就绪）按权重合计 100 逐段点亮。
- **可跳过（诚实语义）**：跳过按钮、`ESC`、`Space`、`Enter`、点空白处均可触发；资源已就绪则立即淡出进场，未就绪只提示「装配完成后立即进入」，不假装跳进一个没准备好的画面。
- **骨架屏与交叉过渡**：骨架复刻大厅布局（顶栏 / 标题 / 按键网格 / 军械条 / 部署键），淡出时与真实大厅 `bo-reveal` 同时显影，视觉上像「骨架长出内容」；收尾前先执行一帧 `warmup()` 热身渲染，避免淡出瞬间露出黑屏。失败时停在加载屏给出原因与重试，不静默进入半成品。
- **生态伙伴页 `docs/sponsor.html`**：推荐理由锚定项目真实需求——大模型对手不内置 Key，需要自备 OpenAI 兼容端点。页面含三步接入、公开口径一览（模型规模 / 端点类型 / 路由 / 计费 / 隐私 / 起价，口径不一致处如实标注）、**边界说明**（无免费层、最低档不含图像视频、聚合层不提升模型）与推广披露。
- **页顶轮播横幅 `docs/banner.js`**：三条内容（伙伴 / 文档 / 版本）自动轮播，参与布局而非浮层，不遮挡 hero 主 CTA；可关闭并在 7 天内不再出现，hover / focus 暂停，`prefers-reduced-motion` 下不自动轮播，圆点可手动切换。文案集中在该文件，页面只放骨架。
- **三份 README 与游戏内关于页**：新增「生态伙伴」章节与区块，全部标注推广链接与「不感兴趣也完全没问题」的说明；游戏侧只占一行，不抢二维码与主视觉。

### 变更 / Changed

- **`docs:health` 25 → 33 组**：新增伙伴页契约（披露 / `rel="noopener sponsored"` / 接入步骤 / 边界说明）、`sponsor.js` 双语与披露、`banner.js` 轮播与关闭记忆、三页横幅骨架、`site.js` 与首页伙伴区块、三份 README 章节、游戏关于页区块。
- **单测 30 → 35 项**：新增伙伴页 `data-i18n` 键与词典双向对齐、推广链接必带 sponsored 标注、横幅渲染三条与首条指向伙伴页、关闭写入记忆并保持不渲染、无 `topbar` 时安全退出。
- **`release.mjs` 语法自检**：13 → 15 文件，纳入 `docs/sponsor.js`、`docs/banner.js`。

---

## [2.0.3] — 2026-12-21

### 新增 / Added

- **站内文档中心 `docs/docs.html`**：零依赖 Markdown 阅读器，支持中英切换、本页目录与代码/表格/引用渲染；教程、FAQ、路线图、更新记录全部在站内直读，无需跳转 GitHub。内容取不到时给出降级说明与 GitHub 原文入口，不留白屏。
- **双语教程 `TUTORIALS.md`**：6 节（本地启动、自动化验收、接入外部 Agent、部署官网、CI-First 发版、游戏上 Cloudflare），每节严格含「前置条件 / 命令 / 预期结果 / 注意事项」四要素。
- **双语常见问题 `FAQ.md`**：21 问，覆盖本地运行、联机与协议、发版与部署、授权与合作，每条按「现象 → 原因 → 处理」组织。
- **社区反馈区块**：官网新增 `#community`，基于 GitHub Issues 公开只读接口展示真实讨论与回复数；接口限流或不可用时自动降级为入口按钮并说明原因，不编造内容。
- **真实访问统计**：`game-worker` 新增 `GET /stats`，用 Cloudflare KV 记录累计 PV 与当日 PV，未绑定 KV 时返回 `degraded` JSON 而非报错；官网展示累计 PV / 今日 PV / Star / 开放讨论 / 最新版下载，每项标注真实来源。
- **站内文档自动同步 `scripts/sync-docs-content.mjs`**：仓库根的 `TUTORIALS.md` / `FAQ.md` / `ROADMAP.md` / `CHANGELOG.md` 是唯一内容源，部署与发版前自动同步到 `docs/content/`，`--check` 用于门禁校验漂移。
- **`npm run docs:sync` / `npm run docs:sync-check`**：手动同步与校验命令。

### 变更 / Changed

- **门禁扩展**：`docs:health` 从 15 组扩到 25 组，新增文档与社区文件清单、站内文档同步（逐字节比对）、教程四要素与双语、FAQ 问答结构、`docs.html` / `docs.js` / `community.js` 契约、首页社区区块、`/stats` 端点与两份 wrangler 配置的 KV 绑定。
- **单测扩展**：16 → 30 项，新增 `scripts/docs-render.test.mjs`，覆盖 `renderMarkdown` 的代码块转义、行内代码优先、表格与列表，`sliceLang` 的中英切片，以及 `syncDocs` 的漂移检测与缺文件报错。
- **部署/发版自动同步文档**：`deploy-site.mjs` 与 `release.mjs` 在部署、打包前调用同步，dry-run 只做校验不改文件。
- 首页新增「社区反馈」导航与「文档中心」入口，页脚补 DOCS 链接；区块底色交替节奏重排，深浅主题均使用现有色板变量。

---

## [2.0.2] — 2026-12-21

### 新增 / Added

- **`scripts/cf-auth.mjs` 凭据解析**：环境变量 `CLOUDFLARE_API_TOKEN` 优先；未设置时回落本机 `wrangler` / `cf` CLI 登录态，令牌临期自动换发（wrangler 客户端）或交由 `cf auth whoami` 就地续期，并把新令牌回写 CLI 配置。令牌不打印、不进仓库。
- **`npm run auth:check`**：一条命令确认当前凭据可用及来源。
- **Cloudflare API 重试**：`deploy-site` / `deploy-game` 的 REST 调用对 429 与 5xx 按 `Retry-After` 指数退避重试 4 次。

### 修复 / Fixed

- **Pages 项目被盲目创建**：旧逻辑把 GET 的 429 / 鉴权失败当成「项目不存在」而直接创建，撞上限流后整条部署链失败。现改为仅在 404 时创建，其余状态如实报错；创建失败后再查一次确认是否存在。
- **长链路发版中途 `Authentication error`**：OAuth 令牌约 2 小时过期，部署中途失效会中断；现由 `cf-auth.mjs` 自动续期。

---

## [2.0.1] — 2026-12-21

### 新增 / Added

- **官网更新路线图**：新增 `#roadmap` 区块，按「已完成 / 进行中 / 计划中 / 评估中」四档展示推进方向，数据来自 `docs/releases.js`。
- **官网版本更新记录**：新增 `#changelog` 区块，逐版本渲染双语变更列表，并链到 `CHANGELOG.md` 与 GitHub Releases。
- **版本号绑定**：官网顶部版本徽标与页脚版本统一用 `[data-version]` 占位，由 `docs/releases.js` 的 `version` 渲染，禁止硬编码漂移。
- **仓库根更新记录源**：新增 `ROADMAP.md`、`CHANGELOG.md`，README（中 / 英 / 中文镜像）补「更新路线图与版本记录」章节。
- **门禁扩展**：`docs:health` 从 10 组扩到 13 组，新增「docs/index.html 更新记录与路线图」「docs/site.js 渲染」「版本同步」三组，并补版本不一致的负向测试。

### 变更 / Changed

- `docs/site.css` 新增路线图状态徽标与更新记录卡片样式，深浅两套主题均使用现有色板变量。

### 修复 / Fixed

- Release 源码包清单补入 `ROADMAP.md` 与 `CHANGELOG.md`，避免发布资产缺文档。

---

## [2.0.0] — 2026-12-21

### 新增 / Added

- **双托管官网与自定义域名**：官网同时发布到 Cloudflare Pages（`https://strike.hongmaple.top/`，主站）与 GitHub Pages（`https://hongmaple0820.github.io/maple-strike/`，镜像），同一域名不重复绑定两端。
- **游戏 Cloudflare 部署**：`blacksite.hongmaple.top` 支持 Containers 真部署与 Worker 反代两种承载方式，反代备用域 `blacksite-proxy.hongmaple.top` 常驻可用。
- **一键发版部署脚本**：`release.ps1` / `release-both.cmd`、`scripts/release.mjs`、`scripts/deploy-site.mjs`、`scripts/deploy-game.mjs`、`scripts/setup-secrets.mjs`，全部支持 `--dry-run` 零写入预演。
- **CI-First 发版门禁**：本地预检 → push + Tag → 等待 GitHub Actions 绿灯 → 核验 Release 资产（`SHA256SUMS.txt` 逐项）→ 最后才部署；缺 `gh` CLI 直接拒绝盲发。
- **文档健康门禁**：`npm run docs:health` 校验脚本契约、发布面文件清单、Cloudflare 工作流关键项、域名不双绑等 10 组契约，并配负向测试。
- **健康探针**：`/health` 返回 `{"ok":true,...}`，供 Cloudflare 自定义域与部署脚本做 readiness 核验。
- **官网更新记录与路线图**：本文件 + `ROADMAP.md` + `docs/releases.js`，官网区块读数据渲染，版本号用 `[data-version]` 绑定 `package.json`。

### 变更 / Changed

- `DEPLOY.md` 重写为 R12 手册：固定域名表、前置条件、绝对路径命令、发版顺序与防线、故障排查表。
- README（中文 / 英文）补齐线上地址（官网主站、GitHub Pages 镜像、在线试玩）与一键发版命令段。

### 修复 / Fixed

- Release 资产核验：不再向 `github.com/.../releases/download` 携带 `Authorization`（非 API 主机带鉴权会被判 401），改用 API 资产端点 + `redirect: manual`，302/307 即视为可下载。
- 资产探针由 `HEAD` 改为 `GET` + `Range: bytes=0-0`，命中 200/206 均可，避免整包下载。
- `SHA256SUMS.txt` 不再要求把自己列进清单，只校验资产存在。
- `both` 模式下 Containers 不可用（未开通 Workers Paid）或本机无 Docker 时，自动回退到 Worker 反代承载主域，不再中断部署。
- 自定义域必须是裸域名，`routes[].custom_domain` 不再带 `/*` 通配；wrangler 容器配置改用 `containers[].image`。
- `--domain` 不再泄漏进 GitHub Pages 的 `CNAME`，只有 `--pages-domain` 才写。

### 已知限制 / Known limitations

- 当前账号未开通 Cloudflare Workers Paid，`blacksite.hongmaple.top` 实际由 Worker 反代承载；开通后重跑 `--mode both` 即会切到 Containers，无需改代码。

---

## [1.0.0] — 更早

- 1.0.0 之前的迭代未建立结构化更新记录，历史以 Git 提交与 GitHub Releases 为准。

---

## English

### [2.1.0] — 2026-12-22

**Added**

- Site-wide search (`docs/search.js`): one entry point on all three pages (header button, `/`, `Ctrl+K`). The index merges static entries (nine page sections, four weapons / three maps / six skins, the partner page, the play link) with the in-site markdown (Tutorials / FAQ / Roadmap / Changelog, split into sections by heading level). Markdown is fetched only when search is first opened; zero third-party dependencies, zero build step, and pure functions only when there is no DOM.
- Mixed Chinese/English matching with two-tier ranking: queries are lowercased and full-width spaces normalised, split on whitespace, then ranked as all-terms-match before partial-match; title hits outweigh body hits, exact-phrase hits get a bonus, and shorter titles win ties.
- Snippets and safe highlighting: an excerpt is cut around the earliest hit with ellipses on both ends, and matched terms are wrapped in `<mark>`. Text is escaped first and highlighted second, so injection is structurally impossible.
- Document deep links: doc results point at `./docs.html?h=<section heading>#<doc>`; the reader scrolls to that section after rendering and flashes it once (`doc-hit`), so nobody has to hunt through the table of contents.
- Keyboard and accessibility: `↑` `↓` to move, `Enter` to open, `Esc` to close, `/` or `Ctrl+K` from anywhere; results use `role="listbox"` with `aria-selected`, the input and heading are exposed to screen readers (`.sr-only`), page scroll is locked while open, and focus returns on close.
- No blank empty state: before typing, six common entry points and a sample query are shown. The overlay and panel animations are disabled under `prefers-reduced-motion`.
- `npm run verify:search`: new `scripts/verify-search-browser.mjs` drives a real browser over CDP for 44 checks — a built-in zero-dependency static server (the site is pure static, so it does not borrow the game server), an OS-assigned port (skipping Windows reserved ranges), the entry point on all three pages, `/` and `Ctrl+K`, `↑↓`/`Enter` navigation, in-page anchors scrolling without a reload, doc deep links with the one-shot highlight, language syncing, and the `file://` fallback.
- Two-level header navigation (`docs/nav.js`): the ten top-level entries on the home page fold into four grouped dropdowns (Product / Tech / Releases / Resources), the docs page into three (Docs / Site / More), while the partner page keeps a flat row since it only has six links. Opens on click and on `hover` for precise pointers, only one group open at a time, closes on `focusout` and `Esc`, and any click outside a group dismisses it; fully keyboard operable (`aria-expanded` / `aria-haspopup` / `aria-controls` all present). Copy lives in `nav.js` and is switched by `MapleNav.setLang` from each page's `applyLang`.
- Narrow screens get a hamburger drawer that loses no entries: below 1080px the whole `.nav` is no longer hidden but collected into a right-side drawer — sub-menus stay expanded inside it (no hover required), group labels are non-clickable captions, picking any link closes the drawer, with a translucent scrim, synchronised `aria-expanded`, `Esc` closing and returning focus to the toggle, and automatic reset when crossing the breakpoint. Below 470px only search / language / theme / hamburger remain, with every other entry still reachable in the drawer and the footer.
- `npm run verify:nav`: new `scripts/verify-nav-browser.mjs` runs 44 CDP checks across 1280 / 1024 / 400 viewports (`Emulation.setDeviceMetricsOverride`) — zero horizontal overflow, group count and 12 total links, toggle visibility, drawer flush with the header bottom (`navTop ≈ headerBottom`), scrim and `aria-expanded` coupling, `Esc` focus return, breakpoint reset, and both `docs`/`sponsor` pages, plus the header stats HUD rendering, its bilingual labels and its move into the drawer; `--shots` additionally writes 8 screenshots for human review. CDP viewport overrides only re-layout and never dispatch `resize`, so the script dispatches one to make listeners follow the same branch as a real resize.
- Stats moved into the HUD: the footer and community block no longer show page views. All three site pages gain a header pill `#siteHud` (`docs/stats-hud.js`) showing total PV · today PV · online, and the game gains two rows — `#lobbyStatLine` in the lobby top bar (visible on the landing screen, no need to enter a match) and `#statLine` under the HUD mission subtitle, both rendered by `src/site-stats.js` from `[data-stat-line]` in a single pass. All three read the same `GET /stats` and collapse entirely when it is unavailable — never a `0` or placeholder pretending to be real.
- `/stats` now reports online sessions: `server/ws.mjs` keeps a live WebSocket session counter, `server/standalone.mjs` serves `/stats` (in-process PV plus the real online count, honestly labelled `source: "memory"`), and the worker asks the container for `online` in container mode or the `GAME_ORIGIN` in proxy mode, returning `null` rather than a guess.
- Responsive and cached: the header pill keeps only total PV between 1081 and 1240px and moves as a whole into the nav drawer at ≤1080px; the lobby row drops its vertical divider below 560px (it would hang at the start of a wrapped line); since every `/stats` call increments, all front ends cache it in `sessionStorage` for 60 seconds, and `community.js` reuses `MapleStats.load()` instead of fetching again.
- `npm run verify:stats`: new `scripts/verify-stats-hud.mjs`, 17 checks — required fields, the counter really incrementing, `Access-Control-Allow-Origin`, the lobby row rendering on the landing screen with its divider style applied, the combat HUD numbers matching the endpoint, both rows carrying byte-identical text (proof of a single fetch), bilingual labels following on both rows, and both rows collapsing when the endpoint fails. `#hud` is `opacity: 0` by default, so checking only the combat row would miss the first number the user ever sees — hence the lobby assertion runs before waiting for the engine.

**Fixed**

- Pressing `/` was dead after closing search: focus could stay on the hidden input, so the next `/` was treated as typing and silently ignored. Focus now returns to the element that opened the panel, falling back to the search button when that element is not focusable (e.g. `body`) or lives inside the panel.

**Changed**

- `docs:health` grew from 35 to 49 groups: the search contract (index, deep links, bilingual keys, key handling), the search skeleton on all three pages (`role="dialog"` plus six required ids), and the three `MapleSearch.setLang` hooks; `docs/search.js` also joins the file inventory and the `release.mjs` syntax check (15 → 16 files). Four more cover navigation: the `docs/nav.js` grouping/drawer contract, the nav skeleton on all three pages (`siteNav` / `navToggle` / `navScrim` / `nav-group` / `aria-haspopup`), the three `MapleNav.setLang` hooks, and the narrow-screen drawer styles (after stripping `@media`, no bare `.nav{display:none}` may remain, and `.nav.is-open{display:flex}` must exist); `docs/nav.js` joins the inventory and syntax check (16 → 17 files). Seven more cover stats: the `docs/stats-hud.js` contract, the HUD skeleton on all three pages, the three `MapleStats.setLang` hooks, the in-game `#statLine` + `#lobbyStatLine` rows with `src/site-stats.js`'s `[data-stat-line]` sweep, the `src/main.js` wiring, and a rule that both the ZH and EN dictionaries carry `statsLine` (a language switch must never expose the raw key); `docs/stats-hud.js` joins the inventory and syntax check (17 → 18 files).
- Tests grew from 35 to 48: section splitting, pseudo-headings inside code fences ignored, title hits outranking body hits, AND semantics, case and whitespace normalisation, escape-then-highlight, excerpt windowing, zh/en dictionary key parity, and an English twin for every static entry.
- The in-site doc reader (`docs.js`) gains the `?h=` deep-link jump and one-shot highlight that search results land on.

### [2.0.4] — 2026-12-21

**Added**

- Boot screen (`src/boot-screen.js`): a five-second minimum opening before the lobby. Progress is the smaller of real stage progress and timeline progress, so it neither fills instantly when assets are ready nor stalls at 99%; seven assembly stages (renderer, materials, world, post, actors, net, ready) light up by weight, summing to 100.
- Honest skipping: the skip button, `ESC`, `Space`, `Enter` and clicking the backdrop all work. If assets are ready it fades out immediately; if not, it states that entry follows assembly rather than faking a jump into a half-built scene.
- Skeleton screen and cross-fade: the skeleton mirrors the lobby layout (top bar, title, key grid, armory strip, deploy key) and reveals together with the real lobby via `bo-reveal`, so the skeleton appears to grow into content. A single `warmup()` frame is rendered before the fade to avoid a black flash. Failures stay on the screen with a reason and a retry instead of entering a partial scene.
- Ecosystem partner page (`docs/sponsor.html`): the recommendation is anchored on a real need — the LLM opponent ships without a key and expects an OpenAI-compatible endpoint. The page includes three setup steps, a table of public claims (model count, endpoints, routing, billing, privacy, entry price, with disagreements stated plainly), an explicit limits section (no free tier, entry tier excludes image and video, a router does not upgrade a model) and an affiliate disclosure.
- Top rotating banner (`docs/banner.js`): three items (partner, docs, release) auto-advance in flow rather than as an overlay, so the hero CTA stays visible. It is dismissible with a seven-day memory, pauses on hover or focus, stays static under `prefers-reduced-motion`, and exposes dots for manual control. All copy lives in that file; pages ship only the skeleton.
- All three READMEs and the in-game about dialog gain an ecosystem-partner block, each labelled as an affiliate link with a "perfectly fine to ignore" note; the in-game block stays a single row that does not compete with the QR codes.

**Changed**

- `docs:health` grew from 25 to 33 groups: partner-page contract (disclosure, `rel="noopener sponsored"`, setup steps, limits), `sponsor.js` bilingual coverage and disclosure, `banner.js` rotation and dismissal memory, the banner skeleton on all three pages, `site.js` and homepage partner blocks, the three README sections, and the in-game about block.
- Tests grew from 30 to 35: bilingual `data-i18n` key alignment against the dictionary in both directions, every affiliate link carrying a sponsored label, the banner rendering three items with the first pointing at the partner page, dismissal persisting and suppressing render, and a safe no-op when `topbar` is absent.
- `release.mjs` syntax self-check: 13 → 15 files, now including `docs/sponsor.js` and `docs/banner.js`.

### [2.0.3] — 2026-12-21

**Added**

- In-site docs centre (`docs/docs.html`): a dependency-free Markdown reader with zh/en switching, an on-page table of contents, and code / table / blockquote rendering. Tutorials, FAQ, roadmap and changelog are readable without leaving the site; if content cannot be fetched it degrades to an explanation plus a link to the GitHub source instead of a blank page.
- Bilingual tutorial `TUTORIALS.md`: six sections (run locally, automated acceptance, connect an external agent, deploy the site, CI-first release, put the game on Cloudflare), each with prerequisites, commands, expected result and caveats.
- Bilingual FAQ `FAQ.md`: 21 questions across local runs, multiplayer and protocol, releases and deployment, licensing and collaboration — each in symptom → cause → fix form.
- Community section on the site (`#community`) driven by the public read-only GitHub Issues API, showing real discussions and reply counts, degrading to entry buttons with an explanation when the API is rate-limited.
- Real page-view stats: `game-worker` gains `GET /stats` backed by Cloudflare KV (total and daily PV); without a KV binding it returns a `degraded` JSON payload instead of failing. The site shows total PV, today's PV, stars, open discussions and latest-release downloads, each labelled with its real source.
- `scripts/sync-docs-content.mjs`: the repo-root `TUTORIALS.md` / `FAQ.md` / `ROADMAP.md` / `CHANGELOG.md` remain the single source, synced into `docs/content/` before every deploy and release; `--check` guards against drift.
- `npm run docs:sync` / `npm run docs:sync-check`.

**Changed**

- `docs:health` grew from 15 to 25 groups: docs/community file manifest, byte-exact in-site doc sync, tutorial four-element and bilingual checks, FAQ structure, `docs.html` / `docs.js` / `community.js` contracts, the homepage community block, the `/stats` endpoint, and the KV binding in both wrangler configs.
- Tests grew from 16 to 30: new `scripts/docs-render.test.mjs` covers `renderMarkdown` escaping and inline-code precedence, tables and lists, `sliceLang` zh/en slicing, and `syncDocs` drift detection plus missing-source errors.
- `deploy-site.mjs` and `release.mjs` sync in-site docs before deploying or packaging; dry-run only asserts, never writes.
- Homepage gains a community nav item and a docs-centre entry, the footer links to DOCS, and the alternating section shading was resequenced using the existing palette in both themes.

### [2.0.2] — 2026-12-21

**Added**

- `scripts/cf-auth.mjs` resolves Cloudflare credentials: `CLOUDFLARE_API_TOKEN` first, otherwise the local `wrangler` / `cf` CLI login, refreshing an about-to-expire token (wrangler client) or delegating to `cf auth whoami` and writing the new token back to the CLI config. The token is never printed and never committed.
- `npm run auth:check` reports whether credentials are usable and where they came from.
- Cloudflare REST calls in `deploy-site` / `deploy-game` retry 429 and 5xx responses up to four times with exponential backoff, honouring `Retry-After`.

**Fixed**

- Pages projects were created blindly: a rate-limited or unauthorised GET was treated as "project missing". Creation now happens only on 404, other statuses surface as real errors, and a failed create re-checks existence once.
- Mid-run `Authentication error` during long release chains: OAuth tokens expire in roughly two hours, so `cf-auth.mjs` now refreshes them automatically.

### [2.0.1] — 2026-12-21

**Added**

- Website roadmap section (`#roadmap`) with four states — shipped / in progress / planned / under evaluation — driven by `docs/releases.js`.
- Website changelog section (`#changelog`) rendering bilingual per-version notes and linking to `CHANGELOG.md` and GitHub Releases.
- Version binding: the header badge and footer version use `[data-version]` placeholders rendered from `docs/releases.js`, so the number can never drift.
- New `ROADMAP.md` and `CHANGELOG.md` at the repo root, plus a Roadmap & Changelog section in all three READMEs.
- `docs:health` expanded from 10 to 13 groups (site roadmap/changelog markup, site.js renderers, version sync) with negative tests for version mismatch.

**Changed**

- `docs/site.css` gains roadmap state badges and changelog card styles, sharing the existing palette in both themes.

**Fixed**

- `ROADMAP.md` and `CHANGELOG.md` added to the release source archive list.

### [2.0.0] — 2026-12-21

**Added**

- Dual-hosted website: Cloudflare Pages (`https://strike.hongmaple.top/`, primary) plus a GitHub Pages mirror (`https://hongmaple0820.github.io/maple-strike/`); a single domain is never bound to both hosts.
- Cloudflare game deployment for `blacksite.hongmaple.top` with two carriers — Containers or a Worker reverse proxy — plus a permanently available proxy fallback at `blacksite-proxy.hongmaple.top`.
- One-command release/deploy scripts (`release.ps1`, `release-both.cmd`, `scripts/*.mjs`), every one supporting `--dry-run`.
- CI-first release gates: local preflight → push + tag → wait for GitHub Actions → verify release assets against `SHA256SUMS.txt` → deploy last. Missing `gh` CLI blocks the release.
- `npm run docs:health` contract gate (10 groups) with negative tests.
- `/health` readiness probe returning `{"ok":true,...}`.
- Website roadmap and changelog driven by `docs/releases.js`, with the version badge bound to `package.json` via `[data-version]`.

**Changed**

- `DEPLOY.md` rewritten as an R12 handbook: fixed domain table, prerequisites, absolute-path commands, release order and defences, troubleshooting table.
- READMEs updated with live URLs and one-command release instructions.

**Fixed**

- Release asset verification no longer sends `Authorization` to `github.com/.../releases/download` (401 on non-API hosts); it uses the API asset endpoint with `redirect: manual`, treating 302/307 as downloadable.
- Asset probe switched from `HEAD` to `GET` with `Range: bytes=0-0` (200/206 both accepted).
- `SHA256SUMS.txt` is no longer required to list itself.
- `both` mode now falls back to the Worker reverse proxy when Containers is unavailable (no Workers Paid) or Docker is missing.
- Custom domains must be bare hostnames; `routes[].custom_domain` no longer uses `/*`. Container config uses `containers[].image`.
- `--domain` no longer leaks into the GitHub Pages `CNAME`.

**Known limitations**

- The current Cloudflare account has no Workers Paid plan, so `blacksite.hongmaple.top` is served by the Worker proxy; re-running `--mode both` after upgrading switches to Containers with no code changes.
