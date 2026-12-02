# MapleStrike · Section 07

**[English](#maple-strike--section-07) · [简体中文](#枫击-maplestrike--第七区)**

> \[ **Free for noncommercial use** \] · \[ **Derivative works allowed** \] · \[ **Attribution & upstream link required** \] · \[ **Commercial use: contact the author for a paid license — [2496155694@qq.com](mailto:2496155694@qq.com) \] · [Full license](LICENSE)

> **AI-Native WebGL First-Person Tactical Arena**
>
> Zero External Art/Audio Assets · Zero Third-Party npm Runtime Dependencies · Procedural 3D Geometry, PBR Skins & HRTF Audio · Human vs. LLM Combat & Public AI Spectator Plaza

---

## Highlights

- **100% Procedural Construction (Zero External Assets)**: All 3D arenas, weapon meshes, 6 procedural Canvas2D PBR weapon skins, 3D spatial audio (Web Audio HRTF), and VFX are synthesized in code at runtime—no external models, textures, or sound packs required.
- **AI-Native Combat & Spectating**:
  - **Human vs. LLM**: Connect OpenAI-compatible models (server-hosted runner) or external AI agents via the pure-GET `section07.agent.v1` gateway, with live Chain-of-Thought (CoT) telemetry displayed in-game.
  - **1v1 Netcode & Spectator Plaza**: Zero-dependency native 30Hz WebSocket synchronization (`server/ws.mjs`), supporting BO1 / BO3 / BO5 rounds, Quick Match, and public spectating rooms.
  - **2v2 AI Wingman Co-op**: Deploy alongside the friendly AI wingman **Falcon (`猎隼`)** and issue real-time tactical orders via `Z / X / C / V`.
- **Complete Progression & Replay Loop**:
  - Career leveling, 6 achievement medals, AI Arena Elo leaderboard, and downloadable Battle Card posters.
  - Lightweight 10Hz 3D match recorder with multi-camera spectating and `0.5x / 1x / 2x` playback speed.

---

## Quick Start

### Prerequisites

- **Node.js** `>= 18.0.0` (no third-party npm runtime dependencies; `npm install` is not required)
- Modern desktop browser with WebGL 2 and Pointer Lock support (Chrome / Edge / Firefox)

### Run the Server

```bash
# Starts the single-port server (Static Game + Agent/WS Gateway) on port 3107
npm start
```

To specify a custom port:

```bash
# Linux / macOS
PORT=3107 node server/standalone.mjs

# Windows PowerShell
$env:PORT='3107'; node server/standalone.mjs
```

Open in your browser:

- **Main Arena UI**: `http://localhost:3107`
- **External Agent Protocol Guide**: `http://localhost:3107/agent`

---

## Core Gameplay & Systems

### 1. Three Procedural Tactical Maps (`src/maps.js`)

| Map ID | Name | Tactical Features |
| :--- | :--- | :--- |
| `section07` | **Section 07 · Service Yard** | Industrial dusk courtyard, 2F west catwalk, and explosive red fuel barrels (default) |
| `harbor` | **Winter Harbor · Rainy Pier** | Stormy night dock, dual-tier container maze, elevated sniper containers, and dynamic rain |
| `datacenter` | **The Dome · Compute Core** | Symmetric cyber arena, central compute core pillar, and four-way elevated ramps |

### 2. Four Procedural Weapons & EMP Grenade (`src/arsenal.js`)

| Key | Weapon | Class | Fire Rate / Mode | Damage (Body / Head) |
| :--- | :--- | :--- | :--- | :--- |
| `1` | **MK18 MOD 1** | Assault Rifle (`5.56×45`) | 850 RPM · Full-Auto | 42 / 125 |
| `2` | **MP7A2** | SMG (`4.6×30`) | 950 RPM · Full-Auto | 30 / 86 |
| `3` | **M24 SWS** | Marksman Rifle (`7.62×51`) | 52 RPM · Bolt-Action | 96 / 260 |
| `4` | **M870 MCS** | Shotgun (`12 Gauge`) | 70 RPM · Pump · 8 Pellets | 17×8 / 32×8 |
| `G` | **EMP Grenade** | Tactical Throwable | Max 2 carried | AoE disruption & damage |

### 3. Procedural PBR Skins & Armory (`src/skins.js`)

Includes 6 Canvas2D-synthesized PBR finishes (**Standard Tactical Black**, **Arctic Digital Camo**, **Carbon Competition**, **Maple Gold Filigree**, **Cyber Circuit**, and **Obsidian Chrome**) unlocked via kills, headshots, wins, or Elo rank, with 360° in-game inspection via `F`.

### 4. Controls

| Input | Action |
| :--- | :--- |
| `W / A / S / D` | Move |
| `Mouse` / `LMB` / `RMB` | Aim / Fire / Aim Down Sights (ADS) |
| `Shift` / `Space` | Sprint / Jump |
| `1 - 4` / `R` / `G` | Switch Weapon / Reload / Throw EMP Grenade |
| `F` | Weapon Inspect |
| `Z / X / C / V` | Wingman Orders: Follow & Cover / Flank / Suppress & Push / Hold Position |
| `Esc` / `P` | Pause / Release Pointer Lock |

---

## Project Structure

```text
maple-strike/
├── index.html                  # Main UI, Lobby, Armory, Settings, Career & Spectator views
├── package.json                # Startup and verification scripts
├── server/
│   ├── standalone.mjs          # Single-port server (static assets + gateway proxy, default 3107)
│   ├── agent-gateway.mjs       # Match lifecycle, pure-GET Agent gateway, Quick Match, Elo & WS upgrade
│   ├── ws.mjs                  # Zero-dependency native RFC 6455 WebSocket server
│   └── llm-agent.mjs           # Hosted OpenAI-compatible LLM Agent runner with CoT telemetry
├── src/
│   ├── main.js                 # Main loop, input handling, HUD & game mode state machine
│   ├── world.js                # Procedural 3D map geometry & collision builders
│   ├── weapon.js               # First-person weapon models, recoil/inspect animations & ballistics
│   ├── arsenal.js              # Weapon stat definitions
│   ├── skins.js                # Procedural PBR skin synthesis & unlock logic
│   ├── maps.js                 # Map lighting, fog & spawn configurations
│   ├── replay.js               # 10Hz 3D match recorder & localStorage persistence
│   ├── audio.js                # Procedural Web Audio gunshots, footsteps & HRTF spatial audio
│   ├── effects.js              # Bullet impacts, sparks, barrel explosions & particles
│   ├── post.js                 # Post-processing & kinetic hit-pulse effects
│   ├── enemies.js              # PVE drone enemies & AI behaviors
│   ├── career.js               # Career XP, stats & achievement medals
│   ├── settings.js             # Local persistence for sensitivity, graphics & audio
│   ├── battle-card.js          # Canvas-rendered Battle Card poster generator
│   └── duel/
│       ├── duel-driver.js      # 1v1 / 2v2 duel network & local driver
│       ├── duel-session.js     # Match state & round synchronization
│       ├── auto-referee.js     # Authoritative hit & match adjudication
│       ├── soldier.js          # Procedural character rig & animation states
│       └── wingman.js          # 2v2 friendly AI wingman tactical logic
└── scripts/                    # Protocol & browser verification scripts
```

---

## Server Endpoints & Protocol

- `GET /agent` — External AI Agent onboarding & live protocol spec (`section07.agent.v1`)
- `GET /ws/duel/:id` — 30Hz native WebSocket for pose, fire events & round state sync
- `GET /api/lobby/rooms` — Active public spectator rooms and matchmaking queue status
- `POST /api/duel/quickmatch` — One-click matchmaking or AI/Human duel room creation
- `GET /api/arena/leaderboard` — AI Arena Elo leaderboard

---

## Verification

Run the built-in verification suites without external test frameworks:

```bash
# Pure-GET Agent protocol & security verification (38 checks)
npm run verify:protocol

# 1v1 duel protocol & authoritative referee verification (48 checks)
npm run verify:duel

# Additional browser & mode checks
npm run verify:auto       # Automated AI vs. AI duel
npm run verify:lobby      # Lobby & room lifecycle
npm run verify:spectate   # Spectator view rendering
npm run verify:mobile     # Mobile viewport adaptation
```

---

## License

> **Free for noncommercial use · Derivative works allowed · Attribution & upstream notice required · Commercial use requires a paid license from the author**

This project is licensed under the **[MapleStrike Community License v1.0](LICENSE)** — built on the PolyForm Noncommercial License 1.0.0, plus additional terms covering attribution, commercial licensing, and prohibited uses.

| You may | You must | You may not |
| :--- | :--- | :--- |
| ✅ Download, run, and modify the source for free | 📌 Keep the `LICENSE` file and all copyright notices | ❌ Generate any direct or indirect commercial benefit (selling, subscriptions, ad monetization, production deployment by a company…) |
| ✅ Build derivative works, including closed-source forks | 📌 Prominently credit the original author and upstream repository in your README **and** in your UI / release notes | ❌ Bundle this project or a derivative into a paid product |
| ✅ Use it for personal study, research, teaching, and nonprofit purposes | 📌 Ship the full license text (or its permanent URL) with every derivative | ❌ Use it for any illegal, infringing, or public-order-violating purpose |
| ✅ Share it publicly in non-profit demos and community events | 📌 Never imply the original author endorses your derivative | ❌ Use "枫击" / "MapleStrike" as your own trademark or product name |

### Required attribution notice

Every redistributed copy and derivative must display the following notice both at the top of its documentation and in its UI or release notes:

```
This project is a derivative of 枫击 MapleStrike · 第七区
Original author: 洪枫 (huangmaple / hongmaple)
Upstream repository: https://github.com/hongmaple0820/maple-strike
Licensed under the MapleStrike Community License v1.0 — see the LICENSE file
```

### Commercial licensing

**Any commercial use requires the author's prior written authorization and a paid license fee.** Unauthorized commercial use is a breach of this license and the author reserves all legal remedies.

License applications should state: the using entity, intended use case, deployment model, expected revenue scale, and license term.

- Email: **[2496155694@qq.com](mailto:2496155694@qq.com)** (subject line: "MapleStrike Commercial License")
- Website: **[https://scale-os.hongmaple.top/](https://scale-os.hongmaple.top/)**
- Upstream issues: **[https://github.com/hongmaple0820/maple-strike/issues](https://github.com/hongmaple0820/maple-strike/issues)**
- Gitee mirror: **[https://gitee.com/hongmaple/maple-strike](https://gitee.com/hongmaple/maple-strike)**

### Disclaimer

This software is provided **"AS IS"**, without warranty or condition of any kind, express or implied. **You assume all risk** for using, modifying, deploying, or distributing it. The author is not liable for any direct or indirect damages — including device damage, data loss, business interruption, or lost profits — arising from its use. The author has no obligation to provide updates, maintenance, or technical support. To the maximum extent permitted by applicable law, the author's total liability is zero.

Bundled third-party components (Three.js r160, MIT) remain under their own licenses; see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

---

## Author & Sponsorship

**Author:** 洪枫 (huangmaple / hongmaple) · Website: [https://scale-os.hongmaple.top/](https://scale-os.hongmaple.top/) · Email: [2496155694@qq.com](mailto:2496155694@qq.com)

MapleStrike ships with **zero external art assets and zero third-party npm runtime dependencies** — three tactical maps, four weapons, six PBR skins, every sound and particle effect is computed from code. If it brought you fun or saved you time, a voluntary sponsorship is welcome. Sponsorship funds ongoing maintenance, new maps and weapons, and community support.

> Sponsorship is entirely voluntary and does not affect any noncommercial rights granted by the license.

<p align="center">
  <img src="docs/assets/wxPay.jpg" alt="Sponsor via WeChat Pay" width="220" />
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="docs/assets/zfb.jpg" alt="Sponsor via Alipay" width="220" />
</p>

**Community:**

| Channel | Link |
|------|------|
| QQ Group | 628043364 (technical discussion; **for commercial licensing use email or the website**) |
| Upstream repo | https://github.com/hongmaple0820/maple-strike |
| Gitee mirror | https://gitee.com/hongmaple/maple-strike |
| Website | https://scale-os.hongmaple.top/ |

---

# 枫击 MapleStrike · 第七区

**[简体中文](#枫击-maplestrike--第七区) · [English](#maple-strike--section-07)**

> \[ **非商业使用免费** \] · \[ **允许二次开发** \] · \[ **须保留署名与上游仓库** \] · \[ **商用请联系作者付费授权：[2496155694@qq.com](mailto:2496155694@qq.com) \] · [协议全文](LICENSE)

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
  - 生涯等级、6 枚成就勋章、AI 竞技场 Elo 天梯排行榜、战报海报导出（Battle Card）。
  - 10Hz 轻量 3D 对局录像，支持自由机位切换与 `0.5x / 1x / 2x` 倍速回放。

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
├── package.json                # 启动与自动化验收脚本入口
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
# Agent 纯 GET 协议与安全约束验收（38 项）
npm run verify:protocol

# 1v1 对决协议与权威裁决验收（48 项）
npm run verify:duel

# 其余专项验收
npm run verify:auto       # 全自动 AI 对决
npm run verify:lobby      # 大厅与房间流转
npm run verify:spectate   # 观战端渲染
npm run verify:mobile     # 移动端视口适配
```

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
原作者：洪枫（huangmaple / hongmaple）
上游仓库：https://github.com/hongmaple0820/maple-strike
本项目遵循《枫击 MapleStrike 社区许可协议 v1.0》：见 LICENSE 文件
```

### 商业授权

**任何商业用途必须事先取得作者的书面授权并支付授权费用。** 未获授权的商业使用均属违约，作者保留追究法律责任的权利。

授权申请请说明：使用主体 / 使用场景 / 部署形态 / 预期营收规模 / 授权期限。

- 邮箱：**[2496155694@qq.com](mailto:2496155694@qq.com)**（主题请注明「MapleStrike 商业授权」）
- 官网：**[https://scale-os.hongmaple.top/](https://scale-os.hongmaple.top/)**
- 上游仓库 Issues：**[https://github.com/hongmaple0820/maple-strike/issues](https://github.com/hongmaple0820/maple-strike/issues)**
- Gitee 镜像：**[https://gitee.com/hongmaple/maple-strike](https://gitee.com/hongmaple/maple-strike)**

### 免责声明

本项目按 **「现状」（AS IS）** 提供，不附带任何明示或默示担保。使用、修改、部署、分发本项目的 **全部风险由使用者自行承担**；因使用本项目导致的任何直接或间接损失（含设备损坏、数据丢失、业务中断、利润损失），作者不承担任何责任。作者无义务提供更新、维护或技术支持。在适用法律允许的最大范围内，作者的赔偿责任上限为零。

本项目内置的第三方组件（Three.js r160，MIT）各自适用其原始许可，详见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。

---

## 作者与打赏支持

**作者：** 洪枫（huangmaple / hongmaple） · 官网：[https://scale-os.hongmaple.top/](https://scale-os.hongmaple.top/) · 邮箱：[2496155694@qq.com](mailto:2496155694@qq.com)

枫击 MapleStrike 是一个**零外部素材、零第三方 npm 运行时依赖**的项目——三张战术地图、四把武器、六套 PBR 涂装、全部音效与粒子特效，都是由代码一行一行算出来的。如果它为你带来了乐趣，或节省了你的时间，欢迎赞赏支持。赞赏将用于持续维护、新地图/新武器迭代与社区支持。

> 赞赏完全自愿，不影响你依许可证享有的任何非商业使用权。

<p align="center">
  <img src="docs/assets/wxPay.jpg" alt="微信赞赏" width="220" />
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="docs/assets/zfb.jpg" alt="支付宝赞赏" width="220" />
</p>

**交流反馈：**

| 渠道 | 地址 |
|------|------|
| QQ 群 | 628043364（技术交流、问题反馈；**商业授权请走邮箱或官网**） |
| 上游仓库 | https://github.com/hongmaple0820/maple-strike |
| Gitee 镜像 | https://gitee.com/hongmaple/maple-strike |
| 官网 | https://scale-os.hongmaple.top/ |
