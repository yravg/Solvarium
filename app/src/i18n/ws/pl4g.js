// Strings of the Tags and Expectations tabs of the inspector (PlanLab GNT-013): English source + Indonesian, [en, id] pairs so the two tables
// cannot drift. Bundled with the shell strings (./index.js): the tab strip of the docked inspector names both tabs before its body loads.
const S = {
  'ws.insp.tab_tags': ['Tags', 'Tag'],
  'ws.insp.tab_expect': ['Expectations', 'Ekspektasi'],
  'ws.insp.tag': ['Tag', 'Tag'],
  'ws.insp.tag_gone': ['not in this tag', 'tidak ada di tag ini'],
  'ws.insp.tags_none': ['No saved tags on this schedule yet.', 'Belum ada tag tersimpan pada jadwal ini.'],
  'ws.insp.tags_unsaved': ['Tags belong to a stored schedule. Save this one as a project version first.', 'Tag milik jadwal yang tersimpan. Simpan dulu jadwal ini sebagai versi proyek.'],
  'ws.insp.tags_note': ['CPM dates of the activity when each tag was saved; the difference is the open schedule against the tag.', 'Tanggal CPM aktivitas saat tiap tag disimpan; selisihnya adalah jadwal yang terbuka terhadap tag.'],
  'ws.insp.tags_open': ['Save as tag…', 'Simpan sebagai tag…'],
  'ws.insp.exp_start': ['Expected start', 'Mulai yang diharapkan'],
  'ws.insp.exp_finish': ['Expected finish', 'Selesai yang diharapkan'],
  'ws.insp.exp_memo': ['Expectation note', 'Catatan ekspektasi'],
  'ws.insp.exp_sched': ['scheduled {d}', 'terjadwal {d}'],
  'ws.insp.exp_met': ['as expected', 'sesuai harapan'],
  'ws.insp.exp_late': ['{n} d later than expected', '{n} h lebih lambat dari harapan'],
  'ws.insp.exp_early': ['{n} d earlier than expected', '{n} h lebih cepat dari harapan'],
  'ws.insp.exp_note': ['Expectations are compared with the CPM dates. They never move the schedule.', 'Ekspektasi dibandingkan dengan tanggal CPM. Ekspektasi tidak pernah menggeser jadwal.'],
  'ws.insp.err_date': ['Enter a date as YYYY-MM-DD.', 'Masukkan tanggal sebagai TTTT-BB-HH.'],
  'ws.insp.err_order': ['The expected finish is before the expected start.', 'Selesai yang diharapkan lebih awal dari mulai yang diharapkan.'],
};
export default { en: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[0]])), id: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[1]])) };
