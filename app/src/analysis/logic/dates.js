// Planned dates of an imported schedule that has no logic: the constraint days (start-type or finish-type),
// then the actual start. Activities with neither get no entry and fall back to CPM early dates.
export function datesFromProject(project) {
  const out = {};
  for (const a of project.activities || []) {
    const cs = [a.cstr, a.cstr2].filter(c => c && c.type && Number.isFinite(c.day));
    const s = cs.find(c => ['SNET', 'SO', 'MSO', 'SNLT'].includes(c.type)), f = cs.find(c => ['FNET', 'FO', 'MFO', 'FNLT'].includes(c.type));
    if (s) out[a.id] = { start: s.day, finish: s.day + (a.dur | 0) };
    else if (f) out[a.id] = { start: f.day - (a.dur | 0), finish: f.day };
    else if (Number.isFinite(a.actStart)) out[a.id] = { start: a.actStart, finish: Number.isFinite(a.actFinish) ? a.actFinish : a.actStart + (a.dur | 0) };
  }
  return Object.keys(out).length ? out : null;
}
