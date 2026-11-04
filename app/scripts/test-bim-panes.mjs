// IFC / BIM 3D step 4 (boards BM18, BM25): src/bim/panes.js. Settings are cleaned field by field (stored and imported values are a
// trust boundary); quantities convert from the file units to metric or imperial with the chosen decimals; Project Information counts
// the model. Also the scene helpers the explorer menu and Lock use (zoom to a set of elements, picks that skip locked elements).
// Node only (fast gate).
import * as THREE from 'three';
import { DEFAULT_SETTINGS, cleanSettings, fmtQty, modelStats, unitOf } from '../src/bim/panes.js';
import { buildModel, boundsOf, boundsOfIds, elementAt } from '../src/bim/scene3d.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) fails++; };

console.log('settings');
ok(JSON.stringify(cleanSettings(null)) === JSON.stringify(cleanSettings(DEFAULT_SETTINGS)), 'nothing stored = the defaults');
const bad = cleanSettings({ tooltip: 'yes', background: 'Neon', selection: 'red', system: 'Furlongs', decimals: { Length: 9, Area: 1, Volume: -1, Weight: 1.5 }, zoomOnSelect: true });
ok(bad.tooltip === true && bad.background === 'Gradient' && bad.selection === '#0A7473' && bad.system === 'Metric' && bad.zoomOnSelect === true, 'unknown values fall back, valid ones stay');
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

console.log(fails ? '\n' + fails + ' failed' : '\nall passed');
process.exit(fails ? 1 : 0);
