// RS-FLD.10 golden cases of the Risk analysis fields (spiderFields/risk.js over analysis/risk/threeScenarios.js) for engine-rs/golden/fields-risk.json
// (gen-engine-golden.mjs): each case is riskInput(...) of a synthetic or demo project and the rows riskRows gives on it. Synthetic only, never client data.
import * as E from '../src/engine/engine.js';
import { a20Project } from '../src/workspace/logic/riskScenarios.js';
import { simulate } from '../src/analysis/risk/mc.js';
import { riskInput, riskRows } from '../src/workspace/logic/spiderFields/risk.js';

const day0 = Date.UTC(2009, 6, 16);
const one = (label, p, ctx, withFlows = false, edit = null) => {
  const input = JSON.parse(JSON.stringify(riskInput(p, ctx, p.activities, withFlows)));
  if (edit) edit(input);
  return { label, input, rows: riskRows(input) };
};
// F60 versions: optimistic 70 %, pessimistic 130..190 % of the duration, a pessimistic day cost
export const withVersions = (p) => {
  const opt = {}, pes = {};
  p.activities.forEach((a, i) => { if (a.dur > 0 && i % 3 !== 2) { opt[a.id] = Math.max(0, Math.round(a.dur * 0.7)); pes[a.id] = Math.round(a.dur * (1.3 + (i % 4) * 0.2)); } });
  return { ...p, ext: { ...(p.ext || {}), F60: { opt: { durs: opt }, pes: { durs: pes, dayCost: 10 } } } };
};
// a short seeded run with uniform, triangle and lognormal inputs, every input activity tracked
export const runOf = (p, n) => {
  const acts = p.activities.filter(a => a.dur > 0).slice(0, 12), inputs = {};
  acts.forEach((a, i) => { inputs[a.id] = { o: a.dur * 0.8, ml: a.dur, p: a.dur * 1.7, dist: ['uni', 'tri', 'logn'][i % 3] }; });
  return simulate(p, { inputs, tracked: acts.map(a => a.id) }, { iterations: n, seed: 7 });
};

export function riskGolden() {
  const cases = [], a20 = a20Project();
  const f43 = (model, prob) => ({ ...a20, ext: { ...a20.ext, F43: { prob, model, probs: { 'act:A2': 30, 'act:A4': '', 'act:A3': ' 12.5 ' } } },
    activities: a20.activities.map(a => (a.id === 'A5' ? { ...a, targetFin: 33 } : a)) });
  for (const [model, prob] of [['spider', 70], ['tri', '55'], ['uniform', null], ['spider', 120], ['spider', -3], ['spider', true], ['pert', 70], ['pert', 10], ['pert', 97.5]]) cases.push(one(`a20/${model}/${prob}`, f43(model, prob), { day0 }));
  // an unknown curve model: riskCurves.js throws, no three-scenario rows
  cases.push(one('a20/unknown-model', f43('nope', 70), { day0 }));
  // a run: finishes of the tracked activities, the inputs, NPV / IRR per iteration
  const p = f43('spider', 70), run = runOf(p, 40);
  cases.push(one('a20/run', p, { day0, risk: run }, true));
  // hand-made Monte Carlo inputs: a flat triangle, a non-text distribution (a triangle), no input, an untracked activity, flows without an IRR
  cases.push(one('a20/run-edited', p, { day0, risk: run }, true, (inp) => {
    const [x1, x2, x3, x4] = inp.acts;
    x1.mc.spec = { o: 5, ml: 5, p: 5, dist: 'tri' };
    x2.mc.spec = { ...x2.mc.spec, dist: 5 };
    x3.mc.spec = null;
    x4.mc.k = -1; x4.mc.finish = null;
    const s1 = inp.scen.acts.find(x => x.id === x1.id); s1.irr = [0.3, 0.1, 0.2]; s1.cirr = 0.15; // an IRR triple out of order
    if (x1.flows) x1.flows = x1.flows.map((v, i) => (i % 2 ? null : { npv: v && v.npv, irr: i % 3 ? undefined : i % 4 ? '0.25' : 0.05 }));
  }));
  // lognormal inputs (Math.log / Math.exp and the normal inverse), a degenerate one (P not above ML), the PERT curve
  cases.push(one('a20/run-logn', f43('pert', 80), { day0, risk: run }, false, (inp) => {
    inp.acts.forEach((x, i) => { x.mc.spec = i === 3 ? { o: 2, ml: 6, p: 6, dist: 'logn' } : { o: x.dur * 0.6, ml: x.dur, p: x.dur * (1.5 + i / 3), dist: 'logn' }; });
  }));
  // no day 0, no scenarios
  cases.push(one('a20/no-versions', { ...a20, ext: {}, activities: a20.activities.map((a, i) => ({ ...a, targetFin: i ? 10 * i : undefined })) }, {}));
  // the demo projects with synthetic versions, with and without a run
  for (const [key, mk] of [['construction', E.buildConstruction], ['j30', E.buildJ30]]) {
    const q = withVersions(mk());
    cases.push(one('demo/' + key, q, { day0 }));
    cases.push(one('demo/' + key + '/run', q, { day0, risk: runOf(q, 25) }, true));
  }
  return { keys: 'per activity the RISK_KEYS values of risk.js', cases };
}
