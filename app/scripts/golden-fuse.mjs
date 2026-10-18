// RS-FUSE.1 golden cases of the Acumen Fuse metric engine (analysis/quality/fuse.js) for engine-rs/golden/fuse.json (gen-engine-golden.mjs):
// every built-in metric (Schedule Quality, DCMA 14 Point) over synthetic activity rows, extra filters, and single formulas over the
// population and over one row (functions, operators, mixed types, errors). Synthetic only, never client data.
import { FUSE_LIBRARY, evalMetric, evalFormula, passes } from '../src/analysis/quality/fuse.js';

// a small deterministic generator (the rows only need to be varied, not random)
function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

const TYPES = ['Task Dependent', 'Task Dependent', 'Task Dependent', 'Resource Dependent', 'Start Milestone', 'Finish Milestone', 'Level of Effort', 'WBS Summary'];
const STATUS = ['Planned', 'Planned', 'In Progress', 'Complete'];
const CSTR = [null, null, null, null, 'MandatoryStart', 'MustFinishOn', 'StartOnOrAfter', 'FinishOnOrBefore', 'AsLateAsPossible'];

// rows with the field names fuseRowsFromXer writes (dates = day numbers), a code field and blanks where P6 leaves them
export function synthRows(seed, n, { baseline = true } = {}) {
  const r = rng(seed), pick = (a) => a[Math.floor(r() * a.length)], int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
  const t0 = 19800, rows = [];
  for (let i = 0; i < n; i++) {
    const type = pick(TYPES), status = pick(STATUS), mile = /Milestone/.test(type);
    const od = mile ? 0 : int(1, 90) + (r() < 0.2 ? 0.5 : 0), start = t0 + int(0, 200), finish = start + Math.ceil(od);
    const tf = r() < 0.15 ? null : int(-12, 80);
    const row = {
      id: 'A' + (1000 + i * 10), activityid: 'A' + (1000 + i * 10), activityname: 'Activity ' + i, _taskId: String(5000 + i),
      wbs: r() < 0.1 ? null : 'P.' + int(1, 3) + '.' + int(1, 4), _wbs1: 'Phase ' + int(1, 3),
      activitystatus: status, activitytypeex: type, start, finish,
      actualstart: status === 'Planned' ? null : start, actualfinish: status === 'Complete' ? finish : null,
      earlystart: status === 'Complete' ? null : start, earlyfinish: status === 'Complete' ? null : finish,
      latestart: tf == null ? null : start + tf, latefinish: tf == null ? null : finish + tf,
      totalfloat: tf == null ? 0 : tf, freefloat: tf == null ? null : Math.max(0, tf - int(0, 5)),
      originalduration: od, remainingduration: status === 'Complete' ? 0 : status === 'In Progress' ? od / 2 : od,
      actualduration: status === 'Planned' ? 0 : status === 'Complete' ? od : od / 2,
      critical: status !== 'Complete' && tf != null && tf <= 0,
      numberofpredecessors: r() < 0.12 ? 0 : int(1, 5), numberofsuccessors: r() < 0.12 ? 0 : int(1, 4),
      numberofexternalpredecessors: r() < 0.1 ? 1 : 0, numberofexternalsuccessors: r() < 0.1 ? 1 : 0,
      numberoffspredecessors: int(0, 2), numberofsfpredecessors: r() < 0.08 ? 1 : 0,
      numberoflags: r() < 0.2 ? int(1, 2) : 0, numberofleads: r() < 0.08 ? 1 : 0,
      activityconstraint: pick(CSTR),
      baselinestart: null, baselinefinish: null, baselineduration: null, baselinecost: null, baselinework: null,
      area: r() < 0.15 ? '' : pick(['North', 'South', 'Yard', 'yard']),
    };
    if (baseline && r() < 0.85) Object.assign(row, { baselinestart: start - int(0, 10), baselinefinish: finish - int(-5, 15), baselineduration: od + int(-3, 3), baselinecost: r() < 0.2 ? 0 : int(100, 9000), baselinework: r() < 0.2 ? 0 : int(8, 400) });
    rows.push(row);
  }
  return rows;
}

const clone = (x) => JSON.parse(JSON.stringify(x));
const ex = (f) => { try { return { v: f() }; } catch (e) { return { error: e.message }; } };

// extra metrics: field filters with every operator and operand kind, no-formula metrics, a broken formula, thresholds out of order
const inc = { complete: true, hammock: false, inProgress: true, milestone: true, normal: true, planned: true, summary: false };
const EXTRA = [
  { name: 'filter: area = yard (case)', formula: '', usePercentFormula: true, filters: { primary: { include: inc, expressions: [{ left: 'Area', op: '=', right: 'YARD' }] }, secondary: { include: inc, expressions: [] } }, thresholds: [{ name: 'Hi', min: 0.5 }, { name: 'Lo', min: 0 }] },
  { name: 'filter: blank and null operands', formula: 'COUNTA(Area)', filters: { primary: { include: { ...inc, summary: true, hammock: true }, expressions: [{ left: 'Area', op: '<>', right: '' }, { left: 'Free Float', op: '<>', right: 'null' }] } } },
  { name: 'filter: field vs field and project', formula: 'SUM(Finish-Start)', usePercentFormula: false, filters: { primary: { include: inc, expressions: [{ left: 'Finish', op: '>', right: 'Baseline Finish' }, { left: 'Start', op: '>=', right: 'Project Start' }, { left: 'Total Float', op: '<=', right: 'Limit' }] } } },
  { name: 'filter: boolean operand on a date field', formula: '', filters: { primary: { include: inc, expressions: [{ left: 'Actual Start', op: '<>', right: 'False' }, { left: 'Critical', op: '=', right: 'TRUE' }] } } },
  { name: 'filter: text operand vs number', formula: '', filters: { primary: { include: inc, expressions: [{ left: 'Total Float', op: '<', right: 'abc' }] } } },
  { name: 'filter: numeric text vs number', formula: '', filters: { primary: { include: inc, expressions: [{ left: 'WBS', op: '>', right: '5' }, { left: 'Original Duration', op: '>', right: '+1.5' }] } } },
  { name: 'filter: unknown left side', formula: '', filters: { primary: { include: inc, expressions: [{ left: 'No Such Field', op: '=', right: '' }, { left: '', op: '=', right: 'x' }] } } },
  { name: 'broken formula', formula: 'SUM(Start', usePercentFormula: true, percentFormula: '1/0' },
  { name: 'unknown function', formula: 'FOO(1)', usePercentFormula: false },
  { name: 'unknown field in population', formula: 'SUM(NoSuchField)' },
  { name: 'percent without formula', formula: 'COUNT(Start)', usePercentFormula: true, advancedSecondary: false, percentFormula: 'ignored(' , thresholds: [{ name: 'B', min: 0.3 }, { name: 'A', min: -1 }, { name: 'C', min: 0.3 }] },
  { name: 'advanced primary off', formula: 'SUM(Start)', advancedPrimary: false, thresholds: [{ name: 'X', min: 100 }, { name: 'Y', min: 5 }] },
  { name: 'highlight with arrays and errors', formula: 'COUNT(Start)', useHighlightFormula: true, highlightFormula: 'IF(Area="", Start, TotalFloat<0)' },
  { name: 'highlight unknown field reads blank', formula: 'MAX(TotalFloat)', useHighlightFormula: true, highlightFormula: 'NOT(Nothing) * (TotalFloat > 10)' },
  { name: 'highlight parse error keeps the population', formula: 'MIN(TotalFloat)', useHighlightFormula: true, highlightFormula: '((' },
  // ACC-FUSE.12: the tripwire (auto = the primary population, advanced = its own filter + formula, tab off = none) and a formula over no records
  { name: 'tripwire auto ignores its formula', formula: '', useHighlightFormula: true, advancedTripwire: false, highlightFormula: 'TotalFloat<0', filters: { primary: { include: inc, expressions: [{ left: 'Total Float', op: '>', right: '10' }] } } },
  { name: 'tripwire advanced on its own filter', formula: 'COUNT(Start)', useHighlightFormula: true, advancedTripwire: true, highlightFormula: 'TotalFloat<5', filters: { primary: { include: inc, expressions: [{ left: 'Total Float', op: '>', right: '10' }] }, tripwire: { include: inc, expressions: [{ left: 'Area', op: '=', right: 'yard' }] } } },
  { name: 'tripwire advanced without formula', formula: '', useHighlightFormula: true, advancedTripwire: true, filters: { primary: { include: inc, expressions: [] }, tripwire: { include: { ...inc, complete: false }, expressions: [] } } },
  { name: 'tripwire tab off', formula: '', useHighlightFormula: false, highlightFormula: 'TotalFloat<0' },
  { name: 'formula over no records', formula: 'SUM(TotalFloat)', usePercentFormula: true, filters: { primary: { include: inc, expressions: [{ left: 'Total Float', op: '<', right: '-1000' }] }, secondary: { include: inc, expressions: [] } } },
  { name: 'text result', formula: '"n=" & COUNT(Start) & "/" & 1e21 & ";" & 0.000001 & ";" & 1e-7 & ";" & TRUE & ";" & (1/3)' },
  { name: 'boolean result', formula: 'SUM(Start) > 0' },
  { name: 'array result', formula: 'TotalFloat * 2' },
  { name: 'non-finite result', formula: 'SUM(Start) / 0' },
];

// single formulas over the population and over one row
const FORMULAS = [
  '1+2*3^2-4/8', '-2^2', '+3', '2^0.5', '(1+2)*3', '10/4', '7/0', '"a"&"b"&1.5&TRUE&FALSE', '"x"="X"', '"a"<"b"', '"B"<"a"', '1<"a"', '"a"<TRUE', 'TRUE=1', 'FALSE<TRUE',
  '"5"+1', '""+1', 'TRUE+TRUE', 'ROUND(2.5,0)', 'ROUND(-2.5,0)', 'ROUND(1.005,2)', 'ROUND(1234.5678,-2)', 'ABS(-3)', 'NOT(0)', 'NOT("a")', 'AND(1,TRUE,2)', 'OR(0,FALSE)', 'IF(1,"y","n")', 'IF(0,"y")', 'IF(0)',
  'ISNUMBER(1)', 'ISNUMBER("1")', 'ISBLANK("")', 'SUM()', 'AVERAGE()', 'MIN()', 'MAX()', 'COUNT("a",1,TRUE)', 'COUNTA("",1)',
  'SUM(TotalFloat)', 'AVERAGE(OriginalDuration)', 'MIN(Start)', 'MAX(Finish)', 'COUNT(FreeFloat)', 'COUNTA(WBS)', 'COUNTA(Area)', 'SUM((TotalFloat<0)*1)', 'SUM(Critical)', 'SUM(Critical*1)',
  'SUM(IF(TotalFloat>10, 1, 0))', 'SUM(IF(Critical, OriginalDuration))', 'AVERAGE(IF(Area="yard", TotalFloat, FALSE))', 'SUM(ABS(TotalFloat))', 'SUM(ROUND(OriginalDuration/7, 1))', 'COUNTA(WBS & "-" & Area)',
  'SUM(ISNUMBER(FreeFloat)*1)', 'SUM(ISBLANK(WBS)*1)', 'SUM(NOT(Critical)*1)', 'AND(TotalFloat>-100)', 'OR(TotalFloat>70)', 'SUM((ActivityConstraint="MandatoryStart")*1)', 'SUM((Finish<=_PeriodFinish)*(Start>=_PeriodStart))',
  '(ProjectFinish - ProjectTimeNow) / 2', 'MIN(IF(ISNUMBER(TotalFloat), TotalFloat, FALSE))', 'SUM([Total Float])', 'SUM(BaselineCost) / SUM(BaselineWork)', 'Limit*2', 'ActivityName', 'TotalFloat',
  'Start + "a"', 'Area & TotalFloat', 'SUM(TotalFloat^2)', '1e3+.5', '2E-2',
  '"unclosed', '1 2', '(1', 'SUM(1,', '1 + ', '#', 'NoSuchField', 'nosuch(1)', '[Total Float', '"say ""hi"""',
];

export function fuseGolden() {
  const metrics = [], formulas = [], filters = [];
  const sets = [
    { label: 'rows-a', rows: synthRows(7, 60), project: { projectstart: 19790, projectfinish: 20400, projecttimenow: 19900, baselineprojecttimenow: 19880 }, vars: { limit: 20 } },
    { label: 'rows-b', rows: synthRows(42, 25, { baseline: false }), project: { projectstart: 19800, projectfinish: 20100, projecttimenow: 19950, baselineprojecttimenow: null }, vars: {} },
    { label: 'rows-empty', rows: [], project: { projectstart: null, projectfinish: null, projecttimenow: 19950 }, vars: {} },
  ];
  for (const s of sets) {
    for (const g of FUSE_LIBRARY) for (const m of g.metrics) metrics.push({ label: `${s.label}/${g.name}/${m.name}`, set: s.label, metric: clone(m), out: clone(evalMetric(m, s.rows, s.project, s.vars)) });
    for (const m of EXTRA) metrics.push({ label: `${s.label}/extra/${m.name}`, set: s.label, metric: clone(m), out: clone(evalMetric(m, s.rows, s.project, s.vars)) });
  }
  // formulas: population of rows-a, then each of its first rows (row env); results through JSON as the Rust side reads them
  const s = sets[0], fields = new Set(Object.keys(s.rows[0])), base = { project: s.project, vars: s.vars, periodStart: 19800, periodFinish: 20300 };
  for (const f of FORMULAS) {
    formulas.push({ label: 'pop/' + f, formula: f, row: null, out: clone(ex(() => evalFormula(f, { ...base, rows: s.rows, fields }))) });
    for (const i of [0, 3, 7]) formulas.push({ label: `row${i}/` + f, formula: f, row: i, out: clone(ex(() => evalFormula(f, { ...base, row: s.rows[i], fields }))) });
  }
  // passes(): every row of rows-a against each extra filter
  for (const m of EXTRA) { const flt = m.filters && m.filters.primary; if (flt) filters.push({ label: m.name, filter: flt, out: s.rows.map(r => passes(r, flt, { project: s.project, vars: s.vars })) }); }
  // sets: the row populations once; metric cases name theirs, formula and filter cases run on rows-a (formula env: periodStart / periodFinish below)
  return { sets: clone(sets), formulaEnv: { set: s.label, periodStart: base.periodStart, periodFinish: base.periodFinish }, metrics, formulas, filters };
}
