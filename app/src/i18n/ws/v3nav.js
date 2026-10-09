// v3 Navigator: the Scope row and the Saved filters chips, [en, id] pairs. Bundled with the shell (small).
const S = {
  'ws.v3nav.scope': ['Scope', 'Lingkup'],
  'ws.v3nav.whole': ['Whole project', 'Seluruh proyek'],
  'ws.v3nav.scope_clear': ['Clear scope', 'Hapus lingkup'],
  'ws.v3nav.scope_to': ['Scope the Gantt to {name}', 'Batasi Gantt ke {name}'],
  'ws.v3nav.filters': ['Saved filters', 'Filter tersimpan'],
  'ws.v3nav.f_nopred': ['No predecessor', 'Tanpa pendahulu'],
  'ws.v3nav.f_nosucc': ['No successor', 'Tanpa penerus'],
  'ws.v3nav.f_remove': ['Remove filter {name}', 'Hapus filter {name}'],
  'ws.v3nav.save': ['Save current filter', 'Simpan filter saat ini'],
  'ws.v3nav.save_ok': ['Save', 'Simpan'],
  'ws.v3nav.name_ph': ['Filter name', 'Nama filter'],
  'ws.v3nav.nothing': ['Set a filter on the Gantt first (open ends, resource).', 'Atur filter di Gantt dulu (ujung terbuka, sumber daya).'],
};
export default { en: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[0]])), id: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[1]])) };
