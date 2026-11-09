// The Mode tab (PM-001; owner, 2026-11-07): the header group, the four app types and their ribbon actions. Keys ws.mode.*.
const T = [
  ['ws.hdr.g_mode', 'Mode', 'Mode'],
  ['ws.hdr.h_mode', 'Choose the app type you work in: Solvarium, Primavera P6, Spider Project or PlanLab', 'Pilih jenis aplikasi yang Anda gunakan: Solvarium, Primavera P6, Spider Project atau PlanLab'],
  ['ws.mode.aria', 'Mode', 'Mode'],
  ['ws.mode.chip_tip', 'Current mode', 'Mode saat ini'],
  ['ws.mode.solvarium', 'Solvarium', 'Solvarium'],
  ['ws.mode.d_solvarium', 'The Solvarium screens and ribbon, as they are today.', 'Layar dan ribbon Solvarium, seperti sekarang.'],
  ['ws.mode.p6', 'Primavera P6', 'Primavera P6'],
  ['ws.mode.d_p6', 'Work the way a Primavera P6 user does.', 'Bekerja seperti pengguna Primavera P6.'],
  ['ws.mode.note_p6', 'The P6 menu bar arrives with P6 Mode (PM-002). Open Layout lists the Primavera P6 group.', 'Menu bar P6 hadir bersama P6 Mode (PM-002). Open Layout menampilkan grup Primavera P6.'],
  ['ws.mode.spider', 'Spider Project', 'Spider Project'],
  ['ws.mode.d_spider', 'Work the way a Spider Project user does.', 'Bekerja seperti pengguna Spider Project.'],
  ['ws.mode.note_spider', 'Spider Project menus take the tab row; the Solvarium menu at their end leads back. Open Layout lists the Spider Project group.', 'Menu Spider Project mengisi baris tab; menu Solvarium di ujungnya membawa kembali. Open Layout menampilkan grup Spider Project.'],
  ['ws.mode.planlab', 'PlanLab', 'PlanLab'],
  ['ws.mode.d_planlab', 'PlanLab parity and the PlanLab Gantt timeline.', 'Kesetaraan PlanLab dan timeline Gantt PlanLab.'],
  ['ws.mode.a_layout', 'Open Layout', 'Buka tata letak'],
  ['ws.mode.a_sched', 'Scheduling options (F19)', 'Opsi penjadwalan (F19)'],
  ['ws.mode.a_parity', 'PlanLab parity', 'Kesetaraan PlanLab'],
  ['ws.mode.a_timeline', 'PlanLab Gantt timeline', 'Timeline Gantt PlanLab'],
];

export default { en: Object.fromEntries(T.map(([k, e]) => [k, e])), id: Object.fromEntries(T.map(([k, , i]) => [k, i])) };
