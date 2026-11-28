import fs from 'node:fs';
const [jl, bj] = process.argv.slice(2); const B = JSON.parse(fs.readFileSync(bj,'utf8'));
const rows = fs.readFileSync(jl,'utf8').trim().split('\n').map(JSON.parse);
const c = {}; let agree = 0, disagree = [], unchecked = 0, newOpt = 0;
for (const r of rows) { c[r.status] = (c[r.status]||0)+1; if (r.checked === false) unchecked++;
  const id = r.file.replace(/\.(sm|rcp)$/,''), k = B[id] || B[r.dir + '|' + id];
  if (r.status === 'OPTIMAL' && k) { if (k.ub === r.makespan) agree++; else disagree.push(id+':cp'+r.makespan+'/pub'+k.ub+'/'+k.lb); if (k.lb !== k.ub) newOpt++; } }
console.log(JSON.stringify({ n: rows.length, status: c, optimalAgreesWithPublished: agree, disagree: disagree.slice(0,20), nDisagree: disagree.length, provenHereWherePublishedOpen: newOpt, scheduleCheckFailed: unchecked }));