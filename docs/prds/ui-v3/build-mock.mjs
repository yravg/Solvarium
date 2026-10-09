// Puts the live app's real structure into four-panel-layout-mock.html:
//   inventory.json  (source registries)  -> const INV between /*INV:start*/ and /*INV:end*/
//   live-record.json (crawl of :33033)   -> const REC between /*REC:start*/ and /*REC:end*/ (every control, one sheet per surface)
// Run after inventory.mjs and live-report.mjs: node build-mock.mjs
import { readFileSync, writeFileSync } from 'node:fs';
const file = new URL('../four-panel-layout-mock.html', import.meta.url);
const inv = JSON.parse(readFileSync(new URL('./inventory.json', import.meta.url), 'utf8'));
const rec = JSON.parse(readFileSync(new URL('./live-record.json', import.meta.url), 'utf8'));

// compact record: surface -> { v: [state names, '' = shown at once], c: [[kind, label, testid, region, stateIndex, options?]] }
const s = {};
const pack = (list) => {
  const v = [''], c = [];
  for (const x of list) {
    if (x.kind === 'region' || x.kind === 'field-label') continue;
    let i = v.indexOf(x.via || ''); if (i < 0) { v.push(x.via); i = v.length - 1; }
    const row = [x.kind, x.label, x.testid, x.region || '', i]; if (x.options) row.push(x.options);
    c.push(row);
  }
  return { v, c };
};
s.shell = pack(rec.shell);
for (const [name, g] of Object.entries(rec.surfaces)) s[name] = pack(g.controls);
const json = (o) => JSON.stringify(o).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

let html = readFileSync(file, 'utf8');
const put = (tag, text) => {
  const re = new RegExp('/\\*' + tag + ':start\\*/[\\s\\S]*?/\\*' + tag + ':end\\*/');
  if (!re.test(html)) throw new Error(tag + ' markers not found');
  html = html.replace(re, () => '/*' + tag + ':start*/' + text + '/*' + tag + ':end*/');
};
put('INV', 'const INV = ' + json(inv) + ';');
put('REC', 'const REC = ' + json({ at: rec.at, s }) + ';');
writeFileSync(file, html);
console.log('mock updated: inventory ' + Math.round(json(inv).length / 1024) + ' KB, record ' + Math.round(json(s).length / 1024) + ' KB, ' + Object.keys(s).length + ' sheets, ' + Object.values(s).reduce((n, x) => n + x.c.length, 0) + ' control rows');
