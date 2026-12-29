import { requireAgentWasm, wasmCarryRoute, wasmLastAnswerKey } from '../engine/agentWasmBridge.ts';

export interface ChatMessageWithRecord {
  role?: string;
  record?: { key?: string | null } | null;
}

export function lastAnswerKey(msgs: ChatMessageWithRecord[] | null | undefined): string | null {
  const list = Array.isArray(msgs) ? msgs : [];
  return requireAgentWasm('lastAnswerKey', wasmLastAnswerKey(list), () => '') || null;
}

export function carryRoute(prevKey: string | null | undefined, msg: unknown): string | null {
  const m = String(msg || '').trim();
  if (!prevKey || !m || m.length > 160) return null;
  return requireAgentWasm('carryRoute', wasmCarryRoute(prevKey, m), () => '') || null;
}

export function answerKey(
  msgs: ChatMessageWithRecord[] | null | undefined,
  msg: string,
  routeAnswer?: ((msg: string) => string | null) | null,
  known?: ((key: string) => boolean) | null,
): string | null {
  const own = typeof routeAnswer === 'function' ? routeAnswer(msg) : null;
  if (own) return own;
  const carried = carryRoute(lastAnswerKey(msgs), msg);
  if (!carried || (typeof known === 'function' && !known(carried))) return null;
  return carried;
}
