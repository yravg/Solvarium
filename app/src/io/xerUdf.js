// Activity user-defined fields (a.uf) in an XER export: UDFTYPE + UDFVALUE tables, so values such as the time-location start / finish positions
// travel with the file. The engine export does not write them; this adds them to the final text (after task ids are settled). No a.uf, no change.
import { parseXER, writeXER } from './xer.js';

export function addUserFields(text, project) {
  const keys = new Map(); // label -> every value numeric?
  for (const a of project.activities) for (const [k, v] of Object.entries(a.uf || {})) if (v !== '' && v != null) keys.set(k, (keys.get(k) ?? true) && Number.isFinite(+v));
  if (!keys.size) return text;
  const px = parseXER(text), tasks = px.tables.TASK.rows, proj = px.tables.PROJECT.rows[0].proj_id;
  const taskOf = new Map(tasks.filter(r => r.proj_id === proj).map(r => [r.task_code, r.task_id]));
  const typeId = new Map([...keys.keys()].map((k, i) => [k, String(9100 + i + 1)]));
  px.tables.UDFTYPE = { fields: ['udf_type_id', 'table_name', 'udf_type_name', 'udf_type_label', 'logical_data_type', 'super_flag'], rows: [...keys].map(([k, numeric]) => ({ udf_type_id: typeId.get(k), table_name: 'TASK', udf_type_name: k, udf_type_label: k, logical_data_type: numeric ? 'FT_FLOAT' : 'FT_TEXT', super_flag: 'N' })) };
  const rows = [];
  for (const a of project.activities) for (const [k, v] of Object.entries(a.uf || {})) {
    const id = taskOf.get(a.id); if (id == null || v === '' || v == null) continue;
    rows.push({ udf_type_id: typeId.get(k), fk_id: id, proj_id: proj, udf_date: '', udf_number: keys.get(k) ? String(+v) : '', udf_text: keys.get(k) ? '' : String(v), udf_code_id: '' });
  }
  px.tables.UDFVALUE = { fields: ['udf_type_id', 'fk_id', 'proj_id', 'udf_date', 'udf_number', 'udf_text', 'udf_code_id'], rows };
  return writeXER(px);
}
