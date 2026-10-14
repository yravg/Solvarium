// Gantt views (boards G-01, G-02, G-04): the strings the Gantt tab reads on the first paint, [en, id] pairs so the two tables cannot drift.
// The F07 / F72 / F74 window strings of the same boards are in ./ugw.js (added when the window chunk loads).
const S = {
  'ws.gt.mat_none': ['Materials is off: this project has no materials yet. Add them in the Materials window.', 'Material nonaktif: proyek ini belum punya material. Tambahkan di jendela Material.'],
  // G-04 Actual cost pane (ACWP)
  'ws.f07.pane_acwp': ['Actual cost (ACWP)', 'Biaya aktual (ACWP)'],
  'ws.f07.pnote_acwp': ['No actual cost yet. ACWP comes from the actual cost of the P6 import and the performance archive.', 'Belum ada biaya aktual. ACWP berasal dari biaya aktual impor P6 dan arsip kinerja.'],
  'ws.f07.pane_limit': ['Disabled: {max} of {max} panes are in use. Remove one first.', 'Nonaktif: {max} dari {max} panel dipakai. Hapus satu dulu.'],
  'ws.gt.acwp_cv': ['CV {cv} · CPI {cpi}', 'CV {cv} · CPI {cpi}'],
  'ws.gt.acwp_over': ['Over budget at {date}', 'Melebihi anggaran pada {date}'],
  'ws.gt.acwp_open': ['Open Performance Input', 'Buka Input Kinerja'],
  // G-06 Phase comment count (Gantt option phaseComments, Rows tab of the settings panel and F07)
  'ws.f07.phase_comments': ['Comment count on phase rows', 'Jumlah komentar pada baris fase'],
  'ws.f07.phase_comments_hint': ['Shows how many team comments each WBS phase has, when signed in to an organisation. Off by default.', 'Menampilkan jumlah komentar tim pada tiap fase WBS, saat masuk ke organisasi. Mati secara bawaan.'],
  // G-02 Interruptions (One bar / Pieces / Detailed)
  'ws.gt.intr_label': ['Interruptions', 'Interupsi'],
  'ws.gt.intr_bar': ['One bar', 'Satu batang'],
  'ws.gt.intr_pieces': ['Pieces', 'Potongan'],
  'ws.gt.intr_detailed': ['Detailed', 'Rinci'],
  'ws.gt.intr_none': ['Disabled: no activity in this project has stages or may split.', 'Nonaktif: tidak ada aktivitas di proyek ini yang punya tahap atau boleh dipecah.'],
  'ws.gt.intr_option': ['Disabled: the project option for interruptions is off, so split activities are placed whole. Open the F69 option.', 'Nonaktif: opsi interupsi proyek mati, jadi aktivitas yang dapat dipecah ditempatkan utuh. Buka opsi F69.'],
  'ws.gt.intr_range': ['{from} to {to}', '{from} sampai {to}'],
  'ws.gt.intr_bad': ['stages {sum} %', 'tahap {sum} %'],
  'ws.gt.intr_bad_title': ['{id}: the stages are not valid ({n} stages add to {sum} %, not 100 %). No pattern is drawn.', '{id}: tahap tidak valid ({n} tahap berjumlah {sum} %, bukan 100 %). Pola tidak digambar.'],
  'ws.gt.intr_merged': ['{n} stages', '{n} tahap'],
  'ws.gt.intr_lag_tip': ['{id}: lag after stage {k}: {d} d (no work)', '{id}: jeda setelah tahap {k}: {d} h (tanpa kerja)'],
  'ws.gt.intr_pause': ['pause', 'jeda'],
  'ws.gt.intr_pause_tip': ['{id}: paused, {range} (a resource is short)', '{id}: dijeda, {range} (sumber daya kurang)'],
  'ws.gt.intr_stage_tip': ['{id}, stage {k} of {n}, {pct} % of the volume, {range}, {work} work d. Lag after this stage: {lag} d (no work).', '{id}, tahap {k} dari {n}, {pct} % volume, {range}, {work} h kerja. Jeda setelah tahap ini: {lag} h (tanpa kerja).'],
  'ws.gt.intr_stage_tip_last': ['{id}, stage {k} of {n}, {pct} % of the volume, {range}, {work} work d.', '{id}, tahap {k} dari {n}, {pct} % volume, {range}, {work} h kerja.'],
  'ws.gt.intr_tbl_title': ['{id} · {name}: stages (from the work-interruption table, F69)', '{id} · {name}: tahap (dari tabel interupsi kerja, F69)'],
  'ws.gt.intr_tbl_note': ['Duration {d} d includes the lags', 'Durasi {d} h sudah termasuk jeda'],
  'ws.gt.intr_col_stage': ['Stage', 'Tahap'],
  'ws.gt.intr_col_vol': ['Volume %', 'Volume %'],
  'ws.gt.intr_col_work': ['Work d', 'Kerja h'],
  'ws.gt.intr_col_lag': ['Lag after', 'Jeda setelah'],
  'ws.gt.intr_col_start': ['Starts', 'Mulai'],
  'ws.gt.intr_col_end': ['Ends', 'Selesai'],
  'ws.gt.intr_total': ['Total', 'Total'],
  'ws.gt.lg_stage': ['Stage (planned)', 'Tahap (rencana)'],
  'ws.gt.lg_lag': ['Stage lag (hatched, dashed edge)', 'Jeda tahap (arsir, tepi putus-putus)'],
  'ws.gt.lg_pause': ['Pause: resource short (dotted line)', 'Jeda: sumber daya kurang (garis titik)'],
};
export default { en: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[0]])), id: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[1]])) };
