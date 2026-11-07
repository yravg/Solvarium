// Import a P6 layout file (P6BP wave W10). Keys ws.p6bp10.*.
const T = [
  ['ws.p6bp10.import', 'Import P6 layout (.plf)...', 'Impor tata letak P6 (.plf)...'],
  ['ws.p6bp10.import_err', 'This layout file could not be read.', 'Berkas tata letak ini tidak terbaca.'],
  ['ws.p6bp10.import_big', 'This layout file is larger than 5 MB.', 'Berkas tata letak ini lebih besar dari 5 MB.'],
];

export default { en: Object.fromEntries(T.map(([k, e]) => [k, e])), id: Object.fromEntries(T.map(([k, , i]) => [k, i])) };
