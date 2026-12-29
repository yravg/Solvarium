import { engineApi } from '../../engine/engineApi.js';
import { assignActivityCode, getActivityCodeValue, getResponsibleOf, listCodeTypes, type ProjectWithCodes } from '../codes/activityCodes.ts';

export type GlobalChangeSubject = 'activities' | 'assignments' | 'expenses';
export type GlobalChangeFieldKind = 'text' | 'num' | 'day';
export type GlobalChangeMatchMode = 'all' | 'any';

export interface GlobalChangeFieldDef {
  id: string;
  label: string;
  kind: GlobalChangeFieldKind;
}

export interface GlobalChangeConditionRow {
  field: string;
  op: string;
  value: string | number;
}

export interface GlobalChangeAssignRow {
  field: string;
  op: string;
  value: string | number;
}

export interface GlobalChangeSpec {
  id: string;
  name: string;
  subject: GlobalChangeSubject;
  matchMode: GlobalChangeMatchMode;
  ifRows: GlobalChangeConditionRow[];
  thenRows: GlobalChangeAssignRow[];
  elseRows: GlobalChangeAssignRow[];
}

export interface GlobalChangeContext {
  dataDate?: number;
  projectStart?: number;
  projectFinish?: number;
  cpm?: { ES?: Record<string, number>; EF?: Record<string, number>; TF?: Record<string, number>; FF?: Record<string, number> };
  S?: Record<string, number>;
  F?: Record<string, number>;
}

export interface GlobalChangeDiffRow {
  itemId: string;
  itemLabel: string;
  actId?: string;
  resId?: string;
  expIdx?: number;
  field: string;
  fieldLabel: string;
  oldVal: unknown;
  newVal: unknown;
  status: 'ok' | 'warning' | 'error';
  reason: string;
  branch: 'then' | 'else';
}

export interface GlobalChangeReport {
  ok: boolean;
  subject: GlobalChangeSubject;
  evaluated: number;
  diffs: GlobalChangeDiffRow[];
  okCount: number;
  warnCount: number;
  errCount: number;
}

export interface GlobalChangeProject {
  activities?: Array<Record<string, unknown> & { id: string }>;
  resources?: Array<{ id: string; rate?: number; [k: string]: unknown }>;
  dataDate?: number;
  ext?: Record<string, unknown>;
  [k: string]: unknown;
}

export interface GlobalChangeCommitResult {
  ok: boolean;
  project: GlobalChangeProject;
  applied: number;
  warnings: number;
  errors: number;
  report: GlobalChangeReport;
}

interface CollectedItem {
  itemId: string;
  itemLabel: string;
  actId?: string;
  resId?: string;
  expIdx?: number;
  raw: Record<string, unknown>;
}

export const GC_SUBJECTS: Array<{ id: GlobalChangeSubject; label: string }> = [
  { id: 'activities', label: 'Activities' },
  { id: 'assignments', label: 'Resource Assignments' },
  { id: 'expenses', label: 'Project Expenses' },
];

export const GC_OPERATORS: Array<{ id: string; label: string }> = [
  { id: 'eq', label: 'equals' },
  { id: 'neq', label: 'is not equal to' },
  { id: 'lt', label: 'is less than' },
  { id: 'lte', label: 'is less than or equals' },
  { id: 'gt', label: 'is greater than' },
  { id: 'gte', label: 'is greater than or equals' },
  { id: 'contains', label: 'contains' },
  { id: 'startsWith', label: 'starts with' },
];

export const GC_FIELDS: Record<GlobalChangeSubject, GlobalChangeFieldDef[]> = {
  activities: [
    { id: 'status', label: 'Activity Status', kind: 'text' },
    { id: 'dur', label: 'Original Duration', kind: 'num' },
    { id: 'remDur', label: 'Remaining Duration', kind: 'num' },
    { id: 'tf', label: 'Total Float', kind: 'num' },
    { id: 'ff', label: 'Free Float', kind: 'num' },
    { id: 'start', label: 'Start', kind: 'day' },
    { id: 'finish', label: 'Finish', kind: 'day' },
    { id: 'calendar', label: 'Calendar', kind: 'text' },
    { id: 'wbs', label: 'WBS', kind: 'text' },
    { id: 'name', label: 'Activity Name', kind: 'text' },
    { id: 'pct', label: '% Complete', kind: 'num' },
    { id: 'responsible', label: 'Responsible / Contractor', kind: 'text' },
    { id: 'type', label: 'Activity Type', kind: 'text' },
    { id: 'udf:Risk Flag', label: 'UDF: Risk Flag', kind: 'text' },
    { id: 'udf:Notes', label: 'UDF: Notes', kind: 'text' },
    { id: 'code:Phase', label: 'Code: Phase', kind: 'text' },
  ],
  assignments: [
    { id: 'resource', label: 'Resource ID', kind: 'text' },
    { id: 'units', label: 'Units / Day', kind: 'num' },
    { id: 'budgetUnits', label: 'Budgeted Units', kind: 'num' },
    { id: 'remUnits', label: 'Remaining Units', kind: 'num' },
    { id: 'actualUnits', label: 'Actual Units', kind: 'num' },
    { id: 'rate', label: 'Price / Unit', kind: 'num' },
  ],
  expenses: [
    { id: 'name', label: 'Expense Item', kind: 'text' },
    { id: 'category', label: 'Category', kind: 'text' },
    { id: 'budgetCost', label: 'Budgeted Cost', kind: 'num' },
    { id: 'actualCost', label: 'Actual Cost', kind: 'num' },
    { id: 'remCost', label: 'Remaining Cost', kind: 'num' },
  ],
};

export const DEFAULT_GC_SPECS: GlobalChangeSpec[] = [
  {
    id: 'gc-night-tiein',
    name: 'Shift Unstarted Night-Tie-In Calendar & Flag Critical Risk',
    subject: 'activities',
    matchMode: 'all',
    ifRows: [
      { field: 'status', op: 'eq', value: 'Not Started' },
      { field: 'tf', op: 'lte', value: '0' },
      { field: 'start', op: 'lte', value: 'DD+3W' },
    ],
    thenRows: [
      { field: 'calendar', op: '=', value: '6D-10H + Night Tie-In' },
      { field: 'udf:Risk Flag', op: '=', value: 'Critical Lookahead' },
    ],
    elseRows: [
      { field: 'udf:Risk Flag', op: '=', value: 'Standard' },
    ],
  },
  {
    id: 'gc-near-crit-flag',
    name: 'Flag Near-Critical Activities (TF <= 5d)',
    subject: 'activities',
    matchMode: 'all',
    ifRows: [
      { field: 'tf', op: 'lte', value: '5' },
      { field: 'status', op: 'neq', value: 'Complete' },
    ],
    thenRows: [
      { field: 'udf:Risk Flag', op: '=', value: 'Near Critical' },
    ],
    elseRows: [],
  },
  {
    id: 'gc-dur-buffer',
    name: 'Add 10% Remaining Duration Buffer to Unstarted Tasks',
    subject: 'activities',
    matchMode: 'all',
    ifRows: [
      { field: 'status', op: 'eq', value: 'Not Started' },
    ],
    thenRows: [
      { field: 'dur', op: '*', value: '1.1' },
    ],
    elseRows: [],
  },
];

export function resolveRelativeDay(raw: unknown, ctx: GlobalChangeContext = {}): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  const s = String(raw == null ? '' : raw).trim().toUpperCase();
  if (!s) return null;
  const dd = typeof ctx.dataDate === 'number' && Number.isFinite(ctx.dataDate) ? ctx.dataDate : 0;
  const ps = typeof ctx.projectStart === 'number' && Number.isFinite(ctx.projectStart) ? ctx.projectStart : 0;
  const pf = typeof ctx.projectFinish === 'number' && Number.isFinite(ctx.projectFinish) ? ctx.projectFinish : dd;
  const m = s.match(/^(DD|PS|PF)(?:\s*([+-])\s*(\d+(?:\.\d+)?)\s*([DWM]?))?$/);
  if (m) {
    const base = m[1] === 'DD' ? dd : m[1] === 'PS' ? ps : pf;
    if (!m[2]) return base;
    const sign = m[2] === '-' ? -1 : 1;
    const n = parseFloat(m[3]);
    const unit = m[4] || 'D';
    const mult = unit === 'W' ? 7 : unit === 'M' ? 30 : 1;
    return base + sign * n * mult;
  }
  const numMatch = s.match(/^([+-]?\d+(?:\.\d+)?)\s*D?$/);
  if (numMatch) return parseFloat(numMatch[1]);
  return null;
}

export function getActivityFieldsForProject(project: GlobalChangeProject | null | undefined): GlobalChangeFieldDef[] {
  const base = GC_FIELDS.activities.slice();
  const seen = new Set(base.map((f) => f.id));
  for (const ct of listCodeTypes(project as ProjectWithCodes)) {
    const id = `code:${ct.name}`;
    if (!seen.has(id)) {
      seen.add(id);
      base.push({ id, label: `Code: ${ct.name}`, kind: 'text' });
    }
  }
  return base;
}

function statusOf(act: Record<string, unknown>): string {
  const pctRaw = act.pctComplete ?? act.percentComplete ?? act.pct;
  const pct = Number.isFinite(Number(pctRaw)) ? Number(pctRaw) : 0;
  if (act.status === 'Complete' || act.status === 'TK_Complete' || pct >= 100 || act.actualFinish != null) return 'Complete';
  if (act.status === 'In Progress' || act.status === 'Active' || act.status === 'TK_Active' || pct > 0 || act.actualStart != null) return 'In Progress';
  return 'Not Started';
}

function isMilestone(act: Record<string, unknown>): boolean {
  const t = String(act.type || act.taskType || '').toLowerCase();
  return t.includes('mile') || t === 'tt_mile' || t === 'tt_finmile' || (Number(act.dur) === 0 && (act.milestone === true || t !== ''));
}

function readActField(act: Record<string, unknown>, field: string, ctx: GlobalChangeContext, project?: GlobalChangeProject | null): unknown {
  const cpm = ctx.cpm || {};
  const S = ctx.S || cpm.ES || {};
  const F = ctx.F || cpm.EF || {};
  const TF = cpm.TF || {};
  const FF = cpm.FF || {};
  const id = String(act.id);
  const pctRaw = act.pctComplete ?? act.percentComplete ?? act.pct;
  const pctVal = Number.isFinite(Number(pctRaw)) ? Number(pctRaw) : (act.status === 'Complete' || act.actualFinish != null ? 100 : 0);
  if (field === 'status') return statusOf(act);
  if (field === 'dur') return Number(act.dur) || 0;
  if (field === 'remDur') return act.remDur != null ? Number(act.remDur) : (act.remain != null ? Number(act.remain) : Math.max(0, Math.round((Number(act.dur) || 0) * (1 - pctVal / 100))));
  if (field === 'tf') return Number.isFinite(TF[id]) ? TF[id] : (typeof act.tf === 'number' && Number.isFinite(act.tf) ? act.tf : 0);
  if (field === 'ff') return Number.isFinite(FF[id]) ? FF[id] : (typeof act.ff === 'number' && Number.isFinite(act.ff) ? act.ff : 0);
  if (field === 'start') return Number.isFinite(S[id]) ? S[id] : (typeof act.es === 'number' && Number.isFinite(act.es) ? act.es : 0);
  if (field === 'finish') return Number.isFinite(F[id]) ? F[id] : ((Number.isFinite(S[id]) ? S[id] : 0) + (Number(act.dur) || 0));
  if (field === 'calendar') return String(act.cal || act.calendar || (project && (project as Record<string, unknown>).defaultCal) || 'wd5');
  if (field === 'wbs') return String(act.wbs || '');
  if (field === 'name') return String(act.name || '');
  if (field === 'pct') return pctVal;
  if (field === 'responsible') return getResponsibleOf(project as ProjectWithCodes, act as { id: string });
  if (field === 'type') return String(act.type || act.taskType || 'Task Dependent');
  if (field.startsWith('udf:')) {
    const k = field.slice(4);
    const udf = act.udf as Record<string, unknown> | undefined;
    return udf && udf[k] != null ? String(udf[k]) : '';
  }
  if (field.startsWith('code:')) {
    const k = field.slice(5);
    return getActivityCodeValue(project as ProjectWithCodes, act as { id: string }, k);
  }
  return act[field] != null ? act[field] : '';
}

function fieldMeta(subject: GlobalChangeSubject, fieldId: string): GlobalChangeFieldDef {
  const list = GC_FIELDS[subject] || [];
  const hit = list.find((f) => f.id === fieldId);
  if (hit) return hit;
  if (subject === 'activities' && fieldId.startsWith('code:')) {
    return { id: fieldId, label: `Code: ${fieldId.slice(5)}`, kind: 'text' };
  }
  if (subject === 'activities' && fieldId.startsWith('udf:')) {
    return { id: fieldId, label: `UDF: ${fieldId.slice(4)}`, kind: 'text' };
  }
  return { id: fieldId, label: fieldId, kind: 'text' };
}

function compareVal(actual: unknown, op: string, rawTarget: unknown, kind: GlobalChangeFieldKind, ctx: GlobalChangeContext): boolean {
  if (kind === 'day' || kind === 'num') {
    const a = Number(actual);
    const b = resolveRelativeDay(rawTarget, ctx);
    if (!Number.isFinite(a) || b == null || !Number.isFinite(b)) return false;
    if (op === 'eq') return Math.abs(a - b) < 1e-6;
    if (op === 'neq') return Math.abs(a - b) >= 1e-6;
    if (op === 'lt') return a < b;
    if (op === 'lte') return a <= b;
    if (op === 'gt') return a > b;
    if (op === 'gte') return a >= b;
    return false;
  }
  const a = String(actual == null ? '' : actual).trim().toLowerCase();
  const b = String(rawTarget == null ? '' : rawTarget).trim().toLowerCase();
  if (op === 'eq') return a === b;
  if (op === 'neq') return a !== b;
  if (op === 'contains') return a.includes(b);
  if (op === 'startsWith') return a.startsWith(b);
  if (op === 'lt') return a < b;
  if (op === 'lte') return a <= b;
  if (op === 'gt') return a > b;
  if (op === 'gte') return a >= b;
  return false;
}

function computeNextVal(curVal: unknown, assignRow: GlobalChangeAssignRow, kind: GlobalChangeFieldKind, ctx: GlobalChangeContext): { ok: true; value: number | string } | { ok: false; error: string } {
  const op = assignRow.op || '=';
  const raw = assignRow.value;
  if (kind === 'num' || kind === 'day') {
    const cur = Number(curVal) || 0;
    const rhs = resolveRelativeDay(raw, ctx);
    if (rhs == null || !Number.isFinite(rhs)) return { ok: false, error: 'Invalid numeric value' };
    if (op === '=') return { ok: true, value: Math.round(rhs * 100) / 100 };
    if (op === '+') return { ok: true, value: Math.round((cur + rhs) * 100) / 100 };
    if (op === '-') return { ok: true, value: Math.max(0, Math.round((cur - rhs) * 100) / 100) };
    if (op === '*') return { ok: true, value: Math.round(cur * rhs * 100) / 100 };
    if (op === '/') {
      if (Math.abs(rhs) < 1e-9) return { ok: false, error: 'Division by zero' };
      return { ok: true, value: Math.round((cur / rhs) * 100) / 100 };
    }
  }
  return { ok: true, value: String(raw == null ? '' : raw) };
}

function collectItems(project: GlobalChangeProject | null | undefined, subject: GlobalChangeSubject): CollectedItem[] {
  const acts = (project && project.activities) || [];
  if (subject === 'activities') return acts.map((a) => ({ itemId: a.id, itemLabel: String(a.name || a.id), raw: a }));
  if (subject === 'assignments') {
    const out: CollectedItem[] = [];
    for (const a of acts) {
      const req = (a.req as Record<string, unknown> | undefined) || {};
      for (const [rid, units] of Object.entries(req)) {
        out.push({
          itemId: `${a.id}:${rid}`,
          itemLabel: `${a.id} / ${rid}`,
          actId: a.id,
          resId: rid,
          raw: {
            resource: rid,
            units: Number(units) || 0,
            budgetUnits: (Number(units) || 0) * (Number(a.dur) || 0),
            remUnits: (Number(units) || 0) * Math.max(0, Number(a.dur) || 0),
            actualUnits: 0,
            rate: Number(((project?.resources || []).find((r) => r.id === rid) || {}).rate) || 0,
          },
        });
      }
    }
    return out;
  }
  const exps: CollectedItem[] = [];
  for (const a of acts) {
    const expenses = (a.expenses as Array<Record<string, unknown>> | undefined) || [];
    for (let i = 0; i < expenses.length; i++) {
      const e = expenses[i];
      exps.push({ itemId: `${a.id}#${i}`, itemLabel: `${a.id}: ${e.name || 'Expense'}`, actId: a.id, expIdx: i, raw: e });
    }
  }
  return exps;
}

export function readGlobalChangeSpecs(project: GlobalChangeProject | null | undefined): GlobalChangeSpec[] {
  const gcExt = project && project.ext && (project.ext.p6GlobalChange as { specs?: GlobalChangeSpec[] } | undefined);
  const saved = gcExt && Array.isArray(gcExt.specs) ? gcExt.specs : [];
  return saved.length ? saved : DEFAULT_GC_SPECS.map((s) => ({ ...s, ifRows: s.ifRows.map((r) => ({ ...r })), thenRows: s.thenRows.map((r) => ({ ...r })), elseRows: s.elseRows.map((r) => ({ ...r })) }));
}

export function saveGlobalChangeSpecs(project: GlobalChangeProject, specs: GlobalChangeSpec[]): GlobalChangeProject {
  const ext = { ...(project.ext || {}), p6GlobalChange: { specs } };
  return { ...project, ext };
}

export function evaluateGlobalChange(project: GlobalChangeProject | null | undefined, spec: Partial<GlobalChangeSpec>, rawCtx: GlobalChangeContext = {}): GlobalChangeReport {
  const acts = (project && project.activities) || [];
  const dataDate = typeof rawCtx.dataDate === 'number' && Number.isFinite(rawCtx.dataDate) ? rawCtx.dataDate : (Number(project && project.dataDate) || 0);
  const F = rawCtx.F || (rawCtx.cpm && rawCtx.cpm.EF) || {};
  let projectFinish = dataDate;
  for (const a of acts) {
    const fin = Number.isFinite(F[a.id]) ? F[a.id] : (Number(a.ef) || Number(a.dur) || 0);
    if (fin > projectFinish) projectFinish = fin;
  }
  const ctx: GlobalChangeContext = { ...rawCtx, dataDate, projectStart: 0, projectFinish };
  const subject: GlobalChangeSubject = spec.subject || 'activities';
  const items = collectItems(project, subject);
  const ifRows = (spec.ifRows || []).filter((r) => Boolean(r && r.field));
  const thenRows = (spec.thenRows || []).filter((r) => Boolean(r && r.field));
  const elseRows = (spec.elseRows || []).filter((r) => Boolean(r && r.field));
  const usedFields = [...new Set([...ifRows, ...thenRows, ...elseRows].map((r) => r.field))];
  const wasmInput = {
    spec: { subject, matchMode: spec.matchMode || 'all', ifRows, thenRows, elseRows },
    items: items.map((item) => {
      const fields: Record<string, unknown> = {};
      for (const f of usedFields) fields[f] = subject === 'activities' ? readActField(item.raw, f, ctx, project) : item.raw[f];
      return {
        itemId: item.itemId, itemLabel: item.itemLabel, actId: item.actId ?? null, resId: item.resId ?? null, expIdx: item.expIdx ?? null,
        milestone: subject === 'activities' ? isMilestone(item.raw) : false,
        status: subject === 'activities' ? statusOf(item.raw) : '',
        fields,
      };
    }),
    dataDate, projectStart: 0, projectFinish,
  };
  return engineApi.globalChange(wasmInput, () => evaluateGlobalChangeJs(subject, items, ifRows, thenRows, elseRows, spec.matchMode, ctx, project)) as GlobalChangeReport;
}

function evaluateGlobalChangeJs(
  subject: GlobalChangeSubject,
  items: CollectedItem[],
  ifRows: GlobalChangeConditionRow[],
  thenRows: GlobalChangeAssignRow[],
  elseRows: GlobalChangeAssignRow[],
  matchMode: GlobalChangeMatchMode | undefined,
  ctx: GlobalChangeContext,
  project?: GlobalChangeProject | null,
): GlobalChangeReport {
  const matchAll = (matchMode || 'all') !== 'any';
  const diffs: GlobalChangeDiffRow[] = [];

  for (const item of items) {
    const evalRow = (cond: GlobalChangeConditionRow): boolean => {
      const meta = fieldMeta(subject, cond.field);
      const val = subject === 'activities' ? readActField(item.raw, cond.field, ctx, project) : item.raw[cond.field];
      return compareVal(val, cond.op || 'eq', cond.value, meta.kind, ctx);
    };
    const matched = !ifRows.length ? true : (matchAll ? ifRows.every(evalRow) : ifRows.some(evalRow));
    const branch: 'then' | 'else' = matched ? 'then' : 'else';
    const assigns = matched ? thenRows : elseRows;

    for (const asg of assigns) {
      const meta = fieldMeta(subject, asg.field);
      const oldVal = subject === 'activities' ? readActField(item.raw, asg.field, ctx, project) : item.raw[asg.field];
      if (subject === 'activities' && isMilestone(item.raw) && (asg.field === 'calendar' || asg.field === 'dur' || asg.field === 'remDur')) {
        diffs.push({ itemId: item.itemId, itemLabel: item.itemLabel, field: asg.field, fieldLabel: meta.label, oldVal, newVal: 'Skipped (Milestone)', status: 'warning', reason: 'Milestone activity cannot change duration or calendar', branch });
        continue;
      }
      if (subject === 'activities' && statusOf(item.raw) === 'Complete' && (asg.field === 'dur' || asg.field === 'remDur' || asg.field === 'start')) {
        diffs.push({ itemId: item.itemId, itemLabel: item.itemLabel, field: asg.field, fieldLabel: meta.label, oldVal, newVal: 'Skipped (Complete)', status: 'warning', reason: 'Completed activity is read-only for remaining schedule fields', branch });
        continue;
      }
      const next = computeNextVal(oldVal, asg, meta.kind, ctx);
      if (!next.ok) {
        diffs.push({ itemId: item.itemId, itemLabel: item.itemLabel, field: asg.field, fieldLabel: meta.label, oldVal, newVal: next.error, status: 'error', reason: next.error, branch });
        continue;
      }
      if (String(oldVal) === String(next.value)) continue;
      diffs.push({
        itemId: item.itemId,
        itemLabel: item.itemLabel,
        actId: item.actId,
        resId: item.resId,
        expIdx: item.expIdx,
        field: asg.field,
        fieldLabel: meta.label,
        oldVal,
        newVal: next.value,
        status: 'ok',
        reason: '',
        branch,
      });
    }
  }

  let okCount = 0;
  let warnCount = 0;
  let errCount = 0;
  for (const d of diffs) {
    if (d.status === 'ok') okCount += 1;
    else if (d.status === 'warning') warnCount += 1;
    else errCount += 1;
  }
  return { ok: true, subject, evaluated: items.length, diffs, okCount, warnCount, errCount };
}

export function commitGlobalChange(project: GlobalChangeProject, spec: Partial<GlobalChangeSpec>, ctx: GlobalChangeContext = {}): GlobalChangeCommitResult {
  const report = evaluateGlobalChange(project, spec, ctx);
  const okDiffs = report.diffs.filter((d) => d.status === 'ok');
  if (!okDiffs.length) return { ok: true, project, applied: 0, warnings: report.warnCount, errors: report.errCount, report };

  const subject: GlobalChangeSubject = spec.subject || 'activities';
  const nextActs: Array<Record<string, unknown> & { id: string }> = (project.activities || []).map((a) => ({
    ...a,
    ...(a.udf ? { udf: { ...(a.udf as Record<string, unknown>) } } : {}),
    ...(a.codes ? { codes: Array.isArray(a.codes) ? a.codes.map((c) => (c && typeof c === 'object' ? { ...(c as Record<string, unknown>) } : c)) : { ...(a.codes as Record<string, unknown>) } } : {}),
    ...(a.req ? { req: { ...(a.req as Record<string, unknown>) } } : {}),
    ...(a.expenses ? { expenses: (a.expenses as Array<Record<string, unknown>>).map((e) => ({ ...e })) } : {}),
  }));
  const byId = new Map(nextActs.map((a) => [a.id, a]));

  let nextProject: GlobalChangeProject = { ...project, activities: nextActs };

  for (const d of okDiffs) {
    if (subject === 'activities') {
      const a = byId.get(d.itemId);
      if (!a) continue;
      if (d.field === 'dur') {
        const nextDur = Math.max(0, Math.round(Number(d.newVal) || 0));
        a.dur = nextDur;
        if (statusOf(a) === 'Not Started') {
          a.remain = nextDur;
          a.remDur = nextDur;
        }
      } else if (d.field === 'remDur') {
        const nextRem = Math.max(0, Math.round(Number(d.newVal) || 0));
        a.remDur = nextRem;
        a.remain = nextRem;
      } else if (d.field === 'pct') {
        const nextPct = Math.max(0, Math.min(100, Number(d.newVal) || 0));
        a.pct = nextPct;
        a.pctComplete = nextPct;
        a.percentComplete = nextPct;
        a.status = nextPct >= 100 ? 'Complete' : nextPct > 0 ? 'Active' : 'NotStart';
        const nextRem = nextPct >= 100 ? 0 : Math.max(0, Math.round((Number(a.dur) || 0) * (1 - nextPct / 100)));
        a.remain = nextRem;
        a.remDur = nextRem;
      } else if (d.field === 'calendar') {
        const calVal = String(d.newVal);
        a.cal = calVal;
        a.calendar = calVal;
      } else if (d.field === 'wbs') a.wbs = String(d.newVal);
      else if (d.field === 'name') a.name = String(d.newVal);
      else if (d.field === 'responsible') a.responsible = String(d.newVal);
      else if (d.field === 'status') a.status = String(d.newVal);
      else if (d.field.startsWith('udf:')) {
        a.udf = { ...((a.udf as Record<string, unknown>) || {}), [d.field.slice(4)]: String(d.newVal) };
      } else if (d.field.startsWith('code:')) {
        const k = d.field.slice(5);
        const valStr = String(d.newVal);
        nextProject = assignActivityCode(nextProject as ProjectWithCodes, [a.id], k, valStr) as GlobalChangeProject;
        if (Array.isArray(a.codes)) {
          const rest = (a.codes as Array<Record<string, unknown>>).filter((c) => !(c && (c.type === k || c.name === k || c.id === k)));
          a.codes = valStr ? [...rest, { type: k, value: valStr }] : rest;
        } else if (a.codes && typeof a.codes === 'object') {
          a.codes = { ...(a.codes as Record<string, unknown>), [k]: valStr };
        }
      }
    } else if (subject === 'assignments' && d.actId && d.resId) {
      const a = byId.get(d.actId);
      if (!a || !a.req) continue;
      (a.req as Record<string, unknown>)[d.resId] = Math.max(0, Number(d.newVal) || 0);
    } else if (subject === 'expenses' && d.actId && d.expIdx != null) {
      const a = byId.get(d.actId);
      const exps = a && (a.expenses as Array<Record<string, unknown>> | undefined);
      if (!exps || !exps[d.expIdx]) continue;
      exps[d.expIdx][d.field] = d.field.includes('Cost') ? Math.max(0, Number(d.newVal) || 0) : String(d.newVal);
    }
  }

  return {
    ok: true,
    project: { ...nextProject, activities: nextActs },
    applied: okDiffs.length,
    warnings: report.warnCount,
    errors: report.errCount,
    report,
  };
}

export function exportDiffCsv(report: GlobalChangeReport | null | undefined): string {
  const esc = (v: unknown): string => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
  const lines = ['Activity,Field,Old Value,New Value,Status,Branch,Reason'];
  for (const d of (report && report.diffs) || []) {
    lines.push([d.itemId, d.fieldLabel || d.field, d.oldVal, d.newVal, d.status, d.branch, d.reason || ''].map(esc).join(','));
  }
  return lines.join('\n');
}

export function serializeGlobalChangeSpecs(specs: GlobalChangeSpec[]): string {
  return JSON.stringify({ format: 'solvarium-p6-global-change/1', specs }, null, 2);
}

export function parseGlobalChangeSpecs(rawJson: string): { ok: true; specs: GlobalChangeSpec[] } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(rawJson) as unknown;
    const list = Array.isArray(parsed) ? parsed : (parsed && typeof parsed === 'object' && Array.isArray((parsed as { specs?: unknown }).specs) ? (parsed as { specs: GlobalChangeSpec[] }).specs : null);
    if (!list || !list.length) return { ok: false, error: 'No rule specifications found in JSON' };
    return { ok: true, specs: list as GlobalChangeSpec[] };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Invalid JSON' };
  }
}
