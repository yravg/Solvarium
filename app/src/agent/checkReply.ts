import { requireAgentWasm, wasmAgentCheckReply } from '../engine/agentWasmBridge.ts';

export function checkReply(
  text: string,
  project: Record<string, any> | null | undefined,
  cpm: Record<string, any> | null | undefined,
  start?: string,
): string | null {
  const w = requireAgentWasm(
    'checkReply',
    wasmAgentCheckReply<Array<string | null>>({
      texts: [String(text || '')],
      project: project ?? null,
      cpm: cpm ?? null,
      start: start ?? null,
    }),
    () => [null],
  );
  return Array.isArray(w) ? (w[0] ?? null) : null;
}
