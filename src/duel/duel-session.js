/* ------------------------------------------------------------------
   1v1 对决 · 客户端双模会话（WebSocket 30Hz 实时优先 + HTTP 10Hz 自动降级）
   · 优先建立 /ws/duel/{id} 全双工 WebSocket（30Hz 同步、零轮询开销）
   · 若反代/网络阻断 WS，静默降级至原 10Hz HTTP PUT/POST，零控制台报错
   · 保持与原 DuelSession API 100% 兼容（含 BO3/BO5 回合信息透传）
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
    this._connectWS();
    return room;
  }

  attach(matchId, seat, key) {
    this.matchId = matchId; this.seat = seat; this.key = key;
    this.cursor = 0;
    this._connectWS();
  }

  _connectWS() {
    if (typeof WebSocket === 'undefined' || !this.matchId || !this.key || this.wsFailed) return;
    this.close();
    try {
      const origin = this.base || (typeof location !== 'undefined' ? location.origin : '');
      if (!origin) return;
      const wsBase = origin.replace(/^http/, 'ws');
      const url = `${wsBase}/ws/duel/${this.matchId}?seat=${encodeURIComponent(this.seat)}&k=${encodeURIComponent(this.key)}`;
      const ws = new WebSocket(url);
      this.ws = ws;
      ws.onopen = () => { this.wsReady = true; this.online = true; };
      ws.onmessage = e => {
        try {
          const msg = JSON.parse(e.data);
          if (msg && msg.ok && msg.match_id) {
            this.view = msg;
            this.cursor = msg.cursor || this.cursor;
            this.online = true; this.lastError = null;
          }
        } catch (_) {}
      };
      ws.onerror = () => { this.wsReady = false; };
      ws.onclose = () => { this.wsReady = false; if (this.ws === ws) this.ws = null; };
    } catch (_) {
      this.wsFailed = true;
    }
  }

  close() {
    this.wsReady = false;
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

  get transport() { return this.wsReady ? 'WebSocket 30Hz' : 'HTTP 10Hz'; }

  tick(dt, selfPose) {
    this.acc += dt;
    if (this.wsReady && this.ws?.readyState === 1) {
      if (this.acc >= WS_INTERVAL) {
        this.acc = 0;
        try {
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
