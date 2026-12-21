#!/usr/bin/env node
/**
 * CI-First 发版（R12）
 *
 * 顺序：本地轻量包预检（体积/白名单/语法/门禁）→ push main + Tag →
 * 默认 waitCi 等云端绿灯 → verifyGithubReleaseAssets 拉 SHA256SUMS.txt 逐项核验 →
 * 最后才触发官网与游戏双托管部署。缺 gh CLI 或 Release 资产不全时拒绝继续。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createZip, listFilesRecursive } from './zip.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const GITHUB_API = 'https://api.github.com';
const REPO = 'hongmaple0820/maple-strike';

export function parseArgs(argv) {
  const opts = {
    mode: 'split', branch: 'master', tag: '', repo: REPO,
    noWaitCi: false, skipReleaseVerify: false, skipDeploy: false,
    keepDist: false, dryRun: false, yes: false, json: false, help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') opts.help = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--yes' || a === '-y') opts.yes = true;
    else if (a === '--no-wait-ci') opts.noWaitCi = true;
    else if (a === '--skip-release-verify') opts.skipReleaseVerify = true;
    else if (a === '--skip-deploy') opts.skipDeploy = true;
    else if (a === '--keep-dist') opts.keepDist = true;
    else if (a === '--json') opts.json = true;
    else if (a === '--mode' && argv[i + 1]) opts.mode = String(argv[++i]).trim().toLowerCase();
    else if (a === '--branch' && argv[i + 1]) opts.branch = String(argv[++i]).trim();
    else if (a === '--tag' && argv[i + 1]) opts.tag = String(argv[++i]).trim();
    else if (a === '--repo' && argv[i + 1]) opts.repo = String(argv[++i]).trim();
    else throw new Error(`未知参数: ${a}`);
  }
  if (!['split', 'github'].includes(opts.mode)) throw new Error(`无效 --mode: ${opts.mode}`);
  return opts;
}

/** 默认等待 CI；仅 --no-wait-ci 可关闭。 */
export function resolveWaitCi(opts) {
  return !Boolean(opts?.noWaitCi);
}

export function requiredAssets(tag) {
  return [
    `maple-strike-${tag}-source.zip`,
    `maple-strike-${tag}-site.zip`,
    'SHA256SUMS.txt',
  ];
}

function ghHeaders(token) {
  return {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'maple-strike-release',
    'X-GitHub-Api-Version': '2022-11-28',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

/**
 * 拉取 GitHub Release 的 SHA256SUMS.txt，确认 REQUIRED_RELEASE_ASSETS
 * 全部在列且可下载。任何缺项或 HTTP 404 都拒绝发版。
 */
export async function verifyGithubReleaseAssets({
  repo, tag, required = requiredAssets(tag), fetchImpl = globalThis.fetch, token = '',
} = {}) {
  if (!repo || !tag) throw new Error('verifyGithubReleaseAssets 需要 repo 与 tag');
  const releaseRes = await fetchImpl(`${GITHUB_API}/repos/${repo}/releases/tags/${encodeURIComponent(tag)}`, {
    headers: ghHeaders(token),
  });
  if (releaseRes.status === 404) {
    const err = new Error(`GitHub Release ${tag} 不存在 (HTTP 404)`);
    err.code = 'RELEASE_404';
    throw err;
  }
  if (!releaseRes.ok) throw new Error(`查询 GitHub Release 失败: HTTP ${releaseRes.status}`);
  const release = await releaseRes.json();
  const assets = Array.isArray(release?.assets) ? release.assets : [];
  const byName = new Map(assets.map((a) => [String(a?.name || ''), a]));

  const sumsAsset = byName.get('SHA256SUMS.txt');
  if (!sumsAsset) {
    const err = new Error('Release 缺少 SHA256SUMS.txt');
    err.code = 'CHECKSUMS_MISSING';
    throw err;
  }
  const sumsRes = await fetchImpl(sumsAsset.browser_download_url || sumsAsset.url, {
    headers: { ...ghHeaders(token), Accept: 'application/octet-stream' },
  });
  if (!sumsRes.ok) {
    const err = new Error(`下载 SHA256SUMS.txt 失败: HTTP ${sumsRes.status}`);
    err.code = 'CHECKSUMS_404';
    throw err;
  }
  const sumsText = await sumsRes.text();
  const listed = new Set(sumsText.split(/\r?\n/).map((l) => l.trim().split(/\s+/).pop()).filter(Boolean));

  for (const name of required) {
    if (!listed.has(name) || !byName.has(name)) {
      const err = new Error(`Release 资产缺失或未列入 SHA256SUMS.txt: ${name}`);
      err.code = 'ASSET_MISSING';
      throw err;
    }
    const asset = byName.get(name);
    const dl = await fetchImpl(asset.browser_download_url || asset.url, {
      method: 'HEAD', headers: ghHeaders(token),
    });
    if (!dl.ok) {
      const err = new Error(`Release 资产不可下载 ${name}: HTTP ${dl.status}`);
      err.code = 'ASSET_404';
      throw err;
    }
  }
  return { ok: true, tag, assets: required, checksums: sumsText };
}

function run(cmd, args, opts = {}) {
  return execFileSync(cmd, args, { cwd: ROOT, stdio: 'inherit', shell: false, ...opts });
}

function runCapture(cmd, args) {
  return String(execFileSync(cmd, args, { cwd: ROOT, encoding: 'utf8', shell: false })).trim();
}

function commandExists(cmd) {
  try {
    execFileSync(process.platform === 'win32' ? 'cmd.exe' : 'sh',
      process.platform === 'win32' ? ['/d', '/c', 'where', cmd] : ['-c', `command -v ${cmd}`],
      { stdio: 'ignore' });
    return true;
  } catch { return false; }
}

function preflight(tag, steps, dryRun = false) {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  if (!pkg.version) throw new Error('package.json 缺少 version');
  if (!dryRun) {
    const status = runCapture('git', ['status', '--porcelain']);
    if (status) throw new Error(`工作区不干净，请先提交或暂存：\n${status}`);
  } else {
    steps.push('[preflight] dry-run 跳过工作区干净检查');
  }

  const jsFiles = [
    'server/standalone.mjs', 'server/agent-gateway.mjs', 'server/ws.mjs',
    'game-worker/worker.mjs', 'scripts/deploy-site.mjs', 'scripts/deploy-game.mjs',
    'scripts/setup-secrets.mjs', 'scripts/docs-health.mjs', 'scripts/release.mjs',
  ];
  for (const f of jsFiles) run(process.execPath, ['--check', path.join(ROOT, f)]);
  steps.push(`[preflight] 语法自检通过 (${jsFiles.length} files)`);

  run(process.execPath, [path.join(ROOT, 'scripts/docs-health.mjs')]);
  run(process.execPath, ['--test', '--test-reporter=spec', path.join(ROOT, 'scripts/deploy-contract.test.mjs')]);
  run(process.execPath, ['--test', '--test-reporter=spec', path.join(ROOT, 'scripts/release.test.mjs')]);
  steps.push('[preflight] docs:health 与契约负向测试通过');
  return { version: pkg.version, tag: tag || `v${pkg.version}` };
}

export function buildArchives(tag, steps = []) {
  const outDir = path.join(ROOT, 'dist', 'release');
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  const sourceName = `maple-strike-${tag}-source.zip`;
  const siteName = `maple-strike-${tag}-site.zip`;
  const sourceFiles = [
    'README.md', 'DEPLOY.md', 'LICENSE', 'CONTRIBUTING.md', 'CONTRIBUTING.zh-CN.md',
    'THIRD-PARTY-NOTICES.md', 'package.json', 'index.html', 'verify.mjs',
    'src', 'server', 'vendor', 'docs', 'scripts', 'game-worker',
    '.github', '.gitignore', '.dockerignore', 'Dockerfile', 'release.ps1', 'release-both.cmd',
  ].filter((f) => fs.existsSync(path.join(ROOT, f)));

  const sourceEntries = [];
  for (const rel of sourceFiles) {
    const abs = path.join(ROOT, rel);
    if (fs.statSync(abs).isDirectory()) {
      for (const file of listFilesRecursive(abs)) {
        sourceEntries.push({ name: `${rel}/${file}`, data: fs.readFileSync(path.join(abs, file)) });
      }
    } else {
      sourceEntries.push({ name: rel, data: fs.readFileSync(abs) });
    }
  }
  const forbidden = sourceEntries.map((e) => e.name).filter((n) =>
    /(^|\/)\.env|(\.genie$)|(^|\/)\.data\/|(^|\/)node_modules\//.test(n));
  if (forbidden.length) throw new Error(`源码包含禁止上传的文件: ${forbidden.slice(0, 5).join(', ')}`);
  createZip(path.join(outDir, sourceName), sourceEntries);

  const docsDir = path.join(ROOT, 'docs');
  createZip(path.join(outDir, siteName), listFilesRecursive(docsDir)
    .map((f) => ({ name: f, data: fs.readFileSync(path.join(docsDir, f)) })));

  const sums = [sourceName, siteName].map((name) => {
    const hash = crypto.createHash('sha256')
      .update(fs.readFileSync(path.join(outDir, name))).digest('hex');
    return `${hash}  ${name}`;
  });
  fs.writeFileSync(path.join(outDir, 'SHA256SUMS.txt'), `${sums.join('\n')}\n`, 'utf8');
  const size = fs.statSync(path.join(outDir, sourceName)).size;
  if (size > 20 * 1024 * 1024) throw new Error(`源码包体积 ${size} 超过 20MB 上限`);
  steps.push(`[preflight] 轻量包就绪: ${sourceName} (${(size / 1024).toFixed(1)} KB) + ${siteName} + SHA256SUMS.txt`);
  return outDir;
}

async function waitForCi(opts, steps) {
  if (!resolveWaitCi(opts)) {
    steps.push('[CI] --no-wait-ci：跳过等待（仅应急使用）');
    return;
  }
  if (!commandExists('gh')) {
    throw new Error('waitCi 默认开启，但缺少 gh CLI；请安装或显式传 --no-wait-ci 后才可继续');
  }
  let runId = '';
  for (let i = 0; i < 10; i++) {
    try {
      runId = runCapture('gh', ['run', 'list', '--branch', opts.branch, '--limit', '1',
        '--json', 'databaseId', '-q', '.[0].databaseId']);
      if (runId && runId !== 'null') break;
    } catch { /* 等待 GitHub 建跑 */ }
    await new Promise((r) => setTimeout(r, 3000));
  }
  if (!runId || runId === 'null') throw new Error('未找到本次 push 触发的 GitHub Actions 运行');
  run('gh', ['run', 'watch', runId, '--exit-status', '--interval', '10']);
  steps.push(`[CI] run ${runId} 绿灯`);
}

async function ensureReleaseAndVerify(opts, outDir, steps) {
  const required = requiredAssets(opts.tag);
  const assetPaths = required.map((n) => path.join(outDir, n));

  let exists = true;
  try {
    run('gh', ['release', 'view', opts.tag, '--repo', opts.repo], { stdio: 'ignore' });
  } catch { exists = false; }

  if (!exists) {
    run('gh', ['release', 'create', opts.tag, '--repo', opts.repo, '--title', `枫击 MapleStrike ${opts.tag}`,
      '--notes', `MapleStrike ${opts.tag} release. Check SHA256SUMS.txt before use.`, ...assetPaths]);
    steps.push(`[Release] 新建 ${opts.tag} 并上传 ${required.length} 项资产`);
  } else {
    run('gh', ['release', 'upload', opts.tag, '--repo', opts.repo, '--clobber', ...assetPaths]);
    steps.push(`[Release] 覆盖上传 ${required.length} 项资产到 ${opts.tag}`);
  }

  if (opts.skipReleaseVerify) {
    steps.push('[Release] --skip-release-verify：跳过 SHA256SUMS 核验（应急）');
    return;
  }
  const token = (() => {
    try { return runCapture('gh', ['auth', 'token']); } catch { return ''; }
  })();
  const result = await verifyGithubReleaseAssets({ repo: opts.repo, tag: opts.tag, required, token });
  steps.push(`[Release] SHA256SUMS.txt 逐项核验通过: ${result.assets.join(', ')}`);
}

export async function runRelease(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  if (opts.help) {
    console.log('用法: node scripts/release.mjs [--mode split|github] [--branch master] [--tag v2.0.0] [--no-wait-ci] [--skip-release-verify] [--skip-deploy] [--dry-run] [--json]');
    return { ok: true, help: true };
  }

  const steps = [];
  const { tag } = preflight(opts.tag, steps, opts.dryRun);
  opts.tag = tag;

  if (opts.dryRun) {
    steps.push(`[dry-run] 模式=${opts.mode} 分支=${opts.branch} Tag=${tag}`);
    steps.push(`[dry-run] waitCi=${resolveWaitCi(opts)} · releaseVerify=${!opts.skipReleaseVerify} · deploy=${!opts.skipDeploy}`);
    steps.push('[dry-run] 未 push、未打 Tag、未触发 Release/部署');
    const out = { ok: true, dryRun: true, tag, waitCi: resolveWaitCi(opts), steps };
    if (opts.json) console.log(JSON.stringify(out, null, 2));
    else { console.log('\n=== CI-First 发版 dry-run ==='); for (const s of steps) console.log(`- ${s}`); console.log(); }
    return out;
  }

  const outDir = buildArchives(tag, steps);
  run('git', ['push', 'origin', opts.branch]);
  steps.push(`[git] push origin ${opts.branch}`);
  let tagExists = false;
  try { run('git', ['rev-parse', '-q', '--verify', `refs/tags/${tag}`], { stdio: 'ignore' }); tagExists = true; } catch { /* new tag */ }
  if (!tagExists) run('git', ['tag', '-a', tag, '-m', `MapleStrike ${tag}`]);
  run('git', ['push', 'origin', tag]);
  steps.push(`[git] Tag ${tag} 已推送`);

  await waitForCi(opts, steps);
  await ensureReleaseAndVerify(opts, outDir, steps);

  if (!opts.skipDeploy) {
    run(process.execPath, [path.join(ROOT, 'scripts/deploy-site.mjs'), '--target', 'both']);
    steps.push('[deploy] 官网双托管完成');
    run(process.execPath, [path.join(ROOT, 'scripts/deploy-game.mjs'), '--mode', 'both']);
    steps.push('[deploy] 游戏 Containers + 反代完成');
  }
  if (!opts.keepDist) fs.rmSync(outDir, { recursive: true, force: true });

  const result = { ok: true, tag, mode: opts.mode, steps };
  if (opts.json) console.log(JSON.stringify(result, null, 2));
  else { console.log(`\n=== 发版完成 ${tag} ===`); for (const s of steps) console.log(`- ${s}`); console.log(); }
  return result;
}

if (process.argv[1] && import.meta.url === new URL(`file://${path.resolve(process.argv[1])}`).href) {
  runRelease().catch((err) => {
    console.error(`[release] ERROR: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
