// test:acumen-risk — ACC-RISK.1 Acumen Risk files and semantics, hand-computed (no client data; the owner's exports are
// scored by test-acumen-risk-golden.mjs). Readers: .uncertaintytemplate, .eventtemplate (Risk Matrix: level ranges, score),
// the Activity Uncertainty and Risk Register Excel exports (rows without r="" references, as Acumen writes them).
// Semantics: TriGen, Normal, the help's spread example, the 1 % P-value window, Probability of Existence, events on the minute CPM.
import { strToU8, zipSync } from 'fflate';
import { parseUncertaintyTemplate, parseEventTemplate, impactRange, probRange, riskScore, readBook, readActivityUncertainty, readRiskRegister, sniffAcumen } from '../src/io/acumenRisk.js';
import { trigenToTri, acumenSpec, acumenInverse, spreadShares, acumenPValue, simulateAcumen, acumenSummary, acumenModel } from '../src/analysis/risk/acumen.js';
import { networkFromProject } from '../src/analysis/parity/network.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const near = (a, b, t = 1e-6) => a != null && Math.abs(a - b) <= t;

// ---------------------------------------------------------------- .uncertaintytemplate
const UT = `﻿<?xml version="1.0"?>
<RiskDistributionTemplate xmlns="http://schemas.projectacumen.com/fuse/risk"><Size>2</Size><Distributions>
<TemplatedRiskDistribution><Index>1</Index><Name>Realistic</Name><Type>Triangle</Type><Min>95</Min><Mode>100</Mode><Max>105</Max><Mean>100</Mean><StandardDeviation>1</StandardDeviation></TemplatedRiskDistribution>
<TemplatedRiskDistribution><Index>2</Index><Name>Wide &amp; normal</Name><Type>Normal</Type><Min>0</Min><Mode>0</Mode><Max>0</Max><Mean>110</Mean><StandardDeviation>5</StandardDeviation></TemplatedRiskDistribution>
</Distributions></RiskDistributionTemplate>`;
const ut = parseUncertaintyTemplate(strToU8(UT));
ok(ut.size === 2 && ut.items.length === 2, 'uncertainty template: Size and two distributions');
ok(ut.items[0].shape === 'tri' && ut.items[0].min === 95 && ut.items[0].max === 105, 'Triangle 95 / 100 / 105 %');
ok(ut.items[1].name === 'Wide & normal' && ut.items[1].shape === 'normal' && ut.items[1].mean === 110 && ut.items[1].sd === 5, 'Normal mean 110 %, SD 5 %, name unescaped');
ok(sniffAcumen(strToU8(UT)) === 'uncertaintytemplate', 'sniff: uncertainty template');

// ---------------------------------------------------------------- .eventtemplate (Risk Matrix)
const cells = (vals) => vals.map(([n, v], i) => `<ImpactCell><Index>${i + 1}</Index><ImpactName>${n}</ImpactName><Value>${v}</Value></ImpactCell>`).join('');
const LV = ['Low', 'Medium', 'High'];
const ET = `<?xml version="1.0"?>_x000D_
<RiskEventTemplate xmlns="http://schemas.projectacumen.com/fuse/risk"><Impacts>
<RiskImpact><Name>Schedule</Name><Type>Schedule</Type><IsRelative>false</IsRelative><ImpactCells>${cells([['Low', 40], ['Medium', 60], ['High', 100]])}</ImpactCells><Suffix>d</Suffix></RiskImpact>
<RiskImpact><Name>Cost</Name><Type>Cost</Type><IsRelative>false</IsRelative><ImpactCells>${cells([['Low', 1000], ['Medium', 5000], ['High', 9000]])}</ImpactCells><Prefix>$</Prefix></RiskImpact>
</Impacts><NumberOfImpactRanges>3</NumberOfImpactRanges><ImpactRanges>${LV.map(n => `<string>${n}</string>`).join('')}</ImpactRanges>
<NumberOfProbabilityImpacts>2</NumberOfProbabilityImpacts><ProbabilityImpacts>
<RiskProbabilityImpact><Name>High</Name><MinValue>0.6</MinValue><MaxValue>1</MaxValue><ProbabilityImpactCells>${LV.map((n, i) => `<ProbabilityImpactCell><ImpactName>${n}</ImpactName><Value>${(i + 1) * 3}</Value></ProbabilityImpactCell>`).join('')}</ProbabilityImpactCells></RiskProbabilityImpact>
<RiskProbabilityImpact><Name>Low</Name><MinValue>0</MinValue><MaxValue>0.6</MaxValue><ProbabilityImpactCells>${LV.map((n, i) => `<ProbabilityImpactCell><ImpactName>${n}</ImpactName><Value>${i + 1}</Value></ProbabilityImpactCell>`).join('')}</ProbabilityImpactCells></RiskProbabilityImpact>
</ProbabilityImpacts></RiskEventTemplate>`;
const et = parseEventTemplate(ET);
ok(et.impacts.length === 2 && et.impacts[0].suffix === 'd' && et.impacts[1].prefix === '$' && et.ranges.join() === 'Low,Medium,High', 'event template: two impacts, three ranges, prefix / suffix');
// help, Monte Carlo Simulation Engine: "Medium (60d) and the Low is set to 40d, the implied impact range is between 41d and 60d"
ok(JSON.stringify(impactRange(et, 'Schedule', 'Medium')) === '{"lo":40,"hi":60,"relative":false}', 'Medium schedule impact = (40, 60] (the level below to the level)');
ok(impactRange(et, 'Schedule', 'Low').lo === 0 && impactRange(et, 'Schedule', 'Negligible').hi === 0, 'the first level starts at 0; a level not in the matrix (Negligible) = no impact');
ok(JSON.stringify(probRange(et, 'High')) === '{"min":0.6,"max":1}', 'probability range of High');
ok(riskScore(et, 'High', 'Low', 'High') === 9 && riskScore(et, 'Low', 'Medium', 'Negligible') === 2 && riskScore(et, 'Low', 'Negligible') === null, 'score = the probability row at the higher of schedule / cost impact');

// ---------------------------------------------------------------- Excel exports (cells without r="")
const xlsx = (sheets) => {
  const sst = [], si = s => { let k = sst.indexOf(s); if (k < 0) { k = sst.length; sst.push(s); } return k; };
  const files = {
    '[Content_Types].xml': strToU8('<Types/>'),
    'xl/workbook.xml': strToU8(`<workbook><sheets>${sheets.map(([n], i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`<Relationships>${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`),
  };
  sheets.forEach(([, rows], i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(`<worksheet><sheetData>${rows.map(r => `<row>${r.map(v => (v == null ? '<c/>' : typeof v === 'number' ? `<c><v>${v}</v></c>` : `<c t="s"><v>${si(v)}</v></c>`)).join('')}</row>`).join('')}</sheetData></worksheet>`);
  });
  files['xl/sharedStrings.xml'] = strToU8(`<sst>${sst.map(s => `<si><t>${s.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</t></si>`).join('')}</sst>`);
  return zipSync(files);
};
const AU = ['SourceId', 'Id', 'Description', 'Dur. Uncertainty Distribution', 'Rem. Dur.', 'Min Rem. Dur.', 'Min %', 'Most Likely Rem. Dur.', 'Most Likely %', 'Max Rem. Dur.', 'Max %', 'Mean Rem. Dur.', 'Mean %', 'Std Deviation Dur.', 'Prob. Of Existence'];
const book = readBook(xlsx([['Activity Uncertainty', [AU,
  ['A', 'A', 'Act A', 'Triangle', 240, 240, 1, 252, 1.05, 264, 1.1, null, 0, null, 1],
  ['B', 'B', 'Act B', 'None', 480, null, null, null, null, null, null, null, null, null, 1],
  ['C', 'C', 'Act C', 'Normal', 100, null, null, null, null, null, null, 110, 1.1, 5, 0.8]]]]));
const au = readActivityUncertainty(book);
ok(au.length === 3 && au[0].shape === 'tri' && au[0].minPct === 1 && au[0].maxPct === 1.1 && au[0].rem === 240, 'Activity Uncertainty: Triangle row (fractions of Rem. Dur.)');
ok(au[1].shape === null && au[2].shape === 'normal' && au[2].poe === 0.8 && au[2].sd === 5, "'None' = no uncertainty; Normal with SD and Probability of Existence");
ok(sniffAcumen(xlsx([['x', [['a']]]])) === 'xlsx', 'sniff: xlsx');

const evHead = [['Risk', null, null, null, null, null, 'Current', null, null, null, 'Mitigation', null, null, null, 'Mitigated', null, null, null],
  ['Enabled', 'Absolute Mapping', 'ID', 'Type', 'Name', 'Shape', 'Probability', 'Schedule', 'Cost', 'Score', 'Enabled', 'Description', 'Duration', 'Cost', 'Probability', 'Schedule', 'Cost', 'Score']];
const lnHead = [['Mapping', null, 'Current', null, null, null, null, null, null, null, 'Mitigation', null, 'Mitigated'],
  ['Activity', 'Risk', 'Min Probability', 'Max Probability', 'Min Duration', 'Most Likely Duration', 'Max Duration', 'Min Cost', 'Most Likely Cost', 'Max Cost', 'Duration', 'Cost', 'Min Probability', 'Max Probability', 'Min Duration', 'Most Likely Duration', 'Max Duration']];
const reg = readRiskRegister(readBook(xlsx([
  ['Events', [...evHead, ['Yes', 'No', 'R1', 'Threat', 'Late steel', 'Triangle', 'High', 'Medium', 'Negligible', 6, 'Yes', 'Expedite', '0d', 0, 'Low', 'Low', 'Negligible', 1],
    ['No', 'Yes', 'R2', 'Opportunity', 'Early access', 'Uniform', 'Low', 'Low', 'Low', 1, 'No', null, '0d', 0, 'Low', 'Low', 'Low', 1]]],
  ['Links', [...lnHead, ['A', 'R1', 0.6, 1, 0, 0, 0, 0, 0, 0, '0d', 0, 0, 0.6], ['B', 'R1', 0.6, 1, 2, 3, 4, 0, 0, 0, '0d', 0, 0, 0.6, 1, 1, 1]]],
  ['Template', [[ET]]]])));
ok(reg.events.length === 2 && reg.events[0].prob === 'High' && reg.events[0].sched === 'Medium' && reg.events[0].post.prob === 'Low' && reg.events[0].mitigation.enabled, 'register Events: two-row header groups (Current / Mitigated)');
ok(!reg.events[1].enabled && reg.events[1].absolute && reg.events[1].type === 'Opportunity' && reg.events[1].shape === 'uni', 'register: Enabled, Absolute Mapping, Type, Shape');
ok(reg.links.length === 2 && reg.links[1].cur.maxDur === 4 && reg.links[1].post.minDur === 1 && reg.links[0].cur.minProb === 0.6, 'register Links: Current / Mitigated Min / ML / Max');
ok(reg.template && reg.template.ranges.length === 3, "register Template sheet = the Risk Matrix (with Excel's _x000D_)");

// ---------------------------------------------------------------- distributions
// TriGen 8 (P10) / 10 / 12 (P90): t = 3.618 on each side (symmetric), so the triangle is 6.382 / 10 / 13.618.
const tg = trigenToTri(8, 10, 12, 0.1, 0.9);
ok(near(tg.o, 6.382, 1e-3) && near(tg.p, 13.618, 1e-3), `TriGen 8 / 10 / 12 at P10 / P90 -> Triangle ${tg.o.toFixed(3)} / 10 / ${tg.p.toFixed(3)}`);
const F = (x, { o, ml, p }) => (x <= ml ? (x - o) ** 2 / ((p - o) * (ml - o)) : 1 - (p - x) ** 2 / ((p - o) * (p - ml)));
const tg2 = trigenToTri(9, 10, 15, 0.2, 0.95);
ok(near(F(9, tg2), 0.2, 1e-9) && near(F(15, tg2), 0.95, 1e-9), 'TriGen asymmetric: CDF 0.20 at Min, 0.95 at Max');
const nrm = acumenSpec('normal', { mean: 110, sd: 5 });
ok(near(acumenInverse(nrm, 0.5), 1.1) && near(acumenInverse(nrm, 0.8413447), 1.15, 1e-5), 'Normal 110 % SD 5 %: median 1.10, +1 SD at 0.8413');
ok(acumenInverse(acumenSpec('normal', { mean: 10, sd: 50 }), 0.001) === 0, 'a negative Normal draw is held at 0');
ok(near(acumenInverse(acumenSpec('tri', { min: 100, ml: 100, max: 300 }), 0.75), 3 - Math.sqrt(0.25 * 2 * 2)), 'Triangle in % of remaining duration -> fractions');

// ---------------------------------------------------------------- spread (help, Absolute Mapping: A 17 d, B 65 d, impact 120 to 150 d)
const sh = spreadShares([17, 65], false);
ok([120, 150].map(v => Math.round(v * sh[0])).join() === '25,31' && [120, 150].map(v => Math.round(v * sh[1])).join() === '95,119', 'spread 120-150 d over A 17 d / B 65 d = A 25-31, B 95-119');
ok(spreadShares([17, 65], true).join() === '1,1', 'absolute mapping: each gets the full impact');

// ---------------------------------------------------------------- P-values: the 1 % of iterations centred on the P-value
const s1000 = Float64Array.from({ length: 1000 }, (_, i) => i + 1);
ok(acumenPValue(s1000, 50) === 500.5 && acumenPValue(s1000, 80) === 800.5, 'P50 of 1..1000 = mean of the 10 iterations 496..505 = 500.5 (P80: 796..805)');
ok(acumenPValue(s1000, 0) === 1 && acumenPValue(s1000, 100) === 1000 && acumenPValue(s1000, 99) === 990.5, 'P0 = best, P100 = worst iteration; P99 window held inside the sample');
const sm = acumenSummary([3, 1, 2, 10], 0);
ok(sm.mean === 4 && sm.meanP === 75 && sm.p0 === 1 && sm.p100 === 10, 'summary: mean 4 is the P75 (3 of 4 iterations on or before it), P0 / P100');

// ---------------------------------------------------------------- simulation on the minute CPM (24 h calendar, day 0 = 2025-01-06)
const cal = { c24: { hoursPerDay: 24, week: [1, 1, 1, 1, 1, 1, 1], day0: 0 } };
const H = 60; // minutes per hour (unit 1 min)
const proj = acts => ({ calendars: cal, defaultCal: 'c24', horizon: 200, activities: acts });
const DAY = 86400000;
// A 10 d and B 20 d in parallel into C (0 d). A Uniform 100-300 % (10-30 d): C = max(20, A), E = 0.5 x 20 + 0.5 x 25 = 22.5 d, P50 = 20 d, P75 = 25 d.
{
  const net = networkFromProject(proj([{ id: 'A', dur: 10 }, { id: 'B', dur: 20 }, { id: 'C', dur: 0, preds: [{ id: 'A' }, { id: 'B' }] }]), '2025-01-06');
  const m = { unc: new Map([[0, { spec: acumenSpec('uni', { min: 100, ml: 200, max: 300 }) }]]), track: [2] };
  const r = simulateAcumen(net, m, { iterations: 20000, seed: 1 }); // N = 20,000: SE of the mean 0.03 d, of P75 0.06 d; tolerances about 3 SE
  const d0 = net.dataDate, s = acumenSummary(r.samples[0], r.det[0]), d = ms => (ms - d0) / DAY;
  ok(near(d(r.det[0]), 20), 'deterministic C = 20 d');
  ok(near(d(s.mean), 22.5, 0.1) && near(d(s.p[50]), 20, 0.05) && near(d(s.p[75]), 25, 0.2), `max(20, U(10, 30)): mean ${d(s.mean).toFixed(2)} (22.5), P50 ${d(s.p[50]).toFixed(2)} (20), P75 ${d(s.p[75]).toFixed(2)} (25)`);
  const again = simulateAcumen(net, m, { iterations: 20000, seed: 1 });
  ok(again.samples[0].every((v, i) => v === r.samples[0][i]), 'same seed, same iterations');
  const gone = simulateAcumen(net, { unc: new Map([[0, { spec: acumenSpec('uni', { min: 300, ml: 300, max: 300 }), poe: 0 }]]), track: [2] }, { iterations: 50 });
  ok(gone.samples[0].every(v => v === r.det[0]), 'Probability of Existence 0: the 30 d activity is left out, C stays at 20 d');
}
// events: A 17 d and B 65 d in series; one event (probability 1, Uniform 120-150 d) mapped to both.
{
  const acts = [{ id: 'A', dur: 17 }, { id: 'B', dur: 65, preds: [{ id: 'A' }] }];
  const net = networkFromProject(proj(acts), '2025-01-06');
  const ev = absolute => ({ prob: 1, acts: [0, 1], absolute, impact: { dist: 'uni', o: 120 * 24 * H, ml: 135 * 24 * H, p: 150 * 24 * H } });
  const run = absolute => { const r = simulateAcumen(net, { events: [ev(absolute)], track: [1] }, { iterations: 2000, seed: 3 }), s = acumenSummary(r.samples[0], r.det[0]); return [(s.p0 - net.dataDate) / DAY, (s.p100 - net.dataDate) / DAY]; };
  const [lo, hi] = run(false);
  ok(lo >= 202 - 1e-6 && lo < 203 && hi <= 232 + 1e-6 && hi > 231, `spread in series: finish 82 + 120..150 = ${lo.toFixed(1)}..${hi.toFixed(1)} d`);
  const [alo, ahi] = run(true);
  ok(alo >= 322 - 1e-6 && alo < 324 && ahi <= 382 + 1e-6 && ahi > 380, `absolute in series: 82 + 2 x 120..150 = ${alo.toFixed(1)}..${ahi.toFixed(1)} d`);
  const never = simulateAcumen(net, { events: [{ ...ev(false), prob: 0 }], track: [1] }, { iterations: 100 });
  ok(never.samples[0].every(v => v === never.det[0]), 'probability 0: no impact');
  // two threats on B in one iteration: the larger counts (max rule), an opportunity takes off its own largest
  const two = simulateAcumen(net, { events: [{ prob: 1, acts: [1], absolute: true, impact: { dist: 'uni', o: 10 * 24 * H, ml: 10 * 24 * H, p: 10 * 24 * H } },
    { prob: 1, acts: [1], absolute: true, impact: { dist: 'uni', o: 4 * 24 * H, ml: 4 * 24 * H, p: 4 * 24 * H } },
    { prob: 1, acts: [1], absolute: true, opportunity: true, impact: { dist: 'uni', o: 3 * 24 * H, ml: 3 * 24 * H, p: 3 * 24 * H } }], track: [1] }, { iterations: 5 });
  ok(two.samples[0].every(v => near((v - net.dataDate) / DAY, 82 + 10 - 3)), 'parallel risks on one activity: largest threat 10 d - largest opportunity 3 d = 89 d');
}
// acumenModel: rows by activity code, a register event at its matrix level (Medium = (40, 60] d, absolute matrix, spread A / B 50:50)
{
  const net = networkFromProject(proj([{ id: 'A', dur: 10 }, { id: 'B', dur: 10, preds: [{ id: 'A' }] }]), '2025-01-06');
  const rows = [{ id: 'A', shape: 'tri', minPct: 1, mlPct: 1.05, maxPct: 1.1, rem: 240 }, { id: 'Z', shape: 'tri', minPct: 1, mlPct: 1, maxPct: 1 }];
  const register = { template: et, events: [{ id: 'R1', enabled: true, type: 'Threat', shape: 'tri', prob: 'High', sched: 'Medium', mitigation: { enabled: true }, post: { prob: 'Low', sched: 'Low' } }],
    links: ['A', 'B'].map(act => ({ act, risk: 'R1', cur: { minProb: 0.6, maxProb: 1 }, post: { minProb: 0, maxProb: 0.6 } })) };
  const m = acumenModel(net, { unc: rows, register, hourUnits: H, track: ['B'] });
  ok(m.unc.size === 1 && m.missing.join() === 'Z' && m.track.join() === '1', 'model: uncertainty by code, unknown code reported, tracked code');
  ok(m.events.length === 1 && near(m.events[0].prob, 0.8) && m.events[0].impact.o === 40 * H && m.events[0].impact.p === 60 * H && m.events[0].acts.join() === '0,1', 'event: High = mean of (0.6, 1) = 0.8, Medium = 40-60 (matrix unit x hour units), both links');
  const post = acumenModel(net, { register, mitigated: true, hourUnits: H });
  ok(near(post.events[0].prob, 0.3) && post.events[0].impact.p === 40 * H, 'mitigated: Low probability 0.3, Low impact 0-40');
}

console.log(fails ? `\n${fails} FAILED` : '\nacumen risk: all passed');
process.exit(fails ? 1 : 0);
