// 2D-Modeling diagram (Spider help topic 2D-Modeling + 2D-Modeling settings): a grid of the works of a multi-storey project. Columns = the values of the first user
// field (sections, entrances), rows = the values of the second (floors); a cell holds the activities that carry both values. Every cell starts in the Background
// colour, turns to Performed earlier when its work was completed before the period, then to Performed during period when work happens in it.
// Pure. Built here from the settings the 2D-Modeling settings window has: General (period, Show, colours), Fields (two fields, sort order, delimiter column,
// Skip blank values). NOT built (open): the Current and Baseline Versions frame (separate columns / one column, deviation dimmed), the Activity Types page.
// ASSUMED (the help is silent): the period is [From, To] inclusive of both dates; an activity is "during" when it overlaps the period (a milestone when its date is in it).

export const SHOW: string[] = ['whole', 'start', 'datadate'];
export type Model2dShowMode = 'whole' | 'start' | 'datadate';
export type Model2dSortDir = 'asc' | 'desc';
export type Model2dCellState = 'earlier' | 'during' | 'bg';

export interface Model2dColors {
  earlier: string;
  during: string;
  bg: string;
  [key: string]: string;
}

export interface Model2dSettings {
  fx: string;
  fy: string;
  sortX: Model2dSortDir;
  sortY: Model2dSortDir;
  skipBlank: boolean;
  show: Model2dShowMode;
  from: string;
  to: string;
  step: number;
  delim: string;
  useDelim: boolean;
  colors: Model2dColors;
  [key: string]: unknown;
}

export interface Model2dPeriod {
  a: number;
  b: number;
  moment: boolean;
}

export interface Model2dCell {
  x: string;
  y: string;
  state: Model2dCellState;
  ids: string[];
}

export interface Model2dBuildResult {
  xs: Array<string | null>;
  ys: string[];
  cells: Model2dCell[];
  period: Model2dPeriod;
}

export interface Model2dContext {
  day0: number;
  dd?: number;
  end?: number;
}

export const DEFAULTS = (): Model2dSettings => ({
  fx: '', fy: '', sortX: 'asc', sortY: 'asc', skipBlank: true, show: 'whole', from: '', to: '', step: 7, delim: '', useDelim: false,
  colors: { earlier: '#2F6B4F', during: '#C2410C', bg: '#EBEBEB' },
});

/** stored settings normalised (every key present, unknown values back to the default) */
export function normalize(raw: unknown): Model2dSettings {
  const d = DEFAULTS(), r = ((raw && typeof raw === 'object' ? raw : {}) as Partial<Record<string, unknown>>);
  const colorsRaw = (r.colors || {}) as Partial<Record<keyof Model2dColors, unknown>>;
  const hex = (v: unknown, k: keyof Model2dColors): string => (typeof v === 'string' && /^#[0-9A-Fa-f]{6}$/.test(v) ? v : d.colors[k]);
  return {
    fx: String(r.fx || ''), fy: String(r.fy || ''), sortX: r.sortX === 'desc' ? 'desc' : 'asc', sortY: r.sortY === 'desc' ? 'desc' : 'asc', skipBlank: r.skipBlank !== false,
    show: SHOW.includes(String(r.show || '')) ? (r.show as Model2dShowMode) : 'whole', from: String(r.from || ''), to: String(r.to || ''), step: Math.max(1, Math.round(Number(r.step)) || 7), delim: String(r.delim || ''), useDelim: !!r.useDelim,
    colors: { earlier: hex(colorsRaw.earlier, 'earlier'), during: hex(colorsRaw.during, 'during'), bg: hex(colorsRaw.bg, 'bg') },
  };
}

const sortVals = (vals: string[], dir: Model2dSortDir): string[] => {
  const num = vals.every(v => v !== '' && Number.isFinite(+v)), s = [...vals].sort((a, b) => (num ? +a - +b : String(a).localeCompare(String(b), 'en', { numeric: true })));
  return dir === 'desc' ? s.reverse() : s;
};
const dayOf = (iso: string, day0: number): number => Math.floor((Date.parse(iso) - day0) / 864e5);

/** The period in engine days [a, b): From .. To inclusive. 'start' = the moment of From, 'datadate' = the data date `dd` (both: a one-day moment). */
export function periodOf(s: Model2dSettings, { day0, dd = 0, end = 0 }: Model2dContext): Model2dPeriod {
  if (s.show === 'datadate') return { a: dd, b: dd + 1, moment: true };
  if (s.show === 'start') { const a = s.from ? dayOf(s.from, day0) : 0; return { a, b: a + 1, moment: true }; }
  return { a: s.from ? dayOf(s.from, day0) : 0, b: s.to ? dayOf(s.to, day0) + 1 : Math.max(1, end), moment: false };
}

/** rows: project.activities; value(id, code) -> field value; span(id) -> [start, endExclusive] in engine days.
 *  -> { xs, ys, cells: [{ x, y, state: 'earlier' | 'during' | 'bg', ids }], period }. xs may hold null (the empty delimiter column). */
export function build(
  project: { activities: Array<{ id: string }> },
  value: (id: string, code: string) => unknown,
  span: (id: string) => [number, number],
  settings: unknown,
  ctx: Model2dContext,
): Model2dBuildResult {
  const s = normalize(settings), per = periodOf(s, { ...ctx, end: ctx.end });
  if (!s.fx || !s.fy) return { xs: [], ys: [], cells: [], period: per };
  const cells = new Map<string, Model2dCell>(), X = new Set<string>(), Y = new Set<string>();
  for (const a of project.activities) {
    const x = String(value(a.id, s.fx) ?? ''), y = String(value(a.id, s.fy) ?? '');
    if (s.skipBlank && (x === '' || y === '')) continue;
    const [st, en] = span(a.id), milestone = en <= st;
    const during = per.moment ? (milestone ? st === per.a : st <= per.a && per.a < en) : (milestone ? st >= per.a && st < per.b : st < per.b && en > per.a);
    const earlier = !during && en <= per.a;
    const key = x + '\u0001' + y, c: Model2dCell = cells.get(key) || { x, y, state: 'bg', ids: [] };
    c.ids.push(a.id); if (during) c.state = 'during'; else if (earlier && c.state !== 'during') c.state = 'earlier';
    cells.set(key, c); X.add(x); Y.add(y);
  }
  const xs: Array<string | null> = sortVals([...X], s.sortX);
  if (s.useDelim && s.delim && xs.includes(s.delim)) xs.splice(xs.indexOf(s.delim), 0, null);
  return { xs, ys: sortVals([...Y], s.sortY), cells: [...cells.values()], period: per };
}
