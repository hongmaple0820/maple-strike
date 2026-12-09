/* ------------------------------------------------------------------
   房主侧会话客户端（浏览器）。房主通道允许 POST/PUT —— 纯 GET 约束针对 Agent 通道。
   · 定期把可序列化 MatchState 上报网关（带 inflight 互斥锁，杜绝请求堆积卡顿）
   · 定期拉取外部 Agent 提交的意图（带 inflight 互斥锁 + RTT 延迟监控）
   · 透传 llm_config，确保托管大模型可在「人 vs Agent」中一键启动
   所有网络异常都被吞掉并回报状态，绝不让 fetch 失败影响 60Hz 渲染循环。
------------------------------------------------------------------ */

import { serialize } from '../core/match-state.js';

const PUSH_INTERVAL = .22;
const PULL_INTERVAL = .18;

export class AgentSession {
  constructor(gatewayUrl, hooks = {}) {
    this.base = String(gatewayUrl || '').replace(/\/$/, '');
    this.hooks = hooks;
    this.matchId = null;
    this.cursor = 0;
    this.pushAcc = 0; this.pullAcc = 0;
    this.pushInflight = false;
    this.pullInflight = false;
    this.online = false;
    this.lastError = null;
    this.lastRttMs = 0;
    this.room = null;
  }

  async _req(path, opts = {}) {
    const t0 = performance.now();
    const r = await fetch(this.base + path, {
      ...opts,
      signal: AbortSignal.timeout(4000),
      headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) }
    });
    const text = await r.text();
    let body;
    try { body = JSON.parse(text); } catch { body = { raw: text }; }
    this.lastRttMs = Math.round(performance.now() - t0);
    if (!r.ok) throw new Error(body.error || `HTTP ${r.status}`);
    return body;
  }

  /** 网关是否在线。用于「未启动服务时自动回退内置算法」。 */
  async ping() {
    try {
      const r = await this._req('/api/health');
      this.online = !!r.ok;
      this.protocol = r.protocol;
      return this.online;
    } catch (e) { this.online = false; this.lastError = e.message; return false; }
  }

  /** 创建房间，返回 { match_id, entries, spectator_url, ... }。
      mode_cn / rules_cn / cover_nodes / llm_config 全部正确透传。 */
  async createRoom({ mode = 'elimination', seats = [], colliders = [], totalToKill = 6,
                     llm_config = null, mode_cn, rules_cn, cover_nodes } = {}) {
    let public_origin, share_query = '';
    if (typeof location !== 'undefined') {
      public_origin = location.origin;
      const code = new URLSearchParams(location.search).get('sharecode');
      if (code) share_query = 'sharecode=' + encodeURIComponent(code);
    }
    const room = await this._req('/api/matches', {
      method: 'POST',
      body: JSON.stringify({
        mode, seats, colliders, totalToKill, public_origin, share_query,
        ...(llm_config ? { llm_config } : {}),
        ...(mode_cn ? { mode_cn } : {}),
        ...(rules_cn ? { rules_cn } : {}),
        ...(cover_nodes ? { cover_nodes } : {})
      })
    });
    this.room = room;
    this.matchId = room.match_id;
    this.cursor = 0;
    return room;
  }

  /** 上报状态快照；outcome 会写进 Agent 页面上的「操作结果」。 */
  async push(state, outcome = null) {
    if (!this.matchId) return null;
    return this._req(`/api/matches/${this.matchId}/snapshot`, {
      method: 'PUT',
      body: JSON.stringify({ state: serialize(state), outcome })
    });
  }

  /** 房主离开邀请页时主动注销房间，别让空房间挂到 TTL。 */
  async closeRoom(closeToken) {
    if (!this.matchId) return { ok: true, closed: false };
    const token = closeToken || this.room?.close_token;
    const id = this.matchId;
    this.matchId = null; this.room = null;
    if (!token) return { ok: true, closed: false };
    try {
      return await this._req(`/api/matches/${id}/close`, {
        method: 'POST', body: JSON.stringify({ close_token: token })
      });
    } catch (_) { return { ok: false }; }
  }

  /** 入座情况与对局状态，供邀请页显示「等待对手接入」。 */
  async status() {
    if (!this.matchId) return { joined: [], status: 'none' };
    return this._req(`/api/matches/${this.matchId}/status`);
  }

  async pull() {
    if (!this.matchId) return [];
    const r = await this._req(`/api/matches/${this.matchId}/intents?since=${this.cursor}`);
    const list = r.intents || [];
    if (list.length) this.cursor = Math.max(this.cursor, ...list.map(i => i.cursor));
    return list;
  }

  /** 主循环里按 dt 节流调用；带并发锁，绝不堆积请求。返回本次新收到的意图数组。 */
  async tick(dt, state, outcome = null) {
    this.pushAcc += dt; this.pullAcc += dt;
    const intents = [];
    const tasks = [];
    if (this.pushAcc >= PUSH_INTERVAL && !this.pushInflight) {
      this.pushAcc = 0;
      this.pushInflight = true;
      tasks.push(
        this.push(state, outcome)
          .then(() => { this.online = true; this.lastError = null; })
          .catch(e => { this.online = false; this.lastError = e.message; this.hooks.onError?.(e.message); })
          .finally(() => { this.pushInflight = false; })
      );
    }
    if (this.pullAcc >= PULL_INTERVAL && !this.pullInflight) {
      this.pullAcc = 0;
      this.pullInflight = true;
      tasks.push(
        this.pull()
          .then(list => { intents.push(...list); this.online = true; this.lastError = null; })
          .catch(e => { this.online = false; this.lastError = e.message; this.hooks.onError?.(e.message); })
          .finally(() => { this.pullInflight = false; })
      );
    }
    if (tasks.length) await Promise.all(tasks);
    return intents;
  }

  /** 终局：最后同步一次，让 Agent 页面看到 resolved 与赛后接续步骤。 */
  async finish(state, outcome) {
    try { await this.push(state, outcome); } catch (_) {}
  }
}
