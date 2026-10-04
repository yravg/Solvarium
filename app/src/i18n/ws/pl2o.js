// Strings of the alert timeline overlays (F76, TLC-030..032): English source + Indonesian, [en, id] pairs so the two tables cannot drift.
// Not in ws/lazy.js on purpose: that chunk is packed into the single file, which has no room left. workspace/windows/F76Timeline.jsx adds
// them (addStrings) when the window chunk loads.
const S = {
  'ws.alr.tl_title': ['Timeline', 'Lini masa'],
  'ws.alr.tl_overlay': ['Schedule drawn on the timeline', 'Jadwal yang digambar pada lini masa'],
  'ws.alr.tl_alert': ['Alert', 'Peringatan'],
  'ws.alr.tl_rec': ['Recommendation', 'Rekomendasi'],
  'ws.alr.tl_baseline_tip': ['Draw the live schedule', 'Gambar jadwal yang berlaku'],
  'ws.alr.tl_alert_tip': ['Draw the schedule after the disruption with nothing else changed', 'Gambar jadwal setelah gangguan tanpa perubahan lain'],
  'ws.alr.tl_rec_tip': ['Draw the selected recommendation: {n}', 'Gambar rekomendasi terpilih: {n}'],
  'ws.alr.tl_rec_off': ['Select a computed recommendation first: click its card or its dot', 'Pilih dulu rekomendasi yang sudah dihitung: klik kartu atau titiknya'],
  'ws.alr.tl_loading': ['Loading schedule', 'Memuat jadwal'],
  'ws.alr.tl_zoom_in': ['Zoom in', 'Perbesar'],
  'ws.alr.tl_zoom_out': ['Zoom out', 'Perkecil'],
  'ws.alr.tl_note': ['{o} · {d} days · {n} blocks moved against the baseline (dashed outlines)', '{o} · {d} hari · {n} blok bergeser dari baseline (garis putus-putus)'],
};
export default { en: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[0]])), id: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[1]])) };
