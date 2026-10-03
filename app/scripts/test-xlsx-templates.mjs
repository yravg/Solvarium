// Import-template registry: P6 activity-table layout. Real CPOC fixture SKIPs when absent (confidential, outside repo).
import { existsSync, readFileSync } from 'node:fs';
import { writeXlsx } from '../src/analysis/quality/xlsx.js';
import { taskSheetToProject, listWorkbookSheets } from '../src/io/xlsxGantt.js';
import { importWithTemplates, cellSerial } from '../src/io/xlsxTemplates.js';
import { readSchedule } from '../src/io/readSchedule.js';
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? 'PASS  ' : 'FAIL  ') + m); };

ok(Math.abs(cellSerial('28-Oct-25 01:00*') - (45958 + 1 / 24)) < 1e-6 && cellSerial('28-Sep-26 00:00*') === 46293 && cellSerial('05-Jan-26 A') === 46027 && cellSerial('nope') === null, 'P6 text dates parse (time, * and A suffixes)');

const buf = writeXlsx([{ name: 'P6', rows: [
  ['Activity ID', 'Activity Name', 'Remaining Duration', 'Start', 'Finish', 'Total Float'],
  ['PRJ', 'Project', 10, 46000, 46010, 0],
  ['  PRJ.1', '', 5, 46000, 46005, 0],
  ['    A-10', 'Mobilise', 3, 46000, 46003, 0],
  ['    A-20', 'Install', 2, 46003, 46005, 2],
  ['    M-10', 'Handover', 0, '02-Jan-26 00:00*', null, 0],
  ['  PRJ.2', '', 0, null, null, 0],
  ['    A-30', 'Test', 5, 46005, 46010, 1]] }]);
let threw = null; try { taskSheetToProject(buf); } catch (e) { threw = e; }
ok(threw && /No task table/.test(threw.message), 'standard task-table reader still refuses this layout (unchanged)');
const r = importWithTemplates(buf);
const ids = r.project.activities.map(a => a.id);
ok(r && ids.join() === 'START,A-10,A-20,M-10,A-30', 'summary rows become WBS, tasks keep P6 ids: ' + ids.join());
ok(r.project.activities.find(a => a.id === 'A-30').wbs.startsWith('PRJ.2') && r.meta.asPlanned['A-20'].float === 2 && r.meta.template.id === 'p6-activity-table', 'WBS from indent, float and template id kept');
ok(r.meta.importSummary.milestones === 1 && r.project.activities.find(a => a.id === 'M-10').dur === 0, 'one-date row is a milestone');
const via = readSchedule(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), 'x.xlsx');
ok(via.kind === 'XLSX' && via.project.activities.length === 5, 'readSchedule dispatch falls through to the registry');

const ab = u => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength);
const two = writeXlsx([{ name: 'Notes', rows: [['nothing here']] }, { name: 'P6', rows: [['Activity ID', 'Activity Name', 'Remaining Duration', 'Start', 'Finish'], ['A1', 'x', 1, 46000, 46001]] }]);
ok(JSON.stringify(listWorkbookSheets(two).map(s => s.name)) === '["Notes","P6"]', 'listWorkbookSheets returns every sheet');
ok(readSchedule(ab(two), 'x.xlsx', { sheet: 'P6' }).project.activities.length === 2, 'opts.sheet selects the sheet to read');
let bad = null; try { readSchedule(ab(two), 'x.xlsx', { sheet: 'Notes' }); } catch (e) { bad = e; }
ok(!!bad, 'a chosen sheet without a task table is refused, not silently swapped');
const REAL = 'C:/Users/Enrico D. Marlon/OneDrive/(88) NexPlan Solutions/P6/(0) All P6/Excel gantt chart/CPOC7/CPOC7T&I_SCH_SEP26.xlsx';
if (existsSync(REAL)) {
  const b = readFileSync(REAL); const x = readSchedule(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), 'CPOC7T&I_SCH_SEP26.xlsx');
  const s = x.meta.importSummary; console.log('      ', JSON.stringify(s), x.meta.day0, x.project.horizon);
  ok(x.project.activities.length - 1 === s.tasks && s.tasks > 1000, 'real CPOC file imports ' + s.tasks + ' activities');
} else console.log('SKIP  real CPOC file not found');
// AI mapper with a stubbed model (no network): validation, dry run, learning and reuse
import { aiMapWorkbook, loadLearned, saveLearned } from '../src/io/xlsxAiMap.js';
const odd = writeXlsx([{ name: 'Plan', rows: [['WBS', 'Task', 'From', 'To', 'Hrs'], ['1', 'Dig', 46000, 46003, 8], ['2', 'Pipe', 46003, 46006, 8]] }]);
const good = async () => ({ text: '{"columns":{"id":"WBS","name":"Task","start":"From","finish":"To"},"indentWbs":false,"note":"x"}' });
const ai = await aiMapWorkbook(odd, good);
ok(ai.result && ai.result.project.activities.length === 3 && ai.template.builtin === false, 'AI mapping (stub) imports an unknown layout through the same parser');
const hall = await aiMapWorkbook(odd, async () => ({ text: '{"columns":{"id":"WBS","start":"Begin","finish":"To"}}' }));
ok(/not a column/.test(hall.error), 'a hallucinated column name is rejected');
ok(/valid JSON/.test((await aiMapWorkbook(odd, async () => ({ text: 'sorry' }))).error), 'non-JSON model output is refused');
const mem = { d: {}, getItem(k) { return this.d[k] ?? null; }, setItem(k, v) { this.d[k] = v; } };
saveLearned({ ...ai.template, id: 'p6-activity-table' }, {}, mem);
ok(loadLearned(mem).length === 0, 'a learned template can never shadow a built-in id');
saveLearned(ai.template, { file: 'x.xlsx' }, mem);
const reused = importWithTemplates(odd, {}, loadLearned(mem));
ok(reused && reused.meta.template.id === ai.template.id, 'learned template is reused on the next import without the model');
const sp = writeXlsx([{ name: 'S', rows: [['Task (id)', 'Name', 'Start [d]', 'End+'], ['T1', 'a', 46000, 46002]] }]);
const spec = await aiMapWorkbook(sp, async () => ({ text: '{"columns":{"id":"Task (id)","name":"Name","start":"Start [d]","finish":"End+"}}' }));
ok(spec.result && spec.result.project.activities.length === 2, 'headers with regex characters map correctly');

// ---------------------------------------------------------------- WP2: one blank formatted template per import type
console.log('\n— import templates (Templates menu): each one re-imports through its own reader —');
{
  const T = await import('../src/io/importTemplates.js');
  const { unzipSync, strFromU8 } = await import('fflate');
  const E = await import('../src/engine/engine.js');
  const { xmlProblem } = await import('../src/io/importCheck.js');
  const { en, id: idTable } = await Promise.all([import('../src/i18n/en.js'), import('../src/i18n/id.js')]).then(([a, b]) => ({ en: a.default, id: b.default }));
  const project = E.buildConstruction();
  ok(T.IMPORT_TEMPLATES.map(t => t.id).join() === 'schedule,estimates,risks,eot,benchmarks,contract,progress', 'seven templates: schedule, estimates, risks, eot, benchmarks, contract, progress');
  for (const t of T.IMPORT_TEMPLATES) {
    for (const [label, ctx] of [['blank', {}], ['with the open project', { project }]]) {
      const bytes = T.buildImportTemplate(t.id, ctx), r = T.readImportTemplate(t.id, bytes, ctx);
      ok(bytes instanceof Uint8Array && r.ok && r.errors.length === 0, t.id + ' (' + label + '): builds and re-imports without errors · ' + r.count + ' row(s)' + (r.blank ? ' (blank)' : ''));
    }
    const bytes = T.buildImportTemplate(t.id, { project }), pkg = unzipSync(bytes);
    const parts = Object.keys(pkg).filter(n => /\.(xml|rels)$/.test(n));
    ok(parts.every(n => xmlProblem(strFromU8(pkg[n])) === null || /\.rels$/.test(n)), t.id + ': every XML part of the workbook is well formed');
    const sheet1 = strFromU8(pkg['xl/worksheets/sheet1.xml']);
    ok(strFromU8(pkg['xl/styles.xml']).includes('<cellXfs count="5">') && /<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"\/>/.test(sheet1) && /<row r="1" ht="32" customHeight="1"><c r="A1" s="1"/.test(sheet1) && /<cols>/.test(sheet1), t.id + ': formatted: header row styled and frozen, column widths set');
    ok(/name="Read me"/.test(strFromU8(pkg['xl/workbook.xml'])) && strFromU8(pkg['[Content_Types].xml']).includes('/xl/styles.xml'), t.id + ': a Read me sheet comes last and styles are registered');
    const again = T.buildImportTemplate(t.id, { project });
    ok(Buffer.compare(Buffer.from(bytes), Buffer.from(again)) === 0, t.id + ': two builds are byte-identical (fixed zip timestamps)');
    ok(typeof en[t.label] === 'string' && typeof idTable[t.label] === 'string', t.id + ': menu label in en and id (' + t.label + ')');
  }
  for (const k of ['import.tpl_menu', 'import.tpl_hint', 'import.tpl_blank']) ok(en[k] && idTable[k], 'i18n ' + k + ' in en and id');
  // the schedule layout is the one the standard task-table reader takes
  const sch = T.readImportTemplate('schedule', T.buildImportTemplate('schedule'));
  ok(sch.data.project.activities.map(a => a.name).join('|').includes('Example task 1') && sch.data.project.activities.some(a => a.wbs === 'Example group: a second WBS group'), 'schedule template: WBS groups and example tasks read back');
  const viaSchedule = (await import('../src/io/readSchedule.js')).readSchedule(ab(T.buildImportTemplate('schedule')), 'schedmate-template-schedule.xlsx');
  ok(viaSchedule.kind === 'XLSX' && viaSchedule.project.activities.length === 4, 'schedule template opens through the normal Excel import');
  // three-point estimates: a filled template reads back through the app reader
  const { uncertaintyToWorkbook } = await import('../src/io/xlsxGantt.js');
  const est = T.buildImportTemplate('estimates', { project }), plain = uncertaintyToWorkbook(project, {});
  const estRead = T.readImportTemplate('estimates', est, { project }), plainRead = (await import('../src/io/xlsxGantt.js')).readUncertaintyWorkbook(plain, project);
  ok(est.length > plain.length && estRead.ok && JSON.stringify(estRead.data.skipped) === JSON.stringify(plainRead.skipped), 'estimates: formatted template reads exactly like the plain uncertainty workbook it is built on');
  const filled = uncertaintyToWorkbook(project, { [project.activities.find(a => a.dur > 2).id]: { o: 1, ml: 2, p: 5, dist: 'tri', basis: 'test' } });
  ok(T.readImportTemplate('estimates', filled, { project }).count === 1, 'estimates: a filled row is read');
  // eot register round trip and refusals
  const reg = { milestones: [{ id: 'M010', name: 'Mech. complete', act: 'A60', contract: '2025-03-14', claims: [{ ev: 'EV-01', claimed: 12, awarded: 8, notice: 'L-014', noticeDays: 3, limitDays: 5 }, { ev: 'EV-02', claimed: 4, status: 'time-barred' }] }, { id: 'M020', name: 'Handover', act: '', contract: '2025-05-02', claims: [] }] };
  const eotBack = T.eotFromWorkbook(T.eotToWorkbook(reg));
  ok(eotBack.ok && JSON.stringify(eotBack.register) === JSON.stringify({ milestones: [{ id: 'M010', name: 'Mech. complete', act: 'A60', contract: '2025-03-14', claims: [{ ev: 'EV-01', claimed: 12, awarded: 8, noticeDays: 3, limitDays: 5, notice: 'L-014' }, { ev: 'EV-02', claimed: 4, status: 'time-barred' }] }, { id: 'M020', name: 'Handover', act: '', contract: '2025-05-02', claims: [] }] }) && eotBack.milestones === 2 && eotBack.claims === 2, 'eot: a register survives the workbook (milestones, dates as date cells, claims, pending award stays empty)');
  const { writeXlsx } = await import('../src/analysis/quality/xlsx.js');
  const H = T.EOT_HEAD;
  const eotBad = (rows) => T.eotFromWorkbook(writeXlsx([{ name: 'x', rows: [H, ...rows] }]));
  let e1 = eotBad([['M1', 'A', '', 46100, 'EV-1', 5, 9, '', '', '', '']]);
  ok(!e1.ok && e1.errors.some(x => /awarded awarded over claimed|awarded_over_claimed|awarded over claimed/.test(x)), 'eot: an award above the claim is refused, naming the milestone and claim');
  e1 = eotBad([['M1', 'A', '', 'soon', 'EV-1', 5, 4, '', '', '', '']]);
  ok(!e1.ok && e1.errors.some(x => /row 2: Contract date "soon" is not a date/.test(x)), 'eot: a text that is not a date is refused with the row');
  e1 = eotBad([['M1', 'A', '', 46100, 'EV-1', 'many', '', '', '', '', ''], ['M1', 'A', '', 46100, 'EV-1', 1, '', '', '', '', ''], ['', 'x', '', 46100, '', '', '', '', '', '', '']]);
  ok(!e1.ok && e1.errors.some(x => /row 2: EoT claimed \(wd\) "many" is not a number/.test(x)) && e1.errors.some(x => /ev duplicate/.test(x)) && e1.errors.some(x => /row 4: Milestone ID is empty/.test(x)), 'eot: non-numeric claim, duplicate event and a row without a milestone ID are all listed');
  ok(!T.eotFromWorkbook(writeXlsx([{ name: 'x', rows: [['nope']] }])).ok && !T.eotFromWorkbook(new Uint8Array([1, 2, 3])).ok, 'eot: a sheet without the columns and a non-workbook are refused, not thrown');
  // benchmarks
  const lib = [{ label: 'Rev A', rev: 'R1', sector: 'Industrial', contractor: 'D&B', added: '2025-02-01', values: { logic: 0.05, hard: 0.02, neg: 0, float: 0.1, lags: 0.04, nonfs: 0.12, dur: 0.06, density: 1.8, score: 78 } }, { label: 'Rev B', rev: 'R2', sector: null, contractor: null, values: { density: 1.5 } }];
  const benchBack = T.benchmarkFromWorkbook(T.benchmarkToWorkbook(lib));
  ok(benchBack.ok && benchBack.count === 2 && benchBack.entries[0].values.logic === 0.05 && benchBack.entries[0].added === '2025-02-01' && benchBack.entries[1].values.density === 1.5 && benchBack.entries[1].sector === undefined, 'benchmarks: a library survives the workbook (percent metrics stay fractions)');
  const benchSheet = unzipSync(T.benchmarkToWorkbook(lib))['xl/worksheets/sheet1.xml'];
  ok(/<col min="6" max="6" width="14" customWidth="1" style="4"\/>/.test(strFromU8(benchSheet)) && /<col min="5" max="5" width="12" customWidth="1" style="2"\/>/.test(strFromU8(benchSheet)), 'benchmarks: percent metrics and the Added column carry percent / date column formats');
  const bb = T.benchmarkFromWorkbook(writeXlsx([{ name: 'x', rows: [['Label', 'Revision', 'Sector', 'Contractor', 'Added', ...['Missing logic', 'Hard constraints', 'Negative float', 'High float', 'Lags', 'Non-FS links', 'High duration', 'Logic density', 'Overall score']], ['Z', '', 'Retail', '', '', 'abc', '', '', '', '', '', '', '', '']] }]));
  ok(!bb.ok && bb.errors.some(x => /Missing logic "abc" is not a number/.test(x)) && bb.warnings.some(x => /Sector "Retail"/.test(x)), 'benchmarks: a non-numeric metric is refused; an unknown sector is a warning');
  // progress return with real proposals
  const prog = T.buildImportTemplate('progress', { project, projectCode: 'DEMO', round: 'R1' });
  const rowsOf = (await import('../src/io/xlsxGantt.js')).parseSheet;
  const pr = T.readImportTemplate('progress', prog, { project, projectCode: 'DEMO', round: 'R1' });
  ok(pr.ok && pr.count === 0, 'progress: the template is a valid return with no proposals yet');
  const wrongRound = T.readImportTemplate('progress', prog, { project, projectCode: 'DEMO', round: 'R2' });
  ok(!wrongRound.ok && /round/.test(wrongRound.errors[0]), 'progress: a return for another round is refused (the # round cell survives the workbook)');
  // contract setup
  const cs = T.readImportTemplate('contract', T.buildImportTemplate('contract', { project }), { project });
  ok(cs.ok && cs.warnings.some(w => /indirect_rate_week is empty/.test(w)), 'contract: blank setup template reads (empty fields are warnings, never zero)');
  // the menu
  const panel = readFileSync(new URL('../src/views/ImportPanel.jsx', import.meta.url), 'utf8');
  ok(/export function ImportTemplatesMenu/.test(panel) && /IMPORT_TEMPLATES\.map\(t =>/.test(panel) && /downloadImportTemplate\(id, \{ project \}\)/.test(panel) && /<ImportTemplatesMenu project=\{project\} \/>/.test(panel), 'ImportPanel: a Templates menu lists every template and downloads it');
  const { build } = await import('esbuild');
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
  const { join, dirname } = await import('node:path');
  const { fileURLToPath, pathToFileURL } = await import('node:url');
  const here = dirname(fileURLToPath(import.meta.url));
  const tmp = mkdtempSync(join(here, '../node_modules/.tpl-menu-'));
  const fwd = (p) => JSON.stringify(join(here, p).split(String.fromCharCode(92)).join('/'));
  writeFileSync(join(tmp, 'entry.jsx'), `export { default as Panel, ImportTemplatesMenu } from ${fwd('../src/views/ImportPanel.jsx')};
export { renderToStaticMarkup } from 'react-dom/server';
export { createElement } from 'react';`);
  const out = join(tmp, 'bundle.mjs');
  await build({ entryPoints: [join(tmp, 'entry.jsx')], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', loader: { '.js': 'jsx' }, external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'error' });
  const M = await import(pathToFileURL(out).href);
  rmSync(tmp, { recursive: true, force: true });
  const html = M.renderToStaticMarkup(M.createElement(M.Panel, { s: { kind: 'XER', name: 'x.xer', rows: [], flags: [], warnings: [] } })), alone = M.renderToStaticMarkup(M.createElement(M.ImportTemplatesMenu, { project }));
  ok(html.includes('data-testid="import-templates-btn"') && html.includes('Templates') && alone.includes('import-templates-btn'), 'the panel and the stand-alone menu render the Templates button');
}
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
