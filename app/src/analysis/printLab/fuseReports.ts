import { FUSE_LIBRARY, evalMetrics, fuseFormat, fuseRibbons, fuseScore, roundEven } from '../quality/fuse.js';
import type { PrintActivity, PrintContext, PrintReportData, PrintReportSection, PrintReportTemplate } from './context.ts';

interface FuseMetricDef {
  name: string;
  weight: number;
  formulaFormat: string;
  usePercentFormula?: boolean;
}

interface FuseMetricResult {
  primary?: number;
  secondary?: number;
  ids: string[];
  error?: string;
}

interface FuseScheduleRow {
  id: string;
  name: string;
  wbs: string;
  preds: Array<{ id: string; type?: string; lag?: number }>;
  start: number | null;
  finish: number | null;
  activitystatus: string;
  activitytypeex: string;
  originalduration: number;
  totalfloat: number | null;
  critical: boolean;
  activityconstraint: string | null;
  numberofpredecessors: number;
  numberofexternalpredecessors: number;
  numberofsuccessors: number;
  numberofexternalsuccessors: number;
  numberoflags: number;
  numberofleads: number;
}

interface FuseScheduleData {
  rows: FuseScheduleRow[];
  project: { projectstart: number; projectfinish: number };
  unavailable: Set<string>;
}

interface FuseEvalBundle {
  rows: FuseScheduleRow[];
  flags: Map<string, string[]>;
  checks: Map<string, FuseMetricResult>;
  score: number | null;
  count: (name: string) => number | string;
  ids: (...keys: string[]) => Set<string>;
}

const library: FuseMetricDef[] = (FUSE_LIBRARY as Array<{ name: string; metrics: FuseMetricDef[] }>).find(g => g.name === 'Schedule Quality')!.metrics;
const missing = 'Missing Logic', density = 'Logic Density™', merge = 'Merge Hotspot';
const leads = 'Number of Leads', lags = 'Number of Lags', detail = 'Insufficient Detail™';
const hard = 'Hard Constraints', negative = 'Negative Float', critical = 'Critical';
const fixes: Record<string, string> = {
  [missing]: 'Confirm project boundaries; connect missing handoffs.',
  [density]: 'Trace a sample chain for redundant ties.',
  [merge]: 'Confirm each incoming release with its owner.',
  [leads]: 'Replace overlap with a measurable release milestone.',
  [lags]: 'Model waits as tasks with the right calendar.',
  [detail]: 'Split into measurable work packages with handoffs.',
  [hard]: 'Verify the contractual date before relaxing the constraint.',
  [negative]: 'Trace the driving chain and test recovery options.',
  [critical]: 'Confirm remaining durations with the delivery team.',
};
const constraints: Record<string, string> = { MSO: 'MandatoryStart', MFO: 'MandatoryFinish', SO: 'MustStartOn', FO: 'MustFinishOn' };
const text = (v: unknown): string => typeof v === 'string' || Number.isFinite(v) ? String(v).trim() : '';
const day = (s: string): number | null => Number.isFinite(Date.parse(s)) ? Date.parse(s) / 86400000 : null;
const table = (title: string, headers: string[], rows: unknown[][], empty = 'No matching records.'): PrintReportSection => ({ title, headers, rows, empty });
const pct = (n: unknown): string => fuseFormat('{0:0%}', n) || 'N/A';
const status = (a: PrintActivity): string => {
  if (a.status === 'Complete' || a.p6?.status === 'TK_Complete' || a.actFinish != null) return 'Complete';
  return a.status === 'Active' || a.status === 'In Progress' || a.p6?.status === 'TK_Active' || a.actStart != null ? 'In Progress' : 'Planned';
};

function schedule(ctx: PrintContext): FuseScheduleData {
  const successors = new Map<string, number>(ctx.rows.map(r => [r.id, 0]));
  for (const { activity } of ctx.rows) for (const p of activity.preds || []) {
    if (successors.has(p.id)) successors.set(p.id, successors.get(p.id)! + 1);
  }
  let first = Infinity, last = -Infinity;
  const rows: FuseScheduleRow[] = ctx.rows.map(({ id, name, activity: a, start, finish, tf, critical: isCrit, milestone }) => {
    const preds = a.preds || [], startDay = day(start), finishDay = day(finish);
    if (startDay != null) first = Math.min(first, startDay);
    if (finishDay != null) last = Math.max(last, finishDay);
    const external = preds.filter(p => !successors.has(p.id)).length;
    return {
      id, name: text(name) || text(id), wbs: text(a.wbs), preds, start: startDay, finish: finishDay,
      activitystatus: status(a), activitytypeex: a.kind === 'LOE' ? 'Level of Effort' : a.kind === 'WBS' ? 'WBS Summary' :
        milestone || a.dur === 0 ? 'Finish Milestone' : 'Task Dependent',
      originalduration: a.dur, totalfloat: tf != null && Number.isFinite(tf) ? roundEven(tf) : null, critical: !!isCrit,
      activityconstraint: (a.cstr?.type && constraints[a.cstr.type]) || (a.cstr2?.type && constraints[a.cstr2.type]) || null,
      numberofpredecessors: preds.length - external, numberofexternalpredecessors: external,
      numberofsuccessors: successors.get(id) || 0, numberofexternalsuccessors: 0,
      numberoflags: preds.filter(p => (p.lag ?? 0) > 0).length, numberofleads: preds.filter(p => (p.lag ?? 0) < 0).length,
    };
  });
  const dates = rows.every(r => r.start != null && r.finish != null);
  const unavailable = new Set<string>();
  if (!dates) unavailable.add(missing);
  if (!dates || !(last > first) || rows.some(r => !Number.isFinite(r.originalduration))) unavailable.add(detail);
  if (rows.some(r => r.activitystatus !== 'Complete' && r.totalfloat == null)) unavailable.add(negative);
  return { rows, project: { projectstart: first, projectfinish: last }, unavailable };
}

function evaluate({ rows, project, unavailable }: FuseScheduleData, names: string[]): FuseEvalBundle {
  const metrics = library.filter(m => names.includes(m.name) && !unavailable.has(m.name));
  const results = evalMetrics({ metrics, rows, project, vars: undefined }) as FuseMetricResult[];
  const checks = new Map<string, FuseMetricResult>(metrics.map((m, i) => [m.name, results[i]]));
  const flags = new Map<string, string[]>();
  for (const [i, m] of metrics.entries()) {
    if (m.weight >= 0 || results[i].error) continue;
    for (const id of results[i].ids) {
      if (!flags.has(id)) flags.set(id, []);
      flags.get(id)!.push(m.name);
    }
  }
  const score: number | null = metrics.length === names.length && !results.some(r => r.error) ? fuseScore(metrics, results, rows) : null;
  const count = (name: string): number | string => checks.get(name)?.primary ?? 'N/A';
  const ids = (...keys: string[]): Set<string> => new Set(keys.flatMap(k => checks.get(k)?.ids || []));
  return { rows, flags, checks, score, count, ids };
}

function summary({ checks }: FuseEvalBundle, names: string[]): PrintReportSection {
  return table('Schedule Quality checks', ['Metric', 'Result', 'Share', 'Planner action'], names.map(name => {
    const m = library.find(item => item.name === name)!, r = checks.get(name);
    return [name, fuseFormat(m.formulaFormat, r?.primary) || 'N/A', m.usePercentFormula ? pct(r?.secondary) : 'Not rated', fixes[name]];
  }));
}
const all = library.map(m => m.name);
const report = (
  id: string,
  title: string,
  description: string,
  names: string[],
  build: (result: FuseEvalBundle, data: FuseScheduleData) => PrintReportData,
): PrintReportTemplate => ({
  id: `fuse-${id}`, title, description,
  build(ctx: PrintContext): PrintReportData {
    const data = schedule(ctx), result = evaluate(data, names);
    const output = build(result, data);
    const skipped = names.filter(n => !result.checks.has(n));
    if (skipped.length) output.note = (output.note || '') + ` Unavailable: ${skipped.join(', ')}. Check dates, project span, durations and float.`;
    const checks = summary(result, names);
    return { ...output, sections: id === 'offsets' ? [checks, ...output.sections] : [...output.sections, checks] };
  },
});

export const fuseTemplates: PrintReportTemplate[] = [
  report('quality', 'Schedule quality', 'Nine library checks and activities with overlapping exceptions.', all,
    ({ rows, score, flags, count }) => ({
      metrics: [['Activities', rows.length], ['Quality score', pct(score)], ['Flagged', flags.size], ['Critical', count(critical)]],
      note: 'Score is the share of records clear of weighted checks. Criticality and link density are informational. Detail flags durations above 10% of the project date span.',
      sections: [table('Most checks triggered (up to 15)', ['ID', 'Activity', 'Checks', 'Findings'], rows.filter(r => flags.has(r.id))
        .sort((a, b) => flags.get(b.id)!.length - flags.get(a.id)!.length).slice(0, 15)
        .map(r => [r.id, r.name, flags.get(r.id)!.length, flags.get(r.id)!.join(', ')]))],
    })),
  report('logic', 'Logic continuity', 'Open ends, network density and converging handoffs.', [missing, density, merge],
    ({ rows, flags, count }) => ({
      metrics: [['Missing logic', count(missing)], ['Links per activity', fuseFormat('{0:F2}', count(density))], ['Merge hotspots', count(merge)]],
      note: 'Check the intended start and finish before adding links. A merge hotspot has more than two predecessors.',
      sections: [table('Handoffs to verify', ['ID', 'Activity', 'Incoming', 'Outgoing', 'Review'], rows.filter(r => flags.has(r.id)).map(r => [
        r.id, r.name, r.preds.length, r.numberofsuccessors,
        [!r.preds.length && 'No predecessor', !r.numberofsuccessors && 'No successor', r.preds.length > 2 && 'Merge'].filter(Boolean).join('; '),
      ]))],
    })),
  report('offsets', 'Leads and lags', 'Trace positive and negative offsets to individual predecessor links.', [leads, lags],
    ({ rows, flags, count }) => {
      const links = rows.filter(r => flags.has(r.id)).flatMap(r => r.preds.filter(p => (p.lag ?? 0) > 0 || (p.lag ?? 0) < 0)
        .map(p => [p.id, r.id, r.name, text(p.type) || 'FS', (p.lag ?? 0) > 0 ? `+${p.lag}` : String(p.lag), (p.lag ?? 0) < 0 ? 'Overlap' : 'Wait']));
      return {
        metrics: [['With leads', count(leads)], ['With lags', count(lags)], ['Affected activities', flags.size], ['Offset links', links.length]],
        note: 'Each check counts a successor only once. A successor can carry both a lead and a lag. The register lists each link.',
        sections: [table('Offset register', ['From', 'To', 'Successor', 'Type', 'Offset (d)', 'Review'], links)],
      };
    }),
  report('pressure', 'Date pressure', 'Hard dates, negative float and critical work still to deliver.', [hard, negative, critical],
    ({ rows, ids, count }) => {
      const affected = ids(hard, negative, critical), urgent = ids(critical);
      return {
        metrics: [['Hard dates', count(hard)], ['Negative float', count(negative)], ['Critical', count(critical)]],
        note: 'Lowest total float first, in whole working days. Confirm hard dates against the contract. A critical activity alone is not a defect.',
        sections: [table('Date review', ['ID', 'Activity', 'Status', 'Float (d)', 'Critical', 'Hard date rule'], rows.filter(r => affected.has(r.id))
          .sort((a, b) => (a.totalfloat ?? Infinity) - (b.totalfloat ?? Infinity))
          .map(r => [r.id, r.name, r.activitystatus, r.totalfloat ?? 'N/A', urgent.has(r.id) ? 'Yes' : 'No', r.activityconstraint?.replace(/([a-z])([A-Z])/g, '$1 $2') || 'None']))],
      };
    }),
  report('wbs', 'WBS review', 'Compare work packages and identify the most frequent issue in each.', all,
    ({ rows, flags, score }, data) => {
      const packages = (fuseRibbons(rows, 'wbs') as Array<{ label: string; rows: FuseScheduleRow[] }>).map(group => {
        const local = evaluate({ ...data, rows: group.rows }, all);
        const top = library.filter(m => m.weight < 0).map(m => [m.name, local.ids(m.name).size] as [string, number]).sort((a, b) => b[1] - a[1])[0];
        return [group.label, group.rows.length, pct(local.score), local.flags.size, top[1] ? `${top[0]} (${top[1]})` : 'None flagged'] as [string, number, string, number, string];
      }).sort((a, b) => b[3] - a[3]);
      return {
        metrics: [['Packages', packages.length], ['With findings', packages.filter(p => p[3]).length], ['Flagged activities', flags.size], ['Project score', pct(score)]],
        note: 'Each WBS ribbon retains cross-package ties. Scores count records clear of weighted checks. The checks below cover the whole schedule.',
        sections: [table('Packages by flagged activity count', ['WBS', 'Activities', 'Quality score', 'Flagged', 'Top finding'], packages)],
      };
    }),
];
