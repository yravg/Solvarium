// Gantt markers (Spider help "Markers"): a vertical line at a date-time, or a painted bar when a finish date-time is set, optionally repeating
// every N hours / days / weeks / months / years from the start. Pure: the table is a list of records (kept in project.ext.F52.markerTable), the
// Gantt asks for the shapes inside its visible day range. Times are ISO "YYYY-MM-DDTHH:MM" read as UTC, like the day grid's day 0 (app.startUTC()).
export const LINES = ['solid', 'dashed', 'dotted', 'dashdot'];
export const HATCHES = ['none', 'solid', 'diag', 'cross', 'horiz', 'vert'];
export const UNITS = ['hour', 'day', 'week', 'month', 'year'];
export const MAX_OCCURRENCES = 2000; // ponytail: an hourly marker over years is cut here; raise it if a real chart needs more
const DAY = 86400000;

const clamp = (v: any = undefined, a: any = undefined, b: any = undefined, d: any = undefined) => { const x = Math.round(+v); return Number.isFinite(x) ? Math.min(b, Math.max(a, x)) : d; };
const ms = (s: any = undefined) => { if (!s) return null; const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(String(s)); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)) : null; };

/** a record with every field present and in range (unknown line / hatching / repeat unit fall back) */
export function normalizeMarker(m: any = {}) {
  const r = m.repeat && UNITS.includes(m.repeat.unit) && +m.repeat.every >= 1 ? { every: Math.floor(+m.repeat.every), unit: m.repeat.unit } : null;
  return {
    id: m.id == null ? 0 : m.id, code: String(m.code || ''), name: String(m.name || ''), notes: String(m.notes || ''),
    start: m.start ? String(m.start) : '', finish: m.finish ? String(m.finish) : '',
    line: LINES.includes(m.line) ? m.line : 'solid', hatch: HATCHES.includes(m.hatch) ? m.hatch : 'none',
    thickness: clamp(m.thickness, 1, 6, 1), density: clamp(m.density, 1, 10, 5),
    display: m.display !== false, color: /^#[0-9a-f]{6}$/i.test(m.color || '') ? m.color : '#C2410C', repeat: r,
    textColor: m.textColor || '', bgColor: m.bgColor || '', url: String(m.url || ''),
  };
}

/** error keys of the Marker properties window ('start', 'finish', 'repeat', 'code'); others = the other rows, for the unique code */
export function validate(m: any = undefined, others: any = []): any {
  const e: any[] = [], s = ms(m.start), f = ms(m.finish);
  if (s == null) e.push('start');
  else if (m.finish && (f == null || f < s)) e.push('finish');
  if (m.repeat === undefined ? false : m.repeat === null ? false : !(m.repeat.every >= 1 && UNITS.includes(m.repeat.unit))) e.push('repeat');
  if (m.code && others.some((o: any = undefined) => o.code === m.code && !(m.id && o.id === m.id))) e.push('code');
  return e;
}

const addUnit = (t: any = undefined, k: any = undefined, every: any = undefined, unit: any = undefined) => {
  if (unit === 'hour') return t + k * every * 3600000;
  if (unit === 'day') return t + k * every * DAY;
  if (unit === 'week') return t + k * every * 7 * DAY;
  const d = new Date(t), mo = d.getUTCMonth() + k * every * (unit === 'year' ? 12 : 1), y = d.getUTCFullYear() + Math.floor(mo / 12), mm = ((mo % 12) + 12) % 12;
  const last = new Date(Date.UTC(y, mm + 1, 0)).getUTCDate(); // 31 Jan + 1 month = 29 Feb: the day is clamped, never rolled into March
  return Date.UTC(y, mm, Math.min(d.getUTCDate(), last), d.getUTCHours(), d.getUTCMinutes());
};

/** [{ from, to, n }] days from day0 (fractional) of the occurrences of one marker that touch [lo, hi]; a line has to === from */
export function occurrences(m: any = undefined, day0: any = undefined, lo: any = undefined, hi: any = undefined): any {
  if (!m.display) return [];
  const s = ms(m.start), f = ms(m.finish);
  if (s == null || (m.finish && (f == null || f < s))) return [];
  const len = f == null ? 0 : f - s, out = [];
  for (let k = 0; k < MAX_OCCURRENCES; k++) {
    const t = m.repeat ? addUnit(s, k, m.repeat.every, m.repeat.unit) : s;
    const from = (t - day0) / DAY, to = (t + len - day0) / DAY;
    if (from > hi) break;
    if (to >= lo) out.push({ from, to, n: k });
    if (!m.repeat) break;
  }
  return out;
}

/** css of one marker: a line (border-left) or a bar (background) */
export function css(m: any = undefined): any {
  const bar = !!m.finish;
  if (!bar) return { borderLeft: `${m.thickness}px ${({ solid: 'solid', dashed: 'dashed', dotted: 'dotted', dashdot: 'dashed' } as any)[m.line]} ${m.color}` };
  const gap = 12 - m.density, c = m.color, w = Math.max(1, Math.round(m.density / 3));
  const g = ({ none: `${c}22`, solid: c,
    diag: `repeating-linear-gradient(45deg, ${c} 0 ${w}px, transparent ${w}px ${gap}px)`, cross: `repeating-linear-gradient(45deg, ${c} 0 ${w}px, transparent ${w}px ${gap}px), repeating-linear-gradient(-45deg, ${c} 0 ${w}px, transparent ${w}px ${gap}px)`,
    horiz: `repeating-linear-gradient(0deg, ${c} 0 ${w}px, transparent ${w}px ${gap}px)`, vert: `repeating-linear-gradient(90deg, ${c} 0 ${w}px, transparent ${w}px ${gap}px)` } as any)[m.hatch];
  return { background: g, border: `1px solid ${c}` };
}

/** the shapes to draw: [{ key, x, w, bar, name, style }] for a chart ppd pixels a day */
export function shapes(list: any = undefined, day0: any = undefined, lo: any = undefined, hi: any = undefined, ppd: any = undefined): any {
  const out: any[] = [];
  for (const m of list.map(normalizeMarker)) for (const o of occurrences(m, day0, lo, hi)) {
    const bar = !!m.finish;
    out.push({ key: (m.id || m.code) + ':' + o.n, x: +(o.from * ppd).toFixed(1), w: bar ? +((o.to - o.from) * ppd).toFixed(1) : 0, bar, name: m.name || m.code, style: css(m) });
  }
  return out;
}

// ---- the Marker table (no free row creation in Spider's table: markers are added one by one, the id grows with every new object)
export const addMarker = (list: any = undefined, m: any = undefined) => [...list, { ...m, id: list.reduce((a: any = undefined, x: any = undefined) => Math.max(a, x.id || 0), 0) + 1 }];
export const removeMarker = (list: any = undefined, id: any = undefined) => list.filter((m: any = undefined) => m.id !== id);
export const sorted = (list: any, key: any = 'start') => list.slice().sort((a: any, b: any) => String(a[key] || '').localeCompare(String(b[key] || '')) || (a.id - b.id));
