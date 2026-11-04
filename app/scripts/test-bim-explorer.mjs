// IFC / BIM 3D step 4 (docs/roadmap/ifc-bim-3d.md, board BM13): the Building Explorer trees of src/bim/explorer.js. Four tabs from the
// engine's spatial tree and element index: Elements (category > family (count) > element), Spatial Structure, Systems, Workset Structure
// (IFC has none: empty with the reason). Three-state dots, filter, expand all, and a 100 000-element model flattens fast (the pane
// renders only the visible slice). Node only (fast gate).
import { TABS, buildTree, rows, dot, groupKeys } from '../src/bim/explorer.js';
import { setHidden } from '../src/bim/scene3d.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) fails++; };

const spatial = { id: 10, type: 'IfcProject', name: 'Synthetic project', children: [{ id: 12, type: 'IfcSite', name: 'Site', children: [{ id: 14, type: 'IfcBuilding', name: 'Building', children: [
  { id: 16, type: 'IfcBuildingStorey', name: 'Level 1', children: [{ id: 40, type: 'IfcWall', name: 'Wall A', children: [] }, { id: 45, type: 'IfcWall', name: 'Wall B', children: [] }] },
  { id: 17, type: 'IfcBuildingStorey', name: 'Level 2', children: [{ id: 70, type: 'IfcSlab', name: null, children: [] }] }] }] }] };
const index = [
  { id: 40, cls: 'IfcWall', name: 'Wall A', family: 'Basic Wall 200', systems: [{ id: 62, name: 'Partition system' }] },
  { id: 45, cls: 'IfcWall', name: 'Wall B', family: 'Basic Wall 200', systems: [] },
  { id: 70, cls: 'IfcSlab', name: null, family: '', systems: [] },
  { id: 80, cls: 'IfcColumn', name: 'Loose column', family: 'C 400', systems: [] }, // has geometry, not in the spatial structure
];
const data = { spatial, index };

console.log('tabs');
ok(TABS.join() === 'Elements,Spatial Structure,Systems,Workset Structure', 'four tabs in the reference order');

console.log('Elements: category > family (count) > element');
const el = buildTree('Elements', data);
ok(el.root.label === 'Structure' && el.root.ids.length === 4, 'root Structure holds every element');
ok(el.root.children.map(c => c.label + ' ' + c.ids.length).join() === 'Column 1,Slab 1,Wall 2', 'categories sorted, with counts');
const wall = el.root.children[2];
ok(wall.children.map(c => c.label + ' ' + c.ids.length).join() === 'Basic Wall 200 2' && wall.children[0].children.map(c => c.label).join() === 'Wall A,Wall B', 'family then elements');
ok(el.root.children[1].children[0].label === '(no family)' && el.root.children[1].children[0].children[0].label === 'Slab #70', 'no family and no name have a readable label');
ok(el.root.children[1].children[0].children[0].kind === 'element' && el.root.children[1].children[0].children[0].id === 70, 'an element row carries its id');

console.log('Spatial Structure');
const sp = buildTree('Spatial Structure', data);
ok(sp.root.label === 'Synthetic project' && sp.root.ids.length === 4, 'root is the project and holds every element');
const bld = sp.root.children[0].children[0];
ok(bld.children.map(c => c.label + ' ' + c.ids.length).join() === 'Level 1 2,Level 2 1', 'storeys with counts');
ok(sp.root.children.some(c => c.label === 'Not in the spatial structure' && c.ids.join() === '80'), 'an element outside the structure is still listed');

console.log('Systems and Workset Structure');
const sy = buildTree('Systems', data);
ok(sy.root.children.map(c => c.label + ' ' + c.ids.length).join() === 'Partition system 1' && sy.root.children[0].children[0].id === 40, 'system > element');
ok(buildTree('Systems', { spatial, index: index.map(x => ({ ...x, systems: [] })) }).empty === 'no_systems', 'no systems: empty with the reason');
ok(buildTree('Workset Structure', data).empty === 'no_worksets', 'IFC carries no worksets: empty with the reason');

console.log('rows, expand, filter');
ok(rows(el.root, new Set()).map(r => r.node.label).join() === 'Structure', 'collapsed: the root only');
ok(rows(el.root, new Set([el.root.key])).length === 4, 'open root: root and three categories');
const all = new Set(groupKeys(el.root));
ok(rows(el.root, all).length === 1 + 3 + 3 + 4 && rows(el.root, all)[3].depth === 3, 'expand all: every row, depth per level');
ok(rows(el.root, new Set(), 'wall b').map(r => r.node.label).join() === 'Structure,Wall,Basic Wall 200,Wall B', 'filter keeps the matches and their parents, opened');

console.log('three-state dot');
ok(dot(wall, new Set()) === 'visible' && dot(wall, new Set([40])) === 'partial' && dot(wall, new Set([40, 45])) === 'hidden', 'visible, partly visible, hidden');

console.log('100 000 elements');
const big = Array.from({ length: 100000 }, (_, i) => ({ id: i + 1, cls: 'IfcWall', name: 'W' + i, family: 'F' + (i % 50), systems: [] }));
let t0 = performance.now();
const bt = buildTree('Elements', { spatial: { id: 0, type: 'IfcProject', name: 'P', children: [] }, index: big });
const r = rows(bt.root, new Set(groupKeys(bt.root)));
const ms = performance.now() - t0;
ok(r.length === 1 + 1 + 50 + 100000 && ms < 1500, 'build and flatten 100 000 rows: ' + Math.round(ms) + ' ms');
t0 = performance.now(); dot(bt.root, new Set(big.slice(0, 50000).map(x => x.id))); ok(performance.now() - t0 < 100, 'dot of the 100 000-element root is fast');

console.log('3D visibility');
const g = { children: [{ userData: { id: 40 }, visible: true }, { userData: { id: 45 }, visible: true }] };
setHidden({ group: g }, new Set([45]));
ok(g.children[0].visible && !g.children[1].visible, 'hidden elements are not drawn');

console.log(fails ? '\n' + fails + ' failed' : '\nall passed');
process.exit(fails ? 1 : 0);
