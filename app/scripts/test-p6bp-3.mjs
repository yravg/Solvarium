// P6BP W3: assignment rows, link grid, column catalogue, TASKRSRC round trip. Synthetic project only.
import { xerToProject, projectToXER, parseXER } from '../src/io/xer.js';
import { mkXer } from './wp2-fixtures.mjs';
import * as E from '../src/engine/engine.js';
import { deriveDemand, ensureAsg, applyDemand, shadowAsg, assignResource, addRole, removeAssignment, replaceResource, assignByRole, setPrimary, setAssignment, assignmentRows, resourceChoices, resourcesForRole } from '../src/workspace/p6bp/resources.js';
import { linkRows, editRelation, assignRelation, removeRelation, assignGroups, linkFlags, p6Status } from '../src/workspace/p6bp/links.js';
import fs from 'fs';
import { GRIDS, GRID_IDS, chosenColumns, loadGridColumns, saveGridColumns, columnGroups, offeredColumns, unavailableColumns, columnById, chooserFor } from '../src/workspace/p6bp/catalogue.js';

let fail = 0;
const ok = (c, m) => { if (!c) fail++; console.log((c ? 'PASS  ' : 'FAIL  ') + m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : ' got ' + JSON.stringify(a)));

console.log('— catalogue —');
const PRED_GROUPS = ['General', 'Dates', 'Durations', 'Multiple Float Paths', 'Percent Completes'];
for (const id of GRID_IDS) {
  const g = GRIDS[id];
  ok(g.defaults.every(d => columnById(id, d) && columnById(id, d).fill), id + ' defaults are fillable catalogue columns');
  ok(offeredColumns(id).every(c => c.fill) && unavailableColumns(id).length === 0, id + ' offers only columns Solvarium can fill');
}
{
  const src = fs.readFileSync(new URL('../src/workspace/p6bp/catalogue.js', import.meta.url), 'utf8');
  ok(src.includes('cost_per_qty') && src.includes('pred_proj_id') && src.includes('unavailable'), 'unfilled TASKRSRC and TASKPRED fields are named as unavailable');
}
eq(columnGroups('predecessors').map(g => g.group), PRED_GROUPS, 'predecessor groups follow the P6 catalogue');
eq(columnGroups('successors').map(g => g.group), PRED_GROUPS, 'successor groups follow the P6 catalogue');
eq(GRIDS.predecessors.defaults, ['actId', 'actName', 'type', 'lag', 'status', 'primaryRes'], 'predecessor default columns');
eq(GRIDS.successors.defaults, ['actId', 'actName', 'type', 'lag', 'status', 'resName'], 'successor default columns (Resource Name, not Primary Resource)');
eq(GRIDS.relationships.defaults, ['projId', 'wbs', 'actId', 'actName', 'type', 'lag', 'status', 'primaryRes'], 'relationships columns');
ok(GRIDS.predecessors.editColumn === false && GRIDS.successors.editColumn === true, 'Edit Column is greyed on predecessors and enabled on successors');
{
  const mem = {};
  const prefs = { get: (k, d) => (k in mem ? mem[k] : d), set: (k, v) => { mem[k] = v; } };
  eq(loadGridColumns(prefs, 'predecessors'), GRIDS.predecessors.defaults, 'no saved choice: the P6 default');
  saveGridColumns(prefs, 'predecessors', ['actId', 'freeFloat', 'cstrDate', 'nope']);
  eq(loadGridColumns(prefs, 'predecessors'), ['actId', 'freeFloat'], 'saved choice drops unknown and not-available columns, keeps Relationship Free Float');
  eq(chosenColumns([], 'resources')[0], 'rsrcName', 'resources open on Resource ID Name');
  saveGridColumns(prefs, 'predecessors', ['actId', 'lag']);
  const menu = chooserFor('pred', prefs);
  eq(menu.selected, ['actId', 'lag'], 'the column menu opens the stored predecessor selection');
  ok(menu.catalogue.some(c => c.field === 'type' && c.caption === 'Relationship Type') && !menu.catalogue.some(c => c.field === 'relType'), 'the column menu lists the real predecessor catalogue');
  eq(chooserFor('assign', null).defaults, GRIDS.resources.defaults, 'Assignments opens on the resource catalogue');
  ok(chooserFor('relationships', prefs) == null, 'Relationships keeps a column menu on each pane');
}

console.log('— assignments —');
{
  const project = {
    name: 'A', key: 'A', defaultCal: 'std',
    calendars: { std: E.makeCalendar('std', 'Std', [1, 1, 1, 1, 1, 0, 0], 0, 40) },
    resources: [{ id: 'LAB', name: 'Labour', cap: 4, type: 'RT_Labor', role: '7' }, { id: 'CRN', name: 'Crane', cap: 1, type: 'RT_Equip', role: '8' }],
    roles: [{ id: '7', name: 'Fitter' }, { id: '8', name: 'Operator' }],
    activities: [
      { id: 'A1', name: 'Dig', dur: 5, preds: [], req: { LAB: 2 }, cal: 'std' },
      { id: 'A2', name: 'Pour', dur: 4, preds: [{ id: 'A1', type: 'FS', lag: 0 }], req: {}, cal: 'std' },
    ],
  };
  const before = JSON.stringify(project.activities.map(a => a.req));
  const shadowed = shadowAsg(project);
  eq(shadowed.activities.map(a => a.req), JSON.parse(before), 'shadowing a.req as assignments does not change a.req');
  const c0 = E.solveCPM(project), c1 = E.solveCPM(shadowed);
  ok(c0.makespan === c1.makespan, 'the CPM finish is the same after the shadow (' + c0.makespan + ')');

  let r = assignResource(project, 'A2', 'LAB');
  ok(r.project.activities.find(a => a.id === 'A2').asg.length === 1 && r.project.activities.find(a => a.id === 'A2').req.LAB === 1, 'Assign adds one row at units 1 and a.req follows');
  r = assignResource(r.project, 'A2', 'LAB');
  const two = r.project.activities.find(a => a.id === 'A2');
  ok(two.asg.length === 2 && two.asg[0].rsrc === 'LAB' && two.asg[1].rsrc === 'LAB' && two.req.LAB === 2, 'two assignments of one resource are two rows; a.req is their sum');
  r = setPrimary(r.project, 'A2', 'LAB', true);
  ok(r.project.activities.find(a => a.id === 'A2').primary === 'LAB', 'primary is the resource id');
  r = setPrimary(r.project, 'A2', 'CRN', true);
  ok(r.project.activities.find(a => a.id === 'A2').primary === 'CRN', 'ticking another resource replaces the primary');
  const rows = assignmentRows(r.project, r.project.activities.find(a => a.id === 'A2'), null);
  ok(rows.every(x => x.primary === false), 'rows of LAB are not primary once CRN is');
  r = setPrimary(r.project, 'A2', 'LAB', true);
  ok(assignmentRows(r.project, r.project.activities.find(a => a.id === 'A2'), null).every(x => x.primary), 'both rows of the primary resource show the checkbox');
  r = setAssignment(r.project, 'A2', 0, { unitsPerDay: 3, lag: 2 });
  const edited = r.project.activities.find(a => a.id === 'A2');
  ok(edited.asg[0].unitsPerDay === 3 && edited.asg[0].lag === 2 && edited.req.LAB === 4, 'units and lag edit; a.req is 3 + 1');
  const view = assignmentRows(r.project, edited, { ES: { A2: 10 }, EF: { A2: 14 } });
  ok(view[0].budgeted === 3 * 4 && view[0].start === 12 && view[0].remaining === view[0].budgeted, 'budgeted = units x duration; start = activity start + lag');
  r = addRole(r.project, 'A2', '7');
  const roleRow = r.project.activities.find(a => a.id === 'A2').asg.at(-1);
  ok(roleRow.role === '7' && !roleRow.rsrc && r.project.activities.find(a => a.id === 'A2').req.LAB === 4, 'Add Role adds a role-only row and does not change a.req');
  ok(assignmentRows(r.project, r.project.activities.find(a => a.id === 'A2'), null).at(-1).rsrcName === 'Fitter', 'the resource cell of a role row shows the role');
  const idx = r.project.activities.find(a => a.id === 'A2').asg.length - 1;
  const denied = assignByRole(r.project, 'A2', idx, 'CRN');
  ok(denied.error && !denied.project, 'Assign by Role refuses a resource that does not hold the role');
  r = assignByRole(r.project, 'A2', idx, 'LAB');
  ok(r.project.activities.find(a => a.id === 'A2').asg[idx].rsrc === 'LAB', 'Assign by Role fills the resource');
  r = removeAssignment(r.project, 'A2', 1);
  ok(r.project.activities.find(a => a.id === 'A2').asg.length === 2 && r.project.activities.find(a => a.id === 'A2').req.LAB === 11, 'Remove drops one row (3 + the role row kept at 8 per day)');
  eq(resourceChoices(project, { q: 'cr', display: 'nonlabor' }).map(x => x.id), ['CRN'], 'search and the display filter match id and type');
  eq(resourcesForRole(project, '7').map(x => x.id), ['LAB'], 'role picker lists only resources with that role');
  const bad = setAssignment(project, 'A2', 0, { lag: 'x' });
  ok(bad.error && !bad.project, 'a lag that is not a number is refused');
}

console.log('— built-in projects keep a.req —');
for (const [name, build] of [['construction', E.buildConstruction], ['j30', E.buildJ30], ['drag', E.buildDragFig1]]) {
  const p = build();
  const req = JSON.stringify(p.activities.map(a => a.req));
  const raw = JSON.stringify(p.activities.map(a => a.reqRaw || null));
  const s = shadowAsg(p);
  ok(JSON.stringify(s.activities.map(a => a.req)) === req && JSON.stringify(s.activities.map(a => a.reqRaw || null)) === raw, name + ': a.req and a.reqRaw survive the assignment shadow');
}
{
  const d = deriveDemand([{ rsrc: 'V', unitsPerDay: 0.5, actual: 1 }, { rsrc: 'V', unitsPerDay: 0.25, actual: 0 }, { rsrc: 'L', unitsPerDay: 1, actual: 0 }]);
  eq(d.req, { V: 1, L: 1 }, 'fractional units round the way the import always has');
  eq(d.reqRaw, { V: 0.75 }, 'the raw sum stays on reqRaw');
  ok(d.frac === 1, 'one resource counted as fractional');
}

console.log('— links —');
{
  let project = {
    name: 'L', key: 'L', defaultCal: 'std',
    calendars: { std: E.makeCalendar('std', 'Std', [1, 1, 1, 1, 1, 0, 0], 0, 40) },
    resources: [{ id: 'LAB', name: 'Labour', cap: 2, type: 'RT_Labor' }],
    activities: [
      { id: 'B', name: 'Second', dur: 3, preds: [{ id: 'A', type: 'FS', lag: 1 }], req: {}, cal: 'std', wbs: 'W / B' },
      { id: 'A', name: 'First', dur: 4, preds: [], req: { LAB: 1 }, primary: 'LAB', cal: 'std', wbs: 'W / A' },
      { id: 'C', name: 'Third', dur: 2, preds: [{ id: 'B', type: 'SS', lag: 0 }], req: { LAB: 1 }, cal: 'std', wbs: 'W / A' },
    ],
  };
  const preds = linkRows(project, 'B', 'pred', null);
  eq(preds.map(r => r.actId), ['A'], 'predecessors sorted by activity id');
  ok(preds[0].type === 'FS' && preds[0].lag === 1 && preds[0].primaryRes === 'Labour' && preds[0].status === 'Not Started', 'predecessor columns: type, lag, primary resource, P6 status');
  const succs = linkRows(project, 'A', 'succ', null);
  eq(succs.map(r => [r.actId, r.resName]), [['B', '']], 'successors show Resource Name (empty when the successor has no resource)');
  ok(linkRows(project, 'B', 'succ', null)[0].resName === 'Labour', 'Resource Name is the successor primary, else the first resource');
  let r = editRelation(project, 'A', 'B', 'FS', { type: 'SS', lag: 2 });
  ok(r.project && !r.error, 'type and lag edit');
  const edited = r.project.activities.find(a => a.id === 'B').preds[0];
  ok(edited.type === 'SS' && edited.lag === 2, 'FS became SS with lag 2');
  project = r.project;
  const loop = assignRelation(project, 'B', 'A');
  ok(loop.error && /cycle|Self link/i.test(loop.error) && !loop.project, 'a loop is refused with the link editor message: ' + (loop.error || ''));
  r = assignRelation(project, 'A', 'C');
  ok(r.project.activities.find(a => a.id === 'C').preds.some(p => p.id === 'A' && (p.type || 'FS') === 'FS'), 'Assign adds an FS 0 link');
  project = r.project;
  const before = project.activities.find(a => a.id === 'C').preds.length;
  r = removeRelation(project, 'B', 'C', 'SS');
  ok(r.project.activities.find(a => a.id === 'C').preds.length === before - 1 && !r.project.activities.find(a => a.id === 'C').preds.some(p => p.id === 'B'), 'Remove drops the selected link');
  const groups = assignGroups(project, { q: 'fir' });
  ok(groups.length === 1 && groups[0].wbs === 'W / A' && groups[0].rows[0].id === 'A', 'assign list groups by WBS and searches id and name');
  const flags = linkFlags(project, E.solveCPM(project));
  ok(flags.driving.has('A>B') || flags.driving.has('A>C'), 'driving is computed from the CPM');
  ok(p6Status(project, { ...project.activities[0], status: 'Complete' }) === 'Completed', 'P6 status word Completed');
}

console.log('— TASKRSRC —');
{
  const table = (name, fields, rows) => ['%T\t' + name, '%F\t' + fields.join('\t'), ...rows.map(r => '%R\t' + fields.map(f => r[f] ?? '').join('\t'))].join('\r\n');
  const base = mkXer({ projects: [{ id: 1, name: 'MAIN', flag: 'Y', tasks: [{ id: 101, code: 'A', h: 16, name: 'Dig' }, { id: 102, code: 'B', h: 16, name: 'Pour' }] }], links: [[102, 101, 'FS', 0]] });
  const text = base.replace(/\r\n%E$/, '\r\n' + [
    table('RSRC', ['rsrc_id', 'rsrc_short_name', 'rsrc_name', 'rsrc_type', 'role_id', 'clndr_id'], [
      { rsrc_id: 1, rsrc_short_name: 'LAB', rsrc_name: 'Labour', rsrc_type: 'RT_Labor', role_id: 7, clndr_id: 1 },
      { rsrc_id: 2, rsrc_short_name: 'SPARE', rsrc_name: 'Spare', rsrc_type: 'RT_Labor', role_id: 8, clndr_id: 1 },
    ]),
    table('ROLES', ['role_id', 'role_short_name', 'role_name'], [{ role_id: 7, role_short_name: 'FIT', role_name: 'Fitter' }, { role_id: 8, role_short_name: 'OP', role_name: 'Operator' }]),
    table('TASKRSRC', ['taskrsrc_id', 'task_id', 'proj_id', 'rsrc_id', 'role_id', 'target_qty_per_hr', 'target_qty', 'act_reg_qty'], [
      { taskrsrc_id: 1, task_id: 101, proj_id: 1, rsrc_id: 1, role_id: 7, target_qty_per_hr: 1, target_qty: 16, act_reg_qty: 0 },
      { taskrsrc_id: 2, task_id: 101, proj_id: 1, rsrc_id: 1, role_id: 8, target_qty_per_hr: 1, target_qty: 16, act_reg_qty: 0 },
      { taskrsrc_id: 3, task_id: 102, proj_id: 1, rsrc_id: 1, role_id: 7, target_qty_per_hr: 0.5, target_qty: 8, act_reg_qty: 2 },
      { taskrsrc_id: 4, task_id: 102, proj_id: 1, rsrc_id: '', role_id: 7, target_qty_per_hr: 0, target_qty: 0, act_reg_qty: 0 },
    ]),
  ].join('\r\n') + '\r\n%E');
  const { project, meta } = xerToProject(text);
  const A = project.activities.find(a => a.id === 'A'), B = project.activities.find(a => a.id === 'B');
  ok(A.asg && A.asg.length === 2 && A.asg[0].role === '7' && A.asg[1].role === '8', 'two TASKRSRC rows of one resource import as two assignments');
  ok(A.req.LAB === 2 && !A.reqRaw, 'a.req is the rounded sum, same as the old import');
  ok(B.req.LAB === 1 && B.reqRaw && B.reqRaw.LAB === 0.5, 'a fractional assignment still lands on a.reqRaw');
  ok(B.asg.some(g => !g.rsrc && g.role === '7'), 'a role-only TASKRSRC row is kept');
  ok(project.roles && project.roles.some(r => r.name === 'Fitter'), 'ROLES imports onto the project');
  ok(project.resources.find(r => r.id === 'LAB').role === '7', 'the resource keeps its role id');
  const out = projectToXER(project, E.solveCPM(project), { start: meta.day0, source: text, taskIdMap: meta.taskIdMap });
  const back = xerToProject(out);
  const Ab = back.project.activities.find(a => a.id === 'A');
  const Bb = back.project.activities.find(a => a.id === 'B');
  ok(Ab.asg.length === 2 && Ab.req.LAB === 2, 'export writes both rows back; the reimport sum is unchanged');
  ok(Ab.asg.map(g => g.role).sort().join() === '7,8', 'role_id round-trips on the assignments');
  ok(Bb.reqRaw && Bb.reqRaw.LAB === 0.5, 'the fractional rate round-trips');
  ok(Bb.asg.some(g => !g.rsrc && g.role === '7'), 'a role-only row round-trips');
  const px = parseXER(out);
  const rows = px.tables.RSRC ? px.tables.RSRC.rows : [];
  const spare = rows.find(r => r.rsrc_short_name === 'SPARE');
  ok(spare && String(spare.role_id) === '8', 'an unused resource keeps role_id on export (got ' + (spare ? spare.role_id : 'missing') + ')');
  ok(rows.some(r => r.rsrc_short_name === 'LAB' && String(r.role_id) === '7'), 'the assigned resource keeps role_id');
  const roleRows = px.tables.ROLES ? px.tables.ROLES.rows : [];
  const pointed = rows.concat(px.tables.TASKRSRC ? px.tables.TASKRSRC.rows : []);
  ok(roleRows.some(r => String(r.role_id) === '7') && roleRows.some(r => String(r.role_id) === '8'), 'export writes the ROLE rows the ids point to');
  ok(pointed.every(r => !r.role_id || roleRows.some(role => String(role.role_id) === String(r.role_id))), 'every role_id has a ROLE row');
}
{
  const p = E.buildConstruction();
  const rid = p.resources[0].id;
  p.roles = [{ id: '7', code: 'FIT', name: 'Fitter' }];
  p.resources = p.resources.map((r, i) => ({ ...r, role: i === 0 ? '7' : '99' }));
  p.activities[0].asg = [{ rsrc: rid, role: '7', unitsPerDay: 1, actual: 0 }, { rsrc: '', role: '99', unitsPerDay: 0, actual: 0 }];
  const px = parseXER(projectToXER(p, E.solveCPM(p), { start: '2024-07-15' }));
  const roles = px.tables.ROLES ? px.tables.ROLES.rows : [];
  const taskRows = px.tables.TASKRSRC ? px.tables.TASKRSRC.rows : [];
  ok(roles.some(r => String(r.role_id) === '7' && r.role_name === 'Fitter'), 'a project with no source file still writes ROLE');
  ok((px.tables.RSRC ? px.tables.RSRC.rows : []).some(r => String(r.role_id) === '7'), 'the resource role_id points at that ROLE');
  ok(!((px.tables.RSRC ? px.tables.RSRC.rows : []).concat(taskRows)).some(r => String(r.role_id) === '99'), 'a role_id with no ROLE row is cleared');
}
{
  const src = fs.readFileSync(new URL('../src/io/xer.js', import.meta.url), 'utf8');
  ok(!src.includes('workspace/'), 'xer.js does not import workspace');
}

console.log(fail ? '\n' + fail + ' FAILED' : '\nall passed');
process.exit(fail ? 1 : 0);
