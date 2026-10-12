// Strings of the status-bar calculation indicator (F25), part of cluster c04. They live in the bundled shell strings (not the lazy c04 module) because the
// status bar is always on screen, before any feature window has loaded the lazy strings.
const T = [
  ['ws.sb.calc_idle', 'calculated {time} · {kind}{ms} · {n} act', 'dihitung {time} · {kind}{ms} · {n} akt'],
  ['ws.sb.calc_idle_title', 'The last calculation of the schedule', 'Perhitungan jadwal terakhir'],
  ['ws.sb.calc_none', 'not calculated yet', 'belum dihitung'],
  ['ws.sb.calc_run', '{what} · {n} act {s} s', '{what} · {n} akt {s} dtk'],
  ['ws.sb.calc_cancel', 'Cancel', 'Batal'],
  ['ws.sb.calc_edited', 'edited · auto-recalc off · click to run F9', 'diubah · hitung otomatis mati · klik untuk menjalankan F9'],
  ['ws.sb.calc_edited_title', 'The schedule was edited after the last calculation: the diagrams still show that calculation', 'Jadwal diubah setelah perhitungan terakhir: diagram masih menampilkan perhitungan itu'],
  ['ws.sb.calc_auto', 'auto-recalc', 'hitung otomatis'],
  ['ws.sb.calc_auto_title', 'Recalculate diagrams automatically (project property): click to switch', 'Hitung ulang diagram otomatis (properti proyek): klik untuk mengganti'],
  ['ws.sb.calc_on', 'on', 'aktif'],
  ['ws.sb.calc_off', 'off', 'mati'],
  ['ws.sb.calc_cpm', 'CPM', 'CPM'],
  ['ws.sb.calc_peaks', 'peaks', 'puncak'],
  ['ws.sb.calc_costs', 'costs', 'biaya'],
  ['ws.sb.calc_rcs', 'RCS', 'RCS'],
  ['ws.sb.delay_limit', 'limit {id} reached: waits {d} d', 'batas {id} tercapai: menunggu {d} h'],
  ['ws.sb.calc_level', 'RCS', 'RCS'],
];

export default { en: Object.fromEntries(T.map(([k, e]) => [k, e])), id: Object.fromEntries(T.map(([k, , i]) => [k, i])) };
