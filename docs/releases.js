/*
 * 官网数据源：更新记录（Changelog）与路线图（Roadmap）
 * ---------------------------------------------------------------
 * 单一数据源，供 index.html / site.js 渲染。
 * 约束：version 必须与 package.json#version 一致（由 scripts/docs-health.mjs 校验），
 * 官网任意位置需要版本号时用 data-version 占位，禁止硬编码。
 * 同步要求：本文件的 version / changelog 首条与仓库根 CHANGELOG.md、ROADMAP.md 保持一致。
 */
(function () {
  "use strict";

  window.MAPLESTRIKE_RELEASES = {
    version: "2.0.4",
    updated: "2026-12-21",
    changelogUrl: "https://github.com/hongmaple0820/maple-strike/blob/master/CHANGELOG.md",
    roadmapUrl: "https://github.com/hongmaple0820/maple-strike/blob/master/ROADMAP.md",

    changelog: [
      {
        version: "2.0.4",
        date: "2026-12-21",
        titleZh: "开机加载屏、生态伙伴与页顶轮播横幅",
        titleEn: "Boot screen, ecosystem partner & top banner",
        itemsZh: [
          "新增开机加载屏：最短停留 5 秒，进度取「真实阶段进度」与「时间轴进度」的较小值，不会秒满也不会 99% 卡死。",
          "加载屏可随时跳过（按钮 / ESC / 空格 / 点空白处）：资源已就绪立即进场，未就绪只提示「装配完成后立即进入」，不假装跳进半成品画面。",
          "加载屏带骨架屏与交叉过渡：骨架复刻大厅布局（顶栏 / 标题 / 按键网格 / 军械条 / 部署键），淡出时与真实大厅同时显影，收尾前先出一帧热身渲染防黑屏。",
          "新增生态伙伴页：推荐理由锚定项目真实需求（大模型对手需自备 OpenAI 兼容端点），含三步接入、公开口径一览、边界说明与推广披露，不做硬广。",
          "新增页顶轮播横幅：三条内容（伙伴 / 文档 / 版本）自动轮播，可关闭并记忆 7 天，hover 暂停，prefers-reduced-motion 下不自动轮播。",
          "三份 README 与游戏内关于页同步加入生态伙伴推荐，全部标注推广链接，游戏侧只占一行不抢主视觉。",
          "门禁 docs:health 扩到 33 组，单测扩到 35 项（新增伙伴页 i18n 双向对齐、推广链接标注、横幅关闭记忆等契约）。"
        ],
        itemsEn: [
          "New boot screen with a five-second minimum: progress takes the smaller of real stage progress and the timeline, so it neither fills instantly nor stalls at 99%.",
          "Skippable at any time (button / ESC / space / click the backdrop): enters immediately when assets are ready, otherwise states that entry follows assembly — no faking a jump into a half-built scene.",
          "Skeleton screen with a cross-fade: the skeleton mirrors the lobby layout (top bar, title, key grid, armory strip, deploy key) and reveals together with the real lobby; a warm-up frame is rendered before the fade to avoid a black flash.",
          "New ecosystem partner page anchored on a real need (the LLM opponent requires an OpenAI-compatible endpoint), with setup steps, public claims, honest limits and an affiliate disclosure.",
          "New top rotating banner with three items (partner / docs / release), auto-advancing, dismissible with a seven-day memory, paused on hover and static under prefers-reduced-motion.",
          "All three READMEs and the in-game about dialog now carry the partner recommendation, each labelled as an affiliate link; the in-game block stays a single row.",
          "docs:health grew to 33 groups and tests to 35 (bilingual key alignment, sponsored-link labelling, banner dismissal memory)."
        ]
      },
      {
        version: "2.0.3",
        date: "2026-12-21",
        titleZh: "站内文档、社区反馈与真实访问统计",
        titleEn: "In-site docs, community feedback & real page views",
        itemsZh: [
          "新增站内文档中心：零依赖 Markdown 阅读器，中英切换与目录锚点，教程 / FAQ / 路线图 / 更新记录不再需要跳转 GitHub。",
          "新增双语教程 TUTORIALS.md（6 节，每节含前置条件、命令、预期结果、注意事项）与 FAQ.md（21 问，按现象 → 原因 → 处理组织）。",
          "新增社区反馈区块：读取真实 GitHub Issues，接口限流时降级为入口按钮并说明原因，不编造讨论。",
          "新增真实访问统计：game-worker 的 GET /stats 用 Cloudflare KV 记录累计与当日 PV，官网展示 PV / Star / 讨论 / 下载。",
          "新增站内文档自动同步脚本，部署与发版前自动对齐 docs/content，避免文档与仓库根漂移。",
          "门禁 docs:health 扩到 25 组，单测扩到 30 项（新增 Markdown 渲染与文档同步测试）。"
        ],
        itemsEn: [
          "New in-site docs centre: a dependency-free Markdown reader with zh/en switching and a table of contents, so tutorials, FAQ, roadmap and changelog no longer require a jump to GitHub.",
          "New bilingual TUTORIALS.md (six sections, each with prerequisites, commands, expected result and caveats) and FAQ.md (21 questions in symptom → cause → fix form).",
          "New community section reading real GitHub Issues, degrading to entry buttons with an explanation under rate limits instead of inventing discussions.",
          "New real page-view stats: GET /stats on the game worker records total and daily PV in Cloudflare KV; the site shows PV, stars, discussions and downloads.",
          "New docs sync script that realigns docs/content before every deploy and release, preventing drift from the repo root.",
          "docs:health grew to 25 groups and tests to 30 (new Markdown rendering and docs-sync coverage)."
        ]
      },
      {
        version: "2.0.2",
        date: "2026-12-21",
        titleZh: "凭据自动续期与部署健壮性",
        titleEn: "Credential refresh & deploy robustness",
        itemsZh: [
          "新增 cf-auth 凭据解析：环境变量优先，缺失时回落本机 wrangler / cf 登录态并自动续期临期令牌。",
          "修复 Pages 项目被盲目创建：仅 404 才创建，429 或鉴权失败如实报错，部署不再撞限流中断。",
          "部署脚本对 Cloudflare API 的 429 与 5xx 按 Retry-After 指数退避重试，最多 4 次。",
          "新增 npm run auth:check，一条命令确认凭据可用与来源。"
        ],
        itemsEn: [
          "New cf-auth credential resolver: env var first, falling back to the local wrangler / cf login and refreshing an expiring token automatically.",
          "Pages projects are no longer created blindly — only on 404; 429 or auth failures surface as real errors instead of derailing deployment.",
          "Deploy scripts retry Cloudflare API 429 / 5xx responses up to four times with exponential backoff honouring Retry-After.",
          "New npm run auth:check reports whether credentials work and where they came from."
        ]
      },
      {
        version: "2.0.1",
        date: "2026-12-21",
        titleZh: "官网路线图与更新记录",
        titleEn: "Roadmap & changelog on the site",
        itemsZh: [
          "官网新增「更新路线图」区块，按已完成 / 进行中 / 计划中 / 评估中四档展示推进方向。",
          "官网新增「版本更新记录」区块，逐版本渲染双语变更列表并链到 CHANGELOG.md 与 GitHub Releases。",
          "版本徽标与页脚版本统一由 data-version 绑定 docs/releases.js，杜绝硬编码漂移。",
          "新增仓库根 ROADMAP.md 与 CHANGELOG.md，README 中/英/镜像同步补章节。",
          "docs:health 门禁从 10 组扩到 13 组，新增站点区块、渲染函数与版本同步校验。"
        ],
        itemsEn: [
          "New website roadmap section with shipped / in progress / planned / under evaluation states.",
          "New website changelog section rendering bilingual per-version notes, linked to CHANGELOG.md and GitHub Releases.",
          "Version badge and footer version are bound to docs/releases.js through data-version, eliminating hardcoded drift.",
          "New ROADMAP.md and CHANGELOG.md at the repo root, mirrored in all three READMEs.",
          "docs:health grew from 10 to 13 groups covering site sections, renderers and version sync."
        ]
      },
      {
        version: "2.0.0",
        date: "2026-12-21",
        titleZh: "双托管官网与一键发版",
        titleEn: "Dual-hosted site & one-command releases",
        itemsZh: [
          "官网同时发布到 Cloudflare Pages（strike.hongmaple.top）与 GitHub Pages 镜像，同一域名不重复绑定。",
          "游戏支持 Cloudflare Containers 与 Worker 反代双模式，反代备用域 blacksite-proxy.hongmaple.top 常驻可用。",
          "一键发版：本地预检 → push + Tag → 等 CI 绿灯 → 核验 Release 资产 → 最后才部署。",
          "docs:health 十组契约门禁与负向测试，缺 Secrets 的工作流直接失败退出。",
          "新增 /health readiness 探针，供自定义域与部署脚本核验。",
          "官网新增更新记录与路线图，版本号由 package.json 绑定渲染。"
        ],
        itemsEn: [
          "Website now ships to Cloudflare Pages (strike.hongmaple.top) and a GitHub Pages mirror — one domain is never bound to both.",
          "Game supports both Cloudflare Containers and a Worker reverse proxy, with blacksite-proxy.hongmaple.top always available.",
          "One-command release: local preflight → push + tag → wait for CI → verify release assets → deploy last.",
          "A ten-group docs:health contract gate with negative tests; workflows fail hard when secrets are missing.",
          "New /health readiness probe used by custom domains and deploy scripts.",
          "Website gains a changelog and roadmap, with the version badge bound to package.json."
        ]
      }
    ],

    roadmap: [
      {
        status: "done", statusZh: "已完成", statusEn: "Shipped",
        titleZh: "开机加载屏与骨架屏过渡", titleEn: "Boot screen & skeleton cross-fade",
        descZh: "最短 5 秒可跳过的开场，进度受时间轴压制，骨架复刻大厅并与真实画面交叉淡入。",
        descEn: "A skippable five-second opening with timeline-capped progress and a skeleton that cross-fades into the real lobby."
      },
      {
        status: "done", statusZh: "已完成", statusEn: "Shipped",
        titleZh: "生态伙伴与页顶轮播横幅", titleEn: "Ecosystem partner & top banner",
        descZh: "伙伴页含接入步骤、公开口径、边界说明与推广披露；页顶三条轮播横幅可关闭并记忆 7 天。",
        descEn: "A partner page with setup steps, public claims, honest limits and disclosure, plus a dismissible three-item top banner."
      },
      {
        status: "done", statusZh: "已完成", statusEn: "Shipped",
        titleZh: "程序化战场", titleEn: "Procedural battlefields",
        descZh: "3 张 3D 立体地图、4 把武器、6 套 Canvas2D PBR 涂装，全部由代码生成。",
        descEn: "3 vertical 3D maps, 4 weapons and 6 Canvas2D PBR skins, all generated in code."
      },
      {
        status: "done", statusZh: "已完成", statusEn: "Shipped",
        titleZh: "原生 30Hz 联机", titleEn: "Native 30Hz multiplayer",
        descZh: "零依赖 RFC 6455 WebSocket、BO1/3/5 回合制、一键速配与观战广场。",
        descEn: "Dependency-free RFC 6455 WebSocket, BO1/3/5 rounds, quick match and spectator plaza."
      },
      {
        status: "done", statusZh: "已完成", statusEn: "Shipped",
        titleZh: "AI 对手接入", titleEn: "AI opponent gateway",
        descZh: "内置战术 AI 四档强度 + 托管 OpenAI 兼容模型 + 纯 GET section07.agent.v1 外部 Agent。",
        descEn: "Four built-in AI tiers plus hosted OpenAI-compatible models and external agents over the pure-GET section07.agent.v1."
      },
      {
        status: "done", statusZh: "已完成", statusEn: "Shipped",
        titleZh: "双托管官网", titleEn: "Dual-hosted website",
        descZh: "Cloudflare Pages 主站 + GitHub Pages 镜像，自定义域名 strike.hongmaple.top。",
        descEn: "Cloudflare Pages primary plus a GitHub Pages mirror on strike.hongmaple.top."
      },
      {
        status: "doing", statusZh: "进行中", statusEn: "In progress",
        titleZh: "Containers 真部署", titleEn: "Real Containers deployment",
        descZh: "代码与镜像已就绪，等待账号开通 Cloudflare Workers Paid 后把主域切到容器。",
        descEn: "Code and image are ready; waiting for a Workers Paid plan to move the primary domain onto the container."
      },
      {
        status: "done", statusZh: "已完成", statusEn: "Shipped",
        titleZh: "站内文档与社区反馈", titleEn: "In-site docs & community",
        descZh: "双语教程与 FAQ 接入站内阅读器，讨论列表基于真实 GitHub Issues。",
        descEn: "Bilingual tutorials and FAQ inside the site, with discussions backed by real GitHub Issues."
      },
      {
        status: "done", statusZh: "已完成", statusEn: "Shipped",
        titleZh: "真实访问统计", titleEn: "Real page-view stats",
        descZh: "game-worker 的 GET /stats + Cloudflare KV 计数，展示累计 PV / 今日 PV / Star / 讨论 / 下载。",
        descEn: "GET /stats on Cloudflare KV records total and daily PV alongside stars, discussions and downloads."
      },
      {
        status: "planned", statusZh: "计划中", statusEn: "Planned",
        titleZh: "武器与地图扩展", titleEn: "More weapons and maps",
        descZh: "新增武器族与第 4 张立体地图，保持零外部素材约束。",
        descEn: "New weapon families and a fourth vertical map under the zero-asset constraint."
      },
      {
        status: "planned", statusZh: "计划中", statusEn: "Planned",
        titleZh: "观战能力增强", titleEn: "Richer spectating",
        descZh: "时间轴拖拽、关键帧书签与多人同步观战。",
        descEn: "Timeline scrubbing, keyframe bookmarks and synced co-watching."
      },
      {
        status: "planned", statusZh: "计划中", statusEn: "Planned",
        titleZh: "移动端适配", titleEn: "Mobile support",
        descZh: "触屏虚拟摇杆与降级渲染，保住 60fps 底线。",
        descEn: "Virtual sticks and degraded rendering while holding the 60fps baseline."
      },
      {
        status: "eval", statusZh: "评估中", statusEn: "Under evaluation",
        titleZh: "段位赛季与自定义房间", titleEn: "Seasons & custom rooms",
        descZh: "赛季制 Elo 重置与奖励；房间口令、地图/武器限制与裁判位。",
        descEn: "Seasonal Elo resets with rewards; passcode rooms with map/weapon limits and a referee slot."
      }
    ]
  };
})();
