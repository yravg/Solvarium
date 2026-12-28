import { evaluateQuery } from '../../dashboard/query.js';
import { progressPct, activityBac } from '../gantt/progress.ts';
import { sCurve } from '../timecost/playback.ts';
import { actFinishDay } from '../../util/finishDay.js';
import type { PrintContext, PrintReportData, PrintReportSection, PrintReportTemplate } from './context.ts';
import type { VisualPlotSpec } from './visualPlot.ts';

function groupBy<T, K>(items: readonly T[], keyFn: (item: T) => K): Map<K, T[]> {
  const m = new Map<K, T[]>();
  for (const item of items) {
    const k = keyFn(item);
    const list = m.get(k);
    if (list) list.push(item);
    else m.set(k, [item]);
  }
  return m;
}

const day = 86400000;
const offset = (iso: string, origin: string): number => (Date.parse(iso) - Date.parse(origin)) / day;
const date = (origin: string, t: number): string => new Date(Date.parse(origin) + t * day).toISOString().slice(0, 10);
const round = (n: number): number => +n.toFixed(2);
const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);
const peak = (xs: number[]): number => xs.reduce((a, b) => Math.max(a, b), 0);
const table = (title: string, headers: string[], rows: unknown[][]): PrintReportSection => ({
  title,
  headers,
  rows: rows.map((row) => row.map((v) => v ?? 'Not set')),
  empty: 'No matching data.',
});
const plot = (kind: 'bar' | 'line', title: string, unit: string, labels: Array<string | number>, series: Array<[string, Array<number | null>]>): VisualPlotSpec => ({
  kind,
  title,
  unit,
  labels,
  series: series.map(([name, values]) => ({ name, values })),
});
const template = (id: string, title: string, description: string, build: (ctx: PrintContext) => PrintReportData): PrintReportTemplate => ({ id: `visual-${id}`, title, description, build });
const missing = (title: string, note: string, kind: 'bar' | 'line' = 'bar'): PrintReportData => ({
  metrics: [['Data points', 0]],
  note,
  plot: plot(kind, title, '', [], []),
  sections: [table(title, ['Next step'], [[note]])],
});
function periods(origin: string, start: number, end: number): Array<{ a: number; b: number; from: string; to: string }> {
  const size = Math.ceil((end - start + 1) / 24),
    result: Array<{ a: number; b: number; from: string; to: string }> = [];
  for (let a = start; a <= end; a += size) {
    const b = Math.min(end, a + size - 1);
    result.push({ a, b, from: date(origin, a), to: date(origin, b) });
  }
  return result;
}
function finishes({ rows, cpm, startISO }: PrintContext): PrintReportData {
  const dates: Array<[number, number]> = [];
  for (const { activity, id } of rows) {
    const e = cpm?.EF?.[id],
      l = cpm?.LF?.[id];
    if (typeof e === 'number' && Number.isFinite(e) && typeof l === 'number' && Number.isFinite(l))
      dates.push([actFinishDay(activity, Math.ceil(e)), actFinishDay(activity, Math.ceil(l))]);
  }
  if (!dates.length || !Number.isFinite(Date.parse(startISO)))
    return missing('Finish envelope', 'Calculate early and late dates with a project start date.', 'line');
  const start = dates.reduce((m, [e, l]) => Math.min(m, e, l), Infinity),
    end = dates.reduce((m, [e, l]) => Math.max(m, e, l), -Infinity);
  const bins = periods(startISO, start, end);
  const counts = (i: 0 | 1): number[] => bins.map(({ b }) => dates.filter((pair) => pair[i] <= b).length);
  const early = counts(0),
    late = counts(1),
    gap = early.map((n, i) => n - late[i]);
  return {
    metrics: [
      ['Paired dates', dates.length],
      ['Excluded', rows.length - dates.length],
      ['First finish', bins[0].from],
      ['Last finish', bins[bins.length - 1].to],
    ],
    note: 'Cumulative activity finishes through each date, including milestones. Each activity with both CPM dates counts once. This is not earned progress.',
    plot: plot(
      'line',
      'Cumulative finishes',
      'activities',
      bins.map((x) => x.to),
      [
        ['Early', early],
        ['Late', late],
      ],
    ),
    sections: [
      table(
        'Finish envelope',
        ['Through', 'Early', 'Late', 'Early less late'],
        bins.map((x, i) => [x.to, early[i], late[i], gap[i]]),
      ),
    ],
  };
}
function resources({ project, cpm, startISO }: PrintContext): PrintReportData {
  const n = Math.ceil(cpm?.makespan);
  const none = (): PrintReportData =>
    missing('Resource demand', 'Assign resources and recalculate to generate daily usage against capacity.');
  if (!(n > 0 && Number.isFinite(n)) || !Number.isFinite(Date.parse(startISO))) return none();
  const ranked = (project.resources || [])
    .map((r) => {
      const demand = peak(cpm.usage?.[r.id] || []);
      return { r, demand, ratio: (r.cap ?? 0) > 0 ? demand / r.cap! : null };
    })
    .filter((x) => x.demand > 0)
    .sort((a, b) => (b.ratio ?? -1) - (a.ratio ?? -1) || b.demand - a.demand);
  if (!ranked.length) return none();
  const { r, ratio } = ranked[0];
  const result = evaluateQuery(
    project,
    cpm,
    { source: 'resource', ids: [r.id], period: 'day' },
    { startIso: startISO },
  ) as { series: Array<{ pts?: Array<{ v: number }> }> };
  const pts = result.series[0]?.pts;
  if (!pts?.length) return none();
  const bins = periods(startISO, 0, n - 1),
    values = bins.map(({ a, b }) => peak(pts.slice(a, b + 1).map((p) => p.v)));
  const cap = ratio == null ? null : +r.cap!;
  return {
    metrics: [
      ['Resource', r.id],
      ['Peak units', peak(values)],
      ['Capacity', cap ?? 'Not set'],
      ['Peak load', ratio == null ? 'Not set' : `${round(ratio * 100)}%`],
    ],
    note: `${r.name || r.id}: ${cap == null ? 'highest peak demand; no positive capacity set' : 'highest peak demand relative to positive capacity'}. Bars show maximum daily demand per period, not totals.`,
    plot: plot(
      'bar',
      'Peak daily workload',
      'units',
      bins.map((x) => x.to),
      [['Demand', values], ...(cap == null ? [] : [['Capacity', bins.map(() => cap)] as [string, number[]]])],
    ),
    sections: [
      table(
        'Daily peak by period',
        ['From', 'Through', 'Demand', 'Capacity', 'Over capacity'],
        bins.map((x, i) => [x.from, x.to, values[i], cap, cap == null ? null : Math.max(0, values[i] - cap)]),
      ),
      table(
        'Resource key',
        ['ID', 'Resource', 'Peak', 'Capacity', 'Peak load'],
        ranked.map(({ r: res, demand, ratio: rat }) => [
          res.id,
          res.name || res.id,
          demand,
          res.cap,
          rat == null ? null : `${round(rat * 100)}%`,
        ]),
      ),
    ],
  };
}
function floats({ project, cpm, rows }: PrintContext): PrintReportData {
  const activities = rows.filter((r) => typeof cpm?.TF?.[r.id] === 'number' && Number.isFinite(cpm.TF[r.id])).map((r) => r.activity);
  const pts = activities.length ? (evaluateQuery({ ...project, activities }, cpm, { source: 'float' }) as { series: Array<{ pts?: Array<{ label: string; v: number }> }> }).series[0]?.pts : undefined;
  if (!pts?.length) return missing('Float distribution', 'Calculate the schedule to populate total float.');
  const values = pts.map((p) => p.v);
  return {
    metrics: [
      ['Measured', activities.length],
      ['Negative', values[0]],
      ['Under 1 day', values[0] + values[1]],
      ['Missing', rows.length - activities.length],
    ],
    note: 'Dashboard total float bands in working days. Activities without calculated float are excluded.',
    plot: plot(
      'bar',
      'Total float',
      'activities',
      pts.map((p) => p.label),
      [['Activities', values]],
    ),
    sections: [
      table(
        'Float distribution',
        ['Band', 'Activities', 'Share'],
        pts.map((p) => [p.label, p.v, `${round((100 * p.v) / activities.length)}%`]),
      ),
    ],
  };
}
function packages({ rows }: PrintContext): PrintReportData {
  const groups = [...groupBy(rows, (r) => String(r.activity.wbs || '').trim())].sort(
    (a, b) => b[1].length - a[1].length,
  );
  if (!groups.some(([name]) => name))
    return missing('Work packages', 'Assign activities to a WBS to compare completion by package.');
  const data: Array<[string, string, number, number, number, string]> = groups.map(([name, items], i) => {
    const done = items.filter(
      ({ activity: a }) =>
        a.actFinish != null ||
        a.status === 'Complete' ||
        a.p6?.status === 'TK_Complete' ||
        ((progressPct(a) ?? a.pct ?? a.pctComplete ?? 0) >= 100),
    ).length;
    return [
      `W${i + 1}`,
      name || 'Unassigned',
      items.length,
      done,
      items.length - done,
      `${round((100 * done) / items.length)}%`,
    ];
  });
  const shown = data.slice(0, 24);
  return {
    metrics: [
      ['Groups', data.length],
      ['Activities', rows.length],
      ['Complete', sum(data.map((x) => x[3]))],
    ],
    note: `Chart shows the ${shown.length} largest groups. Exact WBS paths, not parent rollups. Open includes unreported work. Completion share is by activity count.`,
    plot: plot(
      'bar',
      'Completion by WBS',
      'activities',
      shown.map((x) => x[0]),
      [
        ['Complete', shown.map((x) => x[3])],
        ['Open', shown.map((x) => x[4])],
      ],
    ),
    sections: [table('Work package key', ['Key', 'WBS', 'Activities', 'Complete', 'Open', 'Share complete'], data)],
  };
}
function spend({ project, cpm, startISO, rows }: PrintContext): PrintReportData {
  const rates: Record<string, number> = Object.fromEntries((project.resources || []).map((r) => [r.id, r.rate || 0]));
  const priced: Record<string, { td: number }> = Object.create(null),
    activities = [];
  let end = 0;
  for (const { id, activity: a } of rows) {
    const cost = +(a.budgetCost ?? activityBac(a, rates)),
      s = cpm?.S?.[id],
      f = cpm?.F?.[id];
    if (!Number.isFinite(cost) || !cost || !Number.isInteger(s) || !Number.isInteger(f) || s! < 0) continue;
    priced[id] = { td: cost };
    activities.push(a);
    end = Math.max(end, f!, s! + 1);
  }
  if (!activities.length || !Number.isFinite(Date.parse(startISO)))
    return missing('Budget profile', 'Set activity budgets or resource rates and calculate a day-grid schedule.');
  const curve = sCurve({ ...project, activities, dataDate: 0 } as Parameters<typeof sCurve>[0], cpm as Parameters<typeof sCurve>[1], priced, 0, end);
  const bins = periods(startISO, 0, end - 1),
    amounts = bins.map(({ a, b }) => round((curve[b + 1].v ?? 0) - (curve[a].v ?? 0)));
  const unit = project.currency || 'cost units';
  return {
    metrics: [
      ['Priced', activities.length],
      ['Excluded', rows.length - activities.length],
      ['Budget', round(curve[curve.length - 1].v ?? 0)],
      ['Unit', unit],
    ],
    note: 'Activity budgets or rate-based costs spread evenly across scheduled calendar spans, not actual payments. Labels show period ends. Only nonzero costs with whole-day dates from project start are included.',
    plot: plot(
      'bar',
      'Planned spend',
      unit,
      bins.map((x) => x.to),
      [['Budget', amounts]],
    ),
    sections: [
      table(
        'Budget by period',
        ['From', 'Through', 'Period cost', 'Cumulative'],
        bins.map((x, i) => [x.from, x.to, amounts[i], round(curve[x.b + 1].v ?? 0)]),
      ),
    ],
  };
}
function milestones({ rows, startISO }: PrintContext): PrintReportData {
  const data: Array<[string, string, string, string, string | null, number | null]> = rows
    .filter((r) => r.milestone && Number.isFinite(Date.parse(r.finish)))
    .sort((a, b) => a.finish.localeCompare(b.finish))
    .map((r, i) => {
      const slip = offset(r.finish, r.baseFinish);
      return [`M${i + 1}`, r.id, r.name || r.id, r.finish, r.baseFinish || null, Number.isFinite(slip) ? slip : null];
    });
  const paired = data.filter((x): x is [string, string, string, string, string | null, number] => x[5] != null),
    compare = paired.length > 0;
  if (!data.length || (!compare && !Number.isFinite(Date.parse(startISO))))
    return missing('Milestones', 'Schedule zero-duration milestones with a project start date.');
  const shown = (compare ? [...paired].sort((a, b) => b[5] - a[5]) : data).slice(0, 24);
  return {
    metrics: [
      ['Scheduled', data.length],
      ['Matched', paired.length],
      ['Late', compare ? paired.filter((x) => x[5] > 0).length : 'No baseline'],
    ],
    note: compare
      ? `Largest signed variances first (${shown.length} shown). Positive days mean later than baseline. Unmatched dates are not zero variance.`
      : `No matching baseline. First ${shown.length} scheduled milestones shown as calendar days from ${startISO} (day 0).`,
    plot: plot(
      'bar',
      compare ? 'Milestone slippage' : 'Milestone timing',
      'days',
      shown.map((x) => x[0]),
      [[compare ? 'Finish variance' : 'Project day', shown.map((x) => (compare ? x[5]! : offset(x[3], startISO)))]],
    ),
    sections: [table('Milestone key', ['Key', 'ID', 'Milestone', 'Scheduled', 'Baseline', 'Slip (d)'], data)],
  };
}
export const visualTemplates: PrintReportTemplate[] = [
  template(
    'finishes',
    'Early and late finish S-curves',
    'Compare cumulative CPM finishes across the project.',
    finishes,
  ),
  template(
    'resources',
    'Resource load and capacity',
    'Track peak demand for the most heavily loaded resource.',
    resources,
  ),
  template('float', 'Total float histogram', 'See how much work sits in each dashboard float band.', floats),
  template('wbs', 'WBS completion', 'Compare open and finished activity counts by work package.', packages),
  template('spend', 'Planned budget profile', 'Review period costs and cumulative scheduled budget.', spend),
  template(
    'milestones',
    'Milestone timing and slippage',
    'Compare milestone dates against baseline or project start.',
    milestones,
  ),
];
