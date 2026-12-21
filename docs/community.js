/* MapleStrike 社区反馈与站点数据 / Community feedback & live site numbers
   - 讨论列表：GitHub Issues 公开只读 API（无 Token），失败降级为入口链接 + 说明
   - 访问统计：自建 Cloudflare Worker/KV 计数器（https://blacksite.hongmaple.top/stats），失败降级为「暂不可用」
   - 仓库数据：GitHub 仓库公开指标（Star / Fork / Open Issues / 最新版下载量）
   所有数字都来自真实接口，任何一项取不到都只显示降级说明，绝不伪造。
   Every number comes from a real endpoint; anything unavailable degrades to an explicit notice, never a fabricated value. */
(function () {
  "use strict";

  var REPO = "hongmaple0820/maple-strike";
  var API = "https://api.github.com/repos/" + REPO;
  var STATS_URL = "https://blacksite.hongmaple.top/stats";
  var CACHE_KEY = "maplestrike.site.cache.v2";
  var LANG_KEY = "maplestrike.site.lang";
  var CACHE_TTL = 10 * 60 * 1000;

  var TEXT = {
    en: {
      pvTotal: "Total page views",
      todayPv: "Views today",
      stars: "GitHub stars",
      openIssues: "Open discussions",
      downloads: "Latest release downloads",
      emptyIssues: "No public discussions yet — be the first to ask.",
      open: "open", closed: "closed",
      replies: function (n) { return " · " + n + " replies"; },
      noteOk: "Page views are counted in real time by a self-hosted Cloudflare Worker + KV (one per page load); stars, discussions and downloads come from the GitHub public API.",
      noteIssuesDown: function (msg) { return "Discussions are temporarily unavailable (" + msg + "). The public GitHub API is rate-limited — use the buttons below to open Issues directly."; },
      noteStatsDown: function (reason) { return "Page-view stats are temporarily unavailable" + (reason ? " (" + reason + ")" : "") + "; the other numbers come from the GitHub public API."; },
      noteRepoDown: "Repository metrics are temporarily unavailable (GitHub API rate limit). The page-view counter is a real self-hosted counter."
    },
    zh: {
      pvTotal: "累计访问 PV",
      todayPv: "今日 PV",
      stars: "GitHub Star",
      openIssues: "开放讨论",
      downloads: "最新版下载",
      emptyIssues: "暂无公开讨论，欢迎成为第一个提问的人。",
      open: "开放", closed: "已关闭",
      replies: function (n) { return " · " + n + " 条回复"; },
      noteOk: "访问计数由自有 Cloudflare Worker + KV 实时统计（每次页面加载计 1 次）；Star、讨论与下载量来自 GitHub 公开接口。",
      noteIssuesDown: function (msg) { return "讨论列表暂时取不到（" + msg + "）。GitHub 公开接口有速率限制，可直接点下方按钮前往 Issues 留言。"; },
      noteStatsDown: function (reason) { return "访问统计暂不可用" + (reason ? "（" + reason + "）" : "") + "；其余数字来自 GitHub 公开接口。"; },
      noteRepoDown: "仓库指标暂时取不到（GitHub 接口限流），访问计数为真实自建计数器。"
    }
  };

  var lang = "en";
  try {
    var saved = localStorage.getItem(LANG_KEY);
    if (saved === "zh" || saved === "en") lang = saved;
    else if ((document.documentElement.lang || "").toLowerCase().indexOf("zh") === 0) lang = "zh";
  } catch (_) {}
  function t() { return TEXT[lang] || TEXT.en; }

  /* 最近一次成功取到的数据，供切换语言时就地重绘 */
  var state = { issues: null, stats: null, repo: null, downloads: null, issuesError: null };

  function el(id) { return document.getElementById(id); }

  function readCache() {
    try {
      var raw = sessionStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (!data || Date.now() - data.at > CACHE_TTL) return null;
      return data.data || null;
    } catch (_) { return null; }
  }

  function writeCache(data) {
    try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), data: data })); } catch (_) {}
  }

  function fmtDate(iso) {
    try {
      var d = new Date(iso);
      if (isNaN(d.getTime())) return "";
      return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    } catch (_) { return ""; }
  }

  function num(n) {
    if (n === null || n === undefined || Number.isNaN(Number(n))) return "—";
    return Number(n).toLocaleString();
  }

  function degrade(node, message) {
    if (!node) return;
    node.textContent = message;
    node.className = "stat-note degraded";
    node.style.display = "block";
  }

  function clearNote(node) {
    if (!node) return;
    node.textContent = "";
    node.style.display = "none";
  }

  function escapeHtml(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  /* ---------- Issues ---------- */

  function renderIssues(issues, error) {
    var list = el("issueList");
    if (!list) return;
    if (error) {
      list.innerHTML = "";
      degrade(el("issueNote"), t().noteIssuesDown(error));
      return;
    }
    if (!Array.isArray(issues) || !issues.length) {
      list.innerHTML = '<li class="issue-item">' + escapeHtml(t().emptyIssues) + "</li>";
      clearNote(el("issueNote"));
      return;
    }
    list.innerHTML = issues.map(function (it) {
      var open = it.state === "open";
      var label = open ? t().open : t().closed;
      var comments = it.comments ? t().replies(it.comments) : "";
      return '<li class="issue-item">' +
        '<span class="issue-label' + (open ? "" : " is-closed") + '">' + escapeHtml(label) + "</span>" +
        '<a href="' + escapeHtml(it.html_url) + '" target="_blank" rel="noopener">' + escapeHtml(it.title) + "</a>" +
        '<span class="issue-meta">#' + it.number + " · " + fmtDate(it.updated_at) + escapeHtml(comments) + "</span>" +
        "</li>";
    }).join("");
    clearNote(el("issueNote"));
  }

  function loadIssues() {
    return fetch(API + "/issues?state=all&per_page=6&sort=updated&direction=desc", {
      headers: { Accept: "application/vnd.github+json" },
    })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (items) {
        var real = (Array.isArray(items) ? items : []).filter(function (it) { return !it.pull_request; });
        state.issues = real;
        state.issuesError = null;
        renderIssues(real, null);
        return real;
      })
      .catch(function (err) {
        // 降级：GitHub API 限流或网络不可用时，只给真实入口，不编造讨论内容
        state.issues = [];
        state.issuesError = err.message;
        renderIssues(null, err.message);
        return null;
      });
  }

  /* ---------- 仓库指标 ---------- */

  function loadRepo() {
    return fetch(API, { headers: { Accept: "application/vnd.github+json" } })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (data) {
        return {
          stars: data.stargazers_count,
          forks: data.forks_count,
          openIssues: data.open_issues_count,
        };
      });
  }

  function loadLatestDownloads() {
    return fetch(API + "/releases/latest", { headers: { Accept: "application/vnd.github+json" } })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (rel) {
        if (!rel || !Array.isArray(rel.assets)) return null;
        return rel.assets.reduce(function (sum, a) { return sum + (Number(a.download_count) || 0); }, 0);
      })
      .catch(function () { return null; });
  }

  /* ---------- 访问统计（自建计数器） ---------- */

  function loadStats() {
    return fetch(STATS_URL, { cache: "no-store" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      });
  }

  /* ---------- 渲染 ---------- */

  function renderStats() {
    var row = el("statRow");
    if (!row) return;
    var stats = state.stats;
    var repo = state.repo;
    var ok = !!(stats && stats.ok);
    var d = t();
    row.innerHTML =
      "<li><strong>" + num(ok ? stats.pv : null) + "</strong><span>" + escapeHtml(d.pvTotal) + "</span></li>" +
      "<li><strong>" + num(ok ? stats.today : null) + "</strong><span>" + escapeHtml(d.todayPv) + "</span></li>" +
      "<li><strong>" + num(repo && repo.stars) + "</strong><span>" + escapeHtml(d.stars) + "</span></li>" +
      "<li><strong>" + num(repo && repo.openIssues) + "</strong><span>" + escapeHtml(d.openIssues) + "</span></li>" +
      "<li><strong>" + num(state.downloads) + "</strong><span>" + escapeHtml(d.downloads) + "</span></li>";

    var note = el("statNote");
    if (!note) return;
    if (!ok) {
      degrade(note, d.noteStatsDown(stats && stats.reason));
      return;
    }
    if (repo === null) {
      degrade(note, d.noteRepoDown);
      return;
    }
    note.className = "stat-note";
    note.style.display = "block";
    note.textContent = d.noteOk;
  }

  /* ---------- 入口 ---------- */

  function renderAll() {
    if (state.issues !== null || state.issuesError) renderIssues(state.issues, state.issuesError);
    if (state.stats || state.repo || state.downloads !== null) renderStats();
  }

  function setLang(next) {
    if (next !== "zh" && next !== "en") return;
    if (next === lang) return;
    lang = next;
    renderAll();
  }

  function init() {
    if (!el("issueList") && !el("statRow")) return;

    var cached = readCache();
    if (cached) {
      // 命中缓存直接渲染，避免每次刷新都打接口
      state.issues = cached.issues || state.issues;
      state.stats = cached.stats || null;
      state.repo = cached.repo || null;
      state.downloads = cached.downloads === undefined ? null : cached.downloads;
      state.issuesError = cached.issuesError || null;
      renderAll();
      if (cached.complete) return; /* 四项数据都已取到，无需再请求 */
    }

    var statsP = loadStats().catch(function (err) {
      return { ok: false, reason: err.message };
    });
    var repoP = loadRepo().catch(function () { return null; });
    var dlP = loadLatestDownloads();

    Promise.all([statsP, repoP, dlP]).then(function (out) {
      state.stats = out[0];
      state.repo = out[1];
      state.downloads = out[2];
      renderStats();
      writeCache({
        stats: state.stats,
        repo: state.repo,
        downloads: state.downloads,
        issues: state.issues || null,
        issuesError: state.issuesError || null,
        complete: !!(state.stats && state.stats.ok && state.repo && state.downloads !== null && state.issues && state.issues.length),
      });
    });

    loadIssues().then(function (issues) {
      writeCache({
        stats: state.stats,
        repo: state.repo,
        downloads: state.downloads,
        issues: issues || null,
        issuesError: state.issuesError || null,
        complete: !!(state.stats && state.stats.ok && state.repo && state.downloads !== null && issues && issues.length),
      });
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

  window.MapleCommunity = { loadIssues: loadIssues, loadStats: loadStats, setLang: setLang };
})();
