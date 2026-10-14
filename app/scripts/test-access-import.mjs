// E-08 access grants from file (logic/accessImport.js): CSV reader, header check, row results, the three merge modes, the last-Admin rule, apply = audit row per grant.
// Synthetic organisation (access.js demoOrg), expected values worked out by hand. Run from app/: node scripts/test-access-import.mjs
import assert from 'node:assert/strict';
import * as AC from '../src/workspace/logic/access.js';
import * as AI from '../src/workspace/logic/accessImport.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const nodes = ['Envelope', 'Internals & MEP', 'Externals & handover'];
const org = AC.demoOrg();

// ---- the reader
eq(AI.readCsv('a,b\r\n"x, y","say ""hi"""\n\n'), [['a', 'b'], ['x, y', 'say "hi"']], 'quotes, doubled quotes, blank lines');
eq(AI.readCsv('﻿a,b\n1,"two\nlines"'), [['a', 'b'], ['1', 'two\nlines']], 'BOM dropped, a newline inside quotes stays');
eq(AI.parseGrants('').code, 'empty'); eq(AI.parseGrants('name,wbs,field,right\nx,y,z,w'), { ok: false, code: 'columns', found: ['name', 'wbs', 'field', 'right'] }, 'wrong columns name what was found');
eq(AI.parseGrants('x'.repeat(AI.MAX_BYTES + 1)).code, 'size');
eq(AI.parseGrants('level,group,node,user\nread,cost,Envelope,Ben Okoro').rows, [{ n: 1, user: 'Ben Okoro', node: 'Envelope', group: 'cost', level: 'read' }], 'columns in any order, header case-insensitive');
ok(AI.parseGrants(AI.TEMPLATE).ok && AI.parseGrants(AI.TEMPLATE).rows.length === 2, 'the template reads back');

// ---- row results (merge). Ben has read on Externals / schedule already.
const csv = [
  'user,node,group,level',
  'Ben Okoro,Envelope,cost,read',             // 1 add
  'Ben Okoro,Externals & handover,schedule,read', // 2 unchanged
  'ben@riverside.example,Internals & MEP,schedule,write', // 3 add (by e-mail)
  'Chen Wei,Internals & MEP,*,none',          // 4 unchanged
  'chen wei,externals & handover,cost,none',  // 5 add (case-insensitive)
  'Ben Okoro,Externals & handover,schedule,write', // 6 change
  'Dewi Putri,Piling,schedule,write',         // 7 no such node
  'Dewi Putri,Envelope,budget,read',          // 8 no such group
  'J. Doe,Envelope,cost,read',                // 9 no such user
  'Ben Okoro,Envelope,cost,edit',             // 10 no such level
].join('\n');
const P = AI.parseGrants(csv).rows, pv = AI.previewGrants(org, nodes, P, 'merge');
eq(pv.rows.map(r => r.result), ['add', 'unchanged', 'add', 'unchanged', 'add', 'change', 'error', 'error', 'error', 'error']);
eq(pv.rows.slice(6).map(r => r.reason), ['node', 'group', 'user', 'level']);
eq(pv.counts, { add: 3, change: 1, unchanged: 2, error: 4 });
eq(pv.rows[2].uid, 'u2', 'matched by e-mail'); eq(pv.rows[4].node, 'Externals & handover', 'the node is written as the project spells it');
eq(pv.removed, [], 'merge removes nothing'); eq(pv.grants.length, 4);
eq(AI.previewGrants(org, nodes, AI.parseGrants('user,node,group,level\nAna Silva,*,*,write').rows, 'merge').counts.add, 1, 'a * node and * group are valid');

// ---- the other modes
const one = AI.parseGrants('user,node,group,level\nBen Okoro,Envelope,cost,read\nChen Wei,Internals & MEP,*,none').rows;
const rn = AI.previewGrants(org, nodes, one, 'nodes');
eq(rn.removed.map(g => g.user + '/' + g.node + '/' + g.group), ['u5/Envelope/*'], 'replace on the nodes of the file: the grant of Eko on Envelope goes, the grant the file repeats (Chen, Internals) stays');
const o2 = { ...org, grants: [...org.grants, { user: 'u4', node: 'Envelope', group: 'schedule', level: 'write' }] };
eq(AI.previewGrants(o2, nodes, one, 'nodes').removed.map(g => g.user + '/' + g.node), ['u5/Envelope', 'u4/Envelope'], 'a grant on a node of the file that the file does not repeat is dropped');
const ra = AI.previewGrants(o2, nodes, one, 'all');
eq(ra.removed.length, o2.grants.length - 1, 'replace every grant drops all but the one the file repeats');

// ---- the last Admin: Ana is the only Admin, minAdmins is 2, so the floor is the 1 Admin there is
const killer = AI.parseGrants('user,node,group,level\nAna Silva,*,*,none\nBen Okoro,Envelope,cost,read').rows;
const pk = AI.previewGrants(org, nodes, killer, 'merge');
eq(pk.rows.map(r => [r.result, r.reason]), [['error', 'admin'], ['add', '']], 'a row that takes the last Admin off every node is refused, the others go on');
const pk2 = AI.previewGrants(org, nodes, AI.parseGrants('user,node,group,level\nAna Silva,Envelope,*,none').rows, 'merge');
eq(pk2.rows[0].result, 'add', 'one node off is fine while the Admin keeps write somewhere');
const org2 = AC.setRole(org, 'u2', 'admin', 'u1').org;
eq(AI.previewGrants(org2, nodes, killer.slice(0, 1), 'merge').rows[0].reason, 'admin', 'with two Admins and a minimum of 2, losing one is refused too');

// ---- apply: one organisation, an audit row per grant, Admin only
const r = AI.applyGrants(org, pv, 'u1', Date.parse('2026-10-12T00:00:00Z'));
ok(r.ok, 'applies');
eq(r.org.audit.length - org.audit.length, 4, 'one audit row per grant written');
eq(AC.levelOf(r.org, 'u2', 'Envelope', 'cost'), 'read'); eq(AC.levelOf(r.org, 'u2', 'Externals & handover', 'schedule'), 'write');
const rr = AI.applyGrants(o2, ra, 'u1');
eq(rr.org.audit.length - o2.audit.length, ra.removed.length + ra.grants.length, 'drops are audited too');
eq(AI.applyGrants(org, pv, 'u3').status, 403, 'a viewer cannot apply');
eq(AI.applyGrants(org, pv, 'u1').org.grants.length, org.grants.length + 3, 'three new grants, one changed');
// ---- E-08 loading state: previewSteps yields { n, total } every STEP rows and returns exactly what previewGrants returns
const bigRows = Array.from({ length: 250 }, (_, i) => `Ben Okoro,${nodes[i % 3]},${['schedule', 'cost', 'progress', 'notes'][i % 4]},${['read', 'write', 'none'][i % 3]}`);
const big = AI.parseGrants(['user,node,group,level', ...bigRows].join('\n')).rows;
const g = AI.previewSteps(org, nodes, big, 'merge'), seen = []; let st = g.next();
while (!st.done) { seen.push(st.value); st = g.next(); }
eq(seen, [{ n: 100, total: 250 }, { n: 200, total: 250 }], 'progress every 100 rows, total = all rows');
eq(st.value, AI.previewGrants(org, nodes, big, 'merge'), 'the stepped run equals the one-go preview');

console.log(`test-access-import: ${n} checks passed`);
