import { requireAgentWasm, wasmPluginWasmRule } from '../engine/agentWasmBridge.ts';

export type WasmInstrumentResult =
  | { ok: true; bytes: Uint8Array; error: '' }
  | { ok: false; bytes: null; error: string };

export const DEFAULT_FUEL = 50_000_000;

export function wasmHash(bytes: Uint8Array): string {
  return requireAgentWasm(
    'wasmHash',
    wasmPluginWasmRule<string>({ fn: 'wasm_hash', bytes: Array.from(bytes) }),
    () => '00000000',
  );
}

export function instrument(input: Uint8Array | ArrayBuffer | ArrayLike<number> | null | undefined): WasmInstrumentResult {
  const b = input instanceof Uint8Array ? input : new Uint8Array(input || []);
  const w = requireAgentWasm(
    'instrument',
    wasmPluginWasmRule<{ ok: boolean; bytes: number[] | null; error: string }>({ fn: 'instrument', bytes: Array.from(b) }),
    () => ({ ok: false, bytes: null, error: 'wasm unavailable' }),
  );
  if (!w.ok || !Array.isArray(w.bytes)) return { ok: false, bytes: null, error: w.error || 'not a valid WebAssembly module' };
  if (!WebAssembly.validate(b as BufferSource)) return { ok: false, bytes: null, error: 'not a valid WebAssembly module' };
  return { ok: true, bytes: new Uint8Array(w.bytes), error: '' };
}

/** Runs the guest ABI on a priority.rule input. Synchronous; call it inside the engine-rule worker. */
export function runWasmRule(bytes: Uint8Array, input: { activities?: Array<Record<string, any>> }, { fuel = DEFAULT_FUEL }: { fuel?: number } = {}): { keys: Record<string, number> } {
  const ins = instrument(bytes);
  if (!ins.ok) throw new Error(ins.error);
  const x: Record<string, any> = new WebAssembly.Instance(new WebAssembly.Module(ins.bytes as BufferSource), {}).exports;
  for (const k of ['rule_reset', 'rule_set', 'rule_run', 'rule_key']) if (typeof x[k] !== 'function') throw new Error('the module does not export ' + k);
  x.__fuel.value = BigInt(Math.max(1, Math.floor(fuel)));
  const acts = input.activities || [], keys: Record<string, number> = {};
  try {
    x.rule_reset(acts.length);
    acts.forEach((a, i) => { let u = 0; for (const k in a.req) u += a.req[k]; if (x.rule_set(i, a.dur, a.ES ?? 0, a.LS ?? 0, u) !== 0) throw new Error('rule_set refused activity ' + i); });
    if (x.rule_run() !== 0) throw new Error('rule_run failed');
    acts.forEach((a, i) => { keys[a.id] = x.rule_key(i) + 0; }); // + 0: -0 reads as 0, as the JSON of a JS rule gives
  } catch (e) {
    if (x.__fuel.value === 0n) throw new Error('the rule ran out of fuel (' + Math.floor(fuel) + ')');
    throw e;
  }
  return { keys };
}
