import { readBaselines } from '../baselines/baselines.js';
import { freeFloats } from '../gantt/layers.js';
import { activityBac, progressPct, stepsPct, unitsOf } from '../gantt/progress.js';
import { actFinishDay, actStartDay } from '../../util/finishDay.js';
import { dayOf, isoOf } from '../../workspace/logic/projectProps.js';
import { computeTable, display, extOf } from '../../workspace/logic/userFields.js';

const groups = {
  Activity: [['id','Activity ID',32],['name','Activity name',76],['wbs','WBS',36],['kind','Activity type',24],['codes','Activity codes',32],['priority','Priority',16],['milestone','Milestone',19]],
  Schedule: [['dur','Duration (d)',20],['start','Start'],['finish','Finish'],['tf','TF (d)',14],['ff','FF (d)',14],['critical','Critical',15],['es','Early start'],['ef','Early finish'],['ls','Late start'],['lf','Late finish'],['targetStart','Target start'],['targetFinish','Target finish']],
  Progress: [['status','Status',23],['pct','Complete',18],['remain','Remaining (d)',23],['actualStart','Actual start'],['actualFinish','Actual finish'],['resume','Remaining start',26],['durationPct','Duration %'],['stepsPct','Steps %'],['pctType','Progress type']],
  Baseline: [['baseStart','Baseline start'],['baseFinish','Baseline finish',25],['startVar','Start Δ (d)',19],['finishVar','Finish Δ (d)',20]],
  Logic: [['preds','Predecessors',40],['succs','Successors',40],['predCount','Pred. count'],['succCount','Succ. count'],['constraint','Constraint'],['constraintDate','Constraint date',26],['constraint2','Constraint 2'],['constraintDate2','Constraint date 2',29]],
  Calendars: [['calendar','Calendar',32],['calId','Calendar ID'],['hoursPerDay','Hours/day',18]],
  Resources: [['resources','Resources',44],['units','Units/day',32],['roles','Roles',30],['budgetUnits','Budget units'],['actualUnits','Actual units'],['remainUnits','Remaining units',27]],
  Quantities: [['qty','Quantity'],['unit','Unit',15],['doneQty','Done quantity'],['remainQty','Remaining qty',25]],
  Costs: [['cost','Budget cost'],['actualCost','Actual cost'],['fixedCost','Fixed cost'],['remainCost','Remaining cost',26],['currency','Currency',18]],
};
const text = v => typeof v === 'string' || typeof v === 'boolean' || Number.isFinite(v) ? String(v) : '';
const numeric = v => Number.isFinite(v) ? v : null;
const percent = v => numeric(v) == null ? '' : `${+v.toFixed(2)}%`;
const milestoneOf = a => a.dur === 0 && a.kind !== 'LOE';
const date = (day, origin) => Number.isFinite(day) ? isoOf(day, origin) : /^\d{4}-\d\d-\d\d/.test(text(day)) ? day.slice(0,10) : '';
const startOf = (a, s, origin) => date(Number.isFinite(s) ? actStartDay(a, s) : s, origin);
const endOf = (a, f, origin) => date(Number.isFinite(f) ? actFinishDay(a, Math.ceil(f)) : f, origin);
const linkText = ({ id, type, lag }) => `${id} ${type || 'FS'}${lag ? (lag > 0 ? '+' : '') + lag + 'd' : ''}`;
const constraintDate = (c, origin, milestone) => !c || c.type === 'ALAP' ? '' : date(!milestone && /^(FNET|FNLT|FO|MFO)$/.test(c.type) && Number.isFinite(c.day) ? c.day - 1 : c?.day, origin);

function baselineDates(project, baseline, startISO) {
  const { list, slots } = readBaselines(project);
  const source = baseline ?? project.baseline ?? project.ext?.baseline ?? list.find(b => b.id === slots.project);
  const plan = source?.cpm ?? source;
  const origin = source?.startISO || startISO;
  const acts = source?.project?.activities ?? source?.activities ?? [];
  const byId = new Map(Array.isArray(acts) ? acts.map(a => [a.id, a]) : Object.entries(acts));
  return a => {
    const b = byId.get(a.id) ?? source?.byId?.[a.id], shape = b ? { ...a, ...b } : a;
    const s = source ? plan.S?.[a.id] ?? b?.S ?? b?.start ?? b?.es : a.blStart;
    const f = source ? plan.F?.[a.id] ?? b?.F ?? b?.finish ?? b?.ef : a.blFinish;
    const baseStart = startOf(shape, s, origin);
    return { baseStart, baseFinish: milestoneOf(shape) && baseStart ? baseStart : endOf(shape, f, origin) };
  };
}

const hidden = /^(?:_|constructor$|prototype$)|private|internal|secret|token|password|credential|api[ _-]?key|auth|session|metadata|email|attachment|filepath|url/i;
function customColumns(project, cpm, startISO) {
  const imported = project.ext?.F16 || {}, fields = extOf(project).fields;
  const custom = new Map();
  function add(prefix, key, label, group, get) {
    if (!key || hidden.test(key) || hidden.test(label)) return;
    custom.set(`${prefix}.${key}`, { label, group, get });
  }
  const safe = fields.filter(f => !f.private && !f.hidden && !['note','link'].includes(f.type) && !hidden.test(f.code) && !hidden.test(f.name));
  if (safe.length) {
    const filtered = { ...project, ext: { ...project.ext, F49: { ...extOf(project), fields: safe } } };
    const table = computeTable(filtered, { cpm, day0: Date.parse(startISO) }).values;
    for (const f of safe) add('uf', f.code, f.name || f.code, 'Custom fields', id => display(f, table.get(id)?.[f.code]));
  }
  for (const f of imported.userFields || []) {
    if (!f.private && !f.hidden && !/link|note/i.test(f.type)) add('udf', f.label, f.label, 'Imported fields', id => imported.values?.[id]?.[f.label]);
  }
  const types = new Set(), blocked = new Set();
  for (const t of imported.codeTypes || []) (t.private || t.hidden ? blocked : types).add(t.name);
  for (const codes of Object.values(imported.codes || {})) for (const k of Object.keys(codes)) types.add(k);
  for (const type of types) if (!blocked.has(type)) add('code', type, type, 'Activity codes', id => imported.codes?.[id]?.[type]);
  return custom;
}

export function printContext({ project, cpm, startISO, name = project.name, version, cards = [], baseline }) {
  const columns = Object.entries(groups).flatMap(([group, defs]) => defs.map(([key, label, width = 23]) => ({ key, label, width, group })));
  const custom = customColumns(project, cpm, startISO);
  for (const [key, { label, group }] of custom) columns.push({ key, label, group, width: 30 });
  const dataDate = date(project.dataDate ?? cpm.dataDate ?? 0, startISO);
  const free = cpm.ES && cpm.EF && project.activities.every(a => project.calendars?.[a.cal || project.defaultCal]?.idxBefore)
    ? freeFloats(project, cpm) : {};
  const getBase = baselineDates(project, baseline, startISO);
  const resources = new Map((project.resources || []).map(r => [r.id, r]));
  const rates = Object.fromEntries([...resources].map(([id, r]) => [id, r.rate]));
  const successors = new Map(project.activities.map(a => [a.id, []]));
  for (const a of project.activities) for (const p of a.preds || []) successors.get(p.id)?.push({ ...p, id: a.id });
  const rows = project.activities.map(activity => {
    const a = activity, { id, name = id } = a;
    const milestone = milestoneOf(a), critical = !!(cpm.critical?.has?.(id) ?? cpm.critical?.[id]);
    const start = startOf(a, cpm.S?.[id] ?? cpm.ES?.[id], startISO);
    const finish = milestone ? start : endOf(a, cpm.F?.[id] ?? cpm.EF?.[id], startISO);
    const { baseStart, baseFinish } = getBase(a);
    const tf = numeric(cpm.TF?.[id]), ff = numeric(cpm.FF?.[id] ?? free[id]);
    const calId = a.cal || project.defaultCal, cal = project.calendars?.[calId];
    const preds = a.preds || [], succs = successors.get(id);
    const asg = a.asg || [], ids = new Set([...Object.keys(a.req || {}), ...asg.map(g => g.rsrc).filter(Boolean)]);
    const sum = (key, list = asg) => {
      const vals = list.map(g => g[key]).filter(Number.isFinite);
      return vals.length ? +vals.reduce((n, v) => n + v, 0).toFixed(6) : null;
    };
    const volume = project.ext?.F32?.volumes?.[id];
    const qty = a.volume ?? a.vol?.plan ?? a.spider?.volPlan ?? volume?.qty ?? a.qty;
    const doneQty = a.vol?.done ?? a.spider?.volDone ?? a.doneQty;
    const pct = progressPct(a) ?? a.pct ?? a.pctComplete ?? 0;
    const values = {
      id, name, wbs: a.wbs, kind: a.kind || (milestone ? 'Milestone' : 'Task'), codes: a.codes?.join(', '), priority: a.priority,
      milestone: milestone ? 'Yes' : 'No', critical: critical ? 'Yes' : 'No', dur: cpm.loeDur?.[id] ?? a.dur, start, finish, tf, ff,
      es: startOf(a, cpm.ES?.[id], startISO), ef: endOf(a, cpm.EF?.[id], startISO), ls: startOf(a, cpm.LS?.[id], startISO), lf: endOf(a, cpm.LF?.[id], startISO),
      targetStart: startOf(a, a.tgtStart, startISO), targetFinish: endOf(a, a.tgtFinish, startISO),
      status: ({ NotStart: 'Not started', Active: 'In progress', Complete: 'Complete' })[a.status] || a.status || 'Not started', pct: percent(pct),
      remain: cpm.REM?.[id] ?? a.remain ?? a.remDur, actualStart: startOf(a, a.actStart, startISO), actualFinish: endOf(a, a.actFinish, startISO),
      resume: startOf(a, cpm.RS?.[id], startISO), durationPct: percent(progressPct(a, 'dur')), stepsPct: percent(stepsPct(a)), pctType: a.pctType ?? a.p6?.pctType,
      baseStart, baseFinish, startVar: dayOf(start, baseStart), finishVar: dayOf(finish, baseFinish),
      preds: preds.map(linkText).join(', '), succs: succs.map(linkText).join(', '), predCount: preds.length, succCount: succs.length,
      constraint: a.cstr?.type, constraintDate: constraintDate(a.cstr, startISO, milestone), constraint2: a.cstr2?.type, constraintDate2: constraintDate(a.cstr2, startISO, milestone),
      calendar: cal?.name || calId, calId, hoursPerDay: cal?.hoursPerDay,
      resources: [...ids].map(k => resources.get(k)?.name || k).join(', '),
      units: [...ids].map(k => `${k}: ${text(a.req?.[k] != null ? unitsOf(a, k) : sum('unitsPerDay', asg.filter(g => g.rsrc === k)))}`).join(', '),
      roles: [...new Set(asg.map(g => g.role).filter(Boolean))].join(', '), budgetUnits: sum('budgeted'), actualUnits: sum('actualUnits') ?? sum('actual'), remainUnits: sum('remainingUnits') ?? sum('remaining'),
      qty, unit: a.volUnit ?? a.volumeUnit ?? a.vol?.unit ?? volume?.unit, doneQty, remainQty: Number.isFinite(qty) && Number.isFinite(doneQty) ? qty - doneQty : null,
      cost: a.budgetCost ?? activityBac(a, rates), actualCost: a.actCost ?? a.actualCost ?? sum('actualCost'), fixedCost: a.fixedCost, remainCost: a.remainCost, currency: project.currency,
    };
    for (const [key, { get }] of custom) values[key] = get(id);
    for (const col of columns) values[col.key] = text(values[col.key]);
    return { id, name, start, finish, critical, milestone, tf, ff, activity, values, baseStart, baseFinish };
  });
  return { project, cpm, startISO, dataDate, name, version, rows, cards, columns };
}
