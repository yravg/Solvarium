// Copy, recommend and export layouts in Open Layout (P6BP-232, 233, 234, 236, 238). Keys ws.p6bp232.*.
const T = [
  ['ws.p6bp232.rec_title', 'Suggested layout', 'Tata letak yang disarankan'],
  ['ws.p6bp232.rec_note', 'Open Layout lists every group and layout.', 'Buka tata letak menampilkan semua grup dan tata letak.'],
  ['ws.p6bp232.use', 'Use this layout', 'Pakai tata letak ini'],
  ['ws.p6bp232.dismiss', 'Dismiss', 'Abaikan'],
  ['ws.p6bp232.r_spider', 'This project has {n} Spider Project layouts; its first one fits.', 'Proyek ini punya {n} tata letak Spider Project; yang pertama cocok.'],
  ['ws.p6bp232.r_resource', 'The file assigns resources, so a resource layout fits.', 'Berkas ini menugaskan sumber daya, jadi tata letak sumber daya cocok.'],
  ['ws.p6bp232.r_cost', 'The file carries costs, so a cost layout fits.', 'Berkas ini memuat biaya, jadi tata letak biaya cocok.'],
  ['ws.p6bp232.r_progress', 'The schedule has progress or a baseline, so Earned Value fits.', 'Jadwal ini punya progres atau baseline, jadi Earned Value cocok.'],
  ['ws.p6bp232.r_classic', 'The P6 file has no resources, costs or progress, so the classic P6 layout fits.', 'Berkas P6 ini tanpa sumber daya, biaya atau progres, jadi tata letak P6 klasik cocok.'],
  ['ws.p6bp232.r_preset', 'The project is built in Solvarium, so a Solvarium preset fits.', 'Proyek ini dibuat di Solvarium, jadi preset Solvarium cocok.'],
  ['ws.p6bp232.show_project', 'Show Project group', 'Tampilkan grup Proyek'],
  ['ws.p6bp232.copy_other', 'Copy layouts from another project...', 'Salin tata letak dari proyek lain...'],
  ['ws.p6bp232.pick_title', 'Copy Spider layouts', 'Salin tata letak Spider'],
  ['ws.p6bp232.pick_loading', 'Reading projects...', 'Membaca proyek...'],
  ['ws.p6bp232.pick_error', 'The other projects could not be read.', 'Proyek lain tidak dapat dibaca.'],
  ['ws.p6bp232.pick_none', 'No other project has Spider layouts.', 'Tidak ada proyek lain dengan tata letak Spider.'],
  ['ws.p6bp232.pick_all', 'Import all', 'Impor semua'],
  ['ws.p6bp232.pick_import', 'Import selected', 'Impor yang dipilih'],
  ['ws.p6bp232.pick_cancel', 'Cancel', 'Batal'],
  ['ws.p6bp232.copied', 'Copied {n} layouts', '{n} tata letak disalin'],
];

export default { en: Object.fromEntries(T.map(([k, e]) => [k, e])), id: Object.fromEntries(T.map(([k, , i]) => [k, i])) };
