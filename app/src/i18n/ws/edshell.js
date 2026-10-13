// E-01 / E-02 strings that live in the shell (locked entries, locked screen, status bar edition), [en, id] pairs. Bundled with the shell.
// The licence window's own strings are lazy (./e8.js). Other languages fall back to English.
const S = {
  'ws.ed.tag_pro': ['Pro', 'Pro'], 'ws.ed.tag_standard': ['Standard', 'Standar'], 'ws.ed.tag_lite': ['Lite', 'Lite'],
  'ws.ed.tag_open': ['Open', 'Terbuka'], 'ws.ed.tag_free': ['Free', 'Gratis'], 'ws.ed.tag_viewer': ['Viewer', 'Penampil'],
  'ws.ed.lock_tip': ['{f} is not in your edition. Your edition is {ed}. Included in {inc}. Press Enter to see details.', '{f} tidak ada di edisi Anda. Edisi Anda {ed}. Termasuk di {inc}. Tekan Enter untuk melihat rincian.'],
  'ws.ed.lk_title': ['{f} is not in your edition', '{f} tidak ada di edisi Anda'],
  'ws.ed.lk_sub': ['Edition: {ed} · included in {inc}', 'Edisi: {ed} · termasuk di {inc}'],
  'ws.ed.lk_body': ['Your schedule is not changed and nothing is lost. Results already saved still open, read-only.', 'Jadwal Anda tidak berubah dan tidak ada yang hilang. Hasil yang sudah tersimpan tetap terbuka, hanya baca.'],
  'ws.ed.lk_note': ['Editions apply on this device only. A licence key switches the edition on (Licence and activation). This is a gate on this device, not access control: a shared server decides who may do what.', 'Edisi hanya berlaku di perangkat ini. Kunci lisensi mengaktifkan edisi (Lisensi dan aktivasi). Ini penjaga di perangkat ini, bukan kontrol akses: server bersama yang menentukan siapa boleh apa.'],
  'ws.ed.lk_compare': ['Compare editions', 'Bandingkan edisi'], 'ws.ed.lk_key': ['Enter licence key…', 'Masukkan kunci lisensi…'], 'ws.ed.lk_back': ['Back to Gantt', 'Kembali ke Gantt'],
  'ws.ed.lk_switch': ['Switch', 'Sakelar'], 'ws.ed.lk_flag': ['feature flag {flag}', 'bendera fitur {flag}'],
  'ws.ed.lk_matrix': ['Editions', 'Edisi'], 'ws.ed.lk_matrix_l': ['Feature matrix by edition', 'Matriks fitur per edisi'], 'ws.ed.lk_feature': ['Feature', 'Fitur'],
  'ws.ed.lk_yours': ['Your edition', 'Edisi Anda'], 'ws.ed.lk_yes': ['Yes', 'Ya'], 'ws.ed.lk_no': ['No', 'Tidak'],
  'ws.ed.lk_mnote': ['The Spider "Desktop" column is not an edition here.', 'Kolom "Desktop" Spider bukan edisi di sini.'],
  'ws.ed.row_optimisation': ['Optimisation', 'Optimasi'], 'ws.ed.row_crews': ['Crews', 'Kru'], 'ws.ed.row_risk': ['Risk', 'Risiko'],
  'ws.ed.row_portfolio': ['Portfolio', 'Portofolio'], 'ws.ed.row_web_api': ['Web API', 'API web'], 'ws.ed.row_exchange': ['Exchange', 'Pertukaran'],
  'ws.ed.sb': ['Edition: {ed}', 'Edisi: {ed}'], 'ws.ed.sb_t': ['Edition and licence on this device. Click for Licence and activation.', 'Edisi dan lisensi di perangkat ini. Klik untuk Lisensi dan aktivasi.'],
  'ws.ed.sb_lic': ['Licence: {who}, valid to {to}', 'Lisensi: {who}, berlaku sampai {to}'], 'ws.ed.sb_lic_perp': ['Licence: {who}', 'Lisensi: {who}'],
  'ws.ed.sb_lic_exp': ['Licence: {who}, expired {to}', 'Lisensi: {who}, kedaluwarsa {to}'], 'ws.ed.sb_nolic': ['No licence key', 'Tanpa kunci lisensi'],
};
export default { en: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[0]])), id: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[1]])) };
