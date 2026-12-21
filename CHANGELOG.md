# 更新记录 · Changelog

枫击 MapleStrike · 第七区 — 版本更新说明（双语）。
本文件是仓库根的唯一更新记录源，官网「更新记录」区块读 `docs/releases.js`，两者须与 `package.json#version` 保持同步。

格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [SemVer](https://semver.org/lang/zh-CN/)。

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
