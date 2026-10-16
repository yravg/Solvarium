// 2D-Modeling diagram (Spider help topic 2D-Modeling + 2D-Modeling settings): a grid of the works of a multi-storey project. Columns = the values of the first user
// field (sections, entrances), rows = the values of the second (floors); a cell holds the activities that carry both values. Every cell starts in the Background
// colour, turns to Performed earlier when its work was completed before the period, then to Performed during period when work happens in it.
// Pure. Built here from the settings the 2D-Modeling settings window has: General (period, Show, colours), Fields (two fields, sort order, delimiter column,
// Skip blank values). NOT built (open): the Current and Baseline Versions frame (separate columns / one column, deviation dimmed), the Activity Types page.
// ASSUMED (the help is silent): the period is [From, To] inclusive of both dates; an activity is "during" when it overlaps the period (a milestone when its date is in it).

export const DEFAULTS = () => ({ fx: '', fy: '', sortX: 'asc', sortY: 'asc', skipBlank: true, show: 'whole', from: '', to: '', step: 7, delim: '', useDelim: false,
  colors: { earlier: '#2F6B4F', during: '#D9482B', bg: '#EAE0CC' } });
export const SHOW = ['whole', 'start', 'datadate'];
/** stored settings normalised (every key present, unknown values back to the default) */
export function normalize(raw) {
  const d = DEFAULTS(), r = raw || {}, hex = (v, k) => (/^#[0-9A-Fa-f]{6}$/.test(v || '') ? v : d.colors[k]);
  return { fx: String(r.fx || ''), fy: String(r.fy || ''), sortX: r.sortX === 'desc' ? 'desc' : 'asc', sortY: r.sortY === 'desc' ? 'desc' : 'asc', skipBlank: r.skipBlank !== false,
    show: SHOW.includes(r.show) ? r.show : 'whole', from: r.from || '', to: r.to || '', step: Math.max(1, Math.round(Number(r.step)) || 7), delim: String(r.delim || ''), useDelim: !!r.useDelim,
    colors: { earlier: hex((r.colors || {}).earlier, 'earlier'), during: hex((r.colors || {}).during, 'during'), bg: hex((r.colors || {}).bg, 'bg') } };
}

const sortVals = (vals, dir) => {
  const num = vals.every(v => v !== '' && Number.isFinite(+v)), s = [...vals].sort((a, b) => (num ? +a - +b : String(a).localeCompare(String(b), 'en', { numeric: true })));
  return dir === 'desc' ? s.reverse() : s;
};
const dayOf = (iso, day0) => Math.floor((Date.parse(iso) - day0) / 864e5);

/** The period in engine days [a, b): From .. To inclusive. 'start' = the moment of From, 'datadate' = the data date `dd` (both: a one-day moment). */
export function periodOf(s, { day0, dd = 0, end = 0 }) {
  if (s.show === 'datadate') return { a: dd, b: dd + 1, moment: true };
  if (s.show === 'start') { const a = s.from ? dayOf(s.from, day0) : 0; return { a, b: a + 1, moment: true }; }
  return { a: s.from ? dayOf(s.from, day0) : 0, b: s.to ? dayOf(s.to, day0) + 1 : Math.max(1, end), moment: false };
}

/** rows: project.activities; value(id, code) -> field value; span(id) -> [start, endExclusive] in engine days.
 *  -> { xs, ys, cells: [{ x, y, state: 'earlier' | 'during' | 'bg', ids }], period }. xs may hold null (the empty delimiter column). */
export function build(project, value, span, settings, ctx) {
  const s = normalize(settings), per = periodOf(s, { ...ctx, end: ctx.end });
  if (!s.fx || !s.fy) return { xs: [], ys: [], cells: [], period: per };
  const cells = new Map(), X = new Set(), Y = new Set();
  for (const a of project.activities) {
    const x = String(value(a.id, s.fx) ?? ''), y = String(value(a.id, s.fy) ?? '');
    if (s.skipBlank && (x === '' || y === '')) continue;
    const [st, en] = span(a.id), milestone = en <= st;
    const during = per.moment ? (milestone ? st === per.a : st <= per.a && per.a < en) : (milestone ? st >= per.a && st < per.b : st < per.b && en > per.a);
    const earlier = !during && en <= per.a;
    const key = x + '\u0001' + y, c = cells.get(key) || { x, y, state: 'bg', ids: [] };
    c.ids.push(a.id); if (during) c.state = 'during'; else if (earlier && c.state !== 'during') c.state = 'earlier';
    cells.set(key, c); X.add(x); Y.add(y);
  }
  let xs = sortVals([...X], s.sortX);
  if (s.useDelim && s.delim && xs.includes(s.delim)) xs.splice(xs.indexOf(s.delim), 0, null);
  return { xs, ys: sortVals([...Y], s.sortY), cells: [...cells.values()], period: per };
}
