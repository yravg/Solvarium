// A-02 (F09 Table): what a screen reader announces for a cell and a column, the ARIA indexes of a windowed grid, and the cursor keys of the grid
// (arrows, Home / End, Ctrl+Home / Ctrl+End, PageUp / PageDown). Pure: no React, no DOM. F09Window.tsx renders what these functions return.
//
// Indexes: the header is row 1 and the row-number gutter is column 1, so the first data cell is aria-rowindex 2 / aria-colindex 2 whatever part of the
// windowed table is in the DOM. The spoken "row 3 of 36" counts data rows only (the header is not a row of data).
// ASSUMED: Tab stays cell to cell (Spider and spreadsheet habit); F6 (the shell's next-view key) is the advised way out (WCAG 2.1.2), named in the grid's description.

export type TranslatorFn = (key: string, params?: Record<string, unknown>) => string;

export interface GridCursorPos {
  r: number;
  c: number;
}

export interface GridCursorSize {
  rows: number;
  cols: number;
  page: number;
}

export interface CellNameInput {
  field: string;
  text: string | number | null | undefined;
  unit?: string;
  row: string;
  r: number;
  n: number;
  editable?: boolean;
  ro?: boolean;
  critical?: boolean;
}

export interface HeaderNameInput {
  name: string;
  c: number;
  cols: number;
  dir?: string | null;
}

export interface PressableProps {
  tabIndex: number;
  onClick: (e: any) => void;
  onKeyDown: (e: any) => void;
  role?: string;
}

export const rowIndex = (r: number): number => r + 2;
export const colIndex = (c: number): number => c + 2;
/** aria-rowcount / aria-colcount: the data rows plus the header, the columns plus the gutter. */
export const rowCount = (nRows: number): number => nRows + 1;
export const colCount = (nCols: number): number => nCols + 1;

/**
 * The cell the cursor lands on after a key, or null when the key is not a cursor key. pos = { r, c }, size = { rows, cols, page }
 * (page = rows per screen). Moves stop at the edges; Tab is the same as the horizontal arrows (ASSUMED above).
 */
export function moveCursor(key: string, pos: GridCursorPos, size: GridCursorSize, ctl = false, shift = false): GridCursorPos | null {
  const last = { r: Math.max(0, size.rows - 1), c: Math.max(0, size.cols - 1) }, page = Math.max(1, (size.page | 0) - 1);
  const clamp = (r: number, c: number): GridCursorPos => ({ r: Math.max(0, Math.min(last.r, r)), c: Math.max(0, Math.min(last.c, c)) });
  switch (key) {
    case 'ArrowDown': return clamp(pos.r + 1, pos.c);
    case 'ArrowUp': return clamp(pos.r - 1, pos.c);
    case 'ArrowRight': return clamp(pos.r, pos.c + 1);
    case 'ArrowLeft': return clamp(pos.r, pos.c - 1);
    case 'Tab': return clamp(pos.r, pos.c + (shift ? -1 : 1));
    case 'Home': return ctl ? clamp(0, 0) : clamp(pos.r, 0);
    case 'End': return ctl ? clamp(last.r, last.c) : clamp(pos.r, last.c);
    case 'PageDown': return clamp(pos.r + page, pos.c);
    case 'PageUp': return clamp(pos.r - page, pos.c);
    default: return null;
  }
}

/** The unit as a spoken word: the engine's 'wd' / 'd' / 'h' (anything else is spoken as it is written). */
export function unitWord(t: TranslatorFn, unit: string | null | undefined): string {
  return unit === 'wd' ? t('ws.uia.a2_unit_wd') : unit === 'd' ? t('ws.uia.a2_unit_d') : unit === 'h' ? t('ws.uia.a2_unit_h') : (unit || '');
}

/**
 * The accessible name of a data cell: "Duration, 8 working days, 1.2.1 Excavate pile caps, row 3 of 36, editable, critical".
 * o = { field, text, unit, row (label of the row: id and name), r (0-based), n (rows), editable, ro (viewer), critical }.
 */
export function cellName(t: TranslatorFn, o: CellNameInput): string {
  const value = (o.text === '' || o.text == null) ? t('ws.uia.a2_empty_value') : String(o.text) + (o.unit ? ' ' + unitWord(t, o.unit) : '');
  const state = o.ro ? t('ws.uia.a2_readonly') : o.editable ? t('ws.uia.a2_editable') : t('ws.uia.a2_calculated');
  return [o.field, value, o.row, t('ws.uia.a2_row_of', { r: o.r + 1, n: o.n }), state, o.critical ? t('ws.uia.a2_critical') : ''].filter(Boolean).join(', ');
}

/** aria-sort value of a column: 'ascending' | 'descending' | 'none'. dir = the sort direction of the column ('asc' | 'desc') or falsy. */
export const ariaSort = (dir: string | null | undefined): 'ascending' | 'descending' | 'none' => (dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : 'none');

/** "Start, column 5 of 8, sorted ascending" (c = 0-based data column; the gutter is column 1 of the count). */
export function headerName(t: TranslatorFn, o: HeaderNameInput): string {
  const s = o.dir === 'asc' ? t('ws.uia.a2_sorted_asc') : o.dir === 'desc' ? t('ws.uia.a2_sorted_desc') : '';
  return [t('ws.uia.a2_col_of', { name: o.name, c: colIndex(o.c), n: colCount(o.cols) }), s].filter(Boolean).join(', ');
}

/** The label of a row for a cell name: the id and the name, once when they are the same. */
export const rowLabel = (row: { id?: unknown; name?: unknown } | null | undefined): string => {
  const id = row && row.id != null ? String(row.id) : '', nm = row && row.name != null ? String(row.name) : '';
  return !nm || nm === id ? id : (id ? id + ' ' : '') + nm;
};

/** The columns whose cells are row headers: a cell reads together with its activity. */
export const isRowHeaderKey = (key: string): boolean => key === 'id' || key === 'name';

/**
 * Keyboard for a click-to-pick row, header or shape (A-02 audit: no pointer-only control). Spread the result over the element in place of onClick:
 * it is a tab stop, Enter / Space pick it (Enter opens when `open` is given), Up / Down move to the neighbouring row. `role` names a non-row shape ('button').
 */
export function pressable(pick: (e: unknown) => void, open?: ((e: unknown) => void) | null, role?: string): PressableProps {
  const p: PressableProps = {
    tabIndex: 0, onClick: pick,
    onKeyDown(e) {
      if (e.target !== e.currentTarget) return;   // a field inside the row keeps its own keys
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); (e.key === 'Enter' && open ? open : pick)(e); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const n = e.key === 'ArrowDown' ? e.currentTarget.nextElementSibling : e.currentTarget.previousElementSibling;
        if (n && n.tabIndex === 0) { e.preventDefault(); n.focus?.(); }
      }
    },
  };
  if (role) p.role = role;
  return p;
}
