/* --------------------------------------------------------------------------
   生态伙伴页（sponsor.html）脚本：双语、主题、复制、版本号
   --------------------------------------------------------------------------
   与 site.js / docs.js 共用同一组 localStorage 键，语言切换后页顶横幅同步。
-------------------------------------------------------------------------- */
(function () {
  "use strict";

  var LANG_KEY = "maplestrike.site.lang";
  var THEME_KEY = "maplestrike.site.theme";

  var I18N = {
    en: {
      navHome: "Home",
      navDocs: "Docs",
      navCommunity: "Community",
      navChangelog: "Changelog",
      navPartner: "Partners",
      navPlay: "Play now",

      pEyebrow: "Partner · Ecosystem",
      pTitle: "Things we actually use",
      pLede:
        "This page lists exactly one thing: a service that genuinely helps run this project and that we use ourselves. It blocks no feature and sits behind no paywall — partner content only lives here and in the single bar at the top of the page.",
      pDiscloseTag: "Partner Note",
      pDisclose:
        "Ecosystem partner links carry rel=\"sponsored\". External services are independently operated by their providers and never affect free gameplay.",
      pCta: "Visit OpenDesign Go",
      pCtaWhy: "Why we recommend it",
      pCtaDocs: "Setup guide",
      pStatPartners: "Partner entries (quality over quantity)",
      pStatLock: "Features gated by partners",
      pStatPrice: "Difference in your price",
      pStatSetup: "From key to first match",

      pWhyTitle: "Why we recommend it",
      pWhySub:
        "Every reason here grows out of a real need of this project — not a rented ad slot.",
      pWhy1Tag: "Real gap",
      pWhy1Title: "AI opponents need your own endpoint",
      pWhy1Desc:
        "The LLM opponent ships with no built-in key: you supply an OpenAI-compatible API base. Not everyone has usable credit sitting around.",
      pWhy2Tag: "Less friction",
      pWhy2Title: "One key across many models",
      pWhy2Desc:
        "Want to switch between DeepSeek, Kimi, GLM and Qwen? No separate signup, top-up and key per vendor — changing the model is one form field.",
      pWhy3Tag: "Stability",
      pWhy3Title: "A backup route when upstream wobbles",
      pWhy3Desc:
        "A 429 or timeout mid-match is a real failure mode. A routing layer fails over to a backup route on upstream limits or outages — one less interruption than a single direct connection.",

      pCardTitle: "Current partner",
      pCardSub:
        "Below is their public positioning, item by item. Where the numbers disagree, we say so.",
      pBadge: "Ecosystem partner",
      pCardDesc:
        "The subscription tier of OpenDesign Router: one plan for language, image, video and audio models behind a single routing layer. The part that matters for MapleStrike: it exposes Chat Completions, Responses and Messages endpoints, so a key plus the base_url from the console drops straight into the game settings.",
      pCardCta: "See the official site",
      pCardCtaSetup: "How to wire it in",
      pFactsTitle: "Public claims at a glance",
      pFactModelsK: "Model count",
      pFactModelsV:
        "The hero says 100+, the plan cards say 15 / 52 / 58. Trust the model list in your own console.",
      pFactFamilyK: "Families",
      pFactFamilyV:
        "GPT · DeepSeek · Claude · Kimi · Gemini · Grok · GLM · Qwen · MiMo · Hunyuan",
      pFactApiK: "Endpoints",
      pFactApiV: "Chat Completions · Responses · Messages",
      pFactSlaK: "Routing",
      pFactSlaV:
        "Advertised 99.99% SLA with automatic failover to a backup route on upstream limits or errors",
      pFactBillK: "Billing",
      pFactBillV:
        "Reserve credits first, settle on the complete response, release the reservation on upstream errors — failures are not billed",
      pFactPrivK: "Privacy",
      pFactPrivV: "Officially states prompts and responses are not stored",
      pFactSeatK: "Seats",
      pFactSeatV: "Unlimited seats; shared team credits with no per-seat fee",
      pFactPriceK: "From",
      pFactPriceV:
        "Go tier at $7/mo billed yearly; first month $8, advertised as up to $220 of equivalent usage",

      pSetupTitle: "Three steps into the game",
      pSetupSub:
        "The game only speaks OpenAI Chat Completions, so what you fill in is a base_url that serves /chat/completions.",
      pStep1T: "Create an API key",
      pStep1D:
        "Open the console, go to API keys and create one. The key is shown once — store it in your password manager first.",
      pStep2T: "Copy the base_url and model name",
      pStep2D:
        "Use the address and model names from the console quick-start. Don't copy stale formats from random posts — paths differ between gateways.",
      pStep3T: "Fill in the settings and start a match",
      pStep3D:
        "Main menu → Settings → AI opponent, fill API Base / API Key / Model, save, then start a human-vs-AI match and watch the CoT telemetry.",
      pCopy: "Copy",
      pSetupNote:
        "If your chosen model only exposes Messages or Responses, convert it at the gateway or pick a model that supports Chat Completions.",

      pLimitTitle: "What it does not solve",
      pLimitSub:
        "Stating the boundaries is more useful than listing only upsides — it tells you whether this is worth paying for.",
      pLimit1T: "There is no free tier.",
      pLimit1D:
        "Free seats add no credits, so you must pay before calling. Prefer not to spend? The built-in tactical AI stays free.",
      pLimit2T: "The lowest tier excludes image and video.",
      pLimit2D:
        "Go mainly covers text/coding credit and GPT / Claude are unavailable there. Fine for text-only opponents, but don't buy the entry tier expecting 100+ models.",
      pLimit3T: "A router does not upgrade the model.",
      pLimit3D:
        "A cheap tier behaves like a cheap tier. Opponent quality depends on the model you pick; swapping gateways will not make it smarter.",
      pLimit4T: "The project has no dependency on it.",
      pLimit4D:
        "No key, no signup — every mode still plays. Delete this page and not a single feature goes missing.",

      pSupportTitle: "Help without spending money",
      pSupportSub: "These matter more to an open-source project than a payment.",
      pSup1Tag: "Star",
      pSup1T: "Leave a star",
      pSup1D: "The cheapest and most effective support — it helps others find the project.",
      pSup2Tag: "Issue",
      pSup2T: "File a real problem",
      pSup2D: "A bug report with reproduction steps is worth more than any promotion.",
      pSup2L: "Start a discussion",
      pSup3Tag: "Docs",
      pSup3T: "Improve a paragraph",
      pSup3D: "Tutorials and FAQ ship with every release; any missing step is a welcome PR.",
      pSup3L: "Open the docs center",
      pSupportTip:
        "You can also tip the author voluntarily — QR codes and every official channel are in the Support section of the home page.",

      pFooter:
        "MapleStrike · Section 07 — Community License v1.0 · Author: 鸿枫 (hongmaple)"
    },

    zh: {
      navHome: "首页",
      navDocs: "文档中心",
      navCommunity: "社区反馈",
      navChangelog: "更新记录",
      navPartner: "生态伙伴",
      navPlay: "立即试玩",

      pEyebrow: "Partner · 生态伙伴",
      pTitle: "我们自己在用的东西",
      pLede:
        "这一页只放一件东西：对跑这个项目确有帮助、我们自己也在用的服务。它不挡任何功能，也没有付费墙——伙伴内容只出现在这里和页顶那一条横幅里。",
      pDiscloseTag: "合作说明",
      pDisclose:
        "生态合作伙伴外链均按规范标注 rel=\"sponsored\"，外部服务由对应平台独立提供，不影响本站全部免费功能。",
      pCta: "前往 OpenDesign Go",
      pCtaWhy: "为什么推荐",
      pCtaDocs: "配置教程",
      pStatPartners: "伙伴条目（宁缺勿滥）",
      pStatLock: "被伙伴影响的功能",
      pStatPrice: "你的价格差异",
      pStatSetup: "填完 Key 到开局",

      pWhyTitle: "为什么推荐它",
      pWhySub: "推荐理由都长在这个项目的真实需求上，不是「随便接个广告位」。",
      pWhy1Tag: "真实缺口",
      pWhy1Title: "AI 对手需要你自己填端点",
      pWhy1Desc:
        "人机对战里的「大模型对手」不内置任何 Key，需要你填一个 OpenAI 兼容的 API Base。不是所有人手边都有一份现成可用的额度。",
      pWhy2Tag: "省事",
      pWhy2Title: "一份 Key 覆盖多家模型",
      pWhy2Desc:
        "想在 DeepSeek、Kimi、GLM、Qwen 之间换着打，不必为每一家单独注册、充值、记 Key——换模型只改一个表单字段。",
      pWhy3Tag: "稳定性",
      pWhy3Title: "上游抖动时有备用路由",
      pWhy3Desc:
        "对局打到一半模型 429 或超时是真实会踩的坑。聚合层在上游限额或故障时切换备用路由，比单点直连少一次中断。",

      pCardTitle: "当前伙伴",
      pCardSub: "下面是它在官方页面上的公开口径，逐条标注；有出入的地方我们如实写出来。",
      pBadge: "生态伙伴",
      pCardDesc:
        "OpenDesign Router 的套餐体系，一个订阅接通语言、图像、视频、音频模型的聚合路由。对 MapleStrike 最相关的部分：它对外提供 Chat Completions / Responses / Messages 三类端点，控制台创建 Key 后拿到 base_url，就能直接填进游戏设置。",
      pCardCta: "去官网看看",
      pCardCtaSetup: "怎么接进游戏",
      pFactsTitle: "公开口径一览",
      pFactModelsK: "模型规模",
      pFactModelsV:
        "首屏写 100+，各档套餐写 15 / 52 / 58 个；以你账号控制台的实际列表为准",
      pFactFamilyK: "模型家族",
      pFactFamilyV: "GPT · DeepSeek · Claude · Kimi · Gemini · Grok · GLM · Qwen · MiMo · 混元",
      pFactApiK: "端点类型",
      pFactApiV: "Chat Completions · Responses · Messages",
      pFactSlaK: "路由",
      pFactSlaV: "官方称 99.99% SLA，上游限额或故障时自动切换备用路由",
      pFactBillK: "计费",
      pFactBillV: "先预留额度、按完整响应结算，上游报错释放预留（失败不计费）",
      pFactPrivK: "隐私",
      pFactPrivV: "官方声明不存储 prompt 与响应",
      pFactSeatK: "席位",
      pFactSeatV: "不限席位，团队共享额度不额外收席位费",
      pFactPriceK: "起价",
      pFactPriceV: "Go 档年付折后 $7/月起；首月 $8，官方称最高可得 $220 等值用量",

      pSetupTitle: "三步接进游戏",
      pSetupSub:
        "游戏只按 OpenAI Chat Completions 格式发请求，所以填的是「能直出 /chat/completions 的 base_url」。",
      pStep1T: "在控制台建一个 API Key",
      pStep1D:
        "登录后进控制台，API Keys 页面新建一个 Key。Key 只显示一次，先存进密码管理器。",
      pStep2T: "抄下 base_url 与模型名",
      pStep2D:
        "用控制台「快速接入」给出的地址与模型名，别照抄网上的旧格式——各家路径口径不一样。",
      pStep3T: "填进游戏设置后开局",
      pStep3D:
        "主菜单 → 设置 → AI 对手，填 API Base / API Key / 模型名，保存后开一局人机对战即可看到 CoT 遥测。",
      pCopy: "复制",
      pSetupNote:
        "如果所选模型只暴露 Messages / Responses 端点，需要在网关侧转换，或换一个支持 Chat Completions 的模型。",

      pLimitTitle: "它不解决什么",
      pLimitSub: "把边界写清楚，比只写优点有用——你才知道这笔钱该不该花。",
      pLimit1T: "没有免费层。",
      pLimit1D: "免费席位不产生额度，要先付费才能调用；不想花钱就继续用内置战术 AI，那是免费的。",
      pLimit2T: "最低档不含图像与视频。",
      pLimit2D:
        "Go 档主要覆盖文本编程额度，GPT / Claude 在最低档不可用；只打文字对手够用，但别按「100+ 模型」的预期买最低档。",
      pLimit3T: "聚合层不提升模型本身。",
      pLimit3D:
        "便宜档的模型就是便宜档的水平；对手的战术质量取决于你选的模型，换网关不会让它变聪明。",
      pLimit4T: "本项目与它没有技术依赖。",
      pLimit4D:
        "不填 Key、不注册，游戏的全部玩法照常可玩；这一页删掉也不会少一行功能。",

      pSupportTitle: "不花钱也能帮到项目",
      pSupportSub: "比起付费，这几件事对开源项目更有用。",
      pSup1Tag: "Star",
      pSup1T: "给个 Star",
      pSup1D: "最省力也最有效的支持，能让更多人看到这个项目。",
      pSup2Tag: "Issue",
      pSup2T: "提一个真实问题",
      pSup2D: "带复现步骤的 Bug 报告比任何推广都有价值。",
      pSup2L: "发起讨论",
      pSup3Tag: "Docs",
      pSup3T: "补一段文档",
      pSup3D: "教程与 FAQ 都随发版同步，缺哪一步都可以直接提 PR。",
      pSup3L: "打开文档中心",
      pSupportTip: "也可以自愿打赏作者：赞赏码与全部官方渠道在首页「作者与打赏」区块。",

      pFooter: "枫击 MapleStrike · 第七区 — Community License v1.0 · 作者：鸿枫 (hongmaple)"
    }
  };

  var lang = "zh";

  try {
    var saved = localStorage.getItem(LANG_KEY);
    if (saved === "zh" || saved === "en") lang = saved;
    var theme = localStorage.getItem(THEME_KEY);
    if (theme === "light" || theme === "dark") {
      document.documentElement.setAttribute("data-theme", theme);
    }
  } catch (_) {}

  function el(id) { return document.getElementById(id); }

  function applyLang() {
    var dict = I18N[lang];
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
    var btn = el("langToggle");
    if (btn) btn.textContent = lang === "zh" ? "EN" : "中文";
    document.querySelectorAll("[data-i18n]").forEach(function (node) {
      var key = node.getAttribute("data-i18n");
      if (dict[key] !== undefined) node.textContent = dict[key];
    });
    if (window.MapleBanner && typeof window.MapleBanner.setLang === "function") {
      window.MapleBanner.setLang(lang);
    }
    /* 全站搜索的占位文案与索引同样跟随语言 */
    if (window.MapleSearch && typeof window.MapleSearch.setLang === "function") {
      window.MapleSearch.setLang(lang);
    }
    /* 顶部导航的标签与分组文案同样跟随语言 */
    if (window.MapleNav && typeof window.MapleNav.setLang === "function") {
      window.MapleNav.setLang(lang);
    }
    /* 页头统计 HUD 的标签同样跟随语言 */
    if (window.MapleStats && typeof window.MapleStats.setLang === "function") {
      window.MapleStats.setLang(lang);
    }
    /* 求 Star 引导文案同样跟随语言 */
    if (window.MapleStarCta && typeof window.MapleStarCta.setLang === "function") {
      window.MapleStarCta.setLang(lang);
    }
  }

  function renderVersion() {
    var data = window.MAPLESTRIKE_RELEASES || null;
    var v = data && data.version ? "v" + data.version : "";
    if (!v) return;
    document.querySelectorAll("[data-version]").forEach(function (node) {
      node.textContent = v;
    });
  }

  var lt = el("langToggle");
  if (lt) lt.addEventListener("click", function () {
    lang = lang === "zh" ? "en" : "zh";
    try { localStorage.setItem(LANG_KEY, lang); } catch (_) {}
    applyLang();
  });

  var tt = el("themeToggle");
  if (tt) tt.addEventListener("click", function () {
    var cur = document.documentElement.getAttribute("data-theme") || "dark";
    var next = cur === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try { localStorage.setItem(THEME_KEY, next); } catch (_) {}
  });

  var copyBtn = el("copyCfg");
  if (copyBtn) copyBtn.addEventListener("click", function () {
    var text = (el("cfgSample") || {}).textContent || "";
    var done = function () {
      copyBtn.textContent = lang === "zh" ? "已复制" : "Copied";
      setTimeout(function () { copyBtn.textContent = I18N[lang].pCopy; }, 1400);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(done);
    } else {
      var ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch (_) {}
      document.body.removeChild(ta);
      done();
    }
  });

  renderVersion();
  applyLang();

  /* 供门禁/单测检查：键必须双向对齐 */
  window.MapleSponsor = { dict: I18N, keys: Object.keys(I18N.zh) };
})();
