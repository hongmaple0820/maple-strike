#!/usr/bin/env node
/**
 * 官网双托管部署：GitHub Pages + Cloudflare Pages 直接部署 + 自定义域名
 *
 * 规范来源：OPEN_SOURCE_GUIDELINES / open-source-release-surface R12
 * - --target github-pages | cloudflare | both
 * - --domain 专指 Cloudflare 主站（默认 strike.hongmaple.top）
 * - --pages-domain 单独指定 GitHub Pages CNAME（默认空，使用仓库默认域名）
 * - --dry-run 零写入预演；部署后强制 HTTPS 200 核验
 * - 没有 wrangler 配置时用 cf CLI + REST API；有配置时切 wrangler
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolveCloudflareToken } from './cf-auth.mjs';
import { syncDocs, assertDocsSynced } from './sync-docs-content.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

const DEFAULTS = {
  target: 'github-pages',
  project: 'maple-strike-site',
  domain: 'strike.hongmaple.top',
  pagesDomain: '',
  dir: path.join(REPO_ROOT, 'docs'),
  branch: 'master',
  repo: 'hongmaple0820/maple-strike',
  pagesUrl: 'https://hongmaple0820.github.io/maple-strike/',
};

const CLOUDFLARE_API_BASE = 'https://api.cloudflare.com/client/v4';
const ROOT_CUSTOM_ZONE = 'hongmaple.top';
const WRANGLER_SPEC = 'wrangler@4.160.0';

export function parseArgs(argv) {
  const opts = { ...DEFAULTS, verifyUrl: '', dryRun: false, json: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') opts.help = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--json') opts.json = true;
    else if (a === '--target' && argv[i + 1]) opts.target = String(argv[++i]).trim().toLowerCase();
    else if (a === '--project' && argv[i + 1]) opts.project = String(argv[++i]).trim();
    else if (a === '--domain' && argv[i + 1]) opts.domain = String(argv[++i]).trim();
    else if (a === '--pages-domain' && argv[i + 1]) opts.pagesDomain = String(argv[++i]).trim();
    else if (a === '--dir' && argv[i + 1]) opts.dir = path.resolve(argv[++i]);
    else if (a === '--branch' && argv[i + 1]) opts.branch = String(argv[++i]).trim();
    else if (a === '--repo' && argv[i + 1]) opts.repo = String(argv[++i]).trim();
    else if (a === '--verify-url' && argv[i + 1]) opts.verifyUrl = String(argv[++i]).trim();
    else throw new Error(`未知参数: ${a}`);
  }
  if (opts.domain.toLowerCase() === 'none') opts.domain = '';
  if (opts.pagesDomain.toLowerCase() === 'none') opts.pagesDomain = '';
  if (!['github-pages', 'cloudflare', 'both'].includes(opts.target)) {
    throw new Error(`无效 --target "${opts.target}"，允许值: github-pages | cloudflare | both`);
  }
  if (opts.target === 'both' && opts.domain && opts.pagesDomain && opts.domain === opts.pagesDomain) {
    throw new Error('双端部署禁止把同一个域名同时绑到 GitHub Pages 与 Cloudflare Pages');
  }
  return opts;
}

export function detectCloudflareTool(root = REPO_ROOT) {
  const hasWrangler = ['wrangler.toml', 'wrangler.jsonc', 'wrangler.json']
    .some((f) => fs.existsSync(path.join(root, f)));
  return hasWrangler ? 'wrangler' : 'cf';
}

function runCmd(cmd, args, extraEnv = {}) {
  const env = { ...process.env, ...extraEnv };
  if (process.platform === 'win32' && ['cf', 'npx', 'npm', 'gh'].includes(cmd.toLowerCase())) {
    execFileSync('cmd.exe', ['/d', '/c', cmd, ...args], { cwd: REPO_ROOT, stdio: 'inherit', shell: false, env });
    return;
  }
  execFileSync(cmd, args, { cwd: REPO_ROOT, stdio: 'inherit', shell: false, env });
}

/**
 * Cloudflare REST 调用。对 429（限流）与 5xx 做指数退避重试，
 * 优先遵循响应头 Retry-After，避免连续调用把账号打到限流后整条部署链失败。
 */
async function cfApi(token, apiPath, init = {}, { retries = 4 } = {}) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let last = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const res = await fetch(`${CLOUDFLARE_API_BASE}${apiPath}`, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
    });
    const json = await res.json().catch(() => null);
    last = { status: res.status, ok: res.ok && Boolean(json?.success), json };
    const retryable = res.status === 429 || res.status >= 500;
    if (!retryable || attempt === retries) return last;
    const retryAfter = Number(res.headers.get('retry-after'));
    const wait = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1500 * (attempt + 1);
    console.warn(`[cf-api] ${res.status} 限流/服务端错误，${Math.round(wait / 1000)}s 后重试 (${attempt + 1}/${retries})`);
    await sleep(wait);
  }
  return last;
}

async function resolveCloudflareAccountId(token) {
  const fromEnv = String(process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
  if (fromEnv) return fromEnv;
  const res = await cfApi(token, '/accounts?per_page=20');
  const accounts = Array.isArray(res.json?.result) ? res.json.result : [];
  if (!res.ok || accounts.length === 0) {
    throw new Error(`无法用 CLOUDFLARE_API_TOKEN 获取 Account ID (HTTP ${res.status})`);
  }
  return accounts[0].id;
}

async function ensurePagesProject(token, accountId, projectName, branch) {
  const get = await cfApi(token, `/accounts/${accountId}/pages/projects/${encodeURIComponent(projectName)}`);
  if (get.ok) return { created: false, subdomain: get.json?.result?.subdomain || `${projectName}.pages.dev` };
  // 只有 404 才代表项目不存在可创建；限流/鉴权/服务端错误必须如实抛出，绝不能盲目创建
  if (get.status !== 404) {
    const msg = get.json?.errors?.[0]?.message || `HTTP ${get.status}`;
    throw new Error(`查询 Cloudflare Pages 项目 ${projectName} 失败: ${msg}`);
  }
  const post = await cfApi(token, `/accounts/${accountId}/pages/projects`, {
    method: 'POST',
    body: JSON.stringify({ name: projectName, production_branch: branch }),
  });
  if (!post.ok) {
    // 并发或残留态下可能已被创建，再查一次确认
    const again = await cfApi(token, `/accounts/${accountId}/pages/projects/${encodeURIComponent(projectName)}`);
    if (again.ok) return { created: false, subdomain: again.json?.result?.subdomain || `${projectName}.pages.dev` };
    const msg = post.json?.errors?.[0]?.message || `HTTP ${post.status}`;
    throw new Error(`创建 Cloudflare Pages 项目 ${projectName} 失败: ${msg}`);
  }
  return { created: true, subdomain: post.json?.result?.subdomain || `${projectName}.pages.dev` };
}

async function bindPagesDomain(token, accountId, projectName, domain, subdomain, steps) {
  const domainsPath = `/accounts/${accountId}/pages/projects/${encodeURIComponent(projectName)}/domains`;
  const list = await cfApi(token, domainsPath);
  const bound = (Array.isArray(list.json?.result) ? list.json.result : [])
    .some((d) => String(d?.name || '').toLowerCase() === domain.toLowerCase());
  if (!bound) {
    const res = await cfApi(token, domainsPath, { method: 'POST', body: JSON.stringify({ name: domain }) });
    const code = res.json?.errors?.[0]?.code;
    if (!res.ok && code !== 8000018 && res.status !== 409) {
      const msg = res.json?.errors?.[0]?.message || `HTTP ${res.status}`;
      throw new Error(`绑定 Pages 域名 ${domain} 失败: ${msg}`);
    }
  }
  steps.push(`[Cloudflare] Pages 域名绑定就绪: ${domain}（幂等）`);

  const zoneName = domain === ROOT_CUSTOM_ZONE || domain.endsWith(`.${ROOT_CUSTOM_ZONE}`)
    ? ROOT_CUSTOM_ZONE : domain.split('.').slice(-2).join('.');
  const zoneRes = await cfApi(token, `/zones?name=${encodeURIComponent(zoneName)}`);
  const zone = Array.isArray(zoneRes.json?.result) ? zoneRes.json.result[0] : null;
  if (!zone?.id) {
    steps.push(`[Cloudflare] 未检测到 Zone(${zoneName}) 权限，请手动配置 CNAME: ${domain} -> ${subdomain} (Proxied)`);
    return;
  }
  const recRes = await cfApi(token, `/zones/${zone.id}/dns_records?type=CNAME&name=${encodeURIComponent(domain)}`);
  const existing = Array.isArray(recRes.json?.result) ? recRes.json.result[0] : null;
  const payload = { type: 'CNAME', name: domain, content: subdomain, ttl: 1, proxied: true };
  const upsert = existing?.id
    ? await cfApi(token, `/zones/${zone.id}/dns_records/${existing.id}`, { method: 'PUT', body: JSON.stringify(payload) })
    : await cfApi(token, `/zones/${zone.id}/dns_records`, { method: 'POST', body: JSON.stringify(payload) });
  if (upsert.ok) steps.push(`[Cloudflare] DNS CNAME 就绪: ${domain} -> ${subdomain} (Proxied, SSL Full Strict)`);
  else steps.push(`[Cloudflare] DNS 自动写入跳过，请手动确认 ${domain} -> ${subdomain}`);
}

export async function verifyHttps200(url, { attempts = 10, delayMs = 4000, expectedSubdomain = '' } = {}) {
  let last = '';
  let saw1014 = false;
  for (let i = 1; i <= attempts; i++) {
    try {
      const res = await fetch(url, { redirect: 'follow' });
      if (res.ok) return { url, status: res.status };
      last = `HTTP ${res.status}`;
      if (res.status === 403) {
        const body = await res.text().catch(() => '');
        saw1014 = /error code:\s*1014/i.test(body);
      }
    } catch (err) {
      last = err instanceof Error ? err.message : String(err);
    }
    if (i < attempts) await new Promise((r) => setTimeout(r, delayMs));
  }
  if (saw1014) {
    throw new Error(`核验失败 ${url}: HTTP 403 Error 1014（CNAME 指向了他人 pages.dev，应指向 ${expectedSubdomain || '本项目 Pages 子域'}）`);
  }
  throw new Error(`核验失败 ${url}: ${last || 'unreachable'}`);
}

async function executeCloudflare(opts, steps) {
  const tool = detectCloudflareTool(REPO_ROOT);
  const rel = path.relative(REPO_ROOT, opts.dir) || 'docs';
  const target = opts.verifyUrl || (opts.domain ? `https://${opts.domain}/` : `https://${opts.project}.pages.dev/`);
  steps.push(`[Cloudflare] 工具=${tool}，发布目录=${rel}，项目=${opts.project}`);
  steps.push(`[Cloudflare] HTTPS 200 核验: ${target}`);
  if (!opts.dryRun) {
    const { token, source } = await resolveCloudflareToken();
    if (source === 'cli') steps.push('[Cloudflare] 凭据来源: 本机 CLI 登录态（环境变量 CLOUDFLARE_API_TOKEN 未设置）');
    const accountId = await resolveCloudflareAccountId(token);
    const proj = await ensurePagesProject(token, accountId, opts.project, opts.branch);
    steps.push(`[Cloudflare] Pages 项目就绪: ${proj.subdomain}（${proj.created ? '新建' : '已存在'}）`);
    runCmd('npx', ['-y', WRANGLER_SPEC, 'pages', 'deploy', rel,
      '--project-name', opts.project, '--branch', opts.branch], {
      CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: accountId,
    });
    if (opts.domain) await bindPagesDomain(token, accountId, opts.project, opts.domain, proj.subdomain, steps);
    const check = await verifyHttps200(opts.verifyUrl || (opts.domain ? `https://${opts.domain}/` : `https://${proj.subdomain}/`), {
      expectedSubdomain: proj.subdomain,
    });
    steps.push(`[Cloudflare] 验证通过: HTTP ${check.status}`);
  }
  return tool;
}

async function executeGithubPages(opts, steps) {
  // --domain 只服务 Cloudflare；GitHub Pages 自定义域名必须显式 --pages-domain 指定，
  // 避免单端部署时误把 Cloudflare 主站域名写到 Pages CNAME 上。
  const pagesDomain = opts.pagesDomain;
  const mirror = opts.verifyUrl || (pagesDomain ? `https://${pagesDomain}/` : DEFAULTS.pagesUrl);
  steps.push(`[GitHub Pages] 发布目录=${path.relative(REPO_ROOT, opts.dir) || '.'}/index.html`);
  if (pagesDomain) steps.push(`[GitHub Pages] 自定义域名 CNAME: ${pagesDomain}`);
  steps.push('[GitHub Pages] 触发 .github/workflows/pages.yml');
  steps.push(`[GitHub Pages] HTTPS 200 核验: ${mirror}`);
  if (!opts.dryRun) {
    const cnamePath = path.join(opts.dir, 'CNAME');
    if (pagesDomain) fs.writeFileSync(cnamePath, `${pagesDomain}\n`, 'utf8');
    else if (fs.existsSync(cnamePath)) fs.unlinkSync(cnamePath);
    runCmd('gh', ['workflow', 'run', 'pages.yml', '--repo', opts.repo]);
    const check = await verifyHttps200(mirror);
    steps.push(`[GitHub Pages] 验证通过: HTTP ${check.status}`);
  }
  return 'gh';
}

export async function runDeploySite(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  if (opts.help) {
    console.log('用法: node scripts/deploy-site.mjs --target <github-pages|cloudflare|both> [--project maple-strike-site] [--domain strike.hongmaple.top] [--pages-domain <fqdn>] [--dir docs] [--branch master] [--verify-url <url>] [--dry-run] [--json]');
    return { ok: true, help: true };
  }
  if (!fs.existsSync(path.join(opts.dir, 'index.html'))) {
    throw new Error(`发布目录缺少 index.html: ${opts.dir}`);
  }
  const steps = [];
  const tools = [];
  /* 站内文档随部署自动同步：docs/content/ 始终由仓库根源文件生成，杜绝文档漂移 */
  if (opts.dryRun) {
    const n = assertDocsSynced();
    steps.push(`[docs] dry-run：站内文档与源文件一致（${n} 份）`);
  } else {
    const synced = syncDocs();
    steps.push(`[docs] 已同步站内文档 ${synced.length} 份到 docs/content/`);
    const syncScript = path.join(REPO_ROOT, 'scripts', 'sync-master-bundle.mjs');
    if (fs.existsSync(syncScript)) {
      try {
        runCmd(process.execPath, [syncScript, '--data-dir=./docs/assets', '--qr-dir=./docs/assets']);
        steps.push('[master-sync] 已同步主站最新赞助/作品/友链与三张二维码到 docs/assets/');
      } catch (err) {
        console.warn('[deploy-site] master sync failed; continuing with bundled fallback:', err?.message || err);
      }
    }
  }
  if (opts.target === 'cloudflare' || opts.target === 'both') tools.push(await executeCloudflare(opts, steps));
  if (opts.target === 'github-pages' || opts.target === 'both') tools.push(await executeGithubPages(opts, steps));
  const out = {
    ok: true, target: opts.target, tool: tools.join('+'), project: opts.project,
    domain: opts.domain || null, pagesDomain: opts.pagesDomain || null, dryRun: opts.dryRun, steps,
  };
  if (opts.json) console.log(JSON.stringify(out, null, 2));
  else {
    console.log(`\n=== 官网双托管部署 (${opts.target}${opts.dryRun ? ' dry-run' : ''}) · tool=${out.tool} ===`);
    for (const s of steps) console.log(`- ${s}`);
    console.log();
  }
  return out;
}

if (process.argv[1] && import.meta.url === new URL(`file://${path.resolve(process.argv[1])}`).href) {
  runDeploySite().catch((err) => {
    console.error(`[deploy-site] ERROR: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
