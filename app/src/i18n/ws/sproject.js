// Project menu items and the F101 dialogs (board S-06): strings in English and Indonesian. Bundled (the menu bar needs the menu labels before any window opens).
const S = {
  // menu
  'm_notify': ['Send notifications...', 'Kirim notifikasi...'], 'n_notify': ['to the people who have tasks in the next period', 'kepada orang yang memiliki tugas pada periode berikutnya'],
  'n_notify_off': ['no people with an address in this project (add users in Users and access)', 'tidak ada orang dengan alamat di proyek ini (tambahkan pengguna di Pengguna dan akses)'],
  'm_books': ['Create standard reference books...', 'Buat buku acuan standar...'], 'n_books': ['productivity and unit cost', 'produktivitas dan biaya satuan'],
  // notify dialog
  'title_notify': ['Send notifications', 'Kirim notifikasi'], 'next_days': ['Activities starting in the next', 'Aktivitas yang dimulai dalam'], 'days': ['days', 'hari'],
  'days_label': ['Days', 'Hari'], 'e_days_range': ['Days must be 1 to 90. You typed {typed}.', 'Hari harus 1 sampai 90. Anda mengetik {typed}.'],
  'e_days_whole': ['Days must be a whole number from 1 to 90.', 'Hari harus bilangan bulat dari 1 sampai 90.'],
  'intro': ['Activities starting in the next {n} days:', 'Aktivitas yang dimulai dalam {n} hari ke depan:'],
  'partial': ['PARTIAL', 'SEBAGIAN'],
  'rows_cap': ['Notices to send. One row per person.', 'Notifikasi yang dikirim. Satu baris per orang.'],
  'c_send': ['Send', 'Kirim'], 'c_person': ['Person', 'Orang'], 'c_address': ['Address', 'Alamat'], 'c_tasks': ['Tasks', 'Tugas'], 'c_first': ['First task', 'Tugas pertama'],
  'no_address': ['no address', 'tanpa alamat'], 'subject': ['Subject', 'Subjek'],
  'empty': ['Nobody has tasks in the next {n} days.', 'Tidak ada yang memiliki tugas dalam {n} hari ke depan.'], 'empty2': ['Widen the period or set resources on activities.', 'Perluas periodenya atau atur sumber daya pada aktivitas.'],
  'empty_off': ['Send stays off while the list is empty.', 'Kirim tetap nonaktif selama daftar kosong.'],
  'nomail_h': ['No mail service is connected.', 'Tidak ada layanan surat yang terhubung.'],
  'nomail': ['Send will write each notice to the log as "not sent: no mail contract" and keep a copy to preview or copy.', 'Kirim akan menulis tiap notifikasi ke log sebagai "tidak terkirim: tanpa kontrak surat" dan menyimpan salinan untuk dipratinjau atau disalin.'],
  'skip_note': ['{name} has no address. The row is kept, off, and shown in the log as "skipped: no address".', '{name} tidak punya alamat. Barisnya dipertahankan, nonaktif, dan tampil di log sebagai "dilewati: tanpa alamat".'],
  'go_log': ['Preview and log {n} notices', 'Pratinjau dan catat {n} notifikasi'], 'go_log1': ['Preview and log 1 notice', 'Pratinjau dan catat 1 notifikasi'], 'go_view': ['Preview {n} notices', 'Pratinjau {n} notifikasi'],
  'copy_all': ['Copy all', 'Salin semua'], 'cancel': ['Cancel', 'Batal'], 'close': ['Close', 'Tutup'],
  'viewer_notify': ['Viewer: Send notifications can preview but not log.', 'Viewer: Kirim notifikasi hanya bisa pratinjau, tidak bisa mencatat.'],
  'no_org': ['No organisation is set up. Open Users and access (F74) and add the people first.', 'Belum ada organisasi. Buka Pengguna dan akses (F74) dan tambahkan orang terlebih dahulu.'],
  'no_cpm': ['The plan is not calculated. Calculate it first.', 'Rencana belum dihitung. Hitung dahulu.'],
  'preview_h': ['Notices', 'Notifikasi'], 'logged': ['{n} written to the log as "not sent: no mail contract".', '{n} ditulis ke log sebagai "tidak terkirim: tanpa kontrak surat".'],
  'logged_skip': ['{n} skipped: no address.', '{n} dilewati: tanpa alamat.'], 'preview_only': ['Preview only: nothing was written to the log.', 'Hanya pratinjau: tidak ada yang ditulis ke log.'],
  'log_label': ['Notices sent: {n} logged', 'Notifikasi dikirim: {n} dicatat'], 'copied_n': ['{n} notices copied.', '{n} notifikasi disalin.'], 'open_f74': ['Open Users and access', 'Buka Pengguna dan akses'],
  // books dialog
  'title_books': ['Create standard reference books', 'Buat buku acuan standar'], 'books_h': ['Books to create', 'Buku yang dibuat'],
  'k_prod': ['Productivity', 'Produktivitas'], 'k_prod_sub': ['output per hour, per resource group', 'keluaran per jam, per kelompok sumber daya'],
  'k_cost': ['Unit cost', 'Biaya satuan'], 'k_cost_sub': ['cost per unit of volume', 'biaya per satuan volume'],
  'k_other': ['Other standard documents', 'Dokumen standar lain'], 'ni': ['NOT IN ENGINE', 'BELUM DI MESIN'],
  'k_other_note': ['PROJCREATESTANDARDDOC is unsupported in the registry: "use Reference books (F48)". Only the two types above exist (W-55).', 'PROJCREATESTANDARDDOC tidak didukung di registri: "gunakan Buku acuan (F48)". Hanya dua jenis di atas yang ada (W-55).'],
  'keep': ['Keep existing', 'Pertahankan yang ada'], 'replace': ['Replace', 'Ganti'], 'mode_label': ['If a book already exists', 'Jika buku sudah ada'],
  'info': ['Books are created empty with the standard columns, then filled in F48.', 'Buku dibuat kosong dengan kolom standar, lalu diisi di F48.'],
  'exists_n': ['{n} of 2 already exists here: {names}.', '{n} dari 2 sudah ada di sini: {names}.'], 'exists_none': ['Neither exists here yet.', 'Belum ada yang ada di sini.'],
  'replace_warn': ['Replace empties {names} ({n} norms).', 'Ganti mengosongkan {names} ({n} norma).'],
  'make_n': ['Create {n} books', 'Buat {n} buku'], 'make_1': ['Create 1 book', 'Buat 1 buku'], 'make_0': ['Create books', 'Buat buku'], 'replace_n': ['Replace {n} books', 'Ganti {n} buku'], 'replace_1': ['Replace 1 book', 'Ganti 1 buku'],
  'open_f48': ['Open F48', 'Buka F48'], 'off_both': ['Both standard books already exist. Choose Replace to rebuild them.', 'Kedua buku standar sudah ada. Pilih Ganti untuk membangunnya ulang.'],
  'off_none': ['Tick at least one book.', 'Centang minimal satu buku.'], 'off_viewer': ['Viewer: Create books is off (writes the project, needs planner).', 'Viewer: Buat buku nonaktif (menulis ke proyek, perlu planner).'],
  'confirm_replace': ['Replace empties {names}: {n} norms are removed. Continue?', 'Ganti mengosongkan {names}: {n} norma dihapus. Lanjutkan?'],
  'made': ['Created {n} books: {names}.', 'Membuat {n} buku: {names}.'], 'f48_rules': ['Reference books are part of F48; the edition rules for F48 apply unchanged.', 'Buku acuan bagian dari F48; aturan edisi F48 berlaku tanpa perubahan.'],
};
const en = {}, id = {};
for (const [k, [e, i]] of Object.entries(S)) { en['ws.s6.' + k] = e; id['ws.s6.' + k] = i; }
export default { en, id };
