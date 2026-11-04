// BIM workspace window (F187, IFC / BIM 3D, docs/roadmap/ifc-bim-3d.md step 3, board BM12) strings, English and Indonesian, keys ws.bim.*.
// Ribbon command names stay in the reference product's English (logic/bimRibbon.js), as the owner asked; the window's own text is here.
const S = {
  'ws.bim.title': ['BIM workspace', 'Ruang kerja BIM'],
  'ws.bim.no_project': ['No project open: models can be viewed; linking to activities needs a project.', 'Tidak ada proyek terbuka: model dapat dilihat; menautkan ke aktivitas perlu proyek.'],
  'ws.bim.file': ['File', 'Berkas'],
  'ws.bim.ribbon': ['BIM ribbon', 'Ribbon BIM'],
  'ws.bim.stage': ['{c}: comes with stage {s} (row {r})', '{c}: hadir di tahap {s} (baris {r})'],
  'ws.bim.best_fit': ['Contents not in any public source: our best fit', 'Isi tidak ada di sumber publik: perkiraan terbaik kami'],
  'ws.bim.no_model_t': ['No model open', 'Belum ada model terbuka'],
  'ws.bim.no_model': ['The 3D view, Building Explorer and properties fill when an IFC model is opened (File > New from IFC), coming in stage B1.', 'Tampilan 3D, Building Explorer dan properti terisi saat model IFC dibuka (File > New from IFC), hadir di tahap B1.'],
  'ws.bim.dock_empty': ['{d} comes with stage {s}.', '{d} hadir di tahap {s}.'],
  'ws.bim.windows': ['Windows', 'Jendela'],
  'ws.bim.layout_reset': ['Layout reset.', 'Tata letak diatur ulang.'],
  'ws.bim.layout_saved': ['Layout exported as {f}.', 'Tata letak diekspor sebagai {f}.'],
  'ws.bim.layout_loaded': ['Layout imported from {f}.', 'Tata letak diimpor dari {f}.'],
  'ws.bim.layout_bad': ['{f} is not a BIM layout file.', '{f} bukan berkas tata letak BIM.'],
  'ws.bim.exchange_t': ['Exchange', 'Pertukaran'],
  'ws.bim.exchange_p': ['Exchange data with another BIM project', 'Tukar data dengan proyek BIM lain'],
  'ws.bim.exchange_i': ['Exchange data with an IFC file', 'Tukar data dengan berkas IFC'],
  'ws.bim.export': ['Export', 'Ekspor'], 'ws.bim.import': ['Import', 'Impor'],
  'ws.bim.close': ['Close', 'Tutup'],
  'ws.bim.left': ['Left dock', 'Dok kiri'], 'ws.bim.right': ['Right dock', 'Dok kanan'], 'ws.bim.bottom': ['Bottom dock', 'Dok bawah'],
  'ws.bim.views': ['Views', 'Tampilan'], 'ws.bim.tools': ['3D view tools', 'Alat tampilan 3D'],
};
const en = {}, id = {};
for (const [k, [e, i]] of Object.entries(S)) { en[k] = e; id[k] = i; }
export default { en, id };
