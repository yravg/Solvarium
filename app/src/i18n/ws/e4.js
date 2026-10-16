// Help wave E4 (reports, export / import, print, workspace options, web, access, transports): strings of ws.e4.*. English and Indonesian.
const S = {
  // workspace options (F40 Spider pages)
  'sp_title': ['Workspace options (Spider pages)', 'Opsi ruang kerja (halaman Spider)'],
  'sp_note': ['The pages of the Spider Workspace options window. Each option says what the web app does with it.', 'Halaman jendela Opsi ruang kerja Spider. Setiap opsi menyebut apa yang dilakukan aplikasi web.'],
  'pg_primary': ['Primary', 'Utama'], 'pg_additional': ['Additional', 'Tambahan'], 'pg_colnames': ['Column names', 'Nama kolom'], 'pg_newdocs': ['New projects and documents', 'Proyek dan dokumen baru'],
  'fr_autosave': ['Autosave', 'Simpan otomatis'], 'fr_files': ['Files', 'Berkas'], 'fr_undo': ['Undo', 'Urungkan'], 'fr_windows': ['Windows', 'Jendela'], 'fr_objects': ['Objects', 'Objek'],
  'fr_appearance': ['Appearance', 'Tampilan'], 'fr_datetime': ['Date and time', 'Tanggal dan waktu'], 'fr_spreadsheet': ['Export to spreadsheet', 'Ekspor ke lembar kerja'], 'fr_server': ['Working as a server', 'Bekerja sebagai server'],
  'fr_project': ['Project options', 'Opsi proyek'],
  'via_used': ['In use', 'Dipakai'], 'via_bridge': ['In use (Undo and saving)', 'Dipakai (Urungkan dan simpan)'], 'via_stored': ['Stored for you; no screen reads it yet', 'Disimpan; belum dibaca layar mana pun'], 'via_na': ['Desktop only, no effect on the web', 'Hanya desktop, tanpa efek di web'],
  'o_autosaveMin': ['Autosave every (minutes)', 'Simpan otomatis tiap (menit)'], 'o_tempFolder': ['Temporary files folder', 'Folder berkas sementara'],
  'o_copyPrev': ['When saving, copy the previous version to Backup', 'Saat menyimpan, salin versi sebelumnya ke Backup'], 'o_recycleBin': ['Delete files to the recycle bin', 'Hapus berkas ke tempat sampah'],
  'o_lockFiles': ['Lock files for writing when opening', 'Kunci berkas untuk penulisan saat dibuka'], 'o_recentLen': ['Length of the recently opened list', 'Panjang daftar yang baru dibuka'],
  'o_undoDepth': ['Undo depth', 'Kedalaman urungkan'], 'o_askUndo': ['Ask for undo', 'Tanya sebelum urungkan'],
  'o_openProjects': ['Open Projects and documents at startup', 'Buka Proyek dan dokumen saat mulai'], 'o_openLastWindow': ['Open the last active window with a project', 'Buka jendela aktif terakhir saat membuka proyek'],
  'o_taskbarAll': ['Show all windows on the taskbar', 'Tampilkan semua jendela di taskbar'], 'o_navBar': ['Show navigation bar', 'Tampilkan bilah navigasi'],
  'o_twoMonitors': ['Use two monitors', 'Gunakan dua monitor'], 'o_multiInstance': ['Allow multiple instances', 'Izinkan banyak instans'],
  'o_openProps': ['Open properties for new objects', 'Buka properti untuk objek baru'], 'o_linkProps': ['Show link properties when creating a link', 'Tampilkan properti tautan saat membuat tautan'],
  'o_linkPrevCal': ['New link uses the calendar of the previous activity', 'Tautan baru memakai kalender aktivitas pendahulu'], 'o_warnUsed': ['Warn that an object is used when deleting it', 'Peringatkan objek dipakai saat dihapus'],
  'o_confirmDelete': ['Confirm before deleting objects', 'Konfirmasi sebelum menghapus objek'],
  'o_digitSpaces': ['Separate decimal digit groups with spaces', 'Pisahkan kelompok digit dengan spasi'], 'o_linksInPredSucc': ['Show links in Preceding and Succeeding columns', 'Tampilkan tautan di kolom Pendahulu dan Penerus'],
  'o_dateDelim': ['Date delimiter', 'Pemisah tanggal'], 'o_timeDelim': ['Time delimiter', 'Pemisah waktu'], 'o_dateOrder': ['Date format', 'Format tanggal'], 'o_year2': ['Show years in two digits', 'Tampilkan tahun dua digit'],
  'o_weekSun': ['Week from Sunday', 'Pekan mulai Minggu'], 'o_spreadsheet': ['Export to', 'Ekspor ke'], 'o_notifText': ['Notification text (signature and greeting)', 'Teks notifikasi (tanda tangan dan salam)'],
  'o_serverIp': ['Accept requests only from IP address', 'Terima permintaan hanya dari alamat IP'], 'o_apiStartup': ['Run the API server at startup', 'Jalankan server API saat mulai'], 'o_apiPort': ['API server port', 'Port server API'],
  'o_noAuth': ['Turn off authorisation', 'Matikan otorisasi'], 'o_chatStartup': ['Run the chat server at startup', 'Jalankan server obrolan saat mulai'], 'o_chatPort': ['Chat server port', 'Port server obrolan'],
  'o_newLayout': ['Activity Gantt layout for new projects (name)', 'Tata letak Gantt aktivitas untuk proyek baru (nama)'], 'o_newSetupWindow': ['Show the setup window before calculations', 'Tampilkan jendela pengaturan sebelum perhitungan'],
  'o_newVarianceAll': ['Calculate variance trends for the whole project', 'Hitung tren varians untuk seluruh proyek'],
  'od_dmy': ['Day-Month-Year', 'Hari-Bulan-Tahun'], 'od_mdy': ['Month-Day-Year', 'Bulan-Hari-Tahun'], 'od_ymd': ['Year-Month-Day', 'Tahun-Bulan-Hari'],
  'dl_point': ['Point', 'Titik'], 'dl_slash': ['Slash', 'Garis miring'], 'dl_hyphen': ['Hyphen', 'Tanda hubung'], 'dl_colon': ['Colon', 'Titik dua'], 'ss_excel': ['MS Excel', 'MS Excel'], 'ss_calc': ['LibreOffice Calc', 'LibreOffice Calc'],
  'sp_reset_all': ['All by default', 'Semua ke bawaan'], 'sp_date_preview': ['Today reads {d} {t}. Typing 7_3_21_15 reads {p}.', 'Hari ini dibaca {d} {t}. Mengetik 7_3_21_15 dibaca {p}.'],
  'sp_bad_date': ['not a date', 'bukan tanggal'], 'sp_layout_note': ['Leave the layout name empty to create new projects in the standard column order.', 'Kosongkan nama tata letak agar proyek baru memakai urutan kolom standar.'],
  // column names page
  'cn_title': ['Column names: prefixes and postfixes', 'Nama kolom: awalan dan akhiran'], 'cn_note': ['Edit the bracket word that column names carry. Every header and form label of the app shows your word. Blank = default.', 'Ubah kata dalam kurung pada nama kolom. Setiap judul kolom dan label formulir memakai kata Anda. Kosong = bawaan.'],
  'cn_calculated': ['Calculated', 'Terhitung'], 'cn_initial': ['Initial', 'Awal'], 'cn_compare': ['Project comparison', 'Perbandingan proyek'], 'cn_risk': ['Risk analysis', 'Analisis risiko'],
  'cn_remaining': ['Remaining volume, duration, consumption according to the plan', 'Volume, durasi, konsumsi tersisa menurut rencana'], 'cn_actual': ['Actual completed duration, volume, consumption', 'Durasi, volume, konsumsi aktual yang selesai'],
  'cn_cumulative': ['Total of actual and planned', 'Total aktual dan rencana'], 'cn_fixed': ['Fixed remaining; planned fixed consumption', 'Sisa tetap; konsumsi tetap terencana'], 'cn_unitCost': ['Unit cost', 'Biaya satuan'],
  'cn_perHour': ['Consumption per hour', 'Konsumsi per jam'], 'cn_pctPerHour': ['Overtime cost per hour (percent)', 'Biaya lembur per jam (persen)'], 'cn_perVolume': ['Consumption per volume unit of the planned volume', 'Konsumsi per satuan volume terencana'],
  'cn_baseline': ['Field value in the baseline project', 'Nilai kolom pada proyek dasar'], 'cn_comparison': ['Field value in the compared project', 'Nilai kolom pada proyek pembanding'], 'cn_difference': ['Difference between the current and the compared project', 'Selisih proyek saat ini dan pembanding'],
  'cn_critical': ['Critical value', 'Nilai kritis'], 'cn_target': ['Target value', 'Nilai target'], 'cn_prob3': ['Probability of meeting the target (3 scenarios)', 'Probabilitas mencapai target (3 skenario)'],
  'cn_default': ['Default {w}', 'Bawaan {w}'], 'cn_preview': ['Preview: {a}', 'Pratinjau: {a}'], 'cn_changed': ['{n} renamed', '{n} diganti nama'],
};
const en = {}, id = {};
for (const [k, [e, i]] of Object.entries(S)) { const key = k.startsWith('ws.') ? k : 'ws.e4.' + k; en[key] = e; id[key] = i; } // a key that starts with 'ws.' keeps its full name
export default { en, id };
