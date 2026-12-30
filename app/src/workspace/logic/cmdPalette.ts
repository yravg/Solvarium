// F70 Reference tab (mock S-01): the whole script registry (cmdRegistry.js) as a browsable list: 14 groups, status and reason filters, search,
// a CSV of the shown rows and the role / write line of the command card. Pure: the window passes the entries in.
import { GROUPS } from './cmdRegistry.js';
import { commandByName } from './cmdRef.ts';
import { ROLES } from '../registry.js';

export type UnsupportedReason = '' | 'nobinding' | 'screen' | 'other';

export interface CmdPaletteEntry {
  name: string;
  signature?: string;
  group: string;
  groupLabel: string;
  status: string;
  statusNote?: string;
  description?: string;
  ui?: { label: string; feature: string } | null;
  minRole: string;
  effect?: string;
}

export interface CmdGroupRow {
  id: string;
  label: string;
  n: number;
}

export interface CmdReasonCounts {
  nobinding: number;
  screen: number;
  other: number;
}

export interface CmdFilterOptions {
  group?: string;
  names?: Set<string> | null;
  status?: string;
  reason?: string;
  q?: string;
  runnable?: boolean;
}

const ORDER = [...(GROUPS as Array<[string, ...unknown[]]>).map(g => g[0]), 'EXT', 'OTHER'];

/** [{ id, label, n }] in the registry's group order */
export function groupRows(list: CmdPaletteEntry[]): CmdGroupRow[] {
  const m = new Map<string, CmdGroupRow>();
  for (const e of list) { const g = m.get(e.group) || { id: e.group, label: e.groupLabel, n: 0 }; g.n++; m.set(e.group, g); }
  return [...m.values()].sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id));
}

/** why a command does not work: 'nobinding' | 'screen' | 'other' ('' for a command that works).
 *  ASSUMED: derived from the status note text; the registry has no reason field of its own. */
export function reasonOf(e: CmdPaletteEntry): UnsupportedReason {
  if (e.status !== 'unsupported') return '';
  const n = String(e.statusNote || '');
  return /no script binding yet/i.test(n) ? 'nobinding' : /^not supported: use /i.test(n) ? 'screen' : 'other';
}

export function reasonCounts(list: CmdPaletteEntry[]): CmdReasonCounts {
  const c: CmdReasonCounts = { nobinding: 0, screen: 0, other: 0 };
  for (const e of list) { const r = reasonOf(e); if (r) c[r]++; }
  return c;
}

/** ASSUMED: "runs in the console only" = the command has a script binding in the F70 console (cmdRef runnable) */
export const runsInConsole = (e: CmdPaletteEntry): boolean => { const c = commandByName(e.name) as { runnable?: boolean } | null; return !!(c && c.runnable); };

/** f = { group, names (a Set: the F70 family), status, reason, q, runnable } -> the entries that match */
export function filterRows(list: CmdPaletteEntry[], f: CmdFilterOptions = {}): CmdPaletteEntry[] {
  const q = String(f.q || '').trim().toLowerCase();
  return list.filter(e => (!f.group || f.group === 'all' || e.group === f.group) && (!f.names || f.names.has(e.name)) && (!f.status || e.status === f.status)
    && (!f.reason || reasonOf(e) === f.reason) && (!f.runnable || runsInConsole(e))
    && (!q || (e.name + ' ' + (e.description || '') + ' ' + e.groupLabel).toLowerCase().includes(q)));
}

export const whereWhy = (e: CmdPaletteEntry): string => e.statusNote || (e.ui ? e.ui.label + ' (' + e.ui.feature + ')' : '');

const cell = (s: unknown): string => { const str = String(s == null ? '' : s); return /[",\r\n]/.test(str) ? '"' + str.replace(/"/g, '""') + '"' : str; };
/** CSV of the shown rows (ASSUMED: header names are the table's English column titles) */
export const toCsv = (list: CmdPaletteEntry[]): string => ['Command,Parameters,Group,Status,Where / why', ...list.map(e => [e.name, e.signature, e.groupLabel, e.status, whereWhy(e)].map(cell).join(','))].join('\r\n');

export const roleLine = (e: CmdPaletteEntry): { role: string; writes: boolean } => ({ role: e.minRole, writes: e.effect !== 'read' });
export const canInsert = (e: CmdPaletteEntry, role: string): boolean => (ROLES as string[]).indexOf(role) >= (ROLES as string[]).indexOf(e.minRole);
