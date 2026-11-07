// Open Layout dialog (P6BP-230, 231). Keys ws.p6bp230.*. The P6 delete question stays English in both languages, like the other P6 prompts.
const T = [
  ['ws.p6bp230.menu', 'Open Layout...', 'Buka tata letak...'],
  ['ws.p6bp230.title', 'Open Layout', 'Buka tata letak'],
  ['ws.p6bp230.col', 'Layout', 'Tata letak'],
  ['ws.p6bp230.list', 'Layouts', 'Daftar tata letak'],
  ['ws.p6bp230.g_solv', 'Solvarium', 'Solvarium'],
  ['ws.p6bp230.g_spider', 'Spider Project', 'Spider Project'],
  ['ws.p6bp230.spider_none', 'No Spider Project layouts yet', 'Belum ada tata letak Spider Project'],
  ['ws.p6bp230.g_p6', 'Primavera P6', 'Primavera P6'],
  ['ws.p6bp230.g_user', 'User - {name}', 'Pengguna - {name}'],
  ['ws.p6bp230.you', 'You', 'Anda'],
  ['ws.p6bp230.g_project', 'Project - {name}', 'Proyek - {name}'],
  ['ws.p6bp230.open', 'Open', 'Buka'],
  ['ws.p6bp230.cancel', 'Cancel', 'Batal'],
  ['ws.p6bp230.apply', 'Apply', 'Terapkan'],
  ['ws.p6bp230.delete', 'Delete', 'Hapus'],
  ['ws.p6bp230.import', 'Import...', 'Impor...'],
  ['ws.p6bp230.export', 'Export...', 'Ekspor...'],
  ['ws.p6bp230.help', 'Help', 'Bantuan'],
  ['ws.p6bp230.close', 'Close', 'Tutup'],
  ['ws.p6bp230.unchanged', 'Nothing was imported; the list is unchanged.', 'Tidak ada yang diimpor; daftar tidak berubah.'],
  ['ws.p6bp230.p_del', 'Are you sure you want to delete the selected layout?', 'Are you sure you want to delete the selected layout?'],
];

export default { en: Object.fromEntries(T.map(([k, e]) => [k, e])), id: Object.fromEntries(T.map(([k, , i]) => [k, i])) };
