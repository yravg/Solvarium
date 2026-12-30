// DFS-041 (app half): the shared synthetic schedule (docs/design/dfs-canvas/fixture/schedule-fixture.json, no client data) inlined, and one
// evaluateQuery-shaped result per form built from it. The cost / labour series go through the evaluator's own period cut (query.js
// bucketSeries), so scripts/test-dash-fixture.mjs checks the app's banana / S-curve / histogram / flow / milestone / DCMA series against the
// fixture's numbers, and that this copy equals the file (yravgUIUX src/tools/check-schedule-fixture.mjs checks its copies the same way).
// Used by the widget editor's sample drawing (a form with no data on the open project) and the form renderer tests.
// Forms the fixture has no data for (probability, distribution, scatter, trigger, time-location, network, Gantt strip, waterfall, tornado)
// use the canvas numbers (build.mjs F11 / F12), marked SYNTH.
import { bucketSeries } from '../query.js';

export interface SampleSeriesResult {
  series: any[];
  unit: string;
  indexed?: boolean;
  text?: string;
}

export const FIXTURE = {"name":"Riverside Depot (sample)","note":"Synthetic schedule, no client data. Weekly periods, cost in £k, labour in hours. Source: Solvarium dash-canvas kit.mjs.","start":"2024-07-15","dataDate":"2024-08-30","dataDateIndex":7,"finish":"2024-11-20","bac":223,"weeks":["2024-07-15","2024-07-22","2024-07-29","2024-08-05","2024-08-12","2024-08-19","2024-08-26","2024-09-02","2024-09-09","2024-09-16","2024-09-23","2024-09-30","2024-10-07","2024-10-14","2024-10-21","2024-10-28","2024-11-04","2024-11-11","2024-11-18"],"cost":{"early":[2,4,6,9,12,15,17,18,19,18,17,16,15,14,12,10,8,5,6],"late":[0,0,2,4,6,9,12,15,17,18,19,18,17,16,15,14,12,10,19],"baseline":[2,4,5,7.5,10.5,13.5,16,17.5,18.5,18.5,17.5,16.5,15.5,14.5,13,11,9,6.5,5.5],"actual":[1.8,4,5.7,9.5,10.8,12.8,15.3],"income":[0,0,0,30,0,0,0,45,0,0,0,50,0,0,0,55,0,0,43]},"cumulative":{"early":[2,6,12,21,33,48,65,83,102,120,137,153,168,182,194,204,212,217,223],"late":[0,0,2,6,12,21,33,48,65,83,102,120,137,153,168,182,194,204,223],"baseline":[2,6,11,18.5,29,42.5,58.5,76,94.5,113,130.5,147,162.5,177,190,201,210,216.5,222],"actual":[1.8,5.8,11.5,21,31.8,44.6,59.9],"forecast":[null,null,null,null,null,null,59.9,75.4,91.7,107.2,121.8,135.6,148.5,160.5,170.8,179.4,186.3,190.6,195.8]},"labour":{"hours":[120,160,200,230,250,270,260,280,290,300,260,240,220,200,180,150,120,80,40],"available":240},"kpis":[{"id":"finish","label":"Finish (forecast)","value":"2024-11-20","delta":"0 wd vs BL1","status":"ok","note":"Holds the baseline finish; 12 wd before the deadline."},{"id":"spi","label":"SPI","value":0.94,"delta":-0.06,"status":"warn","note":"Behind plan since week 3, driven by piling.","trend":[1,0.99,0.97,0.98,0.96,0.95,0.94]},{"id":"cpi","label":"CPI","value":1.02,"delta":0.02,"status":"ok","note":"Spending slightly under earned value.","trend":[0.98,1,1.01,1.03,1.02,1.01,1.02]},{"id":"dcma","label":"DCMA 14","value":"13 / 14","delta":"Lags 10 %","status":"fail","note":"One check fails: lags on 3 links."}],"percentComplete":{"actual":31,"planned":34},"milestones":[{"name":"Notice to proceed","baseline":"2024-07-15","actual":"2024-07-15","status":"done","varianceWd":0},{"name":"Site cleared","baseline":"2024-07-29","actual":"2024-07-31","status":"done-late","varianceWd":2},{"name":"Piling done","baseline":"2024-08-21","forecast":"2024-08-26","status":"late","varianceWd":3},{"name":"Slab A","baseline":"2024-09-09","forecast":"2024-09-11","status":"late","varianceWd":2},{"name":"Roof on","baseline":"2024-10-11","forecast":"2024-10-11","status":"on-track","varianceWd":0},{"name":"Handover","baseline":"2024-11-20","forecast":"2024-11-20","status":"on-track","varianceWd":0}],"dcma":[{"id":1,"name":"Logic","value":100,"limit":95,"better":"high","count":"212 / 212","pass":true},{"id":2,"name":"Leads","value":100,"limit":100,"better":"high","count":"0 leads","pass":true},{"id":3,"name":"Lags","value":10,"limit":5,"better":"low","count":"3 / 30","pass":false},{"id":4,"name":"FS share","value":95,"limit":90,"better":"high","count":"285 / 300","pass":true},{"id":5,"name":"Hard constraints","value":100,"limit":95,"better":"high","count":"0 hard","pass":true},{"id":6,"name":"High float","value":97,"limit":95,"better":"high","count":"6 over 44 wd","pass":true},{"id":7,"name":"Negative float","value":100,"limit":100,"better":"high","count":"0 negative","pass":true},{"id":8,"name":"High duration","value":100,"limit":95,"better":"high","count":"0 over 44 wd","pass":true},{"id":9,"name":"Invalid dates","value":100,"limit":100,"better":"high","count":"0 invalid","pass":true},{"id":10,"name":"Resources","value":100,"limit":95,"better":"high","count":"212 / 212","pass":true},{"id":11,"name":"Missed tasks","value":96,"limit":95,"better":"high","count":"2 of 48 late","pass":true},{"id":12,"name":"Critical path test","value":100,"limit":100,"better":"high","count":"passed","pass":true},{"id":13,"name":"CPLI","value":97,"limit":95,"better":"high","count":"0.97","pass":true},{"id":14,"name":"BEI","value":96,"limit":95,"better":"high","count":"0.96","pass":true}],"wbs":[{"name":"Set-up & enabling","costPerWeek":[1,3,6,11.3,6,11.3,17,22.5,9.5,13.5],"percentDone":100,"spi":1,"floatWd":0,"late":false},{"name":"Groundworks & foundations","costPerWeek":[1.5,4,7.5,4.5,9,15,21.3,9,14.3,18],"percentDone":46,"spi":0.89,"floatWd":0,"late":true},{"name":"Superstructure","costPerWeek":[2,5,3,6.8,12,18.8,8.5,13.5,19,22.5],"percentDone":8,"spi":0.97,"floatWd":4,"late":false},{"name":"Envelope","costPerWeek":[2.5,2,4.5,9,15,7.5,12.8,18,23.8,9],"percentDone":0,"spi":null,"floatWd":12,"late":false},{"name":"Internals & MEP","costPerWeek":[1,3,6,11.3,6,11.3,17,22.5,9.5,13.5],"percentDone":0,"spi":null,"floatWd":9,"late":false},{"name":"Externals & handover","costPerWeek":[1.5,4,7.5,4.5,9,15,21.3,9,14.3,18],"percentDone":0,"spi":null,"floatWd":15,"late":false}],"floatByWeek":{"note":"Total float in working days per WBS and week; null = future week (no data yet), not zero.","weeks":["2024-07-15","2024-07-22","2024-07-29","2024-08-05","2024-08-12","2024-08-19","2024-08-26","2024-09-02","2024-09-09","2024-09-16","2024-09-23","2024-09-30"],"rows":[{"name":"Set-up & enabling","values":[8,13,16,18,17,14,9,4,0,null,null,null]},{"name":"Groundworks & foundations","values":[15,17,16,13,8,3,-1,-3,-3,null,null,null]},{"name":"Superstructure","values":[15,12,7,2,-2,-4,-4,-1,3,null,null,null]},{"name":"Envelope","values":[6,1,-3,-5,-5,-2,2,7,12,null,null,null]},{"name":"Internals & MEP","values":[-4,-6,-6,-3,1,6,11,13,14,null,null,null]},{"name":"Externals & handover","values":[-7,-4,0,5,10,12,13,11,7,null,null,null]}],"scale":{"min":-6,"mid":5,"max":18}}};

const DAY0 = Date.UTC(2024, 6, 15), DAY = 86400000;
const dayOf = (iso: string): number => Math.round((Date.parse(iso + 'T00:00:00Z') - DAY0) / DAY); // the dashboard day grid: calendar days from the start (bucketize)
const W = FIXTURE.weeks.map(dayOf);
/** working days (Mon-Fri) from a to b, the unit of the milestone variance */
export const wdBetween = (a: string, b: string): number => { const s = Math.sign(dayOf(b) - dayOf(a)); let n = 0; for (let t = Math.min(dayOf(a), dayOf(b)); t < Math.max(dayOf(a), dayOf(b)); t++) { const d = new Date(DAY0 + t * DAY).getUTCDay(); if (d > 0 && d < 6) n++; } return s * n; };
export const SAMPLE_DATA_DAY = dayOf(FIXTURE.dataDate) + 1;

const strip = ({ agg: _agg, ...s }: Record<string, any>): Record<string, any> => s;
/** weekly amounts -> the evaluator's weekly (and cumulative) series */
const weekly = (name: string, arr: number[], cumulative = false, extra: Record<string, any> = {}): Record<string, any> => ({ ...strip(bucketSeries({ name, pts: arr.map((v, i) => ({ t: W[i], v })), agg: 'sum' }, 'week', cumulative, DAY0)), ...extra });
const labelled = <T extends { name: string }>(name: string, rows: T[], f: (r: T) => number) => ({ name, pts: rows.map((r, i) => ({ t: i, v: f(r), label: r.name })) });
const idx = (series: any[], unit = ''): SampleSeriesResult => ({ series, unit, indexed: true });
const C = FIXTURE.cost, WBS = FIXTURE.wbs, MS = FIXTURE.milestones;
const STATUS: [string, string][] = [['done', 'Done'], ['done-late', 'Done late'], ['late', 'Late'], ['on-track', 'On track']];

// SYNTH: canvas F11 / F12 numbers (not in the shared fixture)
const PROB = [90, 88, 85, 80, 74, 70, 68], BINS = [1, 3, 6, 11, 16, 19, 16, 12, 8, 5, 2, 1];
const TORN: [string, number][] = [['Piling rate', 6.2], ['Rain days', 4.1], ['Crane availability', 3.0], ['Steel delivery', -2.4], ['Second piling crew', -3.8], ['Slab cure time', 1.6]];
const CREW = ['Laborers', 'Excavators', 'Piling rig', 'Carpenters', 'Steel crew', 'MEP crew'];
const TRIG = [10, 12, 15, 22, 30, 38, 40, 42, 50, 58, 64, 68, 70, 72, 76, 80, 84, 86];
const scatter = (): Array<{ t: number; v: number }> => { let s = 7; const r = () => (s = (s * 9301 + 49297) % 233280) / 233280; return Array.from({ length: 90 }, () => { const a = r(), b = r(), c = r(); return { t: Math.round(dayOf('2024-11-10') + 30 * (a * 0.6 + b * 0.4)), v: Math.round(205 + 45 * (a * 0.5 + c * 0.5)) }; }); };

const BUILD: Record<string, () => SampleSeriesResult> = {
  histogram: () => ({ series: [weekly('Cost per week', C.early)], unit: '£k' }),
  stacked: () => ({ series: WBS.map(w => weekly(w.name, w.costPerWeek)), unit: '£k' }),
  line: () => ({ series: [weekly('Planned BL1', C.baseline, true), weekly('Early (ASAP) cumulative', C.early, true)], unit: '£k' }),
  scurve: () => ({ series: [weekly('Planned BL1', C.baseline, true), weekly('Actual', C.actual, true), { name: 'Forecast', pts: FIXTURE.cumulative.forecast.map((v, i) => (v == null ? null : { t: W[i], v })).filter(Boolean) }], unit: '£k' }),
  banana: () => ({ series: [weekly('Early (ASAP) cumulative', C.early, true), weekly('Late (ALAP) cumulative', C.late, true)], unit: '£k' }),
  flow: () => ({ series: [weekly('Income', C.income), weekly('Expense', C.early), weekly('Balance', C.income.map((v, i) => v - C.early[i]), true)], unit: '£k' }),
  availability: () => ({ series: [weekly('Labour', FIXTURE.labour.hours), weekly('Capacity', FIXTURE.labour.hours.map(() => FIXTURE.labour.available), false, { dash: '4 3' })], unit: 'h' }),
  probtrend: () => idx([{ name: 'P(finish on time)', pts: PROB.map((v, i) => ({ t: W[i], v, label: FIXTURE.weeks[i].slice(5) })) }], '%'), // SYNTH
  distribution: () => idx([{ name: 'Runs', pts: BINS.map((v, i) => ({ t: i, v, label: 'wk ' + (i + 15) })) }]), // SYNTH
  scatter: () => idx([{ name: 'Runs', point: true, pts: scatter() }, { name: 'Target', point: true, pts: [{ t: dayOf('2024-11-27'), v: 235 }] }], '£k'), // SYNTH
  tornado: () => idx([{ name: 'Impact', pts: TORN.map(([label, v], i) => ({ t: i, v, label })) }], 'wd'), // SYNTH
  pie: () => idx([{ name: 'Milestones', pts: STATUS.map(([k, label], i) => ({ t: i, v: MS.filter(m => m.status === k).length, label })) }]),
  trigger: () => idx([{ name: 'Risk exposure', pts: TRIG.map((v, i) => ({ t: W[i], v })) }], '%'), // SYNTH
  timeloc: () => idx(['Excavation', 'Piling', 'Concrete', 'Steel'].map((name, c) => ({ name, pts: ['Zone A', 'Zone B', 'Zone C', 'Roof'].map((label, k) => ({ t: W[0] + 7 * Math.round(c * 2.3 + k * 2.2), v: k, label })) }))), // SYNTH
  network: () => { const N: [string, number, number][] = [['A1', 0, 1], ['A3', 1, 1], ['A4', 2, 1], ['A7', 3, 0], ['A5', 3, 2], ['A9', 4, 0], ['A12', 5, 0], ['A14', 6, 1]], to: Record<string, string[]> = { A1: ['A3'], A3: ['A4'], A4: ['A7', 'A5'], A7: ['A9'], A9: ['A12'], A12: ['A14'], A5: ['A14'] };
    return idx([{ name: 'Activities', pts: N.map(([label, t, v]) => ({ t, v, label, to: to[label] || [], crit: label !== 'A5' })) }]); }, // SYNTH
  ganttstrip: () => { const R: [string, number, number, number, number][] = [['A4 Bulk excavation A', 2, 2, 2, 3], ['A7 Piling zone A', 4, 2, 4.4, 2.6], ['A9 Pile caps A', 5.6, 1.4, 6, 1.6], ['A12 Ground slab A', 7, 1.2, 7.4, 1.4], ['A14 Steel frame A', 8, 2, 8.4, 2]], d = (w: number) => Math.round(w * 7);
    return idx([{ name: 'Baseline', pts: R.map(([label, s, l]) => ({ t: d(s), v: d(s + l), label })) }, { name: 'Current', pts: R.map(([label, , , s, l]) => ({ t: d(s), v: d(s + l), label })) }]); }, // SYNTH
  kpi: () => { const pass = FIXTURE.dcma.filter(c => c.pass).length, all = FIXTURE.dcma.length, one = (name: string, v: number) => ({ name, pts: [{ t: 0, v }] });
    return idx([one('Pass share', (100 * pass) / all), one('Pass', pass), one('Warn', 0), one('Fail', all - pass)], '%'); },
  progress: () => idx([labelled('Actual %', WBS, w => w.percentDone)], '%'),
  ranked: () => idx([labelled('Float (wd)', WBS, w => w.floatWd)], 'wd'),
  stepper: () => { const at = (m: any, f: string) => m[f] && { t: 0, v: dayOf(m[f]), label: m.name };
    return idx([{ name: 'Forecast', pts: MS.map((m: any, i) => ({ ...at(m, m.forecast ? 'forecast' : 'actual'), t: i })) }, { name: 'Actual', pts: MS.map((m: any, i) => (m.actual ? { ...at(m, 'actual'), t: i } : null)).filter(Boolean) },
      { name: 'Baseline', pts: MS.map((m: any, i) => ({ ...at(m, 'baseline'), t: i })) }, { name: 'Slip (wd)', pts: MS.map((m: any, i) => ({ t: i, v: wdBetween(m.baseline, m.actual || m.forecast), label: m.name })) }], 'd'); },
  table: () => idx([labelled('% done', WBS, w => w.percentDone), labelled('Float (wd)', WBS, w => w.floatWd)]),
  chips: () => idx([{ name: 'Milestones', pts: STATUS.map(([k, label], i) => ({ t: i, v: MS.filter(m => m.status === k).length, label })) }]),
  notes: () => ({ series: [], unit: '', text: FIXTURE.name + ': ' + FIXTURE.percentComplete.actual + ' % complete against ' + FIXTURE.percentComplete.planned + ' % planned.' }),
  waterfall: () => idx([{ name: 'Cost', pts: ([['BAC', 223, true], ['Change 4', 12], ['Piling', 6], ['Steel', -6], ['Rates', -3], ['EAC', 232, true]] as Array<[string, number, boolean?]>).map(([label, v, total], i) => ({ t: i, v, label, ...(total ? { total } : {}) })) }], '£k'), // SYNTH
  heatmap: () => ({ series: FIXTURE.floatByWeek.rows.map(r => ({ name: r.name, pts: r.values.map((v, i) => ({ t: dayOf(FIXTURE.floatByWeek.weeks[i]), v })) })), unit: 'wd' }),
  smallmultiples: () => ({ series: CREW.map((name, i) => { const v = FIXTURE.labour.hours.map((h, k) => Math.round(h * (0.25 + ((i * 7 + k) % 5) / 10)) / 8); return { ...weekly(name, v), cap: Math.round(0.85 * Math.max(...v)) }; }), unit: '' }),
  sparktable: () => ({ series: WBS.map(w => weekly(w.name, w.costPerWeek)), unit: '£k' }),
  bullet: () => idx([labelled('Actual %', WBS, w => w.percentDone), labelled('Planned %', WBS, (w) => Math.min(100, w.percentDone + (w.late ? 14 : w.percentDone ? 4 : 0)))], '%'),
  // SYNTH: canvas A07-A09 numbers (AUTO-DASH)
  stagebar: () => idx([{ name: 'Items', pts: ([['Raised', 42, 0], ['With designer', 18, 9], ['Answered', 15, 0], ['Closed', 9, 0]] as [string, number, number][]).map(([label, v, over], t) => ({ t, v, label, over })) }]),
  statusstrip: () => { const D = WBS.map(w => w.percentDone), P = D.map(d => (d >= 100 ? 0 : Math.min(100 - d, 20)));
    return idx([labelled('Done', WBS, w => w.percentDone), { name: 'In progress', pts: WBS.map((w, i) => ({ t: i, v: P[i], label: w.name })) }, { name: 'Not started', pts: WBS.map((w, i) => ({ t: i, v: 100 - D[i] - P[i], label: w.name })) }], '%'); },
  mta: () => idx(([['Piling', [70, 72, 75, 76, 78]], ['Slab A', [90, 90, 91, 93, 93]], ['Roof on', [120, 120, 119, 121, 122]]] as [string, number[]][]).map(([name, f]) => ({ name, pts: f.map((v, i) => ({ t: i * 14, v, label: 'upd ' + (i + 1) })) })), 'd'),
  kpispark: () => ({ series: FIXTURE.kpis.filter(k => k.trend).map(k => ({ name: k.label, pts: (k.trend as number[]).map((v, i) => ({ t: W[i], v })) })), unit: '' }),
};

/** form -> an evaluateQuery-shaped result drawn from the shared fixture; null for a form without a sample (picture) */
export const sampleResult = (form: string): SampleSeriesResult | null => (BUILD[form] ? BUILD[form]() : null);
