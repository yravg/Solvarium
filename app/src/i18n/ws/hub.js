// Strings of Home as hub (docs/requirements/home-hub.prd.md, keys ws.hub.*): the work pane (HM16). WindowHost and the Home composer call
// addStrings(this) themselves; the pane draws only after a feature is opened, so none of it is a first-paint string.
const en = {
  'ws.hub.pane': 'Work pane',
  'ws.hub.pane_tabs': 'Features open beside Home',
  'ws.hub.show': 'Show the work pane (Ctrl+\\)',
  'ws.hub.hide': 'Hide the work pane (Ctrl+\\)',
  'ws.hub.close_scrim': 'Close the work pane',
  'ws.hub.needs_title': 'Needs an open schedule',
  'ws.hub.needs_text': '{name} works on a schedule. Open one, then this tab fills.',
  'ws.hub.needs_open': 'Open a schedule',
  'ws.hub.too_narrow': '{name} needs more room than the work pane, so it opened as a window.',
  'ws.hub.open_chip': 'Open {name}',
  'ws.hub.opens_label': 'Open what Skedy named',
  'ws.hub.try_here': 'Try it here',
  'ws.hub.try_here_of': 'Try {name} here',
};
const id = {
  'ws.hub.pane': 'Panel kerja',
  'ws.hub.pane_tabs': 'Fitur yang terbuka di samping Beranda',
  'ws.hub.show': 'Tampilkan panel kerja (Ctrl+\\)',
  'ws.hub.hide': 'Sembunyikan panel kerja (Ctrl+\\)',
  'ws.hub.close_scrim': 'Tutup panel kerja',
  'ws.hub.needs_title': 'Perlu jadwal yang terbuka',
  'ws.hub.needs_text': '{name} bekerja pada jadwal. Buka satu jadwal, lalu tab ini terisi.',
  'ws.hub.needs_open': 'Buka jadwal',
  'ws.hub.too_narrow': '{name} perlu ruang lebih lebar dari panel kerja, jadi dibuka sebagai jendela.',
  'ws.hub.open_chip': 'Buka {name}',
  'ws.hub.opens_label': 'Buka yang disebut Skedy',
  'ws.hub.try_here': 'Coba di sini',
  'ws.hub.try_here_of': 'Coba {name} di sini',
};
export default { en, id };
