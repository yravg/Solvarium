// DFS-001..010 (docs/requirements/dashboard-format-styles.prd.md 6.1): the Format tab of the widget editor, the chart reading it, cross-filter,
// tile filters, Switch chart and the format painter. [en, id] pairs, keys ws.wc.dff_*.
const P = {
  'dff_keys': ["{t}: arrow keys move between points, Enter filters the page by it, Shift+Enter shows its activities", "{t}: tombol panah berpindah antar titik, Enter memfilter halaman, Shift+Enter menampilkan aktivitasnya"],
  'dff_other': ["Other", "Lainnya"],
};
const en = {}, id = {};
for (const [k, [e, i]] of Object.entries(P)) { en['ws.wc.' + k] = e; id['ws.wc.' + k] = i; }
export default { en, id };
