# Third-Party Notices
# 第三方组件与许可声明

**枫击 MapleStrike · 第七区** — apart from the components listed below, all source code is original work by the author, 洪枫 (huangmaple / hongmaple).
本项目除下列组件外，全部源码由作者 洪枫（huangmaple / hongmaple）原创。

This project is licensed under the **[MapleStrike Community License v1.0](LICENSE)** (free for noncommercial use; commercial use requires a paid license).
The third-party components below remain under their own licenses and are **not subject to the commercial-use restrictions** of the MapleStrike Community License.
本项目自身遵循[《枫击 MapleStrike 社区许可协议 v1.0》](LICENSE)（非商业免费、商用需授权）。下列第三方组件各自适用其原始许可证，**不受**本协议中商业使用限制条款的约束。

---

## 1. Three.js r160

- **File:** `vendor/three.module.js`
- **Homepage:** https://threejs.org/
- **Repository:** https://github.com/mrdoob/three.js
- **Version:** r160
- **License:** MIT

```text
The MIT License

Copyright © 2010-2023 three.js authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

---

## 2. No Other Third-Party Dependencies / 无其他第三方依赖

- This project has **no third-party npm runtime dependencies** (`package.json` declares no `dependencies` or `devDependencies`).
  本项目**无第三方 npm 运行时依赖**。
- All 3D scenes, weapon meshes, PBR skin textures, audio, and particle effects are generated procedurally in code at runtime; the project contains **no external art or audio assets**.
  所有 3D 场景、武器建模、PBR 涂装纹理、音效与粒子特效均由代码在运行时程序化生成，**不含任何外部美术或音频素材**。
- The server-side WebSocket implementation (`server/ws.mjs`) is an original zero-dependency RFC 6455 implementation.
  服务端 WebSocket 实现（`server/ws.mjs`）为项目自研的零依赖 RFC 6455 实现。

---

## 3. Trademark Notice / 素材商标说明

Weapon designations appearing in the project (MK18 MOD 1, MP7A2, M24 SWS, M870 MCS, etc.) are **factual descriptions** of real-world firearm models; any related trademarks belong to their respective owners. This project is not affiliated with or endorsed by any firearms manufacturer or publisher, and all 3D models are procedurally and originally generated — no blueprints or copyrighted assets of real firearms are included.
项目内出现的武器型号名称为现实军械型号的**事实性描述**，相关商标归各自权利人所有。本项目与任何军械制造商、发行商无关联，也未获其背书；所有三维模型均为程序化原创生成，不包含任何真实军械的图纸或受版权保护的素材。
