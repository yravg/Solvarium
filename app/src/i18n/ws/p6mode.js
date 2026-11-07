// P6 Mode (PM-001..004, PM-024..026; owner, 2026-11-07): P6 menu bar strings.
const T = [
  ['ws.p6mode.not_yet', 'Not in Solvarium yet', 'Belum ada di Solvarium'],
  ['ws.p6mode.not_available', 'Not available in this view (P6)', 'Tidak tersedia di tampilan ini (P6)'],
  ['ws.p6mode.aria_bar', 'P6 menu bar', 'Bilah menu P6'],
  ['ws.p6mode.m_solvarium', 'Solvarium', 'Solvarium'],
  ['ws.p6mode.m_mode', 'Mode…', 'Mode…'],
  ['ws.p6mode.back_mode', 'back to the Mode tab', 'kembali ke tab Mode'],
  ['ws.p6mode.m_fill_down', 'Fill Down', 'Isi ke Bawah'],
  ['ws.p6mode.m_replace', 'Replace', 'Ganti'],
  ['ws.p6mode.m_find', 'Find', 'Cari'],
  ['ws.p6mode.m_local_help', 'Local Help', 'Bantuan Lokal'],
  ['ws.p6mode.m_fav_script', 'Run favourite script', 'Jalankan skrip favorit'],
];

export default { en: Object.fromEntries(T.map(([k, e]) => [k, e])), id: Object.fromEntries(T.map(([k, , i]) => [k, i])) };
