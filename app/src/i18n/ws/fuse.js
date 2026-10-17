// Assurance · Fuse (views/analysis/quality/FuseMetrics.jsx): Acumen Fuse's ribbon analyzer on the imported P6 file. English + Indonesian as
// [en, id] pairs so the two tables cannot drift. Metric, group and threshold names come from the metric library itself (Fuse's own words).
const S = {
  'ws.fuse.title': ['Ribbon Analyzer', 'Ribbon Analyzer'],
  'ws.fuse.cap': ['{n} activities · data date {dd}', '{n} aktivitas · Data Date {dd}'],
  'ws.fuse.no_xer': ['Fuse metrics read the imported P6 file. Import an XER (or open a version that kept its XER) to run them.', 'Metrik Fuse membaca file P6 yang diimpor. Impor XER (atau buka versi yang menyimpan XER-nya) untuk menjalankannya.'],
  'ws.fuse.ribbons': ['Ribbons', 'Ribbon'],
  'ws.fuse.by_project': ['Project', 'Proyek'],
  'ws.fuse.by_wbs': ['WBS (level 1)', 'WBS (level 1)'],
  'ws.fuse.by_status': ['Activity Status', 'Status aktivitas'],
  'ws.fuse.baseline': ['Baseline…', 'Baseline…'],
  'ws.fuse.baseline_on': ['Baseline: {name}', 'Baseline: {name}'],
  'ws.fuse.baseline_none': ['No baseline: baseline metrics show N/A', 'Tanpa baseline: metrik baseline menampilkan N/A'],
  'ws.fuse.baseline_clear': ['Clear baseline', 'Hapus baseline'],
  'ws.fuse.workbook': ['Metrics from workbook…', 'Metrik dari workbook…'],
  'ws.fuse.workbook_added': ['{n} metric groups added from {name}', '{n} grup metrik ditambahkan dari {name}'],
  'ws.fuse.read_fail': ['Could not read {name}: {why}', 'Tidak dapat membaca {name}: {why}'],
  'ws.fuse.views': ['Metric views', 'Tampilan metrik'],
  'ws.fuse.ribbon_col': ['Ribbon', 'Ribbon'],
  'ws.fuse.na': ['N/A', 'N/A'],
  'ws.fuse.na_why': ['No activity meets the inclusion and filter criteria', 'Tidak ada aktivitas yang memenuhi kriteria inklusi dan filter'],
  'ws.fuse.cell': ['{metric} in {ribbon}: {value} ({band})', '{metric} di {ribbon}: {value} ({band})'],
  'ws.fuse.browser': ['{metric} in {ribbon} ({n} of {total})', '{metric} di {ribbon} ({n} dari {total})'],
  'ws.fuse.browser_hint': ['Click a cell to list its activities (Activity Browser).', 'Klik sel untuk menampilkan aktivitasnya (Activity Browser).'],
  'ws.fuse.col_id': ['Id', 'Id'],
  'ws.fuse.col_desc': ['Description', 'Deskripsi'],
  'ws.fuse.col_od': ['Original Duration', 'Durasi awal'],
  'ws.fuse.col_rd': ['Remaining Duration', 'Durasi sisa'],
  'ws.fuse.col_tf': ['Total Float', 'Total Float'],
  'ws.fuse.note': ['Acumen Fuse definitions on the dates and floats P6 stored in the file (SchedMate\'s own health checks are on the Validation tab). Float Criticality = 30 days. Score column not shown: Fuse\'s ribbon score is not reproduced yet.', 'Definisi Acumen Fuse pada tanggal dan float yang disimpan P6 di berkas (pemeriksaan kesehatan SchedMate sendiri ada di tab Validation). Float Criticality = 30 hari. Kolom Score tidak ditampilkan: skor ribbon Fuse belum direproduksi.'],
  'ws.fuse.near_crit': ['Near critical (Acumen Fuse % Near Critical: total float ≤ {band} d, open tasks + milestones): {pct} · {n} / {of}', 'Mendekati kritis (% Near Critical Acumen Fuse: total float ≤ {band} hari, tugas terbuka + milestone): {pct} · {n} / {of}'],
};
const en = {}, id = {};
for (const [k, [e, i]] of Object.entries(S)) { en[k] = e; id[k] = i; }
export default { en, id };
