// Agentic reporting (PlanLab PRD section 23): audience report templates (RPT-001), the decision-first structure (RPT-002), the visuals of the
// live views embedded in the report (RPT-003) and the stored list of the decision tracker (RPT-006). Pure: nothing here writes; the window
// (workspace/windows/F47Audience.jsx) stores the team's templates and decisions on the project (ext.F47A).
//   template    { id, name, audience: 'pmo' | 'client' | 'board' | 'custom', sections: [key of SECTIONS], rules: { maxLines, hideNotRun, drivers }, builtin }
//   rules       maxLines   statements kept per section (0 = all)
//               hideNotRun leave out the statements of a module that has not run on this revision
//               drivers    rows of the "activities driving quality, delay and exposure" table (0 = no table)
//   statement   { text, cite, status, ids }: cite = "<module> · <revision>" exactly as the cited narrative of pack.js writes it; ids = the activities it rests on
// Every statement carries its basis: `uncited(report)` lists the ones that do not (none, by test), `basisTarget(line)` says where the basis opens.
import { dmy, isoAdd } from './portfolio.js';
import { distributionSvg } from './charts.js';
import { trackDecisions } from './distribution.js';
import { printPage, printTable, escHtml } from '../forensics/print.js';
import { ganttModel, plan as pagePlan, renderPage } from '../../workspace/logic/printModel.js';
import { DEFAULT_SETUP, normalizeSetup } from '../../workspace/logic/printSetup.js';
import { setupOf, lobModel, lobScene, lobSvg } from '../../workspace/logic/lob.js';

export const AUDIENCES = ['pmo', 'client', 'board', 'custom'];
export const SECTIONS = ['decision', 'moved', 'caused', 'quality', 'risk', 'benchmark', 'kpi', 'gantt', 'qsra', 'tl', 'health'];
export const DECISION_FIRST = ['moved', 'caused', 'decision'];
export const VISUALS = ['kpi', 'gantt', 'qsra', 'tl'];
export const LABELS = { decision: 'Decision needed', moved: 'What moved', caused: 'What caused it', quality: 'Quality', risk: 'Risk', benchmark: 'Benchmark', kpi: 'Key figures', gantt: 'Gantt snapshot', qsra: 'QSRA chart', tl: 'Time-location chart', health: 'Health checks' };
const NARRATIVE = { quality: 'Quality', risk: 'Risk', benchmark: 'Benchmark' }; // the section of pack.js narrative() each key prints
export const MAX_DRIVERS = 10;

const tpl = (audience, name, sections, rules) => Object.freeze({ id: 'starter:' + audience, name, audience, builtin: true, sections, rules });
export const STARTERS = Object.freeze([
  tpl('pmo', 'PMO update', ['decision', 'moved', 'caused', 'kpi', 'quality', 'health', 'risk', 'benchmark', 'gantt', 'qsra', 'tl'], { maxLines: 0, hideNotRun: false, drivers: 5 }),
  tpl('client', 'Client report', ['moved', 'caused', 'decision', 'kpi', 'gantt', 'risk'], { maxLines: 3, hideNotRun: true, drivers: 3 }),
  tpl('board', 'Board brief', ['decision', 'moved', 'caused', 'kpi'], { maxLines: 2, hideNotRun: true, drivers: 0 }),
]);

const slug = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
const int = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.floor(Number(v)) || 0));
export const normalizeRules = (r) => ({ maxLines: int(r && r.maxLines, 0, 20), hideNotRun: !!(r && r.hideNotRun), drivers: int(r && r.drivers, 0, MAX_DRIVERS) });
/** the stored list forced into shape: the record is untrusted */
export const normalizeList = (list) => (Array.isArray(list) ? list : []).filter(t => t && typeof t.id === 'string' && !t.id.startsWith('starter:') && slug(t.name) && AUDIENCES.includes(t.audience))
  .map(t => ({ id: t.id, name: String(t.name).trim(), audience: t.audience, builtin: false, sections: [...new Set((t.sections || []).filter(k => SECTIONS.includes(k)))], rules: normalizeRules(t.rules), updatedAt: t.updatedAt || '', updatedBy: t.updatedBy || '' }))
  .filter(t => t.sections.length);

/** Save the team's template: the same name (case-insensitive) replaces. -> { list, template } | { error: 'builtin' | 'name' | 'audience' | 'sections' } */
export function saveAudience(list, t, { by = '', at = new Date().toISOString() } = {}) {
  const x = t || {}, name = String(x.name || '').trim();
  if (typeof x.id === 'string' && x.id.startsWith('starter:')) return { error: 'builtin' };
  if (!slug(name)) return { error: 'name' };
  if (!AUDIENCES.includes(x.audience)) return { error: 'audience' };
  const sections = [...new Set((x.sections || []).filter(k => SECTIONS.includes(k)))];
  if (!sections.length) return { error: 'sections' };
  const row = { id: 'aud:' + slug(name), name, audience: x.audience, builtin: false, sections, rules: normalizeRules(x.rules), updatedAt: at, updatedBy: by };
  const cur = normalizeList(list);
  return { list: cur.some(o => o.id === row.id) ? cur.map(o => (o.id === row.id ? row : o)) : [...cur, row], template: row };
}
export const removeAudience = (list, id) => normalizeList(list).filter(t => t.id !== id);
export const listAudiences = (list) => [...STARTERS, ...normalizeList(list)];
/** The template an audience gets: the team's own (the newest), else the starter; a custom audience has no starter (null). */
export function resolveAudience(list, audience) {
  const own = normalizeList(list).filter(t => t.audience === audience).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))[0];
  return own || STARTERS.find(t => t.audience === audience) || null;
}

// ------------------------------------------------------------------------------------------------ RPT-006 decision tracker (the stored list; the figures are distribution.js trackDecisions)
const ISO = /^\d{4}-\d{2}-\d{2}$/, iso = (v) => (ISO.test(v || '') ? v : '');
const cost = (v) => (v == null || v === '' || !(Number(v) >= 0) ? null : Number(v));
export const normalizeDecisions = (list) => (Array.isArray(list) ? list : []).filter(d => d && typeof d.id === 'string' && slug(d.title) && iso(d.firstVisible))
  .map(d => ({ id: d.id, title: String(d.title).trim(), firstVisible: d.firstVisible, informed: iso(d.informed), approved: iso(d.approved), costPerDay: cost(d.costPerDay) }));
/** Add (no id) or change (id) a decision. Dates are ISO days; informed and approved cannot be before first visible; the cost of waiting per day is the planner's
 *  own figure, or empty. -> { list, decision } | { error: 'title' | 'first' | 'order' | 'cost' } */
export function saveDecision(list, d) {
  const cur = normalizeDecisions(list), x = d || {};
  if (!slug(x.title)) return { error: 'title' };
  if (!iso(x.firstVisible)) return { error: 'first' };
  if ([x.informed, x.approved].some(v => v && (!iso(v) || v < x.firstVisible))) return { error: 'order' };
  if (x.costPerDay != null && x.costPerDay !== '' && cost(x.costPerDay) == null) return { error: 'cost' };
  const id = cur.some(o => o.id === x.id) ? x.id : 'D' + (cur.reduce((m, o) => Math.max(m, +String(o.id).slice(1) || 0), 0) + 1);
  const row = { id, title: String(x.title).trim(), firstVisible: x.firstVisible, informed: iso(x.informed), approved: iso(x.approved), costPerDay: cost(x.costPerDay) };
  return { list: cur.some(o => o.id === id) ? cur.map(o => (o.id === id ? row : o)) : [...cur, row], decision: row };
}
export const removeDecision = (list, id) => normalizeDecisions(list).filter(d => d.id !== id);
export const decisionTracker = (list, now) => trackDecisions(normalizeDecisions(list), now);

// ------------------------------------------------------------------------------------------------ RPT-002 decision first
const line = (text, cite, ids = []) => ({ text, cite, status: / not run$/.test(cite) ? 'not run' : 'run', ids });
const sg = (v) => (v > 0 ? '+' : '') + v;
/** What moved, what caused it, what decision is needed. F = pack.js facts(), sim = simFacts() | null. Every statement has a cite and its activity ids. */
export function decisionFirst(project, meta, F, sim) {
  const rev = meta.rev, pair = F.prevLabel ? F.prevLabel + '→' + String(rev).replace(/^rev /, '') : rev, name = (id) => (project.activities.find(a => a.id === id) || {}).name || '';
  const moved = [line(`The forecast finish is ${F.finish}.`, 'CPM · ' + rev)], caused = [], decision = [];
  if (F.slipWd == null) {
    moved.push(line('No earlier revision is saved, so movement is not measured.', 'Compare · not run'));
    caused.push(line('No earlier revision is saved, so no cause is attributed.', 'Slip attribution · not run'));
  } else {
    moved.push(line(`Since ${F.prevLabel} the finish moved ${sg(F.slipWd)} wd.`, 'Compare · ' + pair));
    const acts = project.activities.map(a => [a.id, F.slipOf(a.id)]).filter(([, d]) => d).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 3);
    if (acts.length) moved.push(line(`${acts.map(([id, d]) => `${id} ${name(id)} finishes ${sg(d)} wd`).join(', ')}.`, 'Compare · ' + pair, acts.map(x => x[0])));
    const top = F.attr ? Object.entries(F.attr.byId).filter(([, v]) => v).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 3) : [];
    if (top.length) caused.push(line(`${top.map(([id, v]) => `${id} ${name(id)} added ${sg(v)} wd`).join(', ')} on the driving path; responsibility is not assigned.`, 'Slip attribution · ' + pair, top.map(x => x[0])));
    const rest = F.attr ? [['logic gaps', F.attr.logicWd], ['the start of the driving chain', F.attr.startWd], ['a change of the finishing activity', F.attr.otherWd]].filter(x => x[1]) : [];
    if (rest.length) caused.push(line(`Not from an activity: ${rest.map(([k, v]) => `${k} ${sg(v)} wd`).join(', ')}.`, 'Slip attribution · ' + pair));
    for (const f of F.optionFlags || []) caused.push(line(`A scheduling option changed (${f.field}: ${f.a} → ${f.b}); it can move dates with no change to the work.`, 'Scheduling options · ' + pair));
    if (!caused.length) caused.push(line(F.slipWd ? 'The movement is not attributed to a single activity.' : 'The finish did not move, so no cause is attributed.', 'Slip attribution · ' + pair));
    if (F.slipWd > 0) decision.push(line(`Decide whether to recover the ${F.slipWd} wd or to accept the forecast finish of ${F.finish}.`, 'Compare · ' + pair, top.map(x => x[0])));
  }
  if (!sim) decision.push(line('Decide whether a risk analysis is run before a finish date is committed: none has run on this revision.', 'Risk · not run'));
  else if (sim.p80 !== F.finish) decision.push(line(`Decide which finish is committed: the forecast ${F.finish} or the P80 ${sim.p80}.`, 'Risk · ' + rev, (sim.crit || []).slice(0, 3).map(c => c[0])));
  const fails = F.findings.filter(f => f.status === 'fail');
  if (fails.length) decision.push(line(`Decide whether the ${fails.length} failing schedule check${fails.length === 1 ? ' is' : 's are'} corrected before this update is issued (${fails.slice(0, 3).map(f => f.title).join('; ')}).`, 'DCMA · ' + rev, [...new Set(fails.flatMap(f => f.ids || []))].slice(0, 12)));
  if (!decision.length) decision.push(line('No decision is needed from this update.', 'CPM · ' + rev));
  return { moved, caused, decision };
}

/** Where the basis of a statement opens: a workspace window, or the Gantt with its activities selected. */
const SOURCE = { DCMA: 'F85', Quality: 'F85', Risk: 'F66', Exposure: 'F66', 'TL chart': 'F72' };
export function basisTarget(l) {
  const module = String(l.cite || '').split(' · ')[0];
  return { module, feature: SOURCE[module] || null, tab: SOURCE[module] ? null : 'gantt', ids: l.ids || [] };
}

// ------------------------------------------------------------------------------------------------ RPT-003 visuals of the live views
/** x = { project, meta, F, sim }. Each visual is drawn by the function its live view draws with, so the report shows what the screen shows:
 *  kpi (the figures of the KPI strip and the Risk results), gantt (workspace/logic/printModel.js, the F47 print preview), qsra (reports/charts.js, the risk
 *  package chart), tl (workspace/logic/lob.js, the F72 chart; only when the chart is set up on the project). -> { key: { html, cite, status } } */
export function visuals(x) {
  const { project, meta, F, sim } = x, rev = meta.rev, day = (t) => dmy(isoAdd(meta.startDate, Math.max(0, t - 1))), out = {};
  const crit = project.activities.filter(a => a.dur > 0 && F.cpm.TF[a.id] != null && F.cpm.TF[a.id] <= 0).length;
  out.kpi = { cite: 'CPM · ' + rev, status: 'run', html: printTable(['Figure', 'Value', 'Basis'], [
    ['Forecast finish', F.finish, 'CPM · ' + rev], ['Duration', F.cpm.makespan + ' d', 'CPM · ' + rev], ['Critical activities', crit + ' of ' + project.activities.filter(a => a.dur > 0).length, 'CPM · ' + rev],
    ['Finish movement', F.slipWd == null ? 'not measured' : sg(F.slipWd) + ' wd', F.slipWd == null ? 'Compare · not run' : 'Compare · ' + F.prevLabel + '→' + String(rev).replace(/^rev /, '')],
    ['Schedule quality', `${F.score} (${F.sum.pass} pass, ${F.sum.warn} warn, ${F.sum.fail} fail)`, 'DCMA · ' + rev],
    ['P50 / P80 / P90', sim ? `${sim.p50} / ${sim.p80} / ${sim.p90}` : 'not run', sim ? 'Risk · ' + rev : 'Risk · not run'],
  ]) };
  const day0 = Math.round(Date.parse(meta.startDate + 'T00:00:00Z') / 86400000), m = ganttModel(project, F.cpm, { day0, title: meta.name || '' }), pl = pagePlan(m, normalizeSetup(DEFAULT_SETUP));
  out.gantt = { cite: 'CPM · ' + rev, status: 'run', html: pl.pages.slice(0, 1).map(p => renderPage(m, pl, p)).join('') + (pl.count > 1 ? `<p>Page 1 of ${pl.count}; the full chart prints from Reports and templates · Print.</p>` : '') };
  const dist = sim && sim.hist && sim.raw ? distributionSvg({ bins: sim.hist, iterations: sim.iterations, p: sim.raw, fmt: day, title: 'Finish date distribution and S-curve' }) : null;
  out.qsra = dist ? { cite: 'Risk · ' + rev, status: 'run', html: dist } : { cite: 'Risk · not run', status: 'not run', html: '<p>No simulation has run on this revision, so no QSRA chart is drawn.</p>' };
  const ext = project.ext || {}, lm = lobModel(project, F.cpm, setupOf(ext), ext, { fmt: day });
  out.tl = lm.segments.length ? { cite: 'TL chart · ' + rev, status: 'run', html: lobSvg(lobScene(lm, { width: 900, height: 520, title: (meta.name || '') + ' · time-location chart' })) }
    : { cite: 'TL chart · not run', status: 'not run', html: '<p>No activity has a location on this project, so no time-location chart is drawn.</p>' };
  return out;
}

// ------------------------------------------------------------------------------------------------ FEAT-24 health checks (the F85 assurance report as a section)
const SEV_ORDER = ['fail', 'warn'];
/** The F85 assurance findings (runHealth on this revision, F.findings) as statements: failing checks first, then warnings, heaviest first, each with its
 *  activities; one statement when every check passes. The organisation's template and rules (maxLines, hideNotRun) apply as to any other section. */
export function healthLines(F, rev) {
  const cite = 'DCMA · ' + rev, rows = (F.findings || []).filter(f => SEV_ORDER.includes(f.status))
    .sort((a, b) => SEV_ORDER.indexOf(a.status) - SEV_ORDER.indexOf(b.status) || (b.weight || 0) - (a.weight || 0));
  if (!rows.length) return [line(`Every schedule check passes (${(F.findings || []).length} checks, score ${F.score}).`, cite)];
  return [line(`Schedule assurance scores ${F.score}: ${F.sum.fail} check${F.sum.fail === 1 ? '' : 's'} fail, ${F.sum.warn} warn.`, cite),
    ...rows.map(f => line(`${f.status === 'fail' ? 'Fail' : 'Warn'}: ${f.title}${f.message ? ' (' + f.message + ')' : ''}.`, cite, (f.ids || []).slice(0, 50)))];
}

/** FEAT-24 'report shared': the notice the distribution senders (alerts/notify.js deliver: e-mail, Slack, Teams, Discord) carry when a report is shared. */
export const shareNotice = (rep, { by = '', link = '' } = {}) => ({ id: 'share:' + rep.template, status: 'open', title: `Report shared: ${rep.template}`,
  line: `${rep.title}${by ? ' · shared by ' + by : ''} · ${rep.sections.map(s => s.label).join(', ')}${link ? ' · ' + link : ''}` });

// ------------------------------------------------------------------------------------------------ the report of one audience
/** t = template, x = { project, meta, F, sim, nar (pack.js narrative), rows (pack.js traced) }. -> { title, audience, template, sections: [{ key, label, lines?, visual? }], drivers } */
export function audienceReport(t, x) {
  const df = decisionFirst(x.project, x.meta, x.F, x.sim), rules = normalizeRules(t.rules), vis = t.sections.some(k => VISUALS.includes(k)) ? visuals(x) : {};
  const sections = [];
  for (const key of t.sections) {
    if (VISUALS.includes(key)) { const v = vis[key]; if (!(rules.hideNotRun && v.status === 'not run')) sections.push({ key, label: LABELS[key], visual: v }); continue; }
    let lines = key === 'health' ? healthLines(x.F, x.meta.rev) : df[key] || ((x.nar.sections.find(s => s.label === NARRATIVE[key]) || {}).lines || []).map(l => ({ ...l, ids: l.ids || [] }));
    if (rules.hideNotRun) lines = lines.filter(l => l.status !== 'not run');
    if (rules.maxLines) lines = lines.slice(0, rules.maxLines);
    if (lines.length) sections.push({ key, label: LABELS[key], lines });
  }
  return { title: x.nar.title, audience: t.audience, template: t.name, sections, drivers: (x.rows || []).slice(0, rules.drivers) };
}
export const uncited = (rep) => rep.sections.flatMap(s => (s.lines || (s.visual ? [s.visual] : [])).filter(l => !l.cite).map(l => ({ section: s.key, text: l.text || '' })));

const chip = (c, status) => `<span class="tag">${escHtml(c)}${/ not run$/.test(c) ? '' : ' · ' + escHtml(status || 'run')}</span>`;
/** The report as a printable page (forensics/print.js). st = pack.js stamp(). The SVG of a visual is the live view's own drawing and goes in as it is. */
export function audienceHtml(rep, st) {
  const body = `<h1>${escHtml(rep.title)}</h1><p><span class="tag">${escHtml(rep.template)}</span></p>` + rep.sections.map(s => `<h2>${escHtml(s.label)}</h2>` + (s.visual ? s.visual.html + `<p>${chip(s.visual.cite, s.visual.status)}</p>`
    : `<p>${s.lines.map(l => escHtml(l.text) + ' ' + chip(l.cite, l.status)).join(' ')}</p>`)).join('')
    + (rep.drivers.length ? '<h2>Activities driving quality, delay and exposure</h2>' + printTable(['ID', 'Activity', 'Checks failed', 'Days to slip', 'Exposure share'], rep.drivers.map(r => [r.id, r.name, r.checks, (r.contribWd ?? r.slipWd) == null ? '—' : (r.contribWd ?? r.slipWd) + ' wd', r.share == null ? 'not run' : Math.round(r.share * 100) + '%'])) : '');
  return printPage(rep.title, body, `${st.rev} · DD ${st.dataDate} · parity ${st.parity} · ${st.version} · generated ${st.generated}${st.author ? ' · by ' + st.author : ''}${st.demo ? ' · demo value' : ''}`);
}
