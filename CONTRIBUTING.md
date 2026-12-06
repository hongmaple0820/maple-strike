# Contributing to MapleStrike

[English](CONTRIBUTING.md) | [简体中文](CONTRIBUTING.zh-CN.md)

Thanks for taking the time to contribute! This document explains how to set up the project, what we expect from changes, and how to get your work merged.

By participating in this project you agree to:

- license your contributions under the **MapleStrike Community License v1.0** (see [LICENSE](LICENSE));
- keep the mandatory attribution and upstream-link requirements intact.

---

## Ways to contribute

- **Bug reports** — open an issue with a minimal reproduction.
- **Feature requests** — open an issue describing the problem before jumping into code.
- **Code** — gameplay improvements, new procedural maps/weapons/skins, AI tactical behaviors, netcode fixes, or UI polish.
- **Docs & translations** — English/Chinese documentation, examples, typo fixes.

Please open an issue first for anything larger than a small fix so we can align on the design.

---

## Development setup

Requirements: **Node.js >= 18.0.0** (zero third-party npm runtime dependencies; `npm install` is not needed).

```bash
git clone https://github.com/hongmaple0820/maple-strike.git
cd maple-strike
npm start                 # single-port game + gateway server on http://localhost:3107
npm run verify:protocol   # Agent pure-GET protocol & security verification (38 checks)
npm run verify:duel       # 1v1 duel protocol & authoritative referee verification (48 checks)
```

Useful scripts:

| Command | Purpose |
| :--- | :--- |
| `npm start` | Start the single-port server (`server/standalone.mjs`, default port `3107`) |
| `npm run gateway` | Start only the Agent/Duel gateway (`server/agent-gateway.mjs`) |
| `npm run verify:protocol` | Run the 38-item Agent gateway verification suite |
| `npm run verify:duel` | Run the 48-item 1v1 duel & referee verification suite |
| `npm run verify:auto` | Automated AI vs. AI duel test |
| `npm run verify:lobby` | Lobby and room lifecycle browser test |
| `npm run verify:spectate` | Spectator view browser test |
| `npm run verify:mobile` | Mobile viewport browser test |

The static website lives in `docs/` and has **no build step** — edit `docs/index.html`, `docs/site.css`, and `docs/site.js` directly and open `docs/index.html` in a browser (`file://` works out of the box).

---

## Project layout

```text
index.html        Main arena UI, HUD, Lobby, Armory, Settings, Career & Spectator views
server/           Single-port server, Agent GET gateway, RFC 6455 WebSocket & LLM runner
src/              Procedural 3D worlds, weapons, skins, HRTF audio, AI drivers, i18n
docs/             Zero-build bilingual static website (GitHub Pages)
scripts/          Protocol & headless browser verification suites
```

---

## Coding guidelines

1. **Zero external binary assets.** All 3D geometry, textures/skins, VFX, and audio must stay procedurally synthesized in code.
2. **Zero third-party npm runtime dependencies.** Keep the server and client self-contained (Three.js r160 in `vendor/` is the only bundled library).
3. **Bilingual by default (`en` / `zh`).** Keep user-facing UI strings synchronized across both Chinese and English dictionaries in `src/ui/zh.js`.
4. **Authoritative server checks.** Never trust client-reported HP, hit claims, or out-of-bounds coordinates in duel/agent modes.
5. **Verification.** Run `npm run verify:protocol` and `npm run verify:duel` after changes to gameplay, netcode, or gateway logic.

---

## Commit messages

We follow [Conventional Commits](https://www.conventionalcommits.org/):

```text
feat(world): add procedural cover ramp in datacenter
fix(duel): clamp out-of-bounds respawn coordinates
docs(readme): update bilingual quick-start guide
```

---

## Pull requests

Before opening a PR:

- [ ] `npm run verify:protocol` passes (38/38)
- [ ] `npm run verify:duel` passes (48/48)
- [ ] Zero external binary assets or third-party npm runtime dependencies added
- [ ] User-facing strings updated in both `zh` and `en` i18n
- [ ] `LICENSE` and `THIRD-PARTY-NOTICES.md` remain intact
