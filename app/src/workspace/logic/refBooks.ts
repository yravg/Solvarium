// Corporate reference books (F70, SP-AB-16): a book of norms applied to the project as one audited, reversible step with a version diff. A book is
// { code, version, name, rules: [{ wbs?, id?, field: 'dur', op: 'mul' | 'add' | 'set', value, label? }] }: every rule selects activities (WBS path
// contains / id matches) and changes their duration by a factor, an amount or a norm. Rules apply in order, each to what the previous left. Pure.
export type RefBookOp = 'mul' | 'add' | 'set';

export interface RefBookRule {
  wbs?: string;
  id?: string;
  field: 'dur' | string;
  op: RefBookOp | string;
  value: number;
  label?: string;
  sourceKind?: 'benchmark' | 'benchmark_assumption' | 'default' | string;
  sourceNote?: string;
}

export interface RefBook {
  code: string;
  version?: string | number;
  name?: string;
  sourceKind?: 'benchmark' | 'benchmark_assumption' | 'default' | string;
  sourceNote?: string;
  rules: RefBookRule[];
}

export interface RefBookChange {
  id: string;
  field: 'dur';
  before: number;
  after: number;
  rule: string;
}

export interface RefBookApplyResult {
  project: any;
  changes: RefBookChange[];
  hash: [string, string];
  problems: string[];
}

export interface RefBookRuleDiff {
  added: RefBookRule[];
  removed: RefBookRule[];
  changed: Array<{ from: RefBookRule; to: RefBookRule }>;
}

const OPS: readonly string[] = ['mul', 'add', 'set'];

/** the plan gate: every rule must select something, name a known field and carry a number; -> [problems] (empty = passed) */
export function validateBook(book: any): string[] {
  const p: string[] = [];
  if (!book || typeof book !== 'object') return ['not a reference book'];
  if (!book.code) p.push('the book has no code');
  if (!Array.isArray(book.rules) || !book.rules.length) p.push('the book has no rules');
  (book.rules || []).forEach((r: any, i: number) => {
    if (!r.wbs && !r.id) p.push('rule ' + (i + 1) + ' selects nothing (wbs or id)');
    if (r.id) { try { new RegExp(r.id); } catch { p.push('rule ' + (i + 1) + ': id is not a valid pattern'); } }
    if (r.field !== 'dur') p.push('rule ' + (i + 1) + ': field must be dur');
    if (!OPS.includes(r.op)) p.push('rule ' + (i + 1) + ': op must be mul, add or set');
    if (typeof r.value !== 'number' || !isFinite(r.value)) p.push('rule ' + (i + 1) + ': value is not a number');
    if (r.op === 'mul' && r.value < 0) p.push('rule ' + (i + 1) + ': a factor cannot be negative');
  });
  return p;
}
export function parseBook(text: unknown): { book: any; problems: string[] } {
  try { const b = typeof text === 'string' ? JSON.parse(text) : text; return { book: b as RefBook, problems: validateBook(b) }; }
  catch (e: unknown) { return { book: null, problems: ['not valid JSON: ' + ((e && typeof e === 'object' && 'message' in e && (e as { message?: unknown }).message) || e)] }; }
}

const matches = (a: any, r: RefBookRule): boolean => (!r.wbs || (a.wbs || '').toLowerCase().includes(String(r.wbs).toLowerCase())) && (!r.id || new RegExp(r.id).test(a.id));
/** FNV-1a of what the book can change and the logic around it: the "result hash" of the audit record */
export function projectHash(project: any): string {
  const text = JSON.stringify(project.activities.map((a: any) => [a.id, a.name, a.dur, (a.preds || []).map((p: any) => [p.id, p.type || 'FS', p.lag || 0]), a.req || {}]));
  let h = 0x811c9dc5; for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}
/** apply the book: -> { project, changes: [{ id, field, before, after, rule }], hash: [before, after], problems } (nothing applied when the gate fails) */
export function applyBook(project: any, book: any): RefBookApplyResult {
  const problems = validateBook(book); if (problems.length) return { project, changes: [], hash: [projectHash(project), projectHash(project)], problems };
  const cur = new Map<string, number>(project.activities.map((a: any) => [a.id, a.dur])), first = new Map(cur), why = new Map<string, string>();
  book.rules.forEach((r: RefBookRule, i: number) => {
    for (const a of project.activities) {
      if (!matches(a, r) || !((first.get(a.id) ?? 0) > 0)) continue; // a milestone has no duration to change
      const v = cur.get(a.id) ?? 0, n = r.op === 'mul' ? v * r.value : r.op === 'add' ? v + r.value : r.value, d = Math.max(0, Math.round(n));
      if (d !== v) { cur.set(a.id, d); why.set(a.id, r.label || 'rule ' + (i + 1)); }
    }
  });
  const changes: RefBookChange[] = [...cur.entries()].filter(([id, d]) => d !== first.get(id)).map(([id, d]) => ({ id, field: 'dur', before: first.get(id)!, after: d, rule: why.get(id) || '' }));
  const out = { ...project, activities: project.activities.map((a: any) => (cur.get(a.id) !== a.dur ? { ...a, dur: cur.get(a.id) } : a)) };
  return { project: out, changes, hash: [projectHash(project), projectHash(out)], problems: [] };
}
/** the audit record kept with the project: ext.F70.audit */
export function auditRecord(list: any[] | null | undefined, { command, book, by = 'planner', at, changes, hash, before, after }: { command: string; book: RefBook; by?: string; at?: string; changes: RefBookChange[]; hash: [string, string]; before: any; after: any }): Record<string, any> {
  return { id: (list || []).reduce((m, x) => Math.max(m, x.id || 0), 0) + 1, command, book: book.code + ' v' + (book.version || '1'), by, at: at || new Date().toISOString().slice(0, 16).replace('T', ' '), changes: changes.length, hash, finish: [before, after], gate: 'passed' };
}

// ---------------------------------------------------------------- a new version of a book (F70 "Update ref book version")
/** the next version label: a number counts up ("3" -> "4"), anything else gets ".1" ("A" -> "A.1") */
export const nextVersion = (v: unknown): string => { const s = String(v == null || v === '' ? '1' : v); return /^\d+$/.test(s) ? String(+s + 1) : s + '.1'; };
const ruleKey = (r: RefBookRule): string => JSON.stringify([r.wbs || '', r.id || '', r.field, r.op]);
/** what changed between two versions of a book's rules: { added, removed, changed } (rules matched by what they select and do; a changed value is `changed`) */
export function diffRules(oldBook: RefBook, newBook: RefBook): RefBookRuleDiff {
  const a = new Map<string, RefBookRule>((oldBook.rules || []).map(r => [ruleKey(r), r])), b = new Map<string, RefBookRule>((newBook.rules || []).map(r => [ruleKey(r), r]));
  return { added: [...b.keys()].filter(k => !a.has(k)).map(k => b.get(k)!), removed: [...a.keys()].filter(k => !b.has(k)).map(k => a.get(k)!), changed: [...b.keys()].filter(k => a.has(k) && a.get(k)!.value !== b.get(k)!.value).map(k => ({ from: a.get(k)!, to: b.get(k)! })) };
}
/**
 * Store the edited book as a new version of the book with that code. A version not above the stored one is raised to the next one; the first version of a code is stored as given.
 * -> { ok, books (latest first, one per code), book (as stored), from, to, diff } or { ok: false, error } when the plan gate refuses the book. Nothing is applied to the project.
 */
export function updateBookVersion(books: any[] | null | undefined, book: any): { ok: true; book: RefBook & { version: string }; books: RefBook[]; from: string | null; to: string; diff: RefBookRuleDiff } | { ok: false; error: string } {
  const problems = validateBook(book); if (problems.length) return { ok: false, error: problems.join('; ') };
  const old = (books || []).find(b => b.code === book.code) || null;
  let version = String(book.version == null || book.version === '' ? '1' : book.version);
  if (old && !(/^\d+$/.test(version) && /^\d+$/.test(String(old.version ?? '')) ? +version > +String(old.version ?? '') : version !== String(old.version ?? ''))) version = nextVersion(old.version);
  const stored = { ...book, version };
  return { ok: true, book: stored, books: [stored, ...(books || []).filter(b => b.code !== book.code)], from: old ? String(old.version) : null, to: version, diff: old ? diffRules(old, stored) : { added: stored.rules, removed: [], changed: [] } };
}
