// UI-003 strings (window F88 Workspace panes): [en, id] pairs. Loaded by the window chunk (addStrings).
const S = {
  'ws.pl9.panes': ['Panes', 'Panel'],
  'ws.pl9.left': ['Left: grid + Gantt', 'Kiri: tabel + Gantt'],
  'ws.pl9.right': ['Right: view', 'Kanan: tampilan'],
  'ws.pl9.agent': ['Agent panel', 'Panel agen'],
  'ws.pl9.views': ['Right pane view', 'Tampilan panel kanan'],
  'ws.pl9.none': ['no window yet', 'belum ada jendela'],
  'ws.pl9.v_timeloc': ['Time-location chart', 'Bagan waktu-lokasi'],
  'ws.pl9.v_combined': ['Combined', 'Gabungan'],
  'ws.pl9.v_evaluation': ['Evaluation (health checks)', 'Evaluasi (pemeriksaan kesehatan)'],
  'ws.pl9.v_summary': ['Summary (calculation report)', 'Ringkasan (laporan perhitungan)'],
  'ws.pl9.v_progress': ['Progress (performance input)', 'Kemajuan (input kinerja)'],
  'ws.pl9.v_poap': ['POAP', 'POAP'],
  'ws.pl9.v_map': ['Map', 'Peta'],
};
export default { en: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[0]])), id: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[1]])) };
