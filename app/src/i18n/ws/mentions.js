const S = { // Home composer @mentions and attached files (views/HomeMentions.jsx): [en, id] pairs
  'ws.chat.att_files': ['Files sent with this message', 'Berkas yang dikirim dengan pesan ini'],
  'ws.chat.att_remove': ['Remove {name}', 'Hapus {name}'],
  'ws.chat.att_too_many': ['Attach at most 5 files to one message.', 'Lampirkan paling banyak 5 berkas dalam satu pesan.'],
  'ws.chat.att_too_large': ['{name} is larger than 2 MB: attach a smaller file or paste the part you need.', '{name} lebih dari 2 MB: lampirkan berkas yang lebih kecil atau tempel bagian yang Anda perlukan.'],
  'ws.chat.att_read_failed': ['{name} could not be read.', '{name} tidak dapat dibaca.'],
  'ws.chat.att_auto': ['Attached files go with a chosen model: pick one in the model menu to send them.', 'Berkas terlampir dikirim dengan model yang dipilih: pilih satu di menu model untuk mengirimnya.'],
  'ws.chat.men_list': ['Files to mention', 'Berkas untuk disebut'],
  'ws.chat.men_loading': ['Reading the folder…', 'Membaca folder…'],
  'ws.chat.men_empty': ['No matching file in the granted folders.', 'Tidak ada berkas yang cocok di folder yang diizinkan.'],
};
export default { en: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[0]])), id: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[1]])) };
