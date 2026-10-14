// Workspace strings of the Spider 'Reports and diagrams' menu inside the ☰ Menus button (T-59-13, R0): English source + Indonesian as [en, id]
// pairs so the two tables cannot drift (scripts/test-workspace.mjs, test-reports-menu.mjs). Labels of the 16 top-level entries are Spider's own.
const S = {
  'ws.rpt.group': ['Reports and diagrams', 'Laporan dan diagram'],
  'ws.rpt.soon_hint': ['soon', 'segera'],
  'ws.rpt.soon_R1': ['Coming in track R1 (general reports, histograms and availability report)', 'Segera hadir di jalur R1 (laporan umum, histogram, dan laporan ketersediaan)'],
  'ws.rpt.soon_R2': ['Coming in track R2 (EVA, variance trends, 2D reports and Aggregate)', 'Segera hadir di jalur R2 (EVA, tren varians, laporan 2D, dan Agregat)'],
  'ws.rpt.soon_R3': ['Coming in track R3 (success probability trends and distributions)', 'Segera hadir di jalur R3 (tren probabilitas keberhasilan dan distribusi)'],
  'ws.rpt.soon_R4': ['Coming in track R4 (truncation, critical schedule copy, results statistics)', 'Segera hadir di jalur R4 (pemotongan, salinan jadwal kritis, statistik hasil)'],
  // top level (Spider labels, in menu order)
  'ws.rpt.l_general': ['General reports and diagrams', 'Laporan dan diagram umum'],
  'ws.rpt.l_eva': ['Earned value analysis', 'Analisis nilai hasil'],
  'ws.rpt.l_variance': ['Variance trends', 'Tren varians'],
  'ws.rpt.l_sp3': ['Success probability trends by 3 scenarios', 'Tren probabilitas keberhasilan menurut 3 skenario'],
  'ws.rpt.l_spmc': ['Success probability trends by Monte Carlo', 'Tren probabilitas keberhasilan menurut Monte Carlo'],
  'ws.rpt.l_pdist': ['Probability distribution', 'Distribusi probabilitas'],
  'ws.rpt.l_ddist': ['Data distribution on the graph', 'Distribusi data pada grafik'],
  'ws.rpt.l_overbar': ['Resource overloads bar', 'Bilah kelebihan beban sumber daya'],
  'ws.rpt.l_stats': ['Schedule statistics', 'Statistik jadwal'],
  'ws.rpt.l_avail': ['Resources availability report', 'Laporan ketersediaan sumber daya'],
  'ws.rpt.l_overrep': ['Resource overloads report', 'Laporan kelebihan beban sumber daya'],
  'ws.rpt.l_trunc': ['Create project truncation', 'Buat pemotongan proyek'],
  'ws.rpt.l_copycrit': ['Copy critical schedule as a new project', 'Salin jadwal kritis sebagai proyek baru'],
  'ws.rpt.l_aggregate': ['Aggregate', 'Agregat'],
  'ws.rpt.l_pivot2d': ['2D Reports', 'Laporan 2D'],
  'ws.rpt.l_transfer': ['Transfer data to the results statistics', 'Pindahkan data ke statistik hasil'],
  // General reports and diagrams
  'ws.rpt.l_g_gantt': ['Gantt chart', 'Bagan Gantt'],
  'ws.rpt.l_g_scurve': ['S-curve', 'Kurva S'],
  'ws.rpt.l_g_costhist': ['Cost histogram', 'Histogram biaya'],
  'ws.rpt.l_g_cashflow': ['Cash flow', 'Arus kas'],
  'ws.rpt.l_g_reshist': ['Resource histogram', 'Histogram sumber daya'],
  'ws.rpt.l_g_mathist': ['Material histogram and balance', 'Histogram dan saldo material'],
  'ws.rpt.l_g_wbs': ['WBS chart', 'Bagan WBS'],
  'ws.rpt.l_g_obs': ['OBS chart', 'Bagan OBS'],
  'ws.rpt.l_g_network': ['Activity network', 'Jaringan aktivitas'],
  'ws.rpt.l_g_linear': ['Linear diagram (time-location)', 'Diagram linear (waktu-lokasi)'],
  'ws.rpt.l_g_templates': ['Report templates (tables)', 'Templat laporan (tabel)'],
  // Earned value analysis
  'ws.rpt.l_e_table': ['ACWP / BCWP / BCWS indicators table', 'Tabel indikator ACWP / BCWP / BCWS'],
  'ws.rpt.l_e_chart': ['EVA chart (ACWP, BCWP, BCWS over time)', 'Grafik EVA (ACWP, BCWP, BCWS menurut waktu)'],
  'ws.rpt.l_e_trend': ['Control trend', 'Tren kendali'],
  'ws.rpt.l_e_reports': ['EVA report templates', 'Templat laporan EVA'],
  // Variance trends
  'ws.rpt.l_v_table': ['Variance table', 'Tabel varians'],
  'ws.rpt.l_v_trend': ['Trend table', 'Tabel tren'],
  'ws.rpt.l_v_finish': ['Finish trend', 'Tren selesai'],
  'ws.rpt.l_v_recreate': ['Re-create variance trends', 'Buat ulang tren varians'],
  // success probability
  'ws.rpt.l_s3_trends': ['Targets, buffers and trends', 'Target, penyangga, dan tren'],
  'ws.rpt.l_s3_calc': ['Three scenarios results', 'Hasil tiga skenario'],
  'ws.rpt.l_s3_report': ['Targets, buffers and trends export', 'Ekspor target, penyangga, dan tren'],
  'ws.rpt.l_sm_trends': ['Success probability per version', 'Probabilitas keberhasilan per versi'],
  'ws.rpt.l_sm_results': ['Monte Carlo results', 'Hasil Monte Carlo'],
  'ws.rpt.l_sm_report': ['Success probability trend report', 'Laporan tren probabilitas keberhasilan'],
  // probability distribution
  'ws.rpt.l_p_finish': ['Finish date distribution', 'Distribusi tanggal selesai'],
  'ws.rpt.l_p_tornado': ['Tornado chart', 'Diagram tornado'],
  'ws.rpt.l_p_gantt': ['Risk Gantt (criticality)', 'Gantt risiko (kekritisan)'],
  // data distribution on the graph (I-02)
  'ws.rpt.l_d_finish': ['Finish date histogram', 'Histogram tanggal selesai'],
  'ws.rpt.l_d_cum': ['Cumulative probability of finish', 'Probabilitas kumulatif selesai'],
  'ws.rpt.l_d_cost': ['Cost distribution', 'Distribusi biaya'],
  'ws.rpt.l_d_dur': ['Activity duration distribution', 'Distribusi durasi aktivitas'],
  'ws.rpt.l_d_res': ['Resource peak distribution', 'Distribusi puncak sumber daya'],
};
const en = {}, id = {};
for (const [k, [e, i]] of Object.entries(S)) { en[k] = e; id[k] = i; }
export default { en, id };
