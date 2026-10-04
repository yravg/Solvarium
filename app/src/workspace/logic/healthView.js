// Health checks view (PlanLab HCK-002, 003, 004, 005, 007, 008), pure. Scoring follows the ACTIVE METRIC SET: the one saved on the version
// (project.assurance.scheme), else the default "Validation tab" preset, plus the organisation's own checks. Nothing here scores on its own:
// findings come from agent/dcma.js runHealth, single metrics from the library in analysis/quality/metrics.js, the change list from forensics/diff.js.
import { scheduleOf } from '../../analysis/quality/schedule.js';
import { evaluate, libraryByCode, DEFAULT_SCHEME } from '../../analysis/quality/metrics.js';
import { findLoops } from '../../analysis/quality/integrity.js';
import { schemeWithTenant } from '../../analysis/quality/customChecks.js';
import { diffRevisions, chipOf, CHIPS } from '../../analysis/forensics/diff.js';
import { reportFromRows } from './reportFormats.js';

export const TENANT_KEY = 'airl.checks.tenant.v1';
export const activeScheme = (project, lib, org) => schemeWithTenant(lib || { orgs: {} }, org, (project.assurance && project.assurance.scheme) || DEFAULT_SCHEME);

// ---------------------------------------------------------------- HCK-005 findings by severity
export const SEVERITIES = ['fail', 'warn', 'pass', 'none'];
const sevOf = (f) => (SEVERITIES.includes(f.status) ? f.status : 'none');
/** findings (runHealth) -> [{ sev, findings (heaviest first), ids: every activity the group names }], empty groups left out. */
export function severityGroups(findings) {
  return SEVERITIES.map(sev => {
    const fs = findings.filter(f => sevOf(f) === sev).sort((a, b) => (b.weight || 0) - (a.weight || 0));
    return { sev, findings: fs, ids: [...new Set(fs.flatMap(f => f.ids || []))] };
  }).filter(g => g.findings.length);
}

// ---------------------------------------------------------------- HCK-002 additional checks
/** Open ends beyond "no link at all": a start that no FS / SS link drives, a finish that drives no FS / FF link (dangling). */
export function danglingEnds(project) {
  const work = project.activities.filter(a => a.kind !== 'LOE' && a.kind !== 'WBS' && a.dur > 0), out = new Map(project.activities.map(a => [a.id, []]));
  for (const a of project.activities) for (const p of a.preds || []) if (out.has(p.id)) out.get(p.id).push(p.type || 'FS');
  return {
    start: work.filter(a => (a.preds || []).length && !a.preds.some(p => ['FS', 'SS'].includes(p.type || 'FS'))).map(a => a.id),
    finish: work.filter(a => out.get(a.id).length && !out.get(a.id).some(t => t === 'FS' || t === 'FF')).map(a => a.id),
  };
}
export const EXTRA = [['open_start', 'LG8'], ['open_finish', 'LG9'], ['leads', 'LG2'], ['lags', 'LG3'], ['hard', 'CN1'], ['high_float', 'FL1'], ['neg_float', 'FL2'], ['missing_logic', 'LG1'], ['oos', 'PR4']];
/** One row per additional check: { key, code, n, ids, result }. The library metric decides pass / warn / fail; a loop always fails. */
export function extraChecks(project, cpm) {
  const s = scheduleOf(project, cpm && cpm.ok ? cpm : null), d = danglingEnds(project), loops = findLoops(project);
  const dn = [...new Set([...d.start, ...d.finish])];
  return [
    ...EXTRA.map(([key, code]) => { const r = evaluate(libraryByCode.get(code), s); return { key, code, n: r.num || 0, ids: [...new Set(r.ids)], result: r.result }; }),
    { key: 'dangling', code: '', n: dn.length, ids: dn, result: dn.length ? 'warn' : 'pass' },
    { key: 'loops', code: '', n: loops.length, ids: [...new Set(loops.flat())], result: loops.length ? 'fail' : 'pass' },
  ];
}

// ---------------------------------------------------------------- HCK-004 progress against the baseline, change between versions
export const PROGRESS = ['PR1', 'PR2', 'PR3', 'PR4', 'BL1', 'BL2', 'BL3'];
export function progressChecks(project, cpm) {
  const s = scheduleOf(project, cpm);
  return PROGRESS.map(code => { const def = libraryByCode.get(code), r = evaluate(def, s); return { code, name: def.name, result: r.result, text: r.why || r.text, ids: [...new Set(r.ids || [])] }; });
}
/** prev / cur = { label, project, startDate }. -> { rows: [{ key, label, n, ids }], total, redFlags, pctChanged, durShiftWd, result }.
 *  A red flag of the change list fails, any other change warns, an unchanged version passes. */
export function changeChecks(prev, cur) {
  const d = diffRevisions(prev, cur);
  const rows = CHIPS.map(([key, label]) => { const hit = d.changes.filter(r => chipOf(r) === key); return { key, label, n: hit.length, ids: [...new Set(hit.flatMap(r => (r.acts && r.acts.length ? r.acts : [r.id])))] }; });
  return { rows, total: d.total, redFlags: d.redFlags, pctChanged: d.pctChanged, durShiftWd: d.durShiftWd, result: d.redFlags ? 'fail' : d.total ? 'warn' : 'pass' };
}

// ---------------------------------------------------------------- HCK-007 assurance report
/** The findings as a report for reportFormats.build (Word, PDF, Excel, Markdown, CSV). */
export function assuranceReport(findings, { name = '', scheme = '', score = null } = {}) {
  return reportFromRows('Assurance report' + (name ? ' · ' + name : ''),
    [['Severity', 'Check', 'Result', 'Activities'], ...severityGroups(findings).flatMap(g => g.findings.map(f => [g.sev, f.title, f.message, (f.ids || []).join(' ')]))],
    { subtitle: 'Metric set: ' + scheme + (score != null ? ' · score ' + score : '') });
}
