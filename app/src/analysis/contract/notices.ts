// Contract tab (CT-03) · notices: delay events -> notice / claim deadline rows. Pure, no I/O.
// input : noticeRows(events, periods, calendar, today, warn = 7)
//   events  : [{ id, label, date ('YYYY-MM-DD' event / awareness), noticed? ('YYYY-MM-DD' notice served) }]
//   periods : { delayDays, claimDays, unit:'calendar'|'working'|'week', timeBar:bool } (the form's `notice` row from contract/forms.ts); null = unknown form
//   calendar: contract calendar of forensics/eot.js, used when unit is 'working' (default Mon-Fri)
//   today   : 'YYYY-MM-DD' (passed in; the core never reads the clock)
// output: [{ id, event (label), noticeDue, claimDue, status:'ok'|'due soon'|'barred'|'unknown' }] in input order.
//   noticeDue = date + delayDays, claimDue = date + claimDays, both on the form's unit.
//   barred   : served after noticeDue, or not served and today > noticeDue, and the form has a time bar.
//   due soon : not served and noticeDue is within `warn` calendar days (or overdue without a time bar). ok: served in time, or not yet near.
//   unknown  : no periods for this form.
import { addWd } from '../forensics/eot.ts';

const DAY = 86400000, ms = (s: any = undefined) => Date.parse(s + 'T00:00:00Z');
const addCal = (iso: any = undefined, n: any = undefined) => new Date(ms(iso) + n * DAY).toISOString().slice(0, 10);

export function noticeRows(events: any = undefined, periods: any = undefined, calendar: any = undefined, today: any = undefined, warn: any = 7): any {
  const add = periods && periods.unit === 'working' ? (d: any, n: any) => addWd(d, n, calendar) : periods && periods.unit === 'week' ? (d: any, n: any) => addCal(d, n * 7) : addCal;
  return (events || []).map((e: any = undefined) => {
    const base = { id: e.id, event: e.label || e.id };
    if (!periods || periods.delayDays == null || !e.date) return { ...base, noticeDue: null, claimDue: null, status: 'unknown' };
    const noticeDue = add(e.date, periods.delayDays), claimDue = periods.claimDays == null ? null : add(e.date, periods.claimDays);
    let status;
    if (e.noticed) status = e.noticed > noticeDue && periods.timeBar ? 'barred' : 'ok';
    else if (today > noticeDue) status = periods.timeBar ? 'barred' : 'due soon';
    else status = (ms(noticeDue) - ms(today)) / DAY <= warn ? 'due soon' : 'ok';
    return { ...base, noticeDue, claimDue, status };
  });
}

/** The periods noticeRows needs: the form's `notice` row (forms.js formFor(id).notice, may be null) with the CT01 overrides (ct01.noticePeriods) on top
 *  (ct01.noticePeriods.unit, set when the periods were read from the contract text in chat, wins over the form's unit).
 *  → { delayDays, claimDays, unit, timeBar, overridden } | null when neither source states a notice period. */
export function periodsFor(formNotice: any = undefined, override: any = undefined): any {
  const f = formNotice || {}, o = override || {}, num = (v: any = undefined) => (v == null || v === '' ? null : Number(v));
  const delayDays = num(o.delayNoticeDays) ?? f.delayDays ?? null, claimDays = num(o.detailedClaimDays) ?? f.claimDays ?? null;
  if (delayDays == null) return null;
  const unit = o.unit || (num(o.delayNoticeDays) != null && f.unit === 'week' ? 'calendar' : f.unit) || 'calendar';
  return { delayDays, claimDays, unit, timeBar: o.timeBar ?? f.timeBar ?? false, overridden: num(o.delayNoticeDays) != null || num(o.detailedClaimDays) != null };
}
