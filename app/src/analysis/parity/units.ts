// Time units (F01 task 7): the CPM resolution (minute default, second optional, hour coarse) and the
// display switch d · h:mm · h:mm:ss (h:mm default). Display never recalculates.
export const RESOLUTIONS: Record<string, any> = { hour: 3600000, minute: 60000, second: 1000 };
export const DISPLAYS = ['d', 'h:mm', 'h:mm:ss'];
import { spiderOpt, dateFmt } from '../../util/userPrefs.ts';
import { dateWithOptions, timeWithOptions } from '../../workspace/logic/wsSpiderOptions.js';
// display: the Workspace option 'Date-time format' of new projects (Date only / to minutes / to seconds) decides what a project without its own choice shows
export const DEFAULT_UNITS: Record<string, any> = { resolution: 'minute', get display() { const v = spiderOpt('newDateFmt', 'h:mm'); return DISPLAYS.includes(v) ? v : 'h:mm'; } };

const pad = (n: any = undefined) => String(n).padStart(2, '0');

// 'd' -> 15/10/24 · 'h:mm' -> 15/10/24 08:00 · 'h:mm:ss' -> 15/10/24 08:00:00 (year4 for the long form)
export function fmtDate(t: any = undefined, display = 'h:mm', { year4 = false }: any = {}) {
  if (t == null) return '—';
  const d = new Date(t), o = dateFmt();
  if (o) { // Workspace options, Additional page: delimiters, order and two-digit years the user chose
    const own = dateWithOptions(d.toISOString().slice(0, 10), o);
    return display === 'd' ? own : own + ' ' + timeWithOptions(d.getUTCHours(), d.getUTCMinutes(), o) + (display === 'h:mm:ss' ? o.timeDelim + pad(d.getUTCSeconds()) : '');
  }
  const y = year4 ? d.getUTCFullYear() : pad(d.getUTCFullYear() % 100);
  const day = pad(d.getUTCDate()) + '/' + pad(d.getUTCMonth() + 1) + '/' + y;
  if (display === 'd') return day;
  const hm = pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes());
  return day + ' ' + (display === 'h:mm:ss' ? hm + ':' + pad(d.getUTCSeconds()) : hm);
}

// Working time in units -> '3.5' (d, working days on the activity's calendar) · '3d 04:30' · '3d 04:30:00'.
// Hours inside the day part are working hours of that calendar.
export function fmtWork(units: any = undefined, unitMs: any = undefined, unitsPerDay: any = undefined, display = 'h:mm'): any {
  if (units == null) return '—';
  const neg = units < 0, u = Math.abs(units);
  if (display === 'd') return (neg ? '−' : '') + (u / unitsPerDay).toFixed(1);
  const secs = Math.round(u * unitMs / 1000), perDaySecs = Math.round(unitsPerDay * unitMs / 1000);
  const days = Math.floor(secs / perDaySecs), rest = secs - days * perDaySecs;
  const hh = Math.floor(rest / 3600), mm = Math.floor((rest % 3600) / 60), ss = rest % 60;
  const t = pad(hh) + ':' + pad(mm) + (display === 'h:mm:ss' ? ':' + pad(ss) : '');
  return (neg ? '−' : '') + (days ? days + 'd ' : '') + t;
}

// Float in hours, as the parity table shows it ('20', '−32', '1.5')
export function fmtHours(h: any = undefined): any {
  if (h == null) return '—';
  const r = Math.round(h * 100) / 100;
  return (r < 0 ? '−' : '') + String(Math.abs(r));
}
