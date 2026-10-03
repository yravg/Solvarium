// Workspace strings of cluster c11 (F30 F35 F71 F74 F75): English source + Indonesian (both carry exactly the same keys; scripts/test-workspace.mjs).
// Window strings: ws.c11.<screen>_<slug>. Hover tips: ws.tip.<slug of the data-testid>; a trailing "_part" is dropped until a string matches, so one tip
// covers a family of controls (ws.tip.f35_fam serves f35-fam-PROJ). A tip says what the control is and its shortcut. Written as [en, id] pairs so the tables cannot drift.
// Report lines the logic modules produce (log lines, warnings with ids, command descriptions) stay in English: they quote the script and the file.
const W = {
  copied: ['Copied', 'Disalin'], copy_failed: ['Copy failed (clipboard not available)', 'Gagal menyalin (papan klip tidak tersedia)'], no_tip: ['No help for this control', 'Tidak ada bantuan untuk kontrol ini'],
  ctx_tip: ['What is this?', 'Apa ini?'], ctx_copy: ['Copy text', 'Salin teks'], ctx_reset: ['Reset filters', 'Atur ulang filter'], ctx_open: ['Open details', 'Buka rincian'],
  ctx_copyname: ['Copy name', 'Salin nama'], ctx_toscript: ['Add to script', 'Tambah ke skrip'], ctx_onlyfam: ['Show only this family', 'Tampilkan keluarga ini saja'], ctx_clear: ['Clear', 'Kosongkan'], ctx_copyrow: ['Copy row', 'Salin baris'],

  // ---- F35 Command registry
  f35_title: ['Command registry', 'Registri perintah'], f35_sub: ['{n} script commands: status, role, policy and audit', '{n} perintah skrip: status, peran, kebijakan dan audit'],
  f35_n_impl: ['{n} run from a script', '{n} berjalan dari skrip'], f35_all: ['All', 'Semua'],
  f35_st_implemented: ['Implemented', 'Terimplementasi'], f35_st_stub: ['Stub', 'Rintisan'], f35_st_unsupported: ['Unsupported', 'Tidak didukung'],
  f35_search: ['Search command or description', 'Cari perintah atau deskripsi'], f35_group: ['Group', 'Grup'], f35_all_groups: ['All groups', 'Semua grup'],
  f35_priority: ['The {n} priority commands', '{n} perintah prioritas'], f35_shown: ['{n} of {m} shown', '{n} dari {m} ditampilkan'],
  f35_c_cmd: ['Command', 'Perintah'], f35_c_family: ['Family', 'Keluarga'], f35_c_status: ['Status', 'Status'], f35_c_role: ['Role', 'Peran'], f35_c_effect: ['Effect', 'Efek'],
  f35_p21: ['priority', 'prioritas'], f35_more: ['Show {n} more', 'Tampilkan {n} lagi'], f35_detail: ['Command detail', 'Rincian perintah'],
  f35_d_meta: ['Family {family} · {group} · needs {role} · effect {effect}', 'Keluarga {family} · {group} · butuh {role} · efek {effect}'], f35_d_audited: ['audited', 'diaudit'],
  f35_d_noui: ['none (script only)', 'tidak ada (hanya skrip)'], f35_d_ui: ['Screen with the same job', 'Layar dengan fungsi yang sama'], f35_d_noparams: ['No arguments', 'Tanpa argumen'], f35_d_toscript: ['Add to script', 'Tambah ke skrip'], f35_d_copy: ['Copy signature', 'Salin tanda tangan'],
  f35_policy: ['Policy', 'Kebijakan'], f35_role: ['Role', 'Peran'], f35_state: ['Project state', 'Status proyek'], f35_hidden: ['Hidden activities', 'Aktivitas tersembunyi'],
  f35_role_viewer: ['Viewer', 'Pemirsa'], f35_role_planner: ['Planner', 'Perencana'], f35_role_admin: ['Admin', 'Admin'],
  f35_state_active: ['Active', 'Aktif'], f35_state_readonly: ['Read-only', 'Hanya baca'], f35_state_archived: ['Archived', 'Diarsipkan'], f35_ok: ['allowed', 'diizinkan'],
  f35_policy_note: ['Reads always pass. A write needs the planner role (403 for a viewer), a read-only or archived project refuses a write (402), and a node the role cannot see does not exist (404).', 'Membaca selalu lolos. Menulis butuh peran perencana (403 untuk pemirsa), proyek hanya-baca atau diarsipkan menolak tulis (402), dan node yang tidak terlihat oleh peran dianggap tidak ada (404).'],
  f35_verdict_ok: ['{name} is allowed for this role and project state', '{name} diizinkan untuk peran dan status proyek ini'],
  f35_families: ['Families reference', 'Rujukan keluarga'], f35_bridge: ['Agent and audit bridge', 'Jembatan agen dan audit'],
  f35_bridge_note: ['An agent proposal becomes a script of SM_ commands. Run it, and the result equals Accept; each edit writes one audit row. --dry-run lists the rows without writing.', 'Usulan agen menjadi skrip perintah SM_. Jalankan, dan hasilnya sama dengan Terima; tiap suntingan menulis satu baris audit. --dry-run mendaftar baris tanpa menulis.'],
  f35_ask: ['Ask the agent', 'Tanya agen'], f35_propose: ['Propose', 'Usulkan'], f35_use_chat: ['Use the open chat proposal', 'Pakai usulan obrolan yang terbuka'],
  f35_no_chat: ['No proposal in the open chat', 'Tidak ada usulan di obrolan yang terbuka'], f35_noprop: ['The agent found no edit in that sentence.', 'Agen tidak menemukan suntingan pada kalimat itu.'],
  f35_prop_n: ['{n} script lines', '{n} baris skrip'], f35_prop_skipped: ['{n} edits have no command', '{n} suntingan tanpa perintah'], f35_copy_script: ['Copy as script', 'Salin sebagai skrip'],
  f35_script: ['Script', 'Skrip'], f35_script_ph: ['Script lines appear here', 'Baris skrip muncul di sini'], f35_dry: ['--dry-run (preview only)', '--dry-run (hanya pratinjau)'],
  f35_run_dry: ['Preview run', 'Jalankan pratinjau'], f35_run: ['Run and apply', 'Jalankan dan terapkan'], f35_run_as: ['as {role}, project {state}', 'sebagai {role}, proyek {state}'],
  f35_dry_chip: ['dry run, nothing written', 'uji coba, tidak ada yang ditulis'], f35_applied: ['applied to the project', 'diterapkan ke proyek'],
  f35_equal: ['equals Accept', 'sama dengan Terima'], f35_not_equal: ['differs from Accept', 'berbeda dari Terima'],
  f35_audit_planned: ['{n} audit rows it would write', '{n} baris audit yang akan ditulis'], f35_audit_written: ['{n} audit rows written', '{n} baris audit ditulis'],
  f35_audit_saved: ['Audit rows kept on the project ({n})', 'Baris audit tersimpan di proyek ({n})'], f35_audit_none: ['No scripted edit has been applied yet.', 'Belum ada suntingan skrip yang diterapkan.'],
  f35_a_at: ['At', 'Waktu'], f35_a_user: ['User', 'Pengguna'], f35_a_cmd: ['Command', 'Perintah'], f35_a_digest: ['Arguments digest', 'Ringkasan argumen'], f35_a_line: ['Line', 'Baris'],
  f35_k_total: ['commands listed', 'perintah terdaftar'], f35_k_pri: ['priority commands', 'perintah prioritas'], f35_k_runs: ['run from a script', 'berjalan dari skrip'], f35_k_runs_sub: ['of the filtered list', 'dari daftar tersaring'],
  f35_commit_label: ['Script run (command registry)', 'Jalankan skrip (registri perintah)'],
};

const T = {
  f35: ['Command registry: every script command, its policy and the agent bridge. Alt+K opens it.', 'Registri perintah: semua perintah skrip, kebijakannya dan jembatan agen. Alt+K membukanya.'],
  f35_fam: ['Show one family of commands. Right-click for more.', 'Tampilkan satu keluarga perintah. Klik kanan untuk opsi lain.'], f35_famn: ['Number of commands in this family', 'Jumlah perintah dalam keluarga ini'],
  f35_st: ['Filter by status: implemented runs from a script, stub does part of the job, unsupported is refused with the screen to use', 'Saring menurut status: terimplementasi berjalan dari skrip, rintisan mengerjakan sebagian, tidak didukung ditolak dengan layar yang dipakai'],
  f35_search: ['Search by command name or description', 'Cari menurut nama perintah atau deskripsi'], f35_group: ['Filter by command group', 'Saring menurut grup perintah'],
  f35_priority: ['Show only the priority commands', 'Tampilkan hanya perintah prioritas'], f35_shown: ['How many commands match the filters', 'Berapa perintah yang cocok dengan filter'],
  f35_cmd: ['A script command: click for its detail, right-click for actions', 'Perintah skrip: klik untuk rincian, klik kanan untuk aksi'], f35_more: ['Show the rest of the list', 'Tampilkan sisa daftar'],
  f35_drawer: ['Detail of the selected command: signature, role, effect, arguments', 'Rincian perintah terpilih: tanda tangan, peran, efek, argumen'],
  f35_d_toscript: ['Add this command to the script below', 'Tambahkan perintah ini ke skrip di bawah'], f35_d_copy: ['Copy the signature to the clipboard', 'Salin tanda tangan ke papan klip'],
  f35_policy: ['Policy: what a role may run in a project state', 'Kebijakan: apa yang boleh dijalankan peran pada status proyek'],
  f35_role: ['Role the script runs as', 'Peran yang menjalankan skrip'], f35_state: ['State of the project the script runs on', 'Status proyek tempat skrip berjalan'],
  f35_hidden: ['Activity ids this role cannot see (a script naming one gets 404)', 'Id aktivitas yang tidak terlihat peran ini (skrip yang menyebutnya mendapat 404)'],
  f35_pm: ['Verdict of the selected command for every role and project state', 'Putusan perintah terpilih untuk setiap peran dan status proyek'], f35_verdict: ['Verdict for the role and state chosen above', 'Putusan untuk peran dan status yang dipilih di atas'],
  f35_families: ['Command groups and their sizes; click one to filter the table', 'Grup perintah dan ukurannya; klik untuk menyaring tabel'], f35_grp: ['Filter the table to this group', 'Saring tabel ke grup ini'],
  f35_bridge: ['Turn an agent proposal into a script and run it', 'Ubah usulan agen menjadi skrip dan jalankan'], f35_ask: ['Describe the change in words; Enter proposes it', 'Jelaskan perubahan dengan kata-kata; Enter mengusulkannya'],
  f35_propose: ['Ask the agent for a proposal and write it as script lines', 'Minta usulan agen dan tulis sebagai baris skrip'], f35_use_chat: ['Take the last proposal from the Agent chat', 'Ambil usulan terakhir dari obrolan Agen'],
  f35_noprop: ['The agent understood no edit', 'Agen tidak memahami suntingan apa pun'], f35_prop_n: ['Script lines made from the proposal', 'Baris skrip dari usulan'], f35_prop_skipped: ['Edits that have no script command; they are noted as comments', 'Suntingan tanpa perintah skrip; dicatat sebagai komentar'],
  f35_copy_script: ['Copy the script to the clipboard', 'Salin skrip ke papan klip'], f35_script: ['The script to run; editable. Ctrl+Enter runs it.', 'Skrip yang dijalankan; dapat disunting. Ctrl+Enter menjalankannya.'],
  f35_dry: ['Preview only: list the audit rows without changing the project', 'Hanya pratinjau: daftarkan baris audit tanpa mengubah proyek'], f35_run: ['Run the script as the chosen role. Ctrl+Enter.', 'Jalankan skrip sebagai peran terpilih. Ctrl+Enter.'],
  f35_result: ['Result of the last run', 'Hasil jalankan terakhir'], f35_exit: ['Exit code: 0 clean, 1 finished with warnings, 2 aborted', 'Kode keluar: 0 bersih, 1 selesai dengan peringatan, 2 dibatalkan'],
  f35_dry_chip: ['This was a dry run', 'Ini uji coba'], f35_applied: ['The project was changed; Ctrl+Z undoes it in one step', 'Proyek diubah; Ctrl+Z membatalkannya dalam satu langkah'],
  f35_equal: ['Compares the script result with what Accept does', 'Membandingkan hasil skrip dengan hasil Terima'], f35_refusal: ['The command was refused with this code: 403 role, 402 read-only or archived, 404 hidden', 'Perintah ditolak dengan kode ini: 403 peran, 402 hanya-baca atau diarsipkan, 404 tersembunyi'],
  f35_log: ['One line per statement', 'Satu baris per pernyataan'], f35_audit: ['Audit rows of the run: user, command, digest of the arguments, script line', 'Baris audit jalankan: pengguna, perintah, ringkasan argumen, baris skrip'],
  f35_saved: ['Audit rows kept with the project', 'Baris audit yang disimpan bersama proyek'], f35_k: ['Count of commands', 'Jumlah perintah'], f35_st_implemented_n: ['Commands that run from a script', 'Perintah yang berjalan dari skrip'],
};

const out = { en: {}, id: {} };
for (const [k, [e, i]] of Object.entries(W)) { out.en['ws.c11.' + k] = e; out.id['ws.c11.' + k] = i; }
for (const [k, [e, i]] of Object.entries(T)) { out.en['ws.tip.' + k] = e; out.id['ws.tip.' + k] = i; }
export default out;
