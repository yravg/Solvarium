// Spider Mode (SM-001..010; owner, 2026-11-07 / 2026-11-09): Spider menu bar strings.
const T = [
  ['ws.spmode.aria_bar', 'Spider Project menu bar', 'Bilah menu Spider Project'],
  ['ws.spmode.m_solvarium', 'Solvarium', 'Solvarium'],
  ['ws.spmode.m_mode', 'Mode…', 'Mode…'],
  ['ws.spmode.back_mode', 'back to the Mode tab', 'kembali ke tab Mode'],
  ['ws.spmode.not_yet', 'Not in Solvarium yet', 'Belum ada di Solvarium'],
  // S3 / SM-005, SM-007: the Solvarium commands a Spider key shadows, and Spider's prompts
  ['ws.spmode.m_insp', 'Context inspector', 'Inspektur konteks'],
  ['ws.spmode.m_pw', 'Project Window', 'Jendela Proyek'],
  ['ws.spmode.m_f49', 'User fields and formulas', 'Isian pengguna dan rumus'],
  ['ws.spmode.m_fill', 'Fill down', 'Isi ke bawah'],
  ['ws.spmode.p_title', 'Spider Project', 'Spider Project'],
  ['ws.spmode.p_filter', 'Cancel previous filter?', 'Batalkan filter sebelumnya?'],
  ['ws.spmode.yes', 'Yes', 'Ya'],
  ['ws.spmode.no', 'No', 'Tidak'],
  // S4 / SM-010: Gantt > Layout and the .scnf file
  ['ws.spmode.layout', 'Layout', 'Tata letak'],
  ['ws.spmode.loaded', 'Layout {name} loaded from file', 'Tata letak {name} dimuat dari berkas'],
  ['ws.spmode.saved', 'Layout {name} saved to the project', 'Tata letak {name} disimpan ke proyek'],
  ['ws.spmode.refused', 'Not saved: {why}', 'Tidak disimpan: {why}'],
  ['ws.spmode.scnf_bad', 'This is not a Spider layout file ({why})', 'Ini bukan berkas tata letak Spider ({why})'],
  ['ws.spmode.no_current', 'No Spider layout is in use: save it as new', 'Tidak ada tata letak Spider yang dipakai: simpan sebagai baru'],
  ['ws.spmode.no_layouts', 'This project has no Spider layouts yet', 'Proyek ini belum punya tata letak Spider'],
  ['ws.spmode.not_found', 'Not found!', 'Tidak ditemukan!'],
  ['ws.spmode.no_project', 'Open a project first', 'Buka proyek terlebih dahulu'],
  ['ws.spmode.name_prompt', 'Name of the new layout', 'Nama tata letak baru'],
  ['ws.spmode.pick_prompt', 'Code of the layout to replace ({list})', 'Kode tata letak yang diganti ({list})'],
];

export default { en: Object.fromEntries(T.map(([k, e]) => [k, e])), id: Object.fromEntries(T.map(([k, , i]) => [k, i])) };
