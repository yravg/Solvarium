// F49 formula language: a small SAFE expression language over fields (tokenizer -> recursive-descent parser -> tree evaluator).
// No eval, no Function: a formula can only read the fields the caller hands in and call the functions listed in FUNCTIONS.
//
//   compile(text, { fields })   -> { ok, ast, refs, aggs, error: { pos (1-based), message } }   fields: known names (for "unknown field" at parse time)
//   evaluate(ast, env)          -> { ok, value, error }   env = { get(name) -> value, agg(kind, field, scope) -> number, wd(a, b) -> working days }
//   run(text, env, opts)        -> compile + evaluate in one call
//   fieldCycles(defs)           -> [['A','B','A'], ...]   cycles between formula fields (aggregates count: Sum[X] inside X is a cycle)
//
// Grammar (lowest to highest precedence):
//   or     := and  { ('or' | '||') and }
//   and    := not  { ('and' | '&&') not }
//   not    := ('not' | '!') not | cmp
//   cmp    := add  [ ('=' | '==' | '<>' | '!=' | '<' | '>' | '<=' | '>=') add ]
//   add    := mul  { ('+' | '-' | '&') mul }          '&' joins text
//   mul    := unary { ('*' | '/' | '×' | '÷') unary }
//   unary  := ('-' | '+') unary | pow                 so -2^2 = -4 (power binds tighter than the sign)
//   pow    := primary [ '^' unary ]                   right-associative: 2^3^2 = 512
//   primary:= number | "text" | 'text' | name '(' args ')' | Agg '[' field [, "WBS"] ']' | name | '(' or ')'
// Values: numbers, text, booleans (true / false); a comparison or a logical operator gives a boolean, arithmetic on a boolean counts it as 1 / 0.
// Aggregates Sum / Min / Max / Avg / Count [Field] run over the activities of the row's own phase (WBS); Sum[Field, "Groundworks"] over that
// phase and every phase below it. DurSum[...] is the Spider spelling of Sum[Duration, ...] (likewise VolSum, CostSum).

export const FUNCTIONS = {
  arithmetic: ['abs', 'round', 'floor', 'ceil', 'mod', 'min', 'max', 'sqrt'],
  comparison: ['=', '<>', '<', '>', '<=', '>='],
  logical: ['if', 'and', 'or', 'not'],
  date: ['adddays', 'diffdays', 'wd'],
  text: ['concat', 'left', 'right', 'upper', 'lower', 'len'],
};
export const AGGREGATES = ['Sum', 'Min', 'Max', 'Avg', 'Count'];
const AGG_ALIAS = { DurSum: ['Sum', 'Duration'], VolSum: ['Sum', 'Volume'], CostSum: ['Sum', 'Cost'] };
const ARITY = { abs: [1, 1], round: [1, 2], floor: [1, 1], ceil: [1, 1], mod: [2, 2], min: [1, 99], max: [1, 99], sqrt: [1, 1], if: [2, 3], and: [1, 99], or: [1, 99], not: [1, 1],
  adddays: [2, 2], diffdays: [2, 2], wd: [2, 2], concat: [1, 99], left: [2, 2], right: [2, 2], upper: [1, 1], lower: [1, 1], len: [1, 1] };

class FErr extends Error { constructor(pos, message) { super(message); this.pos = pos; } }

export function tokenize(text) {
  const s = String(text == null ? '' : text), out = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    const start = i;
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(s[i + 1] || ''))) {
      while (i < s.length && /[0-9]/.test(s[i])) i++;
      if (s[i] === '.' && /[0-9]/.test(s[i + 1] || '')) { i++; while (i < s.length && /[0-9]/.test(s[i])) i++; }
      out.push({ t: 'num', v: Number(s.slice(start, i)), pos: start }); continue;
    }
    if (c === '"' || c === "'") {
      i++; let v = '';
      while (i < s.length && s[i] !== c) { v += s[i]; i++; }
      if (i >= s.length) throw new FErr(start, 'text not closed: missing ' + c);
      i++; out.push({ t: 'str', v, pos: start }); continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      while (i < s.length && /[A-Za-z0-9_]/.test(s[i])) i++;
      const w = s.slice(start, i), lw = w.toLowerCase();
      if (lw === 'and' || lw === 'or' || lw === 'not') out.push({ t: 'op', v: lw, pos: start });
      else if (lw === 'true' || lw === 'false') out.push({ t: 'bool', v: lw === 'true', pos: start });
      else out.push({ t: 'id', v: w, pos: start });
      continue;
    }
    const two = s.slice(i, i + 2);
    if (['<=', '>=', '<>', '!=', '==', '&&', '||'].includes(two)) { out.push({ t: 'op', v: two === '&&' ? 'and' : two === '||' ? 'or' : two === '!=' ? '<>' : two === '==' ? '=' : two, pos: start }); i += 2; continue; }
    if ('+-*/^<>=&!×÷'.includes(c)) { out.push({ t: 'op', v: c === '×' ? '*' : c === '÷' ? '/' : c === '!' ? 'not' : c, pos: start }); i++; continue; }
    if ('(),[]'.includes(c)) { out.push({ t: c, pos: start }); i++; continue; }
    throw new FErr(start, 'unexpected character "' + c + '"');
  }
  out.push({ t: 'end', pos: s.length }); // an error at the end points at the position after the text (where the next token was expected)
  return out;
}

function parse(tokens, known) {
  let k = 0;
  const peek = () => tokens[k], next = () => tokens[k++];
  const isOp = (v) => peek().t === 'op' && peek().v === v;
  const expect = (t, what) => { if (peek().t !== t) throw new FErr(peek().pos, 'expected ' + what + (peek().t === 'end' ? ' at the end' : '')); return next(); };
  const refs = new Set(), aggs = [];
  const bin = (sub, ops) => () => { let l = sub(); while (peek().t === 'op' && ops.includes(peek().v)) { const o = next(); const r = sub(); l = { k: 'bin', op: o.v, l, r, pos: o.pos }; } return l; };
  const primary = () => {
    const t = peek();
    if (t.t === 'num') { next(); return { k: 'lit', v: t.v, pos: t.pos }; }
    if (t.t === 'str') { next(); return { k: 'lit', v: t.v, pos: t.pos }; }
    if (t.t === 'bool') { next(); return { k: 'lit', v: t.v, pos: t.pos }; }
    if (t.t === '(') { next(); const e = or(); expect(')', 'a value or ")"'); return e; }
    if (t.t === 'id') {
      next();
      if (peek().t === '(') {
        const fn = t.v.toLowerCase();
        if (!ARITY[fn]) throw new FErr(t.pos, 'unknown function ' + t.v);
        next(); const args = [];
        if (peek().t !== ')') { args.push(or()); while (peek().t === ',') { next(); args.push(or()); } }
        expect(')', 'a value or ")"');
        const [lo, hi] = ARITY[fn];
        if (args.length < lo || args.length > hi) throw new FErr(t.pos, t.v + ' takes ' + (lo === hi ? lo : lo + ' to ' + (hi > 9 ? 'many' : hi)) + ' argument' + (hi > 1 ? 's' : '') + ', not ' + args.length);
        return { k: 'call', fn, args, pos: t.pos };
      }
      if (peek().t === '[') {
        const alias = AGG_ALIAS[t.v], kind = alias ? alias[0] : AGGREGATES.find(a => a.toLowerCase() === t.v.toLowerCase());
        if (!kind) throw new FErr(t.pos, 'unknown aggregate ' + t.v + ' (Sum, Min, Max, Avg, Count)');
        next();
        let field = alias ? alias[1] : null, scope = null;
        if (!alias || peek().t === 'id') {
          const f = expect('id', 'a field name');
          if (alias && f.v.toLowerCase() === 'code') field = alias[1]; else field = f.v;
          if (known && !known.has(field)) throw new FErr(f.pos, 'unknown field ' + f.v);
        }
        if (peek().t === ',') { next(); const sc = next(); if (sc.t !== 'str' && sc.t !== 'num' && sc.t !== 'id') throw new FErr(sc.pos, 'expected a phase name'); scope = String(sc.v); }
        expect(']', '"]"');
        refs.add(field); aggs.push({ kind, field, scope });
        return { k: 'agg', kind, field, scope, pos: t.pos };
      }
      if (known && !known.has(t.v)) throw new FErr(t.pos, 'unknown field ' + t.v);
      refs.add(t.v);
      return { k: 'ref', name: t.v, pos: t.pos };
    }
    if (t.t === 'end') throw new FErr(t.pos, 'expected a value or ")"');
    throw new FErr(t.pos, 'expected a value, not "' + (t.v != null ? t.v : t.t) + '"');
  };
  const pow = () => { const b = primary(); if (isOp('^')) { const o = next(); return { k: 'bin', op: '^', l: b, r: unary(), pos: o.pos }; } return b; };
  const unary = () => { if (isOp('-') || isOp('+')) { const o = next(); const e = unary(); return o.v === '-' ? { k: 'neg', e, pos: o.pos } : e; } return pow(); };
  const mul = bin(unary, ['*', '/']);
  const add = bin(mul, ['+', '-', '&']);
  const cmp = () => { const l = add(); if (peek().t === 'op' && ['=', '<>', '<', '>', '<=', '>='].includes(peek().v)) { const o = next(); return { k: 'bin', op: o.v, l, r: add(), pos: o.pos }; } return l; };
  const not = () => { if (isOp('not')) { const o = next(); return { k: 'not', e: not(), pos: o.pos }; } return cmp(); };
  const and = bin(not, ['and']);
  const or = bin(and, ['or']);
  const ast = or();
  if (peek().t !== 'end') throw new FErr(peek().pos, 'unexpected "' + (peek().v != null ? peek().v : peek().t) + '"');
  return { ast, refs: [...refs], aggs };
}

/** Parse a formula. fields: iterable of the field names it may read (unknown names are errors with their position). */
export function compile(text, opts = {}) {
  if (!String(text || '').trim()) return { ok: false, error: { pos: 1, message: 'empty formula' } };
  try {
    const known = opts.fields ? new Set(opts.fields) : null;
    const r = parse(tokenize(text), known);
    return { ok: true, ...r };
  } catch (e) {
    if (e instanceof FErr) return { ok: false, error: { pos: e.pos + 1, message: e.message } };
    throw e;
  }
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const toNum = (v, pos) => {
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (isNum(v)) return v;
  if (v === '' || v == null) return 0;
  const n = Number(String(v).replace(',', '.'));
  if (Number.isFinite(n)) return n;
  throw new FErr(pos, 'not a number: "' + v + '"');
};
const truthy = (v) => (typeof v === 'boolean' ? v : isNum(v) ? v !== 0 : v != null && v !== '');
const DAY = 86400000;
const toDay = (v, pos) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); if (!m) throw new FErr(pos, 'not a date (YYYY-MM-DD): "' + v + '"'); return Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY; };
const fromDay = (d) => new Date(d * DAY).toISOString().slice(0, 10);
const cmpVals = (a, b) => {
  if ((isNum(a) || typeof a === 'boolean') && (isNum(b) || typeof b === 'boolean')) return toNum(a) - toNum(b);
  const na = Number(a), nb = Number(b);
  if (a !== '' && b !== '' && Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
  const x = String(a == null ? '' : a), y = String(b == null ? '' : b);
  return x < y ? -1 : x > y ? 1 : 0;
};

function ev(n, env) {
  switch (n.k) {
    case 'lit': return n.v;
    case 'ref': { const v = env.get(n.name); if (v instanceof Error) throw new FErr(n.pos, v.message); return v; }
    case 'agg': { if (!env.agg) throw new FErr(n.pos, 'aggregates need a table'); const v = env.agg(n.kind, n.field, n.scope); if (v instanceof Error) throw new FErr(n.pos, v.message); return v; }
    case 'neg': return -toNum(ev(n.e, env), n.pos);
    case 'not': return !truthy(ev(n.e, env));
    case 'bin': {
      if (n.op === 'and') return truthy(ev(n.l, env)) && truthy(ev(n.r, env));
      if (n.op === 'or') return truthy(ev(n.l, env)) || truthy(ev(n.r, env));
      const a = ev(n.l, env), b = ev(n.r, env);
      switch (n.op) {
        case '+': return toNum(a, n.l.pos) + toNum(b, n.r.pos);
        case '-': return toNum(a, n.l.pos) - toNum(b, n.r.pos);
        case '*': return toNum(a, n.l.pos) * toNum(b, n.r.pos);
        case '/': { const d = toNum(b, n.r.pos); if (d === 0) throw new FErr(n.pos, 'division by zero'); return toNum(a, n.l.pos) / d; }
        case '^': { const r = Math.pow(toNum(a, n.l.pos), toNum(b, n.r.pos)); if (!Number.isFinite(r)) throw new FErr(n.pos, 'power out of range'); return r; }
        case '&': return String(a == null ? '' : a) + String(b == null ? '' : b);
        case '=': return cmpVals(a, b) === 0;
        case '<>': return cmpVals(a, b) !== 0;
        case '<': return cmpVals(a, b) < 0;
        case '>': return cmpVals(a, b) > 0;
        case '<=': return cmpVals(a, b) <= 0;
        case '>=': return cmpVals(a, b) >= 0;
        default: throw new FErr(n.pos, 'unknown operator ' + n.op);
      }
    }
    case 'call': {
      const A = n.args, num = (i) => toNum(ev(A[i], env), A[i].pos), all = () => A.map(x => ev(x, env));
      switch (n.fn) {
        case 'if': return truthy(ev(A[0], env)) ? ev(A[1], env) : A.length > 2 ? ev(A[2], env) : '';
        case 'and': return A.every(x => truthy(ev(x, env)));
        case 'or': return A.some(x => truthy(ev(x, env)));
        case 'not': return !truthy(ev(A[0], env));
        case 'abs': return Math.abs(num(0));
        case 'round': { const d = A.length > 1 ? Math.round(num(1)) : 0, f = Math.pow(10, d); return Math.round(num(0) * f) / f; }
        case 'floor': return Math.floor(num(0));
        case 'ceil': return Math.ceil(num(0));
        case 'sqrt': { const v = num(0); if (v < 0) throw new FErr(n.pos, 'square root of a negative number'); return Math.sqrt(v); }
        case 'mod': { const b = num(1); if (b === 0) throw new FErr(n.pos, 'mod by zero'); const a = num(0); return a - b * Math.floor(a / b); }
        case 'min': return Math.min(...A.map((x, i) => num(i)));
        case 'max': return Math.max(...A.map((x, i) => num(i)));
        case 'adddays': return fromDay(toDay(ev(A[0], env), A[0].pos) + Math.round(num(1)));
        case 'diffdays': return toDay(ev(A[1], env), A[1].pos) - toDay(ev(A[0], env), A[0].pos);
        case 'wd': { if (!env.wd) throw new FErr(n.pos, 'wd needs a calendar'); return env.wd(ev(A[0], env), ev(A[1], env)); }
        case 'concat': return all().map(v => (v == null ? '' : String(v))).join('');
        case 'left': return String(ev(A[0], env) ?? '').slice(0, Math.max(0, Math.round(num(1))));
        case 'right': { const s = String(ev(A[0], env) ?? ''), c = Math.max(0, Math.round(num(1))); return c ? s.slice(-c) : ''; }
        case 'upper': return String(ev(A[0], env) ?? '').toUpperCase();
        case 'lower': return String(ev(A[0], env) ?? '').toLowerCase();
        case 'len': return String(ev(A[0], env) ?? '').length;
        default: throw new FErr(n.pos, 'unknown function ' + n.fn);
      }
    }
    default: throw new FErr(n.pos || 0, 'bad formula');
  }
}

export function evaluate(ast, env) {
  try {
    const v = ev(ast, env);
    if (typeof v === 'number' && !Number.isFinite(v)) return { ok: false, error: { pos: 1, message: 'result is not a finite number' } };
    return { ok: true, value: typeof v === 'number' ? Math.round(v * 1e9) / 1e9 : v };
  } catch (e) {
    if (e instanceof FErr) return { ok: false, error: { pos: e.pos + 1, message: e.message } };
    throw e;
  }
}
export function run(text, env, opts = {}) {
  const c = compile(text, opts);
  return c.ok ? evaluate(c.ast, env) : { ok: false, error: c.error };
}

/** Cycles between formula fields. defs: [{ code, formula }] (only formula fields). A field depends on every name its formula reads,
 *  aggregates included. Returns each cycle once as a path that starts and ends with the same code. */
export function fieldCycles(defs) {
  const deps = new Map();
  for (const d of defs) { const c = compile(d.formula); deps.set(d.code, c.ok ? c.refs.filter(r => r !== undefined) : []); }
  const cycles = [], seen = new Set(), state = new Map(), stack = [];
  const visit = (u) => {
    state.set(u, 1); stack.push(u);
    for (const v of deps.get(u) || []) {
      if (!deps.has(v)) continue;
      if (state.get(v) === 1) {
        const path = stack.slice(stack.indexOf(v)).concat(v), key = [...path.slice(0, -1)].sort().join('|');
        if (!seen.has(key)) { seen.add(key); cycles.push(path); }
      } else if (!state.get(v)) visit(v);
    }
    stack.pop(); state.set(u, 2);
  };
  for (const d of defs) if (!state.get(d.code)) visit(d.code);
  return cycles;
}
/** Formula fields in an order where every field comes after the formula fields it reads (fields on a cycle are left out). */
export function evalOrder(defs) {
  const inCycle = new Set(fieldCycles(defs).flat()), deps = new Map(defs.map(d => { const c = compile(d.formula); return [d.code, c.ok ? c.refs : []]; }));
  const out = [], done = new Set();
  const visit = (u) => { if (done.has(u) || inCycle.has(u)) return; done.add(u); for (const v of deps.get(u) || []) if (deps.has(v)) visit(v); out.push(u); };
  for (const d of defs) visit(d.code);
  return { order: out, inCycle };
}
