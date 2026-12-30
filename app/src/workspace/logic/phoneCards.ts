export interface PhoneCardPair {
  label: string;
  value: string;
}

export interface PhoneCard {
  title: string;
  pairs: PhoneCardPair[];
}

export interface PhoneSpan {
  start: number;
  finish: number;
}

export interface PhoneBarPct {
  left: number;
  width: number;
}

export interface GanttPhoneItem {
  id: string;
  name: string;
  start: string;
  finish: string;
  critical: boolean;
  bar: PhoneBarPct | null;
}

const PRIMARY = /name|activity|project|title|file|task|nama|judul|kegiatan/i;
const CRIT = new Set(['#C2410C', '#E8636F', '#DC2626']);

export function primaryIndex(labels?: unknown[] | null): number { // the column that becomes the card title; the first field when none is a name
  const i = (labels || []).findIndex((l) => PRIMARY.test(String(l || '').trim()));
  return i >= 0 ? i : 0;
}

export function cardFromRow(labels?: unknown[] | null, values?: unknown[] | null, primary?: number | null): PhoneCard { // one row: title plus the other cells as label/value pairs
  const labs = (labels || []).map((l) => String(l ?? ''));
  const vals = (values || []).map((v) => (v == null ? '' : String(v)));
  const p = Number.isInteger(primary) ? (primary as number) : primaryIndex(labs);
  const pairs: PhoneCardPair[] = [];
  for (let i = 0; i < Math.max(labs.length, vals.length); i++) {
    if (i === p) continue;
    const label = labs[i] || '';
    const value = vals[i] || '';
    if (!label && !value) continue;
    pairs.push({ label, value });
  }
  return { title: vals[p] ?? '', pairs };
}

export function cardsFromTable(labels?: unknown[] | null, rows?: unknown[][] | null, primary?: number | null): PhoneCard[] {
  const p = primary == null ? primaryIndex(labels) : primary;
  return (rows || []).map((r) => cardFromRow(labels, r, p));
}

export function tableMark(labels?: unknown[] | null): { primary: number; labels: string[] } { // what the DOM marker writes onto a table: which column is the title, and each cell's label
  const labs = (labels || []).map((l) => String(l ?? '').replace(/\s+/g, ' ').trim());
  return { primary: primaryIndex(labs), labels: labs };
}

export function projectSpan(items?: Array<{ dayS?: number; dayF?: number }> | null): PhoneSpan { // earliest start and latest finish, in day-grid units; a one-day span when nothing is placed
  let start = Infinity, finish = -Infinity;
  for (const it of items || []) {
    if (!Number.isFinite(it.dayS) || !Number.isFinite(it.dayF)) continue;
    if (it.dayS! < start) start = it.dayS!;
    if (it.dayF! > finish) finish = it.dayF!;
  }
  if (!Number.isFinite(start) || finish < start) return { start: 0, finish: 1 };
  if (finish === start) return { start, finish: start + 1 };
  return { start, finish };
}

export function barPct(dayS: number, dayF: number, span: PhoneSpan): PhoneBarPct { // left and width as percents of the project span; a milestone keeps a visible sliver inside the track
  const spanW = Math.max(1, span.finish - span.start);
  const a = Math.min(dayS, dayF), b = Math.max(dayS, dayF);
  let left = ((a - span.start) / spanW) * 100;
  let width = ((b - a) / spanW) * 100;
  if (!(width > 0)) width = 1.5;
  if (left < 0) left = 0;
  if (left > 100) left = 100;
  if (left + width > 100) left = Math.max(0, 100 - width);
  if (left + width > 100) width = 100 - left;
  return { left, width };
}

export function rowCritical(row: any): boolean { // the Gantt row's critical ink, or an explicit flag
  if (!row) return false;
  if (row.critical === true || row.msCrit) return true;
  return CRIT.has(String(row.idColor || '').toUpperCase());
}

export function ganttPhoneModel(rows?: any[] | null): { span: PhoneSpan; items: GanttPhoneItem[] } { // activities only: name, dates, a bar across the project span, critical kept
  const acts = (rows || []).filter((r) => r && r.isAct && !r.isGroup && r.name);
  const placed = acts.filter((r) => r.placed !== false && Number.isFinite(r.dayS) && Number.isFinite(r.dayF));
  const span = projectSpan(placed);
  return {
    span,
    items: acts.map((r) => {
      const on = r.placed !== false && Number.isFinite(r.dayS) && Number.isFinite(r.dayF);
      return {
        id: r.aid || r.id || r.key,
        name: String(r.name),
        start: r.sd || '',
        finish: r.fd || '',
        critical: rowCritical(r),
        bar: on ? barPct(r.dayS, r.dayF, span) : null,
      };
    }),
  };
}

export const CARD_TABLES = '.yr-files__table, .home-tb, .nav-table'; // Projects list, Home recent table, the projects navigator
