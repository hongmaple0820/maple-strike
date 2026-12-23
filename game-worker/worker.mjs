/**
 * 枫击 MapleStrike · Cloudflare 游戏入口 Worker
 *
 * 两种模式共用同一份代码：
 *   MODE=proxy     -> 反代现有 WorkBuddy 托管游戏源站（含 WebSocket 升级）
 *   MODE=container -> 转发到 Cloudflare Containers 中的 Node 单端口服务（Durable Object 单例）
 *
 * 设计约束：不修改游戏业务代码；/health 作为 readiness 探针；
 * 所有请求（含 /agent、/api、/g、/ws）原样透传，Host / X-Forwarded-* 保持公网语义。
 */

const CONTAINER_PORT = 8080;
const INACTIVITY_TIMEOUT_MS = 15 * 60 * 1000;
const ORIGIN_HEALTH_PATH = '/health';

function json(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function withSharecode(url, sharecode) {
  if (!sharecode || url.searchParams.has('sharecode')) return url;
  const next = new URL(url.toString());
  next.searchParams.set('sharecode', sharecode);
  return next;
}

async function proxyToOrigin(request, env) {
  const origin = String(env.GAME_ORIGIN || '').replace(/\/+$/, '');
  if (!origin) return json({ ok: false, error: 'GAME_ORIGIN 未配置' }, 500);

  const incomingUrl = new URL(request.url);
  const target = withSharecode(
    new URL(`${incomingUrl.pathname}${incomingUrl.search}`, origin),
    env.SHARECODE || '',
  );

  const headers = new Headers(request.headers);
  const originHost = new URL(origin).host;
  headers.set('host', originHost);
  headers.set('x-forwarded-host', incomingUrl.host);
  headers.set('x-forwarded-proto', (headers.get('x-forwarded-proto') || 'https').split(',')[0].trim());

  try {
    const upstream = await fetch(target.toString(), {
      method: request.method,
      headers,
      body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
      redirect: 'manual',
    });
    return upstream;
  } catch (err) {
    return json({ ok: false, error: `源站不可达: ${err instanceof Error ? err.message : String(err)}` }, 502);
  }
}

/** Durable Object 单例：启动容器、等待就绪、转发 HTTP 与 WebSocket 升级请求。 */
export class GameContainer {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.starting = undefined;
    this.monitoring = undefined;

    const container = ctx.container;
    if (container?.running) {
      void ctx.blockConcurrencyWhile(() => container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS));
      this.observeExit();
    }
  }

  async fetch(request) {
    this.starting ??= this.startAndWait().finally(() => { this.starting = undefined; });
    await this.starting;

    const container = this.ctx.container;
    if (!container) return json({ ok: false, error: '当前 harness 不支持 Containers' }, 500);

    const url = new URL(request.url);
    url.protocol = 'http:';
    url.host = 'container';
    const forwarded = new Request(url.toString(), request);
    forwarded.headers.delete('host');
    const port = container.getTcpPort(CONTAINER_PORT);
    return port.fetch(forwarded);
  }

  async startAndWait() {
    const container = this.ctx.container;
    if (!container) throw new Error('ctx.container 不可用');

    if (!container.running) {
      container.start({
        image: container.images.base,
        instance: 'basic',
        enableInternet: false,
        env: { PORT: String(CONTAINER_PORT), HOST: '0.0.0.0', NODE_ENV: 'production' },
      });
    }
    this.observeExit();
    await container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS);

    const port = container.getTcpPort(CONTAINER_PORT);
    for (let i = 0; i < 100; i++) {
      try {
        const res = await port.fetch(`http://container${ORIGIN_HEALTH_PATH}`, {
          signal: AbortSignal.timeout(1000),
        });
        await res.body?.cancel();
        if (res.ok) return;
      } catch {
        // 容器端口尚未监听，继续探测。
      }
      await scheduler.wait(200);
    }
    throw new Error('Containers 游戏服务在 8080 端口未就绪');
  }

  observeExit() {
    if (this.monitoring) return;
    this.monitoring = this.ctx.container.monitor()
      .then(() => console.log('[maple-strike] container exited'))
      .catch((err) => console.error('[maple-strike] container failed', err))
      .finally(() => { this.monitoring = undefined; });
    this.ctx.waitUntil(this.monitoring);
  }
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

/** 在线人数：容器模式问容器自己，反代模式问源站；两边都拿不到就返回 null。
    前端见到 null 只显示「—」，绝不拿 PV 之类的数字冒充在线。 */
async function resolveOnline(request, env) {
  try {
    const target = new URL('/stats', request.url);
    if (env.MODE === 'container' && env.GAME_CONTAINER) {
      const ns = env.GAME_CONTAINER;
      const stub = ns.get(ns.idFromName('maple-strike-singleton'));
      const res = await stub.fetch(target.toString(), { method: 'GET' });
      if (!res.ok) return null;
      const data = await res.json();
      const n = Number(data && data.online);
      return Number.isFinite(n) ? n : null;
    }
    const origin = String(env.GAME_ORIGIN || '').replace(/\/+$/, '');
    if (!origin) return null;
    if (new URL(origin).host === target.host) return null; /* 别自己问自己，会打转 */
    const res = await fetch(origin + '/stats', { headers: { 'Cache-Control': 'no-cache' } });
    if (!res.ok) return null;
    const data = await res.json();
    const n = Number(data && data.online);
    return Number.isFinite(n) ? n : null;
  } catch (_) {
    return null;
  }
}

/** 站点访问计数：KV 里存总 PV 与当天 PV，按日切 key 便于做趋势 */
async function handleStats(request, env) {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  const store = env.MAPLESTRIKE_STATS;
  if (!store) {
    // 降级态：未绑定 KV 时如实告知，前端显示「统计未就绪」而不是伪造数字
    return new Response(JSON.stringify({
      ok: false, degraded: true, reason: 'KV binding MAPLESTRIKE_STATS missing',
      pv: null, today: null, day: null, online: null,
    }, null, 2), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS_HEADERS },
    });
  }

  const now = new Date();
  const day = now.toISOString().slice(0, 10);
  const dayKey = `pv:${day}`;
  const bump = async (key) => {
    const cur = Number(await store.get(key)) || 0;
    const next = cur + 1;
    await store.put(key, String(next));
    return next;
  };

  const pv = await bump('pv:total');
  const today = await bump(dayKey);
  const online = await resolveOnline(request, env);

  return new Response(JSON.stringify({
    ok: true, degraded: false, pv, today, day, online,
    updated: now.toISOString(),
    app: 'maple-strike',
  }, null, 2), {
    status: 200,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS_HEADERS },
  });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === ORIGIN_HEALTH_PATH) {
      return json({ ok: true, app: 'maple-strike', mode: env.MODE || 'proxy', time: new Date().toISOString() });
    }
    if (url.pathname === '/stats') {
      return handleStats(request, env);
    }

    if (env.MODE === 'container') {
      const ns = env.GAME_CONTAINER;
      if (!ns) return json({ ok: false, error: 'GAME_CONTAINER 绑定缺失' }, 500);
      const id = ns.idFromName('maple-strike-singleton');
      const stub = ns.get(id);
      const res = await stub.fetch(request);
      ctx.waitUntil(Promise.resolve());
      return res;
    }
    return proxyToOrigin(request, env);
  },
};
