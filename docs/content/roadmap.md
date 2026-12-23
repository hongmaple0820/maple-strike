# 更新路线图 · Roadmap

枫击 MapleStrike · 第七区 — 公开路线图（双语）。
状态标记：`已完成` / `进行中` / `计划中` / `评估中`。路线图会随版本推进调整，最新变更见 [CHANGELOG.md](CHANGELOG.md)。

官网「路线图」区块读 `docs/releases.js` 中的 `roadmap` 数据，本文件与之一致。

---

## 已完成 / Shipped

| 目标 | 说明 | 状态 |
| --- | --- | --- |
| 程序化战场 | 3 张 3D 立体地图、4 把武器、6 套 Canvas2D PBR 涂装，全部由代码生成 | ✅ 已完成 |
| 原生 30Hz 联机 | 零依赖 RFC 6455 WebSocket、BO1/3/5 回合制、一键速配、观战广场 | ✅ 已完成 |
| AI 对手接入 | 内置战术 AI 四档强度 + 托管 OpenAI 兼容模型 + 纯 GET `section07.agent.v1` 外部 Agent | ✅ 已完成 |
| 成长与回放 | 战役 5 关、无尽波次、S/A/B/C 评级、6 枚勋章、Elo 天梯、10Hz 3D 录像 | ✅ 已完成 |
| 双托管官网 | Cloudflare Pages 主站 + GitHub Pages 镜像，自定义域名 `strike.hongmaple.top` | ✅ 已完成 |
| 一键发版部署 | CI-First 发版 + Release 资产核验 + 官网/游戏双端部署脚本 | ✅ 已完成 |
| 健康探针与门禁 | `/health` readiness 探针、`docs:health` 四十九组契约门禁 | ✅ 已完成 |
| 站内文档中心 | 双语教程 `TUTORIALS.md` 与常见问题 `FAQ.md` 接入站内 Markdown 阅读器，支持中英切换与目录锚点 | ✅ 已完成 |
| 社区反馈闭环 | 基于真实 GitHub Issues 的站内讨论列表，接口不可用时降级为入口按钮 | ✅ 已完成 |
| 真实访问统计 | `game-worker` 的 `GET /stats` + Cloudflare KV 计数，展示累计 PV / 今日 PV / Star / 讨论 / 下载 | ✅ 已完成 |
| 开机加载屏 | 最短 5 秒可跳过的开场，进度受时间轴压制，骨架屏复刻大厅并与真实画面交叉淡入 | ✅ 已完成 |
| 生态伙伴与页顶横幅 | 伙伴页含接入步骤、公开口径、边界说明与推广披露；页顶三条轮播横幅可关闭并记忆 7 天 | ✅ 已完成 |
| 全站搜索 | 三页统一入口（`/` 或 `Ctrl+K`），索引页面区块、武器地图皮肤与站内文档正文，支持中英混排、摘要高亮与文档深链 | ✅ 已完成 |
| 顶部导航分组与响应式 | 一级菜单收成 4 个二级分组（悬停/点击展开、互斥、Esc 收起）；≤1080px 折叠为汉堡抽屉，入口一个不少，页头不再横向溢出 | ✅ 已完成 |
| 访问统计 HUD | 官网页头胶囊 + 游戏内两处（大厅顶栏、战斗 HUD），显示累计 PV / 今日 PV / 在线会话；数字全部来自自建 `/stats`，取不到就整行收起 | ✅ 已完成 |

## 进行中 / In progress

| 目标 | 说明 | 状态 |
| --- | --- | --- |
| Containers 真部署 | 代码与镜像已就绪，等待账号开通 Cloudflare Workers Paid 后切主域到容器 | 🚧 进行中 |

## 计划中 / Planned

| 目标 | 说明 | 状态 |
| --- | --- | --- |
| 武器与地图扩展 | 新增武器族与第 4 张立体地图，保持零外部素材约束 | 📋 计划中 |
| 观战能力增强 | 时间轴拖拽、关键帧书签、多人同步观战 | 📋 计划中 |
| 移动端适配 | 触屏虚拟摇杆与降级渲染，保住 60fps 底线 | 📋 计划中 |
| 反代边缘缓存 | 静态资源走 Cache API，降低源站压力 | 📋 计划中 |

## 评估中 / Under evaluation

| 目标 | 说明 | 状态 |
| --- | --- | --- |
| 段位赛季 | 赛季制 Elo 重置与赛季奖励 | 🔬 评估中 |
| 自定义房间 | 房间口令、地图/武器限制、裁判位 | 🔬 评估中 |
| 插件化 Agent SDK | 对外发布 Agent 接入 SDK 与示例仓库 | 🔬 评估中 |

---

## 如何参与 / How to contribute

- 提交 Issue 或 PR：[github.com/hongmaple0820/maple-strike](https://github.com/hongmaple0820/maple-strike)
- 共建指南：[CONTRIBUTING.zh-CN.md](CONTRIBUTING.zh-CN.md) · [CONTRIBUTING.md](CONTRIBUTING.md)
- 商业授权与合作：2496155694@qq.com（微信 mapleCx330 / QQ 2496155694）

## English

Status legend: `Shipped` / `In progress` / `Planned` / `Under evaluation`.

**Shipped** — procedural battlefields (3 maps, 4 weapons, 6 Canvas2D PBR skins); native 30Hz WebSocket multiplayer with BO1/3/5, quick match and spectator plaza; AI opponents (four difficulty tiers, hosted OpenAI-compatible models, external agents over the pure-GET `section07.agent.v1`); progression and replay (5-stage campaign, endless waves, S/A/B/C rating, 6 medals, Elo ladder, 10Hz 3D replays); dual-hosted website on Cloudflare Pages and GitHub Pages; one-command CI-first release and deploy scripts; `/health` readiness probe and the 49-group `docs:health` contract gate; an in-site docs centre with a dependency-free Markdown reader for the bilingual tutorials and FAQ; a community loop backed by real GitHub Issues; real page-view stats through `GET /stats` on Cloudflare KV; a five-second skippable boot screen whose skeleton cross-fades into the lobby; an ecosystem-partner page plus a dismissible top banner, both carrying an affiliate disclosure; a site-wide search (slash or `Ctrl+K`) that indexes page sections, weapons/maps/skins and the in-site docs, with mixed-language matching, highlighted excerpts and deep links into a section; and a grouped two-level header navigation that folds into a hamburger drawer below 1080px without losing a single entry. Traffic now lives in a HUD instead of the footer: a header pill on every site page plus two rows in the game (the lobby top bar, visible on the landing screen, and the combat HUD), all fed by the same self-hosted `/stats` (total PV, today PV, live sessions) and all collapsing when it is unavailable.

**In progress** — real Cloudflare Containers deployment (code and image are ready, waiting for a Workers Paid plan to move the primary domain onto the container).

**Planned** — more weapons and a fourth vertical map under the zero-asset constraint; richer spectating (timeline scrubbing, keyframe bookmarks, synced co-watching); mobile support with virtual sticks and degraded rendering; edge caching for static assets.

**Under evaluation** — seasonal Elo ladder with rewards; custom rooms with passcodes and rule limits; a published Agent SDK with an example repository.
