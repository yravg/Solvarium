// U08 version bring-across: sideDiff, bringActivities, bringResource, missingResources (pure logic). Usage: node scripts/test-ws-u08-bring.mjs
import assert from 'node:assert/strict';
import { riverside, edit } from './forensics-fixture.mjs';
import { sideDiff, bringActivities, bringResource, missingResources } from '../src/workspace/logic/versionBring.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

const base = riverside();
const first = base.activities[0], last = base.activities[base.activities.length - 1];
const longer = edit(base, (q, a) => { a(first.id).dur += 5; });
const ref = { label: 'Update 1', project: base, startDate: '2024-07-15' }, cur = { label: 'Update 2', project: longer, startDate: '2024-07-15' };

const d = sideDiff(cur, ref);
eq(d.causes, [{ id: first.id, name: first.name, from: first.dur, to: first.dur + 5 }], 'one cause: the lengthened activity');
ok(d.rows.length === base.activities.length && d.rows.every(r => r.only === null), 'every activity matched');
ok(d.finishDeltaWd > 0 && d.moved.length > 0, 'finish and later activities shift');
eq(d.labels, { cur: 'Update 2', ref: 'Update 1' }, 'labels');
const same = sideDiff(ref, ref);
ok(same.moved.length === 0 && same.finishDeltaWd === 0 && same.causes.length === 0, 'identical versions: no shifts');

// only-in-one rows
const cut = edit(base, (q) => { q.activities = q.activities.filter(a => a.id !== last.id); });
const d2 = sideDiff({ label: 'c', project: cut, startDate: '2024-07-15' }, ref);
ok(d2.rows.some(r => r.only === 'ref' && r.id === last.id), 'deleted activity is a ref-only row');

// bringActivities
const t = edit(base, (q) => { q.resources = [{ id: 'R1', name: 'R1', cap: 1 }]; });
const s = edit(base, (q) => {
  q.resources = [{ id: 'R1', name: 'R1', cap: 1 }, { id: 'R2', name: 'Crane', cap: 2 }];
  q.activities.push({ id: 'X1', name: 'X', wbs: first.wbs, dur: 2, cal: 'Gone', preds: [{ id: first.id, type: 'FS', lag: 0 }, { id: 'X2', type: 'FS', lag: 0 }, { id: 'ZZ', type: 'FS', lag: 0 }], req: { R2: 1 }, status: 'Active', actStart: 3 });
  q.activities.push({ id: 'X2', name: 'Y', wbs: first.wbs, dur: 1, cal: first.cal, preds: [], req: {} });
});
const r0 = bringActivities(t, s, ['X1', 'X2']);
ok(r0.ok && r0.added.join() === 'X1,X2' && r0.droppedLinks === 1, 'brought, one unknown link dropped');
eq(r0.resources, ['R2'], 'missing resource added');
const x1 = r0.edited.activities.find(a => a.id === 'X1');
ok(x1.cal === t.defaultCal && x1.status === undefined && x1.actStart === undefined, 'calendar fallback, progress not carried');
eq(x1.preds.map(p => p.id), [first.id, 'X2'], 'links kept');
ok(t.activities.length === base.activities.length, 'target not mutated');
const r1 = bringActivities(r0.edited, s, ['X1'], { sourceLabel: 'Update 2' });
eq(r1.added, ['X1-2'], 'taken id renumbered');
ok(r1.label === 'Bring 1 activity from Update 2', 'label');
eq(bringActivities(t, s, ['X1'], { role: 'viewer' }), { ok: false, reason: 'viewer' }, 'viewer refused');
eq(bringActivities(t, s, []), { ok: false, reason: 'none' }, 'none');
eq(bringActivities(t, s, ['nope']), { ok: false, reason: 'missing' }, 'missing');

// resources
eq(missingResources(t, s).map(r => r.id), ['R2'], 'missingResources');
const br = bringResource(t, s, 'R2', { sourceLabel: 'U2' });
ok(br.ok && br.edited.resources.length === 2 && br.label === 'Bring resource R2 from U2', 'bringResource');
eq(bringResource(t, s, 'R1'), { ok: false, reason: 'exists' }, 'exists');
eq(bringResource(t, s, 'Q'), { ok: false, reason: 'missing' }, 'missing resource');
eq(bringResource(t, s, 'R2', { role: 'viewer' }), { ok: false, reason: 'viewer' }, 'viewer');

console.log(`test-ws-u08-bring: ${n} checks passed`);
