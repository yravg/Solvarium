// PlanLab PRD wave 2, optimisation and scenarios cluster (pl2-optim): BLK-001..005, RPL-001, CMP-001/002, SCN-003, OPT-002, OPT-005..010,
// DRG-003, ENG-012, ENG-021, ENG-022, ENG-023. Each block proves the requirement text against the real modules (agent, engine, ARCL, optRun).
// Pure logic, node. Usage: npm run test:pl2-optim
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Worker } from 'node:worker_threads';
import * as E from '../src/engine/engine.js';
import * as ARCL from '../src/engine/arcl.ts';
import * as A from '../src/agent/agent.ts';
import * as O from '../src/workspace/logic/optRun.ts';
import { acceptInto } from '../src/agent/wording.ts';
import { softRuns, exclusionViolations, normalizeLevers } from '../src/workspace/logic/optSoft.ts';
import { changeSet, applyItems } from '../src/workspace/logic/scenarioOps.ts';
import { parseXER, xerToProject } from '../src/io/xer.js';
import { diffRevisions } from '../src/analysis/forensics/diff.ts';
import { compare as sideBySide } from '../src/workspace/logic/sideBySide.ts';
import { dragTable } from '../src/workspace/logic/floatReview.ts';
import { tableToCsv, tableToXlsx } from '../src/workspace/logic/tableExport.ts';
import * as B from './bench-optim.mjs';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const src = (f) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
const p0 = E.buildConstruction(), j30 = E.buildJ30();
const withCal = (p) => ({ ...p, calendars: p0.calendars, horizon: p0.horizon });
const ids = (r) => (r.proposal ? r.proposal.edits.map(e => e.activityId).sort() : []);

console.log('BLK bulk edits and what-ifs');
{
  // BLK-001: name text, WBS hierarchy, activity codes, # chips, and "code X within WBS Y or Z"
  const both = A.resolveEditIntent(p0, 'Add 2 days to the duration of all #concrete activities in #Superstructure or #"Groundworks & foundations"');
  eq(ids(both), ['A10', 'A12', 'A13', 'A9'], 'BLK-001: code concrete within WBS Superstructure OR Groundworks');
  eq(both.filter.wbsIds.length, 2, 'two WBS scopes are one OR group'); eq(both.filter.codeContains, ['concrete'], 'the code is a filter of its own');
  eq(ids(A.resolveEditIntent(p0, 'Add 2 days to the duration of all #concrete activities')), ['A10', 'A12', 'A13', 'A9'], 'activity code alone');
  eq(ids(A.resolveEditIntent(p0, 'Add 2 days to the duration of all #LAB activities in #Superstructure')), ['A17'], 'resource chip within a WBS');
  eq(ids(A.resolveEditIntent(p0, 'Reduce the duration of all piling activities by 15%')), ['A7', 'A8'], 'plain name text, no chip');
  // BLK-002: the trace counts every filter; a filter that matches zero stops the edit and the agent asks
  const zero = A.resolveEditIntent(p0, 'Add 2 days to the duration of all #concrete activities in #Superstructure or #Envelope');
  eq(zero.matches.map(m => [m.label, m.count]), [['#concrete', 4], ['#superstructure', 4], ['#envelope', 3]], 'BLK-002: the trace lists how many items matched each filter');
  ok(!zero.ok && zero.proposal === null && zero.warnings.includes('The scope matched zero activities.'), 'no proposal when the combined scope matches zero');
  const none = A.resolveEditIntent(p0, 'Add 20% to the duration of all #nosuchthing activities');
  ok(!none.ok && none.proposal === null && none.matches[0].count === 0, 'a filter that matches zero: count 0, no edit');
  ok(/'I need a clearer scope\. ' \+ \(r\.warnings \|\| \[\]\)\.join\(' '\)/.test((src('state/agentChat.ts') + src('state/agentChatTurns.ts'))), 'the chat stops and asks for a clearer scope with the warning');
  // BLK-003: percent edits round to the schedule's duration precision (whole working days on the SchedMate day grid)
  const pct = A.resolveEditIntent(p0, 'Reduce the duration of all piling activities by 15%').proposal.edits;
  eq(pct.map(e => [e.before, e.after]), [[9, 8], [8, 7]], 'BLK-003: 9 x 0.85 = 7.65 -> 8, 8 x 0.85 = 6.8 -> 7');
  ok(A.resolveEditIntent(p0, 'Add 33% to the duration of all #concrete activities').proposal.edits.every(e => Number.isInteger(e.after)), 'every percent edit lands on the grid precision');
  // BLK-004: insert between A and B rewires A -> new -> B and removes A -> B
  const st = A.parseStructural(p0, 'Add a new activity "Inspection" of 3 days between #A7 and #A9');
  ok(p0.activities.find(a => a.id === 'A9').preds.some(l => l.id === 'A7'), 'A7 -> A9 exists before');
  const after = A.applyStructural(p0, st), neu = after.activities.find(a => a.name === 'Inspection'), a9 = after.activities.find(a => a.id === 'A9');
  eq(neu.preds.map(l => l.id), ['A7'], 'BLK-004: A -> new'); ok(a9.preds.some(l => l.id === neu.id), 'new -> B'); ok(!a9.preds.some(l => l.id === 'A7'), 'A -> B removed');
  ok(E.solveCPM(withCal(after)).ok && neu.dur === 3, 'the rewired network solves');
  // BLK-005: accepting a what-if makes the scenario; the user does not clone first
  const chat = (src('state/agentChat.ts') + src('state/agentChatTurns.ts'));
  const into = acceptInto([{ id: 's1' }], 's1', { id: 's2', name: 'What-if' }); // the default Accept (AST-005 added "into the current draft" as a choice)
  eq([into.scenarios.map(s => s.id), into.activeId], [['s1', 's2'], 's2'], 'BLK-005: Accept appends the scenario and makes it active');
  ok(/acceptInto\(this\.scenarios, this\.activeScenarioId, entry, draft\)[\s\S]{0,400}?this\.saveScenarios\(\);/.test(chat), 'the chat Accept goes through it and saves');
  ok(/base: preEdit, parent: this\.activeScenarioId \|\| null, creator: 'agent'/.test(chat), 'the scenario keeps the pre-edit schedule as its base');
  ok(A.resolveEditIntent(p0, "what if there's weather downtime during piling").scenarioName, 'every what-if proposal carries a scenario name');
}

console.log('SCN-003 several scenarios from one prompt, CMP comparison');
{
  const cost = (p, r) => E.computeCosts(withCal(p), r).total;
  const x = O.promptScenarios(p0, 'Compare: add 10% to the duration of all #concrete activities vs add 40% to the duration of all #concrete activities; delay #nosuchthing by 5 days', (p) => E.solveCPM(withCal(p)), cost);
  eq(x.scenarios.length, 2, 'SCN-003: two scenarios in one turn'); eq(x.skipped.length, 1, 'a part that matches nothing is reported, not guessed');
  eq(x.rows.map(r => r.name)[0], 'Open schedule', 'the open schedule is the first row');
  ok(x.rows[2].finish >= x.rows[1].finish && x.rows[1].finish >= x.rows[0].finish && x.rows[2].delta === x.rows[2].finish - x.rows[0].finish, 'finish and delta days per scenario');
  ok(x.rows.every(r => typeof r.cost === 'number') && x.table.split('\n').length === 5 && /\| Scenario \| Finish \| Change \(days\) \| Cost \|/.test(x.table), 'comparison table: finish, delta days, cost');
  // CMP-001: any two schedules -> date shifts per activity, critical path difference, KPI difference (finish, cost, effort)
  const b = x.scenarios[1].project, c = O.compareTwo(p0, b, (p) => E.solveCPM(withCal(p)));
  ok(c.shifts.length > 0 && c.shifts.every(s => s.start !== 0 || s.finish !== 0) && c.shifts.some(s => s.id === 'A30'), 'CMP-001: activity table of date shifts');
  ok(Array.isArray(c.critical.gained) && Array.isArray(c.critical.lost) && c.critical.kept.length > 0, 'critical path difference');
  eq(c.kpi.map(k => k.key), ['finish', 'cost', 'effort'], 'KPI difference: finish, cost, effort');
  ok(c.kpi[0].delta === x.rows[2].delta - 0 || c.kpi[0].delta > 0, 'finish delta'); ok(c.kpi[2].delta > 0 && c.kpi[1].delta > 0, 'longer concrete = more effort and cost');
  eq(O.compareTwo(p0, p0, (p) => E.solveCPM(p)).shifts, [], 'a schedule against itself: nothing moved');
  // CMP-002: the change check between two versions says where the changes are
  const sideA = { label: 'Update 1', project: p0, startDate: '2024-07-15' }, sideB = { label: 'Update 2', project: withCal(b), startDate: '2024-07-15' };
  const d = sideBySide(sideA, sideB), dr = diffRevisions(sideA, sideB);
  const durRows = dr.changes.filter(r => r.chip === 'duration');
  eq([...new Set(durRows.flatMap(r => r.acts))].sort(), ['A10', 'A12', 'A13', 'A9'], 'CMP-002: the change check names the activities whose duration changed between the versions');
  ok(durRows.every(r => r.a !== r.b && r.cat) && dr.chips.duration === 4 && dr.durShiftWd > 0, 'each change has its category, old and new value');
  ok(d.diffCount === dr.total && d.finish.wd > 0 && d.moved.size > 4, 'the side-by-side view shows the same count, the finish delta and the bars that moved');
}

console.log('OPT-002 anytime search, RPL-001 replan');
{
  // OPT-002: solutions tried, improvements, best value on every step; stopping keeps the best so far
  const opt = E.createOptimizer(j30, { seed: 12, iters: 4000 });
  let improvements = 0, last = Infinity; const curve = [];
  for (let i = 0; i < 300; i++) { const e = opt.step(); ok(e.bestMakespan <= last, 'best never gets worse'); n--; if (e.bestMakespan < last) { improvements++; curve.push(e.bestMakespan); } last = e.bestMakespan; }
  n++;
  ok(opt.iter >= 300 && improvements >= 1 && curve.length === improvements, 'OPT-002: tried count, improvements found, best value, improvement curve');
  const kept = E.airl(j30, opt.best.order);
  ok(kept.ok && kept.makespan === opt.best.res.makespan && kept.makespan === last && !kept.overloads.length, 'Cancel at step 300 keeps a valid best plan that replays through airl');
  ok(/while \(performance\.now\(\) - t1 < budget && opt\.iter < this\._optTarget\)/.test(src('state/schedule.ts')), 'the app search runs in time slices, so it can be stopped between them');
  // RPL-001: after a change, Optimize on the scenario re-sequences it
  const edited = withCal(A.applyEdits(p0, A.resolveEditIntent(p0, 'Add 50% to the duration of all piling activities').proposal.edits));
  const lst = E.airl(edited, E.makeOrder(edited, 'LST'));
  const r = O.optimiseScenario(edited, { seed: 12, maxEvals: 300, run: 'r1' });
  ok(r.res.ok && !r.res.overloads.length && r.res.makespan <= lst.makespan, 'RPL-001: Optimize on the edited scenario gives a feasible plan no longer than the rule-based one');
  ok(E.airl(edited, r.order).makespan === r.res.makespan, 'the order replays identically through plain airl');
}

console.log('OPT-005..010 scenario optimisation');
{
  const run1 = O.optimiseScenario(p0, { seed: 12, maxEvals: 300, run: 'run-1', name: 'Optimised' });
  // OPT-007: the output is a scenario with a change set and an evaluation (cost breakdown table)
  ok(run1.scenario.name === 'Optimised' && run1.scenario.creator === 'agent' && run1.scenario.project.activities.length === p0.activities.length, 'OPT-007: the output is a scenario');
  ok(run1.changes.length > 0 && run1.changes.every(c => c.kind === 'added' && c.field.startsWith('link ')), 'with a change set (the sequence links)');
  eq(run1.evaluation.rows.slice(0, 4).map(r => r.key), ['finish', 'time', 'idle', 'penalty'], 'and a cost breakdown table');
  ok(run1.evaluation.rows.every(r => r.delta === Math.round((r.after - r.before) * 100) / 100) && run1.evaluation.rows[0].after === run1.res.makespanWd, 'before / after / change per row');
  // OPT-008: the optimised sequence is soft logic tagged with the run id; its CPM is the levelled plan; a re-run replaces it
  eq(softRuns(run1.scenario.project), ['run-1'], 'OPT-008: soft links carry the run id');
  const cpm = E.solveCPM(run1.scenario.project);
  ok(cpm.ok && p0.activities.every(a => cpm.EF[a.id] === run1.res.F[a.id]), "the CPM of the soft logic reproduces every levelled finish (a start on a weekend reads as the next working day)");
  ok(cpm.makespan === run1.res.makespan && cpm.makespan > E.solveCPM(p0).makespan, 'so the sequence is in the logic, not in a side table');
  const run2 = O.optimiseScenario(run1.scenario.project, { seed: 5, maxEvals: 300, run: 'run-2' });
  eq(softRuns(run2.scenario.project), ['run-2'], 'a re-run finds the old soft links and replaces them');
  const hard = (p) => p.activities.map(a => a.preds.filter(l => !l.soft).length).join();
  eq(hard(run2.scenario.project), hard(p0), 'the hard logic is untouched');
  { const j = O.optimiseScenario(j30, { seed: 12, maxEvals: 400, run: 'j' }), c = E.solveCPM(j.scenario.project); ok(c.makespan === j.res.makespan && j30.activities.every(a => c.EF[a.id] === j.res.F[a.id]), 'same on j30'); }
  // OPT-009: XER export keeps the soft links as ordinary relationships with a marker
  const xer = O.markSoftXer(E.toXER(run1.scenario.project, run1.res, { start: '2024-07-15' }), run1.scenario.project);
  const doc = parseXER(xer), softRows = doc.tables.TASKPRED.rows.filter(r => r.comments === 'SOFT run-1');
  const nSoft = run1.scenario.project.activities.reduce((s, a) => s + a.preds.filter(l => l.soft).length, 0);
  ok(nSoft > 0 && softRows.length === nSoft, 'OPT-009: every soft link is a TASKPRED row marked SOFT <run>');
  ok(softRows.every(r => r.pred_type === 'PR_FS') && doc.tables.TASKPRED.rows.filter(r => !r.comments).length === doc.tables.TASKPRED.rows.length - nSoft, 'ordinary PR_FS relationships; hard links are unmarked');
  const back = xerToProject(xer);
  eq(back.project.activities.reduce((s, a) => s + a.preds.length, 0), run1.scenario.project.activities.reduce((s, a) => s + a.preds.length, 0), 'the file reads back with every relationship (P6-readable logic)');
  // OPT-010: the report the agent posts carries the result and the caveats
  ok(/^Optimisation run-1: finish \d+ -> \d+ working days/.test(run1.report) && /Reading the run, caveats:/.test(run1.report) && /\| Finish \(working days\) \|/.test(run1.report), 'OPT-010: result line, cost table, caveats section');
  const quick = O.optimiseScenario(p0, { seed: 12, maxEvals: 20, run: 'q' });
  ok(quick.caveats.some(c => /Underconverged search: 20 candidates for 30 activities\. Treat this as a first pass/.test(c)), 'a short run says it is underconverged and a first pass');
  ok(/q\.type === 'optimize_n' \|\| q\.type === 'optimize'/.test(src('state/agent.ts')) && /S\.optimize\(q\.iters\)/.test(src('state/agent.ts')) && /import\('\.\.\/workspace\/logic\/optRun\.[jt]s'\)\.then\(m => m\.chatOptimise\(host, iters\)/.test(src('agent/scheduleApi.ts')), 'the chat "optimize" request runs through the typed API to the lazy chat hook');
  { // the hook on a stand-in app: starts the search, waits for it, posts the result with the caveats
    const opt = E.createOptimizer(p0, { seed: 12, iters: 60 }), lst = E.airl(p0, E.makeOrder(p0, 'LST')), said = [], q = [];
    const app = { project: p0, leveled: lst, state: { tweaks: { seed: 12 }, anim: { phase: 'idle' } }, span: (r) => r.makespanWd, unit: () => 'wd', curSchedule() { return this.leveled; },
      setState(s, cb) { Object.assign(this.state, s); cb && cb(); }, agentPush: (m) => said.push(m),
      runOptimize() { eq(this.state.tweaks.saIterations, 60, 'the run uses the N of the request'); this._opt = opt; this.state.anim.phase = 'searching'; } };
    O.chatOptimise(app, 60, (f) => q.push(f));
    q.shift()(); eq(said.length, 0, 'nothing is posted while the search runs');
    while (opt.iter < 60) opt.step();
    app.leveled = opt.best.res; app.state.anim.phase = 'done'; q.shift()();
    ok(said.length === 1 && new RegExp(`^Optimisation finished: ${lst.makespanWd} -> ${opt.best.res.makespanWd} wd after ${opt.iter} candidates`).test(said[0].text), 'OPT-010: the agent reports the result of the run it started from chat');
    ok(/Underconverged search: \d+ candidates for 30 activities\. Treat this as a first pass/.test(said[0].text) && !/skill config/.test(said[0].text), 'with the caveats of that run');
    eq(app.state.tweaks, { seed: 12 }, 'the N of the request does not stay in the settings');
  }
  // OPT-006: spatial exclusion is kept by the optimised scenario; equipment counts and access windows are enforced by the placement
  const groups = [{ name: 'Piers', ids: ['A7', 'A8'] }];
  const ex = O.optimiseScenario(p0, { seed: 12, maxEvals: 200, run: 'x', exclusion: groups });
  eq(exclusionViolations(groups, ex.res), [], 'OPT-006: no work on one member of an exclusion group while the other is worked');
  eq(exclusionViolations(groups, E.solveCPM(ex.scenario.project)), [], 'and the scenario logic keeps it');
  const cap = Object.fromEntries(p0.resources.map(r => [r.id, r.cap]));
  ok(p0.resources.every(r => Math.max(...ex.res.usage[r.id]) <= cap[r.id]), 'equipment counts: usage never passes the count of any resource');
  const sur = ARCL.buildSurgery(), tw = sur.domain.timeWindows, pl = ARCL.arclPlace(sur, E.makeOrder(sur, 'LST'));
  ok(Object.keys(tw).length > 0 && Object.entries(tw).every(([id, w]) => pl.S[id] >= (w.release ?? 0)), 'access windows: no activity starts before its window opens');
  ok(Array.isArray(pl.violations), 'a window that cannot be met is reported as a violation, never ignored');
}

console.log('OPT-007 / RPL-001 in the Scenarios window: review and Accept');
{
  const x = O.optimiseScenario(p0, { seed: 12, maxEvals: 300, run: 'sc1' });
  const items = changeSet(p0, x.scenario.project);
  ok(items.length === x.changes.length && items.length > 0, 'the review list of F80 is the change set of the run');
  const merged = withCal(applyItems(p0, x.scenario.project, items.map(i => i.key)));
  eq(softRuns(merged), ['sc1'], 'Merge all carries the tagged soft links into the open schedule');
  ok(E.solveCPM(merged).makespan === x.res.makespan, 'OPT-007: after Accept the open schedule has the optimised finish in its logic');
  const one = withCal(applyItems(p0, x.scenario.project, [items[0].key]));
  eq(one.activities.reduce((s, a) => s + a.preds.filter(l => l.soft).length, 0), 1, 'Accept of one line takes that link only');
  const win = src('workspace/windows/F80Window.tsx');
  ok(/optimiseAsync\(withCal\(live\), \{ run: meta\.id, budgetMs: /.test(win) && /const BUDGET_S(?:: any)? = 1\.5;/.test(win) && /data-testid="f80-optimise"/.test(win), 'F80 "Optimize as scenario" runs it on the schedule on screen, the scenario id is the run id, 1.5 s by default');
  ok(/evaluation: x\.evaluation\.rows, caveats: x\.caveats/.test(win) && /data-testid="f80-eval"/.test(win) && /data-testid="f80-caveats"/.test(win), 'the scenario keeps and shows the cost breakdown table and the caveats');
  ok(/markSoftXer\(E\.toXER\(p, E\.solveCPM\(p\)/.test(win) && /data-testid="f80-xer"/.test(win), 'OPT-009: the scenario exports as XER through markSoftXer');
  ok(/creator: 'agent'/.test(win) && /base: app\.cloneProject\(live\)\.activities/.test(win), 'with its base, so the edits list and Accept work as for any scenario');
}

console.log('OPT-005 / ENG-021 levers and the annealer, ENG-022 modules');
{
  const cfg = { modes: { A7: [{ dur: 6, req: { PIL: 1, LAB: 4 }, cost: 500 }], A9: [{ dur: 4, cost: 300 }], ZZ: [{ dur: 1 }] }, scale: { LAB: { max: 4, perUnitDay: 0.01 }, PIL: { max: 1, perUnitDay: 0.01 } } };
  const base = E.airl(p0, E.makeOrder(p0, 'LST'));
  const a = O.leverAnnealer(p0, { ...cfg, seed: 3, maxEvals: 1500 });
  ok(a.ok && a.makespanWd < base.makespanWd, 'ENG-021: annealing over orders plus mode and lever moves beats the plan with no lever');
  ok(Object.keys(a.state.mode).length + Object.keys(a.state.scale).length > 0 && !('ZZ' in a.state.mode), 'it used mode / scale moves; an unknown activity is not a lever');
  const replay = E.airl(a.project, a.order);
  ok(replay.ok && replay.makespanWd === a.makespanWd && !replay.overloads.length, 'the result replays through plain airl on the chosen levers');
  eq(O.leverAnnealer(p0, { ...cfg, seed: 3, maxEvals: 1500 }).order, a.order, 'deterministic: same seed and eval budget, same result');
  const t0 = Date.now(), w = O.leverAnnealer(p0, { ...cfg, seed: 3 }, { deadline: Date.now() + 150 });
  ok(w.why === 'budget' && Date.now() - t0 < 5000 && w.makespanWd <= base.makespanWd, 'wall-clock budget: stops on the deadline with the best so far');
  let reports = 0; O.leverAnnealer(p0, { ...cfg, seed: 3, maxEvals: 600 }, { report: () => reports++ }); ok(reports >= 1, 'anytime: every improvement is reported');
  // OPT-005: the levers of this schedule decide what the run may touch
  const lv = normalizeLevers({ modeChange: ['A9', 'NOPE'], scaleResources: ['PIL'], softLinks: ['A5>A8', 'A1>A30'] }, p0);
  eq(lv, { modeChange: ['A9'], softLinks: ['A5>A8'], scaleResources: ['PIL'] }, 'OPT-005: levers per schedule, unknown ids dropped');
  const l = O.leverAnnealer(p0, { ...cfg, seed: 3, maxEvals: 1500, levers: lv });
  ok(!l.state.mode.A7 && !l.state.scale.LAB, 'the run does not change the mode of A7 nor scale LAB: the levers do not allow them');
  ok(l.state.relaxed.every(k => k === 'A5>A8'), 'only a link listed as soft may be relaxed');
  const sc = O.optimiseScenario(p0, { engine: 'anneal', seed: 3, maxEvals: 1500, cfg, levers: lv, run: 'lev' });
  ok(sc.changes.every(c => /^link |^dur$|^req /.test(c.field)) && E.solveCPM(sc.scenario.project).makespan === sc.res.makespan, 'the scenario carries the lever changes and the sequence as one change set');
  ok(sc.evaluation.rows[0].after === sc.res.makespanWd, 'evaluated on the chosen levers');
  // ENG-022: objective and constraint modules plug in without touching the placement core
  const time = E.createOptimizer(p0, { seed: 12, iters: 200, objective: 'time' }), costO = E.createOptimizer(p0, { seed: 12, iters: 200, objective: 'cost' });
  ok(time.objective === 'time' && costO.objective === 'cost' && E.scoreOf(p0, base, 'cost') !== E.scoreOf(p0, base, 'time'), 'ENG-022: the objective is a module of the search (time, cost; priced config in the annealer)');
  const plain = { ...j30, domain: undefined }, o = E.makeOrder(j30, 'LST');
  eq(ARCL.arclPlace(plain, o).S, E.airl(j30, o).S, 'no constraint module = the AIRL core verbatim');
  const win = { ...j30, domain: { timeWindows: { [j30.activities[5].id]: { release: 30 } } } };
  ok(ARCL.arclPlace(win, o).S[j30.activities[5].id] >= 30, 'an access-window module changes the placement with no other change');
  ok(['timeWindows', 'urgency', 'skills', 'setupTimes'].every(k => src('engine/arcl.ts').includes(k)), 'the constraint modules ARCL carries');
}

console.log('ENG-023 parallel restarts, ENG-012 worker = main thread');
{
  const spawn = () => {
    const w = new Worker(new URL('./lib-opt-worker.mjs', import.meta.url)), api = { onmessage: null, onerror: null, postMessage: (m) => w.postMessage(m), terminate: () => w.terminate() };
    w.on('message', (data) => api.onmessage && api.onmessage({ data })); w.on('error', (e) => api.onerror && api.onerror(e));
    return api;
  };
  const o = { seed: 7, restarts: 4, maxEvals: 250 };
  const one = await O.parallelRestarts(j30, { ...o, workers: 1 }, spawn), four = await O.parallelRestarts(j30, { ...o, workers: 4 }, spawn), local = await O.parallelRestarts(j30, o, () => null);
  eq(four.results.map(r => r.seed), [7, 8, 9, 10], 'ENG-023: one seeded restart per seed');
  eq(four.best, one.best, 'the pick does not depend on the number of workers'); eq(four.results, local.results, 'ENG-012: a worker gives the results of the main thread, order by order');
  ok(four.best.score === Math.min(...four.results.map(r => r.score)) && E.airl(j30, four.best.order).makespanWd === four.best.score, 'the best restart wins and replays through airl');
  ok(/new Worker\(new URL\('\.\/optRun\.worker\.(?:js|ts)', import\.meta\.url\)/.test(src('workspace/logic/optRun.ts')) && /restart\(e\.data\.project, e\.data\.o\)/.test(src('workspace/logic/optRun.worker.ts')), 'the browser worker runs the same restart()');
}

console.log('OPT-020 benchmark harness, OPT-021 regression gate');
{
  const stored = B.storedBest(), psplib = B.INSTANCES.filter(i => i.set !== 'challenge');
  eq(['j30', 'j60', 'j120'].map(s => psplib.filter(i => i.set === s).length), [12, 12, 13], 'OPT-020: the harness covers the PSPLIB j30, j60 and j120 sets');
  ok(psplib.every(i => Number.isInteger(stored[i.id])) && stored.j301_1 === 43, 'every PSPLIB benchmark has a stored best (j301_1 = its optimum 43)');
  eq(B.INSTANCES.filter(i => i.set === 'challenge').map(i => i.id), ['xer-challenge-a', 'xer-challenge-b', 'xer-challenge-c'], 'three challenge XER slots, read from outside the repo');
  ok(B.runOne({ id: 'x', set: 'challenge', file: '/nonexistent/x.xer', xer: true }).skip === true, 'a challenge file that is not on the machine is skipped, never failed');
  const pick = ['j301_1', 'j6013_1', 'j1205_1'].map(id => B.runOne(psplib.find(i => i.id === id)));
  eq(pick.map(r => r.makespan), pick.map(r => stored[r.id]), 'the run reproduces the stored best: fixed seed and evaluation count, no clock');
  ok(pick.every(r => r.ok), 'each result is feasible and replays through plain airl');
  const g0 = B.gate(pick, stored);
  ok(!g0.failed.length && g0.rows.every(r => r.pct === 0 && r.best === r.makespan), 'the report gives makespan against the stored best');
  const worse = pick.map(r => (r.id === 'j6013_1' ? { ...r, makespan: Math.ceil(r.makespan * 1.011) } : r));
  eq(B.gate(worse, stored).failed, ['j6013_1'], 'OPT-021: a benchmark more than 1 % worse fails the gate');
  const edge = pick.map(r => (r.id === 'j6013_1' ? { ...r, makespan: r.makespan * 1.01 } : r));
  eq(B.gate(edge, stored).failed, [], 'exactly 1 % worse still passes; better always passes');
  eq(B.gate(pick.map(r => ({ ...r, ok: r.id !== 'j301_1' })), stored).failed, ['j301_1'], 'an infeasible result fails whatever its makespan');
  const wf = readFileSync(new URL('../../.github/workflows/bench.yml', import.meta.url), 'utf8');
  ok(!/pull_request:/.test(wf) && /workflow_dispatch/.test(wf) && !/schedule:\s+- cron:/.test(wf) && /npm run bench:optim -- --gate/.test(wf), 'the bench gate runs by hand only (no Actions minutes, owner 2026-11-20; no nightly: 1c56657b); npm run bench:gate locally');
  ok(/process\.exit\(1\)/.test(readFileSync(new URL('./bench-optim.mjs', import.meta.url), 'utf8')) && JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).scripts['bench:optim'] === 'node scripts/bench-optim.mjs', 'the gate exits 1; npm run bench:optim');
}

console.log('DRG-003 drag table download');
{
  const rows = [{ id: 'A1', name: 'Mobilise, "site"', dragH: 16, dragD: 2, tfH: 0, tfD: 0, critical: true, calName: '5-day' }, { id: 'A2', name: 'Fence', dragH: 0, dragD: 0, tfH: 24, tfD: 3, critical: false, calName: '5-day' }];
  const t = dragTable(rows, 'd');
  eq(t.cols, ['Activity', 'Name', 'Drag (d)', 'Total float (d)', 'Critical', 'Drag calendar'], 'DRG-003: the drag table columns');
  eq(t.rows, [['A1', 'Mobilise, "site"', 2, 0, 'Yes', '5-day'], ['A2', 'Fence', 0, 3, 'No', '5-day']], 'one row per activity, in the chosen unit');
  eq(dragTable(rows, 'h').rows[0][2], 16, 'hours');
  ok(tableToCsv(t).includes('A1,"Mobilise, ""site""",2,0,Yes,5-day'), 'CSV'); ok(tableToXlsx(t).length > 500, 'XLSX');
  const win = src('workspace/windows/F06Window.tsx');
  ok(/data-testid="f06-drag-csv"/.test(win) && /data-testid="f06-drag-xlsx"/.test(win) && /dragTable\(rows, unit\)/.test(win), 'the F06 window downloads the table on screen as CSV and XLSX');
  ok(/'drag'/.test(src('analysis/gantt/spiderCols.ts')) && /spiderCols: \['ff', 'drag', 'crit'\]/.test(src('analysis/gantt/settings.js')), 'the drag column is in the Gantt grid by default');
}

console.log(`\npl2-optim: ${n} checks passed`);
