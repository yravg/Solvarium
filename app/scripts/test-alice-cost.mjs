// ALICE cost report (G13, docs/roadmap/alice-parity.md): per resource and per kind (crew, equipment, crane, material), direct vs idle
// cost and the utilization ratio, from one AIRL result. Idle must equal engine.computeCosts so the two never disagree. Usage: npm run test:alice
import * as E from '../src/engine/engine.js';
import { costReport } from '../src/analysis/alice/costReport.js';

let n = 0, fails = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('  FAIL ' + m); } else console.log('  ok   ' + m); };

const p = E.buildConstruction();
p.resources = p.resources.map((r, i) => ({ ...r, rate: 100 + i, kind: r.id === 'EXC' || r.id === 'PIL' ? 'equipment' : undefined }));
const res = E.airl(p, E.makeOrder(p, 'LST'));
const rep = costReport(p, res), eng = E.computeCosts(p, res);

ok(Math.abs(rep.total.idle - eng.idleCost) < 1e-9, 'idle cost equals engine.computeCosts');
for (const r of rep.resources) {
  const u = res.usage[r.id]; let busy = 0; for (let t = 0; t <= res.makespan; t++) busy += u[t];
  ok(r.busyUnitDays === busy && r.direct === busy * p.resources.find(x => x.id === r.id).rate, r.id + ' direct = busy unit-days x rate');
  ok(r.utilization > 0 && r.utilization <= 1, r.id + ' utilization in (0, 1]: ' + r.utilization.toFixed(3));
}
ok(rep.byKind.equipment && rep.byKind.crew && !rep.byKind.material, 'kinds: crew by default, equipment where set, absent kinds left out');
ok(Math.abs(rep.byKind.crew.direct + rep.byKind.equipment.direct - rep.total.direct) < 1e-9, 'kinds sum to the total');
const empty = costReport({ ...p, resources: [{ id: 'X', cap: 2, rate: 5 }] }, { ...res, usage: { X: new Int16Array(res.makespan + 2) } });
ok(empty.resources[0].utilization === 0 && empty.resources[0].idle === 0, 'an unused resource: no idle, utilization 0');

console.log(`\n${n - fails}/${n} passed`);
if (fails) process.exit(1);
