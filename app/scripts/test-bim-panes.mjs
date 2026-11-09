// IFC / BIM 3D step 4 (boards BM18, BM25): src/bim/panes.js. Settings are cleaned field by field (stored and imported values are a
// trust boundary); quantities convert from the file units to metric or imperial with the chosen decimals; Project Information counts
// the model. Also the scene helpers the explorer menu and Lock use (zoom to a set of elements, picks that skip locked elements).
// Node only (fast gate).
import * as THREE from 'three';
import { DEFAULT_SETTINGS, cleanSettings, fmtQty, modelStats, unitOf, storeysOf } from '../src/bim/panes.js';
import { buildModel, boundsOf, boundsOfIds, elementAt } from '../src/bim/scene3d.js';
import { levelsOf, linksOf, linkTo, unlink, countsOf, previewRule } from '../src/bim/links.js';
import { groupKey, fourD } from '../src/workspace/logic/ifcBind.js';
import { statesAt, overlayAt } from '../src/bim/fourd.js';
import { parseAsk, runAsk, askUnderstood } from '../src/bim/assist.js';
import { TEXTURES, TEX_SIZES, TEX_PX, texturePixels, cleanTextures, boxUVs } from '../src/bim/textures.js';
import { cleanBreakdowns, groupTree, colourMap, propsOf, nextBreakdownId, PALETTE, FLOAT } from '../src/bim/breakdowns.js';
import { cleanViews, viewsOf, addView, removeView, renameView, moveView, nextViewName, camAt, LEG_MS } from '../src/bim/views.js';
import { assignmentOf, baselineOf } from '../src/bim/schemes.js';
import { cleanSpatial, spatialOf, applySpatial, nextStoreyGuid, setLayout, moveTo, stepStorey } from '../src/bim/spatial.js';
import { cleanSets, setsOf, addSet, editSet, removeSet, moveSet, copySets, pasteSets, ruleIds, modelSig, setTree } from '../src/bim/sets.js';
import { DEFAULT_SETTINGS as DEFAULT_GANTT, normalizeSettings } from '../src/analysis/gantt/settings.js';
import { catalog } from '../src/workspace/logic/tableEngine.js';
import { evalFilter } from '../src/workspace/logic/filterBuilder.js';
import * as E from '../src/engine/engine.js';
import { elementMilestones, addMilestone, lockMilestone, unlockMilestone } from '../src/bim/milestones.js';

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

// B2 Selection Sets (BM14, BIM-020, 021, 130 to 132, 134): src/bim/sets.js
{
  const ix = [{ id: 1, guid: 'g1', cls: 'IfcColumn' }, { id: 2, guid: 'g2', cls: 'IfcColumn' }, { id: 3, guid: 'g3', cls: 'IfcSlab' }, { id: 4, guid: 'g4', cls: 'IfcWall' }];
  const lv = new Map([[1, 'Level 1'], [2, 'Level 2'], [3, 'Level 2'], [4, 'Level 1']]);
  const find = async (ids, q) => (q.prop === 'LoadBearing' && q.value === 'True' ? [1, 3] : []);
  const ctx = { index: ix, levels: lv, find };
  ok((await ruleIds([{ mode: 'Inclusive', field: 'Category', value: 'IfcColumn' }], ctx)).join() === '1,2', 'smart set: Inclusive Category');
  ok((await ruleIds([{ mode: 'Inclusive', field: 'Category', value: 'IfcColumn' }, { mode: 'Intersect', field: 'Buildings', value: 'Level 2' }], ctx)).join() === '2', 'Intersect keeps the elements both rules match');
  ok((await ruleIds([{ mode: 'Inclusive', field: 'Buildings', value: 'Level 2' }, { mode: 'Exclude', field: 'Property', prop: 'LoadBearing', op: 'equals', value: 'True' }], ctx)).join() === '2', 'Exclude removes a property match (worker find)');
  ok((await ruleIds([{ mode: 'Inclusive', field: 'Property', prop: '', op: 'equals', value: 'x' }], ctx)).length === 0, 'a property rule without a name matches nothing');
  let s = []; let r = addSet(s, { kind: 'folder', name: 'Construction Sequence' }); s = r.sets; const f = r.id;
  r = addSet(s, { kind: 'set', name: 'Walls L1', parent: f, guids: ['g4', 'gone'] }); s = r.sets; const w = r.id;
  r = addSet(s, { kind: 'smart', name: 'Slab L2', parent: f, rules: [{ mode: 'Inclusive', field: 'Category', value: 'IfcSlab' }], guids: ['g3'], sig: modelSig(ix) }); s = r.sets; const sm = r.id;
  ok(s.map(x => x.id).join() === 's1,s2,s3' && s[1].parent === f, 'add: ids s1.., sets go under their folder');
  const t = setTree(s, ix, modelSig(ix));
  ok(t.children.length === 1 && t.children[0].ids.join() === '4,3' && t.children[0].children[0].missing === 1, 'tree: folder holds both sets; a vanished GlobalId counts as missing');
  ok(!t.children[0].children[1].stale && setTree(s, ix.slice(0, 3), modelSig(ix.slice(0, 3))).children[0].children[1].stale, 'a smart set needs Update after the model changes');
  ok(moveSet(s, f, w) === null && moveSet(s, w, '') [1].parent === '', 'move: a folder never goes into a set or itself; a set moves to the top');
  const clip = copySets(s, f), p = pasteSets(s, clip, '');
  ok(p.sets.length === 6 && p.sets[3].name === 'Construction Sequence - Copy' && p.sets[4].parent === p.id && p.sets[4].guids.join() === 'g4,gone', 'copy / paste a folder with its sets, fresh ids');
  ok(removeSet(p.sets, f).map(x => x.id).join() === 's4,s5,s6', 'delete a folder deletes what is in it');
  ok(editSet(s, w, { name: 'Walls level 1', locked: true }).find(x => x.id === w).locked && editSet(s, w, { kind: 'folder' })[1].kind === 'set', 'edit keeps id and kind');
  const dirty = cleanSets([{ id: 'a', kind: 'set', parent: 'b', guids: ['x', 3] }, { id: 'b', kind: 'set' }, { id: 'c', kind: 'nope' }, { id: 'd', kind: 'smart', rules: [{ field: 'Bad' }, { field: 'Category', value: 'IfcWall', mode: 'X' }] }, { id: 'e', kind: 'folder', parent: 'f' }, { id: 'f', kind: 'folder', parent: 'e' }]);
  ok(dirty.length === 5 && dirty[0].parent === '' && dirty[0].guids.join() === 'x' && dirty[2].rules.length === 1 && dirty[2].rules[0].mode === 'Inclusive' && dirty[3].parent === '' , 'clean: unknown kind and rule dropped, parent must be a folder, loops broken');
  ok(setsOf({ ext: { F187: { sets: s } } }).length === 3 && setsOf(null).length === 0, 'setsOf reads ext.F187.sets');
}

// B2 Custom Breakdowns (BM15, BIM-140, 141): src/bim/breakdowns.js
{
  const ix = [{ id: 1, cls: 'IfcColumn', family: 'Concrete:300' }, { id: 2, cls: 'IfcColumn', family: 'Concrete:300' }, { id: 3, cls: 'IfcSlab', family: 'Floor:200' }, { id: 4, cls: 'IfcWall', family: '' }];
  const lv = new Map([[1, 'Level 1'], [2, 'Level 2'], [3, 'Level 2'], [4, 'Level 1']]);
  const vals = { NetVolume: { 1: 2.5, 2: 7, 3: '12.0', 4: 'n/a' }, Mark: { 1: 'C-01', 2: 'C-02', 3: 'S-01' } };
  const [bd] = cleanBreakdowns([{ id: 'b1', name: 'Works by level', rules: [{ by: 'Building Level' }, { by: 'Category' }] }]);
  const t = groupTree(bd, ix, lv, vals);
  ok(t.root.label === 'Breakdown: Works by level' && t.root.children.map(c => c.label + ' (' + c.ids.length + ')').join() === 'Level 1 (2),Level 2 (2)', 'groups by Building Level with counts');
  ok(t.leaves.map(l => l.key).join() === 'Level 1 / Column,Level 1 / Wall,Level 2 / Column,Level 2 / Slab' && t.leaves[0].colour === PALETTE[0] && t.leaves[1].colour === PALETTE[1], 'nested Category leaves, palette colours in tree order');
  const rg = groupTree(cleanBreakdowns([{ id: 'b2', name: 'Volume', colour: 'Gradient', rules: [{ by: 'Property Range', prop: 'NetVolume', step: 5 }] }])[0], ix, lv, vals);
  ok(rg.leaves.map(l => l.label + ':' + l.ids.join('')).join() === '0 – 5:1,5 – 10:2,10 – 15:3,(no value):4', 'Property Range buckets numbers; text and missing values go to (no value), last');
  ok(rg.leaves[0].colour === '#2563eb' && rg.leaves[3].colour === '#9CA3AF', 'Gradient runs blue to red; no value is grey');
  const sub = groupTree(cleanBreakdowns([{ id: 'b3', name: 'Mark', rules: [{ by: 'Property', prop: 'Mark', start: 1, len: 1 }], legend: { C: '#000000', bad: 'red' } }])[0], ix, lv, vals);
  ok(sub.leaves.map(l => l.label + l.ids.length).join() === 'C2,S1,(no value)1' && sub.leaves[0].colour === '#000000', 'Property substring (start 1, length 1); a legend colour wins');
  ok(colourMap(sub.leaves).get(2) === '#000000' && colourMap(sub.leaves).size === 4, 'colourMap: every element of a leaf gets its colour');
  ok(cleanBreakdowns([{ id: 'x', rules: [{ by: 'Property' }] }, { id: 'y', rules: [{ by: 'Family' }], legend: { a: 'nope' } }]).map(b => b.id + Object.keys(b.legend).length).join() === 'y0', 'clean: a property rule needs a name, a breakdown needs a rule, bad colours dropped');
  ok(propsOf(cleanBreakdowns([{ id: 'z', rules: [{ by: 'Property', prop: 'Mark' }, { by: 'Property Range', prop: 'NetVolume' }, { by: 'Category' }] }])[0]).join() === 'Mark,NetVolume' && nextBreakdownId([{ id: 'b4' }]) === 'b5', 'propsOf lists the properties to load; ids b1..');
}

// Level Map (BIM-166): buildings and storeys from the spatial tree, elements under each storey that have geometry
{
  const spatial = { id: 1, type: 'IfcProject', children: [{ id: 2, type: 'IfcSite', children: [{ id: 3, type: 'IfcBuilding', name: 'Block A', children: [
    { id: 4, type: 'IfcBuildingStorey', name: 'Ground', children: [{ id: 10, type: 'IfcWall' }, { id: 11, type: 'IfcSpace', children: [{ id: 12, type: 'IfcSlab' }] }] },
    { id: 5, type: 'IfcBuildingStorey', name: 'Roof', children: [] }] }, { id: 6, type: 'IfcBuilding', children: [] }] }] };
  const b = storeysOf(spatial, [{ id: 10 }, { id: 12 }]);
  ok(b.length === 2 && b[0].name === 'Block A' && b[1].name === 'Building', 'storeysOf finds every building (unnamed gets a default name)');
  ok(b[0].storeys.map(s => s.name + ':' + s.ids.join('/')).join() === 'Ground:10/12,Roof:', 'storeysOf lists each storey with the elements under it, also nested ones');
  ok(storeysOf(null, []).length === 0, 'storeysOf on a model without a spatial tree is empty');
}

// Saved viewpoints and scenes (BIM-062)
{
  const cam = (x) => ({ pos: [x, 2, 10], target: [x, 0, 0] });
  ok(cleanViews(null).length === 0 && cleanViews([{ id: 'v1', cam: { pos: [0, 0], target: [0, 0, 0] } }, { id: 'x', cam: cam(0) }, { id: 'v2', cam: { pos: [NaN, 0, 0], target: [0, 0, 0] } }]).length === 0, 'cleanViews drops a bad id or camera');
  const c = cleanViews([{ id: 'v1', cam: cam(0), fov: 200, name: '  ' }, { id: 'v1', cam: cam(1) }, { id: 'v3', kind: 'scene', cam: cam(2), hidden: [1, 1, 'a', 2.5, 3], dim: null, section: { box: { min: [0, 0, 0], max: [1, 1, 1] }, planes: [{ n: [0, 1, 0], c: 2 }, { n: [1] }] }, bd: 'b1', view: '3D View' }]);
  ok(c.length === 2 && c[0].name === 'v1' && c[0].fov === 90 && c[0].kind === 'viewpoint' && !('hidden' in c[0]), 'cleanViews keeps one per id, clamps the field of view, names an unnamed one, a viewpoint has no scene fields');
  ok(c[1].hidden.join() === '1,3' && c[1].dim === null && c[1].section.planes.length === 1 && c[1].section.planes[0].off === 0 && c[1].bd === 'b1', 'a scene keeps whole-number ids once, valid planes and the breakdown');
  let l = addView([], { kind: 'viewpoint', name: 'Entry', cam: cam(0) });
  l = addView(l, { kind: 'scene', name: 'S', cam: cam(5), hidden: [] });
  l = addView(l, { kind: 'viewpoint', name: nextViewName(l, 'viewpoint'), cam: cam(10) });
  ok(l.map(v => v.id + ':' + v.name).join() === 'v1:Entry,v2:S,v3:Viewpoint 2', 'addView gives the next id; default names count per kind');
  ok(moveView(l, 'v3', -1).map(v => v.id).join() === 'v3,v2,v1' && moveView(l, 'v1', -1) === l, 'moveView swaps within its kind and stops at the end');
  ok(viewsOf({ ext: { F187: { views: l } } }).length === 3 && viewsOf(null).length === 0, 'viewsOf reads ext.F187.views from the project');
  ok(renameView(l, 'v1', 'Lobby')[0].name === 'Lobby' && removeView(l, 'v2').length === 2, 'rename and remove');
  const path = l.filter(v => v.kind === 'viewpoint');
  ok(camAt(path, 0).pos[0] === 0 && Math.abs(camAt(path, LEG_MS / 2).pos[0] - 5) < 1e-9 && camAt(path, LEG_MS).pos[0] === 10 && camAt(path, LEG_MS + 1) === null && camAt([], 0) === null, 'camAt eases from one viewpoint to the next, then ends');
}

// Assignment and Baseline Schedule views (BIM-186, BIM-051)
{
  const byId = new Map([[1, 'A'], [2, 'B'], [3, 'C'], [4, 'M'], [5, 'N']]);
  const a = assignmentOf(byId, [1, 2, 6]);
  ok(a.map(g => g.key + ':' + g.ids.join('/')).join() === 'assigned:1/2,unassigned:6' && a[0].colour !== a[1].colour, 'assignmentOf splits linked and not linked elements');
  // current dates: A 0..10, B 5..15, C 20..30, M milestone 8; baselines: A 0..10 (on time), B 0..10 (late now), C 10..20 (late), M 12 (early now)
  const project = { activities: [{ id: 'A', dur: 10, blStart: 0, blFinish: 10 }, { id: 'B', dur: 10, blStart: 0, blFinish: 10 }, { id: 'C', dur: 10, blStart: 10, blFinish: 20 }, { id: 'M', dur: 0, blFinish: 12 }, { id: 'N', dur: 5 }] };
  const cpm = { S: { A: 0, B: 5, C: 20, M: 8, N: 0 }, F: { A: 10, B: 15, C: 30, M: 8, N: 5 } };
  const at = (d) => baselineOf(project, cpm, byId, d, [1, 2, 3, 4, 5, 9]).map(g => g.key + ':' + g.ids.join('/')).join();
  ok(at(9) === 'ahead:4,ontime:1/2/3,behind:,nobaseline:5,unlinked:9', 'day 9: the milestone is done before its baseline day, the rest on time');
  ok(at(10) === 'ahead:4,ontime:1,behind:2/3,nobaseline:5,unlinked:9', 'day 10: B runs past its baseline finish, C has not started on its baseline start');
  ok(at(12) === 'ahead:,ontime:1/4,behind:2/3,nobaseline:5,unlinked:9', 'day 12: the milestone is on time again (both done)');
  ok(baselineOf(project, cpm, byId, 0, [1]).map(g => g.key).join() === 'ahead,ontime,behind', 'empty "no baseline" and "not linked" groups are left out');
}

// Spatial edits (BIM-173): storey layout per building and element moves, applied over the IFC tree; nothing is ever dropped
{
  const tree = { id: 1, type: 'IfcProject', children: [{ id: 2, type: 'IfcSite', children: [{ id: 3, type: 'IfcBuilding', guid: 'B', name: 'Block A', children: [
    { id: 4, type: 'IfcBuildingStorey', guid: 'L1', name: 'Level 1', children: [{ id: 10, type: 'IfcWall', guid: 'W1' }, { id: 11, type: 'IfcSpace', guid: 'SP', children: [{ id: 12, type: 'IfcSlab', guid: 'S1' }] }] },
    { id: 5, type: 'IfcBuildingStorey', guid: 'L2', name: 'Level 2', children: [{ id: 13, type: 'IfcColumn', guid: 'C1' }] },
    { id: 6, type: 'IfcBuildingStorey', guid: 'L3', name: 'Roof', children: [] }] }] }] };
  const index = [10, 12, 13].map(id => ({ id }));
  const names = (t) => storeysOf(t, index)[0].storeys.map(x => x.name + ':' + x.ids.join('/')).join();
  ok(applySpatial(tree, cleanSpatial(null)) === tree && names(tree) === 'Level 1:10/12,Level 2:13,Roof:', 'no edits: the IFC tree as it is');
  ok(cleanSpatial({ layout: { B: [{ guid: 'L1' }, { guid: 'L1' }, { guid: '' }, null], x: 5 }, moves: { W1: 'L2', W2: 7, ['']: 'L1' } }).moves.W1 === 'L2' && cleanSpatial({ layout: { B: [{ guid: 'L1' }, { guid: 'L1' }] } }).layout.B.map(e => e.guid + ':' + e.name).join() === 'L1:L1' && Object.keys(cleanSpatial({ moves: { W2: 7 } }).moves).length === 0, 'cleanSpatial keeps one entry per guid, a name, and string moves only');
  let e = cleanSpatial({});
  ok(nextStoreyGuid(e) === 'new-1', 'the first new storey is new-1');
  e = setLayout(e, 'B', [{ guid: 'L1', name: 'Ground' }, { guid: 'new-1', name: 'Mezzanine' }, { guid: 'L2', name: 'Level 2' }]);
  const t1 = applySpatial(tree, e);
  ok(names(t1) === 'Ground:10/12,Mezzanine:,Level 2:13', 'a layout renames, adds and orders storeys; the empty Roof it leaves out is gone, nothing else');
  ok(nextStoreyGuid(e) === 'new-2' && storeysOf(t1, index)[0].storeys[1].id < 0, 'a new storey gets the next new-n guid and a negative id');
  const keep = applySpatial(tree, setLayout(cleanSpatial({}), 'B', [{ guid: 'L1', name: 'Level 1' }]));
  ok(names(keep) === 'Level 1:10/12,Level 2:13', 'a storey left out of the layout that still holds elements stays');
  e = moveTo(e, ['W1', 'S1'], 'new-1');
  const t2 = applySpatial(tree, e);
  ok(names(t2) === 'Ground:,Mezzanine:10/12,Level 2:13', 'Move to Storey re-files elements, also out of a space');
  ok(names(applySpatial(tree, moveTo(cleanSpatial({}), ['W1'], 'gone'))) === 'Level 1:10/12,Level 2:13,Roof:', 'a move to a storey that does not exist is ignored');
  const guid = (id) => ({ 10: 'W1', 12: 'S1', 13: 'C1' })[id];
  const up = stepStorey(storeysOf(t2, index), [10, 13, 99], guid, 1);
  ok(up.moves.W1 === 'L2' && up.moved === 1 && up.stuck === 2, 'Move Above: next storey up; the top one and an element outside any storey stay');
  ok(stepStorey(storeysOf(t2, index), [10], guid, -1).moves.W1 === 'L1', 'Move Below: next storey down');
  ok(spatialOf({ ext: { F187: { spatial: e } } }).moves.W1 === 'new-1', 'spatialOf reads ext.F187.spatial');
}

// Custom Breakdowns group by Total Float (BIM-061): bands of the linked activity's float, critical first, not linked = (no value)
{
  const bd = cleanBreakdowns([{ id: 'b1', name: 'Float', rules: [{ by: 'Total Float' }] }])[0];
  const tree = groupTree(bd, [1, 2, 3, 4, 5].map(id => ({ id })), new Map(), { [FLOAT]: { 1: -2, 2: 0, 3: 4, 4: 30 } });
  ok(bd.rules[0].by === 'Total Float' && propsOf(bd).length === 0, 'Total Float is a group-by rule that loads no worker property');
  ok(tree.leaves.map(l => l.label + ':' + l.ids.join('/')).join() === '0 or less (critical):1/2,1 – 5 days:3,21 days or more:4,(no value):5', 'float bands in order, critical first; an element without a linked activity has no value');
}

// Texture Editor (BIM-171): procedural tiles, deterministic and seamless; user data cleaned; box UVs in world metres
{
  const px = Object.fromEntries(TEXTURES.map(p => [p, texturePixels(p)]));
  ok(TEXTURES.every(p => px[p].length === TEX_PX * TEX_PX * 4 && px[p].every((v, i) => i % 4 !== 3 || v === 255)), 'every pattern is one opaque RGBA tile');
  ok(TEXTURES.every(p => texturePixels(p).every((v, i) => v === px[p][i])), 'the same pattern always gives the same pixels');
  ok(new Set(TEXTURES.map(p => px[p].slice(0, 4096).join())).size === TEXTURES.length, 'every pattern looks different');
  const at = (p, x, y) => [...px[p].slice((y * TEX_PX + x) * 4, (y * TEX_PX + x) * 4 + 3)];
  ok(at('Brick', 0, 0)[0] > 180 && at('Brick', 8, 8)[0] > at('Brick', 8, 8)[2] + 60, 'Brick: light mortar at the joint, red brick inside');
  const c = cleanTextures({ g1: { p: 'Wood', s: 2 }, g2: { p: 'Gold', s: 1 }, g3: { p: 'Brick', s: 3 }, g4: null });
  ok(JSON.stringify(c) === '{"g1":{"p":"Wood","s":2}}' && JSON.stringify(cleanTextures([1])) === '{}' && TEX_SIZES.includes(1), 'cleanTextures keeps known patterns and sizes only');
  // a wall face looking along +x at x = 3 m and a floor face looking up; the matrix moves the element 10 m along x
  const m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 10, 0, 0, 1];
  const uv = boxUVs(new Float32Array([3, 1, 2, 4, 0, 6]), new Float32Array([1, 0, 0, 0, 1, 0]), m, 2);
  ok([...uv].join() === [2 / 2, 1 / 2, 14 / 2, 6 / 2].join(), 'box UVs: a wall maps (z, y), a floor (x, z), in world metres over the tile size');
}

// AI Assistant (BIM-137): a sentence read by rules against the model's classes and storeys; what is not understood is reported
{
  const ctx = { classes: ['IfcWall', 'IfcWallStandardCase', 'IfcDoor', 'IfcSlab', 'IfcColumn'], storeys: ['Level 1', 'Level 10', 'Roof'] };
  const index = [{ id: 1, cls: 'IfcWall', name: 'Wall A', family: 'Basic Wall:200' }, { id: 2, cls: 'IfcWallStandardCase', name: 'Wall B', family: 'Basic Wall:300' },
    { id: 3, cls: 'IfcDoor', name: 'Door 1', family: 'Single' }, { id: 4, cls: 'IfcSlab', name: 'Floor', family: 'Slab 250' }, { id: 5, cls: 'IfcColumn', name: 'C1', family: 'Steel' }];
  const levels = new Map([[1, 'Level 1'], [2, 'Level 10'], [3, 'Level 1'], [4, 'Roof'], [5, 'Level 10']]);
  const env = { levels, linked: new Set([1, 3]), float: new Map([[1, 0], [3, 5], [5, -1]]) };
  const ask = (s) => runAsk(parseAsk(s, ctx), index, env).join();
  ok(ask('select all walls') === '1,2' && ask('dinding') === '1,2', 'plural and Indonesian class words reach every wall class (StandardCase too)');
  ok(ask('walls on Level 10') === '2' && ask('doors at level 1') === '3' && ask('lantai 10') === '2,5', 'storey names win longest first ("Level 10" is not "Level 1"); "lantai 10" finds the storey');
  ok(ask('walls not linked') === '2' && ask('linked elements') === '1,3' && ask('critical') === '1,5', 'linked, not linked and critical (total float 0 or less) come from the project');
  ok(ask('everything except walls and doors') === '4,5' && ask('walls named "Wall B"') === '2' && ask('family steel') === '5', 'except, named and family');
  const q = parseAsk('show windows on mars', ctx);
  ok(!askUnderstood(q) && runAsk(q, index, env).length === 0 && q.unknown.join() === 'windows,mars', 'nothing understood selects nothing and names the words it did not understand');
  ok(parseAsk('walls on level 7', ctx).unknown.join() === 'level 7' && ask('') === '', 'a storey number the model lacks is reported; an empty sentence selects nothing');
}

// G41 element milestones. In this suite because app/package.json is claimed (cursor-g42); a new script would have to land there, in ci-suites.mjs and test.yml together.
console.log('element milestones: latest linked finish, lock is Finish On or Before, an unlinked element is not guessed');
{
  const H = 40;
  const act = (id, dur, extra = {}) => ({ id, name: id, dur, preds: [], req: {}, cal: 'wd7', crash: null, ...extra });
  const base = {
    name: 'element milestones', horizon: H, defaultCal: 'wd7',
    calendars: { wd7: E.makeCalendar('wd7', 'all', [1, 1, 1, 1, 1, 1, 1], 0, H) },
    resources: [{ id: 'R', name: 'Crew', cap: 2, rate: 0 }],
    activities: [act('A', 5), act('B', 8), act('C', 3, { cstr: { type: 'SNET', day: 1 } }), act('D', 2, { cstr: { type: 'SNET', day: 0 }, cstr2: { type: 'SNLT', day: 9 } })],
    dayCost: 0, deadlineWd: null, penaltyPerDay: 0,
  };
  const links = new Map([['e1', ['A', 'B']], ['e2', 'C'], ['e3', 'D']]);
  const added = addMilestone(base, ['e1', 'e2', 'e9']);
  ok(added.project !== base && !base.ext, 'adding a milestone does not change the project it was given');
  const row = elementMilestones(added.project, links)[0];
  ok(row.elements.join() === 'e1,e2,e9' && row.activities.join() === 'A,B,C' && row.day === 8 && row.locked === false && row.late === 0, 'two elements, three activities: the day is the latest finish (8)');
  ok(row.open.join() === 'e9', 'an element with no linked activity is reported and no activity is guessed');
  const narrow = elementMilestones(added.project, new Map([['e1', 'A']]))[0];
  ok(narrow.activities.join() === 'A' && narrow.day === 5 && narrow.open.join() === 'e2,e9', 'only the links that were passed count');
  const locked = lockMilestone(added.project, links, added.id);
  const by = (p, id) => p.activities.find(a => a.id === id);
  ok(locked.ok && by(locked.project, 'A').cstr.type === 'FNLT' && by(locked.project, 'A').cstr.day === 8 && !by(locked.project, 'A').cstr2, 'lock adds Finish On or Before at the milestone day');
  ok(by(locked.project, 'C').cstr.type === 'SNET' && by(locked.project, 'C').cstr.day === 1 && by(locked.project, 'C').cstr2.type === 'FNLT' && by(locked.project, 'C').cstr2.day === 8, 'an existing constraint stays; the lock uses the free slot');
  ok(!by(base, 'A').cstr, 'the project given to lock is left unchanged');
  const onTime = elementMilestones(locked.project, links)[0];
  ok(onTime.locked === true && onTime.day === 8 && onTime.late === 0, 'just locked, the finish is the locked day');
  const order = E.makeOrder(locked.project, 'LST');
  const res = E.airl(locked.project, order);
  const replay = E.airl(locked.project, res.order);
  ok(res.ok && replay.ok && ['A', 'B', 'C'].every(id => res.F[id] <= 8 && replay.F[id] === res.F[id]), 'an AIRL replay stays on the locked day and repeats (' + ['A', 'B', 'C'].map(id => id + '=' + (res.F && res.F[id])).join(' ') + ')');
  const slipped = { ...locked.project, activities: locked.project.activities.map(a => (a.id === 'B' ? { ...a, dur: 12 } : a)) };
  const late = elementMilestones(slipped, links)[0];
  const cpm = E.solveCPM(slipped);
  ok(late.day === 12 && late.late === 4 && cpm.ok && cpm.LF.B <= 8 && cpm.F.B === 12, 'a later finish is late by the days past the lock, and the late date stays capped');
  const back = unlockMilestone(locked.project, added.id);
  ok(back.ok && !by(back.project, 'A').cstr && !by(back.project, 'A').cstr2, 'unlock removes the constraint lock added');
  ok(by(back.project, 'C').cstr.type === 'SNET' && by(back.project, 'C').cstr.day === 1 && !by(back.project, 'C').cstr2, 'unlock leaves the constraint that was already there');
  ok(elementMilestones(back.project, links)[0].locked === false, 'the milestone reports again and is not locked');
  const blocked = addMilestone(base, ['e3']);
  const refused = lockMilestone(blocked.project, links, blocked.id);
  ok(!refused.ok && by(refused.project, 'D').cstr.type === 'SNET' && by(refused.project, 'D').cstr2.type === 'SNLT', 'both constraint slots full: lock adds nothing');
  const bare = addMilestone(base, ['e9']);
  const lone = elementMilestones(bare.project, links).find(r => r.id === bare.id);
  ok(lone.activities.length === 0 && lone.day == null && lone.late === 0 && !lockMilestone(bare.project, links, bare.id).ok, 'no linked activity: no date is invented and lock does not write a constraint');
}

console.log(fails ? '\n' + fails + ' failed' : '\nall passed');
process.exit(fails ? 1 : 0);
