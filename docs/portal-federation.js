/* MapleStrike — Native Tactical Arena Portal Federation (v2 · Pure Data Layer)
 * - Consumes ONLY Master SCALE OS pure data (Sponsors, Works Matrix, Friends)
 * - Local non-sticky rotating notice bar (#msStrikeNoticeBar) driven from MAPLESTRIKE_RELEASES
 * - Hydrates sponsor.html & index.html partner cards, Works Matrix, Friend Links, and Dual QR
 */
(function () {
  'use strict'

  var MASTER_ORIGIN = 'https://scale-os.hongmaple.top'
  var NOTICE_INTERVAL_MS = 5500

  function isEn() {
    var l = (document.documentElement.lang || '').toLowerCase()
    return l.indexOf('en') === 0
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;')
  }

  function mountLocalNotice() {
    var host = document.getElementById('msStrikeNoticeBar')
    if (!host) return null
    try { if (sessionStorage.getItem('maplestrike:notice:closed') === '1') { host.hidden = true; return null } } catch (_) {}

    var timer = 0
    var stop = function () { if (timer) { clearInterval(timer); timer = 0 } }

    var render = function () {
      stop()
      var en = isEn()
      var rel = window.MAPLESTRIKE_RELEASES || {}
      var ver = rel.version || '2.2.0'
      var latest = Array.isArray(rel.changelog) && rel.changelog[0] ? rel.changelog[0] : null
      var title = latest ? (en ? latest.titleEn : latest.titleZh) : ''

      var items = [
        {
          tag: 'v' + ver,
          text: en
            ? ('MapleStrike v' + ver + ': ' + (title || 'WebGL FPS arena with 30Hz WebSocket netcode & LLM CoT opponents.'))
            : ('枫击 MapleStrike v' + ver + '：' + (title || '零外部资产 WebGL FPS 竞技场与 30Hz 原生联机。')),
          href: './index.html#changelog',
        },
        {
          tag: en ? 'DOCS' : '文档中心',
          text: en
            ? 'In-site bilingual tutorials, FAQ, roadmap and changelog sync automatically with every release.'
            : '站内双语文档中心已同步使用教程、常见问题与路线图，无需跳转 GitHub 即可阅读。',
          href: './docs.html',
        },
        {
          tag: en ? 'AGENT API' : 'Agent 对战',
          text: en
            ? 'Pure-GET Agent gateway lets external LLMs battle in real time with CoT telemetry — zero built-in keys.'
            : '纯 GET Agent 接入网关支持外部大模型实时参战与思维链遥测，内置战术 AI 永久免费。',
          href: './index.html#protocol',
        },
      ]

      host.innerHTML =
        '<div class="wrap ln-inner">' +
          '<span class="ln-pill">' + (en ? 'NOTICE' : '站内公告') + '</span>' +
          '<div class="ln-viewport" role="status" aria-live="polite">' +
            items.map(function (it, k) {
              return '<a class="ln-slide' + (k === 0 ? ' is-active' : '') + '" href="' + esc(it.href) + '">' +
                '<span class="ln-tag">[' + esc(it.tag) + ']</span>' +
                '<span class="ln-text">' + esc(it.text) + '</span>' +
              '</a>'
            }).join('') +
          '</div>' +
          '<button type="button" class="ln-ctrl" data-ln-prev aria-label="' + (en ? 'Previous notice' : '上一条公告') + '">&#8249;</button>' +
          '<button type="button" class="ln-ctrl" data-ln-next aria-label="' + (en ? 'Next notice' : '下一条公告') + '">&#8250;</button>' +
          '<button type="button" class="ln-ctrl" data-ln-close aria-label="' + (en ? 'Dismiss notice' : '收起公告') + '">×</button>' +
        '</div>'

      var slides = Array.prototype.slice.call(host.querySelectorAll('.ln-slide'))
      var idx = 0
      var paint = function (n) { slides.forEach(function (s, k) { s.classList.toggle('is-active', k === n) }) }
      var start = function () {
        stop()
        if (slides.length > 1) {
          timer = window.setInterval(function () { idx = (idx + 1) % slides.length; paint(idx) }, NOTICE_INTERVAL_MS)
        }
      }
      var step = function (d) { idx = (idx + d + slides.length) % slides.length; paint(idx); start() }
      host.querySelector('[data-ln-prev]').addEventListener('click', function () { step(-1) })
      host.querySelector('[data-ln-next]').addEventListener('click', function () { step(1) })
      host.querySelector('[data-ln-close]').addEventListener('click', function () {
        stop()
        host.hidden = true
        try { sessionStorage.setItem('maplestrike:notice:closed', '1') } catch (_) {}
      })
      host.onpointerenter = stop
      host.onpointerleave = start
      start()
    }

    render()
    return { rerender: render }
  }

  function syncSponsorsOnPage(mdc, payload) {
    if (!payload) return
    var list = mdc.getCommercialSponsors(payload)
    if (!list.length) return
    var primary = list.find(function (s) { return /opendesign/i.test(String(s.id || s.name || '')) }) || list[0]
    if (primary && primary.url) {
      document.querySelectorAll('a[rel*="sponsored"]').forEach(function (a) {
        if (/open-design/i.test(a.getAttribute('href') || '')) a.setAttribute('href', primary.url)
      })
    }
    var extraHost = document.getElementById('strikeExtraSponsors')
    if (!extraHost) return
    var extras = list.filter(function (s) { return s !== primary })
    if (!extras.length) { extraHost.innerHTML = ''; return }
    var en = isEn()
    extraHost.innerHTML = extras.map(function (s) {
      return '<article class="card partner-card" style="margin-top:16px">' +
        '<h3>' + esc(en ? (s.nameEn || s.name) : s.name) + ' <span class="partner-badge">' + esc(en ? (s.badgeEn || 'Partner') : (s.badge || '生态伙伴')) + '</span></h3>' +
        '<p>' + esc(en ? (s.taglineEn || s.bannerTextEn || s.tagline || '') : (s.tagline || s.bannerText || '')) + '</p>' +
        '<div class="partner-cta-row">' +
          '<a class="btn btn-primary" href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer sponsored">' + esc(en ? (s.ctaLabelEn || 'Visit official site') : (s.ctaLabel || '前往官网')) + ' ↗</a>' +
        '</div>' +
        '<p class="stat-note">' + (en ? 'Affiliate link — synced live from master SCALE OS, no extra cost to you.' : '推广链接 · 数据同步自主站 SCALE OS，你的价格与直接访问完全一致。') + '</p>' +
      '</article>'
    }).join('')
  }

  function renderCommunityQr(mdc, payload) {
    var qr = mdc.resolveCommunityQrUrls(payload, {
      localWechatQr: './assets/wechat-group-qr.webp',
      localZsxqQr: './assets/knowledge-planet-poster.webp',
    })
    document.querySelectorAll('img[data-mpk-qr="zsxq"]').forEach(function (img) {
      mdc.bindResilientImg(img, qr.zsxq)
    })
    var host = document.getElementById('strikeCommunityQr')
    if (!host) return
    var en = isEn()
    host.innerHTML =
      '<div class="ms-qr-grid">' +
        '<div class="ms-qr-card">' +
          '<img id="strikeFedWxQr" alt="' + (en ? 'WeChat Tech Group QR' : '微信技术交流群二维码') + '" width="88" height="88" decoding="async" />' +
          '<div><strong>' + (en ? 'WeChat Tech Group' : '微信技术交流群') + '</strong><small>' + (en ? 'Synced live with master · offline local fallback' : '二维码与主站同步更新 · 断网自动本地回退') + '</small></div>' +
        '</div>' +
        '<div class="ms-qr-card">' +
          '<img id="strikeFedZsxqQr" alt="' + (en ? 'Knowledge Planet QR' : '知识星球二维码') + '" width="88" height="88" decoding="async" />' +
          '<div><strong>' + (en ? 'Knowledge Planet · Fenglin' : '知识星球 · 枫琳 Agent 社群') + '</strong><small>' + (en ? 'WebGL FPS engine & AI duel protocol discussions' : '夏韵鸿峰 · WebGL 引擎与 AI 对战协议交流') + '</small></div>' +
        '</div>' +
      '</div>'
    mdc.bindResilientImg(document.getElementById('strikeFedWxQr'), qr.wechat)
    mdc.bindResilientImg(document.getElementById('strikeFedZsxqQr'), qr.zsxq)
  }

  function createWorksRenderer(mdc) {
    var host = document.getElementById('worksMatrix')
    var group = 'all'
    var items = []
    var paint = function () {
      if (!host || !items.length) return
      var en = isEn()
      var groups = [
        { id: 'all', label: en ? 'All' : '全部作品' },
        { id: 'flagship', label: en ? 'Flagship' : '旗舰作品' },
        { id: 'opensource', label: en ? 'Open Source' : '开源生态' },
        { id: 'online', label: en ? 'Online Apps' : '在线应用' },
      ]
      var filtered = group === 'all' ? items : items.filter(function (w) { return w.group === group })
      host.innerHTML =
        '<div class="wrap">' +
          '<div class="section-head ms-fed-head">' +
            '<div>' +
              '<h2 id="strikeWorksTitle">' + (en ? 'Hongmaple Works Matrix' : '鸿枫作品矩阵') + '</h2>' +
              '<p>' + (en ? 'Synced live from SCALE OS master SSOT — workflows, memory OS, plugins & AI apps.' : '数据源实时同步自主站 SCALE OS · 涵盖工作流、记忆 OS、插件套装与在线 AI 作品。') + '</p>' +
            '</div>' +
            '<a class="btn btn-ghost" href="' + MASTER_ORIGIN + '/works" target="_blank" rel="noopener noreferrer">' + (en ? 'Master Works ↗' : '主站完整矩阵 ↗') + '</a>' +
          '</div>' +
          '<div class="ms-fed-tabs">' +
            groups.map(function (g) {
              var c = g.id === 'all' ? items.length : items.filter(function (w) { return w.group === g.id }).length
              return '<button type="button" class="ms-fed-tab' + (g.id === group ? ' is-active' : '') + '" data-st-group="' + g.id + '">' + esc(g.label) + ' (' + c + ')</button>'
            }).join('') +
          '</div>' +
          '<div class="ms-fed-grid">' +
            filtered.map(function (w) {
              var isSelf = mdc.isCurrentWork(w, 'maple-strike')
              var shot = w.screenshotUrl || (w.screenshot && w.screenshot.charAt(0) === '/' ? MASTER_ORIGIN + w.screenshot : '')
              return '<article class="card ms-fed-card' + (isSelf ? ' is-current' : '') + '">' +
                (shot ? '<div class="ms-fed-shot"><img src="' + esc(shot) + '" alt="' + esc(w.screenshotAlt || w.name) + '" loading="lazy" decoding="async" onerror="this.parentElement.style.display=\'none\'"></div>' : '') +
                '<div class="ms-fed-top">' +
                  '<span class="tag' + (isSelf ? ' is-accent' : '') + '">' + esc(isSelf ? (en ? 'CURRENT SITE' : '当前站点') : (w.badge || w.group || '')) + '</span>' +
                  (w.githubUrl ? '<a class="ms-fed-host" href="' + esc(w.githubUrl) + '" target="_blank" rel="noopener noreferrer">GitHub ↗</a>' : '') +
                '</div>' +
                '<h3>' + esc(w.name) + '</h3>' +
                '<p>' + esc(w.tagline || w.category || '') + '</p>' +
                '<div class="ms-fed-foot">' +
                  (isSelf
                    ? '<span class="btn btn-ghost">' + (en ? 'Current Site' : '当前所在站点') + '</span>'
                    : '<a class="btn btn-primary" href="' + esc(w.siteUrl) + '" target="_blank" rel="noopener noreferrer">' + (en ? 'Visit Site ↗' : '访问官网 ↗') + '</a>') +
                  (w.githubUrl ? '<a class="btn btn-ghost" href="' + esc(w.githubUrl) + '" target="_blank" rel="noopener noreferrer">' + (en ? 'Source' : '源码') + '</a>' : '') +
                '</div>' +
              '</article>'
            }).join('') +
          '</div>' +
        '</div>'
      host.querySelectorAll('[data-st-group]').forEach(function (btn) {
        btn.addEventListener('click', function () { group = btn.getAttribute('data-st-group') || 'all'; paint() })
      })
    }
    return {
      update: function (payload) {
        if (payload && Array.isArray(payload.works) && payload.works.length) { items = payload.works; paint() }
      },
      rerender: paint,
    }
  }

  function createFriendsRenderer(mdc) {
    var host = document.getElementById('friends')
    var list = []
    var paint = function () {
      if (!host || !list.length) return
      var en = isEn()
      host.innerHTML =
        '<div class="wrap">' +
          '<div class="section-head ms-fed-head">' +
            '<div>' +
              '<h2 id="strikeFriendsTitle">' + (en ? 'Friend Links' : '友情链接') + '</h2>' +
              '<p>' + (en ? 'Synced live from SCALE OS — sister projects & open-source ecosystem partners.' : '数据源实时同步自主站 SCALE OS · 同系作品与开源生态伙伴。') + '</p>' +
            '</div>' +
            '<a class="btn btn-ghost" href="' + MASTER_ORIGIN + '/friends" target="_blank" rel="noopener noreferrer">' + (en ? 'Master Friends ↗' : '申请友链 / 主站 ↗') + '</a>' +
          '</div>' +
          '<div class="ms-fed-grid">' +
            list.map(function (f) {
              return '<article class="card ms-fed-card">' +
                '<div class="ms-fed-top">' +
                  '<span class="tag">' + esc(en ? (f.badgeEn || f.badge || 'Friend') : (f.badge || '友情链接')) + '</span>' +
                  '<span class="ms-fed-host">' + esc(f.displayUrl || '') + '</span>' +
                '</div>' +
                '<h3><a href="' + esc(f.url) + '" target="_blank" rel="noopener noreferrer">' + esc(f.name) + ' ↗</a></h3>' +
                '<p>' + esc(en ? (f.taglineEn || f.tagline || '') : (f.tagline || '')) + '</p>' +
                '<div class="ms-fed-foot">' +
                  '<a class="btn btn-ghost" href="' + esc(f.url) + '" target="_blank" rel="noopener noreferrer">' + (en ? 'Visit ↗' : '直达站点 ↗') + '</a>' +
                  (f.pluginUrl ? '<a class="btn btn-ghost" href="' + esc(f.pluginUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(f.pluginLabel || (en ? 'Plugin' : '配套插件')) + ' ↗</a>' : '') +
                '</div>' +
              '</article>'
            }).join('') +
          '</div>' +
        '</div>'
    }
    return {
      update: function (payload) {
        if (!payload) return
        list = mdc.filterFriendsForSubsite(payload, 'maple-strike')
        paint()
      },
      rerender: paint,
    }
  }

  function boot() {
    var noticeApi = mountLocalNotice()
    var mdc = window.MapleDataClient
    if (!mdc) return

    var worksApi = createWorksRenderer(mdc)
    var friendsApi = createFriendsRenderer(mdc)
    var latestSponsors = null

    var applySponsors = function (res) {
      if (!res || !res.data) return
      latestSponsors = res.data
      syncSponsorsOnPage(mdc, res.data)
      renderCommunityQr(mdc, res.data)
    }
    var fbS = mdc.getFallback('sponsors')
    if (fbS) applySponsors({ data: fbS })
    mdc.loadSponsors(applySponsors).then(function (r) { if (r && r.source !== 'fallback') applySponsors(r) })

    var fbW = mdc.getFallback('works')
    if (fbW) worksApi.update(fbW)
    mdc.loadWorks(function (r) { if (r && r.data) worksApi.update(r.data) })
      .then(function (r) { if (r && r.source !== 'fallback' && r.data) worksApi.update(r.data) })

    var fbF = mdc.getFallback('friends')
    if (fbF) friendsApi.update(fbF)
    mdc.loadFriends(function (r) { if (r && r.data) friendsApi.update(r.data) })
      .then(function (r) { if (r && r.source !== 'fallback' && r.data) friendsApi.update(r.data) })

    var langBtn = document.getElementById('langToggle')
    if (langBtn) {
      langBtn.addEventListener('click', function () {
        setTimeout(function () {
          if (noticeApi) noticeApi.rerender()
          if (latestSponsors) {
            syncSponsorsOnPage(mdc, latestSponsors)
            renderCommunityQr(mdc, latestSponsors)
          }
          worksApi.rerender()
          friendsApi.rerender()
        }, 0)
      })
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot)
  else boot()
})()
