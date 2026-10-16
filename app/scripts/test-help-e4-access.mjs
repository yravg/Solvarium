// Wave E4 / Access rights 621-623: the interactive table (tableEngine editCell / buildRows) obeys table and object rights of the acting user (ctx.by).
// Rules only LIMIT: without ctx.by or without rules the answers are the old ones; the Administrator is never limited. Hand-computed on demoOrg (u1 Ana admin, u2 Ben planner, u3 Chen viewer).
// Usage: node scripts/test-help-e4-access.mjs
import assert from 'node:assert/strict';
import * as AC from '../src/workspace/logic/access.js';
import { editCell, buildRows } from '../src/workspace/logic/tableEngine.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const mk = (org) => ({ name: 'P', calendars: { std: {} }, activities: [{ id: 'A1', name: 'One', dur: 3, preds: [], wbs: 'Envelope' }, { id: 'A2', name: 'Two', dur: 2, preds: [{ id: 'A1', type: 'FS', lag: 0 }], wbs: 'Internals & MEP' }], resources: [{ id: 'R1', name: 'Crew', cap: 2, rate: 5 }], ext: org ? { F74: { org } } : {} });
const set = (o, r) => { const x = AC.setTableRight(o, r, 'u1'); assert.ok(x.ok, x.error); return x.org; };
const setO = (o, r) => { const x = AC.setObjectRight(o, r, 'u1'); assert.ok(x.ok, x.error); return x.org; };
const base = AC.demoOrg();

// no rule, or nobody chosen: the old behaviour
eq(editCell('activities', mk(base), 'A1', 'name', 'Renamed', { by: 'u2' }).error, '', 'no rule: Ben edits');
let o = set(base, { user: 'u2', table: 'activities', right: 'view' });
eq(editCell('activities', mk(o), 'A1', 'name', 'Renamed', {}).error, '', 'nobody chosen: the role-only path is unchanged');
ok(editCell('activities', mk(o), 'A1', 'name', 'Renamed', { by: 'u2' }).error !== '', 'View only: Ben cannot edit an activity');
eq(editCell('activities', mk(o), 'A1', 'name', 'Renamed', { by: 'u1' }).error, '', 'the Administrator is never limited');
eq(editCell('activities', mk(o), 'A1', 'name', 'Renamed', { by: 'u4' }).error, '', 'another user keeps Full');
eq(editCell('resources', mk(o), 'R1', 'cap', '3', { by: 'u2' }).error, '', 'another table keeps Full');

// Edit existing rows only still edits
o = set(base, { user: 'u2', table: 'activities', right: 'edit' });
eq(editCell('activities', mk(o), 'A1', 'name', 'Renamed', { by: 'u2' }).error, '', 'Edit existing rows only: a change is allowed');

// From reference books: typing a value is refused
o = set(base, { user: 'u2', table: 'resources', right: 'ref' });
ok(/reference/i.test(editCell('resources', mk(o), 'R1', 'cap', '3', { by: 'u2' }).error), 'Edit rows only from reference books: a typed value is refused and says why');

// links and assignments follow their own table
o = set(base, { user: 'u2', table: 'links', right: 'view' });
ok(editCell('links', mk(o), 'A2<A1:FS', 'lag', '2', { by: 'u2' }).error !== '', 'links table View only');
eq(editCell('activities', mk(o), 'A2', 'name', 'x', { by: 'u2' }).error, '', 'the activities table is not touched by a links rule');

// object rights: read refuses edit, none hides
o = setO(base, { user: 'u2', kind: 'activity', id: 'A1', level: 'read' });
ok(editCell('activities', mk(o), 'A1', 'name', 'x', { by: 'u2' }).error !== '', 'View only on one activity');
eq(editCell('activities', mk(o), 'A2', 'name', 'x', { by: 'u2' }).error, '', 'the other activity is free');
o = setO(base, { user: 'u2', kind: 'activity', id: 'A2', level: 'read' });
ok(editCell('links', mk(o), 'A2<A1:FS', 'lag', '2', { by: 'u2' }).error !== '', 'a link row follows its successor activity');
o = setO(base, { user: 'u2', kind: 'activity', id: 'A1', level: 'none' });
eq(buildRows('activities', mk(o), {}, { by: 'u2' }).filter(r => r.kind === 'row').map(r => r.row.id), ['A2'], 'Hide: the row is gone for Ben');
eq(buildRows('activities', mk(o), {}, { by: 'u1' }).filter(r => r.kind === 'row').map(r => r.row.id), ['A1', 'A2'], 'the Administrator still sees both');
eq(buildRows('activities', mk(o), {}, {}).filter(r => r.kind === 'row').length, 2, 'nobody chosen: both rows (old behaviour)');
o = setO(base, { user: 'u2', kind: 'resource', id: 'R1', level: 'read' });
ok(editCell('resources', mk(o), 'R1', 'cap', '3', { by: 'u2' }).error !== '', 'View only on one resource');

console.log('help-e4-access: ' + n + ' checks passed');
