# 发版手册 · 枫击 MapleStrike · 第七区

线上地址（**永远不变**）：

```
https://blacksite-07-fps.app.workbuddy.host/?sharecode=NVELN74NY2
```

这份文档写给「换电脑、换目录、隔了几个月回来」的场景：照着做，链接不会变。

---

## 一、先分清两条发布通道

| 通道 | 发的是什么 | 怎么触发 | 地址 |
| --- | --- | --- | --- |
| **WorkBuddy 应用托管** | **游戏本体**：单端口 Node 服务（静态页面 + `/agent` + `/g` + `/api` + `/ws` 网关） | 让我「发版覆盖线上」 | 上面的分享链接 |
| GitHub Pages | **只有 `docs/` 静态官网**（`pages.yml` 只上传 `./docs`） | push 到 `master` 且改动命中 `docs/**` | `https://<owner>.github.io/maple-strike/` |

> push 代码 ≠ 线上游戏更新。仓库里推的是源码，线上跑的是托管应用；**游戏本体只能走应用托管发版**，GitHub Pages 那条流水线碰不到 `index.html` / `src/` / `server/`。

---

## 二、为什么链接不会变

发布不是「传一个文件夹到某个网址」，而是**覆盖一个已经存在的应用**。应用的身份是 `appId`，不是路径、不是域名、也不是每次重新生成：

| 东西 | 作用 |
| --- | --- |
| 项目根下的 `.<appId>.genie`（隐藏文件） | 写着 `appId` / `name` / `localDir` / `appType` / `entryHtml`。**发布工具靠它认出「这是哪个应用」** |
| `.workbuddy/applications.yaml` | 本地登记表：应用名 → `appId` |
| 域名 `blacksite-07-fps.app.workbuddy.host` + `sharecode=NVELN74NY2` | 都挂在这个 `appId` 上，覆盖发布时原样复用，不会重新分配。注意 **`sharecode` 只是链接的访问口令，不是应用身份** |

所以规则只有一条：

> **只要这两处 `appId` 跟着项目走、并且登录同一个 WorkBuddy 账号，换任何电脑、任何目录、隔多久，发布都是覆盖同一个应用，链接一模一样。**

反过来说：**丢了这两个文件，就等于丢了这条链接**。工具认不出旧应用，会当成新项目建一个新应用、给一条全新链接，旧链接内容停在旧版本。这不是可以事后补救的事情，只能重新分享新链接。

> ⚠️ **本项目当前的真实状态（2026-12-11 实测后更新）**：这个目录原本**没有** `.<appId>.genie`（当年是从别的目录发布的）。实测直接发版的结果是：平台**新建**了一个应用，新链接为 `blacksite-07-fps-07637.app.workbuddy.host`，并把这个目录认领给了新应用；旧链接 `blacksite-07-fps` 原样保留、内容停在旧版本。
>
> 也就是说，**现在发版更新的是新链接，不是旧链接**。要恢复「发版更新旧链接」，必须按第七节把绑定换回旧 `appId`。

---

## 三、本项目的固定发布参数

这些值写死，不要每次重新总结（否则容易漂）：

| 项 | 值 | 说明 |
| --- | --- | --- |
| 发布目录 | 项目根目录 | 上传的是整个目录，`.git` / `node_modules` 自动排除 |
| 运行时 `language` | `node` | Node.js ≥ 18；`package.json` 无 `dependencies`，`installCmd` 可留空 |
| 启动命令 `startCmd` | `node server/standalone.mjs`（即 `npm start`） | 必须监听 `$PORT` 且绑定 `0.0.0.0` —— `standalone.mjs` 已满足 |
| 端口 | 平台注入的 `PORT` | 本地默认 3107，**不要写死** |
| 应用名 `appName` | 枫击 MapleStrike | 只在首次创建时生效，之后保持不变 |
| 域名前缀 `domainPrefix` | `blacksite-07-fps` | 只对新建应用生效；已存在的应用忽略该值，链接不变 |
| 入口 `entryHtml` | 无 | node 服务的入口是 HTTP 根 `/`，不是某个 html 文件 |

发版时应当传：`directory=<项目根>`、`language=node`、`startCmd=node server/standalone.mjs`、`appName=枫击 MapleStrike`、`domainPrefix=blacksite-07-fps`、`userAskedToPublish=true`。

---

## 四、日常发版（代码已经改完）

```bash
# 1. 语法自检（改过服务端/引擎才需要）
node --check server/standalone.mjs && node --check server/agent-gateway.mjs && node --check src/main.js

# 2. 协议与引擎验收（改过网关、对决、武器数值时必须跑）
npm run verify:fastpath
npm run verify:protocol   # Agent 纯 GET 协议 38 项
npm run verify:duel       # 1v1 权威裁决 48 项
# 改过 UI / 大厅 / 观战 / 移动端，再补：
#   npm run verify:lobby / verify:spectate / verify:mobile

# 3. 本地起服务看一眼
npm start
#   http://localhost:3107        游戏
#   http://localhost:3107/agent  Agent 接入说明

# 4. 清掉不该上传的临时产物（上传的是整个目录）
rm -f _diag*.cjs
#   .data/replays/ 是本地录像存档，别把大文件传上去
```

然后**明确对我说一句「发版覆盖线上」**。发布工具要求「本轮对话里用户明确说要发版」，否则会拒绝覆盖线上链接——这不是可以让我替你猜的事。

---

## 五、发版后必须核一遍线上

### 5.1 一条命令跑完整链路（首选）

```bash
npm run verify:live
# 等价于：node scripts/verify-live.mjs "https://blacksite-07-fps.app.workbuddy.host/?sharecode=NVELN74NY2"
```

该脚本模拟「无 Cookie 的外部 Agent」，覆盖静态资源、`/agent` 说明、纯 GET 完整对局闭环、观战回放链接。**全 PASS 才算发对**，全 PASS 之外的任何 FAIL 都当作没发成功。

### 5.2 手工抽查关键资源

```bash
S=NVELN74NY2; B=https://blacksite-07-fps.app.workbuddy.host
for f in index.html src/main.js src/world.js src/duel/duel-driver.js docs/assets/wxMp.png; do
  printf "%-30s " "$f"; curl -s -o /dev/null -w "%{http_code}\n" --max-time 20 "$B/$f?sharecode=$S"
done
curl -s -o /dev/null -w "agent  %{http_code}\n" "$B/agent?sharecode=$S"
curl -s -o /dev/null -w "rooms  %{http_code}\n" "$B/api/lobby/rooms?sharecode=$S"
```

全部 `200` 才算发对；任何一条不是 200，就是有文件没上传或路径写错。

### 5.3 浏览器冒烟清单

| 检查项 | 期望 |
| --- | --- |
| 首屏 | 3D 场景出图、HUD 正常、无 WebGL 报错 |
| 大厅 / 速配 | 房间列表有返回，速配能进对局 |
| `/agent` | 说明页与协议 JSON 正常（`section07.agent.v1`） |
| 观战 `/g/<id>` | 能进公开观战并回放 |
| 对决 WebSocket | `/ws/duel/<id>` 能连、位姿持续刷新 |
| 手机 390px | 横竖屏无横向溢出，触控按钮可点 |
| 控制台 | 零 JS 报错、零 4xx |

### 5.4 不带 sharecode 返回 403 是正常的

直接访问 `https://blacksite-07-fps.app.workbuddy.host/`（不带 `?sharecode=`）会被鉴权挡掉。这是分享链接机制，不是故障；页面内部已自动带上分享码，不要手改。

---

## 六、换电脑 / 换目录怎么搬

### 必须一起搬走的东西

```
maple-strike/
├── .<appId>.genie            ← 隐藏文件，一定要带（见第七节：本机当前缺失）
├── .workbuddy/
│   └── applications.yaml     ← 一定要带
├── index.html  package.json  DEPLOY.md
├── src/  vendor/  docs/  server/  scripts/
└── .github/                  ← 只影响官网 Pages，可带
```

### 搬家的正确姿势

1. **整目录拷贝**，不要手动新建文件夹再拖可见文件——Windows 资源管理器默认不显示点开头的文件，最容易漏掉 `.<appId>.genie`。

   ```bash
   robocopy "E:\project\maple\maple-strike" "D:\work\maple-strike" /E /COPYALL
   ```

   或者把整个目录压成 zip 再解压（zip 会保留隐藏文件）。

2. **注意：这两个文件不在 Git 里。** 仓库的 `.git/info/exclude` 里有一行 `/*`（只放行 `tmr.yml`），所以 `.<appId>.genie` 与 `.workbuddy/` 从来不会被追踪。`git clone` 只能拿到源码，**拿不到绑定** —— 换机器必须手工搬这两个。

3. 拷完在新机器上先自检：

   ```bash
   cd <新目录> && ls -a | grep -E '^\.wbapp_|^\.workbuddy'
   cat .<appId>.genie
   ```

4. `.genie` 里的 `localDir` 是旧机器的绝对路径，改成新路径（**只改 `localDir`，`appId` 一个字都不能动**）：

   ```yaml
   appId: wbapp_XXXXXXXX          # 不动
   name: 枫击 MapleStrike
   localDir: D:\work\maple-strike # ← 只改这一行
   appType: web
   entryHtml: index.html
   ```

5. 登录**同一个 WorkBuddy 账号**再发版。发布权限绑在账号上，换机器用了别的账号会直接报错（`SITES_ACCOUNT_MISMATCH`）。

6. 建议新机器仍放在 `E:\project\maple\maple-strike`：路径一致时，工具的目录识别、相对路径、`localDir` 都不用动，最省事。

### 换机器后先做一次自检

```bash
node --check server/standalone.mjs
PORT=8899 node server/standalone.mjs
# 浏览器打开 http://127.0.0.1:8899 与 http://127.0.0.1:8899/agent
npm run verify:fastpath
```

首屏能出图、`/agent` 有协议 JSON，说明代码与依赖齐全（本项目零第三方运行时依赖，不需要 `npm install`）。

---

## 七、绑定丢了怎么补（含 2026-12-11 实测结论）

### 7.1 实测：绑定丢了之后发版会发生什么

2026-12-11 在本项目实测（目录里没有绑定文件，直接发版）：

| 结果 | 值 |
| --- | --- |
| 平台行为 | **新建了一个应用**，没有按域名/应用名找回旧应用 |
| 新链接 | `https://blacksite-07-fps-07637.app.workbuddy.host/?sharecode=<新 sharecode>` |
| 新 appId | `wbapp_ET9KGzPXoaZ1Xp4eoZ2HZh` |
| 旧链接 | 原样保留，内容停在旧版本（没被破坏，但也不会再更新） |
| 目录绑定 | 已被写回成新应用：`.wbapp_ET9KGzPXoaZ1Xp4eoZ2HZh.genie` + `.workbuddy/applications.yaml` |

结论：**一个目录只能绑定一个应用；一旦被新应用认领，之后的发版都会发到新链接上。** 所以「绑定丢了别盲发」这条不是谨慎过度——盲发的代价就是多一条必须维护的链接。

### 7.2 想恢复「发版更新旧链接」：换绑三步

1. 打开 **设置 → 数据管理 → 应用**，会看到两条「枫击 MapleStrike」：
   - 链接是 `blacksite-07-fps.app.workbuddy.host`（**不带** `-07637`）→ 旧应用，要救的就是它；
   - 链接带 `-07637` → 刚才新建的那个，收尾时要删掉。

2. 抄下**旧应用**的 `appId`（`wbapp_` 开头）。**`sharecode` 不是 `appId`**：sharecode 只是链接的访问口令，`appId` 才是应用身份，两者不能互相替代。面板若看不到 ID，就在面板里对旧应用发起一次「发布」并指向本项目目录，让它自己回写绑定。

3. 在项目根换绑（**一个目录只能有一个 `.genie`**，先删新的再写旧的）：

   ```bash
   cd E:/project/maple/maple-strike
   rm -f .wbapp_ET9KGzPXoaZ1Xp4eoZ2HZh.genie

   # 文件名换成 .<旧appId>.genie
   printf 'appId: wbapp_<旧appId>\nname: 枫击 MapleStrike\nlocalDir: E:\\project\\maple\\maple-strike\nappType: web\n' > .wbapp_<旧appId>.genie

   printf 'applications:\n  - name: 枫击 MapleStrike\n    locator: wbapp_<旧appId>\n' > .workbuddy/applications.yaml
   ```

   字段照抄工具自己写回的样子即可（`appId` / `name` / `localDir` / `appType`），**node 服务不要加 `entryHtml`**。

4. 发一次版，返回的 `shareLink` 必须仍是 `https://blacksite-07-fps.app.workbuddy.host/?sharecode=NVELN74NY2`。确认后，去面板把 `-07637` 那个新应用删掉/下线。

### 7.3 如果拿不到旧 appId

那就只能改用新链接作为正式地址，需要同步改：

- `ai-game-box/data/games.js` 第 276 条（枫击 MapleStrike）的「试玩」链接，改完要 `node tools/build-api.mjs` 重建 `api/`；
- 本仓库 `README.md` / `DEPLOY.md` 里的线上地址；
- 通知已经拿到旧链接的人。

拿不到 `appId` 时**不要猜、不要再盲发**——每盲发一次就多一个应用。

---

## 八、已知的坑

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 发版后是一条新链接，旧链接没更新 | 漏搬 `.<appId>.genie`，工具当成新项目 | 旧链接无法迁回；按第七节补绑定后重发 |
| 线上 404，本地一切正常 | 静态白名单只放行 `index.html` / `src/**` / `vendor/**` / `docs/assets/**` | 新素材必须放进这三个目录之一，`server/standalone.mjs` 里可查白名单 |
| `/agent`、`/api`、`/ws` 全 404 或 502 | 被当成纯静态站发布（`python -m http.server`），网关代理没了 | 必须以 node 服务发布：`node server/standalone.mjs` |
| 线上白屏、控制台 404 | 文件没写完就发版，或漏传 `src/` | 确认落盘再发；按 5.2 逐条查 |
| WebSocket 连不上 | 反向代理没转发 `upgrade` | `standalone.mjs` 已代理 upgrade；客户端用同源 `wss`，不要自己拼端口 |
| 发布被拒，提示需要确认 | 工具要求本轮对话明确说要发版 | 再说一次「发版覆盖线上」 |
| 不带 `?sharecode=` 返回 403 | 分享链接鉴权 | 正常，不是故障 |
| 换机器发版报 `SITES_ACCOUNT_MISMATCH` | 登录了另一个 WorkBuddy 账号 | 换回原账号 |

---

## 九、绝对不能做的事

- **不要手拼域名或 sharecode**，一切以发布工具返回的 `shareLink` 为准（域名冲突会自动加数字后缀，拼不出来）。
- **不要改或删 `.<appId>.genie`、`.workbuddy/applications.yaml` 里的 `appId`。**
- **不要在别的目录、别的账号上"重新创建"一个应用**再把新链接发出去——内容和旧链接就彻底分叉了。
- **不要用静态方式发布本项目**：会丢掉 `/agent`、`/g`、`/api`、`/ws`，Agent 接入与观战全部失效。
- **不要把 `node_modules/`、`.git/`、`.data/replays/`、截图、`_diag*.cjs` 留在目录里发版**（上传的是整个目录）。
- **不要为了"能发出去"去写死端口、改技术栈、删数据。**

---

## 十、版本记录

| 日期 | 内容 |
| --- | --- |
| 2026-12-11 | 建立发版手册：两条通道、appId 绑定机制、固定发布参数、线上核验、换机迁移、绑定补回、故障表 |
| 2026-12-11 | 实测「绑定丢失后发版」：平台新建应用 `-07637`、旧链接不受影响；补齐第七节的换绑步骤与两条路线 |
