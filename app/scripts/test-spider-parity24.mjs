// Spider parity on the 24 road/CS samples (E-3 gate, F162/F163/F166 + row gaps).
//   node scripts/test-spider-parity24.mjs [--json <path>] [--min-rows N] [--min-finish N]
// Needs AIRL_SPIDER_PACK (the owner's pack of the 31 sample .sprj projects and Spider's own *_oper.txt exports).
// Unset: prints SKIP and exits 0 (CI has no pack). Set: imports every 1km_(road|CS)*.sprj in
// runs/20261104-1816-useinsched-sweep/data with the repo's own decoder and leveller, levels it with runSpiderLevel under
// four option sets (start asc, alapStart asc, alapFinish asc, and the app default), and compares every activity Start and Fin
// to Spider's exported *_oper.txt (to the second, the precision of the export). Prints a table per file and totals; --min-rows
// and --min-finish gate the app-default totals (exit 1 when they fall short), --json writes the full results.
//
// The app default is the priority a freshly imported Spider project levels with (state/spider.js NO_LEVEL): alapFinish asc (least float) since F163.
import fs from 'node:fs';
import path from 'node:path';
import { sprjToSpiderJSON } from '../src/io/sprj.js';
import { reduceSpiderSource } from '../src/io/spider.js';
import { runSpiderLevel } from '../src/analysis/parity/spiderLevel.js';

const APP_DEFAULT = { field: 'alapFinish', direction: 'asc', variant: 'advance' };
const OPTION_SETS = [
  { name: 'start', o: { field: 'start', direction: 'asc', variant: 'advance' } },
  { name: 'alapStart', o: { field: 'alapStart', direction: 'asc', variant: 'advance' } },
  { name: 'alapFinish', o: { field: 'alapFinish', direction: 'asc', variant: 'advance' } },
  { name: 'default', o: APP_DEFAULT },
];

const argv = process.argv.slice(2);
const flag = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const jsonPath = flag('--json');
const minRows = flag('--min-rows');
const minFinish = flag('--min-finish');

const PACK = process.env.AIRL_SPIDER_PACK;
if (!PACK) { console.log('SKIP: test:spider-parity24 needs AIRL_SPIDER_PACK (the owner\'s Spider pack; see docs/TESTS.md)'); process.exit(0); }

const dataDir = path.join(PACK, 'runs', '20261104-1816-useinsched-sweep', 'data');
const refDir = path.join(PACK, 'ref');
if (!fs.existsSync(dataDir)) { console.error(`FAIL: no sample data at ${dataDir} (AIRL_SPIDER_PACK set but the sweep folder is missing)`); process.exit(1); }

// Spider export date ("m/d/yy  HH:MM:SS") and a millisecond instant -> the same "YYYY-MM-DD HH:MM:SS" string (UTC, seconds).
const iso = (ms) => (Number.isFinite(ms) ? new Date(ms).toISOString().replace('T', ' ').slice(0, 19) : '-');
const sp = (d) => { const m = String(d ?? '').trim().match(/(\d+)\/(\d+)\/(\d+)\s+(\S+)/); return m ? `20${m[3]}-${m[1]}-${m[2]} ${m[4]}` : '-'; };

const readOper = (file) => {
  const text = fs.readFileSync(file, 'latin1');
  const lines = text.split(/\r?\n/);
  const H = lines[0].split('\t');
  const ix = (n) => H.indexOf(n);
  const byCode = {};
  for (const l of lines.slice(1)) { const c = l.split('\t'); if (c[0]) byCode[c[0]] = { row: c, start: c[ix('Start')], fin: c[ix('Fin')] }; }
  return byCode;
};

const files = fs.readdirSync(dataDir).filter((f) => /^1km_(road|CS).*\.sprj$/.test(f)).sort();
const results = {};
let fileCount = 0, rowsAll = 0, matchAll = 0, finAll = 0;
const perSet = Object.fromEntries(OPTION_SETS.map((s) => [s.name, { rows: 0, match: 0, fin: 0, exact: 0 }]));

for (const f of files) {
  const key = f.replace('.sprj', '').replace('.', '_');
  const oper = path.join(refDir, key, 'txt', key + '_oper.txt');
  if (!fs.existsSync(oper)) continue;
  fileCount++;
  const S = readOper(oper);
  const src = reduceSpiderSource(sprjToSpiderJSON(new Uint8Array(fs.readFileSync(path.join(dataDir, f))), { name: f }));
  const project = { spiderSource: src };
  const out = { file: f, sets: {} };
  for (const { name, o } of OPTION_SETS) {
    const run = runSpiderLevel(project, { unit: 1000, ...(o || {}) });
    let match = 0, finOnly = 0, rows = 0, fin = '-', spiderFin = '-', dh = null;
    if (run.ok) {
      run.net.tasks.forEach((tk, i) => {
        const s = S[tk.code]; if (!s) return;
        rows++;
        // the displayed start: run.rows.get(code).start is the ACTUAL start of an activity in progress, which is what Spider's Start column shows
        // (its AsapStart is the resume point). Compare like with like, not the resume point res.S[i] against Spider's Start.
        const row = run.rows.get(tk.code);
        const a = [iso(row ? row.start : run.res.S[i]), iso(run.res.F[i])], sS = sp(s.start), sF = sp(s.fin);
        if (a[0] === sS && a[1] === sF) match++;
        if (a[1] === sF) finOnly++;
        if (tk.code === 'fin') fin = a[1];
      });
      spiderFin = sp(S.fin && S.fin.fin);
      dh = Date.parse(fin + 'Z') - Date.parse(spiderFin + 'Z');
      dh = Number.isFinite(dh) ? dh / 36e5 : null;
    }
    out.sets[name] = { match, finOnly, rows, fin, spiderFin, dh: dh == null ? null : Math.round(dh * 10000) / 10000 };
    const ps = perSet[name]; ps.rows += rows; ps.match += match; ps.fin += finOnly; if (dh === 0) ps.exact++;
    if (name === 'default') { rowsAll += rows; matchAll += match; finAll += finOnly; }
  }
  results[f] = out;
  const line = OPTION_SETS.map((s) => { const r = out.sets[s.name]; return `${s.name}:${r.match}/${r.rows} f${r.finOnly} ${r.dh == null ? 'err' : r.dh >= 0 ? '+' : ''}${r.dh}h`; }).join(' | ');
  console.log(f.padEnd(26) + line);
}

console.log('\nTotals over ' + fileCount + ' files:');
const tot = OPTION_SETS.map((s) => { const p = perSet[s.name]; return `  ${s.name}: ${p.match}/${p.rows} start+finish, ${p.fin}/${p.rows} finish, ${p.exact}/${fileCount} finish exact`; }).join('\n');
console.log(tot);

let fail = false;
if (minRows != null && matchAll < +minRows) { console.error(`FAIL: default start+finish matches ${matchAll} < --min-rows ${minRows}`); fail = true; }
if (minFinish != null && finAll < +minFinish) { console.error(`FAIL: default finish-only matches ${finAll} < --min-finish ${minFinish}`); fail = true; }

if (jsonPath) fs.writeFileSync(jsonPath, JSON.stringify(results, null, 1));
process.exit(fail ? 1 : 0);
