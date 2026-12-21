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
    'release.ps1', 'release-both.cmd',
    '.github/workflows/ci.yml', '.github/workflows/deploy-cloudflare-pages.yml',
    'game-worker/worker.mjs', 'game-worker/wrangler.proxy.jsonc',
    'game-worker/wrangler.containers.jsonc', 'Dockerfile',
  ]) {
    if (!exists(rel)) throw new Error(`缺少发布面文件: ${rel}`);
  }
  results.push({ label: '发布面文件清单', checked: 15 });

  const cfWorkflow = read('.github/workflows/deploy-cloudflare-pages.yml');
  results.push(checkContract('deploy-cloudflare-pages.yml', cfWorkflow, [
    'wrangler-action', 'CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID',
    'pages/projects', '::error::', 'exit 1', 'curl', 'CLOUDFLARE_PAGES_DOMAIN',
  ]));

  const site = read('docs/index.html');
  if (!site.includes('maple-strike')) throw new Error('docs/index.html 缺少项目标识');
  if (exists('docs/CNAME')) throw new Error('docs/CNAME 不应存在：Cloudflare 主站域名不能同时绑到 GitHub Pages');
  results.push({ label: 'docs 静态官网', checked: 2 });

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
