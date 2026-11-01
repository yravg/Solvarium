// Strings of the Schedule group pages rebuilt on the shared pieces: [en, id] pairs so the two tables cannot drift. Bundled with the shell strings (./index.js).
const S = {
  'ws.sched.kpi_group': ['Crash figures', 'Angka crash'],
  'ws.sched.crash_detail': ['Crash detail', 'Rincian crash'],
  'ws.sched.cut_less': ['Cut {id} one day less', 'Potong {id} kurang satu hari'],
  'ws.sched.cut_more': ['Cut {id} one day more', 'Potong {id} tambah satu hari'],
  'ws.sched.cand_side': ['Plan', 'Rencana'],
  'ws.sched.priority_order': ['Priority order', 'Urutan prioritas'],
  'ws.sched.id': ['ID', 'ID'],
  'ws.sched.activity': ['Activity', 'Aktivitas'],
  'ws.sched.schedule': ['Schedule', 'Jadwal'],
  'ws.sched.resource_profiles': ['Resource profiles', 'Profil sumber daya'],
  'ws.sched.convergence': ['Convergence', 'Konvergensi'],
  'ws.sched.iter': ['Iter', 'Iter'],
  'ws.sched.best': ['Best', 'Terbaik'],
  'ws.sched.accept': ['Accept', 'Diterima'],
  'ws.sched.reference': ['Reference · j12051_2', 'Referensi · j12051_2'],
  'ws.sched.move_log': ['Move log', 'Log langkah'],
  'ws.sched.activity_sel': ['Activity {selId}', 'Aktivitas {selId}'],
  'ws.sched.close': ['Close', 'Tutup'],
};
export default { en: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[0]])), id: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[1]])) };
