// F41 Levelling benchmark vs Spider: SchedMate's levelling against stored Spider results, with tolerances (never an exact-match claim where Spider's
// search is unknown). Rows come from:
//   * synthetic Spider RSC exports shipped here (hand-computed levelled dates, no client data), scored by spiderParity.js spiderParityRsc;
//   * the open project when its Spider source was exported after a levelling (the same parity check);
//   * House A s1 / s2 / s3 (Spider's published tutorial values): SKIP until the user loads their own copy of the file (never stored in the repo);
//   * the PSPLIB engine invariants (j301_1 optimum 43, j12051_2 stored order 227 d, best order replays through plain airl()).
//
//   SYNTHETIC_RSC                      [{ id, name, json }]   json = a Spider export Spider would write after RSC (hand-computed)
//   benchSynthetic()                   -> rows
//   benchOpenProject(project)          -> row | null
//   benchHouseA(project, scenario)  -> rows (project = the loaded House A file as a project, or null: reference rows that SKIP)
//   benchPsplib({ tests, j227 })       -> rows
//   goalMeter(rows)                    -> { evaluated, pass, within, fail, skip, pct, worstPct, met }
//   benchCsv(rows) / benchMarkdown(rows, meter)
// Row: { id, set, method, spider: { date, days, cost }, ours: { date, days, cost }, tol, result: 'pass' | 'within' | 'fail' | 'skip', note }
import { spiderToProject, parseSpiderDate } from '../../io/spider.js';
import { spiderParityRsc } from '../../analysis/parity/spiderParity.ts';
import { spiderAnalysis } from '../../analysis/parity/api.ts';
import { runSpiderLevel, levelledForApp } from '../../analysis/parity/spiderLevel.ts';

// ---- synthetic Spider exports (2024-01-01 is a Monday; calendar CAL = Mon-Fri 08-12 + 13-17)
const p2 = (n?: any) => String(n).padStart(2, '0');
const sd = (m?: any, d?: any, h?: any) => `${p2(m)}/${p2(d)}/24  ${p2(h)}:00:00`;
const WK = { Mon: '8', Tue: '8', Wed: '8', Thu: '8', Fri: '8' };
const base = (acts?: any, links?: any, resources?: any, assigns?: any, fin?: any, dur?: any) => ({
  project: { Code: 'SYN', Name: 'Synthetic RSC export', CurTime: '1704096000' },
  weeks: [{ Code: 'W5', Name: 'Mon-Fri', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', ...WK }],
  days: [2, 3, 4, 5, 6].flatMap((n?: any) => [{ WeekCode: 'W5', DayNumber: String(n), Start: '8:00', Fin: '12:00' }, { WeekCode: 'W5', DayNumber: String(n), Start: '13:00', Fin: '17:00' }]),
  calendars: [{ Code: 'CAL', Name: 'Mon-Fri', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', Main: 'Main', WeekCode: 'W5', ...WK }],
  excepts: [], calendarsExcepts: [],
  obsCont: [{ Calen: 'CAL', AsapStart: sd(1, 1, 8), AsapFin: fin, DurPlan: String(dur) }],
  activities: acts, links, resources, assigns,
});
const A = (code?: any, h?: any, s?: any, f?: any, x: any = {}) => ({ Code: code, Name: code, Calen: 'CAL', DPH: 'Duration', DurPlan: String(h), AsapStart: s, AsapFin: f, ...x });
const L = (p?: any, s?: any) => ({ PredCode: p, SuccCode: s, TypeSF: 'Finish-Start', LagType: 'Time', LagUnit: 'Hour', Calen: 'CAL', f_UseInSched: 'Yes', f_ResourLink: 'No' });
const R = (code?: any, n?: any) => ({ Code: code, Name: 'Crew ' + code, Number: String(n), Calen: 'CAL' });
const G = (op?: any, rc?: any) => ({ OperCode: op, ResCode: rc, Number: '1', Load: '100' });
export const SYNTHETIC_RSC = [
  // R1 capacity 1: B (8 h, shorter) first on Mon, A Tue-Wed after it, C Thu after A, D Tue after B; finish Thu 17:00, 32 working hours
  { id: 'syn-a', name: 'Shorter first on a shared crew', json: base(
    [A('A', 16, sd(1, 2, 8), sd(1, 3, 17)), A('B', 8, sd(1, 1, 8), sd(1, 1, 17)), A('C', 8, sd(1, 4, 8), sd(1, 4, 17)), A('D', 8, sd(1, 2, 8), sd(1, 2, 17))],
    [L('A', 'C'), L('B', 'D')], [R('R1', 1)], [G('A', 'R1'), G('B', 'R1'), G('C', 'R1')], sd(1, 4, 17), 32) },
  // R1 capacity 1, equal durations: the activity priority Prior (B = 10) breaks the tie, higher first: B Mon, A Tue; 16 working hours
  { id: 'syn-b', name: 'Activity priority breaks the tie', json: base(
    [A('A', 8, sd(1, 2, 8), sd(1, 2, 17)), A('B', 8, sd(1, 1, 8), sd(1, 1, 17), { Prior: '10' })],
    [], [R('R1', 1)], [G('A', 'R1'), G('B', 'R1')], sd(1, 2, 17), 16) },
];

const fmtD = (ms?: any) => { if (ms == null) return null; const d = new Date(ms); return p2(d.getUTCDate()) + '/' + p2(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear(); };
const r2 = (x?: any) => (x == null ? null : Math.round(x * 100) / 100);

function parityRow(id?: any, set?: any, name?: any, project?: any) {
  const par = spiderParityRsc(project, { tolH: 0.5 });
  if (!par || par.state === 'nothing') return null;
  const run = runSpiderLevel(project, par.options);
  const obs = (project.spiderSource.obsCont || [])[0] || {};
  return {
    id, set, method: name, kind: 'parity',
    spider: { date: obs.AsapFin && parseSpiderDate(obs.AsapFin) ? fmtD((parseSpiderDate as any)(obs.AsapFin).getTime()) : null, days: obs.DurPlan != null ? r2(parseFloat(obs.DurPlan) / 8) : null, hours: obs.DurPlan != null ? parseFloat(obs.DurPlan) : null, cost: null },
    ours: { date: run.ok ? fmtD(run.finish) : null, days: run.ok ? r2((run as any).summary.durPlanD) : null, hours: run.ok ? r2((run as any).summary.durPlanH) : null, cost: null },
    tol: 'parity', result: par.state === 'passed' ? 'pass' : par.state === 'failed' ? 'fail' : 'skip',
    note: par.activities[0] + ' / ' + par.activities[1] + ' activities within 0.5 h · ' + par.options.field + ' ' + par.options.direction + (par.state === 'edited' || par.state === 'stale' ? ' · ' + par.state : ''),
  };
}
export function benchSynthetic() {
  return SYNTHETIC_RSC.map((f?: any) => parityRow(f.id, 'synthetic', f.name, spiderToProject(f.json).project)).filter(Boolean);
}
export function benchOpenProject(project?: any) {
  if (!project || !project.spiderSource) return null;
  return parityRow('open', 'open', project.name || 'Open project', project);
}

// ---- House A (Spider tutorial, published values). Days = Spider's project duration in working days; cost is not modelled by SchedMate's levelling.
export const HOUSE_A = [
  { id: 'cf-s1', scen: 's1', method: 'cpm', spider: { date: '22/09/2009', days: 82, cost: 502094.40 }, tol: 'exact' },
  { id: 'cf-s2-std', scen: 's2', method: 'standard', opts: { field: 'start', direction: 'asc' }, spider: { date: '19/11/2009', days: 124, cost: 579234.40 }, tol: 'bound' },
  { id: 'cf-s2-adv', scen: 's2', method: 'advanced', opts: { field: 'start', direction: 'asc' }, spider: { date: null, days: 124, cost: null }, tol: 'bound' },
  { id: 'cf-s2-alap', scen: 's2', method: 'alapStart', opts: { field: 'alapStart', direction: 'asc' }, spider: { date: '11/11/2009', days: 118, cost: 568928.80 }, tol: 'pct5' },
  { id: 'cf-s2-asapd', scen: 's2', method: 'asapStartDesc', opts: { field: 'asapStart', direction: 'desc' }, spider: { date: '26/11/2009', days: 129, cost: 576878.40 }, tol: 'pct5' },
  { id: 'cf-s3-opt', scen: 's3', method: 'optimization', opts: { variant: 'best' }, spider: { date: '30/10/2009', days: 110, cost: 551768.00 }, tol: 'bound' },
  { id: 'cf-s3-optp', scen: 's3', method: 'optimizationPlus', opts: { variant: 'best' }, spider: { date: '30/10/2009', days: 110, cost: 551768.00 }, tol: 'bound' },
  { id: 'cf-s2-ham', scen: 's2', method: 'hammockCost', spider: { date: null, days: null, cost: 544608.80 }, tol: 'cost2' },
  { id: 'cf-s3-ham', scen: 's3', method: 'hammockCostOpt', spider: { date: null, days: null, cost: 519726.40 }, tol: 'cost2' },
];
/** G1 checkpoint: the open project's CPM finish (wd) and cost against House A s1 (82 wd, R$502,094.40) */
export function checkpointG1({ wd, cost }: any) {
  const target = { days: HOUSE_A[0].spider.days, cost: HOUSE_A[0].spider.cost };
  const dDays = wd == null ? null : r2(wd - (target as any).days), dCost = cost == null ? null : r2(cost - (target as any).cost);
  return { target, ours: { days: wd, cost }, dDays, dCost, met: dDays === 0 && dCost != null && Math.abs(dCost) <= 0.005 };
}
/** The reference results of the F18 board (Spider values the methods are compared with): the six House A levelling rows, with the tolerance rule of each */
export function referenceRows() {
  const order = ['cf-s2-std', 'cf-s2-adv', 'cf-s2-alap', 'cf-s2-asapd', 'cf-s3-opt', 'cf-s3-optp'];
  return order.map((id?: any) => { const c = HOUSE_A.find((x?: any) => x.id === id); return { id, scen: (c as any).scen, method: (c as any).method, field: (c as any).opts && (c as any).opts.field ? (c as any).opts.field : null, date: (c as any).spider.date, days: (c as any).spider.days, cost: (c as any).spider.cost, check: (c as any).tol }; });
}
/** project = the loaded House A file of `scenario` ('s1' | 's2' | 's3') as a project with a Spider source, or null */
export function benchHouseA(project?: any, scenario?: any) {
  return HOUSE_A.map((c?: any) => {
    const row = { id: c.id, set: 'House A ' + c.scen, method: c.method, spider: c.spider, ours: { date: null, days: null, cost: null }, tol: c.tol, result: 'skip', note: 'fixture' };
    if (!project || !project.spiderSource || scenario !== c.scen) return row;
    if (c.tol === 'cost2') return { ...row, note: 'cost' }; // Solvarium's levelling has no Spider cost model: never claimed
    if (c.method === 'cpm') {
      const a = spiderAnalysis(project);
      if (!a || !a.ok) return { ...row, result: 'fail', note: 'cpm' };
      const days = r2(a.project.durPlanD);
      return { ...row, ours: { date: fmtD(a.finish), days, cost: null }, result: Math.abs((days as any) - c.spider.days) <= 0.01 ? 'pass' : 'fail', note: '' };
    }
    const run = runSpiderLevel(project, c.opts);
    if (!run.ok) return { ...row, result: 'fail', note: run.error };
    const [yr, mo, da] = String(project.startDate || '2009-06-01').split('-').map((x?: any, i?: any) => (i === 1 ? +x - 1 : +x));
    const day0 = Date.UTC(yr, mo, da);
    const feasible = levelledForApp(project, run, { day0 }).overloads.length === 0;
    const days = r2((run as any).summary.durPlanD);
    const ok = c.tol === 'bound' ? (days as any) <= c.spider.days + 0.01 : Math.abs((days as any) - c.spider.days) <= c.spider.days * 0.05;
    return { ...row, ours: { date: fmtD(run.finish), days, cost: null }, result: !feasible ? 'fail' : ok ? (c.tol === 'pct5' ? 'within' : 'pass') : 'fail', note: feasible ? '' : 'overload' };
  });
}

// ---- PSPLIB engine invariants (tests = App state.tests from engine runSelfTests; j227 = replayJ12051 result; runs = on-demand search results { j30, j120w } = { mk, evals, total })
export function benchPsplib({ tests = [], j227 = null, runs = {} }: any = {}) {
  const find = (re?: any) => tests.find((x?: any) => re.test(x.name));
  const opt = find(/Ordering search improves/), rep = find(/best order replays identically/);
  const got43 = opt && /\b43\b/.test(String(opt.got));
  const r30 = runs.j30, r120 = runs.j120w;
  return [
    { id: 'j30', set: 'PSPLIB j30', method: 'j301_1 memetic search', spider: { date: null, days: null, cost: null }, ours: { date: null, days: r30 ? r30.mk : got43 ? 43 : null, cost: null }, tol: 'opt43', result: r30 ? (r30.mk === 43 ? 'pass' : 'fail') : !opt ? 'skip' : opt.pass && got43 ? 'pass' : 'fail', note: 'CPM 38, optimum 43' },
    { id: 'j120', set: 'PSPLIB j120', method: 'j12051_2 stored order replay', spider: { date: null, days: null, cost: null }, ours: { date: null, days: j227 ? j227.mk : null, cost: null }, tol: 'replay227', result: !j227 ? 'skip' : j227.ok && j227.mk === 227 ? 'pass' : 'fail', note: 'PlanLab AIRL 227' },
    { id: 'j120w', set: 'PSPLIB j120', method: 'j12051_2 warm-started search', spider: { date: null, days: null, cost: null }, ours: { date: null, days: r120 ? r120.mk : null, cost: null }, tol: 'le227', result: !r120 ? 'skip' : r120.mk <= 227 ? 'pass' : 'fail', note: r120 ? '' : 'run' },
    { id: 'replay', set: 'PSPLIB', method: 'best order replay (plain airl)', spider: { date: null, days: null, cost: null }, ours: { date: null, days: null, cost: null }, tol: 'replay', result: !rep ? 'skip' : rep.pass ? 'pass' : 'fail', note: rep ? String(rep.got) : '' },
  ];
}

/** The five suites of the board: [{ id, pass, total, skip }] (within counts as pass; a skipped row is in the total, never in pass) */
export function suiteChips(rows?: any) {
  const suiteOf = (id?: any) => (id === 'cf-s2-ham' || id === 'cf-s3-ham' ? 'ham' : id.startsWith('cf-s1') ? 's1' : id.startsWith('cf-s2') ? 's2' : id.startsWith('cf-s3') ? 's3' : ['j30', 'j120', 'j120w', 'replay'].includes(id) ? 'psplib' : null);
  return ['s1', 's2', 's3', 'ham', 'psplib'].map((k?: any) => {
    const rs = rows.filter((r?: any) => suiteOf(r.id) === k);
    return { id: k, pass: rs.filter((r?: any) => r.result === 'pass' || r.result === 'within').length, total: rs.length, skip: rs.filter((r?: any) => r.result === 'skip').length };
  });
}

/**
 * The seeded ordering search of the app (E.createOptimizer, the same call App.runOptimize makes) on one project, with the run controls of the board:
 * effort (the iterations: quick x0.25, standard x1, deep x4 of the app's own count), seed, and stop at bound (stop as soon as the best makespan is at or under stopAt).
 * opts { seed, effort, stopAt, iters (overrides the effort), warm (a stored order to start from), budgetMs, now } -> { mk, evals, total, stoppedAtBound, ms, order }
 */
export function runBenchSearch(E?: any, project?: any, { seed = 12, effort = 'standard', stopAt = null, iters = null, warm = null, budgetMs = 30000, now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) }: any = {}) {
  const auto = (project.activities.length > 60 ? 88000 : 20000) * (({ quick: 0.25, standard: 1, deep: 4 } as Record<string, any>)[effort] ?? 1);
  const want = Math.max(50, Math.min(200000, Math.round(iters ?? auto)));
  const opt = E.createOptimizer(project, { objective: 'time', seed, iters: want, ...(warm ? { warmStarts: [warm] } : {}) });
  const total = opt.total ?? want, t0 = now();
  let best = Infinity, stoppedAtBound = false;
  while (opt.iter < total) {
    const e = opt.step();
    if (e.bestMakespan < best) best = e.bestMakespan;
    if (stopAt != null && best <= stopAt) { stoppedAtBound = true; break; }
    if (opt.iter % 64 === 0 && now() - t0 > budgetMs) break;
  }
  const b = opt.best;
  return { mk: b.score, evals: opt.iter, total, stoppedAtBound, ms: Math.round((now() - t0) * 10) / 10, order: b.order };
}

/** >= 90 % of the evaluated rows pass (within counts), and no row more than 5 % longer than Spider */
export function goalMeter(rows?: any) {
  const ev = rows.filter((r?: any) => r.result !== 'skip');
  const n = (k?: any) => rows.filter((r?: any) => r.result === k).length;
  let worst: any = null;
  for (const r of ev) if (r.spider && r.spider.days && r.ours && r.ours.days != null) { const pct = (r.ours.days - r.spider.days) / r.spider.days * 100; if (worst == null || pct > worst.pct) worst = { id: r.id, pct: Math.round(pct * 10) / 10 }; }
  const good = n('pass') + n('within');
  const pct = ev.length ? Math.floor((good / ev.length) * 1000) / 10 : 0;
  return { evaluated: ev.length, pass: n('pass'), within: n('within'), fail: n('fail'), skip: n('skip'), pct, worst, met: ev.length > 0 && pct >= 90 && !(worst && worst.pct > 5) };
}

const cell = (v?: any) => (v == null ? '' : String(v));
export function benchCsv(rows?: any) {
  const head = 'id,set,method,spider_date,spider_days,spider_cost,ours_date,ours_days,tolerance,result,note';
  return head + '\n' + rows.map((r?: any) => [r.id, r.set, r.method, r.spider.date, r.spider.days, r.spider.cost, r.ours.date, r.ours.days, r.tol, r.result, r.note].map((x?: any) => '"' + cell(x).replace(/"/g, '""') + '"').join(',')).join('\n') + '\n';
}
export function benchMarkdown(rows?: any, m?: any) {
  const lines = ['| # | Set | Method | Spider days | Solvarium days | Tolerance | Result |', '|---|---|---|---|---|---|---|'];
  rows.forEach((r?: any, i?: any) => lines.push(`| ${i + 1} | ${r.set} | ${r.method} | ${cell(r.spider.days)} | ${cell(r.ours.days)} | ${r.tol} | ${r.result} |`));
  if (m) lines.push('', `Goal: ${m.pass + m.within} of ${m.evaluated} evaluated within tolerance (${m.pct} %), ${m.skip} skipped${m.worst ? `, worst ${m.worst.pct} % (${m.worst.id})` : ''}: ${m.met ? 'met' : 'not met'}.`);
  return lines.join('\n') + '\n';
}
