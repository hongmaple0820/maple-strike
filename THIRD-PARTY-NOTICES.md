# 第三方组件与许可声明 · Third-Party Notices

本项目 **枫击 MapleStrike · 第七区** 除下列组件外，全部源码由作者 洪枫（huangmaple / hongmaple）原创。

本项目自身遵循 [《枫击 MapleStrike 社区许可协议 v1.0》](LICENSE)（非商业免费、商用需授权）。
**下列第三方组件各自适用其原始许可证，不受本协议中商业使用限制条款的约束。**

---

## 1. Three.js r160

- **文件**：`vendor/three.module.js`
- **项目主页**：https://threejs.org/
- **源码仓库**：https://github.com/mrdoob/three.js
- **版本**：r160
- **许可证**：MIT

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

## 2. 无其他第三方依赖

- 本项目 **无第三方 npm 运行时依赖**（`package.json` 无 `dependencies` / `devDependencies`）。
- 所有 3D 场景、武器建模、PBR 涂装纹理、音效与粒子特效均由代码在运行时程序化生成，**不含任何外部美术或音频素材**。
- 服务端 WebSocket 实现（`server/ws.mjs`）为项目自研的零依赖 RFC 6455 实现。

---

## 3. 素材商标说明

项目内出现的武器型号名称（MK18 MOD 1、MP7A2、M24 SWS、M870 MCS 等）为现实军械型号的**事实性描述**，相关商标归各自权利人所有。本项目与任何军械制造商、发行商无关联，也未获其背书；所有三维模型均为程序化原创生成，不包含任何真实军械的图纸或受版权保护的素材。