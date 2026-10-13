// Import / export / print boards I-01 .. I-09: [English, Indonesian] pairs. Lazy: loaded with the feature windows (lazy.js).
const S = {
  'ws.imx.close': ['Close', 'Tutup'], 'ws.imx.cancel': ['Cancel', 'Batal'],
  // I-01 transfer to results statistics (RPT-002)
  'ws.imx.tr_title': ['Transfer to results statistics', 'Pindahkan ke statistik hasil'],
  'ws.imx.tr_s1': ['1 · Run to transfer', '1 · Hasil yang dipindahkan'], 'ws.imx.tr_s2': ['2 · Values written as one row', '2 · Nilai yang ditulis sebagai satu baris'],
  'ws.imx.tr_s3': ['3 · Results statistics (store)', '3 · Statistik hasil (penyimpanan)'],
  'ws.imx.tr_source': ['Source', 'Sumber'], 'ws.imx.tr_label_f': ['Row label', 'Label baris'],
  'ws.imx.src_cpm': ['Current schedule (CPM)', 'Jadwal saat ini (CPM)'], 'ws.imx.src_lev': ['Levelled plan', 'Rencana yang diratakan'], 'ws.imx.src_mc': ['Last Monte Carlo run (F66)', 'Proses Monte Carlo terakhir (F66)'],
  'ws.imx.av_no_calc': ['Calculate the schedule first (F9). Without a calculation there is nothing to transfer.', 'Hitung jadwal dahulu (F9). Tanpa perhitungan tidak ada yang dapat dipindahkan.'],
  'ws.imx.av_no_plan': ['no levelled plan yet', 'belum ada rencana yang diratakan'], 'ws.imx.av_no_run': ['no Monte Carlo run', 'belum ada proses Monte Carlo'],
  'ws.imx.v_finish': ['Project finish', 'Selesai proyek'], 'ws.imx.v_duration': ['Duration', 'Durasi'], 'ws.imx.v_cost': ['Total cost', 'Total biaya'],
  'ws.imx.v_critical': ['Critical activities', 'Aktivitas kritis'], 'ws.imx.v_peaks': ['Resource peaks', 'Puncak sumber daya'], 'ws.imx.v_p': ['P50 / P80 finish', 'Selesai P50 / P80'],
  'ws.imx.v_na': ['not available for this plan', 'tidak tersedia untuk rencana ini'], 'ws.imx.v_need_mc': ['Needs a Monte Carlo run: pick it as the source.', 'Perlu proses Monte Carlo: pilih sebagai sumber.'],
  'ws.imx.st_title': ['Results statistics', 'Statistik hasil'], 'ws.imx.st_empty': ['No run has been transferred to this project yet.', 'Belum ada hasil yang dipindahkan ke proyek ini.'],
  'ws.imx.st_row': ['Row', 'Baris'], 'ws.imx.st_taken': ['Taken', 'Diambil'], 'ws.imx.st_finish': ['Finish', 'Selesai'], 'ws.imx.st_dur': ['Dur wd', 'Durasi hk'],
  'ws.imx.st_cost': ['Cost', 'Biaya'], 'ws.imx.st_crit': ['Crit', 'Kritis'], 'ws.imx.st_new': ['new row', 'baris baru'],
  'ws.imx.tr_open_btn': ['Transfer to results statistics', 'Pindahkan ke statistik hasil'], 'ws.imx.tr_open': ['Open statistics (F47, tab stats)', 'Buka statistik (F47, tab statistik)'],
  'ws.imx.tr_empty': ['No run has been transferred to this project yet.', 'Belum ada hasil yang dipindahkan ke proyek ini.'],
  'ws.imx.tr_go': ['Transfer {n} row', 'Pindahkan {n} baris'], 'ws.imx.tr_replace': ['Replace row', 'Ganti baris'],
  'ws.imx.err_empty': ['Give the row a label.', 'Beri label pada baris.'], 'ws.imx.err_exists': ['A row with this label exists. Rename it or replace the row.', 'Sudah ada baris dengan label ini. Ubah namanya atau ganti barisnya.'],
  'ws.imx.tr_viewer': ['A viewer cannot transfer; the statistics table stays readable.', 'Penampil tidak dapat memindahkan; tabel statistik tetap dapat dibaca.'],
  'ws.imx.tr_label': ['Results statistics: {label}', 'Statistik hasil: {label}'], 'ws.imx.tr_log': ['Row {label} from {source}', 'Baris {label} dari {source}'], 'ws.imx.tr_done': ['Row {label} added to the results statistics', 'Baris {label} ditambahkan ke statistik hasil'],
  // I-02 data distribution on the graph (MC-003)
  'ws.imx.dd_title': ['Data distribution', 'Distribusi data'], 'ws.imx.dd_none': ['This run kept no samples for this quantity. Run the simulation again in F66.', 'Proses ini tidak menyimpan sampel untuk besaran ini. Jalankan simulasi lagi di F66.'],
  'ws.imx.dd_chart': ['Distribution of {q} over {n} runs: bars are the share of runs, the line is the cumulative share', 'Distribusi {q} dari {n} proses: batang adalah porsi proses, garis adalah porsi kumulatif'],
  'ws.imx.dd_runs': ['{n} runs', '{n} proses'], 'ws.imx.dd_q': ['Quantity', 'Besaran'], 'ws.imx.dq_finish': ['Project finish (wd)', 'Selesai proyek (hk)'], 'ws.imx.dq_cost': ['Total cost', 'Total biaya'],
  'ws.imx.dd_bins': ['Bins', 'Wadah'], 'ws.imx.dd_cum': ['Cumulative line', 'Garis kumulatif'], 'ws.imx.dd_marks': ['Percentile markers', 'Penanda persentil'],
  'ws.imx.dd_copy': ['Copy as table', 'Salin sebagai tabel'], 'ws.imx.dd_png': ['Export PNG', 'Ekspor PNG'], 'ws.imx.dd_copied': ['Table copied', 'Tabel disalin'],
  'ws.imx.dd_copy_fail': ['The clipboard is not available here', 'Papan klip tidak tersedia di sini'], 'ws.imx.dd_png_fail': ['The picture could not be drawn', 'Gambar tidak dapat dibuat'],
  'ws.imx.dd_pct': ['Percentile', 'Persentil'], 'ws.imx.dd_vs': ['vs plan', 'terhadap rencana'],
};
export default { en: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[0]])), id: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[1]])) };
