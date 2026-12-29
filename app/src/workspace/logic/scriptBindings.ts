// Script bindings (board S-03): a binding runs ONE library script when ONE trigger fires. Pure logic: the model and its checks (roles, the loop rule), the matching of
// an event to bindings, the dispatcher with its re-entrancy guard, and a run in proposal mode. The window is the Bindings tab of F71; the hook points that call
// `fire` are listed in logic/bindingsRuntime.js. Nothing here edits a project: a run returns a proposal, the caller decides.
//
// ASSUMED: no Spider trigger list or event-binding format is documented; the triggers, the modes and the roles below are the board's proposal.
import { parseScript } from './cmdScript.ts';
import { entryOf } from './cmdRegistry.js';
import { createSession } from './cmdSession.js';
import { diffRows } from './scriptLib.ts';
import { rank, canEdit, canBindTo, whereKind, TRIGGERS, MODES, MENU_GROUPS, comboOk } from './bindingsCore.ts';

export * from './bindingsCore.ts';

export interface ScriptFacts {
  ok: boolean;
  names: string[];
  writes: boolean;
}

export interface BindingValidationIssue {
  code: string;
  path?: string[];
}

export interface BindingProposalResult {
  exit: number;
  log: any[];
  message: string;
  rows: any[];
  after: any;
  audit: any[];
  changed: number;
}

/** what a script does, read from its statements and the registry (a script that cannot be parsed counts as a writing one) */
export function scriptFacts(text: unknown): ScriptFacts {
  let st: any[] | null;
  try { const p = parseScript(String(text || ''), {}); st = p.errors.length ? null : p.statements; } catch { st = null; }
  if (!st) return { ok: false, names: [], writes: true };
  const names = st.map((s: any) => s.name.toUpperCase()), ents = names.map((n: string) => entryOf(n));
  return {
    ok: true, names, writes: ents.some((e: any) => !e || e.effect !== 'read'),
  };
}
/** the triggers a run of this script can cause. ASSUMED: accepting a change recalculates the plan, so a script that writes causes the calc triggers; a read-only one (a calculation included, it runs on a copy) causes none; no registry command saves a baseline */
export function emitted(f: ScriptFacts): Set<string> {
  return new Set(f.writes ? ['calc_before', 'calc_after'] : []);
}

/** a cycle of enabled bindings through `cand` (itself, or via others): the names along it, or null. A binding fires another when the other's trigger is one the first run can cause. */
export function findLoop(cand: any, bindings: any[], scripts: any[]): string[] | null {
  const byId = new Map<string, any>(scripts.map(s => [s.id, s])), facts = new Map<string, Set<string>>();
  const em = (b: any): Set<string> => { if (!facts.has(b.script)) { const s = byId.get(b.script); facts.set(b.script, s ? emitted(scriptFacts(s.text)) : new Set()); } return facts.get(b.script)!; };
  const all = [...bindings.filter(b => b.enabled && b.id !== cand.id), cand];
  const next = (b: any): any[] => all.filter(o => em(b).has(o.trigger));
  const seen = new Set<string>(), walk = (b: any, path: string[]): string[] | null => {
    for (const o of next(b)) {
      if (o.id === cand.id) return [...path, o.name || o.script];
      if (seen.has(o.id)) continue;
      seen.add(o.id);
      const r = walk(o, [...path, o.name || o.script]); if (r) return r;
    }
    return null;
  };
  return walk(cand, [cand.name || cand.script]);
}

/** every problem that stops a binding from being saved: [{ code, ... }]; empty = fine */
export function validate(b: any, { scripts = [], bindings = [], role = 'admin' }: { scripts?: any[]; bindings?: any[]; role?: string } = {}): BindingValidationIssue[] {
  const out: BindingValidationIssue[] = [], s = scripts.find(x => x.id === b.script);
  if (!canEdit(role)) out.push({ code: 'role_edit' });
  else if (!canBindTo(b.trigger, role)) out.push({ code: 'role_admin' });
  if (!TRIGGERS.includes(b.trigger)) out.push({ code: 'trigger' });
  if (!b.script) out.push({ code: 'script' }); else if (!s) out.push({ code: 'script_missing' });
  if (!MODES.includes(b.mode)) out.push({ code: 'mode' });
  const wk = whereKind(b.trigger);
  if ((wk === 'window' && b.where && !/^window:F\d\d$/.test(b.where)) || (wk === 'project' && b.where && !/^project:./.test(b.where)) || (wk === 'menu' && !MENU_GROUPS.includes(b.where))) out.push({ code: 'where' });
  if (b.trigger === 'menu' && !String(b.arg).trim()) out.push({ code: 'menu_label' });
  if (b.trigger === 'key' && !comboOk(b.arg)) out.push({ code: 'key_combo' });
  if (b.mode === 'silent' && s) { if (scriptFacts(s.text).writes) out.push({ code: 'silent_write' }); else if (rank(role) < rank('admin')) out.push({ code: 'silent_role' }); }
  if (s && b.enabled) { const loop = findLoop(b, bindings, scripts); if (loop) out.push({ code: 'loop', path: loop }); }
  return out;
}

/** run a binding's script in proposal mode on a copy: -> { exit, log, message, rows, after, audit, changed }. env is the createSession env (E, project, startDate, role, user). */
export function runProposal(b: any, script: { text: string; [k: string]: any }, env: any, ev: { trigger?: string; window?: string } = {}): BindingProposalResult {
  const sess = createSession({ ...env, macros: { ...(env.macros || {}), EVENT: ev.trigger || b.trigger, WINDOW: ev.window || '' } });
  const r = sess.run(script.text, { file: 'script' }), after = sess.project(), d = diffRows(env.project, after);
  const bad: any = r.log.find((l: any) => l.status === 'error' || l.status === 'refused' || l.status === 'unsupported');
  return { exit: r.exit, log: r.log, message: bad ? bad.message : '', rows: d.rows, after, audit: r.audit, changed: d.rows.length };
}
