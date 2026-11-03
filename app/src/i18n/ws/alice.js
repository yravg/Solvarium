// Recipes window (F185, ALICE parity, docs/roadmap/alice-parity.md) strings, English and Indonesian, keys ws.alice.*.
const S = {
  'ws.alice.empty': ['This schedule was not opened from an ALICE Recipe Matrix. Open one here (CSV, or Excel with Recipes and Resource pool sheets).', 'Jadwal ini tidak dibuka dari ALICE Recipe Matrix. Buka di sini (CSV, atau Excel dengan sheet Recipes dan Resource pool).'],
  'ws.alice.open': ['Open a Recipe Matrix', 'Buka Recipe Matrix'],
  'ws.alice.not_matrix': ['That file is not a Recipe Matrix (no Recipe Name, Operation name and Precedence columns).', 'Berkas itu bukan Recipe Matrix (tidak ada kolom Recipe Name, Operation name dan Precedence).'],
  'ws.alice.opened': ['Recipe Matrix opened', 'Recipe Matrix dibuka'],
  'ws.alice.tab_recipes': ['Recipes', 'Resep'], 'ws.alice.tab_adjacency': ['Adjacency', 'Kedekatan'], 'ws.alice.tab_library': ['Library', 'Pustaka'],
  'ws.alice.c_name': ['Recipe', 'Resep'], 'ws.alice.c_type': ['Type', 'Jenis'], 'ws.alice.c_ops': ['Tasks', 'Tugas'], 'ws.alice.c_status': ['Status', 'Status'],
  'ws.alice.st_ok': ['Complete', 'Lengkap'], 'ws.alice.st_incomplete': ['Incomplete', 'Belum lengkap'], 'ws.alice.st_warning': ['{n} warnings', '{n} peringatan'],
  'ws.alice.copy': ['Copy', 'Salin'], 'ws.alice.delete': ['Delete', 'Hapus'], 'ws.alice.to_library': ['Save to library', 'Simpan ke pustaka'], 'ws.alice.saved_library': ['Saved {name} to the library.', '{name} disimpan ke pustaka.'],
  'ws.alice.c_num': ['#', '#'], 'ws.alice.c_op': ['Operation', 'Operasi'], 'ws.alice.c_prec': ['Precedence', 'Pendahulu'], 'ws.alice.c_crew': ['Crew', 'Regu'], 'ws.alice.c_min': ['Min crews', 'Regu min'],
  'ws.alice.c_max': ['Max crews', 'Regu maks'], 'ws.alice.c_dur': ['Duration formula (hours)', 'Rumus durasi (jam)'], 'ws.alice.c_hours': ['Hours on the elements', 'Jam pada elemen'], 'ws.alice.c_cont': ['Continuous', 'Kontinu'], 'ws.alice.c_cal': ['Calendar', 'Kalender'],
  'ws.alice.graph': ['Recipe graph', 'Grafik resep'],
  'ws.alice.apply': ['Apply to schedule', 'Terapkan ke jadwal'], 'ws.alice.applied': ['Schedule rebuilt from the recipes', 'Jadwal dibangun ulang dari resep'], 'ws.alice.dirty': ['Edits not applied yet.', 'Suntingan belum diterapkan.'],
  'ws.alice.export': ['Export Recipe Matrix', 'Ekspor Recipe Matrix'], 'ws.alice.import_sel': ['Import recipes from a file', 'Impor resep dari berkas'],
  'ws.alice.import_pick': ['Tick the recipes to take. Existing names are updated, resources with the same name are overridden.', 'Centang resep yang diambil. Nama yang sudah ada diperbarui, sumber daya bernama sama ditimpa.'],
  'ws.alice.new': ['New', 'Baru'], 'ws.alice.existing': ['Existing', 'Sudah ada'], 'ws.alice.import_go': ['Import selected', 'Impor yang dipilih'], 'ws.alice.cancel': ['Cancel', 'Batal'],
  'ws.alice.groups': ['Adjacency groups', 'Grup kedekatan'], 'ws.alice.group_new': ['Create New', 'Buat baru'], 'ws.alice.group_name': ['Name', 'Nama'], 'ws.alice.group_default': ['Group {n}', 'Grup {n}'],
  'ws.alice.elements': ['Elements', 'Elemen'], 'ws.alice.in_group': ['In this group', 'Di grup ini'], 'ws.alice.starts': ['Starting points', 'Titik awal'], 'ws.alice.links': ['Links, one per line: element-element', 'Tautan, satu per baris: elemen-elemen'],
  'ws.alice.links_note': ['ALICE draws links on the 3D model; here they are typed. An element may start only when it is a starting point or a linked neighbour is completed.', 'ALICE menggambar tautan di model 3D; di sini diketik. Elemen boleh mulai hanya bila titik awal atau tetangga terhubung sudah selesai.'],
  'ws.alice.feasible': ['Feasible', 'Layak'], 'ws.alice.counts': ['Number of elements: {e}. Number of starting points: {s}.', 'Jumlah elemen: {e}. Jumlah titik awal: {s}.'],
  'ws.alice.save_groups': ['Save groups', 'Simpan grup'], 'ws.alice.groups_saved': ['Adjacency groups saved', 'Grup kedekatan disimpan'],
  'ws.alice.solve': ['Find work fronts', 'Cari front kerja'], 'ws.alice.solved': ['Work fronts set: finish {f} working days ({n} orders tried)', 'Front kerja ditetapkan: selesai {f} hari kerja ({n} urutan dicoba)'],
  'ws.alice.lib_empty': ['The library is empty. Save a recipe to it from the Recipes tab; it stays in this browser for every project.', 'Pustaka kosong. Simpan resep dari tab Resep; tersimpan di peramban ini untuk semua proyek.'],
  'ws.alice.lib_add': ['Add to this project', 'Tambah ke proyek ini'], 'ws.alice.lib_remove': ['Remove', 'Hapus'],
  'ws.alice.warnings': ['Warnings', 'Peringatan'], 'ws.alice.not_applied': ['Not applied: {e}', 'Tidak diterapkan: {e}'],
};

const en = {}, id = {};
for (const [k, [e, i]] of Object.entries(S)) { en[k] = e; id[k] = i; }
export default { en, id };
