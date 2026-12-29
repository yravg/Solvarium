// Surface map guard (docs/registry/README.md): docs/registry/surface.json lists every control a user can reach and how. A control may not disappear unnoticed:
// to drop one on purpose, move it to `removed` with the reason, in the same commit. `offCrawl` holds controls of a state the crawl does not walk: src check only.
//   node scripts/test-surface.mjs                    static: every mapped control still has its id in src (runs in CI)
//   UI_URL=http://localhost:33033 node scripts/test-surface.mjs           also crawls the running app: every mapped control is still reachable
//   UI_URL=... node scripts/test-surface.mjs --update                     adds the new controls of this crawl to the map
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crawl } from './surface-crawl.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), SRC = path.join(HERE, '..', 'src'), MAP = path.join(HERE, '..', '..', 'docs', 'registry', 'surface.json');
const map = JSON.parse(fs.readFileSync(MAP, 'utf8'));
const dataId = new RegExp(map.dataIds);
let fail = 0;
const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) fail++; };

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? (e.name === 'i18n' ? [] : walk(path.join(d, e.name))) : /\.[jt]sx?$/.test(e.name) ? [path.join(d, e.name)] : []));
const code = walk(SRC).map(f => fs.readFileSync(f, 'utf8')).join('\n');
// a literal id must stay exact, so deleting one control fails even with siblings left; only ids built at run time (`dynamic`, written by --update) pass on their stem
const strings = new Set(code.match(/(?<=['"`])[^'"`\n]{1,120}(?=['"`])/g)), quoted = (id) => strings.has(id);
const stems = new Map(), hasStem = (s) => { if (!stems.has(s)) stems.set(s, code.includes(s)); return stems.get(s); };
const stem = (id) => id.replace(/\*$/, '').replace(/[-:][^-:]*$/, '');
const dynamic = new Set(map.dynamic);
const inStem = (id) => { for (let s = id, t = stem(s); t !== s; s = t, t = stem(s)) if (hasStem(t + '-') || hasStem(t + ':')) return true; return false; };
const inCode = (id) => (dynamic.has(id) ? inStem(id) : quoted(id));
const ids = Object.keys(map.controls).filter(id => !dataId.test(id));
const gone = ids.filter(id => !inCode(id));
ok(ids.every(id => !/lib-file/.test(map.controls[id])), 'no library file name in the map');
ok(ids.length > 1000, 'the map holds ' + ids.length + ' controls');
ok(!gone.length, 'every mapped control still has its id in src' + (gone.length ? ': ' + gone.slice(0, 12).join(' ') : ''));
ok(Object.values(map.removed).every(r => typeof r === 'string' && r.length > 8), 'every removed control says why');
ok(!Object.keys(map.removed).some(id => map.controls[id]), 'a removed control is not also mapped');

if (process.env.UI_URL) {
  const r = await crawl(process.env.UI_URL, { log: (m) => console.log('  ' + m) }), seen = r.controls;
  console.log('  not checked: skipped ' + r.skipped.length + ' (' + r.skipped.slice(0, 8).join(' ') + '), failed ' + r.failed.length + ' (' + r.failed.slice(0, 8).join(' ') + '), timed out ' + r.timedOut.length + ' (' + r.timedOut.join(' ') + ')');
  const lost = ids.filter(id => !seen[id] && !map.offCrawl[id]), fresh = Object.keys(seen).filter(id => !map.controls[id] && !map.removed[id] && !dataId.test(id));
  ok(!lost.length, 'every mapped control is reachable (' + ids.length + ')' + (lost.length ? ': ' + lost.length + ' lost: ' + lost.slice(0, 30).join(' ') : ''));
  console.log('  ' + fresh.length + ' new controls' + (fresh.length ? ': ' + fresh.slice(0, 10).join(' ') : ''));
  if (process.argv.includes('--update')) {
    for (const id of fresh) { map.controls[id] = seen[id]; if (!quoted(id)) map.dynamic.push(id); }
    map.dynamic = [...new Set(map.dynamic)].sort();
    map.controls = Object.fromEntries(Object.entries(map.controls).sort(([a], [z]) => a.localeCompare(z)));
    fs.writeFileSync(MAP, JSON.stringify(map, null, 1) + '\n');
    console.log('  map updated');
  }
}
console.log(fail ? fail + ' failed' : 'all passed');
process.exit(fail ? 1 : 0);
