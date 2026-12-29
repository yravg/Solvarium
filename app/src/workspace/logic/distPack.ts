// E-06 Distribution and consolidation: one package file per user with only the nodes that user can see, and the merge of the returned files back, by node.
// Pure logic. A package is a JSON file of sub-files (logic/measure.js splitPhase: the base snapshot a three-way merge compares against), so the merge reuses mergePreview / applyMerge.
// Rights are checked on every returned change against the user the file names, in this organisation (logic/access.js levelOf); a change outside the user's write rights is refused,
// never applied. The file is not signed or encrypted: it is a transport format, and who may merge is an Admin's decision on the Merge step.
// ASSUMED (Spider's distribution / consolidation screens are not documented here): the file name, the package layout (kind schedmate-package, one sub-file per node),
// the fields of the group 'cost' (resource demand) versus 'schedule' (name, duration, calendar, WBS, links, adding and removing an activity), a conflict as two files with
// an applicable change in the same node (the Admin picks one file per node, or skips it), and the rule that a change counts when the file differs from the base it carries.
import { splitPhase, mergePreview, applyMerge, fingerprint } from './measure.js';
import { levelOf, distributionPreview, rowRightOk } from './access.js';

export interface DistPackage {
  kind: 'schedmate-package';
  v: 1;
  project: string;
  user: { id: string; name: string };
  at: string;
  scope: 'whole' | 'part' | string;
  subs: any[];
}

export interface CheckedPackageRow {
  si: number;
  node: string;
  ok: boolean;
  why: string;
  stale: boolean;
  [k: string]: any;
}

export interface CheckPackageResult {
  user: { id: string; name: string };
  problems: string[];
  rows: CheckedPackageRow[];
  counts: { applicable: number; refused: number; conflicts: number; stale: number };
}

export interface NodeTableRow {
  node: string;
  files: number[];
  counts: Record<number, number>;
  conflict: boolean;
}

export const KIND = 'schedmate-package' as const, MAX_BYTES = 5 * 1024 * 1024, MAX_SUBS = 500;
const FIELD_GROUP: Record<string, string> = { req: 'cost' }; // every other field and every link / add / remove is the 'schedule' group
const TYPES = ['FS', 'SS', 'FF', 'SF'];
const isStr = (v: unknown, n: number): v is string => typeof v === 'string' && v.length <= n;
const isInt = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
const exact = (project: any, node: string): any => ({ ...project, activities: (project.activities || []).filter((a: any) => (a.wbs || '') === node).map((a: any) => ({ ...a, wbs: node })) });

/** the file name of a user's package: <project>__<user>__<date>.schedmate.json, characters a file system accepts */
export const fileName = (project: any, user: { id: string; name?: string }, now: number = Date.now()): string => ([(project && project.name) || 'plan', user.name || user.id].map(s => String(s).replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'x').join('__') + '__' + new Date(now).toISOString().slice(0, 10) + '.schedmate.json');

/** -> the package of one user (the nodes the distribution preview lists for them), or null when the preview would not send to them */
export function buildPackage(org: any, project: any, userId: string, now: number = Date.now()): DistPackage | null {
  const row = distributionPreview(org, project).find((r: any) => r.id === userId);
  if (!row || row.status !== 'send') return null;
  const subs = row.nodes.map((n: string) => { const s = splitPhase(exact(project, n), n); return s.carries.activities ? s : null; }).filter(Boolean);
  return { kind: KIND, v: 1, project: String(project.name || ''), user: { id: row.id, name: row.name }, at: new Date(now).toISOString(), scope: row.scope, subs };
}
/** the bytes of a package, so the table can show a size */
/** a stored stamp (2026-10-06T09:12) as the table shows it: '2026-10-06 09:12'; '-' when there is none */
export const stamp = (s: unknown): string => (s ? String(s).slice(0, 16).replace('T', ' ') : '-');
export const sizeOf = (pkg: unknown): number => new TextEncoder().encode(JSON.stringify(pkg)).length;

const cleanAct = (a: any): any | null => {
  if (!a || !isStr(a.id, 64) || !a.id || !isStr(a.name, 300) || !isInt(a.dur, 0, 100000) || !isStr(a.wbs || '', 300) || !(a.cal == null || isStr(a.cal, 64))) return null;
  const req: Record<string, number> = {}; if (a.req != null) { if (typeof a.req !== 'object' || Array.isArray(a.req)) return null; for (const [k, v] of Object.entries(a.req)) { if (!isStr(k, 64) || typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1e6) return null; req[k] = v; } }
  const preds: Array<{ id: string; type: string; lag: number }> = []; if (a.preds != null) { if (!Array.isArray(a.preds) || a.preds.length > 500) return null; for (const p of a.preds) { if (!p || !isStr(p.id, 64) || !TYPES.includes(p.type || 'FS') || !isInt(p.lag || 0, -100000, 100000)) return null; preds.push({ id: p.id, type: p.type || 'FS', lag: p.lag || 0 }); } }
  return { id: a.id, name: a.name, dur: a.dur, cal: a.cal || undefined, wbs: a.wbs || '', req, preds };
};
/** text of a file -> { ok: true, pkg } with every activity re-built from known fields, or { ok: false, code: 'size' | 'json' | 'shape' } (the file is a trust boundary) */
export function readPackage(text: unknown): { ok: true; pkg: DistPackage } | { ok: false; code: 'size' | 'json' | 'shape' } {
  if (typeof text !== 'string' || text.length > MAX_BYTES) return { ok: false, code: 'size' };
  let j: any; try { j = JSON.parse(text); } catch { return { ok: false, code: 'json' }; }
  const bad = { ok: false as const, code: 'shape' as const };
  if (!j || j.kind !== KIND || j.v !== 1 || !isStr(j.project, 300) || !j.user || !isStr(j.user.id, 64) || !j.user.id || !isStr(j.user.name || '', 200) || !Array.isArray(j.subs) || j.subs.length > MAX_SUBS || !isStr(j.at, 40)) return bad;
  const subs: any[] = [];
  for (const s of j.subs) {
    if (!s || s.kind !== 'schedmate-subfile' || !isStr(s.node, 300) || !isStr(s.baseId, 40) || !Array.isArray(s.base) || !s.project || !Array.isArray(s.project.activities)) return bad;
    const base = s.base.map(cleanAct), acts = s.project.activities.map(cleanAct);
    if (base.includes(null) || acts.includes(null)) return bad;
    subs.push({ v: 1, kind: 'schedmate-subfile', node: s.node, baseId: s.baseId, base, project: { activities: acts } });
  }
  return { ok: true, pkg: { kind: KIND, v: 1, project: j.project, user: { id: j.user.id, name: j.user.name || j.user.id }, at: j.at, scope: j.scope === 'whole' ? 'whole' : 'part', subs } };
}

const nodeOfRow = (master: any, sub: any, r: any): string => { const m = (master.activities || []).find((a: any) => a.id === r.id); if (m) return m.wbs || ''; const s = sub.project.activities.find((a: any) => a.id === r.id); return s ? s.wbs || '' : ''; };
const groupOfRow = (r: any): string => (r.kind === 'changed' ? FIELD_GROUP[r.field] || 'schedule' : 'schedule');
/**
 * one returned package against the plan and the organisation ->
 * { user, problems: ['project' | 'user'], rows: [{ ...mergePreview row, si: index of the sub-file, node, ok, why: '' | 'no_write' | 'conflict', stale }], counts: { applicable, refused, conflicts, stale } }
 * A file of another project or of a user who is not in the organisation has no applicable row.
 */
export function checkPackage(org: any, master: any, pkg: DistPackage): CheckPackageResult {
  const user = (org.users || []).find((u: any) => u.id === pkg.user.id) || null, problems: string[] = [];
  if (pkg.project !== String(master.name || '')) problems.push('project');
  if (!user) problems.push('user');
  const rows: CheckedPackageRow[] = [];
  pkg.subs.forEach((sub: any, si: number) => {
    const stale = sub.baseId !== fingerprint(exact(master, sub.node));
    for (const r of mergePreview(master, sub).rows) {
      const node = nodeOfRow(master, sub, r);
      const why = problems.length ? 'file' : r.kind === 'conflict' ? 'conflict' : levelOf(org, user.id, node, groupOfRow(r)) === 'write' && (r.field !== 'wbs' || levelOf(org, user.id, r.sub, 'schedule') === 'write') && rowRightOk(org, user.id, r) ? '' : 'no_write'; // moving an activity needs the right on both nodes
      rows.push({ ...r, si, node, ok: !why, why, stale });
    }
  });
  const n = (f: (r: CheckedPackageRow) => boolean): number => rows.filter(f).length;
  return { user: user ? { id: user.id, name: user.name } : { id: pkg.user.id, name: pkg.user.name }, problems, rows, counts: { applicable: n(r => r.ok), refused: n(r => r.why === 'no_write'), conflicts: n(r => r.why === 'conflict'), stale: n(r => r.ok && r.stale) } };
}

/** the Merge table: one row per node with an applicable change -> [{ node, files: [indexes into checks], conflict: files.length > 1, rows: total }] */
export function nodeTable(checks: CheckPackageResult[]): NodeTableRow[] {
  const by = new Map<string, Map<number, number>>();
  checks.forEach((c, i) => c.rows.filter(r => r.ok).forEach(r => { if (!by.has(r.node)) by.set(r.node, new Map()); by.get(r.node)!.set(i, (by.get(r.node)!.get(i) || 0) + 1); }));
  return [...by].map(([node, f]) => ({ node, files: [...f.keys()], counts: Object.fromEntries(f), conflict: f.size > 1 }));
}
/** choice: node -> index of the file that wins, or -1 to skip the node. A node with one file needs no choice (it applies unless skipped). -> the nodes still undecided */
export const unresolved = (table: NodeTableRow[], choice: Record<string, number>): string[] => table.filter(t => t.conflict && !(t.node in choice)).map(t => t.node);
/** applies the chosen files, node by node. -> { project, applied (rows), nodes, files: [indexes that contributed] } */
export function applyChoices(master: any, pkgs: DistPackage[], checks: CheckPackageResult[], choice: Record<string, number>): { project: any; applied: number; nodes: number; files: number[] } {
  const table = nodeTable(checks);
  const wins = (fi: number, node: string): boolean => (table.find(x => x.node === node)!.conflict ? choice[node] === fi : choice[node] !== -1);
  let cur = master, applied = 0; const nodes = new Set<string>(), files = new Set<number>();
  pkgs.forEach((pkg, fi) => {
    pkg.subs.forEach((sub: any, si: number) => {
      const rows = checks[fi].rows.filter(r => r.ok && r.si === si && wins(fi, r.node));
      if (!rows.length) return;
      cur = applyMerge(cur, sub, { rows }); applied += rows.length; rows.forEach(r => nodes.add(r.node)); files.add(fi);
    });
  });
  return { project: cur, applied, nodes: nodes.size, files: [...files] };
}
