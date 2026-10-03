// The JavaScript ES-module binding of the headless session (F30: SP-15-13).
//   import { run, command } from './scriptApi.js';
//   const report = run(scriptText, { E, files: { 'in/a.txt': '...' }, role: 'planner', macros: { CODE: 'CF' } });   // -> { exit, log, reports, files, audit, planned, stats }
//   const one = command('PROJCALCSCHED', [], { E, project });                                                         // -> one log entry, no script
// `E` is the engine module (import * as E from '.../engine/engine.js'); `files` is { path: text } (the files the script reads and writes).
import { createSession, memFs } from './cmdSession.js';

const envOf = (o = {}) => ({ E: o.E, fs: o.fs || memFs(o.files || {}), now: o.now, user: o.user || 'api', role: o.role || 'admin', dryRun: !!o.dryRun, skipUnsupported: !!o.skipUnsupported,
  startDate: o.startDate, profile: o.profile || 'auto', macros: o.macros || {}, project: o.project, code: o.code, ver: o.ver });
export function run(scriptText, options = {}) { return createSession(envOf(options)).run(String(scriptText), { file: options.file || 'script' }); }
export function command(name, args = [], options = {}) { return createSession(envOf(options)).command(name, args.map(String)); }
