// Gantt views (boards G-01, G-02, G-04): the strings the Gantt tab reads on the first paint, [en, id] pairs so the two tables cannot drift.
// The F07 / F72 / F74 window strings of the same boards are in ./ugw.js (added when the window chunk loads).
const S = {
  'ws.gt.mat_none': ['Materials is off: this project has no materials yet. Add them in the Materials window.', 'Material nonaktif: proyek ini belum punya material. Tambahkan di jendela Material.'],
  // G-04 Actual cost pane (ACWP)
  'ws.f07.pane_acwp': ['Actual cost (ACWP)', 'Biaya aktual (ACWP)'],
  'ws.f07.pnote_acwp': ['No actual cost yet. ACWP comes from the actual cost of the P6 import and the performance archive.', 'Belum ada biaya aktual. ACWP berasal dari biaya aktual impor P6 dan arsip kinerja.'],
  'ws.f07.pane_limit': ['Disabled: {max} of {max} panes are in use. Remove one first.', 'Nonaktif: {max} dari {max} panel dipakai. Hapus satu dulu.'],
  'ws.gt.acwp_cv': ['CV {cv} · CPI {cpi}', 'CV {cv} · CPI {cpi}'],
  'ws.gt.acwp_over': ['Over budget at {date}', 'Melebihi anggaran pada {date}'],
  'ws.gt.acwp_open': ['Open Performance Input', 'Buka Input Kinerja'],
};
export default { en: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[0]])), id: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[1]])) };
