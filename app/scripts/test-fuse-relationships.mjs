import assert from 'node:assert/strict';
import { evalMetric, fuseRowsFromXer } from '../src/analysis/quality/fuse.js';

const link = (pred_task_id, task_id, type, lag_hr_cnt) => ({ pred_task_id, task_id, pred_type: `PR_${type}`, lag_hr_cnt });
const { rows } = fuseRowsFromXer({ tables: {
  PROJECT: { rows: [{ proj_id: '1' }] },
  CALENDAR: { rows: [{ clndr_id: 'ten', day_hr_cnt: '10' }] },
  TASK: { rows: ['A', 'B', 'C', 'D', 'E'].map(id => ({ proj_id: '1', task_id: id, task_code: id,
    clndr_id: id === 'B' ? 'ten' : 'default', target_drtn_hr_cnt: '20' })) },
  TASKPRED: { rows: [link('A', 'B', 'SF', '12'), link('A', 'C', 'SF', '-4'), link('C', 'B', 'SS', '-1'),
    link('D', 'B', 'FF', '0'), link('B', 'D', 'FS', '2')] },
} });
const [a, b, c, d] = rows;
assert.deepEqual(rows.map(r => [r.minimumlag, r.maximumlag]), [[0, 0], [-0.1, 1.2], [-0.5, -0.5], [0.25, 0.25], [0, 0]]);
assert.deepEqual([b.numberoflags, b.numberofleads, b.numberofpredecessors, a.numberofsuccessors], [1, 1, 3, 2]);
for (const [type, from, to] of [['sf', a, b], ['ss', c, b], ['ff', d, b], ['fs', b, d]]) {
  for (const r of rows) {
    assert.equal(r[`numberof${type}successors`], r === from ? (type === 'sf' ? 2 : 1) : 0);
    assert.equal(r[`numberof${type}predecessors`], r === to || (type === 'sf' && r === c) ? 1 : 0);
  }
}
const count = (left, op) => evalMetric({ filters: { primary: { expressions: [{ left, op, right: '0' }] } },
  usePercentFormula: true, percentFormula: 'SUM(NumberOfSFSuccessors)/SUM(NumberOfSuccessors)' }, rows);
assert.equal(count('Maximum Lag', '>').primary, 2);
assert.equal(count('Minimum Lag', '<').primary, 2);
const sf = count('Number of SF Successors', '>');
assert.equal(sf.primary, 1);
assert.equal(sf.secondary, 2 / 5);
assert.equal(evalMetric({ formula: 'SUM((MaximumLag > OriginalDuration * 0.5) * 1)' }, rows).primary, 1);
console.log('PASS Fuse relationship fields, filters and formulas');
