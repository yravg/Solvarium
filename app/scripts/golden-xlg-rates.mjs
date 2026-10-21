// RS-XLG.20 golden cases of the production-rate cores (analysis/xlg/rateProfile.js, rateImport.js, rateCurves.js, rateFeeds.js,
// rateForecast.js, rateBench.js) for engine-rs/golden/xlg-rates.json (gen-engine-golden.mjs). Each case is { name, fn, input, out | error };
// the synthetic library of rateDemo.js, hand-made refusals and seeded random series (seed 1515). Synthetic names only, never client data.
import * as P from '../src/analysis/xlg/rateProfile.js';
import * as D from '../src/analysis/xlg/rateDemo.js';
import { kmFromJoints } from '../src/analysis/xlg/rateImport.js';
import * as C from '../src/analysis/xlg/rateCurves.js';
import * as F from '../src/analysis/xlg/rateFeeds.js';
import * as R from '../src/analysis/xlg/rateForecast.js';
import * as X from '../src/analysis/xlg/rateBench.js';
import { addDays } from '../src/analysis/xlg/fieldUtil.js';

// one JSON object in per function, as the Rust dispatcher rates::run takes it
export const RATE_FNS = {
  curveStats: (i) => P.curveStats(i.values),
  seriesCurve: (i) => P.seriesCurve(i.series, { filter: i.filter }),
  learning: (i) => P.learning(i.series, { firstN: i.firstN, steadyTo: i.steadyTo }),
  powerFit: (i) => P.powerFit(i.xs, i.ys),
  convertRate: (i) => P.convertRate(i.rate, i.to, { u: i.u, factor: i.factor }),
  kmFromJoints: (i) => kmFromJoints(i.joints, i.jointM, i.dprKm),
  lineTable: (i) => C.lineTable(i.lines),
  sCurve: (i) => C.sCurve(i.series, i.planRate),
  pearson: (i) => C.pearson(i.xs, i.ys),
  downtimeSplit: (i) => C.downtimeSplit(i.rows, i.causes),
  repairRates: (i) => C.repairRates(i.lines),
  histogram: (i) => C.histogram(i.events, i.bounds),
  pareto: (i) => C.pareto(i.events, i.kind),
  rateToDuration: (i) => F.rateToDuration(i),
  spiderFeed: (i) => F.spiderFeed(i),
  airlFeed: (i) => F.airlFeed(i),
  riskFeed: (i) => F.riskFeed(i),
  earnedVsPlanned: (i) => R.earnedVsPlanned(i.days, i),
  rateAlarm: (i) => R.rateAlarm(i.rows, i.p10),
  forecastFinish: (i) => R.forecastFinish(i),
  weeklyReport: (i) => R.weeklyReport(i.days, i),
  monthRate: (i) => X.monthRate(i.perProdH, i.prodHPerDay),
  tenderEstimate: (i) => X.tenderEstimate(i.t, i.months),
};

function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
const run = (fn, input) => { try { return { out: JSON.parse(JSON.stringify(RATE_FNS[fn](input))) }; } catch (e) { return { error: e.message }; } };

function randomSeries(r, n) {
  const out = [];
  for (let d = 0; d < n; d++) {
    const flag = P.FLAGS[r() < 0.6 ? 0 : Math.floor(r() * P.FLAGS.length)], qty = flag === 'wow' || flag === 'transit' ? 0 : Math.floor(r() * 90);
    out.push({ date: addDays('2026-01-01', d), dpr: 'DPR-' + String(d + 1).padStart(3, '0'), line: 'L-' + (1 + Math.floor(d / 15)), qty, prodMin: qty ? 300 + Math.floor(r() * 1100) : 0, flag });
  }
  return out;
}

export function xlgRatesGolden() {
  const cases = [], add = (name, fn, input) => cases.push({ name, fn, input, ...run(fn, input) });
  const s = D.kestrelSeries(), H = D.HERON, L = D.L314;
  // hand cases on the demo library
  add('stats/kestrel-all', 'curveStats', { values: s.map(d => d.qty) });
  add('stats/empty', 'curveStats', { values: [] });
  add('stats/zero-mean', 'curveStats', { values: [0, 0, 0] });
  add('stats/bad', 'curveStats', { values: [1, 'x'] });
  add('series/all', 'seriesCurve', { series: s });
  add('series/full', 'seriesCurve', { series: s, filter: 'full' });
  add('series/bad-qty', 'seriesCurve', { series: [{ dpr: 'DPR-1', qty: 1.5, flag: 'full' }] });
  add('series/bad-flag', 'seriesCurve', { series: [{ date: '2026-01-01', qty: 1, flag: 'busy' }] });
  add('learning/kestrel', 'learning', { series: s });
  add('learning/short', 'learning', { series: s.slice(0, 4), firstN: 3, steadyTo: 8 });
  const lt = C.lineTable(D.KESTREL_LINE_TABLE);
  add('fit/kestrel', 'powerFit', { xs: [1, 2, 3, 4], ys: lt.rows.map(r => r.perProdH) });
  add('fit/one', 'powerFit', { xs: [1], ys: [2] });
  add('fit/same-x', 'powerFit', { xs: [2, 2], ys: [1, 3] });
  add('fit/zero', 'powerFit', { xs: [1, 2], ys: [0, 3] });
  for (const [n, rate, to, u, factor] of [['ph-cd', { value: 2.2, basis: 'production h' }, 'calendar day', 0.89], ['cd-ph', { value: 47, basis: 'calendar day' }, 'production h', 0.89],
    ['same', { value: 3, basis: 'window' }, 'window'], ['factor', { value: 8.68, basis: 'direct h' }, 'window', null, 1.4], ['no-u', { value: 2.2, basis: 'production h' }, 'calendar day'],
    ['no-factor', { value: 8.68, basis: 'direct h' }, 'window'], ['no-basis', { value: 56 }, 'calendar day', 1], ['bad-to', { value: 1, basis: 'window' }, 'weeks']])
    add('convert/' + n, 'convertRate', { rate, to, u: u ?? null, factor: factor ?? null });
  add('km/heron', 'kmFromJoints', { joints: 412, jointM: 12.387, dprKm: 5.12 });
  add('km/no-dpr', 'kmFromJoints', { joints: 10, jointM: 12.2, dprKm: null });
  add('km/bad', 'kmFromJoints', { joints: 1.5, jointM: 12.2, dprKm: null });
  add('km/no-joint', 'kmFromJoints', { joints: 1, jointM: 0, dprKm: null });
  add('lines/kestrel', 'lineTable', { lines: D.KESTREL_LINE_TABLE });
  add('scurve/kestrel', 'sCurve', { series: s, planRate: 2635 / 33 });
  add('scurve/no-rate', 'sCurve', { series: s, planRate: 0 });
  add('pearson/line', 'pearson', { xs: [1, 2, 3], ys: [2, 4, 6] });
  add('pearson/flat', 'pearson', { xs: [1, 1, 1], ys: [2, 4, 6] });
  add('pearson/one', 'pearson', { xs: [1], ys: [2] });
  add('pearson/kestrel', 'pearson', { xs: s.map(d => d.prodMin), ys: s.map(d => d.qty) });
  add('downtime/kestrel', 'downtimeSplit', { rows: D.KESTREL_DOWNTIME, causes: D.DOWNTIME_CAUSES });
  add('repairs/kestrel', 'repairRates', { lines: D.KESTREL_LINE_TABLE });
  const ev = D.petrelEvents();
  add('hist/petrel', 'histogram', { events: ev, bounds: D.EVENT_BINS });
  add('hist/bad', 'histogram', { events: [{ min: 1.5 }], bounds: D.EVENT_BINS });
  add('pareto/support', 'pareto', { events: ev, kind: 'support' });
  add('pareto/none', 'pareto', { events: ev, kind: 'none' });
  const rdIn = { km: L.km, jointM: H.jointM, rate: { value: H.perProdH, basis: 'production h', unit: 'jts/prod h' }, u: H.u, cross: { value: H.p50, basis: 'calendar day' }, p10: H.p10, p90: H.p90,
    held: { value: D.R14.rate, basis: null, days: D.R14.durationD } };
  add('duration/l314', 'rateToDuration', rdIn);
  add('duration/plain', 'rateToDuration', { km: 5, jointM: 12.2, rate: { value: 2.1, basis: 'production h', unit: 'jts/prod h' }, u: 0.95 });
  add('duration/no-u', 'rateToDuration', { ...rdIn, u: null });
  add('duration/no-km', 'rateToDuration', { ...rdIn, km: 0 });
  add('spider/l314', 'spiderFeed', { joints: L.joints, dayRate: H.perProdH * H.u * 24 });
  add('airl/l314', 'airlFeed', { joints: L.joints, dayRate: L.joints / 25.1, factor: H.learn, firstN: 3, u: H.u });
  add('airl/bad', 'airlFeed', { joints: 1, dayRate: 1, factor: 0.5, firstN: 3, u: 1 });
  add('risk/l314', 'riskFeed', { joints: L.joints, p10: H.p10, p50: H.p50, p90: H.p90, rho: 0.6, activities: ['F2-PL14-20', 'F2-PL13-20', 'F2-PL12-20'] });
  add('risk/weather', 'riskFeed', { joints: L.joints, p10: H.p10, p50: H.p50, p90: H.p90, rho: 0.6, weather: { on: true, u: H.u, uFree: H.uWeatherFree } });
  const evIn = { days: L314(), planRate: D.R14.rate, planStart: D.R14.planStart, total: L.joints };
  add('earned/l314', 'earnedVsPlanned', evIn);
  const evOut = R.earnedVsPlanned(evIn.days, evIn);
  add('alarm/l314', 'rateAlarm', { rows: evOut.rows, p10: H.p10 });
  const methods = [{ id: 'r14', rate: 56, source: 'R14' }, { id: 'rolling7', rate: evOut.rolling7, basis: 'calendar day', source: 'DPR-151..157' }, { id: 'p50', rate: 47 }, { id: 'p90', rate: 61 }, { id: 'p10', rate: 31 }];
  const ffIn = { remaining: L.joints - evOut.earned, dataDate: '2026-09-14', plan: 'r14', milestone: D.R14.milestone, methods };
  add('forecast/l314', 'forecastFinish', ffIn);
  add('forecast/no-band', 'forecastFinish', { ...ffIn, methods: methods.slice(0, 2) });
  add('forecast/zero', 'forecastFinish', { ...ffIn, methods: [...methods, { id: 'x', rate: 0 }] });
  add('forecast/no-plan', 'forecastFinish', { ...ffIn, plan: 'p95' });
  add('week/37', 'weeklyReport', { days: evIn.days, from: '2026-09-07', to: '2026-09-13' });
  add('week/empty', 'weeklyReport', { days: evIn.days, from: '2026-10-01', to: '2026-10-07' });
  add('month/mar', 'monthRate', { perProdH: 2.1, prodHPerDay: D.PROD_H_BY_MONTH.Mar });
  const t = { ...D.TENDER_T07, lineAverages: D.KESTREL_LINE_TABLE.map(l => l.joints / l.layDays) };
  add('tender/t07', 'tenderEstimate', { t, months: D.PROD_H_BY_MONTH });
  add('tender/bad-month', 'tenderEstimate', { t: { ...t, lines: [{ id: 'X', km: 1, month: 'Foo' }] }, months: D.PROD_H_BY_MONTH });
  // seeded random series and values
  const r = rng(1515);
  for (let k = 0; k < 12; k++) {
    const ser = randomSeries(r, 20 + Math.floor(r() * 60));
    add('rand/stats/' + k, 'curveStats', { values: ser.map(d => d.qty * (1 + r())) });
    add('rand/series/' + k, 'seriesCurve', { series: ser, filter: k % 2 ? 'full' : 'all' });
    add('rand/learning/' + k, 'learning', { series: ser, firstN: 2 + (k % 3), steadyTo: 6 + (k % 4) });
    add('rand/scurve/' + k, 'sCurve', { series: ser, planRate: 10 + Math.floor(r() * 60) });
    add('rand/pearson/' + k, 'pearson', { xs: ser.map(d => d.prodMin), ys: ser.map(d => d.qty) });
    add('rand/fit/' + k, 'powerFit', { xs: [1, 2, 3, 4, 5].slice(0, 2 + (k % 4)), ys: Array.from({ length: 2 + (k % 4) }, () => 0.5 + r() * 3) });
    add('rand/hist/' + k, 'histogram', { events: ser.map(d => ({ min: d.prodMin })), bounds: D.EVENT_BINS });
    const days = ser.slice(0, 10).map(d => ({ ...d, date: addDays('2026-09-04', +d.dpr.slice(4) - 1) }));
    const e = R.earnedVsPlanned(days, { planRate: 40 + k, planStart: '2026-09-04', total: 1000 });
    add('rand/earned/' + k, 'earnedVsPlanned', { days, planRate: 40 + k, planStart: '2026-09-04', total: 1000 });
    add('rand/alarm/' + k, 'rateAlarm', { rows: e.rows, p10: 20 + k * 2 });
    add('rand/forecast/' + k, 'forecastFinish', { remaining: Math.max(1, 1000 - e.earned), dataDate: '2026-09-14', plan: 'a', milestone: D.R14.milestone,
      methods: [{ id: 'a', rate: 30 + Math.floor(r() * 40) }, { id: 'p90', rate: 20 + r() * 50 }, { id: 'p10', rate: 5 + r() * 20 }] });
    add('rand/duration/' + k, 'rateToDuration', { km: 1 + Math.floor(r() * 300) / 10, jointM: 12.2, rate: { value: 1 + r() * 2, basis: 'production h', unit: 'jts/prod h' }, u: 0.6 + r() * 0.4,
      cross: { value: 20 + r() * 40, basis: 'calendar day' }, p10: 20 + r() * 10, p90: 50 + r() * 20 });
    add('rand/tender/' + k, 'tenderEstimate', { t: { ...t, perProdH: 1.5 + r(), learn: 1 + r(), lines: [{ id: 'A', km: 1 + Math.floor(r() * 400) / 10, month: Object.keys(D.PROD_H_BY_MONTH)[k] }] }, months: D.PROD_H_BY_MONTH });
  }
  return { method: 'percentiles Hyndman-Fan type 9; values rounded half up (floor(x * 10^d + 0.5) / 10^d)', cases };
}
const L314 = () => D.L314_DAYS.map(({ date, dpr, qty, prodMin, flag }) => ({ date, dpr, qty, prodMin, flag }));
