// F27 Glossary: the 30 terms a planner meets coming from Spider, with the Classic Layout and MS Project word, SchedMate's own name and payload field, how sure the mapping is
// (evidence DOC documented / INF inferred / RUN measured, from the Spider PRD) and whether SchedMate has it yet. Pure data and helpers; the words that explain each row are
// i18n keys ws.f27.n_<id> (English + Indonesian). Locked terms (Data Date, TF, WBS, LOE, FS ...) come from i18n/glossary.js and stay English in every locale.
import { GLOSSARY } from '../../i18n/glossary.ts';

export type TermEvidence = 'DOC' | 'INF' | 'RUN';
export type TermStatus = 'built' | 'partial' | 'na';

export interface GlossaryTerm {
  id: string;
  spider: string;
  p6: string | null;
  msp: string | null;
  sm: string | null;
  field: string | null;
  ev: TermEvidence | null;
  status: TermStatus;
  story: string | null;
}

export interface GlossaryCounts {
  all: number;
  built: number;
  partial: number;
  na: number;
  DOC: number;
  INF: number;
  RUN: number;
  [k: string]: number;
}

export interface ConstraintExamples {
  snet: { id: string; name: string; day: number } | null;
  fnlt: { id: string; name: string; day: number; tf: number | null } | null;
  target: { wd: number; makespan: number | null; margin: number | null } | null;
}

// T(id, spider, p6, msp, sm, field, ev, status, story): sm / field null = SchedMate has no such thing; story = the story that would build it
const T = (id: string, spider: string, p6: string | null, msp: string | null, sm: string | null, field: string | null, ev: TermEvidence | null, status: TermStatus, story?: string): GlossaryTerm => ({ id, spider, p6, msp, sm, field, ev, status, story: story || null });
export const TERMS: any[] = [
  T('phase', 'Phase', 'WBS node / summary', 'Summary task', 'WBS node (phase row)', 'activity.wbs', 'DOC', 'partial'),
  T('duration', 'Activity · Duration', 'Task, fixed duration', 'Fixed-duration task', 'Activity', 'dur (working days)', 'INF', 'built'),
  T('productivity_act', 'Activity · Productivity', 'Rate-driven task', null, null, null, null, 'na', 'SP-05-43'),
  T('hammock', 'Hammock', 'Level of effort', null, 'Level of effort (LOE)', "kind: 'LOE'", 'DOC', 'partial'),
  T('milestone', 'Milestone', 'Start / finish milestone', 'Milestone', 'Milestone', 'dur 0', null, 'built'),
  T('switch', 'Switch', null, null, null, null, null, 'na', 'SP-05-46'),
  T('trigger', 'Trigger', null, null, null, null, null, 'na', 'SP-05-47'),
  T('volume', 'Volume, Unit of vol', 'Quantity (UDF)', null, null, null, null, 'na', 'SP-01-07'),
  T('productivity', 'Productivity (assignment)', 'Production rate', null, null, null, null, 'na', 'SP-07-10'),
  T('load', 'Workload (Load)', 'Units / time %', 'Units %', 'Units per day', 'req[resId]', null, 'partial'),
  T('crew', 'Multi-resource', 'Crew (team)', null, 'Crew', 'req[resId] = N', null, 'partial'),
  T('skill', 'Resource skill', 'Role', 'Generic resource', 'Skill', 'domain.skills', 'DOC', 'partial'),
  T('team', 'Team', null, null, null, null, null, 'na', 'SP-07-11'),
  T('reserve', 'Reserve (float)', 'Float', 'Slack', 'Total float (TF)', 'TF = LS − ES', 'DOC', 'partial'),
  T('start_net', 'Start [NET]', 'Start on or after', 'Start no earlier than', 'Start no earlier than', 'cstr SNET', 'DOC', 'built'),
  T('finish_nlt', 'Finish [NLT]', 'Finish on or before', 'Finish no later than', 'Finish no later than (soft)', 'cstr FNLT', 'DOC', 'built'),
  T('data_date', 'Data date (CurTime)', 'Data date', 'Status date', 'Data Date', 'project.dataDate', null, 'built'),
  T('target', 'Target finish (DirTime)', 'Must finish by', 'Deadline', 'Target finish', 'deadlineWd', null, 'built'),
  T('cost_comp', 'Cost component', 'Cost account', 'Cost resource', 'Day rate · crash cost', 'resource.rate', 'RUN', 'partial'),
  T('cost_centre', 'Cost centre', 'Cost account roll-up', null, null, null, null, 'na', 'SP-08-04'),
  T('material', 'Material', 'Material resource', 'Material resource', null, null, null, 'na', 'SP-07-13'),
  T('perf_input', 'Performance Input', 'Update progress', 'Update tasks', 'Progress update', 'status, remain', 'RUN', 'partial'),
  T('perf_archive', 'Performance archive', 'Past period performance', 'Timephased actuals', 'Update N (saved version)', 'versions store', null, 'partial'),
  T('version', 'Version (CODE.VER)', 'Baseline / copy', 'Saved baseline', 'Update N + data date', 'store version', 'DOC', 'built'),
  T('structure', 'Structure (WBS/OBS…)', 'WBS, codes', 'Outline codes', 'WBS + activity codes', 'wbs, codes', 'DOC', 'partial'),
  T('layout', 'Layout (configuration)', 'Layout', 'View + table + filter', 'Layout', 'gantt.layout', null, 'built'),
  T('refbook', 'Reference book', 'Global data / norms', null, null, null, null, 'na', 'SP-13-02'),
  T('fragnet', 'Fragnet', 'Fragnet', 'Template subproject', 'Fragnet (TIA)', 'forensics/tia.ts', 'RUN', 'partial'),
  T('rcp', 'Resource Critical Path', 'Longest path (levelled)', null, 'Longest path (RCS)', 'airlCritical', 'DOC', 'built'),
  T('success_prob', 'Success probability trend', null, null, null, null, null, 'na', 'SP-09-07'),
];
export const STATUSES: readonly TermStatus[] = ['built', 'partial', 'na'];
export const noteKey = (id: string): string => 'ws.f27.n_' + id;

export function counts(rows: GlossaryTerm[] = TERMS): GlossaryCounts {
  const c: GlossaryCounts = { all: rows.length, built: 0, partial: 0, na: 0, DOC: 0, INF: 0, RUN: 0 };
  rows.forEach(r => { c[r.status]++; if (r.ev) c[r.ev]++; });
  return c;
}
/** status and evidence are exact filters; q matches any word of the row (Spider, P6, MSP, SchedMate, field), case-insensitive */
export function filterTerms({ status = null, ev = null, q = '' }: { status?: TermStatus | null; ev?: TermEvidence | null; q?: string } = {}, rows: GlossaryTerm[] = TERMS): GlossaryTerm[] {
  const s = String(q || '').trim().toLowerCase();
  return rows.filter(r => (!status || r.status === status) && (!ev || r.ev === ev) &&
    (!s || [r.spider, r.p6, r.msp, r.sm, r.field, r.story].some(x => x && String(x).toLowerCase().includes(s))));
}
/** the locked terms the page lists first, the rest counted: { shown, more, total } */
export const lockedTerms = (shown: string[] = ['Data Date', 'TF', 'WBS', 'LOE', 'FS', 'SS', 'FF', 'SF']): { shown: string[]; more: number; total: number } => ({ shown, more: GLOSSARY.length - shown.length, total: GLOSSARY.length });

// P6 constraint codes as they appear in an XER (task.cstr_type) and the SchedMate constraint each becomes
export const P6_CONSTRAINTS: Array<[string, string, string]> = [
  ['CS_MSOA', 'SNET', 'start_on_or_after'], ['CS_MSOB', 'SNLT', 'start_on_or_before'], ['CS_MEOA', 'FNET', 'finish_on_or_after'],
  ['CS_MEOB', 'FNLT', 'finish_on_or_before'], ['CS_MSO', 'SO', 'start_on'], ['CS_MEO', 'FO', 'finish_on'],
  ['CS_MANDSTART', 'MSO', 'mandatory_start'], ['CS_MANDFIN', 'MFO', 'mandatory_finish'], ['CS_ALAP', 'ALAP', 'as_late_as_possible'],
];

// one SchedMate name per concept: the same word in the UI, the agent and the exports (SP-AD-02)
export const ONE_NAME: Array<[string, string, string]> = [
  ['Reserve', 'Total float (TF)', 'one_reserve'], ['Hammock', 'Level of effort (LOE)', 'one_hammock'], ['Phase', 'WBS node', 'one_phase'],
  ['Resource skill', 'Skill', ''], ['Multi-resource', 'Crew', ''], ['Performance Input', 'Progress update', ''], ['Version', 'Update N + data date', ''],
];

// import warnings: the Spider word they quote -> the glossary row that explains it (and the P6 word next to it)
const DPH_TERM: Record<string, string> = { Hammock: 'hammock', Switch: 'switch', Trigger: 'trigger', Productivity: 'productivity_act', Duration: 'duration', Milestone: 'milestone' };
const WORD_TERM: ReadonlyArray<readonly [RegExp, string]> = [[/StartDir/i, 'start_net'], [/FinDir/i, 'finish_nlt'], [/DirTime/i, 'target'], [/CurTime/i, 'data_date'], [/VolPlan|VolDone/i, 'volume']];
/** the row a warning is about: DPH=<kind>, a field name, or a Spider term quoted in full. null when none. */
export function explainWarning(text: unknown, rows: GlossaryTerm[] = TERMS): GlossaryTerm | null {
  const s = String(text || '');
  const m = /DPH\s*=\s*(\w+)/.exec(s);
  if (m && DPH_TERM[m[1]]) return rows.find(r => r.id === DPH_TERM[m[1]]) || null;
  for (const [re, id] of WORD_TERM) if (re.test(s)) return rows.find(r => r.id === id) || null;
  const low = s.toLowerCase();
  // the full Spider name, or the part before its bracket ('Reserve (float)' -> 'Reserve'); short names would match everything
  const names = (r: GlossaryTerm): string[] => [r.spider, r.spider.split(' (')[0]].filter(x => x.length >= 5).map(x => x.toLowerCase());
  const hits = rows.map(r => ({ r, n: Math.max(0, ...names(r).filter(x => low.includes(x)).map(x => x.length)) })).filter(h => h.n).sort((a, b) => b.n - a.n);
  return hits.length ? hits[0].r : null;
}

// What this project says about constraints: the first Start [NET] and Finish [NLT] carried by an activity (with the total float the CPM gives it) and the target finish.
// cpm = the day-grid CPM ({ TF, makespanWd }). Days are the engine's working-day indexes.
const cstrs = (a: any): any[] => [a.cstr, a.cstr2].filter(c => c && c.type);
export function constraintExamples(project: any, cpm?: any): ConstraintExamples {
  const out: ConstraintExamples = { snet: null, fnlt: null, target: null };
  for (const a of (project && project.activities) || []) for (const c of cstrs(a)) {
    if (c.type === 'SNET' && !out.snet) out.snet = { id: a.id, name: a.name, day: c.day };
    if (c.type === 'FNLT' && !out.fnlt) out.fnlt = { id: a.id, name: a.name, day: c.day, tf: cpm && cpm.TF ? cpm.TF[a.id] : null };
  }
  if (project && project.deadlineWd != null) out.target = { wd: project.deadlineWd, makespan: cpm ? cpm.makespanWd : null, margin: cpm && cpm.makespanWd != null ? project.deadlineWd - cpm.makespanWd : null };
  return out;
}

/** the glossary as Markdown (the page's export) */
export function glossaryMarkdown(rows: GlossaryTerm[] = TERMS): string {
  const cell = (x: unknown): string => (x == null || x === '' ? '-' : String(x).replace(/\|/g, '/'));
  const c = counts(rows);
  return ['# Glossary: Spider, Classic Layout, MS Project and Solvarium', '', `${c.all} terms: ${c.built} built, ${c.partial} partial, ${c.na} not available.`, '',
    '| Spider term | P6 | MSP | Solvarium | Payload field | Evidence | Status |', '|---|---|---|---|---|---|---|',
    ...rows.map(r => '| ' + [r.spider, r.p6, r.msp, r.sm || 'not available', r.field, r.ev, r.status === 'na' ? 'not available ' + r.story : r.status].map(cell).join(' | ') + ' |')].join('\n');
}
