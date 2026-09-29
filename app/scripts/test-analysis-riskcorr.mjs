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

console.log('stored groups and branches (per project version)');
{ const C = await import('../src/analysis/risk/correlate.js'), { createStore } = await import('../src/projects/store.js');
  const m = {}, st = createStore({ E, storage: { getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } } });
  const pj = await st.createProject({ project: E.datasets.construction(), name: 'Corr', startDate: '2024-07-01' }), cid = pj.cutoffs[0].id, rm = C.riskModelStore(st, cid);
  const ids = new Set(P.activities.map(a => a.id));
  ok(/−1.00 and \+1.00/.test(rm.saveGroup({ name: 'Marine works', acts: g, rho: 1.4 }, ids).error) && /two activities/.test(rm.saveGroup({ name: 'Marine works', acts: [g[0]], rho: 0.5 }, ids).error) && /unknown activity/.test(rm.saveGroup({ name: 'X', acts: ['A25', 'ZZ'], rho: 0.5 }, ids).error), 'group: strength outside ±1, fewer than two activities and unknown activities refused');
  ok(/probability/.test(rm.saveBranch({ name: 'Rework weld', prob: 0, after: 'A20', o: 1, ml: 2, p: 3 }, ids).error) && /O ≤ ML ≤ P/.test(rm.saveBranch({ name: 'Rework weld', prob: 0.3, after: 'A20', o: 5, ml: 2, p: 3 }, ids).error), 'branch: zero probability and O > ML refused');
  const gr = rm.saveGroup({ name: 'Marine works', acts: g, rho: 0.8 }, ids).row, bb = rm.saveBranch({ name: 'Rework weld', prob: 0.3, after: 'A20', o: 5, ml: 8, p: 12 }, ids).row;
  rm.saveGroup({ ...gr, rho: 0.6 }, ids);
  ok(rm.groups().length === 1 && rm.groups()[0].rho === 0.6 && rm.branches()[0].name === 'Rework weld', 'create, read and update a group and a branch');
  const run = simulate(P, { inputs, groups: rm.groups(), branches: rm.branches() }, { iterations: 500, seed: 4 });
  ok(run.ok && run.branches[0].fired > 0 && JSON.stringify(P) === before && JSON.stringify(E.solveCPM(P).EF) === JSON.stringify(detBefore), 'stored group and branch feed the simulation; the deterministic schedule is unchanged');
  const v2 = await st.saveVersion(cid, { cutoff_date: '2024-08-01' }), r2 = C.riskModelStore(st, v2.id);
  r2.deleteBranch(bb.id);
  ok(r2.groups()[0].rho === 0.6 && r2.branches().length === 0 && rm.branches().length === 1, 'groups and branches carry into the next version; deleting there leaves the older version'); }

console.log('fragnet branches');
{ const M = await import('../src/analysis/risk/mc.js');
  const fr = { id: 'B9', name: 'Rework weld', prob: 0.3, after: 'A20', o: 15, ml: 20, p: 30, steps: [{ name: 'Re-inspect', o: 10, ml: 12, p: 18 }], rejoin: 'A29' };
  const on = simulate(P, { inputs, branches: [fr] }, { iterations: 1000, seed: 4 }), off = simulate(P, { inputs }, { iterations: 1000, seed: 4 });
  const prep = M.prepare(P, { branches: [fr] });
  ok(prep.ok && prep.project.activities.find(a => a.id === 'BR:B9.1').preds[0].id === 'BR:B9' && prep.project.activities.find(a => a.id === 'A29').preds.some(q => q.id === 'BR:B9.1'), 'fragnet chain: Rework weld → Re-inspect, tied back into A29 Test & commissioning');
  ok(Math.abs(on.branches[0].fired / 1000 - 0.3) <= 0.05 && p80(on) > p80(off), `two-step fragnet fired in ${on.branches[0].fired} of 1,000; P80 ${p80(on)} later than without (${p80(off)})`);
  ok(JSON.stringify(P) === before && !P.activities.some(a => a.id.startsWith('BR:')), 'fragnet activities exist only inside the simulation; the schedule is unchanged');
  const loop = M.branchProblems(P, [{ ...fr, rejoin: 'A18' }]), self = M.branchProblems(P, [{ ...fr, rejoin: 'A20' }]), step = M.branchProblems(P, [{ ...fr, steps: [{ name: 'Re-inspect', o: 5, ml: 3, p: 4 }] }]);
  ok(loop[0].code === 'loop' && self[0].code === 'rejoin-self' && step[0].code === 'step-range' && M.branchProblems(P, [fr]).length === 0, 'loop (tie back into a predecessor), tie back into itself and a bad step range are refused');
  const blocked = simulate(P, { inputs, branches: [{ ...fr, rejoin: 'A18' }] }, { iterations: 50, seed: 4 });
  ok(blocked.ok === false && /loop/.test(blocked.error), 'a looping branch blocks the run instead of being ignored'); }

console.log('matrix consistency');
{ const C = await import('../src/analysis/risk/correlate.js');
  const bad = [{ id: 'G1', acts: ['A', 'B'], rho: 0.9 }, { id: 'G2', acts: ['B', 'C'], rho: 0.9 }, { id: 'G3', acts: ['A', 'C'], rho: -0.9 }];
  const m = C.checkMatrix(bad), fix = m.suggestion.changes.map((c, i) => ({ id: 'H' + i, acts: [c.a, c.b], rho: c.to }));
  ok(!m.ok && m.minEig < 0 && m.suggestion.changes.length === 3 && C.checkMatrix(fix).ok, `contradicting strengths refused (min eigenvalue ${m.minEig.toFixed(2)}); nearest valid suggestion ${m.suggestion.changes.map(c => c.to).join(' / ')} passes the check`);
  const dup = C.checkMatrix([{ id: 'G1', acts: ['A', 'B'], rho: 0.6 }, { id: 'G2', acts: ['B', 'A'], rho: 0.3 }]);
  ok(!dup.ok && dup.conflicts[0].groups.join() === 'G1,G2', 'one pair with two strengths from two groups is a conflict');
  ok(C.checkMatrix([{ id: 'G1', acts: ['A', 'B', 'C'], rho: 0.6 }, { id: 'G2', acts: ['C', 'D'], rho: -0.5 }]).ok && C.checkMatrix([]).ok, 'consistent groups and no groups pass');
  const ev = C.eigSym([[2, 1], [1, 2]]).values.sort(); ok(Math.abs(ev[0] - 1) < 1e-9 && Math.abs(ev[1] - 3) < 1e-9, 'eigen solver: [[2,1],[1,2]] → 1, 3'); }

console.log(fails ? `\n✗ ${fails} failed` : '\n✓ risk-correlation suite passed');
process.exit(fails ? 1 : 0);
