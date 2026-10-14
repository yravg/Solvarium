// W-14 remainder: material sets and users as table views of F09 (tableEngine.js 'materialSets' and 'users'), next to the cost components, centres and materials of test-cost-tables.
// Spider statement followed (PRD APP-009, the table-first window): every object family is a table like the activity table.
// ASSUMED (no Spider source): the cost of a set is the sum of the planned cost of its materials; addresses and notes of the users table show to an admin only (as the F74 window does);
// the acting user of a users-table edit is the user chosen in F74 (ctx.by); every edit goes through access.js (admin check, validation, one audit row).
// Every number is hand-computed: CEM 3 t at 90 = 270 (test-cost-tables), SAN 5 t at 20 = 100, so the set CEM + SAN costs 370.
// Usage: node scripts/test-table-objects.mjs
import * as E from '../src/engine/engine.js';
import * as TE from '../src/workspace/logic/tableEngine.js';
import * as C from '../src/workspace/logic/costModel.js';
import * as M from '../src/workspace/logic/materials.js';
import * as A from '../src/workspace/logic/access.js';
import { makeCtx } from '../src/workspace/logic/ctx.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => { const x = JSON.stringify(a), y = JSON.stringify(b); ok(x === y, `${m}${x === y ? '' : `  [got ${x}, want ${y}]`}`); };
const t = (name, fn) => { console.log(name); try { fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 5).join(' | ')); } };

const DAY0 = Date.UTC(2024, 6, 15);
const tctx = (p, by) => ({ E, cpm: E.solveCPM(p), day0: DAY0, unit: 'wd', by });
const rowsOf = (view, p, by) => TE.rowsOf(view, p, tctx(p, by));
const cell = (view, p, rowId, key, by) => { const c = tctx(p, by), f = TE.catalog(view, p, c).find(x => x.key === key), r = TE.rowsOf(view, p, c).find(x => x.id === rowId); return f && r ? TE.valueOf(f, r, {}) : undefined; };
const edit = (view, p, rowId, key, text, by) => TE.editCell(view, p, rowId, key, text, tctx(p, by));

function withMats() {
  const p0 = E.buildConstruction();
  let m = M.emptyMaterials();
  const c = M.addMaterial(m, { code: 'CEM', name: 'Cement', unit: 't', price: 90 }); m = c.model;
  const s = M.addMaterial(m, { code: 'SAN', name: 'Sand', unit: 't', price: 20 }); m = s.model;
  m = M.addEntry(m, { mat: c.id, kind: 'activity', obj: 'A4', mode: 'fixed', qty: 3, timing: 'even' }).model;
  m = M.addEntry(m, { mat: s.id, kind: 'activity', obj: 'A5', mode: 'fixed', qty: 5, timing: 'even' }).model;
  const mix = M.sets.add(m, { code: 'MIX', name: 'Concrete mix' }); m = mix.model;
  m = M.setMember(m, 'sets', mix.id, c.id, true); m = M.setMember(m, 'sets', mix.id, s.id, true);
  const emp = M.sets.add(m, { code: 'EMP', name: 'Empty set' }); m = emp.model;
  return { p: { ...p0, ext: { F32: C.houseAModel(), F59: m } }, mix: mix.id, emp: emp.id };
}

t('W-14 material sets are a view: one row per set, members by code, summed cost', () => {
  const { p, mix, emp } = withMats();
  ok(TE.VIEWS.includes('materialSets') && TE.DEFAULT_COLS.materialSets.length === 6, 'view and default columns registered');
  eq(rowsOf('materialSets', p).map(r => r.id), [mix, emp], 'two sets in model order');
  eq(['code', 'name', 'members', 'count'].map(k => cell('materialSets', p, mix, k)), ['MIX', 'Concrete mix', 'CEM, SAN', 2], 'master data and members by code');
  eq(cell('materialSets', p, mix, 'cost'), 370, 'cost = CEM 3 x 90 + SAN 5 x 20 = 370');
  eq([cell('materialSets', p, emp, 'count'), cell('materialSets', p, emp, 'cost')], [0, 0], 'an empty set has 0 members and 0 cost');
  eq(rowsOf('materialSets', E.buildConstruction()), [], 'a project with no materials has no rows');
});
t('W-14 material set edits follow the F59 model rules', () => {
  const { p, mix } = withMats();
  const r = edit('materialSets', p, mix, 'name', 'Mix 25');
  eq([r.error, cell('materialSets', r.project, mix, 'name')], ['', 'Mix 25'], 'name edited');
  eq(edit('materialSets', p, mix, 'code', 'emp').error, 'Code emp is already used by another set.', 'a duplicate code is refused, case-insensitive');
  eq(cell('materialSets', edit('materialSets', p, mix, 'code', 'MIX2').project, mix, 'code'), 'MIX2', 'a free code is accepted');
  ok(/computed|cannot be edited/.test(edit('materialSets', p, mix, 'cost', '1').error), 'a calculated column is read only');
  eq(p.ext.F59.sets[0].name, 'Concrete mix', 'the source project is not mutated');
});

function withUsers() {
  const org = { ...A.newOrg('Org'), users: [
    { id: 'u1', name: 'Ada Admin', email: 'ada@example.test', role: 'admin', spiderRight: 'ADM', rightName: 'Administrator' },
    { id: 'u2', name: 'Bo Planner', email: 'bo@example.test', role: 'planner' },
    { id: 'u3', name: 'Cy Viewer', email: 'cy@example.test', role: 'viewer', notify: true, folder: 'North' }] };
  return { ...E.buildConstruction(), ext: { F74: { org } } };
}
t('W-14 users are a view over the F74 organisation', () => {
  const p = withUsers();
  ok(TE.VIEWS.includes('users') && TE.DEFAULT_COLS.users.length === 12, 'view and default columns registered');
  eq(rowsOf('users', p, 'u1').map(r => r.id), ['u1', 'u2', 'u3'], 'one row per user');
  eq(['name', 'role', 'email', 'notify', 'folder'].map(k => cell('users', p, 'u3', k, 'u1')), ['Cy Viewer', 'viewer', 'cy@example.test', 'Yes', 'North'], 'an admin sees the address');
  eq(['name', 'email', 'notify'].map(k => cell('users', p, 'u3', k, 'u2')), ['Cy Viewer', '', 'Yes'], 'a planner sees no address');
  eq(cell('users', p, 'u3', 'email', ''), '', 'nobody chosen: no address either');
  eq([cell('users', p, 'u1', 'right', 'u1'), cell('users', p, 'u2', 'right', 'u1')], ['ADM', ''], 'T-02: the Spider access-rights code is a column (blank where the user has none)');
  eq(edit('users', p, 'u1', 'right', 'X', 'u1').error !== '', true, 'T-02: the access-rights code is read-only');
  eq(rowsOf('users', E.buildConstruction()), [], 'a project with no organisation has no rows');
  ok(TE.canEditUsers(p, 'u1') && !TE.canEditUsers(p, 'u2') && !TE.canEditUsers(p, '') && !TE.canEditUsers(E.buildConstruction(), 'u1'), 'T-02: only an admin acting user edits the Users view');
});
t('W-14 user edits are admin only, validated and audited by access.js', () => {
  const p = withUsers();
  const r = edit('users', p, 'u2', 'folder', 'South', 'u1');
  eq([r.error, cell('users', r.project, 'u2', 'folder', 'u1')], ['', 'South'], 'folder edited by the admin');
  eq(r.project.ext.F74.org.audit.length, 1, 'one audit row');
  eq(edit('users', p, 'u2', 'notify', 'Yes', 'u1').project.ext.F74.org.users[1].notify, true, 'a Yes/No column stores a boolean');
  eq(edit('users', p, 'u2', 'role', 'approver', 'u1').project.ext.F74.org.users[1].role, 'approver', 'role goes through setRole');
  eq(edit('users', p, 'u1', 'role', 'viewer', 'u1').error, 'the last admin keeps the role', 'the last admin keeps the role');
  eq(edit('users', p, 'u2', 'folder', 'X', 'u2').error, 'only an admin edits a user', 'a planner cannot edit');
  ok(/Choose who you act as/.test(edit('users', p, 'u2', 'folder', 'X', '').error), 'nobody chosen: told where to choose');
  eq(edit('users', p, 'u2', 'email', 'not-an-address', 'u1').error, 'email is not an e-mail address', 'a bad address is refused');
  ok(/must be a date/.test(edit('users', p, 'u2', 'lastSent', '12/08/2024', 'u1').error), 'a bad stamp is refused');
  ok(/Yes or No/.test(edit('users', p, 'u2', 'remote', 'maybe', 'u1').error), 'Yes or No only');
  ok(/cannot be edited/.test(edit('users', p, 'u2', 'name', 'Z', 'u1').error), 'id and name are read only here');
  eq(p.ext.F74.org.audit.length, 0, 'the source project is not mutated');
  ok(/no users yet/.test(edit('users', E.buildConstruction(), 'u1', 'folder', 'X', 'u1').error), 'no organisation: refused with a pointer');
});

t('review: malformed objects in an imported project do not throw', () => {
  const p = withUsers(), q = { ...p, ext: { F74: { org: { ...p.ext.F74.org, users: [null, ...p.ext.F74.org.users] } } } };
  eq(rowsOf('users', q, 'u1').map(r => r.id), ['u1', 'u2', 'u3'], 'a null user row is skipped');
  const m = withMats(), s0 = m.p.ext.F59.sets[0], bad = { ...m.p, ext: { ...m.p.ext, F59: { ...m.p.ext.F59, sets: [{ ...s0, members: 'CEM' }] } } };
  eq(cell('materialSets', bad, s0.id, 'count'), 0, 'a set whose members are not a list has none');
});

// T-02 mock board: contents (name + quantity per unit), used by, unit cost, the kit quantity in the events, the Edit contents popover.
// ASSUMED: the quantity per unit of a set member lives in set.qty[materialId] (default 1); Spider's matSetsCont field name is not documented.
t('T-02 material sets: contents, used by, unit cost, kit quantity', () => {
  const { p, mix, emp } = withMats(), [cem, san] = p.ext.F59.materials.map(x => x.id);
  eq(TE.DEFAULT_COLS.materialSets, ['code', 'name', 'contents', 'count', 'usedBy', 'unitCost'], 'the mock columns are the defaults');
  eq(['contents', 'unitCost'].map(k => cell('materialSets', p, mix, k)), ['Cement 1.00, Sand 1.00', 110], 'default quantity 1: unit cost = 90 + 20');
  const q = TE.setSetContents(p, mix, [{ mat: cem, qty: 1 }, { mat: san, qty: '0.5' }]);
  eq([q.error, cell('materialSets', q.project, mix, 'contents'), cell('materialSets', q.project, mix, 'unitCost')], ['', 'Cement 1.00, Sand 0.50', 100], 'popover edit: 90 + 0.5 x 20 = 100');
  eq(TE.setSetContents(p, mix, [{ mat: cem, qty: 0 }]).error, 'quantity per unit must be a number above zero', 'a quantity of 0 is refused');
  eq(TE.setSetContents(p, mix, [{ mat: cem, qty: 1 }, { mat: cem, qty: 2 }]).error, 'material ' + cem + ' appears twice', 'a material once per set');
  const t1 = edit('materialSets', p, mix, 'contents', 'Cement 2, SAN 0.25');
  eq([t1.error, cell('materialSets', t1.project, mix, 'contents')], ['', 'Cement 2.00, Sand 0.25'], 'typed contents: name or code, then the quantity');
  eq(edit('materialSets', p, mix, 'contents', 'Gravel 1').error, 'No material named Gravel 1', 'an unknown material is named');
  eq(edit('materialSets', p, mix, 'contents', 'Cement, Sand').error, '', 'no number = 1');
  eq(cell('materialSets', p, emp, 'unitCost'), 0, 'an empty set costs nothing per unit');
  // a kit booked on A4 for 2 units: events carry 2 x the member quantity (no qty map = 2 each, unchanged); CEM also has its own 3 on A4
  const book = (pp) => ({ ...pp, ext: { ...pp.ext, F59: M.addEntry(M.normalizeMaterials(pp.ext.F59), { mat: mix, kind: 'activity', obj: 'A4', mode: 'fixed', qty: 2, timing: 'even' }).model } });
  const pb = book(p), pq = book(q.project);
  eq(cell('materialSets', pb, mix, 'usedBy'), '1 activity', 'used by counts the activities that book the set');
  eq(cell('materialSets', p, mix, 'usedBy'), '0 activities', 'a set nobody books');
  const qty = (pp, mat, act) => M.consumptionEvents(pp.ext.F59, makeCtx(pp, E.solveCPM(pp), pp.startDate)).filter(e => e.mat === mat && e.act === act).reduce((s, e) => s + e.qty, 0);
  eq([qty(pb, cem, 'A4'), qty(pb, san, 'A4')], [5, 2], 'default kit: 2 per member');
  eq([qty(pq, cem, 'A4'), qty(pq, san, 'A4')], [5, 1], 'kit with SAN 0.5 per unit: 2 x 1 and 2 x 0.5');
});

console.log(`\ntest-table-objects: ${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
