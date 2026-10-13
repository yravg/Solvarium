// Action > Script submenu and the Execute script window F100 (board S-05): strings in English and Indonesian. Bundled (the menu bar needs the menu labels before any window opens).
const S = {
  // menu
  'm_script': ['Script', 'Skrip'],
  'm_new': ['New script', 'Skrip baru'], 'n_new': ['opens the Script editor with an empty script', 'membuka editor skrip dengan skrip kosong'], 'n_new_off': ['needs planner', 'perlu peran planner'],
  'm_file': ['Execute script from file...', 'Jalankan skrip dari berkas...'], 'n_file': ['choose a .spd / .txt file on this computer', 'pilih berkas .spd / .txt di komputer ini'],
  'n_file_off': ['this browser cannot open a file picker', 'peramban ini tidak bisa membuka pemilih berkas'],
  'm_proj': ['Execute script from project...', 'Jalankan skrip dari proyek...'], 'n_proj': ['pick one from the library', 'pilih satu dari pustaka'],
  'n_proj_off': ['library is empty. New script creates the first one.', 'pustaka kosong. Skrip baru membuat yang pertama.'],
  'm_fav': ['Run favourite: {name}', 'Jalankan favorit: {name}'], 'm_fav0': ['Run favourite', 'Jalankan favorit'], 'n_fav': ['the script starred in the library', 'skrip yang diberi bintang di pustaka'],
  'n_fav_off': ['no favourite set. Star a script in the library.', 'belum ada favorit. Beri bintang pada skrip di pustaka.'], 'n_fav_role': ['needs {r}: the favourite changes the project', 'perlu peran {r}: favorit mengubah proyek'],
  'm_editor': ['Open Script editor', 'Buka editor skrip'],
  'a4_f10_why': ['F10 runs the favourite script from anywhere in the app (the same as Action > Script > Run favourite). Inside the Script editor it runs there. Off until a script is starred in the library.', 'F10 menjalankan skrip favorit dari mana saja di aplikasi (sama dengan Action > Script > Jalankan favorit). Di dalam editor skrip, F10 berjalan di sana. Mati sampai ada skrip yang diberi bintang di pustaka.'],
  // window
  'title_file': ['Execute script from file', 'Jalankan skrip dari berkas'], 'title_proj': ['Execute script from project', 'Jalankan skrip dari proyek'],
  'no_project': ['No project is open.', 'Tidak ada proyek yang terbuka.'],
  'choose': ['Choose file...', 'Pilih berkas...'], 'no_file': ['No file chosen', 'Belum ada berkas dipilih'], 'size_kb': ['{kb} KB', '{kb} KB'],
  'preview': ['Preview (read only)', 'Pratinjau (hanya baca)'],
  'mode_prop': ['Proposal first', 'Usulan dulu'], 'mode_now': ['Run now', 'Jalankan sekarang'], 'mode_label': ['When it runs', 'Saat dijalankan'],
  'mode_prop_note': ['The changes are shown before they are applied.', 'Perubahan ditampilkan sebelum diterapkan.'],
  'mode_now_note': ['The changes are applied at once, as one Undo step. A run that stops on an error applies nothing.', 'Perubahan langsung diterapkan, sebagai satu langkah Undo. Proses yang berhenti karena galat tidak menerapkan apa pun.'],
  'chk_all': ['{n} commands, all implemented.', '{n} perintah, semuanya sudah diimplementasikan.'],
  'chk_stop': ['{n} commands: {ok} are implemented, {bad} not ({list}). The run stops there.', '{n} perintah: {ok} sudah diimplementasikan, {bad} belum ({list}). Proses berhenti di situ.'],
  'chk_stub': ['{n} run a shortened version; the run says so.', '{n} dijalankan dalam versi singkat; proses menyebutkannya.'],
  'chk_empty': ['The script has no commands.', 'Skrip tidak memiliki perintah.'],
  'chk_unknown': ['{n} not in the command registry: the run stops at the first one.', '{n} tidak ada di registri perintah: proses berhenti pada yang pertama.'],
  'chk_problem': ['Line {line}: {msg}', 'Baris {line}: {msg}'],
  'needs': ['Needs {r}', 'Perlu {r}'],
  'run': ['Run', 'Jalankan'], 'open_editor': ['Open in editor', 'Buka di editor'], 'cancel': ['Cancel', 'Batal'],
  'set_fav': ['Set as favourite', 'Jadikan favorit'], 'unset_fav': ['Remove favourite', 'Hapus favorit'],
  'fav_set': ['Favourite set: {name}.', 'Favorit diatur: {name}.'], 'fav_clear': ['Favourite cleared.', 'Favorit dihapus.'],
  'run_off': ['Choose a file or a script first.', 'Pilih berkas atau skrip terlebih dahulu.'], 'run_role': ['needs {r}: your role is {me}', 'perlu {r}: peran Anda {me}'],
  'err_h': ['File not readable.', 'Berkas tidak dapat dibaca.'], 'err_large': ['It is larger than 256 KB.', 'Ukurannya lebih dari 256 KB.'], 'err_bin': ['It is not a text file.', 'Bukan berkas teks.'],
  'lib_hint': ['Scripts in the project library. Select one.', 'Skrip di pustaka proyek. Pilih satu.'], 'lib_table': ['Scripts in the library', 'Skrip di pustaka'],
  'c_fav': ['Favourite', 'Favorit'], 'c_script': ['Script', 'Skrip'], 'c_needs': ['Needs', 'Perlu'], 'c_last': ['Last run', 'Terakhir dijalankan'],
  'never': ['never', 'belum pernah'], 'last': ['{d}, exit {e}', '{d}, keluar {e}'],
  'sel': ['Selected: {name}, {kind}, {n} commands.', 'Dipilih: {name}, {kind}, {n} perintah.'], 'sel_none': ['No script selected.', 'Belum ada skrip dipilih.'],
  'k_writes': ['writes the project', 'menulis ke proyek'], 'k_reads': ['reads only', 'hanya membaca'],
  'empty': ['Library is empty. New script creates the first one.', 'Pustaka kosong. Skrip baru membuat yang pertama.'], 'new_btn': ['New script', 'Skrip baru'],
  'lock': ['Viewer: only scripts that need viewer can be run; the others show "needs planner". New script is off.', 'Viewer: hanya skrip yang perlu viewer yang bisa dijalankan; yang lain menampilkan "perlu planner". Skrip baru tidak tersedia.'],
};
const en = {}, id = {};
for (const [k, [e, i]] of Object.entries(S)) { en['ws.s5.' + k] = e; id['ws.s5.' + k] = i; }
export default { en, id };
