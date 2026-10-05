// Prints what the initial (entry) chunk is made of, grouped by top-level folder / package.
// Usage: node autoresearch-perf/analyze.mjs [--out <dir>] [--top N]
import { build } from 'vite';
import { fileURLToPath } from 'node:url';
import { join, dirname, relative } from 'node:path';
import { tmpdir } from 'node:os';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const top = Number(args[args.indexOf('--top') + 1]) || 40;
const outDir = args.includes('--out') ? args[args.indexOf('--out') + 1] : join(tmpdir(), 'sm-perf-analyze');
let report = null;
const probe = {
  name: 'perf-analyze',
  apply: 'build',
  generateBundle(_, bundle) {
    const chunks = Object.values(bundle).filter(c => c.type === 'chunk');
    const entry = chunks.find(c => c.isEntry && /index/.test(c.fileName)) || chunks.find(c => c.isEntry);
    const groups = {}, mods = [];
    for (const [id, m] of Object.entries(entry.modules)) {
      const rel = relative(app, id.replace(/\0/g, '')).replace(/\\/g, '/');
      const nm = rel.match(/node_modules\/((?:@[^/]+\/)?[^/]+)/);
      const g = nm ? 'npm:' + nm[1] : rel.split('/').slice(0, 3).join('/');
      groups[g] = (groups[g] || 0) + m.renderedLength;
      mods.push([m.renderedLength, rel]);
    }
    const statics = new Set(); const walk = (f) => { if (statics.has(f)) return; statics.add(f); (bundle[f]?.imports || []).forEach(walk); };
    walk(entry.fileName);
    // --why <substring>: the shortest static import chain from main.jsx to each matching module of the entry chunk
    const why = args.includes('--why') ? args[args.indexOf('--why') + 1] : null;
    if (why) {
      const ids = Object.keys(entry.modules), start = ids.find(i => /src[\\/]main\.jsx$/.test(i));
      const prev = new Map([[start, null]]), q = [start];
      while (q.length) { const id = q.shift(); for (const d of (this.getModuleInfo(id) || {}).importedIds || []) if (!prev.has(d) && entry.modules[d]) { prev.set(d, id); q.push(d); } }
      const short = (i) => relative(app, i).replace(/\\/g, '/');
      for (const id of ids.filter(i => i.includes(why)).slice(0, 15)) { const c = []; for (let x = id; x; x = prev.get(x)) c.unshift(short(x)); console.log('WHY', c.join(' -> ')); }
    }
    report = { entry: entry.fileName, bytes: entry.code.length, staticImports: [...statics], groups: Object.entries(groups).sort((a, b) => b[1] - a[1]), mods: mods.sort((a, b) => b[0] - a[0]) };
  },
};
await build({ root: app, logLevel: 'error', build: { outDir, emptyOutDir: true }, plugins: [probe] });
const k = (n) => (n / 1024).toFixed(1).padStart(8) + ' KB';
console.log('entry', report.entry, k(report.bytes), 'static deps', report.staticImports.length);
console.log('\n-- groups --');
for (const [g, n] of report.groups.slice(0, top)) console.log(k(n), g);
console.log('\n-- modules --');
for (const [n, m] of report.mods.slice(0, top)) console.log(k(n), m);
