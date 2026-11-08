// Pure tests for workspace/logic/newScheduleUi.js (F190 wizard screens). Numbers are hand-computed in the comments.
import assert from 'node:assert/strict';
import { startWizard, setAnswer, skipQuestion } from '../src/analysis/newschedule/questions.js';
import * as U from '../src/workspace/logic/newScheduleUi.js';

let st = startWizard('road');
st = setAnswer(st, 'identity', { code: 'RD-1', name: 'Sample road', pack: 'road' }).state;
st = skipQuestion(st, 'scope');
let r = U.railItems(st, 'dates');
assert.equal(r.length, 11);
assert.deepEqual(r.slice(0, 3).map(x => x.state), ['done', 'skipped', 'current'], 'done, skipped, current');
assert.equal(r[3].state, 'todo');
assert.equal(U.sourceBadge('user'), 'you'); assert.equal(U.sourceBadge('pdf'), 'pdf'); assert.equal(U.sourceBadge('x'), 'default');
assert.equal(U.stepAfter('identity', -1), 'identity'); assert.equal(U.stepAfter('identity', 1), 'scope'); assert.equal(U.stepAfter('quality', 1), 'summary'); assert.equal(U.stepAfter('nope', 1), 'identity');
assert.deepEqual(U.missingKeys(st).slice(0, 2), ['dates', 'week'], 'identity and scope are given');
assert.equal(U.missingKeys(st).length, 9);
assert.equal(U.mapNote({ a: 'p. 2' }, 'a'), 'p. 2'); assert.equal(U.mapNote(null, 'a'), '');

const plan = { counts: { matched: 2, added: 1, kept: 1, dropped: 0 }, matched: [{ id: 'A', changes: { dur: 6 } }, { id: 'B', changes: {} }], added: [{ id: 'N', wbs: '3' }], kept: ['K'], dropped: [], warnings: [{ kind: 'loop', id: 'N' }] };
let m = U.reviewModel(plan, 2);
assert.equal(m.total, 4); assert.equal(m.rows.length, 2); assert.equal(m.more, 1, 'A changed, N added, K kept = 3 rows, 2 shown');
assert.deepEqual(m.rows[0], { id: 'A', status: 'matched', change: [{ key: 'ws.ns.chg_dur', vals: { to: 6 } }] });
assert.equal(m.warnings[0].key, 'ws.ns.warn_loop');
assert.deepEqual(U.reviewModel(null).counts, { matched: 0, added: 0, kept: 0, dropped: 0 });

const c = U.dcmaCard({ scored: [{ no: 1, name: 'L', status: 'pass' }, { no: 2, name: 'M', status: 'fail' }, { no: 3, name: 'N', status: 'pass' }], na: [{ no: 11, name: 'B', why: 'no baseline' }] });
assert.equal(c.passed, 2); assert.equal(c.scored, 3); assert.equal(c.findings.length, 1); assert.equal(c.na[0].why, 'no baseline');
assert.equal(U.dcmaCard(null).ratio, 0);

const proj = { activities: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }] };
const bars = U.barModel(proj, { a: { start: '2026-01-01', finish: '2026-01-05' }, b: { start: '2026-01-06', finish: '2026-01-20' } }, new Set(['a']));
assert.deepEqual(bars.map(b => [b.x, b.w, b.crit]), [[0, 25, true], [25, 75, false]], 'span 20 d (1..20 Jan inclusive): a 0..25 %, b 25..100 %');
assert.deepEqual(U.barModel(proj, {}), []);
console.log('test-new-schedule-ui-logic: ok');
