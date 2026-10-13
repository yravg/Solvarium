// The short text of the "Reason of delay" column (F53): 'resource · EXC <- A4 +8wd', 'link · A8 FS', 'constraint · SNET 30-Jul-24', '' when none.
// Kept apart from whyTrace.js so the Gantt table can format a reason without loading the trace maths.
export function reasonText(r, fmt = (d) => 'day ' + d) {
  if (!r || !r.kind) return '';
  if (r.kind === 'resource') return 'resource · ' + (r.resource || '') + (r.blocker ? ' ← ' + r.blocker : '') + (r.wd ? ' +' + r.wd + 'wd' : '');
  if (r.kind === 'limit') return 'limit · ' + (r.resource || '');
  if (r.kind === 'constraint') return 'constraint · ' + r.type + ' ' + fmt(r.day);
  if (r.kind === 'alap') return 'ALAP; ' + r.days + ' days'; // F19 ALAP on the day grid (dayGridCalc.js alapText)
  if (r.kind === 'link') return 'link · ' + r.pred + ' ' + r.linkType + (r.lag ? (r.lag > 0 ? ' +' : ' ') + r.lag : '');
  return '';
}
