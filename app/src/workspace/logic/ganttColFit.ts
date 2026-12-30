export interface ColDefLike {
  key?: string;
  k?: string;
}

export interface ColListsLike {
  sp?: ColDefLike[];
  p6?: ColDefLike[];
  lay?: ColDefLike[];
}

export interface GanttColRow {
  a?: unknown;
  lvl?: number;
  [key: string]: unknown;
}

export interface GanttColSummary {
  dur?: unknown;
  sd?: unknown;
  fd?: unknown;
  layCells?: unknown[];
}

export interface TextsOfColOptions {
  colText?: (k: string, a: any) => unknown;
  expand?: ((r: GanttColRow) => GanttColRow) | unknown;
  sum?: GanttColSummary | unknown;
}

export type FitWidthText = string | { text?: unknown; extraPx?: number } | null | undefined;

const FIELD_OF: Record<string, string> = { id: 'id', name: 'name', code: 'code', dur: 'dur', sd: 'sd', fd: 'fd', tf: 'tf', chg: 'change' };
const LISTS: ReadonlyArray<readonly [keyof ColListsLike, string]> = [['sp', 'spCells'], ['p6', 'p6Cells'], ['lay', 'layCells']];
const P6_DEFS: ColDefLike[] = [{ key: 'p6s' }, { key: 'p6f' }, { key: 'p6d' }];

const matchesDef = (d: ColDefLike | null | undefined, k: string): boolean => {
  if (!d) return false;
  const dk = String(d.key || ''), kk = String(d.k || '');
  return dk === k || kk === k || (k.startsWith('sp_') && kk === k.slice(3));
};

function posOf(k: string, lists: ColListsLike | null | undefined): [string, number] | null {
  for (const [ln, an] of LISTS) {
    const defs = ln === 'p6' ? P6_DEFS : ((lists || {})[ln] || []);
    const i = defs.findIndex((d) => matchesDef(d, k));
    if (i >= 0) return [an, i];
  }
  return null;
}

export function rowText(col: unknown, r: GanttColRow | null | undefined, lists: ColListsLike | unknown): string {
  const ls = (lists || null) as ColListsLike | null;
  const k = String(col == null ? '' : col);
  const f = FIELD_OF[k];
  if (f) return String((r && r[f]) ?? '');
  const pos = posOf(k, ls);
  if (!pos) return '';
  const arr = (r && r[pos[0]]) as Array<{ text?: unknown } | undefined> | undefined;
  return String((arr && arr[pos[1]] && arr[pos[1]]!.text) ?? '');
}

export function sumTextOfCol(col: unknown, sum: GanttColSummary | null | undefined, lists: ColListsLike | unknown): string | null {
  const ls = (lists || null) as ColListsLike | null;
  if (!sum) return null;
  const k = String(col == null ? '' : col);
  if (k === 'dur' || k === 'sd' || k === 'fd') return sum[k] == null ? null : String(sum[k]);
  if (sum.layCells) {
    const defs = (ls && ls.lay) || [];
    const i = defs.findIndex((d) => matchesDef(d, k));
    if (i >= 0 && sum.layCells[i] != null) return String(sum.layCells[i]);
  }
  return null;
}

export function textsOfCol(
  col: unknown,
  rows: Array<GanttColRow | null | undefined> | null | undefined,
  lists: ColListsLike | unknown,
  o: TextsOfColOptions = {},
): Array<string | { text: string; extraPx: number }> | null {
  const ls = (lists || null) as ColListsLike | null;
  const k = String(col == null ? '' : col);
  const f = FIELD_OF[k];
  const hasCol = !!f || !!posOf(k, ls);
  if (!hasCol) return null;
  const colText = o.colText, out: Array<string | { text: string; extraPx: number }> = [];
  const expandFn = typeof o.expand === 'function' ? (o.expand as (r: GanttColRow) => GanttColRow) : null;
  for (const r of rows || []) {
    if (!r) continue;
    let s: string;
    if (r.a && colText) {
      const v = colText(k, r.a);
      s = v !== undefined ? String(v) : rowText(k, expandFn ? expandFn(r) : r, ls);
    } else {
      s = rowText(k, r.a && expandFn ? expandFn(r) : r, ls);
    }
    if (k === 'name' && r.lvl) out.push({ text: s, extraPx: r.lvl * 12 });
    else out.push(s);
  }
  const st = sumTextOfCol(k, (o.sum || null) as GanttColSummary | null, ls);
  if (st != null) out.push(st);
  return out;
}

export function fitWidth(label: unknown, texts: FitWidthText[] | null | undefined, extraPx = 0): number {
  let px = (String(label == null ? '' : label).length + 2) * 7 + 16;
  for (const t of texts || []) {
    const obj = !!t && typeof t === 'object';
    const s = String(obj ? ((t as { text?: unknown }).text ?? '') : (t ?? ''));
    const pad = obj && (t as { extraPx?: number }).extraPx ? (t as { extraPx: number }).extraPx : extraPx;
    const w = s.length * 7 + 16 + pad;
    if (w > px) px = w;
  }
  return Math.max(28, Math.min(700, Math.round(px)));
}
