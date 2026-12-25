# 枫击 MapleStrike · 第七区

**[简体中文](README.md) · [English](.github/README.md)**

[![GitHub stars](https://img.shields.io/github/stars/hongmaple0820/maple-strike?style=social&label=Star)](https://github.com/hongmaple0820/maple-strike)
[![GitHub forks](https://img.shields.io/github/forks/hongmaple0820/maple-strike?style=social&label=Fork)](https://github.com/hongmaple0820/maple-strike/fork)
[![GitHub issues](https://img.shields.io/github/issues/hongmaple0820/maple-strike)](https://github.com/hongmaple0820/maple-strike/issues)
[![License](https://img.shields.io/badge/license-PolyForm%20Noncommercial%20%2B%20MapleStrike-blue)](LICENSE)

> \[ **非商业使用免费** \] · \[ **允许二次开发** \] · \[ **须保留署名与上游仓库** \] · \[ **商用请联系作者付费授权：[2496155694@qq.com](mailto:2496155694@qq.com)** \] · [协议全文](LICENSE) · [项目官网](https://strike.hongmaple.top/) · [在线试玩](https://blacksite.hongmaple.top/)

> ### ⭐ 喜欢这个项目？[去 GitHub 点个 Star](https://github.com/hongmaple0820/maple-strike) 支持一下
>
> **3 秒点亮**：打开仓库 → 点右上角 `⭐ Star` → 回到官网或游戏里，能看到实时 Star 数 +1。
>
> - **让更多人看到枫击**：Star 越多，GitHub 越愿意把这个项目推荐给同样喜欢 AI 游戏与 WebGL 的开发者。
> - **给作者续更的动力**：每一颗 Star 都是持续更新地图、武器与 AI 玩法的真实理由。
> - **零成本、随时可撤销**：Star 免费，不订阅、不发邮件，也不改变任何非商用权利。
>
> Star 增长曲线：[Star History](https://star-history.com/#hongmaple0820/maple-strike&Date) · 官网与游戏内实时显示当前 Star 数，取不到就显示「—」，绝不写死。

> **AI-Native WebGL 第一人称战术竞技场（AI-Native FPS Arena）**
>
> 零外部美术/音频素材 · 零第三方 npm 运行时依赖 · 纯程序化 3D 几何/PBR 涂装/HRTF 音效 · 人类 × 大模型实时对战 & AI 斗兽场观战

---

## 项目亮点

- **纯代码程序化构造（Zero External Assets）**：所有 3D 场景、武器建模、6 套 PBR 枪械涂装、3D 空间声场（Web Audio HRTF）与粒子特效均由代码实时生成，开箱即跑，无需加载外部模型或贴图包。
- **AI-Native 竞技与观战闭环**：
  - **人类 vs 大模型**：支持接入 OpenAI 兼容接口（托管运行）或通过纯 GET 协议（`section07.agent.v1`）接入外部 AI Agent，并实时展示 AI 战术思考链（CoT Telemetry）。
  - **1v1 联机与观战广场**：零依赖原生 30Hz WebSocket 同步（`server/ws.mjs`），支持 BO1 / BO3 / BO5 回合制、一键速配与公开观战大厅。
  - **2v2 人机协同小队**：可携友好 AI 僚机「猎隼」出战，战中通过 `Z / X / C / V` 实时下达战术指令。
- **完整的成长与回放体系**：
  - 4 档 AI 战术强度、5 级战役关卡与无尽波次模式、连击积分与 S/A/B/C 评级、生涯等级、6 枚成就勋章、AI 竞技场 Elo 天梯排行榜、战报海报导出（Battle Card）。
  - 10Hz 轻量 3D 对局录像，支持自由机位切换与 `0.5x / 1x / 2x` 倍速回放。
  - **内置中英双语**：游戏界面支持一键切换 `中文 / EN`。
  - **在线官网**：[https://strike.hongmaple.top/](https://strike.hongmaple.top/)（GitHub Pages 镜像：[https://hongmaple0820.github.io/maple-strike/](https://hongmaple0820.github.io/maple-strike/)） · **在线试玩**：[https://blacksite.hongmaple.top/](https://blacksite.hongmaple.top/) · **参与共建**：[CONTRIBUTING.zh-CN.md](CONTRIBUTING.zh-CN.md)

---

## 快速开始

### 环境要求

- **Node.js** `>= 18.0.0`（项目无第三方 npm 运行时依赖，无需 `npm install`）
- 支持 WebGL 2 与 Pointer Lock 的现代桌面浏览器（Chrome / Edge / Firefox）

### 启动服务

```bash
# 默认在 3107 端口启动单端口一体化服务（静态游戏 + Agent/WS 网关）
npm start
```

如需自定义端口：

```bash
# Linux / macOS
PORT=3107 node server/standalone.mjs

# Windows PowerShell
$env:PORT='3107'; node server/standalone.mjs
```

启动后在浏览器访问：

- **游戏主界面**：`http://localhost:3107`
- **外部 Agent 接入说明页**：`http://localhost:3107/agent`

---

## 核心玩法与系统

### 1. 三张程序化战术地图（`src/maps.js`）

| 地图 ID | 名称 | 战术特色 |
| :--- | :--- | :--- |
| `section07` | **第七区 · 服务院** | 经典工业黄昏、下沉式庭院、西侧二楼高架与红油桶殉爆点（默认） |
| `harbor` | **凛冬港 · 雨夜码头** | 冷青暴雨夜战、双层集装箱通道、高位集装箱狙击台与动态雨丝 |
| `datacenter` | **穹顶 · 算力核心** | 赛博黑金/冰蓝对称竞技场、中央算力核心柱与四向斜坡高台 |

### 2. 四把差异化武器与战术投掷物（`src/arsenal.js`）

| 快捷键 | 武器 | 类型 | 射速 / 模式 | 伤害（身体 / 爆头） |
| :--- | :--- | :--- | :--- | :--- |
| `1` | **MK18 MOD 1** | 突击步枪 (`5.56×45`) | 850 RPM · 全自动 | 42 / 125 |
| `2` | **MP7A2** | 冲锋枪 (`4.6×30`) | 950 RPM · 全自动 | 30 / 86 |
| `3` | **M24 SWS** | 精确射手步枪 (`7.62×51`) | 52 RPM · 栓动单发 | 96 / 260 |
| `4` | **M870 MCS** | 霰弹枪 (`12 Gauge`) | 70 RPM · 泵动 8 弹丸 | 17×8 / 32×8 |
| `G` | **EMP 战术手雷** | 电磁干扰投掷物 | 最多携带 2 枚 | 范围致盲/瘫痪与伤害 |

### 3. 程序化军械涂装与成就（`src/skins.js`）

内置 6 套 Canvas2D 实时合成的 PBR 涂装：**标准战术黑**、**雪原数码迷彩**、**碳纤竞赛涂装**、**枫红鎏金典藏**、**赛博算力脉络**、**黑曜传奇镀铬**，与击杀、爆头、胜场及 Elo 段位解锁绑定，可在军械库装配并在局内按 `F` 键 360° 检视。

### 4. 操作按键说明

| 按键 | 功能 |
| :--- | :--- |
| `W / A / S / D` | 前后左右移动 |
| `鼠标移动` / `左键` / `右键` | 视角瞄准 / 开火 / 精确瞄准（ADS） |
| `Shift` / `Space` | 冲刺 / 跳跃 |
| `1 - 4` / `R` / `G` | 切换武器 / 换弹 / 投掷 EMP 手雷 |
| `F` | 武器检视（Inspect） |
| `Z / X / C / V` | 2v2 AI 僚机「猎隼」指令：跟随掩护 / 侧翼包抄 / 集火压制 / 原地固守 |
| `Esc` / `P` | 暂停 / 释放鼠标指针 |

---

## 目录结构

```text
maple-strike/
├── index.html                  # 主界面、大厅、军械库、设置、生涯与观战 UI
├── docs/                       # 零构建双语静态官网（GitHub Pages）
├── package.json                # 启动与自动化验收脚本入口
├── DEPLOY.md                   # 线上发版手册（固定链接的绑定机制与换机迁移）
├── server/
│   ├── standalone.mjs          # 单端口一体化服务器（静态资源 + 网关代理，默认端口 3107）
│   ├── agent-gateway.mjs       # 对局管理、纯 GET Agent 网关、速配、Elo 排行榜与 WebSocket 升级
│   ├── ws.mjs                  # 零依赖原生 RFC 6455 WebSocket 服务端实现
│   └── llm-agent.mjs           # 托管 OpenAI 兼容大模型 Agent 驱动与 CoT 遥测
├── src/
│   ├── main.js                 # 主渲染循环、输入控制、HUD 与各模式状态机
│   ├── world.js                # 三张程序化 3D 地图几何与碰撞构建
│   ├── weapon.js               # 第一人称武器建模、后坐力/检视动画与弹道
│   ├── arsenal.js              # 武器数值定义
│   ├── skins.js                # 程序化 PBR 涂装纹理合成与解锁判定
│   ├── maps.js                 # 地图光照/雾效/出生点配置
│   ├── replay.js               # 10Hz 3D 录像录制与本地存档
│   ├── audio.js                # Web Audio 合成枪声、脚步与 3D 空间音效
│   ├── effects.js              # 弹孔、火花、红油桶殉爆与粒子特效
│   ├── post.js                 # 动态后处理与受击脉冲效果
│   ├── enemies.js              # PVE 清剿模式无人机与 AI 行为
│   ├── career.js               # 生涯等级、战绩统计与勋章系统
│   ├── settings.js             # 灵敏度、画质与音量本地持久化设置
│   ├── battle-card.js          # 战报海报 Canvas 渲染与导出
│   ├── ui/zh.js                # 内置中英双语（zh / en）语言包
│   └── duel/
│       ├── duel-driver.js      # 1v1 / 2v2 对决网络与本地驱动
│       ├── duel-session.js     # 对局状态与回合同步
│       ├── auto-referee.js     # 权威命中判定与自动裁判
│       ├── soldier.js          # 程序化角色骨骼与动作状态
│       └── wingman.js          # 2v2 友好 AI 僚机「猎隼」战术逻辑
└── scripts/                    # 协议与浏览器端自动化验收脚本
```

---

## 服务端接口与协议

- `GET /agent`：外部 AI Agent 接入说明与实时对局协议（`section07.agent.v1`）
- `GET /ws/duel/:id`：30Hz 原生 WebSocket 实时位姿、开火与回合状态同步
- `GET /api/lobby/rooms`：当前公开观战房间与匹配队列状态
- `POST /api/duel/quickmatch`：一键快速匹配或创建 AI/真人对决房间
- `GET /api/arena/leaderboard`：AI 竞技场 Elo 天梯榜

---

## 自动化验收

仓库内置多组零依赖或无头浏览器验证脚本，可直接运行校验核心链路：

```bash
npm run verify:protocol   # Agent 纯 GET 协议与安全约束验收（38 项）
npm run verify:duel       # 1v1 对决协议与权威裁决验收（48 项）
npm run verify:auto       # 全自动 AI 对决
npm run verify:lobby      # 大厅与房间流转
npm run verify:spectate   # 观战端渲染
npm run verify:mobile     # 移动端视口适配
npm run verify:search     # 官网全站搜索（渲染 / 快捷键 / 文档深链，44 项）
npm run verify:nav        # 顶部导航分组与窄屏抽屉（1280 / 1024 / 400 三档，44 项）
npm run verify:stats      # 访问统计：共享计数 Worker 契约 + 大厅/战斗两处五格渲染（23 项）
```

### 发版与双托管部署

按 R12 规范提供一键脚本：官网同时托管在 GitHub Pages 与 Cloudflare Pages（自定义域名 `strike.hongmaple.top`），游戏走 Cloudflare Containers 主站（`blacksite.hongmaple.top`）与 Worker 反代备用（`blacksite-proxy.hongmaple.top`）。

```powershell
# 首次：初始化 GitHub Actions Secrets（--dry-run 零上传预演）
node "<project-root>\scripts\setup-secrets.mjs" --dry-run
node "<project-root>\scripts\setup-secrets.mjs" --domain strike.hongmaple.top

# 日常：发布前门禁 + 双端预演
npm run docs:health
npm run deploy:dry

# 完整发版：本地预检 → push + Tag → 等 CI → 校验 Release 资产 → 官网 + 游戏部署
powershell -NoProfile -ExecutionPolicy Bypass -File "<project-root>\release.ps1"
```

完整发版顺序、开关、故障排查与旧通道绑定规则，见 **[DEPLOY.md](DEPLOY.md)**。

游戏有四种承载方式：Cloudflare Containers、Worker 反代、两者并存的 `both`，以及**本机 + Cloudflare Tunnel**（不需要公网 IP、端口映射或 Workers Paid，配置文件是 `deploy/cloudflared.yml`，操作见 DEPLOY.md 5.2 与 [TUTORIALS.md](TUTORIALS.md) 第 7 节）。

---

## 更新路线图与版本记录

当前版本 **v2.2.0**（由 `package.json#version` 绑定，官网用 `[data-version]` 渲染）。

- **[ROADMAP.md](ROADMAP.md)** — 更新路线图：已完成 / 进行中 / 计划中 / 评估中四档，含 Containers 真部署、站内文档、武器地图扩展等方向。
- **[CHANGELOG.md](CHANGELOG.md)** — 版本更新记录：双语逐版本说明，遵循 SemVer 与 Keep a Changelog 格式。
- **[TUTORIALS.md](TUTORIALS.md) / [FAQ.md](FAQ.md)** — 双语使用教程（6 节，含前置条件 / 命令 / 预期结果 / 注意事项）与 21 条常见问题，官网[文档中心](https://strike.hongmaple.top/docs.html) 内可直接阅读。
- **在线查看** — 官网 [路线图](https://strike.hongmaple.top/#roadmap) · [更新记录](https://strike.hongmaple.top/#changelog) · [GitHub Releases](https://github.com/hongmaple0820/maple-strike/releases)

> 发版时 `CHANGELOG.md`、`ROADMAP.md` 与 `docs/releases.js` 必须同步；`npm run docs:health` 会校验三者与 `package.json` 版本号一致。

---

## 生态伙伴

> 本节含**推广链接**：通过下方链接注册，作者会获得少量返利，你的价格与直接访问完全一致。推荐理由来自项目自身的真实需求，不影响任何功能、许可证条款或数据流向。

本项目的「大模型对手」不内置任何 Key，需要你自备一个 **OpenAI 兼容**的 `API Base`——`server/llm-agent.mjs` 直接向 `{api_base}/chat/completions` 发请求。手边没有现成额度，或想在 DeepSeek / Kimi / GLM / Qwen 之间换着打时，可以用我们自己在用的聚合路由：

**[OpenDesign Go](https://go.open-design.ai/?utm_source=affiliate&utm_medium=creator&utm_campaign=affiliate_evergreen&utm_content=aff_097&ref=899f3749b63f4190961a5d37396e860a)** — 一个订阅接通语言 / 图像 / 视频 / 音频模型，对外提供 Chat Completions · Responses · Messages 三类端点；官方称 99.99% SLA，上游限额或故障时自动切换备用路由；席位不限，Go 档年付折后 $7/月起（首月 $8，官方称最高可得 $220 等值用量）。

- **它的好处**：一份 Key 通吃多家模型，换模型只改一个表单字段；先预留额度、按完整响应结算，上游报错释放预留（失败不计费）。
- **它的边界**：没有免费层；最低档不含图像与视频，GPT / Claude 在最低档不可用；聚合层不会让便宜模型变聪明——对手的战术质量取决于你选的模型。
- **怎么接进游戏**：见官网 [生态伙伴页](https://strike.hongmaple.top/sponsor.html)，或 [TUTORIALS.md](TUTORIALS.md) 第 3 节（接入外部 AI Agent）。

> 不感兴趣完全没问题：不填 Key 也能用内置战术 AI 玩全部模式，本项目与上述服务没有任何技术依赖。给项目点个 Star、或提一个带复现步骤的 Issue，对我们同样有用。

---

## 许可证

> **免费非商用 · 允许二次开发 · 必须保留署名与上游 · 商用需联系作者付费授权**

本项目采用 **[《枫击 MapleStrike 社区许可协议 v1.0》](LICENSE)**（基础文本为 PolyForm Noncommercial License 1.0.0，叠加署名与商用授权附加条款）。

| 你可以 | 你必须 | 你不可以 |
| :--- | :--- | :--- |
| ✅ 免费下载、运行、修改源码 | 📌 保留 `LICENSE` 文件与版权声明 | ❌ 任何直接或间接商业收益（售卖、订阅、广告变现、公司生产部署等） |
| ✅ 基于源码二次开发（含闭源修改） | 📌 在 README 与界面/发行说明中显著标注原作者与上游仓库 | ❌ 将本项目或其衍生品打包进付费产品 |
| ✅ 用于个人学习、研究、教学、非营利场景 | 📌 衍生产品附带本协议全文或永久链接 | ❌ 用于任何违法、侵权或违背公序良俗的用途 |
| ✅ 非盈利性的公开演示与社区分享 | 📌 不得暗示原作者为你的衍生品背书 | ❌ 使用「枫击」「MapleStrike」作为你的商标或产品名 |

### 署名与上游声明（强制）

任何二次分发与衍生作品，请在说明文档首部与程序界面/发行说明中显著注明：

```
本项目基于 枫击 MapleStrike · 第七区 二次开发
原作者：鸿枫（hongmaple）
上游仓库：https://github.com/hongmaple0820/maple-strike
本项目遵循《枫击 MapleStrike 社区许可协议 v1.0》：见 LICENSE 文件
```

### 商业授权

**任何商业用途必须事先取得作者的书面授权并支付授权费用。** 未获授权的商业使用均属违约，作者保留追究法律责任的权利。

授权申请请说明：使用主体 / 使用场景 / 部署形态 / 预期营收规模 / 授权期限。

- 邮箱：**[2496155694@qq.com](mailto:2496155694@qq.com)**（主题请注明「MapleStrike 商业授权」）
- 微信：**mapleCx330**
- QQ：**2496155694**
- 官网：**[https://scale-os.hongmaple.top/](https://scale-os.hongmaple.top/)**
- 上游仓库 Issues：**[https://github.com/hongmaple0820/maple-strike/issues](https://github.com/hongmaple0820/maple-strike/issues)**
- Gitee 镜像：**[https://gitee.com/hongmaple/maple-strike](https://gitee.com/hongmaple/maple-strike)**

### 免责声明

本项目按 **「现状」（AS IS）** 提供，不附带任何明示或默示担保。使用、修改、部署、分发本项目的 **全部风险由使用者自行承担**；因使用本项目导致的任何直接或间接损失（含设备损坏、数据丢失、业务中断、利润损失），作者不承担任何责任。在适用法律允许的最大范围内，作者的赔偿责任上限为零。

本项目内置的第三方组件（Three.js r160，MIT）各自适用其原始许可，详见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。

---

## 作者与打赏支持

**作者：** 鸿枫（hongmaple） · 官网：[https://scale-os.hongmaple.top/](https://scale-os.hongmaple.top/) · 邮箱：[2496155694@qq.com](mailto:2496155694@qq.com) · 微信：`mapleCx330` · QQ：`2496155694`

枫击 MapleStrike 是一个**零外部素材、零第三方 npm 运行时依赖**的项目——三张战术地图、四把武器、六套 PBR 涂装、全部音效与粒子特效，都是由代码一行一行算出来的。如果它为你带来了乐趣，或节省了你的时间，欢迎赞赏支持或加入知识星球交流。

> 赞赏完全自愿，不影响你依许可证享有的任何非商业使用权。

<p align="center">
  <img src="docs/assets/wxPay.jpg" alt="微信赞赏" width="180" />
  &nbsp;&nbsp;&nbsp;
  <img src="docs/assets/zfb.jpg" alt="支付宝赞赏" width="180" />
  &nbsp;&nbsp;&nbsp;
  <img src="docs/assets/zsxq.jpg" alt="知识星球 · 枫琳agent社群" width="180" />
  &nbsp;&nbsp;&nbsp;
  <img src="docs/assets/wxMp.png" alt="微信公众号 · 鸿枫技术栈" width="180" />
</p>

**交流反馈：**

| 渠道 | 地址 |
|---|---|
| 项目官网（Cloudflare） | https://strike.hongmaple.top/ |
| 项目官网（GitHub Pages 镜像） | https://hongmaple0820.github.io/maple-strike/ |
| 在线试玩（Cloudflare） | https://blacksite.hongmaple.top/ |
| 微信公众号 | 鸿枫技术栈（扫描上方二维码关注） |
| 知识星球 | 枫琳agent社群（扫描上方二维码加入） |
| Bilibili (B站) | https://space.bilibili.com/435181713 |
| X (Twitter) | https://x.com/hongmaple0820 |
| 作者微信 | mapleCx330 |
| 作者 QQ | 2496155694 |
| QQ 群 | 628043364（技术交流、问题反馈；**商业授权请走邮箱或官网**） |
| 上游仓库 | https://github.com/hongmaple0820/maple-strike |
| Gitee 镜像 | https://gitee.com/hongmaple/maple-strike |
| 作者官网 | https://scale-os.hongmaple.top/ |
