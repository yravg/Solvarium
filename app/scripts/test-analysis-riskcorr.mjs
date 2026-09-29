// Correlation and branch suite (T-53-12): measured correlation, branch firing rates, seed repeatability and
// unchanged engine self-tests. Usage: npm run test:risk-correlation
import { readFileSync } from 'fs';
import * as E from '../src/engine/engine.js';
import { simulate } from '../src/analysis/risk/mc.js';
import { makeRng, pct } from '../src/analysis/risk/sample.js';
import { spearman, drawUniforms, groupIndex } from '../src/analysis/risk/correlate.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const P = E.datasets.construction(), before = JSON.stringify(P), detBefore = E.solveCPM(P).EF;
const inputs = Object.fromEntries(P.activities.filter(a => a.dur >= 3).map(a => [a.id, { o: Math.round(a.dur * 0.9), ml: a.dur, p: Math.round(a.dur * 1.4), dist: 'tri' }]));
const g = ['A25', 'A26'].filter(id => inputs[id]);

console.log('measured correlation');
for (const rho of [0.8, 0.4, -0.5]) {
  const gi = groupIndex([{ id: 'G', acts: g, rho }]), rng = makeRng(21), a = [], b = [];
  for (let i = 0; i < 3000; i++) { const U = drawUniforms(rng, g, gi, 1); a.push(U[0]); b.push(U[1]); }
  const s = spearman(a, b); ok(Math.abs(s - rho) <= 0.1, `set ${rho.toFixed(2)} → measured ${s.toFixed(3)} (within ±0.10)`);
}

console.log('branch firing');
const br = (prob) => simulate(P, { inputs, branches: [{ id: 'B1', after: 'A20', prob, o: 5, ml: 8, p: 12 }] }, { iterations: 1000, seed: 4 });
const b30 = br(0.3), bOff = simulate(P, { inputs }, { iterations: 1000, seed: 4 });
ok(Math.abs(b30.branches[0].fired / 1000 - 0.3) <= 0.05, `30 % branch fired in ${b30.branches[0].fired} of 1,000 iterations`);
const p80 = r => pct([...r.finish[0]].sort((x, y) => x - y), 0.8);
ok(p80(b30) >= p80(bOff), `P80 with the branch (${p80(b30)}) ≥ without (${p80(bOff)})`);
ok(br(1).branches[0].fired === 1000 && JSON.stringify(br(0).finish) === JSON.stringify(bOff.finish), 'probability 1 fires every time; probability 0 equals the no-branch run');

console.log('seed repeatability');
const cfg = { inputs, groups: [{ id: 'G', acts: g, rho: 0.8 }], branches: [{ id: 'B1', after: 'A20', prob: 0.3, o: 5, ml: 8, p: 12 }] };
const s1 = simulate(P, cfg, { iterations: 500, seed: 9 }), s2 = simulate(P, cfg, { iterations: 500, seed: 9 });
ok(s1.fingerprint === s2.fingerprint && JSON.stringify(s1.finish) === JSON.stringify(s2.finish) && s1.branches[0].fired === s2.branches[0].fired, 'same seed with groups and branches → same draws, firings and fingerprint');

console.log('deterministic schedule and engine self-tests unchanged');
ok(JSON.stringify(P) === before && JSON.stringify(E.solveCPM(P).EF) === JSON.stringify(detBefore), 'project and its CPM finish untouched by groups and branches');
ok(E.solveCPM(E.buildJ30()).makespan === 38, 'j30 CPM 38');
{ const root = new URL('../public/', import.meta.url);
  const p = E.buildFromSMText(readFileSync(new URL('uploads/j12051_2.sm', root), 'utf8'), 'j12051_2.sm'), bo = JSON.parse(readFileSync(new URL('best-order-227.json', root), 'utf8'));
  const res = E.airl(p, bo.order); ok(res.ok && E.auditSchedule(p, res).ok && res.makespan === 227, `j12051_2 stored order replays at ${res.makespan} d (227)`); }

console.log(fails ? `\n✗ ${fails} failed` : '\n✓ risk-correlation suite passed');
process.exit(fails ? 1 : 0);
