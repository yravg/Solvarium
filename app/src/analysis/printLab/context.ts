import { readBaselines } from '../baselines/baselines.ts';
import { freeFloats } from '../gantt/layers.ts';
import { activityBac, progressPct, stepsPct, unitsOf } from '../gantt/progress.ts';
import { actFinishDay, actStartDay } from '../../util/finishDay.js';
import { dayOf, isoOf } from '../../workspace/logic/projectProps.ts';
import { computeTable, display, extOf } from '../../workspace/logic/userFields.js';
import type { VisualPlotSpec } from './visualPlot.ts';

export interface PrintColumnDef {
  key: string;
  label: string;
  width: number;
  group: string;
}

export interface PrintConstraint {
  type: string;
  day?: number;
}

export interface PrintActivity {
  id: string;
  name?: string;
  wbs?: string;
  kind?: string;
  codes?: string[];
  priority?: number;
  dur: number;
  status?: string;
  phys?: number | string | null;
  pct?: number | null;
  pctComplete?: number | null;
  pctType?: string;
  p6?: { status?: string; phys?: number | null; pctType?: string; target?: number; remain?: number };
  remain?: number;
  remDur?: number;
  actStart?: number | null;
  actFinish?: number | null;
  tgtStart?: number | null;
  tgtFinish?: number | null;
  blStart?: number | null;
  blFinish?: number | null;
  preds?: Array<{ id: string; type?: string; lag?: number; spider?: { lagType?: string; lagUnit?: string } }>;
  cstr?: PrintConstraint | null;
  cstr2?: PrintConstraint | null;
  cal?: string;
  calendarId?: string;
  req?: Record<string, number>;
  reqRaw?: Record<string, number>;
  asg?: Array<{ rsrc?: string; role?: string; [key: string]: unknown }>;
  volume?: number;
  vol?: { plan?: number; done?: number; unit?: string };
  spider?: { volPlan?: number; volDone?: number };
  volUnit?: string;
  volumeUnit?: string;
  qty?: number;
  doneQty?: number;
  budgetCost?: number;
  cost?: number;
  actCost?: number;
  actualCost?: number;
  fixedCost?: number;
  remainCost?: number;
  responsible?: string;
  owner?: string;
  progDate?: number | null;
  [key: string]: unknown;
}

export interface PrintProject {
  name?: string;
  startDate?: string;
  dataDate?: number;
  defaultCal: string;
  currency?: string;
  unit?: string;
  horizon?: number;
  dayCost?: number;
  penaltyPerDay?: number;
  activities: PrintActivity[];
  calendars?: Record<string, { name?: string; hoursPerDay?: number; week?: unknown[]; idxBefore?: unknown[] }>;
  resources?: Array<{ id: string; name?: string; unit?: string; cap?: number; rate?: number }>;
  baseline?: unknown;
  risk?: {
    inputs?: Record<string, Record<string, unknown>>;
    threePoint?: Record<string, Record<string, unknown>>;
    register?: Array<Record<string, unknown>>;
    events?: Array<Record<string, unknown>>;
    groups?: unknown[];
  };
  ext?: {
    baseline?: unknown;
    F16?: {
      userFields?: Array<{ label: string; type?: string; private?: boolean; hidden?: boolean }>;
      values?: Record<string, Record<string, unknown>>;
      codeTypes?: Array<{ name: string; private?: boolean; hidden?: boolean }>;
      codes?: Record<string, Record<string, unknown>>;
    };
    F24?: { inputs?: Record<string, Record<string, unknown>>; events?: Array<Record<string, unknown>> };
    F26?: { register?: Array<Record<string, unknown>> };
    F31?: { inputs?: Record<string, Record<string, unknown>>; register?: Array<Record<string, unknown>>; events?: Array<Record<string, unknown>>; groups?: unknown[] };
    F32?: { volumes?: Record<string, { qty?: number; unit?: string }> };
    F49?: unknown;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface PrintCpmResult {
  ok?: boolean;
  dataDate?: number;
  makespan: number;
  S?: Record<string, number>;
  F?: Record<string, number>;
  ES?: Record<string, number>;
  EF?: Record<string, number>;
  LS?: Record<string, number>;
  LF?: Record<string, number>;
  TF?: Record<string, number>;
  FF?: Record<string, number>;
  REM?: Record<string, number>;
  RS?: Record<string, number>;
  loeDur?: Record<string, number>;
  critical?: Set<string> | Record<string, boolean>;
  usage?: Record<string, number[]>;
  violations?: Array<{ id: string; type: string; day: number; logic: number }>;
  spiderView?: boolean;
  minuteView?: boolean;
  [key: string]: unknown;
}

export interface PrintScenarioCard {
  title: string;
  project?: PrintProject;
  end?: string;
  target?: string;
  probability?: number;
  p50?: string;
  p80?: string;
  done?: number;
  total?: number;
  actual?: unknown;
  driver?: string;
  run?: unknown;
  risk?: PrintRiskOverride;
  review?: { action: string; reason: string };
  [key: string]: unknown;
}

export interface PrintRiskOverride {
  inputs?: Record<string, Record<string, unknown>>;
  register?: Array<Record<string, unknown>>;
  events?: Array<Record<string, unknown>>;
  groups?: unknown[];
}

export interface PrintContextRow {
  id: string;
  name: string;
  start: string;
  finish: string;
  critical: boolean;
  milestone: boolean;
  tf: number | null;
  ff: number | null;
  activity: PrintActivity;
  values: Record<string, string>;
  baseStart: string;
  baseFinish: string;
}

export interface PrintContextInput {
  project: PrintProject;
  cpm: PrintCpmResult;
  startISO: string;
  name?: string;
  version?: string;
  cards?: PrintScenarioCard[];
  baseline?: unknown;
}

export interface PrintContext {
  project: PrintProject;
  cpm: PrintCpmResult;
  startISO: string;
  dataDate: string;
  name?: string;
  version?: string;
  rows: PrintContextRow[];
  cards: PrintScenarioCard[];
  columns: PrintColumnDef[];
  risk?: PrintRiskOverride;
  revisions?: unknown[];
  omitted?: number;
  visible?: string[];
  selected?: string[];
  reference?: string;
}

export interface PrintReportSection {
  title: string;
  headers: string[];
  rows: unknown[][];
  empty?: string;
}

export interface PrintReportData {
  metrics?: Array<[string, unknown]>;
  note?: string;
  chart?: { title: string; bars: Array<[string, number]> };
  plot?: VisualPlotSpec;
  sections: PrintReportSection[];
}

export interface PrintReportTemplate {
  id: string;
  title: string;
  description: string;
  build: (ctx: PrintContext) => PrintReportData;
}

const groups: Record<string, Array<[string, string, number?]>> = {
  Activity: [['id', 'Activity ID', 32], ['name', 'Activity name', 76], ['wbs', 'WBS', 36], ['kind', 'Activity type', 24], ['codes', 'Activity codes', 32], ['priority', 'Priority', 16], ['milestone', 'Milestone', 19]],
  Schedule: [['dur', 'Duration (d)', 20], ['start', 'Start'], ['finish', 'Finish'], ['tf', 'TF (d)', 14], ['ff', 'FF (d)', 14], ['critical', 'Critical', 15], ['es', 'Early start'], ['ef', 'Early finish'], ['ls', 'Late start'], ['lf', 'Late finish'], ['targetStart', 'Target start'], ['targetFinish', 'Target finish']],
  Progress: [['status', 'Status', 23], ['pct', 'Complete', 18], ['remain', 'Remaining (d)', 23], ['actualStart', 'Actual start'], ['actualFinish', 'Actual finish'], ['resume', 'Remaining start', 26], ['durationPct', 'Duration %'], ['stepsPct', 'Steps %'], ['pctType', 'Progress type']],
  Baseline: [['baseStart', 'Baseline start'], ['baseFinish', 'Baseline finish', 25], ['startVar', 'Start Δ (d)', 19], ['finishVar', 'Finish Δ (d)', 20]],
  Logic: [['preds', 'Predecessors', 40], ['succs', 'Successors', 40], ['predCount', 'Pred. count'], ['succCount', 'Succ. count'], ['constraint', 'Constraint'], ['constraintDate', 'Constraint date', 26], ['constraint2', 'Constraint 2'], ['constraintDate2', 'Constraint date 2', 29]],
  Calendars: [['calendar', 'Calendar', 32], ['calId', 'Calendar ID'], ['hoursPerDay', 'Hours/day', 18]],
  Resources: [['resources', 'Resources', 44], ['units', 'Units/day', 32], ['roles', 'Roles', 30], ['budgetUnits', 'Budget units'], ['actualUnits', 'Actual units'], ['remainUnits', 'Remaining units', 27]],
  Quantities: [['qty', 'Quantity'], ['unit', 'Unit', 15], ['doneQty', 'Done quantity'], ['remainQty', 'Remaining qty', 25]],
  Costs: [['cost', 'Budget cost'], ['actualCost', 'Actual cost'], ['fixedCost', 'Fixed cost'], ['remainCost', 'Remaining cost', 26], ['currency', 'Currency', 18]],
};
const text = (v: unknown): string => typeof v === 'string' || typeof v === 'boolean' || Number.isFinite(v) ? String(v) : '';
const numeric = (v: unknown): number | null => typeof v === 'number' && Number.isFinite(v) ? v : null;
const percent = (v: unknown): string => numeric(v) == null ? '' : `${+(v as number).toFixed(2)}%`;
const milestoneOf = (a: PrintActivity): boolean => a.dur === 0 && a.kind !== 'LOE';
const date = (day: unknown, origin: string): string => typeof day === 'number' && Number.isFinite(day) ? isoOf(day, origin) : /^\d{4}-\d\d-\d\d/.test(text(day)) ? String(day).slice(0, 10) : '';
const startOf = (a: PrintActivity, s: unknown, origin: string): string => date(typeof s === 'number' && Number.isFinite(s) ? actStartDay(a, s) : s, origin);
const endOf = (a: PrintActivity, f: unknown, origin: string): string => date(typeof f === 'number' && Number.isFinite(f) ? actFinishDay(a, Math.ceil(f)) : f, origin);
const linkText = ({ id, type, lag }: { id: string; type?: string; lag?: number }): string => `${id} ${type || 'FS'}${lag ? (lag > 0 ? '+' : '') + lag + 'd' : ''}`;
const constraintDate = (c: PrintConstraint | null | undefined, origin: string, milestone: boolean): string => !c || c.type === 'ALAP' ? '' : date(!milestone && /^(FNET|FNLT|FO|MFO)$/.test(c.type) && typeof c.day === 'number' && Number.isFinite(c.day) ? c.day - 1 : c?.day, origin);

function baselineDates(project: PrintProject, baseline: unknown, startISO: string): (a: PrintActivity) => { baseStart: string; baseFinish: string } {
  const { list, slots } = readBaselines(project) as unknown as { list: Array<{ id: string; [key: string]: unknown }>; slots: { project?: string } };
  const source = (baseline ?? project.baseline ?? project.ext?.baseline ?? list.find(b => b.id === slots.project)) as Record<string, unknown> | undefined;
  const plan = (source?.cpm ?? source) as { S?: Record<string, unknown>; F?: Record<string, unknown> } | undefined;
  const origin = (source?.startISO as string | undefined) || startISO;
  const acts = ((source?.project as { activities?: unknown } | undefined)?.activities ?? source?.activities ?? []) as Array<Record<string, unknown>> | Record<string, Record<string, unknown>>;
  const byId = new Map<string, Record<string, unknown>>(Array.isArray(acts) ? acts.map(a => [String(a.id), a]) : Object.entries(acts));
  const sourceById = source?.byId as Record<string, Record<string, unknown>> | undefined;
  return (a: PrintActivity) => {
    const b = byId.get(a.id) ?? sourceById?.[a.id], shape = (b ? { ...a, ...b } : a) as PrintActivity;
    const s = source ? plan?.S?.[a.id] ?? b?.S ?? b?.start ?? b?.es : a.blStart;
    const f = source ? plan?.F?.[a.id] ?? b?.F ?? b?.finish ?? b?.ef : a.blFinish;
    const baseStart = startOf(shape, s, origin);
    return { baseStart, baseFinish: milestoneOf(shape) && baseStart ? baseStart : endOf(shape, f, origin) };
  };
}

const hidden = /^(?:_|constructor$|prototype$)|private|internal|secret|token|password|credential|api[ _-]?key|auth|session|metadata|email|attachment|filepath|url/i;
function customColumns(project: PrintProject, cpm: PrintCpmResult, startISO: string): Map<string, { label: string; group: string; get: (id: string) => unknown }> {
  const imported = project.ext?.F16 || {}, fields = (extOf(project) as { fields: Array<{ code: string; name?: string; type: string; private?: boolean; hidden?: boolean }> }).fields;
  const custom = new Map<string, { label: string; group: string; get: (id: string) => unknown }>();
  function add(prefix: string, key: string | undefined, label: string | undefined, group: string, get: (id: string) => unknown): void {
    if (!key || hidden.test(key) || (label && hidden.test(label))) return;
    custom.set(`${prefix}.${key}`, { label: label || key, group, get });
  }
  const safe = fields.filter(f => !f.private && !f.hidden && !['note', 'link'].includes(f.type) && !hidden.test(f.code) && (!f.name || !hidden.test(f.name)));
  if (safe.length) {
    const filtered = { ...project, ext: { ...project.ext, F49: { ...extOf(project), fields: safe } } };
    const table = (computeTable(filtered, { cpm, day0: Date.parse(startISO) }) as { values: Map<string, Record<string, unknown>> }).values;
    for (const f of safe) add('uf', f.code, f.name || f.code, 'Custom fields', id => display(f, table.get(id)?.[f.code]));
  }
  for (const f of imported.userFields || []) {
    if (!f.private && !f.hidden && !/link|note/i.test(f.type || '')) add('udf', f.label, f.label, 'Imported fields', id => imported.values?.[id]?.[f.label]);
  }
  const types = new Set<string>(), blocked = new Set<string>();
  for (const t of imported.codeTypes || []) (t.private || t.hidden ? blocked : types).add(t.name);
  for (const codes of Object.values(imported.codes || {})) for (const k of Object.keys(codes)) types.add(k);
  for (const type of types) if (!blocked.has(type)) add('code', type, type, 'Activity codes', id => imported.codes?.[id]?.[type]);
  return custom;
}

export function printContext({ project, cpm, startISO, name = project.name, version, cards = [], baseline }: PrintContextInput): PrintContext {
  const columns: PrintColumnDef[] = Object.entries(groups).flatMap(([group, defs]) => defs.map(([key, label, width = 23]) => ({ key, label, width, group })));
  const custom = customColumns(project, cpm, startISO);
  for (const [key, { label, group }] of custom) columns.push({ key, label, group, width: 30 });
  const dataDate = date(project.dataDate ?? cpm.dataDate ?? 0, startISO);
  const free: Record<string, number> = cpm.ES && cpm.EF && project.activities.every(a => project.calendars?.[a.cal || project.defaultCal]?.idxBefore)
    ? freeFloats(project, cpm) as Record<string, number> : {};
  const getBase = baselineDates(project, baseline, startISO);
  const resources = new Map((project.resources || []).map(r => [r.id, r]));
  const rates: Record<string, number> = Object.fromEntries([...resources].map(([id, r]) => [id, r.rate || 0]));
  const successors = new Map<string, Array<{ id: string; type?: string; lag?: number }>>(project.activities.map(a => [a.id, []]));
  for (const a of project.activities) for (const p of a.preds || []) successors.get(p.id)?.push({ ...p, id: a.id });
  const statusMap: Record<string, string> = { NotStart: 'Not started', Active: 'In progress', Complete: 'Complete' };
  const rows: PrintContextRow[] = project.activities.map(activity => {
    const a = activity, { id, name: actName = id } = a;
    const milestone = milestoneOf(a);
    const crit = cpm.critical;
    const critical = !!(crit instanceof Set ? crit.has(id) : crit && crit[id]);
    const start = startOf(a, cpm.S?.[id] ?? cpm.ES?.[id], startISO);
    const finish = milestone ? start : endOf(a, cpm.F?.[id] ?? cpm.EF?.[id], startISO);
    const { baseStart, baseFinish } = getBase(a);
    const tf = numeric(cpm.TF?.[id]), ff = numeric(cpm.FF?.[id] ?? free[id]);
    const calId = a.cal || project.defaultCal, cal = project.calendars?.[calId];
    const preds = a.preds || [], succs = successors.get(id) || [];
    const asg = a.asg || [], ids = new Set([...Object.keys(a.req || {}), ...asg.map(g => g.rsrc).filter((x): x is string => Boolean(x))]);
    const sum = (key: string, list = asg): number | null => {
      const vals = list.map(g => g[key]).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
      return vals.length ? +vals.reduce((n, v) => n + v, 0).toFixed(6) : null;
    };
    const volume = project.ext?.F32?.volumes?.[id];
    const qty = a.volume ?? a.vol?.plan ?? a.spider?.volPlan ?? volume?.qty ?? a.qty;
    const doneQty = a.vol?.done ?? a.spider?.volDone ?? a.doneQty;
    const pct = progressPct(a) ?? a.pct ?? a.pctComplete ?? 0;
    const rawValues: Record<string, unknown> = {
      id, name: actName, wbs: a.wbs, kind: a.kind || (milestone ? 'Milestone' : 'Task'), codes: a.codes?.join(', '), priority: a.priority,
      milestone: milestone ? 'Yes' : 'No', critical: critical ? 'Yes' : 'No', dur: cpm.loeDur?.[id] ?? a.dur, start, finish, tf, ff,
      es: startOf(a, cpm.ES?.[id], startISO), ef: endOf(a, cpm.EF?.[id], startISO), ls: startOf(a, cpm.LS?.[id], startISO), lf: endOf(a, cpm.LF?.[id], startISO),
      targetStart: startOf(a, a.tgtStart, startISO), targetFinish: endOf(a, a.tgtFinish, startISO),
      status: (a.status && statusMap[a.status]) || a.status || 'Not started', pct: percent(pct),
      remain: cpm.REM?.[id] ?? a.remain ?? a.remDur, actualStart: startOf(a, a.actStart, startISO), actualFinish: endOf(a, a.actFinish, startISO),
      resume: startOf(a, cpm.RS?.[id], startISO), durationPct: percent(progressPct(a, 'dur')), stepsPct: percent(stepsPct(a)), pctType: a.pctType ?? a.p6?.pctType,
      baseStart, baseFinish, startVar: dayOf(start, baseStart), finishVar: dayOf(finish, baseFinish),
      preds: preds.map(linkText).join(', '), succs: succs.map(linkText).join(', '), predCount: preds.length, succCount: succs.length,
      constraint: a.cstr?.type, constraintDate: constraintDate(a.cstr, startISO, milestone), constraint2: a.cstr2?.type, constraintDate2: constraintDate(a.cstr2, startISO, milestone),
      calendar: cal?.name || calId, calId, hoursPerDay: cal?.hoursPerDay,
      resources: [...ids].map(k => resources.get(k)?.name || k).join(', '),
      units: [...ids].map(k => `${k}: ${text(a.req?.[k] != null ? unitsOf(a, k) : sum('unitsPerDay', asg.filter(g => g.rsrc === k)))}`).join(', '),
      roles: [...new Set(asg.map(g => g.role).filter((x): x is string => Boolean(x)))].join(', '), budgetUnits: sum('budgeted'), actualUnits: sum('actualUnits') ?? sum('actual'), remainUnits: sum('remainingUnits') ?? sum('remaining'),
      qty, unit: a.volUnit ?? a.volumeUnit ?? a.vol?.unit ?? volume?.unit, doneQty, remainQty: typeof qty === 'number' && Number.isFinite(qty) && typeof doneQty === 'number' && Number.isFinite(doneQty) ? qty - doneQty : null,
      cost: a.budgetCost ?? activityBac(a, rates), actualCost: a.actCost ?? a.actualCost ?? sum('actualCost'), fixedCost: a.fixedCost, remainCost: a.remainCost, currency: project.currency,
    };
    for (const [key, { get }] of custom) rawValues[key] = get(id);
    const values: Record<string, string> = {};
    for (const col of columns) values[col.key] = text(rawValues[col.key]);
    return { id, name: actName, start, finish, critical, milestone, tf, ff, activity, values, baseStart, baseFinish };
  });
  return { project, cpm, startISO, dataDate, name, version, rows, cards, columns };
}
