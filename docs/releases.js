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
    version: "2.0.2",
    updated: "2026-12-21",
    changelogUrl: "https://github.com/hongmaple0820/maple-strike/blob/master/CHANGELOG.md",
    roadmapUrl: "https://github.com/hongmaple0820/maple-strike/blob/master/ROADMAP.md",

    changelog: [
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
        status: "doing", statusZh: "进行中", statusEn: "In progress",
        titleZh: "站内文档与社区反馈", titleEn: "In-site docs & feedback",
        descZh: "双语教程与 FAQ 接入站内阅读器，留言入口基于真实 GitHub Issues。",
        descEn: "Bilingual tutorials and FAQ inside the site, with comments backed by real GitHub Issues."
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
