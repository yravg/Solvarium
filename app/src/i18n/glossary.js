// Terms that stay English in every locale (spec section 3). test-i18n fails if a table translates one.
export const GLOSSARY = [
  'Data Date', 'Early Start', 'Early Finish', 'Late Start', 'Late Finish', 'Longest Path', 'Critical Path', 'Baseline', 'As-built',
  'WBS', 'Activity ID', 'LOE', 'TF', 'FF', 'FS', 'SS', 'SF', 'DCMA', 'AACE', 'MIP', 'SCL', 'TIA', 'EoT', 'BEI', 'CPLI', 'P50', 'P80',
  'SchedMate', 'AIRL', 'XER', 'XML', 'XLSX', 'SVG', 'P6', 'CPM',
];

// T-17-10 guard for agent answers and report text produced in another language: every glossary term,
// activity ID and ISO date in the English source must appear in the output as often, unchanged.
// guardTranslation() returns the output when it passes and the English source (with the reason) when not.
const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const TERM_RE = GLOSSARY.map(t => [t, new RegExp('(?<![A-Za-z0-9])' + esc(t) + '(?![A-Za-z0-9])', 'g')]);
const ISO_RE = /(?<![0-9])\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?)?(?![0-9])/g;
export function lockedTokens(text, ids = []) {
  const s = String(text || ''), n = {};
  const bump = (k, c) => { if (c) n[k] = (n[k] || 0) + c; };
  for (const [t, re] of TERM_RE) bump(t, (s.match(re) || []).length);
  for (const d of s.match(ISO_RE) || []) bump(d, 1);
  for (const id of ids) bump(id, (s.match(new RegExp('(?<![A-Za-z0-9_-])' + esc(String(id)) + '(?![A-Za-z0-9_-])', 'g')) || []).length);
  return n;
}
export function glossaryGuard(source, output, ids = []) {
  const need = lockedTokens(source, ids), have = lockedTokens(output, ids);
  const missing = Object.keys(need).filter(k => (have[k] || 0) < need[k]);
  return { ok: !missing.length, missing };
}
export function guardTranslation(source, output, ids = []) {
  const g = glossaryGuard(source, output, ids);
  return g.ok ? { text: output, ok: true, missing: [] } : { text: source, ok: false, missing: g.missing };
}
