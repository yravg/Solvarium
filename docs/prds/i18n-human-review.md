# i18n human review list

Written by the Wave 4 i18n pass (branch `parity/w4-i18n`). One list of every i18n row from the Spider parity run that no human has read yet.

The parity run added 270 new keys and reworded 16 existing ones (286 rows). Source of truth for the key list: `app/scripts/i18n-parity-keys.json`. `npm run test:i18n-parity-rows` fails when any of the 12 locales lacks one of these rows, loses a `{slot}`, or changes a glossary term (P6, P80, AIRL, TIA, EoT, WBS, SchedMate).

## Status per locale

| Locale | Status | Who must read it |
|---|---|---|
| en | written properly (source text) | none |
| ru | written properly for the parity rows | native reader recommended, not blocking |
| id | the locale is in REVIEWED, but the parity rows were machine drafted and never read by a person, so the app does not flag them as drafts | Indonesian reviewer, required |
| pt | machine draft (REVIEWED does not include it) | Brazilian Portuguese reviewer, required |
| es, fr, zh-CN, ja, hi, ar, bn, ur | machine draft (REVIEWED does not include them) | one reviewer per locale, same 286 keys as below |

The eight locales in the last row hold the same keys as the ID and PT tables below with the same reason per key; their text is in `app/src/i18n/<code>.js`, under the comment `w4-i18n: parity rows` at the end of each file. Reviewers edit the row in place.

## Known gaps (strings that are not i18n rows)

The parity run also added English text in logic-layer modules that never call `tr()`: diff-table labels (`analysis/forensics/diffTables.js`), calculation warnings (`analysis/parity/network.js`, `spiderOptimize.js`, `spiderRsc.js`, `spiderLimits.js`, `spiderDelay.js`), command and version messages. This is the existing convention for those modules (the `cmd*.js`, `versions.js`, `exportRaster.js`, `tableEngine.js` family already use plain English), so they were left as they are. Moving them to rows is a separate piece of work; it touches engine-adjacent files that this pass must not edit.

JSX files: 0 new hard-coded literals were added by the parity run. `npm run test:jsx-literals` now fails on any new one (433 known older literals are the baseline in `app/scripts/jsx-literals.baseline.json`).

## ID rows (machine draft)

| Key | Text | Reason |
|---|---|---|
| `ws.bar.cascade` | Susun bertumpuk | new parity row |
| `ws.bar.tile` | Susun berdampingan | new parity row |
| `ws.rpt.l_s3_report` | Ekspor target, penyangga, dan tren | new parity row |
| `ws.rpt.l_sm_report` | Laporan tren probabilitas keberhasilan | new parity row |
| `ws.sv.set_bak` | Maks. cadangan per proyek | new parity row |
| `ws.sv.set_bak_t` | Cadangan manual (satu per Simpan versi) per proyek, 1 sampai 50, bawaan 8; yang terlama dihapus dulu | new parity row |
| `ws.cmd.window_cascade` | Susun jendela bertumpuk | new parity row |
| `ws.cmd.window_tile` | Susun jendela berdampingan | new parity row |
| `ws.f09.view_costComponents` | Komponen biaya | new parity row |
| `ws.f09.view_costCentres` | Pusat biaya | new parity row |
| `ws.f09.view_materials` | Material | new parity row |
| `ws.f09.uc_applied` | Biaya satuan dipakai: uang, kuantitas x biaya satuan | new parity row |
| `ws.f09.uc_ignored` | Biaya satuan diabaikan: kuantitas sebelum biaya satuan | new parity row |
| `ws.f09.uc_applied_mark` | x bs | new parity row |
| `ws.f09.uc_ignored_mark` | kuant. | new parity row |
| `ws.f09.m_then_asc` | Lalu menurut, naik | new parity row |
| `ws.f09.m_then_desc` | Lalu menurut, turun | new parity row |
| `ws.f09.m_replace_col` | Ganti di kolom... | new parity row |
| `ws.f09.find_in` | Ganti di {f} | new parity row |
| `ws.f09.change_in` | Ubah nilai di {f} | new parity row |
| `ws.f09.find_text` | Cari | new parity row |
| `ws.f09.value_from` | Nilai | new parity row |
| `ws.f09.replace_with` | Ganti dengan | new parity row |
| `ws.f09.value_to` | Nilai baru | new parity row |
| `ws.f09.match_case` | Cocokkan huruf besar/kecil | new parity row |
| `ws.f09.n_cells` | {n} sel | new parity row |
| `ws.f09.replace_all` | Ganti semua | new parity row |
| `ws.f09.change_all` | Ubah semua | new parity row |
| `ws.f09.replaced` | {n} sel diubah. | new parity row |
| `ws.f09.not_editable` | {f} dihitung: tidak ada yang bisa diubah di sini. | new parity row |
| `ws.f09.risk_critical` | Kritis | new parity row |
| `ws.f09.risk_target` | Target | new parity row |
| `ws.f09.risk_prob3` | Probabilitas, 3 skenario | new parity row |
| `ws.f09.risk_probMC` | Probabilitas, Monte Carlo | new parity row |
| `ws.f09.risk_mcOptExpPess` | Monte Carlo (Opt-Exp-Pes) | new parity row |
| `ws.f49.t_color` | warna | new parity row |
| `ws.f49.t_link` | tautan | new parity row |
| `ws.f49.t_note` | catatan | new parity row |
| `ws.f49.use_in_comparison` | Pakai dalam perbandingan | new parity row |
| `ws.cal.folder` | Folder | new parity row |
| `ws.cal.notes` | Catatan | new parity row |
| `ws.atype.satellite` | Satelit dari aktivitas utamanya | new parity row |
| `ws.atype.satellite_main` | Mengikuti {id}: bilah dan pemesanan sumber daya berhenti saat {id} berhenti (tahap terencana, pemisahan perataan). | new parity row |
| `ws.atype.satellite_nomain` | Tidak ada aktivitas utama tunggal: semua tautan satelit harus berasal dari satu aktivitas. Dijadwalkan sebagai hammock biasa. | new parity row |
| `ws.struct.obj_project` | proyek | new parity row |
| `ws.struct.formula_hint` | rumus, mis. Name atau Duration > 5; Enter menambah satu tingkat | new parity row |
| `ws.struct.use_filter` | Pakai filter | new parity row |
| `ws.struct.saved_filter` | filter tersimpan... | new parity row |
| `ws.struct.make_main` | Jadikan utama | new parity row |
| `ws.struct.make_main_note` | Struktur utama (RespStruct): satu per jenis | new parity row; Spider product term or probe name, check it stays untranslated |
| `ws.struct.op_make_main` | Jadikan struktur utama | new parity row |
| `ws.struct.main_tag` | utama | new parity row |
| `ws.struct.pbs_note` | PBS program: objeknya adalah proyek anggota; ubah di jendela program | new parity row |
| `ws.f07.pane_material` | Saldo material | new parity row |
| `ws.f07.pane_userfield` | Bidang pengguna per hari | new parity row |
| `ws.f07.pane_cashflow` | Arus kas (pengeluaran, pendanaan, saldo) | new parity row |
| `ws.f07.pnote_material` | Belum ada material: tambahkan di daftar material (F59), lalu panel menampilkan saldo stok. | new parity row |
| `ws.f07.pnote_userfield` | Belum ada bidang pengguna numerik: tambahkan bidang angka di Bidang pengguna (F49), lalu panel menampilkan nilainya per hari. | new parity row |
| `ws.f07.pnote_cashflow` | Belum ada pendanaan: isi tahap atau batas periodik di Pendanaan (F64), lalu panel menampilkan pengeluaran, pendanaan dan saldo. | new parity row |
| `ws.f07.panelMat` | Saldo material dari | new parity row |
| `ws.f07.panelMatAll` | Semua material | new parity row |
| `ws.f07.panelField` | Bidang pengguna dari | new parity row |
| `ws.f07.panelFieldFirst` | Bidang numerik pertama | new parity row |
| `ws.f07.lg_progress` | progres | new parity row |
| `ws.sb.gantt_links` | Tautan: {f} | new parity row |
| `ws.f07.pane_trendprob` | Tren SP, probabilitas keberhasilan | new parity row |
| `ws.f07.pnote_prob` | Belum ada tren probabilitas keberhasilan. Tetapkan target di Target dan buffer (F63), lalu tambah atau buat ulang titik: panel menampilkan peluang memenuhi tanggal dan biaya per versi. | new parity row; long explanatory text, check meaning end to end |
| `ws.c4.partial` | Sebagian | new parity row |
| `ws.calc.rule_skillnoproductivity` | Keahlian bertipe produktivitas tanpa produktivitas | new parity row |
| `ws.calc.rule_workloadover` | Beban kerja di atas 100 % | new parity row |
| `ws.calc.item_skillnoproductivity` | {skill} {name}: tidak ada anggota yang punya produktivitas | new parity row |
| `ws.calc.item_materialoverrun` | {limit}: {used} terpakai dari batas {cap} ({from} sampai {to}) | new parity row |
| `ws.calc.item_workloadover` | {id} {name}: butuh {workload} % dari produktivitas yang dimasukkan untuk menyelesaikan {vol} dalam {hours} jam | new parity row |
| `ws.opts.target` | Target selesai | new parity row |
| `ws.opts.target_note` | Kosong: target selesai (DirTime) dari file Spider. Tanggal dan jam menurut kalender. | new parity row; Spider product term or probe name, check it stays untranslated |
| `ws.opts.adjust_sub` | Aktivitas yang dapat disesuaikan mulai lebih awal dan berlangsung lebih lama (atau lebih singkat, tidak kurang dari beban kerja pada beban penuh) di antara relasinya. Pada jadwal, float dan drag; tidak pada perataan sumber daya | new parity row; long explanatory text, check meaning end to end |
| `ws.opts.cancel_adjust_sub` | Hitung dengan durasi yang tersimpan di berkas (lebih kuat dari Sesuaikan) | new parity row |
| `ws.opts.most_likely_sub` | Pemicu terjadi bila probabilitasnya di atas 50 % (aturan dan ambang: jendela Switch dan Trigger) | new parity row |
| `ws.rcs.n_advanced_airl` | Satu lintasan serial AIRL. Operator Advanced Spider tidak dipublikasikan; pada probe terdokumentasi (RSC04, RSC25) urutannya sama dengan Standar. | new parity row; Spider product term or probe name, check it stays untranslated |
| `ws.rcs.h_variableload_partial` | Dimodelkan untuk penugasan Duration biasa (batas bawah, lalu kapasitas bebas). Belum: baris crew, skill pool, aktivitas split, aktivitas Productivity. Spider mencoba maksimum dulu, lalu beban lebih rendah dengan durasi lebih panjang: tidak dilakukan di sini, durasi tetap. | new parity row; long explanatory text, check meaning end to end; Spider product term or probe name, check it stays untranslated |
| `ws.rcs.h_hammockmin` | Kuantitas / beban minimum hammock | new parity row |
| `ws.rcs.h_materials` | Material (saldo stok) | new parity row |
| `ws.rcs.h_funding` | Pendanaan (biaya kumulatif) | new parity row |
| `ws.rcs.h_prioroper` | PRIOROPER Y / N (kolom Prior) | new parity row; Spider product term or probe name, check it stays untranslated |
| `ws.rcs.h_availability` | Periode ketersediaan (F57) | new parity row |
| `ws.rcs.prior_first` | Prior yang dirambatkan mengungguli bidang prioritas (PRIOROPER Y) | new parity row; Spider product term or probe name, check it stays untranslated |
| `ws.rcs.prior_first_sub` | Profil Spider. Prior penerus, diteruskan ke pendahulunya, diurutkan sebelum bidang. Pembacaan dari probe Bridge; teks Spider tidak menyatakannya (asumsi) | new parity row; long explanatory text, check meaning end to end; Spider product term or probe name, check it stays untranslated |
| `ws.rcs.ignore_prior` | Abaikan kolom Prior (PRIOROPER N) | new parity row; Spider product term or probe name, check it stays untranslated |
| `ws.rcs.ignore_prior_sub` | Profil Spider. Setiap Prior dihitung 0 sehingga tidak memutus seri (probe RSC31). Mengungguli kotak di atas | new parity row; Spider product term or probe name, check it stays untranslated |
| `ws.rcs.n_previous_order` | Satu lintasan serial AIRL dalam urutan penempatan versi terpilih atau rencana di layar. | new parity row |
| `ws.rcs.pv_gone` | versi tidak ada lagi | new parity row |
| `ws.rcs.no_interrupt_sub` | Dicentang: setiap aktivitas tetap satu bagian (bawaan). Tidak dicentang: aktivitas Split boleh berhenti saat sumber daya kurang (F69). | new parity row; Spider product term or probe name, check it stays untranslated |
| `ws.rcs.cont_perf_sub` | Minimum seluruh proyek untuk aktivitas Split; kolomnya sendiri juga berlaku, yang lebih besar menang. Perlu interupsi diaktifkan. | new parity row; Spider product term or probe name, check it stays untranslated |
| `ws.rcs.cont_hours` | jam | new parity row |
| `ws.rcs.cont_days` | hari | new parity row |
| `ws.rcs.intr_label` | Opsi interupsi | new parity row |
| `ws.rcs.intr_failed` | Jadwal yang diedit tidak dapat dihitung. | new parity row |
| `ws.rcs.cont_perf_err` | Kinerja berkelanjutan minimum adalah angka >= 0. | new parity row |
| `ws.rcs.lim_from_fund` | Dari jadwal pendanaan | new parity row |
| `ws.rcs.lim_fund_nouse` | Batas pendanaan ditambahkan, tetapi tidak ada komponen biaya yang ditandai dipakai-dalam-penjadwalan, sehingga tidak ada kegiatan yang menggunakannya dan batas ini tidak berpengaruh. Tandai komponen di model biaya (F32). | new parity row; long explanatory text, check meaning end to end |
| `ws.rcs.lim_fund_none` | Tidak ada pendanaan bertanggal di proyek untuk membuat batas (tahap F64 atau entri biaya negatif). | new parity row |
| `ws.rcs.mat_opt` | Leveling material (saldo stok F59) | new parity row |
| `ws.rcs.mat_note` | Stok (awal + pengiriman - konsumsi) tidak pernah negatif: aktivitas yang akan menghabiskannya menunggu pengiriman berikutnya, sehingga daftar prioritas menukar aktivitas satu sama lain. Aktivitas mengambil seluruh kuantitasnya saat mulai. Stok yang tidak pernah ditambah memberi peringatan dan tidak menunda. | new parity row; long explanatory text, check meaning end to end |
| `ws.rcs.fund_opt` | Leveling pendanaan (tahap F64 terhadap biaya F32) | new parity row |
| `ws.rcs.fund_note` | Biaya kumulatif (komponen biaya yang ditandai dipakai dalam penjadwalan) tidak pernah melewati pendanaan kumulatif: aktivitas yang akan melewatinya menunggu tahap berikutnya. Aktivitas mengambil seluruh biayanya saat mulai. Pendanaan yang tidak pernah ditambah memberi peringatan dan tidak menunda. | new parity row; long explanatory text, check meaning end to end |
| `ws.rcs.warn_limits` | {n} awal tidak dapat ditahan, stok atau pendanaan tidak ditambah: {acts} | new parity row |
| `ws.rcs.ham_min` | Minimum hammock | new parity row |
| `ws.rcs.ham_off` | Mati (hammock tidak memakai apa pun) | new parity row |
| `ws.rcs.ham_zero` | 0 (mengambil sisa yang bebas) | new parity row |
| `ws.rcs.ham_quantity` | Kuantitas minimum (NumberMin) | new parity row; Spider product term or probe name, check it stays untranslated |
| `ws.rcs.ham_workload` | Beban kerja minimum (LoadMin) | new parity row; Spider product term or probe name, check it stays untranslated |
| `ws.rcs.ham_min_sub` | Setelah leveling, hammock memesan sumber dayanya sepanjang rentangnya, tidak pernah di bawah minimum; kelebihannya tampil sebagai kelebihan beban dan tidak menggeser apa pun | new parity row |
| `ws.rcs.min_parallel_sub` | Berlaku untuk aktivitas dengan penugasan variabel (Variable = Yes); yang lain di-level seperti biasa. Spider tidak menerbitkan aturannya: aturan urutan diasumsikan, dan penempatan beban variabel yang dikurangi belum ada di Solvarium | new parity row; long explanatory text, check meaning end to end; Spider product term or probe name, check it stays untranslated |
| `ws.lev.ham` | Minimum hammock saat leveling | new parity row |
| `ws.lev.ham_want` | Diminta | new parity row |
| `ws.lev.ham_free` | Bebas sepanjang rentang | new parity row |
| `ws.lev.ham_units` | Dipesan | new parity row |
| `ws.lev.ham_note` | Hammock tidak pernah menggerakkan jadwal: ia memesan sisa yang bebas, tetapi tidak kurang dari minimumnya. Dipesan di atas kapasitas bebas = kelebihan beban; tidak ada aktivitas yang bergeser. | new parity row |
| `ws.props.more_hd` | Data proyek | new parity row |
| `ws.props.m_team` | Nama tim bawaan | new parity row |
| `ws.props.m_key` | Nomor kunci | new parity row |
| `ws.props.m_ifc` | Jalur IFC | new parity row |
| `ws.props.m_user` | Pengguna saat ini | new parity row |
| `ws.props.m_depth` | Kedalaman logbook (langkah) | new parity row |
| `ws.props.m_chat` | Sakelar chat aktif | new parity row |
| `ws.props.more_note` | Disimpan bersama proyek dan versi. Kedalaman logbook sama dengan kedalaman daftar Undo (nilai yang sama di jendela daftar Undo). Belum ada jendela lain yang membaca kolom lainnya. | new parity row; long explanatory text, check meaning end to end |
| `ws.f17.col_num_plan` | NumPlan | new parity row |
| `ws.f17.col_num_fact` | NumFact | new parity row |
| `ws.f17.col_wl_avail` | WorkLoadAvailability | new parity row |
| `ws.f17.col_deficit` | Kuantitas [Defisit] | new parity row |
| `ws.f17.col_num_plan_tip` | Kuantitas rencana di berkas Spider (kuantitas bila berkas tidak punya) | new parity row; Spider product term or probe name, check it stays untranslated |
| `ws.f17.col_num_fact_tip` | Kuantitas aktual di berkas Spider; kosong bila berkas tidak punya | new parity row; Spider product term or probe name, check it stays untranslated |
| `ws.f17.col_wl_avail_tip` | Kuantitas tersedia x jam kalender sumber daya pada hari kerja rencana yang ditampilkan (dengan periode ketersediaan) | new parity row |
| `ws.f17.col_deficit_tip` | Kekurangan terbesar pada rencana yang ditampilkan: unit dipesan di atas unit tersedia; 0 pada rencana yang diratakan | new parity row |
| `ws.f51.err_field` | Pilih kode sumber daya atau nama sumber daya. | new parity row |
| `ws.f51.err_level` | Level WBS harus bilangan bulat 0 atau lebih. | new parity row |
| `ws.f51.err_no_source` | Penguncian keahlian bekerja pada berkas Spider. | new parity row; Spider product term or probe name, check it stays untranslated |
| `ws.f51.order_title` | Urutan anggota | new parity row |
| `ws.f51.order_use` | Urutkan anggota berprioritas sama menurut | new parity row |
| `ws.f51.order_code` | Kode sumber daya | new parity row |
| `ws.f51.order_name` | Nama sumber daya | new parity row |
| `ws.f51.order_asc` | Menaik | new parity row |
| `ws.f51.order_desc` | Menurun | new parity row |
| `ws.f51.order_label` | Urutan anggota keahlian disimpan | new parity row |
| `ws.f51.order_note` | Sumber daya yang lebih murah tetap menentukan sisa yang sama. Kolam keahlian Spider ditulis ulang dengan urutan ini. | new parity row; Spider product term or probe name, check it stays untranslated |
| `ws.f51.fix_title` | Kunci keahlian menurut WBS | new parity row |
| `ws.f51.fix_level` | Level WBS satu fase (kosong atau 0: tiap aktivitas mempertahankan pilihannya) | new parity row |
| `ws.f51.fix_save` | Simpan level | new parity row |
| `ws.f51.fix_label` | Level penguncian keahlian disimpan | new parity row |
| `ws.f51.fix_run` | Kunci keahlian sekarang | new parity row |
| `ws.f51.fix_done` | {n} kebutuhan keahlian dikunci ke sumber daya (ratakan lagi untuk melihat rencana) | new parity row |
| `ws.f51.fix_none` | Ratakan proyek dengan profil Spider dulu: penguncian memakai sumber daya yang dipilih perataan itu. | new parity row; Spider product term or probe name, check it stays untranslated |
| `ws.f51.fix_nothing` | Rencana yang diratakan tidak punya kebutuhan keahlian untuk dikunci. | new parity row |
| `ws.f51.fix_preview` | {n} kebutuhan keahlian, {c} akan berubah | new parity row |
| `ws.f51.fix_th_phase` | Fase | new parity row |
| `ws.f51.fix_th_skill` | Keahlian | new parity row |
| `ws.f51.fix_th_res` | Sumber daya | new parity row |
| `ws.f51.fix_th_acts` | Aktivitas | new parity row |
| `ws.f51.fix_th_changed` | Berubah | new parity row |
| `ws.f51.fix_assumed` | Aktivitas paling awal dalam fase menentukan sumber daya yang dipakai yang lain (dokumentasi Spider tidak menyebutkan caranya). | new parity row; Spider product term or probe name, check it stays untranslated |
| `ws.f51.lev_title` | Volume bersama di penjadwal Spider | new parity row; Spider product term or probe name, check it stays untranslated |
| `ws.f51.lev_th_team` | Tim | new parity row |
| `ws.f51.lev_th_from` | Bekerja dari | new parity row |
| `ws.f51.lev_th_to` | sampai | new parity row |
| `ws.f51.lev_th_volume` | Volume | new parity row |
| `ws.f51.lev_th_pct` | Bagian | new parity row |
| `ws.f51.lev_none` | Jadwalkan dengan tim (opsi F18 "Level with the teams") untuk melihat bagaimana volume aktivitas ini dibagi. | new parity row |
| `ws.f51.lev_note` | Durasi tetap dan dibagi: tim mendapat volume sebanding dengan produktivitas x unit x jam kerjanya sejak jeda mulai; tim yang jedanya mencapai selesai tidak mendapat. Dengan persentase manual, persentase itulah pembaginya. Aktivitas bekerja saat kalendernya dan kalender tim yang bekerja terbuka. | new parity row; long explanatory text, check meaning end to end |
| `ws.f57.ot_time_note` | {n} aktivitas bersumber daya dapat dipersingkat oleh jam lembur ({m} sudah dipersingkat). | new parity row |
| `ws.f57.ot_time_apply` | Terapkan waktu kerja | new parity row |
| `ws.f57.ot_time_remove` | Pulihkan durasi | new parity row |
| `ws.f57.ot_time_label` | Waktu kerja lembur diterapkan pada {n} aktivitas | new parity row |
| `ws.f57.ot_time_removed` | Durasi sebelum lembur dipulihkan | new parity row |
| `ws.f57.err_mode` | Atur aturan ke "Biaya dan waktu kerja" dan simpan dulu. | new parity row |
| `ws.f57.s_problem_repeat` | Ada periode bertanggal dengan pengulangan tidak dikenal. | new parity row |
| `ws.c7.f12_tbl_costs` | Komponen biaya dan pengali mata uang | new parity row |
| `ws.c7.f12_raster_n` | Gambar Gantt (ekspor SVG yang digambar oleh peramban ini). Teksnya tidak dapat dipilih; gunakan SVG atau HTML untuk itu. | new parity row |
| `ws.c7.f12_pdf_n` | Satu halaman per halaman cetak Gantt, seperti pada pengaturan cetak (kertas, orientasi, muat ke halaman, header dan footer). Setiap halaman berupa gambar, jadi teksnya tidak dapat dipilih. | new parity row; long explanatory text, check meaning end to end |
| `ws.c7.f12_paper` | Kertas | new parity row |
| `ws.c7.f12_orient` | Orientasi | new parity row |
| `ws.c7.f12_landscape` | Lanskap | new parity row |
| `ws.c7.f12_portrait` | Potret | new parity row |
| `ws.c7.f12_fit` | Muat ke halaman lebar (0 = ukuran asli) | new parity row |
| `ws.c7.f12_scale` | Skala (0,25 sampai 4) | new parity row |
| `ws.c7.f12_quality` | Kualitas JPEG (0,1 sampai 1) | new parity row |
| `ws.c7.f12_raster_fail` | Gambar tidak dapat dibuat: {msg} | new parity row |
| `ws.perf.show_sub` | Tampilkan penugasan, tim, dan material | new parity row |
| `ws.perf.k_res` | Sumber daya | new parity row |
| `ws.perf.k_team` | Tim | new parity row |
| `ws.perf.k_skill` | Kumpulan keahlian | new parity row |
| `ws.perf.k_mat` | Material | new parity row |
| `ws.perf.material` | material {mat} | new parity row |
| `ws.perf.assignment_in` | penugasan {res} | new parity row |
| `ws.cmp.create_books` | {n} baris buku acuan untuk dibuat: {list} | new parity row |
| `ws.cmp.created_books` | Dibuat {n} baris buku acuan ({list}). Baris yang ada dipertahankan. | new parity row |
| `ws.tip.f05_ust_name` | Nama untuk penyimpanan baru, atau nama baru untuk yang dipilih (maks. 40 karakter) | new parity row |
| `ws.tip.f05_ust_create` | Buat penyimpanan bernama; proyek bisa disimpan ke dalamnya | new parity row |
| `ws.tip.f05_ust_rename` | Ganti nama penyimpanan bernama yang dipilih | new parity row |
| `ws.tip.f05_ust_delete` | Hapus penyimpanan bernama yang dipilih; proyeknya kembali ke Proyek saya, tidak ada yang lain dihapus | new parity row |
| `ws.tip.f05_sa_ustorage` | Penyimpanan bernama tempat proyek baru disimpan | new parity row |
| `ws.tip.f34_show_sub` | Tampilkan baris penugasan, tim, dan material di bawah tiap aktivitas dan isi jam serta biayanya | new parity row |
| `ws.ver.ust_name` | Nama penyimpanan | new parity row |
| `ws.ver.ust_create` | Penyimpanan baru | new parity row |
| `ws.ver.ust_rename` | Ganti nama penyimpanan | new parity row |
| `ws.ver.ust_delete` | Hapus penyimpanan | new parity row |
| `ws.ver.ust_created` | Penyimpanan {name} dibuat. | new parity row |
| `ws.ver.ust_renamed` | Nama penyimpanan diganti. | new parity row |
| `ws.ver.ust_deleted` | Penyimpanan dihapus. {n} proyek kembali ke Proyek saya; tidak ada proyek atau versi yang dihapus. | new parity row |
| `ws.ver.ust_hint` | Ketik nama, lalu Ganti nama penyimpanan. | new parity row |
| `ws.ver.ust_folder` | Penyimpanan bernama | new parity row |
| `ws.scn.books_vol` | Faktor volume | new parity row |
| `ws.scn.books_cost` | Faktor biaya (tarif) | new parity row |
| `ws.scn.cost_vs_ml` | Biaya vs ML | new parity row |
| `ws.f47.pv_layout` | Layout Gantt | new parity row |
| `ws.f47.pv_filter` | Filter | new parity row |
| `ws.f47.pv_none` | Tidak ada | new parity row |
| `ws.f47.pv_missing_layout` | Layout tersimpan sudah tidak ada: dicetak tanpa layout | new parity row |
| `ws.f47.pv_missing_filter` | Filter tersimpan sudah tidak ada: semua aktivitas dicetak | new parity row |
| `ws.f47.tip_pv_layout` | Layout Gantt tersimpan menentukan skala dan kolom tabel cetak | new parity row |
| `ws.f47.tip_pv_filter` | Filter tersimpan (F24) hanya mencetak aktivitasnya | new parity row |
| `ws.f47.tab_avail` | Ketersediaan | new parity row |
| `ws.f47.tab_aggregate` | Agregat | new parity row |
| `ws.f47.ct_sptrend` | Tren SP | new parity row |
| `ws.f47.sec_avail` | Laporan ketersediaan sumber daya | new parity row |
| `ws.f47.sec_aggregate` | Laporan agregat | new parity row |
| `ws.f47.avail_sub` | Jumlah tersedia, terpakai, dan bebas setiap sumber daya, per periode | new parity row |
| `ws.f47.agg_sub` | Tiga baris yang sama untuk sumber daya Agregat, per pusat sumber daya dan total | new parity row |
| `ws.f47.agg_col` | Pusat sumber daya | new parity row |
| `ws.f47.agg_total` | Total | new parity row |
| `ws.f47.agg_none` | (tanpa pusat) | new parity row |
| `ws.f47.th_measure` | Ukuran | new parity row |
| `ws.f47.ur_avail` | Tersedia | new parity row |
| `ws.f47.ur_used` | Terpakai (puncak) | new parity row |
| `ws.f47.ur_free` | Bebas (terendah) | new parity row |
| `ws.f47.avail_note` | Jumlah, bukan jam. Tersedia = jumlah terendah dalam periode, dengan periode ketersediaan F57; terpakai = unit terbanyak yang dipakai sekaligus; bebas = selisih terkecil, negatif bila sumber daya kelebihan beban (jendela kelebihan beban ada di Statistik & kelebihan beban). Periode setelah rencana berakhir tidak memiliki angka. | new parity row; long explanatory text, check meaning end to end |
| `ws.f47.agg_note` | Sumber daya dengan penanda Agregat (F17), dijumlahkan per pusat sumber daya (pool) dan total, dengan tiga baris yang sama seperti laporan ketersediaan. Tata letak diasumsikan: dokumen Spider menyebut penanda dan pusat, bukan laporannya. | new parity row; long explanatory text, check meaning end to end; Spider product term or probe name, check it stays untranslated |
| `ws.f47.tip_print_tbl` | Cetak tabel ini, atau simpan sebagai PDF dari dialog cetak | new parity row |
| `ws.ed.err_cap` | Edisi ini mengizinkan {cap} aktivitas dan proyek ini akan memiliki {n}. Hapus aktivitas hingga sesuai batas sebelum mengedit. | new parity row |
| `ws.ed.err_viewer` | Penampil Gratis: edisi ini membuka, menyaring, melaporkan dan mencetak. Hanya entri progres yang dapat mengubah jadwal. | new parity row |
| `ws.ed.err_viewer_save` | Penampil Gratis tidak dapat menyimpan. Aktifkan entri progres untuk menyimpan progres. | new parity row |
| `ws.ed.banner_cap` | Hanya-baca: proyek ini memiliki {n} aktivitas dan batas edisi adalah {cap}. Hapus aktivitas hingga sesuai batas, atau ganti edisi di Paket dan edisi. | new parity row |
| `ws.ed.banner_viewer` | Penampil Gratis: Anda dapat membuka, menyaring, melaporkan dan mencetak. Perubahan nonaktif{p}. | new parity row |
| `ws.ed.banner_viewer_p` |  kecuali entri progres | new parity row |
| `ws.f37.sec_edsel` | Edisi di perangkat ini | new parity row |
| `ws.f37.edsel_sub` | nonaktif secara bawaan: Terbuka tidak mengubah apa pun | new parity row |
| `ws.f37.edsel_edition` | Edisi | new parity row |
| `ws.f37.edsel_cap` | Batas aktivitas | new parity row |
| `ws.f37.edsel_progress` | Izinkan entri progres di Penampil Gratis | new parity row |
| `ws.f37.edsel_open` | Terbuka (tanpa batas) | new parity row |
| `ws.f37.edsel_free` | Gratis (batas aktivitas) | new parity row |
| `ws.f37.edsel_viewer` | Penampil Gratis | new parity row |
| `ws.f37.edsel_pro` | Pro | new parity row |
| `ws.f37.edsel_standard` | Standar | new parity row |
| `ws.f37.edsel_lite` | Lite | new parity row |
| `ws.f37.edsel_note` | Edisi hanya berlaku di perangkat ini. Pro, Standar dan Lite mencatat bendera fiturnya (di bawah); batas Gratis dan Penampil Gratis diberlakukan pada setiap edit dan simpan. | new parity row; long explanatory text, check meaning end to end |
| `ws.f37.edsel_on` | Fitur aktif: {f} | new parity row |
| `ws.f37.tip_ed_edition` | Pilih edisi yang diberlakukan perangkat ini. Terbuka tidak memberlakukan apa pun. | new parity row |
| `ws.f37.tip_ed_cap` | Berapa aktivitas yang diizinkan edisi Gratis (bawaan 40). | new parity row |
| `ws.f37.tip_ed_progress` | Biarkan Penampil Gratis mengubah kolom progres dan menyimpannya. | new parity row |
| `ws.c11.f75_activity_mode` | Ratakan per aktivitas: prioritas proyek bertindak sebagai prioritas fase | new parity row |
| `ws.c11.f75_share_mat` | Bagi material: satu stok per kode material lintas proyek | new parity row |
| `ws.c11.f75_share_fin` | Bagi pendanaan: satu jalur dana untuk seluruh program | new parity row |
| `ws.c11.f75_l_mode` | Ubah mode perataan | new parity row |
| `ws.c11.f75_l_sharemat` | Bagi material lintas program | new parity row |
| `ws.c11.f75_l_sharefin` | Bagi pendanaan lintas program | new parity row |
| `ws.c11.f75_activity_note` | Per aktivitas, proyek diratakan sebagai satu jaringan: prioritas proyek paling utama, cadangan menahan unit untuk satu proyek, material dan pendanaan bersama menunda aktivitas yang melanggar stok atau jalur dana (prioritas lebih rendah dulu). Stok awal adalah yang terbesar yang dinyatakan proyek mana pun; dana adalah jumlah semua tahap dan batas. Dokumentasi portofolio Spider tidak memberi angka, jadi hasilnya adalah pembacaan aplikasi ini. | new parity row; long explanatory text, check meaning end to end; Spider product term or probe name, check it stays untranslated |
| `ws.c11.f75_act_error` | Perataan per aktivitas tidak dipakai, proyek utuh ditampilkan: {e} | new parity row |
| `ws.c11.f75_fit_delay` | {a} menunggu: hari {f} ke hari {t} | new parity row |
| `ws.c11.f75_fit_open` | Tidak dapat diperbaiki dengan menunggu: {t} ({r}) | new parity row |
| `ws.c11.f75_fit_cut` | Berhenti di batas iterasi: sebagian kekurangan mungkin tersisa | new parity row |
| `spider.level_note` | AIRL, pengoptimal, dan agen tidak berubah: Level · AIRL tetap satu klik. Penggunaan menghitung anggota kru dan anggota kelompok keahlian yang dipilih aturan Spider. Beban variabel (Variable = Yes) dicatat sebesar minimumnya lalu mengambil kapasitas yang bebas; pada baris kru, kelompok keahlian, aktivitas split atau Productivity dicatat sebesar Jumlah × Beban selama seluruh durasi. | existing row reworded by the parity run; long explanatory text, check meaning end to end; Spider product term or probe name, check it stays untranslated |
| `ws.view.pw_title` | Semua fitur dalam satu jendela (F2 atau Ctrl+Alt+U) | existing row reworded by the parity run |
| `ws.rowr.27` | F11 adalah layar penuh browser; bila halaman menerimanya, F11 kembali ke jendela utama (Proyek). Mode fokus adalah Ctrl+Alt+F. | existing row reworded by the parity run |
| `ws.plat.f11` | Jendela utama (Proyek) bila halaman menerimanya; Jendela > Jendela utama selalu. Mode fokus adalah Ctrl+Alt+F. | existing row reworded by the parity run |
| `ws.links.second_ref` | mengacu ke penerus; Spider: satu batasan gabungan (mulai penerus = pendahulu + lag 1 - lag 2); kalender hari: tanggal yang lebih lambat berlaku | existing row reworded by the parity run; Spider product term or probe name, check it stays untranslated |
| `ws.struct.by_formula` | ByFormula: tiap bidang adalah rumus | existing row reworded by the parity run; Spider product term or probe name, check it stays untranslated |
| `ws.rcs.pv_note` | Versi sebelumnya mempertahankan urutan aktivitas dari versi proyek ini (Update, dari penyimpanan versi proyek) atau dari rencana di layar: aktivitas di-level dalam urutan itu dan yang perlu bergeser akan bergerak. Versi di-level ulang saat dijalankan, dengan pilihan yang tersimpan bersamanya (Spider) atau aturan prioritas (grid hari). Versi yang sudah tidak ada menghentikan proses, seperti di Spider. Pilihannya tersimpan bersama versi ini; urutannya tidak. | existing row reworded by the parity run; long explanatory text, check meaning end to end; Spider product term or probe name, check it stays untranslated |
| `ws.rcs.rel_note` | Prioritas relatif tidak pernah diteruskan dan mengalahkan bidang prioritas. Selalu dipatuhi, dibaca dari kolom Spider f_PriorRelative; yang lebih tinggi lebih dulu. Optimization dan Optimization Plus (terbaik dari beberapa varian) tidak dapat mengangkat aktivitas melewati aktivitas yang lebih dulu memenuhi syarat. Menyela aktivitas yang dapat diinterupsi dan sudah ditempatkan tidak dimodelkan. | existing row reworded by the parity run; long explanatory text, check meaning end to end; Spider product term or probe name, check it stays untranslated |
| `ws.rcs.teams_note` | Anggota tiap tim menggantikan penugasan aktivitas; tim mulai setelah lag-nya, tim berprioritas tertinggi tetap di bawah batas tim, dan aktivitas bekerja saat kalendernya dan kalender tim yang bekerja terbuka (tanpa waktu bersama, leveling berhenti). F51 menunjukkan pembagian volume. Aktivitas dengan penugasan tanpa tim dileveling seperti biasa. | existing row reworded by the parity run; long explanatory text, check meaning end to end |
| `ws.f51.resolution_note` | Urutan penyelesaian: prioritas keahlian, lalu bidang urutan anggota (bila diatur di bawah), lalu biaya per jam, lalu urutan daftar. Perataan Spider memakai anggota pertama yang cocok (anggota yang ditugaskan langsung ke aktivitas lebih dulu). | existing row reworded by the parity run; long explanatory text, check meaning end to end; Spider product term or probe name, check it stays untranslated |
| `ws.f57.applies_warn` | Biaya dihitung pada minggu dengan jam tingkat ditambahkan ke hari kerja. Waktu kerja berubah hanya saat Anda menerapkannya di bawah (durasi dipersingkat, isi pekerjaan tetap). | existing row reworded by the parity run; long explanatory text, check meaning end to end |
| `ws.cmp.create_opt` | Buat aktivitas, sumber daya dan buku acuan (kalender, komponen biaya, material, kolom pengguna) yang hanya ada di proyek pembanding | existing row reworded by the parity run |
| `ws.scn.books_mult` | Faktor durasi | existing row reworded by the parity run |
| `ws.scn.books_note` | Buku produktivitas dan biaya satuan dari daftar Buku referensi (F48). Buku ML diterapkan ke versi terbuka. Opt dan Pess: volume dikali faktor volume (durasi mengikuti), lalu buku (norma atau tarif sumber daya), lalu tarif dikali faktor biaya, lalu durasi dikali faktor durasi, dibulatkan ke grid hari. Pekerjaan selesai tidak berubah. | existing row reworded by the parity run; long explanatory text, check meaning end to end |
| `ws.scn.books_done` | Dibuat: {opt} durasi optimis dan {pes} durasi pesimis diatur, {ml} durasi paling mungkin dari buku ML, {rates} tarif sumber daya berubah. | existing row reworded by the parity run |
| `ws.f47.pv_rows` | {shown} dari {of} aktivitas dicetak | existing row reworded by the parity run |

## PT rows (machine draft)

| Key | Text | Reason |
|---|---|---|
| `ws.bar.cascade` | Em cascata | new parity row |
| `ws.bar.tile` | Lado a lado | new parity row |
| `ws.rpt.l_s3_report` | Exportação de metas, buffers e tendências | new parity row |
| `ws.rpt.l_sm_report` | Relatório de tendência da probabilidade de sucesso | new parity row |
| `ws.sv.set_bak` | Máx. de backups por projeto | new parity row |
| `ws.sv.set_bak_t` | Backups manuais (um por Salvar versão) mantidos por projeto, de 1 a 50, padrão 8; os mais antigos saem primeiro | new parity row |
| `ws.cmd.window_cascade` | Janelas em cascata | new parity row |
| `ws.cmd.window_tile` | Janelas lado a lado | new parity row |
| `ws.f09.view_costComponents` | Componentes de custo | new parity row |
| `ws.f09.view_costCentres` | Centros de custo | new parity row |
| `ws.f09.view_materials` | Materiais | new parity row |
| `ws.f09.uc_applied` | Custo unitário aplicado: dinheiro, quantidade x custo unitário | new parity row |
| `ws.f09.uc_ignored` | Custo unitário ignorado: a quantidade vem antes do custo unitário | new parity row |
| `ws.f09.uc_applied_mark` | x cu | new parity row |
| `ws.f09.uc_ignored_mark` | qtd | new parity row |
| `ws.f09.m_then_asc` | Depois por, crescente | new parity row |
| `ws.f09.m_then_desc` | Depois por, decrescente | new parity row |
| `ws.f09.m_replace_col` | Substituir na coluna... | new parity row |
| `ws.f09.find_in` | Substituir em {f} | new parity row |
| `ws.f09.change_in` | Alterar valores em {f} | new parity row |
| `ws.f09.find_text` | Localizar | new parity row |
| `ws.f09.value_from` | Valor | new parity row |
| `ws.f09.replace_with` | Substituir por | new parity row |
| `ws.f09.value_to` | Novo valor | new parity row |
| `ws.f09.match_case` | Diferenciar maiúsculas e minúsculas | new parity row |
| `ws.f09.n_cells` | {n} célula(s) | new parity row |
| `ws.f09.replace_all` | Substituir tudo | new parity row |
| `ws.f09.change_all` | Alterar tudo | new parity row |
| `ws.f09.replaced` | {n} célula(s) alterada(s). | new parity row |
| `ws.f09.not_editable` | {f} é calculado: não há o que alterar aqui. | new parity row |
| `ws.f09.risk_critical` | Crítico | new parity row |
| `ws.f09.risk_target` | Meta | new parity row |
| `ws.f09.risk_prob3` | Probabilidade, 3 cenários | new parity row |
| `ws.f09.risk_probMC` | Probabilidade, Monte Carlo | new parity row |
| `ws.f09.risk_mcOptExpPess` | Monte Carlo (Otim.-Esp.-Pess.) | new parity row |
| `ws.f49.t_color` | cor | new parity row |
| `ws.f49.t_link` | link | new parity row |
| `ws.f49.t_note` | nota | new parity row |
| `ws.f49.use_in_comparison` | Usar na comparação | new parity row |
| `ws.cal.folder` | Pasta | new parity row |
| `ws.cal.notes` | Notas | new parity row |
| `ws.atype.satellite` | Satélite da sua atividade principal | new parity row |
| `ws.atype.satellite_main` | Segue {id}: a barra e a reserva de recursos pausam onde {id} pausa (etapas planejadas, divisões do nivelamento). | new parity row |
| `ws.atype.satellite_nomain` | Sem atividade principal única: todos os vínculos de um satélite devem vir de uma só atividade. Ele é programado como uma rede suspensa (hammock) comum. | new parity row |
| `ws.struct.obj_project` | projeto | new parity row |
| `ws.struct.formula_hint` | fórmula, p. ex. Name ou Duration > 5; Enter adiciona um nível | new parity row |
| `ws.struct.use_filter` | Usar filtro | new parity row |
| `ws.struct.saved_filter` | filtro salvo... | new parity row |
| `ws.struct.make_main` | Tornar principal | new parity row |
| `ws.struct.make_main_note` | Estrutura principal (RespStruct): uma por tipo | new parity row; Spider product term or probe name, check it stays untranslated |
| `ws.struct.op_make_main` | Tornar a estrutura principal | new parity row |
| `ws.struct.main_tag` | principal | new parity row |
| `ws.struct.pbs_note` | a PBS do programa: seus objetos são os projetos membros; edite-a na janela do programa | new parity row |
| `ws.f07.pane_material` | Saldo de material | new parity row |
| `ws.f07.pane_userfield` | Campo de usuário por dia | new parity row |
| `ws.f07.pane_cashflow` | Fluxo de caixa (despesa, financiamento, saldo) | new parity row |
| `ws.f07.pnote_material` | Sem materiais: adicione-os no registro de materiais (F59) e o painel traça o saldo do estoque. | new parity row |
| `ws.f07.pnote_userfield` | Sem campo de usuário numérico: adicione um campo numérico em Campos de usuário (F49) e o painel traça seu valor por dia. | new parity row |
| `ws.f07.pnote_cashflow` | Sem financiamento: informe parcelas ou um limite periódico em Financiamento (F64) e o painel traça despesa, financiamento e saldo. | new parity row |
| `ws.f07.panelMat` | Saldo de material de | new parity row |
| `ws.f07.panelMatAll` | Todos os materiais | new parity row |
| `ws.f07.panelField` | Campo de usuário de | new parity row |
| `ws.f07.panelFieldFirst` | Primeiro campo numérico | new parity row |
| `ws.f07.lg_progress` | progresso | new parity row |
| `ws.sb.gantt_links` | Vínculos: {f} | new parity row |
| `ws.f07.pane_trendprob` | Tendência SP, probabilidade de sucesso | new parity row |
| `ws.f07.pnote_prob` | Ainda não há tendência de probabilidade de sucesso. Defina as metas em Metas e buffers (F63) e depois adicione ou recrie os pontos: o painel traça a chance de cumprir as datas e os custos por versão. | new parity row; long explanatory text, check meaning end to end |
| `ws.c4.partial` | Parcial | new parity row |
| `ws.calc.rule_skillnoproductivity` | Habilidade do tipo produtividade, sem produtividade | new parity row |
| `ws.calc.rule_workloadover` | Carga de trabalho acima de 100 % | new parity row |
| `ws.calc.item_skillnoproductivity` | {skill} {name}: nenhum de seus membros tem produtividade | new parity row |
| `ws.calc.item_materialoverrun` | {limit}: {used} consumidos contra um limite de {cap} ({from} a {to}) | new parity row |
| `ws.calc.item_workloadover` | {id} {name}: precisa de {workload} % da produtividade informada para concluir {vol} em {hours} h | new parity row |
| `ws.opts.target` | Término meta | new parity row |
| `ws.opts.target_note` | Vazio: o término meta (DirTime) do arquivo Spider. Data e hora como o calendário as vê. | new parity row; Spider product term or probe name, check it stays untranslated |
| `ws.opts.adjust_sub` | Atividades marcadas como ajustáveis começam mais cedo e duram mais (ou menos, nunca abaixo da sua carga de trabalho em carga total) entre seus vínculos. No cronograma, folgas e drag; não no nivelamento de recursos | new parity row; long explanatory text, check meaning end to end |
| `ws.opts.cancel_adjust_sub` | Calcular com as durações guardadas no arquivo (vale mais que Ajustar) | new parity row |
| `ws.opts.most_likely_sub` | Um gatilho ocorre quando sua probabilidade é superior a 50 % (regra e limiar: janela Chave e gatilho) | new parity row |
| `ws.rcs.n_advanced_airl` | Uma passada serial AIRL. O operador Advanced do Spider não é publicado; nas provas documentadas (RSC04, RSC25) ele dá a ordem do Standard. | new parity row; Spider product term or probe name, check it stays untranslated |
| `ws.rcs.h_variableload_partial` | Modelado para uma atribuição Duration simples (piso, depois a capacidade livre). Não modelado: linha de equipe, pool de habilidades, atividade dividida, atividade de Produtividade. O Spider tenta primeiro o máximo e depois uma carga menor com duração maior: aqui isso não é feito, a duração permanece. | new parity row; long explanatory text, check meaning end to end; Spider product term or probe name, check it stays untranslated |
| `ws.rcs.h_hammockmin` | Quantidade / carga mínima do hammock | new parity row |
| `ws.rcs.h_materials` | Materiais (saldo de estoque) | new parity row |
| `ws.rcs.h_funding` | Financiamento (despesa acumulada) | new parity row |
| `ws.rcs.h_prioroper` | PRIOROPER Y / N (coluna Prior) | new parity row; Spider product term or probe name, check it stays untranslated |
| `ws.rcs.h_availability` | Períodos de disponibilidade (F57) | new parity row |
| `ws.rcs.prior_first` | O Prior propagado supera o campo de prioridade (PRIOROPER Y) | new parity row; Spider product term or probe name, check it stays untranslated |
| `ws.rcs.prior_first_sub` | Perfil Spider. O Prior de um sucessor, repassado aos seus predecessores, é classificado antes do campo. Leitura das provas Bridge; o texto do Spider não o afirma (suposto) | new parity row; long explanatory text, check meaning end to end; Spider product term or probe name, check it stays untranslated |
| `ws.rcs.ignore_prior` | Ignorar a coluna Prior (PRIOROPER N) | new parity row; Spider product term or probe name, check it stays untranslated |
| `ws.rcs.ignore_prior_sub` | Perfil Spider. Todo Prior conta como 0 e não desempata nada (prova RSC31). Vale mais que a caixa acima | new parity row; Spider product term or probe name, check it stays untranslated |
| `ws.rcs.n_previous_order` | Uma passada serial AIRL na ordem de alocação da versão escolhida ou do plano na tela. | new parity row |
| `ws.rcs.pv_gone` | a versão não existe mais | new parity row |
| `ws.rcs.no_interrupt_sub` | Marcado: toda atividade permanece inteira (padrão). Desmarcado: uma atividade Split pode pausar por falta de recurso (F69). | new parity row; Spider product term or probe name, check it stays untranslated |
| `ws.rcs.cont_perf_sub` | Mínimo de todo o projeto para uma atividade Split; o campo da própria atividade também vale, prevalece o maior. Exige interrupções ativadas. | new parity row; Spider product term or probe name, check it stays untranslated |
| `ws.rcs.cont_hours` | horas | new parity row |
| `ws.rcs.cont_days` | dias | new parity row |
| `ws.rcs.intr_label` | Opção de interrupções | new parity row |
| `ws.rcs.intr_failed` | O cronograma editado não pode ser resolvido. | new parity row |
| `ws.rcs.cont_perf_err` | O desempenho contínuo mínimo é um número >= 0. | new parity row |
| `ws.rcs.lim_from_fund` | Do cronograma de financiamento | new parity row |
| `ws.rcs.lim_fund_nouse` | O limite de financiamento foi adicionado, mas nenhum componente de custo está marcado como usar-no-cronograma; assim, nenhuma atividade o consome e ele não tem efeito. Marque um componente no modelo de custos (F32). | new parity row; long explanatory text, check meaning end to end |
| `ws.rcs.lim_fund_none` | Não há financiamento datado no projeto para montar um limite (parcelas F64 ou lançamentos de custo negativos). | new parity row |
| `ws.rcs.mat_opt` | Nivelar materiais (saldo de estoque F59) | new parity row |
| `ws.rcs.mat_note` | O estoque (inicial + entregas - consumo) nunca fica negativo: uma atividade que o estouraria espera a próxima entrega, então a lista de prioridades troca atividades entre si. Uma atividade consome toda a sua quantidade ao iniciar. Um estoque que nunca é reposto gera aviso e não atrasa. | new parity row; long explanatory text, check meaning end to end |
| `ws.rcs.fund_opt` | Nivelar financiamento (parcelas F64 contra o custo F32) | new parity row |
| `ws.rcs.fund_note` | A despesa acumulada (componentes de custo marcados como usar-no-cronograma) nunca ultrapassa o financiamento acumulado: uma atividade que o ultrapassaria espera a próxima parcela. Uma atividade consome todo o seu custo ao iniciar. Um financiamento que nunca é reposto gera aviso e não atrasa. | new parity row; long explanatory text, check meaning end to end |
| `ws.rcs.warn_limits` | {n} início(s) não puderam ser segurados; o estoque ou o financiamento não é reposto: {acts} | new parity row |
| `ws.rcs.ham_min` | Mínimo do hammock | new parity row |
| `ws.rcs.ham_off` | Desligado (hammocks não usam nada) | new parity row |
| `ws.rcs.ham_zero` | 0 (pega o que estiver livre) | new parity row |
| `ws.rcs.ham_quantity` | Quantidade mínima (NumberMin) | new parity row; Spider product term or probe name, check it stays untranslated |
| `ws.rcs.ham_workload` | Carga mínima (LoadMin) | new parity row; Spider product term or probe name, check it stays untranslated |
| `ws.rcs.ham_min_sub` | Após o nivelamento, um hammock reserva seus recursos em toda a sua extensão, nunca abaixo do mínimo; o excesso aparece como sobrecarga e não move nada | new parity row |
| `ws.rcs.min_parallel_sub` | Atua em atividades com atribuição variável (Variable = Yes); as demais são niveladas como de costume. O Spider não publica regra: a regra de sequenciamento é suposta, e a alocação com carga reduzida de carga variável ainda não existe no Solvarium | new parity row; long explanatory text, check meaning end to end; Spider product term or probe name, check it stays untranslated |
| `ws.lev.ham` | Mínimo do hammock no nivelamento | new parity row |
| `ws.lev.ham_want` | Pedido | new parity row |
| `ws.lev.ham_free` | Livre na extensão | new parity row |
| `ws.lev.ham_units` | Reservado | new parity row |
| `ws.lev.ham_note` | Um hammock nunca conduz o cronograma: ele reserva o que os outros deixam livre, mas não menos que o seu mínimo. Reservado acima da capacidade livre = sobrecarga; nenhuma atividade se move. | new parity row |
| `ws.props.more_hd` | Dados do projeto | new parity row |
| `ws.props.m_team` | Nome da equipe padrão | new parity row |
| `ws.props.m_key` | Número da chave | new parity row |
| `ws.props.m_ifc` | Caminho IFC | new parity row |
| `ws.props.m_user` | Usuário atual | new parity row |
| `ws.props.m_depth` | Profundidade do logbook (passos) | new parity row |
| `ws.props.m_chat` | Chat ativado | new parity row |
| `ws.props.more_note` | Guardado com o projeto e a versão. A profundidade do logbook é a profundidade da lista de Desfazer (mesmo valor da janela Lista de Desfazer). Nenhuma outra janela lê os demais campos ainda. | new parity row; long explanatory text, check meaning end to end |
| `ws.f17.col_num_plan` | NumPlan | new parity row |
| `ws.f17.col_num_fact` | NumFact | new parity row |
| `ws.f17.col_wl_avail` | WorkLoadAvailability | new parity row |
| `ws.f17.col_deficit` | Quantidade [Déficit] | new parity row |
| `ws.f17.col_num_plan_tip` | Quantidade planejada do arquivo Spider (a quantidade, quando o arquivo não tem) | new parity row; Spider product term or probe name, check it stays untranslated |
| `ws.f17.col_num_fact_tip` | Quantidade real do arquivo Spider; vazio quando o arquivo não tem | new parity row; Spider product term or probe name, check it stays untranslated |
| `ws.f17.col_wl_avail_tip` | Quantidade disponível x horas do calendário do recurso nos dias úteis do plano mostrado (com os períodos de disponibilidade) | new parity row |
| `ws.f17.col_deficit_tip` | A maior falta do plano mostrado: unidades reservadas acima das disponíveis; 0 em um plano nivelado | new parity row |
| `ws.f51.err_field` | Escolha o código do recurso ou o nome do recurso. | new parity row |
| `ws.f51.err_level` | O nível da WBS deve ser um número inteiro de 0 ou mais. | new parity row |
| `ws.f51.err_no_source` | A fixação de habilidades funciona em um arquivo Spider. | new parity row; Spider product term or probe name, check it stays untranslated |
| `ws.f51.order_title` | Ordem dos membros | new parity row |
| `ws.f51.order_use` | Ordenar membros de mesma prioridade por | new parity row |
| `ws.f51.order_code` | Código do recurso | new parity row |
| `ws.f51.order_name` | Nome do recurso | new parity row |
| `ws.f51.order_asc` | Crescente | new parity row |
| `ws.f51.order_desc` | Decrescente | new parity row |
| `ws.f51.order_label` | Ordem dos membros da habilidade salva | new parity row |
| `ws.f51.order_note` | O recurso mais barato ainda decide o que o campo deixa igual. Os pools de habilidades do Spider são reescritos nessa ordem. | new parity row; Spider product term or probe name, check it stays untranslated |
| `ws.f51.fix_title` | Fixar habilidades por WBS | new parity row |
| `ws.f51.fix_level` | Nível da WBS de uma fase (vazio ou 0: cada atividade mantém a sua escolha) | new parity row |
| `ws.f51.fix_save` | Salvar nível | new parity row |
| `ws.f51.fix_label` | Nível de fixação de habilidades salvo | new parity row |
| `ws.f51.fix_run` | Fixar habilidades agora | new parity row |
| `ws.f51.fix_done` | {n} demandas de habilidade fixadas em recursos (nivele de novo para ver o plano) | new parity row |
| `ws.f51.fix_none` | Nivele antes o projeto com o perfil Spider: a fixação usa os recursos que o nivelamento escolheu. | new parity row; Spider product term or probe name, check it stays untranslated |
| `ws.f51.fix_nothing` | O plano nivelado não tem demanda de habilidade para fixar. | new parity row |
| `ws.f51.fix_preview` | {n} demandas de habilidade, {c} mudariam | new parity row |
| `ws.f51.fix_th_phase` | Fase | new parity row |
| `ws.f51.fix_th_skill` | Habilidade | new parity row |
| `ws.f51.fix_th_res` | Recurso | new parity row |
| `ws.f51.fix_th_acts` | Atividades | new parity row |
| `ws.f51.fix_th_changed` | Alterado | new parity row |
| `ws.f51.fix_assumed` | A atividade mais cedo de uma fase decide qual recurso as outras assumem (a documentação do Spider não diz como). | new parity row; Spider product term or probe name, check it stays untranslated |
| `ws.f51.lev_title` | Volume compartilhado no nivelador do Spider | new parity row; Spider product term or probe name, check it stays untranslated |
| `ws.f51.lev_th_team` | Equipe | new parity row |
| `ws.f51.lev_th_from` | Trabalha de | new parity row |
| `ws.f51.lev_th_to` | até | new parity row |
| `ws.f51.lev_th_volume` | Volume | new parity row |
| `ws.f51.lev_th_pct` | Parte | new parity row |
| `ws.f51.lev_none` | Nivele com as equipes (opção F18 "Level with the teams") para ver como o nivelador divide o volume desta atividade. | new parity row |
| `ws.f51.lev_note` | A duração é fixa e dividida: uma equipe fica com volume proporcional à sua produtividade x unidades x as horas que trabalha a partir do seu atraso inicial; uma equipe cujo atraso alcança o término não fica com nada. Com percentuais manuais, os percentuais fazem a divisão. A atividade trabalha onde o seu calendário e os calendários das equipes que trabalham estão abertos. | new parity row; long explanatory text, check meaning end to end |
| `ws.f57.ot_time_note` | {n} atividades com recursos podem ser encurtadas pelas horas extras ({m} estão encurtadas agora). | new parity row |
| `ws.f57.ot_time_apply` | Aplicar tempo de trabalho | new parity row |
| `ws.f57.ot_time_remove` | Restaurar durações | new parity row |
| `ws.f57.ot_time_label` | Tempo de trabalho das horas extras aplicado a {n} atividades | new parity row |
| `ws.f57.ot_time_removed` | Durações anteriores às horas extras restauradas | new parity row |
| `ws.f57.err_mode` | Defina antes a regra como "Custos e tempo de trabalho" e salve-a. | new parity row |
| `ws.f57.s_problem_repeat` | Um período datado tem repetição desconhecida. | new parity row |
| `ws.c7.f12_tbl_costs` | Componentes de custo e multiplicadores de moeda | new parity row |
| `ws.c7.f12_raster_n` | Uma imagem do Gantt (a exportação SVG desenhada por este navegador). O texto nela não pode ser selecionado; use SVG ou HTML para isso. | new parity row |
| `ws.c7.f12_pdf_n` | Uma página por página impressa do Gantt, como na configuração de impressão (papel, orientação, ajuste às páginas, cabeçalho e rodapé). Cada página é uma imagem, então o texto não pode ser selecionado. | new parity row; long explanatory text, check meaning end to end |
| `ws.c7.f12_paper` | Papel | new parity row |
| `ws.c7.f12_orient` | Orientação | new parity row |
| `ws.c7.f12_landscape` | Paisagem | new parity row |
| `ws.c7.f12_portrait` | Retrato | new parity row |
| `ws.c7.f12_fit` | Ajustar à largura de páginas (0 = tamanho real) | new parity row |
| `ws.c7.f12_scale` | Escala (0,25 a 4) | new parity row |
| `ws.c7.f12_quality` | Qualidade JPEG (0,1 a 1) | new parity row |
| `ws.c7.f12_raster_fail` | Não foi possível desenhar a imagem: {msg} | new parity row |
| `ws.perf.show_sub` | Mostrar atribuições, equipes e materiais | new parity row |
| `ws.perf.k_res` | Recurso | new parity row |
| `ws.perf.k_team` | Equipe | new parity row |
| `ws.perf.k_skill` | Pool de habilidades | new parity row |
| `ws.perf.k_mat` | Material | new parity row |
| `ws.perf.material` | material {mat} | new parity row |
| `ws.perf.assignment_in` | atribuição {res} | new parity row |
| `ws.cmp.create_books` | {n} linhas de livros de referência a criar: {list} | new parity row |
| `ws.cmp.created_books` | {n} linhas de livros de referência criadas ({list}). As linhas existentes foram mantidas. | new parity row |
| `ws.tip.f05_ust_name` | Nome de um novo armazenamento, ou o novo nome do selecionado (máx. 40 caracteres) | new parity row |
| `ws.tip.f05_ust_create` | Criar um armazenamento nomeado; é possível salvar projetos nele | new parity row |
| `ws.tip.f05_ust_rename` | Renomear o armazenamento nomeado selecionado | new parity row |
| `ws.tip.f05_ust_delete` | Excluir o armazenamento nomeado selecionado; seus projetos voltam para Meus projetos, nada mais é removido | new parity row |
| `ws.tip.f05_sa_ustorage` | Em qual armazenamento nomeado um novo projeto é salvo | new parity row |
| `ws.tip.f34_show_sub` | Mostrar as linhas de atribuição, equipe e material sob cada atividade e informar suas horas e custos | new parity row |
| `ws.ver.ust_name` | Nome do armazenamento | new parity row |
| `ws.ver.ust_create` | Novo armazenamento | new parity row |
| `ws.ver.ust_rename` | Renomear armazenamento | new parity row |
| `ws.ver.ust_delete` | Excluir armazenamento | new parity row |
| `ws.ver.ust_created` | Armazenamento {name} criado. | new parity row |
| `ws.ver.ust_renamed` | Armazenamento renomeado. | new parity row |
| `ws.ver.ust_deleted` | Armazenamento excluído. {n} projetos voltaram para Meus projetos; nenhum projeto ou versão foi removido. | new parity row |
| `ws.ver.ust_hint` | Digite um nome e depois Renomear armazenamento. | new parity row |
| `ws.ver.ust_folder` | Armazenamento nomeado | new parity row |
| `ws.scn.books_vol` | Fator de volume | new parity row |
| `ws.scn.books_cost` | Fator de custo (tarifas) | new parity row |
| `ws.scn.cost_vs_ml` | Custo vs ML | new parity row |
| `ws.f47.pv_layout` | Layout do Gantt | new parity row |
| `ws.f47.pv_filter` | Filtro | new parity row |
| `ws.f47.pv_none` | Nenhum | new parity row |
| `ws.f47.pv_missing_layout` | O layout salvo não existe mais: imprimindo sem ele | new parity row |
| `ws.f47.pv_missing_filter` | O filtro salvo não existe mais: imprimindo todas as atividades | new parity row |
| `ws.f47.tip_pv_layout` | Um layout de Gantt salvo define a escala e as colunas da tabela na impressão | new parity row |
| `ws.f47.tip_pv_filter` | Um filtro salvo (F24) mantém na impressão apenas as suas atividades | new parity row |
| `ws.f47.tab_avail` | Disponibilidade | new parity row |
| `ws.f47.tab_aggregate` | Agregado | new parity row |
| `ws.f47.ct_sptrend` | Tendência SP | new parity row |
| `ws.f47.sec_avail` | Relatório de disponibilidade de recursos | new parity row |
| `ws.f47.sec_aggregate` | Relatório agregado | new parity row |
| `ws.f47.avail_sub` | Quantidade disponível, reservada e livre de cada recurso, por período | new parity row |
| `ws.f47.agg_sub` | As mesmas três linhas para os recursos Agregados, por centro de recursos e no total | new parity row |
| `ws.f47.agg_col` | Centro de recursos | new parity row |
| `ws.f47.agg_total` | Total | new parity row |
| `ws.f47.agg_none` | (sem centro) | new parity row |
| `ws.f47.th_measure` | Medida | new parity row |
| `ws.f47.ur_avail` | Disponível | new parity row |
| `ws.f47.ur_used` | Reservado (pico) | new parity row |
| `ws.f47.ur_free` | Livre (mínimo) | new parity row |
| `ws.f47.avail_note` | Quantidades, não horas. Disponível = a menor quantidade no período, com os períodos de disponibilidade F57; reservado = o máximo de unidades usadas ao mesmo tempo; livre = a menor diferença, negativa quando o recurso está sobrecarregado (as janelas de sobrecarga estão em Estatísticas e sobrecarga). Períodos após o fim do plano não têm valores. | new parity row; long explanatory text, check meaning end to end |
| `ws.f47.agg_note` | Recursos com a marca Agregado (F17), somados por centro de recursos (o pool) e no total, com as mesmas três linhas do relatório de disponibilidade. Layout suposto: os documentos do Spider nomeiam a marca e o centro, não o relatório. | new parity row; long explanatory text, check meaning end to end; Spider product term or probe name, check it stays untranslated |
| `ws.f47.tip_print_tbl` | Imprimir esta tabela, ou salvá-la como PDF na caixa de impressão | new parity row |
| `ws.ed.err_cap` | Esta edição permite {cap} atividades e este projeto teria {n}. Exclua atividades para caber no limite antes de editar. | new parity row |
| `ws.ed.err_viewer` | Free Viewer: esta edição abre, filtra, gera relatórios e imprime. Somente o lançamento de progresso pode alterar o cronograma. | new parity row |
| `ws.ed.err_viewer_save` | O Free Viewer não pode salvar. Ative o lançamento de progresso para salvar o progresso. | new parity row |
| `ws.ed.banner_cap` | Somente leitura: este projeto tem {n} atividades e o limite da edição é {cap}. Exclua atividades para caber no limite, ou troque a edição em Planos e edições. | new parity row |
| `ws.ed.banner_viewer` | Free Viewer: você pode abrir, filtrar, gerar relatórios e imprimir. As alterações estão desativadas{p}. | new parity row |
| `ws.ed.banner_viewer_p` | , exceto o lançamento de progresso | new parity row |
| `ws.f37.sec_edsel` | Edição neste dispositivo | new parity row |
| `ws.f37.edsel_sub` | desligado por padrão: Aberta não altera nada | new parity row |
| `ws.f37.edsel_edition` | Edição | new parity row |
| `ws.f37.edsel_cap` | Limite de atividades | new parity row |
| `ws.f37.edsel_progress` | Permitir lançamento de progresso no Free Viewer | new parity row |
| `ws.f37.edsel_open` | Aberta (sem limites) | new parity row |
| `ws.f37.edsel_free` | Free (limite de atividades) | new parity row |
| `ws.f37.edsel_viewer` | Free Viewer | new parity row |
| `ws.f37.edsel_pro` | Pro | new parity row |
| `ws.f37.edsel_standard` | Standard | new parity row |
| `ws.f37.edsel_lite` | Lite | new parity row |
| `ws.f37.edsel_note` | As edições valem apenas neste dispositivo. Pro, Standard e Lite registram seus sinalizadores de recursos (mostrados abaixo); o limite Free e o Free Viewer são aplicados a cada edição e gravação. | new parity row; long explanatory text, check meaning end to end |
| `ws.f37.edsel_on` | Sinalizador ativo: {f} | new parity row |
| `ws.f37.tip_ed_edition` | Escolha a edição que este dispositivo aplica. Aberta não aplica nada. | new parity row |
| `ws.f37.tip_ed_cap` | Quantas atividades a edição Free permite (padrão 40). | new parity row |
| `ws.f37.tip_ed_progress` | Permitir que o Free Viewer altere os campos de progresso e os salve. | new parity row |
| `ws.c11.f75_activity_mode` | Nivelar atividade por atividade: a prioridade do projeto age como prioridade de fase | new parity row |
| `ws.c11.f75_share_mat` | Compartilhar materiais: um estoque por código de material entre os projetos | new parity row |
| `ws.c11.f75_share_fin` | Compartilhar financiamento: uma linha de financiamento para todo o programa | new parity row |
| `ws.c11.f75_l_mode` | Alterar o modo de nivelamento | new parity row |
| `ws.c11.f75_l_sharemat` | Compartilhar materiais no programa | new parity row |
| `ws.c11.f75_l_sharefin` | Compartilhar financiamento no programa | new parity row |
| `ws.c11.f75_activity_note` | Atividade por atividade, os projetos são nivelados como uma só rede: a prioridade do projeto classifica primeiro, uma reserva guarda unidades para um projeto, e materiais e financiamento compartilhados atrasam a atividade que rompe um estoque ou a linha de financiamento (menor prioridade primeiro). O estoque inicial é o maior declarado por qualquer projeto; o financiamento é a soma de todas as parcelas e limites. A documentação de portfólio do Spider não dá números para isto; trate os resultados como a leitura deste aplicativo. | new parity row; long explanatory text, check meaning end to end; Spider product term or probe name, check it stays untranslated |
| `ws.c11.f75_act_error` | Nivelamento por atividade não usado, projetos inteiros mostrados: {e} | new parity row |
| `ws.c11.f75_fit_delay` | {a} espera: do dia {f} ao dia {t} | new parity row |
| `ws.c11.f75_fit_open` | Não se corrige esperando: {t} ({r}) | new parity row |
| `ws.c11.f75_fit_cut` | Parou no limite de iterações: algumas faltas podem permanecer | new parity row |
| `spider.level_note` | AIRL, o otimizador e o agente não mudaram: Nivelar · AIRL continua a um clique. O uso conta os membros da equipe e o membro do pool de habilidades escolhido pela regra do Spider. Uma carga variável (Variable = Yes) é reservada no mínimo e depois ocupa a capacidade livre; em uma linha de equipe, um pool de habilidades, uma atividade dividida ou uma atividade de Produtividade ela não é modelada e é reservada como Number × Load por toda a duração. | existing row reworded by the parity run; long explanatory text, check meaning end to end; Spider product term or probe name, check it stays untranslated |
| `ws.view.pw_title` | Todos os recursos em uma janela (F2 ou Ctrl+Alt+U) | existing row reworded by the parity run |
| `ws.rowr.27` | F11 é a tecla de tela cheia do navegador; onde a página a recebe, ela volta à janela principal (Projetos). O modo foco é Ctrl+Alt+F. | existing row reworded by the parity run |
| `ws.plat.f11` | Janela principal (Projetos) onde a página recebe a tecla; Janela > Janela principal sempre. O modo foco é Ctrl+Alt+F. | existing row reworded by the parity run |
| `ws.links.second_ref` | refere-se ao sucessor; Spider: uma restrição mesclada (início do sucessor = predecessor + atraso 1 - atraso 2); grade de dias: vale a data mais tardia | existing row reworded by the parity run; Spider product term or probe name, check it stays untranslated |
| `ws.struct.by_formula` | ByFormula: cada campo é uma fórmula | existing row reworded by the parity run; Spider product term or probe name, check it stays untranslated |
| `ws.rcs.pv_note` | A versão anterior mantém a ordem das atividades de uma versão deste projeto (um Update no repositório de versões) ou do plano na tela: as atividades são niveladas nessa ordem, e se move o que o novo nivelamento precisa. A versão é nivelada de novo ao executar, com a escolha salva nela (Spider) ou a regra de prioridade (grade de dias). Uma versão que não existe mais interrompe a execução, como no Spider. A escolha é salva com esta versão; a ordem em si, não. | existing row reworded by the parity run; long explanatory text, check meaning end to end; Spider product term or probe name, check it stays untranslated |
| `ws.rcs.rel_note` | A prioridade relativa nunca se propaga e supera o campo de prioridade. Ela é sempre observada, lida da coluna Spider f_PriorRelative; maior primeiro. Optimization e Optimization Plus (melhor das variantes) não conseguem passar uma atividade à frente de outra que seja elegível antes. Interromper uma atividade interrompível já alocada não é modelado. | existing row reworded by the parity run; long explanatory text, check meaning end to end; Spider product term or probe name, check it stays untranslated |
| `ws.rcs.teams_note` | Os membros de cada equipe substituem as atribuições da atividade; uma equipe começa após o seu atraso, as equipes de maior prioridade ficam dentro do limite de equipes, e a atividade trabalha onde o seu calendário e os calendários das equipes que trabalham estão abertos (sem tempo em comum, o nivelamento para). A F51 mostra como o volume é dividido. Uma atividade com atribuição sem equipe é nivelada como antes. | existing row reworded by the parity run; long explanatory text, check meaning end to end |
| `ws.f51.resolution_note` | Ordem de resolução: prioridade da habilidade, depois o campo de ordem dos membros (quando definido abaixo), depois custo por hora, depois a ordem da lista. O nivelamento do Spider pega o primeiro membro que serve (primeiro aqueles a quem a própria atividade está atribuída). | existing row reworded by the parity run; long explanatory text, check meaning end to end; Spider product term or probe name, check it stays untranslated |
| `ws.f57.applies_warn` | O custo é calculado sobre a semana com as horas dos níveis somadas aos dias úteis. O tempo de trabalho só muda quando você o aplica abaixo (as durações são encurtadas, o conteúdo de trabalho permanece). | existing row reworded by the parity run; long explanatory text, check meaning end to end |
| `ws.cmp.create_opt` | Criar atividades, recursos e livros de referência (calendários, componentes de custo, materiais, campos de usuário) que só o projeto comparado tem | existing row reworded by the parity run |
| `ws.scn.books_mult` | Fator de duração | existing row reworded by the parity run |
| `ws.scn.books_note` | Livros de produtividade e de custo unitário da lista Livros de referência (F48). Um livro ML é aplicado à versão aberta. Otim. e Pess.: os volumes vezes o fator de volume (a duração acompanha), depois o livro (normas ou tarifas de recursos), depois as tarifas vezes o fator de custo, depois as durações vezes o fator de duração, arredondadas à grade de dias. O trabalho concluído não muda. | existing row reworded by the parity run; long explanatory text, check meaning end to end |
| `ws.scn.books_done` | Gerado: {opt} durações otimistas e {pes} pessimistas definidas, {ml} durações mais prováveis do livro ML, {rates} tarifas de recursos alteradas. | existing row reworded by the parity run |
| `ws.f47.pv_rows` | {shown} de {of} atividades impressas | existing row reworded by the parity run |

## Ten-locale drafts of the later parity UI rows (build-5, 2026-10-13)

1643 `ws.*` rows added after the 286 above (every ws key that the parity UI waves added between commit a479b463 and 14dcbb85: import/export `ws.imx`, `ws.uia`, `ws.f09`, `ws.dist`, `ws.pbs`, `ws.tip`, `ws.rcs`, `ws.f01`, `ws.lic`, `ws.grant`, `ws.ed`, `ws.calc`, `ws.login`, `ws.per`, `ws.opts`, `ws.tree`, `ws.exp`, `ws.cap`, `ws.props`, `ws.gt` and smaller groups) existed only in en and id; they are now machine drafts in es, fr, pt, ru, zh-CN, ja, hi, ar, bn and ur.

- Text: `app/src/i18n/<code>.js`, under the comment `build-5 (2026-10-13)` at the end of each file. Key list: appended to `app/scripts/i18n-parity-keys.json`, so `test:i18n-parity-rows` now guards 1929 rows (slots and glossary terms kept in all 12 locales).
- They are not reviewed: no locale joins `REVIEWED`, and the A-03 screen (F50 Review translations) lists every one as Draft until a person accepts, edits or flags it. Reviewers: one native reader per locale, the same 1643 keys. The English source of each row is the `en` table.
- Unit wording chosen by the drafts to check: working days (`wd`) as "j ouvrés" (fr), "du" (pt); French uses "Marge totale" and "Fin au plus tôt" in places where other locales keep Early/Late terms in English.
- Keys added after commit 14dcbb85 by other agents are not covered.

## Ten-locale drafts of the finish-wave rows (build-6, 2026-10-14)

324 `ws.*` rows (finish-wave windows: variable load, productivity, FTP upload and host key, IFC 3D view, licence expiry, server sign-in, API description, translation review CSV, portfolio cash flow, raw views, and the reworded earlier rows) are machine drafts in es, fr, pt, ru, zh-CN, ja, hi, ar, bn and ur, under the comment `build-6 (2026-10-14)` at the end of each `app/src/i18n/<code>.js`. Eight rows that already had a draft were reworded in place. The key list is appended to `app/scripts/i18n-parity-keys.json` (now 2252 rows). Placeholders and glossary terms are checked per row by `test:i18n-parity-rows`; no locale joins `REVIEWED`, so A-03 lists every row as Draft. Reviewers: one native reader per locale. English and Indonesian sources are in `app/src/i18n/ws/*.js`.
