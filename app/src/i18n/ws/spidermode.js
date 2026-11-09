// Spider Mode (SM-001..010; owner, 2026-11-07 / 2026-11-09): Spider menu bar strings.
const T = [
  ['ws.spmode.aria_bar', 'Spider Project menu bar', 'Bilah menu Spider Project'],
  ['ws.spmode.m_solvarium', 'Solvarium', 'Solvarium'],
  ['ws.spmode.m_mode', 'Mode…', 'Mode…'],
  ['ws.spmode.back_mode', 'back to the Mode tab', 'kembali ke tab Mode'],
  ['ws.spmode.not_yet', 'Not in Solvarium yet', 'Belum ada di Solvarium'],
];

export default { en: Object.fromEntries(T.map(([k, e]) => [k, e])), id: Object.fromEntries(T.map(([k, , i]) => [k, i])) };
