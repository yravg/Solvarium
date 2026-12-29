// E-04 Editable PBS table (F75, "PBS table" tab). Pure edits of the programme's PBS on top of portfolio.js (addNode / moveNode / assignMember / pbsRows):
// rename, unique code, manager and priority per node, reparent, indent / outdent, reorder among siblings, delete (children and projects move up, nothing else is lost),
// and the rows of the table with the roll-ups of the projects below a node. Every edit returns { ok, prog } or { ok: false, code, error }; the window shows `code` in its own
// language and writes `prog` through its one save (one undo step). A member project is never touched.
// ASSUMED: a node's id is stable (projects point at it) and its CODE is an attribute you can edit; manager and priority are copied from the F21 phase attributes;
// a code is 1-24 characters of letters, digits, dot, dash and underscore, unique ignoring case; priority is a whole number 1-999 or empty; the sibling order is the order
// of the pbs list; Spider's own PBS layout is unverified (no real export carries a pbs table).
import * as PF from './portfolio.js';

export interface PbsNode {
  id: string;
  name: string;
  code?: string;
  parent?: string | null;
  manager?: string;
  priority?: number | null;
}

export interface PbsMember {
  id: string;
  node?: string | null;
  [k: string]: any;
}

export interface PbsProgramme {
  pbs: PbsNode[];
  members: PbsMember[];
  priority?: Record<string, number | null | undefined>;
  [k: string]: any;
}

export interface PbsFailResult {
  ok: false;
  code: string;
  error: string;
  dupCode?: string;
  other?: string;
}

export interface PbsEditResult {
  ok: boolean;
  prog?: any;
  id?: string;
  info?: PbsDeleteInfo;
  code?: string;
  error?: string;
  dupCode?: string;
  other?: string;
}

export interface PbsDeleteInfo {
  id: string;
  name: string;
  code: string;
  nodes: number;
  projects: number;
  parent: { id: string; name: string; code: string } | null;
}

export interface PbsTableRow {
  kind: 'node' | 'project';
  id: string;
  name: string;
  depth: number;
  code?: string;
  manager?: string;
  priority: number | null;
  kids?: boolean;
  open?: boolean;
  pending?: number;
  roll?: any;
  node?: string | null;
  status?: 'ok' | 'failed' | 'unread';
  start?: any;
  finish?: any;
  cost?: any;
  error?: string | null;
}

export const MAX_CODE = 24;
const up = (prog: PbsProgramme, id: string): string | null => (prog.pbs.find(n => n.id === id) || {}).parent ?? null;
export const codeOf = (n: { id: string; code?: string | null }): string => (n.code != null && String(n.code).trim() !== '' ? String(n.code) : n.id);
const fail = (code: string, error: string, more: Record<string, any> = {}): PbsFailResult => ({ ok: false, code, error, ...more });
const sibs = (prog: PbsProgramme, parent: string | null): PbsNode[] => prog.pbs.filter(n => (n.parent ?? null) === (parent ?? null));

/** is `code` free for node `selfId`? -> { ok, code } (trimmed) or { ok: false, code: 'empty' | 'long' | 'chars' | 'dup', other } */
export function checkCode(prog: PbsProgramme, code: unknown, selfId: string | null = null): { ok: true; code: string } | PbsFailResult {
  const c = String(code == null ? '' : code).trim();
  if (!c) return fail('empty', 'a node needs a code');
  if (c.length > MAX_CODE) return fail('long', 'a code has at most ' + MAX_CODE + ' characters');
  if (!/^[A-Za-z0-9._-]+$/.test(c)) return fail('chars', 'a code uses letters, digits, dot, dash and underscore');
  const other = prog.pbs.find(n => n.id !== selfId && codeOf(n).toLowerCase() === c.toLowerCase());
  return other ? fail('dup', c + ' is already used by ' + other.name, { dupCode: c, other: other.name }) : { ok: true, code: c };
}
/** the next free code under a parent: P1, P2 at the top; HP-1, HP-2 under HP */
export function nextCode(prog: PbsProgramme, parentId: string | null): string {
  const base = parentId == null ? 'P' : codeOf(prog.pbs.find(n => n.id === parentId) || { id: 'P' }) + '-';
  for (let k = sibs(prog, parentId).length + 1; ; k++) { const c = (base + k).length > MAX_CODE ? 'P' + (prog.pbs.length + k) : base + k; if (checkCode(prog, c).ok) return c; } // a deep chain would outgrow the length limit
}
const nextId = (prog: PbsProgramme): string => { for (let k = prog.pbs.length + 1; ; k++) if (!prog.pbs.some(n => n.id === 'n' + k)) return 'n' + k; };
const cleanPriority = (p: unknown): { ok: true; value: number | null } | PbsFailResult => { if (p == null || String(p).trim() === '') return { ok: true, value: null }; const n = Number(p); return Number.isInteger(n) && n >= 1 && n <= 999 ? { ok: true, value: n } : fail('priority', 'priority is a whole number from 1 to 999'); };

/** put node `id` under `parent` (null = top), before sibling `beforeId`, or last. Refuses a cycle. */
function place(prog: PbsProgramme, id: string, parent: string | null, beforeId: string | null = null): PbsEditResult {
  const m = PF.moveNode(prog, id, parent); if (!m.ok) return fail('cycle', m.error || '');
  const node = m.prog.pbs.find((n: PbsNode) => n.id === id), rest = m.prog.pbs.filter((n: PbsNode) => n.id !== id), at = beforeId == null ? -1 : rest.findIndex((n: PbsNode) => n.id === beforeId);
  return { ok: true, prog: { ...prog, pbs: at < 0 ? [...rest, node] : [...rest.slice(0, at), node, ...rest.slice(at)] } };
}

/** a new node under `parent` (null = top), last among its siblings; name and code are suggested when not given */
export function newNode(prog: PbsProgramme, { parent = null, name = '', code = '' }: { parent?: string | null; name?: string; code?: string } = {}): PbsEditResult {
  const id = nextId(prog), c = String(code).trim() || nextCode(prog, parent), ck = checkCode(prog, c);
  if (!ck.ok) return ck;
  const r = PF.addNode(prog, { id, name: String(name).trim() || 'New node', parent });
  return r.ok ? { ok: true, id, prog: { ...r.prog, pbs: r.prog.pbs.map((n: PbsNode) => (n.id === id ? { ...n, code: ck.code } : n)) } } : fail('parent', r.error || '');
}

/** change attributes of one node: { name, code, manager, priority, parent }; only the keys given are touched; all or nothing */
export function updateNode(prog: PbsProgramme, id: string, patch: Record<string, any>): PbsEditResult {
  const n = prog.pbs.find(x => x.id === id); if (!n) return fail('missing', 'no PBS node ' + id);
  const next: PbsNode = { ...n };
  if ('name' in patch) { const nm = String(patch.name == null ? '' : patch.name).trim(); if (!nm) return fail('name', 'a node needs a name'); next.name = nm; }
  if ('code' in patch) { const ck = checkCode(prog, patch.code, id); if (!ck.ok) return ck; next.code = ck.code; }
  if ('manager' in patch) next.manager = String(patch.manager == null ? '' : patch.manager).trim();
  if ('priority' in patch) { const p = cleanPriority(patch.priority); if (!p.ok) return p; next.priority = p.value; }
  let out: PbsProgramme = { ...prog, pbs: prog.pbs.map(x => (x.id === id ? next : x)) };
  if ('parent' in patch && (patch.parent ?? null) !== (n.parent ?? null)) { const r = place(out, id, patch.parent ?? null); if (!r.ok) return r; out = r.prog; }
  return { ok: true, prog: out };
}

/** Indent: become the last child of the sibling above. Outdent: move to the parent's level, right after the parent. Up / Down: swap with the neighbour sibling. */
export function indent(prog: PbsProgramme, id: string): PbsEditResult {
  const s = sibs(prog, up(prog, id)), i = s.findIndex(n => n.id === id);
  return i < 1 ? fail('no_prev', 'there is no sibling above to indent under') : place(prog, id, s[i - 1].id);
}
export function outdent(prog: PbsProgramme, id: string): PbsEditResult {
  const p = up(prog, id); if (p == null) return fail('top', 'already at the top level');
  const g = up(prog, p), s = sibs(prog, g), i = s.findIndex(n => n.id === p);
  return place(prog, id, g, s[i + 1] ? s[i + 1].id : null);
}
export function moveUp(prog: PbsProgramme, id: string): PbsEditResult {
  const s = sibs(prog, up(prog, id)), i = s.findIndex(n => n.id === id);
  return i < 1 ? fail('first', 'already first') : place(prog, id, up(prog, id), s[i - 1].id);
}
export function moveDown(prog: PbsProgramme, id: string): PbsEditResult {
  const s = sibs(prog, up(prog, id)), i = s.findIndex(n => n.id === id);
  return i < 0 || i >= s.length - 1 ? fail('last', 'already last') : place(prog, id, up(prog, id), s[i + 2] ? s[i + 2].id : null);
}
/** drag and drop: put `id` in front of `targetId`, as its sibling */
export function moveBefore(prog: PbsProgramme, id: string, targetId: string): PbsEditResult {
  if (id === targetId) return { ok: true, prog };
  return place(prog, id, up(prog, targetId), targetId);
}

/** what deleting a node moves: its child nodes and its projects go to the node's parent (the top level when it has none); nothing is deleted with it */
export function deleteInfo(prog: PbsProgramme, id: string): PbsDeleteInfo | null {
  const n = prog.pbs.find(x => x.id === id); if (!n) return null;
  const parent = n.parent == null ? null : prog.pbs.find(x => x.id === n.parent) || null;
  return { id, name: n.name, code: codeOf(n), nodes: prog.pbs.filter(x => x.parent === id).length, projects: prog.members.filter(m => m.node === id).length, parent: parent ? { id: parent.id, name: parent.name, code: codeOf(parent) } : null };
}
export function deleteNode(prog: PbsProgramme, id: string): PbsEditResult {
  const info = deleteInfo(prog, id); if (!info) return fail('missing', 'no PBS node ' + id);
  const to = info.parent ? info.parent.id : null;
  return { ok: true, info, prog: { ...prog, pbs: prog.pbs.filter(n => n.id !== id).map(n => (n.parent === id ? { ...n, parent: to } : n)), members: prog.members.map(m => (m.node === id ? { ...m, node: to } : m)) } };
}

/** the deepest level the table can show (nodes at depth d show their projects at level d + 2) */
export const maxLevel = (prog: PbsProgramme): number => 1 + Math.max(0, ...prog.pbs.map(n => PF.depthOf(prog, n.id) + 1));
/** the nodes to collapse so the table shows `level` levels: every node at depth >= level - 1 hides what is below it */
export const collapsedAt = (prog: PbsProgramme, level: number): Set<string> => new Set(prog.pbs.filter(n => PF.depthOf(prog, n.id) >= level - 1).map(n => n.id));

/**
 * The table rows, top down, minus what a collapsed node hides:
 * node:    { kind, id, code, name, manager, priority, depth, kids, open, pending, roll: { members, failed, start, finish, cost } }  (pending = projects below not read yet: the window shows a skeleton for them)
 * project: { kind, id, name, depth, node, priority, status ('ok' | 'failed' | 'unread'), start, finish, cost, error }
 */
export function tableRows(prog: PbsProgramme, facts: Record<string, any> = {}, collapsed: Set<string> = new Set()): PbsTableRow[] {
  const byId = new Map(prog.pbs.map(n => [n.id, n])), out: PbsTableRow[] = []; let hide: number | null = null;
  const pending = (id: string, seen: Set<string> = new Set()): number => { if (seen.has(id)) return 0; seen.add(id); return prog.members.filter(m => m.node === id && !facts[m.id]).length + prog.pbs.filter(x => x.parent === id).reduce((a, c) => a + pending(c.id, seen), 0); };
  for (const r of PF.pbsRows(prog, facts) as any[]) {
    if (hide != null && r.depth > hide) continue;
    hide = null;
    if (r.kind === 'node') {
      const n = byId.get(r.id)!, kids = prog.pbs.some(x => x.parent === r.id) || prog.members.some(m => m.node === r.id), open = !collapsed.has(r.id);
      out.push({ kind: 'node', id: r.id, code: codeOf(n), name: n.name, manager: n.manager || '', priority: n.priority == null ? null : n.priority, depth: r.depth, kids, open, pending: pending(r.id), roll: r.roll });
      if (!open) hide = r.depth;
    } else {
      const f = r.facts, ok = !!f && f.status === 'ok';
      const prio = prog.priority ? prog.priority[r.id] : null;
      out.push({ kind: 'project', id: r.id, name: r.name, depth: r.depth, node: r.node, priority: prio == null ? null : prio, status: !f ? 'unread' : ok ? 'ok' : 'failed', start: ok ? f.start : null, finish: ok ? f.finish : null, cost: ok ? f.cost : null, error: f && !ok ? f.error : null });
    }
  }
  return out;
}
/** counts for the status line */
export const counts = (prog: PbsProgramme, facts: Record<string, any> = {}) => ({ nodes: prog.pbs.length, projects: prog.members.length, failed: prog.members.filter(m => facts[m.id] && facts[m.id].status !== 'ok').length });
