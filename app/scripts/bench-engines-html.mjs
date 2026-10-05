// Renders the engine benchmark (bench-engines.mjs results) as the owner's page: docs/snapshots/<date>-engine-benchmark.html.
// Every number on the page is computed here from bench/engines-results.tsv (+ the quick TSV); nothing is typed in by hand.
//   node scripts/bench-engines-html.mjs [out.html]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readTSV, summarize, OUT, QUICK_OUT, SETS, SEED, ITERS } from './bench-engines.mjs';

const esc = s => String(s ?? '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const f1 = v => (v == null ? 'n/a' : (Math.round(v * 100) / 100).toFixed(2));
const f2 = v => (v == null ? 'n/a' : v.toFixed(1));
const mean = xs => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

/** app/bench/spider-parity.json, written by test-spider-rsc.mjs when the owner's exports ran (null when absent). */
export function readSpiderParity(file = new URL('../bench/spider-parity.json', import.meta.url)) {
  try { return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null; } catch { return null; }
}

/** Section 3b: Spider engine parity (CPM golden gate, RSC Advance, the Optimization pass) from the parity JSON only. */
export function renderSpiderParity(P) {
  if (!P) return '<h2>3b. Spider engine parity (SolvaSpider)</h2><p>not measured on this machine: <code>app/bench/spider-parity.json</code> is absent (run <code>npm run test:spider-parity</code> with the owner\'s exports)</p>';
  const rsc = P.rsc || [], full = rsc.filter(r => !r.trimmed), trimmed = rsc.filter(r => r.trimmed);
  const exact = full.filter(r => r.starts === r.n && r.finishes === r.n).length;
  const cpm = P.cpm || null;
  const rscRows = rsc.map(r => `<tr><td>${esc(r.key)}</td><td>${r.n}</td><td>${r.starts} / ${r.finishes} of ${r.n}</td><td>${esc(r.field)}</td><td>${esc(r.before)}</td><td><small>${r.trimmed ? 'trimmed export (no calendar tables): same Start / Fin as the Advance export of the project; state unconfirmed by Spider, makespan compared only' : r.starts === r.n && r.finishes === r.n ? 'exact' : 'MISS'}</small></td></tr>`).join('');
  const opt = P.optimiser || [];
  const optRows = opt.map(o => `<tr><td>${esc(o.name)} (${esc(o.key)})</td><td>${o.n}</td><td>${f1(o.advanceH)}</td><td>${f1(o.bestVariantH)}<br><small>${esc(o.bestVariant)}</small></td><td>${f1(o.optimiserH)}<br><small>${o.evaluated} evaluations, seed ${o.seed}, ${o.feasible ? 'feasible' : 'NOT feasible'}</small></td><td>${o.optPlusFileH == null ? 'n/a' : f1(o.optPlusFileH)}${o.optPlusFile ? `<br><small>${esc(o.optPlusFile)}${o.comparable === false ? ' (not comparable: other capacity / Prior)' : ''}${o.optPlusTrimmed ? ' (trimmed, unconfirmed)' : ''}</small>` : ''}</td><td>${o.optPlusFileH == null ? 'n/a' : o.reached ? 'reached' : 'not reached'}</td></tr>`).join('');
  const reached = opt.filter(o => o.comparable !== false && o.optPlusFileH != null), hit = reached.filter(o => o.reached).length;
  return `<h2>3b. Spider engine parity (SolvaSpider: the Spider CPM and RSC inside Solvarium, measured ${esc(P.date)})</h2>
<p>Owner's rule: a Spider file imported into Solvarium reproduces Spider's own result. Gates <code>test:spider-golden</code> (CPM: ES, EF, LS, LF, floats, criticality, drag, project duration, cost) and <code>test:spider-rsc</code> (RSC Advance: every start and finish within ${P.tolH} h, generated resource dependencies, delay reasons, skill-pool picks), nightly through <code>npm run test:spider-parity</code> on the owner's exports (private, never in the repo).</p>
${cpm ? `<p><b>CPM golden gate:</b> ${cpm.checks} checks, ${cpm.exports} exports, largest deviation ${cpm.maxDevH} h.</p>` : ''}
<p><b>RSC Advance:</b> ${exact} of ${full.length} full exports exact on every start and finish${trimmed.length ? `; ${trimmed.length} trimmed export${trimmed.length > 1 ? 's' : ''} (no calendar tables) carry the same dates as the Advance export of their project and are compared on makespan only until Spider confirms their state` : ''}.</p>
<table><tr><th>export key</th><th>n</th><th>starts / finishes within ${P.tolH} h</th><th>priority field</th><th>before (day grid)</th><th>note</th></tr>${rscRows}</table>
<p><b>Optimization pass</b> (SolvaOpt on the Spider dispatch: the AIRL ordering search drives the activity priority of the exact Spider kernel, fixed seed and evaluation count, every schedule re-checked for calendars, precedence with lags, floors, capacity per shift and pool members; never a relaxed constraint). Spider's Optimization Plus is its proprietary search; the column shows what Spider's own Optimization Plus export reached on the same data.</p>
<table><tr><th>project</th><th>n</th><th>Spider Advance (h)</th><th>best dispatch variant (h)</th><th>Optimization pass (h)</th><th>Spider Optimization Plus (h)</th><th>pass vs Opt Plus</th></tr>${optRows}</table>
<p>Reaches Spider's Optimization Plus duration on ${hit} of ${reached.length} comparable pairs. Hours = working hours of the project calendar between the first start and the last finish.</p>`;
}

export function renderPage({ rows, quick, date, spiderParity = null }) {
  const S = summarize(rows), Q = summarize(quick);
  const ps = rows.filter(r => SETS.includes(r.set) && r.airl != null);
  const feas = ps.filter(r => r.p6_feasible === 1), eqCpm = ps.filter(r => r.p6 != null && r.p6 === r.cpm_lb).length, withXer = ps.filter(r => r.p6 != null).length;
  const sp = rows.filter(r => r.set === 'spider' && r.spider != null);
  const j = rows.find(r => r.id === 'j12051_2');
  const worstBk = [...ps].filter(r => r.best_known != null).sort((a, b) => b.d_airl_bk_pct - a.d_airl_bk_pct).slice(0, 10);
  const p6Beat = feas.filter(r => r.p6 < r.airl).sort((a, b) => a.d_p6_airl_pct - b.d_p6_airl_pct).slice(0, 10);
  const spBeat = sp.filter(r => r.spider < r.airl);
  const lstLonger = mean(ps.map(r => (r.airl_lst - r.airl) / r.airl * 100));
  // The bar chart, in the manner of PlanLab's blog: "% longer schedules than the AIRL optimiser".
  // PlanLab's published figures are their claim on their resource-loaded set; Solvarium's are measured here (sample sizes in the label).
  const bars = [
    { label: 'MS Project (PlanLab claim)', v: 26, cls: 'claim', note: 'PlanLab blog' },
    { label: 'Oracle P6 (PlanLab claim)', v: 21, cls: 'claim', note: 'PlanLab blog' },
    { label: 'Spider Project (PlanLab claim)', v: 9, cls: 'claim', note: 'PlanLab blog' },
    { label: `Spider Project (measured, ${sp.length} exports)`, v: S.spider?.spider_longer_than_airl_mean_pct ?? null, cls: 'meas', note: 'working days, Spider RSC export vs AIRL optimiser' },
    { label: `Oracle P6 (measured, ${feas.length} feasible XERs of ${withXer})`, v: S.sets.j30 ? mean(feas.map(r => r.d_p6_airl_pct)) : null, cls: 'meas', note: 'XER dates are unlevelled: see note 1' },
    { label: `SolvaLevel (AIRL) one-pass Level (LST) vs SolvaOpt · AIRL, ${ps.length} instances`, v: lstLonger, cls: 'meas', note: 'the Level button vs the Optimize button' },
    { label: `SolvaOpt · AIRL vs PSPLIB best-known, ${ps.filter(r => r.best_known != null).length} instances`, v: mean(ps.filter(r => r.best_known != null).map(r => r.d_airl_bk_pct)), cls: 'meas', note: 'how far AIRL (1,500 evaluations) is above the best published makespan' },
  ];
  const maxV = Math.max(30, ...bars.map(b => b.v ?? 0));
  const chart = bars.map((b, i) => {
    const y = 10 + i * 34, w = b.v == null ? 0 : Math.max(2, b.v / maxV * 520);
    return `<g><text x="0" y="${y + 17}" class="lbl">${esc(b.label)}</text><rect x="340" y="${y}" width="${w}" height="24" class="${b.cls}"/><text x="${346 + w}" y="${y + 17}" class="val">${b.v == null ? 'not measurable' : '+' + f2(b.v) + ' %'}</text></g>`;
  }).join('');
  const setRows = SETS.map(set => { const s = S.sets[set]; if (!s) return ''; return `<tr><td>${set}</td><td>${s.instances}</td><td>${s.p6_feasible} / ${s.p6_with_xer}</td><td>${s.p6_equals_cpm}</td><td>${s.p6_longer_than_airl_mean_pct == null ? 'n/a' : f1(s.p6_longer_than_airl_mean_pct) + ' %'}</td><td>${s.airl_le_p6} / ${s.airl_eq_p6} / ${s.airl_gt_p6}</td><td>${f1(s.airl_lst_dev_lb_mean_pct)} %</td><td>${f1(s.airl_dev_lb_mean_pct)} %</td><td>${f1(s.p6_dev_lb_mean_pct)} %</td><td>${f1(s.airl_dev_bk_mean_pct)} %<br><small>${esc(s.best_known_kind)}</small></td><td>${s.airl_at_best_known} / ${s.with_best_known}</td><td>${s.airl_infeasible}</td><td>${(s.ms / 1000).toFixed(0)} s</td></tr>`; }).join('');
  const spiderRows = sp.map(r => `<tr><td>${esc(r.id)}</td><td>${r.n}</td><td>${r.cpm_lb}</td><td>${r.spider}</td><td>${r.airl_lst}</td><td>${r.airl}</td><td>${r.d_spider_airl_pct > 0 ? '+' : ''}${f1(r.d_spider_airl_pct)} %</td><td><small>${esc(r.note)}</small></td></tr>`).join('');
  const quickRows = SETS.map(set => { const q = Q.sets[set]; return q ? `<tr><td>${set}</td><td>${q.instances}</td><td>${f1(q.airl_mean)}</td><td>${f1(q.airl_dev_lb_mean_pct)} %</td><td>${f1(q.airl_dev_bk_mean_pct)} %</td></tr>` : ''; }).join('');
  const list = (rs, cols) => rs.length ? `<table><tr>${cols.map(c => `<th>${c[0]}</th>`).join('')}</tr>${rs.map(r => `<tr>${cols.map(c => `<td>${esc(c[1](r))}</td>`).join('')}</tr>`).join('')}</table>` : '<p>none</p>';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Solvarium SolvaBench (benchmarks vs P6 and Spider) — ${date}</title>
<style>body{font:14px/1.5 system-ui,Segoe UI,sans-serif;color:#0f172a;max-width:1100px;margin:32px auto;padding:0 20px}h1{font-size:24px;color:#0f172a}.brand{color:#64748b;margin-top:-8px}h2{font-size:18px;margin-top:36px;color:#4f46e5;border-bottom:1px solid #e2e8f0;padding-bottom:4px}
table{border-collapse:collapse;margin:10px 0;font-size:13px}th,td{border:1px solid #d9dde2;padding:4px 8px;text-align:right}th:first-child,td:first-child{text-align:left}th{background:#f1f5f9}
.note{background:#fff8e6;border:1px solid #f0d88a;padding:10px 14px;border-radius:6px;margin:12px 0}.ok{background:#eefaf0;border-color:#9fd5a8}.lbl{font-size:12px;fill:#1b1f24}.val{font-size:12px;fill:#1b1f24;font-weight:600}
rect.claim{fill:#c9ced6}rect.meas{fill:#0ea5a4}.legend span{display:inline-block;width:14px;height:14px;vertical-align:middle;margin-right:4px}small{color:#5a6270}code{background:#f3f5f7;padding:0 4px}</style></head><body>
<h1>Solvarium · SolvaBench: SolvaLevel (AIRL) and SolvaOpt vs Primavera P6 and Spider Project (PSPLIB)</h1><p class="brand">Solvarium, scheduling and planning software for construction and offshore projects. Scheduling &amp; Planning Intelligence. Powered by the Solvarium Engine Suite.</p>
<p>${date} · seed ${SEED}, ${ITERS.toLocaleString()} evaluations per instance (never wall-clock) · <code>npm run bench:engines</code> · rows: ${ps.length} PSPLIB instances + ${sp.length} Spider exports from <code>app/bench/engines-results.tsv</code></p>
<h2>1. "% longer schedules" — the PlanLab blog chart, with Solvarium's measured bars</h2>
<svg viewBox="0 0 960 ${bars.length * 34 + 20}" width="960" height="${bars.length * 34 + 20}">${chart}</svg>
<p class="legend"><span style="background:#c9ced6"></span> PlanLab's published claim (their resource-loaded set, not reproducible here) &nbsp; <span style="background:#0ea5a4"></span> measured in this repo, from the TSV</p>
<div class="note"><b>Note 1 — what the P6 XER dates hold.</b> Every one of the ${withXer} P6 exports in the dataset carries <code>early_start_date / early_end_date</code> (and target / restart / late dates, all identical) that equal the <b>unlevelled CPM</b>: the P6 span equals the critical-path lower bound in ${eqCpm} of ${withXer} files. Solvarium's feasibility checker (<code>auditSchedule</code>, precedence and capacity) finds the P6 dates over capacity in ${withXer - feas.length} files; the ${feas.length} that pass are the instances whose CPM already fits the capacities (PSPLIB parameter groups 4, 8, 12 … 48 of j30 / j60 — the loose-capacity groups; none in j120), where every engine trivially reaches the bound. The XERs were scheduled (F9) but <b>not resource-levelled</b> in P6, so a "P6 % longer than AIRL" figure cannot be measured from this dataset. That is not a result in Solvarium's favour; it is a gap in the input. To get the real figure the XERs need to be re-exported after Level Resources in P6 (see <code>docs/references/engine-benchmark.md</code>).</div>
<h2>2. Per set</h2>
<table><tr><th>set</th><th>instances</th><th>P6 dates feasible / with XER</th><th>P6 = CPM bound</th><th>P6 longer than AIRL (feasible only)</th><th>AIRL ≤ / = / &gt; P6</th><th>SolvaLevel (AIRL, LST) over CPM bound</th><th>SolvaOpt · AIRL over CPM bound</th><th>P6 over CPM bound (feasible)</th><th>AIRL over best-known</th><th>AIRL at best-known</th><th>AIRL infeasible</th><th>run time</th></tr>${setRows}</table>
<p><small>"over CPM bound" is the PSPLIB deviation figure (mean (makespan − CPM) / CPM). j30 best-known = proven optima (Demeulemeester / Herroelen, PSPLIB j30opt); j60 / j120 = heuristic upper bounds (PSPLIB hrs lists). The dataset lacks j601_1, j601_2, j1201_1 and j1201_2 (no .sm in the owner's folders); they are not in the table.</small></p>
<h2>3. Spider Project (${sp.length} levelled exports — a small sample)</h2>
<table><tr><th>export</th><th>n</th><th>CPM (wd)</th><th>Spider RSC (wd)</th><th>SolvaLevel · AIRL (wd)</th><th>SolvaOpt · AIRL (wd)</th><th>Spider longer</th><th>note</th></tr>${spiderRows}</table>
<p>Mean: Spider ${S.spider ? (S.spider.spider_longer_than_airl_mean_pct >= 0 ? '+' : '') + f1(S.spider.spider_longer_than_airl_mean_pct) : 'n/a'} % longer than SolvaOpt · AIRL; AIRL ≤ / = / &gt; Spider: ${S.spider ? `${S.spider.airl_le_spider} / ${S.spider.airl_eq_spider} / ${S.spider.airl_gt_spider}` : 'n/a'}. Spider dates are the <code>Start / Fin</code> of its RSC-Advance export (its own levelling, hour grid), counted in working days of the project calendar; AIRL runs on the day grid of the same imported project. Only the owner's four Spider projects (1 km road in five export variants, Project 1 easy, Meu Prédio, Thesis Bridge) carry levelled dates: the sample is small and two exports (<code>-2</code>, <code>-6</code>) carry no resource demand, so AIRL there is just the CPM.</p>
${renderSpiderParity(spiderParity)}
<h2>4. j12051_2 — the PlanLab video instance</h2>
${j ? `<table><tr><th>source</th><th>makespan (d)</th><th>note</th></tr>
<tr><td>CPM lower bound</td><td>${j.cpm_lb}</td><td>no plan can be shorter</td></tr>
<tr><td>P6 (its XER in the dataset)</td><td>${j.p6}</td><td>= the CPM bound: unlevelled, over capacity (${j.p6_problems} audit findings)</td></tr>
<tr><td>P6 (PlanLab's video, as recorded in the repo's invariants)</td><td>312</td><td>PlanLab's figure, not reproduced here</td></tr>
<tr><td>Spider (PlanLab's video)</td><td>249</td><td>PlanLab's figure, not reproduced here</td></tr>
<tr><td>PlanLab (their video)</td><td>227</td><td>PlanLab's claim</td></tr>
<tr><td>Solvarium stored order replay (SolvaLevel · AIRL)</td><td>227</td><td><code>public/best-order-227.json</code>, <code>test:engine</code></td></tr>
<tr><td>SolvaLevel (AIRL), LST one pass</td><td>${j.airl_lst}</td><td>the Level button</td></tr>
<tr><td>SolvaOpt · AIRL, this run</td><td>${j.airl}</td><td>${ITERS.toLocaleString()} evaluations, seed ${SEED}, cold start (the app warm-starts from the stored order)</td></tr>
<tr><td>PSPLIB best-known</td><td>${j.best_known}</td><td>heuristic upper bound (PSPLIB hrs)</td></tr></table>` : '<p>not in the run</p>'}
<h2>5. Where the others beat AIRL (nothing hidden)</h2>
<p><b>P6 shorter than AIRL</b> (feasible XERs only): ${p6Beat.length} instances.</p>${list(p6Beat, [['instance', r => r.id], ['P6', r => r.p6], ['AIRL', r => r.airl], ['P6 vs AIRL', r => f1(r.d_p6_airl_pct) + ' %']])}
<p><b>Spider shorter than AIRL</b>: ${spBeat.length} exports.</p>${list(spBeat, [['export', r => r.id], ['Spider (wd)', r => r.spider], ['AIRL (wd)', r => r.airl], ['Spider vs AIRL', r => f1(r.d_spider_airl_pct) + ' %']])}
<p><b>Worst 10 AIRL results against the PSPLIB best-known</b> (the honest gap of a 1,500-evaluation run):</p>${list(worstBk, [['instance', r => r.id], ['best-known', r => r.best_known], ['AIRL', r => r.airl], ['AIRL longer', r => '+' + f1(r.d_airl_bk_pct) + ' %'], ['CPM bound', r => r.cpm_lb]])}
<h2>6. The standing gate (<code>bench:engines --quick --gate</code>)</h2>
<table><tr><th>set</th><th>instances</th><th>mean AIRL makespan</th><th>over CPM bound</th><th>over best-known</th></tr>${quickRows}</table>
<p>Fails when the mean AIRL makespan on this fixed subset (every 4th parameter group, instance 1, as <code>bench:optim</code>) is more than 1 % worse than <code>app/bench/engines-best.json</code>, or any plan is infeasible. Nightly in <code>.github/workflows/bench.yml</code>; it skips with a note where the dataset is absent.</p>
<p><small>Generated by <code>scripts/bench-engines-html.mjs</code> from the TSV; PRD rows OPT-020 / OPT-022.</small></p>
</body></html>`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const date = new Date().toISOString().slice(0, 10);
  const out = process.argv[2] || fileURLToPath(new URL(`../../docs/snapshots/${date}-engine-benchmark.html`, import.meta.url));
  writeFileSync(out, renderPage({ rows: readTSV(OUT), quick: readTSV(QUICK_OUT), date, spiderParity: readSpiderParity() }));
  console.log('wrote ' + out);
}
