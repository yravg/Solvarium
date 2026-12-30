// PlanLab parity tab (F90) strings, English and Indonesian. The row texts (titles, open gaps, reasons) are written once beside the data in
// workspace/logic/planlabFeatures.js and registered here; the rest is the tab chrome and the five runners (planlabRunners.js).
import { FEATURES, AREA_LABELS } from '../../workspace/logic/planlabFeatures.ts';

const S = {
  'ws.plp.title': ['PlanLab parity', 'Kesetaraan PlanLab'],
  'ws.plp.intro': ['Every PlanLab feature we know of, and where Solvarium stands: what exists, what is partly built, what is missing, and what was added with this tab.',
    'Setiap fitur PlanLab yang kami ketahui, dan posisi Solvarium: yang sudah ada, yang baru sebagian, yang belum ada, dan yang ditambahkan bersama tab ini.'],
  'ws.plp.col_status': ['Status', 'Status'], 'ws.plp.col_feature': ['Feature', 'Fitur'], 'ws.plp.col_code': ['Code', 'Kode'], 'ws.plp.col_effort': ['Effort · value', 'Upaya · nilai'], 'ws.plp.col_actions': ['Actions', 'Tindakan'],
  'ws.plp.all': ['All', 'Semua'], 'ws.plp.filter': ['Filter by status', 'Saring menurut status'], 'ws.plp.total': ['features', 'fitur'],
  'ws.plp.open': ['Open', 'Buka'], 'ws.plp.open_t': ['Open the screen that holds this feature', 'Buka layar yang memuat fitur ini'],
  'ws.plp.try': ['Try it', 'Coba'], 'ws.plp.hide': ['Hide', 'Sembunyikan'], 'ws.plp.run': ['Run', 'Jalankan'], 'ws.plp.running': ['Running...', 'Menjalankan...'],
  'ws.plp.gap': ['Still open', 'Masih terbuka'], 'ws.plp.why': ['Why it matters', 'Mengapa penting'], 'ws.plp.effort': ['Effort', 'Upaya'], 'ws.plp.value': ['Value', 'Nilai'],
  'ws.plp.prd': ['Plan row', 'Baris rencana'], 'ws.plp.evidence': ['Evidence', 'Bukti'], 'ws.plp.suite': ['Test', 'Uji'],
  'ws.plp.e.S': ['Small', 'Kecil'], 'ws.plp.e.M': ['Medium', 'Sedang'], 'ws.plp.e.L': ['Large', 'Besar'],
  'ws.plp.val.1': ['Nice to have', 'Baik untuk dimiliki'], 'ws.plp.val.2': ['Useful', 'Berguna'], 'ws.plp.val.3': ['Buyers ask first', 'Pembeli menanyakan lebih dulu'],
  'ws.plp.backlog': ['Backlog of missing features', 'Daftar tunggu fitur yang belum ada'], 'ws.plp.backlog_note': ['High value first, then small effort.', 'Nilai tinggi dulu, lalu upaya kecil.'],
  'ws.plp.none': ['No feature matches this filter.', 'Tidak ada fitur yang cocok dengan saringan ini.'],
  'ws.plp.day_grid': ['These runs read the day-grid schedule on screen. A Spider project keeps its minute CPM on the Gantt and Dashboard; nothing here edits the schedule.',
    'Proses ini membaca jadwal grid-hari di layar. Proyek Spider menyimpan CPM menitnya di Gantt dan Dasbor; tidak ada yang mengubah jadwal di sini.'],
  'ws.plp.yes': ['Yes', 'Ya'], 'ws.plp.no': ['No', 'Tidak'], 'ws.plp.none_act': ['No open activity', 'Tidak ada aktivitas terbuka'],
  'ws.plp.table': ['Features by area', 'Fitur menurut bidang'], 'ws.plp.result': ['Result', 'Hasil'],

  // errors and cell values of the runners
  'ws.plp.err.unknown_act': ['That activity is not in the schedule.', 'Aktivitas itu tidak ada di jadwal.'],
  'ws.plp.err.bad_days': ['Enter a number of days, zero or more.', 'Masukkan jumlah hari, nol atau lebih.'],
  'ws.plp.err.started': ['This activity has started or finished; its start can no longer be held back.', 'Aktivitas ini sudah mulai atau selesai; awalnya tidak bisa ditahan lagi.'],
  'ws.plp.err.no_cpm': ['The schedule does not solve; fix its logic first.', 'Jadwal tidak dapat dihitung; perbaiki logikanya lebih dulu.'],
  'ws.plp.err.cant_delay': ['This activity has no free constraint slot to hold its start back.', 'Aktivitas ini tidak punya slot kendala bebas untuk menahan awalnya.'],
  'ws.plp.err.bad_today': ['The review day cannot be before the data date.', 'Hari tinjauan tidak boleh sebelum tanggal data.'],
  'ws.plp.err.bad_factor': ['A second shift must raise the output above 1 times.', 'Shift kedua harus menaikkan keluaran di atas 1 kali.'],
  'ws.plp.err.bad_premium': ['The premium cannot be negative.', 'Premi tidak boleh negatif.'],
  'ws.plp.err.too_big': ['This search re-levels the plan hundreds of times; it is limited to 300 activities.', 'Pencarian ini meratakan ulang rencana ratusan kali; dibatasi 300 aktivitas.'],
  'ws.plp.err.no_plan': ['No resource-feasible plan was found.', 'Rencana yang layak sumber daya tidak ditemukan.'],
  'ws.plp.v.project': ['Project data', 'Data proyek'], 'ws.plp.v.running': ['Running', 'Berjalan'], 'ws.plp.v.latestart': ['Should have started', 'Seharusnya sudah mulai'],
  'ws.plp.v.fresh': ['Fresh', 'Segar'], 'ws.plp.v.stale': ['Stale', 'Usang'], 'ws.plp.v.overdue': ['Overdue', 'Terlambat'], 'ws.plp.v.late': ['No report', 'Tanpa laporan'],
  'ws.plp.v.time_only': ['Time only', 'Hanya waktu'], 'ws.plp.v.weighted': ['With mobilisation', 'Dengan mobilisasi'],

  // decision-delay
  'ws.plp.r.decision-delay.about': ['Pick an activity and a delay. The table shows the finish and cost if its start is held back by a quarter, half, all and twice that many working days, and whether the float absorbs it.',
    'Pilih aktivitas dan penundaan. Tabel menunjukkan selesai dan biaya jika awalnya ditahan seperempat, setengah, seluruh dan dua kali jumlah hari kerja itu, serta apakah float menyerapnya.'],
  'ws.plp.r.decision-delay.in_act': ['Activity', 'Aktivitas'], 'ws.plp.r.decision-delay.in_days': ['Delay (working days)', 'Penundaan (hari kerja)'],
  'ws.plp.r.decision-delay.c_delay': ['Delay', 'Tunda'], 'ws.plp.r.decision-delay.c_dFinishWd': ['Finish moves (wd)', 'Selesai bergeser (hk)'],
  'ws.plp.r.decision-delay.c_dCost': ['Cost change', 'Perubahan biaya'], 'ws.plp.r.decision-delay.c_absorbed': ['Absorbed by float', 'Diserap float'],
  'ws.plp.r.decision-delay.k_float': ['Float (wd)', 'Float (hk)'], 'ws.plp.r.decision-delay.k_latest': ['Latest start day', 'Hari mulai paling lambat'],

  // reporting-age
  'ws.plp.r.reporting-age.about': ['How old is the status you are reading? Set how many days after the data date you review, and how many days count as stale.',
    'Seberapa tua status yang Anda baca? Tentukan berapa hari setelah tanggal data Anda meninjau, dan berapa hari dianggap usang.'],
  'ws.plp.r.reporting-age.in_days': ['Review this many days after the data date', 'Tinjau sekian hari setelah tanggal data'], 'ws.plp.r.reporting-age.in_stale': ['Stale after (days)', 'Usang setelah (hari)'],
  'ws.plp.r.reporting-age.c_scope': ['Scope', 'Lingkup'], 'ws.plp.r.reporting-age.c_what': ['What', 'Apa'], 'ws.plp.r.reporting-age.c_asOf': ['As of day', 'Per hari'],
  'ws.plp.r.reporting-age.c_age': ['Days old / late', 'Hari usia / terlambat'], 'ws.plp.r.reporting-age.c_state': ['State', 'Status'],
  'ws.plp.r.reporting-age.k_stale': ['Stale running activities', 'Aktivitas berjalan yang usang'], 'ws.plp.r.reporting-age.k_late': ['Should have started', 'Seharusnya sudah mulai'],

  // scenario-rank
  'ws.plp.r.scenario-rank.about': ['Ranks the schedule on screen and the saved scenarios on finish and cost. Each measure is scaled from best to worst across the list, then weighted. Lower is better.',
    'Memeringkat jadwal di layar dan skenario tersimpan menurut selesai dan biaya. Tiap ukuran diskalakan dari terbaik ke terburuk dalam daftar, lalu diberi bobot. Lebih rendah lebih baik.'],
  'ws.plp.r.scenario-rank.in_wFinish': ['Weight of finish', 'Bobot selesai'], 'ws.plp.r.scenario-rank.in_wCost': ['Weight of cost', 'Bobot biaya'],
  'ws.plp.r.scenario-rank.c_rank': ['Rank', 'Peringkat'], 'ws.plp.r.scenario-rank.c_name': ['Scenario', 'Skenario'], 'ws.plp.r.scenario-rank.c_finish': ['Finish (day)', 'Selesai (hari)'],
  'ws.plp.r.scenario-rank.c_cost': ['Cost', 'Biaya'], 'ws.plp.r.scenario-rank.c_delta': ['Finish vs first', 'Selesai vs pertama'], 'ws.plp.r.scenario-rank.c_costDelta': ['Cost vs first', 'Biaya vs pertama'],
  'ws.plp.r.scenario-rank.c_score': ['Score', 'Skor'], 'ws.plp.r.scenario-rank.k_best': ['Best', 'Terbaik'], 'ws.plp.r.scenario-rank.k_count': ['Scenarios ranked', 'Skenario diperingkat'],

  // shift-advisor
  'ws.plp.r.shift-advisor.about': ['For each critical activity, what a second shift buys: the duration falls by the output factor, the crew costs the premium on its daily rate, and the saving is the time cost and penalty avoided.',
    'Untuk tiap aktivitas kritis, apa yang dibeli shift kedua: durasi turun sesuai faktor keluaran, regu dikenai premi atas tarif hariannya, dan penghematan adalah biaya waktu dan denda yang dihindari.'],
  'ws.plp.r.shift-advisor.in_factor': ['Output factor (2 = twice)', 'Faktor keluaran (2 = dua kali)'], 'ws.plp.r.shift-advisor.in_premium': ['Shift premium (0.5 = +50 %)', 'Premi shift (0,5 = +50 %)'],
  'ws.plp.r.shift-advisor.c_id': ['ID', 'ID'], 'ws.plp.r.shift-advisor.c_name': ['Activity', 'Aktivitas'], 'ws.plp.r.shift-advisor.c_dur': ['Days now', 'Hari kini'],
  'ws.plp.r.shift-advisor.c_newDur': ['Days with shift', 'Hari dengan shift'], 'ws.plp.r.shift-advisor.c_gainWd': ['Finish gain (wd)', 'Selesai maju (hk)'],
  'ws.plp.r.shift-advisor.c_extraCost': ['Extra cost', 'Biaya tambahan'], 'ws.plp.r.shift-advisor.c_saving': ['Saving', 'Penghematan'], 'ws.plp.r.shift-advisor.c_net': ['Net benefit', 'Manfaat bersih'],
  'ws.plp.r.shift-advisor.k_gain': ['Best finish gain (wd)', 'Selesai maju terbaik (hk)'], 'ws.plp.r.shift-advisor.k_net': ['Best net benefit', 'Manfaat bersih terbaik'],

  // mobilisation-cost
  'ws.plp.r.mobilisation-cost.about': ['Every time a resource restarts after a gap, it costs a mobilisation. This searches for a plan that trades a little time against fewer restarts, and shows it beside the time-only plan.',
    'Setiap kali sumber daya mulai lagi setelah jeda, ada biaya mobilisasi. Ini mencari rencana yang menukar sedikit waktu dengan lebih sedikit mulai ulang, dan menampilkannya di samping rencana hanya-waktu.'],
  'ws.plp.r.mobilisation-cost.in_weight': ['Days one restart is worth', 'Hari yang setara satu mulai ulang'], 'ws.plp.r.mobilisation-cost.in_gap': ['Idle days that count as a gap', 'Hari menganggur yang dihitung jeda'],
  'ws.plp.r.mobilisation-cost.c_plan': ['Plan', 'Rencana'], 'ws.plp.r.mobilisation-cost.c_makespan': ['Finish (day)', 'Selesai (hari)'], 'ws.plp.r.mobilisation-cost.c_events': ['Restarts', 'Mulai ulang'],
  'ws.plp.r.mobilisation-cost.c_score': ['Score (days)', 'Skor (hari)'], 'ws.plp.r.mobilisation-cost.k_saved': ['Restarts saved', 'Mulai ulang dihemat'], 'ws.plp.r.mobilisation-cost.k_days': ['Days added', 'Hari bertambah'],
  // ALICE parity (docs/roadmap/alice-parity.md)
  'ws.plp.r.alice-ranked.about': ['Objectives in a ranked order, as in ALICE: the first decides, the next only breaks ties. Shows each term for the plain rule plan and for the ranked search, within the run time.',
    'Objektif dalam urutan peringkat, seperti ALICE: yang pertama menentukan, berikutnya hanya pemecah seri. Menampilkan tiap suku untuk rencana aturan biasa dan hasil pencarian berperingkat, dalam batas waktu.'],
  'ws.plp.r.alice-ranked.in_preset': ['Preset (0 ALICE Default, 1 Duration, 2 Resources, 3 Cost)', 'Preset (0 ALICE Default, 1 Durasi, 2 Sumber daya, 3 Biaya)'], 'ws.plp.r.alice-ranked.in_seconds': ['Max run time (s)', 'Waktu proses maks (dtk)'],
  'ws.plp.r.alice-ranked.c_rank': ['Rank', 'Peringkat'], 'ws.plp.r.alice-ranked.c_term': ['Objective', 'Objektif'], 'ws.plp.r.alice-ranked.c_rule': ['Rule plan', 'Rencana aturan'], 'ws.plp.r.alice-ranked.c_ranked': ['Ranked search', 'Pencarian berperingkat'],
  'ws.plp.r.alice-ranked.k_preset': ['Preset', 'Preset'], 'ws.plp.r.alice-ranked.k_tried': ['Plans tried', 'Rencana dicoba'],
  'ws.plp.v.obj_late': ['Constraint tardiness (days)', 'Keterlambatan batasan (hari)'], 'ws.plp.v.obj_makespan': ['Project duration (days)', 'Durasi proyek (hari)'], 'ws.plp.v.obj_crews': ['Number of crews', 'Jumlah regu'],
  'ws.plp.v.obj_milestones': ['End milestones', 'Milestone akhir'], 'ws.plp.v.obj_compact': ['Compactness (group spans, days)', 'Kerapatan (rentang grup, hari)'], 'ws.plp.v.obj_idle': ['Idle unit-days', 'Unit-hari menganggur'],
  'ws.plp.v.obj_peak': ['Peak use', 'Puncak pemakaian'], 'ws.plp.v.obj_cost': ['Cost', 'Biaya'], 'ws.plp.v.obj_mobil': ['Restarts', 'Mulai ulang'],
  'ws.plp.r.alice-crews.about': ['ALICE trickle down: with unlimited crews the plan is the CPM plan; this lowers each crew type to the fewest units that still finish by the target (CPM finish plus the slack).',
    'Trickle down ALICE: dengan regu tak terbatas rencananya sama dengan CPM; ini menurunkan tiap jenis regu ke jumlah paling sedikit yang masih selesai sesuai target (selesai CPM ditambah kelonggaran).'],
  'ws.plp.r.alice-crews.in_slack': ['Days allowed after the CPM finish', 'Hari yang diizinkan setelah selesai CPM'],
  'ws.plp.r.alice-crews.c_id': ['ID', 'ID'], 'ws.plp.r.alice-crews.c_name': ['Resource', 'Sumber daya'], 'ws.plp.r.alice-crews.c_now': ['Units now', 'Unit sekarang'], 'ws.plp.r.alice-crews.c_min': ['Fewest units', 'Unit paling sedikit'], 'ws.plp.r.alice-crews.c_saved': ['Units saved', 'Unit dihemat'],
  'ws.plp.r.alice-crews.k_target': ['Target finish (wd)', 'Target selesai (hk)'], 'ws.plp.r.alice-crews.k_saved': ['Units saved', 'Unit dihemat'],
  'ws.plp.r.alice-cost.about': ['Per resource of the levelled plan: unit-days in use, direct cost (use x day rate), idle cost (held but unused, as in the cost total) and utilization.',
    'Per sumber daya dari rencana yang diratakan: unit-hari terpakai, biaya langsung (pakai x tarif harian), biaya menganggur (dipegang tapi tak dipakai, seperti di total biaya) dan utilisasi.'],
  'ws.plp.r.alice-cost.c_id': ['ID', 'ID'], 'ws.plp.r.alice-cost.c_kind': ['Kind', 'Jenis'], 'ws.plp.r.alice-cost.c_busy': ['Unit-days used', 'Unit-hari terpakai'], 'ws.plp.r.alice-cost.c_direct': ['Direct cost', 'Biaya langsung'],
  'ws.plp.r.alice-cost.c_idle': ['Idle cost', 'Biaya menganggur'], 'ws.plp.r.alice-cost.c_util': ['Utilization %', 'Utilisasi %'], 'ws.plp.r.alice-cost.k_direct': ['Direct cost', 'Biaya langsung'], 'ws.plp.r.alice-cost.k_idle': ['Idle cost', 'Biaya menganggur'],
  'ws.plp.v.kind_crew': ['Crew', 'Regu'], 'ws.plp.v.kind_equipment': ['Equipment', 'Alat'], 'ws.plp.v.kind_crane': ['Crane', 'Derek'], 'ws.plp.v.kind_material': ['Material', 'Material'],
  'ws.plp.err.no_adjacency': ['No adjacency groups on this schedule yet. Draw them in the Recipes window, or open a Recipe Matrix that has them.', 'Belum ada grup kedekatan di jadwal ini. Gambar di jendela Resep, atau buka Recipe Matrix yang memilikinya.'],
  'ws.plp.err.no_alice': ['This needs a schedule opened from an ALICE Recipe Matrix (materials come from its Resource pool).', 'Ini butuh jadwal yang dibuka dari ALICE Recipe Matrix (material dari Resource pool-nya).'],
  'ws.plp.v.infeasible': ['infeasible', 'tidak layak'], 'ws.plp.v.none': ['none yet', 'belum ada'], 'ws.plp.v.no_too_long': ['No continuous operation is longer than its working day.', 'Tidak ada operasi kontinu yang lebih panjang dari hari kerjanya.'], 'ws.plp.v.over_stock': ['Held at once / stock', 'Dipegang bersamaan / stok'], 'ws.plp.v.consumed': ['Consumed (cost in last column)', 'Terpakai (biaya di kolom terakhir)'],
  'ws.plp.r.alice-adjacency.about': ['ALICE adjacency: an element may start only when it is a starting point or a linked neighbour is completed. Tries opening orders from the starting points and keeps the earliest finish.',
    'Kedekatan ALICE: elemen boleh mulai hanya bila titik awal atau tetangga terhubung sudah selesai. Mencoba urutan pembukaan dari titik awal dan menyimpan selesai paling awal.'],
  'ws.plp.r.alice-adjacency.in_tries': ['Orders to try', 'Urutan yang dicoba'], 'ws.plp.r.alice-adjacency.c_group': ['Group', 'Grup'], 'ws.plp.r.alice-adjacency.c_element': ['Element', 'Elemen'], 'ws.plp.r.alice-adjacency.c_opener': ['Opened after', 'Dibuka setelah'],
  'ws.plp.r.alice-adjacency.c_problem': ['Problem', 'Masalah'], 'ws.plp.r.alice-adjacency.k_finish': ['Finish (wd)', 'Selesai (hk)'], 'ws.plp.r.alice-adjacency.k_tried': ['Orders tried', 'Urutan dicoba'], 'ws.plp.r.alice-adjacency.k_state': ['State', 'Status'],
  'ws.plp.r.alice-materials.about': ['Reusable materials (formwork) are held from the operation that requires them to the one that supplies them back; the stock caps what is held at once. Consumables are totalled with their cost.',
    'Material pakai ulang (bekisting) dipegang dari operasi yang membutuhkannya sampai operasi yang mengembalikannya; stok membatasi yang dipegang bersamaan. Habis pakai dijumlahkan dengan biayanya.'],
  'ws.plp.r.alice-materials.c_material': ['Material', 'Material'], 'ws.plp.r.alice-materials.c_what': ['What', 'Apa'], 'ws.plp.r.alice-materials.c_value': ['Value', 'Nilai'], 'ws.plp.r.alice-materials.c_day': ['Day / cost', 'Hari / biaya'],
  'ws.plp.r.alice-materials.k_over': ['Stock overruns', 'Kelebihan stok'], 'ws.plp.r.alice-materials.k_finish': ['Finish within stock (wd)', 'Selesai dalam stok (hk)'],
  'ws.plp.r.alice-continuity.about': ['Operations marked continuous whose hours do not fit in one working day of their calendar (ALICE shows a yellow dot). Put them on a longer workweek or split them.',
    'Operasi bertanda kontinu yang jamnya tidak muat dalam satu hari kerja kalendernya (ALICE menampilkan titik kuning). Pindahkan ke minggu kerja lebih panjang atau pecah.'],
  'ws.plp.r.alice-continuity.c_id': ['ID', 'ID'], 'ws.plp.r.alice-continuity.c_message': ['Warning', 'Peringatan'], 'ws.plp.r.alice-continuity.k_count': ['Warnings', 'Peringatan'],
};

const en: Record<string, any> = {}, id: Record<string, any> = {};
for (const [k, [e, i]] of Object.entries(S)) { en[k] = e; id[k] = i; }
for (const f of FEATURES as any[]) {
  en['ws.plp.t.' + f.id] = f.title; id['ws.plp.t.' + f.id] = f.titleId;
  if (f.gap) { en['ws.plp.g.' + f.id] = f.gap; id['ws.plp.g.' + f.id] = f.gapId; }
  if (f.why) { en['ws.plp.w.' + f.id] = f.why; id['ws.plp.w.' + f.id] = f.whyId; }
}
for (const [a, [e, i]] of Object.entries(AREA_LABELS)) { en['ws.plp.a.' + a] = e; id['ws.plp.a.' + a] = i; }
for (const [st, e, i] of [['existing', 'Existing', 'Sudah ada'], ['partial', 'Partial', 'Sebagian'], ['missing', 'Missing', 'Belum ada'], ['added', 'Added now', 'Baru ditambahkan']]) { en['ws.plp.s.' + st] = e; id['ws.plp.s.' + st] = i; }

export default { en, id };
