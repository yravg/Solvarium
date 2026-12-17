import * as E from '../src/engine/engine.js';
import {
  SIMPLE_BLUEPRINTS,
  SIMPLE_CALENDAR_PRESETS,
  SIMPLE_WORKFLOWS,
  buildBlueprint,
  createPlanFromWizard,
  serializeSnapshots,
  deserializeSnapshots,
} from '../src/data/simpleBlueprints.js';

let pass = 0, fail = 0;
const ok = (cond, msg, detail) => {
  if (cond) { pass++; console.log('PASS ', msg); }
  else { fail++; console.error('FAIL ', msg, detail !== undefined ? JSON.stringify(detail) : ''); }
};

const schedule = {
  cpm: (p) => E.solveCPM(p),
  levelAsync: async (ord, p) => E.airl(p, ord || E.makeOrder(p, 'LST')),
};

// 1. Metadata & workflows
ok(SIMPLE_BLUEPRINTS.length === 4, '4 clean-room industry blueprints registered', SIMPLE_BLUEPRINTS.map(b => b.key));
ok(SIMPLE_WORKFLOWS.length === 6, '6 guided real-work workflows registered');
ok(SIMPLE_CALENDAR_PRESETS.length >= 4, '4 working calendar presets registered (wd5, wd6, all7, cutover72)');

// 2. Deep verification of all 4 blueprints
const expectedKeys = ['epci-ti', 'meupredio-fitout', 'plant-turnaround', 'erp-golive'];
for (const key of expectedKeys) {
  const proj = buildBlueprint(key);
  ok(proj && proj.key === key, `[${key}] builds project object`);
  ok(proj.activities.length >= 34, `[${key}] has >= 34 activities (${proj.activities.length})`);
  const wbsSet = new Set(proj.activities.map(a => a.wbs));
  ok(wbsSet.size >= 4, `[${key}] has >= 4 WBS phases (${wbsSet.size})`);
  const hasMilestone = proj.activities.some(a => a.milestone || a.dur === 0);
  ok(hasMilestone, `[${key}] includes milestones`);
  const predTypes = new Set(proj.activities.flatMap(a => (a.preds || []).map(p => p.type)));
  ok(predTypes.has('FS') && (predTypes.has('SS') || predTypes.has('FF')), `[${key}] uses FS + SS/FF dependencies`, [...predTypes]);
  const hasLag = proj.activities.some(a => (a.preds || []).some(p => Number(p.lag || 0) > 0));
  ok(hasLag, `[${key}] includes realistic positive lags`);
  const hasBaseline = proj.activities.every(a => Number.isFinite(a.blStart) && Number.isFinite(a.blFinish));
  ok(hasBaseline, `[${key}] has full baseline dates on all activities`);
  ok(proj.calendars && proj.calendars.wd5 && proj.calendars.wd6 && proj.calendars.all7, `[${key}] exposes standard calendars for inline switching`);

  const cpm = E.solveCPM(proj);
  ok(cpm && cpm.ok && cpm.makespan > 15, `[${key}] solves cleanly via CPM (makespan=${cpm?.makespan})`);
  ok((cpm.overloads || []).length > 0, `[${key}] contains real crew/equipment overload (${(cpm.overloads || []).length})`, (cpm.overloads || []).slice(0, 2));
}

// 3. Plan & Baseline from Scratch Wizard + Calendar Picker (SMW39..SMW41)
const wiz5 = createPlanFromWizard({
  blueprintKey: 'meupredio-fitout',
  name: 'Tower B Fit-Out',
  code: 'TWB-26',
  startISO: '2026-07-01',
  targetFinishISO: '2026-10-15',
  defaultCal: 'wd5',
  lockBaseline: true,
  schedule,
});
ok(wiz5.cpm && wiz5.cpm.ok && wiz5.project.name === 'Tower B Fit-Out', 'Wizard creates valid project from blueprint with real CPM');
ok(wiz5.project.activities.every(a => a.blStart === wiz5.cpm.S[a.id] && a.blFinish === wiz5.cpm.F[a.id]), 'Wizard lockBaseline locks every activity to real CPM S/F');

const wiz6 = createPlanFromWizard({
  blueprintKey: 'meupredio-fitout',
  name: 'Tower B Fit-Out 6d',
  code: 'TWB-26-6D',
  startISO: '2026-07-01',
  targetFinishISO: '2026-10-15',
  defaultCal: 'wd6',
  lockBaseline: false,
  schedule,
});
ok(wiz6.cpm.ok && wiz6.cpm.makespan < wiz5.cpm.makespan, `Switching calendar wd5 -> wd6 shortens makespan (${wiz5.cpm.makespan}d -> ${wiz6.cpm.makespan}d)`);

const wizPhase = createPlanFromWizard({
  blueprintKey: 'meupredio-fitout',
  name: 'Tower B MEP 6d',
  startISO: '2026-07-01',
  defaultCal: 'wd5',
  phaseCalOverrides: { '3.0 MEP Rough-In': 'wd6' },
  crewCaps: { 'MEP-CREW': 14 },
  lockBaseline: true,
  schedule,
});
const mepActs = wizPhase.project.activities.filter(a => a.wbs === '3.0 MEP Rough-In');
ok(mepActs.length > 0 && mepActs.every(a => a.cal === 'wd6'), 'Per-phase calendar override applies wd6 to MEP Rough-In phase');
const mepRes = wizPhase.project.resources.find(r => r.id === 'MEP-CREW');
ok(mepRes && mepRes.cap === 14, 'Wizard crewCaps override updates resource capacity');

const wizScratch = createPlanFromWizard({
  blueprintKey: 'scratch',
  name: 'Custom Site Plan',
  startISO: '2026-08-01',
  defaultCal: 'wd5',
  lockBaseline: true,
  schedule,
});
ok(wizScratch.cpm.ok && wizScratch.project.activities.length >= 8, `Wizard scratch plan creates structured multi-phase schedule (${wizScratch.project.activities.length} acts)`);

// 4. Snapshot Reload Persistence Regression Test (SMW42 — SimpleWorkbench.jsx:207 bug)
const srcProj = buildBlueprint('plant-turnaround');
const srcCpm = E.solveCPM(srcProj);
const snap = {
  id: 'sn_test_1',
  label: 'v1 · Alumina Refinery 21-Day Plant Turnaround',
  when: '10:15:00',
  acts: srcProj.activities.length,
  startDate: '2026-09-01',
  data: srcProj,
};
const wireJson = JSON.stringify(serializeSnapshots([snap]));
ok(wireJson.length > 500 && wireJson.length < 40000, `Serialized snapshot payload is compact (${wireJson.length} bytes)`);
const restoredList = deserializeSnapshots(JSON.parse(wireJson));
ok(restoredList.length === 1 && restoredList[0].data && Array.isArray(restoredList[0].data.activities), 'Deserialized snapshot preserves project data (not undefined!)');
const restoredProj = restoredList[0].data;
ok(restoredProj.activities.length === srcProj.activities.length, 'Restored snapshot preserves exact activity count');
ok(restoredProj.calendars && restoredProj.calendars.all7 && restoredProj.calendars.wd5, 'Restored snapshot rebuilds calendar objects');
const restoredCpm = E.solveCPM(restoredProj);
ok(restoredCpm.ok && restoredCpm.makespan === srcCpm.makespan, `Restored snapshot solves to identical CPM makespan (${restoredCpm.makespan} === ${srcCpm.makespan})`);

console.log(`simple-blueprints: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
