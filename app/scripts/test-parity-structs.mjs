// Parity chain "structs" (PRD 12, W-09 / W-10 / W-11): structures by formula (ByFormula), the saved filter of a structure by fields (f_UseFilter),
// the main structure (RespStruct), one parent per activity in a structure, and the PBS as a selectable structure.
// Spider statements this suite follows (Spider's own messages and script help): "RespStruct - main"; "%s is main structure. It must be complete!";
// "The main structure must be complete. Objects cannot be excluded from it." (which objects it counts is not documented: see the RespStruct test); "%s became main"; "%s is included in %s more than once! It will be
// excluded from %s!"; "Object %s is already in structure %s!"; PROJSETSTRUCTCREATECODES (FILTER, SKIPBLANK). Every number is hand-computed from the
// Riverside demo (durations: A4 8, A7 9, A8 8, A14 10, A15 9, A16 8, A18 9, A19 8, A21 8, A23 8, A28 9 are >= 8 days: 11 activities; 19 are shorter).
// No client data. Usage: node scripts/test-parity-structs.mjs
import * as E from '../src/engine/engine.js';
import * as ST from '../src/workspace/logic/structures.js';
import * as SP from '../src/io/spider.js';
import * as FB from '../src/workspace/logic/filterBuilder.js';
import { newProgramme, addNode } from '../src/workspace/logic/portfolio.js';
import { mainWbsCode } from '../src/workspace/logic/wbsCodes.js';
import { serializeProject, reviveProject } from '../src/projects/store.js';
import { build, act, link } from './spider-synth.mjs';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => ok(a === b, `${m}${a === b ? '' : `  [got ${a}, want ${b}]`}`);
const t = (name, fn) => { console.log(name); try { fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')); } };
const R = (r) => { if (r.error) throw new Error(r.error); return r.project; };
const byCode = (p, code) => ST.structureList(p).find(s => s.code === code);
const fields = (p, name, bf, type = 'WBS') => ST.addStructure(p, { name, type, kind: 'fields', byFields: { delimiter: ' > ', sort: 'asc', includeNew: true, ...bf } });

const P0 = E.buildConstruction();
const LONG = 'A4,A7,A8,A14,A15,A16,A18,A19,A21,A23,A28';

t('W-09 ByFormula: each entry of FieldCodes is a formula; its value names the node at that level', () => {
  const r = fields(P0, 'By length', { fields: ['if(Duration >= 8, "long", "short")'], byFormula: true });
  const tr = ST.treeOf(r.project, byCode(r.project, r.code));
  eq(tr.nodes.map(x => x.name + ':' + x.acts.length).join(' '), 'long:11 short:19', 'two nodes, sorted, 11 + 19 = 30 activities');
  eq(tr.nodes[0].acts.slice().sort().join(), LONG.split(',').sort().join(), 'the long ones are exactly the activities of 8 days or more');
  const r2 = fields(P0, 'Two levels', { fields: ['if(Duration >= 8, "long", "short")', 'Code'], byFormula: true });
  const t2 = ST.treeOf(r2.project, byCode(r2.project, r2.code));
  eq(t2.nodes.find(x => x.path === 'long > A14').acts.join(), 'A14', 'two formulas nest: long > A14');
  eq(t2.nodes.filter(x => x.level === 1).length, 2, 'two top nodes');
  // a formula can read a user field (F49); a blank value goes under Other, like a field without a value
  const uf = { ...P0, ext: { ...(P0.ext || {}), F49: { fields: [{ code: 'Zone', name: 'Zone', type: 'text', byFormula: false, formula: '' }], values: { A2: { Zone: 'North' }, A3: { Zone: 'South' } }, renames: {} } } };
  const r3 = fields(uf, 'By zone', { fields: ['Zone'], byFormula: true });
  const t3 = ST.treeOf(r3.project, byCode(r3.project, r3.code));
  eq(t3.nodes.map(x => x.name + ':' + x.acts.join('+')).join(' | ').replace(/Other:.*/, 'Other:...'), 'North:A2 | South:A3 | Other:...', 'a user field in a formula: North, South, the rest under Other');
  eq(t3.nodes.find(x => x.name === 'Other').acts.length, 28, '28 activities have no zone');
  // include new objects automatically off: the members are frozen at build time, also for a formula
  const r4 = fields(P0, 'Frozen', { fields: ['if(Duration >= 8, "long", "short")'], byFormula: true, includeNew: false });
  const p5 = { ...r4.project, activities: [...r4.project.activities, { id: 'A31', name: 'Extra', dur: 9, preds: [], req: {}, cal: 'wd5' }] };
  ok(!ST.treeOf(p5, byCode(p5, r4.code)).nodes.some(x => x.acts.includes('A31')), 'frozen: A31 (9 d) stays out');
});

t('W-09 ByFormula: a formula that cannot run is refused with a visible error, never a half-built structure', () => {
  const bad = fields(P0, 'Bad', { fields: ['if(Duration >= , "a")'], byFormula: true });
  ok(bad.error && /position/i.test(bad.error), 'syntax error names the position: ' + bad.error);
  const unk = fields(P0, 'Unknown', { fields: ['Nope + 1'], byFormula: true });
  ok(unk.error && /Nope/.test(unk.error), 'unknown field named: ' + unk.error);
  const agg = fields(P0, 'Agg', { fields: ['Sum[Duration]'], byFormula: true });
  ok(agg.error && /aggregate/i.test(agg.error), 'an aggregate is refused (it needs a phase): ' + agg.error);
  const none = fields(P0, 'Empty', { fields: ['  '], byFormula: true });
  ok(!!none.error, 'a blank formula is refused');
  eq(ST.structureList(P0).length, 2, 'nothing was added');
});

t('W-09 f_UseFilter: a structure by fields takes only the activities that pass its saved filter', () => {
  const sv = FB.saveFilter(P0, 'Long', { conds: [{ field: 'dur', op: '≥', value: '8' }] });
  const pf = { ...P0, ext: { ...(P0.ext || {}), F24: sv } };
  const r = fields(pf, 'Filtered', { fields: ['type'], useFilter: true, filterName: 'Long' });
  ok(!r.error, 'created' + (r.error ? ': ' + r.error : ''));
  const tr = ST.treeOf(r.project, byCode(r.project, r.code));
  eq(tr.nodes.reduce((s, x) => s + x.acts.length, 0) + ' ' + tr.loose.length, '11 19', '11 members, the other 19 are outside the structure');
  eq(tr.nodes.flatMap(x => x.acts).sort().join(), LONG.split(',').sort().join(), 'the members are the 11 long activities');
  const off = fields(pf, 'Filter off', { fields: ['type'], useFilter: false, filterName: 'Long' });
  eq(ST.treeOf(off.project, byCode(off.project, off.code)).loose.length, 0, 'f_UseFilter off: the filter name is kept but not applied');
  const miss = fields(pf, 'No such', { fields: ['type'], useFilter: true, filterName: 'Gone' });
  ok(miss.error && /Gone/.test(miss.error), 'a filter that is not saved is refused: ' + miss.error);
  // the saved filter is deleted later: ASSUMED the structure then shows every activity (the filter is gone, nothing hides)
  const gone = { ...r.project, ext: { ...r.project.ext, F24: { saved: [] } } };
  eq(ST.treeOf(gone, byCode(gone, r.code)).loose.length, 0, 'ASSUMED: filter deleted afterwards -> no filtering');
  // the older field = value filter still works next to it
  const both = fields(pf, 'Both', { fields: ['type'], filter: { field: 'status', value: 'NotStart' }, useFilter: true, filterName: 'Long' });
  eq(ST.treeOf(both.project, byCode(both.project, both.code)).nodes.reduce((s, x) => s + x.acts.length, 0), 11, 'field filter and saved filter both apply');
});

t('W-09 f_UseFilter: a saved filter on a CPM-derived field (critical) selects the same activities as in F24', () => {
  const sv = FB.saveFilter(P0, 'Crit', { conds: [{ field: 'critical', op: '=', value: 'Yes' }] });
  const pf = { ...P0, ext: { ...(P0.ext || {}), F24: sv } };
  const want = FB.evalFilter(pf, FB.savedOf(pf)[0].def, { E, cpm: E.solveCPM(pf), day0: Date.UTC(2024, 6, 15) }).count;
  ok(want > 0 && want < 30, 'F24 selects ' + want + ' of 30 activities as critical');
  const r = fields(pf, 'Critical only', { fields: ['type'], useFilter: true, filterName: 'Crit' });
  const tr = ST.treeOf(r.project, byCode(r.project, r.code));
  eq(tr.nodes.reduce((s, x) => s + x.acts.length, 0) + ' ' + tr.loose.length, want + ' ' + (30 - want), 'the structure holds the same ' + want + ' activities; the others are outside');
});

t('W-09 RespStruct: one main structure per type; no per-activity completeness (a real export has a main OBS that lists resources only)', () => {
  const a = ST.addStructure(P0, { name: 'OBS A', type: 'OBS' });
  let p = ST.addNode(a.project, a.code, { name: 'All' }).project;
  // ASSUMED: no completeness check. A real export (Thesis_Bridge_CPM) has obs RespStruct=Yes whose obs_obj lists 3 resources and no activity
  ok(!ST.setMainStructure(p, a.code).error, 'an OBS with no activity in its nodes can be main');
  const rs = SP.spiderToProject(build({ acts: [act('A', 8), act('B', 8)], links: [link('A', 'B')], over: {
    obs: [{ Code: 'O', Name: 'Org', RespStruct: 'Yes' }], obsCont: [{ StructCode: 'O', Code: 'o1', Name: 'Team', Level: '1' }],
    obsObjects: [{ StructCode: 'O', ObjCode: 'R1', ParentCode: 'o1' }, { StructCode: 'O', ObjCode: 'R2', ParentCode: 'o1' }],
  } })).project;
  const ro = rs.ext.F21.structures.find(s => s.type === 'OBS');
  ok(ro.main === true && ST.treeOf(rs, ro).loose.length === 2, 'imported OBS: main, both activities are outside its nodes');
  ok(!ST.setMainStructure(rs, ro.code).error, 'setMainStructure on that same OBS succeeds: ' + (ST.setMainStructure(rs, ro.code).error || ''));
  for (const x of P0.activities) p = R(ST.assignMember(p, a.code, x.id, 'OBS1'));
  const p1 = R(ST.setMainStructure(p, a.code));
  ok(byCode(p1, a.code).main === true, 'now main');
  ok(!ST.assignMember(p1, a.code, 'A5', '').error, 'an activity can leave a main structure (no completeness rule)');
  ok(!ST.assignMember(p1, a.code, 'A5', 'OBS1').error, 'and move back');
  // a second OBS: becoming main takes the flag from the first (one main per type)
  const b = ST.addStructure(p1, { name: 'OBS B', type: 'OBS' });
  let pb = ST.addNode(b.project, b.code, { name: 'Everything' }).project;
  for (const x of P0.activities) pb = R(ST.assignMember(pb, b.code, x.id, 'OBS1'));
  const p2 = R(ST.setMainStructure(pb, b.code));
  eq(byCode(p2, a.code).main + ' ' + byCode(p2, b.code).main, 'false true', 'OBS B became main, OBS A is no longer');
  // a structure of another type keeps its own main
  const m = ST.addStructure(p2, { name: 'MBS A', type: 'MBS' });
  const p3 = R(ST.setMainStructure(m.project, m.code));
  eq(byCode(p3, m.code).main + ' ' + byCode(p3, b.code).main, 'true true', 'an MBS main does not touch the OBS main (one per type; the MBS holds no activities, no completeness check)');
  // the main WBS is the activities\' own phases: it is main already, the additional WBS cannot take it over
  ok(ST.setMainStructure(p3, ST.MAIN).error, 'the main WBS stays main (nothing to set)');
  const f = fields(p3, 'By disc', { fields: ['discipline'] });
  ok(ST.setMainStructure(f.project, f.code).error, 'ASSUMED: an additional WBS cannot replace the main WBS (its phases are the activities\' own)');
  ok(ST.setMainStructure(p3, 'nope').error, 'unknown structure refused');
  const rev = reviveProject(E, serializeProject(p3));
  eq(byCode(rev, b.code).main, true, 'the main flag survives a saved version');
});

t('W-10 one parent per activity in a structure (Spider: "included more than once! It will be excluded")', () => {
  const spj = build({ acts: [act('A', 8), act('B', 8), act('C', 8)], links: [link('A', 'B'), link('B', 'C')], over: {
    wbs: [{ Code: 'W', RespStruct: 'Yes' }],
    wbsCont: [{ StructCode: 'W', Code: 'P1', Name: 'Phase one', Level: '1' }, { StructCode: 'W', Code: 'P2', Name: 'Phase two', Level: '1' }],
    wbsObjects: [{ StructCode: 'W', ObjCode: 'A', ParentCode: 'P1' }, { StructCode: 'W', ObjCode: 'A', ParentCode: 'P2' }, { StructCode: 'W', ObjCode: 'B', ParentCode: 'P2' }, { StructCode: 'W', ObjCode: 'C', ParentCode: 'P2' }],
    obs: [{ Code: 'O', Name: 'Org', RespStruct: 'Yes' }],
    obsCont: [{ StructCode: 'O', Code: 'o1', Name: 'Team one', Level: '1' }, { StructCode: 'O', Code: 'o2', Name: 'Team two', Level: '1' }],
    obsObjects: [{ StructCode: 'O', ObjCode: 'B', ParentCode: 'o2' }, { StructCode: 'O', ObjCode: 'B', ParentCode: 'o1' }],
  } });
  const { project, meta } = SP.spiderToProject(spj);
  eq(project.activities.find(a => a.id === 'A').wbs, 'Phase one', 'main WBS: the first parent is kept (ASSUMED: first wins), not the last');
  ok(meta.warnings.some(w => /more than once/.test(w) && /\bA\b/.test(w) && /wbs/i.test(w)), 'a visible warning names the activity and the structure');
  const obs = project.ext.F21.structures.find(s => s.type === 'OBS');
  eq(obs.nodes.map(n => n.code + ':' + n.objs.join()).join(' '), 'o1: o2:B', 'additional structure: B stays under the first parent only');
  eq(project.activities.find(a => a.id === 'B').struct[obs.code], 'o2', 'the activity record agrees with the tree');
  ok(meta.warnings.some(w => /more than once/.test(w) && /obs/i.test(w)), 'warning for the OBS too');
  // the app itself already keeps one node per structure
  const p1 = R(ST.assignMember(project, obs.code, 'B', 'o1'));
  eq(ST.treeOf(p1, p1.ext.F21.structures.find(s => s.type === 'OBS')).nodes.map(x => x.code + ':' + x.acts.join()).join(' '), 'o1:B o2:', 'assigning moves the activity: never two parents');
});

t('W-09 RespStruct on import: the head marked main is the main WBS; the others become additional WBS structures; flags are kept', () => {
  const spj = build({ acts: [act('A', 8), act('B', 8)], links: [link('A', 'B')], over: {
    wbs: [{ Code: 'X', Name: 'Alt', RespStruct: 'No', ByFormula: 'Yes', f_UseFilter: 'Yes', f_FilterCode: 'F1', FieldCodes: 'Disc', Formula: 'Discipline + "-" + Zone' }, { Code: 'M', Name: 'Main', RespStruct: 'Yes' }],
    wbsCont: [{ StructCode: 'X', Code: 'x1', Name: 'Alt node', Level: '1' }, { StructCode: 'M', Code: 'm1', Name: 'Real phase', Level: '1' }],
    wbsObjects: [{ StructCode: 'X', ObjCode: 'A', ParentCode: 'x1' }, { StructCode: 'X', ObjCode: 'B', ParentCode: 'x1' }, { StructCode: 'M', ObjCode: 'A', ParentCode: 'm1' }, { StructCode: 'M', ObjCode: 'B', ParentCode: 'm1' }],
    rbs: [{ Code: 'R', Name: 'Risks', RespStruct: 'Yes' }], rbsCont: [{ StructCode: 'R', Code: 'r1', Name: 'All risks', Level: '1' }],
  } });
  const { project } = SP.spiderToProject(spj);
  eq(mainWbsCode(spj), 'M', 'mainWbsCode: the head with RespStruct Yes, not the first');
  eq(project.activities.find(a => a.id === 'A').wbs, 'Real phase', 'the main WBS is the RespStruct head');
  const alt = project.ext.F21.structures.find(s => s.name === 'Alt');
  ok(alt && alt.type === 'WBS' && alt.nodes[0].objs.join() === 'A,B' && !alt.main, 'the other WBS head is an additional WBS structure, not main');
  ok(alt.spider && alt.spider.byFormula && alt.spider.useFilter && alt.spider.filterCode === 'F1' && alt.spider.fieldCodes === 'Disc' && alt.spider.formula === 'Discipline + "-" + Zone', 'its ByFormula / f_UseFilter / f_FilterCode / FieldCodes / Formula are kept as the Spider record');
  eq(project.ext.F21.structures.find(s => s.name === 'Risks').main, true, 'RespStruct Yes on an RBS head -> main');
  eq(mainWbsCode({ wbs: [], wbsCont: [{ StructCode: 'Q' }] }), 'Q', 'no head: the structure of the first node row');
  eq(mainWbsCode({}), null, 'nothing: null');
});

t('W-11 PBS as a selectable structure: the programme tree in the selector bar, member projects as its objects', () => {
  eq(ST.selectorList(P0).length, ST.structureList(P0).length, 'no programme: the selector shows the activity structures only');
  let prog = newProgramme('Road programme');
  prog = addNode(prog, { id: 'N1', name: 'North', parent: null }).prog;
  prog = addNode(prog, { id: 'N2', name: 'Section 2', parent: 'N1' }).prog;
  prog.members.push({ id: 'prjA', name: 'Project A', src: 'spider', node: 'N2' }, { id: 'prjB', name: 'Project B', src: 'spider', node: null });
  const p = { ...P0, ext: { ...(P0.ext || {}), F75: { prog } } };
  const sel = ST.selectorList(p), pbs = sel[sel.length - 1];
  eq(sel.length, ST.structureList(p).length + 1, 'one more entry');
  eq(pbs.type + ' ' + pbs.kind + ' ' + pbs.code + ' ' + pbs.name, 'PBS programme struct_pbs Road programme', 'PBS entry: type PBS, code struct_pbs, the programme name');
  eq(ST.structLabel(pbs), 'Road programme (Code: struct_pbs)', 'the selector label');
  ok(!ST.structureList(p).some(s => s.type === 'PBS'), 'the activity structures (cross view, additional page) do not list it');
  const tr = ST.treeOf(p, pbs);
  eq(tr.nodes.map(n => n.code + '/' + n.level + '/' + (n.parent || '-')).join(' '), 'N1/1/- N2/2/N1', 'tree: North > Section 2');
  eq(JSON.stringify(ST.nodeObjects(p, tr.byCode.get('N2'))), JSON.stringify([{ code: 'prjA', name: 'Project A', type: 'project' }]), 'the member project is the object of its node');
  eq(tr.loose.length, 0, 'no activity belongs to the PBS');
  ok(ST.updateStructure(p, 'struct_pbs', { hidden: true }).error, 'the PBS is edited in the programme window, not here');
  const empty = { ...P0, ext: { F75: { prog: newProgramme('x') } } };
  eq(ST.selectorList(empty).length, 2, 'a programme without PBS nodes adds nothing');
});

t('a structure row without Code or StructCode (the synthetic project row) is no node: the structure trees terminate', () => {
  const { project } = SP.spiderToProject(build({ acts: [act('A', 8)] })); // build() carries obsCont: [{ Calen, AsapStart }]
  ST.membership(project, project.activities[0]);
  eq(ST.structureList(project).every(s => ST.treeOf(project, s).nodes.every(n => n.code)), true, 'no structure holds a node with an empty code');
});

console.log(`\ntest-parity-structs: ${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
