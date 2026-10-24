// Solver challenge window F178 (COM-010, PRD docs/plans/extensions-community.prd.md 7.3). [en, id] pairs so the two tables cannot drift.
// Lazy: the window adds them when it opens (addStrings).
const S = {
  'ws.chal.title': ['Solver challenge', 'Tantangan solver'],
  'ws.chal.lead': ['Run your priority rules on the same benchmark schedules as everyone else. A score is the finish of the built-in engine on the order your rule gives, so anyone can replay it to the same number.', 'Jalankan aturan prioritas Anda pada jadwal acuan yang sama dengan semua orang. Skor adalah tanggal selesai mesin bawaan pada urutan yang diberikan aturan Anda, sehingga siapa pun dapat memutar ulang dan mendapat angka yang sama.'],
  'ws.chal.pick': ['Challenge', 'Tantangan'],
  'ws.chal.facts': ['{n} activities · best known {opt} · CPM bound {cpm} · built-in LST {lst}, MTS {mts}', '{n} aktivitas · terbaik diketahui {opt} · batas CPM {cpm} · bawaan LST {lst}, MTS {mts}'],
  'ws.chal.unknown': ['not proven', 'belum terbukti'],
  'ws.chal.sec_rules': ['Your priority rules', 'Aturan prioritas Anda'],
  'ws.chal.none': ['No priority rule is installed. Install an extension that ships a priority.rule, then run it here.', 'Belum ada aturan prioritas terpasang. Pasang ekstensi yang membawa priority.rule, lalu jalankan di sini.'],
  'ws.chal.run': ['Run', 'Jalankan'],
  'ws.chal.busy': ['Running…', 'Menjalankan…'],
  'ws.chal.result': ['Finish {n} days', 'Selesai {n} hari'],
  'ws.chal.failed': ['failed: {error}', 'gagal: {error}'],
  'ws.chal.submit': ['Post to the board', 'Kirim ke papan'],
  'ws.chal.posted': ['Posted: rank {rank}', 'Terkirim: peringkat {rank}'],
  'ws.chal.sec_board': ['Leaderboard', 'Papan peringkat'],
  'ws.chal.refresh': ['Refresh', 'Muat ulang'],
  'ws.chal.offline': ['The leaderboard needs the Solvarium server. Runs on this computer still work.', 'Papan peringkat memerlukan server Solvarium. Proses di komputer ini tetap berjalan.'],
  'ws.chal.empty': ['No entries yet. Be the first.', 'Belum ada entri. Jadilah yang pertama.'],
  'ws.chal.col_rank': ['Rank', 'Peringkat'],
  'ws.chal.col_entry': ['Entry', 'Entri'],
  'ws.chal.col_finish': ['Finish', 'Selesai'],
  'ws.chal.col_author': ['By', 'Oleh'],
  'ws.chal.hash': ['Board hash {hash}: the same on every replay.', 'Hash papan {hash}: sama pada setiap pemutaran ulang.'],
};
export default {
  en: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[0]])),
  id: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[1]])),
};
