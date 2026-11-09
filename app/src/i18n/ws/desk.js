// Strings of the desktop app's update state (RS-DESK.3), shown by the update pop-up views/settings/UpdatePopup.jsx: English source + Indonesian, [en, id] pairs.
const S = {
  'desk.upd.available': ['Solvarium {v} is available. You have {c}.', 'Solvarium {v} tersedia. Versi Anda {c}.'],
  'desk.upd.download': ['Download', 'Unduh'],
  'desk.upd.later': ['Later', 'Nanti'],
  'desk.upd.downloading': ['Downloading Solvarium {v}...', 'Mengunduh Solvarium {v}...'],
  'desk.upd.ready': ['Solvarium {v} is downloaded and checked. The app closes while the installer runs; your projects stay.', 'Solvarium {v} sudah diunduh dan diperiksa. Aplikasi ditutup selama penginstal berjalan; proyek Anda tetap ada.'],
  'desk.upd.install': ['Close and install', 'Tutup dan instal'],
  'desk.upd.installing': ['Starting the installer...', 'Menjalankan penginstal...'],
  'desk.upd.error': ['The update did not work: {e}', 'Pembaruan gagal: {e}'],
  'desk.upd.retry': ['Try again', 'Coba lagi'],
  'desk.upd.region': ['App update', 'Pembaruan aplikasi'],
};
export default { en: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[0]])), id: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[1]])) };
