// XLG-174 CD book import: one sheet of the planner's completion-date book (columns B-X) read into NTP groups, each CD recomputed
// by the CD rule engine (analysis/xlg/cdRules.ts) and compared with the book's own cached value.
//   readCdBook(cells, catalogue?) -> [{ basis, ntp, rows: [first, last], platforms, effective, chain, interval, months,
//     book: { cd1, cd2 }, stated: { cd1, cd2 }, engine: { cd1, cd2, terms } | null, match (true | false | null), constants, issues }]
// cells = [{ ref, f, v }] as io/xlsxNtp.js ntpSheetCells gives them (dates are Excel serials). Layout (the book's, survey 2026-10-20):
//   a header row has 'PLATFORM' in J; the nearest text in A at or above a group is its basis ('Option 2 ...'); a group starts at a row
//   with H (NTP) and J set and runs over the next rows with J set and H blank. D effective (typed or a chain formula D5+E5), E interval,
//   G =EDATE(D, months), K CD1 on the first row, L CD2 on the row that carries it, M / N stated, O-X adjustment days, Y / Z remarks.
// K / L / M / N formulas are split into top-level + / - terms: a cell ref, SUM(range) or a number. A number typed into a formula is a
// constant: it becomes a named line when a remark (Y / Z, the group's rows or the row above) names a CO / COP / VO / INS / EOT with that number of days (else `named: false`).
// A ref outside the group's rows is an issue ('K47 borrows U46'); so is a term the split does not cover. Nothing is guessed: a group
// with an issue on K / L, or one the CD rule engine refuses (its message as the issue), is not recomputed (engine null, match null).

import { cdFromNtp, DEFAULT_ADJ } from '../analysis/xlg/cdRules.ts';

export interface SheetCell {
  ref: string;
  f?: string | null;
  v?: string | number | null;
}

export interface CdConstant {
  cell: string;
  days: number;
  id: string;
  named: boolean;
}

export interface CdBookGroupResult {
  basis: string;
  ntp: string;
  rows: [number, number];
  platforms: string[];
  effective: string | null;
  chain: string | null;
  interval: number | null;
  months: number | null;
  book: { cd1: string | null; cd2: string | null };
  stated: { cd1: string | null; cd2: string | null };
  engine: { cd1: string | null; cd2: string | null; terms: any[] } | null;
  match: boolean | null;
  constants: CdConstant[];
  issues: string[];
}

interface FormulaTerm {
  sign: 1 | -1;
  n?: number;
  ref?: string;
  range?: [string, number, string, number];
}

interface RawGroup {
  basis: string;
  ntp: string;
  rows: [number, number];
  platforms: string[];
}

const iso = (s: unknown): string | null => (typeof s === 'number' && s > 0 ? new Date((Math.floor(s) - 25569) * 86400000).toISOString().slice(0, 10) : null);
const ADJ = 'OPQRSTUVWX';
const colIdx = (s: string): number => [...s].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
const colName = (n: number): string => { let s = ''; for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const CELL = /^\$?([A-Z]{1,3})\$?(\d+)$/;

// '=G26+P26+S26+12' -> [{ sign, ref | range | n }] or null when a term is not one of the three shapes
function terms(f: string): FormulaTerm[] | null {
  const src = String(f).replace(/^=/, '').replace(/\s+/g, ''), out: FormulaTerm[] = [];
  let depth = 0, start = 0, sign: 1 | -1 = 1;
  const push = (t: string, s: 1 | -1): boolean => {
    let m: RegExpExecArray | null;
    if (/^\d+(\.\d+)?$/.test(t)) out.push({ sign: s, n: +t });
    else if ((m = CELL.exec(t))) out.push({ sign: s, ref: m[1] + m[2] });
    else if ((m = /^SUM\(\$?([A-Z]{1,3})\$?(\d+):\$?([A-Z]{1,3})\$?(\d+)\)$/i.exec(t))) out.push({ sign: s, range: [m[1], +m[2], m[3], +m[4]] });
    else return false;
    return true;
  };
  for (let i = 0; i <= src.length; i++) {
    const ch = src[i];
    if (ch === '(') depth++; else if (ch === ')') depth--;
    if (i === src.length || (depth === 0 && (ch === '+' || ch === '-') && i > 0)) {
      if (!push(src.slice(start, i), sign)) return null;
      sign = ch === '-' ? -1 : 1; start = i + 1;
    } else if (i === 0 && ch === '-') { sign = -1; start = 1; }
  }
  return out;
}
const cellsOf = (t: FormulaTerm): string[] => {
  if (t.ref) return [t.ref];
  const [c1, r1, c2, r2] = t.range!, out: string[] = [];
  for (let r = r1; r <= r2; r++) for (let c = colIdx(c1); c <= colIdx(c2); c++) out.push(colName(c) + r);
  return out;
};

export function readCdBook(cells: SheetCell[], catalogue: Record<string, any> = DEFAULT_ADJ): CdBookGroupResult[] {
  const at = new Map<string, SheetCell>(cells.map((c) => [c.ref, c]));
  const v = (col: string, r: number): string | number | null => { const c = at.get(col + r); return c && c.v != null && c.v !== '' ? c.v : null; };
  const f = (col: string, r: number): string | null => (at.get(col + r) || {} as SheetCell).f || null;
  const rowNums = [...new Set(cells.map((c) => +c.ref.match(/\d+/)![0]))].sort((a, b) => a - b);
  const groups: RawGroup[] = [];
  let basis = '', inTable = false, g: RawGroup | null = null;
  for (const r of rowNums) {
    const av = v('A', r);
    if (typeof av === 'string') basis = av.trim();
    const j = v('J', r);
    if (typeof j === 'string' && j.trim().toUpperCase() === 'PLATFORM') { inTable = true; g = null; continue; }
    if (!inTable || j == null) { g = null; continue; }
    if (v('H', r) != null) groups.push((g = { basis, ntp: String(v('H', r)).trim(), rows: [r, r], platforms: [] }));
    if (!g) continue;
    g.rows[1] = r; g.platforms.push(String(j).trim());
  }
  return groups.map((grp) => build(grp, v, f, catalogue));
}

function build(grp: RawGroup, v: (col: string, r: number) => string | number | null, f: (col: string, r: number) => string | null, catalogue: Record<string, any>): CdBookGroupResult {
  const [r1, r2] = grp.rows, issues: string[] = [], constants: CdConstant[] = [];
  const inGroup = (ref: string) => { const r = +ref.match(/\d+/)![0]; return r >= r1 && r <= r2; };
  const remarks: string[] = [];
  for (let r = r1 - 1; r <= r2; r++) for (const c of 'YZ') { const rv = v(c, r); if (typeof rv === 'string') remarks.push(rv); }
  const lastRow = (col: string): number | null => { for (let r = r2; r >= r1; r--) if (v(col, r) != null || f(col, r)) return r; return null; };
  const kRow = r1, lRow = lastRow('L'), mRow = lastRow('M') === null ? null : r1, nRow = lastRow('N');
  const months = (/EDATE\(\s*\$?D\$?\d+\s*,\s*(-?\d+)\s*\)/i.exec(f('G', r1) || '') || [])[1];
  const ev = v('E', r1);
  const out: CdBookGroupResult = {
    basis: grp.basis, ntp: grp.ntp, rows: grp.rows, platforms: grp.platforms,
    effective: iso(v('D', r1)), chain: f('D', r1), interval: typeof ev === 'number' ? ev : null,
    months: months == null ? null : +months,
    book: { cd1: iso(v('K', kRow)), cd2: lRow ? iso(v('L', lRow)) : null },
    stated: { cd1: mRow ? iso(v('M', mRow)) : null, cd2: nRow ? iso(v('N', nRow)) : null },
    engine: null, match: null, constants, issues,
  };
  const parsed: Record<string, FormulaTerm[]> = {};
  for (const [col, r] of [['K', kRow], ['L', lRow], ['M', mRow], ['N', nRow]] as [string, number | null][]) {
    const fx = r && f(col, r);
    if (!fx || r == null) continue;
    const ts = terms(fx);
    if (!ts) { issues.push(`${col}${r}: formula not split (${fx})`); continue; }
    parsed[col] = ts;
    for (const t of ts) {
      if (t.n != null) {
        const days = t.sign * t.n, said = new RegExp(`(^|[^\\d.])${t.n}\\s*days?\\b`, 'i');
        const name = remarks.map((s) => (said.test(s) && /\b(?:CO|COP|VO|INS|EOT)-\d+/.exec(s)) || null).find(Boolean);
        constants.push({ cell: col + r, days, id: name ? name[0] : `${col}${r} ${days > 0 ? '+' : ''}${days}`, named: !!name });
      } else for (const ref of cellsOf(t)) if (!inGroup(ref)) issues.push(`${col}${r} borrows ${ref}`);
    }
  }
  if (out.months == null) issues.push(`G${r1}: no EDATE(D, months)`);
  const blocked = issues.some((s) => /^[KLG]/.test(s));
  if (blocked || !parsed.K || !out.effective) return out;
  // CD1 = G + items (+ constants); CD2 = K + items (+ constants)
  const items = (ts: FormulaTerm[], anchor: string, cd: string) => {
    const list: { code: string; qty: number; platform: string }[] = [];
    for (const t of ts) {
      if (t.n != null) continue;
      for (const ref of cellsOf(t)) {
        const [, col, row] = CELL.exec(ref)!;
        if (ref === anchor) continue;
        const days = v(col, +row);
        if (!ADJ.includes(col)) { issues.push(`${cd} ${ref}: not an adjustment column`); return null; }
        if (days == null || days === 0) continue;
        const per = catalogue[col] && catalogue[col].days, qty = per ? (t.sign * Number(days)) / per : NaN;
        if (!Number.isInteger(qty)) { issues.push(`${cd} ${ref}: ${days} d is not a whole number of ${col} units (${per} d)`); return null; }
        list.push({ code: col, qty, platform: String(v('J', +row) || '').trim() });
      }
    }
    return list;
  };
  const first = items(parsed.K, `G${r1}`, 'CD1');
  const further = parsed.L ? items(parsed.L, `K${kRow}`, 'CD2') : [];
  if (!first || !further) return out;
  const extensions = constants.filter((c) => c.cell[0] === 'K' || c.cell[0] === 'L')
    .map((c) => ({ id: c.id, days: c.days, cd: c.cell[0] === 'K' ? 'CD1' : 'CD2', status: 'approved' }));
  let e: Record<string, any>;
  try { e = cdFromNtp({ effective: out.effective, months: out.months, first, further, extensions }, catalogue as any); }
  catch (err: any) { issues.push(err.message); return out; } // e.g. a fractional constant: an issue, not a failed import
  out.engine = { cd1: e.cd1, cd2: parsed.L ? e.cd2 : null, terms: e.terms };
  out.match = e.cd1 === out.book.cd1 && (!parsed.L || e.cd2 === out.book.cd2);
  return out;
}
