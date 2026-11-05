// "Open sample" choice of the Model tab screens (SampleChoice.jsx) strings, English and Indonesian, keys ws.msample.*.
const S = {
  'ws.msample.title': ['Open a sample', 'Buka contoh'],
  'ws.msample.intro': ['Use the sample in the project that is open, or open the Model demo building: a sample project where the recipes, the BoQ zones, the 3D model and its links to the schedule are already set up and kept together.', 'Pakai contoh di proyek yang sedang terbuka, atau buka Model demo building: proyek contoh tempat resep, zona BoQ, model 3D dan tautannya ke jadwal sudah disiapkan dan tersimpan bersama.'],
  'ws.msample.note_recipes': ['In this project the sample recipes replace the schedule. Undo brings it back.', 'Di proyek ini resep contoh menggantikan jadwal. Urungkan mengembalikannya.'],
  'ws.msample.note_ifc': ['In this project the building is only shown; nothing in the schedule changes until you link elements.', 'Di proyek ini gedung hanya ditampilkan; jadwal tidak berubah sampai Anda menautkan elemen.'],
  'ws.msample.note_baseline': ['In this project the building feeds the IFC baseline below; the schedule changes only when you build it. Undo brings it back.', 'Di proyek ini gedung menjadi masukan baseline IFC di bawah; jadwal berubah hanya saat Anda membangunnya. Urungkan mengembalikannya.'],
  'ws.msample.note_boq': ['In this project the sample BoQ opens for mapping; it is kept only when you save it.', 'Di proyek ini BoQ contoh terbuka untuk dipetakan; disimpan hanya saat Anda menyimpannya.'],
  'ws.msample.demo': ['Open the Model demo project', 'Buka proyek Model demo'],
  'ws.msample.here': ['Use in this project', 'Pakai di proyek ini'],
  'ws.msample.cancel': ['Cancel', 'Batal'],
  'ws.msample.opening': ['Opening…', 'Membuka…'],
};
const en = {}, id = {};
for (const [k, [e, i]] of Object.entries(S)) { en[k] = e; id[k] = i; }
export default { en, id };
