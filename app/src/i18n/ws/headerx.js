const P = { // Header chip, status-bar theme toggle and + New. [English, Indonesian]. Loaded by the shell (addStrings).
  rules_short: ['Skedy', 'Skedy'],
  engine_none: ['No model', 'Tidak ada model'],
  theme_light: ['Light theme', 'Tema terang'],
  theme_dark: ['Dark theme', 'Tema gelap'],
  new: ['New', 'Baru'],
  new_title: ['Quick actions', 'Tindakan cepat'],
};

const en = {}, id = {};
for (const [k, pair] of Object.entries(P)) { en['ws.hdrx.' + k] = pair[0]; id['ws.hdrx.' + k] = pair[1]; }
export default { en, id };
