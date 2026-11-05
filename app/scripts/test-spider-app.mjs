// The Spider minute engine inside the app (calculation profile, edits that keep the Spider source live, the Spider columns,
// the parity card, Spider RSC levelling and what survives a reload). Pure logic only: no DOM. The screens are covered by
// scripts/test-spider-ui.mjs. Synthetic Spider JSON built here and in scripts/spider-synth.mjs (2024-01-01 is a Monday), no client data.
// The optional gate at the end runs the same checks on the owner's real exports (AIRL_SPIDER_DIR, AIRL_SPIDER_MAP) and skips without them.
//
// Usage: npm run test:spider-app
import { existsSync, readFileSync } from 'node:fs';
import * as NW from '../src/analysis/parity/network.js';
import * as RSC from '../src/analysis/parity/spiderRsc.js';
import { solveTimeCpm } from '../src/analysis/parity/timeCpm.js';
import { computeSpiderDrag } from '../src/analysis/parity/spiderDrag.js';
import * as SP from '../src/io/spider.js';
import { syncSpiderSource, EDIT_KINDS } from '../src/io/spiderEdit.js';
import { spiderAnalysis } from '../src/analysis/parity/api.js';
import { runSpiderLevel, runSpiderRscDrag, levelledForApp, normalizeLevelOptions, previousVersionOf, LEVEL_FIELDS } from '../src/analysis/parity/spiderLevel.js';
import { spiderParity, spiderParityRsc } from '../src/analysis/parity/spiderParity.js';
import { SPIDER_COLS, SPIDER_COL_KEYS, spiderCell, spiderSortValue, sortCodes, fmtFloatValue } from '../src/analysis/gantt/spiderCols.js';
import { availableProfiles, defaultProfile, effectiveProfile, normalizeCalc, saveSpiderCalc, loadSpiderCalc, SPIDER_CALC_KIND } from '../src/projects/spiderCalc.js';
import { createStore, serializeProject, reviveProject } from '../src/projects/store.js';
import * as E from '../src/engine/engine.js';
import { BASE, act, link, build, sd, iso } from './spider-synth.mjs';
import { spiderFixture, SPIDER_RSC_KEYS, SPIDER_KEYS } from './fixtures.mjs';
import { benchSpiderFile } from './spider-bench-synth.mjs';
import { nodeDragWorkers } from './spider-drag-lib.mjs';
import { startRscDrag } from '../src/analysis/parity/spiderDragPool.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const t = (name, fn) => {
  console.log(name);
  try { fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 3).join(' | ')); }
};
const eq = (a, b, m) => ok(a === b, `${m}${a === b ? '' : `  [got ${a}, want ${b}]`}`);
const res = (code, number, x = {}) => ({ Code: code, Name: 'Res ' + code, Number: String(number), Calen: 'CAL', ...x });
const asg = (op, rc, number = 1, load = 100) => ({ OperCode: op, ResCode: rc, Number: String(number), Load: String(load) });

// a small project that uses every table the levelling reads: capacity, a crew, a skill pool, Prior, ALAP, an adjusted activity, a hammock
export function rscProject() {
  return build({
    acts: [act('A', 16, { Prior: '5' }), act('B', 8), act('C', 8, { Alap: 'ALAP' }), act('D', 16, { f_Adjusted: 'Yes' }), act('H', 0, { DPH: 'Hammock' }), act('E', 8)],
    links: [link('A', 'C'), link('B', 'D'), link('C', 'E'), link('A', 'H'), link('E', 'H')],
    over: {
      resources: [res('R1', 1), res('R2', 2, { f_UseInSched: 'Yes' }), res('R3', 1, { Calen: 'RC' })],
      resourcesSkills: [{ Code: 'POOL', Name: 'Pool', ContentCodes: 'R R1  100 |R R3  100' }],
      resourcesMults: [{ Code: 'CRW', Name: 'Crew', ContentCodes: '1 R1 R 100 |1 R2 R 100' }, { Code: 'M1', Name: 'One of pool', ContentCodes: '1 POOL P 100' }],
      assignsResourcesMults: [{ OperCode: 'D', Code: 'CRW', Number: '1' }, { OperCode: 'E', Code: 'M1', Number: '1' }],
      assigns: [asg('A', 'R1'), asg('B', 'R1'), asg('C', 'R2', 2, 50)],
    },
  });
}

// ---------------------------------------------------------------- 1. the source kept on the project is enough to level and to drag
t('reduced source: levelling and drag from project.spiderSource equal the full file', () => {
  const spj = rscProject();
  const { project } = SP.spiderToProject(spj);
  const src = project.spiderSource;
  ok(!!src, 'import keeps a Spider source');
  for (const [tbl, col] of [['activities', 'Prior'], ['activities', 'Alap'], ['activities', 'f_Adjusted'], ['resources', 'Number'], ['assigns', 'Load'], ['resourcesMults', 'ContentCodes'], ['resourcesSkills', 'ContentCodes'], ['assignsResourcesMults', 'Number']]) {
    ok((src[tbl] || []).some(r => r[col] !== undefined), `source keeps ${tbl}.${col}`);
  }
  const lv = (x) => { const net = NW.networkFromSpider(x), model = RSC.readSpiderResourceModel(x); return { net, r: RSC.solveSpiderRsc(net, model, {}) }; };
  const a = lv(spj), b = lv(src);
  ok(a.r.ok && b.r.ok, 'both level');
  eq(JSON.stringify(b.r.S), JSON.stringify(a.r.S), 'identical levelled starts');
  eq(JSON.stringify(b.r.F), JSON.stringify(a.r.F), 'identical levelled finishes');
  eq(JSON.stringify(b.r.links.map(l => [l.pred, l.succ, l.resource])), JSON.stringify(a.r.links.map(l => [l.pred, l.succ, l.resource])), 'identical generated resource dependencies');
  const da = computeSpiderDrag(a.net), db = computeSpiderDrag(b.net);
  eq(JSON.stringify(db.hours), JSON.stringify(da.hours), 'identical CPM drag in hours (f_Adjusted kept)');
});

// ---------------------------------------------------------------- 2. edits keep the Spider source live
const editProject = (project, fn) => {
  const p = { ...project, activities: project.activities.map(a => ({ ...a, preds: a.preds.map(x => ({ ...x })), req: { ...a.req } })), resources: project.resources.map(r => ({ ...r })) };
  fn(p); return p;
};
const actOf = (p, id) => p.activities.find(a => a.id === id);
// A (16 h) -> B (16 h) -> C (8 h); D (8 h) alone; R1 capacity 1 used by A and D; a crew on E; calendar C24 exists in the file
const editFile = () => build({
  acts: [act('A', 16), act('B', 16), act('C', 8), act('D', 8), act('E', 8)],
  links: [link('A', 'B'), link('B', 'C'), link('A', 'E')],
  over: { resources: [res('R1', 1), res('R2', 2)], resourcesMults: [{ Code: 'CRW', Name: 'Crew', ContentCodes: '1 R1 R 100 |1 R2 R 100' }], assignsResourcesMults: [{ OperCode: 'E', Code: 'CRW', Number: '1' }], assigns: [asg('A', 'R1'), asg('D', 'R1'), asg('E', 'R1'), asg('E', 'R2')] },
});
const imported = () => SP.spiderToProject(editFile()).project;
const fin = (project) => { const a = spiderAnalysis(project); return a.ok ? iso(a.finish) : a.error; };
const fpMatch = (p) => SP.spiderFingerprint(SP.spiderToProject(p.spiderSource).project) === SP.spiderFingerprint(p);

t('an unedited project is untouched', () => {
  const p = imported();
  const r = syncSpiderSource(p);
  ok(!r.changed && r.project === p && r.applied.length === 0 && r.unsupported.length === 0, 'nothing to carry over: same object back');
  ok(spiderAnalysis(p).stale === false, 'not stale');
  ok(p.spiderFpR === SP.spiderResourceFingerprint(p), 'import stamps the resource fingerprint');
  eq(fin(p), '2024-01-05 17:00', 'baseline finish: A 16 h Mon-Tue, B Wed-Thu, C Fri 8-17 (Mon 1 Jan start)');
});
t('duration: days -> hours of the activity calendar, the Spider dates recompute', () => {
  const p0 = imported(), before = fin(p0);
  const e = editProject(p0, q => { actOf(q, 'B').dur = 4; });
  ok(spiderAnalysis(e).stale, 'the edit makes the Spider view stale until it is carried over');
  const r = syncSpiderSource(e);
  eq(JSON.stringify(r.applied.map(x => [x.kind, x.id, x.to])), '[["duration","B",4]]', 'one covered edit: duration of B');
  eq(r.unsupported.length, 0, 'nothing unsupported');
  eq(r.project.spiderSource.activities.find(x => x.Code === 'B').DurPlan, '32', 'DurPlan = 4 days x 8 h');
  ok(!spiderAnalysis(r.project).stale, 'live again');
  eq(fin(r.project), '2024-01-09 17:00', 'finish moves 16 h later (was ' + before + ')');
  ok(fpMatch(r.project), 'the source describes exactly the edited day grid (fingerprint of spiderToProject(source))');
  eq(p0.spiderSource.activities.find(x => x.Code === 'B').DurPlan, '16', 'the input project and its source are not mutated');
  const again = syncSpiderSource(r.project);
  ok(!again.changed && again.project === r.project, 'idempotent: a second sync finds nothing');
  eq(spiderAnalysis(r.project).edits, 1, 'the analysis knows how many edits the file does not describe any more');
});
t('duration to 0 makes a milestone, from 0 back to a task', () => {
  const p0 = imported();
  const m = syncSpiderSource(editProject(p0, q => { actOf(q, 'C').dur = 0; })).project;
  const row = m.spiderSource.activities.find(x => x.Code === 'C');
  eq(row.DPH + '|' + row.DurPlan, 'Milestone|undefined', 'C is a milestone without DurPlan');
  eq(fin(m), '2024-01-04 17:00', 'finish follows B (Thu 17:00)');
  const back = syncSpiderSource(editProject(m, q => { actOf(q, 'C').dur = 2; })).project;
  eq(back.spiderSource.activities.find(x => x.Code === 'C').DurPlan, '16', 'back to a 2-day task');
  ok(fpMatch(back), 'consistent');
});
t('links: lag, added, removed, type changed', () => {
  const p0 = imported();
  const lag = syncSpiderSource(editProject(p0, q => { actOf(q, 'B').preds[0].lag = 2; }));
  eq(JSON.stringify(lag.applied.map(x => [x.kind, x.id, x.to])), '[["lag","B",2]]', 'lag edit');
  const l = lag.project.spiderSource.links.find(x => x.PredCode === 'A' && x.SuccCode === 'B');
  eq(l.Lag + '|' + l.LagType + '|' + l.LagUnit, '16|Time|Hour', 'lag 2 days = 16 h (Hour, Time)');
  eq(fin(lag.project), '2024-01-09 17:00', 'two more working days before B');
  const add = syncSpiderSource(editProject(p0, q => { actOf(q, 'C').preds.push({ id: 'D', type: 'FS', lag: 0 }); actOf(q, 'D').dur = 3; }));
  eq(add.applied.map(x => x.kind).sort().join(), 'duration,link-add', 'a new link D -> C and D longer');
  ok(add.project.spiderSource.links.some(x => x.PredCode === 'D' && x.SuccCode === 'C' && x.TypeSF === 'Finish-Start' && x.f_UseInSched === 'Yes'), 'the link row is written');
  const rem = syncSpiderSource(editProject(p0, q => { actOf(q, 'C').preds = []; }));
  eq(rem.applied.map(x => x.kind).join(), 'link-remove', 'link removed');
  eq(rem.project.spiderSource.links.some(x => x.PredCode === 'B' && x.SuccCode === 'C'), false, 'the row is gone');
  eq(fin(rem.project), '2024-01-04 17:00', 'C is free to start Monday: the finish is B (Thu 17:00)');
  const ty = syncSpiderSource(editProject(p0, q => { actOf(q, 'B').preds[0].type = 'SS'; }));
  eq(ty.applied.map(x => x.kind).sort().join(), 'link-add,link-remove', 'a changed type is a remove and an add');
  eq(ty.project.spiderSource.links.find(x => x.PredCode === 'A' && x.SuccCode === 'B').TypeSF, 'Start-Start', 'now Start-Start');
  for (const r of [lag, add, rem, ty]) ok(fpMatch(r.project) && !spiderAnalysis(r.project).stale, 'consistent and live');
});
t('resources: capacity and demand reach the levelling', () => {
  const p0 = imported();
  const lev = (p) => { const a = spiderAnalysis(p); const model = RSC.readSpiderResourceModel(p.spiderSource); return RSC.solveSpiderRsc(a.net, model, {}); };
  const base = lev(p0);
  eq(iso(base.finish), '2024-01-08 17:00', 'baseline levelled finish: D (shorter) Mon, A Tue-Wed, B Thu-Fri, C Mon 8 Jan (A and D share R1)');
  const cap = syncSpiderSource(editProject(p0, q => { q.resources[0].cap = 2; }));
  eq(JSON.stringify(cap.applied.map(x => [x.kind, x.id, x.to])), '[["capacity","R1",2]]', 'capacity edit');
  eq(cap.project.spiderSource.resources.find(x => x.Code === 'R1').Number, '2', 'Number written');
  ok(lev(cap.project).finish <= base.finish, 'more capacity never finishes later');
  const dem = syncSpiderSource(editProject(p0, q => { delete actOf(q, 'D').req.R1; }));
  eq(dem.applied.map(x => x.kind).join(), 'demand', 'D no longer uses R1');
  eq(dem.project.spiderSource.assigns.some(x => x.OperCode === 'D' && x.ResCode === 'R1'), false, 'the assignment row is gone');
  const dem2 = syncSpiderSource(editProject(p0, q => { actOf(q, 'C').req.R2 = 2; }));
  ok(dem2.project.spiderSource.assigns.some(x => x.OperCode === 'C' && x.ResCode === 'R2' && x.Number === '2'), 'a new assignment row');
  for (const r of [cap, dem, dem2]) ok(fpMatch(r.project) && r.project.spiderFpR === SP.spiderResourceFingerprint(r.project), 'consistent: both fingerprints renewed');
});
t('activities: added with links and demand, removed with every link', () => {
  const p0 = imported();
  const add = syncSpiderSource(editProject(p0, q => {
    q.activities.push({ id: 'N1', name: 'New work', dur: 2, cal: q.defaultCal, preds: [{ id: 'B', type: 'FS', lag: 0 }], req: { R2: 1 }, crash: null });
    actOf(q, 'C').preds.push({ id: 'N1', type: 'FS', lag: 0 });
  }));
  eq(add.applied.map(x => x.kind).sort().join(), 'activity-add,link-add', 'added activity N1 and the link N1 -> C');
  const row = add.project.spiderSource.activities.find(x => x.Code === 'N1');
  eq(row.DurPlan + '|' + row.Calen + '|' + row.DPH, '16|CAL|Duration', 'row written');
  ok(add.project.spiderSource.links.some(x => x.PredCode === 'B' && x.SuccCode === 'N1') && add.project.spiderSource.assigns.some(x => x.OperCode === 'N1' && x.ResCode === 'R2'), 'its link and its assignment');
  ok(spiderAnalysis(add.project).byCode.get('N1').EF > spiderAnalysis(add.project).byCode.get('B').EF, 'N1 is scheduled after B');
  // remove B with bridging (A -> C)
  const rem = syncSpiderSource(editProject(p0, q => { q.activities = q.activities.filter(a => a.id !== 'B'); actOf(q, 'C').preds = [{ id: 'A', type: 'FS', lag: 0 }]; }));
  eq(rem.applied.map(x => x.kind).sort().join(), 'activity-remove,link-add', 'B removed, A -> C bridged');
  const src = rem.project.spiderSource;
  ok(!src.activities.some(x => x.Code === 'B') && !src.links.some(x => x.PredCode === 'B' || x.SuccCode === 'B') && src.links.some(x => x.PredCode === 'A' && x.SuccCode === 'C'), 'no row names B any more');
  eq(fin(rem.project), '2024-01-03 17:00', 'finish moves up by B\'s two days (A Mon-Tue, C Wed)');
  for (const r of [add, rem]) ok(fpMatch(r.project) && !spiderAnalysis(r.project).stale, 'consistent and live');
});
t('calendar: a calendar of the Spider file, or a built-in one (added to the file), is carried over', () => {
  const p0 = imported();
  const c24 = syncSpiderSource(editProject(p0, q => { actOf(q, 'A').cal = 'C24'; }));
  eq(c24.applied.map(x => x.kind).join() + '|' + c24.unsupported.length, 'calendar|0', 'C24 exists in the file');
  eq(c24.project.spiderSource.activities.find(x => x.Code === 'A').Calen, 'C24', 'Calen written');
  const wd5 = syncSpiderSource(editProject(p0, q => { actOf(q, 'A').cal = 'wd5'; }));
  eq(wd5.applied.map(x => x.kind).join() + '|' + wd5.unsupported.length, 'calendar|0', 'the built-in 5-day week is added to the file');
  const src = wd5.project.spiderSource;
  ok(src.calendars.some(c => c.Code === 'wd5' && c.MeanWorkDay === '8') && src.weeks.some(w => w.Code === 'wd5') && src.days.filter(d => d.WeekCode === 'wd5').length === 5, 'calendar, week and five day rows written');
  ok(spiderAnalysis(wd5.project).ok && !spiderAnalysis(wd5.project).stale && fpMatch(wd5.project), 'live and consistent');
  const all7 = syncSpiderSource(editProject(p0, q => { actOf(q, 'A').cal = 'all7'; }));
  eq(all7.project.spiderSource.calendars.find(c => c.Code === 'all7').MeanWorkDay, '24', 'the 24/7 calendar works 24 h a day, seven days');
  eq(fin(all7.project), '2024-01-11 17:00', 'A = 2 x 24 h = 48 h, but its resource R1 works on CAL: 48 h at 8 h a day end Mon 8 Jan 17:00, B Tue-Wed, C Thu 11 Jan');
  const unknown = syncSpiderSource(editProject(p0, q => { actOf(q, 'A').cal = 'nope'; }));
  eq(JSON.stringify(unknown.unsupported.map(x => [x.kind, x.id])), '[["calendar-unknown","A"]]', 'a calendar that is neither in the file nor built in is reported');
  ok(spiderAnalysis(unknown.project).stale && unknown.project.spiderFp === p0.spiderFp, 'and the project stays stale');
});
t('constraints: SNET -> StartDir and FNLT -> FinDir are carried over, any other type is reported', () => {
  const p0 = imported();
  const sn = syncSpiderSource(editProject(p0, q => { actOf(q, 'D').cstr = { type: 'SNET', day: 7 }; }));
  eq(sn.applied.map(x => x.kind).join() + '|' + sn.unsupported.length, 'constraint|0', 'SNET day 7 carried over');
  eq(sn.project.spiderSource.activities.find(x => x.Code === 'D').StartDir, '01/08/24  00:00:00', 'StartDir = day 7 (Mon 8 Jan 2024) at 00:00');
  eq(spiderAnalysis(sn.project).byCode.get('D').ES, Date.UTC(2024, 0, 8, 8, 0), 'D now starts Mon 8 Jan 08:00');
  ok(fpMatch(sn.project), 'the source reads back as the same constraint');
  const fn = syncSpiderSource(editProject(p0, q => { actOf(q, 'C').cstr = { type: 'FNLT', day: 3 }; }));
  eq(fn.applied.map(x => x.kind).join(), 'constraint', 'FNLT carried over');
  ok(fn.project.spiderSource.activities.find(x => x.Code === 'C').FinDir && fpMatch(fn.project), 'FinDir written, reads back');
  const off = syncSpiderSource(editProject(sn.project, q => { delete actOf(q, 'D').cstr; }));
  eq(off.project.spiderSource.activities.find(x => x.Code === 'D').StartDir, undefined, 'removing the constraint removes StartDir');
  const other = syncSpiderSource(editProject(p0, q => { actOf(q, 'C').cstr = { type: 'MSO', day: 3 }; actOf(q, 'D').dur = 2; }));
  eq(other.applied.map(x => x.kind).join(), 'duration', 'the duration is carried over');
  eq(JSON.stringify(other.unsupported.map(x => x.kind)), '["constraint-other"]', 'a mandatory start is reported');
  ok(spiderAnalysis(other.project).stale, 'stale');
});
t('a demand edit on a crew activity is reported and the project stays stale', () => {
  const p0 = imported();
  const crew = syncSpiderSource(editProject(p0, q => { actOf(q, 'E').req.R1 = 2; }));
  eq(JSON.stringify(crew.unsupported.map(x => x.kind)), '["demand-crew"]', 'E works with a crew: its demand edit is not read by the levelling');
  ok(spiderAnalysis(crew.project).stale, 'stale (resource fingerprint kept)');
});
t('the documented edit kinds are the ones the code handles', () => {
  eq(EDIT_KINDS.covered.join(), 'duration,lag,link-add,link-remove,activity-add,activity-remove,capacity,demand,calendar,name,constraint', 'the covered kinds');
  eq(EDIT_KINDS.uncovered.join(), 'constraint-other,calendar-unknown,demand-crew', 'the kinds that are reported');
});

// ---------------------------------------------------------------- 3. Spider RSC levelling for the app
const DAY0 = Date.UTC(2024, 0, 1);
const levelFile = () => build({
  acts: [act('A', 16), act('B', 8), act('C', 8), act('D', 8)],
  links: [link('A', 'C'), link('B', 'D')],
  over: { resources: [res('R1', 1)], assigns: [asg('A', 'R1'), asg('B', 'R1'), asg('C', 'R1')] },
});
t('Spider RSC run: levelled dates, delay reasons, generated dependencies, resource-constrained float', () => {
  const { project } = SP.spiderToProject(levelFile());
  const run = runSpiderLevel(project, {});
  ok(run.ok, 'levels');
  // R1 capacity 1: B (8 h, the shorter) Mon, A Tue-Wed (16 h), C after A Thu; D after B (no resource)
  const g = (c) => iso(run.rows.get(c).S) + ' > ' + iso(run.rows.get(c).F);
  eq(g('B'), '2024-01-01 08:00 > 2024-01-01 17:00', 'B Mon 08:00 -> 17:00');
  eq(g('A'), '2024-01-02 08:00 > 2024-01-03 17:00', 'A waits for B: Tue 08:00 -> Wed 17:00');
  eq(g('C'), '2024-01-04 08:00 > 2024-01-04 17:00', 'C after A: Thu');
  eq(g('D'), '2024-01-02 08:00 > 2024-01-02 17:00', 'D after B (logic only): Tue');
  const dA = run.rows.get('A').delay;
  ok(dA.kind === 'resource' && dA.resource === 'R1' && dA.blocker === 'B', 'A: held by resource R1, blocker B');
  eq(run.rows.get('D').delay.kind + ':' + run.rows.get('D').delay.driver.pred, 'logic:B', 'D: its start is fixed by the logic link from B');
  eq(JSON.stringify(run.links.map(l => [l.pred, l.succ, l.resource])), '[["B","A","R1"]]', 'generated dependency B -> A on R1 (A -> C is a logic link already)');
  eq(iso(run.finish), '2024-01-04 17:00', 'levelled finish Thu 4 Jan 17:00');
  eq(iso(run.cpmFinish), '2024-01-03 17:00', 'the unlevelled CPM finishes a day earlier (A Mon-Tue, C Wed)');
  // RC float: logic + the generated B -> A dependency: B-A-C is the resource-critical path, D has float
  ok(run.rows.get('B').rcCritical && run.rows.get('A').rcCritical && run.rows.get('C').rcCritical, 'B, A, C are resource-critical');
  ok(!run.rows.get('D').rcCritical && run.rows.get('D').rcTfH > 0, 'D has resource-constrained float');
  eq(run.resourceCritical.join(), 'A,B,C', 'resource critical list');
  ok(run.workingH === 32, 'levelled project duration 32 working hours (Mon-Thu)');
});
t('Spider RSC run: options, determinism, best of variants, the same through the source of a version', () => {
  const { project } = SP.spiderToProject(rscProject());
  eq(JSON.stringify(normalizeLevelOptions({ field: 'bogus', direction: 'x', variant: 'best' })), '{"field":"start","direction":"asc","variant":"best"}', 'untrusted options are forced into range');
  ok(LEVEL_FIELDS.length === 5 && !LEVEL_FIELDS.some(f => /^exported/.test(f)), 'five priority fields offered (the exported* ones are for reproducing a file, not a choice)');
  const a = runSpiderLevel(project, { field: 'alapStart', direction: 'desc' }), b = runSpiderLevel(project, { field: 'alapStart', direction: 'desc' });
  ok(a.ok && JSON.stringify([...a.rows.values()].map(r => [r.S, r.F])) === JSON.stringify([...b.rows.values()].map(r => [r.S, r.F])), 'deterministic');
  const adv = runSpiderLevel(project, {}), best = runSpiderLevel(project, { variant: 'best' });
  eq(adv.rows.get('H').rcTfH, 0, 'a hammock keeps rcTfH 0, not null (the feasible late pass leaves its float unset)');
  ok(best.ok && best.variants.length === 10 && best.picked && best.workingH <= adv.workingH, 'best of variants (10 runs) is never longer than Advance: ' + best.workingH + ' h vs ' + adv.workingH + ' h');
  // the Optimization pass (variant 'optimise'): seeded from the variants, never longer than the best of them, feasibility verified, default untouched
  const opt = runSpiderLevel(project, { variant: 'optimise' }), opt2 = runSpiderLevel(project, { variant: 'optimise' });
  ok(opt.ok && opt.optimised && opt.optimised.feasible && !opt.picked && opt.workingH <= best.workingH, 'Optimization pass is never longer than the best variant and is feasibility-verified: ' + opt.workingH + ' h vs ' + best.workingH + ' h');
  eq(opt.optimised.evaluated, 1510, 'fixed evaluation count (1,500 + 10 seeds)');
  ok(JSON.stringify([...opt.rows.values()].map(r => [r.S, r.F])) === JSON.stringify([...opt2.rows.values()].map(r => [r.S, r.F])), 'the pass is deterministic');
  eq(normalizeLevelOptions({ variant: 'optimise' }).variant, 'optimise', "variant 'optimise' is a saved option");
  eq(normalizeLevelOptions({}).variant, 'advance', 'the default stays RSC Advance');
  eq([normalizeLevelOptions({ useLoadMin: true }).useLoadMin, normalizeLevelOptions({ useLoadMin: 'yes' }).useLoadMin, normalizeLevelOptions({}).useLoadMin].join(), 'true,,', 'useLoadMin (RCS-014) is opt-in, booleans only');
  ok(JSON.stringify([...runSpiderLevel(project, {}).rows.values()].map(r => [r.S, r.F])) === JSON.stringify([...adv.rows.values()].map(r => [r.S, r.F])), 'RSC Advance is unchanged beside the pass');
  const rev = reviveProject(E, serializeProject(project));
  ok(runSpiderLevel(rev, {}).finish === adv.finish, 'a project revived from a saved version levels to the same finish');
  ok(!runSpiderLevel({ activities: [] }, {}).ok, 'no source: a refusal, not an exception');
});
t('RSC drag: removal + re-levelling', () => {
  const { project } = SP.spiderToProject(levelFile());
  const run = runSpiderLevel(project, {});
  const d = runSpiderRscDrag(run);
  ok(d && d.get('B').h > 0 && d.get('D').h === 0, 'B drags the levelled finish (it holds R1), D (off the resource path) drags nothing');
  eq(d.get('B').h, 8, 'removing B (8 h) lets A start Monday: the finish moves 8 h earlier');
  eq(d.get('B').d, 1, 'in days of its own 8 h calendar: 1');
});
t('levelledForApp: a day shared by two activities at different hours is not an overload (usage = peak at the same moment)', () => {
  // R1 capacity 1: A (4 h) Mon 08-12, B (4 h) Mon 13-17: the same day, never at the same time
  const { project } = SP.spiderToProject(build({ acts: [act('A', 4), act('B', 4)], over: { resources: [res('R1', 1)], assigns: [asg('A', 'R1'), asg('B', 'R1')] } }));
  const run = runSpiderLevel(project, {});
  eq(iso(run.rows.get('A').F) + ' ' + iso(run.rows.get('B').S), '2024-01-01 12:00 2024-01-01 13:00', 'A ends 12:00, B starts after lunch (13:00), the same day');
  const lv = levelledForApp(project, run, { day0: DAY0 });
  eq(lv.usage.R1[0], 1, 'one unit booked on Monday, not two');
  eq(lv.overloads.length, 0, 'no overload');
});
t('levelledForApp: the day-grid shape the Gantt, resources view and KPI strip read', () => {
  const { project } = SP.spiderToProject(levelFile());
  const run = runSpiderLevel(project, {});
  const lv = levelledForApp(project, run, { day0: DAY0 });
  eq(JSON.stringify([lv.S.B, lv.F.B, lv.S.A, lv.F.A, lv.S.C, lv.F.C]), '[0,1,1,3,3,4]', 'S / F in days from day 0 (finish exclusive): B 0-1, A 1-3, C 3-4');
  eq(lv.makespan + '|' + lv.makespanWd, '4|4', 'makespan 4 days');
  eq(JSON.stringify(Array.from(lv.usage.R1.slice(0, 5))), '[1,1,1,1,0]', 'R1 books one unit Mon-Thu');
  eq(lv.overloads.length, 0, 'no overload: Spider levels within capacity');
  ok(lv.ok && lv.mode === 'spider-rsc' && lv.events.length === 4 && lv.events.find(e => e.id === 'A').delayed === 1, 'events in placement order, A delayed 1 day by the resource');
});

// ---------------------------------------------------------------- 4. Spider parity: the live calculation against the values exported in the file
// A (16 h) -> B (8 h) on CAL from Mon 1 Jan 08:00: A 08:00 Mon -> 17:00 Tue, B Wed 08:00 -> 17:00; both critical, TF 0, FF 0
const parityFile = (over = {}) => build({
  acts: [act('A', 16, { AsapStart: sd(2024, 1, 1, 8), AsapFin: sd(2024, 1, 2, 17), AlapStart: sd(2024, 1, 1, 8), AlapFin: sd(2024, 1, 2, 17), Reserv: '0', f_FreeReservH: '0', f_Critical: '1', f_DRAGH: '16', ...over.A }),
    act('B', 8, { AsapStart: sd(2024, 1, 3, 8), AsapFin: sd(2024, 1, 3, 17), AlapStart: sd(2024, 1, 3, 8), AlapFin: sd(2024, 1, 3, 17), Reserv: '0', f_FreeReservH: '0', f_Critical: '1', f_DRAGH: '8', ...over.B })],
  links: [link('A', 'B')],
  over: { obsCont: [{ Calen: 'CAL', AsapStart: sd(2024, 1, 1, 8), AsapFin: sd(2024, 1, 3, 17), DurPlan: '24' }] },
});
t('Spider parity: 100 % against hand-computed exported values, a miss is named, edits and stale are not called failures', () => {
  const imp = (o) => SP.spiderToProject(parityFile(o)).project;
  const p = imp();
  const dragAll = (pp) => { const a = spiderAnalysis(pp); return a.net.tasks.map((_, i) => ({ A: 16, B: 8 })[a.net.tasks[i].code] ?? 0); };
  const r = spiderParity(p, { drag: dragAll(p) });
  eq(r.state, 'passed', 'state passed');
  eq(r.activities.join('/'), '2/2', 'both activities match');
  eq(JSON.stringify(Object.fromEntries(Object.entries(r.fields).map(([k, v]) => [k, v.join('/')]))), '{"ES":"2/2","EF":"2/2","LS":"2/2","LF":"2/2","TF":"2/2","FF":"2/2","crit":"2/2","drag":"2/2"}', 'every field 2/2');
  eq(r.project.map(x => x.f + ':' + x.ok).join(), 'start:true,finish:true,duration:true', 'project start, finish and duration (24 h, the working time with an activity executing)');
  ok(spiderParity(p) && !('drag' in spiderParity(p).fields && spiderParity(p).fields.drag[1] > 0), 'without a drag result the drag column is left out and not claimed');
  // a wrong exported finish: 2 h late is a miss at 0.5 h, within at 3 h tolerance
  const bad = imp({ B: { AsapFin: sd(2024, 1, 3, 19) } });
  const rb = spiderParity(bad, { drag: dragAll(bad) });
  eq(rb.state, 'failed', 'a 2 h difference fails at 0.5 h');
  eq(JSON.stringify(rb.rows.find(x => x.code === 'B').misses.map(m => m.f)), '["EF"]', 'the miss names the field');
  eq(spiderParity(bad, { tolH: 3 }).state, 'passed', 'and passes at a 3 h tolerance');
  // edits and a stale view
  const edited = syncSpiderSource({ ...p, activities: p.activities.map(a => (a.id === 'B' ? { ...a, dur: 2 } : a)) }).project;
  eq(spiderParity(edited).state, 'edited', 'after an edit the exported values describe the file before it: state edited, not failed');
  eq(spiderParity(edited).edits, 1, 'one edit counted');
  const stale = { ...p, activities: p.activities.map(a => (a.id === 'B' ? { ...a, dur: 2 } : a)) };
  eq(spiderParity(stale).state, 'stale', 'an edit that was not carried over: state stale');
  eq(spiderParity({ activities: [] }), null, 'no Spider source: null');
  const plain = SP.spiderToProject(build({ acts: [act('A', 8)] })).project;
  eq(spiderParity(plain).state, 'nothing', 'a file without exported values: nothing to compare');
});

t('Spider parity: a stale export (stored dates predate the data date) says so, at import and on the card', () => {
  const ok0 = parityFile();
  eq(SP.spiderStaleExport(ok0), null, 'a consistent file is not flagged');
  eq(SP.spiderToProject(ok0).meta.warnings.filter(w => /stale export/.test(w)).length, 0, 'and its import has no stale-export warning');
  eq(spiderParity(SP.spiderToProject(ok0).project).staleExport, null, 'nor does its card');
  // the same file exported on 1 Jan 2024 but carrying the data date 4 Mar 2024
  const old = { ...ok0, project: { ...ok0.project, CurTime: String(Date.UTC(2024, 2, 4, 8) / 1000) } };
  const se = SP.spiderStaleExport(old);
  ok(se && se.n === 2 && se.of === 2 && se.exportedStart === Date.UTC(2024, 0, 1, 8), 'both not-started activities start before the data date: flagged with the earliest stored start');
  const imp = SP.spiderToProject(old);
  ok(imp.meta.warnings.some(w => /stale export: 2 of 2 .*2024-03-04.*2024-01-01/.test(w)), 'the import report names the data date and the earliest stored start');
  const par = spiderParity(imp.project);
  eq(par.state, 'failed', 'the card still fails (nothing is faked) ...');
  ok(par.staleExport && par.staleExport.n === 2 && par.staleExport.dataDate === Date.UTC(2024, 2, 4, 8), '... but carries the precise stale-export reason');
  // a started activity is progress, not staleness: with a FactStart the activity is skipped
  const prog = { ...old, activities: old.activities.map(a => (a.Code === 'A' ? { ...a, FactStart: a.AsapStart } : a)) };
  ok(SP.spiderStaleExport(prog).of === 1, 'an activity with actuals is not counted');
});

t('Spider parity of a levelled export: the RSC plan against the exported (levelled) start and finish', () => {
  // the levelFile network levelled by hand (R1 capacity 1): B Mon 08-17, A Tue 08 -> Wed 17, C Thu 08-17, D Tue 08-17; finish Thu 4 Jan 17:00, 32 h executing
  const lev = (o = {}) => build({
    acts: [act('A', 16, { AsapStart: sd(2024, 1, 2, 8), AsapFin: sd(2024, 1, 3, 17) }), act('B', 8, { AsapStart: sd(2024, 1, 1, 8), AsapFin: sd(2024, 1, 1, 17) }), act('C', 8, { AsapStart: sd(2024, 1, 4, 8), AsapFin: sd(2024, 1, 4, 17) }), act('D', 8, { AsapStart: sd(2024, 1, 2, 8), AsapFin: sd(2024, 1, 2, 17), ...o.D })],
    links: [link('A', 'C'), link('B', 'D')],
    over: { resources: [res('R1', 1)], assigns: [asg('A', 'R1'), asg('B', 'R1'), asg('C', 'R1')], obsCont: [{ Calen: 'CAL', AsapStart: sd(2024, 1, 1, 8), AsapFin: sd(2024, 1, 4, 17), DurPlan: '32' }] },
  });
  const { project } = SP.spiderToProject(lev());
  const r = spiderParityRsc(project);
  eq(r.state, 'passed', 'the levelled plan reproduces the exported dates');
  eq(r.activities.join('/') + ' ' + r.fields.ES.join('/') + ' ' + r.fields.EF.join('/'), '4/4 4/4 4/4', 'four activities, start and finish 4/4');
  eq(r.options.field + ' ' + r.options.direction, 'alapFinish asc', 'reproduced with the default priority field');
  eq(r.project.map(x => x.f + ':' + x.ok).join(), 'finish:true,duration:true', 'project finish and duration (the levelled plan\'s executing time, 32 h)');
  eq(spiderParity(project).state, 'failed', 'the unlevelled CPM does NOT match this file (A starts Monday there): the CPM card alone would call it a failure');
  const { project: bad } = SP.spiderToProject(lev({ D: { AsapStart: sd(2024, 1, 3, 8), AsapFin: sd(2024, 1, 3, 17) } }));
  const rb = spiderParityRsc(bad);
  eq(rb.state + ' ' + rb.activities.join('/'), 'failed 3/4', 'a wrong exported start: one activity outside the tolerance');
  eq(JSON.stringify(rb.rows.find(x => !x.ok).misses.map(m => m.f)), '["ES","EF"]', 'named by field');
  eq(spiderParityRsc({ activities: [] }), null, 'no source: null');
});

// ---------------------------------------------------------------- 5. Gantt columns
t('Spider columns: hours and days, signs, drag, sort', () => {
  const { project } = SP.spiderToProject(build({
    acts: [act('A', 16), act('B', 16), act('C', 8), act('H', 0, { DPH: 'Hammock' })],
    links: [link('A', 'B'), link('A', 'C')],
  }));
  const a = spiderAnalysis(project);
  const rowA = a.byCode.get('A'), rowC = a.byCode.get('C');
  eq(SPIDER_COL_KEYS.join(), Object.keys(SPIDER_COLS).join(), 'every column key is defined');
  eq(spiderCell('tf', rowA, { unit: 'h' }).text, '0h', 'A is critical: total float 0 h');
  eq(spiderCell('tf', rowC, { unit: 'h' }).text, '8h', 'C ends before the project does: 8 h total float');
  eq(spiderCell('tf', rowC, { unit: 'd' }).text, '1d', 'the same in days (8 h / 8 h)');
  eq(spiderCell('ff', rowC, { unit: 'h' }).text, '8h', 'free float 8 h');
  eq(spiderCell('crit', rowA).text + spiderCell('crit', rowC).text, '●–', 'critical flag');
  eq(spiderCell('ctype', rowA).text, 'P', 'critical type P');
  eq(spiderCell('drag', rowA, { unit: 'h', drag: new Map([['A', { h: 16, d: 2 }]]) }).text, '16h', 'drag from the drag map');
  eq(spiderCell('drag', rowA, { unit: 'd', drag: new Map([['A', { h: 16, d: 2 }]]) }).text, '2d', 'and in days');
  eq(spiderCell('drag', rowC, { unit: 'h', drag: new Map() }).text, '—', 'no drag value yet: a dash');
  eq(spiderCell('drag', rowC, { unit: 'h', drag: new Map(), pending: true }).text, '…', 'while the drag runs: an ellipsis');
  eq(fmtFloatValue(-2.5, 'h') + ' ' + fmtFloatValue(-0.5, 'd') + ' ' + fmtFloatValue(null), '−2.5h −0.5d —', 'a negative float has a true minus');
  eq(spiderCell('tf', { ...rowC, tfH: -4, tfD: -0.5 }, { unit: 'h' }).color, '#C2410C', 'negative float is red');
  const codes = ['A', 'B', 'C'];
  eq(sortCodes(codes, c => spiderSortValue('tf', a.byCode.get(c), { unit: 'h' }), 'desc').join(), 'C,A,B', 'sort by total float, largest first (stable among equals)');
  eq(sortCodes(codes, c => spiderSortValue('tf', a.byCode.get(c), { unit: 'h' }), 'asc').join(), 'A,B,C', 'ascending');
  eq(sortCodes(['x', 'y', 'z'], c => ({ x: null, y: 2, z: 1 })[c]).join(), 'z,y,x', 'nulls last');
});

// ---------------------------------------------------------------- 6. calculation profile and what is saved with a version
t('calculation profile: which profiles a project offers, the default, what an old save falls back to', () => {
  eq(availableProfiles({}).join(), 'day', 'a plain project: day grid only');
  eq(availableProfiles({ spider: true }).join(), 'day,spider', 'a Spider project: day grid or Spider minute');
  eq(availableProfiles({ xer: true }).join(), 'day,p6', 'a P6 project: day grid or P6');
  eq(defaultProfile({ spider: true }) + defaultProfile({ xer: true }) + defaultProfile({}), 'spiderp6day', 'defaults: spider / p6 / day');
  eq(effectiveProfile('day', { spider: true }), 'day', 'a saved choice that is available wins');
  eq(effectiveProfile('spider', {}), 'day', 'a saved Spider choice without a Spider source falls back');
  eq(effectiveProfile(null, { spider: true }), 'spider', 'nothing saved: the default');
  eq(JSON.stringify(normalizeCalc({ profile: 'x', level: { on: 1, field: 'asapFinish', direction: 'desc', variant: 'best' } })), '{"profile":null,"level":{"on":true,"field":"asapFinish","direction":"desc","variant":"best"}}', 'a record is forced into range');
});
await (async () => {
  console.log('calculation profile and Spider levelling survive a version');
  const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
  const store = createStore({ E, storage: mem(), fetchText: async () => '' });
  const { project } = SP.spiderToProject(levelFile());
  const proj = await store.createProject({ project, code: 'SPD', name: 'Spider project' });
  const c1 = proj.cutoffs[0];
  eq(loadSpiderCalc(store, c1.id), null, 'nothing saved yet');
  saveSpiderCalc(store, c1.id, { profile: 'day', level: { on: true, field: 'alapStart', direction: 'desc', variant: 'advance' } });
  const got = loadSpiderCalc(store, c1.id);
  eq(got.profile + '|' + got.level.on + '|' + got.level.field + '|' + got.level.direction, 'day|true|alapStart|desc', 'saved and read back');
  const v2 = await store.saveVersion(c1.id, {});
  const carried = loadSpiderCalc(store, v2.id);
  eq(carried && carried.profile + '|' + carried.level.field, 'day|alapStart', 'Save version carries the profile and the levelling options');
  const dup = await store.duplicateProject(proj.id);
  eq(loadSpiderCalc(store, dup.cutoffs[0].id).level.on, true, 'a duplicate keeps them');
  const loaded = (await store.loadVersion(v2.id)).project;
  ok(!!loaded.spiderSource && loaded.spiderFp === project.spiderFp && runSpiderLevel(loaded, got.level).ok, 'the version still carries the Spider source and can be levelled again with the saved options');
  ok(SPIDER_CALC_KIND === 'spider-calc', 'record kind');
})();

// ---------------------------------------------------------------- 7. versions saved before the Spider source carried the resource columns
// The old reduce (before 64a948e) kept resources as { Code, Calen } and assigns as { OperCode, ResCode } and no spiderFpR. Such a version used to load
// fine, then showed a spurious "edits since import" flag at its first sync (the source said capacity 1 and no demand, the day grid said otherwise).
const OLD_KEEP = {
  project: ['Code', 'Name', 'Version', 'CurTime'],
  obsCont: ['Code', 'Name', 'Calen', 'Start', 'Fin', 'AsapStart', 'AsapFin', 'AlapStart', 'AlapFin', 'DurPlan', 'DurPlanD', 'NumDays', 'Reserv', 'ReservD'],
  activities: ['Code', 'Name', 'Calen', 'DPH', 'Type', 'DurPlan', 'DurPlanD', 'VolPlan', 'StartDir', 'FinDir', 'Start', 'Fin', 'AsapStart', 'AsapFin', 'AlapStart', 'AlapFin', 'FinSuperAlap',
    'Reserv', 'ReservD', 'f_ReservNumDays', 'ReservFinH', 'ReservFinD', 'f_ReservFinNumDays', 'ReservSuperH', 'ReservSuperD', 'f_ReservSuperNegH', 'f_ReservSuperNegD', 'f_ReservNegFinH', 'f_ReservNegStartH',
    'f_FreeReservH', 'f_FreeReservD', 'f_FlexFinH', 'f_FlexFinD', 'f_FlexStartH', 'f_FlexStartD', 'f_Critical', 'f_CritType', 'NumDays'],
  links: ['PredCode', 'SuccCode', 'TypeSF', 'LagType', 'Lag', 'LagUnit', 'Calen', 'f_UseInSched', 'f_ResourLink'],
  resources: ['Code', 'Calen'], assigns: ['OperCode', 'ResCode'], wbs: ['Code'],
  wbsCont: ['StructCode', 'Code', 'Name', 'Level', 'BSC', 'Start', 'Fin', 'DurPlan', 'DurPlanD', 'NumDays', 'Reserv'], wbsObjects: ['StructCode', 'ObjCode', 'ParentCode'],
};
const oldReduce = (sp) => {
  const out = { v: 1 };
  for (const [tbl, cols] of Object.entries(OLD_KEEP)) {
    const rows = tbl === 'project' ? [sp.project] : (sp[tbl] || []);
    out[tbl] = (tbl === 'project' || tbl === 'obsCont' ? rows.slice(0, 1) : rows).map(r => Object.fromEntries(cols.filter(c => r[c] !== undefined && r[c] !== '').map(c => [c, r[c]])));
  }
  for (const tbl of ['weeks', 'days', 'calendars', 'excepts', 'calendarsExcepts']) out[tbl] = (sp[tbl] || []).map(r => ({ ...r }));
  out.kept = 'full';
  return out;
};
await (async () => {
  console.log('a version saved before the resource columns / fingerprint loads clean');
  const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), _m: m }; };
  const spj = editFile();
  const fresh = SP.spiderToProject(spj).project;
  // the stored payload of an old version: the old reduced source, the old fingerprint only, the day grid as the import made it
  const old = { ...fresh, spiderSource: oldReduce(spj) };
  delete old.spiderFpR;
  const storage = mem();
  const store = createStore({ E, storage, fetchText: async () => '' });
  const proj = await store.createProject({ project: fresh, code: 'OLD', name: 'Old version' });
  const cid = proj.cutoffs[0].id, key = [...storage._m.keys()].find(k => k.endsWith('.p.' + cid));
  const raw = JSON.parse(storage.getItem(key));
  raw.project = serializeProject(old);
  storage.setItem(key, JSON.stringify(raw));
  const stored = JSON.parse(JSON.parse(storage.getItem(key)).project);
  ok(!('spiderFpR' in stored) && stored.spiderSource.resources.every(r => r.Number === undefined) && stored.spiderSource.assigns.every(r => r.Number === undefined), 'the stored fixture is the old format (no spiderFpR, no Number columns)');

  const loaded = (await store.loadVersion(cid)).project;
  const a0 = spiderAnalysis(loaded), a1 = spiderAnalysis(fresh);
  ok(a0.ok && !a0.stale && a0.edits === 0, 'loads not stale and with no edits');
  eq(loaded.spiderFpR, SP.spiderResourceFingerprint(loaded), 'the resource fingerprint is recomputed silently');
  eq(loaded.spiderFp, fresh.spiderFp, 'the logic fingerprint is untouched');
  ok(loaded.spiderSource.resources.every(r => Number(r.Number) === loaded.resources.find(x => x.id === r.Code).cap), 'resource columns rebuilt from the version: capacity (Number) of every resource');
  const demandOf = (id, rid) => loaded.spiderSource.assigns.filter(r => r.OperCode === id && r.ResCode === rid).reduce((s, r) => s + Number(r.Number || 0), 0);
  ok(loaded.activities.every(a => Object.entries(a.req).every(([rid, n]) => demandOf(a.id, rid) === n)), 'assign rows rebuilt from the version: demand of every activity');
  eq(a0.finish, a1.finish, 'the CPM is the same as a fresh import (the columns only feed the levelling)');
  const lv0 = runSpiderLevel(loaded, {}), lv1 = runSpiderLevel(fresh, {});
  ok(lv0.ok && lv1.ok, 'it levels');
  const lvDemo = (r) => JSON.stringify([...r.rows.values()].filter(x => x.code === 'A' || x.code === 'D').map(x => [x.code, x.S, x.F]));
  eq(lvDemo(lv0), lvDemo(lv1), 'R1 (capacity 1) levels A and D one after the other, same as a fresh import');
  const sy = syncSpiderSource(loaded);
  ok(!sy.changed && sy.project === loaded, 'a sync of the untouched version finds nothing to carry over');
  // the first real edit logs exactly that edit
  const e = editProject(loaded, q => { actOf(q, 'C').dur += 1; });
  const r2 = syncSpiderSource(e);
  ok(r2.unsupported.length === 0 && r2.applied.length === 1 && r2.applied[0].kind === 'duration', 'first edit: exactly one carried-over change (the duration), no capacity / demand noise');
  eq(spiderAnalysis(r2.project).edits, 1, 'the "edits since import" count is 1, not a spurious dozen');
  // the same without the migration shows what used to happen
  const un = syncSpiderSource(editProject(old, q => { actOf(q, 'C').dur += 1; }));
  ok(un.applied.length > 1, 'without the migration the first sync logs ' + un.applied.length + ' changes (the bug)');
  // idempotent, and new-format versions are returned as they are
  ok(SP.migrateSpiderSource(loaded) === loaded, 'migrating again changes nothing (same object)');
  ok(SP.migrateSpiderSource(fresh) === fresh, 'a current-format project is returned as is');
  ok(SP.migrateSpiderSource({ name: 'x', activities: [] }).spiderSource === undefined, 'a project without a source passes through');
  // an old version whose capacity was edited after the import (the old app never tracked that): the migration takes the day grid as the truth
  const oldEdited = { ...old, resources: old.resources.map(r => (r.id === 'R1' ? { ...r, cap: 3 } : r)) };
  const m3 = SP.migrateSpiderSource(oldEdited);
  eq(Number(m3.spiderSource.resources.find(r => r.Code === 'R1').Number), 3, 'the version\'s own capacity is what the levelling uses');
  ok(spiderAnalysis(m3).edits === 0 && !spiderAnalysis(m3).stale, 'and it is not reported as an edit');
  // a version whose LOGIC was edited in the old app stays stale (never silently wrong)
  const oldLogic = { ...old, activities: old.activities.map(a => (a.id === 'B' ? { ...a, dur: a.dur + 1 } : a)) };
  ok(spiderAnalysis(SP.migrateSpiderSource(oldLogic)).stale === true, 'a logic edit made in the old app is still reported as stale');
})();

// ---------------------------------------------------------------- 8. levelled usage: crews and skill-pool members are counted, variable load is reported
// A (8 h) books R1; E (8 h) takes one member of POOL {R1, R2}; C (8 h) works with the crew CRW {R1, R2}. All start Monday 08:00 on 1 unit each.
// Spider's rule: A gets R1; E's pool takes the first member that fits, R1 is busy so R2; C needs both and waits for Tuesday.
const usageFile = (extra = {}) => build({
  acts: [act('A', 8), act('E', 8), act('C', 8)],
  over: {
    resources: [res('R1', 1), res('R2', 1)],
    resourcesSkills: [{ Code: 'POOL', Name: 'Pool', ContentCodes: 'R R1  100 |R R2  100' }],
    resourcesMults: [{ Code: 'CRW', Name: 'Crew', ContentCodes: '1 R1 R 100 |1 R2 R 100' }, { Code: 'M1', Name: 'One of pool', ContentCodes: '1 POOL P 100' }],
    assignsResourcesMults: [{ OperCode: 'E', Code: 'M1', Number: '1' }, { OperCode: 'C', Code: 'CRW', Number: '1', ...(extra.crewVariable ? { Variable: 'Yes' } : {}) }],
    assigns: [asg('A', 'R1')],
    ...extra.over,
  },
});
t('levelled usage counts the pool member Spider picked and the members of a crew', () => {
  const { project } = SP.spiderToProject(usageFile());
  const run = runSpiderLevel(project, {});
  ok(run.ok, 'levels');
  const rows = Object.fromEntries([...run.rows.values()].map(r => [r.code, iso(r.S)]));
  eq(rows.A + ' | ' + rows.E + ' | ' + rows.C, '2024-01-01 08:00 | 2024-01-01 08:00 | 2024-01-02 08:00', 'A on R1 Monday, E (pool) on R2 Monday, C (crew of R1 + R2) waits for Tuesday');
  const asgOf = (code) => run.res.assigned[run.net.tasks.findIndex(x => x.code === code)].map(x => x.res + (x.pool ? '@' + x.pool : '') + 'x' + x.units).join(',');
  eq(asgOf('A'), 'R1x1', 'run.res.assigned: a fixed demand');
  eq(asgOf('E'), 'R2@POOLx1', 'run.res.assigned: the pool member picked, with its pool');
  eq(asgOf('C'), 'R1x1,R2x1', 'run.res.assigned: the crew expanded to its members');
  const plan = levelledForApp(project, run, { day0: Date.UTC(2024, 0, 1) });
  const u = (rid) => Array.from(plan.usage[rid].slice(0, 4)).join(',');
  eq(u('R1'), '1,1,0,0', 'R1: A on Monday, the crew on Tuesday');
  eq(u('R2'), '1,1,0,0', 'R2: E (pool member) on Monday, the crew on Tuesday');
  eq(plan.overloads.length, 0, 'a feasible plan has no over-capacity day');
  const over = project.resources.reduce((n, r) => { for (let d = 0; d <= plan.makespan; d++) if (plan.usage[r.id][d] > r.cap) n++; return n; }, 0);
  eq(over, 0, 'the over-capacity count the KPI reads (usage above capacity, per resource and day) is 0');
});
t('levelled usage: a plan that overbooks a resource shows as over capacity', () => {
  // the same plan with R1 capacity cut to 1 in the day grid but the levelling told R1 has 2: usage 2 > cap 1 on Monday
  const { project } = SP.spiderToProject(usageFile({ over: { resources: [res('R1', 2), res('R2', 1)], assigns: [asg('A', 'R1'), asg('E', 'R1')] , assignsResourcesMults: [{ OperCode: 'C', Code: 'CRW', Number: '1' }] } }));
  const run = runSpiderLevel(project, {});
  const plan = levelledForApp(project, run, { day0: Date.UTC(2024, 0, 1) });
  eq(Array.from(plan.usage.R1.slice(0, 2)).join(','), '2,1', 'R1 Monday: A and E (2 units, capacity 2); Tuesday: the crew');
  const clipped = { ...project, resources: project.resources.map(r => (r.id === 'R1' ? { ...r, cap: 1 } : r)) };
  const over = clipped.resources.reduce((n, r) => { for (let d = 0; d <= plan.makespan; d++) if (plan.usage[r.id][d] > r.cap) n++; return n; }, 0);
  eq(over, 1, 'against a capacity of 1 the KPI counts that day');
});
t('variable load: counted from the file, kept by the source, named in the import warnings, none when absent', () => {
  const none = SP.spiderToProject(usageFile());
  eq(SP.spiderVariableLoad(none.project.spiderSource).n, 0, 'no variable load: 0');
  ok(!none.meta.warnings.some(w => /variable load/.test(w)), 'no warning without one');
  const f = usageFile({ crewVariable: true, over: { assigns: [{ ...asg('A', 'R1'), Variable: 'Yes', NumberMin: '1', LoadMin: '50' }, { ...asg('E', 'R2'), Variable: 'No' }] } });
  const r = SP.spiderToProject(f);
  const vl = SP.spiderVariableLoad(r.project.spiderSource);
  eq(vl.n, 2, 'one assigns row and one crew row flagged Variable = Yes');
  eq(vl.items.map(x => x.activity + '/' + x.resource + (x.covered ? '+' : '-')).join(' '), 'A/R1+ C/CRW-', 'which ones; only the assigns row is levelled as a range (test-spider-varload)');
  ok(r.meta.warnings.some(w => /^1 assignment with a variable load/.test(w)), 'the import warning counts the uncovered one: ' + r.meta.warnings.find(w => /variable load/.test(w)));
  eq(SP.spiderVariableLoad(f).n, 2, 'the same from the full file');
  const gone = SP.spiderVariableLoad({ ...r.project.spiderSource, activities: r.project.spiderSource.activities.filter(a => a.Code !== 'A') });
  eq(gone.n, 1, 'an assignment of a removed activity no longer counts');
  const run = runSpiderLevel(r.project, {});
  ok(run.ok, 'a project with variable loads levels');
});

// ---------------------------------------------------------------- 9. RSC drag runs off the UI thread (workers, or time slices) with progress and Cancel, same numbers
// RSC drag = one re-levelling per activity: 0.7 s at 200 activities, 4.4 s at 500 and 29 s at 1000 on one thread (measured, HANDOFF.md). startRscDrag spreads the
// activities over a pool of Web Workers, or runs them on the page in 16 ms slices where no worker can start (the single-file build); the Map it returns is
// the one runSpiderRscDrag makes in one go.
await (async () => {
  console.log('RSC drag: worker pool and inline slices give the numbers of the one-go run');
  const { project } = SP.spiderToProject(benchSpiderFile(120));
  const run = runSpiderLevel(project, {});
  ok(run.ok && !!run.source, 'a run keeps the source it was levelled from (the workers rebuild the net from it)');
  const t0 = performance.now(), whole = runSpiderRscDrag(run), tWhole = performance.now() - t0;
  ok(whole && whole.size === project.activities.length, 'one-go drag: ' + (whole && whole.size) + ' activities in ' + Math.round(tWhole) + ' ms');
  const sig = (m) => JSON.stringify([...m.entries()].map(([k, v]) => [k, Math.round(v.h * 1e6) / 1e6, Math.round(v.d * 1e6) / 1e6]));
  const NW = nodeDragWorkers();
  const go = (o, hooks = {}) => new Promise((resolve, reject) => { const h = startRscDrag(run, { onDone: (m) => resolve({ m, h }), onError: reject, onCancel: () => resolve({ cancelled: true, h }), ...hooks }, o); if (hooks.after) hooks.after(h); });
  for (const w of [1, 2, 3]) {
    const prog = [];
    const r = await go({ spawn: NW.spawn, workers: w }, { onProgress: (d, t) => prog.push([d, t]) });
    eq(sig(r.m), sig(whole), w + ' worker(s): identical drag for every activity');
    ok(r.h.mode === 'workers', 'mode workers');
    ok(prog.length > 1 && prog.every((x, i) => i === 0 || x[0] >= prog[i - 1][0]) && prog[prog.length - 1][0] === prog[prog.length - 1][1], 'progress is monotonic and ends at the total (' + prog.length + ' reports)');
  }
  const inl = await go({ spawn: () => null });
  eq(sig(inl.m), sig(whole), 'inline slices (no worker): identical drag');
  ok(inl.h.mode === 'inline', 'mode inline');
  // a worker that cannot load its script (file://) sends the run to the page
  const dead = () => { const w = { postMessage() { setTimeout(() => w.onerror && w.onerror({ message: 'no script' }), 0); }, terminate() {} }; return w; };
  const viaDead = await go({ spawn: dead, workers: 2 });
  eq(sig(viaDead.m), sig(whole), 'workers that fail to start: the page runs it, same numbers');
  // Cancel: nothing is reported as a result, the workers are gone
  const cancelled = await go({ spawn: NW.spawn, workers: 2 }, { after: (h) => setTimeout(() => h.cancel(), 30) });
  ok(cancelled.cancelled === true, 'cancel with workers: onCancel, no partial result');
  const cancelledInline = await go({ spawn: () => null }, { after: (h) => setTimeout(() => h.cancel(), 20) });
  ok(cancelledInline.cancelled === true, 'cancel inline: onCancel, no partial result');
  NW.cleanup();
})();
await (async () => {
  console.log('RSC drag inline: the page is never held for long');
  const { project } = SP.spiderToProject(benchSpiderFile(300));
  const run = runSpiderLevel(project, {});
  let last = performance.now(), maxGap = 0, ticks = 0;
  const probe = setInterval(() => { const n = performance.now(); maxGap = Math.max(maxGap, n - last); last = n; ticks++; }, 5);
  const m = await new Promise((resolve, reject) => startRscDrag(run, { onDone: resolve, onError: reject }, { spawn: () => null }));
  clearInterval(probe);
  ok(m && m.size === 300, '300 activities done inline');
  // wall clock: fails when the machine is oversubscribed (about 2 x as many test processes as cores starve the timer), not from the slices; run it alone
  ok(maxGap < 200, 'the longest stretch the page was held: ' + Math.round(maxGap) + ' ms (< 200 ms), ' + ticks + ' timer ticks during the run');
})();

// ---------------------------------------------------------------- optional gate: the owner's real exports
const DIR = process.env.AIRL_SPIDER_DIR;
if (!DIR) console.log('real exports: SKIP (set AIRL_SPIDER_DIR and AIRL_SPIDER_MAP)');
else {
  const load = (key) => { const f = spiderFixture(key); return existsSync(f) ? SP.parseSpiderJSON(readFileSync(f, 'utf8')) : null; };
  for (const key of SPIDER_RSC_KEYS) {
    const spj = load(key); if (!spj) continue;
    t('real export ' + key + ': reduced source levels like the full file', () => {
      const { project } = SP.spiderToProject(spj);
      if (!project.spiderSource) { ok(true, 'too large to keep (skipped)'); return; }
      const lv = (x) => { const net = NW.networkFromSpider(x, { unit: 1000 }), model = RSC.readSpiderResourceModel(x); return RSC.solveSpiderRsc(net, model, {}); };
      const a = lv(spj), b = lv(project.spiderSource);
      ok(a.ok && b.ok && JSON.stringify(a.S) === JSON.stringify(b.S) && JSON.stringify(a.F) === JSON.stringify(b.F), 'identical levelled dates (' + a.S.length + ' activities, source ' + Math.round(JSON.stringify(project.spiderSource).length / 1024) + ' KB)');
    });
  }
  for (const key of [...SPIDER_KEYS, ...SPIDER_RSC_KEYS]) {
    const spj = load(key); if (!spj) continue;
    t('real export ' + key + ': edits through the source equal edits of the full file', () => {
      const { project } = SP.spiderToProject(spj);
      if (!project.spiderSource) { ok(true, 'too large to keep (skipped)'); return; }
      ok(SP.spiderFingerprint(SP.spiderToProject(project.spiderSource).project) === project.spiderFp && SP.spiderResourceFingerprint(SP.spiderToProject(project.spiderSource).project) === project.spiderFpR, 'the source describes the same day grid as the import (both fingerprints)');
      // lengthen the longest task by one day, in the app's way (day-grid edit + sync) and in the file (DurPlan + hpd), then compare the CPM finish
      const a = project.activities.filter(x => x.dur > 0).sort((x, y) => y.dur - x.dur)[0];
      if (!a) { ok(true, 'no task to edit'); return; }
      const e = editProject(project, q => { q.activities.find(x => x.id === a.id).dur += 1; });
      const r = syncSpiderSource(e);
      ok(r.unsupported.length === 0 && r.applied.length === 1, 'one covered edit (duration of ' + a.id + ')');
      const fullEdited = JSON.parse(JSON.stringify(spj));
      const row = fullEdited.activities.find(x => String(x.Code) === a.id);
      const rowH = Number(r.project.spiderSource.activities.find(x => String(x.Code) === a.id).DurPlan);
      row.DurPlan = String(rowH); delete row.DurPlanD;
      const f1 = solveTimeCpm(NW.networkFromSpider(fullEdited, { unit: 1000 })).finish, f2 = spiderAnalysis(r.project).finish;
      ok(f1 === f2, 'same CPM finish as the edited full file (' + iso(f2) + ')');
      ok(spiderAnalysis(r.project).finish >= spiderAnalysis(project).finish, 'a longer task never finishes the project earlier');
    });
  }
  for (const key of SPIDER_KEYS) {
    const f = existsSync(spiderFixture(key + '-cpd')) ? spiderFixture(key + '-cpd') : spiderFixture(key);
    if (!existsSync(f)) continue;
    t('real export ' + key + ': the in-app Spider parity card reads 100 %', () => {
      const spj = SP.parseSpiderJSON(readFileSync(f, 'utf8'));
      const { project } = SP.spiderToProject(spj);
      if (!project.spiderSource) { ok(true, 'too large to keep (skipped)'); return; }
      const a = spiderAnalysis(project);
      const drag = computeSpiderDrag(a.net).hours;
      const r = spiderParity(project, { drag });
      const miss = r.rows.filter(x => !x.ok).slice(0, 3).map(x => x.code + ':' + x.misses.map(m => m.f).join('/')).join(' ');
      ok(r.state === 'passed', `state ${r.state}: ${r.activities.join('/')} activities, fields ${Object.entries(r.fields).filter(([, v]) => v[1]).map(([k, v]) => k + ' ' + v.join('/')).join(' ')}${miss ? ' · misses ' + miss : ''}`);
      ok(r.project.every(x => x.ok) && r.project.length >= 2, 'project start / finish / duration within 0.5 h (' + r.project.map(x => x.f).join(', ') + ')');
    });
  }
  for (const key of SPIDER_RSC_KEYS) {
    const spj = load(key); if (!spj) continue;
    t('real export ' + key + ': the levelled-export parity reads 100 % (priority field found by trial)', () => {
      const { project } = SP.spiderToProject(spj);
      if (!project.spiderSource) { ok(true, 'too large to keep (skipped)'); return; }
      const r = spiderParityRsc(project);
      ok(r && r.state === 'passed', `${r ? r.state : 'null'} · ${r ? r.activities.join('/') : ''} activities with ${r ? r.options.field + ' ' + r.options.direction : ''}${r && r.state !== 'passed' ? ' · ' + r.rows.filter(x => !x.ok).slice(0, 3).map(x => x.code).join(' ') : ''}`);
    });
  }
}

// the drag pool on the owner's RSC exports: workers and the one-go run agree (every activity, hours and days)
if (DIR) {
  const NW2 = nodeDragWorkers();
  for (const key of SPIDER_RSC_KEYS) {
    const f = spiderFixture(key); if (!existsSync(f)) continue;
    const { project } = SP.spiderToProject(SP.parseSpiderJSON(readFileSync(f, 'utf8')));
    if (!project.spiderSource) continue;
    const run = runSpiderLevel(project, {});
    if (!run.ok || run.net.tasks.length > 120) continue; // the larger exports are covered by the synthetic networks above
    console.log('real export ' + key + ': RSC drag through the worker pool');
    const whole = runSpiderRscDrag(run);
    const pooled = await new Promise((resolve, reject) => startRscDrag(run, { onDone: resolve, onError: reject }, { spawn: NW2.spawn, workers: 2 }));
    const sig = (m) => JSON.stringify([...m.entries()].map(([k, v]) => [k, Math.round(v.h * 1e6) / 1e6, Math.round(v.d * 1e6) / 1e6]));
    ok(!!whole && !!pooled && sig(whole) === sig(pooled), pooled.size + ' activities identical to the one-go drag');
  }
  NW2.cleanup();
}

// ---- RCS-009 / RCS-001: levelling from a previous version (opts.previous)
// ASSUMPTIONS (PRD 6.9 only says the order comes from the start dates of a chosen version; no export uses it): the priority value of an activity is its start in the chosen
// version (the field and direction are replaced by it) while its duration is unchanged and the version has it; a changed duration or a new activity falls back to the normal
// key (the field value, Mon 8 h here); the ties then break as always (Prior, shorter duration, float, order). The version is given as previousVersionOf(run).
// Hand calculation (R1 capacity 1, Mon-Fri 8 h days, Monday 2024-01-01), A B C 8 h each, no links:
//  version 1: all three start on Monday in the field, tie, order A B C: A Mon, B Tue, C Wed.
//  version 2: C is now 16 h (changed). Without the option: Monday tie, shorter first, A Mon, B Tue, C Wed-Thu.
//  With version 1: A key Mon (its start), B key Tue (its start), C falls back to its own early start Mon: C is after A (A is shorter, tie) and before B: A Mon, C Tue-Wed, B Thu.
t('previous version: the order follows the start dates of the chosen version, a changed activity falls back to the normal key', () => {
  const mk = (cH) => SP.spiderToProject(build({ acts: [act('A', 8), act('B', 8), act('C', cH)], links: [], over: { resources: [res('R1', 1)], assigns: [asg('A', 'R1'), asg('B', 'R1'), asg('C', 'R1')] } })).project;
  const v1 = runSpiderLevel(mk(8), {}), g = (run, c) => iso(run.rows.get(c).S).slice(5, 10);
  eq(['A', 'B', 'C'].map(c => g(v1, c)).join(' '), '01-01 01-02 01-03', 'version 1: A Mon, B Tue, C Wed');
  const prev = previousVersionOf(v1), p2 = mk(16);
  const plain = runSpiderLevel(p2, {});
  eq(['A', 'B', 'C'].map(c => g(plain, c)).join(' '), '01-01 01-02 01-03', 'version 2 without the option: A Mon, B Tue, C Wed (-Thu)');
  const on = runSpiderLevel(p2, { previous: prev });
  eq(['A', 'B', 'C'].map(c => g(on, c)).join(' '), '01-01 01-04 01-02', 'with version 1: A Mon, C Tue-Wed, B Thu');
  const same = runSpiderLevel(mk(8), { previous: prev });
  eq(JSON.stringify([...same.rows.values()].map(r => [r.S, r.F])), JSON.stringify([...v1.rows.values()].map(r => [r.S, r.F])), 'an unchanged project replays version 1');
  eq(JSON.stringify([...runSpiderLevel(p2, { previous: {} }).rows.values()].map(r => [r.S, r.F])), JSON.stringify([...plain.rows.values()].map(r => [r.S, r.F])), 'no starts = option absent');
  ok(!('previous' in normalizeLevelOptions({})), 'the normalised options carry no previous version unless given');
});

console.log(`\n${fails ? '✗' : '✓'} spider-app suite ${fails ? 'FAILED' : 'passed'} (${passes} checks${fails ? ', ' + fails + ' failed' : ''})`);
process.exit(fails ? 1 : 0);
