#!/usr/bin/env node
/**
 * 发布面门禁（docs:health）
 * 覆盖 R12 双托管部署、CI-First 发版、Secrets 初始化的契约与负向测试自检。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertDocsSynced, DOC_SOURCES } from './sync-docs-content.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));

/** 本地机器托管（Cloudflare Tunnel）配置的硬契约：隧道 ID、ingress、保活、404 兜底 */
export const TUNNEL_CONTRACT = [
  '^tunnel: [0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',
  'hostname: blacksite-game\\.hongmaple\\.top',
  'service: http://127\\.0\\.0\\.1:3107',
  'tcpKeepAlive: 30s',
  'http_status:404',
];

export function checkContract(label, text, patterns) {
  const missing = patterns.filter((p) => !new RegExp(p, 'm').test(String(text || '')));
  if (missing.length) {
    const err = new Error(`${label} 缺少契约: ${missing.join(', ')}`);
    err.code = 'CONTRACT_MISSING';
    throw err;
  }
  return { label, checked: patterns.length };
}

/** 从 docs/releases.js 抽取版本号，供版本同步门禁与负向测试复用 */
export function extractSiteVersion(releasesText) {
  const m = String(releasesText || '').match(/version\s*:\s*["']([0-9]+\.[0-9]+\.[0-9]+)["']/);
  if (!m) {
    const err = new Error('docs/releases.js 缺少可解析的 version 字段');
    err.code = 'SITE_VERSION_MISSING';
    throw err;
  }
  return m[1];
}

export function assertVersionSync(pkgVersion, releasesText) {
  const site = extractSiteVersion(releasesText);
  if (site !== pkgVersion) {
    const err = new Error(`版本不同步: package.json=${pkgVersion} 但 docs/releases.js=${site}`);
    err.code = 'VERSION_MISMATCH';
    throw err;
  }
  return site;
}

/** 校验 index.html 里 data-version 的静态回退值（无 JS 时可见）与 package.json 一致 */
export function assertIndexVersionFallback(pkgVersion, htmlText) {
  const found = [...String(htmlText || '').matchAll(/data-version[^>]*>\s*v?([0-9]+\.[0-9]+\.[0-9]+)/g)].map((m) => m[1]);
  if (!found.length) {
    const err = new Error('docs/index.html 缺少带版本号的 data-version 占位');
    err.code = 'SITE_VERSION_MISSING';
    throw err;
  }
  const bad = found.filter((v) => v !== pkgVersion);
  if (bad.length) {
    const err = new Error(`docs/index.html 版本回退值不同步: 期望 ${pkgVersion}，实际 ${[...new Set(bad)].join(', ')}`);
    err.code = 'VERSION_MISMATCH';
    throw err;
  }
  return found.length;
}

export function collectChecks() {
  const results = [];
  const pkg = JSON.parse(read('package.json'));
  const scripts = pkg.scripts || {};
  for (const key of ['deploy:github', 'deploy:cloudflare', 'deploy:both', 'deploy:dry', 'secrets:dry', 'docs:health', 'docs:sync']) {
    if (!scripts[key]) throw new Error(`package.json 缺少 script: ${key}`);
  }
  results.push({ label: 'package.json scripts', checked: 7 });

  results.push(checkContract('deploy-site.mjs', read('scripts/deploy-site.mjs'), [
    '--target', '--dry-run', '--domain', '--pages-domain',
    'wrangler', 'cfApi', 'verifyHttps200', 'CNAME', 'pages/projects',
  ]));
  results.push(checkContract('deploy-game.mjs', read('scripts/deploy-game.mjs'), [
    '--mode', 'containers', 'proxy', 'workers/subdomain', 'verifyUrl', 'wrangler',
  ]));
  results.push(checkContract('setup-secrets.mjs', read('scripts/setup-secrets.mjs'), [
    '--dry-run', 'CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', 'public-key', 'dispatches',
  ]));
  results.push(checkContract('release.mjs', read('scripts/release.mjs'), [
    'waitCi', 'verifyGithubReleaseAssets', 'SHA256SUMS.txt', '--no-wait-ci', '--skip-release-verify',
  ]));
  results.push(checkContract('release.ps1', read('release.ps1'), [
    'NoWaitCi', 'SkipReleaseVerify',
  ]));

  const manifest = [
    'scripts/deploy-site.ps1', 'scripts/deploy-site.sh',
    'scripts/deploy-game.ps1', 'scripts/deploy-game.sh',
    'scripts/setup-secrets.cmd', 'scripts/setup-secrets.sh',
    'scripts/release.test.mjs', 'scripts/deploy-contract.test.mjs', 'scripts/docs-render.test.mjs',
    'scripts/cf-auth.mjs',
    'release.ps1', 'release-both.cmd',
    '.github/workflows/ci.yml', '.github/workflows/deploy-cloudflare-pages.yml',
    'game-worker/worker.mjs', 'game-worker/wrangler.proxy.jsonc',
    'game-worker/wrangler.containers.jsonc', 'Dockerfile',
  ];
  for (const rel of manifest) {
    if (!exists(rel)) throw new Error(`缺少发布面文件: ${rel}`);
  }
  results.push({ label: '发布面文件清单', checked: manifest.length });

  results.push(checkContract('cf-auth.mjs', read('scripts/cf-auth.mjs'), [
    'CLOUDFLARE_API_TOKEN', 'refresh_token', 'resolveCloudflareToken', 'cf.*auth.*whoami',
  ]));
  for (const rel of ['scripts/deploy-site.mjs', 'scripts/deploy-game.mjs']) {
    checkContract(rel, read(rel), ['resolveCloudflareToken', 'Retry-After|retries']);
  }
  results.push({ label: '部署脚本凭据与重试', checked: 2 });

  const cfWorkflow = read('.github/workflows/deploy-cloudflare-pages.yml');
  results.push(checkContract('deploy-cloudflare-pages.yml', cfWorkflow, [
    'wrangler-action', 'CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID',
    'pages/projects', '::error::', 'exit 1', 'curl', 'CLOUDFLARE_PAGES_DOMAIN',
  ]));

  const site = read('docs/index.html');
  if (!site.includes('maple-strike')) throw new Error('docs/index.html 缺少项目标识');
  if (exists('docs/CNAME')) throw new Error('docs/CNAME 不应存在：Cloudflare 主站域名不能同时绑到 GitHub Pages');
  results.push({ label: 'docs 静态官网', checked: 2 });

  // 更新记录 / 路线图：仓库根维护，官网读 docs/releases.js，版本号必须与 package.json 一致
  for (const rel of ['ROADMAP.md', 'CHANGELOG.md', 'docs/releases.js']) {
    if (!exists(rel)) throw new Error(`缺少更新记录/路线图文件: ${rel}`);
  }
  const releasesText = read('docs/releases.js');
  assertVersionSync(pkg.version, releasesText);
  const changelogMd = read('CHANGELOG.md');
  if (!changelogMd.includes(`[${pkg.version}]`)) {
    throw new Error(`CHANGELOG.md 缺少当前版本小节: [${pkg.version}]`);
  }
  results.push(checkContract('docs/index.html 更新记录与路线图', site, [
    'data-version', 'releases\\.js', 'id="roadmapGrid"', 'id="changelogList"',
  ]));
  results.push(checkContract('docs/site.js 渲染', read('docs/site.js'), [
    'MAPLESTRIKE_RELEASES', 'renderRoadmap', 'renderChangelog', 'renderVersion',
  ]));
  assertIndexVersionFallback(pkg.version, site);
  results.push({ label: '版本同步', checked: 4 });

  // R8–R10：站内文档中心（Tutorials / FAQ）+ 社区反馈（GitHub Issues）+ 真实访问统计
  const DOC_FILES = [
    'TUTORIALS.md', 'FAQ.md',
    'docs/docs.html', 'docs/docs.js', 'docs/community.js',
    'docs/sponsor.html', 'docs/sponsor.js', 'docs/banner.js', 'docs/search.js', 'docs/nav.js',
    'docs/stats-hud.js',
    'scripts/sync-docs-content.mjs',
    ...DOC_SOURCES.map((d) => `docs/content/${d.target}`),
  ];
  for (const rel of DOC_FILES) {
    if (!exists(rel)) throw new Error(`缺少文档/社区文件: ${rel}`);
  }
  results.push({ label: '文档与社区文件清单', checked: DOC_FILES.length });

  assertDocsSynced();
  results.push({ label: '站内文档同步（docs/content 与仓库根一致）', checked: DOC_SOURCES.length });

  // 教程每节必须含「前置条件 / 命令 / 预期结果 / 注意事项」四要素，并提供 English 分节
  const tutorials = read('TUTORIALS.md');
  for (const kw of ['前置条件', '命令', '预期结果', '注意事项']) {
    if (!tutorials.includes(kw)) throw new Error(`TUTORIALS.md 缺少教程要素: ${kw}`);
  }
  const zhSections = (tutorials.split(/^##\s+English\s*$/m)[0].match(/^##\s+\d+\./gm) || []).length;
  if (zhSections < 6) throw new Error(`TUTORIALS.md 教程小节不足: ${zhSections} < 6`);
  results.push(checkContract('TUTORIALS.md 四要素与双语', tutorials, [
    '前置条件', '预期结果', '注意事项', '^## English',
  ]));

  const faq = read('FAQ.md');
  const qCount = (faq.split(/^##\s+English\s*$/m)[0].match(/^###\s+/gm) || []).length;
  if (qCount < 10) throw new Error(`FAQ.md 中文问答条数不足: ${qCount} < 10`);
  results.push(checkContract('FAQ.md 双语与问答结构', faq, ['^## English', '^### ']));

  results.push(checkContract('docs/docs.html 站内阅读器', read('docs/docs.html'), [
    'id="docTabs"', 'id="docBody"', 'id="docToc"', 'docs\\.js', 'releases\\.js', 'data-version',
  ]));
  results.push(checkContract('docs/docs.js 渲染契约', read('docs/docs.js'), [
    'renderMarkdown', 'sliceLang', 'MapleDocs', 'content/', 'English',
  ]));
  results.push(checkContract('docs/community.js 社区与统计', read('docs/community.js'), [
    'api\\.github\\.com', '/issues', 'blacksite\\.hongmaple\\.top/stats',
    'MapleCommunity', 'degrade', 'setLang',
  ]));
  results.push(checkContract('docs/index.html 社区区块', site, [
    'id="community"', 'id="issueList"', 'id="statRow"', 'id="statNote"', 'community\\.js', 'docs\\.html',
  ]));

  // 访问统计：自建 Worker 计数器 + KV 绑定必须在两份 wrangler 配置里都声明
  results.push(checkContract('game-worker/worker.mjs 统计端点', read('game-worker/worker.mjs'), [
    '/stats', 'MAPLESTRIKE_STATS', 'Access-Control-Allow-Origin', 'resolveOnline', 'online',
  ]));
  for (const rel of ['game-worker/wrangler.proxy.jsonc', 'game-worker/wrangler.containers.jsonc']) {
    checkContract(rel, read(rel), ['kv_namespaces', 'MAPLESTRIKE_STATS']);
  }
  results.push({ label: 'KV 计数器绑定', checked: 2 });

  const deployMd = read('DEPLOY.md');
  for (const domain of ['strike.hongmaple.top', 'blacksite.hongmaple.top', 'blacksite-game.hongmaple.top']) {
    if (!deployMd.includes(domain)) throw new Error(`DEPLOY.md 缺少域名说明: ${domain}`);
  }
  results.push({ label: 'DEPLOY.md 域名', checked: 3 });

  /* ---------------- 本地机器托管（Cloudflare Tunnel）---------------- */
  // 配置必须能被别人直接复用：隧道 ID 与 ingress 在，凭据路径不能在
  // （凭据文件是本机私钥，绝对路径还会把本机用户名写进公开仓库）
  const tunnelCfg = read('deploy/cloudflared.yml');
  results.push(checkContract('deploy/cloudflared.yml 隧道托管', tunnelCfg, TUNNEL_CONTRACT));
  if (/^\s*credentials-file:/m.test(tunnelCfg)) {
    throw new Error('deploy/cloudflared.yml 写死了 credentials-file：私钥与本机路径不应进仓库');
  }
  for (const kw of ['service install', 'Registered tunnel connection', 'deploy/cloudflared.yml']) {
    if (!deployMd.includes(kw)) throw new Error(`DEPLOY.md 缺少隧道托管说明: ${kw}`);
  }
  results.push({ label: '隧道托管文档契约', checked: 3 });

  /* ---------------- 生态伙伴（赞助商）---------------- */
  // 硬约束：披露声明、外链 sponsored 标注、接入步骤、边界说明一个都不能少，
  // 免得后续改文案时把「这是推广链接」和「它不解决什么」删掉。
  const sponsorHtml = read('docs/sponsor.html');
  results.push(checkContract('docs/sponsor.html 生态伙伴页', sponsorHtml, [
    'id="partnerCta"', 'go\\.open-design\\.ai', 'rel="noopener sponsored"',
    'data-i18n="pDisclose"', 'data-i18n="pLimit1T"', 'data-i18n="pSetupNote"',
    'id="cfgSample"', 'id="copyCfg"', 'class="partner-facts"', 'class="partner-limits"',
    'sponsor\\.js', 'banner\\.js',
  ]));
  results.push(checkContract('docs/sponsor.js 双语与披露', read('docs/sponsor.js'), [
    'pDisclose', 'pLimit1T', 'pSetupNote', 'MapleSponsor', 'setLang',
    'maplestrike\\.site\\.lang', 'LANG_KEY',
  ]));
  results.push(checkContract('docs/banner.js 轮播与关闭记忆', read('docs/banner.js'), [
    'maplestrike\\.banner\\.dismissed', 'prefers-reduced-motion', 'MapleBanner',
    'setInterval', '\\./sponsor\\.html', '\\./docs\\.html', 'tbDots',
  ]));

  // 三条页面都必须自带横幅骨架（banner.js 只负责填文案，页面不写死内容）
  for (const rel of ['docs/index.html', 'docs/docs.html', 'docs/sponsor.html']) {
    checkContract(`${rel} 页顶横幅`, read(rel), [
      'id="topbar"', 'id="tbChip"', 'id="tbText"', 'id="tbCta"', 'id="tbDots"',
      'id="tbClose"', 'banner\\.js',
    ]);
  }
  results.push({ label: '页顶横幅三页接入', checked: 3 });

  /* ---------------- 全站搜索 ---------------- */
  // 索引来自静态入口 + 站内 Markdown，改文案/改结构时不能把深链与双语同步弄丢
  results.push(checkContract('docs/search.js 全站搜索', read('docs/search.js'), [
    'MapleSearch', 'buildIndex', 'splitMarkdown', 'docs\\.html\\?h=',
    'maplestrike\\.site\\.lang', 'Escape', 'aria-label', 'content/',
  ]));
  for (const rel of ['docs/index.html', 'docs/docs.html', 'docs/sponsor.html']) {
    checkContract(`${rel} 搜索骨架`, read(rel), [
      'id="searchBtn"', 'id="searchOverlay"', 'id="searchInput"', 'id="searchResults"',
      'id="searchEmpty"', 'id="searchClose"', 'search\\.js', 'role="dialog"',
    ]);
  }
  results.push({ label: '全站搜索三页接入', checked: 3 });

  for (const rel of ['docs/site.js', 'docs/docs.js', 'docs/sponsor.js']) {
    checkContract(`${rel} 搜索语言同步`, read(rel), ['MapleSearch\\.setLang']);
  }
  results.push({ label: '搜索语言同步', checked: 3 });

  // 顶部导航：一级分组 + 二级下拉 + 窄屏抽屉，任何一项缺失都会让菜单在小屏彻底消失
  results.push(checkContract('docs/nav.js 分组与抽屉', read('docs/nav.js'), [
    'MapleNav', 'setLang', 'aria-expanded', 'nav-menu', 'matchMedia',
    '\\(min-width: 1081px\\)', '--nav-top', 'Escape', 'is-open',
  ]));
  // 首页与文档页用分组下拉，伙伴页链接少（6 条）保持一级平铺
  for (const rel of ['docs/index.html', 'docs/docs.html']) {
    checkContract(`${rel} 导航骨架`, read(rel), [
      'id="siteNav"', 'id="navToggle"', 'id="navScrim"', 'class="nav-group"',
      'aria-haspopup="true"', 'nav\\.js',
    ]);
  }
  checkContract('docs/sponsor.html 导航骨架', read('docs/sponsor.html'), [
    'id="siteNav"', 'id="navToggle"', 'id="navScrim"', 'nav\\.js',
  ]);
  results.push({ label: '顶部导航三页接入', checked: 3 });

  for (const rel of ['docs/site.js', 'docs/docs.js', 'docs/sponsor.js']) {
    checkContract(`${rel} 导航语言同步`, read(rel), ['MapleNav\\.setLang']);
  }
  results.push({ label: '导航语言同步', checked: 3 });

  // 窄屏不得再出现「导航整块 display:none 却没有替代入口」的老写法
  const siteCss = read('docs/site.css');
  const cssNoMedia = siteCss.replace(/@media[^{]*\{[\s\S]*?\n\}/g, '');
  if (/\.nav\s*\{\s*display:\s*none/.test(cssNoMedia))
    throw new Error('docs/site.css 里仍有裸的 .nav{display:none}，窄屏会丢掉整个菜单');
  if (!/\.nav\.is-open\s*\{\s*display:\s*flex/.test(siteCss))
    throw new Error('docs/site.css 缺少 .nav.is-open 抽屉展开规则，汉堡按钮点了会没反应');
  results.push({ label: '窄屏导航抽屉样式', checked: 2 });

  // 访问统计 HUD：官网页头一条、游戏 HUD 一行，数字全部来自自建计数器，取不到就收起
  results.push(checkContract('docs/stats-hud.js 页头统计', read('docs/stats-hud.js'), [
    'MapleStats', 'siteHud', 'blacksite\\.hongmaple\\.top/stats', 'sessionStorage',
    'setLang', '1080px', 'online',
  ]));
  for (const rel of ['docs/index.html', 'docs/docs.html', 'docs/sponsor.html']) {
    checkContract(`${rel} 统计 HUD 骨架`, read(rel), [
      'id="siteHud"', 'data-hs="pv"', 'data-hs="today"', 'data-hs="online"', 'stats-hud\\.js',
    ]);
  }
  results.push({ label: '页头统计三页接入', checked: 3 });
  for (const rel of ['docs/site.js', 'docs/docs.js', 'docs/sponsor.js']) {
    checkContract(`${rel} 统计语言同步`, read(rel), ['MapleStats\\.setLang']);
  }
  results.push({ label: '统计语言同步', checked: 3 });

  results.push(checkContract('index.html 游戏 HUD 统计', read('index.html'), [
    'id="statLine"', 'class="statline mono"', 'data-stat-line',
    'id="lobbyStatLine"', 'class="rankmeta mono statline-lobby"',
    'statline-lobby{color', 'if\\(window\\.LA&&typeof LA\\.init==="function"\\)',
  ]));
  results.push(checkContract('src/site-stats.js 游戏统计', read('src/site-stats.js'), [
    'STATS_URL', '/stats', 'statsUrl', 'sessionStorage', 'statsLine', 'mountSiteStats',
    'querySelectorAll\\(.\\[data-stat-line\\].\\)', 'MapleGameStats', 'online',
  ]));
  results.push(checkContract('src/main.js 统计接线', read('src/main.js'), [
    "from './site-stats.js'", 'mountSiteStats\\(\\)', 'renderSiteStats\\(\\)',
  ]));
  const zhSrc = read('src/ui/zh.js');
  if ((zhSrc.match(/statsLine:/g) || []).length !== 2)
    throw new Error('src/ui/zh.js 的 ZH / EN 词典都要有 statsLine，否则切语言后 HUD 会露出 key');
  results.push({ label: '游戏统计双语词典', checked: 1 });

  results.push(checkContract('docs/site.js 伙伴区块', read('docs/site.js'), [
    'navPartners', 'partnerBadge', 'partnerDisclose', 'MapleBanner\\.setLang',
  ]));
  results.push(checkContract('docs/index.html 伙伴区块', site, [
    'sponsor\\.html', 'partner-card', 'partnerDisclose', 'data-nav="partners"',
  ]));

  // 三份 README 都要有推荐章节 + 披露 + 链接（多语言仓库，缺一份就不算一致）
  for (const rel of ['README.md', '.github/README.md', '.github/README.zh-CN.md']) {
    checkContract(`${rel} 生态伙伴`, read(rel), [
      'go\\.open-design\\.ai', 'sponsor\\.html', 'chat/completions',
      '生态伙伴|Ecosystem partner', '推广链接|Affiliate disclosure',
    ]);
  }
  results.push({ label: 'README 生态伙伴章节', checked: 3 });

  // 游戏内关于页：一行推荐 + 推广标注，不允许只放按钮不放披露
  checkContract('index.html 关于页伙伴样式', read('index.html'), ['aboutpartner', 'apnote']);
  checkContract('src/main.js 关于页伙伴渲染', read('src/main.js'), [
    'aboutPartner', 'aboutPartnerDesc', 'aboutPartnerNote', 'aboutPartnerCta',
    'rel="noopener sponsored"',
  ]);
  checkContract('src/ui/zh.js 关于页伙伴文案', read('src/ui/zh.js'), [
    'aboutPartner:', 'aboutPartnerDesc:', 'aboutPartnerNote:',
  ]);
  results.push({ label: '游戏关于页伙伴区块', checked: 3 });

  return results;
}

export function runDocsHealth() {
  const results = collectChecks();
  console.log(`=== docs:health · ${results.length} 组契约全部通过 ===`);
  for (const r of results) console.log(`- ${r.label}: ${r.checked} 项`);
  return { ok: true, checks: results.length };
}

if (process.argv[1] && import.meta.url === new URL(`file://${path.resolve(process.argv[1])}`).href) {
  try { runDocsHealth(); }
  catch (err) {
    console.error(`[docs:health] FAIL: ${err.message}`);
    process.exit(1);
  }
}
