// npm run test:reports — report pack on the Riverside Depot and j301_1 datasets: source stamps, empty categories,
// missing-analysis sections and the .zip manifest. Usage: node scripts/test-reports.mjs
import * as E from '../src/engine/engine.js';
import { unzipSync, strFromU8 } from 'fflate';
import { facts, traced, narrative, stamp, buildReport, metricWorkbook, PACKS, simFacts } from '../src/analysis/reports/pack.ts';
import { CATEGORIES as METRIC_CATEGORIES } from '../src/analysis/quality/metrics.ts';
import { runDcma14 } from '../src/analysis/quality/dcma14.ts';
import { scheduleOf } from '../src/analysis/quality/schedule.ts';
import { GENERIC_TEMPLATE, resolveTemplate, templateStore, templateOf, checkTemplate, withCover } from '../src/analysis/reports/cover.ts';
import { createStore } from '../src/projects/store.ts';
import { createServer } from 'node:http';
import { openDb } from '../../server/db/migrate.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';
import { createPdfRenderer, launchChromium, pdfRoutes, chromiumCandidates } from '../../server/pdf.mjs';
import { auditReport } from '../src/analysis/reports/audit.ts';
import { sourceBlock, buildPack, MANIFEST_SCHEMA } from '../src/analysis/reports/manifest.ts';
import { collectFindings, MODULES } from '../src/analysis/reports/collect.ts';
import { rewriteNarrative, findingsOf, REWRITE_SYSTEM } from '../src/analysis/reports/rewrite.ts';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const now = new Date(2026, 8, 29, 10, 12).getTime();
const emptyStore = { loadRecords: () => [] };

for (const [label, code, project] of [['Riverside Depot', 'RIV30', E.datasets.construction()], ['j301_1', 'J301', E.buildJ30()]]) {
  console.log(label);
  const START = '2024-07-01', meta = { name: label, rev: 'rev 01', dataDate: '01/07/2024 08:00', startDate: START };
  const before = JSON.stringify(project);
  const F = facts(E, project, START, null);
  ok(F.ok, 'facts solve');
  const collected = collectFindings(emptyStore, 'v1', { rev: meta.rev, startDate: START });
  const nar = narrative(project, meta, F, null, collected);
  const x = { project, meta, F, sim: null, nar, rows: traced(project, F, null), st: stamp(meta, { state: 'passed', mismatches: 0 }, now), base: code.toLowerCase(),
    block: (ids) => sourceBlock({ projectCode: code, meta, parity: { state: 'passed' }, activityIds: ids, now }) };

  // source stamps
  for (const k of ['exec', 'dcma']) {
    const r = buildReport(k, x), body = r.data.split('<body>')[1];
    ok(r.ok && /^\s*<table class="source"/.test(body) && body.includes(`<td>${code}</td>`) && body.includes('<td>rev 01</td>') && body.includes('<td>Passed</td>') && body.includes('<td>29/09/2026 10:12</td>'), `${k}: source block opens the page with project, revision, parity and time`);
  }
  const wb = unzipSync(buildReport('workbook', x).data), s1 = strFromU8(wb['xl/worksheets/sheet1.xml']);
  ok(/rev 01/.test(s1) && /01\/07\/2024/.test(s1) && /Passed/.test(s1) && s1.includes(code) && /Activity IDs/.test(s1), 'workbook: first sheet opens with the source block (project code, revision, data date, parity, activity IDs)');

  // empty categories: every category sheet exists with its header even when no check lands there
  const sheets = Object.keys(wb).filter(k => /worksheets\/sheet\d+\.xml$/.test(k));
  ok(sheets.length === 12 && sheets.every(k => /Metric|Project|ID|Check/.test(strFromU8(wb[k]))), 'workbook: summary + nine metric category sheets + validation checks + activities, each with a header row');

  // missing-analysis sections
  ok(collected.found.length === 0 && collected.missing.join() === MODULES.join(), 'collector lists every module as missing when nothing is saved');
  ok(nar.sections.map(s => s.label).join() === 'Quality,Progress and slip,Risk,Benchmark' && nar.sections.every(s => s.lines.length), 'narrative keeps all four sections, none empty');
  ok(nar.sections.find(s => s.label === 'Risk').lines[0].cite === 'Risk · not run' && nar.sections.find(s => s.label === 'Benchmark').lines[0].cite === 'Benchmark · not run' && /slip is not measured/.test(nar.sections[1].lines.at(-1).text), 'missing analyses say "not run" instead of inventing figures');

  // zip manifest
  const pk = buildPack(['exec', 'workbook', 'dcma', 'risk', 'forensic'], x);
  const z = unzipSync(pk.data), man = JSON.parse(strFromU8(z['manifest.json']));
  ok(man.schema === MANIFEST_SCHEMA && man.revision === 'rev 01' && man.parity === 'Passed', 'manifest: schema, revision and parity');
  ok(man.files.filter(f => f.ok).every(f => z[f.name]) && Object.keys(z).length === 4, 'every built file is in the zip beside manifest.json');
  ok(pk.failed.join() === 'risk,forensic' && man.files.filter(f => !f.ok).every(f => f.error && f.name === null), 'failed reports named with their reason');
  ok(JSON.stringify(project) === before, 'the project is unchanged');
}

// F38 Rewrite with model: wording only. A finding that loses or gains a figure keeps its drafted text; citations never change.
{
  const project = E.datasets.construction(), START = '2024-07-01', meta = { name: 'Riverside Depot', rev: 'rev 01', dataDate: '01/07/2024 08:00', startDate: START };
  const nar = narrative(project, meta, facts(E, project, START, null), null, null);
  const fs = findingsOf(nar);
  console.log('Rewrite with model');
  const reply = JSON.stringify(fs.map((f, i) => ({ id: f.id, text: i === 0 ? 'Bad: ' + f.text + ' Also 999 wd.' : i === 1 ? 'Reworded: ' + f.text : f.text })));
  let sent = null;
  const r = await rewriteNarrative(nar, async (system, messages) => { sent = { system, messages }; return { text: '```json' + String.fromCharCode(10) + reply + String.fromCharCode(10) + '```' }; });
  ok(sent.system === REWRITE_SYSTEM && JSON.parse(sent.messages[0].content.split(String.fromCharCode(10))[1]).length === fs.length, 'the model gets every finding with its source citation');
  ok(r.changed.join() === 'f2' && r.kept.includes('f1'), 'a rewrite that adds a figure is refused; a pure rewording is taken');
  ok(findingsOf(r.nar).every((f, i) => f.cite === fs[i].cite && f.section === fs[i].section), 'every citation and section is unchanged');
  ok(r.nar.sections[0].lines[1].text.startsWith('Reworded: '), 'the reworded sentence is in place');
  ok(JSON.stringify(nar).includes('Reworded') === false, 'the drafted narrative is not mutated');
  let err = null; try { await rewriteNarrative(nar, async () => 'no list here'); } catch (e) { err = e.message; }
  ok(/list of findings/.test(err), 'a reply without JSON is an error, the draft stays');
  err = null; try { await rewriteNarrative(nar, null); } catch (e) { err = e.message; }
  ok(/No model/.test(err), 'no connected model is an error');
}

// Print to PDF: paged A4 output. Static checks always run; the headless print runs when a Chromium is installed.
{
  console.log('Print CSS');
  const project = E.datasets.construction(), START = '2024-07-01', meta = { name: 'Riverside Depot', rev: 'rev 01', dataDate: '01/07/2024 08:00', startDate: START };
  const F = facts(E, project, START, null), nar = narrative(project, meta, F, null, null);
  const mk = (n) => ({ project, meta, F, sim: null, nar, rows: Array.from({ length: n }, () => traced(project, F, null)).flat(), st: stamp(meta, { state: 'passed', mismatches: 0 }, now), base: 'riv30', block: (ids) => sourceBlock({ projectCode: 'RIV30', meta, parity: { state: 'passed' }, activityIds: ids, now }) });
  const short = buildReport('exec', mk(1)).data, long = buildReport('exec', mk(6)).data;
  ok(/@bottom-left\{content:"rev 01 · DD 01\/07\/2024 08:00 · parity/.test(long) && /@bottom-right\{content:"Page " counter\(page\) " of " counter\(pages\)/.test(long), 'the revision line and "Page n of m" print in the page margin');
  ok(!/position:\s*fixed/.test(long) && /footer\{display:none\}/.test(long), 'no fixed footer that runs over the last rows; the in-page footer is screen only');
  ok(/<table><thead><tr><th>ID<\/th>/.test(long) && /thead\{display:table-header-group\}/.test(long) && /tr\{break-inside:avoid\}/.test(long), 'the activity table has a head that repeats on each printed page and rows are kept whole');
  let browser = null; try { browser = await launchChromium(); } catch { /* no browser installed: static checks only */ }
  if (!browser) console.log('  - headless print skipped: no Chromium');
  else {
    const pdf = async (h) => { const pg = await browser.newPage(); await pg.setContent(h); const b = await pg.pdf({ preferCSSPageSize: true }); await pg.close(); return Buffer.from(b).toString('latin1'); };
    const pages = (s) => (s.match(/\/Type\s*\/Page[^s]/g) || []).length;
    const a = await pdf(short), b = await pdf(long);
    ok(pages(a) === 1 && pages(b) >= 2, `headless print: a short report is ${pages(a)} A4 page, the long one ${pages(b)}`);
    await browser.close();
  }
}


// ---------------------------------------------------------------------------------------------------------------
console.log('US-RP02 activity-level workbook');
{
  const project = E.datasets.construction(), START = '2024-07-01', meta = { name: 'Riverside Depot', rev: 'rev 01', dataDate: '01/07/2024 08:00', startDate: START };
  const F = facts(E, project, START, null), st = stamp(meta, { state: 'passed', mismatches: 0 }, now);
  const wbk = unzipSync(buildReport('workbook', { project, meta, F, st, base: 'riv', block: (ids) => sourceBlock({ projectCode: 'RIV30', meta, parity: { state: 'passed' }, activityIds: ids, now }) }).data);
  const wbx = strFromU8(wbk['xl/workbook.xml']), names = [...wbx.matchAll(/<sheet name="([^"]+)"/g)].map(m => m[1].replace(/&amp;/g, '&'));
  ok(names[0] === 'Summary' && METRIC_CATEGORIES.length === 9 && METRIC_CATEGORIES.every((c, i) => names[1 + i] === c), 'sheet 1 is the Summary, then one sheet per library category: ' + names.slice(1, 10).join(' · '));
  const sheet = (i) => strFromU8(wbk['xl/worksheets/sheet' + (i + 1) + '.xml']);
  const cells = (xml) => [...xml.matchAll(/<row r="(\d+)">([\s\S]*?)<\/row>/g)].map(r => [...r[2].matchAll(/<c r="[A-Z]+\d+"[^>]*>(?:<is><t[^>]*>([^<]*)<\/t><\/is>|<v>([^<]*)<\/v>)<\/c>/g)].map(c => (c[1] ?? c[2] ?? '').replace(/&amp;/g, '&')));
  const sum = cells(sheet(0)), pivotAt = sum.findIndex(r => r[0] === 'Category');
  ok(pivotAt > 0 && sum[pivotAt].join() === 'Category,Pass,Warn,Fail,Info,Not computed,Flagged activities' && METRIC_CATEGORIES.every((c, i) => sum[pivotAt + 1 + i][0] === c) && sum[pivotAt + 10][0] === 'All categories', 'Summary pivot: category x pass / warn / fail counts, one row per category and a total');
  const mw = metricWorkbook(project, F);
  ok(mw.pivot.reduce((a, r) => a + r[1] + r[2] + r[3] + r[4] + r[5], 0) === 44, 'the pivot counts every one of the 44 library metrics exactly once');
  const logic = cells(sheet(1));
  ok(logic[0].join() === 'Metric,Metric name,Result,Metric value,Threshold,ID,Name,WBS,Item value,Item result', 'category sheet header: metric, result, value, threshold, then ID, Name, WBS, item value and pass / fail');
  const flagged = mw.categories.flatMap(c => c.rows.slice(1)).filter(r => r[5]);
  ok(flagged.length > 0 && flagged.every(r => r[5] && r[6] && ['pass', 'warn', 'fail', 'info'].includes(r[9])), `${flagged.length} flagged-activity rows, each with ID, Name and a result`);
  const s = scheduleOf(project, F.cpm), byId = new Map(s.acts.map(a => [a.id, a]));
  ok(flagged.every(r => byId.has(r[5]) && byId.get(r[5]).name === r[6] && (byId.get(r[5]).wbs || '') === r[7]), 'the ID, Name and WBS in a row are the activity\'s own');
  ok(mw.categories.every(c => c.rows.length > 1), 'a category with nothing flagged still lists its metrics');
  ok(Object.keys(wbk).includes('[Content_Types].xml') && Object.keys(wbk).includes('xl/workbook.xml') && !/<f>/.test(sheet(1)), 'plain OOXML (inline strings, no macros or formulas): opens in Excel 2016 and later');
}

console.log('US-RP01 Quality & Risk report, cover and template');
{
  const project = E.datasets.construction(), START = '2024-07-01', meta = { name: 'Riverside Depot', rev: 'rev 01', dataDate: '01/07/2024 08:00', startDate: START };
  const F = facts(E, project, START, null), st = stamp(meta, { state: 'passed', mismatches: 0 }, now, false, 'Ana Planner <ana@example.com>');
  const nar = narrative(project, meta, F, null, null);
  const base = { project, meta, F, sim: null, nar, rows: traced(project, F, null), st, base: 'riv', block: (ids) => sourceBlock({ projectCode: 'RIV30', meta, parity: { state: 'passed' }, activityIds: ids, now }) };
  const plain = (h) => h.replace(/<style>[\s\S]*?<\/style>/g, '').replace(/<svg[\s\S]*?<\/svg>/g, ' [svg] ').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/\s+/g, ' ');
  ok(PACKS.some(p => p.key === 'qualityrisk' && /Quality & Risk/.test(p.name)), 'the pack lists the combined Quality & Risk report');
  const q0 = buildReport('qualityrisk', base), t0 = plain(q0.data);
  ok(q0.ok && q0.name === 'riv-quality-risk.html', 'builds without a simulation (one document)');
  ok(['Executive summary', 'DCMA scorecard', 'Quality metrics', 'Risk register summary', 'Monte Carlo output'].every(h => new RegExp('<h2>' + h.replace(/&/g, '&amp;')).test(q0.data) || t0.includes(h)), 'sections: Executive summary, DCMA scorecard, Quality metrics, Risk register summary, Monte Carlo output');
  const d14 = runDcma14(scheduleOf(project, F.cpm));
  ok(/data-scorecard-set="dcma14"/.test(q0.data) && /DCMA 14-point/.test(t0) && /13-check Validation set/.test(t0) && d14.rows.every(r => t0.includes(r.name)), 'the DCMA scorecard is the 14-point set (all 14 rows) and says the pack\'s other reports use the 13-check Validation set');
  ok(/No risk register is saved/.test(t0) && /No simulation has run/.test(t0) && /Risk · not run/.test(t0), 'no register and no simulation: each section says so');
  ok(/by Ana Planner &lt;ana@example.com&gt;/.test(q0.data) && /v1\.1\.0 · generated 29\/09\/2026 10:12 · by Ana/.test(plain(q0.data).replace('Solvarium 1.1.0', 'v1.1.0')) || /Solvarium [\d.]+ · generated 29\/09\/2026 10:12 · by Ana Planner &lt;ana@example\.com&gt;/.test(q0.data), 'footer: SchedMate version, generated date and the author');
  // with a simulation, a register and the charts
  const res = { ok: true, hasCost: true, iterations: 400, seed: 9, tracked: ['A29'], names: { A29: 'Commissioning' }, finish: [Array.from({ length: 400 }, (_, i) => 150 + (i % 40))], cost: Array.from({ length: 400 }, (_, i) => 90 + (i % 40)),
    crit: { A25: 0.8, A29: 0.6 }, durStats: [{ id: 'A25', mean: 10, sd: 3, costCorr: 0.4 }, { id: 'A29', mean: 6, sd: 1, costCorr: 0.1 }], events: [{ id: 'R-01', cruciality: 0.3, prob: 30 }], firedBits: Array.from({ length: 400 }, (_, i) => (i % 3 === 0 ? 1 : 0)), projSdWd: 5, correlation: true, modelled: ['A25', 'A29'], unmodelled: [], stamp: { mode: 'pre', rev: 'rev 01', contract: { contractDate: '2024-12-02', ldDate: '2024-12-09' } },
    wdIdx: Array.from({ length: 400 }, (_, i) => i), det: { EF: { A29: 160 } } };
  const sim = simFacts(res, START, 100, { inputs: { A25: { dist: 'pert' }, A29: { dist: 'tri' } } });
  const register = [{ id: 'R-01', title: 'Late MEP delivery', acts: ['A25'], prob: 60, ml: 12, status: 'accepted', owner: 'MEP lead', mitigation: 'Expedite' }, { id: 'R-02', title: 'Weather loss', acts: ['A25'], prob: 20, ml: 3, status: 'accepted' }, { id: 'R-03', title: 'Old risk', acts: ['A25'], prob: 80, ml: 25, status: 'closed' }];
  const q1 = buildReport('qualityrisk', { ...base, sim, register });
  ok(q1.ok && /<svg[^>]*role="img"[^>]*aria-label="Finish date distribution and S-curve"/.test(q1.data) && /data-series="s-curve"/.test(q1.data) && /Cost distribution and S-curve/.test(q1.data), 'the S-curve and histogram are inline SVG (vector)');
  ok(/Duration tornado/.test(q1.data) && /data-bar="A25 /.test(q1.data) && /Cost tornado/.test(q1.data), 'the tornado is inline SVG');
  const t1 = plain(q1.data);
  ok(/P10 P50 P80 P90/.test(t1) && /P10 cost P50 cost P80 cost P90 cost/.test(t1) && sim.p10 && t1.includes(sim.p10), 'confidence tables: P10, P50, P80, P90 for date and for cost');
  ok(/R-01 Late MEP delivery/.test(t1) && /R-02 Weather loss/.test(t1) && /1 open above score 15/.test(t1) && !/R-03 Old risk/.test(t1), 'risk register summary lists the open risks with their scores and the top-risk count, closed ones left out of the table');
  ok(/Chance of finishing on or before/.test(t1) && /Contract date/.test(t1) && sim.contract.pContract != null, 'the contract-date probability is reported');
  ok(!/<script/i.test(q1.data) && !/https?:\/\//.test(q1.data.replace(/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/g, '')), 'self-contained: no script and no external reference');

  ok(/Solvarium [\d.]+ · generated 29\/09\/2026 10:12 · by Ana Planner &lt;ana@example\.com&gt;/.test(buildReport('schedule', base).data) && /Solvarium [\d.]+ · generated 29\/09\/2026 10:12 · by Ana/.test(buildReport('exec', base).data) && /Solvarium [\d.]+ · generated 29\/09\/2026 10:12 · by Ana/.test(buildReport('dcma', base).data), 'every HTML report footer: SchedMate version, generated date and the author');
  // cover page
  const tpl = { ...GENERIC_TEMPLATE, client: 'OWNERCO', accent: '#7A1F5C', coverNote: 'Weekly update', source: 'project', logo: 'data:image/png;base64,iVBORw0KGgo=' };
  const qc = buildReport('qualityrisk', { ...base, template: tpl, recipient: 'OWNERCO' });
  const cover = (qc.data.match(/<section class="cover"[\s\S]*?<\/section>/) || [''])[0], cb = qc.data.split('<body>')[1];
  ok(cb.trimStart().startsWith('<section class="cover"') && cover.includes('src="data:image/png;base64,iVBORw0KGgo="') && cover.includes('Riverside Depot') && cover.includes('rev 01') && cover.includes('01/07/2024 08:00') && cover.includes('OWNERCO') && cover.includes('29/09/2026 10:12') && cover.includes('Ana Planner') && cover.includes('#7A1F5C') && cover.includes('Weekly update'), 'cover page: logo, project, revision, data date, recipient, generated date, author, accent colour');
  ok(['exec', 'dcma', 'schedule', 'qualityrisk'].every(k => /<section class="cover"/.test(buildReport(k, { ...base, template: tpl, layout: undefined }).data)) && !/<section class="cover"/.test(buildReport('exec', base).data), 'every HTML pack gets the cover when a template applies, none without one');
  ok(withCover('<html><head></head><body>x</body></html>', { title: 'T', project: 'P', accent: 'bad' }).includes('#171717') && withCover('no body', { title: 'T' }) === 'no body', 'a bad accent falls back to the default; a page without a body is returned unchanged');
  // UX-016: on screen the cover sizes itself to its content; only the printed sheet keeps the fixed letterhead
  const covCss = qc.data;
  const mediaBlock = covCss.slice(covCss.indexOf('@media screen{'));
  ok(/\.cover\{[^}]*min-height:240mm/.test(covCss) && /\.cover\{[^}]*justify-content:space-between/.test(covCss) && /img\.logo\{[^}]*margin-bottom:28mm/.test(covCss), 'the printed letterhead is unchanged: fixed full-page height, roomy physical spacing, stamp pinned to the foot');
  ok(mediaBlock.startsWith('@media screen{') && /@media screen\{\.cover\{min-height:0;/.test(mediaBlock) && mediaBlock.includes('.cover .cover-sub{margin:0 0 6mm}') && mediaBlock.includes('.cover .cover-note{margin-top:4mm}') && /\.cover\{min-height:0;padding-bottom:6mm\}/.test(mediaBlock), 'on screen (preview panels and browser tabs) the cover rules compact to the content, so the report body starts above the fold instead of a wall of white space');
  ok(!/min-height:240mm/.test(mediaBlock) && mediaBlock.includes('min-height:0'), 'the screen override never re-declares the fixed page height - only the print sheet keeps it');
}

console.log('US-RP01 template per project and per recipient (stored with the project)');
{
  const store = createStore({ E, fetchText: async () => '' });
  const p = await store.createProject({ name: 'Template test', from_template: 'demo-riv' }).catch(() => null);
  const cid = p && (p.cutoffs || [])[0] && p.cutoffs[0].id;
  if (!cid) console.log('  - template store skipped: no project could be created');
  else {
    const ts = templateStore(store, cid);
    ok(ts.list().length === 0 && resolveTemplate(ts.list(), 'OWNERCO').source === 'generic' && resolveTemplate([], '').name === 'Generic EPCI', 'no template saved: the generic EPCI default');
    const a = ts.save(templateOf({ scope: 'project', client: 'TNS-P3', accent: '#171717' })), b = ts.save(templateOf({ scope: 'recipient', recipient: 'OWNERCO', client: 'OWNERCO', accent: '#7A1F5C', coverNote: 'For OWNERCO' }));
    ok(a.row && b.row && ts.list().length === 2 && ts.get('recipient', ' ownerco ').client === 'OWNERCO', 'a project template and a recipient template are stored as records of the version');
    ok(resolveTemplate(ts.list(), 'OWNERCO').source === 'recipient' && resolveTemplate(ts.list(), 'Other').source === 'project' && resolveTemplate(ts.list(), '').client === 'TNS-P3', 'the recipient\'s template wins, else the project\'s');
    const v2 = await store.saveVersion(cid, { project: E.datasets.construction(), startDate: '2024-07-01', notes: 'next' }).catch(() => null);
    ok(v2 && templateStore(store, v2.id).list().length === 2, 'templates are carried into the next saved version (the project keeps its template)');
    ok(checkTemplate({ scope: 'recipient', recipient: '' }) && checkTemplate({ scope: 'project', accent: 'red' }) && checkTemplate({ scope: 'project', logo: 'data:text/html;base64,AAAA' }) && !checkTemplate({ scope: 'project', accent: '#aabbcc' }), 'bad scope, accent or logo is refused');
    ok(ts.save({ scope: 'project', accent: 'nope' }).error && ts.list().length === 2, 'a refused template is not stored');
  }
}

console.log('Server-side PDF (Integration §4)');
{
  const START = '2024-07-01';
  // a large synthetic project: 3,000 activities on 40 lanes
  const base = E.datasets.construction(), N = 3000, acts = [];
  for (let i = 0; i < N; i++) {
    const lane = i % 40, row = Math.floor(i / 40), preds = [];
    if (row > 0) preds.push({ id: 'S' + String(i - 40).padStart(4, '0'), type: 'FS', lag: 0 });
    if (lane > 0 && row > 0 && i % 7 === 0) preds.push({ id: 'S' + String(i - 41).padStart(4, '0'), type: 'SS', lag: 1 });
    acts.push({ id: 'S' + String(i).padStart(4, '0'), name: 'Task ' + i, dur: 1 + (i * 7) % 12, preds, wbs: 'Area ' + (lane % 8) + ' / Package ' + lane, cal: 'wd5' });
  }
  const big = { ...base, activities: acts, resources: [], horizon: 4000 };
  const meta = { name: 'Synthetic 3000', rev: 'rev 01', dataDate: '01/07/2024 08:00', startDate: START };
  let t0 = Date.now();
  const F = facts(E, big, START, null), st = stamp(meta, { state: 'passed', mismatches: 0 }, now, false, 'Test Author');
  const nar = narrative(big, meta, F, null, null);
  const res = { ok: true, hasCost: true, iterations: 2000, seed: 3, tracked: ['S2999'], names: { S2999: 'Task 2999' }, finish: [Array.from({ length: 2000 }, (_, i) => 300 + (i * 37) % 90)], cost: Array.from({ length: 2000 }, (_, i) => 900 + (i * 13) % 200),
    crit: { S2999: 0.9 }, durStats: Array.from({ length: 30 }, (_, i) => ({ id: 'S' + String(i).padStart(4, '0'), mean: 5, sd: 1 + i / 10, costCorr: 0.1 })), events: [], projSdWd: 12, stamp: { mode: 'pre', rev: 'rev 01' }, wdIdx: [], det: { EF: {} } };
  const sim = simFacts(res, START, 1000, { inputs: {} });
  const x = { project: big, meta, F, sim, nar, rows: traced(big, F, sim), st, base: 'syn', template: GENERIC_TEMPLATE, block: (ids) => sourceBlock({ projectCode: 'SYN', meta, parity: { state: 'passed' }, activityIds: ids, now }) };
  const r = buildReport('qualityrisk', x);
  const build = Date.now() - t0;
  ok(F.ok && r.ok && r.data.length > 20000, `combined report on ${N} activities built in ${build} ms (${Math.round(r.data.length / 1024)} KB of HTML)`);

  let renderer = createPdfRenderer();
  const have = await renderer.available();
  if (!have) console.log('  - server PDF skipped: no Chromium available');
  else {
    try {
      t0 = Date.now();
      const pdf = await renderer.render(r.data);
      const ms = Date.now() - t0 + build, txt = Buffer.from(pdf).toString('latin1');
      ok(Buffer.from(pdf).subarray(0, 5).toString() === '%PDF-' && (txt.match(/\/Type\s*\/Page[^s]/g) || []).length >= 3, `PDF is a real document of ${(txt.match(/\/Type\s*\/Page[^s]/g) || []).length} pages`);
      ok(ms < 30000, `combined report on ${N} activities: build + PDF in ${ms} ms (< 30 s)`);
      // vectors kept: the SVG paths are drawn as vector operators, not a raster image
      const small = await renderer.render('<!doctype html><html><body><svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100"><polyline points="0,90 50,60 100,40 200,5" fill="none" stroke="#171717" stroke-width="2"/><rect x="10" y="10" width="40" height="30" fill="#CFCFCF"/></svg></body></html>');
      const sTxt = Buffer.from(small).toString('latin1');
      ok(!/\/Subtype\s*\/Image/.test(sTxt), 'inline SVG charts stay vectors in the PDF (no raster image object)');
      // no network, no scripts: a request to anywhere is aborted and the page still renders
      const net = await renderer.render('<!doctype html><html><body><p>offline</p><img src="http://127.0.0.1:9/x.png"><script>document.body.innerHTML="changed"</script></body></html>');
      ok(Buffer.from(net).subarray(0, 5).toString() === '%PDF-', 'the page renders with its network requests refused and its scripts off');
    } finally { await renderer.close(); }

    // the route: members only, 400 without html, application/pdf for a member
    const mailer = memoryMailer(), db = await openDb(':memory:');
    const app = createApp({ db, mailer }), srv = createServer(app);
    await new Promise(r2 => srv.listen(0, '127.0.0.1', r2));
    const baseUrl = `http://127.0.0.1:${srv.address().port}`;
    const call = async (path, body, session) => { const rs = await fetch(baseUrl + path, { method: 'POST', headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}) }, body: JSON.stringify(body || {}) }); return rs; };
    const signIn = async (email) => { await call('/api/auth/link', { email }); const m = [...mailer.outbox].reverse().find(y => y.to === email), tok = /signin=([\w-]+)/.exec(m.text)[1]; const rs = await call('/api/auth/signin', { token: tok, name: email.split('@')[0] }); return (/sm_session=([^;]+)/.exec(rs.headers.get('set-cookie') || '') || [])[1]; };
    try {
      const ana = await signIn('ana@example.com'), bo = await signIn('bo@example.com');
      const org = (await (await call('/api/orgs', { name: 'Org A' }, ana)).json()).id;
      const html = '<!doctype html><html><head><meta charset="utf-8"><title>t</title><style>@page{size:A4}</style></head><body><h1>Report</h1><svg xmlns="http://www.w3.org/2000/svg" width="100" height="40"><rect width="100" height="40" fill="#171717"/></svg></body></html>';
      ok((await call(`/api/orgs/${org}/reports/pdf`, { html })).status === 401, 'signed out: sign in first');
      ok((await call(`/api/orgs/${org}/reports/pdf`, { html }, bo)).status === 404, 'a member of another organisation gets 404');
      ok((await call(`/api/orgs/${org}/reports/pdf`, { html: '' }, ana)).status === 400, 'no html: 400');
      const t1 = Date.now(), rs = await call(`/api/orgs/${org}/reports/pdf`, { html, name: 'My report.html' }, ana), buf = Buffer.from(await rs.arrayBuffer());
      ok(rs.status === 200 && /application\/pdf/.test(rs.headers.get('content-type')) && buf.subarray(0, 5).toString() === '%PDF-' && /filename="My-report\.pdf"/.test(rs.headers.get('content-disposition')), `a member gets application/pdf (${buf.length} bytes in ${Date.now() - t1} ms)`);
    } finally { srv.close(); await app.pdf?.renderer?.close?.(); }
  }
}

console.log('PDF route without a Chromium, and the audit trail');
{
  const auth = { roleIn: (uid, org) => (String(org) === '1' ? 'owner' : null) };
  const run = async (renderer, org, body) => { const h = pdfRoutes({ auth, renderer })[0][2]; try { return await h({ user: { id: 7 }, m: [null, org], body }); } catch (e) { return { err: e }; } };
  const gone = await run({ render: async () => { throw Object.assign(new Error('no chromium'), { code: 'pdf-unavailable' }); } }, '1', { html: '<p>x</p>' });
  ok(gone.err && gone.err.status === 501 && gone.err.extra.code === 'pdf-unavailable', 'no Chromium on the host: 501 with code pdf-unavailable, so the app falls back to print-to-PDF');
  const good = await run({ render: async (html) => Buffer.from('%PDF-1.4 ' + html.length) }, '1', { html: '<p>x</p>', name: 'a b/c.html' });
  ok(good.file && good.file.type === 'application/pdf' && good.file.name === 'a-b-c.pdf' && Buffer.isBuffer(good.file.bytes), 'a rendered page comes back as a PDF download with a safe file name');
  ok((await run({ render: async () => Buffer.from('x') }, '2', { html: '<p>x</p>' })).err.status === 404, 'not a member of the organisation: 404 (never 403)');
  ok((await run({ render: async () => Buffer.from('x') }, '1', {})).err.status === 400 && (await run({ render: async () => Buffer.from('x') }, '1', { html: 'x'.repeat(7 * 1024 * 1024) })).err.status === 413, 'no page: 400; a page over the size limit: 413');
  const ce = console.error; console.error = () => {}; // the server logs the detail; the response does not carry it
  const boom = await run({ render: async () => { throw new Error('boom'); } }, '1', { html: '<p>x</p>' }); console.error = ce;
  ok(boom.err.status === 500 && !/boom/.test(boom.err.message), 'a render failure is a plain 500, never a stack trace');
  ok(chromiumCandidates({ SCHEDMATE_CHROMIUM: '/nonexistent/chrome' }).every(p => p === undefined || !p.includes('nonexistent')), 'Chromium candidates: only paths that exist are tried');
  const rows = [];
  ok(auditReport({ report: 'qualityrisk', name: 'riv-quality-risk.pdf', format: 'pdf', via: 'server', project: 'RIV', revision: 'Update 2' }, (kind, d) => rows.push([kind, d])) === true && rows[0][0] === 'export' && rows[0][1].subject === 'riv-quality-risk.pdf' && rows[0][1].version === 'Update 2' && /pdf · server/.test(rows[0][1].message), 'every report export is written to the audit trail as an "export" row (project, version, file, format)');
  ok(auditReport({ report: 'x', format: 'html' }, () => { throw new Error('quota'); }) === false && auditReport({ report: 'x', format: 'html' }, undefined) !== undefined, 'an audit failure never blocks the export');
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
