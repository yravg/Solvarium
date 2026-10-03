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
import { BASE, act, link, build, sd, iso } from './spider-synth.mjs';
import { spiderFixture, SPIDER_RSC_KEYS, SPIDER_KEYS } from './fixtures.mjs';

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
t('calendar: a calendar of the Spider file is carried over, a built-in one is not', () => {
  const p0 = imported();
  const c24 = syncSpiderSource(editProject(p0, q => { actOf(q, 'A').cal = 'C24'; }));
  eq(c24.applied.map(x => x.kind).join() + '|' + c24.unsupported.length, 'calendar|0', 'C24 exists in the file');
  eq(c24.project.spiderSource.activities.find(x => x.Code === 'A').Calen, 'C24', 'Calen written');
  const wd5 = syncSpiderSource(editProject(p0, q => { actOf(q, 'A').cal = 'wd5'; }));
  eq(JSON.stringify(wd5.unsupported.map(x => [x.kind, x.id])), '[["calendar-not-in-file","A"]]', 'wd5 is not a calendar of the file');
  ok(spiderAnalysis(wd5.project).stale, 'the project stays stale: the screens must say so');
  eq(wd5.project.spiderFp, p0.spiderFp, 'its fingerprint is not renewed');
});
t('not carried over: constraints and a demand edit on a crew activity (reported, project stays stale)', () => {
  const p0 = imported();
  const cs = syncSpiderSource(editProject(p0, q => { actOf(q, 'C').cstr = { type: 'SNET', day: 5 }; actOf(q, 'D').dur = 2; }));
  eq(cs.applied.map(x => x.kind).join(), 'duration', 'the duration is carried over');
  eq(JSON.stringify(cs.unsupported.map(x => x.kind)), '["constraint"]', 'the constraint is listed as not carried over');
  ok(spiderAnalysis(cs.project).stale, 'stale');
  const crew = syncSpiderSource(editProject(p0, q => { actOf(q, 'E').req.R1 = 2; }));
  eq(JSON.stringify(crew.unsupported.map(x => x.kind)), '["demand-crew"]', 'E works with a crew: its demand edit is not read by the levelling');
  ok(spiderAnalysis(crew.project).stale, 'stale (resource fingerprint kept)');
});
t('the documented edit kinds are the ones the code handles', () => {
  eq(EDIT_KINDS.covered.length, 11, 'eleven covered kinds');
  eq(EDIT_KINDS.uncovered.join(), 'constraint,calendar-not-in-file,demand-crew', 'three kinds that are reported');
});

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
}

console.log(`\n${fails ? '✗' : '✓'} spider-app suite ${fails ? 'FAILED' : 'passed'} (${passes} checks${fails ? ', ' + fails + ' failed' : ''})`);
process.exit(fails ? 1 : 0);
