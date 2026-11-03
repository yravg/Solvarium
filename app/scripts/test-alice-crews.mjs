// ALICE "trickle down" (N6 / G4, docs/roadmap/alice-parity.md): start every crew unlimited (= the CPM finish), then lower each crew type to the
// fewest units that still meets the target finish. ALICE leaves this to the user; minCrews does it. Usage: npm run test:alice
import * as E from '../src/engine/engine.js';
import { minCrews } from '../src/analysis/alice/crews.js';

let n = 0, fails = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('  FAIL ' + m); } else console.log('  ok   ' + m); };
const finishWith = (p, caps) => E.airl(p, E.makeOrder(p, 'LST'), { capOverride: caps }).makespanWd;

const p = E.buildConstruction();
const cpm = E.solveCPM(p);
const r = minCrews(p);
ok(r.target === cpm.makespanWd, 'default target = CPM finish (unlimited crews): ' + r.target);
ok(finishWith(p, r.caps) <= r.target, 'the minimum crews meet the target: ' + finishWith(p, r.caps));
for (const id of Object.keys(r.caps)) {
  if (r.caps[id] <= Math.max(...p.activities.map(a => a.req[id] || 0))) { ok(true, id + ' at its largest single demand (' + r.caps[id] + ')'); continue; }
  ok(finishWith(p, { ...r.caps, [id]: r.caps[id] - 1 }) > r.target, id + ' one fewer misses the target (' + r.caps[id] + ')');
}
const r2 = minCrews(p, { target: r.target + 10 });
ok(Object.keys(r.caps).every(id => r2.caps[id] <= r.caps[id]) && finishWith(p, r2.caps) <= r.target + 10, 'a later target never needs more crews');
ok(minCrews(p, { target: r.target - 1 }).ok === false, 'a target before the CPM finish is refused, not faked');
ok(JSON.stringify(minCrews(p).caps) === JSON.stringify(r.caps), 'deterministic');
ok(p.resources.every(x => x.cap === E.buildConstruction().resources.find(y => y.id === x.id).cap), 'the project is not changed');

console.log(`\n${n - fails}/${n} passed`);
if (fails) process.exit(1);
