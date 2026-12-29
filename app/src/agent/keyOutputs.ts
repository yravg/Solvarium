import { requireAgentWasm, wasmAgentKeyOutputs } from '../engine/agentWasmBridge.ts';

export interface KeyOutputMessage {
  role?: string;
  proposal?: { rows?: Array<Record<string, unknown>>; status?: string; matches?: any[] };
  matches?: any[];
  refs?: Array<{ kind?: string; to?: string[]; label?: string }>;
  sources?: Array<{ cite?: string; factId?: string; n?: number }>;
  skillRun?: { title?: string; open?: any; file?: string; markdown?: string };
  text?: string;
}

export function keyOutputs(m: KeyOutputMessage | null | undefined | any): any[] {
  if (!m || m.role !== 'agent') return [];
  const w = requireAgentWasm(
    'keyOutputs',
    wasmAgentKeyOutputs<{ outputs?: any[] }>({ message: m, cells: [] }),
    () => ({ outputs: [] }),
  );
  return Array.isArray(w.outputs) ? w.outputs : [];
}
