import assert from 'node:assert/strict';
import {
  SHARED_DICTS_SCHEMA,
  createEmptySharedDicts,
  upsertSharedItem,
  computeWhereUsed,
  withFreshUsage,
  canDeleteSharedItem,
  deleteSharedItem,
  previewProjectMigration,
  migrateProjectToShared,
  restoreSharedBackup,
  listAllSharedRows,
} from '../src/projects/sharedDicts.js';
import {
  createDefaultEpsState,
  upsertEpsNode,
  moveEpsNode,
  assignProjectToEps,
  deleteEpsNode,
  buildEpsTreeRows,
  computeEpsRollups,
  addExternalLink,
  deleteExternalLink,
  runMultiProjectSchedule,
} from '../src/projects/eps.js';
import { createStore } from '../src/projects/store.js';
import actionsEnterprise from '../src/workspace/p6mode/actionsEnterprise.js';

let passed = 0;
const check = (cond, msg) => {
  assert.ok(cond, msg);
  passed++;
  console.log(`  ok  ${msg}`);
};

const sampleProjA = {
  id: 'P-A',
  code: 'OFF-A',
  name: 'Offshore Topsides',
  calendars: [{ id: 'CAL-7D', name: '7-Day Offshore', hoursPerDay: 12 }],
  resources: [{ id: 'R-CRANE', name: 'Heavy Lift Crane', cap: 1, rate: 450 }],
  roles: [{ id: 'ROLE-1', name: 'Marine Lead', defaultRate: 150 }],
  costAccounts: [{ id: 'CA-100', code: 'CA.100', name: 'Marine Spread', budget: 50000 }],
  stepTemplates: [{ id: 'ST-01', name: 'Loadout QA', steps: [{ id: 'S1', name: 'Inspect', weight: 1 }] }],
  activities: [
    { id: 'A1', name: 'Fabricate', d: 10, preds: [], calendarId: 'CAL-7D', req: { 'R-CRANE': 1 }, cost: 120000, steps: [{ templateId: 'ST-01', name: 'Inspect', weight: 1 }], expenses: [{ costAccountId: 'CA-100', budgetedCost: 15000 }] },
    { id: 'A2', name: 'Loadout', d: 5, preds: ['A1'], calendarId: 'CAL-7D', req: { 'R-CRANE': 1 }, cost: 80000 },
  ],
};

const sampleProjB = {
  id: 'P-B',
  code: 'SUB-B',
  name: 'Subsea Tie-In',
  activities: [
    { id: 'B1', name: 'Spool Metrology', d: 4, preds: [], calendarId: 'CAL-7D', req: { 'R-CRANE': 1 }, cost: 40000 },
    { id: 'B2', name: 'Spool Install', d: 6, preds: ['B1'], calendarId: 'CAL-7D', cost: 90000 },
  ],
};

console.log('--- Wave C: Shared Workspace Dictionaries (SLV-20, SLV-21) ---');
let shared = createEmptySharedDicts();
check(shared.schema_version === SHARED_DICTS_SCHEMA && SHARED_DICTS_SCHEMA === 3, 'Shared dictionaries default to schema version 3');

const preview = previewProjectMigration(shared, sampleProjA);
check(preview.totalNew >= 5, `Migration preview detects local dictionaries (${preview.totalNew} new)`);

const mig = migrateProjectToShared(shared, sampleProjA, { id: 'P-A', name: sampleProjA.name }, [
  { id: 'P-A', name: sampleProjA.name, project: sampleProjA },
  { id: 'P-B', name: sampleProjB.name, project: sampleProjB },
]);
shared = mig.shared;
check(mig.totalMigrated >= 5 && shared.backupSnapshot != null, 'Migration promotes local dictionaries and captures pre-migration backup');

const usages = computeWhereUsed(shared, [
  { id: 'P-A', name: sampleProjA.name, project: sampleProjA },
  { id: 'P-B', name: sampleProjB.name, project: sampleProjB },
]);
check((usages['calendar:CAL-7D'] || []).length === 2, 'Where Used tracks calendar CAL-7D across both P-A and P-B');
check((usages['resource:R-CRANE'] || []).length === 2, 'Where Used tracks resource R-CRANE across both P-A and P-B');

const guardBlocked = canDeleteSharedItem(shared, 'calendar', 'CAL-7D');
check(!guardBlocked.ok && guardBlocked.usages.length === 2, 'Safe-delete guard blocks deleting in-use calendar CAL-7D');

const delFail = deleteSharedItem(shared, 'calendar', 'CAL-7D');
check(!delFail.ok && delFail.usages.length === 2, 'deleteSharedItem refuses in-use item without replacement');

shared = upsertSharedItem(shared, 'calendar', { id: 'CAL-STD', name: 'Standard 5d' }).shared;
const delReassign = deleteSharedItem(shared, 'calendar', 'CAL-7D', { replacementId: 'CAL-STD' });
check(delReassign.ok && delReassign.deleted && delReassign.reassignedTo === 'CAL-STD', 'deleteSharedItem allows delete with replacement reassignment');
shared = delReassign.shared;
check((shared.usageIndex['calendar:CAL-STD'] || []).length === 2, 'Reassignment transfers cross-project usage references to replacement');

const restored = restoreSharedBackup(shared);
check(restored.ok && restored.shared.calendars.length === 0, 'Restore backup snapshot reverts pre-migration state cleanly');

const rowsAfter = listAllSharedRows(withFreshUsage(mig.shared, [{ id: 'P-A', name: sampleProjA.name, project: sampleProjA }]));
check(rowsAfter.some((r) => r.kind === 'step_template' && r.refCount === 1), 'listAllSharedRows exposes step_template usage counts');

console.log('--- Wave C: EPS Hierarchy, Rollups, Multi-Project & External Links (SLV-22..25, SLV-29) ---');
let eps = createDefaultEpsState([{ id: 'P-A' }, { id: 'P-B' }]);
check(eps.nodes.length === 1 && eps.nodes[0].projectIds.length === 2, 'Default EPS puts projects under EPS-ROOT with 0 orphans');

const addNodeRes = upsertEpsNode(eps, { id: 'EPS-OFF', code: 'OFF', name: 'Offshore Division', manager: 'Marine Director', parentId: 'EPS-ROOT' });
check(addNodeRes.ok, 'Creates child EPS node with OBS responsible manager');
eps = addNodeRes.state;

const addNode2 = upsertEpsNode(eps, { id: 'EPS-SUB', code: 'SUB', name: 'Subsea Division', manager: 'Subsea Lead', parentId: 'EPS-ROOT' });
eps = addNode2.state;

const fileRes = assignProjectToEps(eps, 'P-A', 'EPS-OFF');
check(fileRes.ok, 'Files project P-A into EPS-OFF');
eps = fileRes.state;

const delNonEmpty = deleteEpsNode(eps, 'EPS-OFF');
check(!delNonEmpty.ok && delNonEmpty.projectIds.includes('P-A'), 'Safe-delete EPS guard blocks deleting node containing P-A');

const delEmpty = deleteEpsNode(eps, 'EPS-SUB');
check(delEmpty.ok && eps.nodes.length === 3 && delEmpty.state.nodes.length === 2, 'Allows deleting empty EPS node EPS-SUB');
eps = delEmpty.state;

const moved = moveEpsNode(eps, 'EPS-OFF', 'outdent');
check(moved.ok && moved.state.nodes.find((n) => n.id === 'EPS-OFF').parentId === null, 'Outdenting EPS node updates parent cleanly');
const treeRows = buildEpsTreeRows(eps);
check(treeRows.length === 2 && treeRows[1].depth === 1, 'buildEpsTreeRows computes hierarchical tree depth');

const rollups = computeEpsRollups(eps, { 'P-A': { project: sampleProjA }, 'P-B': { project: sampleProjB } });
check(rollups['EPS-ROOT'].projectCount === 2 && rollups['EPS-ROOT'].activityCount === 4, 'EPS root rolls up child node projects and activities');
check(rollups['EPS-OFF'].totalCost === 215000, `EPS-OFF cost rollup equals $215,000 (got ${rollups['EPS-OFF'].totalCost})`);

const linkAdd = addExternalLink(eps, {
  id: 'EXT-1',
  predProjectId: 'P-A',
  predActivityId: 'A2',
  succProjectId: 'P-B',
  succActivityId: 'B1',
  linkType: 'FS',
  lagDays: 2,
});
check(linkAdd.ok, 'Adds cross-project FS+2d external link P-A:A2 -> P-B:B1');
eps = linkAdd.state;

const sched = runMultiProjectSchedule(
  { 'P-A': { project: sampleProjA }, 'P-B': { project: sampleProjB } },
  eps.externalLinks
);
const b1 = sched.projects['P-B'].project.activities.find((a) => a.id === 'B1');
const b2 = sched.projects['P-B'].project.activities.find((a) => a.id === 'B2');
check(b1.es === 17 && b1.ef === 21 && b2.ef === 27, `Multi-project F9 propagates external link FS+2d (B1 ES=${b1.es}, B2 EF=${b2.ef})`);
check(sched.linkImpacts.length === 1 && sched.linkImpacts[0].driving === true && sched.linkImpacts[0].externalDateDay === 17, 'External link impact marks driving=true and externalDateDay=17');
check(sched.projects['P-A'].project.externalLinks.length === 1 && sched.projects['P-B'].project.externalLinks.length === 1, 'External links embed on both projects for .slv round-trip');

const delLink = deleteExternalLink(eps, 'EXT-1');
check(delLink.ok && delLink.state.externalLinks.length === 0, 'deleteExternalLink removes external link cleanly');

console.log('--- Wave C: Store Persistence & P6 Menu Wiring ---');
const mem = new Map();
const fakeStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const store = createStore({ E: { datasets: {}, buildFromSMText: () => ({ activities: [] }) }, storage: fakeStorage });
await store.saveSharedDicts(mig.shared);
const loadedDicts = await store.sharedDicts();
check(loadedDicts.schema_version === 3 && loadedDicts.calendars.length === 1, 'store.saveSharedDicts / sharedDicts persists schema 3');
await store.saveEpsState(eps);
const loadedEps = await store.epsState([{ id: 'P-A' }, { id: 'P-B' }]);
check(loadedEps.nodes.length === 2 && loadedEps.externalLinks.length === 1, 'store.saveEpsState / epsState persists EPS nodes and external links');

let openedId = null;
actionsEnterprise.mnuEPSDictionary({ wsOpen: (id) => { openedId = id; } });
check(openedId === 'F214', 'P6 Enterprise > Enterprise Project Structure opens F214');

console.log(`\nPASS: Wave C unit suite (${passed} checks)`);
