// F39 agent tools for the analysis areas. Every answer cites its source (module, revision, run
// settings) and carries a reference chip to the screen it came from. Edits come back as proposals
// and are never applied here.
// env: { E, project, meta{name,rev,dataDate,startDate}, parity, F (pack.facts), sim (pack.simFacts),
//        crash [{id,maxCutWd,slope}] (Time–Cost inputs), monthly (forensics runPeriod result or null),
//        isDemo, demo (RIVERSIDE) }
import { crashLeastCost, trace } from '../analysis/reports/pack.js';
import { isoAdd, dmy } from '../analysis/reports/portfolio.js';
import { MONTHLY } from '../analysis/forensics/demo.js';

export const ANALYSIS_INTENTS = [
  { key: 'monthly', re: /\bmonthly\b|this month'?s? (?:metrics|report)|spi\s?\(?t\)?|month[- ]end/i },
  { key: 'pdate', re: /\bp\s?(50|80|90)\b|confidence|probabilit/i },
  { key: 'crash', re: /\bcrash|least[- ]cost|compress/i },
  { key: 'quality', re: /\bscore\b|quality|dcma/i },
  { key: 'trace', re: /\btrace\b|why\b.*\b([A-Z]+\d+)\b|what drives|driving/i },
];
export const detectAnalysisIntent = (q) => (ANALYSIS_INTENTS.find(i => i.re.test(q)) || {}).key || null;

const parityNote = (p) => (p && p.state === 'passed' ? 'parity passed' : 'parity not passed');

// F43 read-out of one measured period (same shape for the demo MONTHLY and runPeriod)
const MONTHLY_KEYS = ['spit', 'neg', 'crit', 'fin', 'score'];
const fmtMetric = (m) => (m.v == null ? '—' : m.kind === 'date' ? dmy(m.v) : m.kind === 'x2' ? m.v.toFixed(2) : m.kind === 'score' ? m.v.toFixed(1) : String(m.v));
function monthlyAnswer(run, rev, parity) {
  const T = run.this, period = run.periods[run.at];
  const parts = MONTHLY_KEYS.map(k => T.metrics.find(m => m.key === k)).filter(Boolean).map(m => m.label + ' ' + fmtMetric(m));
  return { text: [`${period.label} (${T.cur} against ${T.base}): `, { b: parts.join(' · ') }, '.'], meta: `Monthly · ${run.periods.length} periods · ${rev} · ${parity}`, ref: { to: ['reports', 'monthly'], label: 'Reports · Monthly · ' + period.label } };
}

const DEMO = {
  monthly: (q, env) => monthlyAnswer(MONTHLY, env.demo.rev, 'parity passed'),
  pdate: (q, env) => ({ text: ['The P80 finish is ', { b: env.demo.risk.p80 }, '.'], meta: `scenario Base · 5,000 iterations · seed 42 · ${env.demo.rev} · parity passed`, ref: { to: ['risk', 'results'], label: 'Risk · Simulation results · ' + env.demo.rev } }),
  crash: (q, env) => ({
    proposal: {
      title: 'Crash to least cost', cuts: [{ id: 'A1220', name: 'MEP second fix', wd: 2 }, { id: 'A1230', name: 'Fit-out', wd: 1 }, { id: 'A1260', name: 'Commissioning', wd: 1 }],
      summary: ['Finish 06/12 → ', { b: '02/12/2024 17:00' }, ' (−4 wd) · least-cost step 4 of 7 · cost at step from '], placeholder: 'placeholder rate', demo: true,
    },
    ref: { to: ['timecost', 'crash'], label: 'Time–Cost · step log · ' + env.demo.rev },
  }),
  quality: (q, env) => ({ text: ['Schedule quality scores ', { b: String(env.demo.quality.score) }, ` (${env.demo.quality.level}): ${env.demo.quality.dcma.pass} checks pass, ${env.demo.quality.dcma.warn} warn, ${env.demo.quality.dcma.fail} fail.`], meta: `DCMA 14 · ${env.demo.rev} · parity passed`, ref: { to: ['assurance', 'quality'], label: 'Assurance · Quality · ' + env.demo.rev } }),
  trace: (q, env) => ({ text: ['A1220 MEP second fix drives the most: ', { b: '1 check failed, 1 of 5 wd slip, 38% of exposure' }, '.'], meta: `Trace · ${env.demo.rev}`, ref: { to: ['reports', 'trace'], label: 'Reports · Trace · A1220' }, traceId: 'A1220' }),
};

// Answer one analysis question. Returns null when the message is not an analysis question.
export function answerAnalysis(q, env) {
  const key = detectAnalysisIntent(q);
  if (!key) return null;
  if (env.isDemo) return { key, ...DEMO[key](q, env) };
  const { meta, F, sim } = env;
  if (!env.project) return { key, text: ['Open a project first.'] };
  if (key === 'pdate') {
    if (!sim) return { key, text: ['No simulation has run on ', { b: meta.rev }, '; run one before quoting P-dates.'], ref: { to: ['risk', 'results'], label: 'Risk · Simulation results' } };
    const m = /p\s?(50|90)/i.exec(q); const lvl = m ? 'p' + m[1] : 'p80';
    return { key, text: [`The ${lvl.toUpperCase()} finish is `, { b: sim[lvl] }, '.'], meta: `${sim.stamp.mode === 'post' ? 'post-mitigation' : 'scenario Base'} · ${sim.iterations.toLocaleString('en-GB')} iterations · seed ${sim.seed} · ${meta.rev} · ${parityNote(env.parity)}`, ref: { to: ['risk', 'results'], label: 'Risk · Simulation results · ' + meta.rev } };
  }
  if (key === 'monthly') {
    if (!env.monthly) return { key, text: ['Save at least two versions of this project in different months to measure monthly metrics.'], ref: { to: ['reports', 'monthly'], label: 'Reports · Monthly' } };
    if (env.monthly.error) return { key, text: ['Could not measure this period: ' + env.monthly.error] };
    return { key, ...monthlyAnswer(env.monthly, meta.rev, parityNote(env.parity)) };
  }
  if (key === 'quality') {
    if (!F || !F.ok) return { key, text: ['The schedule does not solve: ' + (F && F.error)] };
    return { key, text: ['Schedule quality scores ', { b: String(F.score) }, `: ${F.sum.pass} of ${F.findings.length} DCMA checks pass, ${F.sum.warn} warn, ${F.sum.fail} fail.`], meta: `DCMA · ${meta.rev} · ${parityNote(env.parity)}`, ref: { to: ['assurance', 'quality'], label: 'Assurance · Quality · ' + meta.rev } };
  }
  if (key === 'trace') {
    const id = (/\b([A-Z]+\d+)\b/.exec(q) || [])[1];
    const t = id && F && F.ok ? trace(env.project, meta, F, sim, id) : null;
    if (!t) return { key, text: ['Name an activity ID to trace, for example "trace ', { b: (env.project.activities.find(a => a.dur > 0) || {}).id || 'A1' }, '".'] };
    return { key, text: [`${t.id} ${t.name}: `, { b: `${t.checks} checks failed${t.slipWd != null ? ', ' + t.slipWd + ' wd slip' : ''}${t.share != null ? ', ' + Math.round(t.share * 100) + '% criticality share' : ''}` }, '.'], meta: `Trace · ${meta.rev}`, ref: { to: ['reports', 'trace'], label: 'Reports · Trace · ' + t.id }, traceId: t.id };
  }
  // crash
  const crash = (env.crash || []).filter(c => c.slope != null && c.maxCutWd > 0);
  if (!crash.length) return { key, text: ['Crash slopes are not set for this project. Enter crash limits and cost slopes in Time–Cost before asking for a least-cost crash.'], ref: { to: ['timecost', 'crash'], label: 'Time–Cost · Crash' } };
  const r = crashLeastCost(env.E, env.project, crash);
  if (!r.ok) return { key, text: ['Cannot crash: ' + r.error] };
  if (!r.steps.length) return { key, text: ['No crashable activity on the critical path shortens the finish.'], ref: { to: ['timecost', 'crash'], label: 'Time–Cost · Crash' } };
  const d = (t) => dmy(isoAdd(meta.startDate, Math.max(0, t - 1)));
  return {
    key, proposal: { title: 'Crash to least cost', cuts: r.cuts, summary: [`Finish ${d(r.before)} → `, { b: d(r.after) + ' 17:00' }, ` (−${r.before - r.after} d) · ${r.steps.length} least-cost steps · cost ${Math.round(r.cost * 10) / 10}`], project: r.project },
    ref: { to: ['timecost', 'crash'], label: 'Time–Cost · step log · ' + meta.rev },
  };
}

// Eval cases for the analysis tools (run by test:agent on the demo env).
export const ANALYSIS_EVAL = [
  { q: 'What is the P80 finish?', key: 'pdate' },
  { q: 'Crash to least cost', key: 'crash' },
  { q: 'What is the schedule quality score?', key: 'quality' },
  { q: 'Trace A1220', key: 'trace' },
  { q: 'Show the monthly metrics', key: 'monthly' },
  { q: 'Add 3 days lag after every #Piling activity', key: null },
];
