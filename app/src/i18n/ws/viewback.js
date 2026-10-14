// W7 Back / Forward (the view history), [en, id] pairs: the button pair in the top strip, its tooltips and menu, the step labels, the Settings row "Back steps".
// Bundled with the shell: the strip, the ribbon and the header show the pair before any lazy chunk loads.
const S = {
  'ws.bk.back': ['Back', 'Kembali'],
  'ws.bk.forward': ['Forward', 'Maju'],
  'ws.bk.undo_tip': ['Undo: schedule edits', 'Urungkan: perubahan jadwal'],
  'ws.bk.back_tip': ['Back: previous view', 'Kembali: tampilan sebelumnya'],
  'ws.bk.forward_tip': ['Forward: next view', 'Maju: tampilan berikutnya'],
  'ws.bk.tip': ['{tip} ({key}): {label}', '{tip} ({key}): {label}'],
  'ws.bk.none_back': ['Back: no earlier view yet', 'Kembali: belum ada tampilan sebelumnya'],
  'ws.bk.none_forward': ['Forward: no later view', 'Maju: tidak ada tampilan berikutnya'],
  'ws.bk.group': ['Back and Forward through the views', 'Kembali dan Maju antar tampilan'],
  'ws.bk.hint': ['hold, right-click or Shift+F10: recent views', 'tahan, klik kanan atau Shift+F10: tampilan terakhir'],
  'ws.bk.caret': ['Recent views (hold Back to open)', 'Tampilan terakhir (tahan Kembali untuk membuka)'],
  'ws.bk.menu': ['Recent views', 'Tampilan terakhir'],
  'ws.bk.now': ['now', 'sekarang'],
  // what a step is called in the list, by the first thing that changed
  'ws.bk.k_tab': ['{tab}', '{tab}'],
  'ws.bk.k_ver': ['Version opened', 'Versi dibuka'],
  'ws.bk.k_sel': ['Selection on {tab}', 'Pilihan di {tab}'],
  'ws.bk.k_win': ['Windows on {tab}', 'Jendela di {tab}'],
  'ws.bk.k_view': ['View on {tab}', 'Tampilan di {tab}'],
  'ws.bk.k_layout': ['Layout on {tab}', 'Tata letak di {tab}'],
  'ws.bk.k_zoom': ['Zoom on {tab}', 'Zoom di {tab}'],
  'ws.bk.k_expand': ['Expanded rows on {tab}', 'Baris terbuka di {tab}'],
  'ws.bk.k_filter': ['Filter on {tab}', 'Filter di {tab}'],
  'ws.bk.k_cols': ['Columns on {tab}', 'Kolom di {tab}'],
  'ws.bk.k_split': ['Table width on {tab}', 'Lebar tabel di {tab}'],
  'ws.bk.k_style': ['Bar style on {tab}', 'Gaya bar di {tab}'],
  'ws.bk.k_gantt': ['Gantt setting', 'Pengaturan Gantt'],
  'ws.bk.k_scroll': ['Scroll on {tab}', 'Gulir di {tab}'],
  'ws.bk.sum_collapsed': ['{n} collapsed', '{n} diciutkan'],
  'ws.bk.sum_windows': ['{n} windows', '{n} jendela'],
  'ws.bk.sum_scrolled': ['scrolled', 'tergulir'],
  // Settings > Undo and saving
  'ws.sv.set_back': ['Back steps', 'Langkah Kembali'],
  'ws.sv.set_back_t': ['Views the Back button remembers, 5 to 200, default 40; the oldest go first. Undo for schedule edits is separate.', 'Tampilan yang diingat tombol Kembali, 5 sampai 200, bawaan 40; yang terlama dihapus dulu. Urungkan untuk perubahan jadwal terpisah.'],
};
export default { en: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[0]])), id: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[1]])) };
