// IFC / BIM 3D step 4 (boards BM18, BM25): src/bim/panes.js. Settings are cleaned field by field (stored and imported values are a
// trust boundary); quantities convert from the file units to metric or imperial with the chosen decimals; Project Information counts
// the model. Also the scene helpers the explorer menu and Lock use (zoom to a set of elements, picks that skip locked elements).
// Node only (fast gate).
import * as THREE from 'three';
import { DEFAULT_SETTINGS, cleanSettings, fmtQty, modelStats, unitOf } from '../src/bim/panes.js';
import { buildModel, boundsOf, boundsOfIds, elementAt } from '../src/bim/scene3d.js';
import { levelsOf, linksOf, linkTo, unlink, countsOf, previewRule } from '../src/bim/links.js';
import { groupKey, fourD } from '../src/workspace/logic/ifcBind.js';
import { statesAt, overlayAt } from '../src/bim/fourd.js';
import { DEFAULT_SETTINGS as DEFAULT_GANTT, normalizeSettings } from '../src/analysis/gantt/settings.js';
import { catalog } from '../src/workspace/logic/tableEngine.js';
import { evalFilter } from '../src/workspace/logic/filterBuilder.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) fails++; };

console.log('settings');
ok(JSON.stringify(cleanSettings(null)) === JSON.stringify(cleanSettings(DEFAULT_SETTINGS)), 'nothing stored = the defaults');
const bad = cleanSettings({ tooltip: 'yes', background: 'Neon', selection: 'red', system: 'Furlongs', decimals: { Length: 9, Area: 1, Volume: -1, Weight: 1.5 }, zoomOnSelect: true });
ok(bad.tooltip === true && bad.background === 'Gradient' && bad.selection === '#0A7473' && bad.system === 'Metric' && bad.zoomOnSelect === true, 'unknown values fall back, valid ones stay');
const an = cleanSettings({ animProgress: 'orange', animDone: '#16a34a', animFuture: 'Gone', animUnlinked: 'Hidden' });
ok(an.animProgress === '#F59E0B' && an.animDone === '#16a34a' && an.animFuture === 'Transparent' && an.animUnlinked === 'Hidden' && cleanSettings({}).animDone === '', '4D colours: hex or the element colour, show-as from the list');
ok(JSON.stringify(bad.decimals) === JSON.stringify({ Length: 2, Area: 1, Volume: 2, Weight: 0 }), 'decimals: integers 0 to 6 only');

console.log('quantities in the chosen units');
const metric = cleanSettings({}), imp = cleanSettings({ system: 'Imperial', decimals: { Length: 2, Area: 2, Volume: 3, Weight: 0 } });
ok(fmtQty('Length', 4, 1, metric) === '4.00 m' && fmtQty('Volume', 2.4, 1, metric) === '2.40 m³', 'metric from SI');
ok(fmtQty('Length', 4000, 0.001, metric) === '4.00 m', 'millimetre file to metres');
ok(fmtQty('Length', 4, 1, imp) === '13.12 ft' && fmtQty('Volume', 2.4, 1, imp) === '84.755 ft³' && fmtQty('Area', 1, 1, imp) === '10.76 ft²', 'imperial');
ok(fmtQty('Length', 12, null, metric) === '12.00 (file units)', 'a non-SI file unit is shown as stored, and says so');
ok(fmtQty('Count', 3, 1, metric) === '3' && fmtQty('', 'REI60', 1, metric) === 'REI60' && fmtQty('Length', null, 1, metric) === '', 'counts, labels and empty values pass through');
ok(unitOf('Imperial', 'Weight') === 'lb' && unitOf('Metric', 'Area') === 'm²', 'unit labels');

console.log('project statistics');
const spatial = { type: 'IfcProject', children: [{ type: 'IfcSite', children: [{ type: 'IfcBuilding', children: [{ type: 'IfcBuildingStorey', children: [] }, { type: 'IfcBuildingStorey', children: [] }] }] }] };
const index = [{ cls: 'IfcWall', family: 'A', systems: [{ id: 9 }] }, { cls: 'IfcWall', family: 'A', systems: [{ id: 9 }] }, { cls: 'IfcSlab', family: '', systems: [] }];
ok(JSON.stringify(modelStats({ spatial, index })) === JSON.stringify({ elements: 3, buildings: 1, storeys: 2, categories: 2, families: 2, systems: 1 }), 'elements, buildings, storeys, categories, families, systems');

console.log('scene helpers for the explorer menu and Lock');
const cube = () => { const g = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(); const positions = g.attributes.position.array; return { positions, normals: g.attributes.normal.array, indices: Uint32Array.from({ length: positions.length / 3 }, (_, i) => i) }; };
const at = (x) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1];
const m = buildModel([{ id: 1, parts: [{ ...cube(), matrix: at(0), color: { x: 1, y: 1, z: 1, w: 1 } }] }, { id: 2, parts: [{ ...cube(), matrix: at(10), color: { x: 1, y: 1, z: 1, w: 1 } }] }]);
const b = boundsOfIds(m, [2]);
ok(Math.abs(b.min.x - 9.5) < 1e-6 && Math.abs(b.max.x - 10.5) < 1e-6, 'bounds of one element only');
ok(boundsOfIds(m, [99]).isEmpty(), 'no such element: empty bounds');
const ray = () => new THREE.Raycaster(new THREE.Vector3(-20, 0, 0), new THREE.Vector3(1, 0, 0));
ok(elementAt(m, ray()) === 1 && elementAt(m, ray(), new Set([1])) === 2, 'a pick passes through a locked element to the next one');
m.group.children[0].visible = false;
ok(elementAt(m, ray()) === 2, 'a hidden element is not picked');
ok(Math.abs(boundsOf(m).min.x - 9.5) < 1e-6, 'Fit frames the visible elements only');
m.group.children[1].visible = false;
ok(Math.abs(boundsOf(m).min.x + 0.5) < 1e-6, 'all hidden: Fit frames the whole model');

// step 5 (board BM05): links between activities and elements (src/bim/links.js); kept in this suite while package.json is claimed elsewhere
console.log('links: F12 group binds read through, GlobalId links, stale lists');
const tree = { id: 1, type: 'IfcProject', children: [{ id: 2, type: 'IfcBuildingStorey', name: 'Level 1', children: [{ id: 11, type: 'IfcColumn' }, { id: 12, type: 'IfcColumn' }, { id: 13, type: 'IfcWall' }] },
  { id: 3, type: 'IfcBuildingStorey', name: 'Level 2', children: [{ id: 21, type: 'IfcColumn' }, { id: 22, type: 'IfcWallStandardCase' }] }] };
const els = [{ id: 11, guid: 'g11', cls: 'IfcColumn', name: 'Column L1-1', family: 'C 300' }, { id: 12, guid: 'g12', cls: 'IfcColumn', name: 'Column L1-2', family: 'C 300' },
  { id: 13, guid: 'g13', cls: 'IfcWall', name: 'Wall 1', family: 'Basic Wall 200' }, { id: 21, guid: 'g21', cls: 'IfcColumn', name: 'Column L2-1', family: 'C 300' },
  { id: 22, guid: 'g22', cls: 'IfcWallStandardCase', name: 'Wall 2', family: 'Basic Wall 200' }];
const lv = levelsOf(tree);
ok(lv.get(11) === 'Level 1' && lv.get(22) === 'Level 2' && !lv.has(2), 'each element gets its storey');
ok(groupKey('IfcWallStandardCase', 'Wall 2') === 'IfcWall|Wall' && groupKey('IfcColumn', 'Column L1-1') === 'IfcColumn|Column L', 'the F12 group key of an element');
const acts = [{ id: 'A110', name: 'Columns L1', dur: 10 }, { id: 'A120', name: 'Walls Level 1', dur: 10 }, { id: 'A210', name: 'Columns L2', dur: 10 }, { id: 'A400', name: 'Roof finishes', dur: 5 }];
const old = { activities: acts, ext: { F12: { ifc: { groups: [{ key: 'IfcWall|Wall', n: 2 }, { key: 'IfcColumn|Column L', n: 3 }], bind: { 'IfcWall|Wall': 'A120', 'IfcColumn|Column L': 'A110' } } } } };
const r1 = linksOf(old, els);
ok(r1.fromF12 === 5 && r1.byId.get(13) === 'A120' && r1.byId.get(22) === 'A120' && r1.byId.get(11) === 'A110' && r1.byId.get(21) === 'A110', 'F12 group binds count for every element of the group');
ok(JSON.stringify(old.ext.F12.ifc.bind) === JSON.stringify({ 'IfcWall|Wall': 'A120', 'IfcColumn|Column L': 'A110' }), 'the F12 binds are not changed');
ok(countsOf(old).get('A120') === 2 && countsOf(old).get('A110') === 3, 'Gantt counts from the F12 groups without a model');
const e1 = linkTo(r1.store, ['g21', 'g11'], 'A210');
ok(e1.moved === 2 && e1.links.g21 === 'A210' && e1.links.g11 === 'A210' && e1.links.g13 === 'A120' && Object.keys(e1.links).length === 5, 'a link edit keeps the read-through binds and counts the moved element');
const own = { activities: acts, ext: { ...old.ext, F187: { links: e1.links } } };
ok(linksOf(own, els).fromF12 === 0 && linksOf(own, els).byId.get(11) === 'A210', 'once stored, own links win over the F12 binds');
ok(countsOf(own).get('A210') === 2 && countsOf(own).get('A110') === 1, 'Gantt counts from own links');
const u = unlink(e1.links, ['g11', 'nope']);
ok(u.n === 1 && !u.links.g11 && u.links.g21 === 'A210', 'unlink');
const changed = linksOf({ activities: acts.filter(a => a.id !== 'A120'), ext: { F187: { links: { ...e1.links, gX: 'A110' } } } }, els);
ok(JSON.stringify(changed.stale) === '["gX"]' && changed.gone.length === 2 && !changed.byId.has(13), 'a vanished element is stale; a link to a deleted activity is listed, not shown');

console.log('links: by rule with a preview');
const pv = previewRule(acts, els, lv, [{ field: 'Class word', op: 'contains' }, { field: 'Level', op: 'ends with' }]);
const row = (id) => (pv.rows.find(x => x.id === id) || { ids: [] }).ids.join(',');
ok(row('A110') === '11,12' && row('A120') === '13' && row('A210') === '21' && pv.total === 4, 'class word + level (Level 1 or L1), plural activity names; the Level 2 wall has no activity');
ok(pv.unmatched.map(x => x.id).join() === 'A400', 'an activity with no match is listed, not guessed');
ok(previewRule([{ id: 'W2', name: 'Walls L2' }], els, lv, [{ field: 'Class word', op: 'contains' }, { field: 'Level', op: 'ends with' }]).rows[0].ids.join() === '22', 'IfcWallStandardCase reads as wall');
const amb = previewRule([{ id: 'X', name: 'Columns' }, { id: 'Y', name: 'Columns and beams' }], els, lv, [{ field: 'Class word', op: 'contains' }]);
ok(amb.ambiguous === 3 && amb.total === 0, 'an element matching two activities is left unlinked and counted');
ok(previewRule(acts, els, lv, []).total === 0 && previewRule(acts, els, lv, [{ field: 'Bogus', op: 'contains' }]).total === 0, 'no valid condition links nothing');
ok(previewRule([{ id: 'F', name: 'Basic Wall 200 install' }], els, lv, [{ field: 'Family', op: 'starts with' }]).total === 2, 'family, starts with');

console.log('links: Gantt Elements column field and the F24 filter Elements = 0');
const fld = catalog('activities', own, {}).find(f => f.key === 'bimEl');
ok(fld && fld.name === 'Elements' && fld.get(acts[2]) === 2 && fld.get(acts[3]) === 0, 'the table field counts linked elements');
ok(!catalog('activities', { activities: acts, ext: {} }, {}).some(f => f.key === 'bimEl'), 'no field on a project without BIM links');
ok([...evalFilter(own, { conds: [{ join: 'AND', field: 'bimEl', op: '=', value: '0' }] }, {}).ids].join() === 'A400', 'filter: activities that have no elements');
ok(DEFAULT_GANTT.elmCol === false && normalizeSettings({ elmCol: 1 }).elmCol === true, 'Gantt setting elmCol: off by default, kept as a boolean');

console.log('4D (step 6): element states equal the IFC tab fourD on the same day, overlay');
const cpm4 = { S: { A110: 0, A120: 5, A210: 10, A400: 30 }, F: { A110: 10, A120: 15, A210: 20, A400: 35 } };
const L4 = linksOf(own, els), ids4 = els.map(e => e.id);
for (const d of [0, 5, 12, 20, 40]) {
  const r = statesAt(own, cpm4, L4.byId, d, ids4);
  const rows = [...L4.byId].map(([id, a]) => ({ key: String(id), name: '', cls: '', n: 1, activity: a, state: 'bound' }));
  const ref = fourD(rows, acts, cpm4, d).list;
  ok(ref.every(x => r.states.get(Number(x.key)) === x.st) && r.counts.unlinked === ids4.length - L4.byId.size, 'day ' + d + ': same states as fourD');
}
const r12 = statesAt(own, cpm4, L4.byId, 12, ids4);
ok(r12.counts.done === 1 && r12.counts.progress === 4 && r12.counts.notstarted === 0 && r12.counts.unlinked === 0, 'counts for the legend: done, in progress, not started, not linked');
ok(statesAt(own, cpm4, new Map(), 12, ids4).counts.unlinked === 5, 'nothing linked: every element counts as not linked');
const ov = overlayAt(own, cpm4, '2024-07-15', 12);
ok(ov.week === 2 && ov.month === 1 && ov.pct === 54.3, 'overlay: week 2, month 1, planned 54.3 % (duration weighted)');
ok(overlayAt(own, cpm4, '2024-07-15', 20).month === 2 && overlayAt(own, cpm4, '2024-07-15', 40).pct === 100, 'month follows the calendar; all done = 100 %');

console.log(fails ? '\n' + fails + ' failed' : '\nall passed');
process.exit(fails ? 1 : 0);
