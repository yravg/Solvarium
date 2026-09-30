// F37 report pack, F38 cited narrative + activity trace, F39 crash-to-least-cost proposal.
// Plain JS over engine output: screens and the agent tools call the same functions.
// Every sentence carries a cite "<module> · <revision>"; nothing here writes to the project.
import { runHealth, dcmaHealthScore, dcmaSummary, buildHealthReportMd } from '../../agent/dcma.js';
import { writeXlsx } from '../forensics/xlsx.js';
import { CATEGORIES, isoAdd, dmy } from './portfolio.js';
import { fmtDmyHm } from './plan.js';
import { loopBlock, runGuards, logicIntegrityMd } from '../quality/integrity.js';
import { sourceHtml, sourceRows } from './manifest.js';
import { costSummary, jcl } from '../risk/jcl.js';
import { DEMO_TAG } from './demoInputs.js';
import { HALFSTEP, TIA_ROWS, WINDOWS } from '../forensics/demo.js';
import { eotRows } from '../forensics/eot.js';
import { ldDraftLines } from '../risk/exposure.js';
import { scheduleHtml } from './layout.js';
import { DEMO_RUN, DEMO_CONF, DEMO_SSI, DEMO_ACT_MAP } from '../risk/demo.js';

export const VERSION = 'SchedMate 1.1.0'; // keep equal to package.json "version" (test-analysis-reports checks it)
export const PACKS = [
  { key: 'exec', name: 'Executive summary', fmt: 'PDF · HTML', desc: '2 pages · score, slip, P80, top drivers' },
  { key: 'schedule', name: 'Schedule report', fmt: 'PDF · HTML', desc: 'DWTS P6 layout · activity table with bars' },
  { key: 'workbook', name: 'Scheduler workbook', fmt: 'XLSX', desc: 'one sheet per category, activity lists' },
  { key: 'dcma', name: 'DCMA report', fmt: 'PDF · HTML', desc: '14 checks with offending activity IDs' },
  { key: 'forensic', name: 'Forensic package', fmt: 'PDF', desc: 'diff · windows · half-step · TIA, MIP labels' },
  { key: 'risk', name: 'Risk package', fmt: 'PDF', desc: 'P-dates, curves, tornados, register' },
];

// Footer stamp printed on every page.
// demo: the open project is the demo, so every generated input is tagged "demo value" in the footer.
export function stamp(meta, parity, now = Date.now(), demo = false) {
  const ok = parity && parity.state === 'passed';
  return {
    revision: meta.rev + ' · ' + meta.name, rev: meta.rev, dataDate: meta.dataDate,
    parity: ok ? 'passed · ' + (parity.mismatches || 0) + ' mismatches' : 'not passed' + (parity && parity.state ? ' · ' + parity.state : ''), parityOk: ok,
    version: VERSION, generated: fmtDmyHm(now), demo: !!demo,
  };
}

// ---------- simulation read-outs (result published by the Risk area into an.risk.result) ----------
const pctOf = (arr, q) => { const s = Array.from(arr).sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.max(0, Math.ceil(q * s.length) - 1))]; };
// budget: deterministic cost (Risk · Cost risk uses the same); costRisk holds cost P-values, contingency
// (P80 cost − budget) and the joint confidence of finishing by the P80 date within budget, all from this run.
export function simFacts(res, startDate, budget = null) {
  if (!res || !res.ok || !res.finish || !res.finish[0]) return null;
  const f = res.finish[0];
  const day = (t) => dmy(isoAdd(startDate, Math.max(0, t - 1)));
  const crit = Object.entries(res.crit || {}).sort((a, b) => b[1] - a[1]);
  const cost = res.hasCost && res.durStats ? Object.fromEntries(res.durStats.filter(d => d.costCorr > 0).map(d => [d.id, d.costCorr])) : null;
  const p80t = pctOf(f, 0.8), cs = costSummary(res, budget);
  const costRisk = cs ? { ...cs, jcl: jcl(res, 0, p80t - 1, budget) } : null;
  return {
    p50: day(pctOf(f, 0.5)), p80: day(p80t), p90: day(pctOf(f, 0.9)), p80t,
    iterations: res.iterations, seed: res.seed, crit, cost, costRisk, stamp: res.stamp || {},
  };
}

// Exposure share per activity: its Monte Carlo criticality as a share of all criticality, averaged with its share
// of the positive duration-to-cost correlation when the run carried cost. Shares over all activities sum to 1.
// → { basis: 'Monte Carlo' | 'Monte Carlo + cost', of(id) → 0–1 | null }; null without a simulation.
export function exposureShare(sim) {
  if (!sim) return null;
  const critSum = sim.crit.reduce((s, [, v]) => s + v, 0);
  const crit = Object.fromEntries(sim.crit);
  const costSum = sim.cost ? Object.values(sim.cost).reduce((s, v) => s + v, 0) : 0;
  const withCost = costSum > 0;
  return {
    basis: withCost ? 'Monte Carlo + cost' : 'Monte Carlo',
    of(id) {
      const c = critSum ? (crit[id] || 0) / critSum : null, k = withCost ? (sim.cost[id] || 0) / costSum : null;
      return c == null ? k : k == null ? c : (c + k) / 2;
    },
  };
}

// ---------- facts of the open revision ----------
export function facts(E, project, startDate, prev) {
  const lb = loopBlock(project);
  if (lb) return { ok: false, error: lb.text + '; break the loop before exporting', blocked: lb };
  const cpm = E.solveCPM(project);
  if (!cpm.ok) return { ok: false, error: cpm.error };
  const findings = runHealth(project, cpm);
  const cal = project.calendars[project.defaultCal] || Object.values(project.calendars)[0];
  const wd = (a, b) => (E.wdBetween ? E.wdBetween(cal, Math.min(a, b), Math.max(a, b)) * Math.sign(b - a) : b - a);
  let prevCpm = null;
  if (prev && prev.project) { const c = E.solveCPM(prev.project); if (c.ok) prevCpm = c; }
  const failedBy = {};
  for (const f of findings) if (f.status !== 'pass') for (const id of f.ids || []) (failedBy[id] = failedBy[id] || []).push(f);
  const slipOf = (id) => (prevCpm && prevCpm.EF[id] != null && cpm.EF[id] != null ? wd(prevCpm.EF[id], cpm.EF[id]) : null);
  const attr = prevCpm ? slipAttribution(project, cpm, prevCpm, wd) : null;
  const contribOf = (id) => (attr ? attr.byId[id] || 0 : null);
  return {
    ok: true, cpm, findings, sum: dcmaSummary(findings), score: dcmaHealthScore(findings),
    finish: dmy(isoAdd(startDate, Math.max(0, cpm.makespan - 1))), finishT: cpm.makespan,
    slipWd: prevCpm ? wd(prevCpm.makespan, cpm.makespan) : null, prevLabel: prev ? prev.label : null,
    failedBy, slipOf, cal, attr, contribOf,
  };
}

// Slip attribution between two updates. Walks the current driving chain back from the finish; each activity on it
// gets the working days it added itself (finish movement minus start movement). Link gaps go to logicWd, the chain
// start's movement to startWd and any residue (a different finisher last time) to otherWd, so
// sum(byId) + logicWd + startWd + otherWd === totalWd exactly. Responsibility is not assigned.
// ponytail: driving predecessor = the one with the latest implied start (ES for S*, EF for F*, + lag); ties by order.
export function slipAttribution(project, cpm, prevCpm, wd) {
  const map = new Map(project.activities.map(a => [a.id, a]));
  const live = project.activities.filter(a => cpm.EF[a.id] != null && a.status !== 'Complete');
  const end = (live.length ? live : project.activities).reduce((m, a) => (cpm.EF[a.id] > (m ? cpm.EF[m.id] : -Infinity) ? a : m), null);
  const chain = [];
  for (let cur = end, guard = 0; cur && guard++ <= project.activities.length; ) {
    chain.unshift(cur.id);
    let best = null, bestT = -Infinity;
    for (const p of cur.preds || []) {
      if (cpm.EF[p.id] == null || chain.includes(p.id)) continue;
      const t = ((p.type || 'FS')[0] === 'S' ? cpm.ES[p.id] : cpm.EF[p.id]) + (p.lag || 0);
      if (t > bestT) { bestT = t; best = map.get(p.id); }
    }
    cur = best;
  }
  const byId = {}, mv = {};
  let prevAnchor = null;
  for (const id of chain) {
    const pes = prevCpm.ES[id] ?? prevAnchor ?? cpm.ES[id], pef = prevCpm.EF[id] ?? prevAnchor ?? cpm.ES[id];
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
export function traced(project, F, sim, top = 3) {
  const ex = exposureShare(sim);
  const share = (id) => (ex ? ex.of(id) : null);
  return project.activities.filter(a => a.status !== 'Complete' && a.dur > 0).map(a => ({
    id: a.id, name: a.name, checks: (F.failedBy[a.id] || []).length, slipWd: F.slipOf(a.id), contribWd: F.contribOf ? F.contribOf(a.id) : null, share: share(a.id),
    critical: F.cpm.TF[a.id] != null && F.cpm.TF[a.id] <= 0,
  })).map(r => ({ ...r, rank: r.checks * 2 + Math.max(0, r.contribWd || 0) + (r.share || 0) * 10 + (r.critical ? 1 : 0) }))
    .sort((x, y) => y.rank - x.rank).slice(0, top);
}

// Cited narrative. Each line { text, cite }. Sections: Quality, Progress and slip, Risk, Benchmark.
// collected: collectFindings() output — each module's saved result adds its lines to its section (a saved
// Monte Carlo run stands in for the risk lines only when no live simulation is open).
export function narrative(project, meta, F, sim, collected) {
  const rev = meta.rev;
  const fails = F.findings.filter(f => f.status === 'fail'), warns = F.findings.filter(f => f.status === 'warn');
  const q = [{ text: `Schedule quality scores ${F.score}: ${F.sum.pass} of ${F.findings.length} DCMA checks pass, ${F.sum.warn} warn, ${F.sum.fail} fail.`, cite: 'Quality · ' + rev }];
  for (const f of [...fails, ...warns].slice(0, 2)) q.push({ text: `${f.title}: ${f.message}${f.ids && f.ids.length ? ' (' + f.ids.slice(0, 3).join(', ') + (f.ids.length > 3 ? ' and ' + (f.ids.length - 3) + ' more' : '') + ')' : ''}.`.replace(/\.\.$/, '.'), cite: 'DCMA · ' + rev });
  const p = [{ text: `The forecast finish is ${F.finish} 17:00.`, cite: 'CPM · ' + rev }];
  if (F.slipWd != null) p.push({ text: `Since ${F.prevLabel} the finish moved ${F.slipWd > 0 ? '+' : ''}${F.slipWd} wd; responsibility is not assigned.`, cite: 'Compare · ' + F.prevLabel + '→' + rev.replace(/^rev /, '') });
  if (F.attr && F.slipWd) {
    const top = Object.entries(F.attr.byId).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 3);
    if (top.length) p.push({ text: `Of that, ${top.map(([id, v]) => `${id} added +${v} wd`).join(', ')} on the driving path.`, cite: 'Slip attribution · ' + F.prevLabel + '→' + rev.replace(/^rev /, '') });
  }
  else p.push({ text: 'No earlier revision is saved, so slip is not measured.', cite: 'Compare · ' + rev });
  const r = sim
    ? [{ text: `The P80 finish is ${sim.p80} (P50 ${sim.p50}, P90 ${sim.p90}) from ${sim.iterations.toLocaleString('en-GB')} iterations, seed ${sim.seed}.`, cite: 'Risk · ' + rev },
      ...(sim.crit.length ? [{ text: `${sim.crit.slice(0, 3).map(([id]) => id + ' ' + ((project.activities.find(a => a.id === id) || {}).name || '')).join(', ')} rank highest by criticality.`, cite: 'Risk · ' + rev }] : []),
      ...exposureLine(project, sim, rev)]
    : [{ text: 'No simulation has run on this revision; P-dates are not reported.', cite: 'Risk · not run' }];
  const b = [{ text: 'No benchmark set is loaded for this project.', cite: 'Benchmark · not run' }];
  return {
    title: `${meta.name} · update ${rev}, data date ${meta.dataDate}`,
    sections: withCollected([{ label: 'Quality', lines: q }, { label: 'Progress and slip', lines: p }, { label: 'Risk', lines: r }, { label: 'Benchmark', lines: b }], collected, !!sim),
  };
}

function withCollected(sections, collected, liveSim) {
  if (!collected) return sections;
  for (const f of collected.found) {
    const s = sections.find(x => x.label === f.section);
    if (!s || (f.module === 'Monte Carlo' && liveSim)) continue;
    if (f.module === 'Monte Carlo') s.lines = s.lines.filter(l => l.cite !== 'Risk · not run');
    s.lines.push(...f.lines);
  }
  return sections;
}

function exposureLine(project, sim, rev) {
  const ex = exposureShare(sim);
  const top = project.activities.map(a => [a.id, ex.of(a.id)]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 3);
  return top.length ? [{ text: `${top.map(([id, v]) => `${id} carries ${Math.round(v * 100)}%`).join(', ')} of the exposure.`, cite: 'Exposure · ' + ex.basis + ' · ' + rev }] : [];
}

// One activity's trace: what quality, delay and risk say about it.
export function trace(project, meta, F, sim, id) {
  const a = project.activities.find(x => x.id === id);
  if (!a) return null;
  const fs = F.failedBy[id] || [];
  const slip = F.slipOf(id);
  const critIdx = sim ? (sim.crit.find(c => c[0] === id) || [0, 0])[1] : null;
  const rank = sim ? sim.crit.findIndex(c => c[0] === id) + 1 : 0;
  const t = traced(project, F, sim, project.activities.length).find(r => r.id === id);
  return {
    id, name: a.name, checks: fs.length, slipWd: slip, contribWd: F.contribOf ? F.contribOf(id) : null, projSlipWd: F.slipWd, share: t ? t.share : null,
    lines: [
      { label: 'Quality', text: fs.length ? fs.map(f => f.title).join(' · ') : 'No DCMA check flags this activity', cite: 'DCMA · ' + meta.rev },
      { label: 'Delay', text: `Finish ${dmy(isoAdd(meta.startDate, Math.max(0, F.cpm.EF[id] - 1)))} · total float ${F.cpm.TF[id]} d${slip != null ? ' · moved ' + (slip > 0 ? '+' : '') + slip + ' wd since ' + F.prevLabel : ''}${F.attr ? ' · added ' + (F.contribOf(id) > 0 ? '+' : '') + F.contribOf(id) + ' wd to the slip' : ''} · responsibility not assigned`, cite: 'CPM · ' + meta.rev },
      { label: 'Risk', text: sim ? `Criticality index ${critIdx.toFixed(2)}${rank ? ' · rank ' + rank + ' of ' + sim.crit.length : ''}${t && t.share != null ? ' · exposure share ' + Math.round(t.share * 100) + '% (' + exposureShare(sim).basis + ')' : ''}` : 'Simulation not run', cite: sim ? `Risk · ${sim.iterations.toLocaleString('en-GB')} it · seed ${sim.seed} · ${meta.rev}` : 'Risk · not run' },
    ],
  };
}

// ---------- exports ----------
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const demoMark = (st) => (st.demo ? ' · ' + DEMO_TAG : '');
const footerText = (st) => `${st.rev} · DD ${st.dataDate} · parity ${st.parity} · ${st.version} · generated ${st.generated}${st.demo ? ' · ' + DEMO_TAG : ''}`;
const footerHtml = (st) => `<footer>${esc(footerText(st))}</footer>`;
const cssStr = (s) => '"' + String(s ?? '').replace(/[\\"]/g, '\\$&').replace(/[<\n]/g, c => (c === '<' ? '\\3C ' : '\\A ')) + '"';
// A table whose first row is all headers gets a thead so the head repeats on every printed page.
const withHeads = (html) => html.replace(/<table>(<tr>(?:<th>[^<]*<\/th>)+<\/tr>)/g, '<table><thead>$1</thead>');
// PDF-ready page (print to PDF): A4 margins, repeated table heads, rows kept whole, the revision / data date / parity line and
// "Page n of m" in the page margin on every page; the source block (manifest.js) opens page one.
const page = (title, body, st, recipient, block) => `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
@page{size:A4;margin:16mm 14mm 20mm;@bottom-left{content:${cssStr(footerText(st))};font:8px monospace;color:#5C6B60;width:78%;text-align:left}@bottom-right{content:"Page " counter(page) " of " counter(pages);font:8px monospace;color:#5C6B60;width:22%;text-align:right}}body{font:13px/1.55 system-ui,sans-serif;color:#16261F;max-width:760px;margin:24px auto;padding:0 16px}h1{font-size:20px}h2{font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#14332C;margin:18px 0 4px;break-after:avoid}p{orphans:3;widows:3}h1,h2{break-inside:avoid}
.cite{font:10px monospace;border:1px solid #D8CDB8;border-radius:4px;padding:0 5px;margin-left:4px;color:#5C6B60;white-space:nowrap}table{border-collapse:collapse;width:100%;font-size:12px}td,th{border-bottom:1px solid #EAE0CC;padding:3px 6px;text-align:left;vertical-align:top}
thead{display:table-header-group}tr{break-inside:avoid}table.source{width:auto;margin:0 0 14px;font:11px monospace;background:#F6F0E2}table.source th{color:#5C6B60;font-weight:500;padding-right:14px}
.pass{color:#2F6B4F}.warn{color:#9A6A12}.fail{color:#B4451F}footer{margin-top:24px;border-top:2px solid #14332C;padding-top:6px;font:10px monospace;color:#5C6B60}@media print{body{margin:0;max-width:none;-webkit-print-color-adjust:exact;print-color-adjust:exact}footer{display:none}}</style></head><body>
${recipient ? `<p style="color:#8A8264">For: ${esc(recipient)}</p>` : ''}${block ? sourceHtml(block) : ''}${withHeads(body)}${footerHtml(st)}</body></html>`;
const table = (head, rows) => `<table><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

export function execHtml(nar, rows, st, recipient, block) {
  const body = `<h1>${esc(nar.title)}</h1>` + nar.sections.map(s => `<h2>${esc(s.label)}</h2><p>${s.lines.map(l => `${esc(l.text)}<span class="cite">${esc(l.cite)}</span>`).join(' ')}</p>`).join('')
    + `<h2>Activities driving quality, delay and exposure</h2><table><tr><th>ID</th><th>Activity</th><th>Checks failed</th><th>Days to slip</th><th>Share</th></tr>${rows.map(r => `<tr><td>${esc(r.id)}</td><td>${esc(r.name)}</td><td>${r.checks}</td><td>${(r.contribWd ?? r.slipWd) == null ? '—' : (r.contribWd ?? r.slipWd) + ' wd'}</td><td>${r.share == null ? 'not run' : Math.round(r.share * 100) + '%'}</td></tr>`).join('')}</table>`;
  return page(nar.title, body, st, recipient, block);
}
export function dcmaMd(project, F, st) {
  return buildHealthReportMd(project, F.cpm, F.findings) + '\n' + logicIntegrityMd(runGuards(project)) + `\n---\n${st.rev} · DD ${st.dataDate} · parity ${st.parity} · ${st.version} · generated ${st.generated}${demoMark(st)}\n`;
}
// block (optional): the source block, which then opens the first sheet.
export function workbook(project, F, st, block = null) {
  const byId = new Map(F.findings.map(f => [f.id, f]));
  const facts = [['Score', F.score], ['Pass', F.sum.pass], ['Warn', F.sum.warn], ['Fail', F.sum.fail], ['Version', st.version]];
  const sheets = [{ name: 'Summary', rows: block ? [...sourceRows(block), ...facts] : [['Project', project.name || ''], ['Revision', st.rev], ['Data date', st.dataDate], ['Parity', st.parity], ...facts, ['Generated', st.generated], ...(st.demo ? [['Inputs', DEMO_TAG]] : [])] }];
  for (const [cat, ids] of Object.entries(CATEGORIES)) {
    const rows = [['Check', 'Status', 'Metric', 'Threshold', 'Message', 'Activity IDs']];
    for (const id of ids) { const f = byId.get(id); if (f) rows.push([f.title, f.status, f.metric ?? '', f.threshold ?? '', f.message, (f.ids || []).join(' ')]); }
    sheets.push({ name: cat[0].toUpperCase() + cat.slice(1), rows });
  }
  sheets.push({ name: 'Activities', rows: [['ID', 'Name', 'WBS', 'Duration', 'Status', 'ES', 'EF', 'Total float', 'Checks failed'],
    ...project.activities.map(a => [a.id, a.name, a.wbs || '', a.dur, a.status || '', F.cpm.ES[a.id] ?? '', F.cpm.EF[a.id] ?? '', F.cpm.TF[a.id] ?? '', (F.failedBy[a.id] || []).map(f => f.title).join(' · ')])] });
  return writeXlsx(sheets);
}
export function riskHtml(project, meta, sim, st, block) {
  if (!sim) return null;
  const body = `<h1>Risk package · ${esc(meta.name)}</h1><h2>P-dates</h2><table><tr><th>P50</th><th>P80</th><th>P90</th><th>Iterations</th><th>Seed</th></tr><tr><td>${sim.p50}</td><td>${sim.p80}</td><td>${sim.p90}</td><td>${sim.iterations}</td><td>${sim.seed}</td></tr></table>`
    + `<h2>Criticality</h2><table><tr><th>ID</th><th>Activity</th><th>Index</th></tr>${sim.crit.slice(0, 15).map(([id, v]) => `<tr><td>${esc(id)}</td><td>${esc((project.activities.find(a => a.id === id) || {}).name)}</td><td>${v.toFixed(2)}</td></tr>`).join('')}</table>`;
  const c = sim.costRisk, n = (v) => (v == null ? '—' : v.toFixed(1)), s = sim.stamp || {};
  const costPart = c ? '<h2>Cost risk</h2>' + table(['P50 cost', 'P80 cost', 'P90 cost', 'Budget', 'Contingency (P80 − budget)', 'P(cost ≤ budget)', 'Joint confidence (P80 date, budget)'],
    [[n(c.p50), n(c.p80), n(c.p90), n(c.budget), n(c.contingency), c.pBudget == null ? '—' : Math.round(c.pBudget * 100) + '%', c.jcl == null ? '—' : Math.round(c.jcl * 100) + '%']]) : '<h2>Cost risk</h2><p>This run carried no cost model.</p>';
  const run = `<p class="cite">Run: ${esc(sim.iterations)} iterations · seed ${esc(sim.seed)} · ${esc(s.mode === 'post' ? 'post-mitigation' : 'pre-mitigation')}${s.rev ? ' · ' + esc(s.rev) : ''}${s.sched ? ' · schedule ' + esc(s.sched) : ''}${s.at ? ' · ' + esc(s.at) : ''}</p>`;
  return page('Risk package', body + costPart + run, st, null, block);
}

// DCMA report as a printable page: score, pass/warn/fail counts and each check with its offending activity IDs.
export function dcmaHtml(project, F, st, block) {
  const body = `<h1>DCMA report · ${esc(project.name || '')}</h1>`
    + table(['Score', 'Pass', 'Warn', 'Fail'], [[F.score, F.sum.pass, F.sum.warn, F.sum.fail]])
    + '<h2>Checks</h2>' + table(['Check', 'Status', 'Metric', 'Threshold', 'Detail', 'Activity IDs'], F.findings.map(f => [esc(f.title), `<b class="${esc(f.status)}">${esc(f.status.toUpperCase())}</b>`, esc(f.metric ?? ''), esc(f.threshold ?? ''), esc(f.message), esc((f.ids || []).join(' '))]));
  return page('DCMA report', body, st, null, block);
}
export const dcmaIds = (F) => [...new Set(F.findings.filter(f => f.status !== 'pass').flatMap(f => f.ids || []))];

// Forensic package: diff of the open revision against the previous one (MIP 3.3) with the slip attribution, plus the
// newest saved half-step (MIP 3.4) and TIA (MIP 3.6/3.7) runs. null without a previous revision (nothing to compare).
// saved: { halfStep (halfstep-analysis record) | null, tia (tia-analysis record) | null }
// windows: [{ label, pair, dF }] consecutive update windows (Forensics › Windows), oldest first, or null.
// eot: the version's contract / EoT register (Forensics › EoT register) or null; printed as saved, never computed here.
export function forensicHtml(project, meta, F, st, { halfStep = null, tia = null, windows = null, eot = null, block = null } = {}) {
  if (!F.attr) return null;
  const moved = project.activities.map(a => ({ a, d: F.slipOf(a.id) })).filter(x => x.d).sort((x, y) => y.d - x.d);
  const sg = (v) => (v == null ? '—' : (v > 0 ? '+' : '') + v);
  let body = `<h1>Forensic package · ${esc(meta.name || '')}</h1>`
    + `<h2>Diff · MIP 3.3 · ${esc(F.prevLabel)} → ${esc(meta.rev)}</h2><p>The finish moved ${sg(F.slipWd)} wd. Responsibility is not assigned.</p>`
    + table(['ID', 'Activity', 'Finish moved (wd)', 'Added to slip (wd)'], moved.map(({ a, d }) => [esc(a.id), esc(a.name), sg(d), sg(F.contribOf(a.id) || 0)]))
    + `<h2>Slip attribution</h2>` + table(['Part', 'wd'], [...Object.entries(F.attr.byId).map(([id, v]) => [esc(id), sg(v)]), ['Logic gaps', sg(F.attr.logicWd)], ['Chain start', sg(F.attr.startWd)], ['Other', sg(F.attr.otherWd)], ['<b>Total</b>', `<b>${sg(F.attr.totalWd)}</b>`]]);
  body += '<h2>Half-step · MIP 3.4</h2>' + (halfStep && halfStep.rows
    ? table(['ID', 'Activity', 'Progress (wd)', 'Revision (wd)', 'Total (wd)'], halfStep.rows.map(r => [esc(r.id), esc(r.name), sg(r.progress), sg(r.revision), sg(r.total)])) + `<p class="cite">${esc(halfStep.baseline.label)} → ${esc(halfStep.current.label)} · ${esc(halfStep.at)}</p>`
    : '<p>No half-step analysis is saved for this version.</p>');
  body += '<h2>Time impact analysis · MIP 3.6/3.7</h2>' + (tia
    ? `<p>${esc(tia.name)}: ${tia.events.length} event(s), ${sg(tia.total)} wd to completion (${esc(tia.mode)}).</p>` + table(tia.rows[0].map(esc), tia.rows.slice(1).map(r => r.map(esc)))
    : '<p>No time impact analysis is saved for this version.</p>');
  body += '<h2>Update windows · MIP 3.4</h2>' + (windows && windows.length
    ? table(['Window', 'Revisions · data date', 'Finish moved (wd)'], windows.map(w => [esc(w.label), esc(w.pair), sg(w.dF)]))
    : '<p>Only one update window: the diff above is the whole window analysis.</p>');
  body += '<h2>EoT register · F18</h2>' + (eot && eot.milestones && eot.milestones.length
    ? (rows => table(rows[0].map(esc), rows.slice(1).map(r => r.map(esc))))(eotRows(eot)) + '<p class="cite">Contract dates and awards as entered in the register; LD date = contract date + in-time EoT awarded.</p>'
    : '<p>No contract or EoT register is saved for this version.</p>');
  return page('Forensic package', body, st, null, block);
}
export const forensicIds = (project, F) => project.activities.filter(a => F.slipOf(a.id)).map(a => a.id);

// T-59-03: the demo's forensic and risk package previews run on fixtures, never on a real project. The previous
// revision is the construction fixture with MEP second fix (A25) and commissioning (A29) 3 days shorter, so the diff
// and slip attribution are real engine output; half-step, TIA, windows and the Monte Carlo result are the Riverside
// fixtures the Forensics and Risk screens show. Every block says it is a demo value.
export function demoPackInputs(E, project, startDate) {
  const prev = structuredClone(project);
  for (const a of prev.activities) if (a.id === 'A25' || a.id === 'A29') a.dur = Math.max(1, a.dur - 3);
  const F = facts(E, project, startDate, { project: prev, label: 'rev 06' });
  const at = HALFSTEP.rows.map(r => { const [id, ...n] = r.name.split(' '); return { id, name: n.join(' ') + ' (' + DEMO_TAG + ')', progress: r.progress, revision: r.revision, total: r.total }; });
  const tia = { name: 'TIA · ' + DEMO_TAG, mode: 'sequential', events: TIA_ROWS, total: TIA_ROWS[TIA_ROWS.length - 1].sum,
    rows: [['Window', 'Event', 'Title', 'Delay (wd)', 'Cumulative (wd)'], ...TIA_ROWS.map(r => [r.w, r.ev, r.title, String(r.d[r.d.length - 1]), String(r.sum)])] };
  const p = (lbl) => DEMO_CONF.rows.find(r => r[0] === lbl)[1].split(' ')[0] + '/2024';
  const sim = { p50: p('P50'), p80: p('P80'), p90: p('P90'), iterations: DEMO_RUN.iterations, seed: DEMO_RUN.seed, cost: null, costRisk: null,
    crit: DEMO_SSI.map(([name, , v]) => [DEMO_ACT_MAP[name.split(' ')[0]], v]).filter(([id], i, xs) => id && xs.findIndex(x => x[0] === id) === i), stamp: { mode: 'pre', rev: 'rev 07 · ' + DEMO_TAG } };
  return { F: F.ok ? F : null, halfStep: { rows: at, baseline: { label: HALFSTEP.A }, current: { label: HALFSTEP.B }, at: HALFSTEP.w + ' · ' + DEMO_TAG }, tia,
    windows: WINDOWS.map(w => ({ label: w.label, pair: w.pair, dF: w.dF })), sim };
}

// Chart → SVG: serialise the first <svg> in a DOM node.
export function svgOf(node) {
  const svg = node && node.querySelector('svg');
  if (!svg) return null;
  const c = svg.cloneNode(true); c.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  return new XMLSerializer().serializeToString(c);
}

// ---------- F39 crash to least cost (a proposal; nothing is applied) ----------
// crash: [{ id, maxCutWd, slope }] (slope = cost per wd). Greedy: shorten the cheapest critical activity by 1 wd,
// re-solve, repeat until the finish stops moving or targetWd is reached.
// ponytail: single-activity greedy steps; parallel critical paths need a min-cut step, add when a crash stalls.
export function crashLeastCost(E, project, crash, targetWd = Infinity) {
  const base = E.solveCPM(project);
  if (!base.ok) return { ok: false, error: base.error };
  const left = new Map(crash.filter(c => c.maxCutWd > 0 && c.slope != null).map(c => [c.id, { ...c, left: c.maxCutWd }]));
  let p = project, cpm = base, cost = 0;
  const cuts = {}, steps = [];
  while (steps.length < targetWd) {
    const cand = [...left.values()].filter(c => c.left > 0 && cpm.TF[c.id] != null && cpm.TF[c.id] <= 0).sort((a, b) => a.slope - b.slope);
    let moved = false;
    for (const c of cand) {
      const q = { ...p, activities: p.activities.map(a => (a.id === c.id ? { ...a, dur: a.dur - 1, remain: a.remain != null ? Math.max(0, a.remain - 1) : a.remain } : a)) };
      const n = E.solveCPM(q);
      if (!n.ok || n.makespan >= cpm.makespan) continue;
      p = q; cpm = n; c.left--; cost += c.slope; cuts[c.id] = (cuts[c.id] || 0) + 1;
      steps.push({ id: c.id, finish: n.makespan, cost }); moved = true; break;
    }
    if (!moved) break;
  }
  return {
    ok: true, before: base.makespan, after: cpm.makespan, cost, steps,
    cuts: Object.entries(cuts).map(([id, wd]) => ({ id, name: (project.activities.find(a => a.id === id) || {}).name, wd })),
    project: p,
  };
}

// One report of the pack as a file. x = { project, meta, F, sim, nar, rows, st, recipient, block(ids) → source block,
// halfStep, tia, base (file name stem), logo (data URL) }. → { report, ok: true, name, type, data } or
// { report, ok: false, code: 'needs-prev' | 'needs-sim' | 'unsolved', error } — nothing is written either way.
export const REPORT_ERRORS = { 'needs-prev': 'Needs a second revision to compare', 'needs-sim': 'Run a Monte Carlo simulation first', unsolved: 'The schedule does not solve' };
// Reports that quote LD money or dates name the LD rates left out as drafts (no exhibit, clause and page), x.ldDrafts = [{ id, missing }].
const LD_REPORTS = ['exec', 'risk', 'forensic'];
export function buildReport(key, x) {
  const fail = (code) => ({ report: key, ok: false, code, error: REPORT_ERRORS[code] });
  if (!x.F) return fail('unsolved');
  const note = LD_REPORTS.includes(key) ? ldDraftLines(x.ldDrafts).map(l => `<p class="fail" data-ld-drafts>${esc(l)}</p>`).join('') : '';
  const html = (h, suffix) => ({ report: key, ok: true, name: x.base + suffix, type: 'text/html', data: x.logo || note ? h.replace('<body>', '<body>' + (x.logo ? `<img src="${x.logo}" alt="" style="max-height:48px">` : '') + note) : h });
  if (key === 'exec') return html(execHtml(x.nar, x.rows, x.st, x.recipient, x.block(x.rows.map(r => r.id))), '-summary.html');
  if (key === 'schedule') return { report: key, ok: true, name: x.base + '-schedule.html', type: 'text/html', data: scheduleHtml({ project: x.project, meta: x.meta, F: x.F, st: x.st, layout: x.layout, logo: x.logo }) };
  if (key === 'workbook') return { report: key, ok: true, name: x.base + '-workbook.xlsx', type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', data: workbook(x.project, x.F, x.st, x.block(x.project.activities.map(a => a.id))) };
  if (key === 'dcma') return html(dcmaHtml(x.project, x.F, x.st, x.block(dcmaIds(x.F))), '-dcma.html');
  if (key === 'risk') return x.sim ? html(riskHtml(x.project, x.meta, x.sim, x.st, x.block(x.sim.crit.map(c => c[0]))), '-risk.html') : fail('needs-sim');
  if (key === 'forensic') return x.F.attr ? html(forensicHtml(x.project, x.meta, x.F, x.st, { halfStep: x.halfStep, tia: x.tia, windows: x.windows, eot: x.eot, block: x.block(forensicIds(x.project, x.F)) }), '-forensic.html') : fail('needs-prev');
  return { report: key, ok: false, code: 'unknown', error: 'Unknown report ' + key };
}
