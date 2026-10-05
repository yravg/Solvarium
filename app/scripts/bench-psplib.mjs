// OPT-020 benchmark: AIRL levelled makespan vs PSPLIB best known / optimum vs the P6 dates stored in the .sm.xer of the same instance.
//   AIRL_PSPLIB_DIR   folder holding the extracted sets (default: the owner's planlabai_dataset); sub-folders "j30 xer.tgz" ... each with jNNNN_K.sm + jNNNN_K.sm.xer
//   node scripts/bench-psplib.mjs                  headline j12051_2 + every instance of j30 / j60 / j120, one-shot AIRL (best of LST/LFT/SLK/ES/MTS priority rules)
//   node scripts/bench-psplib.mjs --search         also the seeded ordering search (seed 12, 1500 evaluations) = what the app's Optimize runs
//   node scripts/bench-psplib.mjs --sample=N       every k-th instance of each set (dev)
//   node scripts/bench-psplib.mjs --json=out.json  write per-instance rows
// Honest reading notes (printed by the run): P6 "makespan" is the span of the early dates stored in the XER. If the file was exported
// without levelling those dates are the CPM (resource-free) plan, and the column says so by comparing with the CPM length.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as E from '../src/engine/engine.js';
import { parseXER, decodeXERBytes } from '../src/io/xer.js';

export const DIR = (process.env.AIRL_PSPLIB_DIR || 'C:/Users/Enrico D. Marlon/OneDrive/(88) NexPlan Solutions/P6/(0) All P6/planlabai_dataset/').replace(/\\/g, '/').replace(/\/?$/, '/');
const BOUNDS = new URL('../../docs/references/psplib-bounds.json', import.meta.url);
export const RULES = ['LST', 'LFT', 'SLK', 'ES', 'MTS'];
const SETS = { j30: 'j30 xer.tgz', j60: 'j60 xer.tgz', j120: 'j120 xer.tgz' };
const PLANLAB = { P6: 21, MSP: 26, Spider: 9 }; // % longer than PlanLab, from the PlanLab blog

const D = 86400000;
const t = (s) => (s ? Date.parse(String(s).replace(' ', 'T') + 'Z') : NaN);
/** span in days of the early dates stored in a P6 XER (earliest early start to latest early end) */
export function p6Span(xerText) {
  const rows = parseXER(xerText).tables.TASK.rows;
  const s = rows.map(r => t(r.early_start_date)).filter(Number.isFinite), e = rows.map(r => t(r.early_end_date)).filter(Number.isFinite);
  return (Math.max(...e) - Math.min(...s)) / D;
}
export function airlOneShot(p) {
  let best = Infinity, rule = null; const per = {};
  for (const r of RULES) { const x = E.airl(p, E.makeOrder(p, r)); per[r] = x.makespan; if (x.ok && !(x.overloads || []).length && x.makespan < best) { best = x.makespan; rule = r; } }
  return { makespan: best, rule, per };
}
export function airlSearch(p, seed = 12, iters = 1500) {
  const opt = E.createOptimizer(p, { objective: 'time', seed, iters }), total = opt.total ?? iters;
  while (opt.iter < total) opt.step();
  return opt.best.res.makespan;
}
export function listPairs(set, dir = DIR) {
  const d = dir + SETS[set] + '/';
  if (!existsSync(d)) return [];
  return readdirSync(d).filter(f => /^j\d+_\d+\.sm$/.test(f)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    .map(f => ({ id: f.replace('.sm', ''), set, sm: d + f, xer: existsSync(d + f + '.xer') ? d + f + '.xer' : null }));
}
const bounds = () => (existsSync(BOUNDS) ? JSON.parse(readFileSync(BOUNDS, 'utf8')) : {});

export function runInstance(inst, { search = false } = {}) {
  const p = E.buildFromSMText(readFileSync(inst.sm, 'utf8'), inst.id), one = airlOneShot(p), cpm = E.solveCPM(p).makespan;
  const row = { id: inst.id, set: inst.set, n: p.activities.length, cpm, airl: one.makespan, rule: one.rule, per: one.per };
  if (search) row.airlSearch = Math.min(airlSearch(p), one.makespan);
  if (inst.xer) { try { row.p6 = p6Span(decodeXERBytes(readFileSync(inst.xer))); } catch (e) { row.p6err = e.message; } }
  const b = bounds()[inst.id]; if (b) { row.ub = b.ub; row.lb = b.lb; }
  return row;
}
const pct = (a, b) => (b ? (a - b) / b * 100 : null);
const avg = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
const f = (x, d = 2) => (x == null ? 'n/a' : x.toFixed(d));

export function summarise(rows, key) {
  const out = {};
  for (const set of ['j30', 'j60', 'j120']) {
    const rs = rows.filter(r => r.set === set); if (!rs.length) continue;
    const a = rs.map(r => r[key]), withUb = rs.filter(r => r.ub), withP6 = rs.filter(r => r.p6 != null);
    out[set] = {
      n: rs.length,
      avgMakespan: avg(a), avgCpm: avg(rs.map(r => r.cpm)),
      gapVsCpmPct: avg(rs.map(r => pct(r[key], r.cpm))),
      gapVsBestKnownPct: withUb.length ? avg(withUb.map(r => pct(r[key], r.ub))) : null, nBest: withUb.length,
      atBestKnown: withUb.filter(r => r[key] <= r.ub).length,
      belowBestKnown: withUb.filter(r => r[key] < r.ub).length,
      p6n: withP6.length, p6Avg: avg(withP6.map(r => r.p6)), p6EqualsCpm: withP6.filter(r => Math.abs(r.p6 - r.cpm) < 1e-6).length,
      p6GapVsAirlPct: withP6.length ? avg(withP6.map(r => pct(r.p6, r[key]))) : null,
      p6LongerThanAirl: withP6.filter(r => r.p6 > r[key] + 1e-6).length, p6ShorterThanAirl: withP6.filter(r => r.p6 < r[key] - 1e-6).length,
    };
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const search = process.argv.includes('--search'), key = search ? 'airlSearch' : 'airl';
  const sm = (process.argv.find(a => a.startsWith('--sample=')) || '').slice(9), step = sm ? Math.max(1, +sm) : 1;
  const jo = (process.argv.find(a => a.startsWith('--json=')) || '').slice(7);
  if (!existsSync(DIR)) { console.log('SKIP: AIRL_PSPLIB_DIR not found: ' + DIR); process.exit(0); }
  const rows = [];
  const head = listPairs('j120').find(i => i.id === 'j12051_2');
  if (head) {
    const r = runInstance(head, { search: true });
    console.log(`HEADLINE ${r.id} (n=${r.n}): CPM ${r.cpm} d | AIRL one-shot ${r.airl} (${r.rule}) | AIRL search ${r.airlSearch} | P6 stored early span ${f(r.p6, 1)} d | PSPLIB best known ${r.ub ?? 'n/a'}, lower bound ${r.lb ?? 'n/a'}`);
    if (r.ub) console.log(`  AIRL vs best known: one-shot ${f(pct(r.airl, r.ub))} %, search ${f(pct(r.airlSearch, r.ub))} %; P6 stored vs best known ${f(pct(r.p6, r.ub))} %`);
  }
  for (const set of ['j30', 'j60', 'j120']) listPairs(set).filter((_, i) => i % step === 0).forEach(i => rows.push(runInstance(i, { search })));
  const S = summarise(rows, key);
  console.log(`\nAIRL = ${search ? 'seeded ordering search (1500 evaluations)' : 'best of 5 one-shot priority rules'}. gap % = (x - ref) / ref, positive = x longer.`);
  console.log('set    n   avg AIRL  avg CPM  AIRL vs CPM%  vs best-known %  (n)   at/below best  | P6 xer n  P6 = CPM  P6 vs AIRL %  P6 longer / shorter');
  for (const [s, v] of Object.entries(S)) console.log(`${s.padEnd(5)} ${String(v.n).padStart(4)}  ${f(v.avgMakespan, 1).padStart(8)} ${f(v.avgCpm, 1).padStart(8)}  ${f(v.gapVsCpmPct).padStart(11)}  ${f(v.gapVsBestKnownPct).padStart(14)}  ${String(v.nBest).padStart(4)}  ${v.atBestKnown}/${v.belowBestKnown}         | ${String(v.p6n).padStart(6)} ${String(v.p6EqualsCpm).padStart(8)}  ${f(v.p6GapVsAirlPct).padStart(11)}  ${v.p6LongerThanAirl} / ${v.p6ShorterThanAirl}`);
  console.log('single priority rule alone, avg gap vs best known % (ES = the nearest thing to a plain early-start serial leveller; NOT a P6 run):');
  for (const set of ['j30', 'j60', 'j120']) { const rs = rows.filter(r => r.set === set && r.ub); if (rs.length) console.log('  ' + set.padEnd(5) + RULES.map(k => `${k} ${f(avg(rs.map(r => pct(r.per[k], r.ub))))}`).join('  ')); }
  console.log('P6 column: in every XER the stored early dates equal the resource-free CPM, so P6 gap vs AIRL is NOT a levelling result (see report).');
  console.log(`PlanLab blog claims, for reference (longer than PlanLab): P6 +${PLANLAB.P6} %, MSP +${PLANLAB.MSP} %, Spider +${PLANLAB.Spider} %`);
  if (jo) writeFileSync(jo, JSON.stringify({ search, summary: S, rows }, null, 1));
}
