# 参与 MapleStrike 共建

[English](CONTRIBUTING.md) | [简体中文](CONTRIBUTING.zh-CN.md)

感谢你愿意为「枫击 MapleStrike · 第七区」贡献时间与代码！本文说明如何搭建开发环境、我们对改动的约定，以及如何让 PR 顺利合并。

参与本项目即表示你同意：

- 将你的贡献以 **MapleStrike 社区许可协议 v1.0** 授权（见 [LICENSE](LICENSE)）；
- 保持强制署名与上游仓库链接条款完整不被移除。

---

## 贡献方式

- **缺陷报告** —— 附带最小复现步骤提交 Issue。
- **功能建议** —— 先描述想解决的问题与玩法体验，再讨论方案。
- **代码贡献** —— 玩法优化、新程序化地图/武器/涂装、AI 战术状态机、WebSocket 同步或界面完善。
- **文档与翻译** —— 中英文文档、示例与错别字修正。

除小修补外，建议先开 Issue 沟通方案，避免重复工作。

---

## 开发环境

环境要求：**Node.js >= 18.0.0**（零第三方 npm 运行时依赖，无需 `npm install`）。

```bash
git clone https://github.com/hongmaple0820/maple-strike.git
cd maple-strike
npm start                 # 启动单端口一体化服务（默认 http://localhost:3107）
npm run verify:protocol   # Agent 纯 GET 协议与安全约束验收（38 项）
npm run verify:duel       # 1v1 对决协议与权威裁判验收（48 项）
```

常用脚本：

| 命令 | 用途 |
| :--- | :--- |
| `npm start` | 启动单端口服务（`server/standalone.mjs`，默认端口 `3107`） |
| `npm run gateway` | 仅启动 Agent/对决网关（`server/agent-gateway.mjs`） |
| `npm run verify:protocol` | 运行 38 项 Agent 网关协议验收 |
| `npm run verify:duel` | 运行 48 项 1v1 对决与裁判验收 |
| `npm run verify:auto` | 全自动 AI 对决测试 |
| `npm run verify:lobby` | 大厅与房间流转浏览器测试 |
| `npm run verify:spectate` | 观战端渲染浏览器测试 |
| `npm run verify:mobile` | 移动端视口适配测试 |

静态官网位于 `docs/`，**无需构建** —— 直接编辑 `docs/index.html`、`docs/site.css`、`docs/site.js`，用浏览器打开 `docs/index.html` 即可预览（原生支持 `file://` 直开）。

---

## 项目结构

```text
index.html        主界面、HUD、大厅、军械库、设置、生涯与观战 UI
server/           单端口服务、纯 GET Agent 网关、RFC 6455 WebSocket 与托管 LLM 运行器
src/              程序化 3D 地图、武器、涂装、HRTF 音效、AI 驱动与双语语言包
docs/             零构建中英双语静态官网（GitHub Pages）
scripts/          协议与无头浏览器自动化验收脚本
```

---

## 编码约定

1. **零外部素材。** 全部 3D 几何、材质贴图、粒子特效与音效必须由代码实时程序化生成。
2. **零第三方 npm 运行时依赖。** 保持前后端自包含（仅保留 `vendor/` 下内置的 Three.js r160）。
3. **默认内置中英双语（`en` / `zh`）。** 所有面向玩家的 UI 文案需同步维护中英文词条（`src/ui/zh.js`）。
4. **服务端权威判定。** 在对决与 Agent 模式中绝不信任客户端自报血量、命中或越界坐标。
5. **验收测试。** 修改玩法、联机或网关逻辑后，务必运行 `npm run verify:protocol` 与 `npm run verify:duel`。

---

## 提交信息

我们遵循 [Conventional Commits](https://www.conventionalcommits.org/)：

```text
feat(world): 为穹顶地图新增中路掩体斜坡
fix(duel): 修复越界出生点未正确 clamp 的问题
docs(readme): 完善中英文快速开始说明
```

---

## Pull Request 检查清单

提交 PR 前请确认：

- [ ] `npm run verify:protocol` 通过（38/38）
- [ ] `npm run verify:duel` 通过（48/48）
- [ ] 未引入外部二进制素材或第三方 npm 运行时依赖
- [ ] 用户可见文案已同步加入 `zh` 与 `en` 双语词条
- [ ] `LICENSE` 与 `THIRD-PARTY-NOTICES.md` 保持完整
