// Acumen Risk golden gate (ACC-RISK.1, optional): the owner's Acumen exports of one run applied to the same XER must give
// Acumen's deterministic dates exactly and its Mean / P-values within the Monte Carlo sampling error.
//   inputs  (fixtures.mjs acumenRiskFixture): the P6 file, Acumen's Activity Uncertainty export, the Risk Register export,
//           and the Risk Executive Briefing (.docx) of that run, which states per tracked milestone the Deterministic date,
//           Mean (Pxx), P0 Best Case, P50, P75, P100 Worst Case and the Range in days.
//   model   acumen.js on the minute CPM of the XER (networkFromXer unit 1 min, the P6 parity network).
//   error   Acumen's run and ours are independent samples of the same model (Acumen's RNG is .NET's, not reproducible).
//           The standard error SE of each statistic at Acumen's iteration count is measured, not guessed: the model runs
//           R = 8 times (seeds seed .. seed + 7, N iterations each) and SE = the standard deviation of the statistic over
//           those runs (order-statistic formulas fail for P0 / P100, the single best / worst iteration). Ours = the mean of
//           the R runs, so ours - Acumen has a standard deviation of SE x sqrt(1 + 1/R). The briefing gives whole dates (a
//           date = any moment of that day), so a cell is equal when |ours - (Acumen + 0.5 d)| <= 1.96 x SE x sqrt(1 + 1/R)
//           + 0.5 d. The deterministic date has no slack: it must be the same day.
// Prints cells compared, equal and % per metric. SKIPs (exit 0) without AIRL_ACUMEN_DIR / the fixture keys.
import { existsSync, readFileSync } from 'node:fs';
import { strFromU8 } from 'fflate';
import { ACUMEN_RISK_KEYS, acumenRiskFixture } from './fixtures.mjs';
import { networkFromXer } from '../src/analysis/parity/network.js';
import { readBook, readActivityUncertainty, readRiskRegister, parseEventTemplate } from '../src/io/acumenRisk.js';
import { acumenModel, simulateAcumen, acumenSummary, acumenDrivers } from '../src/analysis/risk/acumen.js';
import { safeUnzip } from '../src/io/safeZip.js';

const DAY = 86400000;
const fixtures = ACUMEN_RISK_KEYS.map(k => [k, acumenRiskFixture(k)]).filter(([, f]) => f && ['xer', 'uncertainty', 'briefing'].every(x => f[x] && existsSync(f[x])));
if (!fixtures.length) { console.log('SKIP acumen risk golden: set AIRL_ACUMEN_DIR (or acumen-dir) and acumen-risk-* keys in scripts/fixtures.local.json'); process.exit(0); }

// "M1: ..." sections of the Executive Briefing: The Deterministic - 0% is 4/9/2025. / The Mean (P49) is ... / The P75 is ... / The Risk Range
// Factor is 0%. / The Range is 7 days. / the top 10 contributing activities and risk event drivers "based on ... a P80 analysis":
//   "X9 - <name> has a total impact of 31 hour(s). It is impacted by 1 event(s) by up to 31 hour(s)"
//   "R1: <name> has a total impact of 31 hour(s). It impacts 1 activities by up to 31 hour(s)."
function readBriefing(file) {
  const x = strFromU8(safeUnzip(new Uint8Array(readFileSync(file)))['word/document.xml']);
  const text = x.replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&');
  const iso = s => { const [m, d, y] = s.split('/').map(Number); return Date.UTC(y, m - 1, d) / DAY; };
  const out = new Map();
  let cur = null;
  for (const line of text.split('\n')) {
    let m = line.match(/^Summary of activity "([^ "]+) - /);
    if (m) { cur = { p: {}, acts: new Map(), events: new Map() }; out.set(m[1], cur); continue; }
    if (!cur) continue;
    if ((m = line.match(/^The Deterministic - (\d+)% is (\d+\/\d+\/\d+)/))) { cur.detP = +m[1]; cur.det = iso(m[2]); }
    else if ((m = line.match(/^The Risk Range Factor is (\d+) ?%/))) cur.rrf = +m[1];
    else if ((m = line.match(/^The following section details the top \d+ contributing activities .* a P(\d+) analysis/))) cur.drvP = +m[1];
    else if ((m = line.match(/^(\S+) - .* has a total impact of (\d+) hour\(s\)\. It is impacted by (\d+) event\(s\) by up to (\d+) hour/))) cur.acts.set(m[1], { total: +m[2], n: +m[3], upTo: +m[4] });
    else if ((m = line.match(/^([^:\s]+): .* has a total impact of (\d+) hour\(s\)\. It impacts (\d+) activities by up to (\d+) hour/))) cur.events.set(m[1], { total: +m[2], n: +m[3], upTo: +m[4] });
    else if ((m = line.match(/^The Mean \(P(\d+)\) is (\d+\/\d+\/\d+)/))) { cur.meanP = +m[1]; cur.mean = iso(m[2]); }
    else if ((m = line.match(/^The P(\d+)(?: - [A-Za-z ]+)? is (\d+\/\d+\/\d+)/))) cur.p[+m[1]] = iso(m[2]);
    else if ((m = line.match(/^The Range is (-?\d+) days/))) cur.range = +m[1];
  }
  return out;
}

const score = {};
const cell = (metric, equal) => { const s = (score[metric] ||= { n: 0, eq: 0 }); s.n++; if (equal) s.eq++; };
for (const [key, f] of fixtures) {
  const brief = readBriefing(f.briefing);
  const net = networkFromXer(readFileSync(f.xer, 'latin1'), { unit: 60000 });
  const unc = readActivityUncertainty(readBook(readFileSync(f.uncertainty)));
  const register = f.register && existsSync(f.register) ? readRiskRegister(readBook(readFileSync(f.register))) : null;
  const codes = [...brief.keys()];
  const template = f.template && existsSync(f.template) ? parseEventTemplate(readFileSync(f.template)) : null;
  const model = acumenModel(net, { unc, register, template, hourUnits: 60, track: codes });
  const R = 8, N0 = f.iterations || 1000, seed = f.seed || 1, t0 = Date.now();
  const drvP = [...brief.values()][0].drvP || 80;
  const runs = Array.from({ length: R }, (_, r) => {
    const run = simulateAcumen(net, model, { iterations: N0, seed: seed + r, trace: true });
    run.drivers = model.track.map((t, k) => acumenDrivers(run, k, drvP));
    run.traces = null; // the per-iteration paths are not needed after the drivers (8 runs x 1000 paths)
    return run;
  });
  console.log(`${key}: ${net.tasks.length} activities, ${model.unc.size} with uncertainty, ${model.events.length} events with a duration impact, ${model.missing.length} rows not in the XER, ${R} x ${N0} iterations in ${Date.now() - t0} ms`);
  const stat = (xs) => { const m = xs.reduce((a, v) => a + v, 0) / xs.length; return { m, se: Math.sqrt(xs.reduce((a, v) => a + (v - m) ** 2, 0) / (xs.length - 1)) }; };
  model.track.forEach((ti, k) => {
    const code = net.tasks[ti].code, b = brief.get(code);
    const sums = runs.map(run => acumenSummary(run.samples[k], run.det[k], [50, 75], run.detStart[k]));
    const row = [];
    const cmp = (metric, xs, theirs, whole = true) => {
      if (theirs == null) return;
      const { m, se } = stat(xs), slack = 1.96 * se * Math.sqrt(1 + 1 / R) + (whole ? 0.5 : 0);
      const ok = Math.abs(m - (whole ? theirs + 0.5 : theirs)) <= slack;
      cell(metric, ok);
      row.push(`${metric} ${m.toFixed(1)}+-${slack.toFixed(1)}/${theirs}${ok ? '' : ' X'}`);
    };
    const dDet = Math.floor(sums[0].det / DAY);
    cell('det', dDet === b.det); row.push(`det ${dDet}/${b.det}${dDet === b.det ? '' : ' X'}`);
    cmp('mean', sums.map(x => x.mean / DAY), b.mean);
    cmp('meanP', sums.map(x => x.meanP), b.meanP, false);
    for (const q of [0, 50, 75, 100]) cmp('P' + q, sums.map(x => x.p[q] / DAY), b.p[q]);
    cmp('range', sums.map(x => x.rangeDays), b.range, false);
    cmp('detP', sums.map(x => x.detP), b.detP, false);
    cmp('rrf', sums.map(x => Math.round(100 * x.rrf)), b.rrf, false);
    console.log(`  ${code}: ${row.join('  ')}`);
    // risk drivers at the briefing's P-value (hours; the briefing writes whole hours): every event and activity it lists
    const H = v => v / 60, drow = [];
    const dcmp = (metric, xs, theirs, label) => {
      const { m, se } = stat(xs), slack = 1.96 * se * Math.sqrt(1 + 1 / R) + 0.5, ok = Math.abs(m - theirs) <= slack;
      cell(metric, ok); drow.push(`${label} ${m.toFixed(1)}+-${slack.toFixed(1)}/${theirs}${ok ? '' : ' X'}`);
    };
    for (const [id, e] of b.events) {
      const per = runs.map(run => run.drivers[k].events.find(x => model.events[x.ei].id === id));
      dcmp('evTotal', per.map(x => (x ? H(x.total) : 0)), e.total, id);
      dcmp('evActs', per.map(x => (x ? x.acts : 0)), e.n, id + '#');
    }
    for (const [ac, a] of b.acts) dcmp('actRisk', runs.map(run => { const x = run.drivers[k].acts.find(y => net.tasks[y.i].code === ac); return x ? H(x.risk) : 0; }), a.total, ac);
    if (drow.length) console.log(`    drivers P${drvP}: ${drow.join('  ')}`);
  });
}
let N = 0, E = 0;
for (const [m, s] of Object.entries(score)) { N += s.n; E += s.eq; console.log(`  ${m.padEnd(6)} ${s.eq}/${s.n} (${(100 * s.eq / s.n).toFixed(0)} %)`); }
console.log(`acumen risk golden: ${E}/${N} cells equal (${(100 * E / Math.max(1, N)).toFixed(1)} %)`);
