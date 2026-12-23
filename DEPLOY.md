# 发版与部署手册 · 枫击 MapleStrike · 第七区

本手册按开源项目规范 R12（CI-First 发版 + 双托管部署）编写。所有一键命令在仓库内用 `<project-root>` 占位符；发给用户执行时由助手展开为真实绝对路径，避免本机路径泄漏进仓库。

## 一、固定线上地址

| 用途 | 地址 | 通道 |
| --- | --- | --- |
| 官网主站 | **https://strike.hongmaple.top/** | Cloudflare Pages 直接部署 + 自定义域名 |
| 官网镜像 | https://hongmaple0820.github.io/maple-strike/ | GitHub Pages（`docs/`） |
| 游戏主站 | **https://blacksite.hongmaple.top/** | 期望 Cloudflare Containers；当前实际由 Worker 反代承载（`/health` 返回 `"mode":"proxy"`）。反代源站是旧构建，**不含最新前端**，见 5.2 |
| 游戏反代备用 | https://blacksite-proxy.hongmaple.top/ | 同一个 Worker 的第二个域名 → 同一旧版源站 |
| 游戏隧道站点（最新构建） | **https://blacksite-game.hongmaple.top/** | 本机 `node server/standalone.mjs` + Cloudflare Tunnel（隧道 `maple-strike`），见 5.2 |
| 旧版游戏链接（兼容保留） | https://blacksite-07-fps.app.workbuddy.host/?sharecode=NVELN74NY2 | WorkBuddy 应用托管；仍在线但内容停在旧版本，正是上面反代的源站 |
| 已删除的应用域名 | ~~https://blacksite-07-fps-07637.app.workbuddy.host/~~ | 应用已删除，现返回 403；绑定文件 `wbapp_ET9KGzPXoaZ1Xp4eoZ2HZh` 不可再发布，见第八章 |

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
| `cloudflared` | 仅「本地机器托管」需要：`cloudflared --version` 能出版本号即可（Windows 默认装在 `C:\Program Files (x86)\cloudflared\cloudflared.exe`），并用 `cloudflared tunnel login` 完成一次授权。见 5.2 |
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

> `deploy-game.mjs` 只覆盖 `proxy` / `containers` / `both` 三种模式。`tunnel` 模式由本机两个常驻进程提供（游戏服务 + `cloudflared`），**不经脚本**，启动与自启见 5.2。

## 四、发版顺序与防线（R12）

1. **本地早失败**：语法自检 → `docs:health` → 契约负向测试 → 轻量包体积/白名单预检（禁止 `.env`、`*.genie`、`.data/`、`node_modules/` 进包）。
2. **CI-First**：`git push origin master` + 打 Tag → 默认 `waitCi` 用 `gh run watch --exit-status` 等 GitHub Actions 绿灯。缺 `gh` CLI 时拒绝盲发。
3. **Release 资产核验**：`verifyGithubReleaseAssets` 拉取目标 Release 的 `SHA256SUMS.txt`，逐项确认 `maple-strike-<tag>-source.zip`、`maple-strike-<tag>-site.zip` 与校验文件全部在列且可下载；缺项 / HTTP 404 立刻阻断。仅 `--skip-release-verify` 可绕过。
4. **最后才部署**：官网双端 + 游戏双模式。Cloudflare 工作流缺 Secrets 时 `::error::` + `exit 1`，绝不以「跳过部署」伪装成功。

CI 工作流：`.github/workflows/ci.yml`（语法、门禁、快路径与协议验收）、`.github/workflows/pages.yml`（GitHub Pages）、`.github/workflows/deploy-cloudflare-pages.yml`（Cloudflare Pages + 域名绑定 + HTTPS 200）。

## 五、游戏承载方式的取舍（Containers / Worker 反代 / 本地隧道）

| 模式 | 运行位置 | 优点 | 代价 |
| --- | --- | --- | --- |
| `proxy` | Node 服务仍在 WorkBuddy 托管源站，Worker 只做反代 | 免费、不改业务代码、WebSocket 透传、秒级回滚 | 源站必须保留；**源站是旧构建时前端也跟着旧** |
| `containers` | Node 服务打成镜像跑在 Cloudflare Containers | 真正托管在 Cloudflare、源站可下线 | 需 Containers 额度与 Docker；首次冷启动需数分钟 |
| `both` | Containers 绑主域，反代绑 `blacksite-proxy.hongmaple.top` | 主备并存，可随时切 CNAME 回滚 | 两套 Worker 同时维护；无 Workers Paid 时 Containers 会失败 |
| `tunnel` | Node 服务跑在**自己的机器**，`cloudflared` 出站连到 Cloudflare 边缘 | 全免费、无公网 IP / 无需端口映射、WebSocket 直通、想上哪个构建就上哪个 | 机器必须常开；`/stats` 的 PV 会丢（计数在 Worker 的 KV 里）；换构建要重启本机服务 |

Worker 源码 `game-worker/worker.mjs` 同时支持 `MODE=proxy` / `MODE=container`；`/health` 作为 readiness 探针（本地 `server/standalone.mjs` 已提供）。切换主备只需把 `blacksite.hongmaple.top` 的 CNAME 改指到备用 Worker 的 workers.dev 子域。

### 5.1 `both` 模式的自动回退（现状：主域由反代承载）

`--mode both` 的期望是 Containers 绑 `blacksite.hongmaple.top`、反代绑 `blacksite-proxy.hongmaple.top`。当 Containers 不可用时，脚本**不会失败退出**，而是自动降级：

1. 先部署反代 Worker，绑定备用域 `blacksite-proxy.hongmaple.top` 并核验 `/health`、`/agent`。
2. Containers 部署报错（典型：`A request to the Cloudflare API (/accounts/<id>/containers/me) failed` → 未开通 Workers Paid）或本机 Docker 不可用。
3. 自动重跑反代 Worker，把 `blacksite.hongmaple.top` 与 `blacksite-proxy.hongmaple.top` 一并绑定，再次逐域核验 HTTPS 200。

因此**主域仍然可用**，只是当前承载者是反代而非容器。输出里会明确写出 `[containers] 部署失败（常见原因：账号未开通 Workers Paid）；自动回退到 Worker 反代主域`。开通 Workers Paid 后无需改任何代码，直接重跑 `--mode both` 即会真正上容器；反向从容器切回反代用 `--mode proxy`。

自定义域名由 Workers `routes[].custom_domain` 托管时，脚本写 CNAME 会收到 `A DNS record managed by Workers already exists on that host`，此时按「由 Workers 自定义域自动管理」处理，不需人工干预。

### 5.2 `tunnel` 模式：本地机器托管（Cloudflare Tunnel）

当 Containers 用不了（没开通 Workers Paid / 本机 Docker 没起 / 源站已下线），而主域还在跑旧构建时，最省事的做法是**让本机自己当源站**，用 Cloudflare Tunnel 把流量打进来。这条通道已经跑通并验证过 WebSocket 对局，现用域名是 `blacksite-game.hongmaple.top`。

**原理**：`cloudflared` 从本机**主动出站**向 Cloudflare 边缘建立 4 条长连（优先 QUIC，失败自动退 HTTP/2），边缘收到该域名的 HTTPS / WSS 请求后沿这条连接回送到 `127.0.0.1:3107`。所以：

- 不需要公网 IP、不需要路由器端口映射、不需要放开入站防火墙；
- 本机端口不对外暴露（隧道是出站连接，端口扫描扫不到）；
- `/ws/duel/*`、`/ws/spectate/*` 的 `Upgrade` 由 cloudflared 自动透传，30Hz 帧同步无需额外配置。

**配置文件**：`deploy/cloudflared.yml`（随仓库提供，换隧道 ID 与域名即可复用）

```yaml
tunnel: <你的隧道ID>
ingress:
  - hostname: blacksite-game.hongmaple.top
    service: http://127.0.0.1:3107
    originRequest:
      connectTimeout: 30s
      tcpKeepAlive: 30s
  - service: http_status:404          # 兜底：其余 Host 一律 404
```

配置**故意不写 `credentials-file`**：cloudflared 默认读 `%USERPROFILE%\.cloudflared\<隧道ID>.json`，凭据含私钥绝不进仓库。凭据换了位置再补一行绝对路径。

**首次接入**（一次性）：

```powershell
cloudflared.exe tunnel login
cloudflared.exe tunnel create maple-strike                                   # 记下输出的隧道 ID
cloudflared.exe tunnel route dns maple-strike blacksite-game.hongmaple.top    # 幂等写 CNAME
```

**常驻运行**（两个进程，缺一不可）：

```powershell
# 1) 游戏服务：仓库根执行，监听 3107
node "<project-root>\server\standalone.mjs"

# 2) 隧道：另开一个窗口，配置与隧道名都要对上
& "C:\Program Files (x86)\cloudflared\cloudflared.exe" tunnel --config "<project-root>\deploy\cloudflared.yml" run maple-strike
```

看到 4 行 `Registered tunnel connection`（`location=nrt05/nrt08/...`）才算接通；只有 `Starting tunnel` 没有 `Registered` 说明出网被拦或被代理劫持。

**开机自启**（本机已按方案 B 实装：两个任务 `MapleStrike Game` + `MapleStrike Tunnel`，`/RU SYSTEM`、开机触发、执行时限无限）

```powershell
# 日常运维：查状态 / 重启 / 停用
Get-ScheduledTask -TaskName 'MapleStrike*' | Select-Object TaskName,State
Start-ScheduledTask -TaskName 'MapleStrike Tunnel'
Stop-ScheduledTask  -TaskName 'MapleStrike Tunnel'
```

```powershell
# 方案 A：装成 Windows 服务（服务名 Cloudflared，开机自启）
& "C:\Program Files (x86)\cloudflared\cloudflared.exe" --config "<project-root>\deploy\cloudflared.yml" service install

# 方案 B：任务计划（推荐；机器上已有 Cloudflared 服务时必须用这个）
schtasks /Create /TN "MapleStrike Tunnel" /SC ONSTART /RU SYSTEM /RL HIGHEST /F /TR "\"C:\Program Files (x86)\cloudflared\cloudflared.exe\" --config \"<project-root>\deploy\cloudflared.yml\" --credentials-file \"C:\Users\<用户名>\.cloudflared\<隧道ID>.json\" tunnel run maple-strike"
```

三个必须知道的坑：

- **`/RU SYSTEM` 下 `%USERPROFILE%` 是 `C:\Windows\system32\config\systemprofile`**，配置里省略 `credentials-file` 就找不到凭据了。所以任务参数里要**显式**带 `--credentials-file "<绝对路径>"`——仓库里的配置仍然不写，保持可公开。
- `service install` 注册的服务名固定是 `Cloudflared`。**机器上已有同名服务（另一条隧道）时不要用**，会互相覆盖；本机就是因为已有 token 模式的 `Cloudflared` 才改走任务计划。
- 任务默认 `ExecutionTimeLimit` 是 3 天，到点会被强杀；建任务时设成「无限」，并勾 `StartWhenAvailable`，避免开机时磁盘未就绪漏跑。游戏的 node 任务还要把「起始位置」设为 `<project-root>`。

**验收**：

```powershell
curl.exe -I https://blacksite-game.hongmaple.top/
curl.exe https://blacksite-game.hongmaple.top/health          # {"ok":true,...}
curl.exe -I https://blacksite-game.hongmaple.top/src/boot-screen.js   # 200 才说明是最新构建
```

再开一次对局，`/ws/duel/<id>` 能拿到 101 Switching Protocols、画面 30Hz 同步，即 WebSocket 也通了。

**接管主域的步骤与代价**（什么时候切、切之前必须做什么）：

1. 先在 Cloudflare 删除 `blacksite.hongmaple.top` 的 Worker 自定义域（Workers → 对应 Worker → Settings → Domains & Routes → Remove）。同一主机名不能同时被 Worker 自定义域和隧道占用。
2. 改 `deploy/cloudflared.yml` 里的 `hostname` 为 `blacksite.hongmaple.top`，重启隧道进程。
3. `curl.exe -I https://blacksite.hongmaple.top/health` 复核，再跑一次对局确认 WSS。
4. **已知代价**：`GET /stats` 的 PV 计数由 Worker + KV（`MAPLESTRIKE_STATS`）实现，主域直连隧道后这个端点就没了。方案是保留一个 Worker 域名（如 `stats.hongmaple.top`）只做统计，把 `docs/community.js` 里的统计地址改指过去；不处理则页面降级为「不显示访问量」。

## 六、验收清单

```powershell
# 官网双端
curl.exe -I https://strike.hongmaple.top/
curl.exe -I https://hongmaple0820.github.io/maple-strike/

# 游戏主站与备用
curl.exe https://blacksite.hongmaple.top/health
curl.exe https://blacksite.hongmaple.top/agent
curl.exe https://blacksite-proxy.hongmaple.top/health

# 本地隧道站点（本机托管，最新构建走这里）
curl.exe https://blacksite-game.hongmaple.top/health
curl.exe -I https://blacksite-game.hongmaple.top/src/boot-screen.js
```

要求：官网两个地址均 200；游戏 `/health` 返回 `{"ok":true,...}`，`/agent` 返回 `section07.agent.v1` 协议说明；浏览器首屏出图、大厅速配、`/g/<id>` 观战、`/ws/duel/<id>` 长连均正常；控制台零 JS 报错。

> 三个游戏域名可能跑着**不同构建**：`/health` 只能证明进程活着，证明「是不是最新前端」要看新资源能否取到（例如 `/src/boot-screen.js` 必须 200）。主域当前是旧构建，别拿它验证新功能。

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

### 6.3 全站搜索

```powershell
# 搜索脚本本体
curl.exe -I https://strike.hongmaple.top/search.js

# 三页都要有搜索骨架与脚本
curl.exe -s https://strike.hongmaple.top/ | Select-String 'id="searchOverlay"'
curl.exe -s https://strike.hongmaple.top/docs.html | Select-String 'id="searchOverlay"'
curl.exe -s https://strike.hongmaple.top/sponsor.html | Select-String 'id="searchOverlay"'

# 文档正文仍在（搜索索引靠它分节）
curl.exe -I https://strike.hongmaple.top/content/tutorials.md
```

要求：`search.js` 200；三页都能匹配到 `id="searchOverlay"`；浏览器里点放大镜（或按 `/`、`Ctrl+K`）能出结果，搜「发版」「EADDRINUSE」「M24」应分别命中部署手册、FAQ 与武器条目。

- **索引来源两处**：静态入口写在 `docs/search.js` 的 `SEED`（中英各一份，`SEED_EN` 必须等长，单测会拦），文档正文在首次打开搜索时从 `./content/*.md` 拉取并按标题分节。新增页面区块时记得同步 `SEED`。
- **`file://` 预览降级**：本地双击 HTML 时 `fetch` 会被安全策略拦，搜索只覆盖静态入口并给出提示，属预期行为。
- **结果落地**：文档结果走 `?h=<小节标题>#<文档>`，由 `docs.js` 渲染后滚动并高亮一次；改文档标题后旧链接自然失效，不影响页面本身。
- **本地一键验收**（真实浏览器驱动，44 项：三页接入、`/` 与 `Ctrl+K` 唤起、`↑↓`/`Enter` 导航、文档深链与一次性高亮、语言同步、`file://` 降级）：

  ```powershell
  npm run verify:search
  # 或直接跑脚本
  node "<project-root>\scripts\verify-search-browser.mjs"
  ```

  脚本自带零依赖静态服务（官网是纯静态站，不借游戏服务），退出码非 0 即有失败项。

### 6.4 顶部导航（分组 + 窄屏抽屉）

```powershell
# 导航脚本与骨架
curl.exe -I https://strike.hongmaple.top/nav.js
curl.exe -s https://strike.hongmaple.top/ | Select-String 'id="siteNav"'
curl.exe -s https://strike.hongmaple.top/docs.html | Select-String 'id="navToggle"'
curl.exe -s https://strike.hongmaple.top/sponsor.html | Select-String 'id="navScrim"'
```

要求：`nav.js` 200；三页都能匹配到 `id="siteNav"` / `id="navToggle"` / `id="navScrim"`。浏览器里验四件事——桌面端点分组能展开二级菜单、同一时间只有一个展开、`Esc` 收起；窗口缩到 1080px 以下时菜单收进汉堡抽屉（**不能整块消失**），抽屉里所有入口都在。

- **断点约定**：≥1081px 显示一级分组，≤1080px 折叠为抽屉。改断点时 `docs/nav.js` 的 `matchMedia("(min-width: 1081px)")` 与 `docs/site.css` 的 `@media (max-width: 1080px)` 必须同步，验收脚本按这两个值判定。
- **抽屉定位**：页头带 `backdrop-filter`，会给 `position: fixed` 的子元素造一个包含块，所以抽屉用 `top: 100%` 贴住页头下沿；遮罩 `#navScrim` 在页头之外，用 `--nav-top`（`nav.js` 实时写入页头底边的视口坐标）对齐，滚动时跟随。
- **页头高度是量出来的**：别写死 `65px` 这类固定值，页头上方还有一条可关闭的横幅条，高度会变。
- **手机竖屏**（≤470px）隐藏 GitHub 等次级按钮，但入口仍在抽屉与页脚里；这是省空间，不是丢功能。
- **本地一键验收**（真实浏览器跑 1280 / 1024 / 400 三档，44 项，含页头统计 HUD；加 `--shots` 会把截图存到 `.verify-cache/nav-shots/`）：

  ```powershell
  npm run verify:nav
  # 或直接跑脚本
  node "<project-root>\scripts\verify-nav-browser.mjs"
  ```

  会断言页头无横向溢出、抽屉贴住页头、入口一个不少、`Esc` 与遮罩都能关闭，并覆盖首页 / 文档页 / 伙伴页。

### 6.5 访问统计 HUD（页头 + 游戏内）

数字只有一个来源：自建的 `GET /stats`。官网三页的页头胶囊、游戏内两处统计行（大厅顶栏 + 战斗 HUD）都读它，页脚与社区区块不再显示统计数字。

```powershell
# 端点是否活着、字段是否齐全（pv / today / day / online）
curl.exe -s https://blacksite.hongmaple.top/stats
# 官网的 HUD 骨架与脚本
curl.exe -s https://strike.hongmaple.top/ | Select-String 'id="siteHud"'
curl.exe -s https://strike.hongmaple.top/ | Select-String 'stats-hud.js'
# 游戏内两处挂载点：大厅顶栏（落地页可见）与战斗 HUD
curl.exe -s https://blacksite.hongmaple.top/ | Select-String 'id="lobbyStatLine"'
curl.exe -s https://blacksite.hongmaple.top/ | Select-String 'id="statLine"'
```

- **游戏内两处挂载点**：`#lobbyStatLine`（大厅顶栏，落地页就能看到，不必进战斗）与 `#statLine`（战斗 HUD 的任务副标题下）。两者都标 `data-stat-line`，`src/site-stats.js` 用 `querySelectorAll` 批量渲染、**只取一次数**——各拉一遍等于把 PV 顶高一次。改样式时注意 `#hud` 默认 `opacity: 0`，只有开局才亮，所以只在大厅验会误判「没生效」。

- **数据链路**：线上 `Worker + KV` 持久化累计 / 当日 PV；容器模式下 Worker 额外向容器要一次 `online`（容器内 `server/ws.mjs` 的存活连接计数），反代模式则问 `GAME_ORIGIN`；本地与隧道模式由 `server/standalone.mjs` 的 `/stats` 提供**进程内计数**（`source: "memory"`、`degraded: true`，重启归零——这是如实标注，不是缺陷）。
- **在线人数只算 WebSocket 会话**：对决两席与观战各算一个，纯大厅浏览不算，所以在线为 0 是常态。
- **`/stats` 每被请求一次就 +1**，两个前端都必须缓存（`sessionStorage` + 60 秒 TTL）。新增页面时照抄这个缓存，否则刷新一次就把 PV 顶高一次。
- **取不到就收起**：端点 404 / CORS 被拦 / `file://` 预览时，页头胶囊整条 `hidden`、游戏两处统计行都不渲染。任何情况下都不拿 `0` 或占位数字冒充真实值。
- **响应式**：页头胶囊在 1081–1240px 只留累计 PV，≤1080px 整条搬进导航抽屉（`docs/stats-hud.js` 搬的是同一个 DOM 节点，不复制，避免两份显示走神）。游戏大厅那条在 ≤560px 去掉竖分隔线，只留间距（换行时线会悬在行首）。
- **本地一键验收**（20 项：端点契约、真实自增、CORS、引擎就绪后大厅那行可见且在视口内、样式生效、战斗 HUD 与端点同源一致、两处文案一致、双语、端点异常时两处收起且恢复后能重新显示）：

  ```powershell
  npm run verify:stats
  # 或直接跑脚本
  node "<project-root>\scripts\verify-stats-hud.mjs"
  ```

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
| WebSocket 连不上 | 代理未转发 upgrade | 确认走本仓库 Worker 而非纯静态 Pages；隧道模式下确认隧道进程在跑 |
| 隧道域名 502 / 报 1033 | 隧道进程没在跑，或本机 3107 没起 | 先 `curl http://127.0.0.1:3107/health` 确认本地服务，再重启 `cloudflared ... run maple-strike`，等出现 4 行 `Registered tunnel connection` |
| 隧道在跑，域名却 404 | `deploy/cloudflared.yml` 的 `hostname` 与访问域名不一致 | 逐字对齐 hostname 后重启隧道。末尾 `http_status:404` 兜底会忠实返回 404，这是设计而非故障 |
| 隧道日志 `lookup region1.v2.argotunnel.com: i/o timeout` | 本机 DNS（常见于 Fake-IP 代理）解析不到边缘地址 | 属告警：只要 4 条连接已 `Registered` 就可忽略；真连不上时加 `--protocol http2` 并确认代理放行 UDP 7844 |
| 关窗后外网立刻 502 | 隧道是前台进程，随终端退出 | 装成 Windows 服务或任务计划（见 5.2「开机自启」），别把验证阶段的临时进程当生产 |
| 切主域报「已被 Workers 自定义域占用」 | 同名 Worker custom domain 还在 | 先删该 Worker 的 Domains & Routes，再改 hostname 重启隧道；两者不能共存 |
| 主域切到隧道后 `/stats` 404 | PV 计数由 Worker + KV 实现，隧道不提供该端点 | 保留一个 Worker 域名专做统计并改 `docs/community.js` 的地址，或接受访问量降级 |
| 旧的 WorkBuddy 链接没更新 | 旧应用 `blacksite-07-fps` 内容停在旧版本；`-07637` 那个应用已被删除（403） | 见第八章：不要试图靠绑定文件「修」旧应用，新构建走 Containers 或隧道 |
| 页顶横幅完全不出现 | 浏览器里这条横幅被关闭过（记忆 7 天），或 `banner.js` 未加载 | 控制台执行 `localStorage.removeItem('maplestrike.banner.dismissed')` 后刷新；确认页面引了 `./banner.js` |
| 横幅文案不随语言切换 | `site.js` / `docs.js` / `sponsor.js` 没调用 `MapleBanner.setLang` | 三个 `applyLang` 里都要带 `window.MapleBanner.setLang(lang)`，门禁 `docs/site.js 伙伴区块` 会拦截缺失 |
| `/sponsor.html` 404 | 新文件未提交（本仓库 `.git/info/exclude` 含 `/*`，需 `git add -f`） | `git add -f docs/sponsor.html docs/sponsor.js docs/banner.js` 后重新部署 |
| 伙伴页外链被判违规 | 推广链接漏写 `rel="noopener sponsored"`，或删掉了 `pDisclose` 披露 | 单测 `sponsor.html 的推广链接都带 sponsored 标注` 会失败；补齐标注与披露再发 |
| `/stats` 返回 `degraded:true` | Worker 未绑定 KV 命名空间 | 确认 `game-worker/wrangler.proxy.jsonc` 与 `wrangler.containers.jsonc` 都含 `kv_namespaces` 且 id 正确，重跑 `deploy-game` |
| `/stats` 的 `pv` 不涨 | 请求走了 CDN 缓存 | 前端已加 `cache: "no-store"`；直接 `curl` 核验时加 `-H "Cache-Control: no-cache"` |
| 矮屏（如 1366×768）上大厅顶栏的段位 / 等级 / 统计整行消失 | `overflow-y:auto` 容器里靠 `align-items:center` 居中，内容比容器高时上沿被切到视口外且**滚不上去** | 已修：`.screen > .frame { margin: auto }` 接管居中（溢出时 auto 退化为 0）。别再只靠 `align-items:center`，那是这个坑的成因 |
| 游戏里统计行看不见，但控制台里文本明明有 | `#hud` 默认 `opacity:0`，只有开局才亮；落地页看到的是大厅 | 大厅那条是 `#lobbyStatLine`，战斗那条是 `#statLine`，两处都要挂 `data-stat-line`；验收 `verify:stats` 会分别断言 |
| 站内文档页空白 | `docs/content/*.md` 未同步或路径错 | `npm run docs:sync-check` 查漂移；页面会给出降级说明与 GitHub 原文入口 |
| 搜索只出站点条目、搜不到文档内容 | 首次唤起时 `content/*.md` 拉取失败（`file://` 预览会被拦，或文件没同步） | 用 `http://` 或线上地址访问；`npm run docs:sync-check` 确认 `docs/content/` 已同步 |
| 按 `/` 打不开搜索 | 焦点在输入框里，或页面没引 `search.js` | 先点空白处再按 `/`，或直接点头部放大镜；三页都必须有 `<script src="./search.js">` |
| 搜索结果落地没高亮 | 文档小节标题改过，`?h=` 里的旧标题匹配不到 | 属预期降级：仍会打开对应文档标签，重搜一次即可拿到新链接 |
| 窗口缩窄后顶部菜单整块消失 | `docs/site.css` 里还留着裸的 `.nav{display:none}`（旧写法），且没有汉堡按钮兜底 | 门禁「窄屏导航抽屉样式」会直接拦：确认存在 `.nav.is-open{display:flex}`，且三页都有 `#navToggle`；跑 `npm run verify:nav` 定位 |
| 点汉堡按钮抽屉不弹 / 一弹就关 | 两处陷阱：①`#navToggle` 被后面的 `.btn-icon{display:inline-flex}` 特异性压过（须写 `.btn-icon.nav-toggle`）；②`document` 上的「点外部关闭」把刚打开的抽屉在事件冒泡里立刻关掉（须对 `toggle` / `scrim` 早退） | 先看控制台 `aria-expanded` 是否翻转，再看 `getComputedStyle(nav).display`；`npm run verify:nav` 会给出 `toggleExpanded` / `drawer` 实测值 |
| 抽屉被页头遮住、或顶部留一条缝 | 页头 `.site-header` 带 `backdrop-filter`，会给 `position:fixed` 子元素造**包含块**，`top:var(--nav-top)` 因此相对页头而非视口 | 抽屉必须写 `top:100%`（自动贴页头下沿）；`--nav-top` 只给遮罩与 `max-height` 用，由 `nav.js` 按 `header.getBoundingClientRect().bottom` 实时写入，不要写死 65px |
| 页头统计胶囊一直不出现 | `/stats` 404、被拦截，或跨域缺 `Access-Control-Allow-Origin` | `curl <游戏域名>/stats` 看是否为 200 + JSON；三页都要引 `./stats-hud.js`；端点失败时前端按设计整条收起，控制台会留一句 `[stats-hud] /stats 不可用` |
| 页头 HUD 的「在线」恒为 0 | 没有进行中的 WebSocket 会话（对决 / 观战），或反代模式问不到源站 | 开一局对决再看；反代模式需 `GAME_ORIGIN` 可访问且其 `/stats` 返回 `online` |
| 刷新几次 PV 就涨几次 | 前端缓存被绕过（`sessionStorage` 被清、TTL 改小、或某页自己又 fetch 一遍） | 每页只允许一次 `/stats` 读取，三页共享 `maplestrike.stats.hud` 缓存；`docs/community.js` 必须复用 `MapleStats.load()` |
| 断点两侧行为不一致（桌面仍是抽屉 / 窄屏仍是下拉） | `nav.js` 的 `matchMedia("(min-width: 1081px)")` 与 `site.css` 的 `@media (max-width: 1080px)` 必须**同步改** | 两个数字是一对（1080 / 1081），改一处必改另一处；`npm run verify:nav` 在 1280 / 1024 / 400 三档视口各跑一遍 |
| 社区讨论列表不显示 | GitHub 公开 API 限流（60 次/小时/IP） | 属预期降级，页面已给入口按钮；不要在浏览器里反复刷新 |
| `docs:health` 报 `DOCS_OUT_OF_SYNC` | 改了根目录 md 但没同步 `docs/content` | `npm run docs:sync` 后一并提交 |

## 八、旧通道绑定（WorkBuddy 应用托管，已废弃）

线上游戏最早发布在 WorkBuddy 应用托管，身份靠 `appId`，不靠域名。项目根目录曾因缺少 `.<appId>.genie` 而误建新应用（`-07637`），后续该应用被删除，这条通道已不可用。

现状（2026-12-22 实测）：

- 根目录绑定文件仍在：`.wbapp_ET9KGzPXoaZ1Xp4eoZ2HZh.genie` + `.workbuddy/applications.yaml`
- 该 `appId` 对应的应用**已删除**：`blacksite-07-fps-07637.app.workbuddy.host` 返回 403，发布时会直接报 `SITES_APP_NOT_FOUND`。**不要对这个目录再调发布工具**，报错是预期的，重试也不会变好。
- 更早的应用 `blacksite-07-fps.app.workbuddy.host` 仍在线，但内容停在旧版本，也是当前 Worker 反代（`blacksite.hongmaple.top` / `blacksite-proxy`）的源站。它不会自动跟着仓库更新。

要发新构建，走「五、」里的另两条路：

| 目标 | 做法 |
| --- | --- |
| 免费、立刻可用 | `tunnel` 模式：本机跑最新代码 + Cloudflare Tunnel（见 5.2） |
| 真正托管在 Cloudflare | 开通 Workers Paid 后 `node scripts/deploy-game.mjs --mode both`，主域切到 Containers |

这两个绑定文件不在 Git 里（`.git/info/exclude` 含 `/*`），换机器需整目录拷贝（含点开头文件）并登录同一个 WorkBuddy 账号；既然通道已废弃，**新机器不必再拷**，删掉也不影响发版与部署脚本。

## 九、绝对不能做的事

- 不要把同一个域名同时绑到 GitHub Pages 与 Cloudflare Pages。
- 不要手拼 sharecode 或域名；线上地址以本手册固定表为准。
- 不要把本项目当纯静态站发布（会丢 `/agent`、`/g`、`/api`、`/ws`）。
- 不要把 `.env`、`*.genie`、`.data/replays/`、`node_modules/` 放进发版包。
- 不要把 `%USERPROFILE%\.cloudflared\*.json`（隧道私钥）或任何复制品放进仓库；`deploy/cloudflared.yml` 只写隧道 ID，不写凭据路径。
- 不要同时让 Worker 自定义域和隧道抢同一个主机名；切换前先删 Worker 的 Domains & Routes。
- 不要把「本机前台跑着隧道」当成生产部署：关窗即断，必须装服务或任务计划。
- 不要为了「能发出去」关闭门禁后不补回来；`--no-wait-ci` / `--skip-release-verify` 只作应急。

## 十、版本记录

| 日期 | 内容 |
| --- | --- |
| 2026-12-22 | 新增 `tunnel` 承载方式（5.2）：`deploy/cloudflared.yml`（不写死本机凭据路径，默认读 `%USERPROFILE%\.cloudflared\<隧道ID>.json`）、首次接入、双进程常驻、Windows 服务/任务计划自启、主域接管步骤与 `/stats` 取舍；订正地址表（主域已回退到 Worker 反代且源站为旧构建、新增隧道站点、标注已删除的应用域名）；第八章由「兼容保留」改为「已废弃」并说明 `SITES_APP_NOT_FOUND`；前置条件补 `cloudflared`，验收与故障表补隧道条目 |
| 2026-12-21 · 2.0.3 | 新增站内文档中心（`docs/docs.html` + 零依赖 Markdown 阅读器）、双语 `TUTORIALS.md` / `FAQ.md`、社区反馈区块（真实 GitHub Issues）、`GET /stats` + Cloudflare KV 访问统计；补「站内文档与访问统计」验收与故障条目、`docs:sync` 同步机制 |
| 2026-12-21 | 按 R12 落地 CI-First 发版、双托管官网、游戏 Containers + Worker 反代、Secrets 一键初始化与门禁；补齐 `both` 模式 Containers 失败/无 Docker 自动回退、裸域名 custom domain、`containers[].image`、`/health` 期望串匹配等修正；新增 `cf-auth.mjs` 凭据解析与自动续期、Cloudflare API 429 退避重试、Pages 项目仅 404 才创建、官网路线图与更新记录及版本绑定门禁 |
| 2026-12-11 | 建立旧版发版手册：WorkBuddy 应用绑定机制与换机迁移 |
