// W19 area density (G45): people per work area per day, and the areas above a limit. Hand-computed on a 4-activity schedule.
// Usage: npm run test:alice
import { areasOf, areaDensity } from '../src/workspace/logic/areaDensity.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : '  got ' + JSON.stringify(a)));
const act = (id, dur, req, wbs) => ({ id, name: id, dur, req, wbs, preds: [] });
const P = {
  activities: [act('A', 3, { LAB: 4, CRANE: 1 }, 'W1'), act('B', 3, { LAB: 2 }, 'W1'), act('C', 2, { LAB: 3 }, 'W2'), act('M', 0, {}, 'W2')],
  resources: [{ id: 'LAB', name: 'Labour', kind: 'crew' }, { id: 'CRANE', name: 'Crane', kind: 'equipment' }],
  ext: { F16: { codes: { A: { Area: 'North' }, B: { Area: 'North' }, C: { Area: 'South' } } } },
};
const sched = { S: { A: 0, B: 1, C: 0, M: 3 }, F: { A: 3, B: 4, C: 2, M: 3 } };

// source order: site blocks, then a location-type code, then the WBS
let a = areasOf(P);
ok(a.source === 'code' && a.type === 'Area', 'with no site blocks the Area code is the area');
eq([a.of.get('A'), a.of.get('C'), a.of.get('M')], [['North'], ['South'], undefined], 'A in North, C in South, the milestone in none');
const site = { ...P, ext: { ...P.ext, F193: { blocks: [{ id: 'b1', name: 'Block 1', shape: 'rect', x: 0, y: 0, w: 100, h: 60, text: { value: '', size: 14 }, tasks: ['A', 'C'] }, { id: 'b2', name: 'Block 2', shape: 'rect', x: 120, y: 0, w: 100, h: 60, text: { value: '', size: 14 }, tasks: ['C'] }] } } };
a = areasOf(site);
ok(a.source === 'site' && JSON.stringify(a.of.get('C')) === JSON.stringify(['Block 1', 'Block 2']), 'site blocks win; a task tied to two blocks counts in both');
const noCode = { ...P, ext: {} };
a = areasOf(noCode);
ok(a.source === 'wbs' && JSON.stringify(a.of.get('A')) === JSON.stringify(['W1']), 'without codes or blocks the WBS is the area');

// North: A (4 people, crane is equipment) days 0-2, B (2) days 1-3  ->  [4, 6, 6, 2]; South: C (3) days 0-1 -> [3, 3, 0, 0]
const d = areaDensity(P, sched, { limit: 5 });
const north = d.areas.find(r => r.area === 'North'), south = d.areas.find(r => r.area === 'South');
eq(north.perDay, [4, 6, 6, 2], 'North people per day 4, 6, 6, 2 (the crane is not a person)');
eq([north.peak, north.peakDay, north.overDays, north.over], [6, 1, 2, true], 'North peaks at 6 on day 1 and is above 5 on 2 days');
eq(south.perDay, [3, 3, 0, 0], 'South people per day 3, 3, 0, 0');
eq([south.peak, south.overDays, south.over], [3, 0, false], 'South stays within 5');
eq(d.areas.map(r => r.area), ['North', 'South'], 'areas sorted by name');
ok(d.days === 4 && d.source === 'code', 'four days on the grid, source reported');
eq(areaDensity(P, sched, { limit: { North: 6, South: 2 } }).areas.map(r => [r.over, r.overDays]), [[false, 0], [true, 2]], 'a limit per area: North at 6 is not above 6, South above 2 on 2 days');
eq(areaDensity(P, sched, {}).areas.map(r => r.over), [false, false], 'no limit set flags nothing');
eq(areaDensity({ ...P, activities: [] }, { S: {}, F: {} }, {}).areas, [], 'an empty schedule has no areas');
ok(JSON.stringify(P).includes('CRANE') && P.activities[0].req.LAB === 4, 'the input was not changed');

if (fails) { console.log('\n' + fails + ' failed'); process.exit(1); }
console.log('\narea density ok');
