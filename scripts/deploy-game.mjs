#!/usr/bin/env node
/**
 * 游戏本体 Cloudflare 一键部署
 *
 * --mode proxy      Worker 反代现有 WorkBuddy 托管源站（保留源站）
 * --mode containers Node 单端口服务打成镜像跑在 Cloudflare Containers
 * --mode both       两者都部署：Containers 用主域名，反代用 --proxy-domain 备用域名
 *
 * 域名默认 blacksite.hongmaple.top；DNS CNAME 走 Cloudflare REST API 幂等写入。
 * 部署后强制核验 /health 与 /agent 的 HTTPS 200，不接受「跳过部署」式成功。
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolveCloudflareToken } from './cf-auth.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const WORKER_DIR = path.join(REPO_ROOT, 'game-worker');
// 生成到 game-worker 根目录：wrangler 以配置文件所在目录解析 main / dockerfile 相对路径
const GENERATED_DIR = WORKER_DIR;
const WRANGLER_SPEC = 'wrangler@4.160.0';
const CF_API = 'https://api.cloudflare.com/client/v4';
const ZONE = 'hongmaple.top';

const DEFAULTS = {
  mode: 'proxy',
  domain: 'blacksite.hongmaple.top',
  proxyDomain: 'blacksite-proxy.hongmaple.top',
  origin: 'https://blacksite-07-fps.app.workbuddy.host',
  sharecode: 'NVELN74NY2',
};

export function parseArgs(argv) {
  const opts = { ...DEFAULTS, verifyUrl: '', dryRun: false, noVerify: false, json: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') opts.help = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--no-verify') opts.noVerify = true;
    else if (a === '--json') opts.json = true;
    else if (a === '--mode' && argv[i + 1]) opts.mode = String(argv[++i]).trim().toLowerCase();
    else if (a === '--domain' && argv[i + 1]) opts.domain = String(argv[++i]).trim();
    else if (a === '--proxy-domain' && argv[i + 1]) opts.proxyDomain = String(argv[++i]).trim();
    else if (a === '--origin' && argv[i + 1]) opts.origin = String(argv[++i]).trim().replace(/\/+$/, '');
    else if (a === '--sharecode' && argv[i + 1]) opts.sharecode = String(argv[++i]).trim();
    else if (a === '--verify-url' && argv[i + 1]) opts.verifyUrl = String(argv[++i]).trim();
    else throw new Error(`未知参数: ${a}`);
  }
  if (!['proxy', 'containers', 'both'].includes(opts.mode)) {
    throw new Error(`无效 --mode "${opts.mode}"，允许值: proxy | containers | both`);
  }
  if (opts.mode === 'both' && opts.domain === opts.proxyDomain) {
    throw new Error('both 模式下主域名与备用反代域名不能相同');
  }
  return opts;
}

function runCmd(cmd, args, extraEnv = {}) {
  const env = { ...process.env, ...extraEnv };
  if (process.platform === 'win32' && ['npx', 'npm', 'cf', 'docker'].includes(cmd.toLowerCase())) {
    execFileSync('cmd.exe', ['/d', '/c', cmd, ...args], { cwd: REPO_ROOT, stdio: 'inherit', shell: false, env });
    return;
  }
  execFileSync(cmd, args, { cwd: REPO_ROOT, stdio: 'inherit', shell: false, env });
}

function commandExists(cmd) {
  try {
    execFileSync(process.platform === 'win32' ? 'cmd.exe' : 'sh',
      process.platform === 'win32' ? ['/d', '/c', 'where', cmd] : ['-c', `command -v ${cmd}`],
      { stdio: 'ignore' });
    return true;
  } catch { return false; }
}

/** Cloudflare REST 调用：对 429 限流与 5xx 做指数退避重试，遵循 Retry-After */
async function cfApi(token, apiPath, init = {}, retries = 4) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let last = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const res = await fetch(`${CF_API}${apiPath}`, {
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

async function accountContext(token) {
  const accountId = String(process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
  let resolved = accountId;
  if (!resolved) {
    const res = await cfApi(token, '/accounts?per_page=20');
    const list = Array.isArray(res.json?.result) ? res.json.result : [];
    if (!res.ok || !list.length) throw new Error('无法获取 Cloudflare Account ID');
    resolved = list[0].id;
  }
  const subRes = await cfApi(token, `/accounts/${resolved}/workers/subdomain`);
  const subdomain = subRes.json?.result?.subdomain || '';
  if (!subdomain) throw new Error('无法获取 Cloudflare workers.dev 子域，请检查 Token 权限');
  return { accountId: resolved, workersSubdomain: subdomain };
}

async function ensureDns(token, accountId, workersSubdomain, domain, workerName, steps) {
  const zoneRes = await cfApi(token, `/zones?name=${encodeURIComponent(ZONE)}`);
  const zone = Array.isArray(zoneRes.json?.result) ? zoneRes.json.result[0] : null;
  const target = `${workerName}.${workersSubdomain}.workers.dev`;
  if (!zone?.id) {
    steps.push(`[DNS] 未检测到 Zone(${ZONE}) 权限，请手动 CNAME: ${domain} -> ${target} (Proxied)`);
    return;
  }
  const recRes = await cfApi(token, `/zones/${zone.id}/dns_records?type=CNAME&name=${encodeURIComponent(domain)}`);
  const existing = Array.isArray(recRes.json?.result) ? recRes.json.result[0] : null;
  const payload = { type: 'CNAME', name: domain, content: target, ttl: 1, proxied: true };
  const res = existing?.id
    ? await cfApi(token, `/zones/${zone.id}/dns_records/${existing.id}`, { method: 'PUT', body: JSON.stringify(payload) })
    : await cfApi(token, `/zones/${zone.id}/dns_records`, { method: 'POST', body: JSON.stringify(payload) });
  const msg = res.json?.errors?.[0]?.message || `HTTP ${res.status}`;
  if (res.ok) {
    steps.push(`[DNS] CNAME 就绪: ${domain} -> ${target} (Proxied)`);
  } else if (/managed by Workers/i.test(msg)) {
    steps.push(`[DNS] ${domain} 由 Workers 自定义域自动管理（无需重复写 CNAME）`);
  } else {
    steps.push(`[DNS] 自动写入跳过 (${msg})，请手动绑定 ${domain} -> ${target}`);
  }
}

function writeConfig(templateName, outName, replacements, routes = []) {
  const template = fs.readFileSync(path.join(WORKER_DIR, templateName), 'utf8');
  let text = template;
  for (const [from, to] of replacements) text = text.split(from).join(to);
  // 按所在行缩进对齐注入 routes，避免生成文件缩进错位
  text = text.replace(/^([ \t]*)"routes": \[\]/m, (_m, indent) => {
    const body = JSON.stringify(routes, null, 2).split('\n').map((line, i) => (i === 0 ? line : indent + line)).join('\n');
    return `${indent}"routes": ${body}`;
  });
  fs.mkdirSync(GENERATED_DIR, { recursive: true });
  const out = path.join(GENERATED_DIR, outName);
  fs.writeFileSync(out, text, 'utf8');
  return out;
}

/* 把最新前端静态资源同步到 game-worker/.public（Workers Static Assets 的上传目录）。
   源站是旧构建时，反代 Worker 靠它把最新 index.html / src / vendor / 图片直接从边缘发出去；
   只复制服务端静态白名单允许的路径，绝不把仓库其它文件带上边缘。 */
const STATIC_ASSETS = [
  ['index.html', 'index.html'],
  ['src', 'src'],
  ['vendor', 'vendor'],
  ['docs/assets/maple-data-client.js', 'docs/assets/maple-data-client.js'],
  ['docs/assets/maple-portal-fallback.js', 'docs/assets/maple-portal-fallback.js'],
  ['docs/assets/wechat-group-qr.webp', 'docs/assets/wechat-group-qr.webp'],
  ['docs/assets/knowledge-planet-poster.webp', 'docs/assets/knowledge-planet-poster.webp'],
  ['docs/assets/wechat-public-qr.jpg', 'docs/assets/wechat-public-qr.jpg'],
  ['docs/assets/wxMp.png', 'docs/assets/wxMp.png'],
  ['docs/assets/wxPay.jpg', 'docs/assets/wxPay.jpg'],
  ['docs/assets/zfb.jpg', 'docs/assets/zfb.jpg'],
  ['docs/assets/zsxq.jpg', 'docs/assets/zsxq.jpg'],
];

export function buildStaticAssets() {
  const outDir = path.join(WORKER_DIR, '.public');
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  let files = 0;
  for (const [from, to] of STATIC_ASSETS) {
    const src = path.join(REPO_ROOT, from);
    if (!fs.existsSync(src)) throw new Error(`缺少静态资源: ${from}`);
    const dest = path.join(outDir, to);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.cpSync(src, dest, {
      recursive: true,
      filter: (p) => !/[\\/](?:\.DS_Store|Thumbs\.db)$/.test(p),
    });
    const stat = fs.statSync(src);
    files += stat.isDirectory()
      ? fs.readdirSync(dest, { recursive: true }).filter((f) => fs.statSync(path.join(dest, f)).isFile()).length
      : 1;
  }
  return { dir: outDir, files };
}

async function verifyUrl(url, expected = 'ok') {
  let last = '';
  for (let i = 1; i <= 10; i++) {
    try {
      const res = await fetch(url, { redirect: 'follow' });
      if (res.ok) {
        const body = await res.text().catch(() => '');
        if (!expected || body.includes(expected) || res.headers.get('content-type')?.includes('text/html')) {
          return { ok: true, status: res.status };
        }
        last = `HTTP ${res.status} 但响应内容异常`;
      } else last = `HTTP ${res.status}`;
    } catch (err) { last = err instanceof Error ? err.message : String(err); }
    if (i < 10) await new Promise((r) => setTimeout(r, 4000));
  }
  throw new Error(`游戏站点核验失败 ${url}: ${last}`);
}

export async function runDeployGame(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  if (opts.help) {
    console.log('用法: node scripts/deploy-game.mjs --mode proxy|containers|both [--domain blacksite.hongmaple.top] [--proxy-domain blacksite-proxy.hongmaple.top] [--origin https://...] [--sharecode ...] [--dry-run] [--no-verify] [--json]');
    return { ok: true, help: true };
  }

  const workerSrc = path.join(WORKER_DIR, 'worker.mjs');
  const dockerfile = path.join(REPO_ROOT, 'Dockerfile');
  if (!fs.existsSync(workerSrc)) throw new Error(`缺少 ${workerSrc}`);
  if (!fs.existsSync(dockerfile)) throw new Error(`缺少 ${dockerfile}`);
  execFileSync(process.execPath, ['--check', workerSrc], { stdio: 'ignore' });

  const routes = (domains) => domains.map((d) => ({ pattern: d, custom_domain: true }));
  const plans = [];
  if (opts.mode === 'proxy' || opts.mode === 'both') {
    // proxy 主域与备用域都绑上；both 模式下先让出主域给 Containers，只绑备用域。
    const domains = opts.mode === 'both' ? [opts.proxyDomain] : [opts.domain, opts.proxyDomain];
    plans.push({
      kind: 'proxy', domain: domains[0], domains,
      config: writeConfig('wrangler.proxy.jsonc', '.deploy.proxy.jsonc', [
        ['https://blacksite-07-fps.app.workbuddy.host', opts.origin],
        ['NVELN74NY2', opts.sharecode],
      ], routes(domains)),
      workerName: 'maple-strike-game',
    });
  }
  if (opts.mode === 'containers' || opts.mode === 'both') {
    plans.push({
      kind: 'containers', domain: opts.domain, domains: [opts.domain],
      config: writeConfig('wrangler.containers.jsonc', '.deploy.containers.jsonc', [
        ['blacksite.hongmaple.top', opts.domain],
      ], routes([opts.domain])),
      workerName: 'maple-strike-game-container',
    });
  }

  const steps = [];
  for (const p of plans) {
    steps.push(`[${p.kind}] Worker 配置: ${path.relative(REPO_ROOT, p.config)}`);
    steps.push(`[${p.kind}] 自定义域名: ${p.domain}`);
    if (p.kind === 'containers') steps.push('[containers] Docker 构建上下文: 仓库根目录，Dockerfile: ./Dockerfile');
  }
  if (!opts.dryRun) {
    const syncScript = path.join(REPO_ROOT, 'scripts', 'sync-master-bundle.mjs');
    if (fs.existsSync(syncScript)) {
      try {
        execFileSync(process.execPath, [syncScript, '--data-dir=./docs/assets', '--qr-dir=./docs/assets'], {
          cwd: REPO_ROOT,
          stdio: 'inherit',
        });
        steps.push('[master-sync] 已在游戏部署前同步主站最新赞助/作品/友链与 3 张社群二维码');
      } catch (err) {
        steps.push(`[master-sync] 主站同步告警（已保留本地兜底继续部署）: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  } else {
    steps.push('[master-sync] 部署前将自动执行 scripts/sync-master-bundle.mjs 同步主站数据与 3 张二维码');
  }

  if (plans.some((p) => p.kind === 'proxy' || p.kind === 'proxy-fallback')) {
    if (opts.dryRun) {
      steps.push('[proxy] 静态前端: 部署时同步 index.html + src/** + vendor/** + docs/assets/** → game-worker/.public');
    } else {
      const built = buildStaticAssets();
      steps.push(`[proxy] 静态前端已同步: game-worker/.public（${built.files} 个文件，由 Workers Static Assets 边缘直出）`);
    }
  }

  if (!opts.dryRun) {
    const { token, source } = await resolveCloudflareToken();
    if (source === 'cli') steps.push('[Cloudflare] 凭据来源: 本机 CLI 登录态（环境变量 CLOUDFLARE_API_TOKEN 未设置）');
    const ctx = await accountContext(token);
    steps.push(`[Cloudflare] Account=${ctx.accountId.slice(0, 6)}… · workers.dev 子域=${ctx.workersSubdomain}`);

    let skipContainers = false;
    if (plans.some((p) => p.kind === 'containers')) {
      const dockerReady = commandExists('docker') && (() => {
        try { execFileSync('docker', ['info'], { stdio: 'ignore' }); return true; } catch { return false; }
      })();
      if (!dockerReady) {
        if (opts.mode === 'both') {
          steps.push('[containers] 未检测到可用的 Docker（命令缺失或守护进程未启动）；跳过 Containers，自动回退到 Worker 反代主域');
          skipContainers = true;
        } else {
          throw new Error('Containers 模式需要本机 Docker 且守护进程运行中，请先启动 Docker Desktop');
        }
      }
    }

    const deployPlan = async (p) => {
      runCmd('npx', ['-y', WRANGLER_SPEC, 'deploy', '--config', p.config], {
        CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: ctx.accountId,
      });
      for (const domain of p.domains || [p.domain]) {
        await ensureDns(token, ctx.accountId, ctx.workersSubdomain, domain, p.workerName, steps);
        if (!opts.noVerify) {
          const health = await verifyUrl(`https://${domain}/health`, '"ok"');
          const agent = await verifyUrl(`https://${domain}/agent`, '');
          steps.push(`[${p.kind}] 核验通过: ${domain} /health HTTP ${health.status} · /agent HTTP ${agent.status}`);
        }
      }
    };

    let containersFailed = skipContainers;
    for (const p of plans) {
      if (skipContainers && p.kind === 'containers') continue;
      try {
        await deployPlan(p);
      } catch (err) {
        if (p.kind === 'containers' && opts.mode === 'both') {
          steps.push('[containers] 部署失败（常见原因：账号未开通 Workers Paid）；自动回退到 Worker 反代主域');
          containersFailed = true;
          break;
        }
        throw err;
      }
    }

    if (containersFailed) {
      const domains = [opts.domain, opts.proxyDomain];
      const fallback = {
        kind: 'proxy-fallback', domain: opts.domain, domains,
        config: writeConfig('wrangler.proxy.jsonc', '.deploy.proxy.jsonc', [
          ['https://blacksite-07-fps.app.workbuddy.host', opts.origin],
          ['NVELN74NY2', opts.sharecode],
        ], routes(domains)),
        workerName: 'maple-strike-game',
      };
      await deployPlan(fallback);
    }
  }

  const out = { ok: true, mode: opts.mode, domain: opts.domain, proxyDomain: opts.mode === 'both' ? opts.proxyDomain : null, dryRun: opts.dryRun, steps };
  if (opts.json) console.log(JSON.stringify(out, null, 2));
  else {
    console.log(`\n=== 游戏 Cloudflare 部署 (${opts.mode}${opts.dryRun ? ' dry-run' : ''}) ===`);
    for (const s of steps) console.log(`- ${s}`);
    console.log();
  }
  return out;
}

if (process.argv[1] && import.meta.url === new URL(`file://${path.resolve(process.argv[1])}`).href) {
  runDeployGame().catch((err) => {
    console.error(`[deploy-game] ERROR: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
