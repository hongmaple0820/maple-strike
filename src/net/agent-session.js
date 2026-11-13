/* ------------------------------------------------------------------
   房主侧会话客户端（浏览器）。房主通道允许 POST/PUT —— 纯 GET 约束针对 Agent 通道。
   · 定期把可序列化 MatchState 上报网关
   · 定期拉取外部 Agent 提交的意图
   所有网络异常都被吞掉并回报状态，绝不让 fetch 失败影响 60Hz 渲染循环。
------------------------------------------------------------------ */

import { serialize } from '../core/match-state.js';

const PUSH_INTERVAL = .30;
const PULL_INTERVAL = .25;

export class AgentSession {
  constructor(gatewayUrl, hooks = {}) {
    this.base = String(gatewayUrl || '').replace(/\/$/, '');
    this.hooks = hooks;
    this.matchId = null;
    this.cursor = 0;
    this.pushAcc = 0; this.pullAcc = 0;
    this.online = false;
    this.lastError = null;
    this.room = null;
  }

  async _req(path, opts = {}) {
    const r = await fetch(this.base + path, {
      ...opts,
      signal: AbortSignal.timeout(4000),
      headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) }
    });
    const text = await r.text();
    let body;
    try { body = JSON.parse(text); } catch { body = { raw: text }; }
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
      mode_cn / rules_cn / cover_nodes 仅用于生成提示词文案，默认清剿战不变。 */
  async createRoom({ mode = 'elimination', seats = [], colliders = [], totalToKill = 6,
                     mode_cn, rules_cn, cover_nodes } = {}) {
    // 发布平台会把 Host 改写成 sandbox 内部域名，且用 sharecode 校验链接完整性。
    // 房主浏览器上报自己看到的公网 origin + 分享码，网关据此生成外部 Agent
    // 能免 Cookie 直连的入口链接；本地开发（无 sharecode）行为不变。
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

  /** 主循环里按 dt 节流调用；返回本次新收到的意图数组。 */
  async tick(dt, state, outcome = null) {
    this.pushAcc += dt; this.pullAcc += dt;
    const intents = [];
    try {
      if (this.pushAcc >= PUSH_INTERVAL) {
        this.pushAcc = 0;
        await this.push(state, outcome);
        this.online = true; this.lastError = null;
      }
      if (this.pullAcc >= PULL_INTERVAL) {
        this.pullAcc = 0;
        intents.push(...await this.pull());
      }
    } catch (e) {
      this.online = false;
      this.lastError = e.message;
      this.hooks.onError?.(e.message);
    }
    return intents;
  }

  /** 终局：最后同步一次，让 Agent 页面看到 resolved 与赛后接续步骤。 */
  async finish(state, outcome) {
    try { await this.push(state, outcome); } catch (_) {}
  }
}
