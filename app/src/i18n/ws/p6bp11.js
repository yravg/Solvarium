// Export a P6 layout and save it (P6BP wave W11). Keys ws.p6bp11.*.
// The save prompt is the P6 sentence, English in both languages.
const T = [
  ['ws.p6bp11.open', 'Open Layout', 'Buka tata letak'],
  ['ws.p6bp11.export', 'Export P6 layout (.plf)...', 'Ekspor tata letak P6 (.plf)...'],
  ['ws.p6bp11.plf_hd', 'P6 layout file', 'Berkas tata letak P6'],
  ['ws.p6bp11.word', 'Layout', 'Tata letak'],
  ['ws.p6bp11.sample', 'Try the sample layout', 'Coba tata letak contoh'],
  ['ws.p6bp11.howto', 'Import and Export are in this menu and in File.', 'Impor dan Ekspor ada di menu ini dan di menu Berkas.'],
  ['ws.p6bp11.save_as', 'Save Layout As...', 'Simpan tata letak sebagai...'],
  ['ws.p6bp11.prompt', 'Would you like to save the changes to this layout?', 'Would you like to save the changes to this layout?'],
  ['ws.p6bp11.yes', 'Yes', 'Yes'],
  ['ws.p6bp11.no', 'No', 'No'],
  ['ws.p6bp11.cancel', 'Cancel', 'Cancel'],
];

export default { en: Object.fromEntries(T.map(([k, e]) => [k, e])), id: Object.fromEntries(T.map(([k, , i]) => [k, i])) };
