// E-08 Per-node access grants from a CSV file (F74 Access rights, "Load from file"). Pure: read the text, check every row against the organisation and the project's nodes,
// show what each row would do, apply the valid ones as ONE organisation change (the window commits it as one undo step) with one audit row per grant. Writes go through
// access.js setGrant / clearGrant, so the admin check and the level / group rules stay in one place.
// ASSUMED (Spider's access-rights file layout is not documented): columns user, node, group, level in any order, one header row; a user is matched by name, then by e-mail
// (case-insensitive); a node by its WBS name or *; a group is schedule, cost, progress, notes or *; a row naming an unknown user, node, group or level is an error, never a new user or node.
// ASSUMED: "would leave no Admin" = after the row, fewer Admins keep write access somewhere than the organisation's minimum (security.minAdmins) and fewer than before the file.
import * as AC from './access.ts';
import { readCsv } from '../../util/csv.ts';

export const COLUMNS: string[] = ['user', 'node', 'group', 'level'];
export const MODES: string[] = ['merge', 'nodes', 'all'];
export type GrantImportMode = 'merge' | 'nodes' | 'all';
export const MAX_ROWS = 5000, MAX_BYTES = 1024 * 1024, STEP = 100;
export const TEMPLATE = COLUMNS.join(',') + '\r\n' + ['Ben Okoro', 'Envelope', 'cost', 'read'].join(',') + '\r\n' + ['Ben Okoro', '*', 'notes', 'none'].join(',') + '\r\n';

export { readCsv }; // the shared RFC 4180 reader (util/csv.js)

export interface ParsedGrantRow {
  n: number;
  user: string;
  node: string;
  group: string;
  level: string;
}

export type ParseGrantsResult =
  | { ok: true; rows: ParsedGrantRow[] }
  | { ok: false; code: 'empty' | 'columns' | 'size' | 'rows'; found: string[] };

export interface AccessGrantRecord {
  user: string;
  node: string;
  group: string;
  level: string;
}

export interface AccessOrgUser {
  id?: string;
  name?: string;
  email?: string;
  role: string;
}

export interface AccessOrgLike {
  users: AccessOrgUser[];
  grants: AccessGrantRecord[] | unknown[];
  security?: { minAdmins?: number };
  [key: string]: unknown;
}

export type GrantPreviewOutcome = 'add' | 'change' | 'unchanged' | 'error' | '';

export interface PreviewGrantRow extends ParsedGrantRow {
  uid: string;
  result: GrantPreviewOutcome;
  reason: string;
}

export interface GrantPreviewCounts {
  add: number;
  change: number;
  unchanged: number;
  error: number;
}

export interface PreviewGrantsResult {
  rows: PreviewGrantRow[];
  counts: GrantPreviewCounts;
  removed: AccessGrantRecord[];
  grants: AccessGrantRecord[];
}

/** text -> { ok: true, rows: [{ n, user, node, group, level }] } | { ok: false, code: 'empty' | 'columns' | 'size' | 'rows', found: [header names] } */
export function parseGrants(text: unknown): ParseGrantsResult {
  if (String(text || '').length > MAX_BYTES) return { ok: false, code: 'size', found: [] };
  const all = readCsv(String(text || ''));
  if (!all.length) return { ok: false, code: 'empty', found: [] };
  const head = all[0].map(h => h.trim().toLowerCase()), at = COLUMNS.map(c => head.indexOf(c));
  if (at.some(i => i < 0)) return { ok: false, code: 'columns', found: all[0].map(h => h.trim()) };
  if (all.length - 1 > MAX_ROWS) return { ok: false, code: 'rows', found: [] };
  return { ok: true, rows: all.slice(1).map((r, i) => ({ n: i + 1, user: (r[at[0]] || '').trim(), node: (r[at[1]] || '').trim(), group: (r[at[2]] || '').trim(), level: (r[at[3]] || '').trim() })) };
}

const norm = (s: unknown): string => String(s || '').trim().toLowerCase();
const keep = (org: AccessOrgLike, nodes: string[]): number =>
  org.users.filter(u => u.role === 'admin' && nodes.some(n => (AC.GROUPS as string[]).some(g => AC.levelOf(org, u.id, n, g) === 'write'))).length;

/**
 * rows from parseGrants + the organisation + the project's nodes + mode ('merge' | 'nodes' | 'all') -> { rows, counts, removed, grants }
 * rows[i] = { n, user, node, group, level, result: 'add' | 'change' | 'unchanged' | 'error', reason, uid } (uid, canonical node and group filled in when they match).
 * counts = { add, change, unchanged, error }; removed = the existing grants a replace mode drops; grants = the grants the file writes (valid rows that change something).
 */
export function previewGrants(org: AccessOrgLike, nodes: string[] | unknown, parsed: ParsedGrantRow[] | unknown[], mode: GrantImportMode | string = 'merge'): PreviewGrantsResult {
  const g = previewSteps(org, nodes, parsed, mode); let s = g.next();
  while (!s.done) s = g.next();
  return s.value;
}

/** the same run as previewGrants, as a generator: yields { n, total } after every STEP rows checked (the window shows "Checking row n of total" between slices) and returns the preview */
export function* previewSteps(
  org: AccessOrgLike,
  nodes: string[] | unknown,
  parsed: ParsedGrantRow[] | unknown[],
  mode: GrantImportMode | string = 'merge',
): Generator<{ n: number; total: number }, PreviewGrantsResult, void> {
  const nodeList = Array.isArray(nodes) ? (nodes as string[]) : [];
  const parsedList = (parsed || []) as ParsedGrantRow[];
  const byName = new Map<string, AccessOrgUser>(), byMail = new Map<string, AccessOrgUser>();
  for (const u of org.users) { byName.set(norm(u.name), u); if (u.email) byMail.set(norm(u.email), u); }
  const nodeBy = new Map(nodeList.map(n => [norm(n), n])), groupBy = new Map((AC.GROUPS as string[]).map(g => [g, g]));
  const rows: PreviewGrantRow[] = parsedList.map(r => {
    const u = byName.get(norm(r.user)) || byMail.get(norm(r.user)) || null, node = r.node === '*' ? '*' : nodeBy.get(norm(r.node)) || null, group = r.group === '*' ? '*' : groupBy.get(norm(r.group)) || null, level = norm(r.level);
    const reason = !u ? 'user' : !node ? 'node' : !group ? 'group' : !(AC.LEVELS as string[]).includes(level) ? 'level' : '';
    return { ...r, uid: u && u.id ? u.id : '', node: node || r.node, group: group || r.group, level: reason === 'level' ? r.level : level, result: reason ? 'error' : '', reason };
  });
  const files = new Set(rows.filter(r => !r.reason).map(r => r.node)), same = new Set(rows.filter(r => !r.reason).map(r => [r.uid, r.node, r.group, r.level].join('|')));
  const dropped = (g: AccessGrantRecord): boolean => !same.has([g.user, g.node, g.group, g.level].join('|')) && (mode === 'all' ? true : mode === 'nodes' ? files.has(g.node) : false); // a grant the file repeats is kept as it is
  const orgGrants = (org.grants || []) as AccessGrantRecord[];
  const removed = orgGrants.filter(dropped);
  // the grants as they stand while the rows are read in order: a row that would leave no Admin is an error and is left out of the run
  let cur: AccessOrgLike = { ...org, grants: orgGrants.filter(g => !dropped(g)) };
  const floor = Math.min((org.security && org.security.minAdmins) || 0, keep(org, ['*', ...nodeList])), all = ['*', ...nodeList];
  const grants: AccessGrantRecord[] = [];
  let n = 0;
  for (const r of rows) {
    if (++n % STEP === 0) yield { n, total: rows.length };
    if (r.reason) continue;
    const had = orgGrants.find(g => g.user === r.uid && g.node === r.node && g.group === r.group);
    if (had && had.level === r.level) { r.result = 'unchanged'; continue; }
    const next: AccessOrgLike = { ...cur, grants: [...(cur.grants as AccessGrantRecord[]).filter(g => !(g.user === r.uid && g.node === r.node && g.group === r.group)), { user: r.uid, node: r.node, group: r.group, level: r.level }] };
    if (keep(next, all) < floor) { r.result = 'error'; r.reason = 'admin'; continue; }
    cur = next; r.result = had && !dropped(had) ? 'change' : 'add'; grants.push({ user: r.uid, node: r.node, group: r.group, level: r.level });
  }
  const counts: GrantPreviewCounts = { add: 0, change: 0, unchanged: 0, error: 0 };
  for (const r of rows) if (r.result) counts[r.result]++;
  return { rows, counts, removed, grants };
}

/** the preview -> { ok, org } | { ok: false, status, error }: drops, then writes, each through access.js so every grant leaves its audit row; Admin only */
export function applyGrants<O extends AccessOrgLike>(
  org: O,
  preview: { removed: AccessGrantRecord[] | unknown[]; grants: AccessGrantRecord[] | unknown[] },
  by: string,
  now = Date.now(),
): { ok: true; org: O } | { ok: false; status: number; error: string } {
  let o: O = org;
  for (const g of preview.removed as AccessGrantRecord[]) { const r = AC.clearGrant(o, g, by, now) as { ok: true; org: O } | { ok: false; status: number; error: string }; if (!r.ok) return r; o = r.org; }
  for (const g of preview.grants as AccessGrantRecord[]) { const r = AC.setGrant(o, g, by, now) as { ok: true; org: O } | { ok: false; status: number; error: string }; if (!r.ok) return r; o = r.org; }
  return { ok: true, org: o };
}
