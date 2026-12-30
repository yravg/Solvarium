import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import * as E from '../src/engine/engine.js';
import { CATALOG, createStore } from '../src/projects/store.ts';
import { RULEBOOK_DEMO_KEYS, RULEBOOK_DEMO_CATALOG } from '../src/demos/rulebookDemoCatalog.ts';
import { buildRulebookDemo } from '../src/demos/rulebookDemos.ts';
import { buildRulebookIfcText } from '../src/demos/rulebookDemoGeometry.ts';
import { rulesOf } from '../src/analysis/progress/credit.ts';
import { payloadOf } from '../src/workspace/logic/mcSetup.ts';
import { simulate } from '../src/analysis/risk/mc.js';
import { validateRisk } from '../src/analysis/risk/register.ts';
import { pct } from '../src/analysis/risk/sample.ts';
import { statesAt } from '../src/bim/fourd.ts';

let fails = 0;
const ok = (cond, msg, got) => {
  console.log((cond ? '  ✓ ' : '  ✗ ') + msg + (!cond && got !== undefined ? '  -> ' + JSON.stringify(got) : ''));
  if (!cond) fails++;
};
const section = (s) => console.log('\n' + s);

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..', '..');

section('1. Catalog registration on Demos shelf');
ok(RULEBOOK_DEMO_KEYS.length === 5, '5 Rule-Book demo keys exported', RULEBOOK_DEMO_KEYS.length);
ok(RULEBOOK_DEMO_CATALOG.length === 5, '5 Rule-Book catalog entries exported', RULEBOOK_DEMO_CATALOG.length);
for (const entry of RULEBOOK_DEMO_CATALOG) {
  const found = CATALOG.find((c) => c.key === entry.key);
  ok(Boolean(found && found.shelf === 'demos' && found.rulebook === entry.key), `CATALOG registers ${entry.key} (${entry.code}) on demos shelf`, found);
}

const timings = {};

section('2. Build, open time (< 200 ms), CPM validity, Rule Book & 3D/4D checks for all 5 demos');
const store = createStore({ E, fetchText: async () => '' });

for (const key of RULEBOOK_DEMO_KEYS) {
  // Warm build + timed build + timed CPM solve
  const t0 = performance.now();
  const project = buildRulebookDemo(key, E);
  const cpm = E.solveCPM(project);
  const dtBuild = performance.now() - t0;

  const t1 = performance.now();
  const row = await store.createProject({ from_template: key });
  const loaded = await store.loadVersion(row.cutoffs[0].id);
  const revived = loaded.project;
  const cpmRevived = E.solveCPM(revived);
  const dtStore = performance.now() - t1;
  const cpmFinish = (r) => (r && r.EF ? Math.max(...Object.values(r.EF).map(Number)) : NaN);
  const fin = cpmFinish(cpm);
  const finRevived = cpmFinish(cpmRevived);
  timings[key] = { buildAndCpmMs: +dtBuild.toFixed(1), storeOpenMs: +dtStore.toFixed(1), activities: project.activities.length, finishWd: fin };

  ok(dtBuild < 200, `${key}: build + CPM < 200 ms (${dtBuild.toFixed(1)} ms)`, dtBuild);
  ok(dtStore < 200, `${key}: store create + open + revive + CPM < 200 ms (${dtStore.toFixed(1)} ms)`, dtStore);
  ok(cpm.ok && Number.isFinite(fin) && fin > 0, `${key}: valid CPM schedule (0 cycles, finish=${fin} wd)`, { ok: cpm.ok, finish: fin, err: cpm.error });
  ok(cpmRevived.ok && finRevived === fin, `${key}: serialized & revived CPM matches (${finRevived} wd)`);
  ok(!revived.ext?.SPMODES?.trainingVersion &&
    JSON.stringify(revived.ext?.F187?.links) === JSON.stringify(project.ext?.F187?.links),
  `${key}: saved demo reopens with its authored model links and scheduling data`);

  // Verify every predecessor exists
  const idSet = new Set(project.activities.map((a) => a.id));
  const dangling = project.activities.flatMap((a) => (a.preds || []).filter((p) => !idSet.has(p.id)).map((p) => `${a.id}->${p.id}`));
  ok(dangling.length === 0, `${key}: 0 dangling predecessors`, dangling);

  // Verify Rule Book attached
  const f48 = project.ext?.F48;
  ok(Array.isArray(f48?.books) && f48.books.length === 10, `${key}: 10 Rule Book reference books attached`, f48?.books?.length);
  ok(Array.isArray(f48?.fragnets) && f48.fragnets.length === 14, `${key}: 14 Rule Book fragnets attached`, f48?.fragnets?.length);
  const cr = rulesOf(project);
  ok(Object.keys(cr).length >= 13, `${key}: >= 13 rules of credit attached`, Object.keys(cr).length);
  ok(Boolean(project.ext?.F66?.rulebookRiskTemplate), `${key}: Rule Book risk template attached`);

  // Verify WBS codes preserved in ext.F21.codes
  const codes = Object.values(project.ext?.F21?.codes || {});
  ok(codes.length > 0, `${key}: WBS codes preserved (${codes.length} nodes)`);

  // Verify 3D/4D synthetic procedural geometry & bindings
  const f187 = project.ext?.F187;
  const links = f187?.links || {};
  const linkVals = Object.values(links);
  ok(f187?.rulebookModel === key && Array.isArray(f187?.elements) && f187.elements.length >= 10, `${key}: synthetic 3D/4D elements attached (${f187?.elements?.length})`);
  ok(linkVals.length === f187.elements.length && linkVals.every((aid) => idSet.has(String(aid))), `${key}: all ${linkVals.length} 3D element bindings resolve to real activities`);
  const ifcText = buildRulebookIfcText(key);
  ok(ifcText.startsWith('ISO-10303-21;') && ifcText.includes("FILE_SCHEMA(('IFC4'));") && ifcText.includes('IFCSTYLEDITEM'), `${key}: valid styled IFC4 STEP text generated (${ifcText.length} bytes)`);
  ok(f187.elements.every((element) =>
    /^[0-3][0-9A-Za-z_$]{21}$/.test(element.guid) && links[element.guid] === element.activityId &&
    ifcText.split('\n').some((line) => line.includes("('" + element.guid + "',") && line.includes(",'" + element.id + "',"))),
  `${key}: STEP products retain their activity-linked GlobalIds and Tags`);
  const shapeSet = new Set(f187.elements.flatMap((e) => e.shapeKinds || []));
  ok(shapeSet.size >= 2, `${key}: distinctive multi-primitive 3D shapes (${[...shapeSet].join(', ')})`, [...shapeSet]);

  // Verify 4D schedule state transitions (early -> middle -> finish) and rescheduling shift
  const byId = new Map(f187.elements.map((e, i) => [i + 1, e.activityId]));
  const elIds = [...byId.keys()];
  const cpmObj = { S: cpm.ES || cpm.S || {}, F: cpm.EF || cpm.F || {} };
  const early = statesAt(project, cpmObj, byId, 0, elIds).counts;
  const mid = statesAt(project, cpmObj, byId, Math.floor(fin / 2), elIds).counts;
  const end = statesAt(project, cpmObj, byId, fin + 5, elIds).counts;
  ok(early.done < end.done && end.done === elIds.length && (mid.done > 0 || mid.progress > 0), `${key}: 4D transitions progress early(done=${early.done}) -> mid(done=${mid.done},prog=${mid.progress}) -> finish(done=${end.done}/${elIds.length})`, { early, mid, end });

  // Prove rescheduling shifts a linked 3D element's transition day
  const targetEl = f187.elements[f187.elements.length - 1];
  const targetStart0 = cpmObj.S[targetEl.activityId];
  const shiftedProj = {
    ...project,
    activities: project.activities.map((a) => (a.dur > 0 && (cpmObj.F[a.id] ?? 0) <= targetStart0 ? { ...a, dur: a.dur + 10 } : a)),
  };
  const cpmShifted = E.solveCPM(shiftedProj);
  const shiftedStart = (cpmShifted.ES || cpmShifted.S || {})[targetEl.activityId];
  ok(Number.isFinite(shiftedStart) && shiftedStart > targetStart0, `${key}: rescheduling shifts linked element ${targetEl.id} (${targetEl.activityId}) start day ${targetStart0} -> ${shiftedStart}`, { targetStart0, shiftedStart });
}

section('3. Demo-specific domain & Rule Book assertions');
// 3.1 Sphere Storage Tanks
{
  const p = buildRulebookDemo('rb-sphere-tanks', E);
  const codes = new Set(Object.values(p.ext.F21.codes || {}));
  ok(codes.has('1.1') && codes.has('1.4') && codes.has('1.3.1.3.2.1'), 'Sphere Tanks preserves L1-L6 WBS codes (1.1..1.4, 1.3.1.3.2.1)');
  const weldA = p.activities.find((a) => a.id === 'SPH-A-SH-05');
  const weldB = p.activities.find((a) => a.id === 'SPH-B-SH-05');
  const weldC = p.activities.find((a) => a.id === 'SPH-C-SH-05');
  ok(weldA?.dur === 13 && weldB?.dur === 13 && weldC?.dur === 13, 'WELD_CRW (14 m2/day x 2 crews) computes 13 d equator shell welding per tank', [weldA?.dur, weldB?.dur, weldC?.dur]);
  ok(weldB?.preds.some((x) => x.id === 'SPH-A-SH-08') && weldC?.preds.some((x) => x.id === 'SPH-B-SH-08'), 'Shared welding crew sequences SP-101A -> SP-101B -> SP-101C');
  const mto = p.ext.rulebookDemo.mto;
  ok(mto.piles === 276 && mto.concreteM3 === 937.5 && Math.abs(mto.shellPlatePerTankM2 - 1086.9) < 1e-6 && mto.pipeM === 2299.3 && mto.valves === 223, 'Sphere Tanks MTO metadata matches 276 piles, 937.5 m3, 3x1086.9 m2, 2299.3 m pipe, 223 valves', mto);
  const rec = p.ext.F187.reconciliation;
  ok(rec?.countedElements === 10746 && rec?.excludedClearanceItems === 42 && rec?.delta === 0, 'Sphere Tanks 100% rule reconciliation metadata (10,746 + 42, delta 0)', rec);
}

// 3.2 EPCC Marine Jetty
{
  const p = buildRulebookDemo('rb-epcc-jetty', E);
  const codes = new Set(Object.values(p.ext.F21.codes || {}));
  ok(codes.has('CTJ') && codes.has('CTJ.E.DE.CV.DWG.GO.0001') && codes.has('C-MJ-19-PIL'), 'Marine Jetty preserves L1-L8 CTJ.* WBS codes');
  const axes = [19, 20, 21, 22, 23, 24].map((ax) => p.activities.find((a) => a.id === `C-MJ-${ax}-PIL`));
  ok(axes.every((a) => a && a.dur === 3 && a.cal === 'JET_SITE' && a.normKey === 'PILE_SPD'), 'PILE_SPD (2 piles/day, 5 piles -> 3 d) applied across Axes 19-24 on JET_SITE calendar', axes.map((a) => a?.dur));
  const craneMfg = p.activities.find((a) => a.id === 'CTJ-CRN-LL-02');
  ok(craneMfg?.dur === 160, 'Long-lead crane/unloader manufacturing duration is 160 d', craneMfg?.dur);
}

// 3.3 Offshore Platforms & Bridge
{
  const p = buildRulebookDemo('rb-offshore-platforms', E);
  const codes = new Set(Object.values(p.ext.F21.codes || {}));
  ok(codes.has('PXY') && codes.has('PXY.02.XS') && codes.has('PXY.02.BR') && codes.has('PXY.06.HU'), 'Offshore Platforms preserves PXY.* WBS codes');
  const liftY = p.activities.find((a) => a.id === 'PLT-LO-06');
  ok(liftY?.preds.some((x) => x.id === 'PLT-LO-05' && x.type === 'FS' && x.lag === 3), 'Platform Y lift is FS +3 d after Platform X lift', liftY?.preds);
}

// 3.4 FPU EPCC + Monte Carlo Risk
{
  const p = buildRulebookDemo('rb-fpu-epcc-risk', E);
  const codes = new Set(Object.values(p.ext.F21.codes || {}));
  ok(codes.has('FPU3D') && codes.has('FPU3D.KM') && codes.has('FPU3D.C.HK') && codes.has('FPU3D.OFF.HUC'), 'FPU preserves FPU3D.* WBS codes');
  const kmIds = Array.from({ length: 13 }, (_, i) => `KM-${String((i + 1) * 10).padStart(4, '0')}`);
  const idSet = new Set(p.activities.map((a) => a.id));
  ok(kmIds.every((id) => idSet.has(id)), 'FPU includes all 13 key milestones KM-0010..KM-0130');
  const pl = payloadOf(p);
  ok(pl.ok && Object.keys(pl.cfg.inputs).length >= 50 && pl.cfg.events.length === 4, 'FPU Monte Carlo payload ready immediately (inputs + 4 discrete risk events)', { ok: pl.ok, inputs: Object.keys(pl.cfg?.inputs || {}).length, events: pl.cfg?.events?.length });
  const row = await store.createProject({ from_template: 'rb-fpu-epcc-risk' });
  const register = store.loadRecords(row.cutoffs[0].id, 'risk');
  const accepted = register.filter(r => r.status === 'accepted');
  ok(register.length === 5 && register.every(r => !validateRisk(r, idSet)) &&
    accepted.length === 4 && accepted.every(r => pl.cfg.events.some(e => e.id === r.id)) &&
    register.some(r => r.id === 'FPU-RISK-05' && r.status === 'proposed'),
  'FPU register stores five valid risks with only the four Rule Book events accepted for Monte Carlo');
  const mc = simulate(pl.project, pl.cfg, { iterations: 400, seed: 42 });
  const arr = mc.finish && mc.finish[0] ? [...mc.finish[0]].sort((a, b) => a - b) : null;
  const p50 = arr ? pct(arr, 0.5) : NaN;
  const p80 = arr ? pct(arr, 0.8) : NaN;
  const critCount = Object.values(mc.crit || {}).filter((v) => Number(v) > 0).length;
  ok(mc.ok && Number.isFinite(p50) && Number.isFinite(p80) && p80 > p50 && critCount > 0, `FPU Monte Carlo runs with meaningful P50/P80 (${p50} / ${p80} wd, ${critCount} critical acts)`, { p50, p80, critCount });
}

// 3.5 Separator & Piping Deck Sequence
{
  const p = buildRulebookDemo('rb-separator-piping-deck', E);
  ok(p.activities.length >= 25 && p.activities.length <= 55, `Separator & Piping Deck is crisp & short (${p.activities.length} activities)`);
  const idSet = new Set(p.activities.map((a) => a.id));
  for (const reqId of ['SF-01', 'SF-07', 'SI-01', 'SI-07', 'PT-01', 'PT-07', 'SC-01', 'SC-04']) {
    ok(idSet.has(reqId), `Separator & Piping Deck includes fragnet activity ${reqId}`);
  }
}

section('4. Automated clean-room & banned-word check across Rule-Book demo files');
const BANNED = [
  'Dewi',
  'Murwani',
  '4D Integrators',
  '4di-',
  '4DI-',
  'Kaombo',
  'ubr7s5SP0bc',
  'EU78O36Heek',
  '8M9uDZXVRAk',
  '0opY2qJD-tA',
  '-dY9KSeD7Y8',
  'lnkd.in',
  'handoffs/solvarium-rulebook',
];
const filesToScan = [
  'app/src/demos/rulebookDemos.ts',
  'app/src/demos/rulebookDemoBuilders.ts',
  'app/src/demos/rulebookDemoGeometry.ts',
  'app/src/projects/store.ts',
  'app/src/workspace/windows/F187Window.tsx',
];
for (const rel of filesToScan) {
  const txt = fs.readFileSync(path.join(repoRoot, rel), 'utf8');
  const hits = BANNED.filter((w) => txt.toLowerCase().includes(w.toLowerCase()));
  ok(hits.length === 0, `${rel}: 0 banned words`, hits);
}

console.log('\nMeasured build & open timings:', JSON.stringify(timings, null, 2));
if (fails > 0) {
  console.error(`\nFAIL test-rulebook-demos: ${fails} failure(s)`);
  process.exit(1);
}
console.log('\nPASS test-rulebook-demos: all checks passed');
