// Strings of the Schedule group pages rebuilt on the shared pieces: [en, id] pairs so the two tables cannot drift. Bundled with the shell strings (./index.js).
const S = {
  'ws.sched.kpi_group': ['Crash figures', 'Angka crash'],
  'ws.sched.crash_detail': ['Crash detail', 'Rincian crash'],
  'ws.sched.cut_less': ['Cut {id} one day less', 'Potong {id} kurang satu hari'],
  'ws.sched.cut_more': ['Cut {id} one day more', 'Potong {id} tambah satu hari'],
  'ws.sched.cand_side': ['Plan', 'Rencana'],
};
export default { en: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[0]])), id: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[1]])) };
