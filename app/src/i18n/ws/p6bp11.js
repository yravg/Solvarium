// Export a P6 layout and save it (P6BP wave W11). Keys ws.p6bp11.*.
// The save prompt is the P6 sentence, English in both languages.
const T = [
  ['ws.p6bp11.open', 'Open Layout', 'Buka tata letak'],
  ['ws.p6bp11.export', 'Export', 'Ekspor'],
  ['ws.p6bp11.save_as', 'Save Layout As...', 'Simpan tata letak sebagai...'],
  ['ws.p6bp11.prompt', 'Would you like to save the changes to this layout?', 'Would you like to save the changes to this layout?'],
  ['ws.p6bp11.yes', 'Yes', 'Yes'],
  ['ws.p6bp11.no', 'No', 'No'],
  ['ws.p6bp11.cancel', 'Cancel', 'Cancel'],
];

export default { en: Object.fromEntries(T.map(([k, e]) => [k, e])), id: Object.fromEntries(T.map(([k, , i]) => [k, i])) };
