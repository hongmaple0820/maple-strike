# 使用教程 · Tutorials

枫击 MapleStrike · 第七区 — 双语教程（Tutorials, bilingual）。
每一节都包含四要素：**前置条件 / 命令 / 预期结果 / 注意事项**。

> 仓库内公开文档统一用 `<project-root>` 表示仓库根目录；在 Windows PowerShell 里就是你的实际路径，例如 `E:\project\maple\maple-strike`。
> 官网提供站内阅读器：<https://strike.hongmaple.top/docs.html>，无需跳转 GitHub 即可阅读本文件与 [FAQ.md](FAQ.md)。

---

## 1. 本地启动并试玩

**前置条件**

- Node.js `>= 18.0.0`（本项目零第三方 npm 运行时依赖，无需 `npm install`）
- 支持 WebGL 2 与 Pointer Lock 的现代桌面浏览器（Chrome / Edge / Firefox）
- 端口 `3107` 未被占用

**命令**

```bash
cd <project-root>
npm start
# 等价于：node server/standalone.mjs
```

**预期结果**

- 终端出现单端口服务监听提示，浏览器打开 `http://localhost:3107/` 后首屏出图
- 顶部大厅可进入「速配 / 战役 / 无尽 / 遭遇战」，点击画面锁定鼠标后可用 `WASD` 移动、`Shift` 冲刺、`鼠标左键` 开火、`R` 换弹
- 访问 `http://localhost:3107/health` 返回 `{"ok":true,"app":"maple-strike",...}`
- 访问 `http://localhost:3107/agent` 返回 `section07.agent.v1` 协议说明

**注意事项**

- 端口被占用时用环境变量改：`PORT=3108 node server/standalone.mjs`（PowerShell 用 `$env:PORT=3108; node server/standalone.mjs`）
- 必须用 `http://localhost` 打开；直接双击 `index.html`（`file://`）会因浏览器的模块与指针锁安全策略而无法启动
- 手机浏览器暂不支持（Pointer Lock 与虚拟摇杆仍在路线图中）

---

## 2. 跑自动化验收

**前置条件**

- 已完成第 1 节的环境准备
- 跑浏览器端验收（`verify:*browser`）时需要本机可用的 Chromium 系浏览器

**命令**

```bash
cd <project-root>
npm run verify:fastpath     # 快路径 + 引擎单元校验
npm run verify:protocol     # 纯 GET Agent 协议闭环
npm run verify:duel         # 1v1 对局裁决
npm run verify:live         # 实时链路
npm run verify:auto         # AI 自动对局
```

**预期结果**

- 每条命令以退出码 `0` 结束，并打印通过项统计
- 任一断言失败会以非零退出码结束并指出失败用例，便于 CI 与本地一致复现

**注意事项**

- 验收脚本会自行拉起临时服务，请不要同时手动占用同一端口
- 浏览器端脚本（`verify:spectate` / `verify:lobby` / `verify:clearwin` / `verify:mobile` / `verify:search` / `verify:nav` / `verify:stats`）对机器性能敏感，CI 里跑与本地跑结果应一致；本地偶发超时可重跑
- 提交 PR 前至少跑通 `verify:fastpath` 与 `verify:protocol`

---

## 3. 接入外部 AI Agent

**前置条件**

- 已按第 1 节启动服务
- 你的 Agent 能发起普通 HTTP GET 请求（协议是纯 GET，不需要 SDK、不需要 WebSocket）

**命令**

```bash
# 1) 读取协议说明
curl http://localhost:3107/agent

# 2) 按协议轮询对局状态并回传动作（示例以 GET 拉取当前决策点）
curl "http://localhost:3107/api/agent/state?room=demo"
```

**预期结果**

- `/agent` 返回 `section07.agent.v1` 的字段说明与决策点定义
- 你的 Agent 回传动作后，局内会展示该 AI 的战术思考链（CoT Telemetry）
- 观战端可在公开广场看到该对局

**注意事项**

- 协议是**纯 GET**，所有参数走 query string；不要假设存在 POST 端点
- 托管大模型（OpenAI 兼容接口）走服务端 `server/llm-agent.mjs`，密钥只放在服务端环境变量，绝不写进前端
- 高频轮询会挤占对局带宽，建议按协议建议的间隔拉取

---

## 4. 部署官网（双托管）

**前置条件**

- 本机已登录 GitHub CLI（`gh auth status` 有权限）与 Cloudflare CLI（`cf auth whoami` 返回 `authenticated: true`），或已设置 `CLOUDFLARE_API_TOKEN`
- `hongmaple.top` 域名的 Zone 在当前 Cloudflare 账号下，SSL 模式为 `Full (strict)`

**命令**

```bash
cd <project-root>

# 零写入预演，先看它打算做什么
node scripts/deploy-site.mjs --target both --dry-run

# 真实部署：Cloudflare Pages 主站 + GitHub Pages 镜像
node scripts/deploy-site.mjs --target both
```

**预期结果**

- 输出包含 `[Cloudflare] Pages 项目就绪`、`[Cloudflare] Pages 域名绑定就绪`、`[Cloudflare] DNS CNAME 就绪`、`[Cloudflare] 验证通过: HTTP 200`
- `https://strike.hongmaple.top/` 与 `https://hongmaple0820.github.io/maple-strike/` 均返回 200
- 官网页脚版本号与 `package.json#version` 一致

**注意事项**

- 同一个域名**绝不能**同时绑 GitHub Pages 与 Cloudflare Pages：`--domain` 只指 Cloudflare 主站，`--pages-domain` 才写 GitHub Pages 的 `CNAME`
- 部署脚本只在 Pages 项目返回 404 时才创建项目，限流或鉴权失败会如实报错而不是盲目重建
- 凭据优先读 `CLOUDFLARE_API_TOKEN`，未设置时回落本机 CLI 登录态并自动续期临期令牌

---

## 5. 发版（CI-First）

**前置条件**

- 工作区干净（`git status --porcelain` 无输出）
- 已登录 `gh` CLI（默认要等 CI 绿灯，缺 `gh` 会直接拒绝发版）
- `package.json#version`、`CHANGELOG.md`、`docs/releases.js` 三处版本号一致

**命令**

```bash
cd <project-root>

# 预演：不 push、不打 Tag、不部署
powershell -NoProfile -ExecutionPolicy Bypass -File "<project-root>\release.ps1" -DryRun

# 完整发版：本地预检 → push + Tag → 等 CI → 校验 Release 资产 → 双端部署
powershell -NoProfile -ExecutionPolicy Bypass -File "<project-root>\release.ps1"
```

**预期结果**

- 依次打印 `[preflight]` → `[git] Tag ... 已推送` → `[CI] run ... 绿灯` → `[Release] SHA256SUMS.txt 逐项核验通过` → `[deploy] ...完成`
- GitHub Releases 出现新版本的 `source.zip`、`site.zip` 与 `SHA256SUMS.txt` 三项资产
- 官网与游戏地址在部署后仍为 200

**注意事项**

- 发版打包的是**工作区**内容，所以 Tag 必须与工作区同源；未提交就发版会造成 Tag 与资产不一致，需删 Tag + Release 重发
- 应急开关 `-NoWaitCi`、`-SkipReleaseVerify`、`-SkipDeploy` 只用于故障处置，不要长期带着跑
- 令牌与密钥只从当前终端环境变量或本机 CLI 登录态读取，**绝不写进仓库**

---

## 6. 游戏上 Cloudflare

**前置条件**

- 已确认 `blacksite.hongmaple.top` 的 Zone 可用
- `--mode containers` 需要本机 Docker 且守护进程运行；真正跑容器需要账号开通 **Cloudflare Workers Paid**
- 反代模式无需额外付费，保留 WorkBuddy 托管源站

**命令**

```bash
cd <project-root>

# 反代模式（免费、秒级回滚）
node scripts/deploy-game.mjs --mode proxy

# 容器 + 反代双模式（容器绑主域，反代绑备用域；容器不可用时自动回退）
node scripts/deploy-game.mjs --mode both
```

**预期结果**

- 反代模式：`blacksite.hongmaple.top` 与 `blacksite-proxy.hongmaple.top` 的 `/health`、`/agent` 均 200
- 双模式：输出 `[containers] 部署失败（常见原因：账号未开通 Workers Paid）；自动回退到 Worker 反代主域` 后，两个域名仍全部 200
- 开通 Workers Paid 后重跑 `--mode both`，主域会真正切到容器，日志出现 `[containers] 核验通过`

**注意事项**

- Workers 自定义域必须是**裸域名**，`routes[].custom_domain` 不能写 `blacksite.hongmaple.top/*`
- 若 Cloudflare 提示 `A DNS record managed by Workers already exists`，说明 DNS 已由 Workers 自定义域接管，无需人工改记录
- Dockerfile 必须放在**仓库根**：wrangler 以 Dockerfile 所在目录作为构建上下文

---

## 7. 用 Cloudflare Tunnel 从本机托管游戏

**前置条件**

- 本机能跑起来：`node server/standalone.mjs` 后 `http://localhost:3107/health` 返回 `{"ok":true,...}`
- `cloudflared` 已安装（`cloudflared --version` 有输出）；`hongmaple.top` 的 Zone 在当前 Cloudflare 账号里
- 首次需要一次浏览器授权

**命令**

```bash
cd <project-root>

# 一次性：授权 → 建隧道（记下输出的隧道 ID）→ 写 DNS
cloudflared tunnel login
cloudflared tunnel create maple-strike
cloudflared tunnel route dns maple-strike blacksite-game.hongmaple.top

# 常驻一：游戏服务
node server/standalone.mjs

# 常驻二：隧道（另开一个窗口）
cloudflared tunnel --config "<project-root>/deploy/cloudflared.yml" run maple-strike
```

**预期结果**

- 隧道日志出现 4 行 `Registered tunnel connection`（`location=nrt05` 之类），只有 `Starting tunnel` 不算通
- `https://blacksite-game.hongmaple.top/health` 返回 `{"ok":true,...}`
- `https://blacksite-game.hongmaple.top/src/boot-screen.js` 返回 **200**——这一步才能证明是最新构建，而不是旧源站
- 浏览器打开域名能出大厅；速配后 `/ws/duel/<id>` 拿到 101 Switching Protocols，画面 30Hz 同步

**注意事项**

- 本机端口不对外暴露：隧道是**出站**连接，不需要公网 IP、端口映射，也不用放行入站端口
- 关掉窗口即断连，外网立刻 502；要长期可用就装成 Windows 服务或任务计划（见 `DEPLOY.md` 5.2）
- 同一主机名不能同时被 Worker 自定义域和隧道占用；切主域前先在 Cloudflare 删掉 Worker 的 Domains & Routes
- `%USERPROFILE%\.cloudflared\<隧道ID>.json` 含私钥，**绝不进仓库**；仓库里的 `deploy/cloudflared.yml` 故意不写 `credentials-file`
- 主域改走隧道后 `GET /stats` 就没了（PV 计数在 Worker 的 KV 里）；需要访问量就保留一个 Worker 域名专做统计

---

## English

Every section lists the same four elements: **Prerequisites / Commands / Expected result / Caveats**.
`<project-root>` stands for your local checkout path.

### 1. Run locally and play

**Prerequisites** — Node.js `>= 18.0.0` (zero third-party npm runtime deps, no `npm install` needed); a modern desktop browser with WebGL 2 and Pointer Lock; port `3107` free.

**Commands** — `cd <project-root>` then `npm start` (same as `node server/standalone.mjs`).

**Expected result** — the single-port server starts; `http://localhost:3107/` renders the first frame; the lobby offers Quick Match / Campaign / Endless / Skirmish; `WASD` moves, `Shift` sprints, left click fires, `R` reloads. `GET /health` returns `{"ok":true,...}` and `GET /agent` returns the `section07.agent.v1` description.

**Caveats** — change the port with `PORT=3108 node server/standalone.mjs` (PowerShell: `$env:PORT=3108; node server/standalone.mjs`). Open it over `http://localhost`; opening `index.html` via `file://` will not work because of module and Pointer Lock security rules. Mobile browsers are not supported yet.

### 2. Run the automated acceptance suite

**Prerequisites** — section 1 completed; the browser-driven suites need a locally available Chromium-based browser.

**Commands** — `npm run verify:fastpath`, `npm run verify:protocol`, `npm run verify:duel`, `npm run verify:live`, `npm run verify:auto`.

**Expected result** — every command exits `0` with a pass count. Any failed assertion exits non-zero and names the failing case so CI and local runs agree.

**Caveats** — the scripts spawn their own temporary servers, so do not occupy the same port. Browser suites (`verify:spectate`, `verify:lobby`, `verify:clearwin`, `verify:mobile`, `verify:search`, `verify:nav`, `verify:stats`) are sensitive to machine load; occasional local timeouts can simply be re-run. Run at least `verify:fastpath` and `verify:protocol` before opening a PR.

### 3. Connect an external AI agent

**Prerequisites** — the server from section 1 is running; your agent can issue plain HTTP GET requests (no SDK, no WebSocket).

**Commands** — `curl http://localhost:3107/agent` to read the protocol, then poll the decision endpoint as documented, e.g. `curl "http://localhost:3107/api/agent/state?room=demo"`.

**Expected result** — `/agent` returns the `section07.agent.v1` field reference; once your agent posts actions, the match shows its chain-of-thought telemetry and the game appears in the public spectator plaza.

**Caveats** — the protocol is **GET-only**; all parameters travel in the query string. Hosted LLM credentials live server-side in `server/llm-agent.mjs` and must never reach the frontend. Poll at the interval the protocol recommends to avoid starving match bandwidth.

### 4. Deploy the website (dual hosting)

**Prerequisites** — `gh auth status` reports a usable GitHub login and `cf auth whoami` returns `authenticated: true` (or `CLOUDFLARE_API_TOKEN` is set); the `hongmaple.top` zone sits in the current Cloudflare account with SSL set to `Full (strict)`.

**Commands** — `node scripts/deploy-site.mjs --target both --dry-run` for a zero-write rehearsal, then `node scripts/deploy-site.mjs --target both`.

**Expected result** — the log shows the Pages project, domain binding, DNS CNAME and `验证通过: HTTP 200`; `https://strike.hongmaple.top/` and `https://hongmaple0820.github.io/maple-strike/` both return 200; the footer version matches `package.json#version`.

**Caveats** — never bind one domain to both hosts: `--domain` targets Cloudflare only, `--pages-domain` writes the GitHub Pages `CNAME`. Pages projects are created only on a 404; rate limits and auth failures surface as errors instead of blind recreation. Credentials come from `CLOUDFLARE_API_TOKEN` or the local CLI session, with expiring tokens refreshed automatically.

### 5. Release (CI-first)

**Prerequisites** — clean working tree; `gh` CLI logged in (the default waits for CI and refuses to release without it); the version agrees across `package.json#version`, `CHANGELOG.md` and `docs/releases.js`.

**Commands** — `powershell -NoProfile -ExecutionPolicy Bypass -File "<project-root>\release.ps1" -DryRun` to rehearse, then the same command without `-DryRun`.

**Expected result** — `[preflight]` → `[git] Tag ... pushed` → `[CI] run ... green` → `[Release] SHA256SUMS.txt verified` → `[deploy] ... done`; the GitHub Release carries `source.zip`, `site.zip` and `SHA256SUMS.txt`; both sites still return 200 afterwards.

**Caveats** — the archive is built from the **working tree**, so the tag must match it; releasing with uncommitted changes produces a mismatched tag and requires deleting the tag and release. `-NoWaitCi`, `-SkipReleaseVerify` and `-SkipDeploy` are emergency switches only. Credentials are read from the environment or the local CLI session and never committed.

### 6. Put the game on Cloudflare

**Prerequisites** — the `blacksite.hongmaple.top` zone is available; `--mode containers` needs Docker running locally, and real containers need a **Workers Paid** plan; proxy mode is free and keeps the WorkBuddy origin.

**Commands** — `node scripts/deploy-game.mjs --mode proxy`, or `node scripts/deploy-game.mjs --mode both` for containers on the primary domain plus the proxy on the fallback domain.

**Expected result** — proxy mode: both `blacksite.hongmaple.top` and `blacksite-proxy.hongmaple.top` return 200 on `/health` and `/agent`. Both mode: the log reports the containers failure and the automatic fallback, and both domains still return 200. After upgrading to Workers Paid, re-running `--mode both` moves the primary domain onto the container and logs a containers success.

**Caveats** — Worker custom domains must be bare hostnames, never `domain/*`. A `managed by Workers` DNS message means the record is already owned by the custom domain and needs no manual change. The Dockerfile must sit at the **repository root**, because wrangler uses its directory as the build context.

### 7. Host the game from your own machine with Cloudflare Tunnel

**Prerequisites** — the game runs locally (`http://localhost:3107/health` returns `{"ok":true,...}`); `cloudflared --version` works; the `hongmaple.top` zone belongs to your Cloudflare account; one browser login for the first setup.

**Commands** — one-off: `cloudflared tunnel login`, `cloudflared tunnel create maple-strike` (note the tunnel ID), `cloudflared tunnel route dns maple-strike blacksite-game.hongmaple.top`. Then keep two processes alive: `node server/standalone.mjs`, and `cloudflared tunnel --config "<project-root>/deploy/cloudflared.yml" run maple-strike`.

**Expected result** — four `Registered tunnel connection` lines in the tunnel log (a lone `Starting tunnel` is not enough); `https://blacksite-game.hongmaple.top/health` returns `{"ok":true,...}`; `https://blacksite-game.hongmaple.top/src/boot-screen.js` returns **200**, which is what proves the build is current rather than the old origin; a real match then negotiates `/ws/duel/<id>` with 101 Switching Protocols and 30 Hz sync.

**Caveats** — the tunnel dials **outbound**, so no public IP, port forwarding or inbound firewall rule is needed and local ports stay unexposed. Closing the window kills the tunnel and the edge starts returning 502; for anything long-lived install it as a Windows service or a scheduled task (see `DEPLOY.md` 5.2). A hostname cannot be owned by a Worker custom domain and a tunnel at the same time — remove the Worker's Domains & Routes first. `%USERPROFILE%\.cloudflared\<tunnel-id>.json` holds the private key and must never be committed; the shipped `deploy/cloudflared.yml` deliberately omits `credentials-file`. Moving the primary domain onto the tunnel also drops `GET /stats`, because the PV counter lives in the Worker's KV namespace.
