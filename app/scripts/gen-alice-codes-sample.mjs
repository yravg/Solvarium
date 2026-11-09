// Builds public/uploads/alice-examples/sample-resource-by-code.xer, the synthetic sample of the "Load resources by code" (W04) and "Area density"
// (W19) guides (G45). Source: the built-in demo project (engine buildConstruction). Sample code types: "Trade" (Earthworks / Piling / Other) and
// "Area" (North for the first half of the activities, South for the rest).
// Usage: node scripts/gen-alice-codes-sample.mjs   (writes the file; the example test only checks it exists and carries the codes)
import { writeFileSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import * as X from '../src/io/xer.js';

const project = E.buildConstruction();
const px = X.parseXER(X.projectToXER(project, E.solveCPM(project), { start: '2024-07-15' })), T = px.tables, pid = T.PROJECT.rows[0].proj_id;
const tbl = (name, fields, rows) => { T[name] = { fields, rows: rows.map(v => Object.fromEntries(fields.map((f, i) => [f, String(v[i])]))) }; };
tbl('ACTVTYPE', ['actv_code_type_id', 'actv_short_len', 'seq_num', 'actv_code_type', 'proj_id', 'wbs_id', 'actv_code_type_scope'], [[11, 12, 1, 'Trade', pid, '', 'AS_Project'], [12, 12, 2, 'Area', pid, '', 'AS_Project']]);
tbl('ACTVCODE', ['actv_code_id', 'parent_actv_code_id', 'actv_code_type_id', 'actv_code_name', 'short_name', 'seq_num'],
  [[21, '', 11, 'Earthworks', 'Earthworks', 1], [22, '', 11, 'Piling', 'Piling', 2], [23, '', 11, 'Other', 'Other', 3], [24, '', 12, 'North', 'North', 1], [25, '', 12, 'South', 'South', 2]]);
const tradeOf = (name) => (/excavation|clearing|trenching/i.test(name) ? 21 : /piling/i.test(name) ? 22 : 23);
tbl('TASKACTV', ['task_id', 'actv_code_type_id', 'actv_code_id', 'proj_id'], T.TASK.rows.flatMap((r, i) => [[r.task_id, 11, tradeOf(r.task_name), pid], [r.task_id, 12, i < T.TASK.rows.length / 2 ? 24 : 25, pid]]));
writeFileSync(new URL('../public/uploads/alice-examples/sample-resource-by-code.xer', import.meta.url), X.writeXER(px));
