// Community strings the main bundle needs before a community window loads: the "Ask the community" button (community/AskButton.jsx) on the
// calc log, the error boundary, the DCMA result, the parity card and an extension crash. [en, id] pairs. The window strings are in com.js (lazy).
const S = {
  'ws.com.ask': ['Ask the community', 'Tanya komunitas'],
  'ws.com.ask_tip': ['Opens a new post with this context and a repro pack filled in. Nothing is sent until you press Post.', 'Membuka kiriman baru dengan konteks ini dan paket repro yang sudah terisi. Tidak ada yang dikirim sampai Anda menekan Kirim.'],
};
export default { en: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[0]])), id: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[1]])) };
