// E-04 editable PBS (logic/pbsEdit.js on top of portfolio.js). Every expected value is worked out by hand. Run from app/: node scripts/test-pbs-edit.mjs
import assert from 'node:assert/strict';
import * as PF from '../src/workspace/logic/portfolio.js';
import * as B from '../src/workspace/logic/pbsEdit.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const ids = (p, parent = null) => p.pbs.filter(x => (x.parent ?? null) === parent).map(x => x.id);

// HP (HP) > HP-1 (Structures) holds Bridge, COMBO02 ; HP-2 (Earthworks) holds 1km
const base = () => ({ ...PF.newProgramme('Highway'),
  pbs: [{ id: 'hp', name: 'Highway Package', parent: null, code: 'HP', manager: 'Ana Silva' }, { id: 'st', name: 'Structures', parent: 'hp', code: 'HP-1', manager: 'Ben Okoro', priority: 1 }, { id: 'ew', name: 'Earthworks', parent: 'hp', code: 'HP-2', manager: 'Dewi Putri', priority: 2 }],
  members: [{ id: 'bridge', name: 'Bridge', node: 'st' }, { id: 'combo', name: 'COMBO02', node: 'st' }, { id: 'road', name: '1km_road', node: 'ew' }, { id: 'loose', name: 'Loose', node: null }], priority: { bridge: 1 } });
const facts = { bridge: { status: 'ok', start: '2026-11-02', finish: '2027-06-18', cost: 1284500 }, combo: { status: 'failed', error: 'cannot read' }, road: { status: 'ok', start: '2026-10-05', finish: '2027-09-24', cost: 2910750 }, loose: { status: 'ok', start: '2026-12-01', finish: '2027-01-31', cost: 100 } };

// codes: unique ignoring case, shape, length; the node's own code is free for itself
const p = base();
eq(B.checkCode(p, 'HP-3'), { ok: true, code: 'HP-3' });
eq(B.checkCode(p, '  hp-2 ').code, 'dup');
eq(B.checkCode(p, 'HP-2', 'ew').ok, true);
eq(B.checkCode(p, '').code, 'empty'); eq(B.checkCode(p, 'a b').code, 'chars'); eq(B.checkCode(p, 'x'.repeat(25)).code, 'long');
ok(/already used by Earthworks/.test(B.checkCode(p, 'HP-2').error), 'the duplicate names the node that has it');
eq(B.nextCode(p, null), 'P2'); eq(B.nextCode(p, 'hp'), 'HP-3'); eq(B.nextCode(p, 'st'), 'HP-1-1');
eq(B.codeOf({ id: 'z' }), 'z');

// new node: last among siblings, suggested code and name, unique id
const a = B.newNode(p, { parent: 'hp' });
ok(a.ok && a.id === 'n4' && ids(a.prog, 'hp').join() === 'st,ew,n4', 'new child is last');
eq(a.prog.pbs.find(x => x.id === 'n4'), { id: 'n4', name: 'New node', parent: 'hp', code: 'HP-3' });
eq(B.newNode(a.prog, { parent: null, name: 'Utilities', code: 'U' }).prog.pbs.slice(-1)[0], { id: 'n5', name: 'Utilities', parent: null, code: 'U' });
eq(B.newNode(p, { parent: 'hp', code: 'HP-2' }).code, 'dup');
eq(B.newNode(p, { parent: 'nope' }).code, 'parent');
eq(p.pbs.length, 3); // the input is not touched

// update: all or nothing
const u = B.updateNode(p, 'ew', { name: 'Earth works', code: 'HP-9', manager: ' Sri ', priority: '3' });
eq(u.prog.pbs.find(x => x.id === 'ew'), { id: 'ew', name: 'Earth works', parent: 'hp', code: 'HP-9', manager: 'Sri', priority: 3 });
eq(B.updateNode(p, 'ew', { name: 'X', code: 'HP-1' }).code, 'dup'); // ok is false, so the name change is not kept either
eq(B.updateNode(p, 'ew', { priority: '0' }).code, 'priority'); eq(B.updateNode(p, 'ew', { priority: 1.5 }).code, 'priority');
eq(B.updateNode(p, 'ew', { priority: '' }).prog.pbs.find(x => x.id === 'ew').priority, null);
eq(B.updateNode(p, 'ew', { name: '  ' }).code, 'name'); eq(B.updateNode(p, 'zz', {}).code, 'missing');
eq(B.updateNode(p, 'hp', { parent: 'st' }).code, 'cycle'); // under its own child
eq(ids(B.updateNode(p, 'ew', { parent: 'st' }).prog, 'st'), ['ew']);
eq(B.updateNode(p, 'ew', { parent: null }).prog.pbs.find(x => x.id === 'ew').parent, null);

// indent / outdent / up / down
eq(B.indent(p, 'st').code, 'no_prev');
const ind = B.indent(p, 'ew'); eq([ids(ind.prog, 'hp'), ids(ind.prog, 'st')], [['st'], ['ew']]);
eq(B.outdent(ind.prog, 'ew').prog.pbs.map(x => x.id + ':' + x.parent), ['hp:null', 'st:hp', 'ew:hp']); // right after the old parent
eq(B.outdent(p, 'hp').code, 'top');
eq(ids(B.moveDown(p, 'st').prog, 'hp'), ['ew', 'st']); eq(ids(B.moveUp(p, 'ew').prog, 'hp'), ['ew', 'st']);
eq(B.moveUp(p, 'st').code, 'first'); eq(B.moveDown(p, 'ew').code, 'last');
const three = B.newNode(p, { parent: 'hp' }).prog; eq(ids(B.moveDown(three, 'st').prog, 'hp'), ['ew', 'st', 'n4']);
eq(ids(B.moveBefore(three, 'n4', 'st').prog, 'hp'), ['n4', 'st', 'ew']);
eq(B.moveBefore(p, 'hp', 'st').code, 'cycle'); eq(B.moveBefore(p, 'st', 'st').prog, p);
const top = B.moveBefore(p, 'st', 'hp').prog; eq([top.pbs.find(x => x.id === 'st').parent, ids(top)], [null, ['st', 'hp']]);

// delete: children and projects move up, nothing is deleted with the node
eq(B.deleteInfo(p, 'st'), { id: 'st', name: 'Structures', code: 'HP-1', nodes: 0, projects: 2, parent: { id: 'hp', name: 'Highway Package', code: 'HP' } });
const d = B.deleteNode(p, 'st');
eq([d.prog.pbs.map(x => x.id), d.prog.members.map(m => m.node)], [['hp', 'ew'], ['hp', 'hp', 'ew', null]]);
eq(d.prog.members.length, 4);
const d2 = B.deleteNode(p, 'hp'); eq([d2.prog.pbs.map(x => x.id + ':' + x.parent), d2.prog.members.map(m => m.node)], [['st:null', 'ew:null'], ['st', 'st', 'ew', null]]);
eq(B.deleteNode(p, 'zz').code, 'missing'); eq(p.members[0].node, 'st');

// levels and the table rows: roll-ups from the projects below, a failed project is counted and left out
eq([B.maxLevel(p), B.maxLevel({ ...p, pbs: [] })], [3, 1]);
eq([...B.collapsedAt(p, 1)].sort(), ['ew', 'hp', 'st']); eq([...B.collapsedAt(p, 2)].sort(), ['ew', 'st']); eq([...B.collapsedAt(p, 3)], []);
const full = B.tableRows(p, facts);
eq(full.map(r => r.kind[0] + ':' + r.id + '@' + r.depth), ['p:loose@0', 'n:hp@0', 'n:st@1', 'p:bridge@2', 'p:combo@2', 'n:ew@1', 'p:road@2']);
const hp = full.find(r => r.id === 'hp');
eq([hp.code, hp.manager, hp.kids, hp.open, hp.roll.members, hp.roll.failed, hp.roll.cost, hp.roll.start, hp.roll.finish], ['HP', 'Ana Silva', true, true, 3, 1, 4195250, '2026-10-05', '2027-09-24']);
eq(full.find(r => r.id === 'st').roll, { members: 2, failed: 1, cost: 1284500, start: '2026-11-02', finish: '2027-06-18' });
eq([full.find(r => r.id === 'bridge').priority, full.find(r => r.id === 'road').priority, full.find(r => r.id === 'combo').status], [1, null, 'failed']);
eq(B.tableRows(p, facts, B.collapsedAt(p, 2)).map(r => r.id), ['loose', 'hp', 'st', 'ew']);
eq(B.tableRows(p, facts, B.collapsedAt(p, 1)).map(r => r.id), ['loose', 'hp']);
eq(B.tableRows(p, facts, new Set(['st'])).map(r => r.id), ['loose', 'hp', 'st', 'ew', 'road']);
eq(B.tableRows(p, {}).find(r => r.id === 'bridge').status, 'unread');
eq([hp.pending, B.tableRows(p, {}).find(r => r.id === 'hp').pending, B.tableRows(p, { ...facts, road: undefined }).map(r => r.kind === 'node' ? r.id + ':' + r.pending : '').filter(Boolean).join()], [0, 3, 'hp:1,st:0,ew:1'], 'pending = projects below with no facts yet (the skeleton state)');
eq(B.counts(p, facts), { nodes: 3, projects: 4, failed: 1 });
eq(B.tableRows(PF.newProgramme('Empty')), []);
// a deep chain still lists (no depth limit)
let deep = PF.newProgramme('Deep'); let pr = null;
for (let i = 0; i < 40; i++) { const r = B.newNode(deep, { parent: pr }); deep = r.prog; pr = r.id; }
eq([B.tableRows(deep).length, B.tableRows(deep).slice(-1)[0].depth, B.maxLevel(deep)], [40, 39, 41]);

console.log('test-pbs-edit: ' + n + ' checks passed');
