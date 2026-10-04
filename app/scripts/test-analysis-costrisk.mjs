// Cost risk determinism and LD separation (F45). Repeat runs give identical cost P-values, joint
// confidence and scatter; changing the LD rate moves LD exposure but never the contingency.
import { build } from 'esbuild';
import { mkdtempSync, writeFileSync, rmSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { datasets, solveCPM } from '../src/engine/engine.js';
import { simulate } from '../src/analysis/risk/mc.js';
import { percentiles } from '../src/analysis/risk/sensitivity.js';
import { detCost, costSummary, jcl, scatterSample } from '../src/analysis/risk/jcl.js';
import { makeAnalysisContext } from '../src/analysis/context.js';
import { priceProject, xerCostRows } from '../src/analysis/timecost/costs.js';
import { projectToXER } from '../src/io/xer.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const P = datasets.construction();
const inputs = Object.fromEntries(P.activities.filter(a => a.dur >= 3).map(a => [a.id, { o: Math.round(a.dur * 0.9), ml: a.dur, p: Math.round(a.dur * 1.4), dist: 'tri' }]));
const events = [{ id: 'R1', acts: [P.activities.find(a => a.dur >= 3).id], prob: 0.4, o: 1, ml: 2, p: 5, cost: 3 }];
const cost = { items: Object.fromEntries(P.activities.filter(a => a.dur >= 3).slice(0, 6).map(a => [a.id, { timeDep: 4, fixed: 2 }])) };
const run = () => simulate(P, { inputs, events, cost }, { iterations: 600, seed: 11 });

console.log('determinism');
const a = run(), b = run();
const budget = detCost(cost), Sa = costSummary(a, budget), Sb = costSummary(b, budget);
const Pf = percentiles(a, 0);
ok(JSON.stringify(Sa) === JSON.stringify(Sb), `repeat run → identical cost P-values and contingency (P80 ${Sa.p80.toFixed(2)})`);
ok(jcl(a, 0, Pf[80] - 1, Sa.p80) === jcl(b, 0, Pf[80] - 1, Sb.p80), 'repeat run → identical joint confidence');
ok(JSON.stringify(scatterSample(a, 0)) === JSON.stringify(scatterSample(b, 0)), 'repeat run → identical scatter');
ok(a.fingerprint === b.fingerprint, 'repeat run → identical fingerprint');
const c = simulate(P, { inputs, events, cost }, { iterations: 600, seed: 12 });
ok(c.fingerprint !== a.fingerprint, 'another seed → another fingerprint');

console.log('LD separation');
const here = dirname(fileURLToPath(import.meta.url));
const tmp = mkdtempSync(join(here, '../node_modules/.an-costrisk-'));
const entry = join(tmp, 'entry.jsx');
const norm = p => JSON.stringify(p.split(String.fromCharCode(92)).join('/'));
writeFileSync(entry, `export { default as CostRisk } from ${norm(join(here, '../src/views/analysis/risk/CostRisk.jsx'))};
export { saveInputs } from ${norm(join(here, '../src/analysis/timecost/costs.js'))};
export { emptyInputs, clearInputs } from ${norm(join(here, '../src/analysis/timecost/costs.js'))};
export { pricedCost, riskState } from ${norm(join(here, '../src/views/analysis/risk/common.jsx'))};
export { renderToString } from 'react-dom/server';
export { createElement } from 'react';`);
const out = join(tmp, 'bundle.mjs');
let M = null;
try {
  await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', loader: { '.js': 'jsx' }, external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'error' });
  M = await import(pathToFileURL(out).href);
} finally { rmSync(tmp, { recursive: true, force: true }); }
const txt = h => h.replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const ctx = () => makeAnalysisContext({ tab: 'risk', subState: { risk: 'costrisk' }, go: () => {}, v: {}, E: null, project: P, cpm: solveCPM(P), datasetKey: 'custom', an: { risk: { result: a, cost, contract: { contractDate: '2024-11-29', eotWd: 0, ldDate: '2024-12-05' } } }, setAn: () => {}, toast: () => {} });
const withLd = rate => {
  const x = ctx(), base = M.emptyInputs();
  M.saveInputs(x.meta.name || 'project', x.meta.rev || 'current', { ...base, money: { ...base.money, ldRate: rate }, ldRefs: { main: { exhibit: 'C', clause: '12.4', page: '41' } } });
  const h = M.renderToString(M.createElement(M.CostRisk, { ctx: ctx() }));
  const seg = (id) => { const i = h.indexOf(`data-testid="${id}"`); return i < 0 ? '' : txt(h.slice(h.indexOf('>', i) + 1, h.indexOf('</div>', i))); };
  return { contingency: seg('risk-contingency'), all: txt(h), ld: (txt(h).match(/\d+ × [\d,.]+ = [\d,.]+/) || [''])[0] };
};
const lo = withLd(1000), hi = withLd(50000);
ok(lo.contingency && lo.contingency === hi.contingency, `contingency unchanged when the LD rate changes (${lo.contingency.trim().slice(0, 40)})`);
ok(lo.ld && hi.ld && lo.ld !== hi.ld, `LD exposure moves with the rate (${lo.ld} → ${hi.ld})`);
ok(!/ld/i.test(lo.contingency), 'contingency line carries no LD figure');

console.log('cost model from the cost source order (US-CRA01): priceProject, missing never 0, coverage, indirect rate');
{ const Q = datasets.construction(), cpmQ = solveCPM(Q);
  const mkq = (an = {}, source = null, name = 'CRA-synth') => makeAnalysisContext({ tab: 'risk', subState: { risk: 'costrisk' }, go: () => {}, v: {}, E: null, project: Q, cpm: cpmQ, datasetKey: 'custom', realMeta: { name, rev: 'U1' }, source, an: { risk: an }, setAn: () => {}, toast: () => {} });
  const base = M.emptyInputs(), put = (inp, name = 'CRA-synth') => M.saveInputs(name, 'U1', inp, { when: '2030-01-01T08:00' });
  // synthetic setup: a rate card for two resources (the rest of the schedule has no price), one lump sum, indirect 10 per week to A29
  const inp = { ...base, rates: [{ rsrc: 'LAB', rate: 50 }, { rsrc: 'EXC', rate: 100 }], lumpSums: [{ act: Q.activities.find(a => a.dur >= 3 && a.status !== 'Complete').id, amount: 1000 }], indirectEndMilestone: 'A29', money: { ...base.money, indirectRateWeek: 10 } };
  put(inp);
  const priced = M.pricedCost(mkq()), ref = priceProject(Q, cpmQ, inp, null);
  const live = Q.activities.filter(a => a.status !== 'Complete' && a.kind !== 'LOE' && (a.status === 'Active' ? (a.remain ?? a.dur) : a.dur) > 0);
  ok(priced && priced.basis === 'priceProject' && priced.priced > 0 && priced.priced + priced.missing.length === priced.of && priced.of === live.length, `activities priced by the cost source order: ${priced && priced.priced} of ${priced && priced.of}`);
  ok(Object.entries(priced.items).every(([id, c]) => c.timeDep === (ref.per[id].td || 0) && c.fixed === (ref.per[id].fixed || 0)) && priced.missing.every(id => !(id in priced.items) && ref.per[id].total == null) && priced.missing.length > 0, 'td → time-dependent, fixed → fixed; an unpriced activity is missing and left out, never 0');
  ok(JSON.stringify(priced.coverage) === JSON.stringify(ref.coverage) && priced.coverage.state !== 'full' && priced.coverage.pct < 100 && priced.sources.rates > 0 && priced.sources['lump sums'] === 1, `coverage of the driving path is priceProject's (${priced.coverage.pct}%, ${priced.coverage.state}); sources ${JSON.stringify(priced.sources)}`);
  const endEF = cpmQ.EF.A29, weeks = endEF / 7;
  ok(priced.indirect && priced.indirect.ratePerWeek === 10 && priced.indirect.endId === 'A29' && Math.abs(priced.indirect.detWeeks - weeks) < 1e-9 && !priced.indirectMissing, 'the indirect rate of Project setup is carried with its end milestone and the deterministic duration in weeks');
  ok(Math.abs(detCost(priced) - (Object.values(priced.items).reduce((t, c) => t + c.timeDep + c.fixed, 0) + 10 * weeks)) < 1e-9, 'the budget (deterministic cost) includes the indirect');
  // the same run: indirect = rate x sampled weeks, in the time-dependent part
  const flat = Object.fromEntries(Q.activities.map(a => [a.id, { o: a.dur, ml: a.dur, p: a.dur, dist: 'tri' }]));
  const r0 = simulate(Q, { inputs: flat, cost: priced }, { iterations: 40, seed: 3, tracked: ['A29'] });
  const tdSum = Object.entries(priced.items).reduce((t, [, c]) => t + c.timeDep, 0);
  ok(r0.hasCost && r0.costParts.time.every(t => Math.abs(t - (tdSum + 10 * weeks)) < 1e-6), 'zero uncertainty: the time-dependent cost of every iteration = the items + indirect rate x duration in weeks');
  const slip = simulate(Q, { inputs: Object.fromEntries(Q.activities.filter(a => a.dur >= 3).map(a => [a.id, { o: a.dur, ml: a.dur, p: a.dur * 2, dist: 'tri' }])), cost: priced }, { iterations: 200, seed: 3, tracked: ['A29'] });
  ok(slip.costParts.time.some((t, i) => t > tdSum + 10 * weeks + 1e-6 && slip.finish[0][i] > endEF) && slip.costParts.time.every((t, i) => t >= tdSum - 1e-6), 'a longer sampled duration costs more indirect: the slip shows in the time-dependent cost');
  // on screen
  const run = simulate(Q, { inputs: Object.fromEntries(Q.activities.filter(a => a.dur >= 3).map(a => [a.id, { o: Math.round(a.dur * 0.9), ml: a.dur, p: Math.round(a.dur * 1.4), dist: 'tri' }])), cost: priced }, { iterations: 300, seed: 3 });
  const raw = h => h.replace(/<!-- -->/g, ''), hqRaw = raw(M.renderToString(M.createElement(M.CostRisk, { ctx: mkq({ result: run }) })));
  const hq = txt(hqRaw);
  ok(hqRaw.includes('data-testid="risk-cost-coverage"') && hq.includes(`${priced.priced} of ${priced.of} remaining activities priced`) && hqRaw.includes('data-testid="risk-cost-missing"') && hqRaw.includes('data-testid="risk-cost-coverage-pct"') && /partial: driving path/.test(hq) && !hq.includes('No cost model'), 'Cost risk shows the coverage, the count of priced activities, the unpriced ones and the partial label');
  ok(!hqRaw.includes('data-testid="risk-cost-no-indirect"') && /Indirect 10 per week/.test(hq), 'the indirect rate line is shown');
  // no indirect rate → no indirect cost, and the screen says so
  put({ ...inp, money: { ...inp.money, indirectRateWeek: null } });
  const noInd = M.pricedCost(mkq());
  ok(noInd.indirect === null && noInd.indirectMissing === true && raw(M.renderToString(M.createElement(M.CostRisk, { ctx: mkq({ result: run }) }))).includes('data-testid="risk-cost-no-indirect"'), 'no indirect rate in Project setup: no indirect cost is charged and the screen says so');
  // nothing priced → no cost model, the coverage card says why
  put({ ...base, indirectEndMilestone: 'A29' }, 'CRA-empty');
  const none = M.pricedCost(mkq({}, null, 'CRA-empty')), hn = txt(M.renderToString(M.createElement(M.CostRisk, { ctx: mkq({}, null, 'CRA-empty') })));
  ok(none.priced === 0 && none.missing.length === none.of && hn.includes('No cost model') && hn.includes('Nothing is priced yet'), 'nothing priced: "No cost model" with the reason, no figure invented');
  // RSK-004: cost loaded from estimates alone (optional: with none there is no cost model, above). The run carries it and reports the exposure
  { put({ ...base, wbsEstimate: [{ wbs: 'Superstructure', td: 70000, fixed: 5000 }, { wbs: 'Envelope', td: 30000, fixed: 0 }], indirectEndMilestone: 'A29' }, 'CRA-est');
    const est = M.pricedCost(mkq({}, null, 'CRA-est')), under = live.filter(a => ['Superstructure', 'Envelope'].includes(a.wbs));
    const tot = Object.values(est.items).reduce((t, c) => t + c.timeDep + c.fixed, 0);
    ok(under.length > 2 && est.priced === under.length && est.sources['WBS estimate'] === under.length && Math.abs(tot - 105000) < 1e-6 && under.every(a => est.items[a.id].timeDep > 0) && est.missing.length === est.of - under.length, `RSK-004: a WBS estimate prices the work under it (${est.priced} activities, total ${Math.round(tot)}), spread by remaining duration; the rest stays unpriced`);
    const rEst = simulate(Q, { inputs: Object.fromEntries(under.map(a => [a.id, { o: a.dur, ml: a.dur, p: a.dur * 2, dist: 'tri' }])), cost: est }, { iterations: 300, seed: 3 }), sEst = costSummary(rEst, detCost(est));
    ok(rEst.hasCost && Math.abs(sEst.budget - 105000) < 1e-6 && sEst.p80 > sEst.budget && sEst.contingency === sEst.p80 - sEst.budget && sEst.p50 <= sEst.p80 && sEst.p80 <= sEst.p90, `RSK-004: the QSRA run reports the cost exposure from the estimates: P50 ${Math.round(sEst.p50)}, P80 ${Math.round(sEst.p80)}, ${Math.round(sEst.contingency)} above the estimate`);
    ok(!simulate(Q, { inputs: Object.fromEntries(under.map(a => [a.id, { o: a.dur, ml: a.dur, p: a.dur * 2, dist: 'tri' }])) }, { iterations: 100, seed: 3 }).hasCost, 'RSK-004: cost loading is optional: a run without it has no cost figures');
  }
  // cost already in the XER wins (source 1) and the XER text is read when the open file is one
  { put(inp, 'CRA-xer');
    let text = projectToXER(Q, cpmQ, { cpm: cpmQ, start: '2024-07-15' });
    const lines = text.split('\n'), ti = lines.findIndex(l => l.startsWith('%T\tTASKRSRC'));
    let first = -1; // the synthetic file has no cost column: add remain_cost to the table, 12345 on its first row, 0 elsewhere
    for (let i = ti + 1; i < lines.length && !lines[i].startsWith('%T'); i++) {
      if (lines[i].startsWith('%F')) lines[i] += '\tremain_cost';
      else if (lines[i].startsWith('%R')) { if (first < 0) first = i; lines[i] += '\t' + (i === first ? '12345' : '0'); }
    }
    ok(ti > 0 && first > 0 && lines[ti + 1].endsWith('remain_cost'), 'setup: the synthetic XER has a TASKRSRC table with a remain_cost column');
    text = lines.join('\n');
    const rows = xerCostRows(text), actId = Object.keys(rows).find(id => rows[id].cost === 12345);
    const px = M.pricedCost(mkq({}, { kind: 'xer', name: 'synthetic.xer', xer: text }, 'CRA-xer'));
    ok(actId && px.xer === true && px.items[actId].timeDep === 12345 && !M.pricedCost(mkq({}, null, 'CRA-xer')).xer, `ctx.source.xer feeds xerCostRows: ${actId} priced from the XER cost 12345 (source 1), and nothing changes without the file`);
    const hx = txt(M.renderToString(M.createElement(M.CostRisk, { ctx: mkq({}, { kind: 'xer', name: 'synthetic.xer', xer: text }, 'CRA-xer') })));
    ok(hx.includes('XER cost read'), 'the screen says the XER cost was read');
    M.clearInputs('CRA-xer'); }
  // LD stays apart: the cost P-values do not move with the LD rate (the existing check above) and the model carries no LD
  ok(!('ld' in priced) && !JSON.stringify(priced).includes('ldRate'), 'the cost model carries no LD');
  M.clearInputs('CRA-synth'); M.clearInputs('CRA-empty');
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
