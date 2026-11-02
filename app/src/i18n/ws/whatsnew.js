// What's new tour (F102, onboarding/UpdatesTour.jsx): menu rows, window and tour card. Bundled (the card shows over any screen), English and Indonesian.
// The recorded updates themselves (workspace/logic/whatsNew.js) are release-note data in English, like the changelog.
const S = {
  'menu': ['What\'s new tour', 'Tur pembaruan'], 'menu_hint': ['Updates and coming soon, walked on the demo', 'Pembaruan dan segera hadir, dipandu di demo'],
  'dot': ['Not seen', 'Belum dilihat'], 'unseen': ['{n} not seen yet', '{n} belum dilihat'],
  'title': ['What\'s new tour', 'Tur pembaruan'], 'lead': ['What each release built, and what is coming soon. Play one update, or start the tour to walk them all on the 1km road #5 demo.', 'Apa yang dibangun tiap rilis, dan yang segera hadir. Putar satu pembaruan, atau mulai tur untuk menelusuri semuanya di demo 1km road #5.'],
  'start': ['Start tour', 'Mulai tur'], 'start_n': ['Start tour ({n})', 'Mulai tur ({n})'], 'play': ['Play', 'Putar'], 'play_of': ['Play {name}', 'Putar {name}'],
  'search': ['Search updates', 'Cari pembaruan'], 'search_ph': ['Search by code, title or words', 'Cari menurut kode, judul atau kata'],
  'filter': ['Show', 'Tampilkan'], 'f_all': ['All', 'Semua'], 'f_new': ['New', 'Baru'], 'f_improved': ['Improved', 'Ditingkatkan'], 'f_soon': ['Soon', 'Segera'],
  'c_new': ['New', 'Baru'], 'c_improved': ['Improved', 'Ditingkatkan'], 'c_soon': ['Soon', 'Segera'],
  'seen': ['Seen', 'Dilihat'], 'mark_seen': ['Mark as seen', 'Tandai sudah dilihat'], 'mark_all': ['Mark all as seen', 'Tandai semua sudah dilihat'],
  'steps_n': ['{n} steps', '{n} langkah'], 'step_1': ['1 step', '1 langkah'], 'gap': ['Not yet: {text}', 'Belum: {text}'],
  'none': ['No update matches. Clear the search or choose All.', 'Tidak ada pembaruan yang cocok. Hapus pencarian atau pilih Semua.'],
  'count': ['{n} updates', '{n} pembaruan'],
  // the New tab
  'c_since': ['Added in the last', 'Ditambahkan dalam'], 'c_newest': ['Newest', 'Terbaru'], 'd_1': ['1 day', '1 hari'], 'd_n': ['{n} days', '{n} hari'], 'd_all': ['All', 'Semua'], 'd_tip': ['Show the features added in this period', 'Tampilkan fitur yang ditambahkan dalam periode ini'],
  'wbs': ['WBS', 'WBS'], 'v_tree': ['Feature tree', 'Pohon fitur'], 'v_list': ['List', 'Daftar'], 'view': ['View', 'Tampilan'], 'tree_note': ['Each improvement, by area, update and page. Click a page to open it on the project you have open.', 'Setiap peningkatan, menurut area, pembaruan dan halaman. Klik halaman untuk membukanya di proyek yang sedang terbuka.'], 'open_of': ['Open {name}', 'Buka {name}'],
  'tour_sel': ['Tour selected ({n})', 'Tur yang dipilih ({n})'], 'pick_of': ['Select {name}', 'Pilih {name}'],
  // the tour card
  'card': ['Tour of updates', 'Tur pembaruan'], 'step_of': ['Step {n} of {m}', 'Langkah {n} dari {m}'], 'prev': ['Back', 'Kembali'], 'next': ['Next', 'Berikutnya'], 'finish': ['Finish', 'Selesai'], 'skip': ['Skip tour', 'Lewati tur'],
  'demo_title': ['The demo project', 'Proyek demo'], 'demo_open': ['Opening the 1km road #5 demo project...', 'Membuka proyek demo 1km road #5...'],
  'demo_ready': ['The 1km road #5 demo is open. Every step uses it; Esc or Skip tour leaves it open for you.', 'Demo 1km road #5 terbuka. Setiap langkah memakainya; Esc atau Lewati tur membiarkannya terbuka.'],
  'demo_fail': ['The demo project could not be opened here. The steps still open their windows on the project you have open.', 'Proyek demo tidak dapat dibuka di sini. Langkah tetap membuka jendelanya pada proyek yang sedang terbuka.'],
  'missing': ['Nothing to point at here yet: this part appears only under some conditions (edition, role, page or data). The window is shown instead.', 'Belum ada yang ditunjuk di sini: bagian ini hanya muncul pada kondisi tertentu (edisi, peran, halaman atau data). Jendelanya ditampilkan.'],
  'refused': ['This window cannot be opened here: {why}', 'Jendela ini tidak dapat dibuka di sini: {why}'],
  'done': ['That was the last step.', 'Itu langkah terakhir.'], 'live': ['{title}. {text}', '{title}. {text}'],
};
const en = {}, id = {};
for (const [k, [e, i]] of Object.entries(S)) { en['ws.wn.' + k] = e; id['ws.wn.' + k] = i; }
en['ws.hdr.g_new'] = 'New'; id['ws.hdr.g_new'] = 'Baru'; // the New tab, kept with its strings
export default { en, id };
