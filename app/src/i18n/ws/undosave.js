// UI-SAVE-UNDO strings, [en, id] pairs: the Undo and Save buttons of the top strip, the Save menu with Recent saves, the Settings section "Undo and saving".
// Bundled with the shell (small). Other languages fall back to English.
const S = {
  // Save button and its menu
  'ws.sv.save': ['Save', 'Simpan'],
  'ws.sv.save_t': ['Save this schedule as a new version', 'Simpan jadwal ini sebagai versi baru'],
  'ws.sv.save_new_t': ['Store this schedule as a project, then Save makes versions of it', 'Simpan jadwal ini sebagai proyek, lalu Simpan membuat versinya'],
  'ws.sv.menu_t': ['Save options and recent saves', 'Opsi simpan dan simpanan terbaru'],
  'ws.sv.m_now': ['Save now', 'Simpan sekarang'], 'ws.sv.m_now_h': ['new version', 'versi baru'],
  'ws.sv.m_as': ['Save as new version...', 'Simpan sebagai versi baru...'], 'ws.sv.m_as_h': ['name, date, without costs', 'nama, tanggal, tanpa biaya'],
  'ws.sv.m_recent': ['Recent saves', 'Simpanan terbaru'],
  'ws.sv.m_none': ['No saves yet', 'Belum ada simpanan'],
  'ws.sv.k_save': ['Saved', 'Tersimpan'], 'ws.sv.k_auto': ['Auto', 'Otomatis'], 'ws.sv.k_restore': ['Before restore', 'Sebelum pemulihan'],
  'ws.sv.edits': ['edits: {n}', 'edit: {n}'],
  'ws.sv.m_auto_on': ['Autosave: on, keeps {n}', 'Simpan otomatis: aktif, simpan {n}'], 'ws.sv.m_auto_off': ['Autosave: off', 'Simpan otomatis: mati'],
  'ws.sv.m_auto_off_h': ['no crash recovery either', 'tanpa pemulihan setelah crash'],
  'ws.sv.m_open': ['Open Storage', 'Buka Penyimpanan'],
  'ws.sv.m_big': ['This schedule is too large to autosave in the browser. Save a version instead.', 'Jadwal ini terlalu besar untuk disimpan otomatis di peramban. Simpan versi.'],
  'ws.sv.m_err': ['The last automatic save did not fit: the browser storage is full.', 'Simpan otomatis terakhir tidak muat: penyimpanan peramban penuh.'],
  'ws.sv.auto_full': ['Automatic save failed: the browser storage is full. Save a version, or free space in Storage.', 'Simpan otomatis gagal: penyimpanan peramban penuh. Simpan versi, atau kosongkan ruang di Penyimpanan.'],
  'ws.sv.saved_new': ['Stored as a new My project. Open it from Projects to keep saving versions.', 'Disimpan sebagai proyek baru. Buka dari Proyek untuk terus menyimpan versi.'],
  'ws.sv.gone': ['That save is no longer in this browser storage', 'Simpanan itu sudah tidak ada di penyimpanan peramban ini'],
  'ws.sv.restored': ['Restored as {label}', 'Dipulihkan sebagai {label}'],
  'ws.sv.restored_kept': ['Restored as {label}. The state you left is kept in Recent saves.', 'Dipulihkan sebagai {label}. Keadaan sebelumnya tersimpan di Simpanan terbaru.'],
  // the one status line
  'ws.sv.st_saved': ['Saved {t}', 'Disimpan {t}'], 'ws.sv.st_never': ['Not saved yet', 'Belum disimpan'],
  'ws.sv.st_auto': ['autosaved {t}', 'disimpan otomatis {t}'], 'ws.sv.st_auto_off': ['autosave off', 'simpan otomatis mati'],
  'ws.sv.st_unsaved': ['{n} unsaved edits', '{n} edit belum disimpan'], 'ws.sv.st_unsaved1': ['1 unsaved edit', '1 edit belum disimpan'],
  // the canvas banner (audit v2 F3)
  'ws.sv.bn_new': ['This schedule is not saved', 'Jadwal ini belum disimpan'],
  'ws.sv.bn_lost': ['changes are lost on refresh', 'perubahan hilang saat halaman dimuat ulang'],
  'ws.sv.bn_kept': ['kept as an autosave until you save a version', 'disimpan otomatis sampai Anda menyimpan versi'],
  'ws.sv.st_stored': ['Saved as {label}', 'Disimpan sebagai {label}'],
  'ws.sv.level_dropped': ['levelled plan cleared, run Level now again', 'rencana yang diratakan dihapus, jalankan Ratakan lagi'],
  'ws.sv.bn_save': ['Save version', 'Simpan versi'],
  // Settings > Undo and saving
  'ws.sv.set_title': ['Undo and saving', 'Urungkan dan simpan'],
  'ws.sv.set_undo': ['Undo steps', 'Langkah urungkan'], 'ws.sv.set_undo_t': ['How many edits Undo can walk back, 1 to 100000', 'Berapa edit yang bisa diurungkan, 1 sampai 100000'],
  'ws.sv.set_auto': ['Autosave', 'Simpan otomatis'], 'ws.sv.set_auto_t': ['Keep automatic saves while there are unsaved edits', 'Simpan otomatis selama ada edit yang belum disimpan'],
  'ws.sv.set_max': ['Max automatic saves', 'Maks. simpanan otomatis'], 'ws.sv.set_max_t': ['Automatic saves kept per project, 1 to 50; the oldest go first', 'Simpanan otomatis per proyek, 1 sampai 50; yang terlama dihapus dulu'],
  'ws.sv.set_sec': ['Autosave every (s)', 'Simpan otomatis tiap (dtk)'], 'ws.sv.set_sec_t': ['Seconds between automatic saves, 10 to 600', 'Detik antar simpanan otomatis, 10 sampai 600'],
  'ws.sv.set_bak': ['Max backups per project', 'Maks. cadangan per proyek'], 'ws.sv.set_bak_t': ['Manual backups (one per Save version) kept per project, 1 to 50, default 8; the oldest go first', 'Cadangan manual (satu per Simpan versi) per proyek, 1 sampai 50, bawaan 8; yang terlama dihapus dulu'],
  'ws.sv.set_note': ['Saved versions are never removed by autosave.', 'Versi yang disimpan tidak pernah dihapus oleh simpan otomatis.'],
};
export default { en: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[0]])), id: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[1]])) };
