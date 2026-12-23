/* ------------------------------------------------------------------
   零第三方依赖 RFC 6455 WebSocket 轻量服务端（仅依赖 node:crypto）
   支持文本帧、Ping/Pong 心跳、分片掩码解码与安全关闭。
------------------------------------------------------------------ */

import crypto from 'node:crypto';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

/* 当前存活的 WebSocket 连接数（对决双席 + 观战都算一个会话）。
   只做只读计数器：/stats 用它给出真实的「在线」人数，不靠前端自报。 */
let liveSockets = 0;
export function liveSocketCount() { return liveSockets; }

export function acceptWebSocket(req, socket, head) {
  const key = req.headers['sec-websocket-key'];
  if (!key) { socket.destroy(); return null; }
  const accept = crypto.createHash('sha1').update(key + GUID).digest('base64');
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\n' +
    'Connection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
  );
  try { socket.setNoDelay(true); socket.setTimeout(0); socket.setKeepAlive(true, 15000); } catch (_) {}

  let buf = head && head.length ? Buffer.from(head) : Buffer.alloc(0);
  let closed = false;
  const listeners = { message: [], close: [] };

  liveSockets++;
  let counted = true;
  const releaseSlot = () => {
    if (!counted) return;
    counted = false;
    liveSockets = Math.max(0, liveSockets - 1);
  };

  const ws = {
    on(ev, fn) { if (listeners[ev]) listeners[ev].push(fn); return ws; },
    send(data) {
      if (closed || socket.destroyed) return;
      const payload = Buffer.from(typeof data === 'string' ? data : JSON.stringify(data));
      const frame = encodeFrame(0x81, payload);
      try { socket.write(frame); } catch (_) {}
    },
    ping() {
      if (closed || socket.destroyed) return;
      try { socket.write(encodeFrame(0x89, Buffer.alloc(0))); } catch (_) {}
    },
    close(code = 1000) {
      if (closed) return;
      closed = true;
      releaseSlot();
      const b = Buffer.alloc(2); b.writeUInt16BE(code, 0);
      try { socket.write(encodeFrame(0x88, b)); socket.end(); } catch (_) {}
      listeners.close.forEach(fn => { try { fn(); } catch (_) {} });
    },
    get open() { return !closed && !socket.destroyed; }
  };

  function encodeFrame(firstByte, payload) {
    const len = payload.length;
    let header;
    if (len < 126) {
      header = Buffer.from([firstByte, len]);
    } else if (len < 65536) {
      header = Buffer.alloc(4);
      header[0] = firstByte; header[1] = 126; header.writeUInt16BE(len, 2);
    } else {
      header = Buffer.alloc(10);
      header[0] = firstByte; header[1] = 127; header.writeBigUInt64BE(BigInt(len), 2);
    }
    return Buffer.concat([header, payload]);
  }

  function processBuffer() {
    while (buf.length >= 2) {
      const b0 = buf[0], b1 = buf[1];
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let off = 2;
      if (len === 126) {
        if (buf.length < 4) return;
        len = buf.readUInt16BE(2); off = 4;
      } else if (len === 127) {
        if (buf.length < 10) return;
        len = Number(buf.readBigUInt64BE(2)); off = 10;
      }
      if (len > 256 * 1024) { ws.close(1009); return; }
      const total = off + (masked ? 4 : 0) + len;
      if (buf.length < total) return;

      let payload;
      if (masked) {
        const mask = buf.subarray(off, off + 4);
        off += 4;
        payload = Buffer.allocUnsafe(len);
        for (let i = 0; i < len; i++) payload[i] = buf[off + i] ^ mask[i & 3];
      } else {
        payload = buf.subarray(off, off + len);
      }
      buf = buf.subarray(total);

      if (opcode === 0x8) { ws.close(1000); return; }
      if (opcode === 0x9) { try { socket.write(encodeFrame(0x8a, payload)); } catch (_) {} continue; }
      if (opcode === 0x1 || opcode === 0x2) {
        const text = payload.toString('utf8');
        listeners.message.forEach(fn => { try { fn(text); } catch (_) {} });
      }
    }
  }

  socket.on('data', chunk => {
    if (closed) return;
    buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
    if (buf.length > 512 * 1024) { ws.close(1009); return; }
    processBuffer();
  });
  const onEnd = () => {
    releaseSlot();
    if (closed) return;
    closed = true;
    listeners.close.forEach(fn => { try { fn(); } catch (_) {} });
  };
  socket.on('close', onEnd);
  socket.on('error', onEnd);
  if (buf.length) processBuffer();
  return ws;
}
