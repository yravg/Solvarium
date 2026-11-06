// Activity table layouts (P6BP wave W7). Keys ws.p6bp7.*. English is the P6 caption.
const T = [
  ['ws.p6bp7.lay_p6_wbs', 'Classic WBS', 'WBS klasik'],
  ['ws.p6bp7.tip_p6_wbs', 'Classic WBS: Activity ID, Name, Start, Finish. Pastel WBS bands. Bottom panel hidden.', 'WBS klasik: ID aktivitas, nama, mulai, selesai. Pita WBS pastel. Panel bawah disembunyikan.'],
  ['ws.p6bp7.lay_p6_gantt', 'Gantt Chart', 'Bagan Gantt'],
  ['ws.p6bp7.tip_p6_gantt', 'Gantt Chart: cost, labor units, roles and resources. Bottom panel opens on Resources.', 'Bagan Gantt: biaya, unit tenaga, peran dan sumber daya. Panel bawah terbuka di Sumber daya.'],
  ['ws.p6bp7.lay_p6_schedule', 'Classic Schedule', 'Jadwal klasik'],
  ['ws.p6bp7.tip_p6_schedule', 'Classic Schedule: duration, remaining, percent complete and float. Bottom panel opens on General.', 'Jadwal klasik: durasi, sisa, persen selesai dan float. Panel bawah terbuka di Umum.'],
  ['ws.p6bp7.col_id', 'Activity ID', 'ID aktivitas'],
  ['ws.p6bp7.col_name', 'Activity Name', 'Nama aktivitas'],
  ['ws.p6bp7.col_start', 'Start', 'Mulai'],
  ['ws.p6bp7.col_finish', 'Finish', 'Selesai'],
  ['ws.p6bp7.col_dur', 'Original Duration', 'Durasi asli'],
  ['ws.p6bp7.col_remain', 'Remaining Duration', 'Durasi tersisa'],
  ['ws.p6bp7.col_sched', 'Schedule % Complete', '% selesai jadwal'],
  ['ws.p6bp7.col_tf', 'Total Float', 'Float total'],
  ['ws.p6bp7.col_cost', 'Budgeted Total Cost', 'Biaya total dianggarkan'],
  ['ws.p6bp7.col_units', 'Actual Labor Units', 'Unit tenaga aktual'],
  ['ws.p6bp7.col_roles', 'Roles', 'Peran'],
  ['ws.p6bp7.col_res', 'Resources', 'Sumber daya'],
  ['ws.p6bp7.filter_normal', 'Normal', 'Normal'],
];

export default { en: Object.fromEntries(T.map(([k, e]) => [k, e])), id: Object.fromEntries(T.map(([k, , i]) => [k, i])) };
