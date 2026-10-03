// Workspace strings of cluster w2 (shell panels): English source + Indonesian. Both languages are built from the same rows, so they
// carry exactly the same keys (scripts/test-workspace.mjs). Keys: ws.<area>.<slug>; other locales fall back to English per key.
// Areas: rail + nav (U03), insp (U04), bp (U05), hdr (U10), act (U11), view (View menu).
const T = [
  // View menu
  ['ws.view.side_panels', 'Side panels', 'Panel samping'],

  // left rail (U03)
  ['ws.rail.badge_warn', '{n} warnings', '{n} peringatan'],
  ['ws.rail.badge_over', '{n} overload resource-days', '{n} hari-sumber daya berlebih'],
  ['ws.rail.badge_unsaved', '{n} unsaved edits', '{n} perubahan belum disimpan'],
  ['ws.rail.fly_hint', 'Click opens a window · Ctrl+Click docks it on the right', 'Klik membuka jendela · Ctrl+Klik menempelkan di kanan'],
  ['ws.rail.planned', 'Planned: not in this build yet', 'Direncanakan: belum ada di build ini'],
  ['ws.rail.up', 'Move up', 'Naikkan'],
  ['ws.rail.down', 'Move down', 'Turunkan'],
  ['ws.rail.hide', 'Hide from rail', 'Sembunyikan dari rail'],
  ['ws.rail.unpin_menu', 'Unpin from rail', 'Lepas dari rail'],
  ['ws.rail.show', 'Show {name}', 'Tampilkan {name}'],
  ['ws.rail.open_pw', 'Open the Project Window', 'Buka Jendela Proyek'],
  ['ws.rail.slots', '{n} of {max} slots used', '{n} dari {max} slot dipakai'],

  // navigator (U03)
  ['ws.nav.title', 'Navigator', 'Navigator'],
  ['ws.nav.tab_wbs', 'WBS', 'WBS'],
  ['ws.nav.tab_obs', 'OBS', 'OBS'],
  ['ws.nav.tab_views', 'Views', 'Tampilan'],
  ['ws.nav.tab_recent', 'Recent', 'Terbaru'],
  ['ws.nav.filter_ph', 'Filter: name, ID, resource', 'Saring: nama, ID, sumber daya'],
  ['ws.nav.collapse_all', 'Collapse all', 'Ciutkan semua'],
  ['ws.nav.expand_all', 'Expand all', 'Bentangkan semua'],
  ['ws.nav.fold', 'Fold to a strip', 'Lipat jadi strip'],
  ['ws.nav.unfold', 'Unfold the navigator', 'Buka lipatan navigator'],
  ['ws.nav.close', 'Close', 'Tutup'],
  ['ws.nav.none', 'Nothing matches the filter', 'Tidak ada yang cocok dengan saringan'],
  ['ws.nav.drag_hint', 'Drag activity rows onto a phase to move them there', 'Seret baris aktivitas ke sebuah fase untuk memindahkannya'],
  ['ws.nav.obs_note', 'Grouped by the resource each activity uses most', 'Dikelompokkan menurut sumber daya yang paling banyak dipakai aktivitas'],
  ['ws.nav.moved', 'Move {n} to {phase}', 'Pindahkan {n} ke {phase}'],
  ['ws.nav.views_empty', 'No saved Gantt layouts yet.', 'Belum ada tata letak Gantt tersimpan.'],
  ['ws.nav.recent_empty', 'Nothing opened yet.', 'Belum ada yang dibuka.'],
  ['ws.nav.recent_acts', 'Activities', 'Aktivitas'],
  ['ws.nav.recent_screens', 'Screens', 'Layar'],
  ['ws.nav.critical', 'critical', 'kritis'],
  ['ws.nav.activities', 'activities', 'aktivitas'],
  ['ws.nav.view_builtin', 'built in', 'bawaan'],
  ['ws.nav.view_shared', 'shared', 'bersama'],
  ['ws.nav.view_mine', 'mine', 'milik saya'],

  // placeholders for panels built in later slices
  ['ws.insp.title', 'Inspector', 'Inspektur'],
  ['ws.bp.title', 'Bottom panel', 'Panel bawah'],
  ['ws.hdr.kpi_strip', 'KPI strip', 'Strip KPI'],
  ['ws.hdr.compact', 'Compact density', 'Kerapatan ringkas'],
];

export default { en: Object.fromEntries(T.map(([k, e]) => [k, e])), id: Object.fromEntries(T.map(([k, , i]) => [k, i])) };
