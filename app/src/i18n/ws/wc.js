// Wave C (Spider help parity): the overloads bar and peak options, markers, risk model, composable Dashboard. [en, id] pairs, keys ws.wc.*.
const P = {
  'ov_pane': ['Resource overloads', 'Kelebihan beban sumber daya'],
  'ov_none': ['No resource is overloaded.', 'Tidak ada sumber daya yang kelebihan beban.'],
  'ov_tip': ['Red bar: at least one resource is booked above its quantity. Right-click for the Resource overloads report.', 'Batang merah: setidaknya satu sumber daya dipesan melebihi kuantitasnya. Klik kanan untuk laporan kelebihan beban.'],
  'ov_report': ['Resource overloads report', 'Laporan kelebihan beban sumber daya'],
  'ov_report_title': ['Resource overloads', 'Kelebihan beban sumber daya'],
  'ov_peakopt_title': ['Resource peak workloads options', 'Opsi beban puncak sumber daya'],
  'ov_peakopt_all': ['Calculate peak workload for all resources', 'Hitung beban puncak untuk semua sumber daya'],
  'ov_peakopt_show': ['Show these options before calculating peak resource workload', 'Tampilkan opsi ini sebelum menghitung beban puncak'],
  'ov_peakopt_btn': ['Peak options', 'Opsi puncak'], 'ov_close': ['Close', 'Tutup'],
  'ov_peakopt_skip': ['Resources without peak workload', 'Sumber daya tanpa beban puncak'], 'ov_peakopt_calc': ['Resources for peak workload', 'Sumber daya untuk beban puncak'],
  'ov_peakopt_find': ['Find by code or name', 'Cari berdasarkan kode atau nama'],
};
const en = {}, id = {};
for (const [k, [e, i]] of Object.entries(P)) { en['ws.wc.' + k] = e; id['ws.wc.' + k] = i; }
export default { en, id };
