// Strings of the Research add-in (a Coming row in the Add-ins store, plugins/storeModel.js COMING): coming-soon engines, nothing runs. Keys ws.research.*.
const S = {
  'ws.research.moo_name': ['NSGA-II / NSGA-III scheduling', 'Penjadwalan NSGA-II / NSGA-III'],
  'ws.research.moo_desc': ['Multi-objective search that trades finish date, cost and overtime against each other and returns a set of best compromises.', 'Pencarian multi-tujuan yang menimbang tanggal selesai, biaya, dan lembur, lalu mengembalikan sekumpulan kompromi terbaik.'],
  'ws.research.pollen_name': ['DFPA (discrete flower pollination)', 'DFPA (penyerbukan bunga diskret)'],
  'ws.research.pollen_desc': ['A nature-inspired search over activity orders and crew assignments.', 'Pencarian terinspirasi alam atas urutan kegiatan dan penugasan kru.'],
  'ws.research.hybrid_name': ['NSGA + DFPA hybrid', 'Hibrida NSGA + DFPA'],
  'ws.research.hybrid_desc': ['Combines the two searches, compared at the same evaluation budget.', 'Menggabungkan kedua pencarian, dibandingkan pada anggaran evaluasi yang sama.'],
  'ws.research.plug': ['Research engines from our own studies will plug in here.', 'Mesin riset dari studi kami sendiri akan terpasang di sini.'],
};
export default { en: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[0]])), id: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[1]])) };
