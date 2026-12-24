import { simulate } from '../risk/mc.js';
import { checkOmlp } from '../risk/sample.js';
import { score, isOverdue } from '../risk/register.js';
import { percentiles, histogram, ssiTornado, crucialityTornado, wdAt } from '../risk/sensitivity.js';
import { finishDayOf } from '../../util/finishDay.js';

const cache = new WeakMap();
const seed = 7123;
const levels = [50, 80, 90];
const na = 'Not set';
const round = (n) => +n.toFixed(3);
const percent = (n) => `${round(n * 100)}%`;
const numeric = (v) => (typeof v === 'number' || (typeof v === 'string' && v.trim()) ? +v : NaN);
const probability = (p) => Number.isFinite(p) && p >= 0 && p <= 1;
const range = (r) => ({ o: numeric(r?.o), ml: numeric(r?.ml), p: numeric(r?.p) });
const section = (title, headers, rows, empty) => ({ title, headers, rows, empty });
const template = (id, title, description, build) => ({
  id: `risk-${id}`,
  title,
  description,
  build: (ctx) => build(model(ctx)),
});
const shapes = new Map(
  Object.entries({
    triangular: 'tri',
    uniform: 'uni',
    lognormal: 'logn',
    pert: 'pert',
    tri: 'tri',
    uni: 'uni',
    logn: 'logn',
  }),
);

function model(ctx) {
  if (cache.has(ctx)) return cache.get(ctx);
  const { project: p, risk, startISO } = ctx;
  const { F24, F26, F31 } = p.ext || {};
  const live = p.activities.filter((a) => a.status !== 'Complete' && a.actFinish == null && a.kind !== 'LOE');
  const ids = new Set(live.map((a) => a.id));
  const saved = risk?.inputs ?? { ...p.risk?.threePoint, ...p.risk?.inputs, ...F24?.inputs, ...F31?.inputs };
  const inputs = Object.create(null);
  for (const [id, raw] of Object.entries(saved)) {
    const dist = shapes.get(String(raw?.dist || 'tri').toLowerCase());
    const spec = range(raw);
    if (ids.has(id) && dist && !checkOmlp(id, spec)) inputs[id] = { ...spec, dist };
  }
  const register = risk?.register ?? F26?.register ?? F31?.register ?? p.risk?.register;
  const source = register ?? risk?.events ?? F31?.events ?? F24?.events ?? p.risk?.events ?? [];
  const scale = register == null ? 1 : 100;
  const seen = new Set();
  const rows = (Array.isArray(source) ? source : []).map((raw) => {
    const r = raw || {};
    const prob = numeric(r.prob) / scale;
    const status = r.status || (register == null ? 'accepted' : na);
    const acts = Array.isArray(r.acts) ? [...new Set(r.acts)] : [];
    const pre = range(r);
    const post = range({ o: r.postO ?? r.o, ml: r.postMl ?? r.ml, p: r.postP ?? r.p });
    const postProb = r.postProb == null ? prob : numeric(r.postProb) / scale;
    const changed = [r.postProb, r.postO, r.postMl, r.postP].some((v) => v != null);
    const invalid = !probability(prob) || !!checkOmlp(r.id, pre);
    const issue =
      status !== 'accepted'
        ? status
        : r.weather
          ? 'Weather excluded'
          : !r.id || seen.has(r.id)
            ? 'Check ID'
            : invalid
              ? 'Check % or range'
              : !acts.length || !acts.every((id) => ids.has(id))
                ? 'Check live links'
                : r.req != null && !seen.has(r.req)
                  ? 'Check dependency'
                  : prob === 0
                    ? 'Zero probability'
                    : '';
    if (!issue) seen.add(r.id);
    const event = {
      id: r.id,
      acts,
      prob,
      ...pre,
      xg: r.xg,
      req: r.req,
      postProb,
      postO: post.o,
      postMl: post.ml,
      postP: post.p,
    };
    const rating = invalid || r.weather ? null : score({ ...pre, prob: prob * 100 });
    const validPost = probability(postProb) && !checkOmlp(r.id, post);
    return { r, status, event, issue, rating, changed, validPost, overdue: isOverdue(r, new Date(ctx.dataDate)) };
  });
  const accepted = rows.filter((x) => !x.issue);
  const events = accepted.map((x) => x.event);
  const groups = risk?.groups ?? F31?.groups ?? p.risk?.groups ?? [];
  const tracked = live.map((a) => a.id);
  const n = p.activities.length;
  const iterations = n <= 150 ? 500 : n <= 400 ? 250 : 100;
  const count = Object.keys(inputs).length;
  const excluded = rows.filter((x) => x.status === 'accepted' && x.issue).length;
  const illustrative = Object.keys(inputs).filter(
    (id) => saved[id].basis === 'template' || saved[id] === p.risk?.threePoint?.[id],
  ).length;
  const basis = illustrative ? ' (' + illustrative + ' illustrative template or demo ranges)' : '';
  const scope = `${count} duration ranges${basis}, ${Object.keys(saved).length - count} invalid or inactive inputs skipped. ${events.length} events, ${excluded} accepted entries excluded.`;
  const date = (t) => new Date(Date.parse(startISO) + finishDayOf(t) * 86400000).toISOString().slice(0, 10);
  const m = { rows, accepted, scope, date, count, iterations, ctx, cfg: { inputs, events, groups, tracked } };
  if (!tracked.length) m.error = 'No unfinished activities to simulate.';
  else if (!Object.values(inputs).some((x) => x.p > x.o) && !events.some((e) => e.p > 0 && (e.prob < 1 || e.p > e.o)))
    m.error =
      'No usable uncertainty. Supply variable O/ML/P durations or accepted schedule risks with probability, impact and live links.';
  else if (
    n > 1000 ||
    groups.length > 100 ||
    Object.keys(p.calendars || {}).length * (p.horizon || 365) > 500000 ||
    events.length > 100 ||
    events.reduce((s, e) => s + e.acts.length, 0) > 2000 ||
    p.activities.reduce((s, a) => s + (a.preds?.length || 0), 0) > 5000 ||
    (p.horizon || 0) > 50000
  )
    m.error = 'Print simulation limit exceeded. Use the Risk workspace for this network.';
  else if (!Number.isFinite(Date.parse(startISO))) m.error = 'Set the schedule start date.';
  cache.set(ctx, m);
  return m;
}

function run(m, mode) {
  if (m[mode]) return m[mode];
  if (m.error) return { error: m.error };
  try {
    const result = simulate(
      m.ctx.project,
      { ...m.cfg, mode },
      { seed, iterations: m.iterations, withoutCorrelation: false },
    );
    if (!result.ok) return (m[mode] = { error: result.error || 'Check schedule logic.' });
    const finish = Array(result.iterations).fill(0);
    for (const series of result.finish)
      series.forEach((t, i) => {
        finish[i] = Math.max(t, finish[i]);
      });
    const det = Math.max(...result.tracked.map((id) => result.det.EF[id]));
    if (!Number.isFinite(det) || !finish.every(Number.isFinite)) throw Error('Check project finish dates.');
    const q = percentiles(result, 0, finish);
    const onTime = finish.filter((t) => t <= det).length / result.iterations;
    return (m[mode] = { result, finish, det, q, onTime });
  } catch (error) {
    return (m[mode] = { error: `Simulation unavailable: ${error.message}` });
  }
}

function unavailable(m, reason, sections = []) {
  return {
    metrics: [
      ['Ranges', m.count],
      ['Eligible events', m.accepted.length],
    ],
    note: `${reason} ${m.scope}`,
    sections: sections.length ? sections : [section('Simulation unavailable', ['Required action'], [[reason]])],
  };
}
const note = (m) =>
  `${m.iterations} trials, seed ${seed}. Screening only. ${m.scope} Triangular by default. Unranged work fixed except for events. No weather, branches or resource levelling.`;
const sampled = (build) => (m) => {
  const pre = run(m, 'pre');
  return pre.error ? unavailable(m, pre.error) : build(m, pre);
};
const confidence = sampled((m, { det, q, onTime, finish, result }) => ({
  plot: { title: 'Finish contingency above CPM', kind: 'line', unit: 'calendar days',
    labels: [10,30,50,70,80,90].map(k=>'P'+k), series: [{name:'Days from deterministic finish',values:[10,30,50,70,80,90].map(k=>finishDayOf(q[k])-finishDayOf(det))}] },
  metrics: [['CPM finish', m.date(det)], ...levels.map((k) => [`P${k}`, m.date(q[k])])],
  note: `${note(m)} Latest live finish per trial. Chance by CPM: ${percent(onTime)}. ${result.unmodelled.length} activities without ranges.`,
  sections: [
    section(
      'Finish contingency',
      ['Confidence', 'Finish', 'Days vs CPM', 'By this date'],
      [10, 30, 50, 70, 80, 90].map((k) => [
        `P${k}`,
        m.date(q[k]),
        finishDayOf(q[k]) - finishDayOf(det),
        percent(finish.filter((t) => t <= q[k]).length / finish.length),
      ]),
    ),
  ],
}));
const distribution = sampled((m, { finish, det }) => {
  const bins = histogram({ finish: [finish] }, 0, 8);
  const max = Math.max(...finish);
  let total = 0;
  return {
    metrics: [
      ['Earliest', m.date(Math.min(...finish))],
      ['Latest', m.date(max)],
      ['After CPM', finish.filter((t) => t > det).length],
    ],
    note: `${note(m)} Each trial counts once at the latest live finish.`,
    chart: { title: 'Trials by finish period ending', bars: bins.map((b) => [m.date(Math.min(b.to, max)), b.n]) },
    sections: [
      section(
        'Cumulative finish distribution',
        ['From', 'Through', 'Trials', 'Share', 'Cumulative'],
        bins.map((b) => {
          total += b.n;
          return [
            m.date(b.from),
            m.date(Math.min(b.to, max)),
            b.n,
            percent(b.n / finish.length),
            percent(total / finish.length),
          ];
        }),
      ),
    ],
  };
});
const drivers = sampled((m, { result, finish }) => {
  const days = finish.map((t) => wdAt(result, t));
  const mean = days.reduce((s, t) => s + t, 0) / days.length;
  const sd = Math.sqrt(days.reduce((s, t) => s + (t - mean) ** 2, 0) / days.length);
  const top = ssiTornado({ ...result, projSdWd: sd }, 8);
  const events = crucialityTornado(result, 8);
  return {
    metrics: [
      ['Finish SD (wd)', round(sd)],
      ['Ranges', m.count],
      ['Events', result.events.length],
    ],
    note: `${note(m)} SSI = critical share × duration SD / finish SD. Cruciality counts trials with both event and critical mapped work.`,
    ...(sd && top.length
      ? { chart: { title: 'Schedule sensitivity index', bars: top.map((d) => [d.id, round(d.ssi)]) } }
      : {}),
    sections: [
      section(
        'Duration drivers (top 8)',
        ['ID', 'Activity', 'Critical share', 'SD (wd)', 'SSI'],
        top.map((d) => [d.id, d.name || d.id, percent(d.ci), round(d.sd), sd ? round(d.ssi) : 'No spread']),
        'No duration ranges.',
      ),
      section(
        'Event drivers (top 8)',
        ['Event', 'Fired', 'Cruciality'],
        events.map((e) => [e.id, e.fired, percent(e.cruciality)]),
        'No eligible risk events.',
      ),
    ],
  };
});
function register(m) {
  const sorted = [...m.rows].sort((a, b) => b.rating - a.rating);
  return {
    metrics: [
      ['Entries', sorted.length],
      ['Eligible', m.accepted.length],
      ['Overdue', sorted.filter((x) => x.overdue).length],
      ['Unassigned', sorted.filter((x) => !x.r.owner).length],
    ],
    note: 'Score (1 to 25) uses probability and most likely impact bands. Only accepted events with valid live links enter the simulation.',
    sections: [
      section(
        'Risk priority',
        ['ID', 'Risk', 'Probability', 'O/ML/P (wd)', 'Score', 'Simulation'],
        sorted.map(({ r, event: e, rating, issue }) => [
          r.id || na,
          r.title || r.name || na,
          probability(e.prob) ? percent(e.prob) : na,
          !r.weather && !checkOmlp(e.id, e) ? `${e.o}/${e.ml}/${e.p}` : na,
          rating ?? na,
          issue || 'Included',
        ]),
        'No risk register or simulation events in this schedule.',
      ),
      section(
        'Responsibility and exposure',
        ['ID', 'Status', 'Owner', 'Due', 'Linked work'],
        sorted.map(({ r, status, overdue, event }) => [
          r.id || na,
          status,
          r.owner || na,
          overdue ? `${r.due} (late)` : r.due || na,
          event.acts.join(', ') || na,
        ]),
        'No risks to assign.',
      ),
    ],
  };
}
function mitigation(m) {
  const changes = m.accepted.filter((x) => x.changed);
  const actions = section(
    'Accepted responses',
    ['ID', 'Action', 'Owner', 'Probability', 'Likely wd'],
    m.accepted.map(({ event: e, r, changed, validPost }) => [
      e.id,
      r.mitigation || na,
      r.owner || na,
      !changed ? 'No post inputs' : validPost ? `${percent(e.prob)} to ${percent(e.postProb)}` : 'Check inputs',
      validPost ? `${e.ml} to ${e.postMl}` : na,
    ]),
    'No eligible events.',
  );
  if (!changes.length)
    return unavailable(m, 'No post-mitigation probabilities or impact ranges supplied for eligible events.', [actions]);
  if (changes.some((x) => !x.validPost))
    return unavailable(m, 'Correct invalid post-mitigation inputs before comparing.', [actions]);
  const pre = run(m, 'pre');
  if (pre.error) return unavailable(m, pre.error, [actions]);
  const post = run(m, 'post');
  if (post.error) return unavailable(m, post.error, [actions]);
  return {
    metrics: [
      ['Responses', changes.length],
      ['By CPM before', percent(pre.onTime)],
      ['By CPM after', percent(post.onTime)],
    ],
    plot: { title:'Contingency before and after mitigation', kind:'bar', unit:'calendar days from CPM', labels:levels.map(k=>'P'+k),
      series:[pre,post].map((r,i)=>({name:i?'Residual':'Original',values:levels.map(k=>finishDayOf(r.q[k])-finishDayOf(r.det))})) },
    note: `${note(m)} Same seed before and after. Unspecified fields retain original values. Positive savings mean earlier finish.`,
    sections: [
      section(
        'Residual finish risk',
        ['Level', 'Before', 'After', 'Days saved'],
        levels.map((k) => [
          `P${k}`,
          m.date(pre.q[k]),
          m.date(post.q[k]),
          finishDayOf(pre.q[k]) - finishDayOf(post.q[k]),
        ]),
      ),
      actions,
    ],
  };
}
export const riskTemplates = [
  template('confidence', 'Finish confidence', 'Compare P50, P80 and P90 with the CPM finish.', confidence),
  template(
    'distribution',
    'Finish distribution',
    'Review finish frequencies and cumulative probability.',
    distribution,
  ),
  template('drivers', 'Schedule risk drivers', 'Rank activity sensitivity and event cruciality.', drivers),
  template('register', 'Risk register', 'Check exposure, mapping, ownership and overdue actions.', register),
  template('mitigation', 'Mitigation effectiveness', 'Compare original and residual finish risk.', mitigation),
];
