// F70 Reference tab (mock S-01): the whole script registry (cmdRegistry.js) as a browsable list: 14 groups, status and reason filters, search,
// a CSV of the shown rows and the role / write line of the command card. Pure: the window passes the entries in.
import { GROUPS } from './cmdRegistry.js';
import { commandByName } from './cmdRef.js';
import { ROLES } from '../registry.js';

const ORDER = [...GROUPS.map(g => g[0]), 'EXT', 'OTHER'];

/** [{ id, label, n }] in the registry's group order */
export function groupRows(list) {
  const m = new Map();
  for (const e of list) { const g = m.get(e.group) || { id: e.group, label: e.groupLabel, n: 0 }; g.n++; m.set(e.group, g); }
  return [...m.values()].sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id));
}

/** why a command does not work: 'nobinding' | 'screen' | 'other' ('' for a command that works).
 *  ASSUMED: derived from the status note text; the registry has no reason field of its own. */
export function reasonOf(e) {
  if (e.status !== 'unsupported') return '';
  const n = String(e.statusNote || '');
  return /no script binding yet/i.test(n) ? 'nobinding' : /^not supported: use /i.test(n) ? 'screen' : 'other';
}
export function reasonCounts(list) {
  const c = { nobinding: 0, screen: 0, other: 0 };
  for (const e of list) { const r = reasonOf(e); if (r) c[r]++; }
  return c;
}

/** ASSUMED: "runs in the console only" = the command has a script binding in the F70 console (cmdRef runnable) */
export const runsInConsole = (e) => { const c = commandByName(e.name); return !!(c && c.runnable); };

/** f = { group, names (a Set: the F70 family), status, reason, q, runnable } -> the entries that match */
export function filterRows(list, f = {}) {
  const q = String(f.q || '').trim().toLowerCase();
  return list.filter(e => (!f.group || f.group === 'all' || e.group === f.group) && (!f.names || f.names.has(e.name)) && (!f.status || e.status === f.status)
    && (!f.reason || reasonOf(e) === f.reason) && (!f.runnable || runsInConsole(e))
    && (!q || (e.name + ' ' + (e.description || '') + ' ' + e.groupLabel).toLowerCase().includes(q)));
}

export const whereWhy = (e) => e.statusNote || (e.ui ? e.ui.label + ' (' + e.ui.feature + ')' : '');

const cell = (s) => { s = String(s == null ? '' : s); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
/** CSV of the shown rows (ASSUMED: header names are the table's English column titles) */
export const toCsv = (list) => ['Command,Parameters,Group,Status,Where / why', ...list.map(e => [e.name, e.signature, e.groupLabel, e.status, whereWhy(e)].map(cell).join(','))].join('\r\n');

export const roleLine = (e) => ({ role: e.minRole, writes: e.effect !== 'read' });
export const canInsert = (e, role) => ROLES.indexOf(role) >= ROLES.indexOf(e.minRole);
