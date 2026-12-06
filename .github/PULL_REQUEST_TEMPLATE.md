## Summary / 变更概述

<!-- What does this PR change, and why? / 这个 PR 改了什么，为什么改？ -->

Closes #

## Type of change / 变更类型

- [ ] Bug fix / 缺陷修复
- [ ] New feature / 新功能
- [ ] Refactor / 重构
- [ ] Documentation / 文档
- [ ] Website (`docs/`) / 静态官网

## Affected area / 影响范围

- [ ] Core WebGL gameplay (`src/main.js`, `src/world.js`, `src/weapon.js`)
- [ ] AI drivers / Wingman / Enemies (`src/enemies.js`, `src/drivers/`, `src/duel/`)
- [ ] Gateway / WebSocket / LLM Runner (`server/`)
- [ ] UI & i18n (`index.html`, `src/ui/zh.js`)
- [ ] Static site (`docs/`)
- [ ] Verification scripts (`scripts/`)

## How to verify / 验证方式

```bash
npm run verify:protocol
npm run verify:duel
```

## Checklist / 检查清单

- [ ] `npm run verify:protocol` passes / 通过
- [ ] `npm run verify:duel` passes / 通过
- [ ] Zero external binary assets or npm runtime dependencies added / 未引入外部素材或第三方运行时依赖
- [ ] User-facing strings updated in both `zh` and `en` i18n / 文案已同步中英双语
- [ ] `LICENSE` and `THIRD-PARTY-NOTICES.md` left intact / 许可与第三方声明保持完整
