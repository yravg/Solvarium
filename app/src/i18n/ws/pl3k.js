// Strings of the wave 3 risk additions of F66 (QSR-002 stop rule, QSR-003 subject and metric, QSR-014 run history): English source + Indonesian,
// [en, id] pairs so the two tables cannot drift. Not in ws/lazy.js on purpose: that chunk is packed into the single file. F66Window.jsx adds
// them (addStrings) when the window chunk loads.
const S = {
  'ws.k3.stop': ['Stop when converged', 'Berhenti saat konvergen'],
  'ws.k3.stop_sub': ['The run ends when P80 stays within the tolerance over three checks of 1,000 iterations. The iteration count is then the cap.', 'Simulasi berhenti saat P80 bertahan dalam toleransi selama tiga pemeriksaan per 1.000 iterasi. Jumlah iterasi menjadi batas atas.'],
  'ws.k3.stop_tol': ['P80 tolerance (wd)', 'Toleransi P80 (hk)'],
  'ws.k3.stats': ['{n} of {of} iterations · {how} · {s} s · P80 ± {d} wd', '{n} dari {of} iterasi · {how} · {s} dtk · P80 ± {d} hk'],
  'ws.k3.how_conv': ['converged', 'konvergen'],
  'ws.k3.how_cap': ['ended at the cap', 'berhenti di batas atas'],
  'ws.k3.whole': ['Whole project', 'Seluruh proyek'],
  'ws.k3.rerun': ['(runs again)', '(jalankan ulang)'],
  'ws.k3.m_finish': ['Finish date', 'Tanggal selesai'],
  'ws.k3.m_cost': ['Cost', 'Biaya'],
};
export default { en: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[0]])), id: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[1]])) };
