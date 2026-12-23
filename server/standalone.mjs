/* ------------------------------------------------------------------
   SECTION 07 · 公网发布用单端口服务
   ------------------------------------------------------------------
   把「静态游戏」与「纯 GET Agent 网关」合并到同一个 HTTP 端口，
   使发布的站点与网关同源：外部访客不需要本机 8124，Agent 拿到的
   入口链接也是可直接访问的公网 https 地址。

   设计取舍：网关本体 agent-gateway.mjs 一行不改。它在同进程内以
   loopback 随机端口启动，standalone 只做静态文件服务 + 路径代理，
   因此协议层验收（verify-agent-loop.mjs）测的仍是同一份运行时代码。

   启动：PORT=xxxx node server/standalone.mjs
   本地开发仍可分开跑：python -m http.server 8123 + node server/agent-gateway.mjs
------------------------------------------------------------------ */

import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { liveSocketCount } from './ws.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_PORT = Number(process.env.PORT || 3107);

/* 本地 / 隧道模式的访问计数：进程内累计，重启即归零。
   线上容器模式由 Worker + KV 持久化，这里的数字只用于本地预览与在线人数。 */
const visitStats = { day: '', pv: 0, today: 0 };
function bumpVisitStats() {
  const day = new Date().toISOString().slice(0, 10);
  if (visitStats.day !== day) { visitStats.day = day; visitStats.today = 0; }
  visitStats.pv += 1;
  visitStats.today += 1;
  return { pv: visitStats.pv, today: visitStats.today, day };
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.webp': 'image/webp'
};

/* ---------------- 内部网关（回环随机端口，不对外暴露） ---------------- */

// 网关模块读取 process.env.PORT/HOST 后自行 listen；'0' 让系统分配空闲端口。
// 注意：'0' 是非空字符串，Number('0') === 0，不会被网关的 `|| 8124` 吃掉。
process.env.PORT = '0';
process.env.HOST = '127.0.0.1';
const { server: gateway } = await import('./agent-gateway.mjs');
if (!gateway.listening) {
  await new Promise((resolve, reject) => {
    gateway.once('listening', resolve);
    gateway.once('error', reject);
  });
}
const GW_PORT = gateway.address().port;

/* ---------------- 路由判定 ---------------- */

function isGatewayPath(p) {
  return p === '/agent' || p === '/g' ||
    p.startsWith('/agent/') || p.startsWith('/g/') ||
    p.startsWith('/api/') || p.startsWith('/duel/') || p.startsWith('/ws/');
}

function proxyToGateway(req, res) {
  const headers = { ...req.headers };
  // 保留公网 Host：网关据此生成 Agent 入口链接。
  headers.host = req.headers.host || `127.0.0.1:${PUBLIC_PORT}`;
  headers['x-forwarded-host'] = req.headers['x-forwarded-host'] || headers.host;
  const proto = (req.headers['x-forwarded-proto'] || '').split(',')[0].trim() ||
    (req.socket.encrypted ? 'https' : 'http');
  headers['x-forwarded-proto'] = proto;

  const upstream = http.request({
    hostname: '127.0.0.1',
    port: GW_PORT,
    method: req.method,
    path: req.url,
    headers,
    timeout: 20000
  }, r => {
    const out = { ...r.headers };
    delete out.connection;
    delete out['keep-alive'];
    res.writeHead(r.statusCode || 502, out);
    r.pipe(res);
  });
  upstream.on('timeout', () => upstream.destroy(new Error('网关响应超时')));
  upstream.on('error', e => {
    if (res.headersSent) { res.destroy(); return; }
    res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ ok: false, error: '网关不可用：' + e.message }));
  });
  req.pipe(upstream);
}

/* ---------------- 静态文件（严格白名单，服务端源码不可下载） ---------------- */

function serveStatic(req, res, pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { return notFound(res); }
  rel = rel.replace(/\\/g, '/').replace(/^\/+/, '');
  if (pathname === '/' || rel === '') rel = 'index.html';

  // 仅 index.html / src/** / vendor/** / docs/assets/** 可被读取
  const allowed = rel === 'index.html' ||
    rel.startsWith('src/') || rel.startsWith('vendor/') || rel.startsWith('docs/assets/');
  const clean = path.posix.normalize(rel);
  if (!allowed || clean.startsWith('..') || clean.includes('\0')) return notFound(res);

  const file = path.join(ROOT, clean);
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return notFound(res);
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Content-Length': st.size,
      'Cache-Control': 'no-cache, must-revalidate',
      'X-Content-Type-Options': 'nosniff'
    });
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(file).pipe(res);
  });
}

function notFound(res) {
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end('404 · 未找到');
}

/* ---------------- 单端口服务 ---------------- */

const server = http.createServer((req, res) => {
  let p;
  try { p = new URL(req.url, `http://${req.headers.host || 'localhost'}`).pathname; }
  catch { return notFound(res); }
  if (p === '/health') {
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(JSON.stringify({ ok: true, app: 'maple-strike', time: new Date().toISOString() }));
    return;
  }
  if (p === '/stats') {
    // 与 Worker 的 /stats 同形：官网与游戏 HUD 共用一套字段，取不到就降级而不是伪造
    const v = bumpVisitStats();
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(JSON.stringify({
      ok: true,
      degraded: true,
      source: 'memory',
      pv: v.pv,
      today: v.today,
      day: v.day,
      online: liveSocketCount(),
      updated: new Date().toISOString(),
      app: 'maple-strike',
    }));
    return;
  }
  if (isGatewayPath(p)) return proxyToGateway(req, res);
  if (req.method !== 'GET' && req.method !== 'HEAD') return notFound(res);
  return serveStatic(req, res, p);
});

server.on('upgrade', (req, socket, head) => {
  let p;
  try { p = new URL(req.url, `http://${req.headers.host || 'localhost'}`).pathname; }
  catch { socket.destroy(); return; }
  if (!isGatewayPath(p)) { socket.destroy(); return; }
  const upstream = net.connect(GW_PORT, '127.0.0.1', () => {
    try {
      socket.setNoDelay(true); socket.setTimeout(0);
      upstream.setNoDelay(true); upstream.setTimeout(0);
    } catch (_) {}
    let raw = `${req.method} ${req.url} HTTP/${req.httpVersion}\r\n`;
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      raw += `${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}\r\n`;
    }
    raw += '\r\n';
    upstream.write(raw);
    if (head && head.length) upstream.write(head);
    socket.pipe(upstream).pipe(socket);
  });
  upstream.on('error', () => socket.destroy());
  upstream.on('close', () => { if (!socket.destroyed) socket.destroy(); });
  socket.on('error', () => upstream.destroy());
  socket.on('close', () => { if (!upstream.destroyed) upstream.destroy(); });
});

server.listen(PUBLIC_PORT, '0.0.0.0', () => {
  console.log(`[第七区] 单端口服务已启动：0.0.0.0:${PUBLIC_PORT}（内部网关 127.0.0.1:${GW_PORT}）`);
});

export { server, GW_PORT };
