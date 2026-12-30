// XLG-4 the milestone (NTP) sheet's formulas worked out by Solvarium after the Gantt sheet is rewritten, so the workbook carries the
// right cached values for any viewer (Excel recalculates anyway: fullCalcOnLoad, xlsxNames.js). Port target RS-XLG.3 = `evalNtp`;
// the XML glue under it (`ntpSheetCells`, `writeCachedValues`) stays JS.
//   evalNtp({ sheet, cells, names, gantt }) -> { cells: [{ ref, value, cached, changed, how }], recomputed, kept }
// Input:  sheet = this sheet's name; cells = [{ ref, f, v }] (ref 'CN5', f = formula text without '=' or null, v = cached value);
//         names = [{ name, ref }] (workbook defined names, refs as written); gantt = { sheet, cells: [{ ref, v }], merges: [{ r1, c1, r2, c2 }] }
//         (the Gantt sheet's name, the values of its rows above the body, its merges after the rewrite).
// A value is a number, a string, a boolean, null (blank) or { err: '#REF!' } (an Excel error); a blank formula result is 0.
// Output: one row per formula cell in input order: value = Solvarium's result (how 'computed') or the cached value (how 'kept': the
// formula uses something outside the list below, or it is part of a cycle); changed = computed and not equal to cached. recomputed / kept = counts.
// Covered: numbers, "strings", TRUE / FALSE, + - * / & = <> < > <= >=, unary -, same-sheet refs and ranges, Gantt-sheet refs,
// defined names, MAX / MIN / SUM, IF, IFERROR, IFNA, EDATE(serial, months) (XLG-174, month-end clamp), ADDRESS(r, c, [1], [TRUE], [sheet]), INDIRECT(text) and the workbook's VBA
// functions GetFirstColumnOfMerge(ref) / GetLastColumnOfMerge(ref) (first / last column of the Gantt-sheet merge holding the cell,
// the cell's own column when not merged). Sheet names compare without case (ASCII). Text from a fractional number is not covered.

import { edate } from '../analysis/xlg/cdRules.ts';

export interface ExcelErrorValue {
  err: string;
}

export type CellValue = number | string | boolean | null | ExcelErrorValue;

export interface NtpCellInput {
  ref: string;
  f?: string | null;
  v?: CellValue;
  s?: number;
}

export interface NtpDefinedName {
  name: string;
  ref: string;
}

export interface NtpMergeRect {
  r1: number;
  c1: number;
  r2: number;
  c2: number;
}

export interface NtpGanttInput {
  sheet: string;
  cells: Array<{ ref: string; v: CellValue }>;
  merges: NtpMergeRect[];
}

export interface EvalNtpInput {
  sheet?: string;
  cells?: NtpCellInput[];
  names?: NtpDefinedName[];
  gantt?: NtpGanttInput;
  [k: string]: any;
}

export interface EvalNtpCellResult {
  ref: string;
  value: CellValue;
  cached: CellValue;
  changed: boolean;
  how: 'computed' | 'kept';
}

export interface EvalNtpResult {
  cells: EvalNtpCellResult[];
  recomputed: number;
  kept: number;
}

export interface TraceNtpStep {
  k: 'name' | 'merge' | 'indirect' | 'gantt' | 'cell';
  ref: string | null;
  f: string | null;
  value: CellValue;
  depth: number;
}

export interface TraceNtpResult {
  ref: string;
  f: string | null;
  value: CellValue;
  how: 'computed' | 'kept' | 'value' | 'blank';
  steps: TraceNtpStep[];
}

export interface NtpDependentRow {
  ref: string;
  f: string | null;
  value: CellValue;
  how: 'direct' | 'via';
  through: string | null;
}

export interface NtpDependentsResult {
  names: string[];
  dependents: NtpDependentRow[];
}

interface RefAst {
  k: 'ref';
  sheet: string | null;
  r1: number;
  c1: number;
  r2: number;
  c2: number;
  range: boolean;
}

type AstNode =
  | { k: 'lit'; v: number | string | boolean }
  | RefAst
  | { k: 'name'; name: string }
  | { k: 'neg'; a: AstNode }
  | { k: 'pos'; a: AstNode }
  | { k: 'bin'; op: string; a: AstNode; b: AstNode }
  | { k: 'fn'; name: string; args: Array<AstNode | null> };

type Token =
  | { t: 'num'; v: number }
  | { t: 'str'; v: string }
  | { t: 'ref'; node: RefAst }
  | { t: 'id'; v: string }
  | { t: 'op'; v: string };

class Unsupported extends Error {}
class Cycle extends Unsupported {
  at: string;
  constructor(at: string) { super('cycle'); this.at = at; }
}
const no = (why: string): never => { throw new Unsupported(why); };
const isErr = (v: unknown): v is ExcelErrorValue => v !== null && typeof v === 'object' && typeof (v as ExcelErrorValue).err === 'string';
const E = (e: string): ExcelErrorValue => ({ err: e });
const colIdx = (s: string): number => [...s].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
const colName = (n: number): string => { let s = ''; for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const low = (s: string): string => s.replace(/[A-Z]/g, (c) => c.toLowerCase());
const REF = /^(?:'((?:[^']|'')+)'!|([A-Za-z_][A-Za-z0-9_.]*)!)?\$?([A-Z]{1,3})\$?([1-9]\d*)(?::\$?([A-Z]{1,3})\$?([1-9]\d*))?(?![A-Za-z0-9_(])/;

function refNode(m: RegExpExecArray): RefAst {
  const sheet = m[1] != null ? m[1].replace(/''/g, "'") : m[2] != null ? m[2] : null;
  const c1 = colIdx(m[3]), r1 = +m[4];
  return { k: 'ref', sheet, r1, c1, r2: m[5] ? +m[6] : r1, c2: m[5] ? colIdx(m[5]) : c1, range: !!m[5] };
}
// text that is exactly one reference (INDIRECT, a defined name) -> ref node or null
function parseRef(text: string): RefAst | null {
  const m = REF.exec(text);
  return m && m[0].length === text.length ? refNode(m) : null;
}

function tokenize(src: string): Token[] {
  const out: Token[] = []; let i = 0;
  while (i < src.length) {
    const ch = src[i], rest = src.slice(i);
    if (ch === ' ') { i++; continue; }
    let m: RegExpExecArray | null;
    if ((m = /^\d+(?:\.\d+)?(?:[Ee][+-]?\d+)?/.exec(rest))) { out.push({ t: 'num', v: +m[0] }); i += m[0].length; continue; }
    if (ch === '"') { m = /^"((?:[^"]|"")*)"/.exec(rest) || no('string'); out.push({ t: 'str', v: m[1].replace(/""/g, '"') }); i += m[0].length; continue; }
    if ((m = REF.exec(rest))) { out.push({ t: 'ref', node: refNode(m) }); i += m[0].length; continue; }
    if ((m = /^[A-Za-z_\\][A-Za-z0-9_.]*/.exec(rest))) { out.push({ t: 'id', v: m[0] }); i += m[0].length; continue; }
    if ((m = /^(<>|<=|>=|[-+*/&=<>(),])/.exec(rest))) { out.push({ t: 'op', v: m[0] }); i += m[0].length; continue; }
    no('character ' + ch);
  }
  return out;
}

function parse(src: string): AstNode {
  const tk = tokenize(src); let p = 0;
  const peek = (): Token | undefined => tk[p];
  const isOp = (v: string): boolean => { const t = tk[p]; return Boolean(t && t.t === 'op' && t.v === v); };
  const bin = (next: () => AstNode, ops: readonly string[]) => (): AstNode => {
    let a = next();
    while (tk[p] && tk[p].t === 'op' && ops.includes((tk[p] as { t: 'op'; v: string }).v)) {
      const op = (tk[p++] as { t: 'op'; v: string }).v;
      a = { k: 'bin', op, a, b: next() };
    }
    return a;
  };
  const primary = (): AstNode => {
    const t = tk[p++] || no('end');
    if (t.t === 'num') return { k: 'lit', v: t.v };
    if (t.t === 'str') return { k: 'lit', v: t.v };
    if (t.t === 'ref') return t.node;
    if (t.t === 'op' && t.v === '(') { const e = cmp(); if (!isOp(')')) no(')'); p++; return e; }
    if (t.t === 'op' && (t.v === '-' || t.v === '+')) { const a = primary(); return t.v === '-' ? { k: 'neg', a } : { k: 'pos', a }; }
    if (t.t === 'id') {
      if (isOp('(')) {
        p++; const args: Array<AstNode | null> = [];
        if (isOp(')')) { p++; return { k: 'fn', name: t.v.toUpperCase(), args }; }
        for (;;) {
          args.push(isOp(',') || isOp(')') ? null : cmp());
          if (isOp(',')) { p++; continue; }
          if (isOp(')')) { p++; break; }
          no('argument list');
        }
        return { k: 'fn', name: t.v.toUpperCase(), args };
      }
      const u = t.v.toUpperCase();
      if (u === 'TRUE' || u === 'FALSE') return { k: 'lit', v: u === 'TRUE' };
      return { k: 'name', name: t.v };
    }
    return no('token');
  };
  const mul = bin(primary, ['*', '/']), add = bin(mul, ['+', '-']), cat = bin(add, ['&']), cmp = bin(cat, ['=', '<>', '<', '>', '<=', '>=']);
  const e = cmp(); if (peek()) no('trailing'); return e;
}

const num = (v: CellValue): number | ExcelErrorValue => {
  if (isErr(v)) return v;
  if (v === null) return 0;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'number') return v;
  const s = v.trim();
  return s !== '' && /^[+-]?(\d+\.?\d*|\.\d+)([Ee][+-]?\d+)?$/.test(s) ? +s : E('#VALUE!');
};
const text = (v: CellValue): string | ExcelErrorValue => {
  if (isErr(v)) return v;
  if (v === null) return '';
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'number') return Number.isInteger(v) && Math.abs(v) < 1e15 ? String(v) : no('text of a fraction');
  return v;
};
const rank = (v: number | string | boolean): number => (typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : 2);
function compare(a: number | string | boolean | null, b: number | string | boolean | null): number {
  let av: number | string | boolean = a === null ? (b === null || typeof b === 'number' ? 0 : typeof b === 'string' ? '' : false) : a;
  let bv: number | string | boolean = b === null ? (typeof av === 'number' ? 0 : typeof av === 'string' ? '' : false) : b;
  if (rank(av) !== rank(bv)) return rank(av) - rank(bv);
  if (typeof av === 'string' && typeof bv === 'string') { av = low(av); bv = low(bv); }
  if (typeof av === 'boolean' && typeof bv === 'boolean') { av = +av; bv = +bv; }
  return av < bv ? -1 : av > bv ? 1 : 0;
}
const same = (a: CellValue, b: CellValue): boolean => (isErr(a) && isErr(b) ? a.err === b.err : a === b);

// the evaluator over one sheet; log = null, or an array that gets every step of the evaluation in Excel's Evaluate order (traceNtp)
function evaluator({ sheet = '', cells = [], names = [], gantt = { sheet: '', cells: [], merges: [] } }: EvalNtpInput, log: TraceNtpStep[] | null) {
  const own = low(sheet), gs = low(gantt.sheet);
  let depth = 0;
  const step = (x: Omit<TraceNtpStep, 'depth'>): void => { if (log) log.push({ ...x, depth }); };
  const byRef = new Map<string, NtpCellInput>(cells.map((c) => [c.ref, c]));
  const gv = new Map<string, CellValue>(gantt.cells.map((c) => [c.ref, c.v]));
  const nameOf = new Map<string, string>();
  for (const n of names) { const k = low(n.name); if (!nameOf.has(k)) nameOf.set(k, n.ref); }
  const memo = new Map<string, { value: CellValue; how: 'computed' | 'kept' }>(), busy = new Set<string>();
  const where = (r: RefAst): 'own' | 'gantt' => (r.sheet == null || low(r.sheet) === own ? 'own' : low(r.sheet) === gs ? 'gantt' : no('other sheet'));
  const cellAt = (w: 'own' | 'gantt', row: number, col: number): CellValue => {
    const ref = colName(col) + row;
    if (w === 'gantt') { const v = gv.has(ref) ? gv.get(ref)! : null; step({ k: 'gantt', ref, f: null, value: v }); return v; }
    const c = byRef.get(ref);
    let v: CellValue = null;
    if (c && c.f != null) { depth++; try { v = result(c).value; } finally { depth--; } } else if (c) v = c.v === undefined ? null : c.v;
    step({ k: 'cell', ref, f: c ? (c.f ?? null) : null, value: v });
    return v;
  };
  const named = (name: string): RefAst | ExcelErrorValue => {
    const ref = nameOf.get(low(name));
    step({ k: 'name', ref: ref == null ? null : ref, f: name, value: null });
    if (ref == null) return E('#NAME?');
    return parseRef(ref.replace(/^=/, '')) || E('#REF!');
  };
  const values = (node: RefAst | { k: 'name'; name: string }): CellValue[] => { // every value a range argument covers
    const r = node.k === 'name' ? named(node.name) : node;
    if (isErr(r)) return [r];
    const w = where(r), out: CellValue[] = [];
    for (let row = r.r1; row <= r.r2; row++) for (let col = r.c1; col <= r.c2; col++) out.push(cellAt(w, row, col));
    return out;
  };
  const scalarRef = (r: RefAst): CellValue => (r.range ? no('range as a value') : cellAt(where(r), r.r1, r.c1));
  const asRef = (node: AstNode | null): RefAst | ExcelErrorValue => { // the reference an argument names (VBA Range parameter)
    if (!node) return E('#VALUE!');
    if (node.k === 'ref') return node;
    if (node.k === 'name') return named(node.name);
    if (node.k === 'fn' && node.name === 'INDIRECT') {
      const t = ev(node.args[0] ?? null);
      if (isErr(t)) return t;
      const txt = text(t);
      if (isErr(txt)) return txt;
      step({ k: 'indirect', ref: txt, f: null, value: null });
      return parseRef(txt) || E('#REF!');
    }
    return no('reference argument');
  };
  const agg = (args: Array<AstNode | null>, f: (a: number, b: number) => number, init: number): number | ExcelErrorValue => {
    let acc: number | null = null;
    for (const a of args) {
      const vs: Array<number | ExcelErrorValue> = a && (a.k === 'ref' || a.k === 'name')
        ? values(a).filter((v): v is number | ExcelErrorValue => typeof v === 'number' || isErr(v))
        : [num(ev(a))];
      for (const v of vs) { if (isErr(v)) return v; acc = acc === null ? f(init, v) : f(acc, v); }
    }
    return acc === null ? 0 : acc;
  };
  function ev(node: AstNode | null): CellValue {
    if (node === null) return null;
    switch (node.k) {
      case 'lit': return node.v;
      case 'ref': return scalarRef(node);
      case 'name': { const r = named(node.name); return isErr(r) ? r : scalarRef(r); }
      case 'neg': { const v = num(ev(node.a)); return isErr(v) ? v : -v; }
      case 'pos': return ev(node.a);
      case 'bin': {
        const a = ev(node.a), b = ev(node.b);
        if (node.op === '&') { const x = text(a), y = text(b); return isErr(x) ? x : isErr(y) ? y : x + y; }
        if ('+-*/'.includes(node.op)) {
          const x = num(a), y = num(b);
          if (isErr(x)) return x;
          if (isErr(y)) return y;
          if (node.op === '+') return x + y;
          if (node.op === '-') return x - y;
          if (node.op === '*') return x * y;
          return y === 0 ? E('#DIV/0!') : x / y;
        }
        if (isErr(a)) return a;
        if (isErr(b)) return b;
        const c = compare(a, b);
        const cmpMap: Record<string, boolean> = { '=': c === 0, '<>': c !== 0, '<': c < 0, '>': c > 0, '<=': c <= 0, '>=': c >= 0 };
        return cmpMap[node.op];
      }
      case 'fn': return call(node);
      default: return no('node');
    }
  }
  function call({ name, args }: { name: string; args: Array<AstNode | null> }): CellValue {
    const arg = (i: number): AstNode | null => (i < args.length ? args[i] : null);
    switch (name) {
      case 'MAX': return agg(args, Math.max, -Infinity);
      case 'MIN': return agg(args, Math.min, Infinity);
      case 'SUM': return agg(args, (s, v) => s + v, 0);
      case 'IF': {
        const c = ev(arg(0)); if (isErr(c)) return c;
        const t = typeof c === 'string' ? no('text condition') : num(c);
        return t !== 0 ? (args.length > 1 ? ev(arg(1)) : true) : args.length > 2 ? ev(arg(2)) : false;
      }
      case 'IFERROR': { const v = ev(arg(0)); return isErr(v) ? ev(arg(1)) : v; }
      case 'EDATE': {
        const d = num(ev(arg(0))), m = num(ev(arg(1)));
        if (isErr(d)) return d; if (isErr(m)) return m;
        if (!(d >= 1)) return E('#NUM!');
        try { // a date outside 0000-9999 or a result before serial 1 is #NUM!, as in Excel
          const iso = new Date((Math.floor(d) - 25569) * 86400000).toISOString().slice(0, 10);
          const out = Math.round(Date.parse(edate(iso, Math.trunc(m)) + 'T00:00:00Z') / 86400000) + 25569;
          return out < 1 ? E('#NUM!') : out;
        } catch { return E('#NUM!'); }
      }
      case 'IFNA': { const v = ev(arg(0)); return isErr(v) && v.err === '#N/A' ? ev(arg(1)) : v; }
      case 'ADDRESS': {
        const r = num(ev(arg(0))), c = num(ev(arg(1)));
        if (isErr(r)) return r;
        if (isErr(c)) return c;
        if (arg(2) !== null && num(ev(arg(2))) !== 1) no('ADDRESS abs');
        if (arg(3) !== null && ev(arg(3)) !== true) no('ADDRESS R1C1');
        const ri = Math.trunc(r), ci = Math.trunc(c);
        if (ri < 1 || ci < 1 || ci > 16384 || ri > 1048576) return E('#VALUE!');
        const sh = arg(4) === null ? null : text(ev(arg(4)));
        if (isErr(sh)) return sh;
        return (sh == null ? '' : "'" + sh.replace(/'/g, "''") + "'!") + '$' + colName(ci) + '$' + ri;
      }
      case 'INDIRECT': {
        if (args.length > 1) no('INDIRECT R1C1');
        const t = text(ev(arg(0)));
        if (!isErr(t)) step({ k: 'indirect', ref: t, f: null, value: null });
        const r = isErr(t) ? t : parseRef(t) || E('#REF!');
        return isErr(r) ? r : scalarRef(r);
      }
      case 'GETFIRSTCOLUMNOFMERGE': case 'GETLASTCOLUMNOFMERGE': {
        const r = asRef(arg(0));
        if (isErr(r)) return r;
        if (where(r) !== 'gantt') no('merge outside the Gantt sheet');
        const m = gantt.merges.find((x) => x.r1 <= r.r1 && r.r1 <= x.r2 && x.c1 <= r.c1 && r.c1 <= x.c2);
        const col = name === 'GETFIRSTCOLUMNOFMERGE' ? (m ? m.c1 : r.c1) : m ? m.c2 : r.c1;
        step({ k: 'merge', ref: colName(r.c1) + r.r1, f: m ? colName(m.c1) + m.r1 + ':' + colName(m.c2) + m.r2 : null, value: col });
        return col;
      }
      default: return no('function ' + name);
    }
  }
  function result(c: NtpCellInput): { value: CellValue; how: 'computed' | 'kept' } {
    if (memo.has(c.ref)) return memo.get(c.ref)!;
    const cached: CellValue = c.v === undefined ? null : c.v;
    if (busy.has(c.ref)) throw new Cycle(c.ref);
    busy.add(c.ref);
    let out: { value: CellValue; how: 'computed' | 'kept' };
    try { const v = ev(parse(c.f || '')); out = { value: v === null ? 0 : v, how: 'computed' }; }
    catch (e) {
      if (!(e instanceof Unsupported)) throw e;
      busy.delete(c.ref); memo.set(c.ref, { value: cached, how: 'kept' });
      if (e instanceof Cycle && e.at !== c.ref) throw e; // every cell of a cycle keeps its cached value
      return memo.get(c.ref)!;
    }
    busy.delete(c.ref);
    memo.set(c.ref, out);
    return out;
  }
  return { result, named, where };
}

export function evalNtp(input: EvalNtpInput): EvalNtpResult {
  const { result } = evaluator(input, null);
  const outCells: EvalNtpCellResult[] = (input.cells || []).filter((c) => c.f != null).map((c) => {
    const r = result(c), cached: CellValue = c.v === undefined ? null : c.v;
    return { ref: c.ref, value: r.value, cached, changed: r.how === 'computed' && !same(r.value, cached), how: r.how };
  });
  const recomputed = outCells.filter((c) => c.how === 'computed').length;
  return { cells: outCells, recomputed, kept: outCells.length - recomputed };
}

// F150 formula trace (XLG-233, port target RS-XLG.24 `ntp::trace_ntp` / `ntp::ntp_dependents`), same input as evalNtp plus the target:
//   traceNtp({ sheet, cells, names, gantt, ref }) -> { ref, f, value, how, steps }
//     steps = what evaluating `ref` reads, in Excel's Evaluate order: { k, ref, f, value, depth } with k 'name' (f = the name, ref = its
//     formula or null), 'merge' (ref = the cell the VBA function got, f = its merge range or null, value = the column returned), 'indirect'
//     (ref = the address text), 'gantt' (a Gantt-sheet cell and its value) or 'cell' (a cell of this sheet, f = its formula); depth = how many
//     formula cells deep the step is. how = 'computed' | 'kept' (as evalNtp; a kept cell's steps stop where the unsupported part starts)
//     | 'value' (no formula: value = the cell's value, steps []) | 'blank' (no such cell).
//   ntpDependents({ sheet, cells, names, gantt, ref | bar }) -> { names, dependents: [{ ref, f, value, how, through }] }
//     the target is ref (a cell of this sheet) or bar = { r1, c1, r2, c2 } (a merge of the Gantt sheet). names = the defined names whose
//     cell or range starts inside the bar, in workbook order ([] for a ref). dependents = the formula cells that read the target, each once:
//     'direct' (a ref or range of this sheet over it, or one of `names`; through = that name or null) in input order, then 'via' (reads a
//     dependent, level by level; through = that dependent's ref). value = evalNtp's value. A formula outside the evaluator's grammar reads nothing.
export function traceNtp(input: EvalNtpInput & { ref: string }): TraceNtpResult {
  const c = (input.cells || []).find((x) => x.ref === input.ref);
  if (!c) return { ref: input.ref, f: null, value: null, how: 'blank', steps: [] };
  if (c.f == null) return { ref: c.ref, f: null, value: c.v === undefined ? null : c.v, how: 'value', steps: [] };
  const steps: TraceNtpStep[] = [], r = evaluator(input, steps).result(c);
  return { ref: c.ref, f: c.f, value: r.value, how: r.how, steps };
}

const covers = (n: { r1: number; c1: number; r2: number; c2: number }, row: number, col: number): boolean => n.r1 <= row && row <= n.r2 && n.c1 <= col && col <= n.c2;
export function ntpDependents(input: EvalNtpInput & { ref?: string | null; bar?: NtpMergeRect | null }): NtpDependentsResult {
  const { sheet = '', cells = [], names = [], gantt = { sheet: '', cells: [], merges: [] }, ref, bar } = input;
  const own = low(sheet), gs = low(gantt.sheet), at = (r: RefAst): 'own' | 'gantt' | null => (r.sheet == null || low(r.sheet) === own ? 'own' : low(r.sheet) === gs ? 'gantt' : null);
  const onBar = (r: RefAst): boolean => !!bar && at(r) === 'gantt' && covers(bar, r.r1, r.c1);
  const barNames = bar ? names.filter((n) => { const r = parseRef(String(n.ref).replace(/^=/, '')); return Boolean(r && onBar(r)); }).map((n) => n.name) : [];
  const nameRef = new Map<string, RefAst | null>();
  for (const n of names) { const k = low(n.name); if (!nameRef.has(k)) nameRef.set(k, parseRef(String(n.ref).replace(/^=/, ''))); }
  const reads = (f: string): Array<{ r: RefAst | null; name: string | null }> => { // the refs of this sheet (with their name) and the names a formula reads
    const out: Array<{ r: RefAst | null; name: string | null }> = [];
    const walk = (node: AstNode | null | undefined): void => {
      if (!node) return;
      if (node.k === 'ref') out.push({ r: node, name: null });
      else if (node.k === 'name') { const r = nameRef.get(low(node.name)); out.push({ r: r || null, name: node.name }); }
      if (node.k === 'neg' || node.k === 'pos') walk(node.a);
      else if (node.k === 'bin') { walk(node.a); walk(node.b); }
      else if (node.k === 'fn') { for (const x of node.args) walk(x); }
    };
    try { walk(parse(f)); } catch (e) { if (!(e instanceof Unsupported)) throw e; }
    return out;
  };
  const values = new Map(evalNtp(input).cells.map((x) => [x.ref, x]));
  const formulas = cells.filter((x) => x.f != null).map((x) => ({ c: x, reads: reads(x.f!) }));
  const pos = (s: string): { row: number; col: number } => { const m = /^([A-Z]+)(\d+)$/.exec(s)!; return { row: +m[2], col: colIdx(m[1]) }; };
  const readsCell = (rs: Array<{ r: RefAst | null; name: string | null }>, cell: string) => { const p = pos(cell); return rs.find((x) => x.r && at(x.r) === 'own' && covers(x.r, p.row, p.col)); };
  const seen = new Set<string>(ref ? [ref] : []), out: NtpDependentRow[] = [];
  const add = (x: { c: NtpCellInput; reads: Array<{ r: RefAst | null; name: string | null }> }, how: 'direct' | 'via', through: string | null): void => {
    seen.add(x.c.ref);
    const v = values.get(x.c.ref);
    out.push({ ref: x.c.ref, f: x.c.f ?? null, value: v ? v.value : null, how, through });
  };
  for (const x of formulas) {
    if (seen.has(x.c.ref)) continue;
    const hit = ref ? readsCell(x.reads, ref) : x.reads.find((y) => (y.name && barNames.some((n) => low(n) === low(y.name!))) || (!y.name && y.r && onBar(y.r)));
    if (hit) add(x, 'direct', hit.name ? (names.find((n) => low(n.name) === low(hit.name!))?.name ?? null) : null);
  }
  for (let level = out.slice(); level.length;) {
    const next: NtpDependentRow[] = [];
    for (const x of formulas) {
      if (seen.has(x.c.ref)) continue;
      const from = level.find((d) => readsCell(x.reads, d.ref));
      if (from) { add(x, 'via', from.ref); next.push(out[out.length - 1]); }
    }
    level = next;
  }
  return { names: barNames, dependents: out };
}

// ---------------------------------------------------------------- XML glue (JS only)
const XML_ENTITIES: Record<string, string> = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' };
const unxml = (s: string): string => s.replace(/&(lt|gt|quot|apos|amp);/g, (_, e: string) => XML_ENTITIES[e]);
const xml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const CELLS = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
const A1 = /(?<![A-Za-z0-9_.$])(\$?)([A-Z]{1,3})(\$?)(\d+)(?![A-Za-z0-9_(!])/g;
// shift the relative parts of every reference (shared formulas); string literals and quoted sheet names are left alone
function shiftFormula(f: string, dr: number, dc: number): string {
  return f.split(/("(?:[^"]|"")*"|'(?:[^']|'')*')/).map((part, i) => (i % 2 ? part : part.replace(A1, (_m, d1: string, col: string, d2: string, row: string) =>
    d1 + (d1 ? col : colName(colIdx(col) + dc)) + d2 + (d2 ? row : +row + dr)))).join('');
}
// a sheet's cells as evalNtp input: shared formulas expanded, values typed (sst = shared strings); s = the cell's style index (the viewer's date format)
export function ntpSheetCells(sheetXml: string, sst: readonly string[]): NtpCellInput[] {
  const shared = new Map<string, { f: string; r: number; c: number }>(), out: NtpCellInput[] = [];
  for (const m of sheetXml.matchAll(CELLS)) {
    const a = m[1], body = m[2] || '';
    const ref = (/\br="([A-Z]+\d+)"/.exec(a) || [])[1]; if (!ref) continue;
    const t = (/\bt="([^"]*)"/.exec(a) || [])[1];
    const vm = /<v>([\s\S]*?)<\/v>/.exec(body), im = /<is>[\s\S]*?<t[^>]*>([\s\S]*?)<\/t>/.exec(body);
    const raw = vm ? unxml(vm[1]) : null;
    const v: CellValue = t === 's' ? (raw == null ? null : sst[+raw] ?? null) : t === 'str' ? raw ?? '' : t === 'inlineStr' ? (im ? unxml(im[1]) : '') : t === 'b' ? raw === '1' : t === 'e' ? E(raw || '#VALUE!') : raw == null ? null : +raw;
    const fm = /<f\b([^>]*?)(?:\/>|>([\s\S]*?)<\/f>)/.exec(body);
    let f: string | null = null;
    if (fm) {
      const si = (/\bsi="(\d+)"/.exec(fm[1]) || [])[1], fText = fm[2] != null ? unxml(fm[2]) : null;
      const at = { r: +ref.match(/\d+/)![0], c: colIdx(ref.match(/[A-Z]+/)![0]) };
      if (/\bt="shared"/.test(fm[1]) && si != null) {
        if (fText) shared.set(si, { f: fText, ...at });
        const base = shared.get(si);
        f = base ? shiftFormula(base.f, at.r - base.r, at.c - base.c) : null;
      } else f = fText;
    }
    out.push({ ref, f, v, s: +((/\bs="(\d+)"/.exec(a) || [])[1] || 0) });
  }
  return out;
}
// store results as the cells' cached values (computed cells only)
export function writeCachedValues(sheetXml: string, results: ReadonlyArray<{ ref: string; how: string; value: CellValue }>): string {
  const byRef = new Map<string, CellValue>(results.filter((r) => r.how === 'computed').map((r) => [r.ref, r.value]));
  return sheetXml.replace(CELLS, (all, a: string, body: string | undefined) => {
    const ref = (/\br="([A-Z]+\d+)"/.exec(a) || [])[1];
    if (!ref || !byRef.has(ref) || body == null) return all;
    const v = byRef.get(ref)!;
    const type = typeof v === 'number' ? '' : typeof v === 'boolean' ? ' t="b"' : isErr(v) ? ' t="e"' : ' t="str"';
    const txt = typeof v === 'number' ? String(v) : typeof v === 'boolean' ? (v ? '1' : '0') : isErr(v) ? v.err : xml(String(v ?? ''));
    const attrs = a.replace(/\s*\bt="[^"]*"/, '') + type;
    const inner = body.replace(/<v>[\s\S]*?<\/v>|<v\/>/, '');
    const fEnd = inner.search(/<\/f>|<f\b[^>]*\/>/);
    const cut = fEnd < 0 ? 0 : inner.indexOf('>', fEnd) + 1;
    return `<c${attrs}>${inner.slice(0, cut)}<v>${txt}</v>${inner.slice(cut)}</c>`;
  });
}
