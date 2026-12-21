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
  for (const rel of [
    'TUTORIALS.md', 'FAQ.md',
    'docs/docs.html', 'docs/docs.js', 'docs/community.js',
    'docs/sponsor.html', 'docs/sponsor.js', 'docs/banner.js',
    'scripts/sync-docs-content.mjs',
    ...DOC_SOURCES.map((d) => `docs/content/${d.target}`),
  ]) {
    if (!exists(rel)) throw new Error(`缺少文档/社区文件: ${rel}`);
  }
  results.push({ label: '文档与社区文件清单', checked: 9 + DOC_SOURCES.length });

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
    '/stats', 'MAPLESTRIKE_STATS', 'Access-Control-Allow-Origin',
  ]));
  for (const rel of ['game-worker/wrangler.proxy.jsonc', 'game-worker/wrangler.containers.jsonc']) {
    checkContract(rel, read(rel), ['kv_namespaces', 'MAPLESTRIKE_STATS']);
  }
  results.push({ label: 'KV 计数器绑定', checked: 2 });

  const deployMd = read('DEPLOY.md');
  for (const domain of ['strike.hongmaple.top', 'blacksite.hongmaple.top']) {
    if (!deployMd.includes(domain)) throw new Error(`DEPLOY.md 缺少域名说明: ${domain}`);
  }
  results.push({ label: 'DEPLOY.md 域名', checked: 2 });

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

  results.push(checkContract('docs/site.js 伙伴区块', read('docs/site.js'), [
    'navPartners', 'partnerBadge', 'partnerDisclose', 'MapleBanner\\.setLang',
  ]));
  results.push(checkContract('docs/index.html 伙伴区块', site, [
    'sponsor\\.html', 'partner-card', 'partnerDisclose', 'navPartners',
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
