import { requireAgentWasm, wasmAgentNamedActs } from '../engine/agentWasmBridge.ts';

export interface NamedActivityLike {
  id?: string | number | null;
  name?: string | null;
  [key: string]: unknown;
}

export interface NamedActsProjectLike<A extends NamedActivityLike = NamedActivityLike> {
  activities?: ReadonlyArray<A> | null;
}

export const esc = (s: unknown): string => {
  const str = String(s);
  const w = requireAgentWasm('esc', wasmAgentNamedActs<{ esc?: string }>({ esc: str }), () => ({ esc: str }));
  return typeof w.esc === 'string' ? w.esc : str;
};

export function namedActs<A extends NamedActivityLike>(text: unknown, project?: NamedActsProjectLike<A> | null): A[] {
  const acts = (project && project.activities) || [];
  if (!acts.length) return [];
  const slim = { activities: acts.map((a) => ({ id: a.id == null ? '' : String(a.id), name: a.name == null ? '' : String(a.name) })) };
  const w = requireAgentWasm(
    'namedActs',
    wasmAgentNamedActs<{ ids?: string[] }>({ text: String(text || ''), project: slim }),
    () => ({ ids: [] }),
  );
  const want = new Set(w.ids || []);
  return acts.filter((a) => want.has(String(a.id || ''))).slice(0, 12);
}
