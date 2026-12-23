#!/usr/bin/env node
/**
 * Cloudflare 凭据解析（供 deploy-site / deploy-game / setup-secrets 复用）
 *
 * 优先级：
 *   1. 环境变量 CLOUDFLARE_API_TOKEN（CI 与生产环境推荐，脚本绝不写入仓库）
 *   2. 本机 wrangler / cf CLI 的 OAuth 登录态（~/.config/.wrangler 或 xdg.config 下的 default.json）
 *
 * 第 2 条在令牌过期时会用 refresh_token 自动续期，并把新令牌写回 CLI 配置文件——
 * 与 wrangler 自身行为一致，避免长链路部署中途因 2 小时令牌到期而 401。
 *
 * 安全约定：令牌只在本进程内存与 CLI 配置文件之间流转，绝不打印、绝不进仓库。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const OAUTH_TOKEN_URL = 'https://dash.cloudflare.com/oauth2/token';
// wrangler 公开的 OAuth 客户端 ID，用于 refresh_token 换发
const CLIENT_ID = '54d11594-84e4-41aa-b438-e81b8fa78ee7';
const EXPIRY_SKEW_MS = 60 * 1000;

export function configCandidates() {
  const list = [];
  const xdg = process.env.XDG_CONFIG_HOME;
  /* wrangler 4 把登录态写在 .wrangler/config/default.toml（TOML，含 scopes），
     cf CLI 写在 cloudflare/config/default.json。两者 OAuth 客户端不同、过期时间也不同：
     只认后者时，wrangler 明明还登着（wrangler deploy 正常），部署脚本却报「刷新失败」。
     所以两份都找，挑还没过期的那份用。 */
  if (xdg) list.push(path.join(xdg, '.wrangler', 'config', 'default.toml'));
  if (appDataDir()) list.push(path.join(appDataDir(), 'xdg.config', '.wrangler', 'config', 'default.toml'));
  list.push(path.join(os.homedir(), '.config', '.wrangler', 'config', 'default.toml'));
  if (xdg) list.push(path.join(xdg, 'cloudflare', 'config', 'default.json'));
  const appData = appDataDir();
  if (appData) list.push(path.join(appData, 'xdg.config', 'cloudflare', 'config', 'default.json'));
  list.push(path.join(os.homedir(), '.config', 'cloudflare', 'config', 'default.json'));
  return [...new Set(list)];
}

function appDataDir() {
  return process.env.APPDATA || '';
}

/** 读配置文件：.json 直接解析；.toml 只处理 wrangler 写的平铺 key = value 行 */
function readConfigFile(file) {
  const raw = fs.readFileSync(file, 'utf8');
  if (file.endsWith('.json')) return JSON.parse(raw);
  const out = {};
  for (const line of raw.split(/\r?\n/)) {
    const m = /^\s*([A-Za-z0-9_]+)\s*=\s*(.+?)\s*$/.exec(line);
    if (!m) continue;
    let val;
    try { val = JSON.parse(m[2]); } catch { val = m[2].replace(/^['"]|['"]$/g, ''); }
    out[m[1]] = val;
  }
  return out;
}

/** 写回配置文件：保持原格式，避免把 wrangler 的 TOML 覆盖成 JSON 让它自己读不了 */
function writeConfigFile(file, config) {
  if (file.endsWith('.json')) {
    fs.writeFileSync(file, JSON.stringify(config, null, 2), 'utf8');
    return;
  }
  const esc = (v) => JSON.stringify(String(v));
  const lines = Object.entries(config).map(([k, v]) => (
    Array.isArray(v) ? `${k} = [${v.map(esc).join(', ')}]` : `${k} = ${esc(v)}`
  ));
  fs.writeFileSync(file, lines.join('\n') + '\n', 'utf8');
}

export function findConfigFile() {
  for (const p of configCandidates()) {
    try {
      if (fs.existsSync(p)) return p;
    } catch { /* 忽略不可读路径 */ }
  }
  return '';
}

function existingConfigFiles() {
  const out = [];
  for (const p of configCandidates()) {
    try { if (fs.existsSync(p)) out.push(p); } catch { /* 忽略不可读路径 */ }
  }
  return out;
}

function isExpiring(expirationTime) {
  const ts = Date.parse(String(expirationTime || ''));
  if (!Number.isFinite(ts)) return false;
  return ts - Date.now() < EXPIRY_SKEW_MS;
}

async function refreshToken(config, fetchImpl) {
  if (!config.refresh_token) throw new Error('CLI 登录态缺少 refresh_token，无法自动续期');
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: String(config.refresh_token),
    client_id: CLIENT_ID,
  });
  const res = await fetchImpl(OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.access_token) {
    throw new Error(`刷新 Cloudflare 令牌失败 (HTTP ${res.status})；请重新执行 wrangler login 或改用 CLOUDFLARE_API_TOKEN`);
  }
  return {
    access_token: json.access_token,
    refresh_token: json.refresh_token || config.refresh_token,
    expiration_time: json.expires_in
      ? new Date(Date.now() + Number(json.expires_in) * 1000).toISOString()
      : config.expiration_time,
  };
}

/**
 * 兜底续期：调用 cf CLI 的 whoami。
 * cf 与 wrangler 的 OAuth 客户端 ID 不同，refresh_token 不能跨客户端换发，
 * 因此令牌由 cf 签发时必须交给 cf 自己刷新（它会就地回写 config/default.json）。
 */
function refreshViaCli(file) {
  try {
    execFileSync('cf', ['auth', 'whoami'], { stdio: 'ignore' });
  } catch {
    return null;
  }
  try {
    const config = readConfigFile(file);
    if (config.oauth_token && !isExpiring(config.expiration_time)) {
      return String(config.oauth_token);
    }
  } catch { /* 读取失败则视为续期未生效 */ }
  return null;
}

/**
 * 解析一个可用的 Cloudflare 令牌。
 * @returns {Promise<{token: string, source: 'env'|'cli'}>}
 */
export async function resolveCloudflareToken({
  env = process.env,
  fetchImpl = globalThis.fetch,
  persist = true,
} = {}) {
  const fromEnv = String(env.CLOUDFLARE_API_TOKEN || '').trim();
  if (fromEnv) return { token: fromEnv, source: 'env' };

  const files = existingConfigFiles();
  if (!files.length) {
    throw new Error('缺少 CLOUDFLARE_API_TOKEN，且本机未找到 wrangler / cf CLI 登录态；请先设置环境变量或执行 wrangler login');
  }

  /* 先挑一份还没过期的：wrangler 的 TOML 与 cf CLI 的 JSON 都可能存在，过期的跳过 */
  const parsed = files.map((file) => {
    try { return { file, config: readConfigFile(file) }; } catch { return null; }
  }).filter(Boolean);
  for (const { config } of parsed) {
    if (!isExpiring(config.expiration_time) && config.oauth_token) {
      return { token: String(config.oauth_token), source: 'cli' };
    }
  }

  // 都过期了：逐份尝试按 wrangler 客户端换发，失败再交给 cf CLI 自行续期
  let lastErr = null;
  for (const { file, config } of parsed) {
    try {
      const fresh = await refreshToken(config, fetchImpl);
      const next = {
        ...config,
        oauth_token: fresh.access_token,
        refresh_token: fresh.refresh_token,
        expiration_time: fresh.expiration_time,
      };
      if (persist) {
        try { writeConfigFile(file, next); } catch { /* 写回失败不影响本次部署 */ }
      }
      return { token: fresh.access_token, source: 'cli' };
    } catch (refreshErr) {
      lastErr = refreshErr;
    }
    const viaCli = refreshViaCli(file);
    if (viaCli) return { token: viaCli, source: 'cli' };
  }
  throw new Error(`${lastErr instanceof Error ? lastErr.message : String(lastErr)}；cf CLI 续期亦未生效，请重新登录或改用 CLOUDFLARE_API_TOKEN`);
}

export async function resolveCloudflareCredentials(options = {}) {
  const { token, source } = await resolveCloudflareToken(options);
  const env = options.env || process.env;
  const accountFromEnv = String(env.CLOUDFLARE_ACCOUNT_ID || '').trim();
  return { token, source, accountId: accountFromEnv };
}

if (process.argv[1] && import.meta.url === new URL(`file://${path.resolve(process.argv[1])}`).href) {
  try {
    const { token, source } = await resolveCloudflareToken();
    console.log(`[cf-auth] 凭据可用 · 来源=${source} · 令牌长度=${token.length}（不打印内容）`);
  } catch (err) {
    console.error(`[cf-auth] FAIL: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
