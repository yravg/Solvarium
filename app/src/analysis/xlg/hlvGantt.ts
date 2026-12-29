// HLV book, standard hourly sheet (canvas row 8, board 36, cards XLG-60..64, XLG-165). Pure: moments are integer minutes in the book's local
// time (fieldTime.js), hours are decimal hours. No DOM, no clock.
//   alignCutoff   XLG-60  a legacy midnight file on the 06:00 report day: the 00:00-06:00 gap filled from the Logbook or flagged
//   timescale     XLG-165 6 h columns on the 06:00 report day, midnight marks, month / day-name / day / hour bands, non-working shading
//   pairLegacyRows XLG-61 legacy Plan / Actual / Forecast row pairs -> one activity with three layers, links from the Q formulas, h/24
//   closePeriod / moveWithLock XLG-62 close a DPR period (no values pasted) and an edit that cannot move a closed date
//   splitText / textOf / transitHours / isInterface XLG-63 bilingual text, transit nm / kn, interface rows of another vessel
//   printPlan     XLG-64  the 2-week look-ahead print preset: 16 days of 6 h columns on A3, header rows repeated, sign-off
// Refusals throw an Error naming the field.
import { DAY, weekday, round, fmtDay } from './fieldTime.ts';

export interface HlvCalendar {
  name: string;
  week: number[];
  holidays?: number[];
  continuous?: boolean;
}

export interface HlvSpan {
  start: number | null;
  finish: number | null;
  hours?: number | null;
}

export interface HlvActivity {
  id: string;
  text: string;
  base: HlvSpan | null;
  actual: HlvSpan | null;
  forecast: HlvSpan | null;
  rows?: number[];
  preds?: string[];
  party?: string | null;
  [k: string]: unknown;
}

export interface HlvLegacyRow {
  row: number;
  id?: string | null;
  text?: string | null;
  kind: string;
  start?: number | null;
  finish?: number | null;
  dur?: number | string | null;
  pred?: string | null;
}

export interface HlvClosedPeriod {
  dpr: string;
  from: number;
  to: number;
  closedAt: number;
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const CAL_247: HlvCalendar = { name: '24/7', week: [1, 1, 1, 1, 1, 1, 1], holidays: [], continuous: true };
const int = (v: number, k: string): number => { if (!Number.isInteger(v)) throw new Error(`hlvGantt: ${k} must be whole minutes`); return v; };

/** The report-day cut-off at or after the last moment a legacy file reports, and how its gap is covered by Logbook rows. */
export function alignCutoff({ dataEnd, dayStart = 360, logbook = [] }: { dataEnd: number; dayStart?: number; logbook?: Array<{ start: number; end: number }> }) {
  int(dataEnd, 'dataEnd'); int(dayStart, 'dayStart');
  const off = ((dataEnd - dayStart) % DAY + DAY) % DAY, cutoff = off ? dataEnd + DAY - off : dataEnd;
  const parts = logbook.map((r): [number, number] => [Math.max(int(r.start, 'logbook start'), dataEnd), Math.min(int(r.end, 'logbook end'), cutoff)]).filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  let covered = 0, at = dataEnd;
  for (const [a, b] of parts) { const s = Math.max(a, at); if (b > s) { covered += b - s; at = b; } }
  const gap = cutoff - dataEnd;
  return { cutoff, gap: { from: dataEnd, to: cutoff, hours: round(gap / 60, 2) }, coveredHours: round(covered / 60, 2), missingHours: round((gap - covered) / 60, 2), status: gap === 0 ? 'none' : covered === gap ? 'filled' : 'flagged' };
}

/** Columns of colMin minutes from `from` to `to` (both on a column edge of the report day) with their bands and shading. */
export function timescale({ from, to, colMin = 360, dayStart = 360, cal = CAL_247 }: { from: number; to: number; colMin?: number; dayStart?: number; cal?: HlvCalendar }) {
  int(from, 'from'); int(to, 'to'); int(colMin, 'colMin');
  if (colMin <= 0 || DAY % colMin) throw new Error('hlvGantt: colMin must divide 1440');
  if ((((from - dayStart) % colMin) + colMin) % colMin) throw new Error('hlvGantt: from is not on a column edge');
  if (to <= from || (to - from) / colMin > 2000) throw new Error('hlvGantt: window must hold 1 to 2000 columns');
  const hol = new Set(cal.holidays || []);
  const cols: Array<{ start: number; hour: string; date: string; dow: string; month: string; reportDay: number; midnight: boolean; reportStart: boolean; shaded: boolean }> = [];
  for (let t = from; t < to; t += colMin) {
    const day = Math.floor(t / DAY), d = new Date(t * 60000), wd = weekday(day) as number, mod = ((t % DAY) + DAY) % DAY;
    cols.push({
      start: t, hour: String(d.getUTCHours()).padStart(2, '0'), date: String(d.getUTCDate()).padStart(2, '0'), dow: DOW[wd], month: MON[d.getUTCMonth()] + ' ' + d.getUTCFullYear(),
      reportDay: Math.floor((t - dayStart) / DAY), midnight: mod === 0, reportStart: mod === dayStart,
      shaded: !cal.continuous && (!cal.week[wd] || hol.has(day)),
    });
  }
  const days: Array<{ reportDay: number; label: string; cells: number }> = [];
  for (const c of cols) { const last = days[days.length - 1]; if (last && last.reportDay === c.reportDay) last.cells++; else days.push({ reportDay: c.reportDay, label: fmtDay(c.reportDay * DAY + dayStart) as string, cells: 1 }); }
  return { cols, days, perDay: DAY / colMin };
}

/** Hours of a legacy duration cell: '=6/24', '6/24' or a day fraction (0.25) */
export function hoursOf(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return round(v * 24, 2) as number;
  const m = /^=?\s*(\d+(?:\.\d+)?)\s*\/\s*24\s*$/.exec(String(v == null ? '' : v));
  return m ? (round(+m[1], 2) as number) : null;
}
const KINDS = new Set(['Plan', 'Actual', 'Forecast']);
const norm = (s: unknown): string => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
const refs = (f: unknown): number[] => [...String(f || '').matchAll(/\$?Q\$?(\d+)/g)].map((m) => +m[1]);

/** Legacy rows { row, id, text, kind, start, finish, dur, pred } -> activities with base / actual / forecast layers. A row without a
 *  kind is narrative (to notes); an Actual row with no Plan or Forecast goes to the Logbook; a Forecast row with no Plan is a new
 *  activity; a row matched only by a text that repeats among the Plan rows is paired with the nearest Plan row above and listed to confirm. */
export function pairLegacyRows(rows: HlvLegacyRow[]) {
  if (!Array.isArray(rows)) throw new Error('hlvGantt: rows must be a list');
  interface WorkGroup extends HlvActivity { rows: number[]; preds: string[]; predRefs?: number[] }
  const groups: WorkGroup[] = [], byId = new Map<string, WorkGroup>(), byText = new Map<string, Array<{ g: WorkGroup; row: number }>>(), ofRow = new Map<number, WorkGroup>();
  const notes: Array<{ row: number; text: string }> = [], logbook: Array<{ row: number; id: string | null; text: string; start: number | null; finish: number | null }> = [];
  const unpaired: Array<{ row: number; id: string | null; kind: string; reason: string }> = [], confirm: Array<{ row: number; kind: string; text: string; id: string; candidates: number }> = [];
  const layer = (r: HlvLegacyRow): HlvSpan => ({ start: r.start ?? null, finish: r.finish ?? null, hours: hoursOf(r.dur) });
  const join = (g: WorkGroup, r: HlvLegacyRow): void => {
    const k = r.kind === 'Plan' ? 'base' : r.kind === 'Actual' ? 'actual' : 'forecast', l = layer(r), o = g[k];
    g[k] = o ? { start: Math.min((o.start ?? l.start) as number, (l.start ?? o.start) as number), finish: Math.max((o.finish ?? l.finish) as number, (l.finish ?? o.finish) as number), hours: round((o.hours || 0) + (l.hours || 0), 2) as number } : l;
    g.rows.push(r.row); ofRow.set(r.row, g);
  };
  const open = (r: HlvLegacyRow, id: string): WorkGroup => { const g: WorkGroup = { id, text: String(r.text || ''), base: null, actual: null, forecast: null, rows: [], preds: [], predRefs: [] }; groups.push(g); byId.set(id, g); return g; };
  const sorted = [...rows].sort((a, b) => a.row - b.row);
  for (const r of sorted) {
    if (!KINDS.has(r.kind)) { if (String(r.text || '').trim()) notes.push({ row: r.row, text: String(r.text).trim() }); continue; }
    if (r.kind !== 'Plan') continue;
    const id = String(r.id || '').trim() || 'ROW' + r.row, g = byId.get(id) || open(r, id);
    join(g, r);
    const t = norm(r.text); if (!byText.has(t)) byText.set(t, []); byText.get(t)!.push({ g, row: r.row });
  }
  for (const r of sorted) {
    if (r.kind !== 'Actual' && r.kind !== 'Forecast') continue;
    const id = String(r.id || '').trim();
    let g: WorkGroup | undefined = id ? byId.get(id) : undefined;
    if (!g && !id) {
      const c = byText.get(norm(r.text)) || [];
      if (c.length === 1) g = c[0].g;
      else if (c.length > 1) { const above = c.filter((x) => x.row < r.row); g = (above.length ? above[above.length - 1] : c[0]).g; confirm.push({ row: r.row, kind: r.kind, text: String(r.text || ''), id: g.id, candidates: c.length }); }
    }
    if (g) { join(g, r); continue; }
    if (r.kind === 'Actual') { logbook.push({ row: r.row, id: id || null, text: String(r.text || ''), start: r.start ?? null, finish: r.finish ?? null }); unpaired.push({ row: r.row, id: id || null, kind: 'Actual', reason: 'actual-only' }); }
    else { join(open(r, id || 'ROW' + r.row), r); unpaired.push({ row: r.row, id: id || null, kind: 'Forecast', reason: 'forecast-only' }); }
  }
  for (const r of sorted) if (KINDS.has(r.kind) && ofRow.has(r.row)) { const g = ofRow.get(r.row)!; for (const q of refs(r.pred)) g.predRefs!.push(q); }
  let links = 0;
  for (const g of groups) {
    const seen = new Set<string>();
    for (const q of g.predRefs || []) { const p = ofRow.get(q); if (p && p !== g && !seen.has(p.id)) { seen.add(p.id); g.preds.push(p.id); links++; } }
    delete g.predRefs;
  }
  return { activities: groups, logbook, notes, unpaired, confirm, links, counts: { plan: rows.filter((r) => r.kind === 'Plan').length, actual: rows.filter((r) => r.kind === 'Actual').length, forecast: rows.filter((r) => r.kind === 'Forecast').length } };
}

/** Close the DPR period [from, to): the periods list gains it, nothing is written as values; refused when already closed or an earlier
 *  period is still open. Counts the activities with actual time inside it and the finishes. */
export function closePeriod({ periods = [], dpr, from, to, at, acts = [] }: { periods?: HlvClosedPeriod[]; dpr: string; from: number; to: number; at: number; acts?: HlvActivity[] }) {
  int(from, 'from'); int(to, 'to'); int(at, 'at');
  if (to <= from) throw new Error('hlvGantt: period must end after it starts');
  if (periods.some((p) => p.dpr === dpr)) throw new Error(`hlvGantt: ${dpr} is already closed`);
  const last = periods.reduce((m, p) => Math.max(m, p.to), -Infinity);
  if (periods.length && from !== last) throw new Error(`hlvGantt: ${dpr} must start where the last closed period ends`);
  const inside = acts.filter((a) => a.actual && a.actual.start != null && a.actual.start < to && (a.actual.finish == null || a.actual.finish > from));
  const finishes = inside.filter((a) => a.actual!.finish != null && a.actual!.finish > from && a.actual!.finish <= to).length;
  return { periods: [...periods, { dpr, from, to, closedAt: at }], closedUntil: to, activities: inside.length, finishes, writes: [] as unknown[] };
}

/** Move activity `id` by `delta` minutes and push its finish-to-start successors. An activity with an actual finish at or before
 *  `closedUntil` is locked: an edit on it is refused and a push never moves it; an actual start before closedUntil stays. */
export function moveWithLock({ acts, closedUntil, id, delta }: { acts: HlvActivity[]; closedUntil: number; id: string; delta: number }) {
  int(delta, 'delta');
  const by = new Map(acts.map((a) => [a.id, { ...a }])), locked = (a: HlvActivity): boolean => !!(a.actual && a.actual.finish != null && a.actual.finish <= closedUntil);
  const a0 = by.get(id); if (!a0) throw new Error(`hlvGantt: no activity ${id}`);
  if (locked(a0)) return { acts: [...by.values()], moved: [] as string[], refused: [id] };
  const succ = new Map<string, string[]>(); for (const a of by.values()) for (const p of a.preds || []) { if (!succ.has(p)) succ.set(p, []); succ.get(p)!.push(a.id); }
  const span = (a: HlvActivity): HlvSpan => (a.forecast || a.base)!;
  const moved: string[] = [], refused: string[] = [];
  const shift = (a: HlvActivity, d: number): void => { const s = span(a); const keepStart = a.actual && a.actual.start != null && a.actual.start < closedUntil; a.forecast = { ...s, start: keepStart ? s.start : (s.start ?? 0) + d, finish: (s.finish ?? 0) + d }; moved.push(a.id); };
  shift(a0, delta);
  const queue = [id];
  while (queue.length) {
    const p = by.get(queue.shift()!)!;
    for (const sid of succ.get(p.id) || []) {
      const s = by.get(sid)!, need = (span(p).finish ?? 0) - (span(s).start ?? 0);
      if (need <= 0) continue;
      if (locked(s)) { if (!refused.includes(sid)) refused.push(sid); continue; }
      shift(s, need); queue.push(sid);
    }
  }
  return { acts: [...by.values()], moved, refused };
}

/** 'Stairways and gratings 通道与平台' -> { en, local }: the local text starts at the first character above U+2E7F (CJK, Thai ...). */
export function splitText(s: unknown): { en: string; local: string } {
  const t = String(s || ''), i = [...t].findIndex((c) => (c.codePointAt(0) ?? 0) > 0x2e7f);
  if (i < 0) return { en: t.trim(), local: '' };
  const cs = [...t]; return { en: cs.slice(0, i).join('').trim(), local: cs.slice(i).join('').trim() };
}
export function textOf(act: { text?: string } | Record<string, unknown>, mode: 'en' | 'local' | 'both' | string = 'en'): string {
  const { en, local } = splitText((act as { text?: string }).text);
  if (mode === 'local') return local || en;
  if (mode === 'both') return local ? en + ' / ' + local : en;
  return en;
}
/** Sailing hours of a transit, one decimal */
export function transitHours(nm: number, kn: number): number {
  if (!(nm >= 0) || !(kn > 0)) throw new Error('hlvGantt: transit needs nm >= 0 and kn > 0');
  return round(nm / kn, 1) as number;
}
export const isInterface = (act: { party?: string | null } | Record<string, unknown>, ownVessel: string): boolean => {
  const party = (act as { party?: string | null }).party;
  return !!(party && party !== ownVessel);
};

/** The 2-week look-ahead print preset: rows done before the window collapse to one line, the rest page by rowsPerPage; every page repeats
 *  the header rows and carries the sign-off block. */
export function printPlan({ acts, windowFrom, days = 16, colMin = 360, rowsPerPage = 40, headerRows = 3, paper = 'A3 landscape' }: {
  acts: HlvActivity[]; windowFrom: number; days?: number; colMin?: number; rowsPerPage?: number; headerRows?: number; paper?: string;
}) {
  int(windowFrom, 'windowFrom');
  if (!(rowsPerPage > 0) || !Number.isInteger(days) || days < 1) throw new Error('hlvGantt: print needs days >= 1 and rowsPerPage > 0');
  const to = windowFrom + days * DAY, span = (a: HlvActivity): HlvSpan | null => a.forecast || a.actual || a.base;
  const done = acts.filter((a) => a.actual && a.actual.finish != null && a.actual.finish <= windowFrom);
  const rows = acts.filter((a) => !done.includes(a) && span(a) && (span(a)!.start ?? Infinity) < to);
  const lines = rows.length + (done.length ? 1 : 0), pages: Array<{ page: number; first: number; last: number }> = [];
  for (let i = 0, p = 1; i < lines; i += rowsPerPage, p++) pages.push({ page: p, first: i + 1, last: Math.min(lines, i + rowsPerPage) });
  return { paper, cols: days * DAY / colMin, windowFrom, windowTo: to, collapsed: done.length, rows: rows.map((a) => a.id), headerRows, repeatRows: `1:${headerRows}`, signOff: ['Prepared', 'Checked', 'Acknowledged'], pages };
}
