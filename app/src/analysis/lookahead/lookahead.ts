// FEAT-25 look-ahead (offshore site / marine 2-4 week look-ahead): the activities that start, run or finish inside a window of N weeks from the
// data date, with their resources, constraint and float, as a table, a saved F24 filter and an Excel sheet. Pure; reads the schedule the screens show.
//   lookahead(project, sched, { weeks, from, startISO, resource, wbs }) -> { from, to, fromIso, toIso, rows: [{ id, name, wbs, start, finish, s, f, dur,
//            resources, constraint, status, critical, float }] }
//   sched = { S, F, critical?, TF? }: day-grid placement, F exclusive (a CPM gives ES / EF; a levelled plan S / F)
//   parseLookahead(text) -> null | { weeks, resource }   EN + ID wording: "3-week lookahead for HLV", "look-ahead 3 minggu", "lookahead 2 weeks"
//   lookaheadSheet(la) -> rows for writeXlsx, lookaheadMarkdown(la) -> the chat table
export const WEEKS = [2, 3, 4];
const DAY = 86400000;
import { isoAddDays as isoOf } from '../../util/dates.ts';
import { actFinishDay, actStartDay } from '../../util/finishDay.js';
const CSTR: Record<string, any> = { SNET: 'Start on or after', SNLT: 'Start on or before', FNET: 'Finish on or after', FNLT: 'Finish on or before', MSO: 'Must start on', MFO: 'Must finish on', SO: 'Start on', FO: 'Finish on' };

export function lookahead(project: any = undefined, sched: any = undefined, o: any = {}) {
  const weeks = Math.max(1, Math.min(12, Math.round(+o.weeks || 3)));
  const from = o.from != null ? +o.from : (project.dataDate | 0), to = from + weeks * 7, startISO = o.startISO || '2024-07-15';
  const crit = sched.critical instanceof Set ? sched.critical : new Set(sched.critical || []);
  const res = o.resource ? String(o.resource).toLowerCase() : '', wbs = o.wbs ? String(o.wbs).toLowerCase() : '';
  const rows: any[] = [];
  for (const a of project.activities) {
    if (a.status === 'Complete') continue;
    const s = sched.S[a.id] ?? 0, f = Math.max(sched.F[a.id] ?? s, s), fin = a.dur > 0 ? f : s + 1; // a milestone occupies its day
    if (!(s < to && fin > from)) continue; // starts, runs or finishes in [from, to)
    const reqs = (Object.entries(a.req || {}) as [string, any][]).filter(([, u]: any = undefined) => u > 0);
    if (res && !reqs.some(([r]: any = undefined) => r.toLowerCase() === res || ((project.resources || []).find((x: any = undefined) => x.id === r) || {}).name?.toLowerCase() === res)) continue;
    if (wbs && !String(a.wbs || '').toLowerCase().includes(wbs)) continue;
    const c = a.cstr && a.cstr.type ? (CSTR[a.cstr.type] || a.cstr.type) + ' ' + isoOf(startISO, a.cstr.day | 0) : '';
    rows.push({ id: a.id, name: a.name, wbs: a.wbs || '', s, f, dur: a.dur, start: isoOf(startISO, actStartDay(a, s)), finish: isoOf(startISO, a.dur > 0 ? f - 1 : actFinishDay(a, s)),
      resources: reqs.map(([r, u]: any = undefined) => r + (u !== 1 ? ' x' + u : '')).join(', '), constraint: c, status: a.status === 'Active' ? 'In progress' : 'Not started',
      critical: crit.has(a.id), float: sched.TF && sched.TF[a.id] != null ? sched.TF[a.id] : null });
  }
  rows.sort((x: any, y: any) => x.s - y.s || x.f - y.f || String(x.id).localeCompare(String(y.id)));
  return { weeks, from, to, fromIso: isoOf(startISO, from), toIso: isoOf(startISO, to - 1), resource: o.resource || '', wbs: o.wbs || '', rows };
}

/** The look-ahead wording of a chat message, or null. A resource named after "for" / "untuk" narrows it ("3-week lookahead for HLV"). */
export function parseLookahead(text: any = undefined): any {
  const t = String(text || '');
  if (!/\blook[\s-]?ahead\b/i.test(t)) return null;
  const n = /(\d{1,2})\s*[- ]?\s*(?:weeks?|wks?|w|minggu)\b/i.exec(t);
  const r = /\b(?:for|untuk)\s+#?("[^"]+"|[\w.-]+)/i.exec(t);
  const resource = r && !/^(the|next|this|minggu|weeks?|\d+)$/i.test(r[1]) ? r[1].replace(/"/g, '') : '';
  return { weeks: n ? Math.max(1, Math.min(12, +n[1])) : 3, resource };
}

export const HEAD = ['Activity ID', 'Activity', 'WBS', 'Start', 'Finish', 'Dur (d)', 'Resources', 'Constraint', 'Status', 'Critical', 'Float (d)'];
const cells = (r: any = undefined) => [r.id, r.name, r.wbs, r.start, r.finish, r.dur, r.resources, r.constraint, r.status, r.critical ? 'yes' : '', r.float == null ? '' : r.float];
/** one sheet for writeXlsx: a title row, the window, the header and the rows */
export function lookaheadSheet(la: any = undefined, title: any = ''): any {
  return { name: 'Look-ahead', rows: [[(title ? title + ' - ' : '') + la.weeks + '-week look-ahead'], ['Window', la.fromIso + ' to ' + la.toIso + (la.resource ? ' · resource ' + la.resource : '') + (la.wbs ? ' · WBS ' + la.wbs : '')], [], HEAD, ...la.rows.map(cells)] };
}
const md = (v: any = undefined) => String(v == null ? '' : v).replace(/\|/g, '/');
export function lookaheadMarkdown(la: any = undefined, max: any = 40): any {
  const head = `**${la.weeks}-week look-ahead** ${la.fromIso} to ${la.toIso}${la.resource ? ' for ' + la.resource : ''}: ${la.rows.length} activit${la.rows.length === 1 ? 'y' : 'ies'}.`;
  if (!la.rows.length) return head;
  const sel = [0, 1, 3, 4, 6, 9, 10];
  return head + '\n\n| ' + sel.map((i: any = undefined) => HEAD[i]).join(' | ') + ' |\n|' + sel.map(() => '---').join('|') + '|\n'
    + la.rows.slice(0, max).map((r: any = undefined) => '| ' + sel.map((i: any = undefined) => md(cells(r)[i])).join(' | ') + ' |').join('\n') + (la.rows.length > max ? `\n\n…and ${la.rows.length - max} more (export the sheet for all).` : '');
}
