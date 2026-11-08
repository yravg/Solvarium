// Quality boards CH22-CH24 (canvas-q1): Accuracy benchmark, Solvers, Readiness. Owner request (D15): "more information from Accuracy Benchmark, Solvers, Readiness".
// Reuses settings-ui.mjs unchanged. Styles in project/quality.css (ports of uiux B1 sparkline-table, heatmap, kpi-chart, usage-meter, setup-guide, trace-waterfall).
// Data rule: every number is read from real code or stored results, or carries a SAMPLE tag. Sources:
//   ratchet.json (app/src/agent/versions), app/autoresearch/results.tsv (14 runs, 5 Oct 2026), app/bench/engines-summary.json, app/bench/spider-parity.json,
//   scripts/bench-jev.mjs, ModelSetupTab.jsx (bench, solvers, readiness), state/agentChat.js (6 checks), agent/tiers.js, state/schedule.js (optimiser settings).
//   Measured while drawing: Riverside Depot demo CPM 129 d, AIRL 149 d, optimiser 144 d (seed 12, 1500 evals); j30 38 / 47 / 43.
import { win, mkBoard, row, card, table, tg, sl, inp, bt, sg, pl, nw, pt, pn, nt, notes } from './settings-ui.mjs';

const qw = (active, a) => win({ active, scope: 'Personal', wide: true, ...a });
const finish = (b) => { b.html = b.html.replace('<link rel="stylesheet" href="settings.css">', '<link rel="stylesheet" href="settings.css">\n<link rel="stylesheet" href="quality.css">'); return b; };
const T = (rows) => rows.map(r => ({ c: r }));
const SMP = '<span class="q-smp">sample</span>', MEA = '<span class="q-real">measured</span>';
const ch = (t, k = '') => `<span class="q-chip ${k}">${t}</span>`;
const pb = (p, k = '') => `<span class="q-pb ${k}"><i style="width:${p}%"></i></span>${p}%`;
const kpi = (lab, num, small, sub, chip = '') => `<div class="q-kpi"><span class="lab">${lab}</span><span class="num">${num}<small>${small}</small></span>${sub ? `<span class="sub">${sub}</span>` : ''}${chip}</div>`;
const spark = (v, cls = '') => {
  const mn = Math.min(...v), mx = Math.max(...v), r = (mx - mn) || 1, pts = v.map((y, i) => [2 + i * (80 / (v.length - 1)), 20 - (y - mn) / r * 18]), e = pts[pts.length - 1];
  return `<svg class="q-spark ${cls}" width="84" height="22" viewBox="0 0 84 22" role="img" aria-label="Trend over ${v.length} runs, latest ${v[v.length - 1]}"><path d="M${pts.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L')}"/><circle cx="${e[0].toFixed(1)}" cy="${e[1].toFixed(1)}" r="2.4"/></svg>`;
};
const tile = (v) => v ? `<span class="s-tile v" role="img" aria-label="${v[1]}" style="width:22px;height:22px;border-radius:6px"><img src="img/vendor-${v[0]}.svg" alt="" style="width:14px;height:14px"></span>` : '';
const AN = ['anthropic', 'Anthropic'], DS = ['deepseek', 'DeepSeek'], OA = ['openai', 'OpenAI'];
const lt = (l) => `<span class="s-tile" aria-hidden="true" style="width:22px;height:22px;border-radius:6px;font:600 11px Inter,sans-serif">${l}</span>`;
const mdl = (t, name, sub) => `<span class="q-ml">${t}<b>${name}</b><span class="s-mu">${sub}</span></span>`;
const ring = (p, warn) => `<div class="q-ring${warn ? ' warn' : ''}" role="img" aria-label="Ready score ${p} percent"><svg width="76" height="76" viewBox="0 0 76 76"><circle class="tk" cx="38" cy="38" r="31"/><circle class="pg" cx="38" cy="38" r="31" stroke-dasharray="${(194.8 * p / 100).toFixed(1)} 194.8" transform="rotate(-90 38 38)"/></svg><div class="v">${p}%<small>ready</small></div></div>`;

// autoresearch log, 14 runs in file order: [score, status]; the last run is the one model run (mode model)
const RUNS = [[135, 'k'], [148, 'k'], [170, 'k'], [179, 'k'], [183, 'k'], [190, 'k'], [197, 'k'], [200, 'k'], [200, 'd'], [200, 'k'], [200, 'd'], [179, 'd'], [200, 'd'], [300, 'm']];
const trend = () => {
  const W = 760, H = 168, L = 34, R = 10, Tp = 10, B = 24, x = (i) => L + i * (W - L - R) / (RUNS.length - 1), y = (s) => Tp + (300 - s) / 200 * (H - Tp - B);
  const kept = RUNS.map((r, i) => [r, i]).filter(([r]) => r[1] !== 'd'), ln = kept.map(([r, i]) => `${x(i).toFixed(1)} ${y(r[0]).toFixed(1)}`).join('L');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Autoresearch score over 14 runs: 135 rising to 200, one model run at 300">${[100, 150, 200, 250, 300].map(t => `<line class="gl" x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/><text class="ax" x="${L - 6}" y="${y(t) + 3}" text-anchor="end">${t}</text>`).join('')}
<path class="ln" d="M${ln}"/>${RUNS.map((r, i) => r[1] === 'd' ? `<circle class="dd" cx="${x(i)}" cy="${y(r[0])}" r="4"/>` : `<circle class="${r[1] === 'm' ? 'md' : 'kd'}" cx="${x(i)}" cy="${y(r[0])}" r="4"/>`).join('')}
${RUNS.map((_, i) => `<text class="ax" x="${x(i)}" y="${H - 6}" text-anchor="middle">${i + 1}</text>`).join('')}<text class="ax" x="${x(13) - 8}" y="${y(300) + 3}" text-anchor="end">300 model run</text></svg>
<div class="q-key"><span><i></i>kept change</span><span><i class="d"></i>discarded change</span><span><i class="m"></i>model run (Claude login, opus)</span><span>Run 1 to 14, 5 Oct 2026, rules score 135 to 200</span></div>`;
};

const HINT = 'Runs use your connected models in this browser. Results here are not saved yet; the Jev judge is an organisation setting.';

// ------------------------------------------------------------------ CH22 Accuracy benchmark
const FAM = [ // [family, cases, rules pass (measured), alone % (sample), pipeline % (sample)]
  ['Core requests', 37, 37, 95, 100], ['Dashboards', 55, 55, 80, 100], ['Offshore wording', 15, 15, 87, 100], ['Indonesian', 18, 18, 78, 100], ['Abbreviations', 14, 14, 86, 100],
  ['Relative dates', 6, 6, 83, 100], ['Scope words', 10, 10, 90, 100], ['Negations', 12, 12, 92, 100], ['What-if (generative)', 41, 0, 34, 34], ['PlanLab wording', 10, 6, 70, 80],
  ['Number words', 13, 9, 85, 92], ['Indonesian, real-world', 13, 11, 77, 92], ['Typos', 10, 5, 90, 90], ['Shorthand', 10, 7, 80, 90], ['Polite hedges', 10, 9, 100, 100], ['Multi-turn', 10, 0, 40, 40],
];
const cell = (p, nullTxt) => nullTxt ? `<span class="c nu" title="all pending">${nullTxt}</span>` : `<span class="c${p >= 60 ? ' hi' : ''}${p < 60 ? ' lo' : ''}" style="--p:${p}">${p}</span>`;
const heat = () => `<div class="q-hm" role="table" aria-label="Pass percent per family"><span class="h">Family</span><span class="h" style="text-align:center">Rules</span><span class="h" style="text-align:center">Alone</span><span class="h" style="text-align:center">Pipeline</span><span class="h" style="text-align:right">Cases</span>${FAM.map(([n, t, p, a, l]) => {
  const rp = Math.round(p / t * 100), nu = p === 0 ? `0/${t}` : '';
  return `<span class="rl">${n}</span>${cell(rp, nu)}${cell(a)}${cell(l)}<span class="t">${t}</span>`;
}).join('')}</div><div class="q-scale"><span>0 %</span><i></i><span>100 %</span><i class="n"></i><span>hatched: every case pending (rules do not parse it yet)</span></div>`;

const ch22 = (() => {
  const sets = table(['Eval set', 'Runs on', 'Passed', 'Pending', 'Pass rate'], T([
    ['<b>Planner requests</b>', 'rules and model', '37 / 37', '0', pb(100)], ['<b>Broad phrasing</b>', 'rules', '75 / 116', '41', pb(65, 'warn')], ['<b>Real-world wording</b>', 'rules', '47 / 76', '29', pb(62, 'warn')],
    ['<b>Dashboards</b>', 'rules', '55 / 55', '0', pb(100)], ['<b>Schedule builder</b>', 'sample builder, no model', '217 / 300', '0', pb(72, 'warn')],
  ]), [210, 190, 100, 90, 200]);
  const models = table(['Model', 'Alone', 'Pipeline', 'Trend', 's / case', 'Credits', 'Last run'], T([
    [mdl(lt('R'), 'Rules only', ''), '37 / 37', '37 / 37', spark([25, 34, 50, 56, 59, 64, 69, 71], 'dim') + '', '0.001', '0', '5 Oct'],
    [mdl(tile(AN), 'Claude login', 'opus'), '<span class="s-mu">not logged</span>', '37 / 37', '<span class="s-mu">1 run</span>', '6.5', 'own plan', '5 Oct'],
    [mdl(tile(AN), 'Claude', 'opus-5-5') + SMP, '35 / 37', '37 / 37', spark([31, 33, 34, 35, 35], '') + '', '5.8', '14', '7 Nov'],
    [mdl(lt('O'), 'OpenRouter', 'sonnet-5.5') + SMP, '33 / 37', '36 / 37', spark([29, 31, 31, 33, 33]) + '', '3.4', '6', '7 Nov'],
    [mdl(tile(DS), 'DeepSeek', 'chat') + SMP, '30 / 37', '35 / 37', spark([26, 27, 29, 30, 30]) + '', '2.2', '2', '6 Nov'],
  ]), [250, 92, 80, 100, 62, 76, 120]);
  const over = qw('bench', {
    hint: HINT, title: 'Accuracy benchmark', desc: 'How well the agent turns plain requests into the right schedule edit. Run it on rules or on a model, compare models, and open any miss.',
    body: pt(card('Run a benchmark', 'Rules only is free and takes about 50 ms. A model runs the 37 core requests through its tool calls, then through the full chat pipeline.',
      row('Model', 'Rules only, or a connected provider that is ready.', sl('Rules only', 200)) + nw(row('Eval sets', 'Today a model runs the 37 core requests. Pick wider sets for a fuller read.', sg(['Core 37', 'Broad', 'Real-world', 'All'], 0)))
      + nw(row('Jev judge', 'A second opinion on cases the rules do not parse. Off by default; an organisation setting.', tg(false))) + nw(row('Estimate', 'Calls and credits before you press Run (1 credit = Rp100).', `<span class="q-num">37 calls · about 9 credits ${SMP}</span>`))
      + row('Last run', 'The app keeps no run history today. The autoresearch log has the last logged run.', `<span class="q-num">5 Oct 2026 04:00 · log only</span>${bt('Run benchmark', 'pri')}`)))
      + `<div class="q-kpis">${kpi('Rules cases passing', '214', '/ 214', 'core 37 · broad 75 · real-world 47 · dashboards 55', ch('all scored pass', 'ok'))}${kpi('Known gaps', '70', 'pending', '41 what-if · 29 real-world wording', ch('not failures', 'warn'))}${kpi('Builder briefs', '217', '/ 300', 'sample builder, no model', ch('72 %'))}${kpi('Pipeline, Claude login', '37', '/ 37', 'opus · 240 s · 5 Oct', ch('last model run', 'ok'))}</div>`
      + pt(card('Eval sets', 'Each set has a floor in ratchet.json. A run can raise it, never lower it.', sets))
      + nw(card('Models', 'One row per model: pass count alone and through the pipeline, trend over runs, latency, cost.', models, { right: bt('Compare models', 'sm') }))
      + pt(card('Trend over runs', 'Autoresearch score per run. Only the log exists today; the app does not chart it.', `<div class="q-chart">${trend()}</div>`))
      + notes(pn('Bench tab: model select, Run, Misses list', 'a model select and a Run button', 'eval set picker, Jev switch, estimate, last run time'), pn('ratchet.json holds 5 eval sets with a floor each', 'the tab shows 4 rows: rule parser, broad set, model alone, pipeline', 'dashboards, real-world and builder rows, pending counts'), pn('autoresearch/results.tsv logs 14 runs', 'one “Autoresearch best” line in the tab', 'a trend chart in the app, per-model rows with cost and latency'), nt('<b>Sample rows</b> carry a SAMPLE tag: no model run is stored except the one Claude-login run of 5 Oct. Cost uses credits, 1 credit = Rp100.'), nt('<b>Pending is not failing</b>: 70 known gaps are listed in the eval files with a reason. They never lower the floor.')),
  });
  const detail = qw('bench', {
    hint: HINT, title: 'Accuracy benchmark', desc: 'Claude, claude-opus-5-5: pass rate per family, and what one run costs.',
    body: `<div class="s-bn warn" role="status" style="margin:0 0 12px">Sample run. The app has no stored run for this model. The Rules column is measured on this build; Alone and Pipeline show the layout only.</div>`
      + `<div style="display:flex;gap:8px;align-items:center;margin:0 0 12px"><span class="q-ml">${tile(AN)}<b>Claude</b><span class="s-mu">claude-opus-5-5</span></span><span class="s-sp"></span>${sl('All eval sets', 150)}${bt('Back to models', 'sm')}${bt('Run again', 'pri')}</div>`
      + `<div class="q-kpis">${kpi('Pipeline', '37', '/ 37', 'full chat pipeline', ch('100 %', 'ok'))}${kpi('Alone', '35', '/ 37', 'tool calls only' , ch('2 misses', 'warn'))}${kpi('Latency', '5.8', 's / case', '37 cases · 3.6 min', ch('sample'))}${kpi('Cost', '14', 'credits', 'about Rp1,400 per run', ch('sample'))}</div>`
      + pt(card('Pass rate per family', 'Rules is measured. Alone and Pipeline need a model run on the broad and real-world sets, which the app does not do yet.', heat(), { right: SMP }))
      + nw(card('Cost this month', 'Benchmark runs spend credits like any other AI call.', `<div class="q-mt"><div class="top"><b>14 of 120 credits</b><span class="s-mu">1 run · Plus plan ${SMP}</span></div><div class="tr"><i style="width:12%"></i></div><div class="sub">Full broad and real-world sets would be about 190 calls, around 70 credits. The estimate shows before Run.</div></div>`))
      + notes(pn('Per-family tags on every broad and real-world case; rules pass per family can be computed', 'no model run on those sets, no UI breakdown', 'model runs on every set, heatmap, per-model drill-down'), nt('<b>Hatched cells</b> mean every case in that family is pending for the rules. A model may still answer them.'), nt('<b>Back to models</b> returns to the table. Each cell opens the cases behind it.')),
  });
  const FL = [
    ['x', 'Extnd #A7 by 3 days', 'Typos', 'typoed verb (Extnd) is not matched', 1], ['x', 'reduce #piling durations by twenty percent', 'Number words', 'number-word percent (twenty percent) is not parsed'],
    ['x', 'Add half a week to #A23', 'Number words', 'fractional week in words (half a week) is not parsed'], ['x', 'Kurangi durasi semua aktivitas #Piling 20%', 'Indonesian', 'Indonesian code-scope (semua aktivitas #code) is not parsed'],
    ['x', 'Add 48h to #A3', 'Shorthand', 'hours shorthand (48h) is not parsed'], ['x', 'Would you mind delaying #A19 by 2 days', 'Polite hedges', 'polite hedge followed by a gerund is not parsed'],
    ['x', 'What if we add another piling rig?', 'What-if', 'generative: needs add_resource {Piling rig 2, cap 1, like PIL}'],
  ];
  const fail = qw('bench', {
    hint: HINT, title: 'Accuracy benchmark', desc: 'Cases the rules do not parse yet, with the reason, and what to do about each.',
    body: `<div style="display:flex;gap:8px;align-items:center;margin:0 0 12px">${sl('Rules only', 150)}${sl('All families', 150)}${sl('Pending', 120)}<span class="s-sp"></span><span class="s-mu">7 of 70 shown</span></div>`
      + pt(card('Failing cases', 'Rules only, from the eval files. Pending cases are known gaps and do not lower the floor.', FL.map(([k, q, f, w, sel]) => `<div class="q-fl${sel ? ' sel' : ''}"><span class="m ${k}" aria-hidden="true">${k === 'x' ? '✕' : '!'}</span><span><q>${q}</q></span>${pl(f, 'warn')}<p>${w}</p></div>`).join('')))
      + nw(card('Extnd #A7 by 3 days', 'Expected, what the rules gave, and what a model gave. The model column is a sample.', `<div class="q-cmp"><div class="ok"><h5>Expected ${MEA}</h5><code>add_duration_days
ids: A7
days: +3</code></div><div class="bad"><h5>Rules gave ${MEA}</h5><code>null
no intent found</code></div><div class="ok"><h5>Claude alone ${SMP}</h5><code>add_duration_days
ids: A7
days: +3  · 4.9 s</code></div></div>`
        + `<div class="s-res"><small>Why it failed</small>The typoed verb “Extnd” is not matched by the verb table. The pipeline would fall back to the model and still answer.</div><div class="s-res"><small>Suggested edit</small>Add “extnd” to the typo table in the rule parser, then mark the case passing and raise the floor.</div>`
        + `<div style="display:flex;gap:8px;padding:10px 16px 14px">${bt('Add to Skill Lab golden cases', 'pri')}${bt('Ask the Jev judge')}${bt('Copy case')}</div>`))
      + pt(card('Jev route check', 'Separate from the rules: 11 paraphrases the rules do not parse, scored by the decision model. Run from the command line today.',
        `<div class="q-kpis" style="padding:0 16px 12px;margin:0">${kpi('Right', '7', '/ 8 edits', '', ch('0 wrong', 'ok'))}${kpi('Abstained', '4', '/ 11', '1 edit, 3 non-edits', ch('gate 0.7', 'warn'))}${kpi('Mean confidence', '0.93', '', 'bench-jev.mjs', ch('CLI only'))}${kpi('Missed edit', '1', '', '“start a week late”', ch('no digit', 'warn'))}</div>`))
      + notes(pn('Misses list in the Bench tab; pending reasons in evalset.broad.js and evalset.realworld.js', 'a flat list of question and why', 'expected versus actual, a suggested edit, send to Skill Lab'), pn('scripts/bench-jev.mjs scores 11 paraphrases', 'a command-line result', 'a run inside the app with a stored result'), nt('<b>Add to Skill Lab</b> copies the case as a golden case for a skill (CH16); nothing changes in the eval files.'), nt('<b>Jev judge</b> stays off unless an admin turns it on; it only reads the failing case text.')),
  });
  return finish(mkBoard({
    id: 'CH22', slug: 'quality-benchmark', name: 'Accuracy benchmark', title: 'Settings: Accuracy benchmark (overview, model detail, failing case)', start: 'over', wh: 520, grow: 200,
    ext: 'The Bench tab of Model setup (ModelSetupTab.jsx), ratchet.json, the autoresearch log and scripts/bench-jev.mjs.', lives: 'Settings › Quality › Accuracy benchmark. The header model readout and the Skill Lab eval sets link here.',
    views: [{ id: 'over', label: 'Overview', html: over }, { id: 'detail', label: 'Model detail', html: detail }, { id: 'fail', label: 'Failing case', html: fail }],
    refs: { note: 'Orca Settings, for the pattern only. No reference product shows a model benchmark.', shots: [{ n: 'S1-nav', cap: 'Orca: grouped nav. Quality is its own group here, with three pages.' }, { n: 'S3-rows', cap: 'Orca: cards of rows. Our tables and charts follow the uiux B1 kit.' }] },
    side: {
      must: ['Run card: model, eval sets, Jev judge switch, estimate in credits, last run time, Run button.', 'Four numbers first: rules cases passing, known gaps, builder briefs, last pipeline run.', 'Eval sets table with passed, pending and pass rate; models table with alone, pipeline, trend, seconds per case, credits, last run.', 'Trend over runs as a chart; discarded changes shown apart from kept ones.', 'Model detail: pass rate per family as a heatmap, and cost against the monthly credits.', 'Failing case: expected, rules result, model result, why, suggested edit, and where to send it.', 'Anything not measured says SAMPLE. Pending is never drawn as a failure.'],
      motion: [['Run', 'Progress per case, rows fill as they finish'], ['Heatmap cell', 'Opens its cases, 150 ms'], ['Trend', 'Line draws in 400 ms'], ['Reduce Motion', 'No draw, no fill, values at once']],
      stories: [
        ['CHS-400', 'built', 'Run the rules benchmark on the core and broad sets', 'ModelSetupTab.jsx Bench tab calls agentBench(): rules on 37 core and the broad set, in about 50 ms.'],
        ['CHS-401', 'built', 'Run a model alone and through the pipeline', 'agentBench(id) runs 37 core cases twice: tool args then normalizeArgs, and the full pipeline with a rules fallback.'],
        ['CHS-402', 'built', 'List the misses with the reason', 'The Bench tab lists each miss with question and why.'],
        ['CHS-403', 'partial', 'Eval sets table with passed, pending and pass rate', 'ratchet.json holds 5 sets; the tab shows rule parser, broad set, model alone, pipeline.', 'dashboards, real-world, builder rows and the pending count in the UI', ''],
        ['CHS-404', 'partial', 'Trend over runs', 'app/autoresearch/results.tsv logs 14 runs; the tab prints one “Autoresearch best” line.', 'a chart in the app, kept versus discarded, per-model trend', ''],
        ['CHS-405', 'new', 'Per-model comparison table', ''],
        ['CHS-406', 'new', 'Stored run history with last run time', ''],
        ['CHS-407', 'partial', 'Pass rate per family', 'every broad and real-world case carries a family; rules pass per family is computable.', 'model runs on those sets and the heatmap in the app', ''],
        ['CHS-408', 'new', 'Pick eval sets and see an estimate in credits before a run', ''],
        ['CHS-409', 'new', 'Latency and cost in credits per run', ''],
        ['CHS-410', 'partial', 'Jev route check', 'scripts/bench-jev.mjs scores 11 paraphrases: 7 right, 0 wrong, 4 abstain; it exits 1 on a wrong edit.', 'a run inside the app with a stored result', ''],
        ['CHS-411', 'new', 'Jev judge switch in the benchmark', ''],
        ['CHS-412', 'partial', 'Failing case detail: expected versus got', 'Misses show question and why; pending reasons sit in the eval files.', 'expected and actual side by side, a suggested edit', ''],
        ['CHS-413', 'new', 'Send a failing case to Skill Lab golden cases', ''],
        ['CHS-414', 'built', 'Floor guard: a run can raise a set, never lower it', 'ratchet.json and scripts/test-agent-ratchet.mjs, run in CI.'],
      ],
      where: 'Settings › Quality › Accuracy benchmark. Code now: views/ModelSetupTab.jsx (Bench tab), state/agent.js agentBench, agent/versions/ratchet.json, agent/evalset*.js, autoresearch/results.tsv, scripts/bench-jev.mjs. Rows marked SAMPLE are not stored anywhere yet.',
    },
  }));
})();

// ------------------------------------------------------------------ CH23 Solvers
const SOLV = [
  ['SolvaCPM', 'Critical path, floats and drag on the day grid.', 'Runs on every load and edit.', 'No seed, no search', pl('Built', 'ok'), 'Riverside Depot 129 d'],
  ['SolvaLevel', 'Resource-limited schedule from an activity order (AIRL, LST rule).', 'Runs when you press Level or Calculate.', 'Same order, same result', pl('Built', 'ok'), 'Riverside Depot 149 d'],
  ['SolvaOpt', 'Searches activity orders for the shortest plan (simulated annealing, GA·DJ).', 'Runs when you press Optimise, or an agent proposes it.', 'Seed 12, same budget, same plan', pl('Partial', 'warn'), 'Riverside Depot 144 d'],
  ['SolvaSpider', 'Minute-based CPM and resource levelling that match Spider Project.', 'Runs with calc profile Spider or P6.', 'Deterministic, no seed', pl('Built', 'ok'), 'CPM 145 of 145 checks'],
  ['SolvaGen', 'Builds a schedule from scope answers, and tests what-if changes.', 'Runs from the schedule builder and what-if chat.', 'Stable keys, no random draw', pl('Partial', 'warn'), 'Builder 217 of 300'],
];
const BENCH = T([
  ['<b>j30 (j301_1)</b>', 'CPM 38 · AIRL 47 · SolvaOpt 43', 'optimum 43', MEA],
  ['<b>j12051_2 stored order</b>', 'replays 227 d; search reaches 226 d', 'P6 312 · Spider 249 · PlanLab 227', MEA],
  ['<b>PSPLIB j30, 480 inst.</b>', '+0.256 % over optimum · 436 at best', 'seed 12, 1500 evals', MEA],
  ['<b>PSPLIB j60, 478 inst.</b>', '+0.60 % over best known · 372 at best', 'seed 12, 1500 evals', MEA],
  ['<b>PSPLIB j120, 598 inst.</b>', '+2.65 % over best known · 229 at best', 'seed 12, 1500 evals', MEA],
  ['<b>Spider parity, CPM</b>', '145 checks, 0 failed, 6 exports', 'max deviation 0 h', MEA],
  ['<b>Spider parity, RSC</b>', '17 exports, starts and finishes match', 'optimiser reached Spider on 4 of 5', MEA],
  ['<b>Riverside Depot demo</b>', 'CPM 129 · AIRL 149 · SolvaOpt 144', '30 activities, 1500 evals', MEA],
]);
const WFH = (rows, max) => `<div class="q-wf"><div class="ax"><span></span><div><span>0</span><span>${max / 4} ms</span><span>${max / 2} ms</span><span>${max * 3 / 4} ms</span><span>${max} ms</span></div><span></span></div>${rows.map(([n, a, b, k, d]) => `<div class="r"><span class="nm">${n}</span><span class="tr"><i class="${k}" style="left:${a / max * 100}%;width:${Math.max(b / max * 100, 1.2)}%"></i></span><span class="du">${d}</span></div>`).join('')}</div>`;

const ch23 = (() => {
  const list = qw('solvers', {
    hint: 'Solvers belong to the schedule, not to you. Settings here apply to every project you open.', title: 'Solvers', desc: 'The engines behind Calculate, Level, Optimise, Spider parity and the schedule builder: what each does, when it runs, how it was measured.',
    body: `<div class="q-kpis">${kpi('Solvers', '5', '', 'CPM · Level · Opt · Spider · Gen', ch('2 partial', 'warn'))}${kpi('j30 optimum', '43', 'd', 'SolvaOpt reaches it, seed 12', ch('optimum', 'ok'))}${kpi('j12051_2 replay', '227', 'd', 'search reaches 226 d', ch('= PlanLab', 'ok'))}${kpi('Spider CPM parity', '145', '/ 145', '6 exports, 0 failed', ch('0 h off', 'ok'))}</div>`
      + pt(card('Solvers', 'Last result is on the open project (Riverside Depot demo, measured). Last run time is not stored today.', SOLV.map(([n, d, w, det, st, res], i) => `<div class="q-sv${i === 2 ? ' sel' : ''}"><span class="nm"><b>${n}</b><span>${det}</span></span><p>${d}<br><span class="s-mu">${w}</span></p><span class="ft">${st}<span class="q-num s-mu">${res}</span><span class="q-num s-mu">last run ${SMP}</span></span></div>`).join(''), { right: bt('Run all checks', 'sm') }))
      + pt(card('Benchmarks', 'Real numbers from the engine benchmarks and the invariants the tests guard.', table(['Benchmark', 'Result', 'Reference', ''], BENCH, [180, 290, 250, 90])))
      + notes(pn('SOLVERS in the Solvers tab: five names and a one-line role', 'a name and one line each', 'when it runs, limits, seed, status and last run on the page'), pn('bench/engines-summary.json, spider-parity.json and the invariants in test:engine', 'files and test asserts', 'the numbers shown in the app'), nt('<b>Last run</b> on each row has a SAMPLE tag: no solver run time is stored today.'), nt('<b>Open a row</b> for what it does, its settings and the agent tools that call it.')),
  });
  const detail = qw('solvers', {
    hint: 'Solvers belong to the schedule, not to you. Settings here apply to every project you open.', title: 'SolvaOpt', desc: 'Searches activity orders for the shortest plan that respects resource limits. The best order always replays the same way through plain AIRL.',
    body: `<div style="display:flex;gap:8px;align-items:center;margin:-4px 0 12px">${pl('Partial', 'warn')}<span class="s-mu">Seed 12 · same budget gives the same plan</span><span class="s-sp"></span>${bt('All solvers', 'sm')}${bt('Run on this project', 'pri')}</div>`
      + `<div class="q-io"><div><h5>Inputs</h5><ul><li>Activities, links and calendars</li><li>Resource pools and limits</li><li>Objective: time, cost, idle, peak, late, mobilisation</li><li>Warm start: the best stored order</li></ul></div><div><h5>Outputs</h5><ul><li>Best activity order and its dates</li><li>Makespan in working days</li><li>Search trace (best, current, iteration)</li><li>Strict mode: an audit of the result</li></ul></div></div>`
      + pt(card('Settings it exposes', 'The Optimise window sets these for one run; defaults below.',
        [['Rule', 'SA (simulated annealing) or GA·DJ', 'SA'], ['Objective', 'Time, or weights on cost, idle, peak, late, mobilisation', 'time'], ['Search effort', 'Quick 0.25 · Standard 1 · Deep 4', 'Standard'], ['Iterations', 'Auto: 20,000 (88,000 over 60 activities), clamped 50 to 200,000', 'auto'], ['Seed', 'One seeded RNG; change it for a different search', '12'], ['Strict', 'Audit the result after the search', 'off']].map(([a, b, c]) => `<div class="q-cfg"><b>${a}</b><span>${b}</span><code>${c}</code></div>`).join('')))
      + pt(card('Agent tools that call it', 'Models stop at tier 1: they propose, you commit.', table(['Tool', 'Tier', 'What it does', 'Solver'], T([['<code>q:optimize</code>', pl('T2', 'warn'), 'Search for a shorter plan', 'SolvaOpt'], ['<code>q:optimize_n</code>', pl('T2', 'warn'), 'Run N searches', 'SolvaOpt'], ['<code>q:level</code>', pl('T2', 'warn'), 'Resource-level the plan', 'SolvaLevel'], ['<code>cpm</code>', pl('T0', 'ok'), 'Critical path and floats', 'SolvaCPM'], ['<code>q:crash_advice</code>', pl('T1', 'acc'), 'Where to add resources', 'SolvaCPM'], ['<code>scenarios</code>', pl('T1', 'acc'), 'What-if before and after', 'SolvaGen']]), [170, 70, 380, 130])))
      + pt(card('Algorithms', 'The name in the Models tab is now “SolvaOpt (AIRL)”. NSGA-II and DFPA moved to the Research add-in.', table(['Algorithm', 'Status', 'Where'], T([['AIRL order search, simulated annealing', pl('Built', 'ok'), 'engine.js createOptimizer'], ['GA·DJ (genetic, double justification)', pl('Built', 'ok'), 'engine.js legacy optimiser'], ['NSGA-II', pl('Moved', 'acc'), 'Moved to the Research add-in (coming soon)'], ['DFPA', pl('Moved', 'acc'), 'Moved to the Research add-in (coming soon)']]), [320, 120, 340])))
      + notes(pn('F19Window sets rule, objective, effort, iterations, samples, seed', 'the Optimise window for one run', 'defaults, inputs, outputs and limits on the solver page'), pn('agent/tiers.js lists each tool with its tier', 'a table in code', 'a per-solver table in the app'), pn('createOptimizer runs SA and GA·DJ', 'two rules in engine.js', 'NSGA-II and DFPA: moved to the Research add-in (coming soon)'), nt('<b>Limit</b>: domain datasets (surgery, manufacturing) route to ARCL, not to SolvaOpt.'), nt('<b>Honest label</b>: until NSGA-II and DFPA exist, the Models tab name should drop them.')),
  });
  const run = qw('solvers', {
    hint: 'Solvers belong to the schedule, not to you. Settings here apply to every project you open.', title: 'SolvaOpt: run result', desc: 'Riverside Depot demo, 30 activities, seed 12, 1500 evaluations. Measured when this board was drawn.',
    body: `<div class="s-bn ok" role="status" style="margin:0 0 12px">Done. Best order is 5 days shorter than Level (149 d to 144 d). It replays to the same 144 d through plain AIRL.</div>`
      + `<div class="q-kpis">${kpi('SolvaCPM', '129', 'd', 'no resource limit', ch('lower bound', 'ok'))}${kpi('SolvaLevel', '149', 'd', 'AIRL, LST order', ch('baseline'))}${kpi('SolvaOpt', '144', 'd', '1500 evaluations', ch('−5 d', 'ok'))}${kpi('Gap to CPM', '15', 'd', '144 against 129', ch('resource-bound', 'warn'))}</div>`
      + nw(card('Where the time went', 'Measured on this machine. The search is the only step that scales with the budget.', WFH([['Load project', 0, 1, 'g', '1 ms'], ['SolvaCPM', 1, 3, 'k', '3 ms'], ['SolvaLevel (AIRL, LST)', 4, 2, 'k', '2 ms'], ['SolvaOpt search, 1500 evals', 6, 199, '', '199 ms'], ['Replay best order', 205, 2, 'k', '2 ms']], 220)))
      + pt(card('Checks after the run', 'The same invariants the engine tests assert.', table(['Check', 'Result', ''], T([['Best order replays through plain AIRL', '144 d', pl('Pass', 'ok')], ['Never below the lower bound (CPM)', '144 ≥ 129', pl('Pass', 'ok')], ['Same seed, same budget, same plan', 'identical', pl('Pass', 'ok')], ['j30 optimum', '43 d', pl('Pass', 'ok')]]), [330, 250, 200])))
      + card('Run history', 'Time of each run on this project.', table(['When', 'Solver', 'Result', 'Budget'], T([[`today 09:12 ${SMP}`, 'SolvaOpt', '144 d', '1500 evals, seed 12'], [`today 09:10 ${SMP}`, 'SolvaLevel', '149 d', '-'], [`today 09:10 ${SMP}`, 'SolvaCPM', '129 d', '-']]), [190, 150, 140, 300]), { right: SMP })
      + notes(pn('Optimise, Level and Calculate in the app; the run numbers here come from the engine', 'results show in the Gantt, no run record', 'a result page with timings, checks and a history of runs'), nt('<b>Timings</b> come from this machine; the app shows them in ms, not in a trace.'), nt('<b>Run on this project</b> changes nothing in the schedule: you Accept the best order as a proposal.')),
  });
  return finish(mkBoard({
    id: 'CH23', slug: 'quality-solvers', name: 'Solvers', title: 'Settings: Solvers (list, solver detail, run result)', start: 'list', wh: 420,
    ext: 'The Solvers tab of Model setup (five names, one line each), the Optimise window settings, bench/engines-summary.json and spider-parity.json.', lives: 'Settings › Quality › Solvers. Calculate, Level and Optimise results link here.',
    views: [{ id: 'list', label: 'List', html: list }, { id: 'detail', label: 'Solver detail', html: detail }, { id: 'run', label: 'Run result', html: run }],
    refs: { note: 'Orca Settings, for the pattern only. No reference product lists its solvers.', shots: [{ n: 'S3-rows', cap: 'Orca: cards of rows. Solver rows follow it, with the result on the right.' }, { n: 'S1-nav', cap: 'Orca: grouped nav. Solvers sits under Quality.' }] },
    side: {
      must: ['Five solvers, each with what it does, when it runs, how repeatable it is, status and last result on the open project.', 'Four numbers first: solver count, j30 optimum 43, j12051_2 replay 227 d, Spider CPM parity 145 of 145.', 'Benchmark table: PSPLIB j30, j60, j120, Spider parity, the demo project; each marked measured.', 'Detail: inputs, outputs, settings with defaults, agent tools with tiers, algorithms with their real status.', 'Run result: CPM, Level and Opt side by side, where the time went, checks, history of runs.', 'NSGA-II and DFPA are not listed as solvers; they sit in the Research add-in (coming soon).'],
      motion: [['Open a row', 'Detail slides in, 150 ms'], ['Run', 'Bars fill in step order'], ['Reduce Motion', 'No slide, no fill']],
      stories: [
        ['CHS-420', 'partial', 'Solver list with role', 'SOLVERS in the Solvers tab: five names with a one-line role.', 'when it runs, inputs, outputs, limits and status per solver', ''],
        ['CHS-421', 'partial', 'Determinism and seed per solver', 'one seeded RNG, default seed 12, tw.seed overrides it.', 'shown per solver on the page', ''],
        ['CHS-422', 'partial', 'Settings each solver exposes', 'F19Window sets rule, objective, effort, iterations, samples, seed.', 'a summary with defaults on the solver page', ''],
        ['CHS-423', 'new', 'Last run time and result on the open project', ''],
        ['CHS-424', 'partial', 'Benchmark numbers on the page', 'bench/engines-summary.json, spider-parity.json and the test invariants hold them.', 'a table in the app', ''],
        ['CHS-425', 'new', 'Run a solver on the open project from this page', ''],
        ['CHS-426', 'partial', 'Agent tools that call a solver', 'agent/tiers.js lists each tool with its tier.', 'a per-solver table in the app', ''],
        ['CHS-427', 'built', 'Best order replays through plain AIRL', 'asserted by test:engine for j30 and j12051_2.'],
        ['CHS-428', 'partial', 'Algorithms: what is built', 'SA and GA·DJ are in engine.js.', 'NSGA-II and DFPA names are removed from the Models label and the knowledge text. Moved to the Research add-in (coming soon)', ''],
        ['CHS-429', 'partial', 'SolvaSpider profile and limits', 'calc profiles day, spider and p6; variable load is not modelled.', 'profile and limit shown on the page', ''],
        ['CHS-430', 'partial', 'SolvaGen: builder and what-if', 'scheduleBuilder.js, builderScore.js; 41 what-if cases pending.', 'pass rate and status on the page', ''],
        ['CHS-431', 'partial', 'Limits per solver', 'iterations are clamped 50 to 200,000; domain datasets route to ARCL.', 'limits listed in the app', ''],
      ],
      where: 'Settings › Quality › Solvers. Code now: views/ModelSetupTab.jsx (Solvers tab), engine/engine.js, state/schedule.js, workspace/windows/F19Window.jsx, analysis/parity/*, agent/tiers.js, agent/scheduleBuilder.js. Last-run times are SAMPLE: nothing stores them yet.',
    },
  }));
})();

// ------------------------------------------------------------------ CH24 Readiness
const tk = (k, name, what, why, last, right, sel) => `<div class="q-tk${sel ? ' sel' : ''}"><span class="m ${k === 'ok' ? '' : k === 'w' ? 'w' : k === 'x' ? 'x' : 'n'}" aria-hidden="true">${k === 'ok' ? '✓' : k === 'w' ? '!' : k === 'x' ? '✕' : '–'}</span><span><b>${name}</b></span><span class="rt">${right || ''}</span><span class="w1">${what}</span><span class="w2">${why}${last ? ` · <b>checked ${last}</b> ${SMP}` : ''}</span></div>`;
const grp = (t, c, rows) => `<div class="q-ck"><div class="gh">${t}<span class="s-sp"></span><span class="s-mu">${c}</span></div>${rows}</div>`;
const ch24 = (() => {
  const prov = (st) => table(['Provider', 'Key', 'Model', 'Last test', 'Status'], T([
    [mdl(tile(AN), 'Claude', ''), 'stored on server', 'claude-opus-5-5', `15:02 ${SMP}`, pl('Ready', 'ok')],
    [mdl(tile(DS), 'DeepSeek', ''), st.ds[0], 'deepseek-chat', st.ds[1], st.ds[2]],
    [mdl(lt('J'), 'Jev (System One)', ''), st.jev[0], 'jev-latest', st.jev[1], st.jev[2]],
    [mdl(lt('O'), 'OpenRouter', ''), 'no key', 'sonnet-5.5', '-', pl('Not set up', 'acc')],
  ]), [190, 150, 170, 140, 130]);
  const feat = (a) => `<div class="q-feat">${a.map(([n, k, t, d]) => `<div class="${k}"><b>${n}</b>${pl(t, k === 'ok' ? 'ok' : k === 'warn' ? 'warn' : k === 'bad' ? 'bad' : '')}<span class="s-mu">${d}</span></div>`).join('')}</div>`;
  const over = qw('ready', {
    hint: HINT.replace('Results here are not saved yet; the Jev judge is an organisation setting.', 'Checks run on demand; nothing is stored between visits yet.'), title: 'Readiness', desc: 'Whether the agent, Compare, Skills, Solvers and Integrations can run right now, and what to do about anything that cannot.',
    body: nw(`<div class="q-score">${ring(88)}<div class="tx"><b>7 of 8 checks pass</b>One check needs you: Compare needs two connected models. Rules still work with no model.<br><span class="s-mu">Checked 15:02 ${SMP} · score is passing checks over checks that apply; two do not apply</span></div><span style="display:flex;flex-direction:column;gap:6px">${bt('Re-check all', 'pri')}${bt('Copy report', 'sm')}</span></div>`)
      + nw(feat([['Chat', 'ok', 'Ready', 'rules and Claude'], ['Compare', 'warn', 'Needs a model', '1 of 2 models'], ['Skills', 'ok', 'Ready', '14 presets parse'], ['Solvers', 'ok', 'Ready', 'invariants hold'], ['Integrations', '', 'Not set up', 'optional']]))
      + pt(grp('Chat and models', '5 checks', tk('ok', 'Rule parser', 'Parses a sample request with no model.', 'Always ready.', '15:02', pl('Ready', 'ok')) + tk('ok', 'Key storage', 'Where keys live: server, hosted or browser text.', 'Server storage; keys stay hidden.', '15:02', pl('Ready', 'ok')) + tk('ok', 'AI usage', 'Requests used against the hourly limit.', '12 of 60 used · resets 15:42', '15:02', pl('Ready', 'ok')) + tk('ok', 'Models connected', 'At least one provider with a key and a model.', 'Claude connected.', '15:02', pl('Ready', 'ok')) + tk('ok', 'Chat default', 'The chat uses rules or a ready provider.', 'Claude is the default.', '15:02', pl('Ready', 'ok'))))
      + nw(grp('Compare, Skills, Solvers', '3 checks', tk('w', 'Compare', 'Compare needs two connected models.', '1 connected. Connect a second to compare answers.', '15:02', pl('Needs you', 'warn') + bt('Add a model', 'sm'), 1) + tk('ok', 'Skills', 'Each of the 14 presets parses on the sample project.', 'All 14 parse.', '15:02', pl('Ready', 'ok')) + tk('ok', 'Solvers', 'j30 optimum 43 and j12051_2 replay 227 d hold on this build.', 'Both hold.', '15:02', pl('Ready', 'ok'))))
      + grp('Optional', '2 checks, do not count', tk('n', 'Decision route (Jev)', 'Shown only when a System One provider is ready.', 'No System One provider connected.', '', pl('Not set up', 'acc')) + nw(tk('n', 'Integrations', 'Each connected integration answers a test call.', 'None connected.', '', pl('Not set up', 'acc'))))
      + pt(card('Providers', 'One row per provider: key, model, last test, status.', prov({ ds: ['no key', '-', pl('Not set up', 'acc')], jev: ['no key', '-', pl('Not set up', 'acc')] })))
      + notes(pn('Readiness block in the Models tab: six checks (rule parser, key storage, AI usage, models connected, decision route, chat default) with a tick or a bang', 'a one-line row per check', 'what is tested, why it failed, how to fix, last checked, a score, per feature and per provider'), nt('<b>Checked 15:02</b> has a SAMPLE tag: the app stores no check time yet.'), nt('<b>Needs you</b> opens the failed check with its fix.')),
  });
  const failed = qw('ready', {
    hint: 'Checks run on demand; nothing is stored between visits yet.', title: 'Readiness', desc: 'The hourly AI limit is used up. Rules still answer; models wait for the reset.',
    body: `<div class="q-score">${ring(75, true)}<div class="tx"><b>6 of 8 checks pass</b>AI usage failed, so Chat answers from rules only until 15:42. Compare still needs a second model.<br><span class="s-mu">Checked 15:24 ${SMP}</span></div><span style="display:flex;flex-direction:column;gap:6px">${bt('Re-check all', 'pri')}${bt('Copy report', 'sm')}</span></div>`
      + feat0()
      + pt(grp('Chat and models', '1 failing', tk('ok', 'Rule parser', 'Parses a sample request with no model.', 'Always ready.', '15:24', pl('Ready', 'ok')) + tk('ok', 'Key storage', 'Where keys live: server, hosted or browser text.', 'Server storage.', '15:24', pl('Ready', 'ok')) + tk('x', 'AI usage', 'Requests used against the hourly limit (60 per organisation per hour).', '60 of 60 used · resets 15:42', '15:24', pl('Failed', 'bad') + bt('Re-check', 'sm'), 1) + tk('ok', 'Models connected', 'At least one provider with a key and a model.', 'Claude connected.', '15:24', pl('Ready', 'ok')) + tk('ok', 'Chat default', 'The chat uses rules or a ready provider.', 'Falls back to rules until the reset.', '15:24', pl('Ready', 'ok'))))
      + nw(card('AI usage: how to fix', 'Why it failed and what to do, in order.', `<div class="q-mt"><div class="top"><b>60 of 60 requests</b><span class="s-mu">resets in 18 min ${SMP}</span></div><div class="tr"><i style="width:100%;background:var(--bad)"></i></div></div><div class="q-fix"><b>Why it failed.</b> The organisation sent 60 AI requests in the last 60 minutes. The server refuses more until the oldest one ages out.<ol><li>Keep working: the rule parser needs no AI and still handles common requests.</li><li>Wait for the reset at 15:42, then press Re-check.</li><li>Large benchmark runs count against this limit: run them after the reset.</li></ol></div><div style="display:flex;gap:8px;padding:0 16px 14px">${bt('Switch chat to Rules only', 'pri')}${bt('Re-check')}${bt('Open Billing & credits', 'sm')}</div>`))
      + grp('Compare, Skills, Solvers', '2 pass, 1 needs you', tk('w', 'Compare', 'Compare needs two connected models.', '1 connected. Connect a second to compare answers.', '15:24', pl('Needs you', 'warn')) + tk('ok', 'Skills', 'Each of the 14 presets parses on the sample project.', 'All 14 parse.', '15:24', pl('Ready', 'ok')) + tk('ok', 'Solvers', 'j30 optimum 43 and j12051_2 replay 227 d hold on this build.', 'Both hold.', '15:24', pl('Ready', 'ok')))
      + notes(pn('AI usage check with the reset time (60 requests per 60 minutes per organisation, server/ai.mjs)', 'a one-line row with a bang and the reset time', 'steps to fix, a Re-check button, a switch to Rules only'), nt('<b>Switch to Rules only</b> changes the chat default for this browser; it can be switched back.'), nt('<b>Score</b> falls to 75 %: 6 passing of 8 that apply.')),
  });
  function feat0() { return nw(feat([['Chat', 'warn', 'Rules only', 'AI limit reached'], ['Compare', 'warn', 'Needs a model', '1 of 2 models'], ['Skills', 'ok', 'Ready', '14 presets parse'], ['Solvers', 'ok', 'Ready', 'invariants hold'], ['Integrations', '', 'Not set up', 'optional']])); }
  const ready = qw('ready', {
    hint: 'Checks run on demand; nothing is stored between visits yet.', title: 'Readiness', desc: 'Everything the agent needs is in place.',
    body: nw(`<div class="q-score">${ring(100)}<div class="tx"><b>All 9 checks pass</b>Chat, Compare, Skills and Solvers are ready. Integrations are optional and not set up.<br><span class="s-mu">Checked 15:31 ${SMP}</span></div><span style="display:flex;flex-direction:column;gap:6px">${bt('Re-check all', 'pri')}${bt('Copy report', 'sm')}</span></div>`)
      + nw(feat([['Chat', 'ok', 'Ready', 'Claude, DeepSeek'], ['Compare', 'ok', 'Ready', '2 models'], ['Skills', 'ok', 'Ready', '14 presets parse'], ['Solvers', 'ok', 'Ready', 'invariants hold'], ['Integrations', '', 'Not set up', 'optional']]))
      + grp('Chat and models', '5 of 5 pass', tk('ok', 'Rule parser', 'Parses a sample request with no model.', 'Always ready.', '15:31', pl('Ready', 'ok')) + tk('ok', 'Key storage', 'Where keys live.', 'Server storage.', '15:31', pl('Ready', 'ok')) + tk('ok', 'AI usage', 'Requests used against the hourly limit.', '14 of 60 used', '15:31', pl('Ready', 'ok')) + tk('ok', 'Models connected', 'At least one provider with a key and a model.', 'Claude and DeepSeek.', '15:31', pl('Ready', 'ok')) + tk('ok', 'Chat default', 'The chat uses rules or a ready provider.', 'Claude is the default.', '15:31', pl('Ready', 'ok')))
      + grp('Decision route, Compare, Skills, Solvers', '4 of 4 pass', tk('ok', 'Decision route (Jev)', 'The decision model answers a test call.', 'Jev connected, confidence gate 0.7.', '15:31', pl('Ready', 'ok')) + tk('ok', 'Compare', 'Compare needs two connected models.', '2 connected.', '15:31', pl('Ready', 'ok')) + tk('ok', 'Skills', 'Each of the 14 presets parses.', 'All 14 parse.', '15:31', pl('Ready', 'ok')) + tk('ok', 'Solvers', 'j30 optimum 43 and j12051_2 replay 227 d hold.', 'Both hold.', '15:31', pl('Ready', 'ok')))
      + nw(card('Next step', 'Nothing blocks you. Two optional things would widen what the agent can do.', row('Run the Accuracy benchmark', 'See how your connected models score on the planner requests.', bt('Open benchmark', 'sm')) + row('Connect an integration', 'Needs a Google Drive or Slack link. Optional, in beta.', bt('Open Integrations', 'sm'))))
      + notes(pn('The same six checks, all ticked', 'a list of ticks', 'a score, a next step, a link to the benchmark'), nt('<b>Optional rows</b> (Integrations) never lower the score.'), nt('<b>Header model readout</b> shows a green dot only when this page shows 100 %.')),
  });
  return finish(mkBoard({
    id: 'CH24', slug: 'quality-readiness', name: 'Readiness', title: 'Settings: Readiness (overview, failed check, all ready)', start: 'over', wh: 520,
    ext: 'The Readiness block of Model setup and the six checks in state/agentChat.js (rule parser, key storage, AI usage, models connected, decision route, chat default).', lives: 'Settings › Quality › Readiness. The header model readout opens it on the failing check.',
    views: [{ id: 'over', label: 'Overview', html: over }, { id: 'fail', label: 'Failed check', html: failed }, { id: 'ok', label: 'All ready', html: ready }],
    refs: { note: 'Orca Onboarding checklist, for the pattern only.', shots: [{ n: 'S4-onb', cap: 'Orca: a setup list with a count and Done states. Readiness adds a reason and a fix to every row.' }, { n: 'S1-nav', cap: 'Orca: grouped nav. Readiness sits under Quality.' }] },
    side: {
      must: ['One ready score at the top: passing checks over checks that apply; optional checks never count.', 'Five features as tiles: Chat, Compare, Skills, Solvers, Integrations, each Ready, Needs a model, Rules only or Not set up.', 'Every check shows what it tests, whether it passed, why it failed, when it was last checked, and a button.', 'A failed check opens with a reason, numbered fix steps, a Re-check and a safe fallback.', 'Providers table: key, model, last test, status.', 'All ready ends with a next step, not a wall of ticks.'],
      motion: [['Re-check', 'Rows show a spinner then settle, 300 ms'], ['Score ring', 'Fills to value in 400 ms'], ['Reduce Motion', 'No spinner fade, no ring fill']],
      stories: [
        ['CHS-440', 'built', 'Six checks with a tick or a bang', 'state/agentChat.js builds rule parser, key storage, AI usage, models connected, decision route, chat default; the Readiness block lists them.'],
        ['CHS-441', 'partial', 'What is tested, why it failed, how to fix', 'one line per check with a tick or a bang.', 'a test description, a reason and numbered steps per check', ''],
        ['CHS-442', 'new', 'Last checked time and Re-check per check', ''],
        ['CHS-443', 'new', 'Overall ready score', ''],
        ['CHS-444', 'new', 'Readiness per feature: Chat, Compare, Skills, Solvers, Integrations', ''],
        ['CHS-445', 'partial', 'Readiness per provider', 'a provider counts as ready or not; keys are hidden once saved.', 'rows with key, model, last test and error code', ''],
        ['CHS-446', 'built', 'AI usage limit with the reset time', '60 requests per 60 minutes per organisation (server/ai.mjs); the check shows used, limit and reset.'],
        ['CHS-447', 'new', 'Compare check: two models connected', ''],
        ['CHS-448', 'partial', 'Skills check', 'test:agent-sessions asserts every preset parses on the construction project.', 'the same check inside the app', ''],
        ['CHS-449', 'partial', 'Solvers check', 'test:engine asserts j30 optimum 43 and j12051_2 replay 227 d.', 'the same check inside the app', ''],
        ['CHS-450', 'new', 'Integrations check', ''],
        ['CHS-451', 'new', 'All ready state with a next step', ''],
        ['CHS-452', 'partial', 'Header model readout opens the failing check', 'the readout popover links to Settings.', 'a deep link to the failing check', ''],
      ],
      where: 'Settings › Quality › Readiness. Code now: views/ModelSetupTab.jsx (readiness block), state/agentChat.js (checks), server/ai.mjs (hourly limit), agent/models.js (providers). Check times and the score are SAMPLE: nothing stores them yet.',
    },
  }));
})();

export const boards = [ch22, ch23, ch24];
