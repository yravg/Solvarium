// PLG-021: run a JS command of an extension (manifest commands[].kind 'js'). The code runs in the skill sandbox worker
// (workspace/logic/skillWorkerCore.js: no DOM, network and storage globals removed, eval / Function / import refused by the scan) with the
// sol SDK in place of ctx. Every sol call comes back to this page as a message and passes the scope guard (plugins/guard.js) before the
// host (plugins/host.js), so a command can read and propose; it commits only with schedule:write, through api.commit (one undo step).
//
//   const run = runJsCommand(app, record, 'tag', { by, budgetMs, spawn, audit, args, onCall })   // onCall(msg, answer): every sol call (the test kit's transcript)
//   run.cancel();  const out = await run.promise   // { ok, status: 'done'|'budget'|'cancelled'|'error', result, error, elapsedMs, calls }
//   runJsCommandInApp(api, record, cmd)           // the palette action: runs, toasts a failure; a proposal shows as the agent's card
import { runSkill } from '../workspace/logic/skillSandbox.js';
import { createHost } from './host.ts';
import { guardHost } from './guard.ts';

export interface JsCommandCallLog {
  method: string | undefined;
  ok: boolean;
  code: string | null;
}

export interface JsCommandResult {
  ok: boolean;
  status: string;
  result: any;
  error: any;
  elapsedMs: number;
  calls: JsCommandCallLog[];
}

export interface RunJsCommandOptions {
  by?: string;
  budgetMs?: number;
  graceMs?: number;
  spawn?: any;
  audit?: any;
  now?: () => number;
  args?: Record<string, any>;
  host?: any;
  confirm?: any;
  prompt?: any;
  onCall?: (msg: any, answer: any) => void;
}

export const JS_BUDGET_MS = 30000; // PRD 6.3: 30 s default, cancel

const textOf = (b: Uint8Array | string | null | undefined): string | null => (b == null ? null : typeof b === 'string' ? b : new TextDecoder().decode(b));

export function runJsCommand(app: any, record: any, cmdId: string, o: RunJsCommandOptions = {}): { promise: Promise<JsCommandResult>; cancel: () => void } {
  const m = record.manifest, cmd = (m.commands || []).find((c: any) => c.id === cmdId && c.kind === 'js');
  const code = cmd ? textOf(record.files && record.files[cmd.file]) : null;
  if (!code) {
    const error = cmd ? 'the file ' + cmd.file + ' is not in the package' : 'no JS command ' + cmdId + ' in ' + m.key;
    return { promise: Promise.resolve({ ok: false, status: 'error', result: null, error, elapsedMs: 0, calls: [] }), cancel() {} };
  }
  const host = o.host || createHost(app, record, { args: o.args || {}, confirm: o.confirm, prompt: o.prompt });
  const guard = guardHost(host, record, { app, by: o.by || 'planner', audit: o.audit, now: o.now });
  const calls: JsCommandCallLog[] = [];
  const onSol = async (msg: any) => { const a = await guard.call(msg); calls.push({ method: msg && msg.method, ok: a.ok, code: a.ok ? null : a.error.code }); if (o.onCall) o.onCall(msg, a); return a; };
  const init = { key: m.key, version: m.version, scopes: [...(m.scopes || [])], context: host.methods['context.get']() };
  const run = runSkill({ code, sol: init, budgetMs: o.budgetMs || JS_BUDGET_MS } as any, { onSol }, { spawn: o.spawn, graceMs: o.graceMs });
  return { promise: run.promise.then((r: any) => ({ ok: r.ok, status: r.status, result: r.result, error: r.error, elapsedMs: r.elapsedMs, calls })), cancel: run.cancel };
}

/** The palette / menu action of a JS command (descriptor open, plugins/runtime.js): run it for the planner; show a failure as a toast. */
export async function runJsCommandInApp(api: any, record: any, cmd: { id: string }): Promise<JsCommandResult> {
  const out = await runJsCommand(api.app, record, cmd.id).promise;
  if (!out.ok) api.toast(api.t('ws.plg.cmd_failed', { name: record.manifest.name, error: out.error || out.status }));
  return out;
}
