import fs from 'node:fs';
const J = JSON.parse(fs.readFileSync(process.argv[2],'utf8')), outDir = process.argv[3];
const cols = ['CPM','LB-lit','UB-lit','avgGA-1Kx40','avgGA-5Kx40','avgGA-50Kx40','avgSS-1Kx40','avgSS-5Kx40','avgSS-50Kx40','avgEM-1Kx40','avgEM-5Kx40','avgEM-50Kx40'];
for (const set of ['RG30','RG300','CV','sD','PSPLIB']) {
  const [h, ...rows] = J[set]; const at = {}; for (const [c, v] of Object.entries(h)) at[v] = c;
  const out = {}, ref = {}; let n = 0;
  for (const r of rows) {
    const f = r[at.FileName]; if (!f) continue;
    const id = String(f).replace(/\.rcp$/,''); const cpm = +r[at.CPM], ub = +r[at['UB-lit']], lb = +r[at['LB-lit']];
    if (!(cpm > 0 && ub > 0)) continue;
    out[id] = { ub, lb, cpm }; n++;
    for (const c of cols.slice(3)) { const v = +r[at[c]]; if (v > 0) { ref[c] ??= [0, 0]; ref[c][0] += (v - cpm) / cpm * 100; ref[c][1]++; } }
  }
  fs.writeFileSync(outDir + '/' + set + '-bounds.json', JSON.stringify(out));
  const sample = Object.keys(out).slice(0,2);
  console.log(set, n, 'sample', sample.join(','), 'refAPD', Object.entries(ref).map(([c,[s,k]]) => c + '=' + (s/k).toFixed(2) + '(n' + k + ')').join(' '));
  const ubl = Object.values(out); console.log('  apd(UB-lit vs CPM)=', (ubl.reduce((a,x)=>a+(x.ub-x.cpm)/x.cpm*100,0)/ubl.length).toFixed(2), 'proven(lb==ub)=', ubl.filter(x=>x.lb===x.ub).length);
}