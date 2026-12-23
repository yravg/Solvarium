import assert from 'node:assert/strict';
import { datasets, solveCPM } from '../src/engine/engine.js';
import { compareSteps } from '../src/projects/demoRisk.js';
import { printModel } from '../src/views/simple/scenarioPrintModel.js';

const project = datasets.construction();
const start = '2024-07-15';
const cards = [...compareSteps(project, start, 'Compare scenarios: 6 days delay vs 2 days recovery')];
const result = { start, cards, history: [], name: project.name };
const before = structuredClone(result);
const printed = printModel(result);
assert.deepEqual(result, before);
assert.notEqual(printed, result);
assert.deepEqual(printed.cards.map(c => c.end), ['2024-11-20', '2024-11-28', '2024-11-18']);
assert.deepEqual({ ...printed, cards: printed.cards.map(({ rows, ...card }) => card) }, result);
const date = day => new Date(Date.UTC(2024, 6, 15 + day)).toISOString().slice(0, 10);
for (const card of printed.cards) {
  const plan = solveCPM(card.project);
  assert.equal(card.rows.length, card.total);
  assert.equal(card.rows.at(-1).finish, card.end);
  const milestones = new Map(card.milestones.map(m => [m.id, m.date]));
  assert.equal(milestones.size, 2);
  card.project.activities.forEach(({ id, name }, i) => {
    assert.deepEqual(card.rows[i], {
      id, name, milestone: milestones.has(id), start: milestones.get(id) ?? date(plan.S[id]),
      finish: milestones.get(id) ?? date(plan.F[id] - 1), critical: plan.critical.has(id),
    });
  });
}
console.log('Scenario print model: 3 scenarios, all activity dates, milestones and critical flags passed.');
