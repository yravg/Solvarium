// test:acumen-risk — ACC-RISK.1 Acumen Risk files and semantics, hand-computed (no client data; the owner's exports are
// scored by test-acumen-risk-golden.mjs). Readers: .uncertaintytemplate, .eventtemplate (Risk Matrix: level ranges, score),
// the Activity Uncertainty and Risk Register Excel exports (rows without r="" references, as Acumen writes them).
// Semantics: TriGen, Normal, the help's spread example, the 1 % P-value window, Probability of Existence, events on the minute CPM.
import { strToU8, zipSync } from 'fflate';
import { parseUncertaintyTemplate, parseEventTemplate, impactRange, probRange, riskScore, readBook, readActivityUncertainty, readRiskRegister, sniffAcumen, scoreColor } from '../src/io/acumenRisk.js';
import { trigenToTri, acumenSpec, acumenInverse, spreadShares, acumenPValue, simulateAcumen, acumenSummary, acumenModel, acumenDrivers, riskRangeFactor, acumenMitigation, acumenHistogram, dotnetRandom, roundEven } from '../src/analysis/risk/acumen.js';
import { normalizeSettings, normalizeFiles, saveAcumen, loadAcumen } from '../src/analysis/risk/acumenState.js';
import { networkFromProject } from '../src/analysis/parity/network.js';
import { readAfwTree, readAcumenRiskResults, readRiskOutputs } from '../src/io/afw.js';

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
  // Acumen's sampler is .NET System.Random(Seed): new Random(1).NextDouble() = 0.24866858415709278, 0.11074397718102856, ... (Random(0):
  // 0.7262432699679598), one draw per uncertain activity in activity order each iteration (read from the owner's run: every sampled
  // activity's Duration histogram, 639 activities x 1000 iterations, equals ours with these draws).
  const R1 = dotnetRandom(1), R0 = dotnetRandom(0);
  ok([R1(), R1(), R1(), R1(), R1()].join() === '0.24866858415709278,0.11074397718102856,0.46701067987224587,0.7716041220219825,0.657518893786482' && R0() === 0.7262432699679598, '.NET Random(1) / Random(0): the first NextDouble values');
  const two = simulateAcumen(net, { unc: new Map([[1, { spec: acumenSpec('uni', { min: 100, ml: 150, max: 200 }) }], [0, { spec: acumenSpec('uni', { min: 100, ml: 200, max: 300 }) }]]), track: [2] }, { iterations: 2, seed: 1, durations: true });
  const dd = two.durations, n3 = 3;
  ok(dd[0] === Math.round(10 * 24 * H * (1 + 2 * 0.24866858415709278)) && dd[1] === Math.round(20 * 24 * H * (1 + 0.11074397718102856)) &&
    dd[n3] === Math.round(10 * 24 * H * (1 + 2 * 0.46701067987224587)) && dd[n3 + 1] === Math.round(20 * 24 * H * (1 + 0.7716041220219825)), 'iteration draws in activity order (A first, B second), whatever the order of the rows');
  const withEv = simulateAcumen(net, { unc: new Map([[0, { spec: acumenSpec('uni', { min: 100, ml: 150, max: 200 }) }], [1, { spec: acumenSpec('uni', { min: 100, ml: 150, max: 200 }) }]]), track: [2],
    events: [{ id: 'E', prob: 0.5, acts: [0], absolute: true, impact: { dist: 'uni', o: 24 * H, ml: 24 * H, p: 24 * H } }] }, { iterations: 2, seed: 1, durations: true });
  ok(withEv.durations[1] === dd[1] && withEv.durations[n3 + 1] === dd[n3 + 1], 'events draw from their own stream: B (no event) keeps its draws when an event is added');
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
  // help, Mapping Parallel Risks: series is the default (impacts add up); parallel = the larger of each parallel risk and the series sum
  const fixed = (d, extra = {}) => ({ prob: 1, acts: [1], absolute: true, impact: { dist: 'uni', o: d * 24 * H, ml: d * 24 * H, p: d * 24 * H }, ...extra });
  const fin = evs => simulateAcumen(net, { events: evs, track: [1] }, { iterations: 5 }).samples[0].map(v => (v - net.dataDate) / DAY);
  ok(fin([fixed(10), fixed(4), fixed(3, { opportunity: true })]).every(v => near(v, 82 + 10 + 4 - 3)), 'series risks on one activity: 10 d + 4 d threats - 3 d opportunity = 93 d');
  ok(fin([fixed(10, { parallel: [true] }), fixed(4, { parallel: [true] })]).every(v => near(v, 82 + 10)), 'all parallel: the longest threat, 10 d -> 92 d');
  ok(fin([fixed(10, { parallel: [true] }), fixed(4), fixed(3)]).every(v => near(v, 82 + 10)) && fin([fixed(5, { parallel: [true] }), fixed(4), fixed(3)]).every(v => near(v, 82 + 7)),
    'parallel 10 d vs series 4 + 3 d: the parallel one (92 d); parallel 5 d vs series 7 d: the series sum (89 d)');
  // help, Monte Carlo Simulation Engine: probability drawn in the level's range times the impact, every iteration (47 % x 53 d = 24.9 d)
  const mul = simulateAcumen(net, { probMode: 'multiply', events: [fixed(10, { prob: 0.5, pMin: 0.4, pMax: 0.6 })], track: [1] }, { iterations: 4000, seed: 2 }).samples[0].map(v => (v - net.dataDate) / DAY);
  const mm = mul.reduce((s, v) => s + v, 0) / mul.length;
  ok(mul.every(v => v >= 82 + 4 - 1e-3 && v <= 82 + 6 + 1e-3) && near(mm, 87, 0.05), `multiply: 10 d x U(0.4, 0.6) every iteration -> 86..88 d, mean ${mm.toFixed(3)} (87)`);
  const oh = simulateAcumen(net, { overhead: true, events: [fixed(0, { overhead: [2 * 24 * H] })], track: [1] }, { iterations: 3 }).samples[0].map(v => (v - net.dataDate) / DAY);
  ok(oh.every(v => near(v, 84)), 'mitigation overhead (Including Overhead): +2 d on the mapped activity -> 84 d');
}
// drivers [Risk Drivers]: A 10 d and B 5 d into milestone C; a sure 4 d event on A; B Uniform 100-300 % (5..15 d).
// C's driving path is A (14 d) unless B > 14 d, i.e. B's factor > 2.8: 10 % of iterations. Criticality A 90 %, B 10 %.
// At P50 (1 % window, all B < 14 d) the drivers are A: risk 4 d from the event, no uncertainty; the event: 1 activity, up to 4 d.
// The driver window counts from the latest finish (acumenDrivers, ASSUMED): driver P1 = the 1 % latest iterations, where B drives.
// An event's activity count = the activities it delayed while on the driving path in ANY iteration: E1 counts A (1) also at P1,
// where its total is 0 (A is off the window's paths). A second event E2 on A and B never occurs: count 0, so it is not listed.
{
  const net = networkFromProject(proj([{ id: 'A', dur: 10 }, { id: 'B', dur: 5 }, { id: 'C', dur: 0, preds: [{ id: 'A' }, { id: 'B' }] }]), '2025-01-06');
  const r = simulateAcumen(net, { unc: new Map([[1, { spec: acumenSpec('uni', { min: 100, ml: 200, max: 300 }) }]]), track: [2],
    events: [{ id: 'E1', prob: 1, acts: [0], absolute: true, impact: { dist: 'uni', o: 4 * 24 * H, ml: 4 * 24 * H, p: 4 * 24 * H } },
      { id: 'E2', prob: 0, acts: [0, 1], absolute: true, impact: { dist: 'uni', o: 24 * H, ml: 24 * H, p: 24 * H } }] }, { iterations: 10000, seed: 5, trace: true });
  const dv = acumenDrivers(r, 0, 50), D = 24 * H, A = dv.acts.find(x => x.i === 0);
  ok(near(dv.crit[0], 0.9, 0.01) && near(dv.crit[1], 0.1, 0.01) && dv.crit[2] === 1, `criticality on C's driving path: A ${dv.crit[0].toFixed(3)} (0.9), B ${dv.crit[1].toFixed(3)} (0.1), C itself 1`);
  ok(A && near(A.risk / D, 4) && A.unc === 0 && dv.acts.every(x => x.i !== 1), 'P50 drivers: A delayed 4 d by the event, B not on the path');
  ok(dv.events.length === 1 && dv.events[0].id === 'E1' && near(dv.events[0].total / D, 4) && dv.events[0].acts === 1 && near(dv.events[0].upTo / D, 4), 'event driver: total 4 d, 1 activity, up to 4 d');
  const top = acumenDrivers(r, 0, 1), B = top.acts.find(x => x.i === 1);
  ok(B && B.unc / D > 9 && !top.acts.some(x => x.i === 0), `driver P1 (latest 1 %): B's own uncertainty (${(B ? B.unc / D : 0).toFixed(2)} d over its 5 d) drives C, A is off the path`);
  ok(top.events.length === 1 && (top.events[0] || {}).id === 'E1' && top.events[0].total === 0 && top.events[0].acts === 1,
    'driver P1: E1 total 0 (A off the window), 1 activity (A delayed on the path in other iterations); E2 never occurs, not listed');
}
// own path: A 10 d -SS-> B 5 d -FS-> C. B's driving link is SS, so only A's start drives: a sure 4 d event on A is not on C's path.
{
  const net = networkFromProject(proj([{ id: 'A', dur: 10 }, { id: 'B', dur: 5, preds: [{ id: 'A', type: 'SS' }] }, { id: 'C', dur: 0, preds: [{ id: 'B' }] }]), '2025-01-06');
  const r = simulateAcumen(net, { track: [2], events: [{ id: 'E1', prob: 1, acts: [0], absolute: true, impact: { dist: 'uni', o: 4 * 24 * H, ml: 4 * 24 * H, p: 4 * 24 * H } }] }, { iterations: 100, trace: true });
  const dv = acumenDrivers(r, 0, 50);
  ok(near((r.samples[0][0] - net.dataDate) / DAY, 5) && dv.crit[0] === 1 && !dv.acts.some(x => x.i === 0) && dv.events.length === 0,
    'SS-driven: A is on the walk (criticality 1) but not on the own path; E1 delays nothing there (not listed)');
}
// event draws: each event its own .NET Random(event seed XOR run seed), three NextDouble per iteration (u0 probability in the band,
// u1 < it = occurs, u2 impact), the amount rounded to whole hours (half to even). Event seed 6, run seed 3: Random(5).
{
  ok(roundEven(2.5) === 2 && roundEven(3.5) === 4 && roundEven(2.4) === 2 && roundEven(2.6) === 3, '.NET Math.Round: half to even');
  const net = networkFromProject(proj([{ id: 'A', dur: 10 }]), '2025-01-06');
  const ev = { id: 'E', seed: 6, prob: 0.5, pMin: 0.2, pMax: 0.8, acts: [0], absolute: true, impact: { dist: 'uni', o: 10 * H, ml: 15 * H, p: 20 * H } };
  const r = simulateAcumen(net, { events: [ev], track: [0], hourUnits: H }, { iterations: 40, seed: 3, durations: true });
  const R = dotnetRandom(5), want = [];
  for (let it = 0; it < 40; it++) { const p = 0.2 + 0.6 * R(), occ = R() < p, u = R(); want.push(10 * 24 * H + (occ ? roundEven((10 * H + 10 * H * u) / H) * H : 0)); }
  ok(want.every((d, it) => r.durations[it] === d) && new Set(want).size > 2, 'event: Random(6 ^ 3) drawn 3 times per iteration, whole hours');
  const r2 = simulateAcumen(net, { events: [{ ...ev, seed: undefined }], track: [0], hourUnits: H }, { iterations: 40, seed: 3, durations: true }), R2 = dotnetRandom(0 ^ 3);
  ok(Array.from({ length: 40 }, () => { const p = 0.2 + 0.6 * R2(), occ = R2() < p, u = R2(); return 10 * 24 * H + (occ ? roundEven(10 + 10 * u) * H : 0); }).every((d, it) => r2.durations[it] === d),
    'event without a seed: its index (0) stands for it');
}
// minutes: the schedule takes the sampled duration cut down to whole minutes, the Duration histogram the rounded value.
// A 10 d Uniform 100-300 %: raw = 14400 (1 + 2 u) min with u = Random(1) in order.
{
  const net = networkFromProject(proj([{ id: 'A', dur: 10 }]), '2025-01-06');
  const r = simulateAcumen(net, { unc: new Map([[0, { spec: acumenSpec('uni', { min: 100, ml: 200, max: 300 }) }]]), track: [0] }, { iterations: 20, seed: 1, durations: true });
  const R = dotnetRandom(1), raw = Array.from({ length: 20 }, () => 10 * 24 * H * (1 + 2 * R()));
  ok(raw.some(x => Math.round(x) !== Math.floor(x)) && raw.every((x, it) => r.samples[0][it] === net.dataDate + Math.floor(x) * 60000 && r.durations[it] === Math.round(x)),
    'schedule: floor of the sampled minutes; durations: rounded');
}
// acumenModel: rows by activity code, a register event at its matrix level (Medium = (40, 60] d, absolute matrix, spread A / B 50:50)
{
  const net = networkFromProject(proj([{ id: 'A', dur: 10 }, { id: 'B', dur: 10, preds: [{ id: 'A' }] }]), '2025-01-06');
  const rows = [{ id: 'A', shape: 'tri', minPct: 1, mlPct: 1.05, maxPct: 1.1, rem: 240 }, { id: 'Z', shape: 'tri', minPct: 1, mlPct: 1, maxPct: 1 }];
  const register = { template: et, events: [{ id: 'R1', enabled: true, type: 'Threat', shape: 'tri', prob: 'High', sched: 'Medium', mitigation: { enabled: true }, post: { prob: 'Low', sched: 'Low' } }],
    links: ['A', 'B'].map(act => ({ act, risk: 'R1', cur: { minProb: 0.6, maxProb: 1 }, post: { minProb: 0, maxProb: 0.6 } })) };
  const m = acumenModel(net, { unc: rows, register, hourUnits: H, track: ['B'] });
  ok(m.events[0].perAct.every(x => x.o === 20 * H && x.p === 30 * H && x.ml === 25 * H), 'Medium 40-60 h over A / B (10 d each): each link 20 / 25 / 30 h');
  // A 1 d, B 2 d, A linked twice: one link per activity; shares 1/3, 2/3 -> A 13.3 -> 13 / 20 h, B 26.7 -> 27 / 40 h, Most Likely the middle
  const net2 = networkFromProject(proj([{ id: 'A', dur: 1 }, { id: 'B', dur: 2, preds: [{ id: 'A' }] }]), '2025-01-06');
  const reg2 = { ...register, links: ['A', 'B', 'A'].map(act => ({ act, risk: 'R1', cur: { minProb: 0.6, maxProb: 1 }, post: { minProb: 0, maxProb: 0.6 } })) };
  const pa = acumenModel(net2, { register: reg2, hourUnits: H }).events[0];
  ok(pa.acts.join() === '0,1' && pa.perAct[0].o === 13 * H && pa.perAct[0].p === 20 * H && pa.perAct[0].ml === 16.5 * H && pa.perAct[1].o === 27 * H && pa.perAct[1].p === 40 * H && pa.perAct[1].ml === 33.5 * H,
    'per-link values: a repeated link counts once; range x share rounded to whole hours, Most Likely = (Min + Max) / 2');
  ok(m.unc.size === 1 && m.missing.join() === 'Z' && m.track.join() === '1', 'model: uncertainty by code, unknown code reported, tracked code');
  ok(m.events.length === 1 && near(m.events[0].prob, 0.8) && m.events[0].impact.o === 40 * H && m.events[0].impact.p === 60 * H && m.events[0].acts.join() === '0,1', 'event: High = mean of (0.6, 1) = 0.8, Medium = 40-60 (matrix unit x hour units), both links');
  const post = acumenModel(net, { register, mitigated: true, hourUnits: H });
  ok(near(post.events[0].prob, 0.3) && post.events[0].impact.p === 40 * H, 'mitigated: Low probability 0.3, Low impact 0-40');
  ok(near(m.events[0].pMin, 0.6) && near(m.events[0].pMax, 1) && !m.overhead, 'event carries its probability range (High = 0.6..1); No Mitigation has no overhead');
  ok(acumenModel(net, { register, scenario: 'uncertainty', hourUnits: H }).events.length === 0, 'Uncertainty Only: no risk events');
  // Mitigated, Including Overhead: the event's 4 h mitigation spread over A / B (10 d each) = 2 h on each
  register.events[0].mitigation = { enabled: true, duration: 4, durationUnit: 'h' };
  const incl = acumenModel(net, { register, scenario: 'incl', hourUnits: H }), excl = acumenModel(net, { register, scenario: 'excl', hourUnits: H });
  ok(incl.overhead && incl.events[0].overhead.join() === `${2 * H},${2 * H}` && !excl.overhead && !excl.events[0].overhead, 'Including Overhead: 4 h mitigation -> 2 h on each of A / B; Excluding: none');
  // Mitigation steps [Comparing Risk Mitigation Steps]: step 1 = Low / Medium with 2 d, step 2 = Low / Low with 1 d (8 h days)
  register.steps = [{ id: 'R1', enabled: true, step: 1, prob: 'Low', sched: 'Medium', duration: 2, durationUnit: 'd' }, { id: 'R1', enabled: true, step: 2, prob: 'Low', sched: 'Low', duration: 1, durationUnit: 'd' }];
  const s0 = acumenModel(net, { register, steps: { id: 'R1', upTo: 0 }, hourUnits: H }).events[0], s1 = acumenModel(net, { register, steps: { id: 'R1', upTo: 1 }, hourUnits: H }).events[0];
  const s2 = acumenModel(net, { register, steps: { id: 'R1', upTo: 2 }, hourUnits: H }).events[0];
  ok(near(s0.prob, 0.8) && !s0.overhead && near(s1.prob, 0.3) && s1.impact.p === 60 * H && s1.overhead.join() === `${8 * H},${8 * H}`, 'steps 0 / 1: unmitigated; step 1 = Low probability, Medium impact, 2 d overhead (8 h on A and on B)');
  ok(s2.impact.p === 40 * H && s2.overhead.join() === `${12 * H},${12 * H}`, 'steps 1..2: Low impact, cumulative 3 d overhead (12 h on each)');
}
// Executive Briefing figures: "The Deterministic - 3% is ...", the Risk Range Factor
{
  const s = acumenSummary([5, 5, 6, 7, 8, 9, 10, 11, 12, 13], 5, [50], 0);
  ok(s.detP === 20 && near(s.rrf, (13 - 5) / 5), 'Deterministic - 20 %: 2 of 10 iterations on or before it; RRF = range 8 / det duration 5');
  ok(riskRangeFactor(7 * DAY, 100, 100) === 0 && near(riskRangeFactor(5, 0, 10), 0.5), 'RRF of a finish milestone (det start = det finish) = 0 %, as every owner briefing reports');
}
// Risk Register Color Thresholds (eventtemplate Thresholds: HexColor ARGB, UpperBound, nil on the last band); help default without them
{
  const thr = parseEventTemplate(ET.replace('</RiskEventTemplate>', '<Thresholds><Threshold><HexColor>#FF008000</HexColor><UpperBound>4</UpperBound></Threshold><Threshold><HexColor>#FFFF0000</HexColor><UpperBound xsi:nil="true" /></Threshold></Thresholds></RiskEventTemplate>')).thresholds;
  ok(thr.length === 2 && thr[0].color === '#008000' && thr[0].upTo === 4 && thr[1].upTo === null, 'colour thresholds: green <= 4, red above');
  ok(scoreColor(thr, 4) === '#008000' && scoreColor(thr, 5) === '#FF0000' && scoreColor(thr, null) === null, 'score 4 green, 5 red, no score no colour');
  ok(et.thresholds.map(t => t.upTo).join() === '8,16,' && scoreColor(et.thresholds, 9) === '#FFFF00', 'no thresholds in the file: the help default Green <= 8, Yellow <= 16, Red');
}
// Risk Exposure histogram: one-day bars from the first sample's day, cumulative frequency at each bar's end
{
  const h = acumenHistogram([DAY * 10 + 5, DAY * 10 + 9, DAY * 12, DAY * 12.5]);
  ok(h.x0 === DAY * 10 && h.hits.join() === '2,0,2' && h.cum.join() === '0.5,0.5,1', `histogram: hits ${h.hits} (2,0,2), cumulative ${h.cum}`);
}
// Mitigation Analysis [Comparing Risk Mitigation Steps]: A 10 d -> B 10 d; R1 (High 0.6-1 x Medium 40-60 h, absolute on A) with
// step 1 = probability Low (0-0.6), step 2 = impact Low (0-40 h). Contribution to B at P50 falls step by step; cumulative 2 d / 3 d.
{
  const net = networkFromProject(proj([{ id: 'A', dur: 10 }, { id: 'B', dur: 10, preds: [{ id: 'A' }] }]), '2025-01-06');
  const register = { template: et, events: [{ id: 'R1', enabled: true, absolute: true, type: 'Threat', shape: 'uni', prob: 'High', sched: 'Medium', mitigation: { enabled: true }, post: { prob: 'Low', sched: 'Low' } }],
    links: [{ act: 'A', risk: 'R1', cur: { minProb: 0.6, maxProb: 1 }, post: {} }],
    steps: [{ id: 'R1', enabled: true, step: 1, prob: 'Low', sched: 'Medium', duration: 2, durationUnit: 'd', cost: 100 }, { id: 'R1', enabled: true, step: 2, prob: 'Low', sched: 'Low', duration: 1, durationUnit: 'd', cost: 50 }] };
  const mit = acumenMitigation(net, { register, hourUnits: H, track: ['B'] }, 'R1', { iterations: 4000, seed: 3, p: 50 });
  const c = mit.bars.map(b => b.contribution / H);
  ok(mit.bars.length === 3 && mit.bars[0].step === null && mit.first.i === 0 && mit.first.start === net.dataDate, 'No Mitigation + 2 steps; first exposure = A at its start');
  ok(c[0] > 40 && c[0] <= 60 && c[1] === 0 && c[2] === 0, `P50 contribution: ${c.map(v => v.toFixed(1))} h (no mitigation fires at 0.8 -> 40-60 h; Low probability 0.3 -> none at P50)`);
  ok(mit.bars[1].cumDur === 16 * H && mit.bars[2].cumDur === 24 * H && mit.bars[2].cumCost === 150 && near(mit.bars[2].reduction / H, c[0]), 'cumulative 2 d / 3 d (8 h days), cost 150, reduction = the no-mitigation contribution');
}
// persistence (acumenState.js): untrusted saved rows are clamped / dropped; outside the store the bag lives in localStorage
{
  const n = normalizeSettings({ iterations: '1e9', seed: -5, scenario: 'bogus', mitigated: true, pValue: 140, unit: 'x', track: 7 });
  ok(n.iterations === 100000 && n.seed === 1 && n.scenario === 'excl' && n.pValue === 100 && n.unit === 'd' && n.track === '' && n.fixedSeed === true, 'settings clamped; old mitigated flag = Mitigated, Excluding Overhead');
  const f = normalizeFiles({ unc: { rows: 'x' }, register: { events: [], links: [] }, utpl: { items: [] }, matrix: { tpl: {} } });
  ok(!f.unc && f.register && f.register.steps.length === 0 && f.utpl && !f.matrix, 'files: wrong shapes dropped, a register without steps gets []');
  const mem = new Map();
  globalThis.localStorage = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) };
  const ctx = { isDemo: true };
  ok(saveAcumen(ctx, { unc: { name: 'u.xlsx', rows: [{ id: 'A' }] }, scenario: 'incl' }, 'files') === null && saveAcumen(ctx, { scenario: 'incl', pValue: 70 }, 'settings') === null, 'save files and settings');
  const back = loadAcumen(ctx);
  ok(back.unc && back.unc.rows[0].id === 'A' && back.scenario === 'incl' && back.pValue === 70 && back.register === null, 'reload restores the files and the settings');
  globalThis.localStorage = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } };
  ok(/Quota/.test(saveAcumen(ctx, {}, 'settings')), 'storage full: the error comes back for the toast');
  delete globalThis.localStorage;
}

// ---------------------------------------------------------------- stored results: the .afw object tree and the .riskoutputs file
{
  const cat = (...xs) => { const out = []; for (const x of xs) out.push(...(typeof x === 'number' ? [x] : x)); return out; };
  const le = (v, n) => Array.from({ length: n }, (_, i) => Number((BigInt(v) >> BigInt(8 * i)) & 255n));
  const f64 = (v) => { const a = new Uint8Array(8); new DataView(a.buffer).setFloat64(0, v, true); return [...a]; };
  const u16s = (s) => [...s].flatMap(c => [c.charCodeAt(0), 0]);
  const mem = (name, v) => cat(le(2 * name.length, 3), u16s(name), v);
  const str = (id, s) => cat(2, le(id, 4), le(2 * s.length, 3), u16s(s));
  const ty = (id, s) => cat(2, le(id, 4), le(s.length, 3), [...s].map(c => c.charCodeAt(0)));
  const obj = (id, type, ...ms) => cat(0x22, le(id, 4), type, le(ms.length, 2), ...ms);
  const coll = (id, type, items) => cat(0x22, le(id, 4), type, 0, le(items.length, 4), ...items);
  const TICKS0 = 621355968000000000n, ticks = (ms) => le(TICKS0 + BigInt(ms) * 10000n, 8);
  const T1 = Date.UTC(2025, 3, 9, 17), T2 = Date.UTC(2025, 3, 10, 17);
  const event = obj(30, ty(8, 'Acumen.Fuse.Business.Risk.RiskEvent'), mem('Id', str(31, 'EV1')));
  const results = (id, det, finish, crit) => obj(id, ty(id + 100, 'Acumen.Fuse.Business.Risk.ScheduleAnalysisResult' + id), mem('DeterministicDuration', f64(det)),
    mem('Finish', obj(id + 1, ty(id + 200, 'Acumen.Fuse.Business.Risk.Distribution' + id), mem('Table', coll(id + 2, ty(id + 300, 'System.Collections.Generic.Dictionary`2[[System.DateTime, mscorlib],[System.Int32, mscorlib]]'), finish.map(([t, n]) => cat(0, ticks(t), le(n, 4))))))),
    mem('Criticality', obj(id + 3, ty(id + 400, 'Acumen.Fuse.Business.Risk.Contribution' + id), mem('Events', coll(id + 4, ty(id + 500, 'System.Collections.Generic.Dictionary`2[[Acumen.Fuse.Business.Risk.RiskEvent, Fuse],[System.Int32, mscorlib]]'), crit)), mem('Logic', f64(0)), mem('Uncertainty', f64(1.5)))));
  const act = obj(20, ty(3, 'Acumen.Fuse.Business.Activity'), mem('Id', str(21, 'A1')), mem('RiskAnalysisResults', results(40, 2, [[T1, 3], [T2, 1]], [cat(event, le(3, 4))])));
  const proj = obj(2, ty(2, 'Acumen.Fuse.Business.Project'),
    mem('ActivityList', coll(10, ty(4, 'System.Collections.Generic.List`1[[Acumen.Fuse.Business.Activity, Fuse]]'), [act])),
    mem('RiskAnalysis', obj(11, ty(5, 'Acumen.Fuse.Business.Risk.RiskAnalysis'), mem('Settings', obj(12, ty(6, 'Acumen.Fuse.Business.Risk.RiskAnalysisSettings'), mem('Iterations', le(4, 4)), mem('Seed', le(7, 4)),
      mem('Tornado', obj(13, ty(7, 'Acumen.Fuse.Business.Risk.Outputs.TornadoSettings'), mem('CalculateRiskExposureAt', str(14, 'P80')))))))),
    mem('RiskAnalysisResults', results(60, 9, [[T2, 4]], [cat(4, le(30, 4), le(2, 4))])));
  const afw = new Uint8Array(cat(2, le(15, 4), le(1, 2), mem('Projects', coll(1, ty(1, 'System.Collections.Generic.List`1[[Acumen.Fuse.Business.Project, Fuse]]'), [proj]))));
  const r = readAcumenRiskResults(afw), a = r.activities.get('A1');
  ok(r.iterations === 4 && r.seed === 7 && r.exposureAt === 'P80' && r.activities.size === 1, 'afw tree: Settings Iterations / Seed (raw int32) and the Tornado P-value');
  ok(a.deterministicDuration === 2 && a.finish.length === 2 && a.finish[0][0] === T1 && a.finish[0][1] === 3 && a.finish[1][0] === T2, 'afw tree: Finish histogram of DateTime ticks (00 marker) -> [ms, iterations]');
  ok(a.criticality.events.length === 1 && a.criticality.events[0][0] === 'EV1' && a.criticality.events[0][1] === 3 && a.criticality.uncertainty === 1.5, 'afw tree: criticality by event (object key), Uncertainty the last raw double');
  ok(r.project.deterministicDuration === 9 && r.project.criticality.events[0][0] === 'EV1' && r.project.criticality.events[0][1] === 2, 'afw tree: a 04 reference resolves to the event object defined earlier');
  let bad = null; try { readAfwTree(new Uint8Array([2, 0, 0, 0, 0, 1, 0, 7, 0, 0])); } catch (e) { bad = e.message; }
  ok(/readAfwTree/.test(bad || ''), 'afw tree: a member that cannot be read throws with its byte position');
  // .riskoutputs: 2 iterations x 3 activities; iteration 0 drives relationships 5 (+60 min) and 7 (-30 min), iteration 1 none
  const s1 = cat(le(6, 4), ...[[0, 0, 1], [0, 1, 0], [0, 2, 1], [1, 0, 0], [1, 1, 1], [1, 2, 1]].map(([i, j, c]) => cat(le(i, 4), le(j, 4), c)));
  const s2 = cat(le(2, 4), le(2, 4), le(5, 4), le(60, 4), le(7, 4), le(2 ** 32 - 30, 4), le(0, 4));
  const o2 = 44 + s1.length, o3 = o2 + s2.length;
  const ro = readRiskOutputs(new Uint8Array(cat(le(3, 4), le(0, 8), le(44, 8), le(0, 4), le(o2, 8), le(0, 4), le(o3, 8), s1, s2, le(2, 4), le(0, 8))));
  ok(ro.version === 3 && ro.iterations === 2 && ro.activities === 3 && [...ro.critical].join('') === '101011', 'riskoutputs: section 1 = critical flag per iteration x activity');
  ok(ro.driving[0].get(5) === 60 && ro.driving[0].get(7) === -30 && ro.driving[1].size === 0, 'riskoutputs: section 2 = driving relationships with signed minutes');
}

// co-critical tied branches (ACC-RISK.10): A (10 d + 4 d E1 = 14 d) and B (10 d + 4 d E2 = 14 d) tie into milestone C.
// Default trace keeps the first driving link (PROJ_FLOOR stability); coCritical: true walks all tied driving links from hourKernel.drvs(i).
{
  const net = networkFromProject(proj([
    { id: 'A', dur: 10 },
    { id: 'B', dur: 10 },
    { id: 'C', dur: 0, preds: [{ id: 'A' }, { id: 'B' }] },
  ]), '2025-01-06');
  const evs = [
    { id: 'E1', prob: 1, acts: [0], absolute: true, impact: { dist: 'uni', o: 4 * 24 * H, ml: 4 * 24 * H, p: 4 * 24 * H } },
    { id: 'E2', prob: 1, acts: [1], absolute: true, impact: { dist: 'uni', o: 4 * 24 * H, ml: 4 * 24 * H, p: 4 * 24 * H } },
  ];
  const rSingle = simulateAcumen(net, { track: [2], events: evs }, { iterations: 20, seed: 1, trace: true });
  const dvSingle = acumenDrivers(rSingle, 0, 80);
  ok(dvSingle.crit[0] === 1 && dvSingle.crit[1] === 0, 'default single-driver walk keeps first tied link (backward-compatible with PROJ_FLOOR)');
  const rCo = simulateAcumen(net, { track: [2], events: evs }, { iterations: 20, seed: 1, trace: true, coCritical: true });
  const dvCo = acumenDrivers(rCo, 0, 80), D = 24 * H;
  const e1 = dvCo.events.find(e => e.id === 'E1'), e2 = dvCo.events.find(e => e.id === 'E2');
  ok(dvCo.crit[0] === 1 && dvCo.crit[1] === 1 && dvCo.crit[2] === 1, 'coCritical walk marks both tied parallel branches critical (matching .riskoutputs section 1)');
  ok(e1 && e2 && near(e1.total / D, 4) && near(e2.total / D, 4) && e1.acts === 1 && e2.acts === 1, 'coCritical walk attributes delay on both tied parallel branches');
  // Diamond where X feeds A via FS (own=1) and B via SS (own=0), and A/B tie into C: X must retain own=1 so its risk event counts.
  const netDia = networkFromProject(proj([
    { id: 'X', dur: 6 },
    { id: 'A', dur: 4, preds: [{ id: 'X', type: 'FS' }] },
    { id: 'B', dur: 14, preds: [{ id: 'X', type: 'SS' }] },
    { id: 'C', dur: 0, preds: [{ id: 'A' }, { id: 'B' }] },
  ]), '2025-01-06');
  const rDia = simulateAcumen(netDia, { track: [3], events: [{ id: 'EX', prob: 1, acts: [0], absolute: true, impact: { dist: 'uni', o: 4 * 24 * H, ml: 4 * 24 * H, p: 4 * 24 * H } }] },
    { iterations: 20, seed: 1, trace: true, coCritical: true });
  const dvDia = acumenDrivers(rDia, 0, 80), ex = dvDia.events.find(e => e.id === 'EX');
  ok(dvDia.crit[0] === 1 && dvDia.crit[1] === 1 && dvDia.crit[2] === 1 && ex && near(ex.total / D, 4), 'coCritical diamond merges own=1 across SS/FS convergence');
  // Mixed FS + FF tie: A (10 d) --FS--> C (4 d, EF=14 d) and B (14 d) --FF--> C (EF=14 d -> ES=10 d): both A and B drive C.
  const netMix = networkFromProject(proj([
    { id: 'A', dur: 10 },
    { id: 'B', dur: 14 },
    { id: 'C', dur: 4, preds: [{ id: 'A', type: 'FS' }, { id: 'B', type: 'FF' }] },
  ]), '2025-01-06');
  const rMix = simulateAcumen(netMix, { track: [2], events: [
    { id: 'EA', prob: 1, acts: [0], absolute: true, impact: { dist: 'uni', o: 2 * 24 * H, ml: 2 * 24 * H, p: 2 * 24 * H } },
    { id: 'EB', prob: 1, acts: [1], absolute: true, impact: { dist: 'uni', o: 2 * 24 * H, ml: 2 * 24 * H, p: 2 * 24 * H } },
  ] }, { iterations: 10, seed: 1, trace: true, coCritical: true });
  const dvMix = acumenDrivers(rMix, 0, 80);
  ok(dvMix.crit[0] === 1 && dvMix.crit[1] === 1 && dvMix.events.length === 2, 'coCritical mixed FS + FF tie marks both start-side and finish-side predecessors critical');
}

// golden gate harness (ACC-RISK.10): synthetic XER + .xlsx + .docx + .afw + .riskoutputs through test-acumen-risk-golden.mjs
// Verifies AIRL_ACUMEN_MAP, .riskoutputs co-critical check, strict 0-open enforcement on proven fields, and DRIVER_OPEN_CAP vs ACUMEN_STRICT_DRIVERS.
{
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { spawnSync } = await import('node:child_process');
  const { gzipSync } = await import('node:zlib');
  const dir = mkdtempSync(join(tmpdir(), 'acumen-golden-'));
  try {
    const xer = [
      'ERMHDR\t20.12\t2025-04-07\tProject',
      '%T\tCALENDAR', '%F\tclndr_id\tclndr_name\tday_hr_cnt\tclndr_data',
      '%R\t1\t24h\t24\t(0||DaysOfWeek()(0||1()(s|00:00|f|24:00))(0||2()(s|00:00|f|24:00))(0||3()(s|00:00|f|24:00))(0||4()(s|00:00|f|24:00))(0||5()(s|00:00|f|24:00))(0||6()(s|00:00|f|24:00))(0||7()(s|00:00|f|24:00)))',
      '%T\tPROJECT', '%F\tproj_id\tproj_short_name\tplan_start_date\tlast_recalc_date\tclndr_id',
      '%R\t1\tSYNTH\t2025-04-07 00:00\t2025-04-07 00:00\t1',
      '%T\tTASK', '%F\ttask_id\tproj_id\ttask_code\ttask_name\ttask_type\tstatus_code\tclndr_id\tremain_drtn_hr_cnt\ttarget_drtn_hr_cnt',
      '%R\t1\t1\tA1\tBranch A\tTT_Task\tTK_NotStart\t1\t48\t48',
      '%R\t2\t1\tB1\tBranch B\tTT_Task\tTK_NotStart\t1\t48\t48',
      '%R\t3\t1\tM1\tMilestone\tTT_FinMile\tTK_NotStart\t1\t0\t0',
      '%T\tTASKPRED', '%F\ttask_pred_id\ttask_id\tpred_task_id\tproj_id\tpred_proj_id\tpred_type\tlag_hr_cnt',
      '%R\t1\t3\t1\t1\t1\tPR_FS\t0',
      '%R\t2\t3\t2\t1\t1\tPR_FS\t0',
      '%E',
    ].join('\n');
    writeFileSync(join(dir, 'p.xer'), xer);
    writeFileSync(join(dir, 'unc.xlsx'), xlsx([['Activity Uncertainty', [AU, ['1', 'A1', 'Branch A', 'None', 48, null, null, null, null, null, null, null, null, null, 1]]]]));
    writeFileSync(join(dir, 'reg.xlsx'), xlsx([
      ['Events', [...evHead, ['Yes', 'Yes', 'R1', 'Threat', 'Delay A', 'Uniform', 'High', 'Low', 'Negligible', 3, 'No', null, '0d', 0, 'Low', 'Low', 'Negligible', 1]]],
      ['Links', [...lnHead, ['A1', 'R1', 1, 1, 24, 24, 24, 0, 0, 0, '0d', 0, 0, 0]]],
      ['Template', [[ET.replace('<MinValue>0.6</MinValue>', '<MinValue>1</MinValue>')]]]]));
    const makeDocx = (evHrs, detDate = '4/9/2025') => zipSync({
      'word/document.xml': strToU8([
        'Summary of activity "M1 - Milestone"',
        `The Deterministic - 0% is ${detDate}.`,
        'The Mean (P100) is 4/10/2025.',
        'The P0 - Best Case is 4/10/2025.',
        'The P50 is 4/10/2025.',
        'The P75 is 4/10/2025.',
        'The P100 - Worst Case is 4/10/2025.',
        'The Risk Range Factor is 0%.',
        'The Range is 0 days.',
        'The following section details the top 10 contributing activities based on a P80 analysis',
        `A1 - Branch A has a total impact of ${evHrs} hour(s). It is impacted by 1 event(s) by up to 24 hour(s)`,
        `R1: Delay A has a total impact of ${evHrs} hour(s). It impacts 1 activities by up to 24 hour(s).`,
      ].map(p => `<w:p><w:t>${p}</w:t></w:p>`).join('')),
    });
    // .afw + .riskoutputs with 4 ActivityList rows in permuted order [WBS0, B1, M1, A1] (ro.activities=4 > net.tasks=3)
    const le = (v, n) => Array.from({ length: n }, (_, i) => Number((BigInt(v) >> BigInt(8 * i)) & 255n));
    const cat = (...xs) => { const out = []; for (const x of xs) out.push(...(typeof x === 'number' ? [x] : x)); return out; };
    const u16s = s => [...s].flatMap(c => [c.charCodeAt(0), 0]);
    const mem = (name, v) => cat(le(2 * name.length, 3), u16s(name), v);
    const str = (id, s) => cat(2, le(id, 4), le(2 * s.length, 3), u16s(s));
    const ty = (id, s) => cat(2, le(id, 4), le(s.length, 3), [...s].map(c => c.charCodeAt(0)));
    const obj = (id, type, ...ms) => cat(0x22, le(id, 4), type, le(ms.length, 2), ...ms);
    const coll = (id, type, items) => cat(0x22, le(id, 4), type, 0, le(items.length, 4), ...items);
    const actList = ['WBS0', 'B1', 'M1', 'A1'].map((code, q) => obj(20 + q, q ? cat(4, le(3, 4)) : ty(3, 'Acumen.Fuse.Business.Activity'), mem('Id', str(30 + q, code))));
    const afwProj = obj(2, ty(2, 'Acumen.Fuse.Business.Project'),
      mem('ActivityList', coll(10, ty(4, 'System.Collections.Generic.List`1[[Acumen.Fuse.Business.Activity, Fuse]]'), actList)));
    const afwBytes = new Uint8Array(cat(2, le(15, 4), le(1, 2), mem('Projects', coll(1, ty(1, 'System.Collections.Generic.List`1[[Acumen.Fuse.Business.Project, Fuse]]'), [afwProj]))));
    writeFileSync(join(dir, 'run.afw'), gzipSync(afwBytes));
    const recs = [];
    for (let it = 0; it < 4; it++) for (const [a, c] of [[0, 1], [1, 0], [2, 1], [3, 1]]) recs.push(...le(it, 4), ...le(a, 4), c);
    const s1 = cat(le(16, 4), recs), s2 = cat(le(4, 4), ...Array.from({ length: 4 }, () => cat(le(1, 4), le(0, 4), le(1440, 4))));
    const o2 = 44 + s1.length, o3 = o2 + s2.length;
    writeFileSync(join(dir, 'run.riskoutputs'), new Uint8Array(cat(le(3, 4), le(0, 8), le(44, 8), le(0, 4), le(o2, 8), le(0, 4), le(o3, 8), s1, s2, le(4, 4), le(0, 8), le(0, 8))));
    writeFileSync(join(dir, 'ok.docx'), makeDocx(24));
    writeFileSync(join(dir, 'drv-off.docx'), makeDocx(99));
    writeFileSync(join(dir, 'det-bad.docx'), makeDocx(24, '4/12/2025'));
    const runGate = (briefing, extraEnv = {}) => {
      writeFileSync(join(dir, 'map.json'), JSON.stringify({ 'acumen-risk-a': { xer: 'p.xer', uncertainty: 'unc.xlsx', register: 'reg.xlsx', briefing, workbook: 'run.afw', riskoutputs: 'run.riskoutputs', riskoutputsFloor: 12, iterations: 4, seed: 1 } }));
      return spawnSync(process.execPath, ['scripts/test-acumen-risk-golden.mjs'], {
        env: { ...process.env, AIRL_ACUMEN_DIR: dir, AIRL_ACUMEN_MAP: join(dir, 'map.json'), ...extraEnv },
        encoding: 'utf8',
      });
    };
    const gOk = runGate('ok.docx');
    ok(gOk.status === 0 && /riskoutputs: critical 12\/12/.test(gOk.stdout), 'golden gate: passes exact synthetic run + verifies .riskoutputs critical flags');
    const gRatchet = runGate('drv-off.docx');
    ok(gRatchet.status === 0 && /driver ratchet/.test(gRatchet.stdout), 'golden gate: ratchets <= 8 open driver cells without loosening bands or certifying');
    const gStrict = runGate('drv-off.docx', { ACUMEN_STRICT_DRIVERS: '1' });
    ok(gStrict.status === 1 && /FAIL acumen risk golden/.test(gStrict.stdout), 'golden gate: ACUMEN_STRICT_DRIVERS=1 fails on open driver cells');
    const nineActs = Array.from({ length: 9 }, (_, q) => `<w:p><w:t>A${q + 1} - Branch has a total impact of 99 hour(s). It is impacted by 1 event(s) by up to 24 hour(s)</w:t></w:p>`).join('');
    writeFileSync(join(dir, 'drv-9.docx'), zipSync({
      'word/document.xml': strToU8('<w:p><w:t>Summary of activity "M1 - Milestone"</w:t></w:p><w:p><w:t>The Deterministic - 0% is 4/9/2025.</w:t></w:p><w:p><w:t>The Mean (P100) is 4/10/2025.</w:t></w:p><w:p><w:t>The P0 - Best Case is 4/10/2025.</w:t></w:p><w:p><w:t>The P50 is 4/10/2025.</w:t></w:p><w:p><w:t>The P75 is 4/10/2025.</w:t></w:p><w:p><w:t>The P100 - Worst Case is 4/10/2025.</w:t></w:p><w:p><w:t>The Risk Range Factor is 0%.</w:t></w:p><w:p><w:t>The Range is 0 days.</w:t></w:p><w:p><w:t>The following section details the top 10 contributing activities based on a P80 analysis</w:t></w:p>' + nineActs),
    }));
    const gOverCap = runGate('drv-9.docx');
    ok(gOverCap.status === 1 && /driver ratchet exceeded/.test(gOverCap.stdout), 'golden gate: > 8 open driver cells fails the ratchet');
    const gDetBad = runGate('det-bad.docx');
    ok(gDetBad.status === 1 && /det/.test(gDetBad.stdout), 'golden gate: any uncertified mismatch on proven fields (det) fails immediately');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

console.log(fails ? `\n${fails} FAILED` : '\nacumen risk: all passed');
process.exit(fails ? 1 : 0);
