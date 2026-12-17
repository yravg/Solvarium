// FEAT-08 named baselines: the project baseline (project.ext.F23.baseline, unchanged) plus a contract and a last-period baseline, each a
// version / tag reference, and the Comparison window picking one of them. Pure logic of workspace/logic/versions.js and compare.js.
// Usage: npm run test:baselines
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as V from '../src/workspace/logic/versions.js';
import * as C from '../src/workspace/logic/compare.js';
import ws from '../src/i18n/ws/c08.json' with { type: 'json' };

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; }; const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const src = (p) => readFileSync(new URL('../src/' + p, import.meta.url), 'utf8');
const base = { name: 'P', activities: [], resources: [] };

eq(V.BASELINE_SLOTS, ['project', 'contract', 'last'], 'three named baselines: project, contract, last period');
eq(V.baselinesOf(base), { project: null, contract: null, last: null }, 'none set on a plain project');

// the project slot IS the existing single baseline: every old reader keeps working
const p1 = V.withNamedBaseline(base, 'project', { code: 'RIV', version: 3, storage: 'local' });
eq(V.baselineOf(p1), { code: 'RIV', version: '3', storage: 'local' }, 'the project slot writes ext.F23.baseline (baselineOf unchanged)');
eq(V.baselinesOf(p1).project, V.baselineOf(p1), 'baselinesOf.project equals baselineOf');

const p2 = V.withNamedBaseline(p1, 'contract', { code: 'RIV', version: 1, storage: 'local' });
const p3 = V.withNamedBaseline(p2, 'last', { code: 'RIV', version: 5, storage: 'local', tag: 7, tagName: 'week 40' });
const all = V.baselinesOf(p3);
eq(all.contract, { code: 'RIV', version: '1', storage: 'local' }, 'contract baseline kept beside the project baseline');
eq(all.last, { code: 'RIV', version: '5', storage: 'local', tag: 7, tagName: 'week 40' }, 'last-period baseline may be a tag');
eq(V.baselineOf(p3), { code: 'RIV', version: '3', storage: 'local' }, 'setting other slots never overwrites the project baseline');
eq(V.baselinesOf(V.withNamedBaseline(p3, 'contract', null)).contract, null, 'a slot clears on its own');
eq(V.baselinesOf(V.withNamedBaseline(p3, 'contract', null)).last.version, '5', 'clearing one slot keeps the others');
assert.throws(() => V.withNamedBaseline(base, 'tertiary', { code: 'X', version: 1 }), /slot/, 'an unknown slot is refused'); n++;
eq(V.withNamedBaseline(base, 'project', null).ext.F23.baseline, { code: '', version: '', storage: '' }, 'clearing the project slot = the old clear');
// a stored F23.baselines record that is not an object is ignored
eq(V.baselinesOf({ ext: { F23: { baselines: 'junk' } } }), { project: null, contract: null, last: null }, 'junk record reads as none');

// Comparison picks the chosen slot
const rows = [{ code: 'RIV', cutoffs: [{ id: 'c1', ver: 1, label: 'Update 1' }, { id: 'c3', ver: 3, label: 'Update 3' }, { id: 'c5', ver: 5, label: 'Update 5' }] }];
eq(C.pickCompared('baseline', { rows, baseline: all.contract }).cid, 'c1', 'contract slot compares with Update 1');
eq(C.pickCompared('baseline', { rows, baseline: all.project }).cid, 'c3', 'project slot compares with Update 3');
eq(C.pickCompared('baseline', { rows, baseline: all.last }).tag, 7, 'last-period slot compares with its tag');
eq(V.baselineChoices(p3).map(c => c.slot), ['project', 'contract', 'last'], 'the picker lists the slots that are set, in slot order');
eq(V.baselineChoices(p1).map(c => c.slot), ['project'], 'only the set ones');

// wiring: F36 has the slot picker, F05 sets a slot, strings in EN and ID
const f36 = src('workspace/windows/F36Window.jsx'), f05 = src('workspace/windows/F05Window.jsx');
ok(f36.includes('data-testid="f36-bl-slot"') && f36.includes('V.baselinesOf(project)'), 'F36 picks which named baseline it compares with');
ok(f05.includes('data-testid="f05-bl-slot"') && f05.includes('withNamedBaseline'), 'F05 sets the chosen slot');
for (const s of V.BASELINE_SLOTS) ok(ws.en['ws.ver.bl_' + s] && ws.id['ws.ver.bl_' + s], 'slot name ' + s + ' in EN and ID');
ok(ws.en['ws.ver.bl_slot'] && ws.id['ws.ver.bl_slot'], 'slot label in EN and ID');
console.log('baselines: ' + n + ' checks passed');
