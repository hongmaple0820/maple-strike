#!/usr/bin/env node
/**
 * 发布面门禁（docs:health）
 * 覆盖 R12 双托管部署、CI-First 发版、Secrets 初始化的契约与负向测试自检。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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
  for (const key of ['deploy:github', 'deploy:cloudflare', 'deploy:both', 'deploy:dry', 'secrets:dry', 'docs:health']) {
    if (!scripts[key]) throw new Error(`package.json 缺少 script: ${key}`);
  }
  results.push({ label: 'package.json scripts', checked: 6 });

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

  for (const rel of [
    'scripts/deploy-site.ps1', 'scripts/deploy-site.sh',
    'scripts/deploy-game.ps1', 'scripts/deploy-game.sh',
    'scripts/setup-secrets.cmd', 'scripts/setup-secrets.sh',
    'scripts/release.test.mjs', 'scripts/deploy-contract.test.mjs',
    'scripts/cf-auth.mjs',
    'release.ps1', 'release-both.cmd',
    '.github/workflows/ci.yml', '.github/workflows/deploy-cloudflare-pages.yml',
    'game-worker/worker.mjs', 'game-worker/wrangler.proxy.jsonc',
    'game-worker/wrangler.containers.jsonc', 'Dockerfile',
  ]) {
    if (!exists(rel)) throw new Error(`缺少发布面文件: ${rel}`);
  }
  results.push({ label: '发布面文件清单', checked: 16 });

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

  const deployMd = read('DEPLOY.md');
  for (const domain of ['strike.hongmaple.top', 'blacksite.hongmaple.top']) {
    if (!deployMd.includes(domain)) throw new Error(`DEPLOY.md 缺少域名说明: ${domain}`);
  }
  results.push({ label: 'DEPLOY.md 域名', checked: 2 });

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
