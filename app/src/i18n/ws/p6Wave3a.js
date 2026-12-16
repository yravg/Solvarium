const S = {
  'ws.p6w3a.f24_date_ph': ['YYYY-MM-DD or DD+3W', 'YYYY-MM-DD atau DD+3W'],
  'ws.p6w3a.f24_tree_title': ['Nested All/Any Group (DD / DD+3W / PS / PF)', 'Grup Bersarang Semua/Salah Satu (DD / DD+3W / PS / PF)'],
  'ws.p6w3a.f24_add_group': ['+ Group', '+ Grup'],
  'ws.p6w3a.f24_preset_dd3w': ['3W Lookahead (DD+3W)', 'Pratinjau 3 Minggu (DD+3W)'],
  'ws.p6w3a.f85_filter_gantt': ['Filter Gantt ({n})', 'Filter Gantt ({n})'],
  'ws.p6w3a.f85_clear_filter': ['Clear Gantt Filter', 'Hapus Filter Gantt'],
  'ws.p6w3a.f47_scurve_xlsx': ['S-Curve XLSX', 'Kurva-S XLSX'],
  'ws.p6w3a.f47_eh_xlsx': ['Earned Hours XLSX', 'Jam Perolehan XLSX'],
  'ws.p6w3a.f47_starter_title': ['Starter Scheduling Reports, Batch Runner & .rpt Import', 'Laporan Jadwal Bawaan, Batch & Impor .rpt'],
  'ws.p6w3a.f47_export_starter': ['Export Starter XLSX ({n})', 'Ekspor Laporan XLSX ({n})'],
  'ws.p6w3a.f47_run_batch': ['Run Batch ({n})', 'Jalankan Batch ({n})'],
  'ws.p6w3a.f47_dl_batch': ['Download Batch XLSX', 'Unduh Batch XLSX'],
  'ws.p6w3a.f47_batch_done': ['Batch completed: {n} reports ({r} total rows)', 'Batch selesai: {n} laporan ({r} total baris)'],
  'ws.p6w3a.f47_rpt_ph': ['Paste .rpt definition (TITLE=...; COLUMNS=task_code,task_name,total_float_hr_cnt)', 'Tempel definisi .rpt (TITLE=...; COLUMNS=task_code,task_name,total_float_hr_cnt)'],
  'ws.p6w3a.f47_rpt_import': ['Import .rpt', 'Impor .rpt'],
  'ws.p6w3a.f47_sel_4': ['Select 4', 'Pilih 4'],
  'ws.p6w3a.f47_sel_all': ['Select All 13', 'Pilih Semua 13'],
  'ws.p6w3a.f47_imported': ['Imported "{name}" ({area}): {cols}', 'Diimpor "{name}" ({area}): {cols}'],
};
export default {
  en: Object.fromEntries(Object.entries(S).map(([k, [e]]) => [k, e])),
  id: Object.fromEntries(Object.entries(S).map(([k, [, i]]) => [k, i])),
};
