// Chat skills that sit on workspace logic (SCN-003, TLC-004, TLC-010, GEN-014, GEN-015). state/agentChat.js agentSend loads this module only when
// the wording asks for one of them, so nothing here is in the entry script. Each skill returns the agent reply ({ role, text, ... }) or null (the
// normal chat path goes on).
//
//   chatWire(app, msg)        the dispatcher agentSend calls (a promise for the strategy generator, a plain reply otherwise)
//   chatScenarios(app, msg)   "Compare: A vs B; C" and "what if X" -> one scenario per what-if (creator agent, parent = the schedule on screen,
//                             note = the sentence) + the comparison table (finish, delta, cost, peak). Plain edits and generative what-ifs
//                             (workspace/logic/generative.js) both land here; a name that does not resolve is a question, never a guess.
//   chatGenerate(app, intent) "generate 5 strategies" -> the Pareto front of lever strategies (workspace/logic/generate.js) as a table, kept on
//                             app._genStrategies; chatSaveTop: "save the top 3" turns them into scenarios.
//   addScenario(app, s)       XLG-234: a scenario made by a pane (F155 weather), lodged like a what-if
//   chatTlChart(app, msg)     "make a TL chart [from 0 to 1200 in 12 spans]" -> a NEW chart in the library, the mapping used, what was left off, and a
//                             report (Markdown) with the chart embedded as an SVG image
import { promptScenarios } from './optRun.ts';
import { scenarioMeta } from './scenarioOps.ts';
import { strategyTable, orderTable } from './generate.ts';
import { generateAsync } from './generateAsync.ts';
import { parseGeometry, deriveChart, libraryOf, addChart, toF72 } from '../../analysis/tlchart/derive.ts';
import { setupOf, lobModel, lobScene, lobSvg } from './lob.ts';
import { resolveGenerativeIntent } from '../../agent/agent.ts';
import { applyIntent, whatIfRows, whatIfTable } from './generative.ts';
import { tr } from '../../i18n/index.ts';
import { finishDayOf } from '../../util/finishDay.js';
import { scenarioEngine, planFor, planForAsync, PLAN_NAME } from './scenarioPlan.ts';
import { BIG } from './offPage.ts';
import { weatherStore, wxPerAct } from '../../analysis/risk/weather.ts';
import { records } from '../../analysis/timecost/model.ts';
import { WANTS_GENERATIVE } from './generativeGate.ts';
import { mcWhatIfAsync } from './mcWhatIf.ts';
import { scheduleSig } from '../../analysis/risk/runState.ts';
import '../../i18n/ws/register.ts'; // the ws.pls strings are lazy; this module is lazy too, so it brings them along

export const WANTS_SCENARIOS = /^\s*(?:compare|what\s+if)\b.*(?:\svs\.?\s|\sversus\s|;)/i;
export const WANTS_TLCHART = /\b(?:make|create|build|draw|derive)\b.*\b(?:tl|time[- ]location)\s+chart\b/i;
// GEN-013 wording that reaches resolveGenerativeIntent (the same alternation sits in agentChat.js agentSend; test:generative compares them)
export { WANTS_GENERATIVE } from './generativeGate.ts';

// FEAT-01: the what-if table scores every row on the plan the F80 Scenarios window uses (scenarioPlan.js: AIRL unless the planner chose CPM / Spider RSC),
// with the CPM finish beside it, so a second vessel shows its levelled gain instead of "+0 on CPM". From 2,000 activities the levelling of each row is made
// off the page first (schedule API levelAsync) and the rows read those plans. AGT-001: the solves go through the schedule API.
const solverOf = (app: any, plans: Map<any, any> | null = null) => {
  const S = app.schedule(), engine = scenarioEngine(app), memo = new Map<any, any>();
  const plan = (p: any, order?: any) => {
    if (order) return planFor(app, p, { engine, order, cpm: S.cpm, level: S.level, rank: S.order });
    if (plans && plans.has(p)) return plans.get(p);
    if (!memo.has(p)) memo.set(p, planFor(app, p, { engine, order: p === app.project ? app.order : null, cpm: S.cpm, level: S.level, rank: S.order }));
    return memo.get(p);
  };
  return { engine, plan,
    solve: (p: any, order?: any) => { const x = plan(p, order); return { makespan: app.span(x.res), res: x.res, cpm: app.span(x.cpm), used: x.used }; },
    levelled: (p: any) => { const x = plan(p); return x.used === 'cpm' ? S.cpm(p) : x.res; }, // the plan the SIMOPS check of a what-if reads
    cost: (p: any, r: any) => { try { return S.costs(p, r.res).total; } catch { return null; } } };
};
/** NFR-003: the levelled plans of the open schedule and of each scenario, made off the page (one engine job each), as planFor would return them */
async function plansAsync(app: any, projects: any[]) { // one plan function (scenarioPlan.planForAsync): the engine of F80, AIRL in the schedule API's worker, Spider RSC in its pool
  const S = app.schedule(), engine = scenarioEngine(app), out = new Map<any, any>();
  for (const p of projects) { if (out.has(p)) continue; out.set(p, await planForAsync(app, p, { engine, order: p === app.project ? app.order : null, cpm: S.cpm, level: S.level, rank: S.order, levelAsync: S.levelAsync })); }
  return out;
}
/** FEAT-03: the Weather screen's per-operation workable shares (hindcast + operation limits of the open version, or the in-memory ones), with the
 *  start month of each activity on the open schedule's CPM, for weather_downtime; null when nothing is stored */
export function weatherOf(app: any) {
  try {
    const c = app._custom, cid = c && c.proj ? c.proj.cutoffId : null, mem = ((app.state.an && app.state.an.risk) || {}).wxMem || {};
    const S = cid ? records() : { loadRecords: (x: any, k: string) => mem[k] || [], saveRecord: () => null, deleteRecord: () => false };
    const per = wxPerAct(weatherStore(S, cid || 'mem'));
    if (!Object.keys(per.perAct).length) return null;
    const cpm = app.schedule().cpm(app.project), day0 = app.startUTC ? app.startUTC() : Date.UTC(2024, 6, 15);
    return { perAct: per.perAct, source: per.source, startMonth: (id: string) => (cpm.ES && cpm.ES[id] != null ? new Date(day0 + cpm.ES[id] * 86400000).getUTCMonth() : null) };
  } catch { return null; }
}
const tableLabels = () => ({ scenario: tr('ws.pls.wt_scenario'), finish: tr('ws.pls.wt_finish'), change: tr('ws.pls.wt_change'), cost: tr('ws.pls.wt_cost'), peak: tr('ws.pls.wt_peak'), cpm: tr('ws.pls.wt_cpm'), space: tr('ws.pls.wt_space'), resolved: tr('ws.pls.wt_resolved') });
const lodge = (app: any, list: any[], s: any, live: any, note: any) => {
  const meta = scenarioMeta(list, { name: s.name, creator: 'agent', dataDate: app.state.startDate || null, parent: app.activeScenarioId || null });
  return { ...meta, note, prompt: s.prompt, intent: s.intent || null, project: app.cloneProject(s.project), base: app.cloneProject(live).activities, order: (s.order || app.order || []).slice(), orderRule: app.orderRule, changeBaseline: app.changeBaseline || null, wasLeveled: false };
};
const bump = (app: any) => { app.saveScenarios(); app.setState((s: any) => ({ scenRev: (s.scenRev || 0) + 1 })); };
/** XLG-234: one scenario from a pane (F155 weather), lodged like a chat what-if and booked as the last what-if (the F154 book takes it) */
export function addScenario(app: any, { name, project, note }: { name: any; project: any; note: any }) {
  const live = app.project, e = lodge(app, app.scenarios || [], { name, project, prompt: note }, live, note);
  app.scenarios = [...(app.scenarios || []), e]; bump(app);
  app._lastWhatIf = { project: live, ids: [e.id] };
  return e;
}

export function chatScenarios(app: any, msg: any) {
  const live = app.project, big = live.activities.length >= BIG, sv = solverOf(app);
  // under 2,000 activities every row is levelled here; from 2,000 the scenarios are made on CPM (space checked on CPM), then levelled off the page
  const x = promptScenarios(live, msg, big ? (p: any) => { const r = app.schedule().cpm(p); return { makespan: app.span(r), res: r }; } : sv.solve, sv.cost, { solve: big ? app.schedule().cpm : sv.levelled, weather: weatherOf(app) });
  if (!x.scenarios.length) {
    const q = x.skipped.length === 1 && resolveGenerativeIntent(live, x.skipped[0].prompt);
    return q ? { role: 'agent', mode: 'rules', chips: [], warn: true, text: x.skipped[0].why } : null; // a question from the generative parser; else the normal chat path answers
  }
  if (!big) return landScenarios(app, { ...x, table: whatIfTable(x.rows, tableLabels()) }, msg, sv);
  return plansAsync(app, [live, ...x.scenarios.map((s: any) => s.project)]).then(plans => {
    if (app.project !== live) return { role: 'agent', mode: 'rules', chips: [], warn: true, text: tr('ws.pls.gen_dropped') };
    const lv = solverOf(app, plans), rows = whatIfRows([{ name: tr('ws.pls.open_schedule'), project: live }, ...x.scenarios], lv.solve, lv.cost);
    return landScenarios(app, { ...x, rows, table: whatIfTable(rows, tableLabels()) }, msg, lv);
  });
}
/** the plan engine the rows were scored on, and how many rows fell back to CPM (a levelling that failed) */
const planNote = (sv: any, rows: any[]) => { const used = rows.map(r => r.used).filter(Boolean), fell = sv.engine !== 'cpm' ? used.filter(u => u === 'cpm').length : 0; return { plan: (PLAN_NAME as Record<string, string>)[sv.engine], fell }; };
const spaceLines = (s: any) => {
  const sp = s.space; if (!sp) return [];
  return [...sp.resolved.map((v: any) => tr('ws.pls.wt_simops_fixed', { a: v.a, b: v.b, group: v.group })), ...sp.left.map((v: any) => tr('ws.pls.wt_simops_left', { a: v.a, b: v.b, group: v.group })),
    ...sp.windows.map((w: any) => tr(w.due != null && w.F > w.due ? 'ws.pls.wt_window_due' : 'ws.pls.wt_window_rel', { id: w.id, due: w.due, release: w.release, F: w.F, S: w.S }))];
};
function landScenarios(app: any, x: any, msg: any, sv: any) {
  const live = app.project;
  let list = app.scenarios || [];
  const names: string[] = [];
  for (const s of x.scenarios) { const e = lodge(app, list, s, live, x.scenarios.length === 1 ? String(msg).trim() : s.prompt); names.push(e.name); list = [...list, e]; }
  app.scenarios = list; bump(app);
  app._lastWhatIf = { project: live, ids: list.slice(-x.scenarios.length).map((e: any) => e.id) }; // FEAT-18: "export the comparison to Excel" books these
  const n = x.scenarios.length, caveats = x.scenarios.flatMap((s: any) => [...(s.notes || []), ...(s.caveats || []), ...spaceLines(s)].map((c: any) => `- ${s.name}: ${c}`));
  const pn = planNote(sv, [live, ...x.scenarios].map((s, i) => ({ used: i ? sv.solve(s.project, s.order).used : sv.solve(live).used })));
  return {
    role: 'agent', mode: 'rules', chips: [], scenarios: names,
    text: [tr('ws.pls.wt_head', { n, unit: app.unit(), plan: pn.plan }) + (pn.fell ? ' ' + tr('ws.pls.wt_fell', { n: pn.fell }) : ''), '', x.table,
      ...(caveats.length ? ['', tr('ws.pls.wt_reading'), ...caveats] : []),
      ...(x.skipped.length ? ['', tr('ws.pls.wt_not_made'), ...x.skipped.map((k: any) => `- "${k.prompt}": ${k.why}`)] : [])].join('\n'),
  };
}
/** GEN-013 model path: one intent object (from the model's JSON) validated by applyIntent, then a scenario + table like the rules path; a refusal is a question */
export function chatIntentScenario(app: any, intent: any, msg: any) {
  const live = app.project, sv = solverOf(app), r: any = applyIntent(live, intent, { solve: sv.levelled, weather: weatherOf(app) });
  if (!r.ok) return { role: 'agent', mode: 'rules', chips: [], warn: true, text: r.clarify };
  const sc = { name: String(msg || r.summary).slice(0, 60), prompt: msg, intent, project: r.project, changeSet: r.changeSet, notes: r.notes, caveats: r.caveats, order: r.order, space: r.space };
  const rows = whatIfRows([{ name: tr('ws.pls.open_schedule'), project: live }, sc], sv.solve, sv.cost);
  return landScenarios(app, { scenarios: [sc], skipped: [], rows, table: whatIfTable(rows, tableLabels()) }, msg, sv);
}

// GEN-015: the strategy generator from chat. The front stays on the app (not persisted) until "save the top N".
export async function chatGenerate(app: any, intent: any) {
  const live = app.project, n = Math.max(1, Math.min(12, intent.n || 5)), opt = (live.ext || {}).OPT || {}, order = intent.vary === 'order';
  const g: any = await generateAsync(live, { levers: opt.levers, exclusion: opt.exclusion, cfg: opt.cfg, maxStrategies: n, budgetMs: intent.budgetMs || 8000, seed: 12, objective: intent.objective || 'finish', ...(order ? { vary: 'order', orderGroups: intent.groups || null } : intent.vary === 'methods' ? { vary: 'methods' } : {}) });
  if (app.project !== live) return { role: 'agent', mode: 'rules', chips: [], warn: true, text: tr('ws.pls.gen_dropped') };
  app._genStrategies = { project: live, g, text: intent.text || '' };
  if (order) { // GEN-016: durations, methods and vessel counts as planned; only the order of work changes
    const dim = g.space.dims.find((d: any) => d.groups), groups = dim ? dim.groups.join(', ') : g.space.dims.map((d: any) => d.label).join(', ');
    if (!g.space.dims.length) { app._genStrategies = null; return { role: 'agent', mode: 'rules', chips: [], warn: true, text: tr('ws.pls.gen_order_nothing') }; } // honest: nothing to reorder, not a one-row table
    const text = [tr('ws.pls.gen_order_title', { n: g.strategies.length, tried: g.tried, groups }), '', orderTable(g, app.unit()), '',
      ...(g.why === 'budget' ? [tr('ws.pls.gen_budget')] : []), ...(g.skipped.exclusion || g.skipped.windows ? [tr('ws.pls.gen_skipped', { x: g.skipped.exclusion, w: g.skipped.windows })] : []), tr('ws.pls.gen_order_save')].join('\n');
    return { role: 'agent', mode: 'rules', chips: [], strategies: g.strategies.map((s: any) => ({ rank: s.rank, label: s.label, finish: s.finish, cost: s.cost })), text };
  }
  if (intent.vary === 'methods' && !g.space.dims.length) { app._genStrategies = null; return { role: 'agent', mode: 'rules', chips: [], warn: true, text: tr('ws.pls.mth_gen_nothing') }; } // FEAT-15: no scope names alternative methods
  if (!g.space.dims.length) { app._genStrategies = null; return { role: 'agent', mode: 'rules', chips: [], warn: true, text: tr('ws.pls.gen_nothing') }; } // honest: no resources, methods or levers to vary
  if (g.strategies.length === 1 && g.tried > 1 && g.baseline && g.strategies[0].finish === g.baseline.finish && g.strategies[0].cost === g.baseline.cost) { app._genStrategies = null; return { role: 'agent', mode: 'rules', chips: [], warn: true, text: tr('ws.pls.gen_tie', { tried: g.tried, space: g.space.size }) }; } // honest: the levers do not bind, not a one-row table
  const base = Object.fromEntries(live.resources.map((r: any) => [r.id, r.cap]));
  const text = [tr('ws.pls.gen_title', { n: g.strategies.length, tried: g.tried, space: g.space.size }), '', strategyTable({ ...g, base0: base }, app.unit()), '',
    tr('ws.pls.gen_front', { front: g.front }), ...g.strategies.flatMap((s: any) => (s.caveats.length ? [`- ${s.label}: ${s.caveats.join(' ')}`] : [])),
    ...(g.why === 'budget' ? [tr('ws.pls.gen_budget')] : []), ...(g.skipped.exclusion || g.skipped.windows ? [tr('ws.pls.gen_skipped', { x: g.skipped.exclusion, w: g.skipped.windows })] : []), '', tr('ws.pls.gen_save')].join('\n');
  return { role: 'agent', mode: 'rules', chips: [], strategies: g.strategies.map((s: any) => ({ rank: s.rank, label: s.label, finish: s.finish, cost: s.cost })), text };
}
export function chatSaveTop(app: any, intent: any) {
  const held = app._genStrategies;
  if (!held || held.project !== app.project || !held.g.strategies.length) return { role: 'agent', mode: 'rules', chips: [], warn: true, text: tr('ws.pls.gen_none') };
  const take = intent.all ? held.g.strategies : held.g.strategies.slice(0, Math.max(1, intent.n || 3)), live = app.project, orderMode = held.g.mode === 'order';
  let list = app.scenarios || []; const names: string[] = [];
  for (const s of take) { const e = lodge(app, list, { name: s.label, prompt: intent.text, project: s.project, order: s.order }, live, orderMode ? held.text || s.label : `Generated strategy ${s.rank}: ${s.caveats.join(' ') || 'as planned'}`); names.push(e.name); list = [...list, e]; }
  app.scenarios = list; bump(app);
  return { role: 'agent', mode: 'rules', chips: [], scenarios: names, text: tr('ws.pls.gen_saved', { n: names.length, names: names.join(', ') }) };
}

/** The chart as an SVG string, drawn by the same functions the time-location window uses. */
export function chartSvg(project: any, plan: any, chart: any) {
  const ext = { ...(project.ext || {}), F72: toF72(chart) };
  return lobSvg(lobScene(lobModel(project, plan, setupOf(ext), ext), { width: 900, height: 560, title: chart.name }));
}

export function chatTlChart(app: any, msg: any) {
  const p = app.project, r: any = deriveChart(p, { geometry: parseGeometry(msg) });
  if (!r.ok) return { role: 'agent', mode: 'rules', chips: [], warn: true, text: r.message };
  const saved = addChart(libraryOf(p.ext), r), chart = saved.lib.charts[saved.lib.charts.length - 1];
  app.wsSetExt('TLC', saved.lib, 'Time-location chart saved · ' + saved.name);
  const map = ['| Activity | Position from | Start | Finish |', '|---|---|---|---|', ...r.mapping.slice(0, 15).map((m: any) => `| ${m.id} ${m.name} | ${m.source}: ${m.token} | ${m.xs} | ${m.xf} |`)];
  const off = r.excluded.length ? ['', `Left off (${r.excluded.length}): ` + r.excluded.slice(0, 12).map((e: any) => `${e.id} (${e.reason})`).join(', ') + (r.excluded.length > 12 ? ', …' : '')] : [];
  const head = `Time-location chart "${saved.name}" saved as a new chart (${r.summary}). No other chart was changed. Positions are ${r.dataSource === 'udf' ? 'read from the UDFs' : 'kept in the chart only, not written to the schedule'}.`;
  const body = [head, '', 'Mapping used' + (r.mapping.length > 15 ? ` (first 15 of ${r.mapping.length})` : '') + ':', '', ...map, ...off];
  let svg = ''; try { svg = chartSvg(p, app.curSchedule(), chart); } catch { /* the report goes without the picture */ }
  const img = svg ? ['', `![${saved.name}](data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))})`] : [];
  return {
    role: 'agent', mode: 'rules', chips: [], chartId: saved.id,
    text: [...body, '', 'Open the Time-location window, tab Library, to open, rename or write it back as UDFs.'].join('\n'),
    skillRun: { title: 'Time-location chart report · ' + saved.name, open: { feature: 'F72' }, file: 'time-location-chart.md', markdown: ['# ' + saved.name, '', ...body, ...img].join('\n') },
  };
}

// T-04-08: "what if there is weather risk, about 10% downtime on the overall schedule" -> a Monte Carlo on a COPY (workspace/logic/mcWhatIf.js, SolvaRisk):
// P50 / P80 / P90 finish against the deterministic finish, the assumptions stated, and a "Show criticality" chip that turns on the Gantt colouring from this run.
// Nothing is edited (no proposal, no Accept). The run always goes to the worker pool (mcPool.startSimulation; inline slices where no worker starts), so the page stays free.
const SOLVER = 'Solvarium risk (SolvaRisk, Monte Carlo)';
const dLabel = (r: any, wd: boolean) => (r.dDays === 0 ? '0 d' : (r.dDays > 0 ? '+' : '') + r.dDays + ' d' + (wd && r.dWd !== r.dDays ? ' (' + (r.dWd > 0 ? '+' : '') + r.dWd + ' wd)' : ''));
export async function chatMcWhatIf(app: any, intent: any) {
  const live = app.project, warn = (text: string) => ({ role: 'agent', mode: 'rules', chips: [], warn: true, text });
  const big = live.activities.length >= BIG, startDate = app.state.startDate || '2024-07-15';
  const r: any = await mcWhatIfAsync(live, intent, { startDate, ...(app._mcOpts || {}) });
  if (app.project !== live) return warn(tr('ws.pls.gen_dropped'));
  if (!r.ok) return warn(r.why === 'empty' ? tr('ws.pls.mc_empty') : r.why === 'scope' ? tr('ws.pls.mc_scope', { scope: r.label }) : r.why === 'pct' ? tr('ws.pls.gen_nothing') : tr('ws.pls.mc_fail', { why: r.error || 'no result' }));
  const f = r.facts, pct = +intent.pct, shape = intent.shape || 'tri', id = 'mc' + Date.now().toString(36);
  const f1 = (x: number) => String(Math.round(x * 100) / 100);
  app._mcRuns = { ...(app._mcRuns || {}), [id]: { project: live, res: r.res, intent } };
  const rows: Array<[string, any, string?]> = [['Baseline', f.baseline, tr('ws.pls.mc_row_base')], ['P50', f.p50], ['P80', f.p80], ['P90', f.p90]];
  const table = [`| ${tr('ws.pls.mc_col_level')} | ${tr('ws.pls.mc_col_finish')} | ${tr('ws.pls.mc_col_delta')} |`, '|---|---|---|', ...rows.map(([k, x, lbl]) => `| ${lbl || k} | ${x.date} | ${k === 'Baseline' ? '—' : dLabel(x, true)} |`)];
  const text = [tr('ws.pls.mc_head', { solver: SOLVER, pct, scope: intent.scope === 'overall' || !intent.scope ? tr('ws.pls.mc_overall') : r.label, n: r.affected, of: r.of }), '', ...table, '',
    tr('ws.pls.mc_chance', { p: Math.round(f.pBaseline * 100) }), '',
    tr('ws.pls.mc_assume', { shape: tr('ws.pls.mc_shape_' + shape), pct, max: pct * 2, ml: f1(1 + pct / 100), hi: f1(1 + pct / 50), it: f.iterations.toLocaleString('en-GB'), seed: f.seed, tracked: f.trackedId + ' ' + f.tracked }),
    ...(big ? [tr('ws.pls.mc_big', { n: live.activities.length, it: f.iterations.toLocaleString('en-GB') })] : []), '', tr('ws.pls.mc_reading'), tr('ws.pls.mc_show_hint')].join('\n');
  return { role: 'agent', mode: 'rules', chips: [], mcWhatIf: { id, p50: f.p50.date, p80: f.p80.date, p90: f.p90.date, baseline: f.baseline.date, seed: f.seed, iterations: f.iterations }, refs: [{ kind: 'mcCrit', id, label: tr('ws.pls.mc_chip_crit') }], text };
}
/** the chip: the run's result goes where the Risk tab writes its own (an.risk.result) and the Gantt colour mode is switched on. Session only, nothing is saved to the version. */
export function showMcCriticality(app: any, id: string) {
  const held = (app._mcRuns || {})[id];
  if (!held || held.project !== app.project) { app.toastUndo(tr('ws.pls.mc_crit_gone')); return false; }
  const stamp = { iterations: held.res.iterations, seed: held.res.seed, mode: 'pre', rc: false, parity: 'n/a', rev: (app.agentProjectTag ? app.agentProjectTag().version : '') || '', whatIf: held.intent.text || 'mc_what_if', sched: scheduleSig(app.project) };
  app.setState((s: any) => { const prev = (s.an || {}).risk || {}; return { an: { ...(s.an || {}), risk: { ...prev, result: { ...held.res, stamp }, ganttColor: 'crit' } }, tab: 'gantt' }; });
  app.toastUndo(tr('ws.pls.mc_crit_on'));
  return true;
}

/** generative wording -> the strategy generator (promise), save the top N, or a scenario per what-if; null when the sentence is none of these */
export function chatGenerative(app: any, msg: any) {
  if (!WANTS_GENERATIVE.test(msg)) return null;
  const g: any = resolveGenerativeIntent(app.project, msg);
  if (g && g.kind === 'generate') return chatGenerate(app, g);
  if (g && g.kind === 'save_top') return chatSaveTop(app, g);
  if (g && g.kind === 'mc_what_if') return chatMcWhatIf(app, g);
  if (g && g.kind === 'clarify') return { role: 'agent', mode: 'rules', chips: [], warn: true, text: g.question };
  return g || /^\s*what\s+if\b/i.test(msg) ? chatScenarios(app, msg) : null;
}

// FEAT-18: "export the comparison to Excel" / "ekspor perbandingan ke Excel" -> the F80 scenario book (scenarioOps.scenarioBook, io/xlsxGantt.js) of the
// scenarios of the last what-if turn (all scenarios when there was none), dated on the same plan as the chat table (scenarioPlan.planFor), downloaded.
export const WANTS_BOOK = /\b(?:export|download|ekspor|unduh)\b.*\b(?:comparison|scenarios?|what-?ifs?|perbandingan|skenario)\b.*\b(?:excel|xlsx|workbook|book|buku)\b|\b(?:excel|xlsx)\b.*\b(?:comparison|scenario|perbandingan|skenario)\b.*\b(?:export|download|ekspor|unduh)\b/i;
// XLG-7: with an imported vessel workbook open, that workbook is the template: each scenario is a Gantt sheet in its format with its own
// milestone sheet (io/xlsxGantt.js scenarioNtp); the F115 viewer shows the same book. Returns { error } or { out, picked, entries, tables, plan }.
export async function chatBook(app: any, report?: any) {
  const live = app.project, all = app.scenarios || [], last = app._lastWhatIf && app._lastWhatIf.project === live ? app._lastWhatIf.ids : null;
  const picked = last ? all.filter((s: any) => last.includes(s.id)) : all.slice(-10);
  if (!picked.length) return { error: 'ws.pls.book_chat_none' };
  const [{ scenarioBook, keyDates }, { scenariosToGanttWorkbook, addDays }] = await Promise.all([import('./scenarioOps.ts'), import('../../io/xlsxGantt.js')]);
  if (app.project !== live) return { error: 'ws.pls.gen_dropped' };
  const sv = solverOf(app), withCal = (p: any) => (p.calendars ? p : { ...p, calendars: live.calendars });
  const carry = (s: any) => ({ id: s.id, variantOf: s.variantOf, variant: s.variant, simop: s.simop || '', note: s.note || s.prompt || '' });
  const entries = [{ id: 'open', name: tr('ws.pls.open_schedule'), parentName: '', creator: '', dataDate: app.state.startDate || '', project: live, res: sv.plan(live).res },
    ...picked.map((s: any) => ({ ...carry(s), name: s.name, parentName: '', creator: s.creator, dataDate: s.dataDate || '', project: withCal(s.project), base: s.base, res: sv.plan(s.project, s.order).res }))];
  const resOf = new Map<any, any>(entries.map(e => [e.project, e.res]));
  const solve = (p: any) => { const r = resOf.get(p); let cost = null; try { cost = app.schedule().costs(p, r).total; } catch { /* no cost model */ } return { makespan: app.span(r), finish: app.fmtDate ? app.fmtDate(finishDayOf(r.makespan)) : r.makespan, critical: r.critical ? r.critical.size : '', cost }; };
  const day0 = app.day0ISO ? app.day0ISO() : (app.state.startDate || '2024-07-15'), unit = app.unit ? app.unit() : 'd', plan = (PLAN_NAME as Record<string, string>)[sv.engine];
  const tables = scenarioBook(entries, { keys: keyDates(live, null, day0, addDays), solve, unit, day0, addDays, rate: live.penaltyPerDay, standbyRate: live.dayCost, currency: live.currency, title: live.name, plan, summaryNotes: ['Dates: ' + plan + ' plan'] });
  const c = app._custom && live.key === 'custom' && app._custom.kind === 'XLSX' && app._custom.raw ? app._custom : null;
  const out = scenariosToGanttWorkbook(entries, { day0, title: live.name, tables, meta: c ? c.meta : {}, template: c ? c.raw : null, report });
  return { out, picked, entries, tables, plan };
}
export async function chatExportBook(app: any, _msg?: any) {
  const b: any = await chatBook(app);
  if (b.error) return { role: 'agent', mode: 'rules', chips: [], warn: true, text: tr(b.error) };
  const { out, picked, entries, tables, plan } = b;
  const name = (app.exportBase ? app.exportBase() : 'schedule') + '-scenarios.' + (out.template ? 'xlsm' : 'xlsx');
  if (app.downloadBlob && typeof Blob !== 'undefined') app.downloadBlob(name, new Blob([out.buf], { type: out.template ? 'application/vnd.ms-excel.sheet.macroEnabled.12' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  return { role: 'agent', mode: 'rules', chips: [], scenarios: picked.map((s: any) => s.name), book: { name, bytes: out.buf.byteLength, sheets: tables.length },
    text: [tr('ws.pls.book_chat_done', { name, n: picked.length, plan }), '', ...entries.map((e: any) => '- ' + e.name)].join('\n') };
}

export const chatWire = (app: any, msg: any) => (WANTS_BOOK.test(msg) ? chatExportBook(app, msg) : WANTS_TLCHART.test(msg) ? chatTlChart(app, msg) : WANTS_SCENARIOS.test(msg) ? chatScenarios(app, msg) : chatGenerative(app, msg));
export const chatWireAsync = async (app: any, msg: any) => chatWire(app, msg);
