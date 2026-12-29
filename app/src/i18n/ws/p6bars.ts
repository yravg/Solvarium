// P6-style toolbars (workspace/logic/p6Toolbars.js): captions and button labels as [en, id] pairs; the key is ws.p6.<slug of the English text>, so one text is one row.
// Other locales fall back to English, as every shell table does (ws/index.js holds en and id).
import { p6Key } from '../../workspace/logic/p6Toolbars.js';

const ROWS = [
  ['Project', 'Proyek'], ['Assign', 'Tetapkan'], ['Edit', 'Ubah'], ['Layout', 'Tata letak'], ['Enterprise', 'Perusahaan'], ['Print', 'Cetak'], ['Action', 'Aksi'], ['Administrator', 'Administrator'],
  ['Bottom Layout', 'Tata letak bawah'], ['Dictionaries', 'Kamus'], ['Display', 'Tampilan'], ['Find', 'Cari'], ['Publish', 'Terbitkan'], ['Reports', 'Laporan'], ['Standard', 'Standar'], ['Tools', 'Alat'],
  ['Top Layout', 'Tata letak atas'], ['Move', 'Pindah'], ['Activity Critical Path', 'Critical Path aktivitas'], ['Check Schedule', 'Periksa jadwal'],
  ['Activities', 'Aktivitas'], ['Second Activities', 'Aktivitas kedua'], ['WBS', 'WBS'], ['Resource Assignments', 'Penugasan sumber daya'], ['Work Products and Documents', 'Produk kerja dan dokumen'], ['Expenses', 'Biaya lain'],
  ['Thresholds', 'Ambang batas'], ['Issues', 'Isu'], ['Risks', 'Risiko'], ['Assign Baselines...', 'Tetapkan baseline...'], ['Maintain Baselines...', 'Kelola baseline...'], ['Set Default Project...', 'Atur proyek default...'],
  ['Resources...', 'Sumber daya...'], ['Resources by Role...', 'Sumber daya menurut peran...'], ['Roles...', 'Peran...'], ['Activity Codes...', 'Kode aktivitas...'], ['Predecessors...', 'Predecessor...'], ['Successors...', 'Successor...'], ['Steps', 'Langkah'],
  ['Add', 'Tambah'], ['Delete', 'Hapus'], ['Cut', 'Potong'], ['Copy', 'Salin'], ['Paste', 'Tempel'], ['Dissolve', 'Larutkan'], ['Link Activities', 'Tautkan aktivitas'], ['Unlink Activities', 'Lepas tautan aktivitas'], ['Undo', 'Batalkan'],
  ['Fill Down', 'Isi ke bawah'], ['Select All', 'Pilih semua'], ['Spell Check', 'Periksa ejaan'], ['Private Documents...', 'Dokumen pribadi...'], ['Public Documents...', 'Dokumen publik...'], ['Discussion', 'Diskusi'], ['Send', 'Kirim'],
  ['Monitor Selected Thresholds', 'Pantau ambang batas terpilih'], ['New...', 'Baru...'], ['Open...', 'Buka...'], ['Save', 'Simpan'], ['Save as...', 'Simpan sebagai...'], ['Bars', 'Bar'], ['Columns', 'Kolom'], ['Time Scale', 'Skala waktu'], ['Filter By', 'Filter menurut'],
  ['Group and Sort by', 'Kelompokkan dan urutkan'], ['Line Numbers', 'Nomor baris'], ['Table Font and Row', 'Font dan baris tabel'], ['User Preferences...', 'Preferensi pengguna...'],
  ['Projects', 'Proyek'], ['Resources', 'Sumber daya'], ['Tracking', 'Pelacakan'], ['Enterprise Project Structure...', 'Struktur proyek perusahaan...'], ['Project Portfolios...', 'Portofolio proyek...'], ['OBS...', 'OBS...'],
  ['Print...', 'Cetak...'], ['Print Preview', 'Pratinjau cetak'], ['Page Setup...', 'Atur halaman...'], ['Print Setup...', 'Atur cetak...'],
  ['Import...', 'Impor...'], ['Export...', 'Ekspor...'], ['Send Project...', 'Kirim proyek...'], ['Check In...', 'Check in...'], ['Check Out...', 'Check out...'], ['Select Project Portfolio...', 'Pilih portofolio proyek...'], ['Work Offline', 'Kerja offline'],
  ['Users...', 'Pengguna...'], ['Security Profiles...', 'Profil keamanan...'], ['Admin Preferences...', 'Preferensi admin...'], ['Admin Categories...', 'Kategori admin...'], ['Currencies...', 'Mata uang...'], ['Financial Period Calendars', 'Kalender periode keuangan'],
  ['Details', 'Detail'], ['Activity Usage Spreadsheet', 'Lembar penggunaan aktivitas'], ['Activity Usage Profile', 'Profil penggunaan aktivitas'], ['Resource Usage Spreadsheet', 'Lembar penggunaan sumber daya'], ['Resource Usage Profile', 'Profil penggunaan sumber daya'],
  ['Trace Logic', 'Telusuri logika'], ['No Bottom Layout', 'Tanpa tata letak bawah'],
  ['Resource Codes...', 'Kode sumber daya...'], ['Project Codes...', 'Kode proyek...'], ['Role Codes...', 'Kode peran...'], ['Assignment Codes...', 'Kode penugasan...'], ['User Defined Fields...', 'Bidang buatan pengguna...'], ['Stored Image...', 'Gambar tersimpan...'],
  ['Calendars...', 'Kalender...'], ['Resource Shifts...', 'Shift sumber daya...'], ['Activity Step Templates...', 'Templat langkah aktivitas...'], ['Cost Accounts...', 'Akun biaya...'], ['Funding Sources...', 'Sumber pendanaan...'], ['Resource Curves...', 'Kurva sumber daya...'],
  ['Zoom In', 'Perbesar'], ['Zoom Out', 'Perkecil'], ['Zoom To Best Fit', 'Sesuaikan ukuran'], ['New Horizontal Tab Group', 'Grup tab horizontal baru'], ['Merge All Tab Groups', 'Gabungkan semua grup tab'], ['New Vertical Tab Group', 'Grup tab vertikal baru'],
  ['Enable Hints', 'Aktifkan petunjuk'], ['Expand All', 'Bentangkan semua'], ['Collapse All', 'Ciutkan semua'], ['Collapse To...', 'Ciutkan ke...'], ['Attachments', 'Lampiran'], ['Local Help...', 'Bantuan lokal...'], ["What's New...", 'Yang baru...'], ['Online Help...', 'Bantuan online...'],
  ['Find Next', 'Cari berikutnya'], ['Replace', 'Ganti'], ['Project Web Site...', 'Situs web proyek...'], ['Activity Layouts...', 'Tata letak aktivitas...'], ['Tracking Layouts...', 'Tata letak pelacakan...'],
  ['Run Reports', 'Jalankan laporan'], ['Run Batch Reports', 'Jalankan laporan batch'], ['Modify', 'Ubah'], ['Import', 'Impor'], ['Export', 'Ekspor'], ['Report Wizard...', 'Wizard laporan...'], ['Project Checker...', 'Pemeriksa proyek...'], ['Report Groups...', 'Grup laporan...'], ['Batch Reports...', 'Laporan batch...'],
  ['Close All', 'Tutup semua'], ['Commit Changes', 'Simpan perubahan'], ['Refresh Data', 'Muat ulang data'],
  ['Timescaled Logic', 'Logika berskala waktu'], ['Schedule ...', 'Jadwalkan ...'], ['Level Resources...', 'Ratakan sumber daya...'], ['Progress Spotlight', 'Sorotan progres'], ['Progress Line', 'Garis progres'], ['Update Progress...', 'Perbarui progres...'],
  ['Global Change...', 'Perubahan global...'], ['Apply Actuals...', 'Terapkan aktual...'], ['Top Down Estimation...', 'Estimasi top-down...'], ['Disable Auto-Reorganize', 'Matikan susun ulang otomatis'], ['Summarize', 'Ringkas'], ['Job Services...', 'Layanan pekerjaan...'],
  ['Store Period Performance', 'Simpan kinerja periode'], ['Monitor Thresholds...', 'Pantau ambang batas...'], ['Check Project Integrity...', 'Periksa integritas proyek...'], ['Recalculate Assignment Costs', 'Hitung ulang biaya penugasan'], ['Issue Navigator...', 'Navigator isu...'], ['Timesheets', 'Lembar waktu'],
  ['Table', 'Tabel'], ['Gantt Chart', 'Bagan Gantt'], ['Activity Network', 'Jaringan aktivitas'], ['Relationship Lines', 'Garis hubungan'], ['Chart View', 'Tampilan bagan'], ['Hide Left Column', 'Sembunyikan kolom kiri'], ['Hide Top Window', 'Sembunyikan jendela atas'],
  ['Arrange Children', 'Atur anak'], ['Align Children', 'Ratakan anak'], ['Chart Box Template', 'Templat kotak bagan'],
  ['Move Up', 'Naikkan'], ['Move Down', 'Turunkan'], ['Move Left', 'Geser kiri'], ['Move Right', 'Geser kanan'],
  ['Backward Resource Driven Critical Path', 'Critical Path berbasis sumber daya mundur'], ['Increase Maximum Multiple Critical Path Count', 'Tambah jumlah maksimum Critical Path'], ['Maximum Multiple Critical Path Count', 'Jumlah maksimum Critical Path'],
  ['Decrease Maximum Multiple Critical Path Count', 'Kurangi jumlah maksimum Critical Path'], ['Select Maximum Multiple Critical Path Count', 'Pilih jumlah maksimum Critical Path'], ['Enable Group and Sort', 'Aktifkan kelompok dan urutan'],
  ['Backward Activity Critical Path', 'Critical Path aktivitas mundur'], ['Forward Activity Critical Path', 'Critical Path aktivitas maju'],
  ['Schedule Check Settings', 'Pengaturan pemeriksaan jadwal'], ['Relationship Types', 'Jenis hubungan'], ['Logic', 'Logika'], ['Negative Lags', 'Lag negatif'], ['Positive Lags', 'Lag positif'], ['Long Lags', 'Lag panjang'], ['Hard Constraints', 'Batasan keras'], ['Soft Constraints', 'Batasan lunak'],
  ['Large Float', 'Float besar'], ['Negative Float', 'Float negatif'], ['Large Durations', 'Durasi besar'],
  ['Invalid Progress Dates - Incomplete activities before the data date', 'Tanggal progres tidak valid - aktivitas belum selesai sebelum data date'], ['Invalid Progress Dates - Activities with actual dates after the data date', 'Tanggal progres tidak valid - aktivitas dengan tanggal aktual setelah data date'],
  ['Resource / Cost - Activities that do not have an expense or a resource assigned', 'Sumber daya / biaya - aktivitas tanpa biaya atau sumber daya'], ['Late Activities - Activities scheduled to finish later than the project baseline', 'Aktivitas terlambat - dijadwalkan selesai setelah baseline proyek'],
  ['Activities Missing Baseline', 'Aktivitas tanpa Baseline'], ['Out of Sequence Activities', 'Aktivitas di luar urutan'],
];
const OTHER = {
  'ws.rb.p6_na': ['Not available yet', 'Belum tersedia'],
  'ws.rb.p6_no_window': ['Open a window first', 'Buka jendela dulu'],
};
const pick = (i: 0 | 1) => Object.assign({}, ...ROWS.map(r => ({ [p6Key(r[0])]: r[i] })), ...Object.entries(OTHER).map(([k, v]) => ({ [k]: v[i] })));
export default { en: pick(0), id: pick(1) };
