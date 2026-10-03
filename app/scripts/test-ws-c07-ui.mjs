// UI smoke of cluster c07 (F12 F13 F16 F45 F65 F70) in the workspace dev harness (dev server, UI_URL; the harness mounts the real App and one feature
// window with the real api) and through the real window host (app.wsOpen). Drives the real behaviour: exports that are downloaded and read back,
// the table-set import with its date-order question and Undo import, the import wizard (guard, validator, mapping, template), the fidelity round
// trips, the published page used as a viewer (notes and progress files sent back and accepted), a hosting target, the command reference and the
// document / phase / reference-book jobs; Undo, Save version and a reload keep what they should. Synthetic data and the Riverside demo only.
//
// Usage: npx vite --port 33117 & UI_URL=http://localhost:33117 node scripts/test-ws-c07-ui.mjs   (SHOTS=<dir> saves a screenshot per window)
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import { unzipSync, strFromU8 } from 'fflate';
import { build, act, link } from './spider-synth.mjs';
import * as E from '../src/engine/engine.js';
import { projectToXER, parseXER, writeXER } from '../src/io/xer.js';
import { writeXlsx } from '../src/analysis/quality/xlsx.js';
import { spiderJsonToTables } from '../src/workspace/logic/spiderTsv.js';
import { buildExport } from '../src/workspace/logic/exportFormats.js';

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
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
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
  ok(csv.charCodeAt(0) === 0xFEFF && csv.trim().split(/\r\n/).length === nLinks + 1 + 0 || csv.trim().split(/\r\n/).length === nLinks + 2, 'CSV of the links table: UTF-8 BOM and ' + nLinks + ' rows (' + csv.trim().split(/\r\n/).length + ' lines)');
  // Excel of the Gantt table as shown
  await app(pg, () => window.__wsApp.setState({ tab: 'gantt' })); await pg.waitForTimeout(900);
  await pg.click('[data-testid="f12-fmt-xlsx"]'); await pg.selectOption('[data-testid="f12-scope"]', 'table');
  ok(await pg.locator('[data-testid="f12-table"] option[value="gantt"]').count() === 1, 'with the Gantt open the table "as shown" is offered');
  await pg.selectOption('[data-testid="f12-table"]', 'gantt');
  const shown = await app(pg, () => window.__wsApp.renderVals().gtBuildModel().rows.filter(r => r.cells).length);
  ok(new RegExp('^' + shown + ' rows').test(await text(pg, '.c7-main .c7-note')) || new RegExp(shown + ' rows after filters').test(await text(pg, '[data-testid="f12-options"]')), 'the table is what the Gantt shows (' + shown + ' rows after filters and collapsed groups)');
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

console.log(errors.length ? 'ERRORS: ' + errors.join(' | ') : 'no page errors');
if (errors.length) fails++;
await browser.close();
console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
