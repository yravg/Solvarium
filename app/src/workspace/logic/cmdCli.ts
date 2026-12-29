// The command line of the headless session (F30: SP-15-03, SP-15-04, SP-15-05, SP-20-36): the same parse and run behind scripts/schedmate-cli.mjs and the console of the F30 window,
// so what a nightly job prints is what the window shows.
//
//   product-cli run nightly.pscript --macros site.pmac --quiet
//   schedmate-cli run <script> [--macros <file>] [--quiet] [--dry-run] [--skip-unsupported] [--json <file>] [--root <dir>] [--user <name>] [--role viewer|planner|admin] [--profile auto|day|spider]
//
// Exit code: 0 clean, 1 finished with warnings, 2 a command aborted / was refused / the call itself was wrong (no script, unknown option).
//
//   tokenize(line)               -> ['run', 'nightly.pscript', '--macros', 'site.pmac', '--quiet']  (quotes keep spaces; the program name product-cli / schedmate-cli is dropped)
//   parseArgs(argv)              -> { script, macros, quiet, dryRun, skipUnsupported, json, root, user, role, profile, errors }
//   cliExecute(argv, { E, fs, now, extraEnv }) -> { exit, lines, json, result, args }
//   parityOf(E, text, fsFactory, env)          -> { identical, direct, cli } the headless-parity badge: the window run and the command-line run give the same JSON report
import { createSession, logLine, reportJson } from './cmdSession.js';
import { parseMacroFile } from './cmdScript.js';
import { coverage, coverageLines, registryJson } from './cmdCoverage.ts';
import { registry } from './cmdRegistry.js';

export interface ParsedCliArgs {
  cmd: 'run' | 'commands';
  coverage: boolean;
  script: string | null;
  macros: string | null;
  quiet: boolean;
  dryRun: boolean;
  skipUnsupported: boolean;
  json: string | null;
  root: string | null;
  user: string;
  role: string;
  profile: string;
  errors: string[];
}

export interface CliExecuteResult {
  exit: number;
  lines: string[];
  json: string | null;
  result: any;
  args: ParsedCliArgs;
}

export const PROGRAMS: readonly string[] = ['product-cli', 'schedmate-cli'];
const FLAGS: Record<string, 'quiet' | 'dryRun' | 'skipUnsupported' | 'coverage'> = { '--quiet': 'quiet', '-q': 'quiet', '--dry-run': 'dryRun', '--skip-unsupported': 'skipUnsupported', '--coverage': 'coverage' };
const VALUES: Record<string, 'macros' | 'json' | 'root' | 'user' | 'role' | 'profile'> = { '--macros': 'macros', '--json': 'json', '--root': 'root', '--user': 'user', '--role': 'role', '--profile': 'profile' };

export function tokenize(line: unknown): string[] {
  const out: string[] = []; let cur = '', q: string | null = null, any = false;
  for (const c of String(line || '')) {
    if (q) { if (c === q) q = null; else cur += c; } else if (c === '"' || c === "'") { q = c; any = true; } else if (/\s/.test(c)) { if (cur || any) out.push(cur); cur = ''; any = false; } else cur += c;
  }
  if (cur || any) out.push(cur);
  return PROGRAMS.includes((out[0] || '').toLowerCase()) ? out.slice(1) : out;
}

export function parseArgs(argv: string[]): ParsedCliArgs {
  const a: ParsedCliArgs = { cmd: 'run', coverage: false, script: null, macros: null, quiet: false, dryRun: false, skipUnsupported: false, json: null, root: null, user: 'cli', role: 'admin', profile: 'auto', errors: [] };
  const list = [...argv]; if (list[0] === 'run') list.shift(); else if (list[0] === 'commands') { a.cmd = 'commands'; list.shift(); } else if (list.length) a.errors.push('unknown command "' + list[0] + '": the commands are run and commands');
  for (let i = 0; i < list.length; i++) {
    const x = list[i];
    if (FLAGS[x]) a[FLAGS[x]] = true;
    else if (VALUES[x]) { if (i + 1 >= list.length || /^--/.test(list[i + 1])) a.errors.push(x + ' needs a value'); else a[VALUES[x]] = list[++i]; }
    else if (/^-/.test(x)) a.errors.push('unknown option ' + x);
    else if (!a.script) a.script = x; else a.errors.push('unexpected argument ' + x);
  }
  if (a.cmd === 'commands' && a.script) a.errors.push('unexpected argument ' + a.script);
  if (!a.script && !a.errors.length && a.cmd === 'run') a.errors.push('no script: product-cli run <script> [--macros file] [--quiet]');
  if (!['viewer', 'planner', 'admin'].includes(a.role)) a.errors.push('--role is viewer, planner or admin');
  if (!['auto', 'day', 'spider'].includes(a.profile)) a.errors.push('--profile is auto, day or spider');
  return a;
}

const q = (s: string): string => (/\s/.test(s) ? '"' + s + '"' : s);
/** is the flag in the line */
export const hasFlag = (line: unknown, flag: string): boolean => tokenize(line).includes(flag);
/** the line with a flag (and its value) switched on or off, the rest of the line as it was: the toggles of the F30 console edit the text, so what runs is what is written */
export function toggleFlag(line: unknown, flag: string, on: boolean, value?: unknown): string {
  const raw = String(line || '').trim(), toks = tokenize(raw), prog = PROGRAMS.includes((raw.split(/\s+/)[0] || '').toLowerCase()) ? raw.split(/\s+/)[0] : '';
  const out: string[] = []; for (let i = 0; i < toks.length; i++) { if (toks[i] === flag) { if (VALUES[flag]) i++; continue; } out.push(toks[i]); }
  if (on) { out.push(flag); if (VALUES[flag]) out.push(value == null ? '' : String(value)); }
  return [prog, ...out.map(q)].filter(x => x !== '').join(' ');
}
/** the command line that gives the run the editor just made: Copy CLI line */
export function cliLine({ script, macros, dryRun, quiet, role }: { script?: string; macros?: string; dryRun?: boolean; quiet?: boolean; role?: string } = {}): string {
  return ['schedmate-cli run ' + q(script || 'script.pscript'), macros ? '--macros ' + q(macros) : '', dryRun ? '--dry-run' : '', quiet ? '--quiet' : '', role && role !== 'admin' ? '--role ' + role : ''].filter(Boolean).join(' ');
}
export const usage = (): string => ['product-cli commands [--coverage] [--json <file>]  (the registry, its coverage, or the registry as JSON)', 'product-cli run <script> [--macros <file>] [--quiet] [--dry-run] [--skip-unsupported] [--json <file>] [--root <dir>]',
  '  exit 0 clean | 1 finished with warnings | 2 a command aborted or was refused'].join('\n');

const dec = (b: Uint8Array): string => new TextDecoder().decode(b);
export function cliExecute(argv: string | string[], deps: Record<string, any> = {}): CliExecuteResult {
  const args = parseArgs(Array.isArray(argv) ? argv : tokenize(argv)), lines: string[] = [];
  if (args.errors.length) return { exit: 2, lines: [...args.errors.map(e => 'error: ' + e), usage()], json: null, result: null, args };
  if (args.cmd === 'commands') { // schedmate commands [--coverage] [--json <file>]: the registry, its coverage, or the JSON file of it
    if (args.coverage) return { exit: 0, lines: coverageLines(coverage()), json: null, result: null, args };
    if (args.json) { try { deps.fs.writeFile(args.json, registryJson()); } catch (e: unknown) { return { exit: 2, lines: ['error: ' + ((e && typeof e === 'object' && 'message' in e && (e as { message?: unknown }).message) || e)], json: null, result: null, args }; } return { exit: 0, lines: ['registry written to ' + args.json + ' (' + registry().length + ' commands)'], json: null, result: null, args }; }
    return { exit: 0, lines: ['name\tfamily\tstatus\trole\teffect', ...registry().map((e: any) => [e.name, e.family, e.status, e.minRole, e.effect].join('\t'))], json: null, result: null, args };
  }
  const fs = deps.fs, sb = fs.readFile(args.script);
  if (!sb) return { exit: 2, lines: ['error: script not found: ' + args.script], json: null, result: null, args };
  let macros: Record<string, any> = {};
  if (args.macros) { const mb = fs.readFile(args.macros); if (!mb) return { exit: 2, lines: ['error: macro file not found: ' + args.macros], json: null, result: null, args }; macros = parseMacroFile(dec(mb)); }
  const s = createSession({ E: deps.E, fs, now: deps.now, user: args.user, role: args.role, dryRun: args.dryRun, skipUnsupported: args.skipUnsupported, profile: args.profile, macros, ...(deps.extraEnv || {}) });
  const t0 = Date.now(), r = s.run(dec(sb), { file: args.script });
  if (!args.quiet) for (const e of r.log) lines.push(logLine(e));
  const word = r.exit === 0 ? 'finished' : r.exit === 1 ? 'finished with ' + r.stats.warnings + ' warning' + (r.stats.warnings === 1 ? '' : 's') : 'aborted';
  lines.push('exit ' + r.exit + ' (' + word + ') ' + r.stats.executed + ' of ' + r.stats.statements + ' statements' + (r.dryRun ? ', dry run: ' + r.planned.length + ' audit rows planned' : '') + ', ' + (Date.now() - t0) + ' ms');
  const json = reportJson(r);
  if (args.json) { if (args.dryRun) lines.push('dry run: ' + args.json + ' not written'); else { try { fs.writeFile(args.json, json); lines.push('report written to ' + args.json); } catch (e: unknown) { lines.push('error: ' + ((e && typeof e === 'object' && 'message' in e && (e as { message?: unknown }).message) || e)); return { exit: 2, lines, json, result: r, args }; } } }
  return { exit: r.exit, lines, json, result: r, args };
}

const strip = (json: string): string => JSON.stringify(JSON.parse(json), (k, v) => (k === 'elapsedMs' ? undefined : v));
/** the same script through the session and through the command line, on two fresh copies of the files: the reports must be equal (time apart) */
export function parityOf(E: any, text: string, fsFactory: () => any, env: Record<string, any> = {}): { identical: boolean; exit: [number, number]; reports: [number, number] } {
  const a = fsFactory(), b = fsFactory();
  const direct = createSession({ E, fs: a, user: 'cli', macros: env.macros || {}, now: env.now, profile: env.profile, project: env.project, startDate: env.startDate }).run(text, { file: 'script.pscript' });
  b.writeFile('script.pscript', text);
  const cli = cliExecute(['run', 'script.pscript', '--quiet'], { E, fs: b, now: env.now, extraEnv: { macros: env.macros || {}, project: env.project, startDate: env.startDate } });
  const j1 = strip(reportJson(direct)), j2 = strip(cli.json || '{}');
  return { identical: j1 === j2 && direct.exit === cli.exit, exit: [direct.exit, cli.exit], reports: [direct.reports.length, JSON.parse(cli.json || '{"reports":[]}').reports.length] };
}
