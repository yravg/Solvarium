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
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
