# MapleStrike · Section 07

**[English](README.md) · [简体中文](README.zh-CN.md)**

[![GitHub stars](https://img.shields.io/github/stars/hongmaple0820/maple-strike?style=social&label=Star)](https://github.com/hongmaple0820/maple-strike)
[![GitHub forks](https://img.shields.io/github/forks/hongmaple0820/maple-strike?style=social&label=Fork)](https://github.com/hongmaple0820/maple-strike/fork)
[![GitHub issues](https://img.shields.io/github/issues/hongmaple0820/maple-strike)](https://github.com/hongmaple0820/maple-strike/issues)
[![License](https://img.shields.io/badge/license-PolyForm%20Noncommercial%20%2B%20MapleStrike-blue)](../LICENSE)

> \[ **Free for noncommercial use** \] · \[ **Derivative works allowed** \] · \[ **Attribution & upstream link required** \] · \[ **Commercial use: contact the author for a paid license — [2496155694@qq.com](mailto:2496155694@qq.com) \] · [Full license](../LICENSE)

> ### ⭐ Enjoying this project? [Star it on GitHub](https://github.com/hongmaple0820/maple-strike)
>
> **Star in 3 seconds**: open the repo → click `⭐ Star` at the top right → come back to the site or game and watch the live count go up by one.
>
> - **Help others find MapleStrike**: more stars mean GitHub is more likely to recommend it to developers who love AI games and WebGL.
> - **Fuel the next update**: every star is a real reason to keep shipping new maps, weapons and AI modes.
> - **Free, and yours to undo**: starring costs nothing, subscribes you to nothing and changes none of your non-commercial rights.
>
> Star growth: [Star History](https://star-history.com/#hongmaple0820/maple-strike&Date) · The live star count is shown on the website and inside the game, and shows an em dash rather than a made-up number when unavailable.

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
  - 4 AI difficulty tiers, 5-stage Campaign + Endless wave mode, combo score & S/A/B/C rating system, career leveling, 6 achievement medals, AI Arena Elo leaderboard, and downloadable Battle Card posters.
  - Lightweight 10Hz 3D match recorder with multi-camera spectating and `0.5x / 1x / 2x` playback speed.
  - **Live Website**: [https://strike.hongmaple.top/](https://strike.hongmaple.top/) (GitHub Pages mirror: [https://hongmaple0820.github.io/maple-strike/](https://hongmaple0820.github.io/maple-strike/)) · **Play Online**: [https://blacksite.hongmaple.top/](https://blacksite.hongmaple.top/) · **Contributing**: [CONTRIBUTING.md](../CONTRIBUTING.md)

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
npm run verify:search     # Site-wide search (render / shortcuts / doc deep links, 44 checks)
npm run verify:nav        # Header navigation groups & drawer (1280 / 1024 / 400, 44 checks)
npm run verify:stats      # Visit stats: shared counter Worker contract + both in-game rows (23 checks)
```

---

## Roadmap & Changelog

Current version **v2.2.0** (bound to `package.json#version`; the website renders it through `[data-version]`).

- **[ROADMAP.md](../ROADMAP.md)** — where the project is heading: shipped / in progress / planned / under evaluation, including real Containers deployment, in-site docs and weapon & map expansion.
- **[CHANGELOG.md](../CHANGELOG.md)** — bilingual version-by-version release notes following SemVer and Keep a Changelog.
- **[TUTORIALS.md](../TUTORIALS.md) / [FAQ.md](../FAQ.md)** — bilingual tutorials (six sections with prerequisites, commands, expected result and caveats) plus 21 FAQs, readable in the site [docs centre](https://strike.hongmaple.top/docs.html).
- **Online** — website [roadmap](https://strike.hongmaple.top/#roadmap) · [changelog](https://strike.hongmaple.top/#changelog) · [GitHub Releases](https://github.com/hongmaple0820/maple-strike/releases)

> `CHANGELOG.md`, `ROADMAP.md` and `docs/releases.js` must stay in sync on every release; `npm run docs:health` verifies all three against the `package.json` version.

---

## Ecosystem partner

> **Affiliate disclosure**: signing up through the link below earns the author a small commission. The price you pay is identical to visiting directly. The recommendation comes from a real need of this project and affects no feature, license term or data flow.

The LLM opponent ships with **no built-in key** — you supply an OpenAI-compatible `API Base`, because `server/llm-agent.mjs` posts straight to `{api_base}/chat/completions`. If you don't have usable credit at hand, or want to switch between DeepSeek / Kimi / GLM / Qwen without juggling four accounts, this is the routing gateway we use ourselves:

**[OpenDesign Go](https://go.open-design.ai/?utm_source=affiliate&utm_medium=creator&utm_campaign=affiliate_evergreen&utm_content=aff_097&ref=899f3749b63f4190961a5d37396e860a)** — one subscription covering language, image, video and audio models, exposing Chat Completions · Responses · Messages endpoints; advertised 99.99% SLA with automatic failover to a backup route on upstream limits or outages; unlimited seats, Go tier from $7/mo billed yearly (first month $8, advertised as up to $220 of equivalent usage).

- **What it is good at**: one key across many models — switching models is one form field; credits are reserved up front and settled on the complete response, released on upstream errors (failures are not billed).
- **Where it stops**: no free tier; the entry tier excludes image and video, and GPT / Claude are unavailable there; a router does not make a cheap model smart — opponent quality depends on the model you choose.
- **Wiring it in**: see the [partner page](https://strike.hongmaple.top/sponsor.html) or section 3 of [TUTORIALS.md](../TUTORIALS.md) (connecting an external AI agent).

> Not interested? Nothing breaks — every mode plays fine with the built-in tactical AI, and the project has no technical dependency on that service. A star, or a bug report with reproduction steps, helps just as much.

---

## License

> **Free for noncommercial use · Derivative works allowed · Attribution & upstream notice required · Commercial use requires a paid license from the author**

This project is licensed under the **[MapleStrike Community License v1.0](../LICENSE)** — built on the PolyForm Noncommercial License 1.0.0, plus additional terms covering attribution, commercial licensing, and prohibited uses.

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
Original author: 鸿枫 (hongmaple)
Upstream repository: https://github.com/hongmaple0820/maple-strike
Licensed under the MapleStrike Community License v1.0 — see the LICENSE file
```

### Commercial licensing

**Any commercial use requires the author's prior written authorization and a paid license fee.** Unauthorized commercial use is a breach of this license and the author reserves all legal remedies.

License applications should state: the using entity, intended use case, deployment model, expected revenue scale, and license term.

- Email: **[2496155694@qq.com](mailto:2496155694@qq.com)** (subject line: "MapleStrike Commercial License")
- WeChat: **mapleCx330**
- QQ: **2496155694**
- Website: **[https://scale-os.hongmaple.top/](https://scale-os.hongmaple.top/)**
- Upstream issues: **[https://github.com/hongmaple0820/maple-strike/issues](https://github.com/hongmaple0820/maple-strike/issues)**
- Gitee mirror: **[https://gitee.com/hongmaple/maple-strike](https://gitee.com/hongmaple/maple-strike)**

### Disclaimer

This software is provided **"AS IS"**, without warranty or condition of any kind, express or implied. **You assume all risk** for using, modifying, deploying, or distributing it. The author is not liable for any direct or indirect damages — including device damage, data loss, business interruption, or lost profits — arising from its use. The author has no obligation to provide updates, maintenance, or technical support. To the maximum extent permitted by applicable law, the author's total liability is zero.

Bundled third-party components (Three.js r160, MIT) remain under their own licenses; see [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).

---

## Author & Sponsorship

**Author:** 鸿枫 (hongmaple) · Website: [https://scale-os.hongmaple.top/](https://scale-os.hongmaple.top/) · Email: [2496155694@qq.com](mailto:2496155694@qq.com) · WeChat: `mapleCx330` · QQ: `2496155694`

MapleStrike ships with **zero external art assets and zero third-party npm runtime dependencies** — three tactical maps, four weapons, six PBR skins, every sound and particle effect is computed from code. If it brought you fun or saved you time, a voluntary sponsorship is welcome. Sponsorship funds ongoing maintenance, new maps and weapons, and community support.

> Sponsorship is entirely voluntary and does not affect any noncommercial rights granted by the license.

<p align="center">
  <img src="../docs/assets/wxPay.jpg" alt="Sponsor via WeChat Pay" width="180" />
  &nbsp;&nbsp;&nbsp;
  <img src="../docs/assets/zfb.jpg" alt="Sponsor via Alipay" width="180" />
  &nbsp;&nbsp;&nbsp;
  <img src="../docs/assets/zsxq.jpg" alt="Join Knowledge Planet (枫琳agent社群)" width="180" />
  &nbsp;&nbsp;&nbsp;
  <img src="../docs/assets/wxMp.png" alt="WeChat Official Account (鸿枫技术栈)" width="180" />
</p>

**Community:**

| Channel | Link |
|------|------|
| Project Website (Cloudflare) | https://strike.hongmaple.top/ |
| Project Website (GitHub Pages mirror) | https://hongmaple0820.github.io/maple-strike/ |
| Play Online (Cloudflare) | https://blacksite.hongmaple.top/ |
| WeChat Official Account | 鸿枫技术栈 (scan QR above) |
| Knowledge Planet | 枫琳agent社群 (scan QR above) |
| Bilibili | https://space.bilibili.com/435181713 |
| X (Twitter) | https://x.com/hongmaple0820 |
| Author WeChat | mapleCx330 |
| Author QQ | 2496155694 |
| QQ Group | 628043364 (technical discussion; **for commercial licensing use email or the website**) |
| Upstream repo | https://github.com/hongmaple0820/maple-strike |
| Gitee mirror | https://gitee.com/hongmaple/maple-strike |
| Author Website | https://scale-os.hongmaple.top/ |
