// ALICE "Task Duration" / "Qty Required" formulas (G5, docs/roadmap/alice-parity.md): a small arithmetic language over named values,
// e.g. "el.volume/pr.pouring", "2*10" (days x hours), "32/num_crews", "res.crew * 0.5". Names: el.*, num_crews, num_crew_size, mat.*, eq.*, pr.*, res.<id>.
// Not workspace/logic/costFormula.js: that grammar takes quoted 'Group:Name' references and percents, not bare dotted names or functions.
// Untrusted text (imported workbooks): parsed by hand into closures, never eval'd. Any error, unknown name or non-finite result is ALICE's "#VALUE" (NaN).
import { requireAnalysisWasm, wasmAliceFormulaRange, wasmAliceHoursToDaysBatch } from '../../engine/analysisWasmBridge.ts';

const FN: Record<string, (...args: number[]) => number> = { min: Math.min, max: Math.max, ceil: Math.ceil, floor: Math.floor, round: Math.round, abs: Math.abs };
const FN_OP: Record<string, number> = { min: 7, max: 8, ceil: 9, floor: 10, round: 11, abs: 12 };
const TOKEN = /\s*(?:(\d+(?:\.\d+)?(?:e[+-]?\d+)?)|([A-Za-z_]\w*(?:\.(?:\$|\w+))*)|([-+*/(),]))/y;

type Token = { t: 'num'; v: number } | { t: 'id'; v: string } | { t: string };
type EvalFn = (vars: Record<string, number> | null | undefined) => number;

export type ParsedFormula =
  | { ok: true; names: string[]; fn: EvalFn }
  | { ok: false; error: '#VALUE' };

export interface FormulaRangeResult {
  min: number;
  max: number;
}

export type EvalAmountResult =
  | { ok: true; value: number }
  | { ok: false; error: '#VALUE'; value: null };

export interface AmountVarsInput {
  num_crews?: number | string;
  resources?: Record<string, number | string>;
}

export interface AmountProblemItem {
  name?: string;
  qty?: number | string | null;
}

function tokens(src: unknown): Token[] | null {
  const out: Token[] = [], s = String(src ?? '');
  TOKEN.lastIndex = 0;
  while (/\S/.test(s.slice(TOKEN.lastIndex))) {
    const m = TOKEN.exec(s);
    if (!m) return null;
    out.push(m[1] ? { t: 'num', v: +m[1] } : m[2] ? { t: 'id', v: m[2] } : { t: m[3] });
  }
  return out;
}

/** -> { ok: true, names, fn(vars) } or { ok: false, error: '#VALUE' } */
export function parseFormula(src: unknown): ParsedFormula {
  const tk = tokens(src);
  if (!tk || !tk.length) return { ok: false, error: '#VALUE' };
  let i = 0;
  const names: string[] = [];
  const take = (t: string): Token | null => (tk[i] && tk[i].t === t ? tk[i++] : null);
  const fail = (): never => { throw new Error('#VALUE'); };
  // expr := term (('+'|'-') term)* ; term := unary (('*'|'/') unary)* ; unary := ('-'|'+') unary | atom
  const binary = (next: () => EvalFn, ops: string[]) => (): EvalFn => {
    let a = next();
    for (let op: string | undefined; (op = ops.find((o) => take(o)));) {
      const l = a, r = next();
      a = op === '+' ? (v) => l(v) + r(v) : op === '-' ? (v) => l(v) - r(v) : op === '*' ? (v) => l(v) * r(v) : (v) => l(v) / r(v);
    }
    return a;
  };
  const unary = (): EvalFn => { if (take('-')) { const x = unary(); return (v) => -x(v); } return take('+') ? unary() : atom(); };
  const term = binary(unary, ['*', '/']), expr = binary(term, ['+', '-']);
  const atom = (): EvalFn => {
    const t = tk[i++] || fail();
    if (t.t === 'num') { const val = (t as { t: 'num'; v: number }).v; return () => val; }
    if (t.t === '(') { const x = expr(); take(')') || fail(); return x; }
    if (t.t !== 'id') fail();
    const id = (t as { t: 'id'; v: string }).v;
    if (take('(')) {
      const f = Object.hasOwn(FN, id) ? FN[id] : fail(), args: EvalFn[] = [];
      if (!take(')')) { do args.push(expr()); while (take(',')); take(')') || fail(); }
      return (v) => f(...args.map((a) => a(v)));
    }
    if (!names.includes(id)) names.push(id);
    return (v) => (v && Object.hasOwn(v, id) && typeof v[id] === 'number' ? v[id] : NaN);
  };
  try {
    const root = expr();
    if (i !== tk.length) fail();
    return { ok: true, names, fn: (v) => { const x = root(v); return Number.isFinite(x) ? x : NaN; } };
  } catch { return { ok: false, error: '#VALUE' }; }
}

export function evalFormula(src: unknown, vars?: Record<string, number> | null): number { const p = parseFormula(src); return p.ok ? p.fn(vars) : NaN; }

/** min / max of a formula over several value sets (the range ALICE shows over the selected elements); NaN when any set fails. */
export function formulaRange(src: unknown, varSets: Array<Record<string, number>>): FormulaRangeResult {
  const p = parseFormula(src);
  if (p.ok && varSets.length >= 16) {
    const tk = tokens(src);
    if (tk && tk.length) {
      let i = 0;
      const ops: number[] = [], args: number[] = [], consts: number[] = [];
      const varIdx = new Map(p.names.map((nm, idx) => [nm, idx]));
      const take = (t: string): Token | null => (tk[i] && tk[i].t === t ? tk[i++] : null);
      const emit = (op: number, arg = 0): void => { ops.push(op); args.push(arg); };
      const bin = (next: () => void, map: Record<string, number>) => (): void => {
        next();
        for (let op: string | undefined; (op = Object.keys(map).find((o) => take(o)));) { next(); emit(map[op]); }
      };
      const unary = (): void => { if (take('-')) { unary(); emit(6); return; } if (take('+')) { unary(); return; } atom(); };
      const term = bin(unary, { '*': 4, '/': 5 }), expr = bin(term, { '+': 2, '-': 3 });
      const atom = (): void => {
        const t = tk[i++];
        if (t.t === 'num') { const ci = consts.length; consts.push((t as { t: 'num'; v: number }).v); emit(0, ci); return; }
        if (t.t === '(') { expr(); take(')'); return; }
        const id = (t as { t: 'id'; v: string }).v;
        if (take('(')) {
          let argc = 0;
          if (!take(')')) { do { expr(); argc++; } while (take(',')); take(')'); }
          emit(FN_OP[id], argc);
          return;
        }
        emit(1, varIdx.get(id)!);
      };
      expr();
      const nv = p.names.length, ns = varSets.length;
      const mat = new Float64Array(ns * nv);
      for (let s = 0; s < ns; s++) {
        const v = varSets[s];
        for (let vi = 0; vi < nv; vi++) {
          const nm = p.names[vi];
          mat[s * nv + vi] = v && Object.hasOwn(v, nm) && typeof v[nm] === 'number' ? v[nm] : NaN;
        }
      }
      const wr = requireAnalysisWasm(
        'formulaRange',
        wasmAliceFormulaRange(new Uint8Array(ops), new Uint32Array(args), new Float64Array(consts), ns, nv, mat),
        Float64Array.of(NaN, NaN),
      );
      return { min: wr[0], max: wr[1] };
    }
  }
  const xs = p.ok ? varSets.map(p.fn) : [NaN];
  return xs.some(Number.isNaN) ? { min: NaN, max: NaN } : { min: Math.min(...xs), max: Math.max(...xs) };
}

/** ALICE works in hours, the engine in whole working days: a part day takes the whole day (1e-6 tolerance for float noise). */
export const hoursToDays = (h: number, hoursPerDay = 8): number => {
  const w = requireAnalysisWasm('hoursToDays', wasmAliceHoursToDaysBatch(new Float64Array([h]), hoursPerDay), Int32Array.of(0));
  return w[0];
};

/** An assignment amount: a finite number, or a formula in this language. A bad formula has no value to apply.
 *  -> { ok: true, value } | { ok: false, error: '#VALUE', value: null } */
export function evalAmount(expr: unknown, vars?: Record<string, number> | null): EvalAmountResult {
  if (typeof expr === 'number') return Number.isFinite(expr) ? { ok: true, value: expr } : { ok: false, error: '#VALUE', value: null };
  const s = String(expr ?? '').trim();
  if (!s) return { ok: false, error: '#VALUE', value: null };
  const p = parseFormula(s);
  if (!p.ok) return { ok: false, error: '#VALUE', value: null };
  const x = p.fn(vars || {});
  return Number.isFinite(x) ? { ok: true, value: x } : { ok: false, error: '#VALUE', value: null };
}

/** Variables for an amount formula. resources maps an id to units already resolved (res.<id>). */
export function amountVars({ num_crews = 0, resources = {} }: AmountVarsInput = {}): Record<string, number> {
  const vars: Record<string, number> = { num_crews: +num_crews || 0 };
  for (const [id, n] of Object.entries(resources)) if (Number.isFinite(+n)) vars['res.' + id] = +n;
  return vars;
}

/** Names whose amount formula does not evaluate. A plain number is not a formula, so it is skipped. */
export function amountProblems(items: Array<AmountProblemItem | null | undefined> | null | undefined, vars?: Record<string, number> | null): string[] {
  const bad: string[] = [];
  for (const it of items || []) {
    const qty = it && it.qty;
    if (qty == null || String(qty).trim() === '') continue;
    if (/^[-+]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?$/i.test(String(qty).trim())) continue;
    if (!evalAmount(qty, vars).ok) bad.push((it && it.name) || String(qty));
  }
  return bad;
}
