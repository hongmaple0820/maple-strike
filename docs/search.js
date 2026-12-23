/* MapleStrike 全站搜索 — 零依赖
   索引 = 静态入口（页面区块 / 武器地图皮肤 / 伙伴页 / 版本记录）
        + 站内文档正文（docs/content/*.md，按语言切片后按标题分节）
   设计约束：
   1. 不引入任何第三方库，也不用服务端；首次打开搜索时才拉 Markdown。
   2. 纯函数（buildIndex / rank / mark / excerpt / splitMarkdown）全部导出，
      便于 node --test 直接断言，不依赖 DOM。
   3. 没有 DOM（测试沙箱 / file:// 异常）时只导出纯函数，不抛错。 */
(function () {
  "use strict";

  var DOC_META = [
    { key: "tutorials", file: "tutorials.md", zh: "使用教程", en: "Tutorials" },
    { key: "faq", file: "faq.md", zh: "常见问题", en: "FAQ" },
    { key: "roadmap", file: "roadmap.md", zh: "更新路线图", en: "Roadmap" },
    { key: "changelog", file: "changelog.md", zh: "版本更新记录", en: "Changelog" }
  ];

  /* 静态入口：Markdown 里没有的内容（页面区块、武器名、伙伴页、试玩入口） */
  var SEED = [
    { href: "./index.html", zh: { t: "首页 · 项目简介", d: "AI 原生 WebGL 战术竞技场，零外部素材、零 npm 运行时依赖。", k: "home start 首页 简介 overview" } },
    { href: "./index.html#features", zh: { t: "核心架构", d: "程序化世界与音频、LLM 竞技场、30Hz 原生 WebSocket、2v2 AI 僚机、成长体系、10Hz 回放。", k: "features architecture 架构 特性 程序化 audio replay" } },
    { href: "./index.html#arsenal", zh: { t: "武器 / 地图 / 皮肤", d: "4 把武器、3 张 3D 地图、6 套 Canvas2D PBR 皮肤与解锁条件。", k: "arsenal weapons maps skins 武器 地图 皮肤 涂装" } },
    { href: "./index.html#install", zh: { t: "零依赖快速开始", d: "Node.js ≥ 18，无需 npm install；一条命令启动本地对局。", k: "install quickstart npm start 快速开始 安装 启动" } },
    { href: "./index.html#protocol", zh: { t: "Agent 协议 section07.agent.v1", d: "纯 GET 轮询接口，外部 Agent 与大模型接入对局的完整字段说明。", k: "protocol agent api 协议 智能体 接口" } },
    { href: "./index.html#roadmap", zh: { t: "更新路线图", d: "已完成、进行中、计划中、评估中四档进度。", k: "roadmap 路线图 计划 进度" } },
    { href: "./index.html#changelog", zh: { t: "版本更新记录", d: "逐版本变更条目，版本号与 package.json 绑定。", k: "changelog release version 更新记录 版本" } },
    { href: "./index.html#community", zh: { t: "社区反馈与实时数据", d: "真实 GitHub Issues 讨论、Star、下载量与站点访问统计。", k: "community issues github feedback 社区 反馈 讨论" } },
    { href: "./index.html#license", zh: { t: "开源协议与署名", d: "MapleStrike Community License v1.0：非商业免费，商用需授权。", k: "license 协议 授权 商用 署名 copyright" } },
    { href: "./index.html#sponsor", zh: { t: "支持项目", d: "开源项目接受赞助与生态合作，全部合作都会明确披露。", k: "sponsor donate support 赞助 支持 捐赠" } },
    { href: "./docs.html", zh: { t: "文档中心", d: "站内阅读教程、常见问题、路线图与更新记录，无需跳转 GitHub。", k: "docs 文档 教程 阅读 中心" } },
    { href: "./sponsor.html", zh: { t: "生态伙伴 · OpenDesign Go", d: "自备 OpenAI 兼容 API Base 的模型路由方案，含推广披露与边界说明。", k: "partner sponsor opendesign llm api 伙伴 模型 路由 推广" } },
    { href: "https://blacksite.hongmaple.top/", ext: true, zh: { t: "立即试玩（浏览器直接开局）", d: "无需下载安装，打开即玩；支持速配、战役、无尽与观战广场。", k: "play demo game 试玩 开局 下载" } },

    { href: "./index.html#arsenal", zh: { t: "武器 · MK18 MOD 1", d: "5.56×45 全自动均衡主战步枪，中距离点射与压制。", k: "mk18 rifle 步枪 556 全自动" } },
    { href: "./index.html#arsenal", zh: { t: "武器 · MP7A2", d: "4.6×30 高射速近战冲锋枪，移动散布极小。", k: "mp7 smg 冲锋枪 近战 射速" } },
    { href: "./index.html#arsenal", zh: { t: "武器 · M24 SWS", d: "7.62×51 栓动精确射手步枪，开镜零散布。", k: "m24 sniper 狙击 栓动 精确射手" } },
    { href: "./index.html#arsenal", zh: { t: "武器 · M870 MCS", d: "12 号 8 弹丸泵动霰弹枪，拐角爆发力强。", k: "m870 shotgun 霰弹枪 泵动 近距" } },
    { href: "./index.html#arsenal", zh: { t: "地图 · section07 黄昏工业区", d: "默认地图：下沉庭院、二楼高架、红油桶殉爆点。", k: "section07 industrial 工业区 默认地图 油桶" } },
    { href: "./index.html#arsenal", zh: { t: "地图 · harbor 暴雨夜战", d: "动态雨丝集装箱码头，双层迷宫与高位狙击平台。", k: "harbor rain 暴雨 码头 集装箱 雨" } },
    { href: "./index.html#arsenal", zh: { t: "地图 · datacenter 赛博核心", d: "对称量子机房竞技场，中央算力柱与四向斜坡。", k: "datacenter cyber 赛博 机房 对称" } },
    { href: "./index.html#arsenal", zh: { t: "皮肤 · Tactical Black / Arctic Camo", d: "默认战术黑与雪原数码迷彩涂装。", k: "skin camo 皮肤 涂装 迷彩 战术黑" } },
    { href: "./index.html#arsenal", zh: { t: "皮肤 · Carbon Race / Maple Gold", d: "碳纤维竞赛纹与枫红鎏金典藏涂装。", k: "skin carbon maple gold 皮肤 碳纤维 鎏金" } },
    { href: "./index.html#arsenal", zh: { t: "皮肤 · Cyber Circuit / Obsidian Chrome", d: "冰蓝算力电路与黑曜镀铬传奇涂装。", k: "skin cyber obsidian chrome 皮肤 电路 镀铬" } }
  ];

  /* English 词条与中文一一对应，靠 index 对齐（改条目时两边一起改） */
  var SEED_EN = [
    "Home · project overview|AI-native WebGL tactical arena with zero external assets and zero npm runtime dependencies.|home start overview intro",
    "Core architecture|Procedural world & audio, LLM arena, 30Hz native WebSocket, 2v2 AI wingman, progression, 10Hz replay.|features architecture procedural audio replay",
    "Weapons / maps / skins|Four weapons, three 3D arenas, six Canvas2D PBR skins and their unlock rules.|arsenal weapons maps skins camo",
    "Zero-dependency quick start|Node.js >= 18, no npm install; one command boots a local match.|install quickstart npm start setup run",
    "Agent protocol section07.agent.v1|Pure GET polling interface with the full field reference for external agents and LLMs.|protocol agent api interface",
    "Roadmap|Shipped, in progress, planned and under evaluation.|roadmap plan progress",
    "Changelog|Version-by-version notes; the version badge is bound to package.json.|changelog release version notes",
    "Community & live numbers|Real GitHub Issues discussions, stars, downloads and page-view stats.|community issues github feedback discuss",
    "License & attribution|MapleStrike Community License v1.0: free for noncommercial use, commercial use needs a license.|license commercial copyright terms",
    "Support the project|The project accepts sponsorships and ecosystem partnerships, all disclosed explicitly.|sponsor donate support backing",
    "Docs center|Read tutorials, FAQ, roadmap and changelog in-site without jumping to GitHub.|docs documentation tutorial reading",
    "Ecosystem partner · OpenDesign Go|Model routing for bring-your-own OpenAI-compatible API base, with affiliate disclosure and limits.|partner sponsor opendesign llm api routing",
    "Play now (in-browser)|No download needed; quick match, campaign, endless and the spectator plaza.|play demo game browser",
    "Weapon · MK18 MOD 1|5.56x45 balanced full-auto rifle for mid-range control.|mk18 rifle 556 assault",
    "Weapon · MP7A2|4.6x30 high-RPM CQB SMG with tight moving spread.|mp7 smg close quarters rpm",
    "Weapon · M24 SWS|7.62x51 bolt-action marksman rifle with zero ADS spread.|m24 sniper bolt marksman",
    "Weapon · M870 MCS|12-gauge 8-pellet pump shotgun, brutal around corners.|m870 shotgun pump pellets",
    "Map · section07 Dusk Industrial|Default arena: sunken courtyard, 2F catwalk, red explosive barrels.|section07 industrial default barrels",
    "Map · harbor Stormy Night|Dynamic-rain container port with a two-level maze and sniper perches.|harbor rain containers port",
    "Map · datacenter Cyber Core|Symmetric quantum server arena with a central pillar and four ramps.|datacenter cyber symmetric arena",
    "Skin · Tactical Black / Arctic Camo|Default matte gunmetal and procedural digital snow camouflage.|skin camo tactical snow",
    "Skin · Carbon Race / Maple Gold|Woven carbon-fibre weave and crimson lacquer with gold filigree.|skin carbon maple gold lacquer",
    "Skin · Cyber Circuit / Obsidian Chrome|Glowing cyan PCB traces and mirror-polished obsidian chrome.|skin cyber obsidian chrome circuit"
  ];

  var I18N = {
    zh: {
      sOpen: "搜索全站", sPlaceholder: "搜索文档、玩法、武器、版本…",
      sTitle: "全站搜索", sHint: "试试：发版、WebSocket、M24、EADDRINUSE",
      sEmpty: "没有匹配结果，换个关键词试试（支持中英混排与空格分词）",
      sFoot: "↑↓ 选择 · Enter 打开 · Esc 关闭 · 直接输入 / 或 Ctrl+K 唤起",
      sCount: "{n} 条结果", sDocs: "站内文档", sSite: "站点",
      sLoading: "正在载入站内文档…", sError: "文档正文未能载入（file:// 预览时正常），仅搜索站点内容",
      sNoJs: "搜索不可用：脚本未加载"
    },
    en: {
      sOpen: "Search the site", sPlaceholder: "Search docs, gameplay, weapons, releases…",
      sTitle: "Search", sHint: "Try: release, WebSocket, M24, EADDRINUSE",
      sEmpty: "No matches — try another keyword (Chinese and English both work)",
      sFoot: "↑↓ to move · Enter to open · Esc to close · press / or Ctrl+K anywhere",
      sCount: "{n} results", sDocs: "Docs", sSite: "Site",
      sLoading: "Loading in-site docs…", sError: "Docs text unavailable (normal on file:// preview); searching site content only",
      sNoJs: "Search unavailable: script not loaded"
    }
  };

  /* ---------- 纯函数层 ---------- */

  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function rxEsc(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function norm(s) {
    return String(s == null ? "" : s).toLowerCase()
      .replace(/[\u3000\u00a0]/g, " ").replace(/\s+/g, " ").trim();
  }

  function tokens(q) {
    return norm(q).split(" ").filter(function (t) { return t.length > 0; });
  }

  /* Markdown → 纯文本（保留命令与链接文字，去掉标记噪声） */
  function stripMd(s) {
    return String(s == null ? "" : s)
      .replace(/```[a-zA-Z0-9_-]*\n?/g, "\n")
      .replace(/`([^`]*)`/g, "$1")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/^\s{0,3}>\s?/gm, "")
      .replace(/^\s{0,3}\|\s?/gm, "")
      .replace(/\|/g, " ")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/\*([^*]+)\*/g, "$1")
      .replace(/^\s{0,3}[-*+]\s+/gm, "")
      .replace(/^\s{0,3}\d+\.\s+/gm, "")
      .replace(/^\s{0,3}#{1,6}\s+/gm, "")
      .replace(/[ \t]+/g, " ")
      .replace(/\n{2,}/g, "\n")
      .trim();
  }

  /* 标题只做行内清洗：保留 "2." "Q1." 这类编号，正文才用 stripMd */
  function cleanHeading(s) {
    return String(s == null ? "" : s)
      .replace(/`([^`]*)`/g, "$1")
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/\*([^*]+)\*/g, "$1")
      .replace(/\s+/g, " ")
      .trim();
  }

  /* 以 "## English" 为界按语言切片（与 docs.js 同一约定） */
  function sliceLang(text, lang) {
    var parts = String(text == null ? "" : text).split(/^##\s+English\s*$/m);
    if (parts.length < 2) return String(text || "");
    if (lang === "zh") return parts[0];
    return "## English\n" + parts.slice(1).join("\n## English\n");
  }

  /* Markdown → 分节条目：标题链最后两级当作条目名，正文当摘要源 */
  function splitMarkdown(src, meta, lang) {
    var lines = String(src == null ? "" : src).replace(/\r\n/g, "\n").split("\n");
    var out = [];
    var stack = [];
    var buf = [];
    var inFence = false;

    function flush() {
      var body = stripMd(buf.join("\n"));
      buf = [];
      if (!body) return;
      if (!stack.length) return;
      var names = stack.map(function (s) { return s.text; }).filter(Boolean);
      if (!names.length) return;
      var title = names.slice(-2).join(" · ");
      out.push({
        href: "./docs.html?h=" + encodeURIComponent(names[names.length - 1]) + "#" + meta.key,
        title: title,
        body: body,
        page: lang === "zh" ? meta.zh : meta.en,
        group: "docs",
        doc: meta.key
      });
    }

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (/^\s*```/.test(line)) { inFence = !inFence; buf.push(line); continue; }
      var h = !inFence && line.match(/^(#{1,6})\s+(.*)$/);
      if (h) {
        flush();
        var lvl = h[1].length;
        while (stack.length && stack[stack.length - 1].lvl >= lvl) stack.pop();
        stack.push({ lvl: lvl, text: cleanHeading(h[2]) });
        continue;
      }
      buf.push(line);
    }
    flush();
    return out;
  }

  /* 规范化索引：大小写折叠 + 标题/正文分开存，便于加权 */
  function buildIndex(items) {
    var list = Array.isArray(items) ? items : [];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var it = list[i] || {};
      var title = String(it.title || "").trim();
      if (!title) continue;
      out.push({
        href: it.href || "./index.html",
        title: title,
        body: String(it.body || ""),
        page: String(it.page || ""),
        group: it.group || "site",
        doc: it.doc || "",
        ext: !!it.ext,
        keys: String(it.keys || ""),
        hayTitle: norm(title + " " + (it.keys || "")),
        hayBody: norm(it.body || "")
      });
    }
    return out;
  }

  /* 排序：标题命中权重远高于正文；整串命中再加成 */
  function rank(index, query) {
    var ts = tokens(query);
    if (!ts.length) return [];
    var list = Array.isArray(index) ? index : [];
    var phrase = norm(query);
    var strict = [];
    var loose = [];

    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      var score = 0;
      var hits = 0;
      for (var j = 0; j < ts.length; j++) {
        var t = ts[j];
        var posT = it.hayTitle.indexOf(t);
        var posB = it.hayBody.indexOf(t);
        if (posT < 0 && posB < 0) continue;
        hits++;
        if (posT >= 0) score += posT === 0 ? 13 : 9;
        if (posB >= 0) score += 2;
      }
      if (!hits) continue;
      if (it.hayTitle.indexOf(phrase) >= 0) score += 14;
      else if (it.hayBody.indexOf(phrase) >= 0) score += 5;
      var row = { item: it, score: score };
      if (hits === ts.length) strict.push(row);
      else loose.push(row);
    }

    function cmp(a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return a.item.title.length - b.item.title.length;
    }
    strict.sort(cmp);
    loose.sort(cmp);
    return strict.concat(loose);
  }

  /* 摘要：围绕最早命中位置截窗，两端加省略号 */
  function excerpt(body, query, width) {
    width = width || 120;
    var flat = String(body == null ? "" : body).replace(/\s+/g, " ").trim();
    if (flat.length <= width) return flat;
    var hay = flat.toLowerCase();
    var ts = tokens(query);
    var idx = -1;
    for (var i = 0; i < ts.length; i++) {
      var p = hay.indexOf(ts[i]);
      if (p >= 0 && (idx < 0 || p < idx)) idx = p;
    }
    if (idx < 0) return flat.slice(0, width) + "…";
    var start = Math.max(0, idx - Math.floor(width / 3));
    return (start > 0 ? "…" : "") + flat.slice(start, start + width) +
      (start + width < flat.length ? "…" : "");
  }

  /* 高亮：先转义再包 <mark>，天然免疫注入 */
  function mark(text, query) {
    var safe = esc(text);
    var ts = tokens(query).sort(function (a, b) { return b.length - a.length; });
    if (!ts.length) return safe;
    var re = new RegExp("(" + ts.map(function (t) { return rxEsc(esc(t)); }).join("|") + ")", "gi");
    return safe.replace(re, "<mark>$1</mark>");
  }

  /* ---------- 索引装配 ---------- */

  function seedItems(lang) {
    var out = [];
    for (var i = 0; i < SEED.length; i++) {
      var src = lang === "zh" ? SEED[i].zh : parseEn(SEED_EN[i]);
      if (!src) continue;
      out.push({
        href: SEED[i].href, ext: !!SEED[i].ext, group: "site",
        page: lang === "zh" ? "站点" : "Site",
        title: src.t, body: src.d, keys: src.k
      });
    }
    return out;
  }

  function parseEn(row) {
    if (!row) return null;
    var p = String(row).split("|");
    if (p.length < 3) return null;
    return { t: p[0], d: p[1], k: p[2] };
  }

  /* 版本更新记录也进索引：用户经常按版本号或功能名找 */
  function releaseItems(lang) {
    var data = (typeof window !== "undefined" && window.MAPLESTRIKE_RELEASES) || {};
    var list = data.changelog || [];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var rel = list[i] || {};
      var items = (lang === "zh" ? rel.itemsZh : rel.itemsEn) || [];
      var title = (lang === "zh" ? rel.titleZh : rel.titleEn) || "";
      out.push({
        href: "./index.html#changelog", group: "site",
        page: lang === "zh" ? "站点" : "Site",
        title: "v" + rel.version + " · " + title,
        body: items.join("；"),
        keys: "v" + rel.version + " " + rel.version + " " + rel.date
      });
    }
    return out;
  }

  /* ---------- DOM 层 ---------- */

  function el(id) { return document.getElementById(id); }

  var lang = "zh";
  try {
    var saved = localStorage.getItem("maplestrike.site.lang");
    if (saved === "zh" || saved === "en") lang = saved;
  } catch (_) {}

  var index = [];
  var rawDocs = {};
  var docsState = "idle";   // idle | loading | ready | error
  var results = [];
  var active = -1;
  var isOpen = false;
  var lastFocus = null;

  function t(key) {
    var d = I18N[lang] || I18N.zh;
    return d[key] || (I18N.zh[key] || key);
  }

  function rebuild() {
    var items = seedItems(lang).concat(releaseItems(lang));
    for (var key in rawDocs) {
      if (!Object.prototype.hasOwnProperty.call(rawDocs, key)) continue;
      var meta = null;
      for (var i = 0; i < DOC_META.length; i++) if (DOC_META[i].key === key) meta = DOC_META[i];
      if (!meta) continue;
      items = items.concat(splitMarkdown(sliceLang(rawDocs[key], lang), meta, lang));
    }
    index = buildIndex(items);
  }

  function loadDocs() {
    if (docsState === "loading" || docsState === "ready") return;
    docsState = "loading";
    var pending = DOC_META.length;
    var failed = 0;
    DOC_META.forEach(function (meta) {
      fetch("./content/" + meta.file, { cache: "no-cache" })
        .then(function (res) {
          if (!res.ok) throw new Error("HTTP " + res.status);
          return res.text();
        })
        .then(function (txt) { rawDocs[meta.key] = txt; })
        .catch(function () { failed++; })
        .then(function () {
          pending--;
          if (pending) return;
          docsState = failed === DOC_META.length ? "error" : "ready";
          rebuild();
          if (isOpen) paint(el("searchInput") ? el("searchInput").value : "");
        });
    });
  }

  function openOverlay() {
    var box = el("searchOverlay");
    if (!box) return;
    lastFocus = document.activeElement || null;
    box.hidden = false;
    box.classList.add("is-open");
    isOpen = true;
    try { document.body.style.overflow = "hidden"; } catch (_) {}
    var input = el("searchInput");
    if (input) { input.value = ""; setTimeout(function () { input.focus(); }, 10); }
    if (!index.length) rebuild();
    loadDocs();
    paint("");
  }

  function closeOverlay() {
    var box = el("searchOverlay");
    if (!box) return;
    var inside = !!(document.activeElement && box.contains(document.activeElement));
    box.hidden = true;
    box.classList.remove("is-open");
    isOpen = false;
    active = -1;
    try { document.body.style.overflow = ""; } catch (_) {}
    /* 焦点归位：优先还给打开前的元素；若它不可聚焦（body）或本身就在面板里，
       退回搜索按钮。否则焦点会滞留在一个隐藏的输入框上，害得下一次 "/" 被
       当成「正在输入」而静默失效。 */
    var back = el("searchBtn");
    if (lastFocus && lastFocus !== document.body && lastFocus.focus && !box.contains(lastFocus)) back = lastFocus;
    if (inside && document.activeElement && document.activeElement.blur) {
      try { document.activeElement.blur(); } catch (_) {}
    }
    if (back && back.focus) { try { back.focus(); } catch (_) {} }
  }

  function navigate(item) {
    if (!item) return;
    closeOverlay();
    var target = item.href || "./index.html";
    if (item.ext) { window.open(target, "_blank", "noopener"); return; }

    var hashAt = target.indexOf("#");
    var path = hashAt < 0 ? target : target.slice(0, hashAt);
    var id = hashAt < 0 ? "" : target.slice(hashAt + 1).split("&")[0];
    var here = location.pathname || "";
    // 首页锚点且当前就在首页：平滑滚动，不刷新整页
    var onIndex = /index\.html$/.test(path) && (/index\.html$/.test(here) || /\/$/.test(here) || here === "");
    if (id && onIndex) {
      var node = document.getElementById(id);
      if (node) { node.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
    }
    location.href = target;
  }

  function paint(q) {
    var list = el("searchResults");
    var empty = el("searchEmpty");
    var count = el("searchCount");
    var hint = el("searchHint");
    if (!list) return;

    var query = String(q || "").trim();
    results = query ? rank(index, query).slice(0, 24) : [];
    active = -1;

    if (hint) hint.textContent = query ? "" : t("sHint");
    if (count) {
      count.textContent = query ? t("sCount").replace("{n}", String(results.length)) : "";
    }

    if (!query) {
      // 空查询：给 6 条常用入口，避免一片空白
      var top = index.slice(0, 6);
      list.innerHTML = top.map(function (it, i) {
        return '<li class="search-item" role="option" aria-selected="false" data-i="' + i + '">' +
          '<a href="' + esc(it.href) + '"><strong>' + esc(it.title) + "</strong>" +
          '<span class="search-page">' + esc(it.page) + "</span>" +
          '<span class="search-desc">' + esc(excerpt(it.body, "", 90)) + "</span></a></li>";
      }).join("");
      results = top;
    } else {
      list.innerHTML = results.map(function (row, i) {
        var it = row.item;
        return '<li class="search-item" role="option" aria-selected="false" data-i="' + i + '">' +
          '<a href="' + esc(it.href) + '"><strong>' + mark(it.title, query) + "</strong>" +
          '<span class="search-page">' + esc(it.page) + "</span>" +
          '<span class="search-desc">' + mark(excerpt(it.body, query, 120), query) + "</span></a></li>";
      }).join("");
    }

    if (empty) {
      empty.hidden = !(query && !results.length);
      if (query && !results.length) {
        empty.textContent = docsState === "error" ? t("sError") : t("sEmpty");
      }
    }

    list.querySelectorAll("[data-i]").forEach(function (node) {
      node.addEventListener("click", function (e) {
        e.preventDefault();
        navigate(results[Number(node.getAttribute("data-i"))] &&
          (results[Number(node.getAttribute("data-i"))].item || results[Number(node.getAttribute("data-i"))]));
      });
    });
  }

  function move(delta) {
    if (!results.length) return;
    active = (active + delta + results.length) % results.length;
    var nodes = el("searchResults").querySelectorAll("[data-i]");
    for (var i = 0; i < nodes.length; i++) {
      var on = i === active;
      nodes[i].classList.toggle("on", on);
      nodes[i].setAttribute("aria-selected", on ? "true" : "false");
      if (on && nodes[i].scrollIntoView) {
        try { nodes[i].scrollIntoView({ block: "nearest" }); } catch (_) {}
      }
    }
  }

  function pickActive() {
    if (active < 0 || !results.length) return false;
    var row = results[active];
    navigate(row && row.item ? row.item : row);
    return true;
  }

  // 纯函数导出（测试与控制台复用）；没有 DOM 时到此为止
  window.MapleSearch = {
    buildIndex: buildIndex, rank: rank, mark: mark, excerpt: excerpt,
    splitMarkdown: splitMarkdown, sliceLang: sliceLang, stripMd: stripMd,
    tokens: tokens, dict: I18N, seed: SEED, docsMeta: DOC_META, setLang: setLang,
    open: function () { openOverlay(); }, close: function () { closeOverlay(); },
    count: function () { return index.length; }
  };

  function setLang(next) {
    if (next !== "zh" && next !== "en") return;
    lang = next;
    var btn = el("searchBtn");
    if (btn) {
      btn.setAttribute("aria-label", t("sOpen"));
      btn.setAttribute("title", t("sOpen"));
    }
    var input = el("searchInput");
    if (input) {
      input.setAttribute("placeholder", t("sPlaceholder"));
      input.setAttribute("aria-label", t("sTitle"));
    }
    var foot = el("searchFoot");
    if (foot) foot.textContent = t("sFoot");
    var title = el("searchTitle");
    if (title) title.textContent = t("sTitle");
    rebuild();
    if (isOpen) paint(el("searchInput") ? el("searchInput").value : "");
  }

  if (!el("searchOverlay")) return;

  var btn = el("searchBtn");
  if (btn) btn.addEventListener("click", openOverlay);
  var closeBtn = el("searchClose");
  if (closeBtn) closeBtn.addEventListener("click", closeOverlay);
  var overlay = el("searchOverlay");
  if (overlay) overlay.addEventListener("mousedown", function (e) {
    if (e.target === overlay) closeOverlay();
  });

  var input = el("searchInput");
  if (input) input.addEventListener("input", function () { paint(input.value); });

  document.addEventListener("keydown", function (e) {
    var tag = (e.target && e.target.tagName || "").toLowerCase();
    var typing = tag === "input" || tag === "textarea" || (e.target && e.target.isContentEditable);

    if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      if (isOpen) closeOverlay(); else openOverlay();
      return;
    }
    if (!isOpen) {
      if (e.key === "/" && !typing) { e.preventDefault(); openOverlay(); }
      return;
    }
    if (e.key === "Escape") { e.preventDefault(); closeOverlay(); return; }
    if (e.key === "ArrowDown") { e.preventDefault(); move(1); return; }
    if (e.key === "ArrowUp") { e.preventDefault(); move(-1); return; }
    if (e.key === "Enter") { if (pickActive()) e.preventDefault(); }
  });

  setLang(lang);
})();
