// PLG-042: extension hooks and routines (PRD 6.6, 6.7). A Spider-script or JS command of an extension placed on a hook point (cpm.solved, project.saved,
// project.opened, plan.levelled, progress.updated) runs when that event happens; one placed on routine.cadence runs when the organisation's
// server raises a cadence trigger (server/triggers.mjs, taken by the Skills window F86). A run is unattended, so it is a routine
// (workspace/logic/routines.js) with the approval tier T1: the script runs in proposal mode on a copy (workspace/logic/scriptBindings.js
// runProposal) and its changes wait for Accept; a hook whose scopes go above T1 (schedule:write, files:export) does not run and leaves a
// confirmation card instead. A JS command on a hook point runs in the PLG-021 worker bridge (plugins/jsCommand.js) as the caller 'ext-hook'
// (agent/tiers.js: up to T1), so the scope guard refuses anything above a proposal; its changes.propose is the agent's proposal card (Accept is
// one undo step). Both kinds share the runner below: once per event, no re-entry, the same tier check.
// A hook never blocks the save or the calculation (PRD 10.9: warn only): a failure is a toast.
//
//   hooksOf(records, point)           -> [hook]   hook = { id, key, version, name, kind, cmd, file, point, cadence, tier }
//   hookRoutine(hook)                 -> the routine a hook runs as (one step, the tool of its tier, maxTier T1)
//   createHookRunner({ run, warn })   -> { fire(point, hooks, { event }), busy() }   run(hook) -> result; each hook runs once per event object,
//                                        an event raised while hooks run is dropped (re-entrancy guard), a failure only calls warn
//   fireHooks(api, point, ev) / cadenceHooks(api, events)   the app side: the hooks of the started extensions (app._xHooks, set by boot.js)
//   pendingHooks() / dropHook(id) / onHooks(fn)              proposals and cards waiting in the F172 Hooks tab
//   acceptHook(api, proposal)                                 Accept (one undo step); the cpm.solved of that commit runs no hook (no accept loop)
import { bestEffort } from '../util/safe.ts';
import { SPIDER_SCRIPT_SCOPES, scopeTier } from './manifest.ts';
import { runRoutine, routinesForEvents, tierRank } from '../workspace/logic/routines.ts';
import { createGuard } from '../workspace/logic/bindingsCore.ts';
import { addStrings } from '../i18n/index.ts';
import strings from '../i18n/ws/plgpol.json' with { type: 'json' };
addStrings(strings);

export interface ExtensionHook {
  id: string;
  key: string;
  version: string;
  name: string;
  kind: 'spider-script' | 'js';
  cmd: string;
  file: string;
  point: string;
  cadence: string | null;
  tier: string;
}

export interface HookRunnerResult {
  id?: string;
  status: 'busy' | 'once' | 'card' | 'failed' | 'ran';
  point?: string;
  card?: any;
  error?: string;
  result?: any;
}

export const UNATTENDED_TIER = 'T1';
const TIER_TOOL: Record<string, string> = { T0: 'propose', T1: 'propose', T2: 'commit', T3: 'export_report' }; // agent/tiers.js tools of the same tier

/** the highest tier a hook of this manifest can reach: a Spider script the scopes a script can use, a JS command every scope it asks for (sol SDK) */
export const hookTier = (m: any, kind = 'spider-script'): string => (m.scopes || []).filter((s: string) => (kind === 'js' ? scopeTier(s) : SPIDER_SCRIPT_SCOPES.includes(s))).map(scopeTier).reduce((a: string, t: string) => (tierRank(t as any) > tierRank(a as any) ? t : a), 'T0');

export function hooksOf(records: any[] | null | undefined, point: string): ExtensionHook[] {
  const out: ExtensionHook[] = [];
  for (const r of records || []) {
    const m = r.manifest || {};
    for (const c of m.commands || []) {
      if (c.kind !== 'spider-script' && c.kind !== 'js') continue;
      for (const p of c.placements || []) {
        if (p.at !== point) continue;
        out.push({ id: m.key + ':' + c.id, key: m.key, version: m.version, name: c.name || p.label || c.id, kind: c.kind, cmd: c.id, file: c.file, point, cadence: p.cadence || null, tier: hookTier(m, c.kind) });
      }
    }
  }
  return out;
}

export const hookRoutine = (h: Partial<ExtensionHook> & Record<string, any>) => ({ id: 'x:' + h.id, name: h.name, trigger: 'cadence', cadence: h.cadence || 'daily', enabled: true, maxTier: UNATTENDED_TIER, steps: [{ tool: TIER_TOOL[h.tier || 'T0'] || 'export_report', args: {} }] });

export function createHookRunner({ run, warn = () => {} }: { run: (h: ExtensionHook) => Promise<any>; warn?: (h: ExtensionHook, error: string) => void }) {
  const guard = createGuard(), done = new WeakMap<object, Set<string>>();
  return {
    busy: (): boolean => guard.busy,
    async fire(point: string, hooks: ExtensionHook[], { event = {} }: { event?: object } = {}): Promise<HookRunnerResult[]> {
      if (guard.busy) return [{ status: 'busy', point }];
      guard.busy = true;
      const seen = done.get(event) || new Set<string>(), out: HookRunnerResult[] = [];
      done.set(event, seen);
      try {
        for (const h of hooks) {
          if (seen.has(h.id)) { out.push({ id: h.id, status: 'once' }); continue; }
          seen.add(h.id);
          try {
            const res = await runRoutine(hookRoutine(h), async () => run(h));
            const s: any = res.steps[0];
            if (res.status === 'awaiting-approval') out.push({ id: h.id, status: 'card', card: { ...s.card, hook: h } });
            else if (res.status === 'failed') { warn(h, s.error); out.push({ id: h.id, status: 'failed', error: s.error }); }
            else out.push({ id: h.id, status: 'ran', result: s.result });
          } catch (e: any) { const m = String((e && e.message) || e); warn(h, m); out.push({ id: h.id, status: 'failed', error: m }); }
        }
      } finally { guard.busy = false; }
      return out;
    },
  };
}

// ---------- the app side ----------
const pending: Array<Record<string, any>> = [], subs = new Set<() => void>();
const notify = () => subs.forEach((f) => { try { f(); } catch (e) { bestEffort('a listener never breaks the others')(e); } });
export const pendingHooks = (): Array<Record<string, any>> => pending.slice();
export const onHooks = (f: () => void): (() => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const dropHook = (id: string): void => { const i = pending.findIndex((p) => p.id === id); if (i >= 0) { pending.splice(i, 1); notify(); } };
const put = (item: Record<string, any>) => { dropHook(item.id); pending.push(item); notify(); };

const textOf = (b: Uint8Array | string | null | undefined): string | null => (b == null ? null : typeof b === 'string' ? b : new TextDecoder().decode(b));
/** run a hook's script as a proposal on a copy of the open project -> { exit, changed, ... }; exit 2 throws (the runner warns).
 *  by: the guard caller of a JS hook, 'ext-hook' (up to T1) unattended, 'planner' once the planner confirmed its card (F172) */
export async function runHook(api: any, h: Partial<ExtensionHook> & Record<string, any>, ev: Record<string, any> = {}, by = 'ext-hook') {
  const rec = api.app._xHooks && api.app._xHooks.get(h.key);
  if (h.kind === 'js') {
    if (!rec) throw new Error('the extension ' + h.key + ' is not started');
    const { runJsCommand } = await import('./jsCommand.ts');
    const out = await runJsCommand(api.app, rec, h.cmd || '', { by, args: { trigger: h.point || 'cadence', ...ev } }).promise;
    if (!out.ok) throw new Error(out.error || out.status);
    return { exit: 0, changed: out.calls.some((c) => c.method === 'changes.propose' && c.ok), js: true };
  }
  const text = rec && textOf(rec.files && rec.files[h.file || '']);
  if (text == null) throw new Error('the script ' + h.file + ' is not installed');
  const [{ runProposal }, { demoFs }] = await Promise.all([import('../workspace/logic/scriptBindings.ts'), import('../workspace/logic/cmdDemo.ts')]);
  const base = api.project();
  const env = { E: api.engine(), project: base, startDate: api.app.state.startDate, fs: demoFs(), role: api.role(), user: 'x:' + h.key + '@' + h.version };
  const r = runProposal({ trigger: h.point || 'cadence' }, { id: h.id, name: h.name, text }, env, { trigger: h.point || 'cadence', ...ev });
  if (r.exit === 2) throw new Error(r.message || 'the script failed');
  if (r.changed) put({ id: h.id, kind: 'proposal', name: h.name, hook: h, script: h.file, rows: r.rows, after: r.after, audit: r.audit, base, at: Date.now() });
  return { exit: r.exit, changed: r.changed };
}

// one runner (guard and once-per-event memory) per app; it reads the api of the latest call
const runners = new WeakMap<object, { api: any; runner: ReturnType<typeof createHookRunner> }>();
const runnerOf = (api: any) => {
  let x = runners.get(api.app);
  if (!x) {
    const holder: any = { api };
    holder.runner = createHookRunner({ run: (h) => runHook(holder.api, h), warn: (h, m) => holder.api.toast(holder.api.t('ws.plgpol.hook_failed', { name: h.name, error: m })) });
    x = holder;
    runners.set(api.app, holder);
  }
  x!.api = api;
  return x!.runner;
};
const ROLE_RANK: Record<string, number> = { viewer: 0, planner: 1, admin: 2 };
const report = (api: any, out: HookRunnerResult[]) => {
  for (const o of out) if (o.status === 'card') put({ id: 'card:' + o.id, kind: 'card', name: o.card.hook.name, hook: o.card.hook, card: o.card, at: Date.now() });
  const changed = (o: HookRunnerResult) => o.status === 'ran' && o.result && o.result.changed;
  const n = out.filter((o) => o.status === 'card' || (changed(o) && !o.result.js)).length, nj = out.filter((o) => changed(o) && o.result.js).length;
  if (n) api.toast(api.t('ws.plgpol.hook_waiting', { n }));
  if (nj) api.toast(api.t('ws.plgpol.hook_proposed', { n: nj }));
  return out;
};

// the schedule an accepted hook proposal committed: its cpm.solved is skipped,
// so a hook that is not idempotent (+10 %) does not leave a fresh proposal after every Accept
const fromHook = new WeakSet<object>();
export async function acceptHook(api: any, p: any): Promise<boolean> {
  const { applyProposal } = await import('../workspace/logic/bindingsRuntime.ts');
  if (!applyProposal(api, p)) return false;
  dropHook(p.id);
  const now = api.project();
  if (now && typeof now === 'object') fromHook.add(now); // shortcut: a large project commits in a worker (wsCommitBig) and is not marked yet, mark it from the commit result when hooks reach those
  return true;
}

/** an event of the app: the hooks of the started extensions run (a viewer runs none). ev.id names the event (a saved version); the open project object otherwise */
export async function fireHooks(api: any, point: string, ev: Record<string, any> = {}): Promise<HookRunnerResult[]> {
  if ((ROLE_RANK[api.role()] ?? 0) < 1 || !api.app._xHooks) return [];
  const hooks = hooksOf([...api.app._xHooks.values()], point);
  if (!hooks.length) return [];
  const P = api.project();
  if (point === 'cpm.solved' && P && fromHook.has(P)) return [];
  const event = ev.id != null ? (eventIds.get(point + ':' + ev.id) || eventIds.set(point + ':' + ev.id, {}).get(point + ':' + ev.id)!) : api.project();
  return report(api, await runnerOf(api).fire(point, hooks, { event }));
}
const eventIds = new Map<string, object>(); // shortcut: grows by one small object per saved version of the session, fine for a tab's lifetime

/** the trigger events taken from the server (F86 runWaiting): the routine.cadence hooks that are due run once. lastRuns persist in the F172 prefs. */
export async function cadenceHooks(api: any, events: any[], nowMs = Date.now()): Promise<HookRunnerResult[]> {
  if ((ROLE_RANK[api.role()] ?? 0) < 1 || !api.app._xHooks) return [];
  const hooks = hooksOf([...api.app._xHooks.values()], 'routine.cadence'), prefs = api.prefs('F172'), last = prefs.get('hookRuns', {});
  const { run } = routinesForEvents(hooks.map(hookRoutine), events, Object.fromEntries(hooks.map((h) => ['x:' + h.id, last[h.id] ?? null])), nowMs);
  const due = hooks.filter((h) => run.some((r: any) => r.id === 'x:' + h.id));
  if (!due.length) return [];
  prefs.set('hookRuns', { ...last, ...Object.fromEntries(due.map((h) => [h.id, nowMs])) });
  return report(api, await runnerOf(api).fire('routine.cadence', due, { event: {} }));
}
