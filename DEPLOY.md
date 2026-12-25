# 发版与部署手册 · 枫击 MapleStrike · 第七区

本手册按开源项目规范 R12（CI-First 发版 + 双托管部署）编写。所有一键命令在仓库内用 `<project-root>` 占位符；发给用户执行时由助手展开为真实绝对路径，避免本机路径泄漏进仓库。

## 一、固定线上地址

| 用途 | 地址 | 通道 |
| --- | --- | --- |
| 官网主站 | **https://strike.hongmaple.top/** | Cloudflare Pages 直接部署 + 自定义域名 |
| 官网镜像 | https://hongmaple0820.github.io/maple-strike/ | GitHub Pages（`docs/`） |
| 游戏主站 | **https://blacksite.hongmaple.top/** | Worker `maple-strike-game` 自定义域（`MODE=proxy`，`/health` 带 `"mode":"proxy"`），Cloudflare 边缘直出、不依赖本机；**最新前端由 Workers Static Assets 直出**（`index.html` / `src/**` / `vendor/**` / `docs/assets/**`，随 `deploy-game.mjs` 同步到 `game-worker/.public`），`/api`、`/agent`、`/g`、`/ws` 仍反代 WorkBuddy 托管源站（旧后端，无 `/stats` 细节）。2026-12-24 曾临时切到本机隧道，同日恢复 |
| 游戏反代备用 | https://blacksite-proxy.hongmaple.top/ | 同一个 Worker `maple-strike-game` 的第二个自定义域，与主域等价，作备用/对比通道 |
| 游戏隧道子域（最新构建预览） | https://blacksite-game.hongmaple.top/ | 本机 `node server/standalone.mjs` + Cloudflare Tunnel（隧道 `maple-strike`），直接跑仓库最新构建（`/health` 无 `"mode":"proxy"`）。本机 FlClash TUN 下隧道会周期性抖动、外网偶发 502，**只作预览/验证，不作主域**，见 5.2 |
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
| `proxy` | Node 服务仍在 WorkBuddy 托管源站，Worker 反代动态请求；**最新前端由 Worker 的 Static Assets（`env.ASSETS`）从边缘直出** | 免费、不改业务代码、WebSocket 透传、秒级回滚、前端不必跟着旧源站 | 源站必须保留；后端仍是旧源站（`/stats` 的 `online` 为 `null`，PV/UV 走共享计数 Worker）；静态资源随 `deploy-game.mjs` 同步 `game-worker/.public` 后随 Worker 一起上传 |
| `containers` | Node 服务打成镜像跑在 Cloudflare Containers | 真正托管在 Cloudflare、源站可下线 | 需 Containers 额度与 Docker；首次冷启动需数分钟 |
| `both` | Containers 绑主域，反代绑 `blacksite-proxy.hongmaple.top` | 主备并存，可随时切 CNAME 回滚 | 两套 Worker 同时维护；无 Workers Paid 时 Containers 会失败 |
| `tunnel` | Node 服务跑在**自己的机器**，`cloudflared` 出站连到 Cloudflare 边缘 | 全免费、无公网 IP / 无需端口映射、WebSocket 直通、想上哪个构建就上哪个 | 机器必须常开；换构建要重启本机服务 |

Worker 源码 `game-worker/worker.mjs` 同时支持 `MODE=proxy` / `MODE=container`；`/health` 作为 readiness 探针（本地 `server/standalone.mjs` 已提供）。切换主备只需把 `blacksite.hongmaple.top` 的 CNAME 改指到备用 Worker 的 workers.dev 子域。

### 5.1 `both` 模式的自动回退（现状：主域由反代承载）

`--mode both` 的期望是 Containers 绑 `blacksite.hongmaple.top`、反代绑 `blacksite-proxy.hongmaple.top`。当 Containers 不可用时，脚本**不会失败退出**，而是自动降级：

1. 先部署反代 Worker，绑定备用域 `blacksite-proxy.hongmaple.top` 并核验 `/health`、`/agent`。
2. Containers 部署报错（典型：`A request to the Cloudflare API (/accounts/<id>/containers/me) failed` → 未开通 Workers Paid）或本机 Docker 不可用。
3. 自动重跑反代 Worker，把 `blacksite.hongmaple.top` 与 `blacksite-proxy.hongmaple.top` 一并绑定，再次逐域核验 HTTPS 200。

因此**主域仍然可用**，只是当前承载者是反代而非容器。输出里会明确写出 `[containers] 部署失败（常见原因：账号未开通 Workers Paid）；自动回退到 Worker 反代主域`。开通 Workers Paid 后无需改任何代码，直接重跑 `--mode both` 即会真正上容器；反向从容器切回反代用 `--mode proxy`。

自定义域名由 Workers `routes[].custom_domain` 托管时，脚本写 CNAME 会收到 `A DNS record managed by Workers already exists on that host`，此时按「由 Workers 自定义域自动管理」处理，不需人工干预。

### 5.2 `tunnel` 模式：本地机器托管（Cloudflare Tunnel）

当 Containers 用不了（没开通 Workers Paid / 本机 Docker 没起 / 源站已下线）时，可以用 Cloudflare Tunnel 让本机自己当源站。**当前定位：隧道只承载 `blacksite-game.hongmaple.top`（最新构建预览/验证），主域 `blacksite.hongmaple.top` 已恢复为 Worker 自定义域（边缘直出、不依赖本机）**。2026-12-24 曾把主域临时切到隧道，但本机代理 TUN 下隧道会周期性丢连接、外网间歇 502（用户实测两域名都进不去），当日按用户要求把主域恢复回 Worker 反代；`MapleStrike Game` 与 `MapleStrike Tunnel` 两个任务仍常驻，继续服务 `blacksite-game` 预览域。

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
curl.exe https://blacksite-game.hongmaple.top/health            # {"ok":true,"app":"maple-strike",...}，无 "mode":"proxy" 才是隧道
curl.exe -I https://blacksite-game.hongmaple.top/src/boot-screen.js   # 200 才说明是最新构建
curl.exe https://blacksite.hongmaple.top/health                 # 主域已恢复 Worker 反代：带 "mode":"proxy"
```

`/health` 返回带 `"app":"maple-strike"` 且**没有** `"mode":"proxy"`，说明流量走的是隧道 + 本机 `server/standalone.mjs`（最新前后端）；带 `"mode":"proxy"` 则是 Worker 反代（最新前端由 Static Assets 直出，动态请求回旧源站）。

再开一次对局，`/ws/duel/<id>` 能拿到 101 Switching Protocols、画面 30Hz 同步，即 WebSocket 也通了；没房间时 `wss://…/ws/duel/ping-test` 返回 `403 Forbidden`（与 `http://127.0.0.1:3107/ws/duel/ping-test` 一致）也说明 upgrade 已透传到网关。

**主域切隧道与恢复（2026-12-24 实测，步骤留作参考）**：

- 切到隧道：① 删 `blacksite.hongmaple.top` 的 Worker 自定义域（`DELETE /accounts/{account_id}/workers/domains/{domain_id}`）；② `deploy/cloudflared.yml` 加 `- hostname: blacksite.hongmaple.top` → `http://127.0.0.1:3107`；③ `cloudflared.exe tunnel route dns maple-strike blacksite.hongmaple.top` 写 CNAME（直连失败时用 `HTTPS_PROXY=http://127.0.0.1:7897`）；④ 重启隧道。
- 恢复回 Worker 反代（当日最终状态）：
  1. 删掉指向隧道的 CNAME：`cf dns records delete <record-id> --zone hongmaple.top --force`。wrangler 的 OAuth 令牌只有 `workers:*` / `zone:read`，`/zones/{zid}/dns_records` 读写都 403；`cf` CLI 的登录态带 `dns_records:edit`（`cf dns records list --zone hongmaple.top` 可查记录 ID），而 `cf-auth.mjs` 只挑第一份未过期配置（通常先命中 wrangler），所以 DNS 改动走 `cf` 命令。
  2. 重新挂载 Worker 自定义域：`PUT /accounts/{account_id}/workers/domains`，体 `{hostname, service:"maple-strike-game", environment:"production", zone_id}`。**是 `PUT` 不是 `POST`**（`POST` 报 10405/405）；若旧 CNAME 还在会 409 `100117`，必须先删记录。成功后 Cloudflare 自动建 `AAAA 100::` 托管记录。
  3. `deploy/cloudflared.yml` 去掉主域 ingress，重启 `MapleStrike Tunnel`。注意 `Stop-ScheduledTask` 不会杀子进程：要 `Get-CimInstance Win32_Process -Filter "Name='cloudflared.exe'"` 找到命令行含 `deploy\cloudflared.yml` 的进程 `Stop-Process -Force`，再 `Start-ScheduledTask`。
  4. 复核：主域 `/health` 回到 `"mode":"proxy"`、`/src/boot-screen.js` 200 且来自 Worker Static Assets（无 `Set-Cookie: __wb_rsc`）；`blacksite-game` 仍是「最新前后端」（`/src/boot-screen.js` 200、`/stats` 的 `online` 为数字）。
- **为什么不把主域留在隧道**：本机 FlClash TUN 下隧道会周期性 `Lost connection with the edge`，重连窗口里外网请求直接 502——无头浏览器实测主域首屏只拿到 502 错误页（无任何 JS 执行），而 Worker 反代域名同一时间连续 200 并能进大厅。所以本地隧道只作预览/验证域，主域必须留在边缘直出的 Worker 自定义域。
- **已知代价**：`GET /stats` 在隧道模式下由 `server/standalone.mjs` 直接提供（纯读，只报在线 WS 会话数）；PV/UV/今日 早就迁到共享计数 Worker（`stats.hongmaple.top`），不依赖主域的 Worker 路由。Worker 反代模式下 `/stats` 返回 `"online": null`（旧实现，只读兼容）。
- **本机代理 TUN 的坑（2026-12-24 实际踩到）**：本机开着 FlClash（TUN 接管默认路由 + Fake-IP DNS）时，`cloudflared` 到 Cloudflare 边缘 `198.41.192.0/24`、`198.41.200.0/24:7844` 的连接会被 TUN 规则劫持，日志表现为 `TLS handshake with edge error: EOF`、外网 502/1033。缓解办法是让这两段绕过 TUN 直连，并固定 `--protocol http2`：
   ```powershell
   New-NetRoute -DestinationPrefix '198.41.192.0/24' -InterfaceIndex 11 -NextHop 192.168.1.1 -RouteMetric 1 -PolicyStore PersistentStore
   New-NetRoute -DestinationPrefix '198.41.200.0/24' -InterfaceIndex 11 -NextHop 192.168.1.1 -RouteMetric 1 -PolicyStore PersistentStore
   ```
   （`InterfaceIndex`/`NextHop` 换成当前物理网卡的索引与网关；持久化后重启仍生效。）若不想加系统路由，可在 FlClash 的覆写脚本里把这些网段加入 `tun.route-exclude-address` 并加 `PROCESS-NAME,cloudflared.exe,DIRECT` 规则后在 GUI 里重新应用。直连后仍会偶发 `Lost connection with the edge`（本机出口到 lax 的边缘长连不稳定），这正是主域不能押在隧道上的原因。

## 六、验收清单

```powershell
# 官网双端
curl.exe -I https://strike.hongmaple.top/
curl.exe -I https://hongmaple0820.github.io/maple-strike/

# 游戏主站与备用（主域/备用走 Worker 反代；子域走隧道最新构建）
curl.exe https://blacksite.hongmaple.top/health            # 期望带 "mode":"proxy"
curl.exe https://blacksite.hongmaple.top/agent
curl.exe https://blacksite.hongmaple.top/stats
curl.exe -I https://blacksite.hongmaple.top/src/boot-screen.js   # 200（Worker Static Assets 直出最新前端）
curl.exe https://blacksite-proxy.hongmaple.top/health
curl.exe https://blacksite-game.hongmaple.top/health       # 期望不带 "mode":"proxy"
curl.exe -I https://blacksite-game.hongmaple.top/src/boot-screen.js   # 200（最新构建）
```

要求：官网两个地址均 200；游戏 `/health` 返回 `{"ok":true,...}`（主域与备用带 `"mode":"proxy"`，隧道子域**不带**），`/agent` 返回 `section07.agent.v1` 协议说明；浏览器首屏出图、大厅速配、`/g/<id>` 观战、`/ws/duel/<id>` 长连均正常；控制台零 JS 报错。

> 游戏域名跑着**同一份最新前端**：主域与 `blacksite-proxy` 的静态资源由 Worker Static Assets 从边缘直出（`/src/boot-screen.js` 必须 200，且带 `Cache-Control: no-cache`、`X-Content-Type-Options: nosniff`，不带源站的 `Set-Cookie: __wb_rsc`），`/api`、`/agent`、`/g`、`/ws` 反代旧源站；`blacksite-game.hongmaple.top`（隧道）与本地 3107 是「最新前端 + 最新后端」。`/index.html` 会被 Static Assets 规范到 `/` 取，避免 307 回源把旧首页带出来。

### 6.1 站内文档与访问统计

```powershell
# 站内文档与阅读器资源
curl.exe -I https://strike.hongmaple.top/docs
curl.exe -I https://strike.hongmaple.top/docs.js
curl.exe -I https://strike.hongmaple.top/community.js
curl.exe -I https://strike.hongmaple.top/content/tutorials.md

# 访问统计：Vercount 纯读（累计 PV / UV）+ 共享计数 Worker 纯读快照（今日 / 在线）+ 游戏在线只读端点（详见 6.5）
curl.exe --compressed "https://events.vercount.one/api/v2/log?url=https%3A%2F%2Fstrike.hongmaple.top%2F"
curl.exe --compressed "https://stats.hongmaple.top/api/stats?site=maple-strike"
curl.exe https://blacksite.hongmaple.top/stats              # 主域（反代旧源站，无 /stats 细节）：online 为 null，属预期
curl.exe https://blacksite-game.hongmaple.top/stats         # 新构建（隧道）：{ ok, source, online }
```

要求：`/docs` 与 `content/*.md` 均 200；Vercount `GET` 返回 200 且 `status:"success"`、`data` 含 `site_pv / site_uv / page_pv`；共享 Worker 的 `/api/stats?site=maple-strike` 返回 200 且 `site` 正确（`pv / uv / todayPv / todayUv / online / onlineCapped / heartbeat`）；游戏 `/stats` 只读，返回 `{ ok, online }`（WS 会话数），连续两次调用 `online` 不变且不再带 `pv` / `today`。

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

统计为**双数据源**（两边计数都保留，页面按口径分工显示）：**累计 PV / UV** 取 Vercount（`https://events.vercount.one/api/v2/log`，`GET ?url=` 纯读、`POST { url, isNewUv }` 才计数，UV 按 `vercount_uv_<host>` cookie 去重）；**今日访客 / 在线**取自建的**多站点共享计数 Worker** `https://stats.hongmaple.top`（一个 Worker + 一个 KV 给多个项目分账，**不是**给静态站加后端，静态站仍是纯静态）；Star 实时读 GitHub 公开 API。不要另建 Worker，除已放行的 Vercount 官方端点与既有 51.LA 外，不要再接其他第三方计数（GA / busuanli / 百度 / cnzz 等）。两站分开记账：官网 `site=maple-strike`，游戏 `site=maple-strike-game`。注意 Vercount 按**完整 hostname** 分账（`strike` / `blacksite` / `blacksite-proxy` / `blacksite-game` 各自独立），切换入口域名后读数不同属预期。

```powershell
# 站点白名单（sites 必须含 maple-strike 与 maple-strike-game）
curl.exe --compressed https://stats.hongmaple.top/api/health
# 纯读快照（200 且 site 正确，字段含 pv / uv / todayPv / todayUv / online / onlineCapped / heartbeat）
curl.exe --compressed "https://stats.hongmaple.top/api/stats?site=maple-strike"
# 未知站点：400 unknown_site，且不写任何 KV 键
curl.exe --compressed "https://stats.hongmaple.top/api/stats?site=nope"
# 合法来源回显 ACAO / 非法来源没有 ACAO / 预检 204
curl.exe -s -D - -o NUL -H "Origin: https://strike.hongmaple.top" "https://stats.hongmaple.top/api/stats?site=maple-strike"
curl.exe -s -D - -o NUL -H "Origin: https://evil.example" "https://stats.hongmaple.top/api/stats?site=maple-strike"
curl.exe -s -D - -o NUL -X OPTIONS -H "Origin: http://localhost:8902" "https://stats.hongmaple.top/api/hit?site=maple-strike"
# Vercount 纯读（GET 不计数）：200 且 data 里有 site_pv / site_uv / page_pv
curl.exe --compressed "https://events.vercount.one/api/v2/log?url=https%3A%2F%2Fstrike.hongmaple.top%2F"
# Vercount 预检（POST 计数带 Content-Type: application/json，必须放行）
curl.exe -s -D - -o NUL -X OPTIONS -H "Origin: https://strike.hongmaple.top" -H "Access-Control-Request-Method: POST" -H "Access-Control-Request-Headers: content-type" "https://events.vercount.one/api/v2/log"
# 官网的 HUD 骨架与脚本
curl.exe -s https://strike.hongmaple.top/ | Select-String 'id="siteHud"'
curl.exe -s https://strike.hongmaple.top/ | Select-String 'stats-hud.js'
# 游戏内两处挂载点：大厅顶栏（落地页可见）与战斗 HUD（主域由 Worker Static Assets 直出最新前端，两处都能查到）
curl.exe -s https://blacksite-game.hongmaple.top/ | Select-String 'id="lobbyStatLine"'
curl.exe -s https://blacksite-game.hongmaple.top/ | Select-String 'id="statLine"'
```

- **端点契约**：共享 Worker —— `GET /api/stats?site=<id>` **纯读不计数**；`POST /api/hit?site=<id>`（body `{ vid }`）才计一次访问；`POST /api/ping?site=<id>` 只续在线键（短 TTL `on:<site>:<vid>` + 按分钟缓存的 `list`，禁止每次请求裸 `list`）。Vercount —— `GET https://events.vercount.one/api/v2/log?url=<当前页>` **纯读不计数**；`POST`（body `{ url, isNewUv }`）才让 `site_pv` / `page_pv` 自增，`isNewUv` 由 `vercount_uv_<host>` cookie 判定（与官方脚本同口径），回包 `{ status:"success", data:{ site_pv, site_uv, page_pv } }`（限流 80 次/60 秒/IP）。前端常量：`docs/stats-hud.js` 的 `TELEMETRY_API` / `TELEMETRY_SITE = "maple-strike"` / `VERCOUNT_API`，`src/site-stats.js` 的 `TELEMETRY_SITE = 'maple-strike-game'` / `VERCOUNT_API`；请求超时 12s，Worker 回包必须校验 `r.ok`、`j.ok === true`、`j.site === TELEMETRY_SITE`，Vercount 回包只认 `status === "success"` 且 `site_pv` / `site_uv` 均为数字，不符按失败显示「—」。KV 键全部带 `<site>` 段（`pv:total:<site>`、`pv:d:<site>:<day>`、`on:<site>:<vid>` …），未知 site 直接 400 且不写任何键。
- **在线人数两个口径**：官网 HUD 的「在线」取共享 Worker 的 `online`（近 5 分钟有 hit / ping 的访客数，`onlineCapped` 时显示 `1000+`）；游戏 HUD 的「在线」保留 **WebSocket 会话口径**——同源 `GET /stats` 只读端点，`server/standalone.mjs` 用 `liveSocketCount()`，`game-worker/worker.mjs` 容器模式问容器、反代模式问 `GAME_ORIGIN`。对决两席与观战各算一个，纯大厅浏览不算，所以在线为 0 是常态。
- **读写分离**：`game-worker/worker.mjs` 的 `handleStats` 与 `server/standalone.mjs` 的 `/stats` 都是**纯读**，绝不再每次 GET 自增 PV；旧 `MAPLESTRIKE_STATS` KV（`pv:total`、`pv:<day>`）不再写入，仅保留历史值用于迁移（游戏旧值已搬到共享 KV 的 `pv:total:maple-strike-game` / `pv:d:maple-strike-game:<day>`，改造后数字连续不归零）。
- **防污染四道闸（两个源同样生效）**：本地预览只读不写（`localhost` / `127.0.0.1` / `file://` 只 GET）；`document.prerendering` 不计数；`navigator.webdriver` 不计数；同标签页会话 `sessionStorage` 只 `hit` 一次（Worker `maple-strike:*:hit`、Vercount `*:vchit`），其余走各自 60 秒缓存；`POST` 失败退化为一次纯 `GET`；都失败显示 `—`，绝不写死数字、也不用 `localStorage` 自增伪造 PV/UV。无头验收看不到 `POST /api/hit`、`POST /api/ping` 与 Vercount 的 `POST` 属预期。
- **HUD 形态**：页头两行五格——第一行 `累计 PV · UV · 在线`，第二行 `今日（取 todayUv）· Star`；**累计 PV / UV 显示 Vercount 的 `site_pv` / `site_uv`，今日 / 在线显示自建 Worker 的 `todayUv` / `online`，Star 实时读 GitHub 公开 API**；`tabular-nums` 等宽数字；`data-state="loading" → ready | offline`（加载中整块隐藏，而不是露出占位数字）；在线 0 人时 `data-online="idle"`、指示灯置灰停动画；页脚脚注「累计 PV / UV 来自 Vercount · 今日 / 在线来自自建计数 Worker · 不采集个人信息」。单源失败只把该源负责的格子显示「—」且仍 `ready`，两源都失败才 `offline`。Star 数由浏览器实时拉 GitHub 公开 API（`stargazers_count`，10 分钟 `sessionStorage` 缓存，失败显示「—」且不缓存失败）。
- **运行时覆盖把手**：`window.MAPLESTRIKE_STATS_API`（共享 Worker 基址）、`window.MAPLESTRIKE_STATS_URL`（游戏在线端点）、`window.MAPLESTRIKE_VERCOUNT_API`（Vercount 端点）、`window.MAPLESTRIKE_REPO_API`（GitHub 接口）只供验收脚本把端点指向本机桩；线上不定义，走真实端点。`MapleStats` 与 `MapleGameStats` 同步暴露 `vercountApi()` 供验收断言。
- **响应式**：页头统计条在 1081–1240px 只留第一行 `PV · UV · 在线`（次行 `今日 · Star` 隐藏），≤1080px 整节点搬进导航抽屉（`docs/stats-hud.js` 搬的是同一个 DOM 节点，不复制，避免两份显示走神）。游戏大厅那条在 ≤560px 去掉竖分隔线，只留间距（换行时线会悬在行首）。
- **给新项目接入**：在共享 Worker 的 `SITES` 里加一条 `site` 与 `origins` → `npx --yes wrangler@4.160.0 deploy -c "<共享项目路径>/stats-worker/wrangler.toml"` → 前端照抄 `docs/stats-hud.js`（改 `TELEMETRY_SITE`；Vercount 无需登记，按页面 hostname 自动分账），先读 §6.5 的 `curl` 清单确认 `health` / `stats` / `nope` / CORS 与 Vercount GET 各项都过。Worker 是独立部署的小服务，不随静态站发版。**一个站有几个入口域名就要登记几个 `origins`**：本游戏有 `blacksite.hongmaple.top`（主域）、`blacksite-proxy.hongmaple.top`（备用）、`blacksite-game.hongmaple.top`（隧道预览）三个，少一个那个入口的 HUD 今日 / 在线就只剩「—」且控制台报 CORS。
- **本地一键验收**（26 项：`/stats` 只读且不再返回 pv/today、引擎就绪后大厅那行可见且在视口内、五格数字（PV / UV 来自 Vercount 桩的 `5,432 / 432`、今日来自 Worker 桩的 `9`、在线保留本机 `/stats` 的 WS 口径 `0`、★ 88）、`?site=maple-strike-game`、本地无头下 Worker 的 `POST /api/hit` / `/api/ping` 与 Vercount 的 `POST` 均为 0 次、Vercount `GET` 带当前页 `url`、样式生效、战斗 HUD 与大厅文案一致、双语、单源降级（只挂 Vercount / 只挂 Worker）/ 全挂 `offline` / 恢复、关于弹窗 Star 里程碑行（`已有 88 人 Star · 下一里程碑 100★ 还差 12 人`）、零控制台错误）：

  ```powershell
  npm run verify:stats
  # 或直接跑脚本
  node "E:\project\maple\maple-strike\scripts\verify-stats-hud.mjs"
  ```

- **契约单测**（`scripts/stats-contract.test.mjs` 16 个正/负向用例，已纳入 `release:test`）：删掉回包 site 校验、去掉 `?site=`、删掉无头闸、Vercount 计数缺 `isNewUv`、未放行的第三方脚本回流（`vercount.one` / `events.vercount.one.evil.example` / GA / 百度 / cnzz）、`/stats` 被改回自增、求 Star 里程碑 / 分享 / 点亮反馈 / 结算邀约 / 战报引流缺一，都会直接失败。

  ```powershell
  node --test "<project-root>\scripts\stats-contract.test.mjs"
  ```

### 6.6 求 Star 引流（官网 + 游戏 + README）

- **官网 `docs/star-cta.js`**：三入口（`#starRamp` hero 引导卡 / `#starStrip` 文档与伙伴页细条 / `#starDock` 滚过 620px 的角落浮层，可关 7 天）统一由脚本注入，页面只留空壳。本版新增：
  - **里程碑进度条**：`MILESTONES` 阶梯（50 / 100 / 200 / 300 / 500 / 1000 / 1500 / 2000 / 3000 / 5000 / 8000 / 10000 / 20000 / 30000 / 50000 / 100000，超过后按整万向上取整）取「大于当前星数的最小一档」当下一目标，显示「下一里程碑 100 ★ · 还差 12 人」+ 百分比 + 进度条；细条 / 浮层用短文案「还差 12 人到 100★」。**星数未知时整条隐藏**（`milestone()` 返回 `null`），绝不编目标数字。
  - **一键分享**：`[data-star-share]` 优先 `navigator.share`，回退剪贴板（含 `execCommand` 兜底），文案带官网 `https://strike.hongmaple.top/` 与仓库链接，成功后弹 `.star-toast` 轻提示。
  - **点亮反馈**：点击任意指向仓库的 Star 链接写入 `maplestrike.star.tap`（`{ at, n }`）并提示「已打开 GitHub」；下次回访若星数 `> n` 且 14 天内，自动致谢一次（`maplestrike.star.thank` 记 tap 时间戳去重）；星数变化时 `.star-count.is-bump` 轻跳、点 Star 时星标 `.is-pulse` 脉冲（`prefers-reduced-motion` 停用）。
  - **运行时把手**：`window.MapleStarCta = { setLang, count, milestone, share, repo, site }`，验收脚本用 `MAPLESTRIKE_REPO_API` 指向本机桩。
- **游戏侧**：
  - 胜利结算 `#endStarSlot` → `renderEndStarInvite()`：只在胜利且非 1v1 对战出现；两次至少间隔 1 天（`maplestrike.star.invite`）；关闭或点过 Star 后 30 天静默（`maplestrike.star.invite.off`）；星数由 `renderStarBadges()` 回填，拿不到就是「—」。
  - 关于弹窗新增 `<p class="as-mile" data-star-mile>`：`src/site-stats.js` 的 `nextStarMilestone / starMilestoneInfo` 与官网同一套阶梯，`renderStarBadges()` 同步回填；星数未知时整行 `hidden`。
  - 战报分享卡 `src/battle-card.js` 底部加 `strike.hongmaple.top` 与 `★ github.com/<owner>/maple-strike`；战报弹窗新增 `#copyCardTextBtn`「复制分享文案」（`cardShareText` 模板带试玩 / 官网 / 仓库链接，复制后按钮短暂显示「已复制」）。
- **README 三语版**（`README.md` / `.github/README.md` / `.github/README.zh-CN.md`）：顶部动态徽章（shields.io 的 stars / forks / issues / license）、Star History 趋势图链接、「3 秒点亮 + 为什么值得 Star」三点说明；**星数只走动态徽章，不写死数字**。
- **本地一键验收**（`npm run verify:star`，18 项 CDP 验收，零第三方依赖；用本机桩把星数固定为 88、统计端点指向本机，不碰真实外网）：

  ```powershell
  npm run verify:star
  # 或直接跑脚本
  node "E:\project\maple\maple-strike\scripts\verify-star-cta.mjs"
  ```

  覆盖：hero 引导卡星数 88、里程碑文案「下一里程碑 100 ★ · 还差 12 人」、百分比与进度条 88%、`milestone()` 动态推算、角落浮层滚过 620px 才出现且带短里程碑、`navigator.share` 捕获文案含官网与仓库链接、无 share 时剪贴板回退并弹提示、点 Star 记 tap 并提示、回访 80 → 88 自动致谢一次且再刷新不重复、英文切换、文档页 / 伙伴页细条与分享按钮、星数不可用时显示「—」且进度条整条隐藏、零控制台错误。
- **门禁**：`docs:health` 59 组（`STAR_CTA_CONTRACT` 19 项、README 求 Star 引流 3 份、游戏侧增长闭环 4 组）；`stats-contract.test.mjs` 16 个正/负向用例；`verify:stats` 26 项（含关于弹窗里程碑行）。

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
| 隧道日志 `TLS handshake with edge error: EOF`、外网 502 / 1033（本机代理开着 TUN 时） | Fake-IP + TUN 把 `198.41.192.0/24`、`198.41.200.0/24:7844` 劫持到代理节点，节点对 7844 断流 | 给这两段加绕过 TUN 的直连路由（见 5.2「本机代理 TUN 的坑」）并让隧道进程用 `--protocol http2`；`--protocol quic` 走 UDP 经节点能短暂注册但频繁 `no recent network activity` 断线，不宜作为生产设置 |
| 主域 `/health` 带 `"mode":"proxy"` | 正常状态：主域是 Worker `maple-strike-game` 自定义域，边缘直出 | 想把主域临时切到隧道再按 5.2「切到隧道」操作；切换前后务必确认 Worker custom domain 与 CNAME 只能存在一个 |
| 主域偶发 502 / 1033，一会儿又能开 | 主域被误切到本机隧道，或访问的是 `blacksite-game.hongmaple.top`（隧道在 FlClash TUN 下周期性丢连接） | 主域应保持 Worker 反代：`/health` 带 `"mode":"proxy"`、DNS 记录为 `AAAA 100::`；隧道只作预览域 |
| 关窗后外网立刻 502 | 隧道是前台进程，随终端退出 | 装成 Windows 服务或任务计划（见 5.2「开机自启」），别把验证阶段的临时进程当生产 |
| 切主域报「已被 Workers 自定义域占用」 | 同名 Worker custom domain 还在 | 先删该 Worker 的 Domains & Routes，再改 hostname 重启隧道；两者不能共存 |
| 主域 `/stats` 应 404 或 `online: null` | Worker 反代的是旧源站，没有只读在线端点细节（前端已是 Static Assets 直出的最新构建） | 要真实 WS 在线数看 `blacksite-game.hongmaple.top/stats` 或本地 `http://127.0.0.1:3107/stats`；PV/UV 走共享 Worker，不依赖该端点 |
| 主域首页还是旧版（缺 `#endStarSlot` / 关于弹窗里程碑行 / 战报复制按钮） | 1) 改了 `index.html` / `src/**` 但没重新部署 Worker；2) 访问的是 `/index.html` 且 Static Assets 307 回源把旧首页带出来；3) 浏览器缓存 | 重新跑 `node "<project-root>\scripts\deploy-game.mjs" --mode proxy`（会先把静态前端同步到 `game-worker/.public`）；`worker.mjs` 已把 `/index.html` 规范成 `/` 再取 `env.ASSETS`；静态响应带 `Cache-Control: no-cache`，强制刷新即可 |
| 旧的 WorkBuddy 链接没更新 | 旧应用 `blacksite-07-fps` 内容停在旧版本；`-07637` 那个应用已被删除（403） | 见第八章：不要试图靠绑定文件「修」旧应用，新构建走 Containers 或隧道 |
| 页顶横幅完全不出现 | 浏览器里这条横幅被关闭过（记忆 7 天），或 `banner.js` 未加载 | 控制台执行 `localStorage.removeItem('maplestrike.banner.dismissed')` 后刷新；确认页面引了 `./banner.js` |
| 横幅文案不随语言切换 | `site.js` / `docs.js` / `sponsor.js` 没调用 `MapleBanner.setLang` | 三个 `applyLang` 里都要带 `window.MapleBanner.setLang(lang)`，门禁 `docs/site.js 伙伴区块` 会拦截缺失 |
| `/sponsor.html` 404 | 新文件未提交（本仓库 `.git/info/exclude` 含 `/*`，需 `git add -f`） | `git add -f docs/sponsor.html docs/sponsor.js docs/banner.js` 后重新部署 |
| 伙伴页外链被判违规 | 推广链接漏写 `rel="noopener sponsored"`，或删掉了 `pDisclose` 披露 | 单测 `sponsor.html 的推广链接都带 sponsored 标注` 会失败；补齐标注与披露再发 |
| `/api/stats?site=nope` 返回 200 或 500 | 站点 id 没登记进共享 Worker 的 `SITES` 白名单 | 在 `stats-worker/src/index.js` 的 `SITES` 补 `site` 与 `origins`，`npx --yes wrangler@4.160.0 deploy -c "<共享项目路径>/stats-worker/wrangler.toml"` 后复查 400 `unknown_site` |
| 共享 Worker 的 `pv` / `todayUv` 不涨 | 1) 请求走了 CDN 缓存；2) 本地预览 / 无头 / 预渲染命中防污染闸；3) 同标签页会话已 hit 过（60 秒缓存）；4) 浏览器被拦在 CORS 外（ACAO 未回显） | 先 `curl -X POST -H "Content-Type: application/json" -d '{"vid":"t"}' "https://stats.hongmaple.top/api/hit?site=<id>"` 看服务端是否自增；再核对 `Origin` 是否在 `SITES[site].origins` 里；前端必须带 `?site=<id>` 且校验回包。注意 HUD 的「累计 PV / UV」已改显示 Vercount，Worker 的 `pv` 仍照常计数但不再上屏 |
| 矮屏（如 1366×768）上大厅顶栏的段位 / 等级 / 统计整行消失 | `overflow-y:auto` 容器里靠 `align-items:center` 居中，内容比容器高时上沿被切到视口外且**滚不上去** | 已修：`.screen > .frame { margin: auto }` 接管居中（溢出时 auto 退化为 0）。别再只靠 `align-items:center`，那是这个坑的成因 |
| 游戏统计行全是「—」但网络里请求成功 | 开机长任务独占主线程，12 秒超时定时器把已回包的首取数中止 | 已修：主线程放行后自动补一次纯读；仍不恢复时看 `window.MapleGameStats.get()` 与 CORS 回显 |
| 控制台报 `blocked by CORS policy: No 'Access-Control-Allow-Origin' header` | 当前访问域名没登记进共享 Worker 的 `SITES['maple-strike-game'].origins`（本游戏有主域 `blacksite`、备用 `blacksite-proxy`、隧道预览 `blacksite-game` 三个入口，漏一个就只有那个域名的 HUD 变「—」） | 在 `<共享项目>/stats-worker/src/index.js` 的对应 `origins` 里补上该域名（带 `https://`、不带路径）→ `npx --yes wrangler@4.160.0 deploy -c "<共享项目>/stats-worker/wrangler.toml"` → 用带 `Origin:` 头的请求复核 ACAO 回显 |
| 游戏里统计行看不见，但控制台里文本明明有 | `#hud` 默认 `opacity:0`，只有开局才亮；落地页看到的是大厅 | 大厅那条是 `#lobbyStatLine`，战斗那条是 `#statLine`，两处都要挂 `data-stat-line`；验收 `verify:stats` 会分别断言 |
| 站内文档页空白 | `docs/content/*.md` 未同步或路径错 | `npm run docs:sync-check` 查漂移；页面会给出降级说明与 GitHub 原文入口 |
| 搜索只出站点条目、搜不到文档内容 | 首次唤起时 `content/*.md` 拉取失败（`file://` 预览会被拦，或文件没同步） | 用 `http://` 或线上地址访问；`npm run docs:sync-check` 确认 `docs/content/` 已同步 |
| 按 `/` 打不开搜索 | 焦点在输入框里，或页面没引 `search.js` | 先点空白处再按 `/`，或直接点头部放大镜；三页都必须有 `<script src="./search.js">` |
| 搜索结果落地没高亮 | 文档小节标题改过，`?h=` 里的旧标题匹配不到 | 属预期降级：仍会打开对应文档标签，重搜一次即可拿到新链接 |
| 窗口缩窄后顶部菜单整块消失 | `docs/site.css` 里还留着裸的 `.nav{display:none}`（旧写法），且没有汉堡按钮兜底 | 门禁「窄屏导航抽屉样式」会直接拦：确认存在 `.nav.is-open{display:flex}`，且三页都有 `#navToggle`；跑 `npm run verify:nav` 定位 |
| 点汉堡按钮抽屉不弹 / 一弹就关 | 两处陷阱：①`#navToggle` 被后面的 `.btn-icon{display:inline-flex}` 特异性压过（须写 `.btn-icon.nav-toggle`）；②`document` 上的「点外部关闭」把刚打开的抽屉在事件冒泡里立刻关掉（须对 `toggle` / `scrim` 早退） | 先看控制台 `aria-expanded` 是否翻转，再看 `getComputedStyle(nav).display`；`npm run verify:nav` 会给出 `toggleExpanded` / `drawer` 实测值 |
| 抽屉被页头遮住、或顶部留一条缝 | 页头 `.site-header` 带 `backdrop-filter`，会给 `position:fixed` 子元素造**包含块**，`top:var(--nav-top)` 因此相对页头而非视口 | 抽屉必须写 `top:100%`（自动贴页头下沿）；`--nav-top` 只给遮罩与 `max-height` 用，由 `nav.js` 按 `header.getBoundingClientRect().bottom` 实时写入，不要写死 65px |
| 页头 HUD 一直不出现或全是「—」 | 两个统计源（Vercount 与共享 Worker）都不可达；或三页漏引 `./stats-hud.js` | 分别 `curl --compressed "https://events.vercount.one/api/v2/log?url=https%3A%2F%2Fstrike.hongmaple.top%2F"` 与 `curl --compressed "https://stats.hongmaple.top/api/stats?site=maple-strike"` 看是否 200；两源都失败前端才 `data-state=offline` 并留一句 `[stats-hud] 统计端点不可用` |
| 累计 PV / UV 一直是「—」，但今日 / 在线正常 | Vercount 端点被拦、限流（80 次/60 秒/IP 返回 429）或回包不是 `status:"success"`（前端严格只认 success + 数字，宁缺不编） | 先跑上面那条 Vercount `curl` 与 OPTIONS 预检；确认没有被浏览器扩展拦掉 `events.vercount.one`；本地预览 / 无头下只有 GET、不会 POST 计数，读数仍应正常 |
| 页头 HUD 的「在线」恒为 0 | 官网的「在线」来自共享 Worker 近 5 分钟有 hit/ping 的访客数；游戏内「在线」保留 WebSocket 会话口径 | 官网刚打开还没打点时会短暂为 0，打点 / 心跳后变 1；游戏那条要开一局对决或观战才算，纯大厅浏览为 0 是常态 |
| 刷新几次 PV 就涨几次 | 前端缓存被绕过（`sessionStorage` 被清、TTL 改小、或某页自己又 hit 一遍） | 首页 / 文档 / 伙伴三页共享 `docs/stats-hud.js` 的 60 秒缓存与两个会话标记（Worker `maple-strike:hit`、Vercount `maple-strike:vchit`）；`docs/community.js` 必须复用 `MapleStats.load()`；Worker `GET /api/stats` 与 Vercount `GET ?url=` 本身都不计数，只有 `POST` 才计数 |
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
| 2026-12-25 · 2.2.0 | 游戏主域线上前端更新：`game-worker/worker.mjs` 接入 Workers Static Assets（`env.ASSETS`），`/`、`/index.html`、`/src/**`、`/vendor/**`、`/docs/assets/**` 从边缘直出最新构建（`Cache-Control: no-cache` + `nosniff`），`/api`、`/agent`、`/g`、`/ws` 继续反代旧源站；`scripts/deploy-game.mjs` 部署前把静态白名单同步到 `game-worker/.public`（已入 `.gitignore`）并随 Worker 上传；`/index.html` 规范成 `/` 再取资源，避开 Static Assets 的 307 回源出旧首页；已用 `node scripts/deploy-game.mjs --mode proxy` 部署并实测主域新前端 + 大厅 / 战场可用；`verify:clearwin` 自动瞄准移入页面内 16ms 循环并分段派发 mousemove、开局前清 Star 邀约冷却键，连续两次 13/13；地址表、五章、5.2、6 验收与故障表同步 |
| 2026-12-25 · 2.2.0 | 求 Star 引流增长闭环：官网 `docs/star-cta.js` 新增里程碑进度条（动态推算下一目标，星数未知整条隐藏）、一键分享（`navigator.share` / 剪贴板回退 + 轻提示）、点亮反馈（tap 记录 + 回访致谢去重 + 微动效）；游戏胜利结算新增 Star 邀约（仅胜利 / 每天最多一次 / 可关 30 天）、关于弹窗里程碑行、战报卡与「复制分享文案」带官网与仓库链接；三份 README 加动态徽章、Star History 与「为什么值得 Star」；新增 `npm run verify:star`（18 项）、`verify:stats` 扩到 26 项、`docs:health` 59 组、契约单测 16 个；新增 6.6 节。 |
| 2026-12-24 · 2.2.0 | HUD 统计改为**双数据源**：累计 PV / UV 取 Vercount（`events.vercount.one`，`GET ?url=` 纯读、`POST { url, isNewUv }` 计数、`vercount_uv_<host>` 去重），今日 / 在线保留自建共享计数 Worker，Star 仍读 GitHub 公开 API；两边计数都保留，四道防污染闸与 60 秒缓存同样作用于 Vercount；单源失败只该源负责的格子显示「—」，两源都失败才 `offline`；门禁第一方检查改为**统计端点白名单**（放行 51.LA 与 Vercount 官方端点 `events.vercount.one`，`vercount.one` / 仿冒子域 / GA / 百度 / cnzz 仍拦下），`stats-hud` / `site-stats` 契约扩到 28 / 26 项，单测 14 个；`verify:stats` 扩到 25 项（双桩用不同数字证明来源 + 单源降级 / 恢复）；6.5、故障表与脚注同步。 |
| 2026-12-24 · 2.2.0 | 主域 `blacksite.hongmaple.top` 当日先切到本机 Cloudflare Tunnel，随后因隧道在 FlClash TUN 下周期性 `Lost connection` 导致外网间歇 502（两域名都进不去），**已恢复为 Worker `maple-strike-game` 自定义域**：`cf dns records delete` 删隧道 CNAME → `PUT /accounts/{id}/workers/domains` 重挂（生成 `AAAA 100::`）→ `deploy/cloudflared.yml` 去掉主域 ingress 并重启 `MapleStrike Tunnel`；隧道仅保留 `blacksite-game.hongmaple.top`（最新构建预览）。保留经验：TUN 下 `TLS handshake EOF` 的直连路由 + `--protocol http2` 修法、`cf` CLI 才有 `dns_records:edit`（wrangler 令牌 403）、`workers/domains` 是 PUT、`Stop-ScheduledTask` 不杀子进程；5.2 改写为「主域切隧道与恢复」、地址表/验收/故障表同步；三个站点入口恢复保留 51.LA 统计（与自建 HUD 并行）；修正 4 个 HTML 里被误替换成正则字面量的 51.LA 初始化脚本与 `/n</head>` |
| 2026-12-23 · 2.2.0 | 访问统计迁到自建多站点共享计数 Worker（`stats.hongmaple.top`，官网 `maple-strike` / 游戏 `maple-strike-game` 分账）：重写 6.5（端点契约、读写分离、四道防污染闸、五格 HUD、Star 实时拉取、运行时覆盖把手、新项目接入三步、21 项验收与 10 个契约单测）；游戏 `/stats` 改纯读（`game-worker` 与 `standalone`）；旧 KV 计数迁到共享 KV；`cf-auth.mjs` 同时识别 wrangler 的 `.wrangler/config/default.toml`；6.1 与故障表订正统计条目 |
| 2026-12-22 | 新增 `tunnel` 承载方式（5.2）：`deploy/cloudflared.yml`（不写死本机凭据路径，默认读 `%USERPROFILE%\.cloudflared\<隧道ID>.json`）、首次接入、双进程常驻、Windows 服务/任务计划自启、主域接管步骤与 `/stats` 取舍；订正地址表（主域已回退到 Worker 反代且源站为旧构建、新增隧道站点、标注已删除的应用域名）；第八章由「兼容保留」改为「已废弃」并说明 `SITES_APP_NOT_FOUND`；前置条件补 `cloudflared`，验收与故障表补隧道条目 |
| 2026-12-21 · 2.0.3 | 新增站内文档中心（`docs/docs.html` + 零依赖 Markdown 阅读器）、双语 `TUTORIALS.md` / `FAQ.md`、社区反馈区块（真实 GitHub Issues）、`GET /stats` + Cloudflare KV 访问统计；补「站内文档与访问统计」验收与故障条目、`docs:sync` 同步机制 |
| 2026-12-21 | 按 R12 落地 CI-First 发版、双托管官网、游戏 Containers + Worker 反代、Secrets 一键初始化与门禁；补齐 `both` 模式 Containers 失败/无 Docker 自动回退、裸域名 custom domain、`containers[].image`、`/health` 期望串匹配等修正；新增 `cf-auth.mjs` 凭据解析与自动续期、Cloudflare API 429 退避重试、Pages 项目仅 404 才创建、官网路线图与更新记录及版本绑定门禁 |
| 2026-12-11 | 建立旧版发版手册：WorkBuddy 应用绑定机制与换机迁移 |
