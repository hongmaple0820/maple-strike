/* ------------------------------------------------------------------
   零第三方依赖 · OpenAI 兼容大模型自主战术 Agent 运行器
   支持 DeepSeek / OpenAI / 通义千问 / Ollama 本地模型 / 任意兼容接口。
   严格遵守公平感知原则：只读取经视线（LOS）过滤的文字战场，提交意图走同一套
   validateIntent + ActionLease 管线；API Key 仅驻留内存，绝不落盘或暴露。
------------------------------------------------------------------ */

import { validateIntent, INTENT_OPS } from '../src/core/combat-driver.js';
import { makeSeatView, renderTextBoard, MatchStatus, segmentBlocked } from '../src/core/match-state.js';

const SYS_PROMPT = `你是「枫击 MapleStrike」3D 战术射击竞技场的职业 AI 选手。
每轮你会收到当前视角的文字战场（被掩体遮挡的敌人不会给坐标，只给声源方位）。
你必须仅输出一行合法 JSON，不要输出 markdown 代码块或多余文字：
{"op":"move_to|engage|reposition|hold","arg":"参数","thought":"不超过30字的中文战术思考"}
可用意图与参数：
- move_to：参数为掩体点 A、B、C、D、E 或坐标 x,z（范围 -12 到 12）
- engage：参数为敌方席位名（如 red、blue、player）
- reposition：参数为 弧度,米（如 1.2,5）
- hold：参数为空字符串 ""`;

function extractJson(text) {
  if (!text) return null;
  const s = String(text).trim();
  const m = s.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

/**
 * 启动一个自主大模型 Agent 绑定到指定对局席位。
 * 返回 { stop() } 供对局结束或注销时立即停止。
 */
export function startHostedLLMAgent(match, seat, cfg = {}) {
  const apiBase = String(cfg.api_base || '').trim().replace(/\/$/, '');
  const apiKey = String(cfg.api_key || '').trim();
  const model = String(cfg.model || 'deepseek-chat').trim().slice(0, 80);
  const style = String(cfg.style || '均衡战术').trim().slice(0, 40);
  if (!apiBase || !/^https?:\/\//i.test(apiBase)) return { stop() {} };

  const s = match.seats.get(seat);
  if (!s) return { stop() {} };
  s.joined = true;
  s.agentName = model;
  s.thought = `已接入 ${model} · 等待开战指令`;

  let stopped = false;
  let seq = 1;
  let timer = null;

  async function step() {
    if (stopped) return;
    if (match.state.status === MatchStatus.RESOLVED) { stop(); return; }
    if (match.state.status !== MatchStatus.LIVE) {
      timer = setTimeout(step, 500);
      return;
    }

    const view = makeSeatView(match.state, seat, {});
    if (view.self) {
      view.visible = view.visible.filter(e => {
        const target = match.state.entities[e.id];
        return !target || !segmentBlocked({ x: view.self.pos[0], z: view.self.pos[1] }, target.pos, match.state.colliders || []);
      });
    }
    const board = renderTextBoard(view, match.state);
    const foeSeat = [...match.seats.keys()].find(k => k !== seat) || 'player';

    try {
      const url = apiBase.endsWith('/chat/completions') ? apiBase : `${apiBase}/chat/completions`;
      const headers = { 'Content-Type': 'application/json' };
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

      const res = await fetch(url, {
        method: 'POST',
        headers,
        signal: AbortSignal.timeout(4800),
        body: JSON.stringify({
          model,
          temperature: 0.4,
          max_tokens: 120,
          messages: [
            { role: 'system', content: SYS_PROMPT + `\n你的风格偏好：${style}；敌方席位标识：${foeSeat}。` },
            { role: 'user', content: board }
          ]
        })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const rawText = data?.choices?.[0]?.message?.content || '';
      const parsed = extractJson(rawText);
      if (parsed && parsed.op && Object.prototype.hasOwnProperty.call(INTENT_OPS, parsed.op)) {
        const v = validateIntent({ op: parsed.op, arg: parsed.arg ?? '' });
        if (v.ok) {
          const sub = s.lease.submit(v.intent, Date.now(), seq++);
          if (sub.ok && !sub.duplicate) {
            const cursor = ++match.intentCursor;
            match.pendingIntents.push({ cursor, seat, intent: v.intent, seq: sub.seq, tick: match.state.tick, ts: Date.now() });
            if (match.pendingIntents.length > 500) match.pendingIntents.splice(0, 200);
            s.intentsSent++;
            const thought = String(parsed.thought || '').replace(/[<>&"'`\r\n]/g, '').trim().slice(0, 64);
            s.thought = thought || `决策：${v.intent.op}${v.intent.arg ? '(' + v.intent.arg + ')' : ''}`;
            match.state.lastOutcome = `${model} 执行 ${v.intent.op}${v.intent.arg ? '(' + v.intent.arg + ')' : ''}`;
          }
        }
      }
    } catch (err) {
      // 接口限流/超时绝不阻塞战场：自动维持战术机动并标注原因
      const fallbackOp = Math.random() < .55 ? { op: 'engage', arg: foeSeat } : { op: 'move_to', arg: ['A', 'B', 'C', 'D', 'E'][seq % 5] };
      const sub = s.lease.submit(fallbackOp, Date.now(), seq++);
      if (sub.ok && !sub.duplicate) {
        const cursor = ++match.intentCursor;
        match.pendingIntents.push({ cursor, seat, intent: fallbackOp, seq: sub.seq, tick: match.state.tick, ts: Date.now() });
      }
      s.thought = `接口波动(${String(err.message || '').slice(0, 20)}) · 战术兜底机动`;
    }

    if (!stopped && match.state.status !== MatchStatus.RESOLVED) {
      timer = setTimeout(step, 1750);
    }
  }

  function stop() {
    stopped = true;
    if (timer) { clearTimeout(timer); timer = null; }
  }

  timer = setTimeout(step, 350);
  return { stop };
}
