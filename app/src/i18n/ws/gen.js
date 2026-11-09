// BoQ to zones window (F186, Intelligent Scheduling S2, docs/roadmap/intelligent-scheduling.md) strings, English and Indonesian, keys ws.gen.*.
const S = {
  'ws.gen.no_project': ['Open a project first: the BoQ becomes the generator input of the open project.', 'Buka proyek dulu: BoQ menjadi masukan generator untuk proyek yang terbuka.'],
  'ws.gen.empty_t': ['No bill of quantities yet', 'Belum ada bill of quantities'],
  'ws.gen.empty': ['Open a .csv or .xlsx bill of quantities. The columns are found by their header names; building, level, zone or section columns become zone sets.', 'Buka bill of quantities .csv atau .xlsx. Kolom dikenali dari nama judulnya; kolom gedung, lantai, zona atau seksi menjadi set zona.'],
  'ws.gen.open': ['Open a BoQ', 'Buka BoQ'], 'ws.gen.open_other': ['Open another BoQ', 'Buka BoQ lain'], 'ws.gen.sample': ['Open the sample BoQ', 'Buka BoQ contoh'],
  'ws.gen.file': ['File', 'Berkas'], 'ws.gen.sheet': ['Sheet', 'Sheet'], 'ws.gen.rows': ['Rows', 'Baris'], 'ws.gen.saved_map': ['Saved mapping', 'Pemetaan tersimpan'], 'ws.gen.found': ['found', 'ditemukan'],
  'ws.gen.cols': ['Columns', 'Kolom'], 'ws.gen.cols_saved': ['Mapping saved for this BoQ layout; it is used again when a BoQ with the same headers is opened.', 'Pemetaan tersimpan untuk tata letak BoQ ini; dipakai lagi saat BoQ dengan judul kolom yang sama dibuka.'],
  'ws.gen.field': ['Field', 'Bidang'], 'ws.gen.column': ['Column in the BoQ', 'Kolom di BoQ'], 'ws.gen.first': ['First value', 'Nilai pertama'], 'ws.gen.none': ['(none)', '(tidak ada)'],
  'ws.gen.f_code': ['Code', 'Kode'], 'ws.gen.f_desc': ['Description', 'Uraian'], 'ws.gen.f_qty': ['Quantity', 'Volume'], 'ws.gen.f_unit': ['Unit', 'Satuan'], 'ws.gen.f_unitCost': ['Unit rate', 'Harga satuan'],
  'ws.gen.zone_cols': ['Zone columns', 'Kolom zona'],
  'ws.gen.scope': ['Scope', 'Lingkup'], 'ws.gen.items': ['Scope items', 'Item lingkup'], 'ws.gen.skipped': ['Skipped (no code)', 'Dilewati (tanpa kode)'], 'ws.gen.errors': ['Errors', 'Galat'], 'ws.gen.cost': ['Cost', 'Biaya'],
  'ws.gen.left_out': ['Rows left out: {n}', 'Baris tidak dipakai: {n}'], 'ws.gen.row': ['Row', 'Baris'],
  'ws.gen.zones': ['Zone sets', 'Set zona'], 'ws.gen.zones_note': ['In the order the BoQ lists them. Create relations chains them finish-to-start, copied to every activity in the zone.', 'Sesuai urutan di BoQ. Buat relasi merangkainya finish-to-start, disalin ke setiap aktivitas di zona itu.'],
  'ws.gen.no_zones': ['No zone column ticked: the generator then makes one activity per methodology item.', 'Tidak ada kolom zona dicentang: generator lalu membuat satu aktivitas per item metodologi.'],
  'ws.gen.rel': ['Create relations', 'Buat relasi'], 'ws.gen.rel_n': ['{n} relations', '{n} relasi'], 'ws.gen.rel_rm': ['Remove relations', 'Hapus relasi'],
  'ws.gen.save': ['Save as generator input', 'Simpan sebagai masukan generator'], 'ws.gen.save_note': ['One undo step; the generator window (stage 3) reads it.', 'Satu langkah undo; jendela generator (tahap 3) membacanya.'],
  'ws.gen.saved': ['Saved: {n} scope items, {z} zone sets, {r} relations.', 'Tersimpan: {n} item lingkup, {z} set zona, {r} relasi.'],
  'ws.gen.on_project': ['Generator input on this project: {n} scope items, {z} zone sets, {r} relations, from {file}.', 'Masukan generator di proyek ini: {n} item lingkup, {z} set zona, {r} relasi, dari {file}.'],
  'ws.gen.undo': ['BoQ to zones: generator input from {file}', 'BoQ ke zona: masukan generator dari {file}'],
  'ws.gen.not_saved': ['Not saved: {e}', 'Tidak tersimpan: {e}'],
  'ws.gen.ifc_t': ['IFC model as scope: {file}', 'Model IFC sebagai lingkup: {file}'],
  'ws.gen.ifc_note': ['Each element of a class with a cost item code becomes a scope item: quantity = its box volume (m3), Level = its base height in order. Clear a code to leave a class out.', 'Setiap elemen dari kelas yang punya kode item biaya menjadi item lingkup: volume = volume kotaknya (m3), Level = urutan tinggi dasarnya. Kosongkan kode untuk mengabaikan kelas.'],
  'ws.gen.ifc_cls': ['IFC class', 'Kelas IFC'], 'ws.gen.ifc_n': ['Elements', 'Elemen'], 'ws.gen.ifc_unmapped': ['Left out', 'Tidak dipakai'],
  'ws.gen.ifc_bad': ['The IFC model could not be read: {e}', 'Model IFC tidak bisa dibaca: {e}'],
};
const en = {}, id = {};
for (const [k, [e, i]] of Object.entries(S)) { en[k] = e; id[k] = i; }
export default { en, id };
