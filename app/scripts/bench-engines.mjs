// Engine benchmark against Primavera P6 and Spider Project (OPT-022), in the manner of PlanLab's resource-scheduling benchmark blog
// (https://www.planlab.ai/blog/resource-scheduling-benchmarks): the same PSPLIB instance scheduled by each engine, makespans compared.
//
//   P6 side:     every PSPLIB instance (.sm) in the owner's dataset is paired with the XER P6 exported for it (.sm.xer). The P6 makespan
//                is read from the XER's TASK early_start_date / early_end_date (see docs/references/engine-benchmark.md for why that
//                column and what it turned out to hold) and its dates are checked for precedence and capacity feasibility with the
//                engine's own auditSchedule. An infeasible P6 schedule is counted, never compared as a levelled result.
//   Spider side: Spider Project JSON exports that carry Spider's own levelled dates (the *RSC* exports); Spider span in working days of
//                the project calendar vs SchedMate on the same imported project.
//   SchedMate:   CPM lower bound, AIRL one-pass levelling (the Level button: airl + LST order) and the AIRL optimiser best (the Optimize
//                button: createOptimizer, fixed seed, fixed evaluations, never wall-clock), replay-verified. Best-known PSPLIB values
//                (j30 proven optima, j60 / j120 heuristic upper bounds) from bench/psplib-best-known.json.
//
//   node scripts/bench-engines.mjs --quick              12 instances per set (the bench-optim spread) + Spider files; writes the TSV + summary
//   node scripts/bench-engines.mjs --set j60            one whole set (append-safe: --append keeps the other sets' rows in the TSV)
//   node scripts/bench-engines.mjs --set j120 --from 300 --to 600 --append    a chunk of a set
//   node scripts/bench-engines.mjs --summary            recompute bench/engines-summary.json from the TSV only (no engine runs)
//   node scripts/bench-engines.mjs --quick --gate       exit 1 when the mean AIRL makespan on the quick subset is > 1 % worse than bench/engines-best.json
//   node scripts/bench-engines.mjs --quick --update     store the quick-subset result as the new best
//   flags: --iters N (default 1500 evaluations per instance), --seed N (default 12), --out <tsv>, --no-spider
// Dataset locations (never copied into the repo): AIRL_PSPLIB_XER_DIR (folders 'j30 xer.tgz', 'j60 xer.tgz', 'j120 xer.tgz'),
// AIRL_SPIDER_BENCH_DIR (Spider JSON exports). Missing = SKIP with a note (CI).
import { existsSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as E from '../src/engine/engine.js';
import { xerToProject } from '../src/io/xer.js';
import { spiderToProject } from '../src/io/spider.js';

export const SEED = 12, ITERS = 1500, TOL = 0.01;
export const SETS = ['j30', 'j60', 'j120'];
const GROUPS = [1, 5, 9, 13, 17, 21, 25, 29, 33, 37, 41, 45]; // the bench-optim spread: every 4th parameter group, instance 1
const BENCH = new URL('../bench/', import.meta.url);
export const OUT = new URL('engines-results.tsv', BENCH), SUMMARY = new URL('engines-summary.json', BENCH), BEST = new URL('engines-best.json', BENCH);
export const QUICK_OUT = new URL('engines-quick.tsv', BENCH), QUICK_SUMMARY = new URL('engines-quick-summary.json', BENCH); // the gate subset never overwrites the full run
const KNOWN = new URL('psplib-best-known.json', BENCH);
export const XER_DIR = (process.env.AIRL_PSPLIB_XER_DIR || 'C:/Users/Enrico D. Marlon/OneDrive/(88) NexPlan Solutions/P6/(0) All P6/planlabai_dataset/').replace(/\\/g, '/').replace(/\/?$/, '/');
export const SPIDER_DIR = (process.env.AIRL_SPIDER_BENCH_DIR || 'E:/devSchedule/Generative Scheduler/outputs/spider-import-cache/').replace(/\\/g, '/').replace(/\/?$/, '/');

export const COLS = ['id', 'set', 'n', 'cpm_lb', 'p6', 'p6_feasible', 'p6_problems', 'p6_source', 'airl_lst', 'airl', 'airl_ok', 'best_known', 'best_kind',
  'spider', 'd_p6_airl_pct', 'd_airl_lb_pct', 'd_airl_bk_pct', 'd_spider_airl_pct', 'ms', 'note'];

const known = existsSync(KNOWN) ? JSON.parse(readFileSync(KNOWN, 'utf8')) : {};
const bestKnown = (set, id) => known[set] ? { v: known[set].values[id] ?? null, kind: known[set].kind } : { v: null, kind: '' };
const pct = (a, b) => (a == null || b == null || !b ? null : (a - b) / b * 100);
const fmt = v => (v == null ? '' : typeof v === 'number' ? (Number.isInteger(v) ? String(v) : v.toFixed(3)) : String(v));

/** The PSPLIB instances on disk for a set: [{id, set, sm, xer}] sorted by parameter group / instance; `quick` = the bench-optim spread. */
export function listInstances(set, { quick = false } = {}) {
  const dir = `${XER_DIR}${set} xer.tgz/`;
  if (!existsSync(dir)) return [];
  const smFiles = readdirSync(dir).filter(f => /^j\d+_\d+\.sm$/.test(f));
  const rows = smFiles.map(f => ({ id: f.replace(/\.sm$/, ''), set, sm: dir + f, xer: existsSync(dir + f + '.xer') ? dir + f + '.xer' : null }));
  const key = id => id.slice(set.length).split('_').map(Number); // j12051_2 -> [51, 2] (parameter group, instance)
  rows.sort((a, b) => key(a.id)[0] - key(b.id)[0] || key(a.id)[1] - key(b.id)[1]);
  return quick ? rows.filter(r => GROUPS.includes(key(r.id)[0]) && key(r.id)[1] === 1) : rows;
}

/** P6's schedule as the XER carries it, as an engine result {S, F, usage, makespan} shifted so the earliest start is day 0. */
export function p6Result(px, meta) {
  const d = meta.p6Dates || {}; const ids = px.activities.map(a => a.id).filter(i => d[i] && d[i].ESd != null && d[i].EFd != null);
  if (ids.length !== px.activities.length) return null;
  const s0 = Math.min(...ids.map(i => d[i].ESd)); const S = {}, F = {}; let makespan = 0;
  for (const i of ids) { S[i] = d[i].ESd - s0; F[i] = d[i].EFd - s0; makespan = Math.max(makespan, F[i]); }
  const usage = {}; for (const r of px.resources) usage[r.id] = new Int32Array(makespan + 2);
  for (const a of px.activities) for (const r in a.req || {}) if (usage[r]) for (let t = S[a.id]; t < F[a.id]; t++) usage[r][t] += a.req[r];
  return { S, F, usage, makespan };
}

/** Sanity: the XER describes the same problem as the .sm (activity count, link count, durations, capacities). */
function sameProblem(sm, px) {
  const sig = p => [p.activities.length, p.activities.reduce((s, a) => s + a.preds.length, 0), p.activities.reduce((s, a) => s + a.dur, 0), p.resources.map(r => r.cap).sort((a, b) => a - b).join(',')].join('|');
  return sig(sm) === sig(px) ? '' : `xer differs from sm (${sig(sm)} vs ${sig(px)})`;
}

export function optimise(project, { seed = SEED, iters = ITERS } = {}) {
  const opt = E.createOptimizer(project, { objective: 'time', seed, iters }), total = opt.total ?? iters;
  while (opt.iter < total) opt.step();
  const res = opt.best.res;
  return { makespan: res.makespan, ok: res.ok && !res.overloads.length && E.airl(project, opt.best.order).makespan === res.makespan };
}

export function runInstance(inst, opts = {}) {
  const t0 = Date.now(); const row = { id: inst.id, set: inst.set, note: '' };
  let sm; try { sm = E.buildFromSMText(readFileSync(inst.sm, 'utf8'), inst.id); } catch (e) { return { ...row, note: 'skip: sm parse: ' + e.message }; }
  row.n = sm.activities.length; row.cpm_lb = E.solveCPM(sm).makespan;
  const bk = bestKnown(inst.set, inst.id); row.best_known = bk.v; row.best_kind = bk.v == null ? '' : bk.kind;
  if (inst.xer) {
    try {
      const { project: px, meta } = xerToProject(readFileSync(inst.xer, 'utf8'));
      const diff = sameProblem(sm, px); if (diff) row.note += diff + '; ';
      const r = p6Result(px, meta);
      if (!r) row.note += 'xer: early dates missing; ';
      else {
        const au = E.auditSchedule(px, r); row.p6 = r.makespan; row.p6_feasible = au.ok ? 1 : 0; row.p6_problems = au.problems.length;
        row.p6_source = 'TASK.early_start_date/early_end_date';
        if (!au.ok) row.note += 'p6 dates infeasible: ' + au.problems[0] + '; ';
      }
    } catch (e) { row.note += 'xer parse: ' + e.message + '; '; }
  } else row.note += 'no xer; ';
  row.airl_lst = E.airl(sm, E.makeOrder(sm, 'LST')).makespan;
  const o = optimise(sm, opts); row.airl = o.makespan; row.airl_ok = o.ok ? 1 : 0;
  row.d_p6_airl_pct = row.p6_feasible ? pct(row.p6, row.airl) : null;
  row.d_airl_lb_pct = pct(row.airl, row.cpm_lb); row.d_airl_bk_pct = pct(row.airl, row.best_known);
  row.ms = Date.now() - t0; row.note = row.note.trim();
  return row;
}

/** Spider exports that carry Spider's levelled dates: the *RSC* files. Span and makespans in WORKING days of the project calendar. */
export function listSpider() {
  if (!existsSync(SPIDER_DIR)) return [];
  return readdirSync(SPIDER_DIR).filter(f => /\.json$/i.test(f) && /rsc/i.test(f)).sort().map(f => ({ id: f.replace(/\.json$/i, ''), set: 'spider', file: SPIDER_DIR + f }));
}

export function runSpider(inst, opts = {}) {
  const t0 = Date.now(); const row = { id: inst.id, set: 'spider', note: '' };
  let project, meta;
  try { ({ project, meta } = spiderToProject(readFileSync(inst.file, 'utf8'))); } catch (e) { return { ...row, note: 'skip: spider parse: ' + e.message }; }
  const cal = project.calendars[project.activities[0]?.cal] || Object.values(project.calendars)[0];
  const wd = (s, f) => (cal ? E.wdBetween(cal, s, f) : f - s);
  const d = meta.spiderDates || {}; const ids = project.activities.map(a => a.id).filter(i => d[i] && d[i].startDay != null && d[i].finDay != null);
  row.n = project.activities.length;
  if (ids.length) { const s0 = Math.min(...ids.map(i => d[i].startDay)), f1 = Math.max(...ids.map(i => d[i].finDay)); row.spider = wd(s0, f1); row.p6_source = 'activities[].Start/Fin (levelled export)'; }
  else row.note += 'no Spider dates; ';
  if (!project.activities.some(a => Object.keys(a.req || {}).length)) row.note += 'no resource demand imported (Spider levelled through resource dependencies only); ';
  row.cpm_lb = wd(0, E.solveCPM(project).makespan);
  row.airl_lst = wd(0, E.airl(project, E.makeOrder(project, 'LST')).makespan);
  const o = optimise(project, opts); row.airl = wd(0, o.makespan); row.airl_ok = o.ok ? 1 : 0;
  row.d_spider_airl_pct = pct(row.spider, row.airl); row.d_airl_lb_pct = pct(row.airl, row.cpm_lb);
  row.ms = Date.now() - t0; row.note = (row.note + 'hour-grid Spider vs day-grid AIRL, working days').trim();
  return row;
}

export const toTSV = rows => [COLS.join('\t'), ...rows.map(r => COLS.map(c => fmt(r[c])).join('\t'))].join('\n') + '\n';
export function readTSV(file = OUT) {
  if (!existsSync(file)) return [];
  const [head, ...lines] = readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean); const cols = head.split('\t');
  return lines.map(l => { const r = {}; l.split('\t').forEach((v, i) => { r[cols[i]] = v === '' ? null : /^-?\d+(\.\d+)?$/.test(v) ? +v : v; }); return r; });
}

const mean = xs => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
/** Per-set figures computed from the rows only (the headline numbers must come from the TSV, never from a hand count). */
export function summarize(rows) {
  const out = { sets: {}, spider: null };
  for (const set of SETS) {
    const rs = rows.filter(r => r.set === set && r.airl != null); if (!rs.length) continue;
    const feas = rs.filter(r => r.p6_feasible === 1), bk = rs.filter(r => r.best_known != null);
    out.sets[set] = {
      instances: rs.length, skipped: rows.filter(r => r.set === set && r.airl == null).length,
      p6_with_xer: rs.filter(r => r.p6 != null).length, p6_feasible: feas.length, p6_infeasible: rs.filter(r => r.p6_feasible === 0).length,
      p6_equals_cpm: rs.filter(r => r.p6 != null && r.p6 === r.cpm_lb).length,
      // the PlanLab figure, on the instances where P6's dates are a feasible levelled schedule only
      p6_longer_than_airl_mean_pct: mean(feas.map(r => r.d_p6_airl_pct)),
      airl_le_p6: feas.filter(r => r.airl <= r.p6).length, airl_eq_p6: feas.filter(r => r.airl === r.p6).length, airl_gt_p6: feas.filter(r => r.airl > r.p6).length,
      airl_mean: mean(rs.map(r => r.airl)), airl_lst_mean: mean(rs.map(r => r.airl_lst)),
      airl_dev_lb_mean_pct: mean(rs.map(r => r.d_airl_lb_pct)), airl_lst_dev_lb_mean_pct: mean(rs.map(r => pct(r.airl_lst, r.cpm_lb))),
      p6_dev_lb_mean_pct: mean(feas.map(r => pct(r.p6, r.cpm_lb))),
      best_known_kind: bk[0]?.best_kind || '', airl_dev_bk_mean_pct: mean(bk.map(r => r.d_airl_bk_pct)),
      airl_at_best_known: bk.filter(r => r.airl <= r.best_known).length, with_best_known: bk.length,
      airl_infeasible: rs.filter(r => r.airl_ok === 0).length, ms: rs.reduce((s, r) => s + (r.ms || 0), 0),
    };
  }
  const sp = rows.filter(r => r.set === 'spider' && r.airl != null && r.spider != null);
  if (sp.length) out.spider = { files: sp.length, spider_longer_than_airl_mean_pct: mean(sp.map(r => r.d_spider_airl_pct)), airl_le_spider: sp.filter(r => r.airl <= r.spider).length, airl_eq_spider: sp.filter(r => r.airl === r.spider).length, airl_gt_spider: sp.filter(r => r.airl > r.spider).length, unit: 'working days' };
  return out;
}

/** Gate: mean AIRL makespan on the quick subset vs the stored best, per set; > tol worse (or an infeasible plan) fails. */
export function gate(rows, stored, tol = TOL) {
  const res = { sets: {}, failed: [], fresh: [] };
  for (const set of SETS) {
    const rs = rows.filter(r => r.set === set && r.airl != null); if (!rs.length) continue;
    const m = mean(rs.map(r => r.airl)), best = stored[set]?.airl_mean ?? null, change = best ? (m - best) / best : 0;
    const bad = rs.filter(r => r.airl_ok === 0).map(r => r.id);
    res.sets[set] = { n: rs.length, airl_mean: m, stored: best, change_pct: change * 100, pass: change <= tol + 1e-9 && !bad.length };
    if (best == null) res.fresh.push(set); if (!res.sets[set].pass) res.failed.push(set + (bad.length ? ' (infeasible: ' + bad.join(', ') + ')' : ''));
  }
  return res;
}

const arg = (name, dflt) => { const i = process.argv.indexOf(name); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt; };
const has = name => process.argv.includes(name);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(BENCH, { recursive: true });
  const quick = has('--quick'), opts = { seed: +arg('--seed', SEED), iters: +arg('--iters', ITERS) };
  const out = arg('--out', null) ? new URL('file:///' + arg('--out').replace(/\\/g, '/')) : quick ? QUICK_OUT : OUT, summaryFile = quick ? QUICK_SUMMARY : SUMMARY;
  let rows;
  if (has('--summary')) rows = readTSV(out);
  else {
    const sets = arg('--set', null) ? [arg('--set')] : [...SETS, 'spider'];
    const from = +arg('--from', 0), to = +arg('--to', Infinity);
    const t0 = Date.now(); rows = has('--append') ? readTSV(out).filter(r => !sets.includes(r.set)) : [];
    for (const set of sets) {
      if (set === 'spider') { if (has('--no-spider')) continue; const list = listSpider(); if (!list.length) { console.log(`SKIP spider: no RSC exports under ${SPIDER_DIR}`); continue; } for (const s of list) { const r = runSpider(s, opts); rows.push(r); console.log(`${r.id.padEnd(50)} spider ${fmt(r.spider).padStart(4)} airl ${fmt(r.airl).padStart(4)} lb ${fmt(r.cpm_lb).padStart(4)} wd  ${r.note}`); } continue; }
      const list = listInstances(set, { quick }).slice(from, to);
      if (!list.length) { console.log(`SKIP ${set}: no instances under ${XER_DIR}${set} xer.tgz/ (set AIRL_PSPLIB_XER_DIR)`); continue; }
      console.log(`${set}: ${list.length} instances, ${opts.iters} evaluations, seed ${opts.seed}`);
      for (const inst of list) { const r = runInstance(inst, opts); rows.push(r); console.log(`${r.id.padEnd(10)} n ${String(r.n).padStart(3)} lb ${fmt(r.cpm_lb).padStart(4)} p6 ${fmt(r.p6).padStart(4)}${r.p6_feasible === 0 ? '!' : ' '} lst ${fmt(r.airl_lst).padStart(4)} airl ${fmt(r.airl).padStart(4)} bk ${fmt(r.best_known).padStart(4)}  ${r.ms} ms${r.note ? '  ' + r.note.slice(0, 80) : ''}`); }
      writeFileSync(out, toTSV(rows)); // progress survives a cut chunk
    }
    writeFileSync(out, toTSV(rows));
    console.log(`\n${rows.length} rows -> ${fileURLToPath(out)} in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
  const summary = { generated: new Date().toISOString(), seed: opts.seed, iters: opts.iters, quick, rows: rows.length, ...summarize(rows) };
  writeFileSync(summaryFile, JSON.stringify(summary, null, 1) + '\n');
  for (const [set, s] of Object.entries(summary.sets)) console.log(`${set}: ${s.instances} run, P6 feasible ${s.p6_feasible}/${s.p6_with_xer} (= CPM in ${s.p6_equals_cpm}); AIRL mean ${s.airl_mean.toFixed(2)} (${s.airl_dev_lb_mean_pct.toFixed(2)} % over CPM LB${s.with_best_known ? `, ${s.airl_dev_bk_mean_pct.toFixed(2)} % over ${s.best_known_kind}, at it on ${s.airl_at_best_known}/${s.with_best_known}` : ''}); P6 longer than AIRL ${s.p6_longer_than_airl_mean_pct == null ? 'n/a' : s.p6_longer_than_airl_mean_pct.toFixed(2) + ' %'} (AIRL <= / = / > P6: ${s.airl_le_p6} / ${s.airl_eq_p6} / ${s.airl_gt_p6})`);
  if (summary.spider) console.log(`spider: ${summary.spider.files} files, Spider longer than AIRL ${summary.spider.spider_longer_than_airl_mean_pct.toFixed(2)} % (AIRL <= / = / > Spider: ${summary.spider.airl_le_spider} / ${summary.spider.airl_eq_spider} / ${summary.spider.airl_gt_spider})`);
  if (quick && (has('--gate') || has('--update'))) {
    const stored = existsSync(BEST) ? JSON.parse(readFileSync(BEST, 'utf8')) : {};
    const g = gate(rows, stored);
    for (const [set, s] of Object.entries(g.sets)) console.log(`gate ${set}: mean ${s.airl_mean.toFixed(3)} vs stored ${s.stored == null ? 'new' : s.stored.toFixed(3)}  ${s.change_pct.toFixed(2)} %${s.pass ? '' : '  FAIL'}`);
    if (has('--update')) { writeFileSync(BEST, JSON.stringify({ seed: opts.seed, iters: opts.iters, ...Object.fromEntries(Object.entries(g.sets).map(([k, s]) => [k, { n: s.n, airl_mean: s.airl_mean }])) }, null, 1) + '\n'); console.log('stored bests written'); }
    else if (g.failed.length) { console.error(`\nFAILED: mean AIRL makespan more than ${TOL * 100} % worse than the stored best (or infeasible): ${g.failed.join(', ')}`); process.exit(1); }
  }
}
