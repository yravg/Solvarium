// PLG-030: the engine-rule host (PRD 6.3, 6.10). Runs one rule of an installed extension in its own Web Worker with the deterministic shim
// (plugins/engineRuleCore.js), a time budget and the output check of its point (plugins/rulePoints.js). A rule that throws, runs past its
// budget, cannot start or returns a bad output never reaches the engine: runRuleOr gives the built-in result instead and says why.
//
//   runRule({ code | wasm, point, input, seed, budgetMs, fuel }, { spawn })  -> Promise<{ ok, status: 'done'|'timeout'|'error'|'invalid', output, error, ms, logs }>
//   runRuleOr(rule, input, fallback, opts)                     -> Promise<{ output, fallback: false|true, status, error, ms, logs }>
//   ruleHash(code) / textHash(text)                            -> 8 hex digits (FNV-1a), the "#hash" of the calc stamp
//   ruleRef(rule)                                              -> 'x:<key>/<id>@<version>#<hash>'
// shortcut: one fresh worker per run (no warm worker per extension yet); upgrade when a rule is called per candidate inside a search loop.
import { bestEffort } from '../util/safe.ts';
import { checkOutput } from './rulePoints.ts';

export interface RunRuleInput {
  code?: string;
  wasm?: Uint8Array;
  fuel?: number;
  point: string;
  input: any;
  seed?: number;
  budgetMs?: number;
}

export interface RunRuleResult {
  ok: boolean;
  status: 'done' | 'timeout' | 'error' | 'invalid';
  output: any;
  error: string;
  ms: number;
  logs: string[];
}

export interface RunRuleOrResult {
  output: any;
  fallback: boolean;
  status: 'done' | 'timeout' | 'error' | 'invalid';
  error: string;
  ms: number;
  logs: string[];
}

export const DEFAULT_RULE_BUDGET_MS = 2000, MAX_RULE_BUDGET_MS = 30000;

export function textHash(text: unknown): string {
  let h = 0x811c9dc5;
  const s = String(text);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}
export const ruleHash = (code: unknown): string => textHash(String(code).replace(/\r\n/g, '\n'));
export { ruleRef } from '../analysis/parity/stamp.ts'; // one definition: the calc stamp's (PLG-033)

function browserWorker(): Worker | null {
  try { return typeof Worker === 'undefined' ? null : new Worker(new URL('./engineRule.worker.ts', import.meta.url), { type: 'module' }); } catch { return null; }
}

export function runRule({ code, wasm, fuel, point, input, seed = 1, budgetMs = DEFAULT_RULE_BUDGET_MS }: RunRuleInput, o: { spawn?: () => any } = {}): Promise<RunRuleResult> {
  const budget = Math.max(10, Math.min(MAX_RULE_BUDGET_MS, Math.round(+budgetMs) || DEFAULT_RULE_BUDGET_MS)), t0 = Date.now(), logs: string[] = [];
  return new Promise((resolve) => {
    let w: any = null, timer: ReturnType<typeof setTimeout> | null = null, over = false;
    const finish = (status: RunRuleResult['status'], extra: Partial<RunRuleResult> = {}) => {
      if (over) return; over = true;
      if (timer != null) clearTimeout(timer);
      try { w && w.terminate(); } catch (e) { bestEffort('rule worker already gone')(e); }
      resolve({ ok: status === 'done', status, output: null, error: '', ...extra, ms: Date.now() - t0, logs });
    };
    try { w = (o.spawn || browserWorker)(); } catch { w = null; }
    if (!w) { finish('error', { error: 'no Web Worker is available here, so the rule cannot run' }); return; }
    w.onmessage = (e: MessageEvent) => {
      const m = e.data || {};
      if (m.type === 'log') { if (logs.length < 200) logs.push(m.text); return; }
      if (m.type === 'error') { finish('error', { error: String(m.error) }); return; }
      if (m.type !== 'done') return;
      const bad = checkOutput(point, m.output, input);
      if (bad) finish('invalid', { error: 'output refused: ' + bad }); else finish('done', { output: m.output });
    };
    w.onerror = (e: any) => finish('error', { error: String((e && e.message) || 'worker error') });
    timer = setTimeout(() => finish('timeout', { error: 'the rule ran past its ' + budget + ' ms budget' }), budget);
    w.postMessage({ type: 'run', code, ...(wasm ? { wasm, fuel } : {}), point, input, seed: seed >>> 0 });
  });
}

/** The rule's output, or fallback(input) with the reason when the rule fails. rule = { code, point, ... } as engineRules.js lists it. */
export async function runRuleOr(rule: { code?: string; wasm?: Uint8Array; point: string }, input: any, fallback?: ((input: any) => any) | null, o: { fuel?: number; seed?: number; budgetMs?: number; spawn?: () => any } = {}): Promise<RunRuleOrResult> {
  const r = await runRule({ code: rule.code, wasm: rule.wasm, fuel: o.fuel, point: rule.point, input, seed: o.seed ?? 1, budgetMs: o.budgetMs }, o);
  if (r.ok) return { output: r.output, fallback: false, status: r.status, error: '', ms: r.ms, logs: r.logs };
  return { output: fallback ? fallback(input) : null, fallback: true, status: r.status, error: r.error, ms: r.ms, logs: r.logs };
}
