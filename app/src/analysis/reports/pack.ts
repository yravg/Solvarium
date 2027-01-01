// F37 report pack, F38 cited narrative + activity trace, F39 crash-to-least-cost proposal.
// Plain JS over engine output: screens and the agent tools call the same functions.
// Every sentence carries a cite "<module> · <revision>"; nothing here writes to the project.
import { runHealth, dcmaHealthScore, dcmaSummary, dcmaCounts, dcmaCoreFindings, dcmaTally, buildHealthReportMd } from '../../agent/dcma.js';
import { writeXlsx } from '../forensics/xlsx.ts';
import { CATEGORIES, isoAdd, dmy, TOP_RISK_SCORE } from './portfolio.ts';
import { fmtDmyHm } from './plan.ts';
import { loopBlock, runGuards, logicIntegrityMd } from '../quality/integrity.ts';
import { sourceHtml, sourceRows } from './manifest.ts';
import { costSummary, jcl } from '../risk/jcl.ts';
import { DEMO_TAG } from './demoInputs.ts';
import { HALFSTEP, TIA_ROWS, WINDOWS } from '../forensics/demo.ts';
import { eotRows } from '../forensics/eot.ts';
import { ldBasisOf, ldDraftLines } from '../risk/exposure.ts';
import { scheduleHtml } from './layout.ts';
import { DEMO_RUN, DEMO_CONF, DEMO_SSI, DEMO_ACT_MAP } from '../risk/demo.ts';
import { runDcma14, thresholdSetText, THRESHOLD_SET, gaoRef } from '../quality/dcma14.ts';
import { scheduleOf } from '../quality/schedule.ts';
import { runScheme, DEFAULT_SCHEME, PRESETS, bandText, evaluate, libraryByCode, CATEGORIES as METRIC_CATEGORIES } from '../quality/metrics.ts';
import { histogram, ssiTornado, costTornado, probBy } from '../risk/sensitivity.ts';
import { costHistogram } from '../risk/jcl.ts';
import { score as riskScore, probBand, impactBand, PROB_BANDS, IMPACT_BANDS } from '../risk/register.ts';
import { distributionSvg, costDistributionSvg, tornadoSvg } from './charts.ts';
import { ldShareOf, fmtLd, LD_BASIS } from './ldShare.ts';
import { optionsOf, progressMode } from '../forensics/rev.ts';
import { resolveTemplate, withCover } from './cover.ts';
import { MIN_SET } from '../quality/benchmark.ts';
import { buildCoreReportHtml } from './coreReportPack.ts';
import { PLANNING_REPORTS, planningReport } from './planningReports.ts';
import { publicationCss, publicationPalette, publicationTable, reportBars, reportMetrics, reportStack } from './publication.ts';
import { percentiles } from '../risk/sensitivity.ts';
import { composeStudioHtml, type StudioDraft } from './studio.ts';
import { escapeHtml as esc } from '../../util/html.ts'; // QA-08: the shared escaper

export const VERSION = 'Solvarium 1.5.0'; // keep equal to package.json "version": release-note.mjs sets both, test-release-notes checks it
export const PACKS = [
  { key: 'exec', name: 'Executive summary', fmt: 'PDF · HTML', desc: '2 pages · score, slip, P80, top drivers' },
  { key: 'schedule', name: 'Schedule report', fmt: 'PDF · HTML', desc: 'DWTS P6 layout · activity table with bars' },
  { key: 'lookahead', name: 'Look-Ahead (3-Week)', fmt: 'PDF · HTML', desc: 'upcoming incomplete work grouped by WBS' },
  { key: 'milestones', name: 'Milestone Overview', fmt: 'PDF · HTML', desc: 'key dates, baseline variance, status & float' },
  { key: 'variance', name: 'Baseline Variance', fmt: 'PDF · HTML', desc: 'baseline vs current dates and finish variance' },
  { key: 'critical', name: 'Critical & Near-Critical', fmt: 'PDF · HTML', desc: 'critical path and near-critical float bands' },
  { key: 'progress', name: 'Progress Report', fmt: 'PDF · HTML', desc: 'weighted % complete, actuals & remaining work' },
  { key: 'dcma', name: 'Schedule Health (DCMA 14)', fmt: 'PDF · HTML', desc: 'DCMA 14-point assessment with flagged activity IDs' },
  { key: 'wbs-summary', name: 'WBS Summary', fmt: 'PDF · HTML', desc: 'hierarchical WBS rollups: dates, dur, %, cost, min TF' },
  { key: 'workbook', name: 'Scheduler workbook', fmt: 'XLSX', desc: 'one sheet per category, activity lists' },
  { key: 'forensic', name: 'Forensic package', fmt: 'PDF', desc: 'diff · windows · half-step · TIA, MIP labels' },
  { key: 'risk', name: 'Risk package', fmt: 'PDF', desc: 'P-dates, curves, tornados, register' },
  { key: 'qualityrisk', name: 'Quality & Risk report', fmt: 'PDF · HTML', desc: 'quality exceptions, risk register and simulation confidence' },
  ...PLANNING_REPORTS,
];

// Footer stamp printed on every page.
// demo: the open project is the demo, so every generated input is tagged "demo value" in the footer.
// author: the signed-in user's name or email, printed in the footer after the version and the generated date ('' = not signed in).
export function stamp(meta: any, parity: any, now = Date.now(), demo = false, author = '', calc = '') {
  const ok = !!(parity && parity.state === 'passed');
  return {
    author: String(author || '').trim(),
    revision: meta.rev + ' · ' + meta.name, rev: meta.rev, dataDate: meta.dataDate,
    parity: ok ? 'passed · ' + (parity.mismatches || 0) + ' mismatches' : 'not passed' + (parity && parity.state ? ' · ' + parity.state : ''), parityOk: ok,
    version: VERSION, generated: fmtDmyHm(now), at: now, demo: !!demo, calc: String(calc || ''), // the calculation profile (state/spider.js): what drove the dates
  };
}

// ---------- simulation read-outs (result published by the Risk area into an.risk.result) ----------
// chart data is an extra: a result without the fields (an older run, a fixture) still gets its P-dates
const safe = <T>(f: () => T, d: T | null = null): T | null => { try { return f(); } catch { return d; } };
const pctOf = (arr: ArrayLike<number>, q: number): number => { const s = Array.from(arr).sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.max(0, Math.ceil(q * s.length) - 1))]; };
// budget: deterministic cost (Risk · Cost risk uses the same); costRisk holds cost P-values, contingency
// (P80 cost − budget) and the joint confidence of finishing by the P80 date within budget, all from this run.
export function simFacts(res: any, startDate: string, budget: number | null = null, opts: Record<string, any> = {}) {
  if (!res?.ok || !res.finish?.[0]?.length || !Number.isFinite(Date.parse(startDate))) return null;
  const f = res.finish[0];
  const day = (t: number) => dmy(isoAdd(startDate, Math.max(0, t - 1)));
  const crit: Array<[string, number]> = (Object.entries(res.crit || {}) as Array<[string, number]>).sort((a, b) => b[1] - a[1]);
  const cost: Record<string, number> | null = res.hasCost && res.durStats ? Object.fromEntries(res.durStats.filter((d: any) => d.costCorr > 0).map((d: any) => [d.id, d.costCorr])) : null;
  const p10t = pctOf(f, 0.1), p80t = pctOf(f, 0.8), cs = costSummary(res, budget);
  const costRisk = cs ? { ...cs, p10: pctOf(res.cost, 0.1), jcl: jcl(res, 0, p80t - 1, budget) } : null;
  // contract / LD date probability: share of iterations finishing on or before that date (Risk · Results markers)
  const idx = (iso: string | null | undefined) => {
    const day = iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? Date.parse(iso + 'T00:00:00Z') : NaN;
    return Number.isFinite(day) ? Math.round((day - Date.parse(startDate)) / 86400000) : null;
  };
  const c = opts.contract || (res.stamp && res.stamp.contract) || null;
  const cIso = c && (c.contractDate || c.contract) || null, lIso = c && (c.ldDate || c.ld) || null;
  const targetBasis = ldBasisOf(res, c);
  const tracker = targetBasis.whole.k, cIdx = idx(cIso), lIdx = idx(lIso);
  const contract = cIdx != null || lIdx != null ? { contract: cIdx == null ? null : cIso, ld: lIdx == null ? null : lIso, tracker, cIdx, lIdx,
    pContract: tracker == null ? null : probBy(res, tracker, cIdx), pLd: tracker == null ? null : probBy(res, tracker, lIdx) } : null;
  const sectionTargets = new Map<number, number>();
  for (const section of targetBasis.sections) {
    const target = idx(section.ldDate);
    if (section.k != null && target != null && !sectionTargets.has(section.k)) sectionTargets.set(section.k, target);
  }
  const raw = { 10: p10t, 50: pctOf(f, 0.5), 80: p80t, 90: pctOf(f, 0.9) };
  const dists: Record<string, number> = {}; for (const a of Object.values(opts.inputs || {}) as any[]) { const d = (a && a.dist) || 'tri'; dists[d] = (dists[d] || 0) + 1; }
  return {
    p10: day(p10t), p50: day(raw[50]), p80: day(p80t), p90: day(raw[90]), p80t, raw,
    iterations: res.iterations, seed: res.seed, crit, cost, costRisk, stamp: res.stamp || {}, contract, startDate,
    trackedId: res.tracked?.[0] ?? null,
    trackedFinishes: safe(() => (res.tracked || []).map((id: string, k: number) => {
      const target = opts.targets?.[k] ?? (k === tracker ? cIdx ?? lIdx : sectionTargets.get(k)) ?? null;
      return { id, name: res.names?.[id] || id, p: percentiles(res, k), target, probTarget: probBy(res, k, target) };
    })),
    // chart data (plain numbers, so the report can draw it without the raw iteration arrays)
    hist: safe(() => histogram(res, 0, 24)), tracked: res.names ? res.names[res.tracked[0]] || res.tracked[0] : (res.tracked && res.tracked[0]) || null,
    costHist: res.hasCost ? safe(() => costHistogram(res)) : null,
    costP: res.hasCost && res.cost ? { 10: pctOf(res.cost, 0.1), 50: pctOf(res.cost, 0.5), 80: pctOf(res.cost, 0.8), 90: pctOf(res.cost, 0.9) } : null,
    tornado: { duration: safe(() => ssiTornado(res, 8).map((r: any) => ({ id: r.id, name: r.name, value: r.ssi, ci: r.ci })), []), cost: safe(() => costTornado(res, 8).map((r: any) => ({ id: r.id, name: r.name, kind: r.kind, value: r.r })), []),
      risk: (res.events || []).slice().sort((a: any, b: any) => b.cruciality - a.cruciality).slice(0, 8).map((e: any) => ({ id: e.id, value: e.cruciality })) },
    run: { correlation: !!res.correlation, rc: !!res.rc, events: (res.events || []).length, modelled: (res.modelled || []).length, unmodelled: (res.unmodelled || []).length, weather: !!res.weather,
      dists, mode: (res.stamp && res.stamp.mode) || 'pre', hasCost: !!res.hasCost, cancelled: !!res.cancelled, fingerprint: res.fingerprint || null },
  };
}

// Exposure share per activity: its Monte Carlo criticality as a share of all criticality, averaged with its share
// of the positive duration-to-cost correlation when the run carried cost. Shares over all activities sum to 1.
// → { basis: 'Monte Carlo' | 'Monte Carlo + cost', of(id) → 0–1 | null }; null without a simulation.
export function exposureShare(sim: any) {
  if (!sim) return null;
  const critSum = sim.crit.reduce((s: number, [, v]: [string, number]) => s + v, 0);
  const crit: Record<string, number> = Object.fromEntries(sim.crit);
  const costSum = sim.cost ? (Object.values(sim.cost) as number[]).reduce((s, v) => s + v, 0) : 0;
  const withCost = costSum > 0;
  return {
    basis: withCost ? 'Monte Carlo + cost' : 'Monte Carlo',
    of(id: string): number | null {
      const c = critSum ? (crit[id] || 0) / critSum : null, k = withCost ? (sim.cost[id] || 0) / costSum : null;
      return c == null ? k : k == null ? c : (c + k) / 2;
    },
  };
}

// ---------- facts of the open revision ----------
// US-SO01: scheduling options that changed between two updates, as red flags (the Forensics · Compare rule: a change of
// progress mode or of any other recorded option). null = one side does not record its options, so nothing can be compared.
// → [{ field, a, b, note }]
export function schedOptionFlags(prevProject: any, project: any) {
  const oA = prevProject ? optionsOf({ project: prevProject }) : null, oB = project ? optionsOf({ project }) : null;
  if (!oA || !oB) return null;
  const out: Array<{ field: string; a: string; b: string; note: string }> = [];
  if (progressMode(oA) !== progressMode(oB)) out.push({ field: 'Progressed activities', a: progressMode(oA), b: progressMode(oB), note: 'option changed between updates' });
  for (const k of new Set([...Object.keys(oA), ...Object.keys(oB)])) {
    if (['retainedLogic', 'progressOverride'].includes(k) || String(oA[k]) === String(oB[k])) continue;
    out.push({ field: k, a: String(oA[k] ?? '—'), b: String(oB[k] ?? '—'), note: 'option changed between updates' });
  }
  return out;
}

// extra.ld: ldContext() of Project setup + the EoT register (US-ST01), carried on F for traced() / trace().
export function facts(E: any, project: any, startDate: string, prev?: any, extra: Record<string, any> = {}) {
  const lb = loopBlock(project);
  if (lb) return { ok: false as const, error: lb.text + '; break the loop before exporting', blocked: lb };
  const cpm = E.solveCPM(project);
  if (!cpm.ok) return { ok: false as const, error: cpm.error };
  const findings = runHealth(project, cpm, extra.scheme || null, extra.opts || {});
  const cal = project.calendars[project.defaultCal] || Object.values(project.calendars)[0];
  const wd = (a: number, b: number) => (E.wdBetween ? E.wdBetween(cal, Math.min(a, b), Math.max(a, b)) * Math.sign(b - a) : b - a);
  let prevCpm: any = null;
  if (prev && prev.project) { const c = E.solveCPM(prev.project); if (c.ok) prevCpm = c; }
  const failedBy: Record<string, any[]> = {};
  for (const f of findings) if (f.status !== 'pass') for (const id of f.ids || []) (failedBy[id] = failedBy[id] || []).push(f);
  const slipOf = (id: string) => (prevCpm && prevCpm.EF[id] != null && cpm.EF[id] != null ? wd(prevCpm.EF[id], cpm.EF[id]) : null);
  const attr = prevCpm ? slipAttribution(project, cpm, prevCpm, wd) : null;
  const contribOf = (id: string) => (attr ? attr.byId[id] || 0 : null);
  return {
    ok: true as const, cpm, findings, sum: dcmaSummary(findings), score: dcmaHealthScore(findings),
    scoreSet: extra.scheme || project.assurance?.scheme || DEFAULT_SCHEME,
    finish: dmy(isoAdd(startDate, Math.max(0, cpm.makespan - 1))), finishT: cpm.makespan,
    slipWd: prevCpm ? wd(prevCpm.makespan, cpm.makespan) : null, prevLabel: prev ? prev.label : null,
    failedBy, slipOf, cal, attr, contribOf, ld: extra.ld || null,
    previous: prevCpm ? { project: prev.project, cpm: prevCpm, label: prev.label, startDate: prev.startDate || prev.project.startDate || startDate } : null,
    optionFlags: prev && prev.project ? schedOptionFlags(prev.project, project) : null,
  };
}

// Slip attribution between two updates. Walks the current driving chain back from the finish; each activity on it
// gets the working days it added itself (finish movement minus start movement). Link gaps go to logicWd, the chain
// start's movement to startWd and any residue (a different finisher last time) to otherWd, so
// sum(byId) + logicWd + startWd + otherWd === totalWd exactly. Responsibility is not assigned.
// ponytail: driving predecessor = the one with the latest implied start (ES for S*, EF for F*, + lag); ties by order.
export function slipAttribution(project: any, cpm: any, prevCpm: any, wd: (a: number, b: number) => number) {
  const map = new Map<string, any>(project.activities.map((a: any) => [a.id, a]));
  const live = project.activities.filter((a: any) => cpm.EF[a.id] != null && a.status !== 'Complete');
  const end = (live.length ? live : project.activities).reduce((m: any, a: any) => (cpm.EF[a.id] > (m ? cpm.EF[m.id] : -Infinity) ? a : m), null);
  const chain: string[] = [];
  for (let cur = end, guard = 0; cur && guard++ <= project.activities.length; ) {
    chain.unshift(cur.id);
    let best: any = null, bestT = -Infinity;
    for (const p of cur.preds || []) {
      if (cpm.EF[p.id] == null || chain.includes(p.id)) continue;
      const t = ((p.type || 'FS')[0] === 'S' ? cpm.ES[p.id] : cpm.EF[p.id]) + (p.lag || 0);
      if (t > bestT) { bestT = t; best = map.get(p.id); }
    }
    cur = best;
  }
  const byId: Record<string, number> = {}, mv: Record<string, { s: number; f: number }> = {};
  let prevAnchor: number | null = null;
  for (const id of chain) {
    const pes: number = prevCpm.ES[id] ?? prevAnchor ?? cpm.ES[id], pef: number = prevCpm.EF[id] ?? prevAnchor ?? cpm.ES[id];
    mv[id] = { s: wd(pes, cpm.ES[id]), f: wd(pef, cpm.EF[id]) };
    byId[id] = mv[id].f - mv[id].s;
    prevAnchor = pef;
  }
  let logicWd = 0;
  for (let i = 1; i < chain.length; i++) logicWd += mv[chain[i]].s - mv[chain[i - 1]].f;
  const startWd = chain.length ? mv[chain[0]].s : 0;
  const totalWd = wd(prevCpm.makespan, cpm.makespan);
  const otherWd = totalWd - (chain.length ? mv[chain[chain.length - 1]].f : 0);
  for (const id of Object.keys(byId)) if (!byId[id]) delete byId[id];
  return { chain, byId, logicWd, startWd, otherWd, totalWd };
}

// Top activities by checks failed, slip since the previous revision and criticality share.
export function traced(project: any, F: any, sim: any, top = 3) {
  const ex = exposureShare(sim);
  const share = (id: string) => (ex ? ex.of(id) : null);
  return project.activities.filter((a: any) => a.status !== 'Complete' && a.dur > 0).map((a: any) => ({
    id: a.id, name: a.name, checks: (F.failedBy[a.id] || []).length, slipWd: F.slipOf(a.id), contribWd: F.contribOf ? F.contribOf(a.id) : null, share: share(a.id),
    ld: ldShareOf(F.contribOf ? F.contribOf(a.id) : null, F.ld), // US-ST01: days added to the slip × LD rate of the governing milestone (F.ld = ldContext)
    critical: F.cpm.TF[a.id] != null && F.cpm.TF[a.id] <= 0,
  })).map((r: any) => ({ ...r, rank: r.checks * 2 + Math.max(0, r.contribWd || 0) + (r.share || 0) * 10 + (r.critical ? 1 : 0) }))
    .sort((x: any, y: any) => y.rank - x.rank).slice(0, top);
}

// Cited narrative. Each line { text, cite, status }, cite = "<module> · <revision>", status = the module's state: run, stale
// (its saved result describes another revision or schedule) or not run. Sections: Quality, Progress and slip, Risk, Benchmark.
// collected: collectFindings() output — each module's saved result adds its lines to its section (a saved
// Monte Carlo run stands in for the risk lines only when no live simulation is open). The Benchmark section is the
// benchmark module's result (collected.bench); without a saved set it says so.
const line = (text: string, cite: string, status?: string) => ({ text, cite, status: status || (/ not run$/.test(cite) ? 'not run' : 'run') });
// Baseline deviation: the library's BL1 / BL2 / BL3 over the open schedule (quality/metrics.js evaluate), in words.
export function baselineLines(project: any, F: any, rev: string) {
  const s = scheduleOf(project, F.cpm);
  if (!s.hasBaseline) return [line('No baseline dates are loaded, so baseline deviation is not measured.', 'Baseline · not run')];
  const r = (code: string) => evaluate(libraryByCode.get(code)!, s), fv = r('BL2'), sl = r('BL3'), cov = r('BL1');
  const out = [];
  if (fv.value != null) out.push(line(`The forecast finish is ${fv.value > 0 ? fv.value + ' wd later than' : fv.value < 0 ? -fv.value + ' wd earlier than' : 'on'} the baseline finish.`, 'Baseline · ' + rev));
  if (sl.value != null) out.push(line(`${sl.num} of ${sl.den} incomplete activities are forecast to finish after their baseline${cov.value != null && cov.value < 1 ? '; baseline coverage is ' + Math.round(cov.value * 100) + '%' : ''}.`, 'Baseline · ' + rev));
  return out;
}
export function narrative(project: any, meta: any, F: any, sim: any, collected?: any) {
  const rev = meta.rev;
  const fails = F.findings.filter((f: any) => f.status === 'fail'), warns = F.findings.filter((f: any) => f.status === 'warn');
  const dc = dcmaCounts(dcmaCoreFindings(F.findings)), dScored = dc.pass + dc.warn + dc.fail;
  // NULLG-01: never interpolate a null score; an unscored set (no pass/warn/fail findings) says so instead of "scores null" or "0 of 0".
  // UX-003: one canonical tally clause (dcmaTally) lists every bucket and states the true total, so the sentence can no longer
  // claim "7 of 10" while listing 3 N/A beside it.
  const q = [line(dScored
    ? `Schedule quality scores ${F.score}: ${dcmaTally(dc)}.`
    : 'No DCMA checks could be scored on this schedule, so no quality score is reported.', 'Quality · ' + rev)];
  for (const f of [...fails, ...warns].slice(0, 2)) q.push(line(`${f.title}: ${f.message}${f.ids && f.ids.length ? ' (' + f.ids.slice(0, 3).join(', ') + (f.ids.length > 3 ? ' and ' + (f.ids.length - 3) + ' more' : '') + ')' : ''}.`.replace(/\.\.$/, '.'), 'DCMA · ' + rev));
  const p = [line(`The forecast finish is ${F.finish} 17:00.`, 'CPM · ' + rev), ...baselineLines(project, F, rev)];
  if (F.slipWd != null) p.push(line(`Since ${F.prevLabel} the finish moved ${F.slipWd > 0 ? '+' : ''}${F.slipWd} wd; responsibility is not assigned.`, 'Compare · ' + F.prevLabel + '→' + rev.replace(/^rev /, '')));
  if (F.attr && F.slipWd) {
    const top = (Object.entries(F.attr.byId) as Array<[string, number]>).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 3);
    if (top.length) p.push(line(`Of that, ${top.map(([id, v]) => `${id} added +${v} wd`).join(', ')} on the driving path.`, 'Slip attribution · ' + F.prevLabel + '→' + rev.replace(/^rev /, '')));
  }
  else p.push(line('No earlier revision is saved, so slip is not measured.', 'Compare · ' + rev));
  const r = sim
    ? [line(`The P80 finish is ${sim.p80} (${sim.p10 ? 'P10 ' + sim.p10 + ', ' : ''}P50 ${sim.p50}, P90 ${sim.p90}) from ${sim.iterations.toLocaleString('en-GB')} iterations, seed ${sim.seed}.`, 'Risk · ' + rev),
      ...(sim.crit.length ? [line(`${sim.crit.slice(0, 3).map(([id]: [string, number]) => id + ' ' + ((project.activities.find((a: any) => a.id === id) || {}).name || '')).join(', ')} rank highest by criticality.`, 'Risk · ' + rev)] : []),
      ...exposureLine(project, sim, rev)]
    : [line('No simulation has run on this revision; P-dates are not reported.', 'Risk · not run')];
  const bn = collected && collected.bench;
  const b = bn && bn.state === 'thin' ? [line(`The benchmark set holds ${bn.n} past schedule${bn.n === 1 ? '' : 's'}; at least ${MIN_SET} are needed to position this one.`, 'Benchmark · not run')]
    : [line('No benchmark set is loaded for this project.', 'Benchmark · not run')];
  return {
    title: `${meta.name} · update ${rev}, data date ${meta.dataDate}`,
    sections: withCollected([{ label: 'Quality', lines: q }, { label: 'Progress and slip', lines: p }, { label: 'Risk', lines: r }, { label: 'Benchmark', lines: b }], collected, !!sim),
  };
}

function withCollected(sections: any[], collected: any, liveSim: boolean) {
  if (!collected) return sections;
  for (const f of collected.found) {
    const s = sections.find(x => x.label === f.section);
    if (!s || (f.module === 'Monte Carlo' && liveSim)) continue;
    if (f.module === 'Monte Carlo') s.lines = s.lines.filter((l: any) => l.cite !== 'Risk · not run');
    if (f.module === 'Benchmark') s.lines = s.lines.filter((l: any) => l.cite !== 'Benchmark · not run');
    s.lines.push(...f.lines);
  }
  return sections;
}

function exposureLine(project: any, sim: any, rev: string) {
  const ex = exposureShare(sim);
  if (!ex) return [];
  const top = project.activities.map((a: any) => [a.id, ex.of(a.id)] as [string, number | null]).filter((x: [string, number | null]): x is [string, number] => (x[1] || 0) > 0).sort((a: [string, number], b: [string, number]) => b[1] - a[1]).slice(0, 3);
  return top.length ? [line(`${top.map(([id, v]: [string, number]) => `${id} carries ${Math.round(v * 100)}%`).join(', ')} of the exposure.`, 'Exposure · ' + ex.basis + ' · ' + rev)] : [];
}

// One activity's trace: what quality, delay and risk say about it.
export function trace(project: any, meta: any, F: any, sim: any, id: string) {
  const a = project.activities.find((x: any) => x.id === id);
  if (!a) return null;
  const fs = F.failedBy[id] || [];
  const slip = F.slipOf(id);
  const critIdx = sim ? (sim.crit.find((c: any) => c[0] === id) || [0, 0])[1] : null;
  const rank = sim ? sim.crit.findIndex((c: any) => c[0] === id) + 1 : 0;
  const t = traced(project, F, sim, project.activities.length).find((r: any) => r.id === id);
  return {
    id, name: a.name, checks: fs.length, slipWd: slip, contribWd: F.contribOf ? F.contribOf(id) : null, projSlipWd: F.slipWd, share: t ? t.share : null,
    ld: t ? t.ld : null, ldInfo: F.ld || null, ldBasis: LD_BASIS, // LD share, labelled with the rate's status (placeholder / referenced / confirmed / none)
    lines: [
      { label: 'Quality', text: fs.length ? fs.map((f: any) => f.title).join(' · ') : 'No DCMA check flags this activity', cite: 'DCMA · ' + meta.rev },
      { label: 'Delay', text: `Finish ${dmy(isoAdd(meta.startDate, Math.max(0, F.cpm.EF[id] - 1)))} · total float ${F.cpm.TF[id]} d${slip != null ? ' · moved ' + (slip > 0 ? '+' : '') + slip + ' wd since ' + F.prevLabel : ''}${F.attr ? ' · added ' + (F.contribOf(id) > 0 ? '+' : '') + F.contribOf(id) + ' wd to the slip' : ''} · responsibility not assigned`, cite: 'CPM · ' + meta.rev },
      { label: 'Risk', text: sim ? `Criticality index ${critIdx.toFixed(2)}${rank ? ' · rank ' + rank + ' of ' + sim.crit.length : ''}${t && t.share != null ? ' · exposure share ' + Math.round(t.share * 100) + '% (' + exposureShare(sim)!.basis + ')' : ''}` : 'Simulation not run', cite: sim ? `Risk · ${sim.iterations.toLocaleString('en-GB')} it · seed ${sim.seed} · ${meta.rev}` : 'Risk · not run' },
    ],
  };
}

// ---------- exports ----------
const demoMark = (st: any) => (st.demo ? ' · ' + DEMO_TAG : '');
const footerText = (st: any) => `${st.rev} · DD ${st.dataDate} · parity ${st.parity}${st.calc ? ' · ' + st.calc : ''} · ${st.version} · generated ${st.generated}${st.author ? ' · by ' + st.author : ''}${st.demo ? ' · ' + DEMO_TAG : ''}`;
const footerHtml = (st: any) => `<footer>${esc(footerText(st))}</footer>`;
const cssStr = (s: unknown) => '"' + String(s ?? '').replace(/[\\"]/g, '\\$&').replace(/[<\n]/g, c => (c === '<' ? '\\3C ' : '\\A ')) + '"';
// A table whose first row is all headers gets a thead so the head repeats on every printed page.
const withHeads = (html: string) => html.replace(/<table>(<tr>(?:<th>[^<]*<\/th>)+<\/tr>)/g, '<table><thead>$1</thead>');
// PDF-ready page (print to PDF): A4 margins, repeated table heads, rows kept whole, the revision / data date / parity line and
// "Page n of m" in the page margin on every page; the source block (manifest.js) opens page one.
const page = (title: string, body: string, st: any, recipient: string | null | undefined, block: any, printCss = '') => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>
@page{size:A4;margin:16mm 14mm 20mm;@bottom-left{content:${cssStr(footerText(st))};font:8px monospace;color:#636363;width:78%;text-align:left}@bottom-right{content:"Page " counter(page) " of " counter(pages);font:8px monospace;color:#636363;width:22%;text-align:right}}body{font:13px/1.55 system-ui,sans-serif;color:#171717;max-width:760px;margin:24px auto;padding:0 16px}h1{font-size:20px}h2{font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#171717;margin:18px 0 4px;break-after:avoid}p{orphans:3;widows:3}h1,h2{break-inside:avoid}
.cite{font:10px monospace;border:1px solid #D4D4D4;border-radius:4px;padding:0 5px;margin-left:4px;color:#636363;white-space:nowrap}table{border-collapse:collapse;width:100%;font-size:12px}td,th{border-bottom:1px solid #EBEBEB;padding:3px 6px;text-align:left;vertical-align:top}
thead{display:table-header-group}tr{break-inside:avoid}table.source{width:auto;margin:0 0 14px;font:11px monospace;background:#F7F7F7}table.source th{color:#636363;font-weight:500;padding-right:14px}
.pass{color:#2F6B4F}.warn{color:#9A6A12}.fail{color:#B4451F}footer{margin-top:24px;border-top:2px solid #171717;padding-top:6px;font:10px monospace;color:#636363}@media print{body{margin:0;max-width:none;-webkit-print-color-adjust:exact;print-color-adjust:exact}footer{display:none}}
${publicationCss}${printCss}</style></head><body>
${recipient ? `<p style="color:#6B6B6B">For: ${esc(recipient)}</p>` : ''}${block ? sourceHtml(block) : ''}${withHeads(body)}${footerHtml(st)}</body></html>`;
const table = (head: unknown[], rows: unknown[][]) => `<table><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

// The cite chip prints the module, the revision and the module's status (run / stale / not run).
const citeChip = (l: any) => `<span class="cite">${esc(l.cite)}${/ not run$/.test(l.cite) ? '' : ' · ' + esc(l.status || 'run')}</span>`;
const sgn = (v: number | null | undefined) => (v == null ? '—' : (v > 0 ? '+' : '') + v);
// US-SO01: scheduling options changed between the two updates. flags = F.optionFlags (null: not comparable).
export function optionFlagsHtml(flags: any[] | null, label = 'Scheduling options · red flags'): string {
  return `<h2>${esc(label)}</h2>` + (flags == null ? '<p data-so-flags="not-compared">Scheduling options are not recorded for both updates, or only one update is saved, so they are not compared.</p>'
    : flags.length ? table(['Option', 'Previous update', 'This update', 'Flag'], flags.map(f => [esc(f.field), esc(f.a), esc(f.b), `<b class="fail">⚑ red flag</b> ${esc(f.note)}`]))
      + '<p class="cite">A changed scheduling option can move dates with no change to the work; it is flagged for review, not as a finding of responsibility.</p>'
    : '<p data-so-flags="none">No scheduling option changed between the two updates.</p>');
}
const ldCell = (r: any) => (r.ld == null ? '—' : esc(fmtLd(r.ld)));
const tracedTable = (rows: any[], ld: any) => `<table><tr><th>ID</th><th>Activity</th><th>Checks failed</th><th>Days to slip</th><th>LD share</th><th>Exposure share</th></tr>${rows.map(r => `<tr><td>${esc(r.id)}</td><td>${esc(r.name)}</td><td>${r.checks}</td><td>${(r.contribWd ?? r.slipWd) == null ? '—' : (r.contribWd ?? r.slipWd) + ' wd'}</td><td>${ldCell(r)}</td><td>${r.share == null ? 'not run' : Math.round(r.share * 100) + '%'}</td></tr>`).join('')}</table>`
  + `<p class="cite">LD share = ${esc(LD_BASIS)}${ld ? ' · ' + esc(ld.text) : ' · no LD rate is set'}${ld && ld.placeholder ? ' · PLACEHOLDER rate, not for claims' : ''}</p>`;
export function execHtml(nar: any, rows: any[], st: any, recipient: string | null | undefined, block: any, { ld = null, optionFlags, F, sim }: Record<string, any> = {}): string {
  const topThree = (items: Array<{ label: string; value: number }>) =>
    [...new Map(items.map(item => [item.label, item])).values()].sort((a, b) => Math.abs(b.value) - Math.abs(a.value)).slice(0, 3);
  const drivers = topThree(rows.filter(r => r.contribWd).map(r => ({ label: r.id + ' ' + r.name, value: r.contribWd })));
  const focus = drivers.length
    ? reportBars(drivers, { label: 'Schedule movement drivers', caption: 'Largest contributions to finish movement on the calculated chain · working days.', signed: true, adverse: 'positive' })
    : reportBars(topThree(rows.filter(r => r.checks).map(r => ({ label: r.id + ' ' + r.name, value: r.checks }))), { label: 'Schedule quality exceptions', caption: 'Activities with the most flagged checks in the active metric set.', adverse: 'positive' });
  const body = `<h1>${esc(nar.title)}</h1>`
    + (F ? reportMetrics([['Forecast finish', F.finish], ['Finish vs prior · wd', sgn(F.slipWd)], ['Schedule health', F.score], ['P80 finish', sim?.p80 ?? 'No current run']]) : '')
    + focus
    + `<h2>Activities driving quality, delay and exposure</h2>` + tracedTable(rows, ld)
    + nar.sections.map((s: any) => `<h2>${esc(s.label)}</h2><p>${s.lines.map((l: any) => `${esc(l.text)}${citeChip(l)}`).join(' ')}</p>`).join('')
    + (optionFlags !== undefined ? optionFlagsHtml(optionFlags) : '');
  return page(nar.title, body, st, recipient, block, `
@media print{body{line-height:1.38}h1:not(.cover-title){margin:8px 0}h2{margin:10px 0 4px}p:not(.cover p){margin:5px 0}
.pub-figure{margin:7px 0}.pub-figure svg{width:90%}}
`);
}
export function dcmaMd(project: any, F: any, st: any): string {
  return buildHealthReportMd(project, F.cpm, F.findings) + '\n' + logicIntegrityMd(runGuards(project)) + `\n---\n${st.rev} · DD ${st.dataDate} · parity ${st.parity}${st.calc ? ' · ' + st.calc : ''} · ${st.version} · generated ${st.generated}${st.author ? ' · by ' + st.author : ''}${demoMark(st)}\n`;
}
// US-RP02 · activity-level quality workbook: one sheet per library metric category (the nine of quality/metrics.js), one row per
// flagged activity with ID, name, WBS, the activity's value and the pass / warn / fail result of its metric; a metric with
// nothing flagged keeps one row so every category sheet reads in full. Library metrics are read, never changed.
export const METRIC_SCHEME = { preset: 'ALL', metrics: [] as any[], custom: [] as any[] };
const itemValue = (code: string, a: any, link: any): string => {
  if (link) return `${link.from} → ${link.to} ${link.type}${link.lag ? (link.lag > 0 ? '+' : '') + link.lag : ''}`;
  if (/^(FL|CP[34])/.test(code)) return a.tfWd == null ? '' : a.tfWd + ' wd float';
  if (/^DU/.test(code)) return (code === 'DU2' ? a.dur : a.rem) + ' wd';
  if (code === 'LG1') return !a.nPred ? 'no predecessor' : 'no successor';
  if (code === 'LG8') return 'no predecessor';
  if (code === 'LG9') return 'no successor';
  if (/^CN/.test(code)) return a.cstr.map((c: any) => c.type).join(' ') || 'constraint';
  if (/^RC1|^RC4/.test(code)) return a.hasRes ? 'resource assigned' : 'no resource';
  if (/^CA/.test(code)) return a.calName;
  if (/^BL/.test(code)) return a.blF != null && a.ef != null ? 'forecast finish day ' + a.ef + ' · baseline day ' + a.blF : 'no baseline dates';
  return a.status;
};
// → { categories: [{ cat, rows: [[…]] }], pivot: [[category, pass, warn, fail, info, n/c, activities]], total, composite }
export function metricWorkbook(project: any, F: any) {
  const s = scheduleOf(project, F.cpm), run = runScheme({ ...METRIC_SCHEME, metrics: LIBRARY_ALL() }, s);
  const head = ['Metric', 'Metric name', 'Result', 'Metric value', 'Threshold', 'ID', 'Name', 'WBS', 'Item value', 'Item result'];
  const categories = METRIC_CATEGORIES.map(cat => ({ cat, rows: [head] as unknown[][], flagged: new Set<string>(), n: { pass: 0, warn: 0, fail: 0, info: 0, 'n/c': 0 } as Record<string, number> }));
  for (const r of run.rows) {
    const c = categories.find(x => x.cat === r.def.cat); if (!c) continue;
    c.n[r.result] = (c.n[r.result] || 0) + 1;
    const base = [r.def.code, r.def.name, r.result, r.text === '—' && r.why ? r.why : r.text, bandText(r.def)];
    const links = r.links || null, ids = r.ids || [];
    if (!ids.length) { c.rows.push([...base, '', '', '', '', r.result === 'n/c' ? 'n/c' : 'pass']); continue; }
    (links || ids).forEach((x: any) => {
      const id = links ? x.to : x, a = s.byId.get(id) || { id, name: id, wbs: '', cstr: [], calName: '' };
      c.flagged.add(id);
      c.rows.push([...base, a.id, a.name, a.wbs || '', itemValue(r.def.code, a, links ? x : null), r.result === 'info' ? 'info' : r.result]);
    });
  }
  const pivot: Array<[string, number, number, number, number, number, number]> = categories.map(c => [c.cat, c.n.pass, c.n.warn, c.n.fail, c.n.info, c.n['n/c'], c.flagged.size]);
  const total = ['All categories', ...([1, 2, 3, 4, 5] as const).map(i => pivot.reduce((t, r) => t + r[i], 0)), new Set(categories.flatMap(c => [...c.flagged])).size];
  return { categories: categories.map(c => ({ cat: c.cat, rows: c.rows })), pivot, total, composite: run.composite };
}
const LIBRARY_ALL = () => libraryCodes.map(code => ({ code, weight: 1 }));
const libraryCodes = [...libraryByCode.keys()];

// block (optional): the source block, which then opens the first sheet.
export function workbook(project: any, F: any, st: any, block: any = null) {
  const mw = metricWorkbook(project, F);
  const facts = [['Score', F.score], ['Pass', F.sum.pass], ['Warn', F.sum.warn], ['Fail', F.sum.fail], ['Version', st.version], ...(st.author ? [['Prepared by', st.author]] : [])];
  const pivot = [[], ['Summary pivot · metric category × result (library metrics, one count per metric)'], ['Category', 'Pass', 'Warn', 'Fail', 'Info', 'Not computed', 'Flagged activities'], ...mw.pivot, mw.total];
  const sheets = [{ name: 'Summary', rows: [...(block ? [...sourceRows(block), ...facts] : [['Project', project.name || ''], ['Revision', st.rev], ['Data date', st.dataDate], ['Parity', st.parity], ...(st.calc ? [['Calculation', st.calc]] : []), ...facts, ['Generated', st.generated], ...(st.demo ? [['Inputs', DEMO_TAG]] : [])]), ...pivot] }];
  for (const c of mw.categories) sheets.push({ name: c.cat, rows: c.rows });
  const byId = new Map<string, any>(F.findings.map((f: any) => [f.id, f]));
  const checks: unknown[][] = [['Check', 'Status', 'Metric', 'Threshold', 'Message', 'Activity IDs']];
  for (const ids of Object.values(CATEGORIES)) for (const id of ids) { const f = byId.get(id); if (f) checks.push([f.title, f.status, f.metric ?? '', f.threshold ?? '', f.message, (f.ids || []).join(' ')]); }
  sheets.push({ name: 'Validation checks', rows: checks });
  sheets.push({ name: 'Activities', rows: [['ID', 'Name', 'WBS', 'Duration', 'Status', 'ES', 'EF', 'Total float', 'Checks failed'],
    ...project.activities.map((a: any) => [a.id, a.name, a.wbs || '', a.dur, a.status || '', F.cpm.ES[a.id] ?? '', F.cpm.EF[a.id] ?? '', F.cpm.TF[a.id] ?? '', (F.failedBy[a.id] || []).map((f: any) => f.title).join(' · ')])] });
  sheets[0].rows.push([], ['Reading the activity and metric sheets'], ['ES / EF', 'Calendar-day engine offsets; EF is exclusive'], ['Total float', 'Working time under the calculation profile'], ['Empty cells', 'No recorded input or calculation']);
  return writeXlsx(sheets);
}
// ---- Monte Carlo sections shared by the Risk package and the combined Quality & Risk report ----
const fmtDay = (sim: any) => (t: number | null | undefined) => (sim.startDate && t != null ? dmy(isoAdd(sim.startDate, Math.max(0, t - 1))) : String(t));
const pc = (v: number | null | undefined) => (v == null ? '—' : Math.round(v * 100) + '%');
const money = (v: number | null | undefined) => (v == null ? '—' : v.toFixed(1));
// Run description: what the result was drawn from, so it can be repeated and challenged.
function runHeader(project: any, meta: any, sim: any): string {
  const r = sim.run || {}, s = sim.stamp || {}, cals = (Object.values(project.calendars || {}) as any[]).map(c => c.name || c.id).filter(Boolean);
  const distLabels: Record<string, string> = { tri: 'Triangular', pert: 'PERT', uni: 'Uniform', logn: 'Lognormal' };
  const dists = Object.entries(r.dists || {}).map(([k, n]) => `${distLabels[k] || k} ${n}`).join(', ');
  const mode = (s.mode || r.mode) === 'post' ? 'post-mitigation' : 'pre-mitigation';
  return table(['Item', 'Value'], [
    ['Iterations · seed', `${sim.iterations.toLocaleString('en-GB')} · ${esc(sim.seed)}${r.fingerprint ? ' · #' + esc(r.fingerprint) : ''}`],
    ['Distributions', esc(dists || 'not recorded for this run') + (r.modelled != null ? ` · ${r.modelled} activities ranged, ${r.unmodelled || 0} deterministic` : '')],
    ['Correlation', r.correlation ? 'rank-correlation groups applied' : 'no correlation groups (activities sampled independently)'],
    ['Risk register', `${r.events != null ? r.events : 0} accepted risk event${r.events === 1 ? '' : 's'} sampled · ${mode}`],
    ['Cost model', r.hasCost ? 'cost sampled with the dates' : 'no cost model in this run'],
    ['Weather · resources', `${r.weather ? 'weather windows modelled' : 'no weather model'} · ${r.rc ? 'resource-constrained' : 'unconstrained CPM'}`],
    ['Data date', esc(meta.dataDate || '—')],
    ['Calendars', esc(cals.join(', ') || '—')],
    ...(s.rev ? [['Revision · schedule', esc(s.rev) + (s.sched ? ' · ' + esc(s.sched) : '')]] : []),
    ...(s.at ? [['Run at', esc(s.at)]] : []),
    ...(r.cancelled ? [['Status', '<b class="fail">run cancelled before all iterations</b>']] : []),
  ].map(([k, v]) => [esc(k), v]));
}
// Date and cost confidence tables: P10, P50, P80, P90, and the chance of meeting the contract / LD date.
function confidenceTables(sim: any): string {
  const c = sim.costRisk, ct = sim.contract;
  let h = '<h2>Confidence · finish date</h2>' + table(['P10', 'P50', 'P80', 'P90', 'Iterations', 'Seed'], [[sim.p10 || '—', sim.p50, sim.p80, sim.p90, sim.iterations, sim.seed]]);
  if (ct && (ct.contract || ct.ld)) h += table(['Date', 'Entered in', 'Chance of finishing on or before'], [
    ...(ct.contract ? [['Contract date', esc(dmy(ct.contract)), `<b>${pc(ct.pContract)}</b>`]] : []),
    ...(ct.ld ? [['LD date (contract + EoT awarded)', esc(dmy(ct.ld)), `<b>${pc(ct.pLd)}</b>`]] : [])].map(r => [r[0], `${r[1]} · EoT register / Risk setup`, r[2]]));
  else h += '<p>No contract date is set for this run, so the chance of meeting it is not reported.</p>';
  h += '<h2>Cost risk</h2>' + (c ? table(['P10 cost', 'P50 cost', 'P80 cost', 'P90 cost', 'Budget', 'Contingency (P80 − budget)', 'P(cost ≤ budget)', 'Joint confidence (P80 date, budget)'],
    [[money(c.p10), money(c.p50), money(c.p80), money(c.p90), money(c.budget), money(c.contingency), c.pBudget == null ? '—' : Math.round(c.pBudget * 100) + '%', c.jcl == null ? '—' : Math.round(c.jcl * 100) + '%']]) : '<p>This run carried no cost model.</p>');
  return h;
}
// S-curve + histogram (finish date), cost distribution and tornados as inline SVG: vector in print and in the server PDF.
function mcCharts(sim: any): string {
  const fmt = fmtDay(sim), ct = sim.contract;
  const target = ct?.tracker === 0 && ct.ld != null && ct.lIdx != null ? { day: ct.lIdx, label: 'LD ' + dmy(ct.ld) + ' · ' + pc(ct.pLd) } : ct?.tracker === 0 && ct.cIdx != null ? { day: ct.cIdx, label: 'contract ' + dmy(ct.contract) + ' · ' + pc(ct.pContract) } : null;
  const dist = sim.hist && sim.raw ? distributionSvg({ bins: sim.hist, iterations: sim.iterations, p: sim.raw, fmt, target, title: 'Finish date distribution and S-curve' }) : null;
  const costSvg = sim.costHist ? costDistributionSvg(sim.costHist, { p: sim.costP || {}, budget: sim.costRisk ? sim.costRisk.budget : null, title: 'Cost distribution and S-curve' }) : null;
  const t = sim.tornado || {};
  const dur = tornadoSvg((t.duration || []).map((r: any) => ({ label: r.id + ' ' + (r.name || ''), value: r.value, note: 'SSI ' + r.value.toFixed(2) + ' · crit. ' + r.ci.toFixed(2) })), { title: 'Duration tornado · sensitivity (SSI)', unit: 'criticality × σ activity ÷ σ project' });
  const cst = tornadoSvg((t.cost || []).map((r: any) => ({ label: (r.kind === 'event' ? 'risk ' : '') + r.id + ' ' + (r.name || ''), value: r.value, note: 'r ' + r.value.toFixed(2) })), { title: 'Cost tornado · correlation with total cost', unit: 'Pearson r' });
  const fig = (svg: string | null, cap: string) => (svg ? `<figure style="margin:8px 0;break-inside:avoid">${svg}<figcaption class="cite">${esc(cap)}</figcaption></figure>` : '');
  return fig(dist, 'S-curve and histogram of the finish date, ' + sim.iterations.toLocaleString('en-GB') + ' iterations, seed ' + sim.seed)
    + (sim.costHist ? fig(costSvg, 'Cost distribution, same iterations') : '')
    + '<h2>Tornado</h2>' + (dur || cst ? fig(dur, 'Ranked by sensitivity (SSI), never by correlation') + fig(cst, 'Cost drivers ranked by |r|') : '<p>No driver ranking is stored with this run.</p>');
}
const critTable = (project: any, sim: any) => '<h2>Criticality</h2>' + table(['ID', 'Activity', 'Index'], sim.crit.slice(0, 15).map(([id, v]: [string, number]) => [esc(id), esc((project.activities.find((a: any) => a.id === id) || {}).name), v.toFixed(2)]));
const runLine = (sim: any) => { const s = sim.stamp || {}; return `<p class="cite">Run: ${esc(sim.iterations)} iterations · seed ${esc(sim.seed)} · ${esc(s.mode === 'post' ? 'post-mitigation' : 'pre-mitigation')}${s.rev ? ' · ' + esc(s.rev) : ''}${s.sched ? ' · schedule ' + esc(s.sched) : ''}${s.at ? ' · ' + esc(s.at) : ''}</p>`; };

export function riskHtml(project: any, meta: any, sim: any, st: any, block: any): string | null {
  if (!sim) return null;
  const milestones = (sim.trackedFinishes || []).slice(1);
  const tracked = milestones.length ? '<h2>Tracked activity and milestone confidence</h2>'
    + publicationTable(['ID', 'Tracked finish', 'P10', 'P50', 'P80', 'P90', 'Target', 'Chance by target'], milestones.map((r: any) => [r.id, r.name, ...[10, 50, 80, 90].map(p => r.p[p] == null ? null : fmtDay(sim)(r.p[p])), r.target == null ? null : fmtDay(sim)(r.target + 1), pc(r.probTarget)]))
    : '<p class="pub-note">The run has no additional tracked finishes.</p>';
  const body = `<h1>Risk package · ${esc(meta.name)}</h1>`
    + reportMetrics([['P50 finish', sim.p50], ['P80 finish', sim.p80], ['P90 finish', sim.p90], ['Iterations', sim.iterations]])
    + confidenceTables(sim) + mcCharts(sim) + tracked + critTable(project, sim)
    + '<h2>Run basis</h2>' + runHeader(project, meta, sim) + runLine(sim);
  return page('Risk package', body, st, null, block);
}

// ---- Register summary (US-RP01): open / closed counts and the highest-scoring risks of the open version ----
export function registerSummary(register: any[] | null | undefined, post = false) {
  const rows = (register || []).map((r: any) => ({ ...r, sc: riskScore(r, post) })).sort((a: any, b: any) => b.sc - a.sc || String(a.id).localeCompare(String(b.id)));
  const open = rows.filter((r: any) => r.status !== 'closed');
  return { rows, open, closed: rows.length - open.length, top: open.filter((r: any) => r.sc >= TOP_RISK_SCORE), byStatus: Object.fromEntries(['accepted', 'proposed', 'closed'].map(k => [k, rows.filter((r: any) => r.status === k).length])) };
}
function registerHtml(register: any[] | null | undefined, sim: any): string {
  const post = !!(sim && (sim.stamp || {}).mode === 'post'), sm = registerSummary(register, post);
  if (!sm.rows.length) return '<h2>Risk register summary</h2><p>No risk register is saved for this version.</p>';
  const p = (r: any) => (post && r.postProb != null ? r.postProb : r.prob), ml = (r: any) => (post && r.postMl != null ? r.postMl : r.ml);
  return '<h2>Risk register summary</h2>'
    + `<p>${sm.rows.length} risk${sm.rows.length === 1 ? '' : 's'}: ${sm.byStatus.accepted} accepted, ${sm.byStatus.proposed} proposed, ${sm.closed} closed · ${sm.top.length} open above score ${TOP_RISK_SCORE} of 25 · scores shown ${post ? 'post' : 'pre'}-mitigation (probability band × impact band).</p>`
    + table(['ID', 'Risk', 'Probability', 'Impact ML (wd)', 'Score', 'Status', 'Owner', 'Mitigation'], sm.open.slice(0, 12).map((r: any) => [esc(r.id), esc(r.title), p(r) == null ? '—' : p(r) + '%', ml(r) == null ? 'weather' : ml(r), `<b>${r.sc}</b> (${PROB_BANDS[probBand(p(r) || 0)]} × ${ml(r) == null ? '2–4' : IMPACT_BANDS[impactBand(ml(r))]})`, esc(r.status || ''), esc(r.owner || '—'), esc(r.mitigation || '—')]));
}

// ---- US-RP01 · One combined Quality & Risk report (single document) ----
// Executive summary, DCMA scorecard (the 14-point set of Assurance · Quality, quality/dcma14.js — NOT the 13-check Validation set
// the Executive and DCMA packs score; the section says which is shown), the metric library table, the risk register summary,
// the Monte Carlo output with S-curve and histogram, and the tornado. Missing parts say so; nothing here writes.
// x = { project, meta, F, sim, nar, rows, st, recipient, block, register, thresholds, scheme, ld }
export function qualityRiskHtml(x: any): string {
  const { project, meta, F, sim, nar, rows, st } = x;
  const s = scheduleOf(project, F.cpm);
  const d14 = runDcma14(s, x.thresholds || undefined), scheme = x.scheme || DEFAULT_SCHEME, run = runScheme(scheme, s);
  const scoreSet = F.scoreSet?.preset === 'VALIDATION' && F.findings?.length === 13
    ? '13-check Validation set' : F.scoreSet?.name || PRESETS[F.scoreSet?.preset]?.label || 'active quality metric set';
  const flag = (r: string) => `<b class="${r === 'n/c' || r === 'info' ? '' : esc(r)}">${esc(String(r).toUpperCase())}</b>`;
  const ids = (a: string[] | null | undefined) => (a || []).slice(0, 8).join(' ') + ((a || []).length > 8 ? ' +' + ((a || []).length - 8) : '');
  let body = `<h1>Quality &amp; Risk report · ${esc(meta.name)}</h1><p class="cite">${esc(meta.rev)} · data date ${esc(meta.dataDate)}${x.recipient ? ' · for ' + esc(x.recipient) : ''}</p>`;
  body += '<h2>Executive summary</h2>' + reportMetrics([['Forecast finish', F.finish], ['DCMA failures', d14.counts.fail, 'bad'], ['P80 finish', sim?.p80 ?? 'No current run']])
    + reportStack([{ label: 'Pass', value: d14.counts.pass, color: publicationPalette[0] }, { label: 'Warn', value: d14.counts.warn, color: publicationPalette[4] }, { label: 'Fail', value: d14.counts.fail, color: publicationPalette[3] }, { label: 'Not computed', value: d14.counts['n/c'], color: publicationPalette[2] }])
    + '<h2>Activities driving quality, delay and exposure</h2>' + tracedTable(rows, x.ld);
  body += `<h2>DCMA scorecard</h2><p data-scorecard-set="dcma14">Set shown: DCMA 14-point assessment (Assurance · Quality, ${esc(THRESHOLD_SET)}) — ${d14.counts.pass} pass, ${d14.counts.warn} warn, ${d14.counts.fail} fail${d14.counts['n/c'] ? ', ' + d14.counts['n/c'] + ' not computed' : ''}. The 13-check Validation set is available separately. The Executive summary and DCMA report packs score the ${esc(scoreSet)} (${F.sum.pass} pass, ${F.sum.warn} warn, ${F.sum.fail} fail, ${F.score == null ? 'not scored' : 'score ' + F.score}).</p>`
    + `<p class="cite">${esc(d14.set.text)} · ${esc(d14.denomNote)}</p>`
    + table(['#', 'Check', 'Value', 'Threshold', 'BP', 'Counted over', 'Result', 'Activity IDs'], d14.rows.map(r => [r.no, esc(r.name), esc(r.fmt), esc(r.thr), esc(gaoRef(r.no)), esc(r.over), flag(r.result), esc(ids(r.ids))]));
  body += `<h2>Quality metrics</h2><p>${esc(scheme.preset === 'VALIDATION' ? 'Active metric set: Validation tab' : 'Metric set: ' + (scheme.preset || 'custom'))} · composite ${run.composite == null ? 'not scored' : run.composite.toFixed(1)} / 100 · ${run.rows.length} metrics.</p>`
    + table(['Code', 'Category', 'Metric', 'Value', 'Threshold', 'Result', 'Activity IDs'], run.rows.map((r: any) => [esc(r.def.code), esc(r.def.cat || ''), esc(r.def.name), esc(r.text), esc(bandText(r.def)), flag(r.result), esc(ids(r.ids))]));
  body += registerHtml(x.register, sim);
  body += '<h2>Monte Carlo output</h2>' + (sim ? '<h3>Run</h3>' + runHeader(project, meta, sim) + confidenceTables(sim).replace(/<h2>/g, '<h3>').replace(/<\/h2>/g, '</h3>') + mcCharts(sim) + runLine(sim)
    : '<p>No simulation has run on this revision; P-dates, cost confidence, S-curve and tornado are not reported. <span class="cite">Risk · not run</span></p>');
  body += '<h2>Supporting findings</h2>' + nar.sections.map((sec: any) => `<h3>${esc(sec.label)}</h3><p>${sec.lines.map((l: any) => `${esc(l.text)}${citeChip(l)}`).join(' ')}</p>`).join('');
  if (F.optionFlags !== undefined) body += optionFlagsHtml(F.optionFlags);
  return page('Quality & Risk report', body, st, null, x.block(dcmaIds(F)));
}

export function dcmaHtml(project: any, F: any, st: any, block: any): string {
  const s = scheduleOf(project, F.cpm);
  const d14 = runDcma14(s);
  const flag = (r: string) => `<b class="${r === 'n/c' || r === 'info' ? '' : esc(r)}">${esc(String(r).toUpperCase())}</b>`;
  const body = `<h1>DCMA 14-Point Schedule Health Report · ${esc(project.name || '')}</h1>`
    + reportMetrics([['Validation score', F.score], ['DCMA pass', d14.counts.pass, 'ok'], ['Warnings', d14.counts.warn, 'warn'], ['Failures', d14.counts.fail, 'bad'], ['Not computed', d14.counts['n/c']]])
    + reportStack([{ label: 'Pass', value: d14.counts.pass, color: publicationPalette[0] }, { label: 'Warn', value: d14.counts.warn, color: publicationPalette[4] }, { label: 'Fail', value: d14.counts.fail, color: publicationPalette[3] }, { label: 'Not computed', value: d14.counts['n/c'], color: publicationPalette[2] }])
    + `<h2>DCMA 14-Point Assessment (${esc(THRESHOLD_SET)})</h2>`
    + table(['#', 'Check', 'Value', 'Threshold', 'GAO BP', 'Result', 'Activity IDs'], d14.rows.map(r => [r.no, esc(r.name), esc(r.fmt), esc(r.thr), esc(gaoRef(r.no)), flag(r.result), esc((r.ids || []).join(' '))]))
    + '<h2>Validation Checks</h2>'
    + table(['Check', 'Status', 'Metric', 'Threshold', 'Detail', 'Activity IDs'], F.findings.map((f: any) => [esc(f.title), `<b class="${esc(f.status)}">${esc(f.status.toUpperCase())}</b>`, esc(f.metric ?? ''), esc(f.threshold ?? ''), esc(f.message), esc((f.ids || []).join(' '))]));
  return page('DCMA report', body, st, null, block);
}
export const dcmaIds = (F: any): string[] => [...new Set<string>(F.findings.filter((f: any) => f.status !== 'pass').flatMap((f: any) => f.ids || []))];

// Forensic package: diff of the open revision against the previous one (MIP 3.3) with the slip attribution, plus the
// newest saved half-step (MIP 3.4) and TIA (MIP 3.6/3.7) runs. null without a previous revision (nothing to compare).
// saved: { halfStep (halfstep-analysis record) | null, tia (tia-analysis record) | null }
// windows: [{ label, pair, dF }] consecutive update windows (Forensics › Windows), oldest first, or null.
// eot: the version's contract / EoT register (Forensics › EoT register) or null; printed as saved, never computed here.
export function forensicHtml(project: any, meta: any, F: any, st: any, { halfStep = null, tia = null, windows = null, eot = null, block = null }: Record<string, any> = {}): string | null {
  if (!F.attr) return null;
  const moved = project.activities.map((a: any) => ({ a, d: F.slipOf(a.id) })).filter((x: any) => x.d).sort((x: any, y: any) => y.d - x.d);
  const sg = (v: number | null | undefined) => (v == null ? '—' : (v > 0 ? '+' : '') + v);
  let body = `<h1>Forensic package · ${esc(meta.name || '')}</h1>`
    + reportMetrics([['Finish movement · wd', sg(F.slipWd)], ['Activities moved', moved.length], ['Current finish', F.finish]])
    + reportBars(moved.slice().sort((a: any, b: any) => Math.abs(b.d) - Math.abs(a.d)).map(({ a, d }: any) => ({ label: a.id + ' ' + a.name, value: d })), { label: 'Largest activity movements', caption: 'Finish movement since prior revision · working days on the current default calendar.', signed: true, adverse: 'positive' })
    + `<h2>Diff · MIP 3.3 · ${esc(F.prevLabel)} → ${esc(meta.rev)}</h2><p>The finish moved ${sg(F.slipWd)} wd. Responsibility is not assigned.</p>`
    + table(['ID', 'Activity', 'Finish moved (wd)', 'Added to slip (wd)'], moved.map(({ a, d }: any) => [esc(a.id), esc(a.name), sg(d), sg(F.contribOf(a.id) || 0)]))
    + `<h2>Slip attribution</h2>` + table(['Part', 'wd'], [...(Object.entries(F.attr.byId) as Array<[string, number]>).map(([id, v]) => [esc(id), sg(v)]), ['Logic gaps', sg(F.attr.logicWd)], ['Chain start', sg(F.attr.startWd)], ['Other', sg(F.attr.otherWd)], ['<b>Total</b>', `<b>${sg(F.attr.totalWd)}</b>`]]);
  body += optionFlagsHtml(F.optionFlags, 'Scheduling options · red flags · MIP 3.3');
  body += '<h2>Half-step · MIP 3.4</h2>' + (halfStep && halfStep.rows
    ? table(['ID', 'Activity', 'Progress (wd)', 'Revision (wd)', 'Total (wd)'], halfStep.rows.map((r: any) => [esc(r.id), esc(r.name), sg(r.progress), sg(r.revision), sg(r.total)])) + `<p class="cite">${esc(halfStep.baseline.label)} → ${esc(halfStep.current.label)} · ${esc(halfStep.at)}</p>`
    : '<p>No half-step analysis is saved for this version.</p>');
  body += '<h2>Time impact analysis · MIP 3.6/3.7</h2>' + (tia
    ? `<p>${esc(tia.name)}: ${tia.events.length} event(s), ${sg(tia.total)} wd to completion (${esc(tia.mode)}).</p>` + table(tia.rows[0].map(esc), tia.rows.slice(1).map((r: any[]) => r.map(esc)))
    : '<p>No time impact analysis is saved for this version.</p>');
  body += '<h2>Update windows · MIP 3.3</h2>' + (windows && windows.length
    ? table(['Window', 'Revisions · data date', 'Finish moved (wd)'], windows.map((w: any) => [esc(w.label), esc(w.pair), sg(w.dF)]))
    : '<p>Only one update window: the diff above is the whole window analysis.</p>');
  body += '<h2>EoT register · F18</h2>' + (eot && eot.milestones && eot.milestones.length
    ? ((rows: any[][]) => table(rows[0].map(esc), rows.slice(1).map(r => r.map(esc))))(eotRows(eot)) + '<p class="cite">Contract dates and awards as entered in the register; LD date = contract date + in-time EoT awarded.</p>'
    : '<p>No contract or EoT register is saved for this version.</p>');
  return page('Forensic package', body, st, null, block);
}
export const forensicIds = (project: any, F: any): string[] => project.activities.filter((a: any) => F.slipOf(a.id)).map((a: any) => a.id);

// T-59-03: the demo's forensic and risk package previews run on fixtures, never on a real project. The previous
// revision is the construction fixture with MEP second fix (A25) and commissioning (A29) 3 days shorter, so the diff
// and slip attribution are real engine output; half-step, TIA, windows and the Monte Carlo result are the Riverside
// fixtures the Forensics and Risk screens show. Every block says it is a demo value.
export function demoPackInputs(E: any, project: any, startDate: string) {
  const prev = structuredClone(project);
  for (const a of prev.activities) if (a.id === 'A25' || a.id === 'A29') a.dur = Math.max(1, a.dur - 3);
  const F = facts(E, project, startDate, { project: prev, label: 'rev 06' });
  const at = HALFSTEP.rows.map((r: any) => { const [id, ...n] = r.name.split(' '); return { id, name: n.join(' ') + ' (' + DEMO_TAG + ')', progress: r.progress, revision: r.revision, total: r.total }; });
  const tia = { name: 'TIA · ' + DEMO_TAG, mode: 'sequential', events: TIA_ROWS, total: TIA_ROWS[TIA_ROWS.length - 1].sum,
    rows: [['Window', 'Event', 'Title', 'Delay (wd)', 'Cumulative (wd)'], ...TIA_ROWS.map((r: any) => [r.w, r.ev, r.title, String(r.d[r.d.length - 1]), String(r.sum)])] };
  const p = (lbl: string) => (DEMO_CONF.rows.find((r: any) => r[0] === lbl) as any)[1].split(' ')[0] + '/2024';
  const sim = { p10: p('P10'), p50: p('P50'), p80: p('P80'), p90: p('P90'), iterations: DEMO_RUN.iterations, seed: DEMO_RUN.seed, cost: null, costRisk: null,
    crit: DEMO_SSI.map(([name, , v]: any) => [(DEMO_ACT_MAP as Record<string, string>)[name.split(' ')[0]], v]).filter(([id]: any, i: number, xs: any[]) => id && xs.findIndex(x => x[0] === id) === i), stamp: { mode: 'pre', rev: 'rev 07 · ' + DEMO_TAG } };
  return { F: F.ok ? F : null, halfStep: { rows: at, baseline: { label: HALFSTEP.A }, current: { label: HALFSTEP.B }, at: HALFSTEP.w + ' · ' + DEMO_TAG }, tia,
    windows: WINDOWS.map((w: any) => ({ label: w.label, pair: w.pair, dF: w.dF })), sim };
}

// Chart → SVG: serialise the first <svg> in a DOM node.
export function svgOf(node: { querySelector: (sel: string) => Element | null } | ParentNode | null | undefined): string | null {
  const svg = node && node.querySelector('svg');
  if (!svg) return null;
  const c = svg.cloneNode(true) as Element; c.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  return new XMLSerializer().serializeToString(c);
}

// ---------- F39 crash to least cost (a proposal; nothing is applied) ----------
// crash: [{ id, maxCutWd, slope }] (slope = cost per wd). Greedy: shorten the cheapest critical activity by 1 wd,
// re-solve, repeat until the finish stops moving or targetWd is reached.
// ponytail: single-activity greedy steps; parallel critical paths need a min-cut step, add when a crash stalls.
export function crashLeastCost(E: any, project: any, crash: any[], targetWd = Infinity) {
  const base = E.solveCPM(project);
  if (!base.ok) return { ok: false as const, error: base.error };
  const left = new Map<string, any>(crash.filter(c => c.maxCutWd > 0 && c.slope != null).map(c => [c.id, { ...c, left: c.maxCutWd }]));
  let p = project, cpm = base, cost = 0;
  const cuts: Record<string, number> = {}, steps: Array<{ id: string; finish: number; cost: number }> = [];
  while (steps.length < targetWd) {
    const cand = [...left.values()].filter(c => c.left > 0 && cpm.TF[c.id] != null && cpm.TF[c.id] <= 0).sort((a, b) => a.slope - b.slope);
    let moved = false;
    for (const c of cand) {
      const q = { ...p, activities: p.activities.map((a: any) => (a.id === c.id ? { ...a, dur: a.dur - 1, remain: a.remain != null ? Math.max(0, a.remain - 1) : a.remain } : a)) };
      const n = E.solveCPM(q);
      if (!n.ok || n.makespan >= cpm.makespan) continue;
      p = q; cpm = n; c.left--; cost += c.slope; cuts[c.id] = (cuts[c.id] || 0) + 1;
      steps.push({ id: c.id, finish: n.makespan, cost }); moved = true; break;
    }
    if (!moved) break;
  }
  return {
    ok: true as const, before: base.makespan, after: cpm.makespan, cost, steps,
    cuts: Object.entries(cuts).map(([id, wd]) => ({ id, name: (project.activities.find((a: any) => a.id === id) || {}).name, wd })),
    project: p,
  };
}

// One report of the pack as a file. x = { project, meta, F, sim, nar, rows, st, recipient, block(ids) → source block,
// halfStep, tia, base (file name stem), logo (data URL) }. → { report, ok: true, name, type, data } or
// { report, ok: false, code: 'needs-prev' | 'needs-sim' | 'unsolved', error } — nothing is written either way.
export const REPORT_ERRORS: Record<string, string> = { 'needs-prev': 'Needs a second revision to compare', 'needs-sim': 'Run a Monte Carlo simulation first', unsolved: 'The schedule does not solve' };
// Reports that quote LD money or dates name the LD rates left out as drafts (no exhibit, clause and page), x.ldDrafts = [{ id, missing }].
const LD_REPORTS = ['exec', 'risk', 'forensic', 'qualityrisk'];
// x.template (cover.js resolveTemplate) puts the cover page in front of every HTML report of the pack: logo, project, revision,
// data date, recipient, generated date, author and the accent colour; without it a report starts as before.
const coverFor = (key: string, x: any, studio?: StudioDraft) => (x.template && studio?.cover !== false ? { title: studio?.title.trim() || (PACKS.find(p => p.key === key) || { name: key }).name, project: x.meta && x.meta.name, revision: x.meta && x.meta.rev, dataDate: x.meta && x.meta.dataDate,
  recipient: x.recipient || x.template.recipient, generated: x.st && x.st.generated, author: studio?.author.trim() || x.st?.author, version: x.st && x.st.version, client: x.template.client, accent: x.template.accent, logo: x.logo || x.template.logo, coverNote: x.template.coverNote, demo: !!(x.st && x.st.demo) } : null);
export function buildReport(key: string, x: any) {
  const fail = (code: string) => ({ report: key, ok: false as const, code, error: REPORT_ERRORS[code] });
  if (!x.F) return fail('unsolved');
  const note = LD_REPORTS.includes(key) ? ldDraftLines(x.ldDrafts).map((l: string) => `<p class="fail" data-ld-drafts>${esc(l)}</p>`).join('') : '';
  const studio: StudioDraft | undefined = x.studioDocs?.[key];
  if (key === 'schedule' && studio?.from && studio.to && studio.from > studio.to)
    return { report: key, ok: false as const, code: 'invalid-period', error: 'End date must be on or after the start date.' };
  if (x.studioDocs) {
    const recipient = studio?.recipient ?? '';
    const template = x.template && Array.isArray(x.coverTemplates) ? resolveTemplate(x.coverTemplates, recipient) : x.template;
    x = { ...x, recipient, logo: studio?.logo || null, template };
  }
  const cv = coverFor(key, x, studio);
  const authored = !studio && typeof x.notes?.[key] === 'string' ? x.notes[key].trim() : '';
  const commentary = authored ? `<section class="pub-note" data-report-commentary><h2>Author’s notes</h2><p style="white-space:pre-wrap">${esc(authored)}</p></section>` : '';
  const addCommentary = (markup: string) => commentary ? markup.replace('</body>', () => commentary + '</body>') : markup;
  const finish = (markup: string) => withCover(composeStudioHtml(addCommentary(markup), studio), cv);
  const html = (h: string, suffix: string) => {
    const logo = x.logo && !cv ? `<img src="${esc(x.logo)}" alt="" style="max-height:48px">` : '';
    return { report: key, ok: true as const, name: x.base + suffix, type: 'text/html', data: finish(logo || note ? h.replace('<body>', '<body>' + logo + note) : h) };
  };
  const opt = { ld: x.F.ld, optionFlags: x.F.optionFlags, F: x.F, sim: x.sim };
  const planning = planningReport(key, x);
  if (planning) return html(page(planning.title, `<h1>${esc(planning.title)}</h1>` + planning.html, x.st, x.recipient, x.block(planning.ids)), `-${key}.html`);
  if (key === 'exec') return html(execHtml(x.nar, x.rows, x.st, x.recipient, x.block(x.rows.map((r: any) => r.id)), opt), '-summary.html');
  if (key === 'schedule') return { report: key, ok: true as const, name: x.base + '-schedule.html', type: 'text/html', data: finish(scheduleHtml({ project: x.project, meta: x.meta, F: x.F, st: x.st, layout: x.layout, logo: x.logo, studio })) };
  if (key === 'lookahead' || key === 'milestones' || key === 'variance' || key === 'critical' || key === 'progress' || key === 'wbs-summary') {
    const source = x.block(x.project.activities.map((a: any) => a.id));
    return html(buildCoreReportHtml(key, { project: x.project, meta: x.meta, cpm: x.F.cpm, st: x.st, recipient: x.recipient, nearCriticalDays: x.nearCriticalDays, lookaheadDays: studio?.period, source: source ? sourceHtml(source) : '' }), `-${key}.html`);
  }
  if (key === 'workbook') return { report: key, ok: true as const, name: x.base + '-workbook.xlsx', type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', data: workbook(x.project, x.F, x.st, x.block(x.project.activities.map((a: any) => a.id))) };
  if (key === 'dcma') return html(dcmaHtml(x.project, x.F, x.st, x.block(dcmaIds(x.F))), '-dcma.html');
  if (key === 'risk') return x.sim ? html(riskHtml(x.project, x.meta, x.sim, x.st, x.block(x.sim.crit.map((c: any) => c[0])))!, '-risk.html') : fail('needs-sim');
  if (key === 'qualityrisk') return html(qualityRiskHtml(x), '-quality-risk.html');
  if (key === 'forensic') return x.F.attr ? html(forensicHtml(x.project, x.meta, x.F, x.st, { halfStep: x.halfStep, tia: x.tia, windows: x.windows, eot: x.eot, block: x.block(forensicIds(x.project, x.F)) })!, '-forensic.html') : fail('needs-prev');
  return { report: key, ok: false as const, code: 'unknown', error: 'Unknown report ' + key };
}
