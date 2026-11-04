// GDS strings: Google Drive and Google Sheets (F188). Keys ws.gds.*, written as [en, id] pairs so the two tables cannot drift.
const S = {
  title: ['Google Drive and Sheets', 'Google Drive dan Sheets'],
  lead: ['Open schedules from your Google Drive, save versions back, and edit the activity table in Google Sheets with a review before anything changes.', 'Buka jadwal dari Google Drive, simpan versi kembali, dan ubah tabel aktivitas di Google Sheets dengan tinjauan sebelum ada yang berubah.'],
  no_config: ['Google is not set up on this build. An admin adds VITE_GOOGLE_CLIENT_ID (and VITE_GOOGLE_API_KEY for the file picker) to app/.env.local, then rebuilds.', 'Google belum diatur pada build ini. Admin menambahkan VITE_GOOGLE_CLIENT_ID (dan VITE_GOOGLE_API_KEY untuk pemilih berkas) ke app/.env.local, lalu build ulang.'],
  scope_note: ['Solvarium only sees the files you pick here or the files it creates (drive.file).', 'Solvarium hanya melihat berkas yang Anda pilih di sini atau yang dibuatnya (drive.file).'],
  connect: ['Connect Google', 'Hubungkan Google'], disconnect: ['Disconnect', 'Putuskan'], connected: ['Connected for this session', 'Terhubung untuk sesi ini'],
  g_drive: ['Google Drive', 'Google Drive'], g_sheets: ['Google Sheets', 'Google Sheets'],
  open: ['Open from Drive', 'Buka dari Drive'], open_tip: ['Pick a .xer, .xml, .xlsx, .json, .sm or .sprj file; it opens through the usual import preview.', 'Pilih berkas .xer, .xml, .xlsx, .json, .sm atau .sprj; berkas dibuka lewat pratinjau impor biasa.'],
  save: ['Save to Drive', 'Simpan ke Drive'], fmt: ['Format', 'Format'], fmt_xer: ['P6 XER', 'P6 XER'], fmt_xml: ['P6 XML', 'P6 XML'], fmt_msp: ['MS Project XML', 'MS Project XML'],
  overwrite: ['Replace the file saved last time', 'Ganti berkas yang disimpan terakhir kali'],
  saved: ['Saved {name} to Drive.', '{name} disimpan ke Drive.'],
  push: ['Send activities to a new Sheet', 'Kirim aktivitas ke Sheet baru'], pushed: ['Sheet created with {n} activities.', 'Sheet dibuat dengan {n} aktivitas.'],
  open_sheet: ['Open the Sheet', 'Buka Sheet'], sheet_id: ['Sheet id', 'Id Sheet'],
  pull: ['Read changes from the Sheet', 'Baca perubahan dari Sheet'],
  review: ['{n} changes to review', '{n} perubahan untuk ditinjau'], none: ['The Sheet matches the schedule.', 'Sheet sama dengan jadwal.'],
  unknown: ['Not in this schedule (skipped): {ids}', 'Tidak ada di jadwal ini (dilewati): {ids}'], bad: ['Duration is not a whole number of days (skipped): {ids}', 'Durasi bukan bilangan hari bulat (dilewati): {ids}'],
  f_name: ['Name', 'Nama'], f_dur: ['Duration', 'Durasi'], apply: ['Apply {n} changes', 'Terapkan {n} perubahan'], applied: ['Applied {n} changes from Google Sheets', 'Menerapkan {n} perubahan dari Google Sheets'],
  recent: ['Recent in Drive (this browser). Disconnect clears the list.', 'Terakhir di Drive (browser ini). Putuskan menghapus daftar.'],
  needs_schedule: ['Open a schedule first.', 'Buka jadwal dulu.'], failed: ['Google: {msg}', 'Google: {msg}'], working: ['Working...', 'Memproses...'],
};
const en = {}, id = {};
for (const [k, [e, i]] of Object.entries(S)) { en['ws.gds.' + k] = e; id['ws.gds.' + k] = i; }
export default { en, id };
