// F35 registry export, coverage and the policy transcript (SP-AB-01, SP-15-06). Pure: the same numbers feed the window, `schedmate commands --coverage` and the JSON file.
//   registryJson()             the registry as a JSON text (one object per row, an overloaded command twice, the SM_ extensions included)
//   coverage()                 -> { total, implemented, stub, unsupported, percent, byFamily, byGroup, priority } over the Appendix B rows (the extensions are not counted)
//   coverageLines(cov)         the lines `schedmate commands --coverage` prints
//   policyTranscript(E)        three real runs: an unsupported command stops (exit 2), --skip-unsupported skips it (exit 1), a tolerant key warns (exit 1)
import { registry, appendixEntries, FAMILY_IDS, GROUPS, PRIORITY_21, entryOf } from './cmdRegistry.js';
import { cliExecute } from './cmdCli.ts';
import { memFs } from './cmdSession.js';

export type CmdStatus = 'implemented' | 'stub' | 'unsupported';

export interface CmdParamSpec {
  name: string;
  alias?: string;
  type?: string;
  key?: boolean;
}

export interface CmdRegistryEntry {
  name: string;
  overload?: unknown;
  family: string;
  group: string;
  groupLabel: string;
  signature: string;
  description?: string;
  params?: CmdParamSpec[];
  status: CmdStatus;
  statusNote?: string;
  minRole: string;
  effect: string;
  audit?: boolean;
  priority?: boolean;
  ext?: boolean;
}

export interface CoverageBucket {
  total: number;
  implemented: number;
  stub: number;
  unsupported: number;
}

export interface CoverageSummary extends CoverageBucket {
  percent: number;
  byFamily: Record<string, CoverageBucket>;
  byGroup: Record<string, CoverageBucket>;
  priority: CoverageBucket;
}

export interface PolicyTranscriptRun {
  title: string;
  cmd: string;
  exit: number;
  lines: string[];
}

export const registryJson = (): string => JSON.stringify((registry() as CmdRegistryEntry[]).map(e => ({
  name: e.name, overload: e.overload, family: e.family, group: e.group, groupLabel: e.groupLabel, signature: e.signature, description: e.description, params: e.params,
  status: e.status, statusNote: e.statusNote || '', minRole: e.minRole, effect: e.effect, audit: !!e.audit, priority: !!e.priority, extension: !!e.ext,
})), null, 2);

/** the meaning of one parameter from the Appendix text ("alias - Y/N ..."), '' when the text gives none */
export function paramMeaning(entry: { description?: string }, p: CmdParamSpec): string {
  const m = p.alias && new RegExp('\\b' + String(p.alias).replace(/[^A-Za-z0-9_]/g, '') + '\\s+-\\s+([^.;]+)', 'i').exec(entry.description || '');
  return m ? m[1].trim() : '';
}
export const paramExample = (p: CmdParamSpec): string => (p.type === 'yn' ? 'Y' : p.type === 'num' ? '10' : p.key ? p.name.toLowerCase() : '<' + String(p.name).toLowerCase() + '>');
const blank = (): CoverageBucket => ({ total: 0, implemented: 0, stub: 0, unsupported: 0 });

export function coverage(): CoverageSummary {
  const list = appendixEntries() as CmdRegistryEntry[];
  const c: CoverageSummary = { ...blank(), percent: 0, byFamily: {}, byGroup: {}, priority: blank() };
  for (const f of FAMILY_IDS as string[]) c.byFamily[f] = blank();
  for (const g of GROUPS as Array<[string, ...unknown[]]>) c.byGroup[g[0]] = blank();
  c.byGroup.OTHER = blank();
  const add = (o: CoverageBucket, e: CmdRegistryEntry): void => { o.total++; o[e.status]++; };
  for (const e of list) { add(c, e); add(c.byFamily[e.family], e); add(c.byGroup[e.group] || c.byGroup.OTHER, e); }
  for (const n of PRIORITY_21 as string[]) { const e = entryOf(n) as CmdRegistryEntry | null; if (e) add(c.priority, e); }
  c.percent = c.total ? Math.round(1000 * (c.implemented + c.stub) / c.total) / 10 : 0;
  return c;
}
const row = (label: string, o: CoverageBucket): string =>
  label.padEnd(10) + String(o.total).padStart(4) + ' total  ' + String(o.implemented).padStart(4) + ' implemented  ' + String(o.stub).padStart(3) + ' shortened  ' + String(o.unsupported).padStart(4) + ' unsupported';
export function coverageLines(cov: CoverageSummary = coverage()): string[] {
  return [
    'commands: ' + cov.total + ' (Appendix B), ' + cov.implemented + ' implemented, ' + cov.stub + ' shortened, ' + cov.unsupported + ' unsupported; ' + cov.percent + ' % run',
    ...(FAMILY_IDS as string[]).map(f => row(f, cov.byFamily[f])),
    row('priority 21', cov.priority),
  ];
}

const DEMO = 'SETFILEEXPIMP (TEXT : out);\nPROJTABUPLOADTOWEB ();\nSETFILEEXPIMP (TEXT : again);\n';
/** the three behaviours of the policy text, run for real through the command line so the lines are what a nightly job prints */
export function policyTranscript(E: unknown): PolicyTranscriptRun[] {
  const one = (title: string, script: string, flags: string[]): PolicyTranscriptRun => {
    const fs = memFs({}) as { writeFile: (name: string, bytes: Uint8Array) => void };
    fs.writeFile('nightly.pscript', new TextEncoder().encode(script));
    const r = cliExecute(['run', 'nightly.pscript', ...flags], { E, fs, now: () => Date.UTC(2024, 0, 3, 9, 0) }) as { exit: number; lines: string[] };
    return { title, cmd: 'schedmate run nightly.pscript' + flags.map(f => ' ' + f).join(''), exit: r.exit, lines: r.lines.map(l => l.replace(/, \d+ ms$/, '')) };
  };
  return [
    one('unsupported', DEMO, []),
    one('skip', DEMO, ['--skip-unsupported']),
    one('tolerant', 'SETFILEEXPIMP (TEXT : out, BOGUSKEY : 1);\n', []),
  ];
}
