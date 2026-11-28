import fs from 'node:fs';
const dir = process.argv[2], out = process.argv[3];
const rd = f => fs.readFileSync(dir + '/' + f, 'utf8');
const ss = [...rd('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => [...m[1].matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map(x => x[1]).join(''));
const rels = Object.fromEntries([...rd('xl/_rels/workbook.xml.rels').matchAll(/Id="(rId\d+)"[^>]*Target="([^"]+)"/g)].map(m => [m[1], m[2]]));
const res = {};
for (const m of rd('xl/workbook.xml').matchAll(/<sheet name="([^"]+)" sheetId="\d+" r:id="(rId\d+)"/g)) {
  const xml = rd('xl/' + rels[m[2]].replace(/^\/?xl\//, ''));
  const rows = [];
  for (const r of xml.matchAll(/<row [^>]*>([\s\S]*?)<\/row>/g)) {
    const row = {};
    for (const c of r[1].matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const v = (c[3] || '').match(/<v>([^<]*)<\/v>/)?.[1];
      if (v == null) continue;
      row[c[1]] = /t="s"/.test(c[2]) ? ss[+v] : v;
    }
    rows.push(row);
  }
  res[m[1]] = rows;
}
fs.writeFileSync(out, JSON.stringify(res));
console.log(Object.entries(res).map(([k, v]) => k + ':' + v.length).join(' '));
