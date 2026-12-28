/* --------------------------------------------------------------------------
   常驻置顶主站与赞助商轮播（banner.js — Master SCALE OS Unified Carousel v2.4.0）
   --------------------------------------------------------------------------
   - 官网落地页：永远置顶、不可关闭（dismissible: false）
   - 严格顺位：[0] 主站官网（非赞助、无联盟参数）-> [1..N] 与主站一致的商业赞助商
   - 赞助入口与社区/文档引导移入非置顶公告轮播第 1、2 顺位（portal-federation.js）
-------------------------------------------------------------------------- */
(function () {
  "use strict";

  var LANG_KEY = "maplestrike.site.lang";
  var MASTER_ORIGIN = "https://scale-os.hongmaple.top";

  var bar = document.getElementById("topbar");
  if (!bar) return;

  var pathname = (typeof location !== "undefined" && location && location.pathname) || "";
  var isSponsorPage = /sponsor\.html$/i.test(pathname);
  if (isSponsorPage) {
    bar.hidden = true;
    return;
  }

  var lang = "zh";
  var masterPayload = null;
  var ctrl = null;

  try {
    var saved = localStorage.getItem(LANG_KEY);
    if (saved === "zh" || saved === "en") lang = saved;
  } catch (_) {}

  function buildSlides() {
    var mdc = window.MapleDataClient;
    var src = masterPayload || (mdc ? mdc.getFallback("sponsors") : null);
    if (mdc && src) {
      return mdc.buildSubsiteRailSlides(src, {
        siteId: "maple-strike",
        siteName: "MapleStrike",
        lang: lang
      });
    }
    var en = lang === "en";
    return [
      {
        id: "author-site",
        kind: "author",
        sponsored: false,
        external: true,
        badge: en ? "Official Site" : "主站官网",
        name: en ? "SCALE OS · Official Site" : "鸿枫 · 主站官网",
        copy: en ? "More works, AI news, engineering blog & software picks" : "更多作品、AI 资讯、原创博客与精选软件推荐",
        cta: en ? "Visit Master" : "访问主站",
        href: MASTER_ORIGIN + "/"
      },
      {
        id: "opendesign-ai",
        kind: "partner",
        sponsored: true,
        external: true,
        badge: en ? "Platinum" : "首席赞助",
        name: "OpenDesign AI",
        copy: en ? "AI-powered design & prototyping workflow platform for modern product UI" : "AI 驱动的设计与原型工作流平台，高效构建现代产品界面",
        cta: en ? "Try Now" : "立即体验",
        href: "https://go.open-design.ai/?utm_source=affiliate&utm_medium=creator&utm_campaign=affiliate_evergreen&utm_content=aff_097&ref=899f3749b63f4190961a5d37396e860a"
      }
    ];
  }

  function refresh() {
    var mdc = window.MapleDataClient;
    var slides = buildSlides();
    if (!slides || !slides.length) {
      bar.hidden = true;
      return;
    }
    if (mdc && typeof mdc.mountUnifiedCarousel === "function") {
      if (!ctrl) {
        ctrl = mdc.mountUnifiedCarousel(bar, {
          palette: 'maple-strike',
          role: "sponsor",
          sticky: "sticky",
          headerSelector: ".site-header",
          theme: "auto",
          dismissible: false,
          lang: lang,
          ariaLabel: lang === "en" ? "Official site and sponsors" : "主站与首席赞助商轮播",
          slides: slides
        });
      } else {
        ctrl.update(slides, { lang: lang });
      }
    }
  }

  refresh();

  if (window.MapleDataClient) {
    var onMaster = function (res) {
      if (!res || !res.data) return;
      masterPayload = res.data;
      refresh();
    };
    window.MapleDataClient.loadSponsors(onMaster).then(function (r) {
      if (r && r.source !== "fallback") onMaster(r);
    });
  }

  window.MapleBanner = {
    setLang: function (next) {
      if (next !== "zh" && next !== "en") return;
      if (next === lang) return;
      lang = next;
      refresh();
    },
    dismiss: function () {}
  };
})();
