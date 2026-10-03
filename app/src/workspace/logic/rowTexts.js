// Texts of the Spider hot-key table (17.6), the "not available" reasons and the per-platform conflict table, English + Indonesian.
// A leaf data module: i18n/ws/w3.js turns them into ws.row.<n>, ws.rowr.<n>, ws.na.<cmd> and ws.plat.<key> (commands.js reads them with tr()).
// i18n key part of a command id or a key combo: 'save-version' -> 'save_version', 'Ctrl+W' -> 'ctrl_w'.
export const kid = (s) => String(s).replace(/[-+]/g, '_').toLowerCase();

export const ROW_ACTION = {
  1: ['Help', 'Bantuan'], 2: ['Save', 'Simpan'], 3: ['Repeat search/replace', 'Ulangi cari/ganti'], 4: ['Open from storage', 'Buka dari penyimpanan'],
  5: ['Import from text', 'Impor dari teks'], 6: ['Open file', 'Buka berkas'], 7: ['Maximise / restore window', 'Maksimalkan / pulihkan jendela'], 8: ['Print preview', 'Pratinjau cetak'],
  9: ['All windows', 'Semua jendela'], 10: ['Undo', 'Urungkan'], 11: ['Next / previous window', 'Jendela berikut / sebelumnya'], 12: ['Select all', 'Pilih semua'],
  13: ['Search / replace', 'Cari / ganti'], 14: ['Copy', 'Salin'], 15: ['Cost calculation', 'Perhitungan biaya'], 16: ['Paste', 'Tempel'],
  17: ['Peak workloads', 'Beban puncak'], 18: ['Paste at the same level', 'Tempel di tingkat yang sama'], 19: ['CPM scheduling', 'Penjadwalan CPM'], 20: ['Cut', 'Potong'],
  21: ['Resource-constrained scheduling', 'Penjadwalan terbatas sumber daya'], 22: ['Autofit column', 'Lebar kolom otomatis'], 23: ['Favourite script', 'Skrip favorit'],
  24: ['Autofit all columns', 'Lebar semua kolom otomatis'], 25: ['Context menu', 'Menu konteks'], 26: ['Expand/collapse materials', 'Buka/tutup material'], 27: ['Main window', 'Jendela utama'],
  28: ['Copy total of selected cells', 'Salin total sel terpilih'], 29: ['New row / show column', 'Baris baru / tampilkan kolom'], 30: ['Expand / collapse', 'Buka / tutup'],
  31: ['Delete row / hide column', 'Hapus baris / sembunyikan kolom'], 32: ['Expand next level', 'Buka tingkat berikutnya'], 33: ['New phase at the same level', 'Fase baru di tingkat yang sama'],
  34: ['Invert collapse', 'Balik buka/tutup'], 35: ['New phase one level below', 'Fase baru satu tingkat di bawah'], 36: ['Expand to level N', 'Buka sampai tingkat N'],
  37: ['Formulas', 'Rumus'], 38: ['Level N for selected phases only', 'Tingkat N untuk fase terpilih saja'], 39: ['Filter', 'Filter'], 40: ['Sort', 'Urutkan'],
  41: ['Filter by value', 'Filter menurut nilai'], 42: ['Initial row order', 'Urutan baris awal'], 43: ['Show only selected', 'Tampilkan hanya yang dipilih'], 44: ['Distribute down', 'Bagikan ke bawah'],
  45: ['Hide selected', 'Sembunyikan yang dipilih'], 46: ['Cancel filter', 'Batalkan filter'], 47: ['Invert filter', 'Balik filter'], 48: ['Exit', 'Keluar'],
  49: ['Interface language EN / RU', 'Bahasa antarmuka EN / RU'], 50: ['Horizontal scroll', 'Gulir horizontal'], 51: ['Edit cell', 'Edit sel'], 52: ['Autofit (Shift = all)', 'Lebar otomatis (Shift = semua)'],
};

// Why a row is an alternative or the key map differs (rows with status alt, and a note for built rows that need one).
export const ROW_REASON = {
  3: ['Ctrl+N opens a browser window; F3 repeats the search here, Shift+F3 goes back.', 'Ctrl+N membuka jendela browser; F3 mengulang pencarian di sini, Shift+F3 mundur.'],
  7: ['F5 reloads the page; the window host maximises with Alt+Shift+Enter.', 'F5 memuat ulang halaman; jendela dimaksimalkan dengan Alt+Shift+Enter.'],
  11: ['The window host cycles the main views with F6 and Shift+F6.', 'Pengelola jendela berpindah tampilan utama dengan F6 dan Shift+F6.'],
  27: ['F11 toggles browser full screen; focus mode is Ctrl+Alt+F (F11 too where the browser lets the page take it).', 'F11 mengaktifkan layar penuh browser; mode fokus adalah Ctrl+Alt+F (juga F11 bila browser mengizinkan).'],
  30: ['Ctrl+Plus and Ctrl+Minus zoom the browser; Alt+Plus and Alt+Minus expand and collapse the WBS.', 'Ctrl+Plus dan Ctrl+Minus memperbesar/memperkecil browser; Alt+Plus dan Alt+Minus membuka/menutup WBS.'],
  32: ['Ctrl+Shift+Plus zooms the browser; Ctrl+Alt+Plus expands the next level.', 'Ctrl+Shift+Plus memperbesar browser; Ctrl+Alt+Plus membuka tingkat berikutnya.'],
  50: ['The scrolling Gantt and tables scroll sideways with Shift+wheel natively.', 'Gantt dan tabel yang dapat digulir bergulir ke samping dengan Shift+roda.'],
  51: ['F2 opens the Project Window; Enter edits the selected activity in the Data tab.', 'F2 membuka Jendela Proyek; Enter mengedit aktivitas terpilih di tab Data.'],
  52: ['Drag a Gantt table header border to resize a column.', 'Seret tepi header tabel Gantt untuk mengubah lebar kolom.'],
};

export const NA_TEXT = {
  'import-text': ['There is no import-from-text dialog; Import schedule file reads .xer, .xml, .xlsx, .json and .sm.', 'Tidak ada dialog impor dari teks; Impor berkas jadwal membaca .xer, .xml, .xlsx, .json dan .sm.'],
  'exit': ['A web app has no Exit; close the browser tab.', 'Aplikasi web tidak punya Keluar; tutup tab browser.'],
  'formulas': ['There is no formulas component in this build.', 'Komponen rumus belum ada di versi ini.'],
  'script': ['There is no scripting engine in this build.', 'Mesin skrip belum ada di versi ini.'],
  'materials': ['There is no materials model in this build.', 'Model material belum ada di versi ini.'],
  'autofit': ['Ctrl+W closes the browser tab; Gantt columns resize by dragging a header border.', 'Ctrl+W menutup tab browser; lebar kolom Gantt diubah dengan menyeret tepi header.'],
  'autofit-all': ['Gantt columns resize by dragging a header border; there is no autofit command yet.', 'Lebar kolom Gantt diubah dengan menyeret tepi header; perintah otomatis belum ada.'],
  'new-phase': ['WBS phases are edited in the Data tab; there is no phase insert command yet.', 'Fase WBS diedit di tab Data; perintah menyisipkan fase belum ada.'],
  'new-phase-below': ['WBS phases are edited in the Data tab; there is no phase insert command yet.', 'Fase WBS diedit di tab Data; perintah menyisipkan fase belum ada.'],
  'wbs-level-sel': ['Expand-to-level applies to the whole WBS; a per-phase level is not available.', 'Buka-sampai-tingkat berlaku untuk seluruh WBS; tingkat per fase belum ada.'],
  'filter-value': ['Filtering by a cell value is not available; use the Gantt filters (Alt+F).', 'Filter menurut nilai sel belum ada; gunakan filter Gantt (Alt+F).'],
  'filter-invert': ['Use the Invert filter switch in the Gantt settings (Alt+F).', 'Gunakan saklar Balik filter di pengaturan Gantt (Alt+F).'],
  'hide-selected': ['Use Show only selected (Alt+S) instead.', 'Gunakan Tampilkan hanya yang dipilih (Alt+S).'],
  'distribute': ['Distribute down needs a resource-loading column; not available yet.', 'Bagikan ke bawah memerlukan kolom beban sumber daya; belum tersedia.'],
};

// The per-platform conflict table: what the browser does with the key and how this app answers.
export const PLAT = {
  'F1': ['help', 'Browser: help. Here: view help.', 'Browser: bantuan. Di sini: bantuan tampilan.', 'built'],
  'F3': ['find next', 'Intercepted (repeat search); Shift+F3 goes back.', 'Dicegat (ulangi pencarian); Shift+F3 mundur.', 'built'],
  'F5': ['reload', 'Left to the browser; Alt+Shift+Enter maximises a window.', 'Dibiarkan untuk browser; Alt+Shift+Enter memaksimalkan jendela.', 'alt'],
  'F6': ['address bar', 'Next view (window host); Shift+F6 previous.', 'Tampilan berikut (pengelola jendela); Shift+F6 sebelumnya.', 'built'],
  'F7': ['caret browsing', 'Intercepted (find and replace).', 'Dicegat (cari dan ganti).', 'built'],
  'F10': ['menu focus', 'Not available (no scripting engine).', 'Tidak tersedia (belum ada mesin skrip).', 'na'],
  'F11': ['full screen', 'Focus mode where the page receives it; Ctrl+Alt+F always.', 'Mode fokus bila halaman menerimanya; Ctrl+Alt+F selalu.', 'alt'],
  'F12': ['developer tools', 'Open from storage where the page receives it; Ctrl+O always.', 'Buka dari penyimpanan bila halaman menerimanya; Ctrl+O selalu.', 'alt'],
  'Ctrl+W': ['closes the tab', 'Not available (the page cannot intercept it).', 'Tidak tersedia (halaman tidak dapat mencegatnya).', 'na'],
  'Ctrl+N': ['new window', 'Not available; F3 repeats the search.', 'Tidak tersedia; F3 mengulang pencarian.', 'na'],
  'Ctrl+P': ['print', 'Intercepted (print preview in Reports).', 'Dicegat (pratinjau cetak di Laporan).', 'built'],
  'Ctrl+S': ['save page', 'Intercepted (Save version).', 'Dicegat (Simpan versi).', 'built'],
  'Ctrl+O': ['open file', 'Intercepted (Open from storage).', 'Dicegat (Buka dari penyimpanan).', 'built'],
  'Ctrl+F': ['find in page', 'Intercepted (find and replace in the project).', 'Dicegat (cari dan ganti di proyek).', 'built'],
  'Ctrl+Plus': ['zoom in', 'Left to the browser; Alt+Plus expands the WBS.', 'Dibiarkan untuk browser; Alt+Plus membuka WBS.', 'alt'],
  'Ctrl+Minus': ['zoom out', 'Left to the browser; Alt+Minus collapses the WBS.', 'Dibiarkan untuk browser; Alt+Minus menutup WBS.', 'alt'],
};
