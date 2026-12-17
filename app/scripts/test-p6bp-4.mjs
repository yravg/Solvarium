// P6 Activity Details wave W4: codes, notebook, steps, user fields, summary. No browser.
// node scripts/test-p6bp-4.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { xerUserData } from '../src/workspace/logic/importWizard.js';
import { codeRows, setCode } from '../src/workspace/logic/inspectorDetail.js';
import * as W from '../src/workspace/p6bp/w4.js';
import { CODE_CATALOGUE, CODE_GRID, STEP_CATALOGUE, STEP_DEFAULT, UDF_CATALOGUE, UDF_GRID } from '../src/workspace/p6bp/columns4.js';
import strings from '../src/i18n/ws/p6bp4.json' with { type: 'json' };

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

const act = (extra = {}) => ({ activities: [{ id: 'A', name: 'A', dur: 10, preds: [], req: {}, ...extra }], resources: [] });

eq(Object.keys(strings.en).sort(), Object.keys(strings.id).sort(), 'English and Indonesian have the same ws.p6bp4 keys');
const dir = fileURLToPath(new URL('../src/workspace/p6bp/', import.meta.url));
const used = new Set();
for (const f of readdirSync(dir)) if (f.endsWith('.jsx') || f.endsWith('.js')) for (const m of readFileSync(dir + f, 'utf8').matchAll(/['"]ws\.p6bp4\.[a-z0-9_.]+['"]/g)) used.add(m[0].slice(1, -1));
eq([...used].filter(k => !strings.en[k] || !strings.id[k]), [], 'every ws.p6bp4 key used under p6bp/ exists in en and id');
for (const f of ['Codes.jsx', 'Notebook.jsx', 'Steps.jsx', 'Udf.jsx', 'Summary.jsx']) ok(!readFileSync(dir + f, 'utf8').includes('dangerouslySetInnerHTML'), f + ' shows memo text as text');

const px = { tables: {
  UDFTYPE: { rows: [] }, UDFVALUE: { rows: [] }, RISKTYPE: { rows: [] }, PROJRISK: { rows: [] }, TASKRISK: { rows: [] },
  ACTVTYPE: { rows: [{ actv_code_type_id: '1', actv_code_type: 'Resp' }] },
  ACTVCODE: { rows: [{ actv_code_id: '9', actv_code_type_id: '1', short_name: 'ENG', actv_code_name: 'Engineering' }] },
  TASKACTV: { rows: [{ task_id: 't1', actv_code_id: '9', actv_code_type_id: '1' }] },
}};
const ud = xerUserData(px, { t1: 'A' });
eq(ud.codes.A.Resp, 'ENG', 'the assigned code value stays the short name');
eq(ud.codeTypes[0].desc.ENG, 'Engineering', 'ACTVCODE actv_code_name is kept as the value description');
const coded = { activities: [{ id: 'A', name: 'A', dur: 1, preds: [], req: {}, codes: [] }], ext: { F16: ud } };
eq(W.codeDescription(coded, 'Resp', 'ENG'), 'Engineering', 'the Codes grid reads that description');
const cleared = setCode(coded, 'A', 'Resp', '');
ok(cleared.ok && !codeRows(cleared.project, 'A').find(r => r.type === 'Resp').value, 'Remove clears the code through setCode');
const assigned = setCode(cleared.project, 'A', 'Resp', 'ENG');
eq(codeRows(assigned.project, 'A').find(r => r.type === 'Resp').value, 'ENG', 'Assign writes one code value');

eq(W.safeMemo('<script>alert(1)</script><p>Wear a hat</p>'), 'Wear a hat', 'imported HTML memo text is safe text, script dropped');
const imported = W.applyW4Import({
  project: { activities: [{ id: 'A', steps: [{ name: 'Dig', weight: 1, pct: 0 }] }] },
  meta: { taskIdMap: { 1: 'A' } },
}, { tables: {
  MEMOTYPE: { rows: [{ memo_type_id: '7', memo_type: 'Safety' }] },
  TASKMEMO: { rows: [{ memo_id: '3', task_id: '1', memo_type_id: '7', task_memo: '<script>bad()</script><p>Wear a hat</p>' }] },
  TASKPROC: { rows: [{ task_id: '1', seq_num: '1', proc_name: 'Dig', proc_descr: '<b>Hole</b>' }] },
}});
eq(W.notebookOf(imported.project, 'A'), [{ id: 'p63', topic: 'Safety', text: 'Wear a hat' }], 'a memo shows under its topic');
eq(imported.project.activities[0].steps[0].desc, 'Hole', 'a step keeps its description');
const fromNotes = W.notebookOf({ ext: { U04: { notes: { A: [{ id: 'p61', text: 'Constraint rationale\nWeather window' }] } } } }, 'A');
eq(fromNotes, [{ id: 'p61', topic: 'Constraint rationale', text: 'Weather window' }], 'a flattened import still splits topic and text');
let topics = W.addTopic([], 'Safety', 'n1');
topics = W.setTopicText(topics, 'n1', 'Hats');
eq(W.deleteTopic(topics, 'n1'), [], 'delete removes the picked topic');
eq(W.addTopic(topics, 'Safety', 'n1'), topics, 'a second add of the same topic is refused before delete restores an empty list');

const steps = [{ name: 'Dig', weight: 1, pct: 0, desc: '' }, { name: 'Pour', weight: 3, pct: 0, desc: '' }];
eq(W.setStepDone(steps, 0, true)[0].pct, 100, 'Completed sets the step to 100 %');
eq(W.weightPercent(steps, 1), 75, 'step weight percent is the share of the weights');
eq(W.moveItem(steps, 1, -1).map(s => s.name), ['Pour', 'Dig'], 'move up reorders');
const phys = { steps: W.setStepDone(steps, 0, true), p6: { pctType: 'CP_Phys' } };
eq(W.physicalFromSteps(phys), 25, 'Physical % is the weighted step completion');
eq(W.physicalFromSteps({ ...phys, p6: { pctType: 'CP_Drtn' } }), null, 'a duration percent type does not take the step weight');
const saved = W.withSteps(act({ steps, p6: { pctType: 'CP_Phys' } }), 'A', W.setStepDone(steps, 0, true));
eq(saved.activities[0].p6.phys, 25, 'the stored physical percent follows the steps');
const ext = W.saveTemplate({}, 'Pouring', steps);
eq(W.pasteSteps([{ name: 'One', weight: 1, pct: 0, desc: '' }], W.templateSteps(ext, 'Pouring')).length, 3, 'a template pastes onto the activity steps');

const fields = act();
fields.ext = {
  F49: { fields: [{ code: 'Zone', name: 'Zone', type: 'text' }], values: { A: { Zone: 'North' } }, renames: {} },
  F16: { userFields: [{ id: '1', label: 'Phase', type: 'FT_TEXT' }, { id: '2', label: 'Empty', type: 'FT_TEXT' }], values: { A: { Phase: '1' } }, codeTypes: [], codes: {} },
};
const urows = W.udfRows(fields, 'A');
ok(urows.some(r => r.name === 'Zone' && r.value === 'North') && urows.some(r => r.name === 'Phase' && r.value === '1'), 'F49 and imported F16 values share the grid');
eq(W.visibleUdf(urows, true).some(r => r.name === 'Empty'), false, 'hide empty rows drops a field with no value');
eq(W.f16Value(fields.ext.F16, 'A', 'Phase', '2').values.A.Phase, '2', 'an edit returns the F16 value for setExt');

const two = {
  activities: [{ id: 'A', dur: 8, req: { L1: 192, L2: 192 }, preds: [] }],
  resources: [{ id: 'L1', type: 'RT_Labor' }, { id: 'L2', type: 'RT_Labor' }],
};
eq(W.summaryTable(two, two.activities[0], 'units').rows[0].cells, [384, 0, 384, 0, 384, 0], 'two 192-unit labor assignments read 384 / 0 / 384 / 0 % / 384');
const cost = W.summaryTable({ ...two, resources: two.resources.map(r => ({ ...r, rate: 2 })) }, { ...two.activities[0], dur: 1 }, 'cost');
eq(cost.rows[0].id, 'laborCost', 'display cost shows cost rows');
eq(cost.rows[0].cells[0], 768, 'labor cost is units times rate times duration');
const dates = W.summaryTable(two, { ...two.activities[0], tgtStart: 0, tgtFinish: 8 }, 'dates');
eq(dates.columns, ['planned', 'actual', 'remaining'], 'display dates shows planned, actual and remaining');
eq(dates.rows[0].cells[0], 0, 'planned start is the stored day');

ok(STEP_DEFAULT.includes('proc_name') && STEP_DEFAULT.includes('complete_flag'), 'steps open on Step Name and Completed');
ok(STEP_CATALOGUE.some(c => c.field === 'proc_pct' && c.key === 'ws.p6bp4.col_wpct'), 'the chooser can add Step Weight Percent');
ok(CODE_GRID.length === 3 && CODE_CATALOGUE.length >= 3 && UDF_GRID.length === 3 && UDF_CATALOGUE.some(c => c.field === 'udf_type_name'), 'codes and user fields keep their three columns');
ok(!readFileSync(new URL('../src/io/readSchedule.js', import.meta.url), 'utf8').includes('../workspace/'), 'readSchedule.js does not import workspace');

console.log('test-p6bp-4: ' + n + ' checks');
