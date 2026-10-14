// E-06 distribution packages and node-level merge (logic/distPack.js + recordMerge in logic/access.js). Synthetic project, every expected value worked out by hand.
// Run from app/: node scripts/test-dist-pack.mjs
import assert from 'node:assert/strict';
import { demoOrg, recordMerge } from '../src/workspace/logic/access.js';
import * as DP from '../src/workspace/logic/distPack.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const NOW = Date.parse('2024-08-12T09:00:00Z');

const E = 'Envelope', M = 'Internals & MEP', X = 'Externals & handover';
const master = { name: 'Riverside Plan', activities: [
  { id: 'E1', name: 'Frame', dur: 5, wbs: E, preds: [], req: {} },
  { id: 'E2', name: 'Roof', dur: 3, wbs: E, preds: [{ id: 'E1', type: 'FS', lag: 0 }], req: { crew: 2 } },
  { id: 'M1', name: 'Ducts', dur: 4, wbs: M, preds: [], req: {} },
  { id: 'X1', name: 'Paving', dur: 2, wbs: X, preds: [], req: {} },
] };
const org = demoOrg(NOW);
for (const u of org.users) if (['u1', 'u2', 'u3'].includes(u.id)) { u.addressOut = u.email; u.addressIn = u.email; } // u4 and u5 have no address out
// u3 (viewer) is shut out of M by the demo grants, u2 reads X only (schedule), u5 has no address

// ---- who gets a package, and what is in it
eq(DP.fileName(master, { id: 'u2', name: 'Ben Okoro' }, NOW), 'Riverside-Plan__Ben-Okoro__2024-08-12.schedmate.json');
const p2 = DP.buildPackage(org, master, 'u2', NOW), p3 = DP.buildPackage(org, master, 'u3', NOW), p1 = DP.buildPackage(org, master, 'u1', NOW);
eq(p2.subs.map(s => [s.node, s.project.activities.length]), [[E, 2], [M, 1], [X, 1]]);
eq(p3.subs.map(s => s.node), [E, X]); // Internals & MEP is hidden from Chen Wei
ok(!JSON.stringify(p3).includes('M1') && !JSON.stringify(p3).includes('Ducts'), 'a node the user cannot see is not in their file at all');
eq([DP.buildPackage(org, master, 'u4', NOW), DP.buildPackage(org, master, 'u5', NOW), DP.buildPackage(org, master, 'zz', NOW)], [null, null, null]); // no address out / unknown
eq([p2.kind, p2.v, p2.project, p2.user, p2.at, p2.scope], [DP.KIND, 1, 'Riverside Plan', { id: 'u2', name: 'Ben Okoro' }, '2024-08-12T09:00:00.000Z', 'part']);
ok(DP.sizeOf(p2) > DP.sizeOf(p3), 'more nodes, bigger file');
const wholeOrg = { ...org, users: org.users.map(u => (u.id === 'u3' ? { ...u, sendWhole: true } : u)) };
eq(DP.buildPackage(wholeOrg, master, 'u3', NOW).subs.map(s => s.node), [E, M, X]); // send whole = the exposure the preview warns about
// a prefix node is its own node: 'Envelope' does not carry the activities of 'Envelope / Roof'
const nested = { ...master, activities: [...master.activities, { id: 'R1', name: 'Slates', dur: 1, wbs: 'Envelope / Roof', preds: [], req: {} }] };
const pn = DP.buildPackage({ ...org, grants: [{ user: 'u2', node: 'Envelope / Roof', group: '*', level: 'none' }, { user: 'u2', node: M, group: '*', level: 'none' }, { user: 'u2', node: X, group: '*', level: 'none' }] }, nested, 'u2', NOW);
eq(pn.subs.map(s => [s.node, s.project.activities.map(a => a.id)]), [[E, ['E1', 'E2']]]);

// ---- a file is a trust boundary
const text = (p) => JSON.stringify(p);
const back = DP.readPackage(text(p2));
ok(back.ok && back.pkg.subs.length === 3 && back.pkg.subs[0].project.activities[1].req.crew === 2, 'a package reads back');
eq(DP.readPackage('not json').code, 'json');
eq(DP.readPackage('{}').code, 'shape');
eq(DP.readPackage('x'.repeat(DP.MAX_BYTES + 1)).code, 'size');
const mutate = (f) => { const c = JSON.parse(text(p2)); f(c); return DP.readPackage(JSON.stringify(c)).code; };
eq(mutate(c => { c.subs[0].project.activities[0].dur = -1; }), 'shape');
eq(mutate(c => { c.subs[0].project.activities[0].dur = 1.5; }), 'shape');
eq(mutate(c => { c.subs[0].project.activities[1].preds[0].type = 'XX'; }), 'shape');
eq(mutate(c => { c.subs[0].project.activities[1].req = { crew: 'many' }; }), 'shape');
eq(mutate(c => { c.kind = 'other'; }), 'shape');
eq(mutate(c => { c.v = 2; }), 'shape');
eq(mutate(c => { c.user.id = ''; }), 'shape');
const extra = JSON.parse(text(p2)); extra.subs[0].project.activities[0].evil = 'x'; extra.subs[0].project.activities[0].id = 'E1';
ok(!('evil' in DP.readPackage(JSON.stringify(extra)).pkg.subs[0].project.activities[0]), 'unknown fields are dropped when the file is read');

// ---- returned files: Ben edits three nodes, Ana edits one
const edit = (p, f) => { const c = JSON.parse(text(p)); f(c); return DP.readPackage(JSON.stringify(c)).pkg; };
const act = (c, id) => c.subs.flatMap(s => s.project.activities).find(a => a.id === id);
const ben = edit(p2, c => { act(c, 'E1').dur = 7; act(c, 'M1').dur = 6; act(c, 'X1').dur = 9; });
const ana = edit(p1, c => { act(c, 'E2').name = 'Roof deck'; });
const cBen = DP.checkPackage(org, master, ben), cAna = DP.checkPackage(org, master, ana);
eq(cBen.problems, []);
eq(cBen.counts, { applicable: 2, refused: 1, conflicts: 0, stale: 0 }); // Externals is read-only for Ben: that change is refused, never applied
eq(cBen.rows.filter(r => r.why === 'no_write').map(r => [r.id, r.node, r.field]), [['X1', X, 'dur']]);
eq(cBen.rows.filter(r => r.ok).map(r => [r.id, r.node, r.field, r.sub]), [['E1', E, 'dur', 7], ['M1', M, 'dur', 6]]);
eq(cAna.counts, { applicable: 1, refused: 0, conflicts: 0, stale: 0 });
// the rights are the ones of the user the file names, in this organisation
eq(DP.checkPackage(org, master, { ...ben, user: { id: 'zz', name: 'Zed' } }).problems, ['user']);
eq(DP.checkPackage(org, master, { ...ben, user: { id: 'zz', name: 'Zed' } }).counts.applicable, 0);
eq(DP.checkPackage(org, master, { ...ben, project: 'Another plan' }).problems, ['project']);
eq(DP.checkPackage(org, master, { ...ben, project: 'Another plan' }).counts.applicable, 0);
// moving an activity needs the right on both nodes
const mover = edit(p2, c => { act(c, 'M1').wbs = X; });
eq(DP.checkPackage(org, master, mover).rows.map(r => [r.id, r.field, r.why]), [['M1', 'wbs', 'no_write']]);
// adding an activity in a node you can write is applicable, in one you cannot it is refused
const adder = edit(p2, c => { c.subs[0].project.activities.push({ id: 'E9', name: 'New', dur: 1, wbs: E, preds: [], req: {} }); c.subs[2].project.activities.push({ id: 'X9', name: 'New', dur: 1, wbs: X, preds: [], req: {} }); });
eq(DP.checkPackage(org, master, adder).rows.map(r => [r.id, r.kind, r.ok]), [['E9', 'added', true], ['X9', 'added', false]]);
// the plan moved since the file was sent: the change is flagged, the other node is not
const moved = { ...master, activities: master.activities.map(a => (a.id === 'E2' ? { ...a, dur: 4 } : a)) };
eq(DP.checkPackage(org, moved, ben).counts, { applicable: 2, refused: 1, conflicts: 0, stale: 1 });
// the user changed what the plan changed too: a conflict, the plan keeps its value
const both = edit(p2, c => { act(c, 'E2').dur = 8; });
eq(DP.checkPackage(org, moved, both).counts.conflicts, 1);

// ---- the Merge table and the choice per node
const checks = [cBen, cAna];
const table = DP.nodeTable(checks);
eq(table.map(t => [t.node, t.files, t.conflict]), [[E, [0, 1], true], [M, [0], false]]);
eq(DP.unresolved(table, {}), [E]);
eq(DP.unresolved(table, { [E]: 1 }), []);
const run = (choice) => DP.applyChoices(master, [ben, ana], checks, choice);
const durs = (r) => Object.fromEntries(r.project.activities.map(a => [a.id, a.dur]));
const r1 = run({ [E]: 1 });
eq([r1.applied, r1.nodes, r1.files], [2, 2, [0, 1]]);
eq(durs(r1), { E1: 5, E2: 3, M1: 6, X1: 2 }); // Ana's file wins Envelope: Ben's E1 change is dropped; Ben's Internals change applies; Ben's Externals change was refused
eq(r1.project.activities.find(a => a.id === 'E2').name, 'Roof deck');
const r0 = run({ [E]: 0 });
eq([r0.applied, r0.nodes, r0.files], [2, 2, [0]]);
eq(durs(r0), { E1: 7, E2: 3, M1: 6, X1: 2 });
eq(r0.project.activities.find(a => a.id === 'E2').name, 'Roof');
const rs = run({ [E]: -1 });
eq([rs.applied, rs.nodes], [1, 1]);
eq(durs(rs), { E1: 5, E2: 3, M1: 6, X1: 2 });
eq(durs(DP.applyChoices(master, [ben, ana], checks, { [E]: 1, [M]: -1 })), { E1: 5, E2: 3, M1: 4, X1: 2 }); // a node with one file can be skipped too
ok(master.activities[0].dur === 5 && master.activities[2].dur === 4, 'the plan passed in is never changed');

// ---- the Admin records the merge
const rec = recordMerge(org, ['u2', 'u1'], 'u1', NOW);
ok(rec.ok);
eq(rec.org.users.filter(u => u.lastReceived).map(u => [u.id, u.lastReceived]), [['u1', '2024-08-12T09:00'], ['u2', '2024-08-12T09:00']]);
eq(rec.org.distributions.at(-1), { at: '2024-08-12T09:00', kind: 'received', users: ['u2', 'u1'], by: 'u1' });
eq([rec.org.audit.at(-1).action, rec.org.audit.at(-1).detail], ['merge', '2 file(s)']);
eq([recordMerge(org, ['u2'], 'u2', NOW).status, recordMerge(org, ['zz'], 'u1', NOW).status, recordMerge(org, [], 'u1', NOW).status], [403, 400, 400]); // only an Admin; only users of this organisation
ok(!org.users.some(u => u.lastReceived), 'the organisation passed in is not touched');

// ---- E-06: a stamp reads as the board shows it, '2026-10-06 09:12'
eq([DP.stamp('2026-10-06T09:12'), DP.stamp('2026-10-06T09:12:44.000Z'), DP.stamp(''), DP.stamp(undefined)], ['2026-10-06 09:12', '2026-10-06 09:12', '-', '-']);

console.log(`test-dist-pack: ${n} checks passed`);
