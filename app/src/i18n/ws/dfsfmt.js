// DFS-001..010 (docs/requirements/dashboard-format-styles.prd.md 6.1): the Format tab of the widget editor, the chart reading it, cross-filter,
// tile filters, Switch chart and the format painter. [en, id] pairs, keys ws.wc.dff_*.
const P = {
  'dff_keys': ["{t}: arrow keys move between points, Enter filters the page by it, Shift+Enter shows its activities", "{t}: tombol panah berpindah antar titik, Enter memfilter halaman, Shift+Enter menampilkan aktivitasnya"],
  'dff_other': ["Other", "Lainnya"],
  // the editor tabs, Undo and the Format sections (canvas F01)
  'dff_tabs': ["Widget editor sections", "Bagian editor widget"], 'dff_format': ["Format", "Format"], 'dff_sections': ["Format sections", "Bagian format"],
  'dff_sec_series': ["Series", "Seri"], 'dff_sec_axes': ["Axes", "Sumbu"], 'dff_sec_legend': ["Legend and title", "Legenda dan judul"], 'dff_sec_colours': ["Colours", "Warna"], 'dff_sec_sort': ["Sort", "Urutan"], 'dff_sec_tile': ["Tile", "Petak"],
  'dff_undo': ["Undo", "Batalkan"], 'dff_undo_key': ["Undo the last change (Ctrl+Z)", "Batalkan perubahan terakhir (Ctrl+Z)"], 'dff_undo_ctrl': ["Undo · Ctrl+Z", "Batalkan · Ctrl+Z"], 'dff_hex_ph': ["#RRGGBB", "#RRGGBB"], 'dff_undone': ["Last change undone", "Perubahan terakhir dibatalkan"],
  'dff_empty_title': ["No series to format yet", "Belum ada seri untuk diformat"], 'dff_empty_text': ["The query returns no values ({n}). Change the filter or the Data tab; your format choices are kept and apply when data arrives.", "Kueri tidak mengembalikan nilai ({n}). Ubah filter atau tab Data; pilihan format Anda disimpan dan berlaku saat data tersedia."],
  'dff_open_data': ["Open Data tab", "Buka tab Data"],
  // series (F01)
  'dff_type': ["Type", "Jenis"], 'dff_ty_line': ["Line", "Garis"], 'dff_ty_column': ["Column", "Kolom"], 'dff_ty_area': ["Area", "Area"],
  'dff_ser_pick': ["Format series {s}", "Format seri {s}"], 'dff_colour_of': ["Colour of {s}", "Warna {s}"], 'dff_swatch': ["Colour {c}", "Warna {c}"], 'dff_hex': ["Hex colour of {s}", "Warna hex {s}"],
  'dff_hex_bad': ["Colour \"{v}\" is not valid: use six hex digits (#DC2626) or pick a swatch. Done stays off until it is fixed; the preview keeps the last valid colour.", "Warna \"{v}\" tidak valid: gunakan enam digit hex (#DC2626) atau pilih contoh warna. Selesai nonaktif sampai diperbaiki; pratinjau memakai warna valid terakhir."],
  'dff_reset_style': ["Reset to style", "Kembali ke gaya"], 'dff_width': ["Width", "Tebal"], 'dff_markers': ["Markers", "Penanda"], 'dff_labels': ["Data labels", "Label data"], 'dff_position': ["Position", "Posisi"],
  'dff_pos_above': ["Above", "Atas"], 'dff_pos_below': ["Below", "Bawah"], 'dff_pos_end': ["End", "Ujung"], 'dff_pos_inside': ["Inside", "Dalam"],
  'dff_series_note': ["A series set to Column draws as bars on the same axes (combo chart). Colours default to the page style palette; a picked colour is stored as hex.", "Seri yang diatur ke Kolom digambar sebagai batang pada sumbu yang sama (grafik kombinasi). Warna mengikuti palet gaya halaman; warna pilihan disimpan sebagai hex."],
  // axes (F02)
  'dff_y_left': ["Y axis (left)", "Sumbu Y (kiri)"], 'dff_ax_min': ["Min", "Min"], 'dff_ax_max': ["Max", "Maks"], 'dff_ax_step': ["Step", "Langkah"], 'dff_auto': ["Auto", "Otomatis"],
  'dff_ax_num': ["Axis bounds must be numbers; clear a field for Auto.", "Batas sumbu harus angka; kosongkan kolom untuk Otomatis."],
  'dff_ax_step': ["The step must be above 0; clear it for Auto.", "Langkah harus di atas 0; kosongkan untuk Otomatis."],
  'dff_ax_minmax': ["Min {a} is not below max {b}: swap them or clear one for Auto. Done stays off; the preview keeps the last valid axis.", "Min {a} tidak di bawah maks {b}: tukar atau kosongkan salah satu untuk Otomatis. Selesai nonaktif; pratinjau memakai sumbu valid terakhir."],
  'dff_grid': ["Gridlines", "Garis kisi"], 'dff_number': ["Number format", "Format angka"], 'dff_ax_title': ["Axis title", "Judul sumbu"],
  'dff_x_time': ["X axis (time)", "Sumbu X (waktu)"], 'dff_date': ["Date format", "Format tanggal"], 'dff_x_title': ["X axis title", "Judul sumbu X"],
  'dff_y_right': ["Second y axis (right)", "Sumbu y kedua (kanan)"], 'dff_use_for': ["Use for", "Pakai untuk"], 'dff_y2_series': ["Series on the right axis", "Seri pada sumbu kanan"], 'dff_pick': ["Pick a series…", "Pilih seri…"],
  'dff_y2_ask': ["Pick the series for the right axis.", "Pilih seri untuk sumbu kanan."], 'dff_y2_ask_text': ["Second y axis is on but no series uses it yet; until then the right axis is not drawn.", "Sumbu y kedua aktif tetapi belum ada seri yang memakainya; sampai saat itu sumbu kanan tidak digambar."],
  // legend and title (F02)
  'dff_legend': ["Legend", "Legenda"], 'dff_lg_top': ["Top", "Atas"], 'dff_lg_bottom': ["Bottom", "Bawah"], 'dff_lg_right': ["Right", "Kanan"], 'dff_lg_hidden': ["Hidden", "Tersembunyi"],
  'dff_subtitle': ["Subtitle", "Subjudul"], 'dff_footnote': ["Footnote", "Catatan kaki"], 'dff_align': ["Title align", "Perataan judul"], 'dff_al_left': ["Left", "Kiri"], 'dff_al_center': ["Centre", "Tengah"], 'dff_al_right': ["Right", "Kanan"],
  // colours (F03)
  'dff_cc_mode': ["Conditional colours", "Warna bersyarat"], 'dff_cc_rules': ["Rules", "Aturan"], 'dff_cc_scale': ["3-colour scale", "Skala 3 warna"],
  'dff_rule_when': ["Value is", "Nilai"], 'dff_w_below': ["below", "di bawah"], 'dff_w_between': ["between", "di antara"], 'dff_w_above': ["above", "di atas"],
  'dff_rule_at': ["Value", "Nilai"], 'dff_rule_to': ["and", "dan"], 'dff_rule_colour': ["Rule colour", "Warna aturan"], 'dff_rule_remove': ["Remove rule", "Hapus aturan"], 'dff_rule_add': ["Rule", "Aturan"],
  'dff_matches': ["{n} match on this project", "{n} cocok pada proyek ini"],
  'dff_overlap': ["Rules overlap: values in both ranges take the first rule. Reorder or narrow them; saving is allowed.", "Aturan tumpang tindih: nilai pada kedua rentang memakai aturan pertama. Ubah urutan atau persempit; menyimpan tetap boleh."],
  'dff_rules_note': ["First matching rule wins. Up to 8 rules. Applies to bars, columns, slices and KPI cells; the rule is named next to the colour.", "Aturan pertama yang cocok berlaku. Maksimal 8 aturan. Berlaku untuk batang, kolom, irisan dan sel KPI; aturan disebut di samping warna."],
  'dff_s3_low': ["Lowest", "Terendah"], 'dff_s3_mid': ["Middle", "Tengah"], 'dff_s3_high': ["Highest", "Tertinggi"],
  // F03: the value the middle colour sits at (a number or the median of the tile's values); F01: the palette from the page style or custom
  'dff_s3_at': ["Middle at", "Tengah pada"], 'dff_s3_halfway': ["half way", "setengah jalan"], 'dff_s3_median': ["Median ({v})", "Median ({v})"], 'dff_s3_median_hint': ["Set the middle to the median of the values on this tile", "Atur tengah ke median nilai pada petak ini"],
  'dff_s3_note': ["Colours mix between the three points; the middle is half way unless you give a value or the median.", "Warna bercampur di antara tiga titik; tengah berada setengah jalan kecuali Anda memberi nilai atau median."],
  'dff_palette': ["Palette", "Palet"], 'dff_pal_style': ["From page style", "Dari gaya halaman"], 'dff_pal_custom': ["Custom", "Kustom"],
  'dff_toast_pal_style': ["Series colours follow the page style", "Warna seri mengikuti gaya halaman"], 'dff_toast_pal_custom': ["Series colours fixed; pick one per series", "Warna seri ditetapkan; pilih satu per seri"],
  // sort (F03)
  'dff_sort_by': ["Sort by", "Urutkan menurut"], 'dff_as_queried': ["As queried", "Sesuai kueri"], 'dff_by_value': ["Value", "Nilai"], 'dff_by_name': ["Name", "Nama"],
  'dff_dir': ["Direction", "Arah"], 'dff_desc': ["Desc", "Turun"], 'dff_asc': ["Asc", "Naik"], 'dff_show_only': ["Show only", "Tampilkan hanya"], 'dff_which': ["Top or bottom", "Atas atau bawah"],
  'dff_top': ["Top", "Teratas"], 'dff_bottom': ["Bottom", "Terbawah"], 'dff_n': ["How many", "Berapa"], 'dff_other_group': ["Group the rest as \"Other\"", "Kelompokkan sisanya sebagai \"Lainnya\""],
  'dff_sort_note': ["Time series keep time order; sort and top N apply to labelled forms (ranked, pie, tornado, labelled columns).", "Deret waktu tetap urut waktu; urutan dan N teratas berlaku untuk bentuk berlabel (peringkat, pai, tornado, kolom berlabel)."],
  // tile (F04)
  'dff_bg': ["Background", "Latar"], 'dff_style_own': ["Style", "Gaya"], 'dff_border': ["Border", "Bingkai"], 'dff_none': ["None", "Tidak ada"], 'dff_shadow': ["Shadow", "Bayangan"],
  'dff_sh_none': ["None", "Tidak ada"], 'dff_sh_soft': ["Soft", "Lembut"], 'dff_sh_offset': ["Offset", "Geser"], 'dff_radius': ["Radius", "Sudut"],
  'dff_density': ["Density", "Kerapatan"], 'dff_de_compact': ["Compact", "Rapat"], 'dff_de_normal': ["Normal", "Normal"], 'dff_de_roomy': ["Roomy", "Lega"],
  'dff_height': ["Height (px)", "Tinggi (px)"], 'dff_height_auto': ["auto from the grid rows", "otomatis dari baris kisi"],
  'dff_height_max': ["Height {v} px is above the 800 px limit: clamped to 800. Larger charts: span more rows or use a page of their own.", "Tinggi {v} px melebihi batas 800 px: dibatasi ke 800. Grafik lebih besar: rentangkan lebih banyak baris atau pakai halaman sendiri."],
  'dff_height_min': ["Height {v} px is below the 60 px floor: set to 60.", "Tinggi {v} px di bawah batas 60 px: diatur ke 60."],
  'dff_interact': ["Interactions", "Interaksi"], 'dff_xf_on': ["Follow the cross-filter of other tiles", "Ikuti filter silang dari petak lain"], 'dff_xf_short': ["Cross-filter", "Filter silang"],
  'dff_tile_filter': ["Tile filter (on top of the page filters)", "Filter petak (di atas filter halaman)"], 'dff_f_field': ["Field", "Kolom"], 'dff_f_op': ["Condition", "Kondisi"], 'dff_f_value': ["Value", "Nilai"],
  'dff_f_wbs': ["WBS", "WBS"], 'dff_f_phase': ["Phase", "Fase"], 'dff_f_responsible': ["Responsible", "Penanggung jawab"], 'dff_f_status': ["Status", "Status"],
  'dff_op_eq': ["is", "adalah"], 'dff_op_ne': ["is not", "bukan"], 'dff_f_remove': ["Remove tile filter", "Hapus filter petak"], 'dff_f_add': ["Tile filter", "Filter petak"],
  // toasts: one per change, each with Undo
  'dff_toast_type': ["{s} → {v}", "{s} → {v}"], 'dff_toast_colour': ["{s} colour → {c}", "Warna {s} → {c}"], 'dff_toast_reset': ["{s} colour → page style", "Warna {s} → gaya halaman"],
  'dff_toast_width': ["{s} width → {v}", "Tebal {s} → {v}"], 'dff_toast_on': ["{x} on", "{x} aktif"], 'dff_toast_off': ["{x} off", "{x} nonaktif"], 'dff_toast_axis': ["Axis changed", "Sumbu diubah"],
  'dff_toast_legend': ["Legend → {v}", "Legenda → {v}"], 'dff_toast_rule': ["Colour rules changed", "Aturan warna diubah"], 'dff_toast_scale': ["3-colour scale changed", "Skala 3 warna diubah"],
  'dff_toast_sort': ["Sort changed", "Urutan diubah"], 'dff_toast_tile': ["Tile look changed", "Tampilan petak diubah"], 'dff_toast_density': ["Density → {v}", "Kerapatan → {v}"],
  'dff_toast_filter': ["Tile filter changed", "Filter petak diubah"], 'dff_toast_form': ["Form → {f}", "Bentuk → {f}"],
  // the board: cross-filter, tile filters, Switch chart (canvas F05)
  'dff_xf_chip': ["Filtered by click:", "Difilter dengan klik:"], 'dff_xf_clear': ["Clear the click filter (Esc)", "Hapus filter klik (Esc)"],
  'dff_xf_hint': ["Click any bar, point or slice to filter the page · Shift+click shows its activities", "Klik batang, titik atau irisan untuk memfilter halaman · Shift+klik menampilkan aktivitasnya"],
  'dff_xf_empty': ["Nothing to draw for {f}. Esc clears the click filter.", "Tidak ada yang digambar untuk {f}. Esc menghapus filter klik."],
  'dff_xf_menu': ["Follow cross-filter", "Ikuti filter silang"], 'dff_tf_menu': ["Tile filter…", "Filter petak…"], 'dff_tf_chip': ["Tile filter on {t}:", "Filter petak pada {t}:"],
  'dff_switch': ["Switch chart", "Ganti grafik"], 'dff_switched': ["Switch chart: {t} → {f}", "Ganti grafik: {t} → {f}"],
  'dff_fm_ranked': ["Ranked bars", "Batang peringkat"], 'dff_fm_pie': ["Pie", "Pai"], 'dff_fm_histogram': ["Columns", "Kolom"], 'dff_fm_table': ["Table", "Tabel"], 'dff_fm_line': ["Line", "Garis"],
  'dff_fm_stacked': ["Stacked", "Bertumpuk"], 'dff_fm_scurve': ["S-curve", "Kurva S"], 'dff_fm_banana': ["Banana", "Pisang"], 'dff_fm_kpi': ["KPI", "KPI"],
  // the format painter (canvas F06)
  'dff_painter': ["Format painter", "Penyalin format"], 'dff_painter_tip': ["Copy one tile's look onto other tiles; double-click to keep painting", "Salin tampilan satu petak ke petak lain; klik ganda untuk terus menyalin"],
  'dff_painter_from': ["Format painter (copy this look)", "Penyalin format (salin tampilan ini)"], 'dff_painter_pick': ["Format painter: click the tile whose look to copy. Esc stops.", "Penyalin format: klik petak yang tampilannya disalin. Esc berhenti."],
  'dff_painter_on': ["Painting the look of \"{t}\": click tiles to paint them. Data never changes. Esc stops.", "Menyalin tampilan \"{t}\": klik petak untuk menyalinnya. Data tidak berubah. Esc berhenti."],
  'dff_painter_src': ["Source", "Sumber"], 'dff_paint_this': ["Paint \"{t}\"", "Salin ke \"{t}\""], 'dff_copy_from': ["Copy the look of \"{t}\"", "Salin tampilan \"{t}\""],
  'dff_paint_page': ["Paint page", "Salin ke halaman"], 'dff_paint_keep': ["Keep painting", "Terus menyalin"], 'dff_paint_done': ["Done (Esc)", "Selesai (Esc)"],
  'dff_painted_n': ["Format painter: {n} tiles", "Penyalin format: {n} petak"],
};
const en = {}, id = {};
for (const [k, [e, i]] of Object.entries(P)) { en['ws.wc.' + k] = e; id['ws.wc.' + k] = i; }
export default { en, id };
