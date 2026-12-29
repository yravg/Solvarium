// Activity user-defined fields and activity codes in an XER export: UDFTYPE + UDFVALUE and ACTVTYPE + ACTVCODE + TASKACTV tables, so values
// such as the time-location start / finish positions travel with the file. Sources: a.uf (edited in SchedMate, wins) and what an import kept on
// the project (project.ext.F16: values, codes). The engine export does not write them; this adds them to the final text (after task ids are
// settled). Nothing to write, or a file that already carries the tables (an export with its source file), no change.
import { parseXER, writeXER } from './xer.js';
import { wasmXerAddUserFields } from '../engine/ioWasmBridge.ts';

export function addUserFields(text: string, project: Record<string, any>): string {
  const w = wasmXerAddUserFields(text, {
    activities: (project?.activities || []).map((a: Record<string, any>) => ({ id: String(a.id ?? ''), uf: a.uf || {} })),
    f16: (project?.ext && project.ext.F16) || project?.f16 || null,
  });
  if (w !== null) return w;
  const kept: Record<string, any> = (project.ext && project.ext.F16) || {};
  const ufOf = (a: Record<string, any>): Record<string, any> => ({ ...(kept.values && kept.values[a.id]), ...a.uf });
  const keys = new Map<string, boolean>(); // label -> every value numeric?
  for (const a of project.activities) for (const [k, v] of Object.entries(ufOf(a))) if (v !== '' && v != null) keys.set(k, (keys.get(k) ?? true) && Number.isFinite(+v));
  const codes: Record<string, Record<string, any>> = kept.codes || {}, dict: Record<string, any>[] = (kept.codeTypes || []).filter((t: Record<string, any>) => (t.values || []).length), hasCodes = Object.keys(codes).length > 0 || dict.length > 0;
  if (!keys.size && !hasCodes) return text;
  const px: Record<string, any> = parseXER(text), tasks: Record<string, any>[] = px.tables.TASK.rows, proj = px.tables.PROJECT.rows[0].proj_id;
  const taskOf = new Map<string, string>(tasks.filter(r => r.proj_id === proj).map(r => [r.task_code, r.task_id]));
  let changed = false;
  if (keys.size && !px.tables.UDFTYPE) {
    const typeId = new Map<string, string>([...keys.keys()].map((k, i) => [k, String(9100 + i + 1)]));
    px.tables.UDFTYPE = { fields: ['udf_type_id', 'table_name', 'udf_type_name', 'udf_type_label', 'logical_data_type', 'super_flag'], rows: [...keys].map(([k, numeric]) => ({ udf_type_id: typeId.get(k), table_name: 'TASK', udf_type_name: k, udf_type_label: k, logical_data_type: numeric ? 'FT_FLOAT' : 'FT_TEXT', super_flag: 'N' })) };
    const rows: Record<string, any>[] = [];
    for (const a of project.activities) for (const [k, v] of Object.entries(ufOf(a))) {
      const id = taskOf.get(a.id); if (id == null || v === '' || v == null) continue;
      rows.push({ udf_type_id: typeId.get(k), fk_id: id, proj_id: proj, udf_date: '', udf_number: keys.get(k) ? String(+v) : '', udf_text: keys.get(k) ? '' : String(v), udf_code_id: '' });
    }
    px.tables.UDFVALUE = { fields: ['udf_type_id', 'fk_id', 'proj_id', 'udf_date', 'udf_number', 'udf_text', 'udf_code_id'], rows };
    changed = true;
  }
  if (hasCodes && !px.tables.ACTVTYPE) {
    // one global code type per type name, one code per value of it: the values the import kept for the type (codeTypes[].values, also the
    // ones no activity carries) and every assigned value (the import keeps the value's short name)
    const types = new Map<string, string>(), vals = new Map<string, Record<string, any>>(), assign: Record<string, any>[] = [];
    const val = (type: string, v: unknown) => {
      if (!types.has(type)) types.set(type, String(9200 + types.size + 1));
      const key = type + '\t' + v; if (!vals.has(key)) vals.set(key, { actv_code_id: String(9300 + vals.size + 1), parent_actv_code_id: '', actv_code_type_id: types.get(type), actv_code_name: String(v), short_name: String(v), seq_num: String(vals.size + 1) });
      return vals.get(key)!;
    };
    for (const t of dict) for (const v of t.values) val(t.name, v);
    for (const a of project.activities) for (const [type, v] of Object.entries(codes[a.id] || {})) {
      const id = taskOf.get(a.id); if (id == null || v === '' || v == null) continue;
      const c = val(type, v);
      assign.push({ task_id: id, actv_code_type_id: c.actv_code_type_id, actv_code_id: c.actv_code_id, proj_id: proj });
    }
    px.tables.ACTVTYPE = { fields: ['actv_code_type_id', 'actv_short_len', 'seq_num', 'actv_code_type', 'proj_id', 'wbs_id', 'actv_code_type_scope'], rows: [...types].map(([name, id], i) => ({ actv_code_type_id: id, actv_short_len: String(Math.max(...[...vals.values()].filter(c => c.actv_code_type_id === id).map(c => c.short_name.length))), seq_num: String(i + 1), actv_code_type: name, proj_id: '', wbs_id: '', actv_code_type_scope: 'AS_Global' })) };
    px.tables.ACTVCODE = { fields: ['actv_code_id', 'parent_actv_code_id', 'actv_code_type_id', 'actv_code_name', 'short_name', 'seq_num'], rows: [...vals.values()] };
    px.tables.TASKACTV = { fields: ['task_id', 'actv_code_type_id', 'actv_code_id', 'proj_id'], rows: assign };
    changed = true;
  }
  return changed ? writeXER(px) : text;
}
