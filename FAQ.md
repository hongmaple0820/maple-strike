# 常见问题 · FAQ

枫击 MapleStrike · 第七区 — 双语常见问题（FAQ, bilingual）。
问题按「本地运行 / 联机与协议 / 发版与部署 / 授权与合作」分组；每条都给出**现象 → 原因 → 处理**。

> 站内阅读器：<https://strike.hongmaple.top/docs.html>（无需跳转 GitHub）
> 没找到答案？到 [Issues](https://github.com/hongmaple0820/maple-strike/issues) 提问，或在官网「社区反馈」区直接留言。

---

## 一、本地运行

### Q1. 双击 `index.html` 打开是白屏 / 提示无法加载模块？

**现象**：直接用 `file://` 打开页面，控制台报模块加载失败或 Pointer Lock 被拒绝。

**原因**：项目使用 ES Module 与 Pointer Lock，浏览器在 `file://` 协议下按安全策略禁止这两者。

**处理**：必须通过 HTTP 打开。执行 `npm start` 后访问 `http://localhost:3107/`。

### Q2. 提示端口被占用（`EADDRINUSE`）？

**现象**：启动即退出，日志显示地址已被使用。

**原因**：默认端口 `3107` 上有其他进程。

**处理**：换端口启动。`PORT=3108 node server/standalone.mjs`，PowerShell 用 `$env:PORT=3108; node server/standalone.mjs`。

### Q3. 需要先跑 `npm install` 吗？

**现象**：担心少装依赖跑不起来。

**原因**：本项目**零第三方 npm 运行时依赖**，所有 3D、音频、涂装、WebSocket 均由内置代码实现。

**处理**：不需要。`npm start` 直接可跑。运行 `npm install` 只会生成一个空的 lock 文件，不改变行为。

### Q4. 手机上能玩吗？

**现象**：手机浏览器打开后无法转向或开火。

**原因**：依赖 Pointer Lock 与键鼠输入，移动端适配（虚拟摇杆 + 降级渲染）仍在路线图中。

**处理**：目前请使用桌面浏览器。进度见 [ROADMAP.md](ROADMAP.md)。

---

## 二、联机与协议

### Q5. 外部 Agent 接不上，一直拿不到对局状态？

**现象**：轮询接口返回空或 404。

**原因**：参数没有走 query string，或房间标识与当前对局不一致。

**处理**：协议是**纯 GET**，所有参数放 query string；先 `curl http://localhost:3107/agent` 读字段定义，再按返回的决策点拉取。

### Q6. WebSocket 连不上（`/ws/duel/:id`）？

**现象**：握手失败或连接被立刻关闭。

**原因**：把项目当纯静态站发布了，或者前面挂的反向代理没有透传 `Upgrade` 头。

**处理**：确认访问的是 `server/standalone.mjs` 或本仓库 Worker（会透传 upgrade），而不是只托管静态文件的 Pages。部署到 Cloudflare 时用 `--mode proxy` 或 `--mode both`，不要用纯静态托管。

### Q7. 大模型 Agent 报鉴权失败？

**现象**：局内 AI 不思考，服务端日志出现 401/403。

**原因**：密钥没配在服务端，或用了不兼容的接口格式。

**处理**：密钥只放在服务端环境变量里，接口需为 OpenAI 兼容格式。**绝不要把密钥写进前端代码或提交到仓库。**

---

## 三、发版与部署

### Q8. 部署到一半报 `Authentication error`？

**现象**：`deploy-site` / `deploy-game` 或发版链中途退出，Cloudflare 返回鉴权错误。

**原因**：CLI 登录态的 OAuth 令牌有效期约 2 小时，长链路跑到一半就过期了。

**处理**：`scripts/cf-auth.mjs` 会自动续期（令牌临期时先用 refresh_token 换发，若由 `cf` CLI 签发则改由 `cf auth whoami` 就地续期）。仍失败就重新登录，或改用 `CLOUDFLARE_API_TOKEN`。

### Q9. 报 `Rate limited. Please wait...`？

**现象**：Cloudflare API 返回 429。

**原因**：短时间内调用过于密集。

**处理**：脚本已按 `Retry-After` 指数退避重试 4 次。持续触发说明配额被打满，等几分钟再重跑，不要并行开多个部署。

### Q10. 明明 Pages 项目已存在，却报「创建项目失败」？

**现象**：日志说创建 `maple-strike-site` 失败，但控制台里项目明明在。

**原因**：旧逻辑把限流或鉴权失败的 GET 当成「项目不存在」，于是盲目创建，撞上限流后整条链失败。

**处理**：已修复——只有 404 才创建，其余状态如实报错。升级到含该修复的版本即可。

### Q11. Containers 部署报 `requires the Workers Paid plan`？

**现象**：`/accounts/<id>/containers/me` 返回 401 或提示需要付费计划。

**原因**：当前账号是免费版，Cloudflare Containers 需要 Workers Paid。

**处理**：用 `--mode proxy` 即可正常对外服务；`--mode both` 会自动回退到反代承载主域，不会中断部署。开通付费后重跑 `--mode both` 就切到容器，**无需改代码**。

### Q12. 报 `Wildcard operators (*) are not allowed in Custom Domains`？

**现象**：`wrangler deploy` 校验失败。

**原因**：`routes[].custom_domain` 里写了 `blacksite.hongmaple.top/*`。

**处理**：自定义域必须是裸域名，去掉 `/*`。仓库模板已改由脚本注入裸域名。

### Q13. 报 `Unexpected fields found in containers field: "images"`？

**现象**：容器配置校验失败。

**原因**：wrangler 的字段名是 `containers[].image`，不是 `images`。

**处理**：按 `containers: [{ class_name, image: "../Dockerfile" }]` 写。

### Q14. Docker 构建报 `"/vendor": not found`？

**现象**：镜像构建时找不到 `vendor` 等目录。

**原因**：wrangler 以 Dockerfile 所在目录作为构建上下文，`buildContext` 不生效。

**处理**：Dockerfile 必须放在**仓库根**，配 `.dockerignore` 控制打包内容。

### Q15. 提示 `A DNS record managed by Workers already exists`？

**现象**：脚本写 CNAME 时收到该报错。

**原因**：该域名已由 Workers 自定义域接管，DNS 记录由 Workers 自动管理。

**处理**：无需人工干预，脚本会识别并报告「由 Workers 自定义域自动管理」。

### Q16. 官网报 Cloudflare Error 1014？

**现象**：访问自定义域名返回 1014。

**原因**：CNAME 指向了他人账号的 `pages.dev`。

**处理**：用脚本重跑幂等 DNS 写入，指向真实 `subdomain`。不要手拼 CNAME。

### Q17. 能不能把 `strike.hongmaple.top` 同时绑 GitHub Pages 和 Cloudflare Pages？

**现象**：想两边都用同一个域名。

**原因**：同一域名不能双绑，会导致解析与证书冲突。

**处理**：主站域名只给 Cloudflare Pages；GitHub Pages 保留仓库默认域名 `hongmaple0820.github.io/maple-strike/`。脚本在检测到双绑时会直接拦截。

### Q18. 发版后 Release 资产和源码不一致？

**现象**：`source.zip` 里的内容比 Tag 指向的提交多或少。

**原因**：发版打包的是**工作区**，有未提交改动时 Tag 与资产就不同源。

**处理**：先提交再发版。已发错的话删掉 Tag 与 Release 重发。

### Q19. 部署一直报 `缺少环境变量 CLOUDFLARE_API_TOKEN`？

**现象**：脚本立刻退出。

**原因**：既没设环境变量，本机也没有 `wrangler` / `cf` 的登录态。

**处理**：执行 `cf auth login` 或 `wrangler login`，或在新终端里设置 `CLOUDFLARE_API_TOKEN`。用 `npm run auth:check` 可确认当前凭据来源与可用性。

### Q22. 为什么 `blacksite.hongmaple.top` 还是旧版本？

**现象**：`/health` 正常返回 `{"ok":true}`，但页面没有新功能，`/src/boot-screen.js` 之类的新资源 404。

**原因**：主域当前由 Worker 反代承载（`/health` 里 `"mode":"proxy"`），源站是早先的 WorkBuddy 应用，内容停在旧构建，不会跟着仓库更新。`/health` 只证明进程活着，不证明是最新前端。

**处理**：换成新构建，两条路——① 免费即时：本机跑最新代码 + Cloudflare Tunnel，用 `https://blacksite-game.hongmaple.top/`（见 `TUTORIALS.md` 第 7 节）；② 开通 Workers Paid 后 `node scripts/deploy-game.mjs --mode both`，把主域真正切到 Containers。核验是否最新，看 `/src/boot-screen.js` 是否 200。

### Q23. 隧道方式一关机或关窗口就 502，怎么长期跑？

**现象**：本机前台开着隧道时正常，关掉窗口外网立刻 502 / 报 1033。

**原因**：`cloudflared run` 是前台进程，随终端退出；隧道本身没有「记住」这回事，机器不跑就等于源站下线。

**处理**：装成 Windows 服务（`cloudflared.exe --config "<project-root>\deploy\cloudflared.yml" service install`）或任务计划（`/SC ONSTART /RU SYSTEM`），并在同一台机器上把 `node server/standalone.mjs` 也托管成服务；两者缺一不可。开机自启后，重启机器等 30 秒再验 `/health`。

---

## 四、授权与合作

### Q20. 可以商用吗？

**现象**：想把代码用于商业项目或产品。

**原因**：项目采用 MapleStrike Community License v1.0：非商业使用免费，商用需付费授权。

**处理**：联系作者取得书面授权——邮箱 `2496155694@qq.com`，微信 `mapleCx330`，QQ `2496155694`，或访问 <https://scale-os.hongmaple.top/>。

### Q21. 二次开发要注意什么？

**现象**：想 fork 后改造发布。

**原因**：协议允许二次开发，但强制署名与上游链接。

**处理**：保留 `LICENSE`、`THIRD-PARTY-NOTICES.md`、作者署名「鸿枫 (hongmaple)」与 GitHub 上游链接。官网「开源协议」区块提供一键复制署名声明。

---

## English

Grouped as Local run / Multiplayer & protocol / Release & deploy / Licensing. Each entry gives **Symptom → Cause → Fix**.

### Q1. Blank page when opening `index.html` directly?

**Symptom** — modules fail to load or Pointer Lock is denied on `file://`.
**Cause** — ES Modules and Pointer Lock are blocked under the `file://` security model.
**Fix** — serve over HTTP: `npm start`, then open `http://localhost:3107/`.

### Q2. `EADDRINUSE` on start?

**Symptom** — the process exits immediately, reporting the address is in use.
**Cause** — another process holds port `3107`.
**Fix** — `PORT=3108 node server/standalone.mjs` (PowerShell: `$env:PORT=3108; node server/standalone.mjs`).

### Q3. Do I need `npm install`?

**Symptom** — uncertainty about missing dependencies.
**Cause** — the project has **zero third-party npm runtime dependencies**; 3D, audio, skins and WebSocket are all implemented in-repo.
**Fix** — not needed. `npm start` works directly.

### Q4. Can I play on a phone?

**Symptom** — no aiming or firing on mobile browsers.
**Cause** — Pointer Lock and keyboard/mouse input are required; mobile support is still on the roadmap.
**Fix** — use a desktop browser for now; see [ROADMAP.md](ROADMAP.md).

### Q5. My external agent never receives match state?

**Symptom** — the polling endpoint returns empty or 404.
**Cause** — parameters were sent in a body instead of the query string, or the room id does not match a live match.
**Fix** — the protocol is **GET-only**; put everything in the query string and read `/agent` first.

### Q6. WebSocket to `/ws/duel/:id` fails?

**Symptom** — handshake fails or the connection closes immediately.
**Cause** — the project was published as a purely static site, or the proxy in front drops the `Upgrade` header.
**Fix** — reach `server/standalone.mjs` or this repo's Worker (which forwards upgrades); deploy the game with `--mode proxy` or `--mode both`, never as static Pages.

### Q7. Hosted LLM agent fails to authenticate?

**Symptom** — the AI never reasons; server logs show 401/403.
**Cause** — the key is missing server-side, or the endpoint is not OpenAI-compatible.
**Fix** — keep keys in server environment variables only, use an OpenAI-compatible endpoint, and never ship keys to the frontend.

### Q8. `Authentication error` mid-deploy?

**Symptom** — deploy or release aborts with a Cloudflare auth error.
**Cause** — CLI OAuth tokens last about two hours and expire mid-run.
**Fix** — `scripts/cf-auth.mjs` refreshes them automatically (wrangler client refresh, or `cf auth whoami` when the token was issued by `cf`). Re-login or use `CLOUDFLARE_API_TOKEN` if it still fails.

### Q9. `Rate limited. Please wait...`?

**Symptom** — Cloudflare API returns 429.
**Cause** — too many calls in a short window.
**Fix** — the scripts already retry four times with exponential backoff honouring `Retry-After`. Wait a few minutes and avoid running deployments in parallel.

### Q10. "Failed to create project" when the Pages project exists?

**Symptom** — creation fails although the project is visible in the dashboard.
**Cause** — older logic treated a rate-limited or unauthorised GET as "project missing".
**Fix** — fixed: creation happens only on 404. Upgrade to a build that includes the fix.

### Q11. Containers deployment says `requires the Workers Paid plan`?

**Symptom** — `/accounts/<id>/containers/me` returns 401.
**Cause** — the account is on the free plan; Containers requires Workers Paid.
**Fix** — use `--mode proxy`, or keep `--mode both`, which automatically falls back to the proxy on the primary domain. After upgrading, re-run `--mode both` — no code changes needed.

### Q12. `Wildcard operators (*) are not allowed in Custom Domains`?

**Symptom** — `wrangler deploy` fails validation.
**Cause** — `routes[].custom_domain` contains `domain/*`.
**Fix** — custom domains must be bare hostnames; the templates now inject them as bare hostnames.

### Q13. `Unexpected fields found in containers field: "images"`?

**Symptom** — container config fails validation.
**Cause** — the wrangler field is `containers[].image`, not `images`.
**Fix** — use `containers: [{ class_name, image: "../Dockerfile" }]`.

### Q14. Docker build reports `"/vendor": not found`?

**Symptom** — the image build cannot find `vendor` and similar directories.
**Cause** — wrangler uses the Dockerfile's directory as the build context; `buildContext` has no effect.
**Fix** — keep the Dockerfile at the **repository root** and control contents with `.dockerignore`.

### Q15. `A DNS record managed by Workers already exists`?

**Symptom** — writing the CNAME returns that error.
**Cause** — the domain is already served by a Worker custom domain, so DNS is managed by Workers.
**Fix** — nothing to do; the script recognises it and reports the record as managed.

### Q16. Cloudflare Error 1014 on the custom domain?

**Symptom** — the site returns 1014.
**Cause** — the CNAME points at another account's `pages.dev`.
**Fix** — re-run the script's idempotent DNS write so it points at the real `subdomain`. Never hand-edit the CNAME.

### Q17. Can one domain serve both GitHub Pages and Cloudflare Pages?

**Symptom** — wanting the same hostname on both.
**Cause** — a domain cannot be bound to both; DNS and certificates conflict.
**Fix** — the primary domain belongs to Cloudflare Pages only; GitHub Pages keeps `hongmaple0820.github.io/maple-strike/`. The script blocks double binding.

### Q18. Release assets don't match the tag?

**Symptom** — `source.zip` contains more or less than the tagged commit.
**Cause** — archives are built from the **working tree**; uncommitted changes break parity.
**Fix** — commit first, then release. If it already happened, delete the tag and release and re-release.

### Q19. Always `缺少环境变量 CLOUDFLARE_API_TOKEN`?

**Symptom** — the script exits immediately.
**Cause** — no environment variable and no local `wrangler` / `cf` login.
**Fix** — run `cf auth login` or `wrangler login`, or set `CLOUDFLARE_API_TOKEN` in a new terminal. `npm run auth:check` shows the current source and validity.

### Q20. Can I use this commercially?

**Symptom** — wanting to ship it in a commercial product.
**Cause** — the MapleStrike Community License v1.0 is free for noncommercial use only.
**Fix** — obtain written permission: `2496155694@qq.com`, WeChat `mapleCx330`, QQ `2496155694`, or <https://scale-os.hongmaple.top/>.

### Q21. What must I keep when forking?

**Symptom** — redistributing a modified version.
**Cause** — derivatives are allowed but attribution is mandatory.
**Fix** — keep `LICENSE`, `THIRD-PARTY-NOTICES.md`, the credit "鸿枫 (hongmaple)" and the upstream GitHub link. The website's license section offers a one-click attribution notice.

### Q22. Why is `blacksite.hongmaple.top` still serving an old build?

**Symptom** — `/health` returns `{"ok":true}` but new features are missing and new assets such as `/src/boot-screen.js` return 404.
**Cause** — the primary domain is served by a Worker in proxy mode (`"mode":"proxy"` in `/health`) whose origin is the older WorkBuddy app; that origin does not follow the repository. A healthy `/health` only proves the process is alive, not that the frontend is current.
**Fix** — either host the current build from your machine with Cloudflare Tunnel and use `https://blacksite-game.hongmaple.top/` (`TUTORIALS.md` section 7), or upgrade to Workers Paid and run `node scripts/deploy-game.mjs --mode both` so the primary domain lands on Containers. Confirm freshness by checking that `/src/boot-screen.js` returns 200.

### Q23. The tunnel 502s as soon as I close the window — how do I keep it alive?

**Symptom** — the domain works while the tunnel runs in a terminal and fails with 502 / 1033 right after the window closes.
**Cause** — `cloudflared run` is a foreground process tied to the terminal; nothing is remembered once it exits, and a machine that is not running has no origin at all.
**Fix** — install it as a Windows service (`cloudflared.exe --config "<project-root>\deploy\cloudflared.yml" service install`) or a scheduled task (`/SC ONSTART /RU SYSTEM`), and host `node server/standalone.mjs` the same way on the same machine — both halves are required. After enabling autostart, reboot and wait about 30 seconds before checking `/health`.
