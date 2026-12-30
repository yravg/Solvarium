// Action > Script (board S-05): the pure logic behind the submenu and the two small dialogs of F100. Nothing runs here: a run is F71's (cmdSession.js); this file reads the
// script library F71 keeps (user scripts in the user's settings, project scripts in ext.F71, favourite and last runs in the user's settings) and says what a script needs.
//   scriptModel(text)              what a script is made of: commands, the ones the registry cannot run, the role it needs, parse problems
//   libraryRows(inputs, role)      the library as the project dialog lists it: name, needs, last run, favourite, can this role run it
//   libraryOf(api)                 the inputs read from F71's stores through the workspace api
//   scriptState(api)               the menu's view of the library: size and the favourite
//   stopOf(log)                    the entry that stopped a run (line, unknown command or message) for the red notice
//   readCheck(file)                a file chosen for Execute from file: size limit, then text
// ASSUMED (no Spider documentation or probe): the 256 KB file limit; the file extensions .spd .txt .pscript .scr; "Run now" applies the result only when the run did not stop
// on an error (exit 0 or 1); a script needs the highest minRole of its commands (the registry rule F71 applies), a command the registry does not know does not raise it.
import { parseScript } from './cmdScript.ts';
import { entryOf } from './cmdRegistry.js';
import { diagnose, visibleScripts, newScript, type ScriptDiagnostic } from './scriptLib.ts';
import { SCRIPT_1, SCRIPT_2 } from './cmdDemo.ts';
import { rank } from './bindingsCore.ts';

export interface ScriptEntry {
  id: string;
  name: string;
  scope: string;
  text: string;
  owner?: string;
  created?: number | string;
}

export interface ScriptStopEntry {
  name: string;
  line: number;
  note: string;
}

export interface ScriptModelResult {
  count: number;
  unsupported: ScriptStopEntry[];
  stops: ScriptStopEntry[];
  stubs: number;
  unknown: number;
  needs: string;
  writes: boolean;
  problems: ScriptDiagnostic[];
  parseErrors: number;
}

export interface ScriptRunLogEntry {
  status?: string;
  line?: number;
  message?: string;
}

export interface ScriptStopInfo {
  line: number;
  cmd: string;
  msg: string;
}

export interface ScriptRunRecord {
  at: number;
  exit: number;
}

export interface ScriptLibraryInputs {
  project?: ScriptEntry[];
  user?: ScriptEntry[];
  runs?: Record<string, ScriptRunRecord>;
  fav?: string;
}

export interface ScriptLibraryRow {
  id: string;
  name: string;
  scope: string;
  text: string;
  needs: string;
  writes: boolean;
  count: number;
  fav: boolean;
  lastAt: number | string | null;
  lastExit: number | null;
  canRun: boolean;
}

export interface ScriptMenuState {
  n: number;
  fav: { id: string; name: string; needs: string; canRun: boolean } | null;
  pick: boolean;
}

export interface ScriptWorkspaceApi {
  prefs: (id: string) => { get?: <T = unknown>(key: string, def?: T) => T; [k: string]: unknown };
  ext: (id: string) => { scripts?: ScriptEntry[]; [k: string]: unknown } | null | undefined;
  role: () => string;
  app?: { wsShellInfo?: () => { user?: string } };
}

export type ReadCheckResult =
  | { ok: true; text: string; name: string; kb: number }
  | { ok: false; error: 'large' | 'read'; name?: string };

export const FILE_LIMIT = 256 * 1024;
export const FILE_ACCEPT = '.spd,.txt,.pscript,.scr';
const SEED_AT = Date.UTC(2024, 0, 1);
/** the two scripts F71 offers a user who has none yet (moved here from F71 so the menu sees the same library) */
export const seedScripts = (owner: string): ScriptEntry[] => [newScript('House A script 1', SCRIPT_1, owner, 'user', SEED_AT), newScript('House A script 2 (Standard)', SCRIPT_2, owner, 'user', SEED_AT + 1)];

export function scriptModel(text: unknown): ScriptModelResult {
  const body = String(text || '');
  let st: Array<{ name: string; line: number }> = [], parseErr = 0;
  try { const p = parseScript(body, {}); st = p.statements; parseErr = p.errors.length; } catch { parseErr = 1; }
  const ents = st.map(s => ({ s, e: entryOf(s.name) as { status?: string; statusNote?: string; minRole: string; effect?: string } | null }));
  const stops: ScriptStopEntry[] = ents.filter(x => x.e && x.e.status === 'unsupported').map(x => ({ name: x.s.name.toUpperCase(), line: x.s.line, note: x.e!.statusNote || '' }));
  const known = ents.filter((x): x is { s: { name: string; line: number }; e: NonNullable<typeof x.e> } => Boolean(x.e));
  const stopsAt = [...stops, ...ents.filter(x => !x.e).map(x => ({ name: x.s.name.toUpperCase(), line: x.s.line, note: '' }))].sort((a, b) => a.line - b.line); // the run stops at either
  let needs = 'viewer';
  for (const x of known) if (rank(x.e.minRole) > rank(needs)) needs = x.e.minRole;
  let problems: ScriptDiagnostic[] = []; try { problems = diagnose(body, {}).filter(d => d.severity === 'error'); } catch { problems = []; }
  return {
    count: st.length, unsupported: stops, stops: stopsAt, stubs: ents.filter(x => x.e && x.e.status === 'stub').length, unknown: ents.length - known.length, needs,
    writes: known.some(x => x.e.effect !== 'read'), problems, parseErrors: parseErr,
  };
}

/** the first entry of a run log that stopped it -> { line, cmd, msg } (cmd set when the command is not in the registry) or null; a stop by the user (line 0) is not one */
export function stopOf(log: ScriptRunLogEntry[] | null | undefined): ScriptStopInfo | null {
  const e = (log || []).find(x => x.status === 'error' || x.status === 'refused' || x.status === 'unsupported');
  if (!e || !e.line) return null;
  const u = /^(\S+) is not a command/.exec(e.message || '');
  return { line: e.line, cmd: u ? u[1] : '', msg: String(e.message || '').replace(/\.$/, '') };
}

export const canRun = (role: string, needs: string): boolean => rank(role) >= rank(needs);

/** inputs = { project: scripts of the project, user: scripts of the user, runs: { id: { at, exit } }, fav: id } -> the dialog's rows */
export function libraryRows({ project, user, runs, fav }: ScriptLibraryInputs, role: string): ScriptLibraryRow[] {
  return visibleScripts(project, user).map(s => {
    const m = scriptModel(s.text), r = (runs || {})[s.id] || null;
    return { id: s.id, name: s.name, scope: s.scope, text: s.text, needs: m.needs, writes: m.writes, count: m.count, fav: s.id === fav, lastAt: r ? r.at : null, lastExit: r ? r.exit : null, canRun: canRun(role, m.needs) };
  });
}

/** F71's stores: user scripts (seeded like F71 does when the user has none), the project's own, the runs and the favourite */
export function libraryOf(api: ScriptWorkspaceApi): Required<ScriptLibraryInputs> {
  const pf = api.prefs('F71'), owner = (() => { try { return (api.app && api.app.wsShellInfo && api.app.wsShellInfo().user) || 'me'; } catch { return 'me'; } })();
  const get = pf.get ? pf.get.bind(pf) : (<T,>(_k: string, d: T) => d);
  const stored = get<ScriptEntry[] | null>('scripts', null), ext = api.ext('F71') || {};
  return { project: ext.scripts || [], user: stored || seedScripts(owner), runs: get<Record<string, ScriptRunRecord>>('runs', {}), fav: get('fav', '') };
}

export function scriptState(api: ScriptWorkspaceApi): ScriptMenuState {
  const rows = libraryRows(libraryOf(api), api.role()), f = rows.find(r => r.fav) || null;
  return { n: rows.length, fav: f ? { id: f.id, name: f.name, needs: f.needs, canRun: f.canRun } : null, pick: typeof FileReader !== 'undefined' && typeof document !== 'undefined' };
}

/** a file chosen for Execute from file -> { ok, text, name, kb } or { ok:false, error: 'large' | 'read' } */
export async function readCheck(file: { name: string; size: number; text: () => Promise<string> } | null | undefined): Promise<ReadCheckResult> {
  if (!file) return { ok: false, error: 'read' };
  if (file.size > FILE_LIMIT) return { ok: false, error: 'large', name: file.name };
  try { const text = String(await file.text()).replace(/^﻿/, ''); return text.includes('\u0000') ? { ok: false, error: 'read', name: file.name } : { ok: true, text, name: file.name, kb: Math.max(0.1, Math.round(file.size / 102.4) / 10) }; } catch { return { ok: false, error: 'read', name: file.name }; }
}
