import fs from 'node:fs';
for (const f of process.argv.slice(2)) { const j = JSON.parse(fs.readFileSync(f,'utf8')); const o = {}; let dup = 0;
  for (const [k, v] of Object.entries(j)) { const s = k.split(/[\\/]/).pop().replace(/\.(sm|rcp)$/,''); if (o[s]) dup++; o[s] = v; }
  fs.writeFileSync(f, JSON.stringify(o)); console.log(f.split('/').pop(), Object.keys(o).length, 'dups', dup); }