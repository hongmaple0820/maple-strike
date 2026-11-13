/* ------------------------------------------------------------------
   1v1 对决 · 客户端会话
   · 10Hz 上报自身位姿，同一往返拿回对方位姿、权威血量与事件
   · 命中/开火作为带 request_id 的事件上报，服务端去重结算
   · 网络绝不等在 60Hz 渲染路径上：tick() 同步返回上一次视图，
     请求在后台刷新，失败只标记离线，不阻塞主循环。
------------------------------------------------------------------ */

const POSE_INTERVAL = .10;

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

  /** 房主建房。public_origin / 分享码由浏览器上报，保证客端入口是真正的公网地址。 */
  async createRoom({ guest_kind = 'human', host_name = '我', guest_name = '对手' } = {}) {
    let public_origin, share_query = '';
    if (typeof location !== 'undefined') {
      public_origin = location.origin;
      const code = new URLSearchParams(location.search).get('sharecode');
      if (code) share_query = 'sharecode=' + encodeURIComponent(code);
    }
    const room = await this._req('/api/duel', {
      method: 'POST',
      body: JSON.stringify({ guest_kind, host_name, guest_name, public_origin, share_query })
    });
    this.room = room;
    this.matchId = room.match_id;
    this.seat = 'red';
    this.key = room.host_key;
    this.cursor = 0;
    return room;
  }

  /** 客端：从 URL 参数加入既有对局。 */
  attach(matchId, seat, key) {
    this.matchId = matchId; this.seat = seat; this.key = key;
    this.cursor = 0;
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
    return this._req(`/api/duel/${this.matchId}/event`, {
      method: 'POST',
      body: JSON.stringify({
        seat: this.seat, key: this.key, type, damage,
        request_id: uid()
      })
    });
  }

  /** 主循环按 dt 调用；返回当前已知视图（可能略滞后一帧），请求后台进行。 */
  tick(dt, selfPose) {
    this.acc += dt;
    if (this.acc >= POSE_INTERVAL && !this.inflight && this.matchId && this.key) {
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
