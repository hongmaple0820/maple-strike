/* MapleStrike 站内文档阅读器 — 零依赖 Markdown 渲染 + 中英切换
   数据源：docs/content/*.md（由 scripts/sync-docs-content.mjs 从仓库根同步） */
(function () {
  "use strict";

  var DOCS = {
    tutorials: { file: "tutorials.md", zh: "使用教程", en: "Tutorials", repo: "TUTORIALS.md" },
    faq: { file: "faq.md", zh: "常见问题", en: "FAQ", repo: "FAQ.md" },
    roadmap: { file: "roadmap.md", zh: "更新路线图", en: "Roadmap", repo: "ROADMAP.md" },
    changelog: { file: "changelog.md", zh: "版本更新记录", en: "Changelog", repo: "CHANGELOG.md" }
  };

  var REPO = "https://github.com/hongmaple0820/maple-strike";
  var cache = {};
  var currentDoc = "tutorials";
  var lang = "zh";

  try {
    var saved = localStorage.getItem("maplestrike.site.lang");
    if (saved === "zh" || saved === "en") lang = saved;
  } catch (_) {}

  /* ---------- Markdown 渲染 ---------- */

  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function inline(text) {
    var out = esc(text);
    // 行内代码优先，避免里面的标记被继续解析
    var codes = [];
    out = out.replace(/`([^`]+)`/g, function (_m, c) {
      codes.push(c);
      return "\u0000C" + (codes.length - 1) + "\u0000";
    });
    out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (_m, t, href) {
      var ext = /^https?:/i.test(href);
      return '<a href="' + href + '"' + (ext ? ' target="_blank" rel="noopener"' : "") + ">" + t + "</a>";
    });
    // 裸链接 <https://...>
    out = out.replace(/&lt;(https?:\/\/[^&]+?)&gt;/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
    out = out.replace(/\u0000C(\d+)\u0000/g, function (_m, i) {
      return "<code>" + esc(codes[Number(i)]) + "</code>";
    });
    return out;
  }

  function renderTable(lines, start) {
    var header = lines[start];
    var rows = [];
    var i = start + 2;
    while (i < lines.length && /^\s*\|/.test(lines[i])) { rows.push(lines[i]); i++; }
    var cells = function (line) {
      return line.replace(/^\s*\|/, "").replace(/\|\s*$/, "").split("|").map(function (c) { return c.trim(); });
    };
    var html = '<div class="md-table-wrap"><table><thead><tr>' +
      cells(header).map(function (c) { return "<th>" + inline(c) + "</th>"; }).join("") +
      "</tr></thead><tbody>" +
      rows.map(function (r) {
        return "<tr>" + cells(r).map(function (c) { return "<td>" + inline(c) + "</td>"; }).join("") + "</tr>";
      }).join("") + "</tbody></table></div>";
    return { html: html, next: i };
  }

  function renderMarkdown(src) {
    var lines = String(src).replace(/\r\n/g, "\n").split("\n");
    var html = [];
    var i = 0;
    while (i < lines.length) {
      var line = lines[i];

      if (/^\s*```/.test(line)) {
        var buf = [];
        i++;
        while (i < lines.length && !/^\s*```/.test(lines[i])) { buf.push(lines[i]); i++; }
        i++;
        html.push("<pre><code>" + esc(buf.join("\n")) + "</code></pre>");
        continue;
      }

      if (/^\s*$/.test(line)) { i++; continue; }

      var h = line.match(/^(#{1,6})\s+(.*)$/);
      if (h) {
        var lvl = h[1].length;
        html.push("<h" + lvl + ">" + inline(h[2]) + "</h" + lvl + ">");
        i++;
        continue;
      }

      if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) { html.push("<hr />"); i++; continue; }

      if (/^\s*\|/.test(line) && i + 1 < lines.length && /^\s*\|[\s:|-]+\|?\s*$/.test(lines[i + 1])) {
        var t = renderTable(lines, i);
        html.push(t.html);
        i = t.next;
        continue;
      }

      if (/^\s*>/.test(line)) {
        var quote = [];
        while (i < lines.length && /^\s*>/.test(lines[i])) {
          quote.push(lines[i].replace(/^\s*>\s?/, ""));
          i++;
        }
        html.push("<blockquote>" + inline(quote.join(" ")) + "</blockquote>");
        continue;
      }

      if (/^\s*([-*+]|\d+\.)\s+/.test(line)) {
        var ordered = /^\s*\d+\./.test(line);
        var items = [];
        while (i < lines.length && /^\s*([-*+]|\d+\.)\s+/.test(lines[i])) {
          items.push(lines[i].replace(/^\s*([-*+]|\d+\.)\s+/, ""));
          i++;
        }
        var tag = ordered ? "ol" : "ul";
        html.push("<" + tag + ">" + items.map(function (it) { return "<li>" + inline(it) + "</li>"; }).join("") + "</" + tag + ">");
        continue;
      }

      var para = [];
      while (i < lines.length && !/^\s*$/.test(lines[i]) && !/^(#{1,6})\s/.test(lines[i]) &&
        !/^\s*```/.test(lines[i]) && !/^\s*[-*+]\s/.test(lines[i]) && !/^\s*\d+\.\s/.test(lines[i]) &&
        !/^\s*>/.test(lines[i]) && !/^\s*\|/.test(lines[i])) {
        para.push(lines[i]);
        i++;
      }
      if (para.length) html.push("<p>" + inline(para.join(" ")) + "</p>");
      else i++;
    }
    return html.join("\n");
  }

  /* ---------- 语言切片：文档以 "## English" 为界 ---------- */

  function sliceLang(text, want) {
    var parts = String(text).split(/^##\s+English\s*$/m);
    if (parts.length < 2) return text;
    if (want === "zh") return parts[0];
    return "## English\n" + parts.slice(1).join("\n## English\n");
  }

  /* ---------- 加载与渲染 ---------- */

  function el(id) { return document.getElementById(id); }

  /* 版本号统一走 data-version，值来自 releases.js，避免硬编码漂移 */
  function renderVersion() {
    var data = window.MAPLESTRIKE_RELEASES || {};
    if (!data.version) return;
    document.querySelectorAll("[data-version]").forEach(function (node) {
      node.textContent = "v" + data.version;
    });
  }

  function setStatus(msg, isError) {
    var box = el("docStatus");
    if (!box) return;
    box.textContent = msg || "";
    box.className = "doc-status" + (isError ? " error" : "");
    box.style.display = msg ? "block" : "none";
  }

  function renderNav() {
    var nav = el("docTabs");
    nav.innerHTML = Object.keys(DOCS).map(function (key) {
      var d = DOCS[key];
      return '<a class="doc-tab' + (key === currentDoc ? " active" : "") + '" href="#' + key + '" data-doc="' + key + '">' +
        (lang === "zh" ? d.zh : d.en) + "</a>";
    }).join("");
    nav.querySelectorAll("[data-doc]").forEach(function (a) {
      a.addEventListener("click", function (e) {
        e.preventDefault();
        currentDoc = a.getAttribute("data-doc");
        try { history.replaceState(null, "", "#" + currentDoc); } catch (_) {}
        loadDoc();
      });
    });
  }

  function loadDoc() {
    var d = DOCS[currentDoc];
    if (!d) return;
    renderNav();
    var titleEl = el("docTitle");
    if (titleEl) titleEl.textContent = lang === "zh" ? d.zh : d.en;
    var srcLink = el("docSource");
    if (srcLink) {
      srcLink.href = REPO + "/blob/master/" + d.repo;
      srcLink.textContent = d.repo;
    }
    var body = el("docBody");
    body.innerHTML = '<p class="doc-loading">Loading…</p>';
    setStatus("");

    var done = function (text) {
      cache[currentDoc] = text;
      body.innerHTML = renderMarkdown(sliceLang(text, lang));
      renderToc();
      jumpToHeading();
    };

    if (cache[currentDoc]) { done(cache[currentDoc]); return; }

    fetch("./content/" + d.file, { cache: "no-cache" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.text();
      })
      .then(done)
      .catch(function (err) {
        // 降级态：站内取不到就说明原因并给出 GitHub 原文入口，不留白屏
        body.innerHTML = "";
        setStatus("站内文档加载失败（" + err.message + "），可点击右上角「GitHub 原文」直接阅读。", true);
      });
  }

  /* 全站搜索的深链：?h=<标题片段>#<文档key> → 滚到该小节并高亮一次 */
  function jumpToHeading() {
    var want = "";
    try {
      if (typeof URLSearchParams === "function" && location.search) {
        want = new URLSearchParams(location.search).get("h") || "";
      }
    } catch (_) {}
    if (!want) return;
    var needle = String(want).toLowerCase();
    var hs = el("docBody").querySelectorAll("h2, h3, h4");
    for (var i = 0; i < hs.length; i++) {
      if (hs[i].textContent.toLowerCase().indexOf(needle) >= 0) {
        hs[i].classList.add("doc-hit");
        hs[i].scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
    }
  }

  function renderToc() {
    var toc = el("docToc");
    if (!toc) return;
    var hs = el("docBody").querySelectorAll("h2, h3");
    if (!hs.length) { toc.style.display = "none"; return; }
    toc.style.display = "block";
    toc.innerHTML = "<strong>" + (lang === "zh" ? "本页目录" : "On this page") + "</strong>" +
      Array.prototype.map.call(hs, function (h, idx) {
        if (!h.id) h.id = "sec-" + idx;
        return '<a class="toc-' + h.tagName.toLowerCase() + '" href="#' + h.id + '" data-toc="' + h.id + '">' + esc(h.textContent) + "</a>";
      }).join("");
    toc.querySelectorAll("[data-toc]").forEach(function (a) {
      a.addEventListener("click", function (e) {
        e.preventDefault();
        var target = document.getElementById(a.getAttribute("data-toc"));
        if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
  }

  function applyLang() {
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
    var btn = el("langToggle");
    if (btn) btn.textContent = lang === "zh" ? "EN" : "中文";
    renderNav();
    loadDoc();
    /* 页顶轮播横幅自带词典，这里只同步语言 */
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

  /* ---------- 初始化 ---------- */

  // 供测试或控制台复用（纯函数，不依赖 DOM）
  window.MapleDocs = { renderMarkdown: renderMarkdown, sliceLang: sliceLang };

  // 非文档页 / 测试沙箱（没有 docBody）时只导出纯函数，不做任何 DOM 初始化
  if (el("docBody")) {
    var hash = (location.hash || "").replace("#", "");
    if (DOCS[hash]) currentDoc = hash;

    // 顶部导航的 #tutorials / #faq 等锚点同样切文档
    document.querySelectorAll(".doc-top-link").forEach(function (a) {
      a.addEventListener("click", function (e) {
        var key = (a.getAttribute("href") || "").replace("#", "");
        if (!DOCS[key]) return;
        e.preventDefault();
        currentDoc = key;
        try { history.replaceState(null, "", "#" + key); } catch (_) {}
        loadDoc();
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });

    var lt = el("langToggle");
    if (lt) lt.addEventListener("click", function () {
      lang = lang === "zh" ? "en" : "zh";
      try { localStorage.setItem("maplestrike.site.lang", lang); } catch (_) {}
      applyLang();
    });

    var tt = el("themeToggle");
    if (tt) tt.addEventListener("click", function () {
      var cur = document.documentElement.getAttribute("data-theme") || "dark";
      var next = cur === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      try { localStorage.setItem("maplestrike.site.theme", next); } catch (_) {}
    });

    try {
      var savedTheme = localStorage.getItem("maplestrike.site.theme");
      if (savedTheme === "light" || savedTheme === "dark") {
        document.documentElement.setAttribute("data-theme", savedTheme);
      }
    } catch (_) {}

    renderVersion();
    applyLang();
  }
})();
