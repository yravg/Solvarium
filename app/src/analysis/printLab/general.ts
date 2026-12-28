import type { PrintContext, PrintContextRow, PrintReportData, PrintReportSection, PrintReportTemplate } from './context.ts';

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

const na = 'Not set';
const text = (v: unknown): string => String(v ?? '').trim() || na;
const number = (v: unknown): number | null => ((typeof v === 'number' || (typeof v === 'string' && v.trim())) && Number.isFinite(+v) ? +v : null);
const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);
const pct = ({ activity: a }: PrintContextRow): number | null =>
  a.status === 'Complete' || a.p6?.status === 'TK_Complete' || a.actFinish != null
    ? 100
    : (number(a.phys) ?? number(a.p6?.phys) ?? number(a.pct) ?? number(a.pctComplete));
const percent = (n: number | null): string => (n == null ? na : `${Math.round(n * 100) / 100}%`);
const progress = (r: PrintContextRow): string => percent(pct(r));
const done = (r: PrintContextRow): boolean => (pct(r) ?? -1) >= 100;
const state = (r: PrintContextRow): string => (done(r) ? 'Complete' : pct(r) == null ? 'Unreported' : pct(r)! > 0 ? 'In progress' : 'Not started');
const wbs = (r: PrintContextRow): string => text(r.activity.wbs);
const owner = (r: PrintContextRow): string => text(r.activity.responsible || r.activity.owner);
const count = <T>(rows: T[], fn: (r: T) => unknown): number => rows.filter(fn).length;
const critical = (r: PrintContextRow): boolean => r.critical;
const milestone = (r: PrintContextRow): boolean => r.milestone;
const by = <T>(key: (item: T) => unknown) => (a: T, b: T): number => String(key(a) || '~').localeCompare(String(key(b) || '~'));
const groups = <T>(rows: T[], key: (item: T) => string): Array<[string, T[]]> => [...groupBy(rows, key)].sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }));
const first = (rows: PrintContextRow[]): string => rows.reduce((d, r) => (r.start && (!d || r.start < d) ? r.start : d), '') || na;
const last = (rows: PrintContextRow[]): string => rows.reduce((d, r) => (r.finish > d ? r.finish : d), '') || na;
const section = (title: string, headers: string[], rows: unknown[][], empty = 'No matching activities.'): PrintReportSection => ({
  title,
  headers,
  rows: rows.map((row) => row.map((v) => (v == null || v === '' ? na : v))),
  empty,
});
const template = (id: string, title: string, description: string, build: (ctx: PrintContext) => PrintReportData): PrintReportTemplate => ({ id: `general-${id}`, title, description, build });
const chart = (title: string, bars: Array<[string, number]>): Partial<PrintReportData> => (bars.length ? { chart: { title, bars } } : {});
const ranked = (title: string, bars: Array<[string, number]>): Partial<PrintReportData> =>
  chart(bars.length > 8 ? `${title} (top 8)` : title, bars.sort((a, b) => b[1] - a[1]).slice(0, 8));
const breakdown = <T>(title: string, rows: T[], key: (item: T) => string): Partial<PrintReportData> =>
  ranked(
    title,
    groups(rows, key).map(([k, rs]) => [k, rs.length]),
  );
const register = (title: string, rows: PrintContextRow[], empty?: string): PrintReportSection =>
  section(
    title,
    ['ID', 'Activity', 'Start', 'Finish', 'Responsible', 'Progress'],
    rows.map((r) => [r.id, r.name, r.start, r.finish, owner(r), progress(r)]),
    empty,
  );
const work = (rows: PrintContextRow[]): Array<[string, PrintContextRow[]]> => groups(rows, wbs);
const day = (iso: string, n: number): string => new Date(Date.parse(iso) + n * 86400000).toISOString().slice(0, 10);
const requests = (r: PrintContextRow): Array<[string, number]> => Object.entries(r.activity.req || {}).filter((e): e is [string, number] => (number(e[1]) ?? 0) > 0);
const cost = (r: PrintContextRow): number | null => number(r.activity.budgetCost) ?? number(r.activity.cost);
const amount = (xs: number[]): string => (xs.length ? sum(xs).toLocaleString('en-US', { maximumFractionDigits: 2 }) : na);

export const generalTemplates: PrintReportTemplate[] = [
  template('executive', 'Executive dashboard', 'Delivery dates, completion and critical work by package.', ({ rows }) => ({
    metrics: [
      ['Activities', rows.length],
      ['Complete', count(rows, done)],
      ['Critical', count(rows, critical)],
      ['Finish', last(rows)],
    ],
    note: 'Completion includes 100% progress, complete status or an actual finish. Critical counts include completed work when flagged by the schedule.',
    ...breakdown('Activities by progress status', rows, state),
    sections: [
      section(
        'Delivery by work package',
        ['WBS', 'Start', 'Finish', 'Activities', 'Complete', 'Critical', 'Milestones'],
        work(rows).map(([k, rs]) => [
          k,
          first(rs),
          last(rs),
          rs.length,
          count(rs, done),
          count(rs, critical),
          count(rs, milestone),
        ]),
      ),
    ],
  })),
  template('progress', 'Progress review', 'Reported completion, outstanding updates and activity status.', ({ rows }) => {
    const values = rows.map(pct).filter((v): v is number => v != null);
    const band = (r: PrintContextRow): string =>
      pct(r) == null ? 'Unreported' : done(r) ? '100%' : pct(r) === 0 ? '0%' : pct(r)! < 50 ? 'Under 50%' : '50% to <100%';
    return {
      metrics: [
        ['Mean progress', percent(values.length ? sum(values) / values.length : null)],
        ['Reported', values.length],
        ['Unreported', rows.length - values.length],
        ['Complete', count(rows, done)],
      ],
      note: 'Mean progress weights each reported activity equally. Missing percentages are excluded.',
      ...breakdown('Activities by completion band', rows, band),
      sections: rows.length ? groups(rows, state).map(([k, rs]) => register(k, rs)) : [register('Progress', [])],
    };
  }),
  template(
    'milestones',
    'Milestone register',
    'Dated delivery gates with responsibility and completion status.',
    ({ rows, dataDate }) => {
      const gates = rows.filter(milestone).sort(by((r) => r.finish || r.start));
      const status = (r: PrintContextRow): string =>
        done(r)
          ? 'Achieved'
          : !(r.finish || r.start)
            ? 'Undated'
            : dataDate && (r.finish || r.start) < dataDate
              ? 'Past date'
              : 'Open';
      return {
        metrics: [
          ['Milestones', gates.length],
          ['Achieved', count(gates, done)],
          ['Past date', count(gates, (r) => status(r) === 'Past date')],
          ['Critical', count(gates, critical)],
        ],
        note: 'Past date means the milestone falls before the data date without recorded completion.',
        ...breakdown('Milestones by status', gates, status),
        sections: [
          section(
            'Delivery gates',
            ['ID', 'Milestone', 'WBS', 'Date', 'Responsible', 'Status', 'Critical'],
            gates.map((r) => [r.id, r.name, wbs(r), r.finish || r.start, owner(r), status(r), r.critical ? 'Yes' : 'No']),
            'No milestones in the schedule.',
          ),
        ],
      };
    },
  ),
  template(
    'lookahead',
    'Three-week field briefing',
    'Upcoming starts, carryover work and near-term finishes.',
    ({ rows, dataDate, startISO }) => {
      const start = dataDate || startISO;
      const end = start ? day(start, 20) : '';
      const list = rows
        .filter((r) => start && !done(r) && r.start && r.finish && r.start <= end && r.finish >= start)
        .sort(by((r) => r.start));
      const bars: Array<[string, number]> = start
        ? [0, 7, 14].map((i): [string, number] => [
            day(start, i),
            count(list, (r) => r.start <= day(start, i + 6) && r.finish >= day(start, i)),
          ])
        : [];
      return {
        metrics: [
          ['From', start || na],
          ['Through', end || na],
          ['Activities', list.length],
          ['Finishing', count(list, (r) => r.finish <= end)],
        ],
        note: 'Includes unfinished or unreported work overlapping the 21 calendar days from the data date or project start. Spanning work counts in each overlapping week.',
        ...chart('Active schedule windows by week starting', bars),
        sections: [
          register(
            'Carried into the window',
            list.filter((r) => r.start < start),
          ),
          register(
            'Starting in the window',
            list.filter((r) => r.start >= start),
          ),
        ],
      };
    },
  ),
  template('wbs', 'Work package book', 'Complete activity lists grouped by work breakdown structure.', ({ rows }) => {
    const packs = work(rows);
    return {
      metrics: [
        ['WBS groups', packs.length],
        ['Activities', rows.length],
        ['Without WBS', count(rows, (r) => wbs(r) === na)],
      ],
      note: 'Each package shows its earliest scheduled start and latest finish. Activities retain schedule order within the package.',
      ...ranked(
        'Activities per WBS',
        packs.map(([k, rs]) => [k, rs.length]),
      ),
      sections: packs.length
        ? packs.map(([k, rs]) => register(`${k} | ${first(rs)} to ${last(rs)}`, rs))
        : [register('Work packages', [])],
    };
  }),
  template(
    'team',
    'Team responsibility dashboard',
    'Accountability, upcoming commitments and unassigned work.',
    ({ rows }) => {
      const teams = groups(rows, owner);
      return {
        metrics: [
          ['Named owners', count(teams, ([k]) => k !== na)],
          ['Assigned', count(rows, (r) => owner(r) !== na)],
          ['Unassigned', count(rows, (r) => owner(r) === na)],
        ],
        note: 'Only explicit responsibility or owner fields establish accountability. Resource requests do not imply ownership.',
        ...breakdown(
          'Work not confirmed complete by owner',
          rows.filter((r) => !done(r)),
          owner,
        ),
        sections: [
          section(
            'Responsibility summary',
            ['Responsible', 'Activities', 'Complete', 'Critical', 'Last finish'],
            teams.map(([k, rs]) => [k, rs.length, count(rs, done), count(rs, critical), last(rs)]),
          ),
          register('Activity ownership', [...rows].sort(by(owner))),
        ],
      };
    },
  ),
  template(
    'resources',
    'Resource assignment book',
    'Resource capacities, unit rates and individual requests.',
    ({ project, rows }) => {
      const catalog = new Map((project.resources || []).map((r) => [String(r.id), r]));
      const links = rows.flatMap((r) => requests(r).map(([id, units]) => ({ r, id, units })));
      const byResource = groupBy(links, (l) => l.id);
      const ids = [...new Set([...catalog.keys(), ...byResource.keys()])];
      return {
        metrics: [
          ['Defined resources', catalog.size],
          ['Requested IDs', byResource.size],
          ['Assignments', links.length],
          ['Activities with requests', count(rows, (r) => requests(r).length)],
        ],
        note: 'Assignment counts measure how often a resource is requested, not concurrent demand. Undefined resource IDs remain visible.',
        ...breakdown('Requests by resource ID', links, (l) => l.id),
        sections: [
          section(
            'Resource directory',
            ['ID', 'Resource', 'Unit', 'Capacity', 'Rate', 'Assignments'],
            ids.map((id) => {
              const res = catalog.get(id);
              return [id, res?.name, res?.unit, res?.cap, res?.rate, byResource.get(id)?.length || 0];
            }),
            'No resources defined or requested.',
          ),
          section(
            'Assignment windows',
            ['Resource ID', 'Activity ID', 'Activity', 'Units', 'Start', 'Finish'],
            links.sort(by((l) => l.id)).map(({ id, r, units }) => [id, r.id, r.name, units, r.start, r.finish]),
            'No positive resource requests.',
          ),
        ],
      };
    },
  ),
  template(
    'calendars',
    'Calendar coverage',
    'Working weeks, default calendar use and activity assignments.',
    ({ project, rows }) => {
      const calendar = (r: PrintContextRow): string => text(r.activity.cal || project.defaultCal);
      const catalog = new Map(Object.entries(project.calendars || {}));
      const usage = groupBy(rows, calendar);
      const ids = [...new Set([...catalog.keys(), ...usage.keys()])];
      const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
      return {
        metrics: [
          ['Defined', catalog.size],
          ['Default', text(project.defaultCal)],
          ['Explicit assignments', count(rows, (r) => r.activity.cal)],
          ['Unresolved', count(rows, (r) => !catalog.has(calendar(r)))],
        ],
        note: 'Weekly patterns exclude holidays and date overrides. A blank activity calendar inherits the project default when available.',
        ...breakdown('Activities by calendar ID', rows, calendar),
        sections: [
          section(
            'Weekly patterns',
            ['ID', 'Calendar', 'Regular working days', 'Activities'],
            ids.map((id) => {
              const cal = catalog.get(id);
              return [
                id,
                cal?.name,
                cal?.week?.length === 7 ? days.filter((_, i) => cal.week![i]).join(', ') || 'None' : na,
                usage.get(id)?.length || 0,
              ];
            }),
            'No calendars.',
          ),
          section(
            'Calendar assignments',
            ['ID', 'Activity', 'Calendar ID', 'Source', 'Start', 'Finish'],
            rows.map((r) => [
              r.id,
              r.name,
              calendar(r),
              r.activity.cal ? 'Explicit' : project.defaultCal ? 'Default' : na,
              r.start,
              r.finish,
            ]),
          ),
        ],
      };
    },
  ),
  template('costs', 'Activity cost dashboard', 'Recorded costs and coverage by work package.', ({ project, rows }) => {
    const priced = rows.filter((r) => cost(r) != null);
    const packs: Array<[string, number, number[]]> = work(rows).map(([k, rs]) => [k, rs.length, rs.map(cost).filter((v): v is number => v != null)]);
    const bars: Array<[string, number]> = packs.filter(([, , xs]) => xs.length).map(([k, , xs]) => [k, sum(xs)]);
    return {
      metrics: [
        ['Currency', text(project.currency)],
        ['Recorded total', amount(priced.map((r) => cost(r)!))],
        ['Priced', priced.length],
        ['Missing', rows.length - priced.length],
      ],
      note: 'Totals use budget cost where recorded, otherwise activity cost, including explicit zeroes and credits. No resource rates or progress assumptions are added.',
      ...ranked('Recorded cost by WBS', bars),
      sections: [
        section(
          'Cost coverage',
          ['WBS', 'Activities', 'Priced', 'Missing', 'Subtotal'],
          packs.map(([k, n, xs]) => [k, n, xs.length, n - xs.length, amount(xs)]),
        ),
        section(
          'Recorded amounts',
          ['ID', 'Activity', 'WBS', 'Cost'],
          rows.map((r) => { const v = cost(r); return [r.id, r.name, wbs(r), v == null ? na : amount([v])]; }),
        ),
      ],
    };
  }),
  template('monthly', 'Monthly delivery profile', 'Scheduled starts and finishes with cumulative output.', ({ rows }) => {
    const starts = groupBy(
      rows.filter((r) => r.start),
      (r) => r.start.slice(0, 7),
    );
    const finishes = groupBy(
      rows.filter((r) => r.finish),
      (r) => r.finish.slice(0, 7),
    );
    const months = [...new Set([...starts.keys(), ...finishes.keys()])].sort();
    let total = 0;
    const profile: Array<[string, number, number, number, number, number]> = months.map((m) => {
      const rs = finishes.get(m) || [];
      total += rs.length;
      return [m, starts.get(m)?.length || 0, rs.length, count(rs, milestone), count(rs, done), total];
    });
    return {
      metrics: [
        ['First start', first(rows)],
        ['Last finish', last(rows)],
        ['Dated finishes', total],
        ['No finish', rows.length - total],
      ],
      note: 'Months with scheduled starts or finishes are shown. Complete counts current completions grouped by scheduled finish, not actual throughput.',
      ...chart(
        `Scheduled finishes${months.length > 8 ? ' (first 8 months shown)' : ''}`,
        profile.slice(0, 8).map(([m, , n]) => [m, n]),
      ),
      sections: [
        section(
          'Monthly volume',
          ['Month', 'Starts', 'Finishes', 'Milestones due', 'Complete', 'Cumulative finishes'],
          profile,
          'No scheduled dates.',
        ),
        register('Delivery sequence', [...rows].sort(by((r) => r.finish))),
      ],
    };
  }),
  template('handoffs', 'Work package handoffs', 'Cross-package dependencies and receiving parties.', ({ rows }) => {
    const lookup = new Map(rows.map((r) => [String(r.id), r]));
    const links = rows.flatMap((to) =>
      (to.activity.preds || []).flatMap((link) => {
        const from = lookup.get(String(link.id));
        return from && wbs(from) !== na && wbs(to) !== na && wbs(from) !== wbs(to) ? [{ from, to, link }] : [];
      }),
    );
    return {
      metrics: [
        ['Handoffs', links.length],
        ['Sending packages', new Set(links.map((l) => wbs(l.from))).size],
        ['Receiving packages', new Set(links.map((l) => wbs(l.to))).size],
      ],
      note: 'Only direct links between different named WBS packages are shown. Dates are activity windows, not calculated handover deadlines.',
      ...breakdown('Incoming links by receiving package', links, (l) => wbs(l.to)),
      sections: [
        section(
          'Interface register',
          ['From WBS', 'Predecessor', 'Link', 'Lag', 'To WBS', 'Successor', 'Receiver'],
          links.map(({ from, to, link }) => [
            wbs(from),
            `${from.id} ${from.name}`,
            link.type,
            link.lag,
            wbs(to),
            `${to.id} ${to.name}`,
            owner(to),
          ]),
          'No direct links between named work packages.',
        ),
        register('Receiving activities', [...new Set(links.map((l) => l.to))].sort(by((r) => r.start))),
      ],
    };
  }),
  template('duration', 'Duration profile', 'Work item sizes and a longest-first planning register.', ({ rows, project }) => {
    const dur = (r: PrintContextRow): number | null => number(r.activity.dur);
    const list = rows.filter((r) => !milestone(r)).sort((a, b) => (dur(b) ?? -1) - (dur(a) ?? -1));
    const values = list.map(dur).filter((v): v is number => v != null);
    const band = (r: PrintContextRow): string => {
      const d = dur(r);
      return d == null
        ? na
        : d <= 5
          ? 'Up to 5'
          : d <= 10
            ? 'Over 5 to 10'
            : d <= 20
              ? 'Over 10 to 20'
              : 'Over 20';
    };
    return {
      metrics: [
        ['Unit', text(project.unit)],
        ['Non-milestones', list.length],
        ['Longest', values[0] ?? na],
        ['Mean', values.length ? +(sum(values) / values.length).toFixed(2) : na],
      ],
      note: 'Durations use recorded project units, not elapsed date differences. Milestones are excluded and missing values do not enter the mean.',
      ...breakdown('Activities by duration band', list, band),
      sections: [
        section(
          'Duration register',
          ['ID', 'Activity', 'WBS', 'Duration', 'Start', 'Finish'],
          list.map((r) => [r.id, r.name, wbs(r), dur(r), r.start, r.finish]),
        ),
      ],
    };
  }),
  template(
    'scenarios',
    'Scenario briefing',
    'Compare supplied finish dates, targets and delivery probabilities.',
    ({ cards = [] }) => {
      const dated = cards.filter((c) => c.end).sort(by((c) => c.end));
      const forecasts = cards.filter((c) => number(c.probability) != null);
      return {
        metrics: [
          ['Schedules', cards.length],
          ['Earliest', dated[0]?.end || na],
          ['Latest', dated[dated.length - 1]?.end || na],
          ['With probability', forecasts.length],
        ],
        note: 'Figures come from the supplied scenario cards. No simulation is run. P50 and P80 are finish dates at 50% and 80% cumulative probability.',
        ...ranked(
          'On-time probability (%)',
          forecasts.map((c) => [text(c.title), +(100 * c.probability!).toFixed(2)]),
        ),
        sections: [
          section(
            'Schedule options',
            ['Schedule', 'Finish', 'Target', 'On time', 'P50', 'P80', 'Complete', 'Activities'],
            cards.map((c) => [
              c.title,
              c.end,
              c.target,
              number(c.probability) == null ? na : percent(c.probability! * 100),
              c.p50,
              c.p80,
              c.done,
              c.total,
            ]),
            'No scenario cards supplied.',
          ),
        ],
      };
    },
  ),
];
