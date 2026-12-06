export function lastAnswerKey(msgs) {
  const list = Array.isArray(msgs) ? msgs : [];
  for (let i = list.length - 1; i >= 0; i--) {
    const m = list[i];
    if (m && m.role === 'agent' && m.record && m.record.key) return m.record.key;
  }
  return null;
}

const CARRY = /\b(?:those|that one|the first one|the worst|of them|of those|top (?:three|five|\d+)|drove|contributors|carried over)\b/i;
const FRESH = /\b(?:analy[sz]e|review|draft|export|save|create|build|import|cpi|spi|eac|baseline|look-ahead|lookahead|what changed|critical path|float|notice|deadline|dcma)\b/i;

export function carryRoute(prevKey, msg) {
  const m = String(msg || '').trim();
  if (!prevKey || !m || m.length > 160) return null;
  if (FRESH.test(m)) return null;
  if (!CARRY.test(m)) return null;
  return prevKey;
}

export function answerKey(msgs, msg, routeAnswer, known) {
  const own = typeof routeAnswer === 'function' ? routeAnswer(msg) : null;
  if (own) return own;
  const carried = carryRoute(lastAnswerKey(msgs), msg);
  if (!carried || (typeof known === 'function' && !known(carried))) return null;
  return carried;
}
