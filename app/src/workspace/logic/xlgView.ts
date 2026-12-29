// XLG-5 workbook viewer logic (F115): a workbook as sheets of typed cells, read-only, and the cells that differ from another copy. Pure.
//   readBook(bytes) -> [{ name, hidden, cells: [{ ref, f, v, s, date }], merges: ['A1:C1'] }]   sheets in tab order; shared formulas expanded
//       (xlsxNtp.js ntpSheetCells), date = the cell's style is a date format
//   changedCells(before, after) -> Map(sheet name -> Set(ref))   per sheet of `after`: refs whose value or formula differs from `before`
//       (a sheet missing from `before`: every cell)
//   dateStyles(stylesXml) -> Set(cellXfs index) whose number format is a date (built-in 14-22, 45-47, or a code with d / m / y outside
//       quotes and [..] sections)
//   cellText(cell) -> the shown text: a date style as yyyy-mm-dd, an error as its code, TRUE / FALSE, a number to 12 significant digits
import { strFromU8 } from 'fflate';
import { safeUnzip } from '../../io/safeZip.ts';
import { toU8, listSheets, parseSharedStrings, serialToIso } from '../../io/xlsxGantt.js';
import { ntpSheetCells } from '../../io/xlsxNtp.ts';

export interface XlgCell {
  ref: string;
  f?: string | null;
  v?: unknown;
  s?: number;
  date?: boolean;
}

export interface XlgSheet {
  name: string;
  hidden?: boolean;
  cells: XlgCell[];
  merges?: string[];
}

const BUILTIN_DATES = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);

export function dateStyles(stylesXml: string | null | undefined): Set<number> {
  const codes = new Map<number, string>([...(stylesXml || '').matchAll(/<numFmt\b[^>]*\bnumFmtId="(\d+)"[^>]*\bformatCode="([^"]*)"/g)].map(m => [+m[1], m[2]]));
  const isDate = (id: number): boolean => BUILTIN_DATES.has(id) || (codes.has(id) && /[dmy]/i.test(codes.get(id)!.replace(/&quot;.*?&quot;|"[^"]*"|\[[^\]]*\]|\\./g, '')));
  const xfs = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(stylesXml || '');
  const out = new Set<number>();
  if (xfs) [...xfs[1].matchAll(/<xf\b([^>]*?)\/?>/g)].forEach((m, i) => { const id = /\bnumFmtId="(\d+)"/.exec(m[1]); if (id && isDate(+id[1])) out.add(i); });
  return out;
}

export function readBook(bytes: Uint8Array | ArrayBuffer | ArrayLike<number> | null | undefined): XlgSheet[] {
  const pkg = safeUnzip(toU8(bytes)) as Record<string, Uint8Array>;
  const str = (k: string): string => (pkg[k] ? strFromU8(pkg[k]) : '');
  const sst = parseSharedStrings(str('xl/sharedStrings.xml')), dates = dateStyles(str('xl/styles.xml'));
  return (listSheets(pkg) as Array<{ name: string; path: string; hidden: boolean }>).filter(s => pkg[s.path]).map(s => {
    const x = str(s.path);
    return {
      name: s.name,
      hidden: s.hidden,
      cells: ntpSheetCells(x, sst).map(c => ({ ...c, date: c.s != null && dates.has(c.s) })),
      merges: [...x.matchAll(/<mergeCell ref="([^"]+)"\/>/g)].map(m => m[1]),
    };
  });
}

export function changedCells(before: XlgSheet[] | null | undefined, after: XlgSheet[] | null | undefined): Map<string, Set<string>> {
  const key = (c: XlgCell): string => JSON.stringify([c.f, c.v]);
  const bList = before || [];
  return new Map((after || []).map(sh => {
    const old = bList.find(b => b.name === sh.name), was = new Map((old ? old.cells : []).map(c => [c.ref, key(c)]));
    return [sh.name, new Set(sh.cells.filter(c => was.get(c.ref) !== key(c)).map(c => c.ref))];
  }));
}

export function cellText(cell: XlgCell): string {
  const v = cell.v;
  if (v == null) return '';
  if (typeof v === 'object') return (v as { err?: string }).err || '';
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'number') return cell.date && v >= 1 && v < 2958466 ? serialToIso(v) : String(+v.toPrecision(12));
  return String(v);
}
