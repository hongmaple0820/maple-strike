/* MapleStrike 顶部导航 — 零依赖
   解决两个问题：
   1. 一级菜单太多会挤在一起 → 桌面端收成 4 个分组，二级用下拉浮层；
   2. 窄屏直接 display:none 会让菜单彻底消失 → 折叠成汉堡抽屉，链接一个不少。
   约定：
   · 每页结构相同（<nav class="nav" id="siteNav"> + .nav-group + #navToggle），
     标签文字由本文件的中英词典填入 [data-nav="<key>"]，页面脚本无需各自维护一份。
   · 没有对应 DOM（例如被别的脚本裁剪掉）时静默退出，不抛错。 */
(function () {
  "use strict";

  var I18N = {
    zh: {
      navLabel: "主导航", toggle: "打开导航", close: "关闭导航",
      product: "产品", tech: "技术", releases: "版本", resources: "资源",
      docs: "文档", site: "站点", more: "更多",
      features: "核心特性", arsenal: "军械地图", install: "快速启动",
      protocol: "协议与按键", community: "社区反馈",
      roadmap: "更新路线图", changelog: "更新记录",
      docsCenter: "文档中心", partners: "生态伙伴", support: "支持项目",
      license: "开源协议", repo: "GitHub 仓库", play: "立即试玩",
      tutorials: "使用教程", faq: "常见问题", home: "首页",
      master: "主站", worksMatrix: "作品矩阵", friends: "友情链接",
      masterAiNews: "AI 资讯 ↗", masterBlog: "博客 ↗", masterSoftware: "软件推荐 ↗"
    },
    en: {
      navLabel: "Main navigation", toggle: "Open navigation", close: "Close navigation",
      product: "Product", tech: "Tech", releases: "Releases", resources: "Resources",
      docs: "Docs", site: "Site", more: "More",
      features: "Features", arsenal: "Arsenal", install: "Quick start",
      protocol: "Protocol", community: "Community",
      roadmap: "Roadmap", changelog: "Changelog",
      docsCenter: "Documentation", partners: "Partners", support: "Support",
      license: "License", repo: "GitHub repo", play: "Play now",
      tutorials: "Tutorials", faq: "FAQ", home: "Home",
      master: "Master", worksMatrix: "Works Matrix", friends: "Friends",
      masterAiNews: "AI News ↗", masterBlog: "Blog ↗", masterSoftware: "Software ↗"
    }
  };

  var ROOT = document.documentElement;
  var nav = document.getElementById("siteNav");
  var toggle = document.getElementById("navToggle");
  var scrim = document.getElementById("navScrim");
  var header = document.querySelector(".site-header");
  var mqWide = window.matchMedia("(min-width: 1081px)");
  var mqHover = window.matchMedia("(hover: hover) and (pointer: fine)");
  if (!nav) return;

  var groups = [].slice.call(nav.querySelectorAll(".nav-group"));
  /* 实时读 matchMedia 与内容驱动折叠态：窗口缩放或英文长文案溢出时无缝切入抽屉 */
  function wide() {
    return mqWide.matches && !(header && header.classList.contains("is-nav-compact"));
  }

  function syncNavOverflow() {
    if (!header || !nav) return;
    if (!mqWide.matches) {
      header.classList.remove("is-nav-compact");
      return;
    }
    var wasOpen = drawerOpen();
    header.classList.remove("is-nav-compact");
    if (wasOpen) nav.classList.remove("is-open");
    var overflows = nav.scrollWidth > nav.clientWidth + 1;
    header.classList.toggle("is-nav-compact", overflows);
    if (!overflows) {
      closeDrawer();
    } else if (wasOpen) {
      openDrawer();
    }
  }

  /* 抽屉与遮罩贴住页头下沿：页头高度随字号/断点变化，而且上方还有一条可收起的
     横幅条，所以取「页头底边的视口坐标」而不是页头自身高度，
     免得固定值在缩放或滚动后露出缝隙/盖住页头 */
  var lastOffset = -1;
  function syncOffset() {
    if (!header) return;
    var bottom = Math.round(header.getBoundingClientRect().bottom);
    if (bottom <= 0 || bottom === lastOffset) return;
    lastOffset = bottom;
    ROOT.style.setProperty("--nav-top", bottom + "px");
  }

  function label(key) {
    var dict = I18N[ROOT.lang === "en" ? "en" : "zh"] || I18N.zh;
    return dict[key] || I18N.zh[key] || key;
  }

  function paintLabels() {
    nav.setAttribute("aria-label", label("navLabel"));
    var nodes = nav.querySelectorAll("[data-nav]");
    for (var i = 0; i < nodes.length; i++) {
      var k = nodes[i].getAttribute("data-nav");
      if (k) nodes[i].textContent = label(k);
    }
    syncToggleLabel();
    syncToggleGlyph();
  }

  function isOpen(group) { return group.classList.contains("is-open"); }

  function openGroup(group) {
    if (!wide()) return;
    group.classList.add("is-open");
    var btn = group.querySelector(".nav-btn");
    if (btn) btn.setAttribute("aria-expanded", "true");
  }

  function closeGroup(group) {
    group.classList.remove("is-open");
    var btn = group.querySelector(".nav-btn");
    if (btn) btn.setAttribute("aria-expanded", "false");
  }

  function closeAll(except) {
    for (var i = 0; i < groups.length; i++) {
      if (groups[i] !== except) closeGroup(groups[i]);
    }
  }

  function drawerOpen() { return nav.classList.contains("is-open"); }

  function syncToggleLabel() {
    if (!toggle) return;
    toggle.setAttribute("aria-label", label(drawerOpen() ? "close" : "toggle"));
    toggle.setAttribute("title", label(drawerOpen() ? "close" : "toggle"));
  }

  function syncToggleGlyph() {
    if (!toggle) return;
    toggle.setAttribute("aria-expanded", drawerOpen() ? "true" : "false");
    if (scrim) scrim.hidden = !drawerOpen();
  }

  function openDrawer() {
    if (wide()) return;
    syncOffset();
    nav.classList.add("is-open");
    closeAll();
    if (scrim) scrim.hidden = false;
    syncToggleLabel();
    syncToggleGlyph();
  }

  function closeDrawer() {
    if (!drawerOpen()) return;
    nav.classList.remove("is-open");
    closeAll();
    if (scrim) scrim.hidden = true;
    syncToggleLabel();
    syncToggleGlyph();
  }

  /* ---------- 分组交互 ---------- */

  groups.forEach(function (group) {
    var btn = group.querySelector(".nav-btn");
    if (!btn) return;
    var menu = group.querySelector(".nav-menu");
    if (menu && btn.id) menu.setAttribute("aria-labelledby", btn.id);

    btn.addEventListener("click", function (e) {
      e.preventDefault();
      if (!wide()) return;          // 抽屉里分组只是标题，菜单常显
      if (isOpen(group)) closeGroup(group);
      else { closeAll(group); openGroup(group); }
    });

    /* 有精确指针（鼠标 / 触控板）时补一层 hover，减少一次点击；
       触屏与键盘仍然走 click / Enter，避免“hover 卡住菜单”。 */
    group.addEventListener("mouseenter", function () {
      if (wide() && mqHover.matches) { closeAll(group); openGroup(group); }
    });
    group.addEventListener("mouseleave", function () {
      if (wide() && mqHover.matches) closeGroup(group);
    });
    group.addEventListener("focusout", function (e) {
      if (!wide()) return;
      var next = e.relatedTarget;
      if (!next || !group.contains(next)) closeGroup(group);
    });
  });

  document.addEventListener("click", function (e) {
    var t = e.target;
    if (nav.contains(t)) return;
    /* 汉堡按钮与遮罩有各自的处理器；这里若也当成「点外部」，会在事件冒泡时
       把刚打开的抽屉立刻关掉 */
    if (toggle && toggle.contains(t)) return;
    if (scrim && scrim.contains(t)) return;
    closeAll();
    if (!wide()) closeDrawer();
  });

  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    var open = groups.some(isOpen);
    if (open) { closeAll(); return; }
    if (drawerOpen()) { closeDrawer(); if (toggle) toggle.focus(); }
  });

  /* 点链接后收起（同页锚点不刷新页面，抽屉会留在原地挡内容） */
  nav.addEventListener("click", function (e) {
    var a = e.target && e.target.closest ? e.target.closest("a") : null;
    if (!a) return;
    closeAll();
    closeDrawer();
  });

  if (toggle) toggle.addEventListener("click", function () {
    if (drawerOpen()) closeDrawer(); else openDrawer();
  });
  if (scrim) scrim.addEventListener("click", closeDrawer);

  /* 跨断点时复位：抽屉打开状态带到桌面会被 .nav 的 display:flex 覆盖，
     但 aria-expanded 与遮罩会残留，必须清掉 */
  function onBreakpoint() {
    closeAll();
    closeDrawer();
    syncNavOverflow();
    syncOffset();
    syncToggleGlyph();
  }
  if (mqWide.addEventListener) mqWide.addEventListener("change", onBreakpoint);
  else if (mqWide.addListener) mqWide.addListener(onBreakpoint);

  var resizeTimer = 0;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      syncNavOverflow();
      syncOffset();
    }, 120);
  });
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(syncNavOverflow);
  }
  /* 抽屉开着时页面还能滚（不锁滚动，避免和搜索遮罩抢 body.overflow），
     页头相对视口的位置会变，这里跟着同步 */
  var scrollFrame = 0;
  window.addEventListener("scroll", function () {
    if (!drawerOpen() || scrollFrame) return;
    scrollFrame = requestAnimationFrame(function () { scrollFrame = 0; syncOffset(); });
  }, { passive: true });
  if (window.ResizeObserver && header) {
    try { new ResizeObserver(syncOffset).observe(header); } catch (_) {}
  }

  function setLang(next) {
    ROOT.lang = next === "en" ? "en" : "zh-CN";
    paintLabels();
    syncNavOverflow();
  }

  window.MapleNav = { setLang: setLang, open: openDrawer, close: closeDrawer };

  /* 首屏按已生效的语言刷一遍，避免 HTML 里的中文回退文案与界面语言不一致 */
  paintLabels();
  syncNavOverflow();
  syncToggleGlyph();
  syncOffset();
})();
