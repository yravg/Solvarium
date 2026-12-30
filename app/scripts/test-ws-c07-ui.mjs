// UI smoke of cluster c07 (F12 F13 F16 F45 F65 F70) in the workspace dev harness (dev server, UI_URL; the harness mounts the real App and one feature
// window with the real api) and through the real window host (app.wsOpen). Drives the real behaviour: exports that are downloaded and read back,
// the table-set import with its date-order question and Undo import, the import wizard (guard, validator, mapping, template), the fidelity round
// trips, the published page used as a viewer (notes and progress files sent back and accepted), a hosting target, the command reference and the
// document / phase / reference-book jobs; Undo, Save version and a reload keep what they should. Synthetic data and the Riverside demo only.
//
// Usage: npx vite --port 33117 & UI_URL=http://localhost:33117 node scripts/test-ws-c07-ui.mjs   (SHOTS=<dir> saves a screenshot per window)
import { chromium } from 'playwright';
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import http from 'node:http';
import { unzipSync, strFromU8 } from 'fflate';
import { build, act, link } from './spider-synth.mjs';
import * as E from '../src/engine/engine.js';
import { projectToXER, parseXER, writeXER } from '../src/io/xer.js';
import { writeXlsx } from '../src/analysis/quality/xlsx.ts';
import { spiderJsonToTables } from '../src/workspace/logic/spiderTsv.ts';
import { buildExport } from '../src/workspace/logic/exportFormats.ts';

const BASE = process.env.UI_URL || 'http://localhost:33033';
const SHOTS = process.env.SHOTS || '';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const enc = (s) => Buffer.from(s, 'utf8');
const clone = (o) => JSON.parse(JSON.stringify(o));

const spiderFile = () => build({ acts: [act('A', 16, { Name: 'Alpha' }), act('B', 8, { Name: 'Beta' }), act('C', 8, { Name: 'Gamma' })], links: [link('A', 'C'), link('B', 'C')],
  over: { resources: [{ Code: 'R1', Name: 'Crew', Number: '2', Calen: 'CAL' }], assigns: [{ OperCode: 'A', ResCode: 'R1', Number: '1', Load: '100' }] } });
const tsvFiles = (json, order = 'MDY') => Object.entries(spiderJsonToTables(clone(json), order)).map(([n, tb]) => ({ name: 'syn_' + n + '.txt', mimeType: 'text/plain', buffer: enc([tb.fields.join('\t'), ...tb.rows.map(r => r.join('\t'))].join('\r\n') + '\r\n') }));
const riv = () => E.datasets.construction();
const rivCtx = () => { const p = riv(), cpm = E.solveCPM(p); return { E, project: p, cpm, res: cpm, startISO: '2024-07-15', base: 'Riverside', stamp: '', custom: null, hoursPerDay: 8, resourceLinks: [] }; };
const rivXer = () => { const p = riv(), cpm = E.solveCPM(p); return projectToXER(p, cpm, { cpm, start: new Date('2024-07-15T00:00:00Z') }); };

const browser = await chromium.launch();
const errors = [];
async function page() {
  const ctx = await browser.newContext({ viewport: { width: 1560, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
  return pg;
}
const open = async (pg, fid, props) => {
  await pg.goto(BASE + '/ws-harness.html?f=' + fid + (props ? '&props=' + encodeURIComponent(JSON.stringify(props)) : ''));
  await pg.waitForSelector('[data-ws-harness] .c7', { timeout: 30000 });
  await pg.waitForTimeout(400);
};
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s+/g, ' ').trim();
const app = (pg, fn, arg) => pg.evaluate(fn, arg);
const shot = async (pg, name) => { if (SHOTS) await pg.screenshot({ path: SHOTS + '/' + name + '.png' }); };
const has = (pg, sel) => pg.isVisible(sel).catch(() => false);
async function download(pg, click) { const [d] = await Promise.all([pg.waitForEvent('download'), click()]); return { name: d.suggestedFilename(), buf: readFileSync(await d.path()) }; }
const importSpider = async (pg, f) => {
  await pg.setInputFiles('[data-testid="project-import-input"]', f);
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.project && window.__wsApp.project.spiderSource && window.__wsApp._custom && window._wsApp !== 1, null, { timeout: 20000 }).catch(() => {});
  if (await pg.isVisible('[data-testid="parent-new"]').catch(() => false)) { await pg.click('[data-testid="parent-new"]', { force: true }); await pg.waitForTimeout(800); }
  await pg.waitForTimeout(600);
};

// ---------------------------------------------------------------- F12 export
console.log('F12 export');
{
  const pg = await page();
  await open(pg, 'F12');
  await pg.getByTestId("f12-k-acts").filter({ hasText: /30\s*activities/ }).waitFor();
  ok(await text(pg, '[data-testid="f12-k-acts"]') === '30 activities', 'MS Project XML report states what the file carries: ' + await text(pg, '[data-testid="f12-carries"]'));
  ok(/Cost centres as total cost/.test(await text(pg, '[data-testid="f12-lost"]')), 'what the target cannot hold is listed (cost centres)');
  await pg.fill('[data-testid="f12-msp-mpd"]', '600'); await pg.fill('[data-testid="f12-msp-mpw"]', '3000'); await pg.fill('[data-testid="f12-msp-dpm"]', '22');
  await pg.selectOption('[data-testid="f12-msp-dur"]', '5');
  const d1 = await download(pg, () => pg.click('[data-testid="f12-export"]'));
  const xml = d1.buf.toString('utf8');
  ok(/construction-msp\.xml$/.test(d1.name) && /<MinutesPerDay>600<\/MinutesPerDay><MinutesPerWeek>3000<\/MinutesPerWeek><DaysPerMonth>22<\/DaysPerMonth>/.test(xml) && /<DurationFormat>5<\/DurationFormat>/.test(xml), 'the MSP file carries the conversion values and the hours format that were set');
  ok(/0 mismatches in activities, links, durations, lags/.test(await text(pg, '[data-testid="f12-rt-text"]')), 'round-trip check after writing: ' + await text(pg, '[data-testid="f12-rt-text"]'));
  await shot(pg, 'F12');
  // XER: cut codes to 1 character collides, refuse blocks, rename goes
  await app(pg, () => { const a = window.__wsApp, p = a.project, pre = 'X'.repeat(44); a.wsCommit({ ...p, activities: p.activities.map(x => ({ ...x, id: pre + x.id, preds: x.preds.map(q => ({ ...q, id: pre + q.id })) })) }, 'long codes'); });
  await pg.waitForTimeout(500);
  await pg.click('[data-testid="f12-fmt-xer"]');
  ok(/longer than 40 characters/.test(await text(pg, '[data-testid="f12-warn"]')), 'codes of 46 characters: a warning names them before any cut');
  await pg.check('[data-testid="f12-xer-cut"]'); await pg.selectOption('[data-testid="f12-xer-mode"]', 'refuse'); await pg.waitForTimeout(300);
  ok(await pg.isDisabled('[data-testid="f12-export"]') && /errors/i.test(await text(pg, '[data-testid="f12-status"]')) && await has(pg, '[data-testid="f12-err-code-collision"]'), 'refuse mode with colliding cut codes: the export is blocked, the collision is named');
  await pg.selectOption('[data-testid="f12-xer-mode"]', 'rename'); await pg.waitForTimeout(300);
  ok(!(await pg.isDisabled('[data-testid="f12-export"]')) && /renamed to stay unique/.test(await text(pg, '[data-testid="f12-note"]')), 'rename mode: ready, ' + (await text(pg, '[data-testid="f12-note"]')).slice(0, 90));
  const d2 = await download(pg, () => pg.click('[data-testid="f12-export"]'));
  const tasks = parseXER(d2.buf.toString('utf8')).tables.TASK.rows;
  ok(tasks.length === 30 && Math.max(...tasks.map(x => x.task_code.length)) <= 40 && new Set(tasks.map(x => x.task_code)).size === 30, 'the XER has 30 tasks, unique codes of at most 40 characters');
  await app(pg, () => window.__wsApp.undo()); await pg.waitForTimeout(400);
  await pg.click('[data-testid="f12-fmt-ics"]');
  // ICS: one resource, no zip, a working week
  await pg.click('[data-testid="f12-fmt-ics"]');
  for (const id of ['PIL', 'CRP', 'STL', 'MEP', 'LAB']) await pg.uncheck('[data-testid="f12-ics-' + id + '"]');
  await pg.uncheck('[data-testid="f12-ics-zip"]'); await pg.fill('[data-testid="f12-ics-from"]', '2024-07-15'); await pg.fill('[data-testid="f12-ics-to"]', '2024-07-21'); await pg.fill('[data-testid="f12-ics-tz"]', 'Asia/Jakarta');
  const d3 = await download(pg, () => pg.click('[data-testid="f12-export"]'));
  const ics = d3.buf.toString('utf8');
  ok(/\.ics$/.test(d3.name) && (ics.match(/BEGIN:VEVENT/g) || []).length === 5 && /DTSTART:20240715T080000/.test(ics) && !/DTSTART:2024072[01]/.test(ics) && /X-WR-TIMEZONE:Asia\/Jakarta/.test(ics), 'ICS for the excavators, 15-21 July: 5 events, none on the weekend, zone stated');
  ok(/5 events written/.test(await text(pg, '[data-testid="f12-events"]')), 'the dialog says how many events were written');
  // CSV of a table
  await pg.click('[data-testid="f12-fmt-csv"]'); await pg.selectOption('[data-testid="f12-scope"]', 'table'); await pg.selectOption('[data-testid="f12-table"]', 'links');
  const d4 = await download(pg, () => pg.click('[data-testid="f12-export"]'));
  const csv = d4.buf.toString('utf8'); const nLinks = riv().activities.reduce((n, a) => n + a.preds.length, 0);
  ok(csv.charCodeAt(0) === 0xFEFF && csv.trim().split(/\r\n/).length === nLinks + 2, 'CSV of the links table: UTF-8 BOM, the stamp line, the header and ' + nLinks + ' rows');
  // Excel of the Gantt table as shown
  await app(pg, () => window.__wsApp.setState({ tab: 'gantt' })); await pg.waitForTimeout(900);
  await pg.click('[data-testid="f12-fmt-xlsx"]'); await pg.selectOption('[data-testid="f12-scope"]', 'table');
  ok(await pg.locator('[data-testid="f12-table"] option[value="gantt"]').count() === 1, 'with the Gantt open the table "as shown" is offered');
  await pg.selectOption('[data-testid="f12-table"]', 'gantt');
  const shown = await app(pg, () => window.__wsApp.renderVals().gtBuildModel().rows.filter(r => r.cells).length);
  ok(new RegExp(shown + ' rows after filters').test(await text(pg, '[data-testid="f12-options"]')), 'the table is what the Gantt shows (' + shown + ' rows after filters and collapsed groups)');
  const d5 = await download(pg, () => pg.click('[data-testid="f12-export"]'));
  ok(/\.xlsx$/.test(d5.name) && unzipSync(new Uint8Array(d5.buf))['xl/worksheets/sheet1.xml'], 'Excel workbook of that table downloaded');
  // copy as new document, undo, again
  await app(pg, () => window.__wsApp.setState({ tab: 'dash' })); await pg.waitForTimeout(500);
  await pg.click('[data-testid="f12-copy-doc"]'); await pg.waitForTimeout(300);
  ok(await app(pg, () => (window.__wsApp.project.ext && window.__wsApp.project.ext.F70 && window.__wsApp.project.ext.F70.docs.length)) === 1, 'Copy as new document keeps the table in the project as a document');
  await app(pg, () => window.__wsApp.undo()); await pg.waitForTimeout(300);
  ok(await app(pg, () => !(window.__wsApp.project.ext && window.__wsApp.project.ext.F70 && window.__wsApp.project.ext.F70.docs.length)), 'Undo takes it back');
  await pg.context().close();
}

// ---------------------------------------------------------------- F13 Spider tables
console.log('F13 Spider tables');
{
  const pg = await page();
  await open(pg, 'F13');
  await pg.setInputFiles('[data-testid="f13-drop-input"]', tsvFiles(spiderFile()));
  await pg.waitForSelector('[data-testid="f13-order"]', { timeout: 10000 });
  ok(/valid in both orders/.test(await text(pg, '[data-testid="f13-order"]')), 'every date valid both ways: the window asks instead of guessing');
  await pg.click('[data-testid="f13-order-mdy"]'); await pg.waitForSelector('[data-testid="f13-result"]');
  ok(await text(pg, '[data-testid="f13-k-acts"]') === '3 activities' && await text(pg, '[data-testid="f13-k-links"]') === '2 links' && await text(pg, '[data-testid="f13-k-asg"]') === '1 assignments', 'result card: 3 activities, 2 links, 1 assignment');
  ok(await has(pg, '[data-testid="f13-row-oper"]') && /mapped/.test(await text(pg, '[data-testid="f13-row-oper"]')), 'per-table report: oper mapped');
  const before = await app(pg, () => window.__wsApp.project.activities.length);
  await pg.click('[data-testid="f13-import"]'); await pg.waitForTimeout(900);
  const after = await app(pg, () => ({ n: window.__wsApp.project.activities.length, src: !!window.__wsApp.project.spiderSource, carry: !!(window.__wsApp.project.ext && window.__wsApp.project.ext.F13) }));
  ok(before === 30 && after.n === 3 && after.src && after.carry, 'imported: 3 activities, the Spider source and the table carry are on the project');
  await pg.click('[data-testid="f13-undo"]'); await pg.waitForTimeout(500);
  ok(await app(pg, () => window.__wsApp.project.activities.length) === 30, 'Undo import: the Riverside project is back');
  await pg.click('[data-testid="f13-import"]'); await pg.waitForTimeout(900);
  await pg.click('[data-testid="f13-tab-export"]');
  ok(/carried tables/.test(await text(pg, '[data-testid="f13-source"]')), 'export: written from the carried tables');
  await pg.click('[data-testid="f13-rt-run"]'); await pg.waitForSelector('[data-testid="f13-rt-text"]');
  ok(/0 differing cells; 3 activities, 2 links; CPM 3 -> 3/.test(await text(pg, '[data-testid="f13-rt-text"]')), 'round trip: ' + await text(pg, '[data-testid="f13-rt-text"]'));
  await pg.selectOption('[data-testid="f13-delim"]', ','); await pg.selectOption('[data-testid="f13-enc"]', 'cp1252'); await pg.check('[data-testid="f13-minimal"]');
  const dz = await download(pg, () => pg.click('[data-testid="f13-export"]'));
  const files = unzipSync(new Uint8Array(dz.buf)); ok(Object.keys(files).length === 14 && Object.keys(files).every(n => /\.csv$/.test(n)), 'minimal set as comma files: ' + Object.keys(files).length + ' files');
  await pg.click('[data-testid="f13-tab-schema"]');
  ok((await pg.$$('[data-testid^="f13-reg-"]')).length === 77, 'schema registry lists 77 tables');
  await pg.fill('[data-testid="f13-schema-q"]', 'assign');
  ok((await pg.$$('[data-testid^="f13-reg-"]')).length === 17 && /78/.test(await text(pg, '[data-testid="f13-reg-assign"]')), 'filter "assign": 17 tables, assign has 78 columns');

  await shot(pg, 'F13');
  await pg.context().close();
}

// ---------------------------------------------------------------- F16 import wizard
console.log('F16 import wizard');
{
  const pg = await page();
  await open(pg, 'F16');
  const drop = async (f) => { await pg.setInputFiles('[data-testid="f16-drop-input"]', f); await pg.waitForTimeout(350); };
  await drop({ name: 'plan.xer', mimeType: 'application/octet-stream', buffer: Buffer.from([0x4D, 0x5A, 0x90, 0, 3, 0, 0, 0]) });
  ok(/executable/.test(await text(pg, '[data-testid="f16-guard"]')), 'a renamed .exe is refused with the reason: ' + (await text(pg, '[data-testid="f16-guard"]')).slice(0, 70));
  await drop({ name: 'setup.exe', mimeType: 'application/octet-stream', buffer: enc('hello') });
  ok(/\.exe/.test(await text(pg, '[data-testid="f16-guard"]')), 'an unknown extension is refused');
  // an XER with planted faults
  const px = parseXER(rivXer()), T = px.tables.TASK.rows;
  T[1].task_code = T[0].task_code; T[2].task_code = ''; T[3].target_start_date = '31-31-2024 00:00'; T[4].task_type = 'TT_Foo'; px.tables.TASKPRED.rows[0].pred_type = 'PR_XX';
  await app(pg, () => { window.__mark = window.__wsApp.project; });
  await drop({ name: 'faults.xer', mimeType: 'application/octet-stream', buffer: enc(writeXER(px)) });
  await pg.waitForSelector('[data-testid="f16-kind"]');
  ok(/Primavera XER/.test(await text(pg, '[data-testid="f16-kind"]')) && await text(pg, '[data-testid="f16-k-acts"]') === '30 activities' && /UTF-8/.test(await text(pg, '[data-testid="f16-enc"]')), 'step 1: Primavera XER, 30 activities, encoding UTF-8');
  await pg.click('[data-testid="f16-to-dry"]');
  for (const c of ['dup-code', 'blank-code', 'bad-date', 'unknown-enum', 'link-type']) ok(await has(pg, '[data-testid="f16-finding-' + c + '"]'), 'validator finding: ' + c);
  ok(/TASK/.test(await text(pg, '[data-testid="f16-row-TASK"]')) && /30/.test(await text(pg, '[data-testid="f16-row-TASK"]')), 'dry-run table per source table: ' + await text(pg, '[data-testid="f16-row-TASK"]'));
  ok(await pg.isDisabled('[data-testid="f16-import"]'), 'an error-level finding (the date) blocks Import until it is acknowledged');
  await pg.check('[data-testid="f16-ack"]'); ok(!(await pg.isDisabled('[data-testid="f16-import"]')), 'acknowledged: Import is enabled');
  await pg.click('[data-testid="f16-cancel"]'); await pg.waitForTimeout(200);
  ok(await app(pg, () => window.__wsApp.project === window.__mark), 'Cancel changes nothing: the open project is the same object');
  // import a Spider JSON and undo it, with an edit before it
  await app(pg, () => { const a = window.__wsApp, p = a.project; a.wsCommit({ ...p, activities: p.activities.map(x => (x.id === 'A4' ? { ...x, dur: 9 } : x)) }, 'edit A4'); });
  await pg.waitForTimeout(300);
  await drop({ name: 'syn.json', mimeType: 'application/json', buffer: enc(JSON.stringify(spiderFile())) });
  await pg.waitForSelector('[data-testid="f16-kind"]');
  ok(/Spider JSON/.test(await text(pg, '[data-testid="f16-kind"]')) && await text(pg, '[data-testid="f16-k-acts"]') === '3 activities', 'Spider JSON detected: 3 activities, 2 links');
  await pg.click('[data-testid="f16-to-dry"]');
  ok(await has(pg, '[data-testid="f16-clean"]') && /Spider source kept/.test(await text(pg, '[data-testid="f16-carried"]')), 'clean file: no finding; the Spider source is listed as carried');
  await pg.click('[data-testid="f16-import"]'); await pg.waitForTimeout(900);
  ok(await app(pg, () => window.__wsApp.project.activities.length) === 3 && await has(pg, '[data-testid="f16-done"]'), 'imported as the open project: 3 activities');
  await pg.click('[data-testid="f16-undo"]'); await pg.waitForTimeout(500);
  const u = await app(pg, () => ({ n: window.__wsApp.project.activities.length, a4: window.__wsApp.project.activities.find(x => x.id === 'A4').dur, undo: window.__wsApp._undo && window.__wsApp._undo.label }));
  ok(u.n === 30 && u.a4 === 9 && u.undo === 'edit A4', 'Undo import: the previous project, with its edit and its own undo step (' + u.undo + ')');
  // MS Project XML: UIDs kept
  await drop({ name: 'plan.xml', mimeType: 'application/xml', buffer: Buffer.from(buildExport(rivCtx(), 'msp', {}).bytes) });
  await pg.waitForSelector('[data-testid="f16-kind"]');
  ok(/MS Project XML/.test(await text(pg, '[data-testid="f16-kind"]')) && /30 MS Project UIDs/.test(await text(pg, '[data-testid="f16-specifics"]')), 'MS Project XML: UIDs kept as the alternate key, task types counted');
  // tab-text tables with a date order question
  await drop(tsvFiles(spiderFile()));
  await pg.waitForSelector('[data-testid="f16-order"]');
  ok(/Spider tables/.test(await text(pg, '[data-testid="f16-detect"]')) || /valid in both orders/.test(await text(pg, '[data-testid="f16-detect"]')), 'table files detected; the date order is asked');
  await pg.click('[data-testid="f16-order-dmy"]'); await pg.waitForSelector('[data-testid="f16-k-acts"]');
  ok(await text(pg, '[data-testid="f16-k-acts"]') === '3 activities' && /CRLF/.test(await text(pg, '[data-testid="f16-enc"]')), 'D-M-Y chosen: 3 activities; encoding and line ends shown');
  // Excel with columns the readers do not know: map them, save as template, read the next file without asking
  const wb = Buffer.from(writeXlsx([{ name: 'Plan', rows: [['Ref', 'Description', 'Begin', 'End'], ['T1', 'Dig', 45488, 45492], ['T2', 'Pour', 45493, 45497], ['T3', 'Cure', 45498, 45502]] }, { name: 'Notes', rows: [['x']] }]));
  await drop({ name: 'free.xlsx', mimeType: 'application/octet-stream', buffer: wb });
  await pg.waitForSelector('[data-testid="f16-to-map"]');
  ok(/map the columns/.test(await text(pg, '[data-testid="f16-detect"]')) && await pg.locator('[data-testid="f16-sheet"] option').count() === 2, 'unknown layout: the wizard asks for the mapping; the sheet picker lists 2 sheets');
  await pg.click('[data-testid="f16-to-map"]');
  ok(/begin/i.test(await text(pg, '[data-testid="f16-sample"]')), 'the mapping step shows the sheet header and sample rows');
  for (const [f, h] of [['id', 'Ref'], ['name', 'Description'], ['start', 'Begin'], ['finish', 'End']]) await pg.selectOption('[data-testid="f16-map-' + f + '"]', h);
  await pg.click('[data-testid="f16-apply-map"]'); await pg.waitForSelector('[data-testid="f16-layout"]');
  ok(/column mapping/.test(await text(pg, '[data-testid="f16-layout"]')) && await text(pg, '[data-testid="f16-k-acts"]') === '4 activities', 'mapping applied: 3 tasks and the project-start milestone');
  await pg.click('[data-testid="f16-step-2"]'); await pg.click('[data-testid="f16-save-tpl"]');
  ok(await has(pg, '[data-testid="f16-saved"]') && await app(pg, () => JSON.parse(localStorage.getItem('airl.import.templates.v1') || '[]').length) === 1, 'Save as template: stored with the learned templates');
  await drop({ name: 'again.xlsx', mimeType: 'application/octet-stream', buffer: wb });
  await pg.waitForSelector('[data-testid="f16-layout"]');
  ok(/import template/.test(await text(pg, '[data-testid="f16-layout"]')), 'the next file with the same layout is read through the learned template');
  await shot(pg, 'F16');
  await pg.context().close();
}

// ---------------------------------------------------------------- F45 interchange fidelity
console.log('F45 interchange fidelity');
const richSpider = () => {
  const sp = spiderFile();
  sp.activities = sp.activities.map((a, i) => ({ ...a, Unit: 'm3', Prod: String(10 + i), VolPlan: String(100 + i), ...(i === 0 ? { StartDir: '01/01/24  08:00:00' } : {}) }));
  sp.activities.push({ Code: 'H', Name: 'Hammock', Calen: 'CAL', DPH: 'Hammock' }, { Code: 'W', Name: 'Switch', Calen: 'CAL', DPH: 'Switch' });
  sp.links.push({ ...link('A', 'B'), f_UseInSched: 'No', f_ResourLink: 'Yes' });
  sp.costs = [{ Code: 'k', Name: 'Labour', Cost: '1' }];
  return sp;
};
const jfile = (name, o) => ({ name, mimeType: 'application/json', buffer: enc(JSON.stringify(o)) });
{
  const pg = await page();
  await open(pg, 'F45');
  ok((await pg.$$('[data-testid^="f45-row-"]')).length === 7 && /L/.test(await text(pg, '[data-testid="f45-cell-msp-hammocks"]')) && /C/.test(await text(pg, '[data-testid="f45-cell-tsv-costs"]')), 'matrix: 7 formats; MSP hammocks lost, TSV costs carried');
  ok(await has(pg, '[data-testid="f45-attrs-none"]'), 'a project that is not from a Spider file says so');
  await pg.click('[data-testid="f45-rt-demo"]'); await pg.waitForSelector('[data-testid="f45-rt-spj"]');
  for (const id of ['spj', 'tsv', 'xer', 'p6xml', 'msp']) ok(/pass/.test(await text(pg, '[data-testid="f45-rt-' + id + '"]')) && /0 mismatches/.test(await text(pg, '[data-testid="f45-rt-' + id + '"]')), id + ': 0 mismatches in activities, links, durations, lags');
  console.log('   spj row: ' + await text(pg, '[data-testid="f45-rt-spj"]') + ' | xlsx row: ' + await text(pg, '[data-testid="f45-rt-xlsx"]'));
  ok(/129 → 129/.test(await text(pg, '[data-testid="f45-rt-spj"]')) && /lossy/.test(await text(pg, '[data-testid="f45-rt-xlsx"]')), 'Riverside CPM 129 -> 129 through Spider JSON; Excel is lossy by design');
  await pg.setInputFiles('[data-testid="f45-native-drop-input"]', { name: 'Building.001.sprj', mimeType: 'application/octet-stream', buffer: enc('SPIDER 26.10 project') });
  await pg.waitForSelector('[data-testid="f45-native-card"]');
  ok(/export the project as JSON/.test(await text(pg, '[data-testid="f45-native-text"]')) && /26\.10/.test(await text(pg, '[data-testid="f45-native-ver"]')), '.sprj: the supported route and the Spider version are named');
  ok(/closed binary format/.test(await text(pg, '[data-testid="f45-decision"]')) && /gated/i.test(await text(pg, '[data-testid="f45-ifc"]')), 'decision record with its reason; IFC card gated');
  await importSpider(pg, jfile('rich.json', richSpider()));
  await pg.waitForTimeout(900);
  const attrs = await text(pg, '[data-testid="f45-attrs"]');
  ok(/Hammock activities 1/.test(attrs) && /Switch \/ Trigger activities 1/.test(attrs) && /Links not used in scheduling 1/.test(attrs) && /Imposed start \(StartDir\) 1/.test(attrs), 'Spider-only attributes with counts after importing a Spider file: ' + attrs.slice(0, 160));
  ok(/carried/i.test(attrs), 'the carry is stated');
  await shot(pg, 'F45');
  await pg.context().close();
}

// ---------------------------------------------------------------- F65 publish
console.log('F65 publish');
{
  const pg = await page();
  await open(pg, 'F65');
  await pg.selectOption('[data-testid="f65-page"]', 'A3'); await pg.click('[data-testid="f65-preview"]'); await pg.waitForSelector('[data-testid="f65-frame"]');
  const fr = pg.frameLocator('[data-testid="f65-frame"]');
  ok((await fr.locator('nav button').allInnerTexts()).join() === 'Digest,Gantt,Table,Dashboard,Notes,Progress' && /no scheduling engine inside/.test(await fr.locator('header').innerText()), 'preview: Digest (FEAT-10 phone digest), Gantt, Table, Dashboard, Notes, Progress tabs and the offline statement');
  await shot(pg, 'F65');
  const dpage = await download(pg, () => pg.click('[data-testid="f65-dl-page"]'));
  const html = dpage.buf.toString('utf8');
  ok(/\.html$/.test(dpage.name) && !/\ssrc=|<link/.test(html), 'downloaded page is one self-contained file');
  const dzip = await download(pg, () => pg.click('[data-testid="f65-dl-zip"]'));
  ok(Object.keys(unzipSync(new Uint8Array(dzip.buf))).join() === 'index.html,data/schedule.csv,data/notes.json,README.txt', 'offline ZIP: index.html, data, README');
  // the viewer: add a note and a progress line, save both files
  const vp = await page(); await vp.setContent(html);
  await vp.click('nav button[data-t="notes"]'); await vp.selectOption('#na', 'A14'); await vp.fill('#nb', 'Site manager'); await vp.fill('#nt', 'Crane booked late'); await vp.click('#addnote');
  ok(/Crane booked late/.test(await vp.innerText('#notelist')), 'viewer: the note shows in the list');
  await vp.fill('#nb', '<i id="pwn">x</i>'); await vp.fill('#nt', 'two & <b id="pwn2">'); await vp.click('#addnote');
  ok(await vp.locator('#pwn').count() === 0 && await vp.locator('#pwn2').count() === 0 && /two & /.test(await vp.innerText('#notelist')), 'viewer: markup typed into a note is shown as text, never run');
  await vp.fill('#nb', 'Site manager');
  const nf = await download(vp, () => vp.click('#savenotes'));
  await vp.click('nav button[data-t="progress"]'); await vp.fill('#pb', 'Foreman');
  const row = vp.locator('#prog tr[data-id="A2"] input');
  await row.nth(0).fill('2024-07-15'); await row.nth(1).fill('2024-07-24'); await row.nth(2).fill('100');
  const pf = await download(vp, () => vp.click('#saveprog'));
  ok(/^notes-/.test(nf.name) && JSON.parse(nf.buf.toString('utf8')).notes[0].activity === 'A14' && JSON.parse(nf.buf.toString('utf8')).notes.length === 2 && JSON.parse(pf.buf.toString('utf8')).proposals[0].activity === 'A2', 'the viewer wrote a notes file keyed by activity id and a progress file');
  await vp.context().close();
  // back: accept the notes
  await pg.click('[data-testid="f65-tab-notes"]');
  await pg.setInputFiles('[data-testid="f65-notes-drop-input"]', { name: nf.name, mimeType: 'application/json', buffer: nf.buf });
  await pg.waitForSelector('[data-testid="f65-notes-table"]');
  ok(/A14/.test(await text(pg, '[data-testid="f65-notes-table"]')) && /Crane booked late/.test(await text(pg, '[data-testid="f65-notes-table"]')), 'notes file read: A14 by the site manager');
  await pg.click('[data-testid="f65-notes-accept"]'); await pg.waitForTimeout(300);
  ok(/Crane booked late/.test(await text(pg, '[data-testid="f65-acc-A14"]')), 'Accept into activity notes: kept on the activity');
  await app(pg, () => window.__wsApp.undo()); await pg.waitForTimeout(300);
  ok(await app(pg, () => !(window.__wsApp.project.ext && window.__wsApp.project.ext.F65 && Object.keys(window.__wsApp.project.ext.F65.notes || {}).length)), 'Undo takes the accepted note back');
  // progress proposals
  await pg.click('[data-testid="f65-tab-progress"]');
  await pg.setInputFiles('[data-testid="f65-prog-drop-input"]', { name: pf.name, mimeType: 'application/json', buffer: pf.buf });
  await pg.waitForSelector('[data-testid="f65-prop-A2"]');
  ok(/ok/.test(await text(pg, '[data-testid="f65-prop-A2"]')), 'progress line staged: A2, checked');
  const before = await app(pg, () => ({ es: window.__wsApp.baseline.ES.A3, st: window.__wsApp.project.activities.find(a => a.id === 'A2').status || null }));
  await pg.click('[data-testid="f65-prog-accept"]'); await pg.waitForTimeout(500);
  const after = await app(pg, () => ({ es: window.__wsApp.baseline.ES.A3, st: window.__wsApp.project.activities.find(a => a.id === 'A2').status, dd: window.__wsApp.project.dataDate }));
  ok(before.es === 5 && after.es === 10 && after.st === 'Complete' && after.dd === 10, 'accepted: A2 Complete, data date day 10, A3 now starts day 10 (was 5): the plan re-solved');
  await app(pg, () => window.__wsApp.undo()); await pg.waitForTimeout(300);
  ok(await app(pg, () => window.__wsApp.baseline.ES.A3) === 5, 'Undo restores the plan');
  // hosting target on a local server, role gating
  const store = new Map();
  const srv = http.createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Access-Control-Allow-Methods', 'GET,PUT,DELETE,POST,OPTIONS'); res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
    let body = ''; req.on('data', d => { body += d; }); req.on('end', () => {
      if (req.headers.authorization !== 'Bearer tok') { res.statusCode = 401; return res.end(); }
      if (req.method === 'PUT') { store.set(req.url, body); res.statusCode = 201; return res.end(); }
      if (req.method === 'DELETE') { for (const k of [...store.keys()]) if (k.startsWith(req.url)) store.delete(k); res.statusCode = 204; return res.end(); }
      const v = store.get(req.url); if (v == null) { res.statusCode = 404; return res.end(); } res.end(v);
    });
  });
  await new Promise(r => srv.listen(0, r));
  try {
    await pg.click('[data-testid="f65-tab-web"]');
    await pg.fill('[data-testid="f65-web-base"]', 'http://127.0.0.1:' + srv.address().port + '/plans'); await pg.fill('[data-testid="f65-web-slug"]', 'riverside'); await pg.fill('[data-testid="f65-web-token"]', 'tok');
    await pg.click('[data-testid="f65-web-upload"]'); await pg.waitForSelector('[data-testid="f65-web-msg-text"]');
    ok(/Uploaded \(201\)/.test(await text(pg, '[data-testid="f65-web-msg-text"]')) && store.has('/plans/riverside/index.html') && /<svg/.test(store.get('/plans/riverside/index.html')), 'Upload to WEB: the page is on the target');
    await pg.click('[data-testid="f65-web-check"]'); await pg.waitForFunction(() => /opens/.test(document.querySelector('[data-testid="f65-web-msg-text"]').innerText));
    store.set('/plans/riverside/notes.json', JSON.stringify({ kind: 'schedmate-notes', notes: [{ activity: 'A16', text: 'Weather hold', by: 'SM', at: '2024-10-03' }] }));
    await pg.click('[data-testid="f65-web-notes"]'); await pg.waitForSelector('[data-testid="f65-notes-table"]');
    ok(/Weather hold/.test(await text(pg, '[data-testid="f65-notes-table"]')), 'Download notes from WEB: listed on the Notes tab');
    await pg.click('[data-testid="f65-tab-web"]'); await pg.click('[data-testid="f65-web-delete"]'); await pg.waitForFunction(() => /Deleted/.test(document.querySelector('[data-testid="f65-web-msg-text"]').innerText));
    ok(/answers 404/.test(await text(pg, '[data-testid="f65-web-msg-text"]')) && !store.has('/plans/riverside/index.html'), 'Delete from WEB: the link answers 404');
    await app(pg, () => window.__wsApp.setState({ role: 'viewer' })); await pg.waitForTimeout(300);
    ok(await pg.isDisabled('[data-testid="f65-web-upload"]') && await pg.isDisabled('[data-testid="f65-web-delete"]') && await has(pg, '[data-testid="f65-viewer"]'), 'a viewer cannot upload or delete: buttons disabled, the reason is shown');
  } finally { srv.close(); }
  await pg.context().close();
}

// ---------------------------------------------------------------- F70 command reference
console.log('F70 command reference');
{
  const pg = await page();
  await pg.addInitScript(() => { window.__f70seen = []; new MutationObserver(() => { if (document.querySelector('[data-testid="f70-loading"]')) window.__f70seen.push(document.querySelector('[data-testid="f70-loading"]').innerText.replace(/\s+/g, ' ').trim()); }).observe(document, { childList: true, subtree: true }); });
  await open(pg, 'F70');
  ok((await pg.$$('[data-testid^="f70-grp-"]')).length === 15 && await has(pg, '[data-testid="f70-by-group"]'), 'S-01: the registry groups are the default navigation (All + 14): ' + (await pg.$$('[data-testid^="f70-grp-"]')).length);
  ok(await app(pg, () => window.__f70seen.some(x => /^Reading the registry \(\d+ entries\)/.test(x))) && !await has(pg, '[data-testid="f70-loading"]'), 'S-01: the Loading state "Reading the registry (N entries)..." shows first and is gone once the list is read');
  await pg.check('[data-testid="f70-st-implemented"]', { force: true });
  ok(await pg.isDisabled('[data-testid="f70-reason"]'), 'S-01: the reason filter is off while the status filter is Implemented');
  await pg.check('[data-testid="f70-st-unsupported"]', { force: true });
  ok(!await pg.isDisabled('[data-testid="f70-reason"]'), 'S-01: the reason filter works with Unsupported');
  await pg.selectOption('[data-testid="f70-reason"]', 'nobinding'); await pg.check('[data-testid="f70-st-implemented"]', { force: true });
  ok(await pg.inputValue('[data-testid="f70-reason"]') === '' && await pg.locator('[data-testid^="f70-cmd-"]').count() > 0, 'S-01: switching to Implemented clears the reason, the list is not empty');
  await pg.check('[data-testid="f70-st-all"]', { force: true });
  await pg.check('[data-testid="f70-by-family"]', { force: true });
  ok((await pg.$$('[data-testid^="f70-fam-"]')).length === 7 && /^Export 14$/.test(await text(pg, '[data-testid="f70-fam-export"]').then(s => s.trim())), 'seven families, Export has 14 commands');
  ok(/\d+ implemented, \d+ stub, \d+ unsupported/.test(await text(pg, '[data-testid="f70-status-counts"]')), 'status counts: ' + await text(pg, '[data-testid="f70-status-counts"]'));
  await pg.click('[data-testid="f70-fam-export"]'); await pg.click('[data-testid="f70-cmd-PROJMSPXMLEXPORT"]');
  ok(/PROJMSPXMLEXPORT\(filename\)/.test(await text(pg, '[data-testid="f70-card-sig"]')) && /implemented/i.test(await text(pg, '[data-testid="f70-card-status"]')) && await has(pg, '[data-testid="f70-card-run"]'), 'signature card of PROJMSPXMLEXPORT(filename): implemented, runs from a script');
  await pg.click('[data-testid="f70-card-open"]'); await pg.waitForTimeout(600);
  ok(await app(pg, () => (window.__wsApp.state.ws && JSON.stringify(window.__wsApp.state.ws).includes('F12')) || false), 'its UI equivalent opens (F12)');
  await pg.click('[data-testid="f70-fam-structure"]'); await pg.click('[data-testid="f70-cmd-PROJFOLDGROUP"]');
  ok(/unsupported/i.test(await text(pg, '[data-testid="f70-card-status"]')) && /WBS.*F21/.test(await text(pg, '[data-testid="f70-card-err"]')), 'unsupported: the error names the screen to use (F21)');
  await pg.click('[data-testid="f70-fam-phase"]'); await pg.fill('[data-testid="f70-search"]', 'COPYPHASE'); ok(/^Showing 1 of [0-9]+ commands/.test(await text(pg, '[data-testid="f70-shown"]')), 'search narrows the list');
  await pg.fill('[data-testid="f70-search"]', ''); await pg.check('[data-testid="f70-st-implemented"]', { force: true });
  ok(await pg.locator('[data-testid^="f70-cmd-"] .c7-chip.bad').count() === 0, 'status filter: only implemented commands');
  await shot(pg, 'F70');
  // phase round trip
  await pg.click('[data-testid="f70-tab-phase"]');
  await pg.selectOption('[data-testid="f70-phase-sel"]', 'Groundworks & foundations'); await pg.click('[data-testid="f70-phase-copy"]');
  ok(await text(pg, '[data-testid="f70-phase-acts"]') === '10 activities' && await text(pg, '[data-testid="f70-phase-dropped"]') === '2 links not copied', 'copy out: 10 activities; the 2 links into A4 and A5 are not copied');
  await pg.click('[data-testid="f70-phase-update"]');
  ok(/0 changed, 0 added, 0 removed/.test(await text(pg, '[data-testid="f70-phase-counts"]')) && /identical/.test(await text(pg, '[data-testid="f70-phase-finish"]')), 'update back with no edits: 0 changed, 0 added, 0 removed, schedule identical');
  await pg.fill('[data-testid="f70-phase-bump"]', '2'); await pg.click('[data-testid="f70-phase-update"]');
  ok(/1 changed/.test(await text(pg, '[data-testid="f70-phase-counts"]')) && /changed/.test(await text(pg, '[data-testid="f70-phase-finish"]')), 'the first activity +2 d in the copy: 1 changed, the finish moves');
  await pg.click('[data-testid="f70-phase-apply"]'); await pg.waitForTimeout(400);
  ok(await app(pg, () => window.__wsApp.project.activities.find(a => a.id === 'A4').dur) === 10, 'applied: A4 is 10 d in the project');
  await app(pg, () => window.__wsApp.undo()); await pg.waitForTimeout(300);
  ok(await app(pg, () => window.__wsApp.project.activities.find(a => a.id === 'A4').dur) === 8, 'Undo: 8 d again');
  // document sheet
  await pg.click('[data-testid="f70-tab-doc"]'); await pg.click('[data-testid="f70-doc-new"]'); await pg.waitForSelector('[data-testid="f70-doc-table"]');
  ok(/30 of 30 rows/.test(await text(pg, '[data-testid="f70-doc-rows"]')), 'document from the activity table: 30 rows');
  await pg.selectOption('[data-testid="f70-flt-field"]', 'WBS'); await pg.fill('[data-testid="f70-flt-value"]', 'Groundworks'); await pg.click('[data-testid="f70-flt-apply"]'); await pg.waitForTimeout(600);
  ok(/10 of 30 rows/.test(await text(pg, '[data-testid="f70-doc-rows"]')), 'filter WBS contains Groundworks: 10 of 30 rows');
  await pg.click('[data-testid="f70-formula-run"]'); await pg.waitForTimeout(300);
  ok(/NEWDUR/.test(await text(pg, '[data-testid="f70-doc-table"]')) && /^A4 .* 8 .* 9$/.test(await text(pg, '[data-testid="f70-doc-row-A4"]')), 'NEWDUR = ROUND(DUR * 1.10): A4 8 -> 9 (' + await text(pg, '[data-testid="f70-doc-row-A4"]') + ')');
  await pg.click('[data-testid="f70-doc-preview"]'); await pg.waitForSelector('[data-testid="f70-apply"]');
  ok(/10 changes/.test(await text(pg, '[data-testid="f70-apply-n"]')) && /20 rows outside the filter/.test(await text(pg, '[data-testid="f70-apply-n"]')), 'apply preview: 10 changes, the 20 rows outside the filter stay');
  await pg.selectOption('[data-testid="f70-dec-A8"]', 'skip');
  await pg.click('[data-testid="f70-apply-go"]'); await pg.waitForTimeout(500);
  const dur = await app(pg, () => Object.fromEntries(window.__wsApp.project.activities.filter(a => ['A4', 'A8', 'A1'].includes(a.id)).map(a => [a.id, a.dur])));
  ok(dur.A4 === 9 && dur.A8 === 8 && dur.A1 === 0, 'accepted rows applied (A4 = 9), the rejected one (A8) and the others untouched');
  await app(pg, () => window.__wsApp.undo()); await pg.waitForTimeout(300);
  // reference book
  await pg.click('[data-testid="f70-tab-book"]'); await pg.click('[data-testid="f70-book-apply"]'); await pg.waitForSelector('[data-testid="f70-book-result"]');
  ok(/2 activities changed/.test(await text(pg, '[data-testid="f70-book-line"]')) && await has(pg, '[data-testid="f70-book-row-A2"]') && /Audit #1/.test(await text(pg, '[data-testid="f70-book-audit"]')), 'book applied: 2 activities changed, diff rows, audit record: ' + await text(pg, '[data-testid="f70-book-line"]'));
  ok(await app(pg, () => window.__wsApp.project.activities.find(a => a.id === 'A2').dur) === 6 && await app(pg, () => window.__wsApp.project.ext.F70.audit.length) === 1, 'A2 5 -> 6 d; the audit record is on the project');
  await pg.click('[data-testid="f70-book-undo"]'); await pg.waitForTimeout(300);
  ok(await app(pg, () => window.__wsApp.project.activities.find(a => a.id === 'A2').dur) === 5, 'Undo apply: A2 back to 5 d');
  await pg.fill('[data-testid="f70-book-text"]', '{"code":"X","rules":[{"field":"dur","op":"mul","value":2}]}'); await pg.click('[data-testid="f70-book-apply"]');
  ok(/selects nothing/.test(await text(pg, '[data-testid="f70-book-gate"]')), 'the plan gate refuses a book with a rule that selects nothing');
  // console
  await pg.click('[data-testid="f70-tab-console"]');
  const cd = await download(pg, () => pg.click('[data-testid="f70-con-run"]'));
  ok(JSON.parse(cd.buf.toString('utf8')).rows.length === 30, 'console: PROJTABJSONEXPORT(activities) downloads the table (30 rows)');
  await pg.fill('[data-testid="f70-con-line"]', 'PROJFOLDGROUP(1, WBS, Y, GROUP)'); await pg.press('[data-testid="f70-con-line"]', 'Enter');
  ok(/F21/.test(await text(pg, '[data-testid="f70-con-log"]')), 'console: an unsupported command answers with the screen to use');
  await pg.fill('[data-testid="f70-con-line"]', 'PROJCOPYPHASEASPROJ(Groundworks & foundations)'); await pg.press('[data-testid="f70-con-line"]', 'Enter');
  await pg.fill('[data-testid="f70-con-line"]', 'PROJUPDATEPHASEBYPROJ(Groundworks & foundations)'); await pg.press('[data-testid="f70-con-line"]', 'Enter');
  ok(/10 activities/.test(await text(pg, '[data-testid="f70-con-log"]')) && /changed 0, added 0, removed 0/.test(await text(pg, '[data-testid="f70-con-log"]')) && await has(pg, '[data-testid="f70-con-apply"]'), 'console: copy a phase out and update it back: nothing changed');
  await pg.context().close();
}

// ---------------------------------------------------------------- saved project: ext data and carries survive Save version and a reload
console.log('Canvas alignment additions (F12 F13 F16 F45 F65 F70)');
{
  const pg = await page();
  await open(pg, 'F12');
  // editable file name, conversion preview, the check before the file is written
  await pg.fill('[data-testid="f12-name-edit"]', 'my plan');
  await pg.getByTestId('f12-name').getByText('my_plan.xml', { exact: true }).waitFor();
  ok((await text(pg, '[data-testid="f12-name"]')).includes('my_plan.xml'), 'F12: the file name is typed; the extension of the format stays');
  ok(/wd/.test(await text(pg, '[data-testid="f12-conv-duration"]')) && /\(\d+ h\)/.test(await text(pg, '[data-testid="f12-conv-duration"]')) && await has(pg, '[data-testid="f12-conv-lag"]'), 'F12: conversion preview shows a duration in working days and as written in the .xml');
  await pg.click('[data-testid="f12-precheck"]');
  ok(/0 mismatches/.test(await text(pg, '[data-testid="f12-pre-text"]')) && await text(pg, '[data-testid="f12-pre-links"]') === '0 Links differing', 'F12: the round-trip check runs before anything is written: ' + await text(pg, '[data-testid="f12-pre-text"]'));
  ok(await app(pg, () => !document.querySelector('[data-testid="f12-written"]')), 'F12: nothing was written by the check');
  const dn = await download(pg, () => pg.click('[data-testid="f12-export"]'));
  ok(dn.name === 'my_plan.xml', 'F12: written under the typed name (' + dn.name + ')');
  await pg.selectOption('[data-testid="f12-msp-lag"]', 'auto'); await pg.selectOption('[data-testid="f12-msp-dur"]', '5');
  const dl2 = await download(pg, () => pg.click('[data-testid="f12-export"]'));
  ok(/<LagFormat>5<\/LagFormat>/.test(dl2.buf.toString('utf8')), 'F12: link format "according to settings" follows the duration format');
  // a cost centre as the task cost
  await app(pg, async () => {
    const C = await import('/src/workspace/logic/costModel.js'), G = await import('/src/workspace/logic/costCentres.ts'), a = window.__wsApi;
    let m = C.emptyModel(); let r = C.addComponent(m, { code: 'FX', name: 'Fixed', basis: 'fixed' }); m = r.model; const fx = r.id;
    r = C.addEntry(m, { comp: fx, kind: 'activity', obj: 'A4', fix: 20000 }); a.setExt('F32', r.model, 'test cost model');
    let cm = G.emptyCentres(); const g = G.addCentre(cm, { code: 'FXC', name: 'Fixed centre' }); a.setExt('F58', G.setMember(g.model, g.id, 'component', fx), 'test centres');
  });
  await pg.waitForTimeout(500);
  await pg.selectOption('[data-testid="f12-msp-cost"]', { label: 'FXC Fixed centre' });
  ok(/1 tasks carry the total cost of centre FXC/.test(await text(pg, '[data-testid="f12-note"]')), 'F12: a cost centre chosen: the report counts the tasks that carry cost');
  const dl3 = await download(pg, () => pg.click('[data-testid="f12-export"]'));
  ok(/<Cost>2000000<\/Cost>/.test(dl3.buf.toString('utf8')), 'F12: the total cost of the centre is written as the task Cost');
  await pg.selectOption('[data-testid="f12-msp-cost"]', ''); // the centre belongs to the open version's project
  // ICS preview and the date source
  await pg.click('[data-testid="f12-fmt-ics"]');
  for (const id of ['PIL', 'CRP', 'STL', 'MEP', 'LAB']) await pg.uncheck('[data-testid="f12-ics-' + id + '"]');
  await pg.fill('[data-testid="f12-ics-from"]', '2024-07-15'); await pg.fill('[data-testid="f12-ics-to"]', '2024-07-21');
  ok(/08:00-16:00/.test(await text(pg, '[data-testid="f12-prev-2024-07-15"]')) && /non-working, no event/.test(await text(pg, '[data-testid="f12-prev-2024-07-20"]')) && (await pg.locator('[data-testid^="f12-prev-2024"]').count()) === 7, 'F12: ICS preview, one row per day with the interval; the weekend reads "non-working, no event"');
  ok(await pg.locator('[data-testid="f12-ics-dates"] option[value="levelled"]').evaluate(o => o.disabled), 'F12: the levelled plan is not selectable until there is one');
  await app(pg, () => window.__wsApp.runLevel(false)); await pg.waitForTimeout(900);
  ok(!(await pg.locator('[data-testid="f12-ics-dates"] option[value="levelled"]').evaluate(o => o.disabled)), 'F12: after levelling, "Levelled plan" can be chosen as the date source');
  // a stored version picked in the dialog
  await app(pg, async () => {
    const a = window.__wsApp, p = await a.projApi.createProject({ from_template: 'demo-riv', code: 'DEMO-RIV', cutoff_date: '2024-07-15' });
    await a.projLoad(); await a.projOpen((await a.projApi.projects()).find(x => x.id === p.id), p.cutoffs[0].id);
    await a.projApi.saveVersion(p.cutoffs[0].id, { project: a.project, startDate: a.state.startDate, cutoff_date: '2024-07-22', label: 'Update 2' }); await a.projLoad();
  });
  await pg.click('[data-testid="f12-fmt-msp"]'); await pg.waitForSelector('[data-testid="f12-version"]');
  await pg.fill('[data-testid="f12-name-edit"]', ''); // the typed name belongs to the open version; another version gets its own file name
  const vOpts = await pg.locator('[data-testid="f12-version"] option').allTextContents();
  ok(vOpts.length === 2 && vOpts.some(x => /Update 1/.test(x)), 'F12: the version picker lists the stored versions of the project (' + vOpts.join(' | ') + ')');
  const otherVer = await pg.locator('[data-testid="f12-version"] option').evaluateAll(os => os.find(o => !/open/.test(o.textContent)).value);
  await pg.selectOption('[data-testid="f12-version"]', otherVer); await pg.waitForTimeout(800);
  ok(/DEMO-RIV\.002/.test(await text(pg, '[data-testid="f12-name"]')) && /Update 2/.test(await text(pg, '[data-testid="f12-name"]')), 'F12: another version is exported under its own file name: ' + await text(pg, '[data-testid="f12-name"]'));
  const dv = await download(pg, () => pg.click('[data-testid="f12-export"]'));
  ok(/DEMO-RIV\.002-msp\.xml$/.test(dv.name) && /<Task>/.test(dv.buf.toString('utf8')), 'F12: the file of Update 2 is written (' + dv.name + ')');
  await pg.context().close();
}
{
  // F13: folder picker, ignored tables
  const pg = await page();
  await open(pg, 'F13');
  ok(await pg.locator('[data-testid="f13-drop-folder-input"]').count() === 1 && await pg.locator('[data-testid="f13-drop-folder-input"]').evaluate(e => e.hasAttribute('webkitdirectory')), 'F13: "Pick a folder" is a folder chooser');
  const dir = mkdtempSync(join(tmpdir(), 'f13-folder-'));
  for (const f of tsvFiles(spiderFile())) writeFileSync(join(dir, f.name), f.buffer);
  writeFileSync(join(dir, 'readme.pdf'), 'not a table file'); // a folder holds other files: only the table files are read
  await pg.setInputFiles('[data-testid="f13-drop-folder-input"]', dir);
  await pg.waitForSelector('[data-testid="f13-order"]', { timeout: 10000 });
  await pg.click('[data-testid="f13-order-mdy"]'); await pg.waitForSelector('[data-testid="f13-result"]');
  ok(/prefix syn_/.test(await text(pg, '[data-testid="f13-detect"]')) && await has(pg, '[data-testid="f13-k-ignored"]'), 'F13: a folder of table files is read; the detect line and the ignored counter show');
  await pg.click('[data-testid="f13-tab-schema"]');
  ok((await text(pg, '[data-testid="f13-regstatus-printpat"]')) === 'ignored' && (await text(pg, '[data-testid="f13-regstatus-oper"]')) === 'mapped' && (await text(pg, '[data-testid="f13-regstatus-oper_cost"]')) === 'parked', 'F13: the registry shows mapped / parked / ignored');
  await pg.context().close();
}
{
  // F16: the mapping grid for XER, Excel and Spider tables; inline logic repair
  const pg = await page();
  await open(pg, 'F16');
  await pg.setInputFiles('[data-testid="f16-drop-input"]', { name: 'riv.xer', mimeType: 'application/octet-stream', buffer: enc(rivXer()) });
  await pg.waitForSelector('[data-testid="f16-kind"]');
  ok(/3 of 3/i.test(await text(pg, '[data-testid="f16-checks"]')) && await has(pg, '[data-testid="f16-chk-sig"]'), 'F16: file checks before parsing, 3 of 3 passed');
  await pg.click('[data-testid="f16-to-map"]');
  ok(/TASK\.task_code.*A1.*Activity ID.*auto/.test(await text(pg, '[data-testid="f16-mg-TASK.task_code"]')) && /of \d+ source fields shown/.test(await text(pg, '[data-testid="f16-mg-count"]')), 'F16: XER mapping grid: TASK.task_code to Activity ID, tagged auto, with the shown counter');
  await pg.click('[data-testid="f16-mg-all"]');
  ok((await pg.locator('[data-testid^="f16-mg-"]').count()) > 10, 'F16: Show all lists every source field');
  // Excel: auto, learned, manual
  const wb = writeXlsx([{ name: 'Plan', rows: [['Ref', 'Description', 'Begin', 'End', 'Remarks'], ['T1', 'Dig', 45488, 45492, 'x'], ['T2', 'Pour', 45493, 45497, 'y']] }]);
  await pg.setInputFiles('[data-testid="f16-drop-input"]', { name: 'free.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from(wb) });
  await pg.waitForTimeout(400);
  await pg.click('[data-testid="f16-to-map"]');
  ok(/unmapped/.test(await text(pg, '[data-testid="f16-tag-Remarks"]')) && /unmapped/.test(await text(pg, '[data-testid="f16-tag-Ref"]')), 'F16: Excel: columns nobody mapped are listed as unmapped');
  await pg.selectOption('[data-testid="f16-mgsel-Ref"]', 'id'); await pg.selectOption('[data-testid="f16-mgsel-Begin"]', 'start'); await pg.selectOption('[data-testid="f16-mgsel-End"]', 'finish');
  ok(/manual/.test(await text(pg, '[data-testid="f16-tag-Ref"]')) && await pg.inputValue('[data-testid="f16-map-id"]') === 'Ref', 'F16: a target picked in the grid is tagged manual and fills the existing mapping selects too');
  await pg.click('[data-testid="f16-apply-map"]'); await pg.waitForTimeout(400);
  await pg.click('[data-testid="f16-to-map"]');
  await pg.click('[data-testid="f16-save-tpl"]'); await pg.waitForSelector('[data-testid="f16-saved"]');
  await pg.setInputFiles('[data-testid="f16-drop-input"]', { name: 'again.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from(wb) });
  await pg.waitForTimeout(500);
  await pg.click('[data-testid="f16-to-map"]').catch(() => {});
  ok(/learned/.test(await text(pg, '[data-testid="f16-tag-Ref"]')), 'F16: the next sheet of the saved layout is mapped from the template and tagged learned');
  ok(/1 templates saved/.test(await text(pg, '[data-testid="f16-tpl-n"]').catch(() => '')), 'F16: the template counter shows what is saved');
  await pg.context().close();
}
{
  // F16: the inline logic repair after an import, with Undo
  const pg = await page();
  await open(pg, 'F16');
  const px = parseXER(rivXer()); const T = px.tables.TASKPRED.rows;
  const i3 = T.findIndex(r => px.tables.TASK.rows.find(t => t.task_id === r.task_id && t.task_code === 'A3'));
  if (i3 >= 0) T.splice(i3, 1);
  await pg.setInputFiles('[data-testid="f16-drop-input"]', { name: 'open.xer', mimeType: 'application/octet-stream', buffer: enc(writeXER(px)) });
  await pg.waitForSelector('[data-testid="f16-kind"]');
  const sync = pg.getByTestId('xs-sync');
  if (await sync.isVisible()) await sync.uncheck();
  await pg.click('[data-testid="f16-to-dry"]');
  await pg.click('[data-testid="f16-import"]'); await pg.waitForSelector('[data-testid="f16-done"]');
  await pg.waitForSelector('[data-testid="f16-inline-repair"]');
  ok(/open ends can be tied/.test(await text(pg, '[data-testid="f16-inline-repair"]')) && /A3 gets predecessor A1/.test(await text(pg, '[data-testid="f16-rep-list"]')), 'F16: after the import the inline repair lists the links it would add');
  const nBefore = await app(pg, () => window.__wsApp.project.activities.reduce((n, a) => n + a.preds.length, 0));
  await pg.click('[data-testid="f16-rep-apply"]'); await pg.waitForTimeout(500);
  const nAfter = await app(pg, () => window.__wsApp.project.activities.reduce((n, a) => n + a.preds.length, 0));
  ok(nAfter > nBefore && await has(pg, '[data-testid="f16-rep-state"]'), 'F16: apply adds the links through the commit path (' + nBefore + ' -> ' + nAfter + ')');
  await app(pg, () => window.__wsApp.undo()); await pg.waitForTimeout(300);
  ok(await app(pg, () => window.__wsApp.project.activities.reduce((n, a) => n + a.preds.length, 0)) === nBefore, 'F16: one Undo takes the repair back');
  await pg.context().close();
}
{
  // F45 decision, F65 layout and matrix, F70 insert into script and update book version
  const pg = await page();
  await open(pg, 'F45');
  await pg.click('[data-testid="f45-dec-edit"]'); await pg.click('[data-testid="f45-dec-pursue"]'); await pg.waitForTimeout(300);
  ok(await app(pg, () => window.__wsApp.project.ext.F45.decision === 'pursue') && await has(pg, '[data-testid="f45-pursue-note"]'), 'F45: the Q3 decision is edited to "pursue" and kept on the project');
  await pg.setInputFiles('[data-testid="f45-native-drop-input"]', { name: 'Meu.sprj', mimeType: 'application/octet-stream', buffer: Buffer.from('SPIDER 23.08 project format 10') });
  await pg.waitForSelector('[data-testid="f45-native-card"]');
  ok(/format 10; Solvarium documents format 9/.test(await text(pg, '[data-testid="f45-native-newer"]')), 'F45: a .sprj of a newer format gets the "newer than documented" message');
  await open(pg, 'F65');
  ok(await has(pg, '[data-testid="f65-layout"]') && await pg.locator('[data-testid="f65-layout"] option[value="levelled"]').evaluate(o => o.disabled), 'F65: the layout selector is there; the levelled plan needs a levelling run');
  await pg.click('[data-testid="f65-tab-web"]');
  ok(await text(pg, '[data-testid="f65-mx-upload-viewer"]') === 'no' && await text(pg, '[data-testid="f65-mx-open-viewer"]') === 'yes' && await text(pg, '[data-testid="f65-mx-delete-editor"]') === 'yes', 'F65: the owner / editor / viewer matrix: a viewer cannot upload, everyone can open');
  await open(pg, 'F70', { tab: 'book' });
  await pg.click('[data-testid="f70-book-update"]'); await pg.waitForTimeout(300);
  ok(/RIV-NORMS: version - -> 3/.test(await text(pg, '[data-testid="f70-book-updated"]')) && await app(pg, () => window.__wsApp.project.ext.F70.books[0].code === 'RIV-NORMS'), 'F70: Update ref book version stores the book on the project (the first version as given)');
  await pg.click('[data-testid="f70-book-update"]'); await pg.waitForTimeout(300);
  ok(/version 3 -> 4/.test(await text(pg, '[data-testid="f70-book-updated"]')) && await app(pg, () => window.__wsApp.project.ext.F70.books[0].version === '4'), 'F70: a second update raises the version (3 -> 4) and replaces the stored book');
  await open(pg, 'F70');
  await pg.click('[data-testid="f70-cmd-PROJCOPYPHASEASPROJ"]');
  ok(await has(pg, '[data-testid="f70-card-insert"]'), 'F70: the command card has Insert into script (enabled when the script editor is registered)');
  await pg.context().close();
}

console.log('Save version and reload');
{
  const pg = await page();
  await open(pg, 'F12');
  await importSpider(pg, jfile('rich.json', richSpider()));
  ok(await app(pg, () => !!(window.__wsApp.project.ext && window.__wsApp.project.ext.F13j)), 'the Spider import keeps the carry of what the reduced source drops (F13j)');
  await pg.click('[data-testid="f12-fmt-json"]');
  ok(/every carried column/.test(await text(pg, '[data-testid="f12-options"]') + ' ' + await text(pg, '[data-testid="f12-report"]')), 'JSON export says it writes the kept Spider file with its carry');
  const dj = await download(pg, () => pg.click('[data-testid="f12-export"]'));
  const sj = JSON.parse(dj.buf.toString('utf8'));
  ok(sj.costs && sj.costs.length === 1 && sj.activities.find(a => a.Code === 'A').Unit === 'm3' && sj.activities.some(a => a.DPH === 'Hammock'), 'the exported Spider file keeps the cost table, the Unit column and the hammock');
  await pg.click('[data-testid="f12-fmt-xlsx"]'); await pg.selectOption('[data-testid="f12-scope"]', 'table'); await pg.click('[data-testid="f12-copy-doc"]'); await pg.waitForTimeout(300);
  await app(pg, () => window.__wsApp.wsSetExt('F65', { notes: { A: [{ text: 'kept note', by: 'x', at: '2024-01-02' }] } }, 'note'));
  const scen = await app(pg, () => { const a = window.__wsApp; a.scenarios = [{ id: 's1', name: 'what if', project: a.project, day0: 0 }]; try { a.saveScenarios(); } catch (e) { return 'threw ' + e.message; } return localStorage.getItem(a.scenarioKey()) || ''; });
  ok(scen.length > 10 && !/F13j|"F13"/.test(scen) && /F70/.test(scen), 'a stored scenario keeps the small ext data (F70) but not the Spider carry (' + scen.length + ' chars)');
  await app(pg, () => { window.__wsApp.scenarios = []; });
  await app(pg, () => window.__wsApp.projSaveVersion(window.__wsApp._custom.proj.cutoffId)); await pg.waitForTimeout(900);
  await open(pg, 'F12');
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.project && window.__wsApp.project.spiderSource, null, { timeout: 15000 }).catch(() => {});
  await pg.waitForTimeout(600);
  const kept = await app(pg, () => { const e = window.__wsApp.project.ext || {}; return { docs: e.F70 && e.F70.docs.length, note: e.F65 && e.F65.notes.A[0].text, j: !!e.F13j, label: window.__wsApp._custom && window.__wsApp._custom.proj && window.__wsApp._custom.proj.label }; });
  ok(kept.docs === 1 && kept.note === 'kept note' && kept.j, 'after Save version and a reload: the document, the accepted note and the Spider carry are on the new version (' + kept.label + ')');
  await pg.context().close();
}
{
  const pg = await page();
  await open(pg, 'F13');
  await pg.setInputFiles('[data-testid="f13-drop-input"]', tsvFiles(spiderFile()));
  await pg.waitForSelector('[data-testid="f13-order"]'); await pg.click('[data-testid="f13-order-mdy"]'); await pg.waitForSelector('[data-testid="f13-import"]');
  await pg.click('[data-testid="f13-import"]'); await pg.waitForTimeout(900);
  if (await pg.isVisible('[data-testid="parent-new"]').catch(() => false)) { await pg.click('[data-testid="parent-new"]', { force: true }); await pg.waitForTimeout(800); }
  await app(pg, () => { const a = window.__wsApp; if (a._custom && a._custom.proj) a.projSaveVersion(a._custom.proj.cutoffId); });
  await pg.waitForTimeout(600);
  ok(await app(pg, () => !!(window.__wsApp.project.ext && window.__wsApp.project.ext.F13 && window.__wsApp.project.ext.F13.tables.oper)), 'the table carry is on the imported project (saved or open)');
  await pg.context().close();
}

// ---------------------------------------------------------------- the real window host
console.log('Through the real window host');
{
  const pg = await page();
  await pg.goto(BASE); await pg.waitForSelector('.gtop'); await pg.waitForSelector('[data-testid="ws-status"]', { timeout: 30000 });
  for (const id of ['F12', 'F13', 'F16', 'F45', 'F65', 'F70']) {
    const r = await app(pg, (fid) => window.__wsApp.wsOpen(fid), id);
    await pg.waitForSelector('[data-testid^="ws-win-"] .c7', { timeout: 20000 }).catch(() => {});
    const n = await pg.locator('[data-testid^="ws-win-"] .c7').count();
    ok(r.ok && n >= 1, id + ' opens in the real window host (' + n + ' c7 windows open)');
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(150);
  }
  ok(await app(pg, () => ['F12', 'F13', 'F16', 'F45', 'F65', 'F70'].every(id => !!window.__wsApp.wsFeature(id))), 'all six are registered features (Project Window, palette and rails read the registry)');
  await app(pg, () => { for (const id of ['F12', 'F13', 'F16', 'F45', 'F65', 'F70']) window.__wsApp.wsClose(id); });
  await pg.waitForTimeout(300);
  await pg.click('[data-testid="export-toggle"]'); await pg.click('[data-testid="export-dialog"]');
  await pg.waitForSelector('[data-testid^="ws-win-"] [data-testid="f12"]', { timeout: 15000 });
  ok(true, 'the header Export menu opens the export dialog (F12) in the window host');
  await pg.click('[data-testid="export-toggle"]'); await pg.click('[data-testid="export-publish"]');
  await pg.waitForSelector('[data-testid^="ws-win-"] [data-testid="f65"]', { timeout: 15000 });
  ok(true, 'and Publish (F65)');
  await pg.context().close();
}

console.log(errors.length ? 'ERRORS: ' + errors.join(' | ') : 'no page errors');
if (errors.length) fails++;
await browser.close();
console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
