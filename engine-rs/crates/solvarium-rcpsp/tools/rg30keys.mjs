import fs from 'node:fs';
const J = JSON.parse(fs.readFileSync(process.argv[2],'utf8')); const [h, ...rows] = J.RG30; const at = {}; for (const [c,v] of Object.entries(h)) at[v]=c;
const o = {}; for (const r of rows) { const f = r[at.FileName]; if (!f) continue; o[String(f).replace(/\\/g,'|').replace(/\.rcp$/,'')] = { ub: +r[at['UB-lit']], lb: +r[at['LB-lit']], cpm: +r[at.CPM] }; }
fs.writeFileSync(process.argv[3], JSON.stringify(o)); console.log(Object.keys(o).length, Object.keys(o).slice(0,2));