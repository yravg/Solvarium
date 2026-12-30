// PLG-011: the run of an extension command (plugins/commands.js): a dry run of its Spider script on a copy of the schedule (the F71 runner,
// workspace/logic/cmdSession.js), the proposal (what changes, before -> after, the project duration), and Accept = one api.commit = one undo step.
//
//   dryRun({ E, project, startDate, role, record, command, args }) -> { ok, exit, log, after, changes, finish, error? }   nothing is written
//   diffProject(before, after)                 -> [{ id, name, what, from, to }]   the proposal rows
//   accept(api, proposal, label)               -> { ok, error? }   one api.commit; a viewer and an archived project are refused by api.commit
import { createSession, memFs } from '../workspace/logic/cmdSession.js';
import { requireAgentWasm, wasmPluginCmdDiff } from '../engine/agentWasmBridge.ts';

export interface ProjectDiffRow {
  id: string;
  name: string;
  what: string;
  from: string;
  to: string;
}

export interface DryRunInput {
  E: any;
  project: any;
  startDate?: string | null;
  role?: string;
  record: any;
  command: string;
  args?: Record<string, any>;
}

export interface DryRunResult {
  ok: boolean;
  exit?: number;
  log?: any;
  after?: any;
  changes?: ProjectDiffRow[];
  finish?: { before: number | null; after: number | null } | null;
  error?: string;
}

const dec = (b: Uint8Array | string): string => (typeof b === 'string' ? b : new TextDecoder().decode(b));
export function diffProject(before: any, after: any): ProjectDiffRow[] {
  return requireAgentWasm('diffProject', wasmPluginCmdDiff<ProjectDiffRow[]>({ before, after }), () => []);
}

export function dryRun({ E, project, startDate, role = 'planner', record, command, args = {} }: DryRunInput): DryRunResult {
  const m = record.manifest, c = (m.commands || []).find((x: any) => x.id === command);
  if (!c) return { ok: false, error: 'no command ' + command };
  if (c.kind !== 'spider-script') return { ok: false, error: 'js' }; // JS commands run in the skill worker (PLG-021)
  const b = record.files && record.files[c.file];
  if (!b) return { ok: false, error: 'the script ' + c.file + ' is not in the package' };
  if (!project) return { ok: false, error: 'no project is open' };
  // <<ACT>> = the activity the command was opened on (row menu), only when it is a real activity id: macros expand as text, so a free-form
  // name is never passed in (it could add statements to the script)
  const macros: Record<string, string> = {};
  if (args.activity && project.activities.some((x: any) => x.id === args.activity)) macros.ACT = String(args.activity);
  const sess = createSession({ E, project, startDate, fs: memFs(), user: 'x:' + m.key + '@' + m.version, role, dryRun: true, macros });
  const r = sess.run(dec(b), { file: c.file });
  const after = sess.project(), changes = after ? diffProject(project, after) : [];
  const fin = (p: any): number | null => { try { const s = E.solveCPM(p); return s && s.ok !== false ? s.makespanWd ?? s.makespan : null; } catch { return null; } };
  return { ok: r.exit < 2, exit: r.exit, log: r.log, after: changes.length ? after : null, changes, finish: changes.length ? { before: fin(project), after: fin(after) } : null };
}

export function accept(api: any, proposal: Record<string, any> | null | undefined, label: string): { ok: boolean; error?: string } {
  if (!proposal || !proposal.after) return { ok: false, error: 'nothing to accept' };
  return api.commit(proposal.after, label) || { ok: false, error: 'the change was refused' };
}
