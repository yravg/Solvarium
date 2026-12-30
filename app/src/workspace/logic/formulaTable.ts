// Formula Table (Spider help: Formulas, Formulas Table, Formulas window, Formulas properties). A formula row is stored on the project (ext.F108.rows)
// and executed on the activity table: "Target = expression", "Target [Field, value] = expression" (only the rows where Field holds the value),
// "Target += / -= / *= / /= expression". The expression is the F49 formula language (formula.js); the Target is a user field of the activity table
// (F49), which fillPreview / fillApply write, or one of the writable standard fields of an activity (STD_TARGETS: Name, Duration, Volume, Priority;
// Duration must stay a whole number of working days >= 0). Assumptions: only the activity table is a target (the other tables need their own stores); a
// formula that reads its own target is allowed with the compound forms only (A += 5 is A = A + 5).
//   rowsOf(project)                        -> rows in table order
//   newRow(project, patch) / saveRow / removeRow / setGroup
//   groupsOf(rows)                         -> the group names (a group with no formula is gone)
//   parse(text)                            -> { ok, target, sel, op, expr, error }
//   preview(project, text, { ctx, ids })   -> { ok, rows: [{ id, name, before, after, error }], error }
//   execute(project, text, { ctx, ids })   -> { ok, project, changed, error }
//   executeGroup(project, group, opts)     -> runs the rows of a group in table order, stops at the first error
//   autoRun(project, trigger, ctx)         -> trigger 'sched' | 'cost' | 'perf': runs the rows flagged "Execute automatically"
import { extOf, fillPreview, fillApply, computeTable, saveField, STANDARD } from './userFields.js';

export const AUTO: Record<string, string> = { sched: 'afterSched', cost: 'afterCost', perf: 'afterPerf' };
const KEY = 'F108';
/** Standard activity fields a formula may write: the activity property, the user-field type its value is computed as, and the check on the result. */
export const STD_TARGETS: Record<string, { prop: string; type: string; bad: (v: any) => boolean }> = {
  Name: { prop: 'name', type: 'text', bad: (v: any) => String(v).trim() === '' },
  Duration: { prop: 'dur', type: 'number', bad: (v: any) => !Number.isInteger(+v) || +v < 0 },
  Volume: { prop: 'volume', type: 'number', bad: (v: any) => !Number.isFinite(+v) || +v < 0 },
  Priority: { prop: 'priority', type: 'number', bad: (v: any) => !Number.isFinite(+v) },
};
const TMP = '__fm';
const OPS: Record<string, (a: number, b: number) => number> = { '+=': (a, b) => a + b, '-=': (a, b) => a - b, '*=': (a, b) => a * b, '/=': (a, b) => a / b };

export const rowsOf = (project: any): any[] => (((project && project.ext) || {})[KEY] || {}).rows || [];
const put = (project: any, rows: any[]) => ({ ...project, ext: { ...(project.ext || {}), [KEY]: { rows } } });

export function newRow(project: any, patch: any = {}) {
  const rows = rowsOf(project), id = rows.reduce((m: number, r: any) => Math.max(m, r.id), 0) + 1;
  const row = { id, code: patch.code || 'F' + id, name: '', group: '', formula: '', notes: '', afterSched: false, afterCost: false, afterPerf: false, all: false, url: '', textColor: '', bgColor: '', ...patch };
  if (rows.some((r: any) => r.code === row.code)) return { ok: false, error: 'dup' };
  return { ok: true, row, project: put(project, [...rows, row]) };
}
export function saveRow(project: any, row: any) {
  const rows = rowsOf(project), old = rows.find((r: any) => r.id === row.id);
  if (!old) return { ok: false, error: 'unknown' };
  const next = { ...old, ...row };
  if (!String(next.code || '').trim()) return { ok: false, error: 'code' };
  if (rows.some((r: any) => r.id !== next.id && r.code === next.code)) return { ok: false, error: 'dup' };
  return { ok: true, project: put(project, rows.map((r: any) => (r.id === next.id ? next : r))) };
}
export const removeRow = (project: any, id: any) => put(project, rowsOf(project).filter((r: any) => r.id !== id));
/** Put formulas into a group (blank = out of every group). A group nobody uses is not listed any more. */
export const setGroup = (project: any, ids: any[], group: any) => put(project, rowsOf(project).map((r: any) => (ids.includes(r.id) ? { ...r, group: String(group || '').trim() } : r)));
export const groupsOf = (rows: any[]): string[] => [...new Set<string>(rows.map((r: any) => r.group).filter(Boolean))].sort((a, b) => a.localeCompare(b));

const unq = (s: any) => { s = String(s).trim(); return /^(".*"|'.*')$/.test(s) ? s.slice(1, -1) : s; };
const code = (s: any) => { s = String(s).trim(); return s.startsWith('{') && s.endsWith('}') ? s.slice(1, -1) : s; };
export function parse(text: any): { ok: false; error: string } | { ok: true; target: string; sel: { field: string; value: string } | null; op: string; expr: string } {
  const m = /^\s*(\{[^}]+\}|[A-Za-z_][\w.]*)\s*(?:\[([^\]]*)\])?\s*(\+\s*=|-\s*=|\*\s*=|\/\s*=|=)\s*([\s\S]+?)\s*$/.exec(String(text || ''));
  if (!m) return { ok: false, error: 'syntax' };
  const mod = m[2] == null ? null : m[2].split(/[;,]/).map(unq);
  if (mod && mod.length !== 2) return { ok: false, error: 'modifier' };
  return { ok: true, target: code(m[1]), sel: mod ? { field: mod[0], value: mod[1] } : null, op: m[3].replace(/\s+/g, ''), expr: m[4] };
}

export function preview(project: any, text: any, { ctx = {}, ids = null }: { ctx?: any; ids?: any[] | null } = {}) {
  const p = parse(text);
  if (!p.ok) return { ok: false, error: p.error, rows: [] };
  const ext = extOf(project);
  const std = STD_TARGETS[p.target];
  if (!std && !ext.fields.some((f: any) => f.code === p.target)) return { ok: false, error: 'target', rows: [] };
  let want: Set<any> | null = ids ? new Set(ids) : null;
  if (p.sel) {
    const sel = p.sel;
    const t = computeTable(project, ctx), known = [...STANDARD, ...ext.fields.map((f: any) => f.code)];
    if (!known.includes(sel.field)) return { ok: false, error: 'selector', rows: [] };
    const hit = project.activities.filter((a: any) => { const v = (t.values.get(a.id) || {})[sel.field]; const s = t.std.get(a.id) || {}; return String(v !== undefined ? v : s[sel.field]) === sel.value; }).map((a: any) => a.id);
    const prevWant = want;
    want = prevWant ? new Set(hit.filter((i: any) => prevWant.has(i))) : new Set(hit);
  }
  let r: any;
  if (std) { // the value is computed on a scratch user field; Before comes from the standard column, then the result is checked
    const tmp = saveField(project, { code: TMP, name: TMP, type: std.type }), t0 = computeTable(project, ctx);
    r = fillPreview(tmp, TMP, p.expr, want ? [...want] : null, ctx);
    if (r.ok) r = { ok: true, rows: r.rows.map((x: any) => ({ ...x, before: (t0.std.get(x.id) || {})[p.target] ?? '' })) };
  } else r = fillPreview(project, p.target, p.expr, want ? [...want] : null, ctx);
  if (!r.ok) return r;
  const chk = (rows: any[]) => (std ? rows.map((x: any) => (!x.error && x.after != null && std.bad(x.after) ? { ...x, after: null, error: 'not allowed for ' + p.target } : x)) : rows);
  if (p.op === '=') return { ok: true, rows: chk(r.rows) };
  const f = OPS[p.op];
  return { ok: true, rows: chk(r.rows.map((x: any) => {
    if (x.error || x.after == null) return x;
    const a = +x.before || 0, b = +x.after;
    if (!Number.isFinite(b)) return { ...x, after: null, error: 'not a number' };
    const v = f(a, b);
    return Number.isFinite(v) ? { ...x, after: v } : { ...x, after: null, error: 'not a number' };
  })) };
}
export function execute(project: any, text: any, opts: any = {}) {
  const r = preview(project, text, opts);
  if (!r.ok) return { ok: false, error: r.error };
  const bad = r.rows.find((x: any) => x.error);
  if (bad) return { ok: false, error: bad.id + ': ' + bad.error };
  const p = parse(text);
  if (!p.ok) return { ok: false, error: p.error };
  const changed = r.rows.filter((x: any) => String(x.before) !== String(x.after)).length;
  const std = STD_TARGETS[p.target];
  if (std) {
    const by = new Map<any, any>(r.rows.map((x: any) => [x.id, x.after]));
    return { ok: true, project: { ...project, activities: project.activities.map((a: any) => (by.has(a.id) ? { ...a, [std.prop]: std.type === 'number' ? +by.get(a.id) : String(by.get(a.id)) } : a)) }, changed };
  }
  return { ok: true, project: fillApply(project, p.target, r.rows), changed };
}
function runRows(project: any, rows: any[], opts: any) {
  let q = project, changed = 0;
  for (const r of rows) {
    const e = execute(q, r.formula, { ...opts, ids: r.all ? null : opts.visible || null });
    if (!e.ok) return { ok: false, error: r.code + ': ' + e.error, project: q, changed, failed: r.id };
    q = e.project; changed += e.changed!;
  }
  return { ok: true, project: q, changed };
}
export const executeGroup = (project: any, group: any, opts: any = {}) => runRows(project, rowsOf(project).filter((r: any) => (group ? r.group === group : true) && r.formula), opts);
export function autoRun(project: any, trigger: string, ctx: any = {}) {
  const flag = AUTO[trigger], rows = rowsOf(project).filter((r: any) => r[flag] && r.formula);
  return rows.length ? runRows(project, rows, { ctx }) : { ok: true, project, changed: 0 };
}
