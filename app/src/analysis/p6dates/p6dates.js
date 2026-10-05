// FEAT-04 (owner decision 2026-10-05): the dates the imported P6 file holds, with their hours, as information the planner can show or hide
// (shown by default). Display only: the engine never reads them, so scheduling is unchanged.
//
// project.p6Exact = { v: 1, day0: 'YYYY-MM-DD', rows: { <activity id>: [ES, EF, LS, LF, AS, AF, RS, RF, TS, TE] } }
//   each value is minutes after day0 00:00 (P6 wall-clock, read as UTC like io/xer.js) or null when the file has no such date.
//   ES/EF early, LS/LF late, AS/AF actual, RS/RF remaining early (restart / reend), TS/TE planned (target).
// Kept on the project (not in the import meta) so a saved version keeps them; compact so a 3,000-activity file stays small.
// Pure and import-free (io/xer.js uses it on import; the month name of the display is passed in by the caller).

const P6_FIELDS = ['ES', 'EF', 'LS', 'LF', 'AS', 'AF', 'RS', 'RF', 'TS', 'TE'];
const MIN = 60000, DAY = 86400000;
const pad = (n) => String(n).padStart(2, '0');
const day0Ms = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null; };

/** day0: 'YYYY-MM-DD'; dates: { id: { ES: Date|null, ... } } -> the project.p6Exact record, or null when no activity has a date. */
export function buildP6Exact(day0, dates) {
  const base = day0Ms(day0); if (base == null) return null;
  const rows = {}; let any = false;
  for (const [id, d] of Object.entries(dates || {})) {
    const row = P6_FIELDS.map(f => (d && d[f] instanceof Date && !isNaN(d[f]) ? Math.round((d[f].getTime() - base) / MIN) : null));
    if (row.some(v => v != null)) { rows[id] = row; any = true; }
  }
  return any ? { v: 1, day0: String(day0).slice(0, 10), rows } : null;
}

export const hasP6Dates = (project) => !!(project && project.p6Exact && project.p6Exact.rows && Object.keys(project.p6Exact.rows).length);

/** The P6 dates of one activity as UTC ms ({ ES, EF, ... }, null for a missing one), or null. */
export function p6Of(project, id) {
  const x = project && project.p6Exact, row = x && x.rows && x.rows[id];
  if (!row) return null;
  const base = day0Ms(x.day0), out = {};
  P6_FIELDS.forEach((f, i) => { out[f] = row[i] == null || base == null ? null : base + row[i] * MIN; });
  return out;
}

// the Start / Finish P6 itself shows: the actual date once there is one, else the (remaining) early date
const p6StartMs = (r) => (r ? r.AS ?? r.ES ?? r.RS ?? null : null);
const p6FinishMs = (r) => (r ? r.AF ?? r.EF ?? r.RF ?? null : null);

/** The setting (gantt.p6Dates): null = the default, ON whenever the project carries P6 dates; false hides them; true shows them. */
export const p6DatesOn = (project, gantt) => hasP6Dates(project) && !(gantt && gantt.p6Dates === false);

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** dd-MMM-yy hh:mm in the header's display unit: 'd' drops the time, 'h:mm:ss' adds the seconds. monthName(m) gives the UI language's month. */
export function fmtP6(ms, disp = 'h:mm', monthName) {
  if (ms == null) return '—';
  const d = new Date(ms);
  const mon = String(monthName ? monthName(d.getUTCMonth()) : MON[d.getUTCMonth()]).replace(/\./g, '');
  const day = pad(d.getUTCDate()) + '-' + mon + '-' + pad(d.getUTCFullYear() % 100);
  if (disp === 'd') return day;
  const hm = pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes());
  return day + ' ' + (disp === 'h:mm:ss' ? hm + ':' + pad(d.getUTCSeconds()) : hm);
}

/** The calendar day (UTC midnight ms) a P6 date falls on; a finish stamped 00:00 ends the day before (P6 24 h calendars). */
export function p6Day(ms, finish) {
  if (ms == null) return null;
  const d = Math.floor(ms / DAY) * DAY;
  return finish && ms === d ? d - DAY : d;
}

/**
 * P6 date minus the engine date. eng: { ms, minute } — minute: the engine date is a moment (P6-parity minute CPM),
 * else a day of the day grid (UTC midnight; for a finish the last working day). -> { v, text, differs } (v in days or ms).
 */
export function p6Delta(p6ms, eng, { finish = false, disp = 'h:mm' } = {}) {
  if (p6ms == null || !eng || eng.ms == null) return { v: null, text: '—', differs: false };
  if (!eng.minute) {
    const dd = Math.round((p6Day(p6ms, finish) - eng.ms) / DAY);
    return { v: dd, text: dd === 0 ? '0' : (dd > 0 ? '+' : '−') + Math.abs(dd) + 'd', differs: dd !== 0 };
  }
  const dm = p6ms - eng.ms, a = Math.abs(dm);
  if (a < MIN) return { v: 0, text: '0', differs: false };
  const sign = dm > 0 ? '+' : '−';
  if (disp === 'd') return { v: dm, text: sign + (Math.round(a / DAY * 10) / 10) + 'd', differs: true };
  const days = Math.floor(a / DAY), rest = a - days * DAY, hh = Math.floor(rest / 3600000), mm = Math.floor((rest % 3600000) / MIN), ss = Math.floor((rest % MIN) / 1000);
  const t = days ? days + 'd ' + pad(hh) + ':' + pad(mm) : hh + 'h' + (mm ? ' ' + pad(mm) + 'm' : '');
  return { v: dm, text: sign + t + (disp === 'h:mm:ss' && ss ? ' ' + pad(ss) + 's' : ''), differs: true };
}

/** The latest P6 finish of the file (actual, else early, else remaining): the project finish P6 reports. */
export function p6ProjectFinish(project) {
  const x = project && project.p6Exact; if (!x || !x.rows) return null;
  const base = day0Ms(x.day0); if (base == null) return null;
  let max = null;
  for (const row of Object.values(x.rows)) { const v = row[5] ?? row[1] ?? row[7]; if (v != null && (max == null || v > max)) max = v; }
  return max == null ? null : base + max * MIN;
}

/** The P6 stamp ('YYYY-MM-DD HH:MM') of a ms value, the format the XER writer uses. */
export const p6Stamp = (ms) => { const d = new Date(ms); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()) + ' ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()); };

/**
 * What the screens show (Gantt columns, inspector, KPI) or null when the setting is off / the project has no P6 dates.
 * opts: disp (the header's display unit d | h:mm | h:mm:ss), monthName(m) (the UI language's month).
 * row(id, eng): eng = { s: { ms, minute }, f: { ms, minute }, finishDay } the engine dates the same screen shows.
 */
export function p6View(project, gantt, { disp = 'h:mm', monthName } = {}) {
  if (!p6DatesOn(project, gantt)) return null;
  const fmt = (ms) => fmtP6(ms, disp, monthName);
  return {
    disp, fmt,
    row(id, eng) {
      const r = p6Of(project, id); if (!r) return null;
      const s = p6StartMs(r), f = p6FinishMs(r);
      const ds = p6Delta(s, eng && eng.s, { disp }), df = p6Delta(f, eng && eng.f, { finish: !!(eng && eng.finishDay), disp });
      const pair = (a, b) => (a == null && b == null ? null : fmt(a) + ' \u2192 ' + fmt(b));
      return { start: fmt(s), finish: fmt(f), ds, df, differs: ds.differs || df.differs,
        early: pair(r.ES, r.EF), late: pair(r.LS, r.LF), actual: pair(r.AS, r.AF), remaining: pair(r.RS, r.RF), planned: pair(r.TS, r.TE) };
    },
  };
}
