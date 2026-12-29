// The message handler behind the skill sandbox worker (AST-008, SKL-002, AGT-001). Kept apart from the worker file so node tests can drive it from
// a worker_threads wrapper (scripts/lib-skill-worker.mjs), the way analysis/risk/mcWorkerCore.js is.
//   in:  { type:'run', code, project, config, budgetMs } | { type:'cancel' }
//        | { type:'run', code, sol: init, budgetMs }  PLG-021: an extension JS command; the code sees ONE object, sol (plugins/sdk/sol.js), and no ctx
//        | { type:'sol-reply', msg }                  the host's answer to a sol call
//   out (sol mode): { type:'sol', msg } (a sol call for the host's guard) | { type:'done', result } | { type:'error', error }
//   out: { type:'best', result } (anytime, many) | { type:'proposal', changeSet } | { type:'commit-request', changeSet } | { type:'log', text }
//        | { type:'done', result } | { type:'error', error }
// Isolation: a dedicated worker has no DOM; the network and storage globals are removed before the skill code runs, and the code is scanned for
// ways round that (dynamic import, eval, Function, constructor tricks). The skill sees ONE object, ctx, with a typed schedule API (read, cpm, airl,
// propose, commit) and the engine library. It can never write the live schedule: propose and commit only send a change set to the host, which
// shows it as a proposal for Accept.
// ponytail: the scan, global removal and sealed constructors are a policy layer, not a proof; the worker script's own CSP (deploy/serve.mjs:
// connect-src 'none', script-src 'self' 'unsafe-eval') is the hard backstop on the deployed build.
import { bestEffort } from '../../util/safe.ts';
import * as E from '../../engine/engine.js';
import { ENGINES } from './skillEngines.ts';
import { validateChangeSet } from '../../agent/scheduleApi.ts';
import { preloadAgentWasm } from '../../engine/agentWasmBridge.ts';
import { makeSol } from '../../plugins/sdk/sol.js';

export { validateChangeSet };

export const BLOCKED_GLOBALS = ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'importScripts', 'indexedDB', 'caches', 'BroadcastChannel', 'Worker', 'SharedWorker', 'localStorage', 'sessionStorage', 'document', 'window', 'process', 'require', 'navigator', 'WebTransport', 'WebSocketStream', 'fetchLater'];
// `import` anywhere: skill code is a function body, so the word can only be a dynamic import (a comment can split `import/**/(`)
const BAD_CODE = [[/\bimport\b/, 'dynamic import'], [/\bimportScripts\b/, 'importScripts'], [/\beval\b/, 'eval'], [/\bFunction\b/, 'Function'], [/\.\s*constructor\b|\[\s*['"`]constructor/, 'constructor access'], [/\b__proto__\b/, '__proto__'], [/\bglobalThis\b|\bself\b/, 'global object access'], [/\bpostMessage\b/, 'postMessage']];

/** Static policy check on skill code before it is compiled. */
export function scanSkillCode(code?: any) {
  if (typeof code !== 'string' || !code.trim()) return { ok: false, error: 'the skill has no code' };
  for (const [re, what] of BAD_CODE) if ((re as any).test(code)) return { ok: false, error: 'the sandbox does not allow ' + what };
  return { ok: true };
}

/** Removes network, storage and DOM globals from the worker global, and string code in timers. Idempotent. */
export function lockdown(g?: any) {
  for (const k of BLOCKED_GLOBALS) { try { Object.defineProperty(g, k, { value: undefined, configurable: true, writable: true }); } catch (e: any) { bestEffort('not configurable: scanSkillCode and the host CSP still apply')(e); } }
  for (const k of ['setTimeout', 'setInterval']) {
    const f = g[k];
    if (typeof f === 'function' && !f.__sol) { const w = (fn?: any, ...a: any[]) => { if (typeof fn !== 'function') throw new TypeError(k + ' takes a function'); return f.call(g, fn, ...a); }; w.__sol = 1; g[k] = w; }
  }
}
/** Call after the skill is compiled: no function reaches the Function constructor through `.constructor` (computed keys pass any scan). */
export function sealConstructors() {
  for (const fn of [function () {}, async function () {}, function* () {}, async function* () {}]) {
    try { Object.defineProperty(Object.getPrototypeOf(fn), 'constructor', { value: undefined, configurable: false, writable: false }); } catch (e: any) { bestEffort('already sealed')(e); }
  }
}

// The typed schedule API (AGT-001), also shown on the skill page. Names, arguments and results; the handler enforces the argument shapes.
export const SCHEDULE_API = {
  read: { args: '()', returns: '{ activities: [{ id, name, dur, wbs, cal, preds: [{ id, type, lag }], req }], resources: [{ id, name, cap }], dataDate, horizon }' },
  cpm: { args: '()', returns: '{ ok, makespanWd, critical: [id], S, F, TF }' },
  airl: { args: '(order: [id])', returns: '{ ok, makespanWd, S, F, overloads }' },
  propose: { args: '(changeSet: { label: string, edits: [object] })', returns: '{ proposed: true }  (host shows it for Accept; nothing is applied)' },
  commit: { args: '(changeSet)', returns: '{ pending: true }  (a request to the host; the planner still has to confirm in the app)' },
};

const plain = (x?: any) => JSON.parse(JSON.stringify(x === undefined ? null : x));

export function makeContext(project?: any, config?: any, budgetMs?: any, post?: any, state: any = {}) {
  const deadline = Date.now() + budgetMs, byId = new Map(project.activities.map((a?: any) => [a.id, a]));
  const schedule = {
    read: () => plain({ activities: project.activities.map((a?: any) => ({ id: a.id, name: a.name, dur: a.dur, wbs: a.wbs || '', cal: a.cal || project.defaultCal, preds: a.preds, req: a.req || {} })), resources: project.resources.map((r?: any) => ({ id: r.id, name: r.name || r.id, cap: r.cap })), dataDate: project.dataDate | 0, horizon: project.horizon }),
    cpm: () => { const c = E.solveCPM(project); return c.ok ? { ok: true, makespanWd: c.makespanWd, critical: [...c.critical], S: plain(c.S), F: plain(c.F), TF: plain(c.TF) } : { ok: false, error: c.error }; },
    airl: (order?: any) => {
      if (!Array.isArray(order) || order.length !== project.activities.length || order.some((id?: any) => !byId.has(id))) throw new TypeError('airl(order): order must list every activity id once');
      const r = E.airl(project, order); return r.ok ? { ok: true, makespanWd: (r as any).makespanWd, S: plain((r as any).S), F: plain((r as any).F), overloads: (r as any).overloads.length } : { ok: false };
    },
    propose: (cs?: any) => { const e = validateChangeSet(cs); if (e) throw new TypeError('propose: ' + e); post({ type: 'proposal', changeSet: plain(cs) }); return { proposed: true }; },
    commit: (cs?: any) => { const e = validateChangeSet(cs); if (e) throw new TypeError('commit: ' + e); post({ type: 'commit-request', changeSet: plain(cs) }); return { pending: true }; },
  };
  const ctx = {
    schedule, config: plain(config || {}), budgetMs, deadline,
    timeLeft: () => Math.max(0, deadline - Date.now()),
    cancelled: () => !!state.cancelled,
    report: (result?: any) => post({ type: 'best', result: plain(result) }),
    log: (text?: any) => post({ type: 'log', text: String(text) }),
    yield: () => new Promise((r?: any) => setTimeout(r, 0)),
    engines: {},
  };
  for (const [id, eng] of Object.entries(ENGINES)) (ctx.engines as Record<string, any>)[id] = (cfg: any = {}) => eng.run(project, { ...ctx.config, ...cfg }, { deadline, report: ctx.report, cancelled: ctx.cancelled });
  return Object.freeze(ctx);
}

export function makeSkillHandler(post?: any, opts: any = {}) {
  const state = { cancelled: false };
  return async function handle(msg?: any) {
    if (!msg) return;
    if (msg.type === 'cancel') { state.cancelled = true; return; }
    if (msg.type === 'sol-reply') { if ((state as any).sol) (state as any).sol._receive(msg.msg); return; }
    if (msg.type !== 'run') return;
    const scan = scanSkillCode(msg.code);
    if (!scan.ok) { post({ type: 'error', error: scan.error }); return; }
    await preloadAgentWasm().catch(() => false);
    if (opts.lockdown !== false) lockdown(globalThis);
    if (msg.sol) { // PLG-021: an extension's JS command. Every sol call is a message to the host's guard; nothing here reaches the app directly.
      try {
        const sol = (state as any).sol = makeSol((m?: any) => post({ type: 'sol', msg: m }), { timeoutMs: Math.max(1, +msg.budgetMs || 30000) });
        sol._receive({ v: 1, init: msg.sol });
        const fn = new Function('sol', '"use strict";return (async()=>{\n' + msg.code + '\n})()');
        if (opts.lockdown !== false) sealConstructors();
        post({ type: 'done', result: plain(await fn(sol)) });
      } catch (e: any) { post({ type: 'error', error: (e && e.code ? e.code + ': ' : '') + String((e && e.message) || e) }); }
      return;
    }
    try {
      const ctx = makeContext(msg.project, msg.config, Math.max(1, +msg.budgetMs || 1000), post, state);
      const fn = new Function('ctx', '"use strict";return (async()=>{\n' + msg.code + '\n})()');
      if (opts.lockdown !== false) sealConstructors();
      post({ type: 'done', result: plain(await fn(ctx)) });
    } catch (e: any) { post({ type: 'error', error: String((e && e.message) || e) }); }
  };
}
