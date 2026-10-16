// Wave D / access rights on top of the user x WBS x field-group model (logic/access.js): per-table rights (Full | Edit existing | From reference books | View only),
// per-object rights, the Document users summary. Hand-computed on demoOrg (u1 Ana admin, u2 Ben planner, u3 Chen viewer, u4 Dewi planner).
// Rules only LIMIT: a rule never lifts a role or a node grant. With no rule set every answer is the one the model gave before.  Usage: node scripts/test-access-rules.mjs
import assert from 'node:assert/strict';
import * as AC from '../src/workspace/logic/access.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const project = { name: 'P', activities: [{ id: 'A1', wbs: 'Envelope' }, { id: 'A2', wbs: 'Internals & MEP' }] };
const base = AC.demoOrg();
const set = (o, r, by = 'u1') => { const x = AC.setTableRight(o, r, by); assert.ok(x.ok, x.error); return x.org; };
const setO = (o, r, by = 'u1') => { const x = AC.setObjectRight(o, r, by); assert.ok(x.ok, x.error); return x.org; };

// ---- no rule: nothing changes
ok(!('tableRights' in base) && !('objectRights' in base), 'a plain organisation carries no rule');
eq(AC.tableAllows(base, 'u2', 'activities', 'add'), { ok: true }, 'no rule: allowed (the role is checked where it always was)');
eq(AC.checkAccess(base, 'u2', project, { activityId: 'A1', group: 'schedule', write: true }), { ok: true, level: 'write', node: 'Envelope' }, 'checkAccess is the old answer without rules');
eq(AC.tableRightOf(base, 'u2', 'activities'), 'full', 'default right is Full');

// ---- table rights
let o = set(base, { user: 'u2', table: 'activities', right: 'edit' });
eq(AC.tableRightOf(o, 'u2', 'activities'), 'edit', 'Edit existing');
eq([AC.tableAllows(o, 'u2', 'activities', 'edit').ok, AC.tableAllows(o, 'u2', 'activities', 'add').ok, AC.tableAllows(o, 'u2', 'activities', 'delete').ok], [true, false, false], 'Edit existing: change yes, add and delete no');
eq(AC.tableAllows(o, 'u2', 'activities', 'add').status, 403, 'refusal is 403');
eq(AC.tableRightOf(o, 'u2', 'resources'), 'full', 'another table keeps Full');
eq(AC.tableRightOf(o, 'u4', 'activities'), 'full', 'another user keeps Full');
o = set(o, { user: 'u2', table: 'activities', right: 'ref' });
eq([AC.tableAllows(o, 'u2', 'activities', 'editRef').ok, AC.tableAllows(o, 'u2', 'activities', 'edit').ok], [true, false], 'From reference books: only a value picked from a book');
o = set(o, { user: 'u2', table: 'activities', right: 'view' });
eq([AC.tableAllows(o, 'u2', 'activities', 'editRef').ok, AC.tableAllows(o, 'u2', 'activities', 'read').ok], [false, true], 'View only: read yes, every write no');
eq(AC.tableRightOf(o, 'u2', 'activities'), 'view', 'a later rule for the same user and table replaces the earlier');
eq(o.tableRights.length, 1, 'one rule per user and table');
// a rule never lifts the role
const lifted = set(base, { user: 'u3', table: 'activities', right: 'full' });
eq(AC.tableRightOf(lifted, 'u3', 'activities'), 'view', 'a viewer with Full on a table is still view only');
ok(!AC.tableAllows(lifted, 'u3', 'activities', 'edit').ok, 'and cannot edit');
// all tables, group rule
o = set(base, { user: '*', table: '*', right: 'view' });
eq(AC.tableRightOf(o, 'u2', 'resources'), 'view', 'user * and table *: everybody, every table');
o = set(o, { user: 'u2', table: 'resources', right: 'full' });
eq([AC.tableRightOf(o, 'u2', 'resources'), AC.tableRightOf(o, 'u2', 'calendars'), AC.tableRightOf(o, 'u4', 'resources')], ['full', 'view', 'view'], 'the more specific rule beats *');
// user group
let gorg = AC.setGroup(base, { id: 'g:plan', name: 'plan', members: ['u2', 'u4'] }, 'u1').org;
gorg = set(gorg, { user: 'g:plan', table: 'links', right: 'edit' });
eq([AC.tableRightOf(gorg, 'u2', 'links'), AC.tableRightOf(gorg, 'u4', 'links'), AC.tableRightOf(gorg, 'u1', 'links')], ['edit', 'edit', 'full'], 'a group rule applies to its members');
gorg = set(gorg, { user: 'u4', table: 'links', right: 'full' });
eq(AC.tableRightOf(gorg, 'u4', 'links'), 'full', 'a rule of the person beats the group rule');
// admin only, validation, audit
eq(AC.setTableRight(base, { user: 'u2', table: 'activities', right: 'view' }, 'u2').status, 403, 'only an admin sets table rights');
eq(AC.setTableRight(base, { user: 'zz', table: 'activities', right: 'view' }, 'u1').status, 404, 'unknown user');
eq(AC.setTableRight(base, { user: 'u2', table: 'nope', right: 'view' }, 'u1').status, 400, 'unknown table');
eq(AC.setTableRight(base, { user: 'u2', table: 'activities', right: 'some' }, 'u1').status, 400, 'unknown right');
eq(set(base, { user: 'u2', table: 'activities', right: 'view' }).audit.slice(-1)[0].action, 'table-right', 'one audit row');
o = set(base, { user: 'u2', table: 'activities', right: 'view' });
const cleared = AC.clearTableRight(o, { user: 'u2', table: 'activities' }, 'u1').org;
ok(!('tableRights' in cleared), 'clearing the last rule removes the key: the organisation is as before');
eq(AC.clearTableRight(o, { user: 'u2', table: 'activities' }, 'u2').status, 403, 'only an admin clears');

// ---- object rights (limit a node grant to one object)
let ob = setO(base, { user: 'u2', kind: 'activity', id: 'A1', level: 'read' });
eq(AC.checkAccess(ob, 'u2', project, { activityId: 'A1', group: 'schedule', write: true }).status, 403, 'object read: write refused');
eq(AC.checkAccess(ob, 'u2', project, { activityId: 'A1', group: 'schedule' }).ok, true, 'object read: read allowed');
eq(AC.checkAccess(ob, 'u2', project, { activityId: 'A2', group: 'schedule', write: true }).ok, true, 'other activity untouched');
ob = setO(base, { user: 'u2', kind: 'activity', id: 'A1', level: 'none' });
eq(AC.checkAccess(ob, 'u2', project, { activityId: 'A1', group: 'schedule' }).status, 404, 'object none: hidden (404)');
ok(AC.hiddenFor(ob, 'u2', project)('A1') && !AC.hiddenFor(ob, 'u2', project)('A2'), 'a script token naming a hidden object is hidden');
ob = setO(base, { user: 'u2', kind: 'activity', id: 'A1', level: 'write' });
eq(AC.checkAccess(AC.setGrant(ob, { user: 'u2', node: 'Envelope', group: '*', level: 'read' }, 'u1').org, 'u2', project, { activityId: 'A1', group: 'schedule', write: true }).status, 403, 'an object rule write does not lift a node grant of read');
eq(AC.objectLevel(ob, 'u2', 'activity', 'A1'), 'write', 'objectLevel reads the rule');
eq(AC.objectLevel(base, 'u2', 'activity', 'A1'), null, 'no rule: null');
eq(AC.setObjectRight(base, { user: 'u2', kind: 'wall', id: 'x', level: 'read' }, 'u1').status, 400, 'unknown kind');
eq(AC.setObjectRight(base, { user: 'u2', kind: 'activity', id: 'A1', level: 'read' }, 'u3').status, 403, 'only an admin sets object rights');
eq(AC.setObjectRight(base, { user: 'u2', kind: 'activity', id: '', level: 'read' }, 'u1').status, 400, 'an object is named');
ok(!('objectRights' in AC.clearObjectRight(ob, { user: 'u2', kind: 'activity', id: 'A1' }, 'u1').org), 'clearing the last object rule removes the key');

// ---- the script guard and the returned-row check use both
const t1 = set(base, { user: 'u2', table: 'activities', right: 'view' });
const guard = AC.guardFor(t1, 'u2', project);
eq(guard({ name: 'SM_SETDUR', effect: 'write' }, { pos: ['A1'] }).status, 403, 'a script edit on a view-only table is refused');
eq(AC.guardFor(base, 'u2', project)({ name: 'SM_SETDUR', effect: 'write' }, { pos: ['A1'] }), null, 'no rule: the guard passes as before');
eq(AC.guardFor(set(base, { user: 'u2', table: 'assignments', right: 'view' }), 'u2', project)({ name: 'SM_SETDUR', effect: 'write' }, { pos: ['A1'] }), null, 'a rule on another table does not touch SM_SETDUR');
eq(AC.guardFor(set(base, { user: 'u2', table: 'assignments', right: 'view' }), 'u2', project)({ name: 'SM_SETDEMAND', effect: 'write' }, { pos: ['A1'] }).status, 403, 'SM_SETDEMAND is a write to the assignments table');
const rowOk = (org, row) => AC.rowRightOk(org, 'u2', row);
eq([rowOk(base, { kind: 'added', id: 'A9' }), rowOk(base, { kind: 'changed', id: 'A1' })], [true, true], 'no rule: every returned row passes');
const e1 = set(base, { user: 'u2', table: 'activities', right: 'edit' });
eq([rowOk(e1, { kind: 'changed', id: 'A1' }), rowOk(e1, { kind: 'added', id: 'A9' }), rowOk(e1, { kind: 'removed', id: 'A1' })], [true, false, false], 'Edit existing: a returned change passes, an added or removed activity does not');
eq([rowOk(set(base, { user: 'u2', table: 'links', right: 'edit' }, 'u1'), { kind: 'link+', id: 'A1' }), rowOk(set(base, { user: 'u2', table: 'links', right: 'edit' }, 'u1'), { kind: 'link-', id: 'A1' })], [false, false], 'links are their own table');
eq(rowOk(setO(base, { user: 'u2', kind: 'activity', id: 'A1', level: 'read' }), { kind: 'changed', id: 'A1' }), false, 'a read-only object refuses a returned change');

// ---- Document users
const du = AC.documentUsers(AC.setGroup(setO(set(base, { user: 'u2', table: 'activities', right: 'edit' }), { user: 'u2', kind: 'activity', id: 'A1', level: 'read' }), { id: 'g:plan', name: 'plan', members: ['u2'] }, 'u1').org);
const ben = du.find(r => r.id === 'u2');
eq([ben.name, ben.role, ben.tables.activities, ben.tables.resources, ben.objects, ben.groups], ['Ben Okoro', 'planner', 'edit', 'full', 1, ['plan']], 'Document users: role, a right per table, object rules, groups');
eq(du.find(r => r.id === 'u3').tables.activities, 'view', 'a viewer is view only on every table');
eq(du.length, 5, 'every user is listed');


// ---- help cross-check (Access rights properties): five table rights, calendars by table only, the Administrator is fixed
eq(AC.TABLE_RIGHTS, ['full', 'edit', 'refonly', 'ref', 'view'], 'the five table rights of the help');
{
  const ops = (right) => { const x = set(base, { user: 'u2', table: 'links', right }); return ['read', 'editRef', 'addRef', 'deleteRef', 'edit', 'add', 'delete'].map(op => AC.tableAllows(x, 'u2', 'links', op).ok); };
  eq(ops('refonly'), [true, true, true, true, false, false, false], 'Only from corporate reference books: add, delete and edit through them, nothing by hand');
  eq(ops('ref'), [true, true, false, false, false, false, false], 'Edit rows only from corporate reference books: edit through them, no add or delete');
  eq(ops('view'), [true, false, false, false, false, false, false], 'View only: read');
  eq(ops('edit'), [true, true, true, true, true, false, false], 'Edit existing rows only: edit, no add or delete by hand');
  const lim = set(base, { user: 'u1', table: 'activities', right: 'view' });
  eq([AC.tableRightOf(lim, 'u1', 'activities'), AC.tableAllows(lim, 'u1', 'activities', 'add').ok], ['full', true], 'a rule never limits the Administrator');
  const x = AC.setObjectRight(base, { user: 'u2', kind: 'calendar', id: 'C1', level: 'none' }, 'u1');
  ok(!x.ok && x.status === 400, 'a calendar has a table right only: no object rule');
  const hid = setO(base, { user: 'u1', kind: 'activity', id: 'A1', level: 'none' });
  eq(AC.objectLevel(hid, 'u1', 'activity', 'A1'), null, 'an object rule does not apply to the Administrator');
}

console.log(n + ' checks passed');
