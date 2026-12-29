// PLG-030: the message handler of the engine-rule worker (PRD 6.3 / 6.10). Kept apart from the worker file so node tests drive it through a
// worker_threads wrapper (scripts/lib-rule-worker.mjs), the way the skill sandbox does.
//   in:  { type: 'run', code, point, input, seed }
//   out: { type: 'log', text } (many) | { type: 'done', output } | { type: 'error', error }
// A rule is pure: the same input and seed give the same output on every machine. So before the rule code runs, the scan refuses the ways to
// reach time, randomness, the locale, the network or storage, and the deterministic shim replaces them in the worker global as a backstop:
// Math.random, Date, performance, timers, crypto and the network globals throw or are gone. The only randomness is ctx.rng(), seeded by the host.
// The rule file is the body of `function (input, ctx)`; it returns (or resolves to) the output object of its point (plugins/rulePoints.js).

import { wasmPluginScanRuleCode } from '../engine/agentWasmBridge.ts';

export interface RuleScanResult {
  ok: boolean;
  error?: string;
}

export interface RuleWorkerMessage {
  type: string;
  code?: string;
  wasm?: Uint8Array;
  fuel?: number;
  point?: string;
  input?: any;
  seed?: number;
}

const NET = ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'importScripts', 'indexedDB', 'caches', 'BroadcastChannel', 'Worker', 'SharedWorker', 'localStorage', 'sessionStorage', 'navigator', 'document', 'window', 'process', 'require'];
const TIME = ['performance', 'setTimeout', 'setInterval', 'setImmediate', 'clearTimeout', 'clearInterval', 'queueMicrotask', 'requestAnimationFrame', 'crypto', 'Intl', 'SharedArrayBuffer', 'Atomics'];
export const BLOCKED: string[] = [...NET, ...TIME];
const BAD: Array<[RegExp, string]> = [
  [/\bMath\s*(\.|\[)\s*['"`]?random\b/, 'Math.random (use ctx.rng())'], [/\bDate\b/, 'Date'], [/\b(performance|setTimeout|setInterval|setImmediate|queueMicrotask|requestAnimationFrame)\b/, 'timers and clocks'],
  [/\bcrypto\b/, 'crypto'], [/\bIntl\b|\btoLocale\w*|\blocaleCompare\b/, 'locale-dependent text'], [/\b(SharedArrayBuffer|Atomics)\b/, 'shared memory'],
  [/\b(fetch|XMLHttpRequest|WebSocket|EventSource|importScripts|indexedDB|caches|BroadcastChannel|Worker|SharedWorker|localStorage|sessionStorage|navigator)\b/, 'network or storage'],
  [/\bimport\b/, 'dynamic import'], [/\beval\b/, 'eval'], [/\bFunction\b/, 'Function'], [/\.\s*constructor\b|\[\s*['"`]constructor/, 'constructor access'],
  [/\b__proto__\b|\bprototype\b/, 'prototype access'], [/\b(globalThis|self|window|document|process|require)\b/, 'global object access'], [/\bpostMessage\b/, 'postMessage'],
];

/** Static check of a rule's code before it is compiled: { ok } or { ok: false, error }. */
export function scanRuleCode(code: unknown): RuleScanResult {
  if (typeof code === 'string') {
    const w = wasmPluginScanRuleCode<RuleScanResult>(code);
    if (w && typeof w.ok === 'boolean') return w;
  }
  if (typeof code !== 'string' || !code.trim()) return { ok: false, error: 'the rule has no code' };
  for (const [re, what] of BAD) if (re.test(code)) return { ok: false, error: 'an engine rule may not use ' + what };
  return { ok: true };
}

const refuse = (what: string) => () => { throw new Error('an engine rule may not use ' + what); };
/** The deterministic shim on a worker global: clocks, randomness, timers and the network removed. Idempotent. */
export function shim(g: any): void {
  try { g.Math.random = refuse('Math.random (use ctx.rng())'); } catch (e) { bestEffort('frozen: the scan still applies')(e); }
  const NoDate: any = function () { throw new Error('an engine rule may not use Date'); };
  NoDate.now = refuse('Date'); NoDate.parse = refuse('Date'); NoDate.UTC = refuse('Date');
  for (const [k, v] of [['Date', NoDate], ...BLOCKED.map((k) => [k, undefined])] as Array<[string, any]>) {
    try { Object.defineProperty(g, k, { value: v, configurable: true, writable: true }); } catch (e) { bestEffort('not configurable: the scan still applies')(e); }
  }
  // locale-dependent text reached through a computed key ((1).['toLoc' + 'aleString']): removing Intl leaves these prototype methods
  for (const P of [Number.prototype, String.prototype, Array.prototype, BigInt.prototype, Object.getPrototypeOf(Uint8Array.prototype)]) {
    for (const k of ['toLocaleString', 'toLocaleUpperCase', 'toLocaleLowerCase', 'localeCompare']) {
      if (Object.prototype.hasOwnProperty.call(P, k)) try { Object.defineProperty(P, k, { value: refuse('locale-dependent text'), configurable: true, writable: true }); } catch (e) { bestEffort('frozen')(e); }
    }
  }
  // the function constructors are the way round the scan (Reflect.get(fn proto, 'constr' + 'uctor')('return this')): close them after the rule compiled
  for (const f of [function () {}, async function () {}, function* () {}, async function* () {}]) {
    try { Object.defineProperty(Object.getPrototypeOf(f), 'constructor', { value: refuse('Function'), configurable: true, writable: true }); } catch (e) { bestEffort('frozen')(e); }
  }
}

/** The host's seeded generator (mulberry32, the engine's): the one source of randomness a rule gets. */
export function seededRng(seed: number): () => number {
  let a = (seed >>> 0) || 1;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const plain = (x: unknown) => JSON.parse(JSON.stringify(x === undefined ? null : x));

import { bestEffort } from '../util/safe.ts';
import { runWasmRule } from './wasmRule.ts';

export function makeRuleHandler(post: (msg: Record<string, any>) => void, opts: { shim?: boolean } = {}) {
  let ran = false;
  return async function handle(msg: RuleWorkerMessage) {
    if (!msg || msg.type !== 'run') return;
    if (ran) { post({ type: 'error', error: 'one run per worker' }); return; } // the host starts a fresh worker for every run
    ran = true;
    if (msg.wasm) { // PLG-062: a WebAssembly priority.rule, fuel-metered and import-free (wasmRule.js)
      try { post({ type: 'done', output: runWasmRule(msg.wasm, plain(msg.input), { fuel: msg.fuel }) }); } catch (e: any) { post({ type: 'error', error: String((e && e.message) || e) }); }
      return;
    }
    const scan = scanRuleCode(msg.code);
    if (!scan.ok) { post({ type: 'error', error: scan.error }); return; }
    let fn: any;
    try { fn = new Function('input', 'ctx', '"use strict";\n' + msg.code); } catch (e: any) { post({ type: 'error', error: 'the rule does not compile: ' + String((e && e.message) || e) }); return; }
    if (opts.shim !== false) shim(globalThis);
    let logs = 0;
    const seed = (msg.seed || 0) >>> 0;
    const ctx = Object.freeze({ point: String(msg.point || ''), seed, rng: seededRng(seed), log: (t: unknown) => { if (logs++ < 200) post({ type: 'log', text: String(t).slice(0, 500) }); } });
    try { post({ type: 'done', output: plain(await fn(plain(msg.input), ctx)) }); }
    catch (e: any) { post({ type: 'error', error: String((e && e.message) || e) }); }
  };
}
