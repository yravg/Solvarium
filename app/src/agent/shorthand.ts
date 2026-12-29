import {
  requireAgentWasm,
  requireAgentWasmNullable,
  wasmExpandShorthand,
  wasmPhraseScope,
} from '../engine/agentWasmBridge.ts';

export interface ShorthandActivityLike {
  name: string;
  [key: string]: unknown;
}

export interface ShorthandProjectLike<A extends ShorthandActivityLike = ShorthandActivityLike> {
  activities: ReadonlyArray<A>;
}

export function expandShorthand(message: unknown): string {
  const s = String(message == null ? '' : message);
  return requireAgentWasm('expandShorthand', wasmExpandShorthand(s), () => s);
}

export function phraseScope<A extends ShorthandActivityLike>(project: ShorthandProjectLike<A>, message: unknown): A[] | null {
  const acts = (project && project.activities) || [];
  const slim = { activities: acts.map((a, idx) => ({ _i: idx, id: a.id, name: a.name })) };
  const hits = requireAgentWasmNullable(
    'phraseScope',
    wasmPhraseScope<Array<{ _i?: number }> | null>(slim, String(message)),
    () => [],
  );
  if (hits === null) return null;
  return hits.map((h) => (typeof h._i === 'number' && acts[h._i] ? acts[h._i] : (h as unknown as A)));
}
