// Audit v2 W8: the Rust engine (engine-rs, `solvarium check`) as an independent calculator of the two built-in demos, against the JS engine
// and the numbers the owner's audit quotes. Demo data only (Riverside Depot = engine.js buildConstruction, 1km road #5 = the shipped
// public/uploads/spider-demo/1km_road_5.json). Prints the findings table; fails on a JS / Rust difference or a missed audit value.
// What Rust does not cover (Spider minute CPM dates, Spider RSC, Spider drag, progress / data date) is printed as "JS only".
// The Rust half SKIPS (exit 0 after the JS checks) when no cargo is installed (PATH or ~/.cargo/bin).
// Usage: node scripts/test-rust-check.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { isDeepStrictEqual } from 'node:util';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as E from '../src/engine/engine.js';
import { spiderToProject, reduceSpiderSource } from '../src/io/spider.js';
import { spiderAnalysis } from '../src/analysis/parity/api.js';
import { spiderFloatSet } from '../src/analysis/parity/spiderFloats.js';
import { computeSpiderDrag } from '../src/analysis/parity/spiderDrag.js';
import { runSpiderLevel, runSpiderRscDrag } from '../src/analysis/parity/spiderLevel.js';
import { floatNetInput, floatBaseInput } from '../src/engine/engineApi.js';

const here = dirname(fileURLToPath(import.meta.url));
const manifest = join(here, '..', '..', 'engine-rs', 'Cargo.toml');
const home = join(homedir(), '.cargo', 'bin', process.platform === 'win32' ? 'cargo.exe' : 'cargo');
const cargo = spawnSync('cargo', ['--version']).status === 0 ? 'cargo' : existsSync(home) ? home : null;
if (cargo) { // build once, then run the binary (cargo run would rebuild-check per call)
  const b = spawnSync(cargo, ['build', '-q', '--manifest-path', manifest, '-p', 'solvarium-cli'], { stdio: 'inherit' });
  if (b.status !== 0) { console.log('FAIL  cargo build -p solvarium-cli'); process.exit(1); }
}
const targetDir = process.env.CARGO_TARGET_DIR || join(here, '..', '..', 'engine-rs', 'target');
const bin = join(targetDir, 'debug', process.platform === 'win32' ? 'solvarium.exe' : 'solvarium');
const rust = (kind, input) => {
  if (!cargo) return null;
  const r = spawnSync(bin, ['check', kind], { input: JSON.stringify(input), maxBuffer: 1 << 28, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`solvarium check ${kind}: ${r.stderr || r.error}`);
  return JSON.parse(r.stdout);
};

const table = [];
let fails = 0;
const row = (number, js, rs, audit, verdict) => { table.push({ number, js, rs: rs ?? 'JS only', audit: audit ?? '-', verdict }); if (verdict.startsWith('FAIL')) fails++; };
const same = (a, b) => isDeepStrictEqual(JSON.parse(JSON.stringify(a)), b); // key order is not part of the contract
const vs = (js, rs) => (rs == null ? 'JS only (Rust: no port)' : same(js, rs) ? 'JS = Rust' : 'FAIL JS != Rust');
const ddmmmyy = (ms) => new Date(ms).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit', timeZone: 'UTC' }).replace(/ /g, '-');
const iso = (ms) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ');

// ---------------------------------------------------------------- Riverside Depot (day-grid CPM)
console.log('Riverside Depot (buildConstruction, day-grid CPM)');
{
  const p = E.buildConstruction();
  const day0 = Date.UTC(2024, 6, 15); // the KPI date picker default (CLAUDE.md): day 0 = 2024-07-15
  const c = E.solveCPM(p), k = E.computeCosts(p, c), dt = E.computeDragTable(p, { mode: 'cpm' });
  const input = { // the golden cpm.json project input plus the money fields
    horizon: p.horizon, defaultCal: p.defaultCal, dayCost: p.dayCost, deadlineWd: p.deadlineWd, penaltyPerDay: p.penaltyPerDay,
    calendars: Object.values(p.calendars).map(x => ({ id: x.id, name: x.name, week: x.week.map(w => (w ? 1 : 0)), day0: x.day0, horizon: x.horizon, nonWorkDays: x.exceptions ?? [], workDays: x.workExceptions ?? [] })),
    resources: p.resources.map(r => ({ id: r.id, cap: r.cap, rate: r.rate })),
    activities: p.activities.map(a => ({ id: a.id, dur: a.dur, ...(a.cal ? { cal: a.cal } : {}), preds: a.preds, req: a.req || {} })),
  };
  const R = rust('cpm', input);
  const per = (k2) => p.activities.map(a => c[k2][a.id]);
  // finish = the last working day of the CPM (makespan is the exclusive end day)
  const finJs = ddmmmyy(day0 + (c.makespan - 1) * 86400000), finRs = R && ddmmmyy(day0 + (R.makespan - 1) * 86400000);
  row('Riverside finish (CPM)', `${finJs} (day ${c.makespan}, ${c.makespanWd} wd)`, R && `${finRs} (day ${R.makespan}, ${R.makespanWd} wd)`, '20-Nov-24',
    finJs === '20-Nov-24' && (!R || finRs === finJs) ? 'PASS' : 'FAIL');
  const tot = (x) => `Â£${x.total.toLocaleString('en-GB')} (time ${x.timeCost.toLocaleString('en-GB')} + idle ${x.idleCost.toLocaleString('en-GB')} + penalty ${x.penalty})`;
  row('Riverside cost total (CPM plan)', tot(k), R && tot(R.costs), 'Â£1.12m',
    Math.round(k.total / 1e4) === 112 && (!R || R.costs.total === k.total) ? 'PASS' : 'FAIL');
  for (const key of ['ES', 'EF', 'LS', 'LF', 'TF']) row(`Riverside ${key} x 30`, per(key).join(' '), R && R[key].join(' '), null, vs(per(key), R && R[key]));
  const crit = p.activities.filter(a => c.critical.has(a.id)).map(a => a.id);
  row('Riverside critical set', crit.join(' '), R && R.critical.join(' '), null, vs(crit, R && R.critical));
  const dJs = dt.rows.map(r => ({ id: r.id, drag: r.drag, dragWd: r.dragWd, dragCost: r.dragCost, critical: r.critical, float: r.float }));
  row('Riverside CPM drag rows', dJs.filter(r => r.drag).map(r => `${r.id}=${r.drag}`).join(' '), R && R.drag.filter(r => r.drag).map(r => `${r.id}=${r.drag}`).join(' '), null, vs(dJs, R && R.drag));
  const peak = Object.entries(k.idleByRes).filter(([id, x]) => x.peak > p.resources.find(r => r.id === id).cap).map(([id, x]) => `${id} ${x.peak}/${p.resources.find(r => r.id === id).cap}`);
  row('Riverside CPM overloads (peak/cap)', peak.join(', ') || 'none', null, null, 'NOTE: the Â£1.12m prices the unlevelled CPM plan, which overloads these crews');
}

// ---------------------------------------------------------------- 1km road #5 (Spider minute CPM, RSC)
console.log('1km road #5 (shipped Spider demo)');
{
  const f = join(here, '..', 'public', 'uploads', 'spider-demo', '1km_road_5.json');
  if (!existsSync(f)) console.log('  skipped (demo file missing)');
  else {
    const text = readFileSync(f, 'utf8'), conv = spiderToProject(text), p = conv.project || conv;
    p.spiderSource = reduceSpiderSource(text);
    const A = spiderAnalysis(p);
    assert.ok(A && A.ok, `spiderAnalysis failed: ${A && A.error}`);
    const { net, res } = A;
    // Spider's own numbers stored in the file: EarlyStart / EarlyFin = its CPM from the data date (CurTime), Start / Fin = its levelled plan
    const file = JSON.parse(text), stored = new Map(file.activities.map(a => [a.Code, a]));
    const sp = (s) => { const m = s && /^(\d\d)\/(\d\d)\/(\d\d)\s+(\d\d):(\d\d):(\d\d)$/.exec(s.trim()); return m ? Date.UTC(2000 + +m[3], m[1] - 1, +m[2], +m[4], +m[5], +m[6]) : null; };
    const sec = (ms) => Math.round(ms / 1000);
    const mism = (pick, S, F) => net.tasks.flatMap((t, i) => { const a = stored.get(t.code), s = sp(a && a[pick[0]]), f = sp(a && a[pick[1]]); return s == null || (sec(S[i]) === sec(s) && sec(F[i]) === sec(f)) ? [] : [t.code]; });
    const fin = stored.get('fin');
    const cpmBad = mism(['EarlyStart', 'EarlyFin'], res.ES, res.EF);
    row('SP-ROAD-5 Spider CPM finish (from data date)', iso(A.finish), null, '08/02/20 11:32, called "levelled" (B2, E4)',
      sec(A.finish) === sec(sp(fin.EarlyFin)) && !cpmBad.length ? `PASS = Spider EarlyFin ${fin.EarlyFin.trim()}, every stored EarlyStart / EarlyFin to the second; it is the CPM, not the levelled plan` : `FAIL vs Spider EarlyFin (${cpmBad})`);
    const run = runSpiderLevel(p, {});
    assert.ok(run.ok, `runSpiderLevel failed: ${run.error}`);
    // an Active activity: Spider's Start is the actual start, the run's S the resume point at the data date, so its start is reported on its own row
    const active = net.tasks.map(t => t.status === 'Active'), S = net.tasks.map((t, i) => (active[i] ? sp(stored.get(t.code).Start) : run.rows.get(t.code)?.S));
    const F = net.tasks.map(t => run.rows.get(t.code)?.F), rscBad = mism(['Start', 'Fin'], S, F);
    row('SP-ROAD-5 Spider RSC (levelled) finish', iso(run.finish), null, 'not quoted (the audit calls 08-Feb levelled)',
      sec(run.finish) === sec(sp(fin.Fin)) && !rscBad.length ? `PASS = Spider Fin ${fin.Fin.trim()}, every stored Fin and every Start but the Active ones to the second` : `FAIL vs Spider Fin (${rscBad})`);
    for (const t of net.tasks.filter((_, i) => active[i])) {
      const r = run.rows.get(t.code), s = r.start ?? r.S, a = stored.get(t.code); // start = the actual start of an Active row, S = the resume point the levelling books from
      row(`SP-ROAD-5 ${t.code} (Active) levelled start`, iso(s), null, `Spider Start ${a.Start.trim()} (= FactStart)`,
        sec(s) === sec(sp(a.Start)) ? 'PASS' : 'FINDING: the RSC row starts at the resume point after the data date; Spider shows the actual start (progress, W2)');
    }
    // the day-grid copy of a Spider project: before AUD2-B1 it had no data date and laid remaining work from 01-Jan-20 (finish 11-Jan-20, the E4 number);
    // now it carries the status date, so remaining work starts after it (whole days, so it can sit a day off the Spider minute finish)
    const dg = E.solveCPM(p), dgEnd = Date.UTC(2020, 0, 1) + (dg.makespan - 1) * 86400000;
    row('SP-ROAD-5 day-grid CPM finish', `${ddmmmyy(dgEnd)} (day ${dg.makespan}, dataDate ${dg.dataDate})`, null, 'was 2020-01-11 16:00 (E4)',
      dg.dataDate > 0 && dg.makespan > dg.dataDate ? 'PASS: the day grid lays remaining work after the data date (fixed by AUD2-B1); the export writes the Spider finish (AUD2-E4)' : 'FAIL');
    // the Spider float set: JS spiderFloatSet vs Rust solvarium-fields on the same dates and calendars (the RS-FLD.7 request)
    const base = { ES: res.ES, EF: res.EF, LS: res.LS, LF: res.LF, finish: res.finish, es0: res.es0 };
    const set = spiderFloatSet(net, base);
    const calendars = [], at = new Map(), ref = (cal) => { if (!at.has(cal)) { at.set(cal, calendars.length); calendars.push({ starts: cal.starts, ends: cal.ends, unit: cal.unit }); } return at.get(cal); };
    const R = rust('floats', { calendars, request: { op: 'set', net: floatNetInput(net, base, ref), base: floatBaseInput(base) } });
    const js = JSON.parse(JSON.stringify({ rows: set.rows, finish: set.finish }));
    row('SP-ROAD-5 float set (17 rows, every field)', `${js.rows.filter(Boolean).length} rows`, R && `${R.rows.filter(Boolean).length} rows`, null, vs(js, R && { rows: R.rows, finish: R.finish }));
    const tf = (rows) => net.tasks.map((t, i) => `${t.code}=${rows[i] ? +rows[i].tfH.toFixed(2) : '-'}`).join(' ');
    row('SP-ROAD-5 total float (h)', tf(set.rows), R && tf(R.rows), null, R ? vs(set.rows.map(r => r && r.tfH), R.rows.map(r => r && r.tfH)) : 'JS only');
    const cd = computeSpiderDrag(net), h = (c) => +cd.hours[net.tasks.findIndex(t => t.code === c)].toFixed(2);
    row('SP-ROAD-5 CPM drag (h, non-zero)', net.tasks.map((t, i) => (cd.hours[i] ? `${t.code}=${+cd.hours[i].toFixed(2)}` : '')).filter(Boolean).join(' '), null, 'blb -4.17h, srf -5.22h (B8: "resource drag")',
      h('blb') === -4.17 && h('srf') === -5.22 ? 'PASS, but it is logic drag (no resources): SS + FF volume-lag pairs, removing the activity moves its start later' : 'FAIL');
    const rd = runSpiderRscDrag(run);
    row('SP-ROAD-5 RSC drag < 0 (h)', [...rd].filter(([, v]) => v.h < 0).map(([code, v]) => `${code}=${+v.h.toFixed(2)}`).join(' ') || 'none', null, null, 'JS only (Rust: no Spider RSC port); the resource drag, not the numbers B8 quotes');
    const st = {}; for (const t of net.tasks) st[t.status || 'NotStart'] = (st[t.status || 'NotStart'] || 0) + 1;
    row('SP-ROAD-5 data date / progress', `dataDate ${net.dataDate == null ? 'none' : iso(net.dataDate)}; status ${JSON.stringify(st)}`, null, null,
      'JS only: Rust Project::from_json refuses progress and a data date (the app falls back to JS)');
  }
}

console.log('\n| Number | JS | Rust | Audit expects | Verdict |\n|---|---|---|---|---|');
for (const r of table) console.log(`| ${r.number} | ${r.js} | ${r.rs} | ${r.audit} | ${r.verdict} |`);
if (!cargo) console.log('\nSKIP  Rust half: no cargo on PATH or in ~/.cargo/bin');
if (fails) { console.log(`\ntest-rust-check: ${fails} FAIL`); process.exit(1); }
console.log(`\ntest-rust-check: ${table.length} rows, no failure`);
