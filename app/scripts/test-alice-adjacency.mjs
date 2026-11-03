// ALICE adjacency constraint (G8, docs/roadmap/alice-parity.md; Adjacency video): a group of elements with undirected links and starting points.
// An element may start only when it is a starting point or a linked neighbour is completed; ALICE picks direction and meeting point.
// 0 starting points = "infeasible"; links never cross groups. Tunnel 1..7 examples from the video. Usage: npm run test:alice
import * as E from '../src/engine/engine.js';
import { checkGroups, solveAdjacency, elementsOf } from '../src/analysis/alice/adjacency.js';

let n = 0, fails = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('  FAIL ' + m); } else console.log('  ok   ' + m); };

// tunnel of 7 sections, one 3-day operation each, 2 boring machines
function tunnel() {
  const H = 200, acts = [];
  for (let i = 1; i <= 7; i++) acts.push({ id: 'S' + i + '.1', name: 'Bore section ' + i, dur: 3, preds: [], req: { TBM: 1 }, cal: 'wd5', crash: null, wbs: 'S' + i, alice: { element: 'S' + i } });
  return { key: 'custom', name: 'tunnel', unit: 'd', horizon: H, defaultCal: 'wd5', calendars: { wd5: E.makeCalendar('wd5', 'Mon-Fri', [1, 1, 1, 1, 1, 0, 0], 0, H) },
    resources: [{ id: 'TBM', name: 'TBM', cap: 2, rate: 0 }], activities: acts, dayCost: 0, deadlineWd: null, penaltyPerDay: 0 };
}
const chain = Array.from({ length: 6 }, (_, i) => ['S' + (i + 1), 'S' + (i + 2)]);
const els = Array.from({ length: 7 }, (_, i) => 'S' + (i + 1));
const G = (starts, name = 'Tunnel') => ({ name, elements: els, links: chain, starts });

ok(elementsOf(tunnel()).get('S3').join() === 'S3.1', 'elements from a.alice.element');
ok(checkGroups([G([])]).feasible === false && /infeasible/.test(checkGroups([G([])]).errors[0]), '0 starting points -> infeasible');
ok(checkGroups([{ name: 'A', elements: ['S1', 'S2', 'S5'], links: [['S1', 'S2']], starts: ['S1'] }]).errors.some(e => /S5/.test(e)), 'a part without a starting point is infeasible (ours: per connected part)');
ok(checkGroups([{ name: 'A', elements: ['S1', 'S2'], links: [['S1', 'S2']], starts: ['S1'] }, { name: 'B', elements: ['S3'], links: [['S2', 'S3']], starts: ['S3'] }]).errors.some(e => /across groups|not in group/.test(e)), 'a link across groups is refused');

const one = solveAdjacency(tunnel(), [G(['S1'])], { seed: 1, tries: 20 });
ok(one.ok && one.finish === 21, 'start {S1}: one front, 7 x 3 days = 21 (' + one.finish + ')');
const two = solveAdjacency(tunnel(), [G(['S1', 'S7'])], { seed: 1, tries: 40 });
ok(two.ok && two.finish <= 12, 'starts {S1, S7}, two machines: two fronts meet, finish <= 12 (' + two.finish + ')');
const mid = solveAdjacency(tunnel(), [G(['S4'])], { seed: 1, tries: 40 });
ok(mid.ok && mid.finish <= 12, 'start {S4} (shaft): branches out both ways (' + mid.finish + ')');

// property: in the result every non-start element starts no earlier than the finish of some linked neighbour
for (const [label, r, starts] of [['1 start', one, ['S1']], ['2 starts', two, ['S1', 'S7']], ['shaft', mid, ['S4']]]) {
  const res = E.airl(r.project, r.order), nb = (e) => chain.filter(l => l.includes(e)).map(l => l[0] === e ? l[1] : l[0]);
  ok(els.every(e => starts.includes(e) || nb(e).some(m => res.F[m + '.1'] <= res.S[e + '.1'])), label + ': no element starts before a neighbour is completed');
  ok(!E.findCycle(r.project.activities) && r.project.activities.every(a => a.preds.every(l => !l.soft || l.run === 'adj')), label + ': no loop, every added link soft and tagged adj');
}
ok(JSON.stringify(solveAdjacency(tunnel(), [G(['S1', 'S7'])], { seed: 1, tries: 40 }).parents) === JSON.stringify(two.parents), 'deterministic for a seed');
ok(solveAdjacency(tunnel(), [G([])]).ok === false, 'infeasible group: no run');
ok(tunnel().activities.every(a => !a.preds.length), 'input project untouched');

console.log(`\n${n - fails}/${n} passed`);
if (fails) process.exit(1);
