// W4 column lists from the P6 catalogue (TASKPROC, TASKACTV, UDFTYPE / UDFVALUE). Captions trimmed.
export interface P6BpColumnDef {
  field: string;
  group: string;
  key: string;
}

export const STEP_CATALOGUE: P6BpColumnDef[] = [
  { field: 'proj_id', group: 'general', key: 'ws.p6bp4.col_project' },
  { field: 'seq_num', group: 'general', key: 'ws.p6bp4.col_seq' },
  { field: 'proc_name', group: 'general', key: 'ws.p6bp4.col_step' },
  { field: 'complete_flag', group: 'general', key: 'ws.p6bp4.col_done' },
  { field: 'proc_wt', group: 'general', key: 'ws.p6bp4.col_weight' },
  { field: 'complete_pct', group: 'general', key: 'ws.p6bp4.col_spct' },
  { field: 'proc_descr', group: 'general', key: 'ws.p6bp4.col_sdesc' },
  { field: 'row_count', group: 'general', key: 'ws.p6bp4.col_scount' },
  { field: 'proc_pct', group: 'general', key: 'ws.p6bp4.col_wpct' },
];
export const STEP_DEFAULT: string[] = ['proc_name', 'complete_flag'];

export const CODE_CATALOGUE: P6BpColumnDef[] = [
  { field: 'actv_code_type', group: 'general', key: 'ws.p6bp4.col_code' },
  { field: 'short_name', group: 'general', key: 'ws.p6bp4.col_cval' },
  { field: 'actv_code_name', group: 'general', key: 'ws.p6bp4.col_cdesc' },
  { field: 'proj_id', group: 'general', key: 'ws.p6bp4.col_project' },
  { field: 'row_count', group: 'general', key: 'ws.p6bp4.col_ccount' },
];
export const CODE_GRID: string[] = ['actv_code_type', 'short_name', 'actv_code_name'];

export const UDF_CATALOGUE: P6BpColumnDef[] = [
  { field: 'udf_type_name', group: 'general', key: 'ws.p6bp4.col_udf' },
  { field: 'logical_data_type', group: 'general', key: 'ws.p6bp4.col_dtype' },
  { field: 'udf_text', group: 'general', key: 'ws.p6bp4.col_uval' },
  { field: 'udf_type_label', group: 'general', key: 'ws.p6bp4.col_utitle' },
  { field: 'table_name', group: 'general', key: 'ws.p6bp4.col_table' },
  { field: 'super_flag', group: 'general', key: 'ws.p6bp4.col_secure' },
  { field: 'row_count', group: 'general', key: 'ws.p6bp4.col_ucount' },
  { field: 'value_count', group: 'general', key: 'ws.p6bp4.col_uvcount' },
];
export const UDF_GRID: string[] = ['udf_type_name', 'logical_data_type', 'udf_text'];
