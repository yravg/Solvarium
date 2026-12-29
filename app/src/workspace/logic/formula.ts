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
//   name '[' offset ']' | name '[' field ('=' | '<>' | ',') value ']'   Modifier field: a cell of the row above / below, or of the row where field = value
//   (searched from the current row up, then from the last row up to it); '#RowNumber' and '#LastRow'; parameters are separated by ';' or ','.
// Values: numbers, text, booleans (true / false); a comparison or a logical operator gives a boolean, arithmetic on a boolean counts it as 1 / 0.
// Aggregates Sum / Min / Max / Avg / Count [Field] run over the activities of the row's own phase (WBS); Sum[Field, "Groundworks"] over that
// phase and every phase below it. DurSum[...] is the Spider spelling of Sum[Duration, ...] (likewise VolSum, CostSum).

export const FUNCTIONS = {
  arithmetic: ['abs', 'round', 'floor', 'ceil', 'mod', 'min', 'max', 'sqrt'],
  comparison: ['=', '<>', '<', '>', '<=', '>='],
  logical: ['if', 'and', 'or', 'not'],
  date: ['adddays', 'diffdays', 'wd'],
  text: ['concat', 'left', 'right', 'upper', 'lower', 'len', 'stringlen', 'contains', 'substring', 'findstring', 'findcharback', 'insert', 'replace', 'replaceallchar'],
  general: ['#RowNumber', '#LastRow', 'colorrgb'],
  dateTime: ['#DataDate', '#TargetFinish', '#CurrentDate', 'createdate', 'createdatetime', 'inkmonths', 'inkdays', 'inkhours', 'diff_days', 'diff_hours', 'diff_days_calen', 'diff_hours_calen', 'add_days_calen', 'add_hours_calen'],
  project: ['#ProjCode', '#ProjVersion', '#ProjName'],
  math: ['roundto', 'pow', 'exp', 'log', 'sin', 'cos', 'tan'],
};
const SYS = { '#rownumber': 1, '#lastrow': 1, '#datadate': 1, '#targetfinish': 1, '#currentdate': 1, '#projcode': 1, '#projversion': 1, '#projname': 1 };
/** Signature and one-line description of each function for the Functions picker (the Spider help topic Functions; positions start at 1). */
export const FUNCTION_HELP = {
  abs: { sig: 'abs(x)', text: 'Absolute value.' }, round: { sig: 'round(x; digits)', text: 'Round to a number of digits.' }, floor: { sig: 'floor(x)', text: 'Round down.' }, ceil: { sig: 'ceil(x)', text: 'Round up.' },
  mod: { sig: 'mod(a; b)', text: 'Remainder of a divided by b.' }, min: { sig: 'min(a; b; ...)', text: 'The smallest value.' }, max: { sig: 'max(a; b; ...)', text: 'The largest value.' }, sqrt: { sig: 'sqrt(x)', text: 'Square root.' },
  if: { sig: 'if(condition; then; else)', text: 'Select a value by condition.' }, and: { sig: 'and(a; b; ...)', text: 'True when all are true.' }, or: { sig: 'or(a; b; ...)', text: 'True when one is true.' }, not: { sig: 'not(a)', text: 'Negation.' },
  adddays: { sig: 'adddays(date; n)', text: 'The date n days later.' }, diffdays: { sig: 'diffdays(from; to)', text: 'Days from the first date to the second.' }, wd: { sig: 'wd(from; to)', text: 'Working days between two dates by the activity calendar.' },
  concat: { sig: 'concat(a; b; ...)', text: 'Join the values as text.' }, left: { sig: 'left(text; n)', text: 'The first n characters.' }, right: { sig: 'right(text; n)', text: 'The last n characters.' },
  upper: { sig: 'upper(text)', text: 'Upper case.' }, lower: { sig: 'lower(text)', text: 'Lower case.' }, len: { sig: 'len(text)', text: 'Length of the text.' },
  substring: { sig: 'SubString(text; from; length)', text: 'A substring of a given length from a given position (the first character is position 1).' },
  findstring: { sig: 'FindString(text; search; from)', text: 'The position of a substring found from a given position; 0 when not found.' },
  replace: { sig: 'Replace(text; from; length; new)', text: 'Replace part of a string from a given position with another string.' },
  stringlen: { sig: 'StringLen(text)', text: 'Length of the original string.' },
  contains: { sig: 'Contains(text; search)', text: 'True when the text contains the substring (case sensitive).' },
  findcharback: { sig: 'FindCharBack(text; char; from)', text: 'Position of a character found backwards from a position (default: the end); 0 when not found.' },
  insert: { sig: 'Insert(text; from; new)', text: 'Insert a substring before a given position.' },
  replaceallchar: { sig: 'ReplaceAllChar(text; search; new)', text: 'Replace every searched character with another.' },
  roundto: { sig: 'RoundTo(x; digits)', text: 'Rounding to a number of digits.' }, pow: { sig: 'pow(x; y)', text: 'x raised to the power y.' }, exp: { sig: 'exp(x)', text: 'Exponent of a number.' },
  log: { sig: 'log(x)', text: 'Natural logarithm.' }, sin: { sig: 'sin(x)', text: 'Sine (radians).' }, cos: { sig: 'cos(x)', text: 'Cosine (radians).' }, tan: { sig: 'tan(x)', text: 'Tangent (radians).' },
  createdate: { sig: 'CreateDate(year; month; day)', text: 'Create a date.' }, createdatetime: { sig: 'CreateDateTime(year; month; day; hour; minute; second)', text: 'Create a date-time.' },
  inkmonths: { sig: 'InkMonths(date)', text: 'The date as whole months (year x 12 + month - 1).' }, inkdays: { sig: 'InkDays(date)', text: 'The date as days since 1970-01-01.' }, inkhours: { sig: 'InkHours(date)', text: 'The date as hours since 1970-01-01.' },
  diff_days: { sig: 'Diff_Days(a; b)', text: 'Difference a - b in astronomical days.' }, diff_hours: { sig: 'Diff_Hours(a; b)', text: 'Difference a - b in astronomical hours.' },
  diff_days_calen: { sig: 'Diff_Days_Calen(a; b)', text: 'Difference a - b in working days of the calendar.' }, diff_hours_calen: { sig: 'Diff_Hours_Calen(a; b)', text: 'Difference a - b in working hours of the calendar.' },
  add_days_calen: { sig: 'Add_Days_Calen(date; n)', text: 'The date n working days later.' }, add_hours_calen: { sig: 'Add_Hours_Calen(date; n)', text: 'The date n working hours later.' },
  '#DataDate': { sig: '#DataDate', text: 'The project data date.' }, '#TargetFinish': { sig: '#TargetFinish', text: 'The target finish of the project.' }, '#CurrentDate': { sig: '#CurrentDate', text: 'The current physical date-time.' },
  '#ProjCode': { sig: '#ProjCode', text: 'Project code.' }, '#ProjVersion': { sig: '#ProjVersion', text: 'Project version.' }, '#ProjName': { sig: '#ProjName', text: 'Project name.' },
  '#RowNumber': { sig: '#RowNumber', text: 'The number of the row where the formula is executed (the first row is 1).' },
  '#LastRow': { sig: '#LastRow', text: 'The number of the last row.' },
  colorrgb: { sig: 'ColorRGB(red; green; blue)', text: 'A color from three components (0 to 255), as #RRGGBB.' },
};
export const AGGREGATES = ['Sum', 'Min', 'Max', 'Avg', 'Count'];
const AGG_ALIAS = { DurSum: ['Sum', 'Duration'], VolSum: ['Sum', 'Volume'], CostSum: ['Sum', 'Cost'] };
const ARITY = { abs: [1, 1], round: [1, 2], floor: [1, 1], ceil: [1, 1], mod: [2, 2], min: [1, 99], max: [1, 99], sqrt: [1, 1], if: [2, 3], and: [1, 99], or: [1, 99], not: [1, 1],
  adddays: [2, 2], diffdays: [2, 2], wd: [2, 2], concat: [1, 99], left: [2, 2], right: [2, 2], upper: [1, 1], lower: [1, 1], len: [1, 1],
  substring: [3, 3], findstring: [2, 3], replace: [4, 4], colorrgb: [3, 3],
  stringlen: [1, 1], contains: [2, 2], findcharback: [2, 3], insert: [3, 3], replaceallchar: [3, 3],
  roundto: [1, 2], pow: [2, 2], exp: [1, 1], log: [1, 1], sin: [1, 1], cos: [1, 1], tan: [1, 1],
  createdate: [3, 3], createdatetime: [6, 6], inkmonths: [1, 1], inkdays: [1, 1], inkhours: [1, 1], diff_days: [2, 2], diff_hours: [2, 2],
  diff_days_calen: [2, 2], diff_hours_calen: [2, 2], add_days_calen: [2, 2], add_hours_calen: [2, 2] };

class FErr extends Error { constructor(pos?: any, message?: any) { super(message); (this as any).pos = pos; } }

export function tokenize(text?: any) {
  const s = String(text == null ? '' : text), out: any[] = [];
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
    if (/[A-Za-z_]/.test(c) || (c === '#' && /[A-Za-z_]/.test(s[i + 1] || ''))) {
      if (c === '#') i++;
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
    if ('(),[];'.includes(c)) { out.push({ t: c === ';' ? ',' : c, pos: start }); i++; continue; }
    throw new FErr(start, 'unexpected character "' + c + '"');
  }
  out.push({ t: 'end', pos: s.length }); // an error at the end points at the position after the text (where the next token was expected)
  return out;
}

function parse(tokens?: any, known?: any): any {
  let k = 0;
  const peek = () => tokens[k], next = () => tokens[k++];
  const isOp = (v?: any) => peek().t === 'op' && peek().v === v;
  const expect = (t?: any, what?: any) => { if (peek().t !== t) throw new FErr(peek().pos, 'expected ' + what + (peek().t === 'end' ? ' at the end' : '')); return next(); };
  const refs = new Set<any>(), aggs: any[] = [];
  const bin = (sub?: any, ops?: any) => () => { let l = sub(); while (peek().t === 'op' && ops.includes(peek().v)) { const o = next(); const r = sub(); l = { k: 'bin', op: o.v, l, r, pos: o.pos }; } return l; };
  const primary = () => {
    const t = peek();
    if (t.t === 'num') { next(); return { k: 'lit', v: t.v, pos: t.pos }; }
    if (t.t === 'str') { next(); return { k: 'lit', v: t.v, pos: t.pos }; }
    if (t.t === 'bool') { next(); return { k: 'lit', v: t.v, pos: t.pos }; }
    if (t.t === '(') { next(); const e = or(); expect(')', 'a value or ")"'); return e; }
    if (t.t === 'id') {
      next();
      if (t.v[0] === '#') { if (!(SYS as Record<string, any>)[t.v.toLowerCase()]) throw new FErr(t.pos, 'unknown ' + t.v); return { k: 'sys', name: t.v.toLowerCase(), label: t.v, pos: t.pos }; }
      if (peek().t === '(') {
        const fn = t.v.toLowerCase();
        if (!(ARITY as Record<string, any>)[fn]) throw new FErr(t.pos, 'unknown function ' + t.v);
        next(); const args: any[] = [];
        if (peek().t !== ')') { args.push(or()); while (peek().t === ',') { next(); args.push(or()); } }
        expect(')', 'a value or ")"');
        const [lo, hi] = (ARITY as Record<string, any>)[fn];
        if (args.length < lo || args.length > hi) throw new FErr(t.pos, t.v + ' takes ' + (lo === hi ? lo : lo + ' to ' + (hi > 9 ? 'many' : hi)) + ' argument' + (hi > 1 ? 's' : '') + ', not ' + args.length);
        return { k: 'call', fn, args, pos: t.pos };
      }
      if (peek().t === '[' && !(AGG_ALIAS as Record<string, any>)[t.v] && !AGGREGATES.some((a?: any) => a.toLowerCase() === t.v.toLowerCase())) {   // Modifier field
        if (known && !known.has(t.v)) throw new FErr(t.pos, 'unknown field ' + t.v);
        next();
        let node: any;
        const sign = isOp('-') || isOp('+') ? next() : null;
        if (sign || peek().t === 'num') { const nt = expect('num', 'a row offset'); node = { k: 'cell', name: t.v, off: (sign && sign.v === '-' ? -1 : 1) * Math.round(nt.v), pos: t.pos }; }
        else {
          const wf = expect('id', 'a field name or a row offset');
          if (known && !known.has(wf.v)) throw new FErr(wf.pos, 'unknown field ' + wf.v);
          let neg = false;
          if (isOp('=')) next(); else if (isOp('<>')) { next(); neg = true; } else if (peek().t === ',') next(); else throw new FErr(peek().pos, 'expected "=", "<>" or ","');
          const vt = next();
          if (!['str', 'num', 'id', 'bool'].includes(vt.t)) throw new FErr(vt.pos, 'expected a value');
          refs.add(wf.v); node = { k: 'find', name: t.v, where: wf.v, neg, value: vt.v, pos: t.pos };
        }
        expect(']', '"]"'); refs.add(t.v);
        return node;
      }
      if (peek().t === '[') {
        const alias = (AGG_ALIAS as Record<string, any>)[t.v], kind = alias ? alias[0] : AGGREGATES.find((a?: any) => a.toLowerCase() === t.v.toLowerCase());
        if (!kind) throw new FErr(t.pos, 'unknown aggregate ' + t.v + ' (Sum, Min, Max, Avg, Count)');
        next();
        let field = alias ? alias[1] : null, scope: any = null;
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
  const pow = (): any => { const b = primary(); if (isOp('^')) { const o = next(); return { k: 'bin', op: '^', l: b, r: unary(), pos: o.pos }; } return b; };
  const unary = (): any => { if (isOp('-') || isOp('+')) { const o = next(); const e: any = unary(); return o.v === '-' ? { k: 'neg', e, pos: o.pos } : e; } return pow(); };
  const mul = bin(unary, ['*', '/']);
  const add = bin(mul, ['+', '-', '&']);
  const cmp = () => { const l = add(); if (peek().t === 'op' && ['=', '<>', '<', '>', '<=', '>='].includes(peek().v)) { const o = next(); return { k: 'bin', op: o.v, l, r: add(), pos: o.pos }; } return l; };
  const not = (): any => { if (isOp('not')) { const o = next(); return { k: 'not', e: not(), pos: o.pos }; } return cmp(); };
  const and = bin(not, ['and']);
  const or = bin(and, ['or']);
  const ast = or();
  if (peek().t !== 'end') throw new FErr(peek().pos, 'unexpected "' + (peek().v != null ? peek().v : peek().t) + '"');
  return { ast, refs: [...refs], aggs };
}

/** Parse a formula. fields: iterable of the field names it may read (unknown names are errors with their position). */
export function compile(text?: any, opts: any = {}) {
  if (!String(text || '').trim()) return { ok: false, error: { pos: 1, message: 'empty formula' } };
  try {
    const known = opts.fields ? new Set(opts.fields) : null;
    const r = parse(tokenize(text), known);
    return { ok: true, ...r };
  } catch (e: any) {
    if (e instanceof FErr) return { ok: false, error: { pos: (e as any).pos + 1, message: e.message } };
    throw e;
  }
}

const isNum = (v?: any) => typeof v === 'number' && Number.isFinite(v);
const toNum = (v?: any, pos?: any) => {
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (isNum(v)) return v;
  if (v === '' || v == null) return 0;
  const n = Number(String(v).replace(',', '.'));
  if (Number.isFinite(n)) return n;
  throw new FErr(pos, 'not a number: "' + v + '"');
};
const truthy = (v?: any) => (typeof v === 'boolean' ? v : isNum(v) ? v !== 0 : v != null && v !== '');
const DAY = 86400000;
const toDay = (v?: any, pos?: any) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); if (!m) throw new FErr(pos, 'not a date (YYYY-MM-DD): "' + v + '"'); return Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY; };
const fromDay = (d?: any) => new Date(d * DAY).toISOString().slice(0, 10);
// a date-time (accuracy of seconds): YYYY-MM-DD, optionally followed by " HH:MM[:SS]" or "THH:MM[:SS]"
const toStamp = (v?: any, pos?: any) => { const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(String(v || '')); if (!m) throw new FErr(pos, 'not a date (YYYY-MM-DD): "' + v + '"'); return Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)); };
const fromStamp = (ms?: any, withTime?: any) => { const s = new Date(ms).toISOString(); return withTime ? s.slice(0, 10) + ' ' + s.slice(11, 19) : s.slice(0, 10); };
const cmpVals =(a?: any, b?: any) => {
  if ((isNum(a) || typeof a === 'boolean') && (isNum(b) || typeof b === 'boolean')) return toNum(a) - toNum(b);
  const na = Number(a), nb = Number(b);
  if (a !== '' && b !== '' && Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
  const x = String(a == null ? '' : a), y = String(b == null ? '' : b);
  return x < y ? -1 : x > y ? 1 : 0;
};

function ev(n?: any, env?: any): any {
  switch (n.k) {
    case 'lit': return n.v;
    case 'ref': { const v = env.get(n.name); if (v instanceof Error) throw new FErr(n.pos, v.message); return v; }
    case 'agg': { if (!env.agg) throw new FErr(n.pos, 'aggregates need a table'); const v = env.agg(n.kind, n.field, n.scope); if (v instanceof Error) throw new FErr(n.pos, v.message); return v; }
    case 'sys': { if (!env.sys) throw new FErr(n.pos, n.label + ' needs a table'); return env.sys(n.name); }
    case 'cell': { if (!env.cell) throw new FErr(n.pos, n.name + '[' + n.off + '] needs a table'); const v = env.cell(n.name, n.off); if (v instanceof Error) throw new FErr(n.pos, v.message); return v; }
    case 'find': { if (!env.find) throw new FErr(n.pos, n.name + '[' + n.where + '] needs a table'); const v = env.find(n.name, n.where, n.neg, n.value); if (v instanceof Error) throw new FErr(n.pos, v.message); return v; }
    case 'neg': return -toNum(ev(n.e, env), n.pos);
    case 'not': return !truthy(ev(n.e, env));
    case 'bin': {
      if (n.op === 'and') return truthy(ev(n.l, env)) && truthy(ev(n.r, env));
      if (n.op === 'or') return truthy(ev(n.l, env)) || truthy(ev(n.r, env));
      const a: any = ev(n.l, env), b: any = ev(n.r, env);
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
      const A = n.args, num = (i?: any) => toNum(ev(A[i], env), A[i].pos), all = () => A.map((x?: any) => ev(x, env));
      switch (n.fn) {
        case 'if': return truthy(ev(A[0], env)) ? ev(A[1], env) : A.length > 2 ? ev(A[2], env) : '';
        case 'and': return A.every((x?: any) => truthy(ev(x, env)));
        case 'or': return A.some((x?: any) => truthy(ev(x, env)));
        case 'not': return !truthy(ev(A[0], env));
        case 'abs': return Math.abs(num(0));
        case 'round': { const d = A.length > 1 ? Math.round(num(1)) : 0, f = Math.pow(10, d); return Math.round(num(0) * f) / f; }
        case 'floor': return Math.floor(num(0));
        case 'ceil': return Math.ceil(num(0));
        case 'sqrt': { const v = num(0); if (v < 0) throw new FErr(n.pos, 'square root of a negative number'); return Math.sqrt(v); }
        case 'mod': { const b = num(1); if (b === 0) throw new FErr(n.pos, 'mod by zero'); const a = num(0); return a - b * Math.floor(a / b); }
        case 'min': return Math.min(...A.map((x?: any, i?: any) => num(i)));
        case 'max': return Math.max(...A.map((x?: any, i?: any) => num(i)));
        case 'adddays': return fromDay(toDay(ev(A[0], env), A[0].pos) + Math.round(num(1)));
        case 'diffdays': return toDay(ev(A[1], env), A[1].pos) - toDay(ev(A[0], env), A[0].pos);
        case 'wd': { if (!env.wd) throw new FErr(n.pos, 'wd needs a calendar'); return env.wd(ev(A[0], env), ev(A[1], env)); }
        case 'concat': return all().map((v?: any) => (v == null ? '' : String(v))).join('');
        case 'left': return String(ev(A[0], env) ?? '').slice(0, Math.max(0, Math.round(num(1))));
        case 'right': { const s: any = String(ev(A[0], env) ?? ''), c = Math.max(0, Math.round(num(1))); return c ? s.slice(-c) : ''; }
        case 'upper': return String(ev(A[0], env) ?? '').toUpperCase();
        case 'lower': return String(ev(A[0], env) ?? '').toLowerCase();
        case 'len': return String(ev(A[0], env) ?? '').length;
        case 'substring': { const t: any = String(ev(A[0], env) ?? ''), st = Math.max(1, Math.round(num(1))) - 1; return t.substr(st, Math.max(0, Math.round(num(2)))); }
        case 'findstring': { const t: any = String(ev(A[0], env) ?? ''), i: any = t.indexOf(String(ev(A[1], env) ?? ''), Math.max(1, A.length > 2 ? Math.round(num(2)) : 1) - 1); return i < 0 ? 0 : i + 1; }
        case 'replace': { const t: any = String(ev(A[0], env) ?? ''), st = Math.max(1, Math.round(num(1))) - 1; return t.slice(0, st) + String(ev(A[3], env) ?? '') + t.slice(st + Math.max(0, Math.round(num(2)))); }
        case 'stringlen': return String(ev(A[0], env) ?? '').length;
        case 'contains': return String(ev(A[0], env) ?? '').includes(String(ev(A[1], env) ?? ''));
        case 'findcharback': { const t: any = String(ev(A[0], env) ?? ''), c: any = String(ev(A[1], env) ?? ''), from = A.length > 2 ? Math.round(num(2)) : t.length; return c ? t.lastIndexOf(c, Math.min(t.length, from) - 1) + 1 : 0; }
        case 'insert': { const t: any = String(ev(A[0], env) ?? ''), st = Math.min(t.length, Math.max(1, Math.round(num(1))) - 1); return t.slice(0, st) + String(ev(A[2], env) ?? '') + t.slice(st); }
        case 'replaceallchar': { const c: any = String(ev(A[1], env) ?? ''); return c ? String(ev(A[0], env) ?? '').split(c).join(String(ev(A[2], env) ?? '')) : String(ev(A[0], env) ?? ''); }
        case 'roundto': { const d = A.length > 1 ? Math.round(num(1)) : 0, f = Math.pow(10, d); return Math.round(num(0) * f) / f; }
        case 'pow': { const r = Math.pow(num(0), num(1)); if (!Number.isFinite(r)) throw new FErr(n.pos, 'power out of range'); return r; }
        case 'exp': { const r = Math.exp(num(0)); if (!Number.isFinite(r)) throw new FErr(n.pos, 'exponent out of range'); return r; }
        case 'log': { const v = num(0); if (v <= 0) throw new FErr(n.pos, 'logarithm of a non-positive number'); return Math.log(v); }
        case 'sin': return Math.sin(num(0));
        case 'cos': return Math.cos(num(0));
        case 'tan': return Math.tan(num(0));
        case 'createdate': return fromStamp(Date.UTC(num(0), num(1) - 1, num(2)), false);
        case 'createdatetime': return fromStamp(Date.UTC(num(0), num(1) - 1, num(2), num(3), num(4), num(5)), true);
        case 'inkdays': return toStamp(ev(A[0], env), A[0].pos) / DAY;
        case 'inkhours': return toStamp(ev(A[0], env), A[0].pos) / 3600000;
        case 'inkmonths': { const d: any = new Date(toStamp(ev(A[0], env), A[0].pos)); return d.getUTCFullYear() * 12 + d.getUTCMonth(); }
        case 'diff_days': return (toStamp(ev(A[0], env), A[0].pos) - toStamp(ev(A[1], env), A[1].pos)) / DAY;
        case 'diff_hours': return (toStamp(ev(A[0], env), A[0].pos) - toStamp(ev(A[1], env), A[1].pos)) / 3600000;
        case 'diff_days_calen': { if (!env.wd) throw new FErr(n.pos, 'Diff_Days_Calen needs a calendar'); return env.wd(ev(A[1], env), ev(A[0], env)); }
        case 'diff_hours_calen': { if (!env.wdh) throw new FErr(n.pos, 'Diff_Hours_Calen needs a calendar'); return env.wdh(ev(A[1], env), ev(A[0], env)); }
        case 'add_days_calen': { if (!env.addWd) throw new FErr(n.pos, 'Add_Days_Calen needs a calendar'); return env.addWd(ev(A[0], env), num(1), 'd'); }
        case 'add_hours_calen': { if (!env.addWd) throw new FErr(n.pos, 'Add_Hours_Calen needs a calendar'); return env.addWd(ev(A[0], env), num(1), 'h'); }
        case 'colorrgb': return '#' + [0, 1, 2].map((i?: any) => Math.max(0, Math.min(255, Math.round(num(i)))).toString(16).padStart(2, '0')).join('').toUpperCase();
        default: throw new FErr(n.pos, 'unknown function ' + n.fn);
      }
    }
    default: throw new FErr(n.pos || 0, 'bad formula');
  }
}

export function evaluate(ast?: any, env?: any) {
  try {
    const v = ev(ast, env);
    if (typeof v === 'number' && !Number.isFinite(v)) return { ok: false, error: { pos: 1, message: 'result is not a finite number' } };
    return { ok: true, value: typeof v === 'number' ? Math.round(v * 1e9) / 1e9 : v };
  } catch (e: any) {
    if (e instanceof FErr) return { ok: false, error: { pos: (e as any).pos + 1, message: e.message } };
    throw e;
  }
}
export function run(text?: any, env?: any, opts: any = {}) {
  const c = compile(text, opts);
  return c.ok ? evaluate(c.ast, env) : { ok: false, error: c.error };
}

/** Cycles between formula fields. defs: [{ code, formula }] (only formula fields). A field depends on every name its formula reads,
 *  aggregates included. Returns each cycle once as a path that starts and ends with the same code. */
export function fieldCycles(defs?: any) {
  const deps = new Map<any, any>();
  for (const d of defs) { const c = compile(d.formula); deps.set(d.code, c.ok ? c.refs.filter((r?: any) => r !== undefined) : []); }
  const cycles: any[] = [], seen = new Set<any>(), state = new Map<any, any>(), stack: any[] = [];
  const visit = (u?: any) => {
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
export function evalOrder(defs?: any) {
  const inCycle = new Set(fieldCycles(defs).flat()), deps = new Map<any, any[]>(defs.map((d?: any) => { const c = compile(d.formula); return [d.code, c.ok ? c.refs : []]; }));
  const out: any[] = [], done = new Set<any>();
  const visit = (u?: any) => { if (done.has(u) || inCycle.has(u)) return; done.add(u); for (const v of deps.get(u) || []) if (deps.has(v)) visit(v); out.push(u); };
  for (const d of defs) visit(d.code);
  return { order: out, inCycle };
}
