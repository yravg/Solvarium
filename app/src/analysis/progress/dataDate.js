// Data date of an imported schedule (audit v2, decision 5): the file's status date (Spider CurTime, P6 last_recalc_date). When the file has
// none, or it is earlier than the latest actual date the file holds, the import warns and offers the latest actual instead (never silently moved).
//
//   checkDataDate(statusMs, actualMs[]) -> { dataDate, latestActual, issue }   issue null | 'missing' | 'early'; dataDate = the status date (null when missing)
//   isComplete(a)                         a day-grid activity is complete (status 'Complete'): no total / free float, out of the health checks (decision 6)

export const isComplete = (a) => !!a && a.status === 'Complete';

export function checkDataDate(statusMs, actualMs) {
  const xs = (actualMs || []).filter(Number.isFinite);
  const latestActual = xs.length ? Math.max(...xs) : null, dataDate = Number.isFinite(statusMs) ? statusMs : null;
  const issue = latestActual == null ? null : dataDate == null ? 'missing' : dataDate < latestActual ? 'early' : null;
  return { dataDate, latestActual, issue };
}

/** the import warning for a check with an issue, else null */
export function dataDateWarning(chk, iso = (ms) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ')) {
  if (!chk || !chk.issue) return null;
  return chk.issue === 'missing'
    ? `data date: the file has no status date but holds actuals up to ${iso(chk.latestActual)}; the data date stays at the project start (use the latest actual to move it)`
    : `data date: the file's status date ${iso(chk.dataDate)} is earlier than its latest actual ${iso(chk.latestActual)} (use the latest actual to move it)`;
}
