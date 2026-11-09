// P6 Mode (PM-001..004, PM-024..026; owner, 2026-11-07): P6 menu bar strings.
const T = [
  ['ws.p6mode.not_yet', 'Not in Solvarium yet', 'Belum ada di Solvarium'],
  ['ws.p6mode.not_available', 'Not available in this view (P6)', 'Tidak tersedia di tampilan ini (P6)'],
  ['ws.p6mode.aria_bar', 'P6 menu bar', 'Bilah menu P6'],
  ['ws.p6mode.m_solvarium', 'Solvarium', 'Solvarium'],
  ['ws.p6mode.m_mode', 'Mode…', 'Mode…'],
  ['ws.p6mode.back_mode', 'back to the Mode tab', 'kembali ke tab Mode'],
  // M2: Solvarium commands a P6 key shadows (PM-020). Captions stay the command, the hint is the key.
  ['ws.p6mode.m_fill_down', 'Export report', 'Ekspor laporan'],
  ['ws.p6mode.m_replace', 'Analyze risks', 'Analisis risiko'],
  ['ws.p6mode.m_find', 'Find', 'Cari'],
  ['ws.p6mode.m_local_help', 'Fold the ribbon', 'Lipat pita'],
  ['ws.p6mode.m_fav_script', 'Run favourite script', 'Jalankan skrip favorit'],
  // M3 / M5 (PM-022, PM-023): prompts keep P6's English sentence in both languages (M9); reasons and options are en + id.
  ['ws.p6mode.p_close_all', 'Are you sure you want to close this project?', 'Are you sure you want to close this project?'],
  ['ws.p6mode.p_reset_tb', 'Are you sure you want to reset your layout?', 'Are you sure you want to reset your layout?'],
  ['ws.p6mode.r_hints', 'Hover tips are always on in Solvarium', 'Tips saat kursor di atas selalu aktif di Solvarium'],
  ['ws.p6mode.r_visualizer', 'Separate P6 program (P6 Visualizer)', 'Program P6 terpisah (P6 Visualizer)'],
  ['ws.p6mode.m_short', 'Show recently used commands first', 'Tampilkan perintah yang baru dipakai lebih dulu'],
  ['ws.p6mode.more', 'show the full menu', 'tampilkan menu lengkap'],
  // menu and toolbar alignment (owner, 2026-11-09): one reason for both, the Collapse to dialog, the OBS access link
  ['ws.p6mode.r_launch', 'P6 opens the file from its document path; a browser cannot open local paths', 'P6 membuka berkas dari jalur dokumennya; peramban tidak dapat membuka jalur lokal'],
  ['ws.p6mode.r_curves', 'No resource curve dictionary: the curve (Uniform, Front, Back, Bell) is picked per activity in the Inspector', 'Tidak ada kamus kurva sumber daya: kurva (Uniform, Front, Back, Bell) dipilih per aktivitas di Inspector'],
  ['ws.p6mode.ct_title', 'Collapse to', 'Collapse to'],
  ['ws.p6mode.ct_level', 'Level', 'Tingkat'],
  ['ws.p6mode.ct_level_n', 'Level {n}', 'Tingkat {n}'],
  ['ws.p6mode.ok', 'OK', 'OK'],
  ['ws.p6mode.cancel', 'Cancel', 'Batal'],
  ['ws.p6mode.obs_access', 'User access...', 'Akses pengguna...'],
];

export default { en: Object.fromEntries(T.map(([k, e]) => [k, e])), id: Object.fromEntries(T.map(([k, , i]) => [k, i])) };
