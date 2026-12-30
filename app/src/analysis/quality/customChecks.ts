// Checks beyond the built-in set (PlanLab HCK-003, 006, 008). Pure; the caller stores the library and loads the projects.
//   HCK-003  tenant checks: an organisation's own metric definitions (the metrics.js language, validated field by field), kept per organisation
//            so one organisation's rules never reach another's run. They join a base scheme as ordinary metrics.
//   HCK-006  agentic review: each failing item gets a deterministic verdict, expected or real, with the reason, and a real one a proposed fix in the
//            agent's edit shape. The whole change set is applied to a copy and re-run: a fix that does not clear its flag is not offered as one.
//   HCK-008  run one scheme on many projects, one row each; a project that cannot be solved is a row with its error, never a silent gap.
import { solveCPM } from '../../engine/engine.js';
import { DEFAULT_SCHEME, validateFields, libraryByCode } from './metrics.ts';
import { runHealth } from '../../agent/dcma.js';
import { applyEdits } from '../../agent/agent.ts';

export interface TenantCheckDef {
  code: string;
  weight?: number;
  [key: string]: unknown;
}

export interface TenantCheckLib {
  orgs: Record<string, TenantCheckDef[]>;
}

export interface ValidationError {
  field: string;
  message: string;
}

export interface FlagEdit {
  activityId: string;
  activityName: string;
  field: string;
  before: unknown;
  after: unknown;
  relatedId: string;
  relatedName: string;
  linkType?: string;
  lag?: number;
}

export interface ReviewedFlag {
  check: string;
  title: string;
  id: string;
  name: string;
  verdict: 'expected' | 'real';
  reason: string;
  edit?: FlagEdit;
}

export interface ReviewFlagsResult {
  flags: ReviewedFlag[];
  changeSet: { edits: FlagEdit[]; label: string };
  verified: { before: number; after: number | null };
}

export interface ExplainFlagsResult {
  notes: Record<string, string>;
  error: string | null;
  unreadable: boolean;
  capped: number;
}

export interface PortfolioCheckRow {
  key: string;
  name: string;
  composite?: number | null;
  pass?: number;
  warn?: number;
  fail?: number;
  failing?: string[];
  error?: string;
}

// ------------------------------------------------------------------------------------------------ HCK-003 tenant checks
export const emptyTenantLib = (): TenantCheckLib => ({ orgs: {} });
export const tenantChecks = (lib: TenantCheckLib | null | undefined, org: string): TenantCheckDef[] => ((lib && lib.orgs && lib.orgs[org]) || []).filter(d => d && d.code);

/** Add or replace (same code) one check for an organisation. Returns { lib } or { errors: [{ field, message }] }. A code of the built-in library is refused. */
export function addTenantCheck(lib: TenantCheckLib, org: string, def: TenantCheckDef): { lib: TenantCheckLib } | { errors: ValidationError[] } {
  if (!org) return { errors: [{ field: 'org', message: 'an organisation is required' }] };
  const errors: ValidationError[] = validateFields(def);
  if (def && (libraryByCode as Map<string, unknown>).has(def.code)) errors.push({ field: 'code', message: def.code + ' is a built-in check' });
  if (errors.length) return { errors };
  const mine = tenantChecks(lib, org).filter(d => d.code !== def.code);
  return { lib: { orgs: { ...lib.orgs, [org]: [...mine, { ...def }] } } };
}
export const removeTenantCheck = (lib: TenantCheckLib, org: string, code: string): TenantCheckLib => ({ orgs: { ...lib.orgs, [org]: tenantChecks(lib, org).filter(d => d.code !== code) } });

/** The base scheme plus the organisation's checks, each as a metric with its own weight (default 1). */
export function schemeWithTenant(lib: TenantCheckLib, org: string, base: any = DEFAULT_SCHEME): any {
  const mine = tenantChecks(lib, org), keep = (base.custom || []).filter((c: any) => !mine.some(m => m.code === c.code));
  return { ...base, custom: [...keep, ...mine.map(d => ({ ...d }))], metrics: [...base.metrics.filter((m: any) => !mine.some(d => d.code === m.code)), ...mine.map(d => ({ code: d.code, weight: d.weight ?? 1 }))] };
}

// ------------------------------------------------------------------------------------------------ HCK-006 agentic review
const NAME_LONG = /(procure|deliver|lead\s*time|cur(e|ing)|permit|approval|fabricat|commission|warranty|mobili[sz]ation)/i;
const sinkOf = (project: any, cpm: any): any => { let best: any = null; for (const a of project.activities) if (a.kind !== 'LOE' && a.kind !== 'WBS' && (best == null || cpm.F[a.id] >= cpm.F[best.id])) best = a; return best; };

/** One failing item -> { verdict: 'expected' | 'real', reason, edit?: agent edit }. */
function judge(f: any, id: string, project: any, cpm: any, byId: Map<string, any>): { verdict: 'expected' | 'real'; reason: string; edit?: FlagEdit } {
  const a = byId.get(id); if (!a) return { verdict: 'real', reason: 'activity not found' };
  if (a.kind === 'LOE' || a.kind === 'WBS') return { verdict: 'expected', reason: 'level of effort or summary: not driven by logic' };
  const sink = sinkOf(project, cpm), first = project.activities.filter((x: any) => !(x.preds || []).length && x.kind !== 'LOE' && x.kind !== 'WBS');
  if (f.id === 'dcma-missing-logic' && !(a.preds || []).length) {
    if (first.length && a.id === first.slice().sort((p: any, q: any) => cpm.S[p.id] - cpm.S[q.id] || (p.id < q.id ? -1 : 1))[0].id && a.status !== 'Complete') return { verdict: 'expected', reason: 'the project start: nothing can drive it' };
    if (a.status === 'Complete') return { verdict: 'expected', reason: 'complete: its logic no longer drives anything' };
    // nearest finisher in the same WBS that ends on or before this activity starts, never one that already depends on it
    const down = new Set<string>(), st: string[] = [a.id]; while (st.length) { const x = st.pop()!; for (const b of project.activities) if ((b.preds || []).some((p: any) => p.id === x) && !down.has(b.id)) { down.add(b.id); st.push(b.id); } }
    const cand = project.activities.filter((b: any) => b.id !== a.id && b.wbs === a.wbs && b.kind !== 'LOE' && b.kind !== 'WBS' && !down.has(b.id) && cpm.F[b.id] <= cpm.S[a.id]).sort((p: any, q: any) => cpm.F[q.id] - cpm.F[p.id] || (p.id < q.id ? -1 : 1))[0];
    return cand ? { verdict: 'real', reason: 'no predecessor', edit: { activityId: a.id, activityName: a.name, field: 'add_predecessor', before: '', after: cand.id, relatedId: cand.id, relatedName: cand.name, linkType: 'FS', lag: 0 } }
      : { verdict: 'real', reason: 'no predecessor and no earlier activity in its WBS to tie to: the planner chooses' };
  }
  if (f.id === 'dcma-missing-successors' || f.id === 'dcma-missing-logic') { // strict DCMA 14 #1 also counts a missing successor
    if (sink && a.id === sink.id) return { verdict: 'expected', reason: 'the project finish: nothing follows it' };
    if (a.status === 'Complete') return { verdict: 'expected', reason: 'complete' };
    return sink && sink.id !== a.id
      ? { verdict: 'real', reason: 'dangling end: it can slip without moving the finish', edit: { activityId: sink.id, activityName: sink.name, field: 'add_predecessor', before: '', after: a.id, relatedId: a.id, relatedName: a.name, linkType: 'FS', lag: 0 } }
      : { verdict: 'real', reason: 'no successor' };
  }
  if (f.id === 'dcma-leads') {
    const link = (a.preds || []).find((p: any) => (p.lag || 0) < 0);
    return link ? { verdict: 'real', reason: 'lead of ' + link.lag + ' d on the link from ' + link.id, edit: { activityId: a.id, activityName: a.name, field: 'lag_before', before: link.lag, after: 0, relatedId: link.id, relatedName: (byId.get(link.id) || {}).name || link.id } } : { verdict: 'real', reason: 'lead' };
  }
  if (f.id === 'dcma-long-duration') return NAME_LONG.test(a.name || '') ? { verdict: 'expected', reason: 'a ' + a.dur + ' d duration is normal for ' + (a.name.match(NAME_LONG)[0].toLowerCase()) + ' work' } : { verdict: 'real', reason: a.dur + ' d with no reason in its name: split it or justify it' };
  return { verdict: 'real', reason: 'flagged by ' + f.title };
}

/** Review every failing item of the scheme's checks. -> { flags: [{ check, title, id, name, verdict, reason, edit? }], changeSet: { edits, label }, verified: { before, after } }
 *  `before` / `after` count the failing items of the checks that have a fix, before and after the whole change set is applied to a copy. */
export function reviewFlags(project: any, cpm: any, scheme?: any): ReviewFlagsResult {
  const findings = runHealth(project, cpm, scheme), byId = new Map<string, any>(project.activities.map((a: any) => [a.id, a])), flags: ReviewedFlag[] = [];
  for (const f of findings) {
    if (f.status === 'pass' || f.status === 'n/c' || f.status === 'info') continue;
    for (const id of f.ids || []) { const j = judge(f, id, project, cpm, byId); flags.push({ check: f.id, title: f.title, id, name: (byId.get(id) || {}).name || '', ...j }); }
  }
  const seen = new Set<string>(), edits: FlagEdit[] = [];
  for (const fl of flags) if (fl.edit) { const k = [fl.edit.activityId, fl.edit.field, fl.edit.relatedId].join('|'); if (!seen.has(k)) { seen.add(k); edits.push(fl.edit); } }
  const fixable = new Set(flags.filter(x => x.edit).map(x => x.check)), count = (fs: any[]): number => fs.filter(f => fixable.has(f.id)).reduce((n, f) => n + (f.ids || []).length, 0);
  let after: number | null = null;
  if (edits.length) { const p2 = applyEdits(project, edits), c2 = solveCPM(p2); after = c2 && c2.ok ? count(runHealth(p2, c2, scheme)) : null; }
  return { flags, changeSet: { edits, label: 'Review fixes (' + edits.length + ')' }, verified: { before: count(findings), after } };
}

// HCK-006 model wording. The model only words WHY a verdict holds, for the planner. Verdict, reason and change set stay the rule's: the
// answer is read as [{ n, text }] and every other field of it is ignored.
// 40 flags per call, one call after the other. ponytail: at most 10 calls (400 flags), the result says when that cut the list (`capped`);
// raise EXPLAIN_CALLS when a real review is longer.
const EXPLAIN_MAX = 40, EXPLAIN_CALLS = 10;
export const flagKey = (f: { check: string; id: string }): string => f.check + '|' + f.id;
/** The brief of one batch: the flags from..from + 39, numbered by their place in rv.flags (from + 1 ..). */
export function reviewBrief(project: any, rv: { flags: ReviewedFlag[] }, from = 0): string {
  const fix = (e?: FlagEdit): string => (e ? `; fix: ${e.field} on ${e.activityId} from ${e.before === '' ? 'none' : e.before} to ${e.after}` : '');
  return ['You review schedule health-check flags for a planner. Each flag below already has a verdict (expected = no defect, real = a defect) and a reason from fixed rules. Do not change a verdict. Do not invent a fix, a date or a number.',
    'For each flag write one or two plain sentences (at most 40 words): why the verdict holds on this activity and what it means for the schedule.',
    'Answer with JSON only: [{"n": <flag number>, "text": "<explanation>"}].',
    `Project: ${project.name || ''}, ${project.activities.length} activities.`, 'Flags:',
    ...rv.flags.slice(from, from + EXPLAIN_MAX).map((f, i) => `${from + i + 1}. ${f.title} | ${f.id} ${String(f.name).replace(/\s+/g, ' ')} | ${f.verdict} | ${f.reason}${fix(f.edit)}`)].join('\n');
}
/** ask(system, messages) -> { text } (modelStore.chat bound to the ready provider). One call per batch; a batch that fails or cannot be read
 *  keeps the notes of the others. -> { notes: { [flagKey]: text }, error (the last one), unreadable, capped: flags sent when the call cap cut the list, else 0 } */
export async function explainFlags(project: any, rv: { flags: ReviewedFlag[] }, ask: (system: string, messages: Array<{ role: string; content: string }>) => Promise<{ text?: string } | null | undefined>): Promise<ExplainFlagsResult> {
  const notes: Record<string, string> = {}, end = Math.min(rv.flags.length, EXPLAIN_MAX * EXPLAIN_CALLS); let error: string | null = null, unreadable = false;
  for (let from = 0; from < end; from += EXPLAIN_MAX) {
    let text = '', list: any = null;
    try { text = ((await ask(reviewBrief(project, rv, from), [{ role: 'user', content: 'Explain the flags.' }])) || {}).text || ''; }
    catch (e: any) { error = String((e && e.message) || e).slice(0, 120); continue; }
    const m = text.match(/\[[\s\S]*\]/);
    try { list = m && JSON.parse(m[0]); } catch { /* reported as unreadable */ }
    if (!Array.isArray(list)) { unreadable = true; continue; }
    for (const x of list) {
      const f = x && x.n > from && x.n <= from + EXPLAIN_MAX && rv.flags[x.n - 1], s = x && typeof x.text === 'string' ? x.text.trim().slice(0, 400) : '';
      if (f && s) notes[flagKey(f)] = s;
    }
  }
  return { notes, error, unreadable, capped: rv.flags.length > end ? end : 0 };
}

// ------------------------------------------------------------------------------------------------ HCK-008 portfolio run
/** items: [{ key, name, project }]. -> { rows: [{ key, name, composite, pass, warn, fail, error }], worst } */
export function runChecksAll(items: Array<{ key: string; name: string; project: any }>, scheme?: any): { rows: PortfolioCheckRow[]; worst: string | null } {
  const rows: PortfolioCheckRow[] = items.map(({ key, name, project }) => {
    try {
      const cpm = solveCPM(project);
      if (!cpm || !cpm.ok) return { key, name, error: (cpm && cpm.error) || 'schedule could not be solved' };
      const fs: any[] = runHealth(project, cpm, scheme), n = (s: string): number => fs.filter(f => f.status === s).length;
      const scored = fs.filter(f => ['pass', 'warn', 'fail'].includes(f.status)), w = scored.reduce((t, f) => t + (f.weight || 0), 0);
      const got = scored.reduce((t, f) => t + (f.weight || 0) * (f.status === 'pass' ? 1 : f.status === 'warn' ? 0.5 : 0), 0);
      return { key, name, composite: w ? Math.round(1000 * got / w) / 10 : null, pass: n('pass'), warn: n('warn'), fail: n('fail'), failing: fs.filter(f => f.status === 'fail').map(f => f.code) };
    } catch (e: any) { return { key, name, error: e.message }; }
  });
  const scoredRows = rows.filter(r => r.composite != null);
  return { rows, worst: scoredRows.length ? scoredRows.slice().sort((a, b) => (a.composite as number) - (b.composite as number))[0].key : null };
}
