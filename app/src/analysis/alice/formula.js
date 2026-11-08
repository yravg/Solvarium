// ALICE "Task Duration" / "Qty Required" formulas (G5, docs/roadmap/alice-parity.md): a small arithmetic language over named values,
// e.g. "el.volume/pr.pouring", "2*10" (days x hours), "32/num_crews", "res.crew * 0.5". Names: el.*, num_crews, num_crew_size, mat.*, eq.*, pr.*, res.<id>.
// Not workspace/logic/costFormula.js: that grammar takes quoted 'Group:Name' references and percents, not bare dotted names or functions.
// Untrusted text (imported workbooks): parsed by hand into closures, never eval'd. Any error, unknown name or non-finite result is ALICE's "#VALUE" (NaN).
const FN = { min: Math.min, max: Math.max, ceil: Math.ceil, floor: Math.floor, round: Math.round, abs: Math.abs };
const TOKEN = /\s*(?:(\d+(?:\.\d+)?(?:e[+-]?\d+)?)|([A-Za-z_]\w*(?:\.(?:\$|\w+))*)|([-+*/(),]))/y;

function tokens(src) {
  const out = [], s = String(src ?? '');
  TOKEN.lastIndex = 0;
  while (/\S/.test(s.slice(TOKEN.lastIndex))) {
    const m = TOKEN.exec(s);
    if (!m) return null;
    out.push(m[1] ? { t: 'num', v: +m[1] } : m[2] ? { t: 'id', v: m[2] } : { t: m[3] });
  }
  return out;
}

/** -> { ok: true, names, fn(vars) } or { ok: false, error: '#VALUE' } */
export function parseFormula(src) {
  const tk = tokens(src);
  if (!tk || !tk.length) return { ok: false, error: '#VALUE' };
  let i = 0;
  const names = [];
  const take = (t) => (tk[i] && tk[i].t === t ? tk[i++] : null);
  const fail = () => { throw new Error('#VALUE'); };
  // expr := term (('+'|'-') term)* ; term := unary (('*'|'/') unary)* ; unary := ('-'|'+') unary | atom
  const binary = (next, ops) => () => {
    let a = next();
    for (let op; (op = ops.find(o => take(o)));) { const l = a, r = next(); a = op === '+' ? v => l(v) + r(v) : op === '-' ? v => l(v) - r(v) : op === '*' ? v => l(v) * r(v) : v => l(v) / r(v); }
    return a;
  };
  const unary = () => { if (take('-')) { const x = unary(); return v => -x(v); } return take('+') ? unary() : atom(); };
  const term = binary(unary, ['*', '/']), expr = binary(term, ['+', '-']);
  const atom = () => {
    const t = tk[i++] || fail();
    if (t.t === 'num') return () => t.v;
    if (t.t === '(') { const x = expr(); take(')') || fail(); return x; }
    if (t.t !== 'id') fail();
    if (take('(')) {
      const f = Object.hasOwn(FN, t.v) ? FN[t.v] : fail(), args = [];
      if (!take(')')) { do args.push(expr()); while (take(',')); take(')') || fail(); }
      return v => f(...args.map(a => a(v)));
    }
    if (!names.includes(t.v)) names.push(t.v);
    return v => (v && Object.hasOwn(v, t.v) && typeof v[t.v] === 'number' ? v[t.v] : NaN);
  };
  try {
    const root = expr();
    if (i !== tk.length) fail();
    return { ok: true, names, fn: v => { const x = root(v); return Number.isFinite(x) ? x : NaN; } };
  } catch { return { ok: false, error: '#VALUE' }; }
}

export function evalFormula(src, vars) { const p = parseFormula(src); return p.ok ? p.fn(vars) : NaN; }

/** min / max of a formula over several value sets (the range ALICE shows over the selected elements); NaN when any set fails. */
export function formulaRange(src, varSets) {
  const p = parseFormula(src);
  const xs = p.ok ? varSets.map(p.fn) : [NaN];
  return xs.some(Number.isNaN) ? { min: NaN, max: NaN } : { min: Math.min(...xs), max: Math.max(...xs) };
}

/** ALICE works in hours, the engine in whole working days: a part day takes the whole day (1e-6 tolerance for float noise). */
export const hoursToDays = (h, hoursPerDay = 8) => Math.max(0, Math.ceil(h / hoursPerDay - 1e-6));

/** An assignment amount: a finite number, or a formula in this language. A bad formula has no value to apply.
 *  -> { ok: true, value } | { ok: false, error: '#VALUE', value: null } */
export function evalAmount(expr, vars) {
  if (typeof expr === 'number') return Number.isFinite(expr) ? { ok: true, value: expr } : { ok: false, error: '#VALUE', value: null };
  const s = String(expr ?? '').trim();
  if (!s) return { ok: false, error: '#VALUE', value: null };
  const p = parseFormula(s);
  if (!p.ok) return { ok: false, error: '#VALUE', value: null };
  const x = p.fn(vars || {});
  return Number.isFinite(x) ? { ok: true, value: x } : { ok: false, error: '#VALUE', value: null };
}

/** Variables for an amount formula. resources maps an id to units already resolved (res.<id>). */
export function amountVars({ num_crews = 0, resources = {} } = {}) {
  const vars = { num_crews: +num_crews || 0 };
  for (const [id, n] of Object.entries(resources)) if (Number.isFinite(+n)) vars['res.' + id] = +n;
  return vars;
}

/** Names whose amount formula does not evaluate. A plain number is not a formula, so it is skipped. */
export function amountProblems(items, vars) {
  const bad = [];
  for (const it of items || []) {
    const qty = it && it.qty;
    if (qty == null || String(qty).trim() === '') continue;
    if (/^[-+]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?$/i.test(String(qty).trim())) continue;
    if (!evalAmount(qty, vars).ok) bad.push(it.name || String(qty));
  }
  return bad;
}
