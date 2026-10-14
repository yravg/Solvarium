// The synthetic Spider file of the assignment-row suites (test-gantt-asgtree.mjs, test-gantt-assign-ui.mjs): hand-computed, no client data.
// Activity A (16 h): crew CRW = 1 G + 2 W + pool BUL (B1, B2), the pool picked B2, a resource of its own X; activity B (8 h): G with no cost in the file; F: no assignment.
import { build, act, link, sd } from './spider-synth.mjs';

const res = (code, name) => ({ Code: code, Name: name, Number: '2', Calen: 'CAL' });
const a = (op, rc, n, x = {}) => ({ OperCode: op, ResCode: rc, Number: String(n), Load: '100', ...x });
export const asgFile = () => build({
  acts: [act('A', 16, { Name: 'Layout', VolPlan: '100', Unit: 'm' }), act('B', 8, { Name: 'Backfill' }), act('F', 8, { Name: 'Free' })],
  links: [link('A', 'B')],
  over: {
    resources: [res('G', 'Grader'), res('W', 'Worker'), res('B1', 'Bull one'), res('B2', 'Bull two'), res('X', 'Extra')],
    resourcesCosts: [['G', 10], ['W', 5], ['B1', 7], ['B2', 9], ['X', 3]].map(([r, h]) => ({ ResCode: r, CostCode: 'c', Hour: String(h) })),
    resourcesMults: [{ Code: 'CRW', Name: 'Crew', ContentCodes: '1 G R 100 |2 W R 100 |1 BUL P 100' }],
    resourcesSkills: [{ Code: 'BUL', Name: 'Bulldozer', ContentCodes: 'R B1 100 |R B2 100' }],
    assignsResourcesMults: [{ OperCode: 'A', Code: 'CRW', Number: '1', CostTotal: '500' }],
    assignsResourcesSkills: [{ OperCode: 'A', Code: 'BUL', Number: '1', CostTotal: '100', ResMultCode: '1' }],
    assigns: [a('A', 'G', 1, { Start: sd(2024, 1, 1, 8), Fin: sd(2024, 1, 2, 17), CostTotal: '160', Prod: '105' }), a('A', 'W', 2, { Start: sd(2024, 1, 1, 9), Fin: sd(2024, 1, 2, 12), CostTotal: '240' }),
      a('A', 'B2', 1, { Start: sd(2024, 1, 1, 8), Fin: sd(2024, 1, 2, 17), CostTotal: '100' }), a('A', 'X', 1, { Start: sd(2024, 1, 2, 8), Fin: sd(2024, 1, 2, 17), CostTotal: '50' }), a('B', 'G', 1)],
  },
});
