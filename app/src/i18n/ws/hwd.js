// Wave D (help-wave-D): strings of the script properties / Scripts window, Print setup, Portfolio properties, group work, access rights and web login. English and Indonesian.
const S = {
  // scripts
  'tab': ['Scripts', 'Skrip'], 'props': ['Script properties', 'Properti skrip'], 'props_none': ['Select or create a script to edit its properties.', 'Pilih atau buat skrip untuk mengubah propertinya.'],
  'code': ['Code', 'Kode'], 'group': ['Group', 'Grup'], 'url': ['Reference (URL)', 'Referensi (URL)'], 'notes': ['Notes', 'Catatan'], 'code_clash': ['This code is used by another script.', 'Kode ini dipakai skrip lain.'],
  'after_perf': ['Execute after transferring performance data', 'Jalankan setelah transfer data kinerja'], 'after_cost': ['Execute after cost calculation', 'Jalankan setelah perhitungan biaya'], 'after_sched': ['Execute after scheduling', 'Jalankan setelah penjadwalan'],
  'hook_note': ['Runs on the Level and Optimize result, and after a performance input is applied. The cost trigger runs from the Run hooks button; the app has no separate cost calculation step. A hook that stops on an error leaves the project as it was.', 'Berjalan pada hasil Level dan Optimize, dan setelah input kinerja diterapkan. Pemicu biaya berjalan dari tombol Run hooks; aplikasi tidak punya langkah hitung biaya terpisah. Hook yang berhenti karena kesalahan membiarkan proyek apa adanya.'],
  'hook_user': ['Only project scripts can run as hooks. Share this script with the project first.', 'Hanya skrip proyek yang dapat berjalan sebagai hook. Bagikan skrip ini ke proyek terlebih dahulu.'],
  'file': ['File', 'Berkas'], 'load': ['Load from file', 'Muat dari berkas'], 'insert': ['Insert from file', 'Sisipkan dari berkas'], 'saveas': ['Save as', 'Simpan sebagai'],
  'admin_only': ['Changing a project script needs the admin role.', 'Mengubah skrip proyek perlu peran admin.'],
  'scripts': ['Scripts', 'Skrip'], 'all': ['All groups', 'Semua grup'], 'exec_group': ['Execute group', 'Jalankan grup'], 'exec_sel': ['Execute selected ({n})', 'Jalankan terpilih ({n})'],
  'put_name': ['Group name', 'Nama grup'], 'put': ['Put into group', 'Masukkan ke grup'], 'name': ['Name', 'Nama'], 'hooks': ['Runs after', 'Dijalankan setelah'], 'pick': ['Select {name}', 'Pilih {name}'],
  'short_perf': ['perf', 'kinerja'], 'short_cost': ['cost', 'biaya'], 'short_sched': ['sched', 'jadwal'],
  'out': ['{n} script(s) ran, exit {x}.', '{n} skrip dijalankan, keluar {x}.'],
  'history': ['Script history (this session)', 'Riwayat skrip (sesi ini)'], 'time': ['Time', 'Waktu'], 'script': ['Script', 'Skrip'], 'exit': ['Exit', 'Keluar'], 'repeat': ['Repeat', 'Ulangi'],
  'hist_none': ['No script has run in this session.', 'Belum ada skrip yang dijalankan di sesi ini.'],
  'filelist': ['Script library as a file list', 'Pustaka skrip sebagai daftar berkas'],
  'filelist_note': ['A text list of script name and file path. Loading reads the .lst list together with the script files you select (the browser cannot open a path by itself).', 'Daftar teks nama skrip dan jalur berkas. Memuat membaca daftar .lst bersama berkas skrip yang Anda pilih (peramban tidak dapat membuka jalur sendiri).'],
  'fl_save': ['Save library list', 'Simpan daftar pustaka'], 'fl_load': ['Load from file list', 'Muat dari daftar berkas'],
  'fl_miss': ['Not found among the chosen files: {list}', 'Tidak ada di antara berkas terpilih: {list}'], 'fl_nolist': ['choose the .lst list too', 'pilih juga daftar .lst'],
  'run_hooks': ['Run hooks', 'Jalankan hook'],
};
const en = {}, id = {};
for (const [k, [e, i]] of Object.entries(S)) { en['ws.hwd.' + k] = e; id['ws.hwd.' + k] = i; }
export default { en, id };
