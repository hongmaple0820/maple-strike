/* ------------------------------------------------------------------
   1v1 对决 · 客户端双模会话（WebSocket 30Hz 实时优先 + 自动重连 + HTTP 10Hz 降级）
   · 优先建立 /ws/duel/{id} 全双工 WebSocket（30Hz 同步、零轮询开销）
   · 断线自动退避重连，重连期间平滑降级 HTTP 10Hz，零控制台报错
   · 保持与原 DuelSession API 100% 兼容（含 BO3/BO5 回合信息透传与 RTT 统计）
------------------------------------------------------------------ */

const HTTP_INTERVAL = .10;
const WS_INTERVAL = 1 / 30;

const uid = () => (typeof crypto !== 'undefined' && crypto.randomUUID)
  ? crypto.randomUUID()
  : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

export class DuelSession {
  constructor(base = '') {
    this.base = String(base || '').replace(/\/$/, '');
    this.matchId = null; this.seat = null; this.key = null;
    this.online = false; this.lastError = null;
    this.view = null; this.room = null;
    this.acc = 0; this.inflight = false; this.cursor = 0;
    this.ws = null; this.wsReady = false; this.wsFailed = false;
    this._closedByUser = false;
    this._reconnectTimer = null;
    this._reconnectAttempts = 0;
    this.lastSendAt = 0;
    this.rttMs = 0;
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
    this.rttMs = Math.round(performance.now() - t0);
    if (!r.ok) throw new Error(body.error || `HTTP ${r.status}`);
    return body;
  }

  async ping() {
    try {
      const r = await this._req('/api/health');
      this.online = !!r.ok;
      return this.online;
    } catch (e) { this.online = false; this.lastError = e.message; return false; }
  }

  async createRoom({ guest_kind = 'human', host_name = '我', guest_name = '对手', best_of = 1, map_id = 'section07' } = {}) {
    let public_origin, share_query = '';
    if (typeof location !== 'undefined') {
      public_origin = location.origin;
      const code = new URLSearchParams(location.search).get('sharecode');
      if (code) share_query = 'sharecode=' + encodeURIComponent(code);
    }
    const room = await this._req('/api/duel', {
      method: 'POST',
      body: JSON.stringify({ guest_kind, host_name, guest_name, best_of, map_id, public_origin, share_query })
    });
    this.room = room;
    this.matchId = room.match_id;
    this.seat = 'red';
    this.key = room.host_key;
    this.cursor = 0;
    this._closedByUser = false;
    this._connectWS();
    return room;
  }

  attach(matchId, seat, key) {
    this.matchId = matchId; this.seat = seat; this.key = key;
    this.cursor = 0;
    this._closedByUser = false;
    this._connectWS();
  }

  _scheduleReconnect() {
    if (this._closedByUser || this.wsFailed || this._reconnectTimer || !this.matchId) return;
    if (this._reconnectAttempts >= 6) return;
    const delay = Math.min(5000, 800 * Math.pow(1.6, this._reconnectAttempts++));
    this._reconnectTimer = setTimeout(() => {
      this._reconnectTimer = null;
      if (!this._closedByUser && !this.wsReady) this._connectWS();
    }, delay);
  }

  _connectWS() {
    if (typeof WebSocket === 'undefined' || !this.matchId || !this.key || this.wsFailed) return;
    if (this.ws) { try { this.ws.close(); } catch (_) {} this.ws = null; }
    try {
      const origin = this.base || (typeof location !== 'undefined' ? location.origin : '');
      if (!origin) return;
      const wsBase = origin.replace(/^http/, 'ws');
      const url = `${wsBase}/ws/duel/${this.matchId}?seat=${encodeURIComponent(this.seat)}&k=${encodeURIComponent(this.key)}`;
      const ws = new WebSocket(url);
      this.ws = ws;
      ws.onopen = () => {
        this.wsReady = true; this.online = true; this._reconnectAttempts = 0;
      };
      ws.onmessage = e => {
        try {
          const msg = JSON.parse(e.data);
          if (msg && msg.ok && msg.match_id) {
            if (this.lastSendAt > 0) this.rttMs = Math.max(1, Math.round(performance.now() - this.lastSendAt));
            this.view = msg;
            this.cursor = msg.cursor || this.cursor;
            this.online = true; this.lastError = null;
          }
        } catch (_) {}
      };
      ws.onerror = () => { this.wsReady = false; };
      ws.onclose = () => {
        this.wsReady = false;
        if (this.ws === ws) this.ws = null;
        if (!this._closedByUser) this._scheduleReconnect();
      };
    } catch (_) {
      this.wsFailed = true;
    }
  }

  close() {
    this._closedByUser = true;
    this.wsReady = false;
    if (this._reconnectTimer) { clearTimeout(this._reconnectTimer); this._reconnectTimer = null; }
    if (this.ws) { try { this.ws.close(); } catch (_) {} this.ws = null; }
  }

  async pose(selfPose) {
    if (!this.matchId || !this.key) return null;
    return this._req(`/api/duel/${this.matchId}/pose`, {
      method: 'PUT',
      body: JSON.stringify({
        seat: this.seat, key: this.key, since: this.cursor,
        pose: {
          x: selfPose.x, z: selfPose.z, y: selfPose.y ?? 1.7,
          yaw: selfPose.yaw, firing: !!selfPose.firing
        }
      })
    });
  }

  async event(type, damage = 0) {
    if (!this.matchId || !this.key) return null;
    const rid = uid();
    if (this.wsReady && this.ws?.readyState === 1) {
      try {
        this.ws.send(JSON.stringify({ kind: 'event', type, damage, request_id: rid }));
        return { ok: true, ws: true };
      } catch (_) {}
    }
    return this._req(`/api/duel/${this.matchId}/event`, {
      method: 'POST',
      body: JSON.stringify({
        seat: this.seat, key: this.key, type, damage, request_id: rid
      })
    });
  }

  get transport() {
    const rtt = this.rttMs ? ` · ${this.rttMs}ms` : '';
    return (this.wsReady ? 'WebSocket 30Hz' : 'HTTP 10Hz') + rtt;
  }

  tick(dt, selfPose) {
    this.acc += dt;
    if (this.wsReady && this.ws?.readyState === 1) {
      if (this.acc >= WS_INTERVAL) {
        this.acc = 0;
        try {
          this.lastSendAt = performance.now();
          this.ws.send(JSON.stringify({
            kind: 'pose', since: this.cursor,
            pose: { x: selfPose.x, z: selfPose.z, y: selfPose.y ?? 1.7, yaw: selfPose.yaw, firing: !!selfPose.firing }
          }));
        } catch (_) { this.wsReady = false; }
      }
      return this.view;
    }

    if (this.acc >= HTTP_INTERVAL && !this.inflight && this.matchId && this.key) {
      this.acc = 0;
      this.inflight = true;
      this.pose(selfPose).then(v => {
        if (v) {
          this.view = v;
          this.cursor = v.cursor || this.cursor;
          this.online = true; this.lastError = null;
        }
      }).catch(e => {
        this.online = false; this.lastError = e.message;
      }).finally(() => { this.inflight = false; });
    }
    return this.view;
  }
}
