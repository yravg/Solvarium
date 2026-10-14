// E-08 Per-node access grants from a CSV file (F74 Access rights, "Load from file"). Pure: read the text, check every row against the organisation and the project's nodes,
// show what each row would do, apply the valid ones as ONE organisation change (the window commits it as one undo step) with one audit row per grant. Writes go through
// access.js setGrant / clearGrant, so the admin check and the level / group rules stay in one place.
// ASSUMED (Spider's access-rights file layout is not documented): columns user, node, group, level in any order, one header row; a user is matched by name, then by e-mail
// (case-insensitive); a node by its WBS name or *; a group is schedule, cost, progress, notes or *; a row naming an unknown user, node, group or level is an error, never a new user or node.
// ASSUMED: "would leave no Admin" = after the row, fewer Admins keep write access somewhere than the organisation's minimum (security.minAdmins) and fewer than before the file.
import * as AC from './access.js';

export const COLUMNS = ['user', 'node', 'group', 'level'];
export const MODES = ['merge', 'nodes', 'all'];
export const MAX_ROWS = 5000, MAX_BYTES = 1024 * 1024, STEP = 100;
export const TEMPLATE = COLUMNS.join(',') + '\r\n' + ['Ben Okoro', 'Envelope', 'cost', 'read'].join(',') + '\r\n' + ['Ben Okoro', '*', 'notes', 'none'].join(',') + '\r\n';

/** RFC 4180 reader: quotes, doubled quotes, CR / LF inside a quoted cell. -> [[cell]] */
export function readCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  const s = String(text || '').replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; continue; }
    if (c === '"') q = true; else if (c === ',') { row.push(cell); cell = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim() !== ''));
}

/** text -> { ok: true, rows: [{ n, user, node, group, level }] } | { ok: false, code: 'empty' | 'columns' | 'size' | 'rows', found: [header names] } */
export function parseGrants(text) {
  if (String(text || '').length > MAX_BYTES) return { ok: false, code: 'size', found: [] };
  const all = readCsv(text);
  if (!all.length) return { ok: false, code: 'empty', found: [] };
  const head = all[0].map(h => h.trim().toLowerCase()), at = COLUMNS.map(c => head.indexOf(c));
  if (at.some(i => i < 0)) return { ok: false, code: 'columns', found: all[0].map(h => h.trim()) };
  if (all.length - 1 > MAX_ROWS) return { ok: false, code: 'rows', found: [] };
  return { ok: true, rows: all.slice(1).map((r, i) => ({ n: i + 1, user: (r[at[0]] || '').trim(), node: (r[at[1]] || '').trim(), group: (r[at[2]] || '').trim(), level: (r[at[3]] || '').trim() })) };
}

const norm = (s) => String(s || '').trim().toLowerCase();
const keep = (org, nodes) => org.users.filter(u => u.role === 'admin' && nodes.some(n => AC.GROUPS.some(g => AC.levelOf(org, u.id, n, g) === 'write'))).length;

/**
 * rows from parseGrants + the organisation + the project's nodes + mode ('merge' | 'nodes' | 'all') -> { rows, counts, removed, grants }
 * rows[i] = { n, user, node, group, level, result: 'add' | 'change' | 'unchanged' | 'error', reason, uid } (uid, canonical node and group filled in when they match).
 * counts = { add, change, unchanged, error }; removed = the existing grants a replace mode drops; grants = the grants the file writes (valid rows that change something).
 */
export function previewGrants(org, nodes, parsed, mode = 'merge') {
  const g = previewSteps(org, nodes, parsed, mode); let s = g.next();
  while (!s.done) s = g.next();
  return s.value;
}

/** the same run as previewGrants, as a generator: yields { n, total } after every STEP rows checked (the window shows "Checking row n of total" between slices) and returns the preview */
export function* previewSteps(org, nodes, parsed, mode = 'merge') {
  const byName = new Map(), byMail = new Map();
  for (const u of org.users) { byName.set(norm(u.name), u); if (u.email) byMail.set(norm(u.email), u); }
  const nodeBy = new Map(nodes.map(n => [norm(n), n])), groupBy = new Map(AC.GROUPS.map(g => [g, g]));
  const rows = parsed.map(r => {
    const u = byName.get(norm(r.user)) || byMail.get(norm(r.user)) || null, node = r.node === '*' ? '*' : nodeBy.get(norm(r.node)) || null, group = r.group === '*' ? '*' : groupBy.get(norm(r.group)) || null, level = norm(r.level);
    const reason = !u ? 'user' : !node ? 'node' : !group ? 'group' : !AC.LEVELS.includes(level) ? 'level' : '';
    return { ...r, uid: u ? u.id : '', node: node || r.node, group: group || r.group, level: reason === 'level' ? r.level : level, result: reason ? 'error' : '', reason };
  });
  const files = new Set(rows.filter(r => !r.reason).map(r => r.node)), same = new Set(rows.filter(r => !r.reason).map(r => [r.uid, r.node, r.group, r.level].join('|')));
  const dropped = (g) => !same.has([g.user, g.node, g.group, g.level].join('|')) && (mode === 'all' ? true : mode === 'nodes' ? files.has(g.node) : false); // a grant the file repeats is kept as it is
  const removed = org.grants.filter(dropped);
  // the grants as they stand while the rows are read in order: a row that would leave no Admin is an error and is left out of the run
  let cur = { ...org, grants: org.grants.filter(g => !dropped(g)) };
  const floor = Math.min(org.security.minAdmins || 0, keep(org, ['*', ...nodes])), all = ['*', ...nodes];
  const grants = [];
  let n = 0;
  for (const r of rows) {
    if (++n % STEP === 0) yield { n, total: rows.length };
    if (r.reason) continue;
    const had = org.grants.find(g => g.user === r.uid && g.node === r.node && g.group === r.group);
    if (had && had.level === r.level) { r.result = 'unchanged'; continue; }
    const next = { ...cur, grants: [...cur.grants.filter(g => !(g.user === r.uid && g.node === r.node && g.group === r.group)), { user: r.uid, node: r.node, group: r.group, level: r.level }] };
    if (keep(next, all) < floor) { r.result = 'error'; r.reason = 'admin'; continue; }
    cur = next; r.result = had && !dropped(had) ? 'change' : 'add'; grants.push({ user: r.uid, node: r.node, group: r.group, level: r.level });
  }
  const counts = { add: 0, change: 0, unchanged: 0, error: 0 };
  for (const r of rows) counts[r.result]++;
  return { rows, counts, removed, grants };
}

/** the preview -> { ok, org } | { ok: false, status, error }: drops, then writes, each through access.js so every grant leaves its audit row; Admin only */
export function applyGrants(org, preview, by, now = Date.now()) {
  let o = org;
  for (const g of preview.removed) { const r = AC.clearGrant(o, g, by, now); if (!r.ok) return r; o = r.org; }
  for (const g of preview.grants) { const r = AC.setGrant(o, g, by, now); if (!r.ok) return r; o = r.org; }
  return { ok: true, org: o };
}
