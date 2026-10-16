// Wave B (Spider help parity): the generic properties kit (workspace/logic/propsKit.js) behind the F104 window, departments as real objects,
// resource groups, Replace assignments, material groups -> set, link / period / team / material / assignment properties. Hand-computed on a
// 2-resource, 2-activity day-grid project; the engine's inputs (activities, resources) stay the same object when only a not-used field changes.
// Usage: node scripts/test-props-windows.mjs   (npm run test:props-windows)
import * as PK from '../src/workspace/logic/propsKit.js';
import * as RM from '../src/workspace/logic/resModel.js';
import * as MT from '../src/workspace/logic/materials.js';
import * as CM from '../src/workspace/logic/costModel.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => { const s = JSON.stringify(a) === JSON.stringify(b); ok(s, m + (s ? '' : '  [got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b) + ']')); };
const t = (name, fn) => { console.log(name); try { fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')); } };

const mats = () => { let m = MT.emptyMaterials(); m = MT.addMaterial(m, { code: 'CEM', name: 'Cement', unit: 't' }).model; m = MT.addMaterial(m, { code: 'SND', name: 'Sand', unit: 't' }).model; return m; };
const base = () => ({
  name: 't', defaultCal: 'C', calendars: { C: { work: [1, 1, 1, 1, 1, 0, 0] } },
  resources: [{ id: 'R1', name: 'Crew', cap: 2, rate: 80, color: '#3E7CB1' }, { id: 'R2', name: 'Crane', cap: 1, rate: 200, color: '#B5473A' }],
  activities: [{ id: 'A', name: 'A', dur: 3, preds: [], req: { R1: 2 } }, { id: 'B', name: 'B', dur: 2, preds: [{ id: 'A', type: 'FS', lag: 0 }], req: { R1: 1, R2: 1 } }],
  ext: { F59: mats() },
});
const must = (r) => { if (r.error) throw new Error('error ' + r.error); return r.project; };

t('schema: every field says whether the calculation reads it', () => {
  eq(PK.fieldInfo('res', 'name').calc, true, 'resource name is read by the calculation');
  eq(PK.fieldInfo('res', 'short').calc, false, 'short name is not used in calculation');
  eq(PK.fieldInfo('asg', 'fixedCost').calc, true, 'fixed cost per assignment is read by the cost calculation (help wave E1)');
  ok(PK.KIND_IDS.length >= 13, 'at least 13 object kinds (' + PK.KIND_IDS.length + ')');
  for (const k of PK.KIND_IDS) ok(PK.pagesOf(k).every(p => p.fields.length || p.open), k + ': no empty page');
});

t('resource properties (F17 page)', () => {
  const p = base();
  eq(PK.readProps(p, 'res', 'R1').color, '#3E7CB1', 'colour defaults to the resource colour');
  eq(PK.readProps(p, 'res', 'R1').inHours, true, 'include in activity working hours defaults to yes');
  const q = must(PK.setProps(p, 'res', ['R1'], { short: 'CR', start: '2024-07-15', finish: '2024-08-02', inHours: false }));
  eq(PK.readProps(q, 'res', 'R1').short, 'CR', 'short name stored');
  eq(PK.readProps(q, 'res', 'R1').inHours, false, 'include flag stored');
  ok(q.activities === p.activities && q.resources === p.resources, 'engine inputs untouched (same objects) for not-used fields');
  eq(PK.setProps(p, 'res', ['R1'], { start: '2024-08-02', finish: '2024-07-15' }).error, 'finish', 'finish before start refused');
  eq(PK.setProps(p, 'res', ['R1'], { color: 'red' }).error, 'color', 'bad colour refused');
  eq(PK.setProps(p, 'res', ['R9'], { short: 'x' }).error, 'unknown', 'unknown resource refused');
  const n = must(PK.setProps(p, 'res', ['R1'], { name: 'Crew X', color: '#112233' }));
  eq(n.resources[0].name, 'Crew X', 'name goes through the F17 writer');
  eq(n.resources[0].color, '#112233', 'colour changes the resource colour (Gantt reads it)');
  const d = must(PK.setProps(p, 'res', ['R1'], { qtyDates: [{ date: '2024-07-20', qty: 3 }, { date: '2024-07-10', qty: 1 }] }));
  eq(PK.readProps(d, 'res', 'R1').qtyDates.map(r => r.date), ['2024-07-10', '2024-07-20'], 'quantity for a date rows are sorted by date');
  eq(PK.setProps(p, 'res', ['R1'], { qtyDates: [{ date: '2024-07-20', qty: -1 }] }).error, 'qtyDates', 'negative quantity refused');
});

t('group of resources: a blank field keeps, a filled one is applied to all', () => {
  const q = must(PK.setProps(base(), 'res', ['R1', 'R2'], { inHours: false }));
  eq([PK.readProps(q, 'res', 'R1').inHours, PK.readProps(q, 'res', 'R2').inHours], [false, false], 'both resources changed');
  eq(PK.readProps(q, 'res', 'R1').short, '', 'the other fields stay');
  eq(PK.setProps(base(), 'res', ['R1', 'R9'], { inHours: false }).error, 'unknown', 'one unknown id refuses the whole group');
});

t('departments as real objects', () => {
  let p = base();
  let r = PK.addDept(p, { name: 'Civil' }); p = r.project; const D1 = r.id;
  r = PK.addDept(p, { name: 'Roads', parent: D1 }); p = r.project; const D2 = r.id;
  eq([D1, D2], ['D1', 'D2'], 'ids D1, D2');
  eq(PK.addDept(p, { name: ' ' }).error, 'name', 'empty name refused');
  eq(PK.addDept(p, { name: 'X', parent: 'D9' }).error, 'parent', 'unknown parent refused');
  p = must(PK.moveToDept(p, ['R1'], D2)); p = must(PK.moveToDept(p, ['R2'], D1));
  eq(PK.deptRows(p).map(d => [d.id, d.depth, d.ids]), [['D1', 0, ['R2', 'R1']], ['D2', 1, ['R1']]], 'rows: own members first, then the sub-departments; depth for the indent');
  eq(PK.moveDept(p, D1, D2).error, 'cycle', 'a department cannot move under its own child');
  p = must(PK.setDept(p, D2, { short: 'RD', color: '#445566', sumVolumes: true, calendar: 'C' }));
  eq(PK.readDepts(p).find(d => d.id === D2).short, 'RD', 'department properties stored');
  eq(PK.setDept(p, D2, { color: 'nope' }).error, 'color', 'bad colour refused');
  r = PK.addDept(p, { name: 'Piping', sameLevelAs: D2 }); p = r.project;
  eq(PK.readDepts(p).find(d => d.id === r.id).parent, D1, 'new department on the same level takes the parent of the pick');
  p = must(PK.moveDept(p, 'D3', null));
  eq(PK.readDepts(p).find(d => d.id === 'D3').parent, null, 'moved to the top');
  p = must(PK.removeDept(p, D2));
  eq(PK.deptRows(p).find(d => d.id === 'D1').ids, ['R2', 'R1'], 'delete: the members go up to the parent, the resources stay in the project');
  p = must(PK.excludeFromStructure(p, ['R1']));
  eq(PK.deptRows(p).find(d => d.id === 'D1').ids, ['R2'], 'exclude from structure takes the resource out of its department');
  eq(p.resources.length, 2, '... and out of the project? no, it stays');
  ok(PK.deptRows(base()).length === 0, 'no departments stored: deptRows is empty (the Gantt then keeps the derived pools)');
});

t('enclose resources into a new group; cut and paste', () => {
  let p = base();
  const r = PK.encloseResources(p, ['R1', 'R2'], 'Pair'); p = r.project;
  const g = PK.readDepts(p).find(d => d.id === r.id);
  eq([g.name, g.kind, g.members], ['Pair', 'group', ['R1', 'R2']], 'group created with both members');
  eq(PK.encloseResources(base(), [], 'x').error, 'empty', 'nothing selected refused');
  eq(PK.encloseResources(base(), ['R1', 'R9'], 'x').error, 'unknown', 'unknown resource refused');
  const q = must(PK.moveToDept(p, ['R2'], null));
  eq(PK.readDepts(q).find(d => d.id === r.id).members, ['R1'], 'cut to the top level leaves the group');
});

t('Replace assignments', () => {
  const p = base();
  const q = must(PK.replaceAssignments(p, { from: 'R1', to: 'R2', acts: ['B'] }));
  const ra = RM.readAssignments(q).rows.map(x => x.key + '=' + x.number).sort();
  eq(ra, ['A|r|R1=2', 'B|r|R2=2'], 'B: R1 x1 moves onto R2, which already had 1 -> 2');
  const all = must(PK.replaceAssignments(p, { from: 'R1', to: 'R2' }));
  eq(RM.readAssignments(all).rows.map(x => x.key + '=' + x.number).sort(), ['A|r|R2=2', 'B|r|R2=2'], 'no activity list: every activity');
  eq(PK.replaceAssignments(p, { from: 'R1', to: 'R1' }).error, 'same', 'same resource refused');
  eq(PK.replaceAssignments(p, { from: 'R1', to: 'R9' }).error, 'unknown', 'unknown target refused');
  eq(PK.replaceAssignments(p, { from: 'R2', to: 'R1', acts: ['A'] }).error, 'none', 'nothing to replace is an error the user sees');
});

t('assignment, team, link, material and period properties', () => {
  const p = base();
  const a = must(PK.setProps(p, 'asg', ['B|r|R1'], { prio: 5, type: 'Labour', calendar: 'C', fixedCost: 120, prodPeriods: [{ start: '2024-07-15', finish: '2024-07-19', value: 1.2 }] }));
  eq(PK.readProps(a, 'asg', 'B|r|R1').fixedCost, 120, 'fixed cost per assignment stored');
  eq(PK.setProps(p, 'asg', ['B|r|R1'], { prio: -1 }).error, 'prio', 'priority below 0 refused');
  eq(PK.setProps(p, 'asg', ['B|r|R1'], { prodPeriods: [{ start: '2024-07-19', finish: '2024-07-15', value: 1 }] }).error, 'prodPeriods', 'productivity period finish before start refused');
  const g = must(PK.setProps(p, 'asg', ['A|r|R1', 'B|r|R1'], { prio: 3 }));
  eq([PK.readProps(g, 'asg', 'A|r|R1').prio, PK.readProps(g, 'asg', 'B|r|R1').prio], [3, 3], 'group of assignments');
  const tm = must(PK.setProps(p, 'team', ['B|T1'], { fixedMode: 'percent', fixedValue: 40 }));
  eq(PK.readProps(tm, 'team', 'B|T1').fixedValue, 40, 'team fixed % stored');
  eq(PK.setProps(p, 'team', ['B|T1'], { fixedMode: 'percent', fixedValue: 140 }).error, 'fixedValue', 'a share above 100 % refused');
  const lk = must(PK.setProps(p, 'link', ['A>B:FS'], { notes: 'crane first', primary: true, resDep: false, switchState: 'on', ident: 'L-1', color: '#aa0000' }));
  eq(PK.readProps(lk, 'link', 'A>B:FS').ident, 'L-1', 'link identifier stored');
  eq(PK.linkExtras(lk, 'A>B:FS'), { notes: 'crane first', primary: 'Yes', resDep: 'No', switchState: 'on', ident: 'L-1' }, 'link table extra columns');
  const mt = must(PK.setProps(p, 'mat', ['M1'], { name: 'Cement 42', nameForCols: 'CEM', discrete: true, backload: true, mc: true, decimals: 2, calendar: 'C', color: '#999999' }));
  eq(MT.normalizeMaterials(mt.ext.F59).materials[0].name, 'Cement 42', 'material name goes to the F59 model');
  eq(PK.readProps(mt, 'mat', 'M1').decimals, 2, 'decimals stored');
  eq(PK.setProps(p, 'mat', ['M1'], { decimals: 9 }).error, 'decimals', 'decimals above 6 refused');
  const cp = must(PK.setProps(p, 'matPeriod', ['M1#0'], { finish: '2024-09-01', repeat: 'monthly', use: true, comps: [{ comp: 'Hire', value: 5 }, { comp: 'Fuel', value: 2 }] }));
  eq(PK.periodTotal(PK.readProps(cp, 'matPeriod', 'M1#0')), 7, 'several cost components on one period add up');
  eq(PK.setProps(p, 'matPeriod', ['M1#0'], { comps: [{ comp: 'Hire', value: -1 }] }).error, 'comps', 'negative component refused');
  const cf = must(PK.setProps(p, 'matCentre', ['G1'], { inclConsumption: true, inclSupply: false, nameForCols: 'Site', useInSched: true, decimals: 1 }));
  eq(PK.readProps(cf, 'matCentre', 'G1').inclSupply, false, 'material centre include-supply flag');
});

t('material group -> material set, enclose materials', () => {
  let p = base();
  const r = PK.addDept(p, { name: 'Binders', scope: 'mat' }); p = r.project;
  p = must(PK.moveToDept(p, ['M1', 'M2'], r.id, 'mat'));
  const s = PK.groupToSet(p, r.id);
  const set = MT.normalizeMaterials(must(s).ext.F59).sets[0];
  eq([set.name, set.members], ['Binders', ['M1', 'M2']], 'the group became a material set with its members');
  eq(PK.readDepts(must(s), 'mat').length, 0, 'and the group is gone');
  const e = PK.encloseResources(base(), ['M1'], 'Solo', 'mat');
  eq(PK.readDepts(e.project, 'mat')[0].members, ['M1'], 'enclose works on materials too');
  eq(PK.readDepts(e.project, 'res').length, 0, 'the resource tree is separate');
});

t('references on resources, materials and departments (673-674)', () => {
  const p = base(), refs = [{ target: 'docs/spec.pdf', note: 'spec' }, { target: 'https://example.com', note: '' }];
  const q = must(PK.setProps(p, 'res', ['R1'], { refs }));
  eq(PK.readProps(q, 'res', 'R1').refs, refs, 'a resource keeps its references (a note may be empty)');
  eq(PK.setProps(p, 'res', ['R1'], { refs: [{ target: ' ', note: 'x' }] }).error, 'refs', 'a reference needs a target');
  eq(PK.fieldInfo('res', 'refs').calc, false, 'references are not used in calculation');
  eq(q.resources, p.resources, 'the engine input is the same object');
  const m = must(PK.setProps(p, 'mat', ['M1'], { refs }));
  eq(PK.readProps(m, 'mat', 'M1').refs.length, 2, 'a material keeps its references');
  const d = PK.addDept(p, { name: 'Civil' });
  eq(PK.readProps(must(PK.setProps(d.project, 'dept', [d.id], { refs })), 'dept', d.id).refs.length, 2, 'a department keeps its references');
});

t('properties of phases and cost components: a References page (673-674)', () => {
  const p0 = { ...base(), activities: [{ id: 'A', name: 'A', dur: 3, preds: [], wbs: 'Site' }, { id: 'B', name: 'B', dur: 2, preds: [], wbs: 'Site>Slab' }] };
  const refs = [{ target: 'docs/phase.pdf', note: 'plan' }];
  eq(PK.readProps(p0, 'phase', '2').name, 'Site>Slab', 'a phase shows its name from the WBS (read only)');
  const q = must(PK.setProps(p0, 'phase', ['2'], { refs }));
  eq(PK.readProps(q, 'phase', '2').refs, refs, 'a phase keeps its references');
  eq(PK.setProps(p0, 'phase', ['99'], { refs }).error, 'unknown', 'an unknown phase is refused');
  eq(PK.setProps(p0, 'phase', ['2'], { name: 'x' }).error, 'name', 'the name of a phase is edited on the structure window, not here');
  eq(q.activities, p0.activities, 'the engine input is the same object');
  const m = CM.addComponent(CM.emptyModel(), { name: 'Labour' }).model, p1 = { ...p0, ext: { ...p0.ext, F32: m } };
  const c = must(PK.setProps(p1, 'costComp', ['C1'], { refs }));
  eq([PK.readProps(c, 'costComp', 'C1').name, PK.readProps(c, 'costComp', 'C1').refs.length], ['Labour', 1], 'a cost component keeps its references');
  eq(PK.setProps(p1, 'costComp', ['C9'], { refs }).error, 'unknown', 'an unknown component is refused');
  eq(PK.fieldInfo('costComp', 'refs').calc, false, 'references are not used in calculation');
});

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
