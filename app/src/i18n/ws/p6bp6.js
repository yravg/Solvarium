// Status bar segments (wave W6). [English, Indonesian]. P6 captions stay English.
// Loaded by the shell (addStrings). Keys: ws.p6bp6.<slug>.
const P = {
  portfolio: ['Portfolio', 'Portofolio'],
  all: ['All Projects', 'All Projects'],
  access: ['Access', 'Access'],
  shared: ['Shared', 'Shared'],
  exclusive: ['Exclusive', 'Exclusive'],
  baseline: ['Baseline', 'Baseline'],
  user: ['User', 'User'],
  you: ['You', 'Anda'],
  db: ['DB', 'DB'],
  local: ['local', 'lokal'],
  server: ['server', 'server'],
};

const en = {}, id = {};
for (const [k, pair] of Object.entries(P)) { en['ws.p6bp6.' + k] = pair[0]; id['ws.p6bp6.' + k] = pair[1]; }
export default { en, id };
