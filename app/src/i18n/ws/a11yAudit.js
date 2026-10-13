// A-02 audit: accessible names (aria-label) for fields that sit next to a visible caption without being tied to it. Keys ws.au.*, EN + ID pairs.
// Bundled with the shell strings (./index.js) because the shared kits (c03ui / c06kit / c09kit) and several windows read them.
const S = {
  'ws.au.whole': ['Match scope', 'Cakupan pencocokan'],
  'ws.au.budget_s': ['Time budget in seconds', 'Anggaran waktu dalam detik'],
  'ws.au.mc_iters': ['Monte Carlo iterations', 'Iterasi Monte Carlo'],
  'ws.au.cstr_date': ['Constraint date', 'Tanggal batasan'],
  'ws.au.scale_k': ['Scale factor k', 'Faktor skala k'],
  'ws.au.lag_value': ['Lag value', 'Nilai jeda'],
  'ws.au.lag_unit': ['Lag unit', 'Satuan jeda'],
  'ws.au.play_pos': ['Playback position', 'Posisi pemutaran'],
  'ws.au.play_rate': ['Days per second', 'Hari per detik'],
  'ws.au.col_actions': ['Actions', 'Aksi'],
  'ws.au.bench_file': ['Benchmark file (.json)', 'Berkas tolok ukur (.json)'],
  'ws.au.duration': ['Duration (working days)', 'Durasi (hari kerja)'],
  'ws.au.conv_act': ['Activity to convert', 'Aktivitas yang dikonversi'],
  'ws.au.chunk_unit': ['Unit of the minimum chunk', 'Satuan potongan minimum'],
  'ws.au.activity': ['Activity', 'Aktivitas'],
};
export default { en: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[0]])), id: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[1]])) };
