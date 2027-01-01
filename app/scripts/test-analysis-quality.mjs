// Quality area (F05–F11, F19, F33): logic checks on synthetic networks + the construction dataset.
import { appSource } from './appSource.mjs';
import { makeCalendar, solveCPM, buildConstruction } from '../src/engine/engine.js';
import { unzipSync, strFromU8 } from 'fflate';
import { scheduleOf } from '../src/analysis/quality/schedule.ts';
import { runGuards, findLoops, findOutOfSequence } from '../src/analysis/quality/integrity.ts';
import { outOfSequence } from '../src/analysis/forensics/oos.ts';
import { runDcma14, constraintMap, drillRows, dcmaReportHtml, dcmaMarkdown, dcmaReportCsv, drillCsv, THRESHOLD_SET, DEFAULT_THRESHOLDS, THRESHOLD_ROWS, gaoRef, gaoTip, thresholdSetText } from '../src/analysis/quality/dcma14.ts';
import { writeXlsx } from '../src/analysis/quality/xlsx.ts';
import { LIBRARY, CATEGORIES, validateDef, validateFields, SCHEME_FORMAT, evaluate, libraryByCode, DCMA_MAP, presetScheme, exportScheme, importScheme, runScheme, composite, compile, schemeMarkdown } from '../src/analysis/quality/metrics.ts';
import { failingFirst, versionDelta, defOf } from '../src/analysis/quality/metrics.ts';
// the DCMA preset's definition of check #no (its CP2 is the strict CPLI against the baseline, AUD2-C2, as runDcma14)
const dcmaDef = no => defOf(presetScheme('DCMA').metrics.find(m => m.code === DCMA_MAP[no]));
import { buildRibbon, axisBlock, cellActs, actsCsv, ribbonOrder, ribbonCsv, ribbonMarkdown } from '../src/analysis/quality/ribbon.ts';
import { proposeCleanse, applyProposals, scoreProject, cleanseRecords, saveCleanseRecords, CLEANSE_KINDS, sourceKey } from '../src/analysis/quality/cleanse.ts';
import { createStore } from '../src/projects/store.ts';
import { BENCH, benchValues, entryOf, pct, quartilesOf, quartile, positionAll, narrative, scoreBands, loadLibrary, saveLibrary, demoLibrary, inSet, verdict, MIN_SET, exportLibrary, importLibrary, sameEntry, addOrReplace, retag } from '../src/analysis/quality/benchmark.ts';
import { loadSchemes, saveSchemes, createSet, updateSet, duplicateSet, deleteSet, attachSet, attachedSet, exportSet, importSet, STORE_KEY as SCHEME_STORE } from '../src/analysis/quality/schemeStore.ts';
import { HEADLINE, DEFAULT_WEIGHTS, maturity, compositeOf, buildScorecard, headerScore } from '../src/analysis/quality/scorecard.ts';
import { precheck, xmlProblem, noActivities } from '../src/io/importCheck.ts';
import { longLags, sortDrill, cpliMissing } from '../src/analysis/quality/dcma14.ts';
import { STANDARDS, PRESETS, STARTER_NOTE } from '../src/analysis/quality/metrics.ts';
import { EXTRAS_DEFS } from '../src/analysis/quality/metrics.ts';
import { QUALITY as DEMO_QUALITY } from '../src/analysis/quality/demo.ts';
import { schemeFindings } from '../src/analysis/reports/portfolio.ts';
import { groupCards, PRD_GROUPS, xerVersionOf, scorecardMarkdown } from '../src/analysis/quality/scorecard.ts';
import { negativeFloatGroups, constraintFloat, NEG_GROUPS } from '../src/analysis/quality/floatDiag.ts';
import { scoreTrend, sparkline } from '../src/analysis/quality/trend.ts';
import { floatGradientRule, presetRule, colorOf, legendOf, ruleFor, FLOAT_GRADIENT } from '../src/analysis/gantt/colors.ts';
import { portfolioRow } from '../src/analysis/reports/portfolio.ts';
import * as E from '../src/engine/engine.js';
import { makeAnalysisContext } from '../src/analysis/context.ts';
import { build } from 'esbuild';
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'fs';
import { engineDiffOutsideFloatFix } from './engineGuard.mjs';
import { join, dirname } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

let fails = 0;
// Optional suite filter: node test-analysis-quality.mjs guards|dcma|metrics|scorecard|ribbon|cleanse|benchmark
// (npm run test:guards, test:metrics, test:scorecard, test:cleanse). No argument runs everything.
const only = process.argv[2] || '';
const sec = (title, ...tags) => { if (only && !tags.includes(only)) return false; console.log(title); return true; };
export const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

// Tiny project builder: rows [id, dur, preds 'A,B:SS+2', extra]
const cal = makeCalendar('wd5', 'Std', [1, 1, 1, 1, 1, 0, 0], 0, 800);
export function mk(rows, extra = {}) {
  const P = s => (s ? s.split(',').map(t => { const m = /^(\w+)(?::(FS|SS|FF|SF))?([+-]\d+)?$/.exec(t.trim()); return { id: m[1], type: m[2] || 'FS', lag: m[3] ? +m[3] : 0 }; }) : []);
  return { key: 'custom', name: 't', calendars: { wd5: cal }, defaultCal: 'wd5', resources: [], horizon: 800, dataDate: 0,
    activities: rows.map(([id, dur, preds, x]) => ({ id, name: 'Act ' + id, dur, preds: P(preds), req: {}, cal: 'wd5', ...(x || {}) })), ...extra };
}

if (sec('F05 integrity guards', 'guards')) {
  const loop = mk([['A', 0, ''], ['B', 3, 'A,D'], ['C', 2, 'B'], ['D', 2, 'C'], ['E', 0, 'D']]);
  const g = runGuards(loop);
  ok(g.blocked && g.blocked.reason === 'circular logic', 'loop blocks scoring');
  ok(g.loops.length === 1 && g.loops[0].join() === 'B,C,D', 'loop named B → C → D');
  ok(findLoops(mk([['A', 1, 'A']])).length === 1, 'self-link is a loop');
  ok(g.blocked.text === 'Circular logic B → C → D → B', 'blocked names the loop', g.blocked.text);
  const { facts: packFacts } = await import('../src/analysis/reports/pack.ts');
  const lf = packFacts(E, loop, '2026-01-05');
  ok(!lf.ok && lf.blocked && /Circular logic B → C → D → B/.test(lf.error), 'report export refuses a looped network', lf.error);
  const appSrc = appSource();
  ok(/const blocked = loopBlock\(this\.project\)/.test(appSrc) && /Health checks blocked: \$\{blocked\.text\}/.test(appSrc), 'health chat command and button stop on a loop');
  const red = mk([['A', 0, ''], ['B', 2, 'A'], ['C', 2, 'B'], ['D', 2, 'C,A'], ['E', 0, 'D']]);
  const r = runGuards(red).redundant;
  ok(r.length === 1 && r[0].from === 'A' && r[0].to === 'D' && r[0].via.join() === 'B,C', 'redundant A→D via B → C');
  ok(!runGuards(red).blocked, 'no loop → scoring allowed');
  const { logicIntegrityMd } = await import('../src/analysis/quality/integrity.ts');
  const lmd = logicIntegrityMd(runGuards(red));
  ok(lmd.startsWith('## Logic integrity') && lmd.includes('- Redundant links: 1') && lmd.includes('  - A→D via B → C') && lmd.includes('- Loops: 0'), 'Logic integrity section lists each guard and its findings');
  ok(logicIntegrityMd(runGuards(loop)).includes('**Not scored: Circular logic B → C → D → B.**'), 'Logic integrity section names a blocking loop');
  const { facts: pf, dcmaMd: pmd, stamp: pst } = await import('../src/analysis/reports/pack.ts');
  ok(pmd(red, pf(E, red, '2026-01-05'), pst({ rev: 'R1', name: 'x', dataDate: '—' }, null)).includes('## Logic integrity'), 'DCMA Markdown report carries the Logic integrity section');
  ok(dcmaMarkdown({ name: 'P' }, { rows: [], counts: {} }, undefined, lmd).includes('## Logic integrity'), 'Issue report carries the Logic integrity section');
  const prog = mk([['A', 0, '', { status: 'Complete', actStart: 0, actFinish: 0 }], ['B', 5, 'A', { status: 'Complete', actStart: 0, actFinish: 8 }],
    ['C', 4, 'B', { status: 'Complete', actStart: 3, actFinish: 7 }], ['D', 4, 'C', { status: 'Active', actStart: 9 }], ['E', 3, 'D', { status: 'Active', actStart: 10 }], ['F', 0, 'E']], { dataDate: 12 });
  const gp = runGuards(prog);
  ok(gp.reverse.length === 1 && gp.reverse[0].note === 'B AF after C AS · FS', 'reverse logic: C started before B finished');
  ok(gp.oos.map(o => o.from + '>' + o.to).join() === 'B>C,D>E', 'out of sequence: C started before B finished, and E began before D done');
  const dd = (d, rows) => findOutOfSequence(mk(rows, { dataDate: d }));
  const late = [['A', 4, '', { status: 'Active', actStart: 0 }], ['B', 3, 'A', { status: 'Active', actStart: 10 }], ['C', 3, 'A:SS', { status: 'Active', actStart: 2 }], ['D', 2, 'B', { status: 'NotStart' }]];
  ok(dd(12, late).map(o => o.to + o.type).join() === 'BFS' && dd(8, late).length === 0, 'out of sequence against the data date: a start after the data date is not progress yet');
  const fin = [['A', 4, '', { status: 'Complete', actStart: 0, actFinish: 11 }], ['B', 3, 'A', { status: 'Active', actStart: 9 }]];
  ok(dd(10, fin).length === 1 && dd(12, fin).length === 1, 'a start before the predecessor finish stays out of sequence after that predecessor has finished');
  const rows9 = [['P', 5, '', { status: 'Complete', actStart: 0, actFinish: 10 }]];
  for (let i = 1; i <= 9; i++) rows9.push(['S' + i, 2, 'P', { status: 'Active', actStart: 4 }]);
  const nine = mk(rows9, { dataDate: 20 });
  const viewN = outOfSequence(nine).length;
  const healthN = evaluate(libraryByCode.get('PR4'), scheduleOf(nine, solveCPM(nine))).num;
  ok(viewN === 9 && healthN === 9, 'Health counts the same 9 early links the Out-of-sequence view lists (view ' + viewN + ', health ' + healthN + ')');
  ok(dd(5, [['A', 4, ''], ['B', 3, 'A:SS', { status: 'Active', actStart: 1 }]])[0].note === 'B began before A started', 'SS successor started before its predecessor started');
  ok(dd(12, [['A', 4, '', { status: 'Active', actStart: 0 }], ['B', 3, 'A:FF', { status: 'Complete', actFinish: 2 }]])[0].note === 'B finished before A done', 'FF successor finished before its predecessor finished');
  ok(dd(12, [['A', 4, ''], ['B', 3, 'A:SF', { status: 'Complete', actFinish: 2 }]])[0].note === 'B finished before A started', 'SF successor finished before its predecessor started');
  ok(gp.openEnds.start === 'A' && gp.openEnds.finish === 'F' && gp.openEnds.n === 0, 'open ends: project start and finish are exempt');
  const oe = runGuards(mk([['S', 0, ''], ['X', 3, ''], ['B', 2, 'S'], ['Y', 2, 'B'], ['C', 2, 'B,X'], ['F', 0, 'C']])).openEnds;
  ok(oe.start === 'S' && oe.finish === 'F' && oe.noPred.join() === 'X' && oe.noSucc.join() === 'Y' && oe.n === 2, 'open ends: dangling X (no predecessor) and Y (no successor) listed, start/finish milestones exempt');
  const oe2 = runGuards(mk([['A', 2, ''], ['B', 2, 'A'], ['C', 2, 'A']])).openEnds;
  ok(oe2.start === 'A' && oe2.finish === 'C' && oe2.noSucc.join() === 'B', 'open ends without milestones: first and last in file order exempt');
}

if (sec('F06 DCMA 14-point', 'dcma')) {
  // 10 activities, one Start-On-or-After (soft) and one Start On (hard); a lag, an SS link, a long task.
  const p = mk([
    ['S', 0, ''], ['A', 5, 'S', { cstr: { type: 'SNET', day: 3 } }], ['B', 5, 'A', { cstr: { type: 'SO', day: 14 } }], ['C', 60, 'A'],
    ['D', 4, 'B:SS+2'], ['E', 3, 'D+3'], ['F', 2, 'E'], ['G', 2, 'F'], ['H', 2, 'S'], ['Z', 0, 'C,G,H'],
  ], { deadlineWd: 80 });
  const cpm = solveCPM(p);
  const s = scheduleOf(p, cpm);
  const res = runDcma14(s);
  const R = k => res.rows.find(r => r.key === k);
  ok(res.rows.length === 14 && res.rows.map(r => r.no).join() === '1,2,3,4,5,6,7,8,9,10,11,12,13,14', 'lists 14 checks in order');
  ok(res.rows.every(r => 'num' in r && 'den' in r && 'thr' in r && ['pass', 'warn', 'fail', 'n/c', 'info'].includes(r.result) && (r.result !== 'info' || r.key === 'res')), 'each row has num, denom, threshold, result; only #10 Resources is informational');
  ok(R('hard').num === 1 && R('hard').ids.join() === 'B', 'Start On counted hard; Start On or After not');
  ok(R('leads').den === 11 && R('lags').num === 2, 'links denominator 11, 2 lags');
  ok(R('fs').num === 10 && R('fs').links.length === 1, 'FS share 10/11; the SS link drills down');
  ok(R('dur').ids.join() === 'C', 'C (60 wd) > 44 wd high duration');
  ok(R('float').ids.includes('H') && !R('float').ids.includes('C'), 'H high float, C on the long path is not');
  ok(R('missed').result === 'n/c' && R('bei').result === 'n/c' && /baseline/.test(R('bei').over), 'no baseline → #11/#14 not computable, named');
  ok(R('cpt').result === 'pass' && R('cpt').cpt.finishShift === 10, 'critical path test moves the finish by the inserted delay');
  {
    const { minuteCriticalPathTest } = await import('../src/analysis/quality/schedule.ts');
    const { analysisDates } = await import('../src/analysis/parity/api.ts');
    const ad = analysisDates({ project: p, startDate: '2026-01-05' });
    const mc = minuteCriticalPathTest(ad);
    ok(mc && mc.minute && mc.id === R('cpt').cpt.id && mc.pass && mc.finishShift === 10 && mc.actShift === 10, 'minute CPM critical path test: same activity, finish +10 wd', JSON.stringify(mc));
    const gated = minuteCriticalPathTest({ ...ad, parity: { state: 'failed', mismatches: 3 } });
    const gr = runDcma14(s, undefined, { cpt: gated }).rows.find(r => r.key === 'cpt');
    ok(gated.gated && gr.result === 'n/c' && gr.over === 'not run · P6 parity failed' && !gr.ids.length, 'parity failed: critical path test not run, reason named');
    ok(runDcma14(s, undefined, { cpt: mc }).rows.find(r => r.key === 'cpt').result === 'pass', 'row 12 passes on the minute CPM result');
  }
  {
    const { createStore } = await import('../src/projects/store.ts');
    const { loadAssurance, saveAssurance, DCMA_SCHEME } = await import('../src/analysis/quality/dcma14.ts');
    const m = new Map(), mem = { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
    const api = createStore({ E, storage: mem, fetchText: async n => readFileSync('public/uploads/' + n, 'utf8') });
    const pa = await api.createProject({ from_template: 'demo-j30' }), pb = await api.createProject({ from_template: 'demo-j30' });
    const c1 = pa.cutoffs[0].id;
    ok(loadAssurance(api, c1) === null, 'version with no saved thresholds reads null (defaults apply)');
    saveAssurance(api, c1, { floatPct: 8 });
    const v2 = await api.saveVersion(c1, { cutoff_date: '2031-01-01' });
    saveAssurance(api, v2.id, { floatPct: 9 });
    ok(loadAssurance(api, c1).thresholds.floatPct === 8 && loadAssurance(api, c1).scheme === DCMA_SCHEME, 'thresholds and scheme stored on the version');
    ok(loadAssurance(api, v2.id).thresholds.floatPct === 9, 'a new version carries them and edits its own copy; the older one keeps 8');
    ok(loadAssurance(api, pb.cutoffs[0].id) === null, 'another project keeps the default');
  }
  ok(R('cpli').result === 'n/c' && /no baseline finish/.test(R('cpli').over), 'strict CPLI (AUD2-C2): a deadline alone does not score #13, it is against the baseline');
  const T2 = runDcma14(s, { hardPct: 50 });
  ok(R('hard').result === 'fail' && T2.rows.find(r => r.key === 'hard').result === 'pass', 'per-project threshold changes the result');
  ok(runDcma14(s).rows.find(r => r.key === 'hard').result === 'fail', 'defaults untouched for other projects');
  const cm = constraintMap(s);
  ok(cm.find(c => c.type === 'SO').cls === 'hard' && cm.find(c => c.type === 'SNET').cls === 'soft' && cm.find(c => c.type === 'SNET').n === 1, 'constraint map: SO hard, SNET soft');
  // baseline → #11 and #14
  const pb = mk([['S', 0, '', { status: 'Complete', actStart: 0, actFinish: 0, blFinish: 0 }], ['A', 3, 'S', { status: 'Complete', actStart: 0, actFinish: 5, blFinish: 3 }],
    ['B', 3, 'A', { blFinish: 6 }], ['C', 3, 'B', { blFinish: 20 }], ['Z', 0, 'C']], { dataDate: 7 });
  const rb = runDcma14(scheduleOf(pb, solveCPM(pb)));
  const m = rb.rows.find(r => r.key === 'missed'), b = rb.rows.find(r => r.key === 'bei');
  ok(m.den === 3 && m.num === 1 && m.ids.join() === 'B', 'missed tasks (#11): only B (due, not finished) counts; A finished late does not; over 3 due');
  ok(b.num === 2 && b.den === 3 && b.fmt === '0.67', 'BEI 2/3');
}

if (sec('F07 drill-down and report', 'dcma')) {
  const p = buildConstruction();
  const s = scheduleOf(p, solveCPM(p));
  const res = runDcma14(s);
  for (const r of res.rows.filter(r => r.result === 'fail' || r.result === 'warn')) {
    const n = typeof r.num === 'number' ? r.num : r.ids.length;
    if (r.key === 'fs') ok(drillRows(s, r).length === r.den - r.num, `#${r.no} drill-down lists the ${r.den - r.num} non-FS links`);
    else if (r.key !== 'cpt' && r.key !== 'cpli' && r.key !== 'bei') ok(drillRows(s, r).length === n, `#${r.no} drill-down rows = numerator (${n})`);
  }
  const sheets = res.rows.map(r => ({ name: String(r.no).padStart(2, '0') + ' ' + r.key, rows: [['ID', 'Name', 'Value'], ...drillRows(s, r).map(d => [d.id, d.name, d.value])] }));
  const z = unzipSync(writeXlsx(sheets));
  const wb = strFromU8(z['xl/workbook.xml']);
  ok((wb.match(/<sheet /g) || []).length === 14, 'Excel: one sheet per check');
  const s3 = strFromU8(z['xl/worksheets/sheet3.xml']);
  ok((s3.match(/<row /g) || []).length === 1 + drillRows(s, res.rows[2]).length, 'Excel row count matches the panel');
  ok(/<table>/.test(dcmaReportHtml({ name: 'x', rev: 'r', dataDate: 'd' }, res)), 'printable HTML report');
  const md = dcmaMarkdown({ name: 'P-01', rev: 'R3', dataDate: '2026-09-01' }, res);
  const tRows = md.split('\n').filter(l => /^\| \d+ \|/.test(l));
  ok(md.includes('Project: P-01') && md.includes('Version: R3') && md.includes('Data date: 2026-09-01') && md.includes('Scheme: DCMA 14-point') && md.includes('## Thresholds used'), 'T-24-11: issue report header holds project, version, data date, scheme, thresholds');
  ok(tRows.length === 14 && res.rows.every((r, i) => tRows[i].includes('| ' + r.fmt + ' |') && tRows[i].endsWith('| ' + r.result + ' |')), 'T-24-11: issue report table has 14 rows matching the ribbon');
  const full = { ...res, rows: res.rows.map(r => ({ ...r, drill: drillRows(s, r) })) };
  const meta = { name: 'P-01', rev: 'R3', dataDate: '2026-09-01', score: 78.04 };
  const bad = full.rows.filter(r => (r.result === 'fail' || r.result === 'warn') && r.drill.length);
  const md2 = dcmaMarkdown(meta, full);
  ok(md2.includes('Health score: 78.0 / 100') && bad.length > 0 && bad.every(r => md2.includes('threshold ' + r.thr) && r.drill.every(x => md2.includes('| ' + x.id + ' |'))), 'T-25-07: Markdown report adds the health score and every failing activity under its check and threshold');
  const rc = dcmaReportCsv(meta, full).split(String.fromCharCode(13, 10)).filter(Boolean);
  const itemN = bad.reduce((a, r) => a + r.drill.length, 0), emptyN = full.rows.length - bad.length;
  ok(rc[0].startsWith('Project,Version,Data date,Health score,Check') && rc.length - 1 === itemN + emptyN && rc[1].startsWith('P-01,R3,2026-09-01,78.0,'), 'T-25-07: report CSV has one line per failing item plus one per clean check (' + itemN + ' + ' + emptyN + ')');
  {
    const pam = { logicPct: 5, lagsPct: 5, fsPct: 90, hardPct: 5, floatWd: 44, floatPct: 5, durWd: 44, durPct: 5, missedPct: 5, cpli: 0.95, bei: 0.95 };
    ok(THRESHOLD_SET === 'DCMA-EA PAM 200.1' && Object.entries(pam).every(([k, v]) => DEFAULT_THRESHOLDS[k] === v) && res.set.text === 'DCMA-EA PAM 200.1 defaults' && res.thresholds.leads === undefined, 'default thresholds are the DCMA-EA PAM 200.1 limits');
    ok(res.rows.every(r => /^BP(10|[1-9])(, BP(10|[1-9]))*$/.test(gaoRef(r.no))) && gaoRef(6) === 'BP7' && gaoRef(14) === 'BP9, BP10' && gaoTip(12).includes('Confirming that the critical path is valid'), 'every DCMA check cross-references GAO-16-89G best practices');
    const ov = runDcma14(s, { lagsPct: 10, hardPct: 5 });
    ok(ov.set.overrides.join() === 'lagsPct' && ov.set.text.includes('with 1 project override: #3 Lags ≤ 10%') && thresholdSetText({ lagsPct: 5 }) === 'DCMA-EA PAM 200.1 defaults', 'the set text names the overrides and ignores values equal to the default');
    const mdo = dcmaMarkdown({ name: 'P' }, ov), mdd = dcmaMarkdown({ name: 'P' }, res);
    ok(mdd.includes('- Threshold set: DCMA-EA PAM 200.1 defaults') && mdo.includes('- Threshold set: DCMA-EA PAM 200.1 defaults with 1 project override') && mdd.includes('| # | Check | BP |') && mdd.includes('GAO-16-89G'), 'issue report states the threshold set and the GAO cross-reference');
    const cv = dcmaReportCsv({ name: 'P' }, ov), CRLF = String.fromCharCode(13, 10);
    ok(dcmaReportHtml({ name: 'x', rev: 'r', dataDate: 'd' }, ov).includes('Threshold set: DCMA-EA PAM 200.1 defaults with 1 project override') && cv.split(CRLF)[1].includes('DCMA-EA PAM 200.1 defaults with 1 project override') && cv.startsWith('Project,Version,Data date,Health score,Check,Check name,Result,Value,Threshold,GAO-16-89G,Threshold set,'), 'HTML and CSV reports state the threshold set');
    ok(THRESHOLD_ROWS.every(t => t.key in DEFAULT_THRESHOLDS) && ['logicPct', 'fsPct', 'floatPct', 'durPct', 'missedPct'].every(k => THRESHOLD_ROWS.some(t => t.key === k)) && ov.thresholds.lagsPct === 10, 'every stored threshold is editable in the Thresholds panel');
  }

  const r3 = res.rows[2];
  const dc = drillCsv(drillRows(s, r3));
  ok(dc.split('\r\n')[0] === 'ID,Name,WBS,Calendar,EF,LF,Value' && dc.split('\r\n').length - 2 === drillRows(s, r3).length, 'T-24-11: drill-down CSV has one line per panel row');
}

if (sec('F08/F09 metric library and schemes', 'metrics')) {
  ok(LIBRARY.length === 44 && CATEGORIES.every(c => LIBRARY.some(m => m.cat === c)), '44 metrics in 9 categories');
  ok(LIBRARY.every(m => validateDef(m) === null), 'every library definition validates');
  // A project with baseline, progress, resources and a deadline so all 14 checks compute.
  const p = buildConstruction();
  const cpm0 = solveCPM(p);
  p.dataDate = Math.round(cpm0.makespan / 3);
  p.activities.forEach((a, i) => { a.blStart = cpm0.ES[a.id]; a.blFinish = cpm0.EF[a.id] - (i % 4 === 0 ? 3 : 0); if (cpm0.EF[a.id] <= p.dataDate && i % 5) { a.status = 'Complete'; a.actStart = cpm0.ES[a.id]; a.actFinish = cpm0.EF[a.id]; } });
  p.deadlineWd = 400;
  const s = scheduleOf(p, solveCPM(p));
  const d = runDcma14(s);
  for (const r of d.rows) {
    const e = evaluate(dcmaDef(r.no), s);
    const same = r.result === 'n/c' ? e.result === 'n/c' : r.key === 'cpt' ? e.value === r.value : r.key === 'cpli' ? Math.abs(e.value - r.value) < 1e-9 : e.num === r.num && (e.den == null || e.den === r.den);
    ok(same, `DCMA #${r.no} = ${DCMA_MAP[r.no]} (${r.num}/${r.den} vs ${e.num}/${e.den})`);
  }
  ok(d.rows.filter(r => r.result === 'n/c').length === 0, 'fixture computes all 14');
  // T-26-07 / T-24-09: the 'Validation tab' preset reproduces the removed 13-check suite. Its results, frozen here from
  // agent/dcma.js runDcma before removal (commit 46dc401), are status letters and counts per check VT1-VT13.
  {
    const { runHealth, dcmaHealthScore } = await import('../src/agent/dcma.js');
    // Frozen from the removed suite, then re-based once for float in working days (2 Oct 2026, test-cpm-float-calendars.mjs):
    // the Mon-Fri weekends that used to count as float are gone, so the critical share (VT10) rises (Riverside 12 -> 15 of 30
    // = 0.4 -> 0.5; edited copy 10 -> 13 = 0.3333 -> 0.4333; with progress 10 -> 11 = 0.3333 -> 0.3667) and one activity of the
    // edited copy drops under the 40 d high-float line (VT6 count 1 -> 0, status warn -> pass, health 62 -> 65). Everything else
    // is the removed suite's figure. AUD2-C5 (18 Oct 2026): the critical path test (VT12) reads working days of the delayed
    // activity's calendar, so its shift is 10 wd instead of 14 calendar days; statuses and health unchanged.
    const OLD = { 'Riverside Depot': ['pppwwppppwppp', 88, '1,1,0,3,2,0,0,0,0,0.5,0,10,3'], 'edited copy': ['fpfwwppwpwwpp', 65, '2,1,1,3,3,0,0,1,0,0.4333,1,10,3'], 'with progress': ['pppwwwpppwppp', 85, '1,1,0,3,2,1,0,0,0,0.3667,0,10,3'] };
    const riv = buildConstruction(), bent = buildConstruction();
    bent.activities[4].preds = [...(bent.activities[4].preds || []), { id: bent.activities[1].id, type: 'SS', lag: -2 }];
    bent.activities[7].dur = 30; bent.activities[9].req = {}; bent.activities[2].preds = [];
    for (const [label, q] of [['Riverside Depot', riv], ['edited copy', bent], ['with progress', p]]) {
      const c = solveCPM(q), F = runHealth(q, c, presetScheme('VALIDATION')), R = runScheme(presetScheme('VALIDATION'), scheduleOf(q, c)), [st, sc, mx] = OLD[label];
      const got = [F.map(f => f.status[0]).join(''), dcmaHealthScore(F), F.map(f => +(+f.metric).toFixed(4)).join()];
      ok(got[0] === st && got[1] === sc && got[2] === mx && Math.round(R.composite) === sc, `Validation tab preset on ${label}: same results, counts and health as the removed suite (${got.join(' · ')})`);
    }
    const rt = importScheme(exportScheme(presetScheme('VALIDATION')));
    ok(rt.custom.length === 13 && Math.round(runScheme(rt, scheduleOf(riv, solveCPM(riv))).composite) === 88, 'Validation tab preset survives JSON export and import');
  }
  // A new metric added as data shows up in the scheme run with no code change.
  const custom = { code: 'ZZ1', name: 'Milestones with hard constraints', cat: 'Constraints', scope: 'acts', filter: 'incomplete AND ms AND hard', denominator: null, bands: { pass: 0, warn: 0 }, direction: 'lower' };
  ok(validateDef(custom) === null && validateDef({ ...custom, filter: 'incomplete AND bogus' }) === 'unknown field "bogus"', 'custom definition validates; unknown field named');
  const sc = presetScheme('DCMA');
  const json = exportScheme({ ...sc, metrics: [...sc.metrics, { code: 'ZZ1', weight: 5 }], custom: [custom] });
  const back = importScheme(json);
  const run = runScheme(back, s);
  ok(back.metrics.length === sc.metrics.length + 1 && run.rows.some(r => r.def.code === 'ZZ1'), 'JSON export → import round trip keeps the custom metric');
  const fe = validateFields({ ...custom, code: 'bad', filter: 'incomplete AND bogus', bands: { pass: 'x' }, direction: 'up', weight: -1 });
  ok(fe.map(e => e.field).join() === 'code,filter,bands.pass,direction,weight' && fe.find(e => e.field === 'filter').message === 'unknown field "bogus"' && validateFields(custom).length === 0, 'validator returns every field-level error, [] when valid');
  ok(JSON.parse(json).format === SCHEME_FORMAT && SCHEME_FORMAT === 'schedmate.scheme.v1', 'export carries the format version');
  let fv = ''; try { importScheme(JSON.stringify({ format: 'schedmate.scheme.v9', metrics: [] })); } catch (e) { fv = e.message; }
  ok(/unsupported format "schedmate.scheme.v9"/.test(fv), 'import refuses an unknown format version');
  let cf = ''; try { importScheme(JSON.stringify({ format: SCHEME_FORMAT, metrics: [], custom: [{ ...custom, direction: 'up', bands: { pass: 'x' } }] })); } catch (e) { cf = e.message; }
  ok(cf === 'ZZ1: bands.pass: bands.pass must be a number; direction: direction must be lower or higher', 'import names every bad field of a custom definition');
  let threw = ''; try { importScheme('{"metrics":[{"code":"QQ9"}]}'); } catch (e) { threw = e.message; }
  ok(/QQ9/.test(threw), 'import names the unknown metric');
  // Composite: n/c excluded from weights, warn counts half.
  const c = composite([{ def: {}, weight: 10, result: 'pass' }, { def: {}, weight: 10, result: 'warn' }, { def: {}, weight: 20, result: 'fail' }, { def: { code: 'X' }, weight: 50, result: 'n/c' }]);
  ok(c.composite === 37.5 && c.weights === 40 && c.excluded.join() === 'X', 'composite 37.5 over 40 weight, n/c excluded');
  const md = schemeMarkdown({ rows: [{ def: { code: 'A1', name: 'Good' }, weight: 10, result: 'pass', text: '0' }, { def: { code: 'B1', name: 'Bad|pipe' }, weight: 20, result: 'fail', text: '12%' }, { def: { code: 'X', name: 'Baseline' }, weight: 50, result: 'n/c', why: 'no baseline' }], composite: 100 / 3, weights: 30, excluded: ['X'] }, { name: 'Depot', rev: 'r3', dataDate: '2026-09-01', scheme: 'DCMA' });
  const mdRows = md.split('\n').filter(l => /^\| [A-Z]/.test(l) && !l.startsWith('| Code'));
  ok(md.startsWith('# Scorecard · Depot r3') && md.includes('**Score: 33.3 / 100**') && mdRows[0].startsWith('| B1 | Bad\\|pipe | 20 | Fail') && mdRows[2] === '| X | Baseline | 50 | Not applicable | no baseline |' && md.includes('Their weight is shared out across the 2 scored metrics'), 'Markdown scorecard: score, failing first, not applicable with weight shared out');
  const noBl = scheduleOf(buildConstruction(), solveCPM(buildConstruction()));
  const pr1 = evaluate(libraryByCode.get('PR1'), noBl);
  ok(pr1.result === 'n/c' && pr1.why === 'no baseline dates', 'missing data is named, never a pass');
  ok(compile('NOT (a > 2 OR b = 1) AND c', { a: 1, b: 1, c: 1 })({ a: 1, b: 0, c: true }) === true, 'filter language: NOT, OR, AND, parentheses');
}

// Screens: bundle the quality registry (react external) and render demo + real contexts.
const here = dirname(fileURLToPath(import.meta.url));
const tmp = mkdtempSync(join(here, '../node_modules/.an-quality-'));
const entry = join(tmp, 'entry.jsx');
const fwd = f => JSON.stringify(join(here, f).split(String.fromCharCode(92)).join('/'));
writeFileSync(entry, `export { default as Q } from ${fwd('../src/views/analysis/quality/index.ts')};
export { WriteConfirm } from ${fwd('../src/views/analysis/quality/Cleanse.tsx')};
export { exportState } from ${fwd('../src/views/analysis/quality/Quality.tsx')};
export { default as DcmaDrill, itemValue } from ${fwd('../src/views/DcmaDrill.tsx')};
export { default as ImportPanel } from ${fwd('../src/views/ImportPanel.tsx')};
export { primeRevisions } from ${fwd('../src/views/analysis/forensics/useRevisions.ts')};
export { renderToString } from 'react-dom/server';
export { createElement } from 'react';`);
const out = join(tmp, 'bundle.mjs');
await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', loader: { '.js': 'jsx' }, external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'error' });
const M = await import(pathToFileURL(out).href);
rmSync(tmp, { recursive: true, force: true });
export const render = (key, ctx) => { try { return M.renderToString(M.createElement(M.Q[key], { ctx })).replace(/<!-- -->/g, ''); } catch (e) { return 'THROW ' + e.stack; } };
// the Ribbon remembers its layout (side = Simple, below = Detail) in localStorage; the checks that read the score row and the reading guide are about Detail
export const renderLayout = (layout, key, ctx) => {
  const had = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => ({ getItem: (k) => (k === 'airl.ribbon.layout.v1' ? layout : null), setItem() {}, removeItem() {} }) });
  try { return render(key, ctx); } finally { if (had) Object.defineProperty(globalThis, 'localStorage', had); else delete globalThis.localStorage; }
};
export const ctxOf = (sub, project, extra) => makeAnalysisContext({ tab: 'assurance', subState: { assurance: sub }, go: () => {}, v: {}, E, project, cpm: project ? solveCPM(project) : null,
  startDate: '2024-06-03', datasetKey: project ? 'custom' : 'construction', realMeta: { name: 'Test', rev: 'Update 1' }, an: {}, setAn: () => {}, toast: () => {}, ...extra });

if (sec('F05 guard finding format and fixture networks', 'guards')) {
  const { guardFindings, guardRows, GUARDS } = await import('../src/analysis/quality/integrity.ts');
  // One fixture network per issue type; each must raise its own guard and no other.
  const FIX = {
    clean: mk([['A', 0, ''], ['B', 3, 'A'], ['C', 2, 'B'], ['D', 0, 'C']]),
    loops: mk([['A', 0, ''], ['B', 3, 'A,D'], ['C', 2, 'B'], ['D', 2, 'C'], ['E', 0, 'D']]),
    reverse: mk([['A', 0, '', { status: 'Complete', actStart: 0, actFinish: 0 }], ['B', 5, 'A', { status: 'Complete', actStart: 0, actFinish: 8 }],
      ['C', 4, 'B', { status: 'Complete', actStart: 3, actFinish: 7 }], ['D', 0, 'C']], { dataDate: 12 }),
    redundant: mk([['A', 0, ''], ['B', 2, 'A'], ['C', 2, 'B'], ['D', 2, 'C,A'], ['E', 0, 'D']]),
    oos: mk([['A', 0, '', { status: 'Complete', actStart: 0, actFinish: 0 }], ['B', 4, 'A', { status: 'Active', actStart: 0 }],
      ['C', 3, 'B', { status: 'Active', actStart: 2 }], ['D', 0, 'C']], { dataDate: 5 }),
    openEnds: mk([['A', 0, ''], ['B', 2, 'A'], ['C', 2, ''], ['D', 0, 'B']]),
  };
  const shape = f => GUARDS.includes(f.guard) && (f.status === 'Blocked' || f.status === 'Warning') && Array.isArray(f.ids) && f.ids.length > 0 && typeof f.text === 'string' && f.text.length > 0;
  for (const [k, p] of Object.entries(FIX)) {
    const f = guardFindings(runGuards(p));
    const kinds = [...new Set(f.map(x => x.guard))].join();
    const want = k === 'clean' ? '' : k === 'reverse' ? 'reverse,oos' : k;
    ok(f.every(shape) && kinds === want, `fixture ${k}: findings use one format and name ${want || 'nothing'}`, kinds);
  }
  const fl = guardFindings(runGuards(FIX.loops));
  ok(fl.length === 1 && fl[0].status === 'Blocked' && fl[0].ids.join() === 'B,C,D' && fl[0].text === 'B → C → D → B', 'loop finding is Blocked and closes on its first activity');
  ok(guardFindings(runGuards(FIX.redundant))[0].ids.join() === 'A,B,C,D', 'redundant finding lists the link ends and the path between');
  ok(guardFindings(runGuards(FIX.openEnds)).map(x => x.text).join('|') === 'C has no predecessor|C has no successor', 'open-end findings name each dangling side');
  const rows = guardRows(fl);
  ok(rows.length === 5 && rows[0].status === 'Blocked' && rows[0].n === 1 && rows.slice(1).every(r => r.status === 'Pass' && r.n === 0), 'panel rows: one per guard, Pass / Warning / Blocked');
  ok(guardRows(guardFindings(runGuards(FIX.oos))).find(r => r.guard === 'oos').status === 'Warning', 'out-of-sequence row is a Warning');
}

if (sec("F05–F07 Quality screen", 'dcma', 'guards')) {
  const many = mk(Array.from({ length: 30 }, (_, i) => ['M' + String(i).padStart(2, '0'), 2, '']));
  const hp = render('quality', ctxOf('quality', many, { an: { quality: { openRow: 1 } } }));
  const shown = (hp.match(/data-testid="dcma-drill"[\s\S]*/)[0].match(/>M\d\d</g) || []).length;
  ok(hp.includes('data-testid="dcma-drill-all"') && hp.includes('Show all 30') && shown === 25, 'drill-down pages at 25 rows with "Show all 30" (' + shown + ' shown)');
  const few = render('quality', ctxOf('quality', mk([['A', 2, ''], ['B', 2, '']]), { an: { quality: { openRow: 1 } } }));
  ok(few.includes('data-testid="dcma-drill"') && !few.includes('dcma-drill-all'), 'a short drill-down has no paging');
  // T-24-01: scheme selector with Run, and a 14-chip results ribbon that carries the same numbers as the table and the issue report
  const rp = buildConstruction(), rq = render('quality', ctxOf('quality', rp));
  const chips = [...rq.matchAll(/data-testid="dcma-chip-(\d+)"/g)].map(m => +m[1]);
  const names = ['Logic', 'Leads', 'Lags', 'Relationship types', 'Hard constraints', 'High float', 'Negative float', 'High duration', 'Invalid dates', 'Resources', 'Missed tasks', 'Critical path test', 'CPLI', 'BEI'];
  const rib = rq.slice(rq.indexOf('data-testid="dcma-ribbon"'), rq.indexOf('data-testid="dcma-1"'));
  ok(chips.join() === '1,2,3,4,5,6,7,8,9,10,11,12,13,14' && names.every(n => rib.includes('title="' + n)), 'ribbon: 14 checks in DCMA order, named Logic … BEI');
  ok(rq.includes('data-testid="dcma-gao-1"') && rq.includes('data-testid="dcma-thr-set"') && rq.includes('DCMA-EA PAM 200.1 defaults') && rq.includes('>BP2<'), 'Quality shows the GAO column and the threshold set');
  const rr = runDcma14(scheduleOf(rp, solveCPM(rp)), {});
  ok(rr.rows.every(r => rib.includes((r.num ?? '—') + ' / ' + (r.den ?? '—') + ' = ' + r.fmt)), 'every chip shows numerator / denominator = value from the same run as the table');
  ok(rq.includes('data-testid="quality-scheme"') && rq.includes('DCMA 14-point · this table') && rq.includes('GAO') && rq.includes('data-testid="quality-run"'), 'scheme selector lists DCMA 14-point and the other presets, with a Run button');
  {
    // T-25-03 / T-25-10: Export report menu with ready, disabled and out-of-date states.
    const hr = render('quality', ctxOf('quality', buildConstruction()));
    ok(hr.includes('data-testid="dcma-export-menu" data-state="ready"') && !hr.includes('dcma-export-stale') && !hr.includes('dcma-export-disabled') && hr.includes('Export report'), 'T-25-03: a scored project gets an Export report menu, ready');
    const loop = mk([['A', 2, 'B'], ['B', 2, 'A']]);
    const hl = render('quality', ctxOf('quality', loop));
    ok(hl.includes('data-state="disabled"') && hl.includes('data-testid="dcma-export-disabled"') && /data-testid="dcma-report-csv" disabled=""/.test(hl), 'T-25-03: circular logic disables every export item and says why');
    ok(M.exportState({ counts: {}, fp: 'a' }, 'b') === 'stale' && M.exportState({ counts: {}, fp: 'a' }, 'a') === 'ready' && M.exportState({ counts: {}, fp: null }, null) === 'ready' && M.exportState({ counts: null, fp: 'a' }, 'b') === 'disabled', 'T-25-10: a schedule changed since the run reads out of date; the demo never does');
  }
  ok(few.includes('data-testid="dcma-drill-csv"') && few.includes('data-testid="dcma-issue-report"') && few.includes('Issue report'), 'T-24-11: Issue report button and drill-down CSV button render');
  const h = render('quality', ctxOf('quality', null));
  ok(h.includes('data-testid="quality-screen"') && h.includes('A1070 AF after A1080 AS · FS') && h.includes("Screed drying") && /9(<!-- -->)? pass/.test(h) && h.includes('data-testid="assure-demo-band"') && h.includes('The figures below show demo data, not the open schedule'), 'demo renders the artboard values and names them as demo');
  const p = buildConstruction();
  const r = render('quality', ctxOf('quality', p));
  ok(r.includes('DCMA 14-point · Update 1') && !r.includes('Screed drying') && (r.match(/data-testid="dcma-\d+"/g) || []).length === 14, 'real project: 14 computed rows');
  const loop = mk([['A', 0, ''], ['B', 3, 'A,D'], ['C', 2, 'B'], ['D', 2, 'C'], ['E', 0, 'D']]);
  const lh = render('quality', ctxOf('quality', loop));
  ok(lh.includes('data-testid="quality-blocked"') && lh.includes('B → C → D') && !lh.includes('data-testid="dcma-1"'), 'looped network: not scored, loop named');
  const p2 = buildConstruction(); p2.assurance = { thresholds: { hardPct: 99 } };
  const oh = render('quality', ctxOf('quality', p2));
  ok(oh.includes('1 override') && oh.includes('≤ 99%'), 'saved threshold shows as override');
}

if (sec('F08/F09 Metrics screen', 'metrics')) {
  const h = render('metrics', ctxOf('metrics', null));
  ok(h.includes('data-testid="metrics-screen"') && h.includes('10.3% · 3/29') && h.includes('78.0') && h.includes('showing 20 of 44') && h.includes('FL1 · High float') && h.includes('data-testid="assure-demo-band"'), 'demo renders the artboard values');
  // T-26-02: filter builder and a live preview on the Riverside Depot fixture, in the demo too
  const { clauseOf } = await import('../src/analysis/quality/metrics.ts');
  ok(clauseOf('crit', 'is') === 'crit' && clauseOf('ms', 'not') === 'NOT ms' && clauseOf('tf_wd', '>', ' 44 ') === 'tf_wd > 44', 'builder clauses: flag, NOT flag, field op value');
  const fxp = (h.match(/data-testid="metric-fixture-preview"[\s\S]*?Riverside Depot fixture · (\d+) counted/) || [])[1];
  const riv = buildConstruction(), rs = scheduleOf(riv, solveCPM(riv)), fl1 = evaluate(libraryByCode.get('FL1'), rs);
  ok(h.includes('data-testid="metric-filter-builder"') && fxp != null && +fxp === fl1.ids.length, 'demo edit card: filter builder and a fixture preview that counts what the engine counts (' + fxp + ')');
  const bag = { quality: {} };
  const ctx = ctxOf('metrics', buildConstruction(), { an: bag, setAn: (a, p) => { bag[a] = { ...bag[a], ...p }; } });
  const r = render('metrics', ctx);
  const nRows = (r.match(/data-testid="metric-[A-Z]+\d+"/g) || []).length, shown = (r.match(/showing \d+ of \d+/) || [''])[0];
  ok(nRows === 48 && shown === 'showing 48 of 48' && r.includes('data-testid="metric-EX1"') && r.includes('not computable · no baseline dates'), 'real project: 44 library rows + the 4 Solvarium extras of the default strict DCMA 14 set, missing baseline named (' + nRows + ', ' + shown + ')');
  const custom = { code: 'ZZ1', name: 'Milestones with hard constraints', cat: 'Constraints', scope: 'acts', filter: 'incomplete AND ms AND hard', denominator: null, bands: { pass: 0, warn: 0 }, direction: 'lower', formula: 'count(ms AND hard)' };
  bag.quality.scheme = importScheme(JSON.stringify({ ...presetScheme('GAO'), metrics: [...presetScheme('GAO').metrics, { code: 'ZZ1', weight: 4 }], custom: [custom] }));
  const r2 = render('metrics', ctxOf('metrics', buildConstruction(), { an: bag }));
  ok(r2.includes('data-testid="metric-ZZ1"') && r2.includes('14 metrics · JSON') && r2.includes('GAO-style'), 'imported profile: custom metric listed, scheme size follows');
  ok(h.includes('data-testid="metric-drill"') && h.includes('A1280') && h.includes('Screed drying') && h.includes('data-testid="metric-drill-csv"'), 'T-26-03: demo drill-down list panel with CSV button');
  const r0 = render('metrics', ctxOf('metrics', buildConstruction(), { an: { quality: { scheme: presetScheme('VALIDATION') } } })); // strict DCMA 14 opens on the failing lags row
  ok(r0.includes('lists 0 activities') && !r0.includes('data-testid="metric-drill"') && r.includes('data-testid="metric-drill"'), 'T-26-03: no list panel when the metric counted nothing');
  ok(r2.includes('data-testid="weight-total"') && /Weight total<\/span><span class="v"[^>]*>\d+</.test(r2) && r2.includes('information only') && !/must total 100/i.test(r2), 'T-27-02: weight total shown as information, no 100 rule');
  const csv = actsCsv([{ id: 'A1', name: 'Pour, slab "B"', wbs: '1.2', value: 'TF 3 wd', start: 'd1', finish: 'd2', tf: 3 }]);
  ok(csv.split('\r\n')[0] === 'ID,Name,WBS,Value,Start,Finish,TF wd' && csv.includes('"Pour, slab ""B"""') && csv.endsWith('\r\n'), 'T-26-03: drill CSV header and quoting');
}

if (sec('metric sets store (T-27-06, T-27-08, T-26-08)', 'metrics')) {
  const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }; };
  const st = mem();
  let lib = loadSchemes(st);
  ok(lib.sets.length === 0 && lib.version === 1, 'empty storage reads as an empty v1 library');
  const gao = presetScheme('GAO');
  let r = createSet(lib, 'Contract 12', gao, 1); lib = attachSet(r.lib, 'p1', r.id);
  const d = duplicateSet(lib, r.id, 2); lib = d.lib;
  ok(lib.sets.length === 2 && lib.sets[1].name === 'Contract 12 copy' && lib.sets[1].metrics.length === gao.metrics.length && lib.sets[1].metrics !== lib.sets[0].metrics, 'create + duplicate: independent copy');
  ok(createSet(lib, 'Contract 12', gao).lib.sets.at(-1).name === 'Contract 12 (2)', 'duplicate names get a suffix');
  ok(saveSchemes(st, lib) && JSON.parse(st.m.get(SCHEME_STORE)).format === SCHEME_STORE, 'saved under its own key with format + version');
  const back = loadSchemes(st);
  ok(attachedSet(back, 'p1').name === 'Contract 12' && attachedSet(back, 'p2') === null, 'attachment survives a reload, per project');
  const w = { ...gao, metrics: gao.metrics.map((m, i) => (i ? m : { ...m, weight: 37 })) };
  ok(updateSet(back, r.id, w).sets[0].metrics[0].weight === 37, 'update keeps any weight total (no 100 rule)');
  const del = deleteSet(back, r.id);
  ok(del.sets.length === 1 && attachedSet(del, 'p1') === null, 'delete drops the set and its attachments');
  const file = exportSet(back.sets[0]);
  const imp = importSet(del, file, 'x', 3);
  ok(imp.lib.sets.at(-1).name === 'Contract 12 (2)' || imp.lib.sets.at(-1).name === 'Contract 12', 'import round trip keeps the set name');
  ok(JSON.stringify(imp.lib.sets.at(-1).metrics) === JSON.stringify(back.sets[0].metrics), 'import round trip keeps metrics and weights');
  let msg = ''; try { importSet(del, '{"format":"schedmate.scheme.v9","metrics":[]}'); } catch (e) { msg = e.message; }
  ok(/unsupported format/.test(msg) && del.sets.length === 1, 'unknown version refused, library untouched');
  const bad = mem(); bad.setItem(SCHEME_STORE, '{broken'); ok(loadSchemes(bad).sets.length === 0, 'corrupt storage reads as empty');
  ok(saveSchemes({ setItem: () => { throw new Error('quota'); } }, lib) === false, 'blocked storage reports false, no throw');
  const h = render('metrics', ctxOf('metrics', buildConstruction()));
  ok(h.includes('data-testid="metric-set-picker"') && h.includes('Save as set') && h.includes('data-testid="metric-set-delete"'), 'Metrics view shows the metric set picker');
}

if (sec('F10 scorecard', 'scorecard')) {
  ok(Object.values(DEFAULT_WEIGHTS).reduce((a, b) => a + b, 0) === 100 && HEADLINE.length === 12, '12 headline checks, weights sum to 100');
  ok(maturity(39.9).code === 'L1' && maturity(40).code === 'L2' && maturity(65).code === 'L3' && maturity(80).code === 'L4' && maturity(90).code === 'L5', 'maturity cut-offs 40 / 65 / 80 / 90');
  const rows = [{ no: 1, result: 'pass' }, { no: 2, result: 'warn' }, { no: 3, result: 'fail' }, { no: 11, result: 'n/c' }];
  ok(Math.abs(compositeOf(rows, { 1: 10, 2: 10, 3: 20, 11: 60 }) - 37.5) < 1e-9, 'composite: warn half, n/c out of the weights');
  const p = buildConstruction();
  const s = scheduleOf(p, solveCPM(p));
  const sc = buildScorecard(s, { meta: { rev: 'Update 1', dataDate: 'x' }, startDate: '2024-06-03' });
  ok(sc.wbs.reduce((a, w) => a + w.n, 0) === s.acts.length && sc.total.n === s.acts.length, 'WBS L1 rows add up to the activity count');
  ok(sc.floatBins.reduce((a, b) => a + b.n, 0) === sc.incN, 'float bins cover every incomplete activity');
  ok(sc.types.reduce((a, t) => a + t.n, 0) === sc.L && sc.cstr.reduce((a, c) => a + c.n, 0) >= s.acts.length - 0, 'link types add up; constraint rows cover the file');
  ok(sc.narrative.lines.every(l => Array.isArray(l.cites)) && sc.narrative.lines.some(l => l.cites.some(c => c.no === 11 && /n\/c/.test(c.text))), 'reading cites its numbers; missing baseline cited as n/c');
  ok(sc.cards.every(k => /^BP\d/.test(k.gao) && k.gaoTip.length > 0), 'scorecard headline cards carry the GAO-16-89G cross-reference');
  const sc2 = buildScorecard(s, { weights: { 14: 0, 11: 0, 13: 0, 6: 30 } });
  ok(sc2.changed.length === 4 && sc2.weights[6] === 30, 'custom weights recorded against the defaults');
  const h = render('scorecard', ctxOf('scorecard', null));
  ok(h.includes('78.0') && h.includes('L3 · Defined') && h.includes('Screed drying') && h.includes('RVS-30'), 'demo renders the artboard values');
  const r = render('scorecard', ctxOf('scorecard', buildConstruction()));
  ok(r.includes('data-testid="scorecard-reading"') && (r.match(/data-testid="headline-[A-Z]{2}\d"/g) || []).length === 17 && r.includes('data-testid="scorecard-set"') && r.includes('DCMA 14') && !r.includes('RVS-30'), 'real project: headline cards come from the active set (the 13 scored DCMA 14 checks + 4 Solvarium extras of the default set; #10 is a report row), weights editor points to Metrics');
  ok(sc.floatBins.every(b => b.ids.length === b.n) && sc.wbs.every(w => w.ids.length === w.flags) && sc.cards.every(k => k.ids.every(id => sc.acts[id])) && sc.wbs.every(w => w.ids.every(id => sc.acts[id][1] === w.name)), 'T-28-03: every card, WBS row and float bar lists its offending activities by name');
  ok(r.includes('data-testid="scorecard-how-toggle"') && (r.match(/data-testid="wbs-row-/g) || []).length === sc.wbs.length && (r.match(/data-testid="float-bar"/g) || []).length === 7, 'T-28-03: rows and bars clickable, "How is this scored?" toggle shown');
  {
    const src = readFileSync(new URL('../src/views/analysis/quality/Scorecard.tsx', import.meta.url), 'utf8');
    ok(/const toGantt = \(?id(?::\s*string)?\)?(?::\s*void)? => \{ if \(ctx\.showInGantt\) ctx\.showInGantt\(\[id\], id\); \}/.test(src) && /data-testid="offending-act"[^\n]*onClick=\{\(\) => toGantt\(id\)\}/.test(src), 'T-28-10: an activity in a scorecard list opens selected in the Gantt tab (back chip returns to the scorecard)');
  }
}
  {
    // T-25-01: Validation tab drill-down against a fixture of failing items.
    const FIX = { key: 'dcma-high-float', title: 'High total float', message: '2 activities with total float > 40', mark: 'WARN', color: '#C88A2D',
      items: [{ item: 'A100', name: 'Fit-out', wbs: '1.3', value: 62, unit: 'd total float', threshold: 40 }, { item: 'A200', name: 'Landscaping', wbs: '1.6', value: 51, unit: 'd total float', threshold: 40 }] };
    const el = (row, open) => M.renderToString(M.createElement(M.DcmaDrill, { row, open, onToggle: () => {}, onAct: () => {} })).replace(/<!-- -->/g, '');
    const o = el(FIX, true);
    ok((o.match(/data-testid="dcma-drill-row"/g) || []).length === 2 && o.includes('A100') && o.includes('Fit-out') && o.includes('62 d total float, limit 40') && !el(FIX, false).includes('dcma-drill-table'), 'T-25-01: an open failing check lists one row per activity with id, name, WBS and value against its limit; closed shows no table');
    ok(el({ ...FIX, mark: 'PASS', items: [] }, true).includes('No activities fail this check') && el({ ...FIX, mark: 'WARN', message: 'No not-started critical activity to test', items: [] }, true).includes('No not-started critical activity to test'), 'T-25-01: a passing check says none fail; a check that could not run gives its reason');
    const vsrc = readFileSync(new URL('../src/views/ValidationTab.tsx', import.meta.url), 'utf8'), asrc = appSource();
    ok(vsrc.includes('open={v.vDcmaOpen === r.key}') && /onDcmaAct:\s*\(?id(?::\s*\w+)?\)?\s*=>\s*this\.showInGantt\(\[id\], id\)/.test(asrc) && /dcmaOpen: null/.test(asrc), 'T-25-01: rows open the activity in the Gantt; the open check lives in App state so it survives the round trip');
  }
  {
    // T-28-02 fixtures: an unsupported extension, a corrupt (cut-off) file and a file with zero activities.
    const enc = t => new TextEncoder().encode(t);
    const FIX = { 'plan.pdf': precheck(enc('%PDF-1.7 binary'), 'plan.pdf'), 'cut.xml': xmlProblem('<?xml version="1.0"?><APIBusinessObjects><Project>'), 'empty.xer': noActivities({ activities: [] }) };
    ok(Object.values(FIX).every(Boolean), 'T-28-02: each fixture file is refused with a reason');
    for (const [name, why] of Object.entries(FIX)) {
      const msg = name + ': ' + why;
      const hr = render('scorecard', ctxOf('scorecard', null, { v: { importError: msg } }));
      ok(hr.includes('data-testid="scorecard-read-error"') && hr.includes(msg.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')) && hr.includes('Import another file') && !hr.includes('data-testid="composite"'), 'T-28-02: ' + name + ' names the reason, offers Import another file, shows no score');
    }
    const kept = render('scorecard', ctxOf('scorecard', buildConstruction(), { v: { importError: 'bad.xer: nope' } }));
    ok(!kept.includes('scorecard-read-error') && kept.includes('scorecard-screen'), 'T-28-02: a loaded project still scores after a later import fails');
    const z = render('scorecard', ctxOf('scorecard', { ...buildConstruction(), activities: [] }));
    ok(z.includes('data-testid="scorecard-not-rated"') && !z.includes('data-testid="composite"'), 'T-28-02: a project with zero activities is not rated, no partial score');
    const d = render('scorecard', ctxOf('scorecard', null));
    {
      // T-28-09: 'Open health scorecard' on the import confirmation and the Validation tab DCMA card.
      const S = { kind: 'XER', name: 'depot.xer', rows: [], flags: [], warnings: [] };
      const ip = on => M.renderToString(M.createElement(M.ImportPanel, { s: S, onClose: () => {}, onScorecard: on }));
      ok(ip(() => {}).includes('data-testid="import-open-scorecard"') && ip(() => {}).includes('Open health scorecard') && !ip(undefined).includes('import-open-scorecard'), 'T-28-09: the import confirmation offers Open health scorecard');
      const vs = readFileSync(new URL('../src/views/ValidationTab.tsx', import.meta.url), 'utf8'), as = appSource();
      ok(vs.includes('onClick={v.onOpenScorecard} data-testid="validation-open-scorecard"') && /onOpenScorecard:\s*\(\)\s*=>\s*this\.setState\(\(?s(?::\s*\w+)?\)?\s*=>\s*\(\{\s*tab:\s*'assurance',\s*menu:\s*null,\s*importPanel:\s*false,\s*sub:\s*\{\s*\.\.\.s\.sub,\s*assurance:\s*'scorecard'\s*\}\s*\}\)\)/.test(as) && as.includes('onScorecard={v.onOpenScorecard}'), 'T-28-09: both open the Assurance > Scorecard sub-tab and close the import panel');
    }
    ok(d.includes('data-testid="scorecard-empty"') && d.includes('Open Projects') && !render('scorecard', ctxOf('scorecard', buildConstruction())).includes('data-testid="scorecard-empty"'), 'T-28-02: no project open: empty-state strip links to the Projects tab');
  }

if (sec('T-27-03 score panel', 'metrics')) {
  const rows = [['A', 'pass', 5], ['B', 'fail', 2], ['C', 'n/c', 9], ['D', 'warn', 4], ['E', 'fail', 8], ['F', 'fail', 8, false]].map(([code, result, weight, on = true]) => ({ def: { code }, result, weight, on }));
  ok(failingFirst(rows).map(r => r.def.code).join() === 'E,B,D,A,C', 'failing-first: fail, warn, pass, then not scored; heaviest first; metrics outside the scheme left out');
  const vd = versionDelta(78.14, 72.4);
  ok(vd.prev === 72.4 && vd.now === 78.1 && vd.delta === 5.7 && versionDelta(70, null) === null && versionDelta(null, 60) === null, 'version comparison: delta to 0.1, none without an earlier score');
  const h = render('metrics', ctxOf('metrics', null)), rr = render('metrics', ctxOf('metrics', buildConstruction()));
  ok(h.includes('data-testid="score-panel"') && rr.includes('data-testid="score-failing-first"') && rr.includes('data-testid="score-band"') && rr.includes('data-testid="score-version"'), 'score panel renders on the demo and a real project');
}

if (sec('F11 ribbon', 'ribbon')) {
  const p = buildConstruction();
  const s = scheduleOf(p, solveCPM(p));
  const r = buildRibbon(s, presetScheme('DCMA'), { axis: 'wbs', startDate: '2024-06-03', rev: 'Update 1' });
  ok(r.cols.reduce((a, c) => a + c.ids.length, 0) === s.acts.length && r.cols.length === new Set(s.acts.map(a => a.wbs1)).size, 'WBS columns partition the activities');
  const lg3 = r.rows.find(x => x.def.code === 'LG3');
  ok(lg3.cells.reduce((a, c) => a + (c.num || 0), 0) === lg3.total.num && lg3.cells.reduce((a, c) => a + (c.den || 0), 0) === lg3.total.den, 'column cells add up to the Project cell (lags)');
  ok(r.rows.find(x => x.def.code === 'PR1').total.text.startsWith('n/c · no baseline') && r.rows.find(x => x.def.code === 'CP1').cells.every(c => c.result === 'empty'), 'n/c named; project-level metrics show — per column');
  ok(r.scores.every(x => x.score == null || x.score === Math.round(100 * x.pass / x.scored)), 'column score = pass share of scored cells');
  const per = buildRibbon(s, presetScheme('DCMA'), { axis: 'period', startDate: '2024-06-03' });
  ok(per.cols.length >= 2 && per.cols.reduce((a, c) => a + c.ids.length, 0) === s.acts.length && /^[A-Z][a-z]{2} \d{4}$/.test(per.cols[0].lbl), 'period columns are months and cover every activity');
  ok(buildRibbon(s, presetScheme('DCMA'), { axis: 'revision', rev: 'Update 1' }).cols.length === 1, 'revision axis: one column for a single file');
  {
    const none = { acts: [] }, nowbs = { acts: [{ id: 'x', wbs: '', ef: 3 }] };
    ok(axisBlock(none, 'wbs') === 'none' && axisBlock(none, 'revision', { revs: [1, 2] }) === 'none', 'ribbon axes: no activities blocks every axis');
    ok(axisBlock(nowbs, 'wbs') === 'wbs' && axisBlock(s, 'wbs') === null && axisBlock(nowbs, 'period', { startDate: '2024-06-03' }) === null, 'ribbon axes: WBS blocked only when no activity carries a code');
    ok(axisBlock(nowbs, 'period', {}) === 'period' && axisBlock(s, 'period', { startDate: '2024-06-03' }) === null, 'ribbon axes: period blocked without a start date');
    ok(axisBlock(s, 'revision', { revs: [1] }) === 'revision' && axisBlock(s, 'revision', {}) === 'revision' && axisBlock(s, 'revision', { revs: [1, 2] }) === null, 'ribbon axes: revision needs two saved versions');
  }
  {
    const q = buildRibbon(s, presetScheme('DCMA'), { axis: 'period', startDate: '2024-06-03', period: 'quarter' });
    const y = buildRibbon(s, presetScheme('DCMA'), { axis: 'period', startDate: '2024-06-03', period: 'year' });
    ok(q.cols.every(c => /^Q[1-4] \d{4}$/.test(c.lbl)) && q.cols.reduce((a, c) => a + c.ids.length, 0) === s.acts.length && y.cols.length <= q.cols.length && /^\d{4}$/.test(y.cols[0].lbl), 'T-29-03: period size quarter / year still covers every activity');
    const w = mk([['A', 2, '', { wbs: 'Civil / Piles' }], ['B', 2, 'A', { wbs: 'Civil / Caps' }], ['C', 2, 'B', { wbs: 'MEP / First fix' }], ['D', 0, 'C', { wbs: 'MEP / First fix' }]]);
    const ws = scheduleOf(w, solveCPM(w));
    const l1 = buildRibbon(ws, presetScheme('DCMA'), { axis: 'wbs' }), l2 = buildRibbon(ws, presetScheme('DCMA'), { axis: 'wbs', wbsLevel: 2 }), l9 = buildRibbon(ws, presetScheme('DCMA'), { axis: 'wbs', wbsLevel: 9 });
    ok(l1.cols.length === 2 && l2.cols.map(c => c.lbl).join() === 'Civil / Piles,Civil / Caps,MEP / First fix' && l9.cols.length === 3 && l2.cols.reduce((a, c) => a + c.ids.length, 0) === 4, 'T-29-03: WBS level 2 splits the level-1 columns; a level past the deepest WBS is clamped');
  }
  {
    const p2 = buildConstruction(); p2.activities.forEach(a => { a.preds = a.preds.map(x => ({ ...x, lag: 3 })); });
    const s2 = scheduleOf(p2, solveCPM(p2));
    const rv = buildRibbon(s, presetScheme('DCMA'), { axis: 'revision', revs: [{ key: 'c1', lbl: 'Update 1', s: s2 }, { key: 'c2', lbl: 'Update 2', s }] });
    const lg = rv.rows.find(x => x.def.code === 'LG3');
    ok(rv.cols.map(c => c.lbl).join() === 'Update 1,Update 2' && lg.cells[0].num > lg.cells[1].num && lg.cells[1].num === lg.total.num, 'revision axis: one column per saved version, each scored on its own schedule');
  }
  const done = mk([['A', 0, '', { status: 'Complete', actStart: 0, actFinish: 0, wbs: 'Done' }], ['B', 5, 'A', { status: 'Complete', actStart: 0, actFinish: 7, wbs: 'Done' }], ['C', 5, 'B', { wbs: 'Open' }], ['D', 0, 'C', { wbs: 'Open' }]], { dataDate: 7 });
  const rd = buildRibbon(scheduleOf(done, solveCPM(done)), presetScheme('DCMA'), { axis: 'wbs' });
  ok(rd.rows.find(x => x.def.code === 'LG1').cells[0].result === 'empty' && rd.rows.find(x => x.def.code === 'FL2').cells[0].text === '—', 'all-done column shows — (no denominator)');
  const cl = cellActs(s, libraryByCode.get('LG3'), lg3.total.ids, '2024-06-03');
  ok(cl.length === new Set(lg3.total.ids).size && cl.every(a => /from /.test(a.value)), 'cell list: one row per activity, failing value names the lag');
  {
    const rows = [['B1', 'pass', 0], ['A1', 'fail', 2], ['C1', 'n/c', null], ['D1', 'fail', 5], ['E1', 'warn', 1]].map(([code, result, num]) => ({ def: { code, name: code + ' name' }, cells: [{ result, num, text: String(num) }], total: { result, num, text: String(num) } }));
    const code = o => o.map(i => rows[i].def.code).join();
    ok(code(ribbonOrder(rows, null)) === 'B1,A1,C1,D1,E1' && code(ribbonOrder(rows, 'code')) === 'A1,B1,C1,D1,E1' && code(ribbonOrder(rows, 0)) === 'D1,A1,E1,B1,C1' && code(ribbonOrder(rows, 'total')) === 'D1,A1,E1,B1,C1', 'header sort: code, and worst first per column or project');
    const m = { axis: 'wbs', cols: [{ lbl: 'Zone, "A"' }], rows, scores: [{ score: 40 }], total: { score: 40 }, reading: { across: 'Across.', down: 'Down.' } };
    const csv = ribbonCsv(m, ribbonOrder(rows, 0)).split('\r\n');
    ok(csv[0] === 'Metric,Name,"Zone, ""A""",Project' && csv[1] === 'D1,D1 name,fail 5,fail 5' && csv[6] === 'Score,pass share %,40,40' && csv.length === 8, 'CSV export: quoted headers, rows in the shown order, score line');
    const md = ribbonMarkdown(m, { name: 'Depot', rev: 'r2' });
    ok(md.startsWith('# Ribbon · Depot r2') && md.includes('| B1 B1 name | pass 0 | pass 0 |') && md.includes('| **Score** | 40 | 40 |') && md.includes('Across.'), 'Markdown export: table, score row and reading');
  }
  const h = renderLayout('below', 'ribbon', ctxOf('ribbon', null));
  ok(h.includes('data-testid="ribbon-screen"') && h.includes('CN1 Hard constraints × 1.5 Services &amp; commissioning') && h.includes('MEP first fix') && h.includes('12 scored · 1 n/c') && h.includes('data-testid="assure-demo-band"'), 'demo renders the artboard values');
  const rr = renderLayout('below', 'ribbon', ctxOf('ribbon', buildConstruction(), { an: { quality: { scheme: presetScheme('DCMA') } } }));
  const rv = renderLayout('below', 'ribbon', ctxOf('ribbon', buildConstruction()));
  ok(rv.includes('data-testid="ribbon-EX1"') && rv.includes('data-testid="ribbon-LG3"') && !rv.includes('data-testid="ribbon-VT1"'), 'T-26-11: with no set of its own the ribbon reads the default strict DCMA 14 set');
  ok(rr.includes('data-testid="ribbon-LG3"') && !rr.includes('MEP first fix') && rr.includes('Update 1') && rr.includes('Lags fail in'), 'real project: computed ribbon and reading');
  const rs = renderLayout('side', 'ribbon', ctxOf('ribbon', buildConstruction()));
  ok(rs.includes('data-layout="side"') && rs.includes('Time period') && rs.includes('Failing activities') && !rs.includes('Ribbon score') && rs.includes('data-testid="ribbon-layout-below"'), 'Simple layout: failing activities beside the grid, Time period axis, no score row, a toggle back to Detail');
}

if (sec('F19 cleanse', 'cleanse')) {
  // S start · B lead into C · C lag into D (+6, over the PRD's 5) · E hard MSO · F open end · G long · Z finish with FNLT (kept) · X done with MSO (excluded)
  const p = mk([['S', 0, ''], ['B', 6, 'S'], ['C', 4, 'B-2'], ['D', 3, 'C+6'], ['E', 2, 'D', { cstr: { type: 'MSO', day: 30 } }], ['F', 3, 'S'],
    ['G', 60, 'S'], ['X', 2, 'S', { status: 'Complete', actStart: 0, actFinish: 2, cstr: { type: 'MSO', day: 0 } }], ['Z', 0, 'E,G,X', { cstr: { type: 'FNLT', day: 20 } }]]);
  const before = JSON.stringify(p.activities);
  const r = proposeCleanse(p, solveCPM(p), { startDate: '2024-06-03' });
  const of = k => r.props.filter(x => x.rule === k);
  ok(of('open').length === 1 && of('open')[0].change.from === 'F' && of('open')[0].candidates.length > 1 && of('open')[0].candidates.some(c => c.id === 'Z'), 'open end: F gets a list of candidate successors (the finish among them), start and finish excluded');
  ok(of('leads').length === 1 && of('leads')[0].change.type === 'SS' && of('leads')[0].change.lag === 4, 'lead FS−2 → SS+(6 − 2)');
  ok(of('lags').length === 1 && of('lags')[0].change.nid === 'D-L', 'lag +6 (> 5 wd) → explicit activity');
  ok(of('hard').length === 1 && of('hard')[0].change.type === 'SNET' && r.excluded.map(x => x.id).sort().join() === 'X', 'MSO → SNET; complete activities excluded (the finish FNLT is outside the PRD rule, so left alone)');
  ok(of('dur').length === 1 && of('dur')[0].change.first === 30, 'rem dur 60 > 44 → split 30 + 30');
  ok(r.neg && r.neg.ids.length > 0 && /FOB/.test(r.neg.detail) && !r.props.some(x => x.rule === 'neg'), 'negative float reported with its driving constraint, never proposed');
  const all = applyProposals(p, r.props);
  ok(JSON.stringify(p.activities) === before, 'source project untouched by apply');
  const m = new Map(all.project.activities.map(a => [a.id, a]));
  ok(m.get('D').preds[0].id === 'D-L' && m.get('D-L').dur === 6 && m.get('C').preds[0].type === 'SS' && m.get('E').cstr.type === 'SNET' && m.get('G').dur === 30 && m.get('G-2').dur === 30 && m.get('Z').preds.some(x => x.id === 'G-2'), 'apply: insert, relink, soften, split');
  {
    // T-39-04: proposals and change log stored as records beside the draft version.
    const m2 = new Map(), api = createStore({ E, storage: { getItem: k => (m2.has(k) ? m2.get(k) : null), setItem: (k, v) => m2.set(k, String(v)), removeItem: k => m2.delete(k) } });
    const pr = await api.createProject({ project: p, code: 'CL', name: 'Cleanse fixture' });
    const acc = r.props.slice(0, 2), dec = { [acc[0].id]: { st: 'accepted', at: '29/09 10:00' }, [acc[1].id]: { st: 'accepted', at: '29/09 10:01' }, [r.props[2].id]: { st: 'rejected', at: '29/09 10:02' } };
    const ap = applyProposals(p, acc), nv = await api.saveVersion(pr.cutoffs[0].id, { project: ap.project });
    const src = { rev: 'Update 1', key: sourceKey(p, 'Update 1'), version: pr.cutoffs[0].id };
    saveCleanseRecords(api, nv.id, cleanseRecords(r.props, dec, ap.log, src));
    const P = api.loadRecords(nv.id, CLEANSE_KINDS.proposal), L = api.loadRecords(nv.id, CLEANSE_KINDS.log);
    ok(P.length === r.props.length && P.filter(x => x.status === 'accepted').length === 2 && P.filter(x => x.status === 'rejected').length === 1 && P.every(x => x.rule && x.change && x.source.key === src.key), 'T-39-04: every proposal stored with rule, change, status and source fingerprint');
    ok(L.length === ap.log.length && L.every((x, i) => x.id === i + 1 && x.proposal && x.act && x.before && x.after && x.at) && api.loadRecords(pr.cutoffs[0].id, CLEANSE_KINDS.log).length === 0, 'T-39-04: change log stored on the draft version only, source version untouched');
    const csrc = readFileSync(new URL('../src/views/analysis/quality/Cleanse.tsx', import.meta.url), 'utf8');
    ok(csrc.includes('saveCleanseRecords(ctx.store.api, nv.id, cleanseRecords(list, decisions, applied,'), 'T-39-04: Write revision stores the records on the new version');
  }
  ok(all.log.length === r.props.length && all.log.every(l => l.pid && l.before && l.after), 'change log: one line per applied proposal');
  ok(!runGuards(all.project).blocked && solveCPM(all.project).ok !== false, 'draft network stays loop-free and solvable');
  const sc = presetScheme('DCMA');
  const b = scoreProject(p, sc), a = scoreProject(all.project, sc);
  ok(b.dcma.rows.length === 14 && a.dcma.rows.length === 14 && a.dcma.rows.find(x => x.no === 2).num === 0 && a.dcma.rows.find(x => x.no === 3).num === 1 && a.dcma.rows.find(x => x.no === 1).num === 0, 'DCMA re-run after: leads and open ends cleared; the only lag left is the SS+4 the lead became');
  ok(proposeCleanse(p, solveCPM(p), { rules: new Set(['hard']) }).props.every(x => x.rule === 'hard'), 'unticked rules do not run');
  const h = render('cleanse', ctxOf('cleanse', null));
  ok(h.includes('data-testid="cleanse-screen"') && h.includes('A1220 MEP second fix → A1250 Testing') && h.includes('78.0') && h.includes('90.0') && h.includes('6 · 2 accepted · 1 rejected · 3 pending'), 'demo renders the artboard values');
  const rr = render('cleanse', ctxOf('cleanse', p));
  ok(rr.includes('A-L') === false && rr.includes('D-L') && rr.includes('SNET') && (rr.match(/data-testid="cleanse-prop"/g) || []).length === r.props.length && rr.includes('cleansed draft'), 'real project: computed proposals, draft named');
  const byRule = r.props.reduce((m, x) => m.set(x.rule, (m.get(x.rule) || 0) + 1), new Map());
  const bulkOk = [...byRule].every(([k, n]) => new RegExp('data-testid="cleanse-bulk-' + k + '"[\\s\\S]*?Accept all (<!-- -->)?' + n + '[\\s\\S]*?Reject all (<!-- -->)?' + n).test(rr));
  {
    const { sourceKey } = await import('../src/analysis/quality/cleanse.ts');
    const k0 = sourceKey(p, 'Update 1');
    ok(k0 === sourceKey(JSON.parse(JSON.stringify(p)), 'Update 1') && k0 !== sourceKey(p, 'Update 2') && k0 !== sourceKey(all.project, 'Update 1'), 'source fingerprint: stable, changes with revision or logic');
    const dec = { [r.props[0].id]: { st: 'accepted', at: 'x' } };
    const fresh = render('cleanse', ctxOf('cleanse', p, { an: { quality: { cleanse: { decisions: dec, src: k0 } } } }));
    const old = render('cleanse', ctxOf('cleanse', p, { an: { quality: { cleanse: { decisions: dec, src: 'deadbeef' } } } }));
    ok(!fresh.includes('cleanse-stale') && old.includes('data-testid="cleanse-stale"') && old.includes('Source revision changed since these decisions.') && old.includes('1 decisions were made'), 'decisions made on another source revision show the stale banner');
  }
  {
    const { createStore } = await import('../src/projects/store.ts');
    const m = new Map(); let full = false;
    const mem = { getItem: k => (m.has(k) ? m.get(k) : null), removeItem: k => m.delete(k),
      setItem: (k, v) => { if ((full === 'payload' && /\.p\./.test(k)) || (full === 'index' && !/\.[pr]\./.test(k))) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; } m.set(k, String(v)); } };
    const api = createStore({ E, storage: mem, fetchText: async n => readFileSync('public/uploads/' + n, 'utf8') });
    const pr = await api.createProject({ from_template: 'demo-j30' }), cid = pr.cutoffs[0].id;
    api.saveRecord(cid, 'assurance', { id: 'dcma', thresholds: {} }, { carry: true });
    const keys0 = [...m.keys()].sort().join();
    const draft = applyProposals(p, r.props).project;
    for (const mode of ['payload', 'index']) {
      full = mode;
      let err = null;
      try { await api.saveVersion(cid, { project: draft, startDate: '2024-06-03', notes: 'cleanse draft' }); } catch (e) { err = e; }
      full = false;
      ok(err && /^Storage is full: .* was not written and .* is unchanged/.test(err.message) && [...m.keys()].sort().join() === keys0 && (await api.projects()).find(x => x.id === pr.id).cutoffs.length === 1, 'storage full while writing the ' + mode + ': draft rolled back, source version and store unchanged');
    }
    const ok2 = await api.saveVersion(cid, { project: draft, startDate: '2024-06-03' });
    ok(ok2 && (await api.projects()).find(x => x.id === pr.id).cutoffs.length === 2, 'with room again the draft saves as a new version');
  }
  ok(rr.includes('data-testid="cleanse-write"') && !rr.includes('cleanse-confirm'), 'Write opens a confirmation first (closed on load)');
  const dlg = h2 => M.renderToString(M.createElement(M.WriteConfirm, { draft: 'Update 1 cleansed draft', n: 3, rev: 'Update 1', toStore: h2, onCancel() {}, onWrite() {} })).replace(/<!-- -->/g, '');
  const dv = dlg(true), df = dlg(false);
  ok(dv.includes('role="dialog"') && dv.includes('Write Update 1 cleansed draft?') && dv.includes('3 accepted changes are applied to a copy of Update 1') && dv.includes('Saved as a new version') && dv.includes('Write 3 changes') && dv.includes('Cancel'), 'confirmation names the draft, the count, the source and the version target');
  ok(df.includes('downloads as a .json file'), 'unsaved project: confirmation says the draft downloads');
  ok(byRule.size > 0 && bulkOk, 'per-rule bulk Accept all N / Reject all N on every rule with pending proposals (' + [...byRule].map(([k, n]) => k + ' ' + n).join(', ') + ')');
}

if (sec('analysis header score', 'scorecard')) {
  const p = buildConstruction(), cpm = solveCPM(p);
  const h = headerScore(p, cpm), sc = buildScorecard(scheduleOf(p, cpm), {});
  ok(h && !h.blocked && Math.abs(h.score - sc.score) < 1e-9 && h.level === maturity(sc.score).code, 'header score equals the scorecard composite and its maturity level (' + h.score.toFixed(1) + ' ' + h.level + ')');
  const w = { ...p, assurance: { weights: { 1: 0 } } };
  ok(Math.abs(headerScore(w, cpm).score - buildScorecard(scheduleOf(w, cpm), { weights: { 1: 0 } }).score) < 1e-9, 'header score uses the saved weights');
  const loop = mk([['A', 1, ''], ['B', 1, 'A,C'], ['C', 1, 'B']]);
  ok(headerScore(loop, {}).blocked && headerScore(null, null) === null, 'loop: not scored; no project: no score');
  const empty = mk([]);
  const he = headerScore(empty, solveCPM(empty));
  ok(he && he.score == null && !he.blocked, 'no activities: not scored, not a loop');
  // T-26-11: scorecard, header, benchmark, health checks and submittal gate all read one metric set
  const { runHealth } = await import('../src/agent/dcma.js');
  const { scoreScheme } = await import('../src/analysis/reports/portfolio.ts');
  const ed = presetScheme('VALIDATION'); ed.metrics[0] = { ...ed.metrics[0], bands: { pass: 0, warn: 0 } };
  const s0 = scheduleOf(p, cpm), scs = buildScorecard(s0, { scheme: ed }), run0 = runScheme(ed, s0), hf = runHealth(p, cpm, ed);
  const card = scs.cards.find(k => k.no === 'VT1'), gate = scoreScheme(run0);
  ok(scs.set && scs.cards.length === 13 && card.result === 'fail' && hf.find(f => f.code === 'VT1').status === 'fail' && Math.abs(scs.score - run0.composite) < 1e-9 && gate.score === Math.round(scs.score), 'edited band: scorecard card, health finding and gate score agree (' + card.result + ', ' + scs.score.toFixed(1) + ')');
  ok(Math.abs(headerScore(p, cpm, ed).score - scs.score) < 1e-9 && Math.abs(benchValues(s0, ed).values.score - scs.score) < 1e-9, 'header score and benchmark score follow the active set');
  ok(scs.facts.some(f => f[0] === 'Scheme' && /Validation tab · 13/.test(f[1])), 'scorecard facts name the set');
}

if (sec('F33 benchmark', 'benchmark')) {
  const p = buildConstruction();
  const s = scheduleOf(p, solveCPM(p));
  const { values } = benchValues(s);
  ok(BENCH.length === 9 && BENCH.every(m => m.key in values) && values.score > 0 && values.density > 1, 'nine derived values per revision');
  const e = entryOf(s, { label: 'X', rev: 'r1', sector: 'Civils' });
  ok(Object.keys(e).sort().join() === 'added,contractor,id,label,rev,sector,values' && !JSON.stringify(e).includes(s.acts[0].name), 'entry keeps derived values only, no activity data');
  ok(pct([1, 2, 3, 4, 5], 0.25) === 2 && pct([1, 2, 3, 4], 0.5) === 2.5, 'linear-interpolated percentiles');
  const lib = demoLibrary();
  ok(lib.length === 22 && lib.filter(x => inSet(x, { sector: 'Commercial', contractor: 'Main contractor' })).length === 14, 'demo library: 22 entries, 14 in commercial · main contractor');
  const q = quartilesOf(lib, 'hard');
  ok(quartile(q, 0, 'lower') === 0 && quartile(q, 1, 'lower') === 3 && quartile(quartilesOf(lib, 'score'), 100, 'higher') === 0, 'quartile respects direction');
  const pos = positionAll({ ...values, hard: 0.9, neg: 0.9, lags: 0.9 }, lib);
  const n = narrative(pos, 'r1');
  ok(pos.bottom.length >= 3 && n.head === pos.bottom.length + ' of 9 in bottom quartile' && /bottom quartile: /.test(n.lines[0]), 'narrative: n of 9 in bottom quartile');
  ok(positionAll(values, lib.slice(0, 5)).thin && !positionAll(values, lib).thin, 'set under 8 is thin');
  const b = scoreBands(lib), b2 = scoreBands(lib.slice(1));
  ok(b.n.reduce((a, x) => a + x, 0) === 22 && b2.n.reduce((a, x) => a + x, 0) === 21 && quartilesOf(lib.slice(1), 'score').n === 21, 'deleting an entry drops it from every quartile');
  const mem = new Map(), st = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  ok(saveLibrary(st, [e]) && loadLibrary(st).length === 1 && loadLibrary({ getItem: () => { throw new Error('blocked'); } }).length === 0 && !saveLibrary({ setItem: () => { throw new Error('quota'); } }, []), 'storage guarded: blocked store reads empty, write failure reported');
  const M = k => BENCH.find(m => m.key === k), ent = xs => xs.map((v, i) => ({ id: 'e' + i, values: { hard: v, density: v, score: v } }));
  const small = quartilesOf(ent([1, 2, 3, 4]), 'hard');
  ok(MIN_SET === 5 && verdict(small, 0, M('hard')) === null && !positionAll(values, lib.slice(0, 4)).enough && positionAll(values, lib.slice(0, 5)).enough, 'small set (4 of 5 needed): no verdict');
  const five = quartilesOf(ent([1, 2, 3, 4, 5]), 'hard');
  ok(verdict(five, 1, M('hard')) === 'better' && verdict(five, 3, M('hard')) === 'typical' && verdict(five, 5, M('hard')) === 'worse' && verdict(five, 5, M('score')) === 'better' && verdict(five, 1, M('score')) === 'worse', 'verdict: lower-is-better counts and higher-is-better score');
  ok(verdict(five, 1, M('density')) === 'below' && verdict(five, 3, M('density')) === 'within' && verdict(five, 5, M('density')) === 'above', 'verdict: logic density reads below / within / above band');
  const tied = quartilesOf(ent([2, 2, 2, 2, 2, 2]), 'hard');
  ok(tied.p25 === 2 && tied.p75 === 2 && verdict(tied, 2, M('hard')) === 'typical' && verdict(tied, 2, M('score')) === 'typical' && verdict(tied, 3, M('hard')) === 'worse' && verdict(tied, 1, M('hard')) === 'better', 'tied set: equal value reads typical, either side leaves the band');
  const miss = quartilesOf([...ent([1, 2, 3, 4]), { id: 'x', values: { hard: null } }, { id: 'y', values: {} }], 'hard');
  ok(miss.n === 4 && verdict(miss, 1, M('hard')) === null && verdict(five, null, M('hard')) === null && positionAll({ ...values, neg: null }, lib).rows.find(r => r.key === 'neg').verdict === null, 'missing metric: entries without it do not count toward the 5, a missing value has no verdict');
  const file = exportLibrary([e, ...lib.slice(0, 2)]);
  ok(!file.includes(s.acts[0].name) && !file.includes(s.acts[0].id + '"') && importLibrary(file).length === 3 && importLibrary(file)[0].values.hard === e.values.hard, 'library export holds derived values only and imports back');
  const refuse = j => { try { importLibrary(typeof j === 'string' ? j : JSON.stringify(j)); return ''; } catch (x) { return x.message; } };
  const F = 'schedmate.benchmark.v1';
  ok(/schedule content is not allowed \(activities\)/.test(refuse({ format: F, entries: [{ ...e, activities: [{ id: 'A1' }] }] })) && /unexpected content: project/.test(refuse({ format: F, entries: [], project: {} })) && /unknown value durations/.test(refuse({ format: F, entries: [{ label: 'x', values: { durations: [3] } }] })) && /hard must be a number/.test(refuse({ format: F, entries: [{ label: 'x', values: { hard: 'A1 Piling' } }] })) && /not a benchmark library/.test(refuse({ entries: [] })) && refuse('{') === 'not JSON', 'import refuses schedule content, unknown values, bad types and other files');
  {
    const L = [{ id: 'x1', label: 'Depot', rev: 'r1', sector: 'Civils', contractor: null, values: {} }, { id: 'x2', label: 'Depot', rev: 'r2', sector: null, contractor: null, values: {} }];
    const e2 = { id: 'new', label: 'Depot', rev: 'r2', sector: 'Industrial', contractor: 'D&B', values: { score: 70 } };
    const rep = addOrReplace(L, e2, sameEntry(L, 'Depot', 'r2').id);
    ok(sameEntry(L, 'Depot', 'r2').id === 'x2' && !sameEntry(L, 'Depot', 'r3') && rep.length === 2 && rep[1].id === 'x2' && rep[1].values.score === 70 && addOrReplace(L, e2).length === 3, 'T-55-02: replace keeps the entry slot, add-as-new appends');
    const rt = retag(L, 'x1', { sector: '', contractor: 'Specialist' });
    ok(rt[0].sector === null && rt[0].contractor === 'Specialist' && rt[1] === L[1] && L[0].sector === 'Civils', 'T-55-02: tag editor retags one entry, others untouched');
  }
  {
    const { openOrgLibrary } = await import('../src/analysis/quality/benchmarkSync.ts');
    const calls = [], org = { data: null };
    const jr = (status, body) => ({ ok: status < 400, status, json: async () => body });
    const fake = (signedIn) => async (u, init = {}) => {
      calls.push((init.method || 'GET') + ' ' + u);
      if (u === '/api/auth/me') return signedIn ? jr(200, { user: { id: 'u1' }, orgs: [{ id: 7, name: 'A' }, { id: 8, name: 'B' }] }) : jr(401, { error: 'no' });
      if (init.method === 'PUT') { org.data = JSON.parse(init.body).data; return jr(200, {}); }
      return org.data ? jr(200, { data: org.data }) : jr(404, {});
    };
    const local = { getItem: k => (k === 'airl.org.v1' ? '8' : null) };
    ok(await openOrgLibrary(local, { fetchImpl: fake(false) }) === null && await openOrgLibrary(local, { embed: true, fetchImpl: fake(true) }) === null, 'benchmark sync: signed out or single-file build stays in the browser');
    const o = await openOrgLibrary(local, { fetchImpl: fake(true) });
    ok(o && o.org === 8 && o.entries === null && calls.includes('GET /api/orgs/8/records/benchmark/library'), 'benchmark sync: signed in uses the chosen organisation; none stored yet reads as null');
    ok(await o.push([e]) && org.data.format === 'schedmate.benchmark.v1' && (await openOrgLibrary(local, { fetchImpl: fake(true) })).entries.length === 1, 'benchmark sync: push stores the library, the next open reads it back');
    ok(await openOrgLibrary(local, { fetchImpl: async u => { if (u === '/api/auth/me') return jr(200, { user: {}, orgs: [{ id: 8 }] }); throw new Error('offline'); } }) === null
      && !(await (await openOrgLibrary(local, { fetchImpl: async (u, i = {}) => (u === '/api/auth/me' ? jr(200, { user: {}, orgs: [{ id: 8 }] }) : i.method === 'PUT' ? jr(403, {}) : jr(404, {})) })).push([e])), 'benchmark sync: an API failure falls back to the browser; a refused write reports false');
  }
  const h = render('benchmark', ctxOf('benchmark', null));
  ok(h.includes('data-testid="bench-import"') && h.includes('data-testid="benchmark-screen"') && h.includes('3 of 9 in bottom quartile') && h.includes('1.2 · 2.8 · 5.1 %') && h.includes('Demo · Warehouse A') && h.includes('14 of 22'), 'demo renders the artboard values');
  const rr = render('benchmark', ctxOf('benchmark', buildConstruction()));
  ok(rr.includes('The library is empty') && rr.includes('0 of 0') && (rr.match(/data-testid="bench-[a-z]+"/g) || []).length >= 9, 'real project with an empty library: positions shown, seed offered');
}

if (sec('shipped datasets (Riverside Depot, j301_1, j1201_1, j12051_2)', 'guards', 'metrics')) {
  const sm = readFileSync(join(here, '../public/uploads/j12051_2.sm'), 'utf8');
  const ds = { 'Riverside Depot': buildConstruction(), j301_1: E.buildJ30(), j1201_1: E.buildJ120(), j12051_2: E.buildFromSMText(sm, 'j12051_2.sm') };
  for (const [k, p] of Object.entries(ds)) {
    const s = scheduleOf(p, solveCPM(p));
    const g = runGuards(p);
    ok(!g.blocked && g.loops.length === 0, k + ': guards report no loop');
    const d = runDcma14(s);
    const same = d.rows.every(r => { const e = evaluate(dcmaDef(r.no), s); return r.result === 'n/c' ? e.result === 'n/c' : r.key === 'cpt' ? e.value === r.value : r.key === 'cpli' ? Math.abs(e.value - r.value) < 1e-9 : e.num === r.num && (e.den == null || e.den === r.den); });
    ok(same, k + ': DCMA metric set gives the same count and result as the DCMA-14 check on every row');
    const a = runScheme(presetScheme('DCMA'), s), b = runScheme(presetScheme('DCMA'), scheduleOf(p, solveCPM(p)));
    ok(a.composite != null && a.composite >= 0 && a.composite <= 100 && a.composite === b.composite, k + ': DCMA scheme scores 0–100, same on a re-run (' + a.composite.toFixed(1) + ')');
  }
}

if (sec('empty project', 'metrics')) {
  const e = mk([]);
  const run = runScheme(presetScheme('DCMA'), scheduleOf(e, solveCPM(e)));
  ok(run.composite === null && run.rows.every(r => r.result === 'n/c' && r.why === 'no activities in the file'), 'no activities: every metric not applicable, no score (never 100)');
}

if (sec('scorecard edge files', 'scorecard')) {
  const nw = buildConstruction(); nw.activities.forEach(a => { delete a.wbs; });
  const s1 = scheduleOf(nw, solveCPM(nw)), c1 = buildScorecard(s1, {});
  ok(c1.wbs.reduce((a, w) => a + w.n, 0) === s1.acts.length && c1.score != null, 'no-WBS file: WBS rows still cover every activity, score computed');
  const nd = buildConstruction(); delete nd.dataDate;
  const c2 = buildScorecard(scheduleOf(nd, solveCPM(nd)), {});
  ok(c2.score != null && c2.facts.some(f => f[0] === 'Data date' && f[1] === '—'), 'no-data-date file: data date shown as —, score computed');
  const pf = mk([['S', 0, ''], ['A', 5, 'S'], ['B', 8, 'A'], ['C', 6, 'A'], ['F', 0, 'B,C']]);
  const c3 = buildScorecard(scheduleOf(pf, solveCPM(pf)), {});
  ok(c3.score === 100 && c3.maturity.code === 'L5' && c3.res.rows.every(r => r.result === 'pass' || r.result === 'n/c'), 'perfect schedule: 100, L5, nothing fails');
  const p = buildConstruction();
  const once = () => { const x = buildScorecard(scheduleOf(p, solveCPM(p)), { meta: { rev: 'r1', dataDate: 'd' }, startDate: '2024-06-03' }); return JSON.stringify({ score: x.score, m: x.maturity, wbs: x.wbs, bins: x.floatBins, types: x.types, cstr: x.cstr, facts: x.facts, n: x.narrative }); };
  ok(once() === once(), 'determinism: a re-run gives identical numbers, headline and maturity');
}


if (sec('WP1 quality: DCMA preset, #10/#11, long lags, standards, drill sort, float diagnostics', 'dcma', 'metrics', 'scorecard')) {
  const rowsOf = p => scheduleOf(p, solveCPM(p));
  // 1. the DCMA preset carries the check-spec limits, not the library defaults
  {
    const B = c => presetScheme('DCMA').metrics.find(m => m.code === c);
    const lim = (c, pass, warn) => B(c).bands && B(c).bands.pass === pass && B(c).bands.warn === warn;
    ok(lim('LG1', 0.05, 0.06) && lim('LG3', 0.05, 0.06) && lim('CN1', 0.05, 0.06) && lim('FL1', 0.05, 0.06) && lim('DU1', 0.05, 0.06) && lim('PR1', 0.05, 0.06), 'DCMA preset: logic, lags, hard constraints, high float, high duration, missed all ≤ 5% (warn band 1 point)');
    ok(lim('LG2', 0, 0) && lim('FL2', 0, 0) && lim('PR3', 0, 0) && lim('LG4', 0.9, 0.89) && lim('PR2', 0.95, 0.94) && lim('CP2', 0.95, 0.94), 'DCMA preset: leads 0, negative float 0, invalid dates 0, FS ≥ 90%, BEI ≥ 0.95, CPLI ≥ 0.95');
    ok(B('RC1').report === true && DEFAULT_THRESHOLDS.lagsPct === 5, 'DCMA preset: Resources is report-only (informational)');
    ok(libraryByCode.get('LG3').bands.pass === 0.10, 'library defaults are untouched (LG3 ≤ 10%); only the DCMA preset tightens them');
    // 7% lags: the preset says fail like the 14-point table; the library default would pass
    const rows = [['S', 0, '']];
    for (let i = 1; i <= 14; i++) rows.push(['A' + i, 2, i === 1 ? 'S' : 'A' + (i - 1) + (i === 5 ? '+2' : '')]);
    const lp = mk(rows), ls = rowsOf(lp);
    const t = runDcma14(ls).rows.find(r => r.key === 'lags'), pr = runScheme(presetScheme('DCMA'), ls).rows.find(r => r.def.code === 'LG3');
    ok(t.result === 'fail' && pr.result === 'fail' && evaluate(libraryByCode.get('LG3'), ls).result === 'pass', 'lags 1 of 14 (7%): DCMA table fail = DCMA preset fail; library default would pass (' + t.fmt + ')');
    // every DCMA-spec check agrees between the table and the preset on the metrics fixture
    const pf = buildConstruction(), c0 = solveCPM(pf);
    pf.dataDate = Math.round(c0.makespan / 3);
    pf.activities.forEach((a, i) => { a.blStart = c0.ES[a.id]; a.blFinish = c0.EF[a.id] - (i % 4 === 0 ? 3 : 0); if (c0.EF[a.id] <= pf.dataDate && i % 5) { a.status = 'Complete'; a.actStart = c0.ES[a.id]; a.actFinish = c0.EF[a.id]; } });
    pf.deadlineWd = 400;
    const fs = rowsOf(pf), tab = runDcma14(fs), run = runScheme(presetScheme('DCMA'), fs);
    const bad = tab.rows.filter(r => [1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 13, 14].includes(r.no) && r.result !== run.rows.find(x => x.def.code === DCMA_MAP[r.no]).result);
    ok(!bad.length, 'DCMA preset results = 14-point table results on checks 1-9, 11, 13, 14' + (bad.length ? ' · differ: ' + bad.map(r => r.no + ' ' + r.result).join() : ''));
  }
  // 2. #10 informational, #11 not-finished only
  {
    const p = buildConstruction(), s = rowsOf(p), r10 = runDcma14(s).rows.find(r => r.no === 10);
    ok(s.hasResources && r10.result === 'info' && r10.thr === 'informational' && typeof r10.num === 'number' && runDcma14(s).counts.info === 1, '#10 Resources is informational: a count, never pass or fail');
    const none = mk([['A', 2, ''], ['B', 2, 'A']]), r10n = runDcma14(rowsOf(none)).rows.find(r => r.no === 10);
    ok(r10n.result === 'n/c' && /no resources/.test(r10n.over), '#10 with no resources loaded is not computable, and says why');
    const pb = mk([['S', 0, '', { status: 'Complete', actStart: 0, actFinish: 0, blFinish: 0 }], ['A', 3, 'S', { status: 'Complete', actStart: 0, actFinish: 5, blFinish: 3 }],
      ['B', 3, 'A', { blFinish: 6 }], ['C', 3, 'B', { blFinish: 20 }], ['Z', 0, 'C']], { dataDate: 7 });
    const sb = rowsOf(pb), m11 = runDcma14(sb).rows.find(r => r.no === 11), pr1 = evaluate(libraryByCode.get('PR1'), sb);
    ok(m11.ids.join() === 'B' && m11.num === 1 && pr1.num === 1 && pr1.ids.join() === 'B', '#11 and PR1 count only baseline-due activities that are not finished (A finished late is excluded)');
  }
  // 3. drill sort and CSV
  {
    const rows = [{ id: 'B2', name: 'beta', wbs: '1.2', cal: 'Std', efN: 30, lfN: 33, ef: '30/01/24', value: '12 wd' }, { id: 'A1', name: 'Alpha', wbs: '1.10', cal: 'Std', efN: 5, lfN: 9, ef: '05/01/24', value: '-3 wd' }, { id: 'C3', name: 'gamma', wbs: '', cal: 'Std', efN: 12, lfN: 12, ef: '12/01/24', value: '100 wd' }];
    const ids = (k, d) => sortDrill(rows, k, d).map(r => r.id).join();
    ok(ids('id', 1) === 'A1,B2,C3' && ids('id', -1) === 'C3,B2,A1' && ids('name', 1) === 'A1,B2,C3', 'drill sort: text columns, ascending and descending, case-insensitive');
    ok(ids('value', 1) === 'A1,B2,C3' && ids('value', -1) === 'C3,B2,A1', 'drill sort: value on its number ("-3 wd" < "12 wd" < "100 wd")');
    ok(ids('ef', 1) === 'A1,C3,B2' && ids('ef', -1) === 'B2,C3,A1', 'drill sort: dates on the day index');
    ok(ids('wbs', 1) === 'A1,B2,C3' && ids('wbs', -1) === 'B2,A1,C3', 'drill sort: empty values go last either way');
    ok(sortDrill(rows, 'nope', 1).map(r => r.id).join() === 'B2,A1,C3' && rows[0].id === 'B2', 'unknown column keeps the order; the input is not changed');
    ok(drillCsv(sortDrill(rows, 'id', 1)).split('\r\n')[1].startsWith('A1,Alpha,1.10,Std,'), 'drill CSV follows the sorted order and carries the WBS');
  }
  // 6. excessive lags
  {
    ok(DEFAULT_THRESHOLDS.lagWd === 5 && THRESHOLD_ROWS.some(t => t.key === 'lagWd'), 'lagWd default is 5 wd and is an editable threshold');
    const p = mk([['S', 0, ''], ['A', 2, 'S+7'], ['B', 2, 'A+5'], ['C', 2, 'B+3'], ['D', 2, 'C+9', { status: 'Complete' }], ['Z', 0, 'D']]);
    const s = rowsOf(p), l5 = longLags(s), l3 = longLags(s, 3);
    ok(l5.n === 1 && l5.ids.join() === 'A' && l3.n === 2 && l3.ids.join() === 'A,B' && longLags(s, 0).n === 3, 'long lags: > 5 wd by default (A+7), a lower limit finds more; a lag into finished work is out');
    ok(thresholdSetText({ lagWd: 8 }).includes('#3 Excessive lag limit 8 wd'), 'a changed lag limit shows as a project override');
  }
  // 7. standards and starter presets
  {
    ok(LIBRARY.every(m => STANDARDS.includes(m.std)) && STANDARDS.join() === 'DCMA,GAO,AACE,NASA,DECM,DOE,contract', 'every one of the 44 library metrics names a standard');
    const fe = validateFields({ ...libraryByCode.get('LG1'), std: 'ISO' });
    ok(fe.length === 1 && fe[0].field === 'std' && validateFields({ ...libraryByCode.get('LG1'), std: 'DOE' }).length === 0 && validateFields({ ...libraryByCode.get('LG1'), std: undefined }).length === 0, 'validation names a std outside the list; none is allowed');
    ok(STARTER_NOTE === 'starter — verify against contract' && ['DOE', 'NASA'].every(k => PRESETS[k].starter && PRESETS[k].note === STARTER_NOTE) && !PRESETS.DCMA.note, 'DOE and NASA are labelled starter — verify against contract');
    const s = rowsOf(buildConstruction());
    for (const k of ['DOE', 'NASA']) {
      const sc = presetScheme(k), run = runScheme(sc, s);
      ok(sc.metrics.every(m => libraryByCode.has(m.code)) && run.composite != null && importScheme(exportScheme(sc)).metrics.length === sc.metrics.length, k + ' starter: every code is in the library, it scores, and round-trips as JSON');
    }
    let cpliWhy = evaluate(libraryByCode.get('CP2'), rowsOf(mk([['A', 2, ''], ['B', 2, 'A']]))).why;
    ok(/contract finish date/.test(cpliWhy) && /contract finish date/.test(cpliMissing(rowsOf(mk([['A', 2, '']])))) && runDcma14(rowsOf(mk([['A', 2, '']]))).rows.find(r => r.no === 13).over.includes('no baseline finish'), 'CPLI n/c names what is missing: the contract finish date (library CP2), the baseline finish (strict #13)');
  }
  // 4. scorecard categories, file facts, trend
  {
    const p = buildConstruction(), s = rowsOf(p);
    const flat = [...new Set(PRD_GROUPS.flatMap(g => g.cats))];
    ok(flat.length === CATEGORIES.length && CATEGORIES.every(c => flat.includes(c)) && PRD_GROUPS.map(g => g.name).join() === 'Logic,Resources,Dates,Baseline,Progress', 'the five PRD groups cover the nine shipped categories exactly once');
    for (const [label, scheme] of [['scheme', presetScheme('VALIDATION')], ['DCMA headline', null]]) {
      const m = buildScorecard(s, { meta: { dataDate: 'x' }, startDate: '2024-07-15', scheme });
      const total = m.groups.reduce((a, g) => a + g.cards.length, 0);
      ok(total === m.cards.length && m.groups.every(g => CATEGORIES.includes(g.cat) && g.prd) && m.groups.every(g => g.score == null || (g.score >= 0 && g.score <= 100)), label + ': every card sits in one of the nine categories with a sub-score (' + m.groups.map(g => g.cat + ' ' + (g.score == null ? '—' : g.score.toFixed(0))).join(', ') + ')');
      if (scheme) {
        const run = runScheme(scheme, s), g = m.groups.find(x => x.cat === 'Logic'), want = composite(run.rows.filter(r => r.def.cat === 'Logic')).composite;
        ok(g && Math.abs(g.score - want) < 1e-9, 'sub-score = the composite rule over that category\'s rows (Logic ' + g.score.toFixed(1) + ')');
      }
    }
    ok(groupCards([{ cat: 'Float', result: 'pass', weight: 2 }, { cat: 'Float', result: 'fail', weight: 2 }, { cat: 'Float', result: 'n/c', weight: 9 }, { cat: 'Logic', result: 'warn', weight: 1 }]).map(g => g.cat + ':' + g.score).join() === 'Logic:50,Float:50', 'sub-score: weighted pass 1, warn ½, fail 0; n/c left out; categories in library order');
    ok(xerVersionOf({ meta: { xerVersion: '19.12' } }, null) === '19.12' && xerVersionOf({}, 'ERMHDR\t8.4\t2024-01-01\tProject\n%T\tX') === '8.4' && xerVersionOf({}, null) === 'n/a' && xerVersionOf(null, '') === 'n/a', 'P6 export version: parsed header, else the ERMHDR line, else n/a');
    const f = buildScorecard(s, { meta: {}, startDate: '2024-07-15', xerVersion: '19.12' }).facts.find(x => x[0] === 'P6 export'), f2 = buildScorecard(s, { meta: {}, startDate: '2024-07-15' }).facts.find(x => x[0] === 'P6 export');
    ok(f && f[1] === '19.12' && f2 && f2[1] === 'n/a', 'scorecard file facts show the P6 export version, n/a when unknown');
    const md = scorecardMarkdown(buildScorecard(s, { meta: {}, startDate: '2024-07-15', scheme: presetScheme('VALIDATION') }), { name: 'X' });
    ok(md.includes('## By category (sub-score)') && md.includes('| Logic | Logic |'), 'Markdown scorecard has the by-category table');
    // trend: the same scoring the portfolio uses
    const p1 = buildConstruction(), p2 = buildConstruction(); p2.activities[4].preds = []; p2.activities[7].preds = []; // 2 / 30 open starts: over the strict DCMA 14 5 %
    const tr2 = scoreTrend(E, [{ key: 'a', label: 'Update 1', project: p1, startDate: '2024-07-15' }, { key: 'b', label: 'Update 2', project: p2, startDate: '2024-07-15' }, { key: 'c', label: 'broken', project: null }]);
    const row = portfolioRow(E, { id: 'p1', code: 'P1', name: 'x', kind: 'my', updated_at: '2026-01-01' }, [{ cutoff: { id: 'a', label: 'Update 1', cutoff_date: '2026-01-01' }, project: p1, startDate: '2024-07-15' }, { cutoff: { id: 'b', label: 'Update 2', cutoff_date: '2026-01-08' }, project: p2, startDate: '2024-07-15' }], null);
    ok(tr2.length === 2 && tr2.map(t => t.score).join() === row.trend.join() && tr2[0].score !== tr2[1].score, 'score trend = the portfolio trend column (' + tr2.map(t => t.score).join(' → ') + '); an unsolvable version is skipped');
    const sp = sparkline(tr2, 100, 30);
    ok(sp && sp.dots.length === 2 && sp.delta === tr2[1].score - tr2[0].score && sparkline([{ score: 50, label: 'a' }]) === null, 'sparkline needs two versions');
  }
  // 5. float diagnostics
  {
    const fake = vals => ({ cpm: {}, acts: vals.map((v, i) => ({ id: 'N' + i, name: 'n' + i, wbs: 'W', incomplete: true, loe: false, tfWd: v })) });
    const g = negativeFloatGroups(fake([-1, -5, -6, -20, -21, -40, 0, 3, -0.5]));
    ok(g.total === 7 && g.groups.map(x => x.n).join() === '3,2,2' && g.worst === -40 && g.groups[2].rows[0].tfWd === -40 && NEG_GROUPS.length === 3, 'negative float groups: −1…−5, −6…−20, < −20 (boundaries −5/−6 and −20/−21), worst first');
    ok(negativeFloatGroups({ cpm: null, acts: [] }).total === 0 && negativeFloatGroups(fake([2, 0])).total === 0, 'no negative float: empty groups');
    const p = mk([['S', 0, ''], ['A', 5, 'S'], ['B', 5, 'A', { cstr: { type: 'FNLT', day: 6 } }], ['C', 5, 'B'], ['Z', 0, 'C']]);
    const s = rowsOf(p), cf = constraintFloat(s), r = cf.rows.find(x => x.id === 'B');
    ok(cf.total === 1 && r && r.types === 'FNLT' && r.tfWd < 0 && r.relaxedWd >= 0 && r.gainWd === r.relaxedWd - r.tfWd && r.gainWd > 0 && !cf.capped, 'constraint analysis: FNLT on B gives TF ' + (r && r.tfWd) + ', relaxed ' + (r && r.relaxedWd));
    ok(p.activities.find(a => a.id === 'B').cstr.type === 'FNLT', 'relaxing re-solves a copy; the project keeps its constraint');
    const capped = constraintFloat(s, { cap: 0 });
    ok(capped.capped && capped.rows[0].relaxedWd === null && capped.rows[0].tfWd === r.tfWd, 'over the cap the relaxed TF is not computed and the result says it was capped');
    ok(constraintFloat(rowsOf(mk([['A', 2, ''], ['B', 2, 'A']]))).total === 0, 'no hard constraints: empty analysis');
  }
  // 9. float heat map colours
  {
    const r = floatGradientRule();
    ok(r.kind === 'range' && r.field === 'tf' && r.bands.length === FLOAT_GRADIENT.length && legendOf(presetRule('float')).length === 7, 'float preset: 7 bands in the legend');
    ok(colorOf(r, -3) === '#8E1B1B' && colorOf(r, 0) === '#C2410C' && colorOf(r, 4) === '#E8832B' && colorOf(r, 12) === '#8DB04A' && colorOf(r, 60) === '#3E7CB1', 'float preset: negative deep red, zero red, small amber, mid green-yellow, large blue');
    const e = floatGradientRule({ edges: [3, 15] });
    ok(e.bands.length === 5 && colorOf(e, 2) === colorOf(e, 3) && colorOf(e, 3) !== colorOf(e, 4) && legendOf(e)[2].label === 'TF ≤ 3 d', 'float preset: edges configure the bands');
    const c = floatGradientRule({ bands: [{ max: 0, color: '#111111', label: 'neg' }, { max: null, color: '#eeeeee', label: 'ok' }] });
    ok(colorOf(c, -1) === '#111111' && colorOf(c, 9999) === '#eeeeee' && colorOf(JSON.parse(JSON.stringify(r)), 60) === '#3E7CB1', 'float preset: custom bands, and Infinity survives a JSON round trip');
    ok(ruleFor({ colorPreset: 'none', colorRules: floatGradientRule() }).bands.length === 7 && presetRule('criticality').bands.length === 4, 'a saved float rule is used by ruleFor; criticality is unchanged');
  }
}

if (sec('WP1 quality screens: drill WBS and sort, scorecard groups, float panels, metric standards', 'dcma', 'metrics', 'scorecard')) {
  const many = mk(Array.from({ length: 3 }, (_, i) => ['M' + i, 2, '', { wbs: 'W / ' + i }]));
  const q = render('quality', ctxOf('quality', many, { an: { quality: { openRow: 1 } } }));
  ok(['id', 'name', 'wbs', 'cal', 'ef', 'lf', 'value'].every(k => q.includes('data-testid="dcma-drill-sort-' + k + '"')) && /aria-sort="none"/.test(q), 'Quality drill-down: every column header is a sort button');
  ok(/>WBS</.test(q.slice(q.indexOf('data-testid="dcma-drill-head"'))) && q.includes('>W / 0<'), 'Quality drill-down: WBS column header and values');
  const rp = buildConstruction(), rq = render('quality', ctxOf('quality', rp));
  ok(rq.includes('data-testid="guard-long-lags"') && rq.includes('Long lags') && rq.includes('data-testid="negfloat-panel"') && rq.includes('data-testid="constraint-float-panel"'), 'Quality: long-lag card, negative-float panel and constraint panel render');
  const cp = mk([['S', 0, ''], ['A', 5, 'S'], ['B', 5, 'A', { cstr: { type: 'FNLT', day: 6 } }], ['C', 5, 'B'], ['Z', 0, 'C']]);
  const cq = render('quality', ctxOf('quality', cp));
  ok(cq.includes('data-testid="negfloat-group-g1"') && cq.includes('data-testid="constraint-float-row"') && !cq.includes('data-testid="negfloat-none"'), 'Quality: a constrained project shows its negative-float group and the constraint row');
  ok(render('quality', ctxOf('quality', mk([['A', 2, ''], ['B', 2, 'A']]))).includes('data-testid="negfloat-none"'), 'Quality: no negative float says so');
  const sc = render('scorecard', ctxOf('scorecard', buildConstruction()));
  ok(sc.includes('data-testid="scorecard-group-Logic"') && sc.includes('data-testid="scorecard-group-score-Logic"') && sc.includes('data-testid="scorecard-prd-legend"') && /Dates = Constraints, Float/.test(sc), 'Scorecard: cards grouped by category with sub-scores and the PRD legend');
  ok(sc.includes('data-testid="scorecard-trend"') && sc.includes('data-testid="scorecard-trend-none"') && sc.includes('P6 export'), 'Scorecard: trend area (needs two saved versions) and the P6 export fact');
  {
    const t1 = buildConstruction(), t2 = buildConstruction(); t2.activities[4].preds = [];
    M.primeRevisions(t2, [{ key: 'a', label: 'Update 1', project: t1, startDate: '2024-07-15' }, { key: 'b', label: 'Update 2', project: t2, startDate: '2024-07-15' }]);
    const tq = render('scorecard', ctxOf('scorecard', t2));
    ok(tq.includes('data-testid="scorecard-trend-line"') && !tq.includes('scorecard-trend-none') && /2<!-- -->? saved versions|2 saved versions/.test(tq) && tq.includes('<polyline'), 'Scorecard: two saved versions draw the score trend line');
  }
  const mt = render('metrics', ctxOf('metrics', buildConstruction(), { an: { quality: { scheme: presetScheme('DOE') } } }));
  ok(mt.includes('data-testid="metric-preset-note"') && mt.includes('starter — verify against contract') && mt.includes('data-testid="metric-std"') && mt.includes('data-testid="metric-preset-NASA"'), 'Metrics: starter preset note, standard chip and the NASA / DOE presets');
}

if (sec('G34 ALICE schedule quality', 'metrics')) {
  const Q = await import('../src/analysis/quality/metrics.ts');
  const preset = Q.PRESETS && Q.PRESETS.ALICE;
  ok(!!preset && preset.metrics.length === 13, 'ALICE preset lists M01–M13');
  if (preset) {
    const weights = preset.metrics.reduce((s, m) => s + m.weight, 0);
    ok(weights === 100, 'ALICE weights sum to 100 (' + weights + ')');
    const by = Object.fromEntries(preset.metrics.map(m => [m.code, m.weight]));
    ok(by.M01 === 12 && by.M02 === 5 && by.M03 === 6 && by.M04 === 6 && by.M05 === 5 && by.M06 === 9 && by.M07 === 7, 'logic integrity weights 12+5+6+6+5+9+7');
    ok(by.M08 === 12 && by.M09 === 10 && by.M10 === 9 && by.M11 === 4 && by.M12 === 6 && by.M13 === 9, 'float 12+10+9+4 and duration 6+9');
    const catW = {};
    for (const m of preset.metrics) {
      const d = Q.defOf(m, preset.custom);
      catW[d.cat] = (catW[d.cat] || 0) + m.weight;
    }
    ok(catW['Logic integrity'] === 50 && catW['Critical path and float'] === 35 && catW['Duration and progress'] === 15, 'three category weights 50 / 35 / 15');
    ok(Q.ALICE_MAP.M01 === 'LG1' && Q.ALICE_MAP.M02 === 'LG2' && Q.ALICE_MAP.M03 === 'LG3' && Q.ALICE_MAP.M04 === 'LG4+LG5' && Q.ALICE_MAP.M05 === 'CN1+CN3' && Q.ALICE_MAP.M07 === 'CN4' && Q.ALICE_MAP.M08 === 'FL1' && Q.ALICE_MAP.M09 === 'FL2' && Q.ALICE_MAP.M12 === 'DU1' && Q.ALICE_MAP.M13 === 'PR3' && Q.ALICE_MAP.M06 === 'new' && Q.ALICE_MAP.M10 === 'new' && Q.ALICE_MAP.M11 === 'new', 'M01–M13 map onto the library checks');
    ok(Q.aliceBand(80) === 'reliable' && Q.aliceBand(79.9) === 'limited' && Q.aliceBand(60) === 'limited' && Q.aliceBand(59.9) === 'unreliable', 'band edges 80 / 79.9 / 60 / 59.9');
    const rt = Q.importScheme(Q.exportScheme(Q.presetScheme('ALICE')));
    ok(rt.metrics.length === 13 && rt.custom.length === 13, 'ALICE scheme round-trips as JSON');
    const chain = (n, lastExtra) => {
      const rows = [['S', 0, '']]; let prev = 'S';
      for (let i = 1; i <= n; i++) { const id = 'A' + String(i).padStart(2, '0'); rows.push([id, 5, prev]); prev = id; }
      rows.push(['Z', 0, prev, lastExtra]);
      return mk(rows);
    };
    const brokenP = mk([['AA', 1, ''], ['BB', 1, 'AA'], ['CC', 10, ''], ['ZZ', 0, 'BB,CC']]);
    const brokenS = scheduleOf(brokenP, solveCPM(brokenP));
    const broken = Q.runScheme(Q.presetScheme('ALICE'), brokenS);
    const m10 = broken.rows.find(r => r.def.code === 'M10');
    ok(m10 && m10.result === 'fail' && broken.composite === 0, 'a broken critical chain scores 0 (M10 ' + (m10 && m10.result) + ', score ' + broken.composite + ')');
    const negP = chain(20, { cstr: { type: 'FNLT', day: 6 } });
    const negS = scheduleOf(negP, solveCPM(negP));
    const neg = Q.runScheme(Q.presetScheme('ALICE'), negS);
    const m09 = neg.rows.find(r => r.def.code === 'M09');
    const others = neg.rows.filter(r => r.def.code !== 'M09').map(r => r.def.code + ':' + r.result).join(' ');
    ok(m09 && m09.result === 'fail' && m09.ids.includes('Z') && neg.rows.every(r => r.def.code === 'M09' || r.result === 'pass'), 'only M09 fails on one constrained finish (' + others + ')');
    const expect = (100 * 90) / (90 + 10 * Q.ALICE_SEVERITY);
    ok(Q.ALICE_SEVERITY > 1 && neg.composite < 90 && Math.abs(neg.composite - expect) < 1e-9, 'one negative-float activity drops the score by more than its 10-point weight (' + neg.composite + ', severity ' + Q.ALICE_SEVERITY + ')');
    const sheets = Q.aliceIssueSheets(neg, negS);
    ok(sheets.length === 14 && sheets[0].name === 'Summary' && sheets[9].name.startsWith('M09'), 'export has a summary plus one sheet per metric');
    const files = unzipSync(writeXlsx(sheets));
    const wb = strFromU8(files['xl/workbook.xml']);
    const xml = Object.keys(files).filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).map(n => strFromU8(files[n])).join('\n');
    ok((wb.match(/<sheet /g) || []).length === 14 && xml.includes('>Z<'), 'workbook has 14 sheets and the flagged id Z');
    const { tr, setLocale, loadTable } = await import('../src/i18n/index.ts');
    await import('../src/views/analysis/quality/aliceStrings.ts');
    ok(tr('quality.alice_band_reliable') === 'Reliable' && tr('quality.alice_m06_tip').includes('ASSUMED:') && tr('quality.alice_m09_tip').includes('ASSUMED:') && tr('quality.alice_m11_tip').includes('ASSUMED:') && tr('quality.alice_m13_tip').includes('ASSUMED:'), 'English band and ASSUMED tooltips');
    await loadTable('id'); setLocale('id');
    const idOk = tr('quality.alice_band_reliable') === 'Andal' && tr('quality.alice_band_limited') === 'Terbatas' && tr('quality.alice_band_unreliable') === 'Tidak andal' && tr('quality.alice_m01_fix') !== 'quality.alice_m01_fix';
    setLocale('en');
    ok(idOk, 'Indonesian band labels and a fix sentence');
    const html = render('metrics', ctxOf('metrics', brokenP, { an: { quality: { scheme: Q.presetScheme('ALICE') } } }));
    ok(!html.startsWith('THROW') && html.includes('data-testid="alice-export-issues"') && html.includes('data-testid="alice-band"') && html.includes('Unreliable') && html.includes('data-testid="alice-fixes"') && html.includes('ASSUMED:'), 'screen shows the band, the fix text, the assumed tooltip and Export all issues' + (html.startsWith('THROW') ? ' ' + html.slice(0, 300) : ''));
  }
}

// UX-009: definition copy is plain English for the reader, never pseudo-code tokens: "links with a positive lag",
// never "count(lag > 0)". Locked glossary terms (Data Date, LOE, MSO/MFO, FS/SS/FF/SF, BCWP/ACWP, wd) stay locked.
if (sec('UX-009 metric copy is plain English, never pseudo-code tokens', 'metrics', 'dcma')) {
  const TOKEN_SHAPE = /count\(|\+ ms\b|\b[a-z]{2,}_[a-z]+|[<>]=?\s*\d/; // function-call shapes, old joiners, filter-field leaks
  const allDefs = [...LIBRARY, ...EXTRAS_DEFS, ...Object.values(PRESETS).flatMap((p) => p.metrics || []), ...(PRESETS.VALIDATION.custom || [])];
  ok(allDefs.length >= LIBRARY.length + EXTRAS_DEFS.length, 'every shipped definition pool is covered');
  ok(allDefs.every((d) => !TOKEN_SHAPE.test(String(d.formula || ''))), 'no definition formula prints a pseudo-code token', allDefs.filter((d) => TOKEN_SHAPE.test(String(d.formula || ''))).map((d) => d.code).join(','));
  const lib = (code) => libraryByCode.get(code);
  ok(lib('LG3').formula === 'links with a positive lag ÷ links with an incomplete successor', 'LG3 reads as prose, not count(lag > 0)', lib('LG3').formula);
  ok(lib('LG1').formula === 'activities missing a predecessor or successor ÷ incomplete tasks and milestones', 'LG1 spells its numerator and denominator out');
  ok(/exceeds 44 wd/.test(lib('FL1').formula) && /exceeds 44 wd/.test(lib('DU1').formula), 'float and duration thresholds are stated in words, not operators', lib('FL1').formula + ' | ' + lib('DU1').formula);
  ok(lib('PR2').formula === 'tasks finished ÷ tasks due by the data date', 'PR2 (BEI) quotes the baseline rule in prose');
  ok(/^\(BCWP − ACWP\) ÷ BCWP$/.test(lib('RC3').formula), 'RC3 keeps its earned-value sentence (BCWP − ACWP) ÷ BCWP');
  ok(EXTRAS_DEFS.find((d) => d.code === 'EX4').formula === 'activities with work but no crew demand ÷ incomplete tasks and milestones · warn only', 'the extras group follows the same prose rule');
  // The demo fixture screens (F08/F09/F10 mock surfaces) print the same conversion: prose denominators, never tokens.
  ok(DEMO_QUALITY.rows.every((r) => !TOKEN_SHAPE.test(String(r.over || ''))), 'demo quality rows carry prose denominators');
  ok(DEMO_QUALITY.rows.find((r) => r.no === 13).over.includes('critical path length plus finish float'), 'demo CPLI row quotes the converted prose');
  ok(DEMO_QUALITY.rows.find((r) => r.no === 14).over === 'tasks finished ÷ tasks due by the data date', 'demo BEI row quotes the converted prose');
  // Behavioural close: the consumer surfaces that render def.formula (submittal findings, scorecard cards, DCMA chat answers)
  // can now only emit prose, checked on a real run where all 14 checks compute (baseline threads through).
  const dp = buildConstruction();
  const cpmB = solveCPM(dp);
  dp.dataDate = Math.round(cpmB.makespan / 3);
  dp.activities.forEach((a, i) => {
    a.blStart = cpmB.ES[a.id]; a.blFinish = cpmB.EF[a.id] - (i % 4 === 0 ? 3 : 0);
    if (cpmB.EF[a.id] <= dp.dataDate && i % 5) { a.status = 'Complete'; a.actStart = cpmB.ES[a.id]; a.actFinish = cpmB.EF[a.id]; }
  });
  dp.deadlineWd = 400;
  const runD = runScheme(presetScheme('DCMA'), scheduleOf(dp, solveCPM(dp)));
  const fnd = schemeFindings(runD);
  const msgs = fnd.map((f) => f.message || '');
  ok(fnd.length >= 14 && fnd.length === runD.rows.filter((r) => ['pass', 'warn', 'fail'].includes(r.result)).length
    && msgs.every((m) => !TOKEN_SHAPE.test(m)), 'every submittal finding message is prose, never a filter expression', msgs.filter((m) => TOKEN_SHAPE.test(m)).join(' | '));
  const lagsMsg = schemeFindings(runD).find((f) => f.id === 'dcma-lag-presence');
  ok(lagsMsg && lagsMsg.message === 'links with a positive lag ÷ links with an incomplete successor', 'the Lags gate line quotes the converted prose');
  const d14 = runDcma14(scheduleOf(dp, solveCPM(dp)));
  ok(d14.rows.every((r) => !TOKEN_SHAPE.test(String(r.over || ''))), 'the DCMA 14 table prints prose denominators');
  ok(d14.rows.find((r) => r.no === 14).over === 'tasks finished ÷ tasks due by the data date', 'check #14 (BEI) names its denominator in prose');
  ok(d14.rows.find((r) => r.no === 13).over === 'critical path length plus finish float ÷ critical path length', 'check #13 (CPLI) names its ratio in prose');
}

if (sec('engine invariants', 'guards', 'metrics', 'scorecard', 'cleanse')) {
  const opt = E.createOptimizer(E.buildJ30(), { objective: 'time', seed: 12, iters: 20000 });
  while (opt.iter < opt.total) opt.step();
  ok(opt.best.res.makespan === 43, 'j30 search still hits the optimum 43');
  const sm = readFileSync(join(here, '../public/uploads/j12051_2.sm'), 'utf8');
  const bo = JSON.parse(readFileSync(join(here, '../public/best-order-227.json'), 'utf8'));
  const jp = E.buildFromSMText(sm, 'j12051_2.sm');
  const res = E.airl(jp, bo.order);
  ok(res.ok && res.makespan === 227 && E.auditSchedule(jp, res).ok, 'j12051_2 stored order still replays at 227 d');
  const diff = engineDiffOutsideFloatFix(); // HEAD vs working tree, apart from the sanctioned float-in-working-days lines (scripts/engineGuard.mjs)
  ok(diff === '' || diff === null, 'src/engine/engine.js has no uncommitted edits' + (diff === null ? ' (git not available, skipped)' : ''));
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
