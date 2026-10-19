// Strings of the F116 Reports window (Excel Gantt Studio XLG-10..12): English source + Indonesian, [en, id] pairs so the tables cannot drift.
// Added by the window chunk when it loads (addStrings), like ws/pl3c.js.
const S = {
  'ws.xlgrep.type': ['Report type', 'Jenis laporan'],
  'ws.xlgrep.t_health': ['Schedule health', 'Kesehatan jadwal'],
  'ws.xlgrep.d_health': ['Health score, checks, critical path, float spread, top risks', 'Skor kesehatan, pemeriksaan, jalur kritis, sebaran float, risiko utama'],
  'ws.xlgrep.t_dcma14': ['DCMA 14 point', 'DCMA 14 poin'],
  'ws.xlgrep.d_dcma14': ['Metric table with thresholds, pass / fail and the activities of each check', 'Tabel metrik dengan ambang batas, lulus / gagal dan aktivitas tiap pemeriksaan'],
  'ws.xlgrep.t_vessel': ['Vessel campaign', 'Kampanye kapal'],
  'ws.xlgrep.d_vessel': ['Per vessel: active days, bars, platform visits; NTP vs CD date', 'Per kapal: hari aktif, batang, kunjungan platform; NTP vs tanggal CD'],
  'ws.xlgrep.t_scenario': ['Scenario comparison', 'Perbandingan skenario'],
  'ws.xlgrep.d_scenario': ['Finish, change and edits of every scenario against the open schedule', 'Selesai, perubahan dan suntingan tiap skenario terhadap jadwal yang terbuka'],
  'ws.xlgrep.no_vessel': ['Import a vessel Gantt workbook first.', 'Impor workbook Gantt kapal terlebih dahulu.'],
  'ws.xlgrep.no_scenario': ['Create a scenario first (Scenarios window).', 'Buat skenario terlebih dahulu (jendela Skenario).'],
  'ws.xlgrep.unsolved': ['The schedule does not solve: no report until it does.', 'Jadwal tidak dapat dihitung: belum ada laporan.'],
  'ws.xlgrep.open': ['Open schedule', 'Jadwal terbuka'],
  'ws.xlgrep.word': ['Save as Word', 'Simpan sebagai Word'],
  'ws.xlgrep.pdf': ['Save as PDF', 'Simpan sebagai PDF'],
  'ws.xlgrep.pptx': ['Save as PowerPoint', 'Simpan sebagai PowerPoint'],
  'ws.xlgrep.preview': ['A4 preview', 'Pratinjau A4'],
  'ws.xlgrep.saved': ['Saved {name}.', '{name} disimpan.'],
};
export default { en: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[0]])), id: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[1]])) };
