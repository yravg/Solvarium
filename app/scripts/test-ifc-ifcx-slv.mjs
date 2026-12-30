// Node 24 end-to-end IO proof for IFC STEP, version-pinned IFCX (`ifcx_alpha`),
// and self-contained offline `.slv` (`SLV1`) with Rule Book + 6 controls data.
// Run: node app/scripts/test-ifc-ifcx-slv.mjs

import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { engineApi } from '../src/engine/engineApi.js';
import { encodeSlvDocument, decodeSlvDocument } from '../src/io/slvFormat.js';
import {
  IFCX_PINNED_VERSION,
  detectModelFormat,
  importIfcOrIfcx,
  exportModelToIfcStep,
  exportModelToIfcx,
  validateIfcOrIfcx,
  packProjectToSlv,
  unpackProjectFromSlv,
  recoverModelSource,
  modelSnapshotToWorkerResult,
  modelElementsToFlowInputs,
} from '../src/io/ifcExchange.ts';

const here = dirname(fileURLToPath(import.meta.url));
const pkgDir = join(here, '..', 'src', 'engine', 'wasm', 'pkg');
const wasmMod = await import(join(pkgDir, 'solvarium_wasm.js'));
wasmMod.initSync({ module: readFileSync(join(pkgDir, 'solvarium_wasm_bg.wasm')) });
engineApi.load(wasmMod);

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log(`PASS  ${name}`);
}

const sampleProject = () => ({
  name: 'Synthetic Sphere Tanks EPCC',
  startDate: '2026-06-01',
  defaultCal: 'cal-5d',
  calendars: { 'cal-5d': { name: 'Standard 5d', week: [0, 1, 1, 1, 1, 1, 0], exceptions: [] } },
  resources: [{ id: 'WELD-CRW', name: 'Sphere Welding Crew', cap: 2 }],
  activities: [
    { id: 'SPH-A-FD-01', name: 'Sphere A Pile Group', wbs: '1.1', dur: 10, cal: 'cal-5d', preds: [], req: {} },
    { id: 'SPH-A-SH-01', name: 'Sphere A Equator Shell Welding', wbs: '1.2', dur: 14, cal: 'cal-5d', preds: [{ id: 'SPH-A-FD-01', type: 'FS', lag: 0 }], req: { 'WELD-CRW': 1 } },
  ],
  baselines: {
    list: [{ id: 'BL1', name: 'Contract Baseline', activities: [{ id: 'SPH-A-SH-01', finishDay: 20 }] }],
    slots: { primary: 'BL1' },
    evmSlot: 'project',
  },
  risk: {
    mcSettings: { iterations: 500, seed: 42 },
    events: [{ id: 'RSK-01', title: 'Weather window delay', probability: 0.35, impactDays: 6 }],
  },
  ext: {
    F48: {
      rulebookId: 'SOLV-EPCC-RB',
      norms: [
        { code: 'WELD_CRW', rate: 14, unit: 'm2/day/crew', source: 'Benchmark' },
        { code: 'PILE_SPD', rate: 2, unit: 'piles/day', source: 'Benchmark' },
      ],
      creditRules: [{ code: 'RC-WELD', milestones: ['Fit-up 20%', 'Root 30%', 'NDT 50%'] }],
    },
  },
});

const sampleControls = () => ({
  rulebook: { id: 'SOLV-EPCC-RB', version: '1.0', normsCount: 12 },
  exclusions: [
    { elementId: 'CLR-ZONE-01', category: 'Clearance Envelope', reason: 'Non-installable crane swing volume', count: 1 },
  ],
  reconciliation: { parentCount: 3, countedElements: 2, excludedElements: 1, delta: 0 },
  completeness: {
    scorePct: 100,
    inputs: { contractScope: true, mdrVendor: true, boqMto: true, vendorLeadTimes: true, executionPlan: true, commissioningSystems: true },
  },
  links: {
    byElementId: { 'SP-101A-CIV-PIL-0001': 'SPH-A-FD-01', 'SP-101A-EQUIP-SHELL-0001': 'SPH-A-SH-01' },
    byGuid: { '1000000000000000000101': 'SPH-A-FD-01', '1000000000000000000102': 'SPH-A-SH-01' },
    unmatchedElements: [],
    unmatchedActivities: [],
  },
  baselines: { activeSlot: 'BL1', lateActivityIds: ['SPH-A-SH-01'] },
  criticality: {
    byActivityId: {
      'SPH-A-FD-01': { ci: 0.92, totalFloat: 0, floatNotSafe: false },
      'SPH-A-SH-01': { ci: 0.45, totalFloat: 4, floatNotSafe: true },
    },
  },
  views: {
    groupingMode: 'commissioning_system',
    overlayMode: 'mc_criticality',
    savedCameras: [{ name: 'Isometric Overview', pos: [40, 40, 30] }],
  },
});

const syntheticIfcx = JSON.stringify({
  header: {
    id: 'solvarium:synthetic:sphere-ifcx',
    ifcxVersion: IFCX_PINNED_VERSION,
    dataVersion: '1.0.0',
    author: 'Solvarium Clean-Room Fixture',
    timestamp: '2026-12-30T00:00:00.000Z',
  },
  imports: [{ uri: 'https://ifcx.dev/@standards.buildingsmart.org/ifc/core/ifc@v5a.ifcx' }],
  schemas: { 'vendor::ext': { version: '1' } },
  'x-unknown-top': { preserved: true },
  data: [
    {
      path: 'proj-sphere',
      children: { Site: 'site-1', Remote: 'site-2' },
      attributes: {
        'bsi::ifc::class': { code: 'IfcProject' },
        'bsi::ifc::prop::Name': 'Synthetic Sphere Tanks',
        'bsi::ifc::prop::GlobalId': '1000000000000000000001',
        'solvarium::units': { length: 1.0, area: 1.0, volume: 1.0, weight: 1000.0, lengthName: 'METRE' },
      },
    },
    {
      path: 'site-1',
      children: { Building: 'bldg-1' },
      attributes: { 'bsi::ifc::class': { code: 'IfcSite' }, 'bsi::ifc::prop::Name': 'Tank Farm Site' },
    },
    {
      path: 'bldg-1',
      children: { Foundation: 'st-fd' },
      attributes: { 'bsi::ifc::class': { code: 'IfcBuilding' }, 'bsi::ifc::prop::Name': 'Sphere Area' },
    },
    {
      path: 'site-2',
      children: { Building: 'bldg-2' },
      attributes: {
        'bsi::ifc::class': { code: 'IfcSite' },
        'bsi::ifc::prop::Name': 'Remote Site',
        'usd::xformop': { transform: [[0, 1, 0, 0], [-1, 0, 0, 0], [0, 0, 1, 0], [100, 200, 0, 1]] },
      },
    },
    {
      path: 'bldg-2',
      children: { Foundation: 'st-el' },
      attributes: { 'bsi::ifc::class': { code: 'IfcBuilding' }, 'bsi::ifc::prop::Name': 'Remote Storage' },
    },
    {
      path: 'st-fd',
      children: { Pile: 'el-pile' },
      attributes: { 'bsi::ifc::class': { code: 'IfcBuildingStorey' }, 'bsi::ifc::prop::Name': 'Foundation', 'bsi::ifc::prop::Elevation': -4.0 },
    },
    {
      path: 'st-el',
      children: { Shell: 'el-shell' },
      attributes: { 'bsi::ifc::class': { code: 'IfcBuildingStorey' }, 'bsi::ifc::prop::Name': 'Foundation', 'bsi::ifc::prop::Elevation': 9.5 },
    },
    {
      path: 'el-pile',
      attributes: {
        'bsi::ifc::class': { code: 'IfcFooting' },
        'bsi::ifc::prop::Name': 'SP-101A Pile Group',
        'bsi::ifc::prop::GlobalId': '1000000000000000000101',
        'solvarium::elementId': 'SP-101A-CIV-PIL-0001',
        'solvarium::discipline': 'Civil',
        'solvarium::areaModule': 'Area-100',
        'solvarium::deck': 'Ground',
        'solvarium::commissioningSystem': 'SYS-01-CIVIL',
        'solvarium::activityId': 'SPH-A-FD-01',
        'bsi::ifc::pset::Pset_Foundation': { ConcreteGrade: 'C40', PileCount: 16 },
        'vendor::tag': 'SYN-PILE-A',
        'usd::usdgeom::mesh': {
          points: [[0, 0, -4], [14, 0, -4], [14, 14, -4], [0, 14, -4], [0, 0, 0], [14, 0, 0], [14, 14, 0], [0, 14, 0]],
          faceVertexIndices: [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7],
        },
      },
    },
    {
      path: 'el-shell',
      attributes: {
        'bsi::ifc::class': { code: 'IfcTank' },
        'bsi::ifc::prop::Name': 'SP-101A Equator Shell Course',
        'bsi::ifc::prop::GlobalId': '1000000000000000000102',
        'solvarium::elementId': 'SP-101A-EQUIP-SHELL-0001',
        'solvarium::discipline': 'Equipment',
        'solvarium::areaModule': 'Area-100',
        'solvarium::deck': 'Upper',
        'solvarium::commissioningSystem': 'SYS-02-STORAGE',
        'solvarium::activityId': 'SPH-A-SH-01',
        'bsi::ifc::prop::Description': 'Remote storage shell',
        'bsi::ifc::pset::Pset_Vessel': { ShellThicknessMm: 38, WeldAreaM2: 420, Rated: true, Coatings: ['primer', 'top'], Design: { revision: 2 }, Empty: null },
        'bsi::ifc::qto::Qto_Vessel': { ShellMass: 120, Surface: 420 },
        'usd::xformop': { transform: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [8, 3, 4, 1]] },
        'usd::usdgeom::mesh': {
          points: [[0, 0, 9.5], [13, 0, 9.5], [13, 13, 9.5], [0, 13, 9.5], [0, 0, 15.5], [13, 0, 15.5], [13, 13, 15.5], [0, 13, 15.5]],
          faceVertexIndices: [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7],
        },
      },
    },
  ],
}, null, 2);

await test('IFCX import -> usable 3D handle -> SLV save -> offline reopen -> IFCX & IFC STEP export', async () => {
  assert.equal(detectModelFormat(syntheticIfcx, 'sphere.ifcx'), 'ifcx');
  const parsed = importIfcOrIfcx(syntheticIfcx, 'sphere.ifcx');
  assert.equal(parsed.ok, true, `parse failed: ${parsed.errors.join('; ')}`);
  assert.equal(parsed.ifcxVersion, IFCX_PINNED_VERSION);
  assert.equal(parsed.model.elements.length, 2);

  // Usable 3D worker handle + PR4 flow inputs
  const handle = modelSnapshotToWorkerResult(parsed.model);
  assert.equal(handle.meshes.length, 2);
  assert.equal(handle.index.length, 2);
  assert.equal(handle.units.Length, 1);
  const flowInputs = modelElementsToFlowInputs(parsed.model, sampleControls());
  assert.equal(flowInputs.length, 2);
  assert.equal(flowInputs[0].commissioningSystem, 'SYS-01-CIVIL');

  // Save self-contained .slv with Rule Book + all 6 controls + untouched IFCX source bytes
  const proj = sampleProject();
  const controls = sampleControls();
  const packed = packProjectToSlv(proj, {
    bimModel: parsed.model,
    rulebookControls: controls,
    sourceText: syntheticIfcx,
    sourceBytesBase64: parsed.sourceBytesBase64,
    sourceFormat: 'IFCX',
    sourceFilename: 'sphere.ifcx',
    sourceSha256: parsed.sourceSha256,
  });
  assert.equal(packed.ok, true);
  assert.ok(packed.bytes.length > 100);

  // Offline fresh reopen from .slv bytes ONLY (no original file, no network)
  const reopened = unpackProjectFromSlv(packed.bytes);
  assert.equal(reopened.ok, true);
  assert.ok(reopened.bimModel, 'bimModel restored offline');
  assert.equal(reopened.bimModel.elements.length, 2);
  assert.equal(reopened.bimModel.sourceSha256, parsed.sourceSha256);
  assert.equal(reopened.sourceEnvelope.ifcxText, syntheticIfcx);
  assert.deepEqual(Buffer.from(recoverModelSource(reopened.project).bytes), Buffer.from(syntheticIfcx));
  assert.deepEqual(reopened.bimModel, parsed.model);
  assert.deepEqual(reopened.rulebookControls, controls);
  assert.deepEqual(reopened.project.risk, proj.risk);
  assert.deepEqual(reopened.project.baselines, proj.baselines);
  const flowById = new Map(modelElementsToFlowInputs(reopened.bimModel, reopened.rulebookControls).map(element => [element.id, element]));
  const tankFlow = flowById.get('SP-101A-EQUIP-SHELL-0001');
  assert.equal(tankFlow.bindingKey, '1000000000000000000102');
  assert.equal(tankFlow.areaDeck, 'Area-100 / Upper');
  assert.equal(tankFlow.activityId, 'SPH-A-SH-01');
  assert.equal(tankFlow.commissioningSystem, 'SYS-02-STORAGE');
  assert.equal(reopened.rulebookControls.reconciliation.delta, 0);
  assert.equal(reopened.rulebookControls.exclusions.length, 1);
  assert.equal(reopened.rulebookControls.completeness.scorePct, 100);
  assert.equal(reopened.rulebookControls.criticality.byActivityId['SPH-A-SH-01'].floatNotSafe, true);
  assert.equal(reopened.rulebookControls.views.groupingMode, 'commissioning_system');
  assert.equal(reopened.project.ext.F48.norms[0].rate, 14);

  // Export reopened model back to IFCX and independently validate
  const expIfcx = exportModelToIfcx(reopened.bimModel, reopened.project);
  assert.equal(expIfcx.ok, true);
  const valIfcx = validateIfcOrIfcx(expIfcx.bytes, 'ifcx');
  assert.equal(valIfcx.ok, true, `IFCX validation errors: ${valIfcx.errors.join('; ')}`);
  assert.equal(valIfcx.danglingRefs, 0);
  assert.equal(valIfcx.elementCount, 2);

  // Re-import exported IFCX and verify unknown fields + properties + IDs survived
  const reIfcx = importIfcOrIfcx(expIfcx.bytes, 're-sphere.ifcx');
  assert.equal(reIfcx.ok, true);
  assert.equal(reIfcx.model.unknownFields.ifcxExtraTopLevel['x-unknown-top'].preserved, true);
  const el0 = reIfcx.model.elements.find((e) => e.id === 'SP-101A-CIV-PIL-0001');
  assert.equal(el0.guid, '1000000000000000000101');
  assert.equal(el0.props.Pset_Foundation.ConcreteGrade, 'C40');
  assert.equal(el0.unknownAttrs['vendor::tag'], 'SYN-PILE-A');

  // Export reopened model to IFC STEP (IFC4X3_ADD2) + schedule and independently validate
  const expStep = exportModelToIfcStep(reopened.bimModel, reopened.project);
  assert.equal(expStep.ok, true);
  if (process.env.SOLV_IFC_TEST_EXPORT) writeFileSync(process.env.SOLV_IFC_TEST_EXPORT, expStep.bytes);
  const valStep = validateIfcOrIfcx(expStep.bytes, 'ifc');
  assert.equal(valStep.ok, true, `IFC STEP validation errors: ${valStep.errors.join('; ')}`);
  assert.equal(valStep.elementCount, 2);
  assert.ok(valStep.taskCount >= 2, `expected >= 2 IfcTask entities (activities + WBS), got ${valStep.taskCount}`);

  // Re-import exported IFC STEP -> SLV save -> offline reopen -> verify contents match
  const reStep = importIfcOrIfcx(expStep.bytes, 're-sphere.ifc');
  assert.equal(reStep.ok, true);
  assert.equal(reStep.model.elements.length, 2);
  assert.equal(reStep.schedule.activities.length, 2);
  const stepEl0 = reStep.model.elements.find((e) => e.id === 'SP-101A-CIV-PIL-0001');
  assert.equal(stepEl0.guid, '1000000000000000000101');
  assert.equal(stepEl0.commissioningSystem, 'SYS-01-CIVIL');
  assert.equal(stepEl0.unknownAttrs['vendor::tag'], 'SYN-PILE-A');
  assert.ok(stepEl0.box && stepEl0.mesh);
  assert.deepEqual(stepEl0.mesh.positions, el0.mesh.positions);
  assert.deepEqual(stepEl0.mesh.indices, el0.mesh.indices);
  const originalShell = reopened.bimModel.elements.find(element => element.cls === 'IfcTank');
  const rebuiltShell = reStep.model.elements.find(element => element.cls === 'IfcTank');
  assert.deepEqual(rebuiltShell.worldPlacement, originalShell.worldPlacement);
  assert.deepEqual(rebuiltShell.mesh.positions, originalShell.mesh.positions);
  assert.deepEqual(rebuiltShell.mesh.indices, originalShell.mesh.indices);
  assert.deepEqual(rebuiltShell.props, originalShell.props);
  assert.deepEqual(rebuiltShell.qsets, originalShell.qsets);
  assert.equal(rebuiltShell.unknownAttrs['bsi::ifc::prop::Description'], 'Remote storage shell');
  const structure = node => ({ cls: node.cls, name: node.name, elevation: node.elevation, elements: node.elementIds, children: node.children.map(structure) });
  assert.deepEqual(structure(reStep.model.spatial), structure(reopened.bimModel.spatial));
  const unsupportedUnits = exportModelToIfcStep({ ...reopened.bimModel, units: { ...reopened.bimModel.units, length: 0.3048 } });
  assert.equal(unsupportedUnits.ok, false);
  assert.match(unsupportedUnits.error, /non-SI/);
  const stepArchive = packProjectToSlv(reopened.project, {
    bimModel: reStep.model,
    rulebookControls: controls,
    sourceBytesBase64: reStep.sourceBytesBase64,
    sourceFormat: 'IFC',
    sourceFilename: 're-sphere.ifc',
    sourceSha256: reStep.sourceSha256,
  });
  const stepReopened = unpackProjectFromSlv(stepArchive.bytes);
  assert.deepEqual(stepReopened.bimModel, reStep.model);
  assert.deepEqual(stepReopened.rulebookControls, controls);
  assert.deepEqual(recoverModelSource(stepReopened.project).bytes, expStep.bytes);
});

if (process.env.SOLV_IFCX_REFERENCE) {
  await test('buildingSMART Hello Wall composes layered paths and child geometry', () => {
    const bytes = readFileSync(process.env.SOLV_IFCX_REFERENCE);
    const imported = importIfcOrIfcx(bytes, 'hello-wall.ifcx');
    assert.equal(imported.ok, true, imported.errors.join('; '));
    assert.equal(imported.model.spatial.cls, 'IfcProject');
    const wall = imported.model.elements.find(el => el.cls === 'IfcWall');
    assert.ok(wall?.mesh?.indices.length > 100);
    assert.ok(imported.model.elements.filter(el => el.cls === 'IfcWindow' && el.mesh?.indices.length).length >= 2);
    assert.equal(validateIfcOrIfcx(bytes, 'ifcx').ok, true);
    const exported = JSON.parse(exportModelToIfcx(imported.model).text);
    assert.deepEqual(exported.data, JSON.parse(bytes).data);
  });
}

await test('Repacking an archive does not turn hydration defaults into Rule Book controls', () => {
  const source = importIfcOrIfcx(syntheticIfcx, 'sphere.ifcx');
  assert.equal(source.ok, true);
  const original = {
    name: 'Schedule with model and no authored controls',
    activities: [],
    ext: { F187: { camera: 'north' } },
  };
  const archived = unpackProjectFromSlv(packProjectToSlv(original, {
    bimModel: source.model,
    sourceBytesBase64: source.sourceBytesBase64,
  }).bytes);
  const rearchived = unpackProjectFromSlv(packProjectToSlv(archived.project).bytes);
  assert.deepEqual(rearchived.rulebookControls, archived.rulebookControls);
  assert.deepEqual(rearchived.rulebookControls.views, { camera: 'north' });
  assert.deepEqual(rearchived.bimModel, archived.bimModel);
  assert.deepEqual(rearchived.sourceEnvelope, archived.sourceEnvelope);
});

await test('Backward compatibility: legacy SLV1 without bimModel or rulebookControls still decodes', async () => {
  const legacyProj = { name: 'Legacy Schedule', activities: [{ id: 'A1', name: 'Start', dur: 5, preds: [] }], resources: [], calendars: {} };
  const enc = encodeSlvDocument(legacyProj);
  assert.equal(enc.ok, true);
  const dec = decodeSlvDocument(enc.bytes);
  assert.equal(dec.ok, true);
  assert.equal(dec.project.activities.length, 1);
  assert.equal(dec.project.bimModel, undefined);
});

await test('Malformed, unsupported, and oversize inputs are rejected with structured errors', async () => {
  const badStep = importIfcOrIfcx('NOT-A-STEP-FILE', 'broken.ifc');
  assert.equal(badStep.ok, false);
  assert.equal(badStep.errorCode, 'malformed');

  const badSchema = importIfcOrIfcx("ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('IFC2X_PLATFORM'));\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n", 'old.ifc');
  assert.equal(badSchema.ok, false);
  assert.equal(badSchema.errorCode, 'schema');

  const badIfcxVer = importIfcOrIfcx(JSON.stringify({ header: { ifcxVersion: 'ifcx_v99' }, data: [] }), 'future.ifcx');
  assert.equal(badIfcxVer.ok, false);
  assert.equal(badIfcxVer.errorCode, 'unsupported');

  const badIfcxJson = importIfcOrIfcx('{invalid', 'corrupt.ifcx');
  assert.equal(badIfcxJson.ok, false);
  assert.equal(badIfcxJson.errorCode, 'malformed');

  const badVal = validateIfcOrIfcx('ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\n#1=IFCWALL();\nENDSEC;\n', 'ifc');
  assert.equal(badVal.ok, false);
  assert.ok(badVal.errors.length >= 2);
});

console.log(`\nALL PASS (${passed}/${passed})`);
