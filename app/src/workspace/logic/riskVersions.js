// F60: the three versions as saved project versions (CODE_opt / CODE_exp / CODE_pes), binding a version to a scenario row, and factor-driven
// generation of the optimistic / pessimistic values. Pure functions over the projects-store row shape ({ id, code, cutoffs: [{ id, label, cutoff_date }] }).
import { expandTemplate } from '../../analysis/risk/uncertainty.js';
import { setDur, WHICH } from './riskScenarios.js';

export const SUFFIX = { opt: '_opt', exp: '_exp', pes: '_pes' };
const DAY = 864e5;
const addDay = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);

/** The labels and data dates of the three versions to save: dates are the first free days after the project's latest version (one day apart). */
export function scenarioVersionPlan(cutoffs, code) {
  const used = new Set(cutoffs.map(c => c.cutoff_date)), latest = cutoffs.reduce((m, c) => (c.cutoff_date > m ? c.cutoff_date : m), '0000-00-00');
  let d = latest;
  return WHICH.map((which) => {
    do d = addDay(d, 1); while (used.has(d));
    used.add(d);
    return { which, label: String(code || 'SCN') + SUFFIX[which], cutoff_date: d };
  });
}

/** Tie one of the three rows to a saved version. A version of another project is refused: the three versions must share one set of activities. */
export function bindVersion(rows, openProjectId, which, cutoffId) {
  if (!WHICH.includes(which)) return { ok: false, error: 'which' };
  const owner = rows.find(p => (p.cutoffs || []).some(c => c.id === cutoffId));
  if (!owner) return { ok: false, error: 'unknown' };
  if (owner.id !== openProjectId) return { ok: false, error: 'otherProject', project: owner.code };
  return { ok: true, versions: { [which]: cutoffId } };
}

/** Fill the optimistic and pessimistic durations from factors of the most likely duration (uncertainty.js template: activities under minDur stay as they are). */
export function generateFromFactors(project, { lo = 0.9, hi = 1.4, minDur = 3 } = {}) {
  const tpl = expandTemplate(project, { lo, hi, minDur });
  let p = project, n = 0;
  for (const [id, r] of Object.entries(tpl)) { p = setDur(setDur(p, 'opt', id, r.o), 'pes', id, r.p); n++; }
  return { project: p, n };
}
