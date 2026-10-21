// XLG-207..230 vessel profiles and production rates (src/analysis/xlg/rate*.js): profile library, rate basis rule, percentiles (type 9),
// learning, imports from field reports, dashboard panels, feeds into P6 / Spider / AIRL / risk, earned rate and forecast, benchmark and
// tender. Every number is a card's "Done when" value on the synthetic library of rateDemo.js (no client data).
import * as P from '../src/analysis/xlg/rateProfile.js';
import * as D from '../src/analysis/xlg/rateDemo.js';
import * as I from '../src/analysis/xlg/rateImport.js';
import * as C from '../src/analysis/xlg/rateCurves.js';
import * as F from '../src/analysis/xlg/rateFeeds.js';
import * as R from '../src/analysis/xlg/rateForecast.js';
import * as X from '../src/analysis/xlg/rateBench.js';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('PASS  ' + msg); } else { fail++; console.log('FAIL  ' + msg); } };
const eq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), `${msg}: ${JSON.stringify(a)}${JSON.stringify(a) === JSON.stringify(b) ? '' : ' (want ' + JSON.stringify(b) + ')'}`);
const throws = (fn, re) => { try { fn(); return false; } catch (e) { return re.test(e.message); } };

// --- XLG-207..210 library, basis rule, statistics, learning
const lib = D.demoLibrary(), sum = P.librarySummary(lib);
eq([sum.vessels, sum.curves], [6, 41], 'library: vessels and curves');
eq(sum.rows.map(r => r.version + ' ' + r.state), ['v3 frozen T-07', 'v2 live', 'v1 close-out', 'v2 live', 'v2 live', 'v0 OCR'], 'library: latest version per vessel');
ok(lib.vessels.every(v => v.versions.every(x => x.curves.every(c => P.BASES.includes(c.basis)))), 'every stored curve carries a basis');
eq(P.convertRate({ value: 2.2, basis: 'production h' }, 'calendar day', { u: 0.89 }).value.toFixed(4), (2.2 * 24 * 0.89).toFixed(4), 'production h to calendar day through 24 u');
ok(throws(() => P.convertRate({ value: 2.2, basis: 'production h' }, 'calendar day'), /basis mix refused/), 'production h to calendar day without u refused');
ok(throws(() => P.convertRate({ value: 8.68, basis: 'direct h' }, 'window'), /basis mix refused/), 'direct h to window without a factor refused');
ok(throws(() => P.convertRate({ value: 56 }, 'calendar day', { u: 1 }), /no basis/), 'a rate without a basis is never fed');
eq(P.convertRate({ value: 8.68, basis: 'direct h' }, 'window', { factor: 1.4 }).how, 'stored factor', 'direct h to window with the stored factor');

const s = D.kestrelSeries(), all = P.seriesCurve(s), full = P.seriesCurve(s, { filter: 'full' });
eq([all.n, all.p10, all.p50, all.p90, all.cv], [69, 0, 42, 68.3, 0.64], 'R-K01 all report days n / P10 / P50 / P90 / cv');
eq([full.n, full.p10, full.p50, full.p90, full.cv, full.flagged], [47, 24, 46, 70, 0.33, 22], 'R-K02 full days only, 22 flagged out');
eq(full.trace.length, 47, 'R-K02 traces its 47 DPR rows');
eq(P.curveStats([]), { n: 0, p10: null, p50: null, p90: null, mean: null, cv: null }, 'empty curve gives nulls');
eq(P.curveStats([1, 2, 3, 4]).p50, 2.5, 'type 9 median of 1..4');
eq([P.curveStats([10, 20, 30]).p10, P.curveStats([10, 20, 30, 40, 50, 60, 70, 80, 90, 100]).p10], [10, 14], 'type 9 P10: clamps at n 3, 14 at n 10');
ok(throws(() => P.seriesCurve([{ dpr: 'X', qty: 1.5, flag: 'full' }]), /whole number/), 'fractional joints refused');
ok(throws(() => P.seriesCurve([{ dpr: 'X', qty: 1, flag: 'busy' }]), /unknown day flag/), 'unknown day flag refused');
const ln = P.learning(s);
eq([ln.first, ln.steady, ln.factor], [24.6, 46.3, 1.9], 'learning: first 3 days 24.6, plateau 46.3, factor 1.9');
const lt = C.lineTable(D.KESTREL_LINE_TABLE);
eq(lt.rows.map(r => r.perProdH), [1.61, 2.08, 2.34, 2.55], 'jts / prod h per line in lay order');
eq(P.powerFit([1, 2, 3, 4], lt.rows.map(r => r.perProdH)), { a: 1.61, b: 0.33 }, 'learning curve y = 1.61 x^0.33');
ok(Math.abs(P.lnDet(10) - Math.log(10)) < 1e-12 && Math.abs(P.expDet(1.5) - Math.exp(1.5)) < 1e-12, 'deterministic ln / exp agree with Math to 1e-12');

const imp = P.importActuals(lib, 'VSL-PLV-02', { made: '2026-09-20', from: 'DPR to PL-20', curves: [{ id: 'R-K09', activity: 'Pipelay', basis: 'calendar day', unit: 'jts/day', n: 5 }] });
eq([imp.v, imp.created], [4, true], 'import into a frozen latest version makes v4');
eq(JSON.stringify(imp.lib.vessels[0].versions[2]), JSON.stringify(lib.vessels[0].versions[2]), 'frozen v3 (T-07) unchanged');
eq(P.citedVersion(imp.lib, 'T-07'), { vessel: 'VSL-PLV-02', v: 3 }, 'tender T-07 still cites v3');
const imp2 = P.importActuals(lib, 'VSL-PLV-03', { made: '2026-09-20', from: 'DPR-158', curves: [{ id: 'R-H02', activity: 'Pipelay', basis: 'calendar day', n: 158 }] });
eq([imp2.v, imp2.created, imp2.lib.vessels[1].versions[1].curves.length], [2, false, 9], 'import into a live version updates it in place');
ok(throws(() => P.importActuals(lib, 'VSL-PLV-02', { made: 'x', from: 'y', curves: [{ id: 'Z' }] }), /needs its basis/), 'a curve without a basis is refused');
const map = P.mapActivities(D.plvDprLines(), D.PLV_RULES);
eq([map.mapped, map.confirm.length], [6412, 38], 'taxonomy: 6,412 lines mapped, 38 under 0.80 wait');
const key = P.confirmKey('General deck works area 1');
eq(P.mapActivities(['General deck works area 1'], D.PLV_RULES, { [key]: 'Other' }).rows[0], { text: 'General deck works area 1', type: 'Other', conf: 1, how: 'confirmed' }, 'a confirmed line maps at 1.0');
const ex = P.syntheticExport(lib.vessels[0], { index: 2 });
ok(!JSON.stringify(ex.vessel).match(/Kestrel|PFBB|Package 1|PL-1\d/), 'synthetic export: no vessel, field, project or line name left');
eq(ex.vessel.name, 'PLV-02', 'synthetic export renames the vessel');
const dp = P.dropPersonal([{ dpr: 'DPR-1', pob: ['a', 'b'], signature: 'x', qty: 4 }, { dpr: 'DPR-2', pob: [], signature: '', qty: 5 }], ['pob', 'signature', 'email']);
eq([dp.rows, dp.dropped], [[{ dpr: 'DPR-1', qty: 4 }, { dpr: 'DPR-2', qty: 5 }], { pob: 2, signature: 1, email: 0 }], 'personal fields dropped, counts only');

// --- XLG-211..215 imports from field reports
eq(I.detectTemplate(['Pipe Lay Performance', 'DPR No'], D.DPR_TEMPLATES), 'T2', 'template T2 detected');
eq(I.detectTemplate(['Unknown sheet'], D.DPR_TEMPLATES), null, 'unknown layout gives no template');
eq(D.P3_SOURCES.map(s => I.detectTemplate(s.labels, D.DPR_TEMPLATES)).join(','), 'T1,T2,,T3,T5,T3,,', 'Package 3 sources: T1, T2, T3 (HLV and DSV), T5; PDF and Word sources have no sheet template');
const one = I.onePerDay(D.heronC2Files());
eq([one.days, one.skipped.filter(x => x.reason === 'old/').length, one.skipped.filter(x => x.reason === 'duplicate').length], [157, 31, 23], 'Heron C2: 211 files, 157 days, 31 old/, 23 duplicates');
ok(one.kept.every(k => /Rev01/.test(k.path)), 'the Rev01 file wins every day');
eq(I.onePerDay([{ path: 'a/DPR-5.xlsx', time: '2026-01-01T08:00' }, { path: 'a/DPR-5 (2).xlsx', time: '2026-01-01T08:00' }]).kept[0].path, 'a/DPR-5.xlsx', 'a (2) copy loses on the name');
ok(throws(() => I.onePerDay([{ path: 'a/report.xlsx', time: '' }]), /no DPR number/), 'a file without a DPR number throws');
eq(Object.fromEntries(Object.entries(I.pdfPlan(D.shearwaterPdfs())).map(([k, v]) => [k, v.length])), { read: 1, queued: 378, native: 0 }, 'Shearwater: 1 text PDF read, 378 to OCR');
eq(I.pdfPlan([{ name: 'DPR-001.pdf', textPages: 2 }], ['DPR-001']).native, ['DPR-001.pdf'], 'native workbook wins over its PDF');
eq(I.usableRates([I.ocrField(47, 'p1'), { ...I.ocrField(52, 'p2'), confirmed: true }]).map(f => f.value), [52], 'no OCR rate enters a curve unconfirmed');
const co = I.closeOutRows(D.DOC_CO_01);
eq([co.rates.length, co.repairs.map(r => r.pct), co.lessons.length], [4, [2.8, 1.8, 1.6, 1.1], 30], 'DOC-CO-01: 4 lines, repair %, 30 lessons');
ok(throws(() => I.closeOutRows({ file: 'f', tables: [{ id: '4.2', rows: [['PL-1', 'x', '1', '1', '1']] }] }), /not a number/), 'a bad close-out cell throws');
eq(I.checkSummary(D.IMPORT_CHECKS), { high: 2, medium: 4, low: 3, held: ['R-A05', 'R-A06'], open: ['D-01', 'D-02'] }, 'checks 2 high / 4 medium / 3 low, R-A05 R-A06 held');
eq(I.checkSummary(D.IMPORT_CHECKS, ['D-01', 'D-02']).held, [], 'accepted checks release the curves');
eq(I.kmFromJoints(412, 12.387, 5.12), { km: 5.103, dprKm: 5.12, deltaM: 17 }, 'km from joints 412 x 12.387 m');
eq([I.minutesOf('06:00', '11:25'), I.fmtMinutes(325), I.fmtMinutes(11)], [325, '5 h 25 min', '11 min'], 'minutes kept, never rounded');
const rem = I.addRemark([], D.REMARK_DPR153);
eq([rem.length, rem[0].author, rem[0].cell], [1, 'Planner P3', 'K16'], 'remark on DPR-153 K16');
ok(throws(() => I.addRemark([], { ...D.REMARK_DPR153, author: '' }), /author/), 'a remark needs its author role');

// --- XLG-216..219 dashboard panels
eq(lt.total, { km: 32.45, layDays: 55, joints: 2635, prodH: 1255.5, avg: 47.9, perProdH: 2.1, u: 0.95 }, 'line table total');
const sc = C.sCurve(s, 2635 / 33);
eq([sc.planDone, sc.actualDone, sc.count[68], sc.hours[68]], [33, 69, 100, 100], 'S-curve: plan day 33, actual day 69');
eq(C.pearson([1, 2, 3], [2, 4, 6]), 1, 'pearson of a line is 1');
const avgs = D.KESTREL_LINE_TABLE.map(l => l.joints / l.layDays);
eq([C.pearson(D.KESTREL_LINE_TABLE.map(l => l.km), avgs), C.pearson(D.KESTREL_LINE_TABLE.map(l => l.order), avgs)], [0.18, 0.97], 'rate vs length r 0.18, vs campaign order r 0.97');
eq(C.pearson([1, 1, 1], [2, 4, 6]), null, 'no spread gives no r');
const dt = C.downtimeSplit(D.KESTREL_DOWNTIME, D.DOWNTIME_CAUSES);
eq([dt.total, dt.byCause[0].h, dt.byCause[0].pct], [433, 36, 8.3], 'downtime 433 h, weather 36 h = 8.3 %');
eq(C.repairRates(D.KESTREL_LINE_TABLE).total, { repairs: 47, joints: 2635, pct: 1.8 }, 'repairs 47 of 2,635 = 1.8 %');
const ev = D.petrelEvents();
eq(C.histogram(ev, D.EVENT_BINS), [531, 313, 355, 207, 57, 12], 'Petrel event histogram');
eq(C.histogram([{ min: 30 }, { min: 31 }], D.EVENT_BINS), [1, 1, 0, 0, 0, 0], 'an event on the bound falls in the lower bin');
const par = C.pareto(ev, 'support');
eq([par.total, par.rows[0].cat, par.rows[0].cumPct, par.rows.at(-1).cumPct], [1451.6, 'Spool', 30.9, 100], 'support Pareto 1,451.6 h');
const mx = C.matrix(D.ALBATROSS_MATRIX);
eq([mx.totals, mx.total, mx.rows[4].slowest, mx.held.length], [[214, 142, 238, 429], 1023, ['WP-19'], 2], 'Albatross matrix totals, slowest riser WP-19, 2 held');
eq(C.matrix({ locations: ['A', 'B'], rows: [{ activity: 'x', h: [3, 3] }] }).rows[0].fastest, ['A', 'B'], 'a tie flags every location');

// --- XLG-220..223 feeds
const H = D.HERON, L = D.L314;
const rd = F.rateToDuration({ km: L.km, jointM: H.jointM, rate: { value: H.perProdH, basis: 'production h', unit: 'jts/prod h' }, u: H.u, cross: { value: H.p50, basis: 'calendar day' },
  p10: H.p10, p90: H.p90, held: { value: D.R14.rate, basis: null, days: D.R14.durationD } });
eq([rd.joints, rd.prodH, rd.calH, rd.days, rd.crossDays, rd.agrees, rd.p10Days, rd.p90Days], [1179, 536, 602, 25.1, 25.1, true, 38, 19.3], 'L3-14: 1,179 jts, 536 prod h, 602 cal h, 25.1 d');
eq(rd.held, { value: 56, basis: null, days: 21, delta: 4.1, fed: false }, 'held R14 rate shown, not fed, +4.1 d');
ok(throws(() => F.rateToDuration({ km: 1, jointM: 12, rate: { value: 2, basis: 'production h' }, u: null }), /basis mix refused/), 'no u: refused');
const exT = F.expandTemplate('Lay L3-14 14.6 km 18 in', D.P3_TEMPLATE, L, { layDays: rd.days });
eq([exT.activities.map(a => a.code), exT.total], [['F2-PL14-10', 'F2-PL14-20', 'F2-PL14-30', 'F2-PL14-40', 'F2-PL14-50'], 27.7], 'template: 5 activities, 27.7 d');
eq(exT.activities[3].name, 'Crossing CR-02 · KP 9.7', 'a crossing step per crossing');
ok(throws(() => F.expandTemplate('Lay L3-14 15 km 18 in', D.P3_TEMPLATE, L, { layDays: 1 }), /14.6 km/), 'km against the line list');
ok(throws(() => F.p6Feed({ base: 'R14', target: 'R14' }), /draft copy/), 'P6 is never written into the base');
eq(F.p6Feed({ base: 'R14', target: 'R14-draft', activity: 'F2-PL14-20', days: 25.1, wasDays: 21, rate: 2.2, basis: 'production h', u: 0.89, source: 'PLB Heron v2' }).writes.length, 4, 'P6 draft writes 4 fields');
eq(F.spiderFeed({ joints: L.joints, dayRate: H.perProdH * H.u * 24 }), { productivity: 1.96, volume: 1179, hours: 601.5, days: 25.1 }, 'Spider productivity 1.96 jts/h, 601.5 h');
const af = F.airlFeed({ joints: L.joints, dayRate: L.joints / rd.days, factor: H.learn, firstN: 3, u: H.u });
eq([af.ramp, af.steady, af.days], [29.1, 49.4, 25.1], 'AIRL ramp 29.1, steady 49.4 in 25.1 d');
ok(throws(() => F.airlFeed({ joints: 1, dayRate: 1, factor: 0.5, firstN: 3 }), /learning factor/), 'a learning factor under 1 refused');
const rk = F.riskFeed({ joints: L.joints, p10: H.p10, p50: H.p50, p90: H.p90, rho: 0.6, activities: ['F2-PL14-20', 'F2-PL13-20'] });
eq([rk.min, rk.ml, rk.max, rk.pairs.length, rk.event], [19.3, 25.1, 38, 1, null], 'risk triangle 19.3 / 25.1 / 38.0');
eq(F.riskFeed({ joints: L.joints, p10: H.p10, p50: H.p50, p90: H.p90, rho: 0.6, weather: { on: true, u: H.u, uFree: H.uWeatherFree } }).ml, 23.8, 'weather event on: weather counted once, ML 23.8');

// --- XLG-224..227 earned rate and forecast
const evp = R.earnedVsPlanned(D.L314_DAYS, { planRate: D.R14.rate, planStart: D.R14.planStart, total: L.joints });
eq([evp.earned, evp.planned, evp.earnedPct, evp.completePct, evp.rolling7], [412, 560, 74, 34.9, 41], 'earned 412 of 560 planned = 74 %, 34.9 % complete, rolling 7 = 41');
eq(R.rateAlarm(evp.rows, H.p10).events, [{ date: '2026-09-10', kind: 'raised', avg3: 21.3 }, { date: '2026-09-12', kind: 'cleared', avg3: 39 }], 'alarm raised 10 Sep, cleared 12 Sep');
const ff = R.forecastFinish({ remaining: L.joints - evp.earned, dataDate: '2026-09-14', plan: 'r14', milestone: D.R14.milestone,
  methods: [{ id: 'r14', rate: 56 }, { id: 'rolling7', rate: evp.rolling7 }, { id: 'p50', rate: 47 }, { id: 'p90', rate: 61 }, { id: 'p10', rate: 31 }] });
eq(ff.rows.map(r => [r.id, r.finish, r.milestone, r.margin]), [['r14', '2026-09-28', '2027-03-26', -4], ['rolling7', '2026-10-03', '2027-03-31', -9], ['p50', '2026-10-01', '2027-03-29', -7],
  ['p90', '2026-09-27', '2027-03-25', -3], ['p10', '2026-10-09', '2027-04-06', -15]], 'forecast finish and HO-PC33 margin per method');
eq(ff.band, { from: '2026-09-27', to: '2026-10-09' }, 'band 27 Sep - 09 Oct');
ok(throws(() => R.forecastFinish({ remaining: 1, dataDate: '2026-09-14', plan: 'a', milestone: D.R14.milestone, methods: [{ id: 'a', rate: 0 }] }), /above 0/), 'a zero rate refused');
eq(R.weeklyReport(D.L314_DAYS, { from: '2026-09-07', to: '2026-09-13' }), { joints: 287, perDay: 41, prodMin: 6607, perProdH: 2.61, u: 0.66 }, 'week 37 report');
eq(R.actualsToDraft(D.L314_DAYS, { total: L.joints, remainingDays: 17, target: 'R15 draft' }), { target: 'R15 draft', actualStart: '2026-09-04', firstDpr: 'DPR-148', done: 412, pct: 34.9, remainingDays: 17, dprs: 10 }, 'actuals to the R15 draft');

// --- XLG-228..230 benchmark and tender
eq(X.monthRate(2.1, D.PROD_H_BY_MONTH.Mar), 46.4, 'March rate 2.10 x 22.1 = 46.4');
eq(X.benchmark(D.BENCH_PAIRS, D.FACTORS).map(b => [b.state, b.converted, b.ratio, b.status]), [['same basis', 42, 1.12, null], ['same basis', 2.1, 1.05, null], ['factor', 12.15, 0.99, 'inferred'], ['blocked', null, null, null]], 'benchmark pairs');
const te = X.tenderEstimate({ ...D.TENDER_T07, lineAverages: D.KESTREL_LINE_TABLE.map(l => l.joints / l.layDays) }, D.PROD_H_BY_MONTH);
eq([te.rows.map(r => r.joints), te.joints, te.totalD, te.usdM, te.range], [[2139, 770, 344], 3253, 77.1, 12.7, { lo: 53.5, hi: 96.5 }], 'tender T-07: 3,253 jts, 77.1 d, USD 12.7 M, 53.5-96.5 d');
ok(throws(() => X.tenderEstimate({ ...D.TENDER_T07, lines: [{ id: 'X', km: 1, month: 'Foo' }], lineAverages: [1] }, D.PROD_H_BY_MONTH), /no production hours/), 'a month without hours refused');
eq(X.lessonsForTender(D.LESSONS).applied, ['LL-04'], 'only LL-04 changes the tender');
const kb = { profile: 'DSV Petrel v2', curves: lib.vessels[4].versions[1].curves, factors: D.FACTORS, heronProfile: H.profile, pairs: X.benchmark(D.BENCH_PAIRS, D.FACTORS),
  forecast: { line: 'L3-14', milestone: 'HO-PC33', required: '2027-03-22', rows: ff.rows.map(r => ({ ...r, basis: 'calendar day', source: 'DPR-151..157' })) } };
ok(/25.8 h.*window.*12 h.*18 h.*1.4/.test(X.askProfile('How long is a metrology spool tie-in?', kb).answer), 'ask: metrology spool 25.8 h window, about 18 h direct');
ok(/2026-10-03.*2027-03-31.*9 d/.test(X.askProfile('When does L3-14 finish?', kb).answer), 'ask: L3-14 03 Oct, HO-PC33 31 Mar, 9 d late');
ok(/blocked/.test(X.askProfile('Albatross against Condor?', kb).answer), 'ask: Albatross vs Condor blocked');
eq(X.askProfile('What is the weather?', kb), null, 'ask: unknown question gives no answer');

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
