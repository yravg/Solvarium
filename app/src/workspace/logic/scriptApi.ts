// The JavaScript ES-module binding of the headless session (F30: SP-15-13).
//   import { run, command } from './scriptApi.ts';
//   const report = run(scriptText, { E, files: { 'in/a.txt': '...' }, role: 'planner', macros: { CODE: 'CF' } });   // -> { exit, log, reports, files, audit, planned, stats }
//   const one = command('PROJCALCSCHED', [], { E, project });                                                         // -> one log entry, no script
// `E` is the engine module (import * as E from '.../engine/engine.js'); `files` is { path: text } (the files the script reads and writes).
import { createSession, memFs } from './cmdSession.js';

export interface ScriptRunOptions {
  E?: unknown;
  fs?: unknown;
  files?: Record<string, string>;
  now?: unknown;
  user?: string;
  role?: string;
  dryRun?: boolean;
  skipUnsupported?: boolean;
  startDate?: unknown;
  profile?: string;
  macros?: Record<string, string>;
  project?: unknown;
  code?: string;
  ver?: string;
  file?: string;
}

export interface ScriptRunReport {
  exit: number;
  log: Array<Record<string, unknown>>;
  reports: Record<string, unknown>;
  files: Record<string, string>;
  audit: unknown[];
  planned: unknown;
  stats: Record<string, unknown>;
  [key: string]: unknown;
}

const envOf = (o: ScriptRunOptions = {}) => ({ E: o.E, fs: o.fs || memFs(o.files || {}), now: o.now, user: o.user || 'api', role: o.role || 'admin', dryRun: !!o.dryRun, skipUnsupported: !!o.skipUnsupported,
  startDate: o.startDate, profile: o.profile || 'auto', macros: o.macros || {}, project: o.project, code: o.code, ver: o.ver });
export function run(scriptText: unknown, options: ScriptRunOptions = {}): ScriptRunReport { return createSession(envOf(options)).run(String(scriptText), { file: options.file || 'script' }) as unknown as ScriptRunReport; }
export function command(name: string, args: unknown[] = [], options: ScriptRunOptions = {}): Record<string, unknown> { return createSession(envOf(options)).command(name, args.map(String)) as unknown as Record<string, unknown>; }
