// WF-T04 version chain: Save version on an unsaved schedule, "Add as Update N", and the forensic screens' empty state
// (TIA, Windows, Half-step, Trend, Monthly). Keys have three segments: ws.wfver.<slug>. [en, id] pairs so the tables cannot drift.
const S = {
  'ws.wfver.nothing_to_save': ['Nothing to save yet: import a schedule or add activities first.', 'Belum ada yang disimpan: impor jadwal atau tambahkan aktivitas dulu.'],
  'ws.wfver.saved_new': ['Saved as project {code} · {v} · data date {d}', 'Disimpan sebagai proyek {code} · {v} · tanggal data {d}'],
  'ws.wfver.no_project': ['Project {id} not found in the library.', 'Proyek {id} tidak ditemukan di pustaka.'],
  'ws.wfver.not_saved': ['{name} (not saved)', '{name} (belum disimpan)'],
  'ws.wfver.have_none': ['The open schedule is not saved as a version yet.', 'Jadwal yang terbuka belum disimpan sebagai versi.'],
  'ws.wfver.have_one': ['Saved so far: {list}.', 'Tersimpan sejauh ini: {list}.'],
  'ws.wfver.save_current': ['Save current as version', 'Simpan yang sekarang sebagai versi'],
  'ws.wfver.save_current_t': ['Store the schedule on screen as the next version of this project (a new project if it is not saved yet)', 'Simpan jadwal di layar sebagai versi berikutnya dari proyek ini (proyek baru bila belum disimpan)'],
  'ws.wfver.import_file': ['Import a version file…', 'Impor file versi…'],
  'ws.wfver.import_file_t': ['Pick another update of this project (XER, P6 XML, MS Project XML, Excel); it is saved as a version dated by its data date', 'Pilih pembaruan lain dari proyek ini (XER, P6 XML, MS Project XML, Excel); disimpan sebagai versi bertanggal sesuai tanggal datanya'],
  'ws.wfver.tia_need': ['A TIA proposal is stored next to a saved update. Save the open schedule as a version, or import the update the event falls in.', 'Usulan TIA disimpan di samping pembaruan yang tersimpan. Simpan jadwal yang terbuka sebagai versi, atau impor pembaruan tempat kejadian itu jatuh.'],
  'ws.wfver.redated_title': ['Re-dated {code} · {v} by its data date', 'Tanggal {code} · {v} disesuaikan dengan tanggal datanya'],
  'ws.wfver.redated_detail': ['it was stored under the save date {from}; now {to}, so the versions run in date order (the old date is kept)', 'sebelumnya tersimpan dengan tanggal simpan {from}; kini {to}, sehingga versi berurutan menurut tanggal (tanggal lama tetap disimpan)'],
};
const en = {}, id = {};
for (const [k, [e, i]] of Object.entries(S)) { en[k] = e; id[k] = i; }
export default { en, id };
