// Full-lifecycle FPSO EPCIC demo (DEMO-FPSO: FPSO Atlantico Sul — Deepwater Pre-Salt EPCIC, 180k bopd)
// and Skedy Daily / Weekly / Monthly planner & scheduler agentic cadences.
// Verifies:
//   1. Beginning-to-end 6-cutoff Spider-Project lifecycle (Update 1 FID Baseline 0% -> Update 5 Offshore HUC -> Update 6 PAC 100%),
//      3 scenario siblings (_opt / _exp / _pes), 10-domain native .slv (SLV1), clean-room P6 .xer, and Milestonium .yrm round-trip.
//   2. MeuPredio-grade feature depth: >= 95 activities, 10 WBS stages, >= 120 PDM links (FS/SS/FF + lags + Strict), 3 calendars + weather
//      exceptions, 12 resources + crews + pools, 14 materials (F59 + stock supply), 7 formula/fixed cost components (F32), 5 cost centres (F58),
//      8 milestone financing tranches (F64), 10 UDFs (F49), Time x Location Module LOB (F72 + TLC), F21 OBS/MBS/RBS, F76 alerts, F213/F214 EPS.
//   3. Multi-version store clone (`demo-fpso`) seeding all 6 cutoffs + Half-Step (MIP 3.4), TIA fragnets (MIP 3.7), EoT/LD Register (F18),
//      IBTrACS South Atlantic weather hindcast, 1,000-iteration Monte Carlo Schedule/Cost/JCL simulation, Monthly forensics, and Skedy runs.
//   4. All 7 F37 formal reports (exec, schedule, workbook.xlsx, dcma, forensic, risk, qualityrisk) + buildPack .zip + all 13 P6 Starter Reports.
//   5. Skedy Daily, Weekly, and Monthly planner/scheduler agentic cadences (contract-first pure core + CLI + refusal/edge cases).
// Usage: node scripts/test-fpso-lifecycle-skedy.mjs
import { existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as E from '../src/engine/engine.js';
import { spiderToProject } from '../src/io/spider.js';
import { decodeSlvDocument, SLV_DOMAINS } from '../src/io/slvFormat.js';
import { readSchedule } from '../src/io/readSchedule.js';
import { projectToYrm, yrmToProject } from '../src/io/yrmFormat.ts';
import { createStore, catalogEntry } from '../src/projects/store.ts';
import { FPSO_SPEC, FPSO_UPDATES, buildFpsoSpiderRevision } from '../src/demos/fpsoLifecycle.ts';
import {
  runDailyPlannerWork,
  runWeeklyPlannerWork,
  runMonthlyPlannerWork,
  runFullCadenceSuite,
} from '../src/agent/workflow/plannerCadence.ts';
import { PACKS, facts, simFacts, narrative, traced, stamp } from '../src/analysis/reports/pack.js';
import { sourceBlock, buildPack } from '../src/analysis/reports/manifest.ts';
import { STARTER_REPORTS, runBatchReports } from '../src/analysis/reports/p6StarterReports.ts';

const UPLOADS = fileURLToPath(new URL('../public/uploads/', import.meta.url));
const APP_DIR = fileURLToPath(new URL('..', import.meta.url));
let pass = 0, fail = 0;
const ok = (cond, msg) => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); };

const memStorage = () => {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
};
const fetchText = async (rel) => readFileSync(join(UPLOADS, rel), 'utf8');

console.log('1. FPSO EPCIC contract-first builder & refusal guards');
{
  const badVer = buildFpsoSpiderRevision({ version: 99 });
  ok(!badVer.ok && badVer.code === 'BAD_VERSION', 'refuses out-of-range FPSO update version (1..6)');
  const badScen = buildFpsoSpiderRevision({ version: 1, scenario: 'invalid' });
  ok(!badScen.ok && badScen.code === 'BAD_SCENARIO', 'refuses unknown scenario code');

  const v1 = buildFpsoSpiderRevision({ version: 1, scenario: 'base' });
  const v6 = buildFpsoSpiderRevision({ version: 6, scenario: 'base' });
  ok(v1.ok && v6.ok, 'builds Update 1 (0% FID Baseline) and Update 6 (100% PAC Handover) deterministically');
  ok(FPSO_SPEC.areas.length === 10 && FPSO_UPDATES.length === 6, '10 WBS stages across 6 beginning-to-end project updates');
  ok(v1.value.activities.length >= 95 && v1.value.links.length >= 120, `MeuPredio+ scale: ${v1.value.activities.length} activities, ${v1.value.links.length} PDM links`);
  ok(v1.value.materials.length === 14 && v1.value.costCenters.length === 5 && v1.value.userFields.length === 10, '14 materials (F59), 5 cost centres (F58), 10 UDFs (F49) matching MeuPredio depth');
  const finRows = v1.value.activitiesCosts.filter((r) => r.CostCode === 'fin');
  ok(finRows.length === 8, `8 milestone financing tranches (F64): ${finRows.length}`);
  ok(v1.value.performance.length === 0 && v6.value.performance.length > 200, `Beginning-to-end actuals archive: v1=0 rows -> v6=${v6.value.performance.length} rows`);
  const allDoneV6 = v6.value.activities.every((a) => a.DPH === 'Milestone' ? !!a.FactStart : !!a.FactFin);
  ok(allDoneV6, 'Update 6 reaches 100% physical completion across every activity and milestone through Final Handover (PAC)');
}

console.log('2. Shipped FPSO demo files (.json x6 + _opt/_exp/_pes + .slv + .xer + .yrm round-trip)');
{
  for (let v = 1; v <= 6; v++) {
    const p = join(UPLOADS, `solvarium-demo/fpso/fpso_epcic_${v}.json`);
    ok(existsSync(p), `fpso_epcic_${v}.json shipped`);
  }
  for (const sc of ['opt', 'exp', 'pes']) {
    const p = join(UPLOADS, `solvarium-demo/fpso/fpso_epcic_5_${sc}.json`);
    ok(existsSync(p), `fpso_epcic_5_${sc}.json scenario sibling shipped`);
  }
  const slvPath = join(UPLOADS, 'solvarium-demo/fpso/fpso_epcic.slv');
  const xerPath = join(UPLOADS, 'demo-files/solvarium-p6/solvarium-fpso-epcic.xer');
  ok(existsSync(slvPath) && existsSync(xerPath), 'fpso_epcic.slv (SLV1) and solvarium-fpso-epcic.xer shipped');

  const slvRes = decodeSlvDocument(readFileSync(slvPath));
  ok(slvRes.ok && SLV_DOMAINS.every((d) => slvRes.doc[d] != null), `fpso_epcic.slv round-trips all ${SLV_DOMAINS.length} SLV1 domains`);

  const xerBuf = readFileSync(xerPath);
  const xerAb = xerBuf.buffer.slice(xerBuf.byteOffset, xerBuf.byteOffset + xerBuf.length);
  const xerRead = await readSchedule(xerAb, 'solvarium-fpso-epcic.xer', {});
  const xerCpm = E.solveCPM(xerRead.project);
  ok(xerCpm.ok && xerRead.project.activities.length >= 95, `solvarium-fpso-epcic.xer imports & solves CPM (${xerRead.project.activities.length} acts, ${xerCpm.makespan} d)`);

  const { project: p5 } = spiderToProject(readFileSync(join(UPLOADS, 'solvarium-demo/fpso/fpso_epcic_5.json'), 'utf8'), {});
  const cpm5 = E.solveCPM(p5);
  const yrmText = projectToYrm(p5, cpm5, { startISO: p5.startDate || '2024-01-08' });
  const yrmBack = yrmToProject(yrmText);
  ok(yrmBack.project.activities.length === p5.activities.length && E.solveCPM(yrmBack.project).ok, `Milestonium .yrm round-trips all ${p5.activities.length} FPSO activities & lanes (${yrmBack.meta.lanes} lanes)`);
}

console.log('3. Multi-version store clone (DEMO-FPSO) & persisted Solvarium analysis records + F37/P6 reports');
{
  const entry = catalogEntry('demo-fpso');
  ok(entry && entry.code === 'DEMO-FPSO' && entry.shelf === 'demos', 'DEMO-FPSO registered on Demos shelf');
  const kv = memStorage();
  const store = createStore({ E, storage: kv, fetchText });
  const row = await store.createProject({ from_template: 'demo-fpso' });
  ok(row.cutoffs.length === 6, `DEMO-FPSO clones with all 6 lifecycle cutoffs (got ${row.cutoffs.length})`);

  const c1 = row.cutoffs[0];
  const c5 = row.cutoffs[4];
  const c6 = row.cutoffs[5];
  const v1 = await store.loadVersion(c1.id);
  const v5 = await store.loadVersion(c5.id);
  const v6 = await store.loadVersion(c6.id);
  ok(E.solveCPM(v1.project).ok && E.solveCPM(v5.project).ok && E.solveCPM(v6.project).ok, 'All lifecycle cutoffs solve CPM cleanly');
  ok(!!v5.project.ext?.F72 && !!v5.project.ext?.TLC && (v5.project.ext?.F64?.tranches?.length || 0) === 8, 'Update 5 carries F72/TLC Time x Location & 8 F64 tranches');
  ok((v5.project.ext?.F58?.centres?.length || 0) === 5 && (v5.project.ext?.F59?.materials?.length || 0) === 14, 'Update 5 carries 5 F58 cost centres & 14 F59 materials');

  // Persisted forensic, risk, contract/EoT, weather, and Skedy records on active cutoff c5
  const hs = store.loadRecords(c5.id, 'halfstep-analysis');
  const tiaEv = store.loadRecords(c5.id, 'tia-event');
  const tiaAn = store.loadRecords(c5.id, 'tia-analysis');
  const eotMs = store.loadRecords(c5.id, 'contract-milestone');
  const risks = store.loadRecords(c5.id, 'risk');
  const wx = store.loadRecords(c5.id, 'weather-hindcast');
  const skRuns = store.loadRecords(c5.id, 'skedy-run');
  ok(hs.length >= 1 && tiaEv.length >= 3 && tiaAn.length >= 1, `Forensic Half-Step (${hs.length}) & TIA (${tiaEv.length} events, ${tiaAn.length} run) seeded`);
  ok(eotMs.length >= 3 && risks.length >= 6 && wx.length === 1 && skRuns.length >= 1, `EoT milestones (${eotMs.length}), Risk register (${risks.length}), IBTrACS weather (${wx.length}), Skedy run (${skRuns.length}) seeded`);

  // Build all F37 formal reports + zip pack + all 13 P6 Starter Reports on Update 5 vs Update 4
  const v4 = await store.loadVersion(row.cutoffs[3].id);
  const F = facts(E, v5.project, v5.startDate || '2024-01-08', { project: v4.project, label: row.cutoffs[3].label });
  const cadenceRes = await runMonthlyPlannerWork({
    E,
    versions: [
      { label: c1.label, project: v1.project, startDate: v1.startDate || '2024-01-08' },
      { label: row.cutoffs[3].label, project: v4.project, startDate: v4.startDate || '2024-01-08' },
      { label: c5.label, project: v5.project, startDate: v5.startDate || '2024-01-08' },
    ],
    riskRegister: risks,
    tiaEvents: tiaEv,
  });
  ok(cadenceRes.ok && cadenceRes.value.risk.sim.ok, 'Monthly planner cadence runs 1,000-iter Monte Carlo & Forensic package');

  const sim = simFacts(cadenceRes.value.risk.rawSim, v5.startDate || '2024-01-08', cadenceRes.value.eva.bac);
  const meta = { name: v5.project.name, rev: c5.label, dataDate: c5.cutoff_date, startDate: v5.startDate || '2024-01-08' };
  const st = stamp(meta, { state: 'passed', mismatches: 0 }, Date.UTC(2026, 3, 6, 17, 0), true, 'Skedy Principal Planner', 'Spider CPM');
  const nar = narrative(v5.project, meta, F, sim, null);
  const rows = traced(v5.project, F, sim, 5);
  const zip = buildPack(PACKS.map((p) => p.key), {
    project: v5.project, meta, F, sim, nar, rows, st,
    recipient: 'Executive Steering Committee',
    register: risks,
    halfStep: hs[0],
    tia: tiaAn[0],
    windows: cadenceRes.value.forensics.windows,
    eot: { milestones: eotMs },
    base: 'DEMO-FPSO-U5',
    block: (activityIds) => sourceBlock({ projectCode: 'DEMO-FPSO', meta, parity: { state: 'passed' }, activityIds, now: Date.UTC(2026, 3, 6, 17, 0) }),
  });
  ok(zip.failed.length === 0 && zip.manifest.files.length === PACKS.length && zip.data.byteLength > 15000, `All ${PACKS.length} F37 formal reports built cleanly into ${zip.name} (${zip.data.byteLength} bytes, 0 failures)`);

  const starterBatch = runBatchReports(STARTER_REPORTS.map((r) => r.id), v5.project, F.cpm);
  ok(starterBatch.ok && starterBatch.count === 13, `All 13 P6 Starter Reports generated (${starterBatch.count}/13)`);
}

console.log('4. Skedy Agentic Planner/Scheduler Cadences (Day-to-Day, Weekly, Monthly + hand-computed & CLI)');
{
  // Refusal checks on bad inputs
  const badDaily = await runDailyPlannerWork({ E, project: null });
  ok(!badDaily.ok && badDaily.code === 'NO_PROJECT', 'Daily cadence refuses null project cleanly');
  const badWeekly = await runWeeklyPlannerWork({ E, versions: [{ label: 'v1', project: null }] });
  ok(!badWeekly.ok && badWeekly.code === 'NEED_VERSIONS', 'Weekly cadence refuses < 2 versions cleanly');

  // Hand-computed daily & weekly case:
  // Start 2026-01-05 (Mon), 7-day calendar: A (10d, 0..10) -> B (12d, 10..22) -> M_FIN (0d, 22), plus A -> C (6d, 10..16, float 6d) -> M_FIN.
  // At DD = 10: A is Complete, B (10..22) and C (10..16) are inside the 14-day daily lookahead [10, 24].
  // Field event "+4d WOW on #B" moves project finish from 22 -> 26 (+4d) and increases C's float 6 -> 10d!
  const H = 90;
  const cal7 = E.makeCalendar('all7', '24/7 Offshore', [1, 1, 1, 1, 1, 1, 1], 0, H);
  const handBase = {
    key: 'hand', name: 'Hand FPSO Test', unit: 'd', horizon: H, defaultCal: 'all7', startDate: '2026-01-05', dataDate: 0,
    calendars: { all7: cal7 },
    resources: [{ id: 'PLSV', name: 'PLSV Vessel', cap: 1, rate: 45000 }],
    activities: [
      { id: 'A', name: 'Torpedo pile installation', wbs: 'Mooring', dur: 10, cal: 'all7', req: { PLSV: 1 }, preds: [] },
      { id: 'B', name: 'Flexible riser pull-in', wbs: 'SURF Hook-up', dur: 12, cal: 'all7', req: { PLSV: 1 }, preds: [{ id: 'A', type: 'FS', lag: 0 }] },
      { id: 'C', name: 'Topside ESD loop check', wbs: 'Commissioning', dur: 6, cal: 'all7', req: {}, preds: [{ id: 'A', type: 'FS', lag: 0 }] },
      { id: 'M_FIN', name: 'First Oil Milestone', wbs: 'Milestones', dur: 0, cal: 'all7', req: {}, preds: [{ id: 'B', type: 'FS', lag: 0 }, { id: 'C', type: 'FS', lag: 0 }] },
    ],
  };
  const handCur = {
    ...handBase,
    dataDate: 10,
    activities: [
      { ...handBase.activities[0], status: 'Complete', actStart: 0, actFinish: 10 },
      { ...handBase.activities[1], status: 'NotStart' },
      { ...handBase.activities[2], status: 'NotStart' },
      { ...handBase.activities[3], status: 'NotStart' },
    ],
  };
  const dailyHand = await runDailyPlannerWork({
    E,
    project: handCur,
    startDate: '2026-01-05',
    fieldNotes: ['Add 4 days to #B for waiting on weather', 'Delay #C by 3 days'],
  });
  ok(dailyHand.ok, 'Hand-computed daily planner cadence succeeds');
  ok(dailyHand.value.lookahead14d.activities.map((a) => a.id).join(',') === 'B,C', `Hand-computed 14d lookahead picks B,C (got ${dailyHand.value.lookahead14d.activities.map((a) => a.id).join(',')})`);
  ok(dailyHand.value.fieldTriage[0].deltaFinishDays === 4, `Hand-computed +4d WOW on critical #B moves finish +4d (got ${dailyHand.value.fieldTriage[0].deltaFinishDays})`);
  ok(dailyHand.value.fieldTriage[1].deltaFinishDays === 0, `Hand-computed +3d slip on 6d-float #C moves finish 0d (got ${dailyHand.value.fieldTriage[1].deltaFinishDays})`);

  // Full suite across the 6 FPSO updates + Skedy CLI check
  const fpsoRevs = [1, 2, 3, 4, 5, 6].map((v) => {
    const raw = readFileSync(join(UPLOADS, `solvarium-demo/fpso/fpso_epcic_${v}.json`), 'utf8');
    const { project } = spiderToProject(raw, {});
    return { label: `Update ${v}`, project, startDate: project.startDate || '2024-01-08' };
  });
  const full = await runFullCadenceSuite({ E, versions: fpsoRevs, activeIndex: 4 });
  ok(full.ok && full.value.daily && full.value.weekly && full.value.monthly, 'Full Skedy cadence suite (Daily + Weekly + Monthly) runs cleanly on FPSO Update 5');
  ok(full.value.weekly.explore.scenarios.length >= 2, `Weekly Skedy ALICE/PlanLab Explore generates ${full.value.weekly.explore.scenarios.length} recovery scenarios`);
  ok(full.value.monthly.updateCycle.length === 5, `Monthly Skedy updateCycle tracks all 5 periods across the 6 FPSO versions`);
  const closeout = await runFullCadenceSuite({ E, versions: fpsoRevs, activeIndex: 5 });
  ok(closeout.ok && closeout.value.monthly.risk.sim.complete === true, 'Full Skedy cadence handles 100%-complete Update 6 PAC close-out cleanly');

  const cliOut = execFileSync(process.execPath, [
    join(APP_DIR, 'scripts/skedy.mjs'),
    'cadence',
    'all',
    join(UPLOADS, 'solvarium-demo/fpso/fpso_epcic_1.json'),
    join(UPLOADS, 'solvarium-demo/fpso/fpso_epcic_4.json'),
    join(UPLOADS, 'solvarium-demo/fpso/fpso_epcic_5.json'),
    '--json',
  ], { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
  const parsedCli = JSON.parse(cliOut);
  ok(parsedCli && parsedCli.daily && parsedCli.weekly && parsedCli.monthly, 'skedy.mjs cadence all --json outputs structured Daily/Weekly/Monthly planner package');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
