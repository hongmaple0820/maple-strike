# 发版与部署手册 · 枫击 MapleStrike · 第七区

本手册按开源项目规范 R12（CI-First 发版 + 双托管部署）编写。所有一键命令在仓库内用 `<project-root>` 占位符；发给用户执行时由助手展开为真实绝对路径，避免本机路径泄漏进仓库。

## 一、固定线上地址

| 用途 | 地址 | 通道 |
| --- | --- | --- |
| 官网主站 | **https://strike.hongmaple.top/** | Cloudflare Pages 直接部署 + 自定义域名 |
| 官网镜像 | https://hongmaple0820.github.io/maple-strike/ | GitHub Pages（`docs/`） |
| 游戏主站 | **https://blacksite.hongmaple.top/** | Cloudflare Containers（Node 服务真跑在 Cloudflare）；未开通 Workers Paid 时自动由 Worker 反代承载 |
| 游戏反代备用 | https://blacksite-proxy.hongmaple.top/ | Cloudflare Worker → WorkBuddy 托管源站 |
| 旧版游戏链接（兼容保留） | https://blacksite-07-fps.app.workbuddy.host/?sharecode=NVELN74NY2 | WorkBuddy 应用托管 |

域名根目录 `hongmaple.top` 托管在 Cloudflare；DNS 由部署脚本幂等写入 CNAME（Proxied）。SSL 模式要求 `Full (strict)`。

> 同一个域名不能同时绑 GitHub Pages 与 Cloudflare Pages。`strike.hongmaple.top` 只给 Cloudflare 主站，GitHub Pages 保留仓库默认域名。

## 二、前置条件

| 项 | 说明 |
| --- | --- |
| Node.js | ≥ 18（本机已用 22 验证）；项目零第三方运行时依赖 |
| `gh` CLI | 已登录 GitHub，具备 repo 权限；CI-First 默认等待 CI，缺 `gh` 会直接拒绝发版 |
| `git` | 已配置 origin 与提交身份；发版前工作区必须干净 |
| Cloudflare Token | 环境变量 `CLOUDFLARE_API_TOKEN`，权限：`Account → Cloudflare Pages → Edit`、`Account → Account Settings → Read`；自动管 DNS 另需 `Zone → DNS → Edit`、`Zone → Zone → Read`。**未设置时自动回落到本机 `wrangler` / `cf` CLI 登录态，并在令牌临近过期时自动续期**（见下） |
| Cloudflare Account ID | 环境变量 `CLOUDFLARE_ACCOUNT_ID`（可选，脚本会自动获取） |
| Docker | 仅 `--mode containers` / `both` 需要，守护进程必须运行；`both` 模式下缺失或未启动会自动跳过 Containers 并回退反代，不阻断部署 |
| Cloudflare Workers Paid | 仅 `containers` 模式真正需要；免费账号调用 `/containers/me` 会 401，`both` 模式自动回退到 Worker 反代承载主域 |
| PyNaCl | `setup-secrets.mjs` 用于加密 Actions Secrets；缺失时 `python -m pip install pynacl` |

Token 只从当前终端环境变量读取，不写进命令行参数、不回显、不进仓库。

### 2.1 凭据解析顺序（`scripts/cf-auth.mjs`）

部署脚本不强制你手填环境变量，按以下顺序取凭据，任一步成功即用：

1. **`CLOUDFLARE_API_TOKEN`**（CI 与生产推荐）——存在就直接用，不再碰本机登录态。
2. **本机 CLI 登录态**——读取 `wrangler` / `cf` 的 `config/default.json`（路径顺序：`XDG_CONFIG_HOME` → `%APPDATA%\xdg.config` → `~/.config`）。
3. **自动续期**——令牌距过期不足 60 秒时，先用 `refresh_token` 按 wrangler 客户端换发并回写配置；若该令牌由 `cf` CLI 签发（client_id 不同，换发会报 `invalid_grant`），改用 `cf auth whoami` 让 CLI 自行续期后重读。

> 单次 OAuth 令牌有效期约 2 小时，长链路发版容易在中途过期；续期逻辑就是为消除这类「跑到一半 `Authentication error`」。CI 环境不使用第 2、3 步，只认 Secrets 里的 `CLOUDFLARE_API_TOKEN`。

## 三、一键脚本（日常使用）

在 PowerShell 中执行（把 `<project-root>` 换成实际仓库根路径，助手发给你的命令已是绝对路径）：

```powershell
# 0. Secrets 初始化（首次或 Token 轮换后；--dry-run 零上传预演）
node "<project-root>\scripts\setup-secrets.mjs" --dry-run
node "<project-root>\scripts\setup-secrets.mjs" --domain strike.hongmaple.top

# 1. 发布前体检（门禁 + 双端 dry-run）
node "<project-root>\scripts\docs-health.mjs"
node "<project-root>\scripts\deploy-site.mjs" --target both --dry-run
node "<project-root>\scripts\deploy-game.mjs" --mode both --dry-run

# 2. 只发官网（GitHub Pages + Cloudflare Pages）
node "<project-root>\scripts\deploy-site.mjs" --target both

# 3. 只发游戏（Containers 主站 + Worker 反代备用）
node "<project-root>\scripts\deploy-game.mjs" --mode both

# 4. 完整 CI-First 发版：预检 → push + Tag → 等 CI → 校验 Release 资产 → 官网 + 游戏部署
powershell -NoProfile -ExecutionPolicy Bypass -File "<project-root>\release.ps1"
# 或者一条龙 .cmd（PowerShell 调用）：
& "<project-root>\release-both.cmd"
```

`release.ps1` 常用开关：

| 开关 | 作用 |
| --- | --- |
| `-DryRun` | 零写入预演，不 push、不打 Tag、不部署 |
| `-NoWaitCi` | 应急跳过 CI 等待（默认严格等待，缺 `gh` 直接失败） |
| `-SkipReleaseVerify` | 应急跳过 `SHA256SUMS.txt` 逐项核验 |
| `-SkipDeploy` | 只发版不触发站点/游戏部署 |
| `-Tag v2.0.1` | 指定 Tag（默认取 `package.json#version`） |

对应的 Node 底层脚本参数：`--no-wait-ci`、`--skip-release-verify`、`--skip-deploy`、`--dry-run`。

## 四、发版顺序与防线（R12）

1. **本地早失败**：语法自检 → `docs:health` → 契约负向测试 → 轻量包体积/白名单预检（禁止 `.env`、`*.genie`、`.data/`、`node_modules/` 进包）。
2. **CI-First**：`git push origin master` + 打 Tag → 默认 `waitCi` 用 `gh run watch --exit-status` 等 GitHub Actions 绿灯。缺 `gh` CLI 时拒绝盲发。
3. **Release 资产核验**：`verifyGithubReleaseAssets` 拉取目标 Release 的 `SHA256SUMS.txt`，逐项确认 `maple-strike-<tag>-source.zip`、`maple-strike-<tag>-site.zip` 与校验文件全部在列且可下载；缺项 / HTTP 404 立刻阻断。仅 `--skip-release-verify` 可绕过。
4. **最后才部署**：官网双端 + 游戏双模式。Cloudflare 工作流缺 Secrets 时 `::error::` + `exit 1`，绝不以「跳过部署」伪装成功。

CI 工作流：`.github/workflows/ci.yml`（语法、门禁、快路径与协议验收）、`.github/workflows/pages.yml`（GitHub Pages）、`.github/workflows/deploy-cloudflare-pages.yml`（Cloudflare Pages + 域名绑定 + HTTPS 200）。

## 五、游戏两种 Cloudflare 模式的取舍

| 模式 | 运行位置 | 优点 | 代价 |
| --- | --- | --- | --- |
| `proxy` | Node 服务仍在 WorkBuddy 托管源站，Worker 只做反代 | 免费、不改业务代码、WebSocket 透传、秒级回滚 | 源站必须保留 |
| `containers` | Node 服务打成镜像跑在 Cloudflare Containers | 真正托管在 Cloudflare、源站可下线 | 需 Containers 额度与 Docker；首次冷启动需数分钟 |
| `both` | Containers 绑主域，反代绑 `blacksite-proxy.hongmaple.top` | 主备并存，可随时切 CNAME 回滚 | 两套 Worker 同时维护；无 Workers Paid 时 Containers 会失败 |

Worker 源码 `game-worker/worker.mjs` 同时支持 `MODE=proxy` / `MODE=container`；`/health` 作为 readiness 探针（本地 `server/standalone.mjs` 已提供）。切换主备只需把 `blacksite.hongmaple.top` 的 CNAME 改指到备用 Worker 的 workers.dev 子域。

### 5.1 `both` 模式的自动回退（现状：主域由反代承载）

`--mode both` 的期望是 Containers 绑 `blacksite.hongmaple.top`、反代绑 `blacksite-proxy.hongmaple.top`。当 Containers 不可用时，脚本**不会失败退出**，而是自动降级：

1. 先部署反代 Worker，绑定备用域 `blacksite-proxy.hongmaple.top` 并核验 `/health`、`/agent`。
2. Containers 部署报错（典型：`A request to the Cloudflare API (/accounts/<id>/containers/me) failed` → 未开通 Workers Paid）或本机 Docker 不可用。
3. 自动重跑反代 Worker，把 `blacksite.hongmaple.top` 与 `blacksite-proxy.hongmaple.top` 一并绑定，再次逐域核验 HTTPS 200。

因此**主域仍然可用**，只是当前承载者是反代而非容器。输出里会明确写出 `[containers] 部署失败（常见原因：账号未开通 Workers Paid）；自动回退到 Worker 反代主域`。开通 Workers Paid 后无需改任何代码，直接重跑 `--mode both` 即会真正上容器；反向从容器切回反代用 `--mode proxy`。

自定义域名由 Workers `routes[].custom_domain` 托管时，脚本写 CNAME 会收到 `A DNS record managed by Workers already exists on that host`，此时按「由 Workers 自定义域自动管理」处理，不需人工干预。

## 六、验收清单

```powershell
# 官网双端
curl.exe -I https://strike.hongmaple.top/
curl.exe -I https://hongmaple0820.github.io/maple-strike/

# 游戏主站与备用
curl.exe https://blacksite.hongmaple.top/health
curl.exe https://blacksite.hongmaple.top/agent
curl.exe https://blacksite-proxy.hongmaple.top/health
```

要求：官网两个地址均 200；游戏 `/health` 返回 `{"ok":true,...}`，`/agent` 返回 `section07.agent.v1` 协议说明；浏览器首屏出图、大厅速配、`/g/<id>` 观战、`/ws/duel/<id>` 长连均正常；控制台零 JS 报错。

### 6.1 站内文档与访问统计

```powershell
# 站内文档与阅读器资源
curl.exe -I https://strike.hongmaple.top/docs
curl.exe -I https://strike.hongmaple.top/docs.js
curl.exe -I https://strike.hongmaple.top/community.js
curl.exe -I https://strike.hongmaple.top/content/tutorials.md

# 访问统计（每次调用 PV +1，返回真实计数）
curl.exe https://blacksite.hongmaple.top/stats
```

要求：`/docs` 与 `content/*.md` 均 200；`/stats` 返回 `{"ok":true,"pv":N,"today":N,"day":"YYYY-MM-DD"}` 且连续两次调用 `pv` 递增。若返回 `{"ok":false,"degraded":true}`，说明 Worker 未绑定 KV（见故障表）。

- **内容源唯一**：仓库根 `TUTORIALS.md` / `FAQ.md` / `ROADMAP.md` / `CHANGELOG.md` 是唯一源，`docs/content/*.md` 是生成物。改内容只改源文件，然后执行下面任一方式同步，**不要手改 `docs/content/`**：

  ```powershell
  npm run docs:sync          # 同步
  npm run docs:sync-check    # 只校验是否漂移（退出码非 0 即漂移）
  ```

  `deploy-site.mjs` 与 `release.mjs` 在部署、打包前会自动同步（dry-run 只校验不写文件），`docs:health` 门禁也会逐字节比对，漂移会直接失败。

- **站点域名差异**：Cloudflare Pages 默认把 `/docs.html` 308 重定向到 `/docs`（两者都可用）；GitHub Pages 镜像直接返回 `/docs.html`。站内链接统一写 `./docs.html`，两种托管都能走通。

### 6.2 生态伙伴页与页顶横幅

```powershell
# 伙伴页与它的脚本/样式
curl.exe -I https://strike.hongmaple.top/sponsor.html
curl.exe -I https://strike.hongmaple.top/sponsor.js
curl.exe -I https://strike.hongmaple.top/banner.js
curl.exe -I https://strike.hongmaple.top/site.css

# 三页都应有页顶横幅骨架与推广披露
curl.exe -s https://strike.hongmaple.top/ | Select-String 'id="topbar"'
curl.exe -s https://strike.hongmaple.top/docs.html | Select-String 'id="topbar"'
curl.exe -s https://strike.hongmaple.top/sponsor.html | Select-String 'pDisclose'
```

要求：三条路径均 200；首页与 `/docs.html` 都能匹配到 `id="topbar"`；伙伴页能匹配到 `pDisclose`（推广披露）。`docs:health` 已把「披露声明、`rel="noopener sponsored"`、接入步骤、边界说明」写进门禁，改文案时删掉任一项会直接失败。

- **横幅行为**：关闭后写入 `localStorage["maplestrike.banner.dismissed"]`，7 天内不再渲染；`prefers-reduced-motion` 生效时不自动轮播，只保留圆点手动切换。

- **改文案只改一处**：页面骨架只放 `#topbar` 等空壳，文案与链接集中在 `docs/banner.js`，改文案不需要动三个 HTML。

## 七、故障排查

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| `缺少环境变量 CLOUDFLARE_API_TOKEN` | 当前终端未注入 Token 且本机无 CLI 登录态 | 执行 `wrangler login` / `cf auth login`，或在新终端设置环境变量后重试；不要写进仓库 |
| `Authentication error`（部署中途） | OAuth 令牌过期（约 2 小时） | 由 `scripts/cf-auth.mjs` 自动续期；仍失败则 `cf auth whoami` 或重新登录 |
| `Rate limited. Please wait...` | Cloudflare API 限流 | 脚本已按 `Retry-After` 指数退避重试 4 次；持续触发请降低调用频率后重跑 |
| 明明项目已存在却报「创建项目失败」 | 旧版把 GET 的 429 当成「不存在」而盲目创建 | 已修：仅 404 才创建，其余状态如实报错 |
| Cloudflare Error 1014 | CNAME 指向了他人账号的 pages.dev | 用脚本重跑幂等 DNS 写入，指向真实 `subdomain` |
| Actions 显示「跳过部署」 | Secrets 缺失被降级 | 工作流已改为失败退出；重跑 `setup-secrets.mjs` |
| `waitCi` 报缺 `gh` | 未安装 GitHub CLI | 安装并登录；应急可 `--no-wait-ci` |
| Release 资产校验失败 | 上传不完整或校验文件过期 | 重跑 `release.ps1`（会自动 `--clobber` 重传） |
| 游戏 `/health` 502 | 容器尚未就绪 | 等 3–5 分钟后重试；查看 Containers Dashboard 日志 |
| `containers/me` 401、`requires the Workers Paid plan` | 账号为免费版 | 保持在 `--mode proxy`；`--mode both` 会自动回退，无需改代码 |
| `Wildcard operators (*) are not allowed in Custom Domains` | routes 写了 `域名/*` | 自定义域必须是裸域名，脚本已按裸域名注入 |
| `Unexpected fields found in containers field: "images"` | wrangler 配置字段写错 | 用 `containers[].image`（指向 `../Dockerfile`），不要用 `images` |
| Docker 构建报 `"/vendor": not found` | 构建上下文不是仓库根 | Dockerfile 必须放仓库根；wrangler 以 Dockerfile 目录为构建上下文 |
| WebSocket 连不上 | 代理未转发 upgrade | 确认走本仓库 Worker 而非纯静态 Pages |
| 旧的 WorkBuddy 链接没更新 | 绑定文件丢失 | 见下方「旧通道绑定」章节，不要盲发 |
| 页顶横幅完全不出现 | 浏览器里这条横幅被关闭过（记忆 7 天），或 `banner.js` 未加载 | 控制台执行 `localStorage.removeItem('maplestrike.banner.dismissed')` 后刷新；确认页面引了 `./banner.js` |
| 横幅文案不随语言切换 | `site.js` / `docs.js` / `sponsor.js` 没调用 `MapleBanner.setLang` | 三个 `applyLang` 里都要带 `window.MapleBanner.setLang(lang)`，门禁 `docs/site.js 伙伴区块` 会拦截缺失 |
| `/sponsor.html` 404 | 新文件未提交（本仓库 `.git/info/exclude` 含 `/*`，需 `git add -f`） | `git add -f docs/sponsor.html docs/sponsor.js docs/banner.js` 后重新部署 |
| 伙伴页外链被判违规 | 推广链接漏写 `rel="noopener sponsored"`，或删掉了 `pDisclose` 披露 | 单测 `sponsor.html 的推广链接都带 sponsored 标注` 会失败；补齐标注与披露再发 |
| `/stats` 返回 `degraded:true` | Worker 未绑定 KV 命名空间 | 确认 `game-worker/wrangler.proxy.jsonc` 与 `wrangler.containers.jsonc` 都含 `kv_namespaces` 且 id 正确，重跑 `deploy-game` |
| `/stats` 的 `pv` 不涨 | 请求走了 CDN 缓存 | 前端已加 `cache: "no-store"`；直接 `curl` 核验时加 `-H "Cache-Control: no-cache"` |
| 站内文档页空白 | `docs/content/*.md` 未同步或路径错 | `npm run docs:sync-check` 查漂移；页面会给出降级说明与 GitHub 原文入口 |
| 社区讨论列表不显示 | GitHub 公开 API 限流（60 次/小时/IP） | 属预期降级，页面已给入口按钮；不要在浏览器里反复刷新 |
| `docs:health` 报 `DOCS_OUT_OF_SYNC` | 改了根目录 md 但没同步 `docs/content` | `npm run docs:sync` 后一并提交 |

## 八、旧通道绑定（WorkBuddy 应用托管，兼容保留）

线上游戏最初发布在 WorkBuddy 应用托管，身份靠 `appId`，不靠域名。项目根目录曾因缺少 `.<appId>.genie` 而误建新应用（`-07637`）。现状：

- 当前根目录绑定：`wbapp_ET9KGzPXoaZ1Xp4eoZ2HZh` → `blacksite-07-fps-07637.app.workbuddy.host`
- 旧链接 `blacksite-07-fps.app.workbuddy.host/?sharecode=NVELN74NY2` 内容停在旧版本
- 恢复旧链接需要在「设置 → 数据管理 → 应用」找到旧 `appId`，删除新 `.genie` 后改写 `.genie` 与 `.workbuddy/applications.yaml`，再发一次版确认 `shareLink` 未变

这两个绑定文件不在 Git 里，换机器必须整目录拷贝（含点开头文件），且登录同一个 WorkBuddy 账号。

## 九、绝对不能做的事

- 不要把同一个域名同时绑到 GitHub Pages 与 Cloudflare Pages。
- 不要手拼 sharecode 或域名；线上地址以本手册固定表为准。
- 不要把本项目当纯静态站发布（会丢 `/agent`、`/g`、`/api`、`/ws`）。
- 不要把 `.env`、`*.genie`、`.data/replays/`、`node_modules/` 放进发版包。
- 不要为了「能发出去」关闭门禁后不补回来；`--no-wait-ci` / `--skip-release-verify` 只作应急。

## 十、版本记录

| 日期 | 内容 |
| --- | --- |
| 2026-12-21 · 2.0.3 | 新增站内文档中心（`docs/docs.html` + 零依赖 Markdown 阅读器）、双语 `TUTORIALS.md` / `FAQ.md`、社区反馈区块（真实 GitHub Issues）、`GET /stats` + Cloudflare KV 访问统计；补「站内文档与访问统计」验收与故障条目、`docs:sync` 同步机制 |
| 2026-12-21 | 按 R12 落地 CI-First 发版、双托管官网、游戏 Containers + Worker 反代、Secrets 一键初始化与门禁；补齐 `both` 模式 Containers 失败/无 Docker 自动回退、裸域名 custom domain、`containers[].image`、`/health` 期望串匹配等修正；新增 `cf-auth.mjs` 凭据解析与自动续期、Cloudflare API 429 退避重试、Pages 项目仅 404 才创建、官网路线图与更新记录及版本绑定门禁 |
| 2026-12-11 | 建立旧版发版手册：WorkBuddy 应用绑定机制与换机迁移 |
