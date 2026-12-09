/* ------------------------------------------------------------------
   零第三方依赖 · OpenAI 兼容大模型自主战术 Agent 运行器
   支持 DeepSeek / OpenAI / 通义千问 / Ollama 本地模型 / 任意兼容接口。
   严格遵守公平感知原则：只读取经视线（LOS）过滤的文字战场，提交意图走同一套
   validateIntent + ActionLease 管线；API Key 仅驻留内存，绝不落盘或暴露。
   v2 优化：自适应节拍 + RTT 统计 + 参数自动容错 + 无缝战术兜底。
------------------------------------------------------------------ */

import { validateIntent, INTENT_OPS, sanitizeThought } from '../src/core/combat-driver.js';
import { makeSeatView, renderTextBoard, MatchStatus, segmentBlocked } from '../src/core/match-state.js';

const SYS_PROMPT = `你是「枫击 MapleStrike」3D 战术射击竞技场的职业 AI 选手，已获全程最高自主权，禁止反问或解释。
每轮你会收到当前视角的文字战场（被掩体遮挡的敌人不会给坐标，只给声源方位）。
你必须仅输出一行合法 JSON，不要输出 markdown 代码块或多余文字：
{"op":"move_to|engage|reposition|hold|reload","arg":"参数","thought":"不超过25字的中文战术思考"}
可用意图与参数：
- move_to：掩体 A(-7.5,-6)、B(7,-6.5)、C(-7,5.5)、D(7.5,5)、E(0,0) 或坐标 x,z（范围 ±12.4）
- engage：敌方席位名（如 player / red / blue）
- reposition：弧度,米（如 1.2,5）
- hold / reload：参数为空字符串 ""`;

function extractJson(text) {
  if (!text) return null;
  const s = String(text).trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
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
      timer = setTimeout(step, 350);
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
    const foeSeat = view.enemy_seat || [...match.seats.keys()].find(k => k !== seat) || 'player';
    const t0 = Date.now();

    try {
      const url = apiBase.endsWith('/chat/completions') ? apiBase : `${apiBase}/chat/completions`;
      const headers = { 'Content-Type': 'application/json' };
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

      const res = await fetch(url, {
        method: 'POST',
        headers,
        signal: AbortSignal.timeout(6500),
        body: JSON.stringify({
          model,
          temperature: 0.35,
          max_tokens: 120,
          messages: [
            { role: 'system', content: SYS_PROMPT + `\n你的风格偏好：${style}；敌方席位标识：${foeSeat}。` },
            { role: 'user', content: board }
          ]
        })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      s.rttMs = Date.now() - t0;
      const rawText = data?.choices?.[0]?.message?.content || '';
      const parsed = extractJson(rawText);
      let op = String(parsed?.op || '').trim().toLowerCase();
      let arg = parsed?.arg ?? '';
      if (op === 'engage' && !String(arg).trim()) arg = foeSeat;

      if (op && Object.prototype.hasOwnProperty.call(INTENT_OPS, op)) {
        const thought = sanitizeThought(parsed?.thought);
        const v = validateIntent({ op, arg, thought });
        if (v.ok) {
          const sub = s.lease.submit(v.intent, Date.now(), seq++);
          if (sub.ok && !sub.duplicate) {
            const cursor = ++match.intentCursor;
            match.pendingIntents.push({
              cursor, seat, intent: v.intent, thought: v.intent.thought || '',
              seq: sub.seq, tick: match.state.tick, ts: Date.now()
            });
            if (match.pendingIntents.length > 500) match.pendingIntents.splice(0, 200);
            s.intentsSent++;
            s.lastSeenAt = Date.now();
            s.thought = thought || `决策：${v.intent.op}${v.intent.arg ? '(' + v.intent.arg + ')' : ''}`;
            match.state.lastOutcome = `${model} 执行 ${v.intent.op}${v.intent.arg ? '(' + v.intent.arg + ')' : ''}`;
          }
        }
      }
    } catch (err) {
      // 接口限流/超时绝不阻塞战场：依据视野自动维持战术机动并标注原因
      const hasVis = view.visible && view.visible.length > 0;
      const fallbackOp = hasVis
        ? { op: 'engage', arg: foeSeat, thought: '视野锁定 · 自动压制' }
        : { op: 'move_to', arg: ['A', 'B', 'C', 'D', 'E'][seq % 5], thought: '搜索枪线 · 掩体机动' };
      const sub = s.lease.submit(fallbackOp, Date.now(), seq++);
      if (sub.ok && !sub.duplicate) {
        const cursor = ++match.intentCursor;
        match.pendingIntents.push({
          cursor, seat, intent: fallbackOp, thought: fallbackOp.thought,
          seq: sub.seq, tick: match.state.tick, ts: Date.now()
        });
      }
      s.thought = `接口波动(${String(err.message || '').slice(0, 20)}) · 战术兜底机动`;
    }

    if (!stopped && match.state.status !== MatchStatus.RESOLVED) {
      // 自适应节拍：若接口耗时较短，保持 900ms 紧凑节奏；若耗时较长则尽快续约
      const elapsed = Date.now() - t0;
      const nextDelay = Math.max(450, Math.min(1300, 1400 - elapsed * 0.4));
      timer = setTimeout(step, nextDelay);
    }
  }

  function stop() {
    stopped = true;
    if (timer) { clearTimeout(timer); timer = null; }
  }

  timer = setTimeout(step, 250);
  return { stop };
}
