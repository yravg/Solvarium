// Wave E2 (help-wave-E2): plan views. Links window and extra link columns, network moves, Resource Gantt menus, formula table. English and Indonesian.
const S = {
  // Links window (help topic Links window) + extra Link Table columns
  'lw_title': ['Links', 'Tautan'], 'lw_sub': ['These activities are already linked. Add another link, edit or delete one.', 'Aktivitas ini sudah terhubung. Tambah tautan lain, ubah atau hapus.'],
  'lw_pred': ['Preceding activity', 'Aktivitas pendahulu'], 'lw_succ': ['Succeeding activity', 'Aktivitas penerus'],
  'lw_add': ['Add', 'Tambah'], 'lw_props': ['Properties', 'Properti'], 'lw_delete': ['Delete', 'Hapus'], 'lw_close': ['Close', 'Tutup'],
  'lw_auto': ['Automatically close window', 'Tutup jendela otomatis'], 'lw_full': ['All four link types are already used between these activities.', 'Keempat jenis tautan sudah dipakai antara aktivitas ini.'],
  'lw_pick': ['Select a link in the list first.', 'Pilih tautan di daftar terlebih dahulu.'], 'lw_added': ['Added link {link}.', 'Tautan {link} ditambahkan.'], 'lw_deleted': ['Deleted link {link}.', 'Tautan {link} dihapus.'],
  'lw_label_del': ['Delete link {link}', 'Hapus tautan {link}'],
  'lw_drop_tip': ['{a} and {b} are already linked: drop to open the Links window', '{a} dan {b} sudah terhubung: lepas untuk membuka jendela Tautan'],
  'c_notes': ['Notes', 'Catatan'], 'c_index': ['Index', 'Indeks'], 'c_primary': ['Primary', 'Utama'], 'c_resdep': ['Resource dependency', 'Ketergantungan sumber daya'],
  'c_switch': ['State of switch', 'Status saklar'], 'c_ident': ['Identifier', 'Pengenal'], 'c_lagtype2': ['Lag type 2', 'Jenis jeda 2'], 'c_lag2': ['Lag 2', 'Jeda 2'],
  'c_unit2': ['Lag unit 2', 'Satuan jeda 2'], 'c_cal2': ['Lag calendar 2', 'Kalender jeda 2'], 'notes_l': ['Notes', 'Catatan'],
  // Activity Network: Show WBS and Shift-drag between phases
  'ws.f55.show_wbs': ['Show WBS', 'Tampilkan WBS'], 'ws.f55.show_wbs_title': ['One frame per phase. Hold Shift and drag an activity onto another phase to move it (Undo cancels).', 'Satu bingkai per fase. Tahan Shift dan seret aktivitas ke fase lain untuk memindahkannya (Urungkan membatalkan).'],
  'ws.f55.phase_moved': ['{id} moved to phase {phase}', '{id} dipindah ke fase {phase}'], 'ws.f55.phase_bad': ['Drop the activity on a phase or on an activity of another phase.', 'Lepas aktivitas di fase atau di aktivitas fase lain.'],
  // Preceding and succeeding activities diagram menus
  'ws.f55.m_props': ['Properties', 'Properti'], 'ws.f55.m_delete': ['Delete', 'Hapus'], 'ws.f55.m_pred': ['Create preceding activity', 'Buat aktivitas pendahulu'], 'ws.f55.m_succ': ['Create succeeding activity', 'Buat aktivitas penerus'],
  'ws.f55.menu_refused': ['That change is not allowed here.', 'Perubahan itu tidak diizinkan di sini.'],
};
const en = {}, id = {};
for (const [k, [e, i]] of Object.entries(S)) { const key = k.startsWith('ws.') ? k : 'ws.e2.' + k; en[key] = e; id[key] = i; } // a key that starts with 'ws.' keeps its full name
export default { en, id };
