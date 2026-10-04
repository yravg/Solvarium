// PlanLab analysis / report cluster (docs/prds/planlabai.prd.md): QSRA buffers, removal curves, tail and shape; progress statusing modes; AI
// time-location chart; custom checks, agentic review, recovery; report distribution and decisions; scheduled pulls. Pure logic, no DOM, no client data.
import { datasets } from '../src/engine/engine.js';
import { simulate } from '../src/analysis/risk/mc.js';
import { detectBuffers, zeroBuffers, simulateWithBuffers, cdfPoints, removalSteps, removalInfluence, overlayFor, tailAnalysis, detectShape, shapeText } from '../src/analysis/risk/qsra.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const section = (s) => console.log(s);
const fake = (finish, extra = {}) => ({ finish: [finish], wdIdx: Array.from({ length: 4000 }, (_, i) => i), det: { EF: { X: 0 } }, tracked: ['X'], events: [], firedBits: new Uint8Array(finish.length), ...extra });

section('QSR-009 buffers');
const P = datasets.construction();
const term = P.activities.find(a => !P.activities.some(b => b.preds.some(p => p.id === a.id)));
const withBuf = { ...P, activities: [...P.activities, { id: 'TRA1', name: 'Time risk allowance (TRA)', dur: 6, preds: [{ id: term.id, type: 'FS', lag: 0 }], req: {}, cal: term.cal }] };
const found = detectBuffers(withBuf);
ok(found.length === 1 && found[0].id === 'TRA1' && found[0].dur === 6, 'a TRA activity is detected by its name');
ok(detectBuffers(P).length === 0, 'the construction demo has no buffer');
const z = zeroBuffers(withBuf);
ok(z.project.activities.find(a => a.id === 'TRA1').dur === 0 && withBuf.activities.find(a => a.id === 'TRA1').dur === 6, 'zeroing works on a copy, the source keeps its 6 days');
const inputs = Object.fromEntries(P.activities.filter(a => a.dur >= 3).map(a => [a.id, { o: a.dur, ml: a.dur, p: Math.round(a.dur * 1.4), dist: 'tri' }]));
const rz = simulateWithBuffers(withBuf, { inputs }, { iterations: 300, seed: 5 });
const rk = simulateWithBuffers(withBuf, { inputs }, { iterations: 300, seed: 5 }, { zero: false });
ok(rz.ok && rz.buffers.handled && rz.buffers.zeroed[0].id === 'TRA1' && rz.buffers.totalWd === 6, 'the run records the zeroed buffer (id and 6 wd)');
ok(rk.buffers.handled === false && rk.buffers.found[0] === 'TRA1', 'keeping the buffer is recorded too');
const p90 = (r) => { const s = r.finish[0].slice().sort((a, b) => a - b); return r.wdIdx[s[Math.ceil(0.9 * s.length) - 1]]; };
ok(p90(rk) - p90(rz) >= 5, `P90 is ${p90(rk) - p90(rz)} wd earlier with the buffer zeroed`);

section('QSR-007 removal curves');
const events = [{ id: 'R-1', acts: ['A24'], prob: 0.9, o: 4, ml: 9, p: 15 }, { id: 'R-2', acts: ['A5'], prob: 0.2, o: 1, ml: 1, p: 2 }];
const cfg = { inputs, events };
const so = { iterations: 300, seed: 5 };
const base = simulate(P, cfg, so);
const steps = Array.from(removalSteps(P, cfg, so, base));
ok(steps.length === 3 && steps.map(s => s.done).join() === '1,2,3' && steps.every(s => s.total === 3), 'one step per event plus All Threats, "n of 3" counts up');
const rows = removalInfluence(P, cfg, so, base);
ok(rows.map(r => r.id).join() === 'R-1,R-2,ALL', 'rows R-1, R-2, ALL');
// removing an event changes the random stream, so a row carries sampling noise of a day or two at 300 iterations
ok(rows[2].shiftWd >= rows[0].shiftWd - 2 && rows[0].shiftWd > 0, `removing everything saves about as much as R-1 or more (${rows[2].shiftWd} vs ${rows[0].shiftWd} wd)`);
const cdf = cdfPoints(base);
ok(cdf.length > 1 && cdf[cdf.length - 1].p === 1 && cdf.every((c, i) => i === 0 || (c.wd > cdf[i - 1].wd && c.p > cdf[i - 1].p)), 'CDF points rise strictly to 1');
const ov = overlayFor(base, rows, 'R-1');
ok(ov && ov.without.length > 1 && ov.base.length === cdf.length && overlayFor(base, rows, 'nope') === null, 'overlay returns base and counterfactual curve, null for an unknown row');
ok(JSON.stringify(rows) === JSON.stringify(removalInfluence(P, cfg, so, base)), 'same seed, same rows');

section('QSR-010 tail analysis');
// 100 runs: finishes 0..99, event A fires only in the top 20 runs, B only in runs 90..99
const fin = Array.from({ length: 100 }, (_, i) => i), fb = new Uint8Array(200);
for (let i = 80; i < 100; i++) fb[i * 2] = 1; for (let i = 90; i < 100; i++) fb[i * 2 + 1] = 1;
const rt = fake(fin, { events: [{ id: 'A' }, { id: 'B' }], firedBits: fb, det: { EF: { X: 50 } } });
const ta = tailAnalysis(rt, { percentile: 90 });
ok(ta.threshold === 89 && ta.tailRuns === 11, 'P90 of 0..99 is 89: eleven runs at or beyond it');
ok(ta.groups[0].key === 'A+B' && ta.groups[0].n === 10 && Math.abs(ta.groups[0].share - 10 / 11) < 1e-9, 'A+B makes 10 of 11 tail runs');
ok(ta.groups[0].medianLateWd === 44.5 && ta.groups[1].key === 'A' && ta.groups[1].n === 1, 'median days late 44.5 (finish 90..99 against a deterministic 50); the lone A run is second');
ok(ta.groups[0].baseShare === 0.1, 'base share of A+B over all runs is 10 %');
ok(tailAnalysis(rt, { percentile: 50 }).tailRuns === 51, 'percentile is a choice (P50 gives 51 runs)');
ok(tailAnalysis(base, { percentile: 90 }).groups.length > 0, 'works on a real run');

section('QSR-011 shape');
const lcg = (s) => () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
const R = lcg(7), nrm = () => { let t = 0; for (let i = 0; i < 12; i++) t += R(); return t - 6; };
const tight = fake(Array.from({ length: 400 }, () => 400 + Math.round(nrm() * 0.4)));
ok(detectShape(tight).shape === 'tight', 'a narrow spread is tight');
const bi = fake(Array.from({ length: 600 }, (_, i) => (i % 10 < 7 ? 100 : 160) + Math.round(nrm() * 3)));
const sb = detectShape(bi);
ok(sb.shape === 'bimodal' && sb.outcomes.length === 2 && Math.abs(sb.outcomes[0].chance - 0.7) < 0.05 && Math.abs(sb.outcomes[1].medianWd - 160) <= 3, 'two humps are bimodal: ~70 % near 100 and ~30 % near 160');
ok(/Two outcomes: 7\d % around 10\d wd and 3\d % around 1[56]\d wd/.test(shapeText(sb)), 'bimodal text reads as two outcomes with chances: ' + shapeText(sb));
const fat = fake(Array.from({ length: 800 }, () => Math.round(100 + 6 * nrm() + (R() < 0.04 ? 80 * R() : 0))));
ok(detectShape(fat).shape === 'fat-tailed', 'a long right tail is fat-tailed');
ok(detectShape(fake(Array.from({ length: 800 }, () => Math.round(100 + 8 * nrm())))).shape === 'moderate', 'a plain bell is moderate');
ok(detectShape(fake([1, 2, 3])).shape === 'unknown', 'too few runs: unknown');

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
