// F74 users table fields (W-66), [English, Indonesian] pairs. Lazy: loaded with the feature windows (lazy.js).
const S = {
  'ws.w66.c_in': ['Address in', 'Alamat masuk'],
  'ws.w66.c_out': ['Address out', 'Alamat keluar'],
  'ws.w66.c_notify': ['Notify', 'Beri tahu'],
  'ws.w66.c_whole': ['Send whole', 'Kirim utuh'],
  'ws.w66.c_sent': ['Last sent', 'Terakhir dikirim'],
  'ws.w66.c_recv': ['Last received', 'Terakhir diterima'],
  'ws.w66.stamp_ph': ['YYYY-MM-DD', 'TTTT-BB-HH'],
  'ws.w66.l_field': ['Edit a user field', 'Ubah isian pengguna'],
  'ws.w66.users_note': ['Addresses, the notify flags and the last sent / received stamps are stored data you edit here. Nothing is sent or merged from this table.', 'Alamat, tanda beri tahu, dan stempel terakhir dikirim / diterima adalah data tersimpan yang Anda ubah di sini. Tidak ada yang dikirim atau digabung dari tabel ini.'],
};
export default { en: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[0]])), id: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[1]])) };
