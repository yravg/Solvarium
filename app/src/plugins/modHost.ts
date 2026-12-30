// SolvaMods host (home-hub PRD 5.4, MOD-002, MOD-003, MOD-006, MOD-007): runs one point of a mod in the skill sandbox worker (plugins/jsCommand.js,
// PLG-021) and turns its answer into something Solvarium renders. Loaded on demand by the mod views (views/mods/*), never at first paint.
//
//   runMod(app, record, command, { point, args, budgetMs, spawn, audit }) -> Promise<{ kind: 'text'|'view'|'proposal'|'empty'|'error', ... }>
//     the worker runs as the caller 'mod' (agent/tiers.js: T1), so the scope guard refuses any commit or export: a mod proposes at most.
//     A crash, a refused call or a run past its budget (MOD_BUDGET_MS, the sandbox cuts it) is kept as that mod's error and returned as
//     { kind: 'error' }; it never throws, so Home keeps working (MOD-006). { proposal } goes through changes.propose (the proposal card).
//   proposeMod(app, record, changeSet, { audit })  -> the guard's answer   a mod button (view tree) or a { proposal } result: a proposal, never a commit
//   modErrors() / clearModError(key) / onMods(fn)  the last error of each mod (Mods screen, panels); onMods also hears modEvent
//   modEvent(point)                                a hook event (cpm.solved, project.saved, ...) for the bands and status items (state/wsWindows.js wsHook)
import { runJsCommand } from './jsCommand.ts';
import { createHost } from './host.ts';
import { guardHost } from './guard.ts';
import { normalizeResult } from './viewTree.ts';
import { MOD_BUDGET_MS, MOD_CALLER } from './modsCore.ts';
import { bestEffort } from '../util/safe.ts';

export interface ModErrorEntry {
  point: string;
  message: string;
  at: number;
}

export type ModListenerEvent = { type: 'error'; key: string } | { type: 'event'; point: string };

export interface RunModOptions {
  point?: string;
  args?: Record<string, any>;
  budgetMs?: number;
  graceMs?: number;
  spawn?: any;
  audit?: any;
}

const errors = new Map<string, ModErrorEntry>(), subs = new Set<(ev: ModListenerEvent) => void>();
const notify = (ev: ModListenerEvent) => { for (const f of [...subs]) { try { f(ev); } catch (e) { bestEffort('mods: a listener failed; the others still run')(e); } } };
export const modErrors = (): Map<string, ModErrorEntry> => new Map(errors);
export const onMods = (fn: (ev: ModListenerEvent) => void): (() => void) => { subs.add(fn); return () => { subs.delete(fn); }; };
const setError = (key: string, point: string, message: unknown) => { errors.set(key, { point, message: String(message || 'failed'), at: Date.now() }); notify({ type: 'error', key }); };
export const clearModError = (key: string): void => { if (errors.delete(key)) notify({ type: 'error', key }); };
export const modEvent = (point: string): void => notify({ type: 'event', point });

export async function proposeMod(app: any, record: any, cs: any, { audit }: { audit?: any } = {}) {
  const host = createHost(app, record, {}), g = guardHost(host, record, { app, by: MOD_CALLER, audit });
  return g.call({ v: 1, id: 'mod-' + Date.now().toString(36), method: 'changes.propose', args: [cs] });
}

export async function runMod(app: any, record: any, command: string, o: RunModOptions = {}) {
  const key = record && record.manifest ? record.manifest.key : '?', point = o.point || 'run';
  const fail = (message: unknown, status?: string) => { setError(key, point, message); return { kind: 'error' as const, error: String(message), status: status || 'error' }; };
  try {
    const budgetMs = o.budgetMs || MOD_BUDGET_MS;
    const out = await runJsCommand(app, record, command, { by: MOD_CALLER, budgetMs, graceMs: o.graceMs ?? 250, args: { point, ...(o.args || {}) }, spawn: o.spawn, audit: o.audit }).promise;
    if (!out.ok) return fail(out.status === 'budget' ? 'its run passed the ' + (budgetMs / 1000) + ' s budget and was stopped' : out.error || out.status, out.status);
    const r = normalizeResult(out.result);
    if (r.kind === 'error') return fail(r.error);
    if (r.kind === 'proposal') {
      const a = await proposeMod(app, record, r.proposal, { audit: o.audit });
      if (!a.ok) return fail((a.error && a.error.code ? a.error.code + ': ' : '') + ((a.error && a.error.message) || 'the proposal was refused'));
    }
    clearModError(key);
    return r;
  } catch (e: any) { return fail((e && e.message) || e); }
}
