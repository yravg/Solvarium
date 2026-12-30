// Formula components (SP-08-03): a component whose amount is a formula over other components and user fields.
//   'Cost:Custo Basico' * 'UserField:cod_cost01'      references are quoted 'Group:Name'; Group is Cost or UserField
//   10% , + - * / ( ) , unary minus                    a number may carry a percent sign (10% = 0.1)
// Cost:<code or name> is the other component's total (unit cost and discount applied); UserField:<name> a number kept with the project.
// A reference to an unknown group ('User_Field:'), an unknown name, or a circular chain is refused with a message that names the parts.
// Pure: the parser knows nothing about the schedule; costModel.js feeds it the component totals.

export interface FormulaRef {
  group: string;
  name: string;
}

export type FormulaAst =
  | { num: number; ref?: undefined; op?: undefined }
  | { ref: FormulaRef; num?: undefined; op?: undefined }
  | { op: 'neg'; l: FormulaAst; num?: undefined; ref?: undefined; r?: undefined }
  | { op: '+' | '-' | '*' | '/'; l: FormulaAst; r: FormulaAst; num?: undefined; ref?: undefined };

export type ParseFormulaResult =
  | { ok: true; ast: FormulaAst; refs: FormulaRef[] }
  | { ok: false; error: string; pos: number };

export interface FormulaComponent {
  id: string;
  code?: string;
  name?: string;
  formula?: string | null;
}

interface Token {
  k: string;
  v?: any;
  pos: number;
}

export const GROUPS = ['Cost', 'UserField'];

function tokenize(src: unknown): { tokens: Token[]; error?: undefined; pos?: undefined } | { error: string; pos: number; tokens?: undefined } {
  const t: Token[] = [], s = String(src == null ? '' : src);
  for (let i = 0; i < s.length;) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === "'" || c === '"') {
      const j = s.indexOf(c, i + 1);
      if (j < 0) return { error: 'unterminated reference starting at position ' + (i + 1), pos: i };
      t.push({ k: 'ref', v: s.slice(i + 1, j), pos: i }); i = j + 1; continue;
    }
    const m = /^(\d+(\.\d*)?|\.\d+)/.exec(s.slice(i));
    if (m) { t.push({ k: 'num', v: parseFloat(m[1]), pos: i }); i += m[1].length; continue; }
    if ('+-*/()%'.includes(c)) { t.push({ k: c, pos: i }); i++; continue; }
    return { error: "unexpected '" + c + "' at position " + (i + 1), pos: i };
  }
  return { tokens: t };
}

/** Parse -> { ok: true, ast, refs: [{ group, name }] } | { ok: false, error, pos }. */
export function parseFormula(src: unknown): ParseFormulaResult {
  const tk = tokenize(src);
  if (tk.error) return { ok: false, error: tk.error, pos: tk.pos };
  const t = tk.tokens!, refs: FormulaRef[] = [];
  if (!t.length) return { ok: false, error: 'the formula is empty', pos: 0 };
  let i = 0;
  function fail(msg: string, pos: number): never { const e: any = new Error(msg); e.pos = pos; throw e; }
  const peek = (): Token | undefined => t[i];
  function expr(): FormulaAst { let l = term(); while (peek() && (peek()!.k === '+' || peek()!.k === '-')) { const op = t[i++].k as '+' | '-'; l = { op, l, r: term() }; } return l; }
  function term(): FormulaAst { let l = factor(); while (peek() && (peek()!.k === '*' || peek()!.k === '/')) { const op = t[i++].k as '*' | '/'; l = { op, l, r: factor() }; } return l; }
  function factor(): FormulaAst {
    const x = peek();
    if (!x) return fail('the formula ends where a value was expected', String(src ?? '').length);
    if (x.k === '-') { i++; return { op: 'neg', l: factor() }; }
    if (x.k === '+') { i++; return factor(); }
    if (x.k === 'num') { i++; let v: number = x.v; while (peek() && peek()!.k === '%') { i++; v /= 100; } return { num: v }; }
    if (x.k === 'ref') {
      i++;
      const c = String(x.v).indexOf(':');
      if (c < 0) fail("reference '" + x.v + "' needs the form 'Group:Name'", x.pos);
      const group = String(x.v).slice(0, c).trim(), name = String(x.v).slice(c + 1).trim();
      if (!GROUPS.includes(group)) fail("unknown group '" + group + "' in '" + x.v + "' (use " + GROUPS.join(' or ') + ')', x.pos);
      if (!name) fail("'" + x.v + "' has no name after the colon", x.pos);
      refs.push({ group, name });
      return { ref: { group, name } };
    }
    if (x.k === '(') { i++; const e = expr(); if (!peek() || peek()!.k !== ')') fail("missing ')'", x.pos); i++; return e; }
    return fail("unexpected '" + x.k + "' at position " + (x.pos + 1), x.pos);
  }
  try {
    const ast = expr();
    if (i < t.length) fail("unexpected '" + (t[i].k === 'num' ? t[i].v : t[i].k === 'ref' ? t[i].v : t[i].k) + "' at position " + (t[i].pos + 1), t[i].pos);
    return { ok: true, ast, refs };
  } catch (e: any) { return { ok: false, error: e.message, pos: e.pos == null ? 0 : e.pos }; }
}

/** Evaluate a parsed formula; resolve(group, name) returns a number or throws. Division by zero throws. */
export function evalAst(ast: FormulaAst, resolve: (group: string, name: string) => number): number {
  if (ast.num != null) return ast.num;
  if (ast.ref) return resolve(ast.ref.group, ast.ref.name);
  const a = evalAst(ast.l, resolve);
  if (ast.op === 'neg') return -a;
  const b = evalAst(ast.r, resolve);
  if (ast.op === '+') return a + b;
  if (ast.op === '-') return a - b;
  if (ast.op === '*') return a * b;
  if (b === 0) throw new Error('division by zero');
  return a / b;
}

const key = (s: unknown): string => String(s).trim().toLowerCase();
/** Component a Cost: reference points at: by code, then by name (case-insensitive). */
export function findComponent<T extends FormulaComponent>(components: T[], name: string): T | null {
  const k = key(name);
  return components.find(c => key(c.code) === k) || components.find(c => key(c.name) === k) || null;
}

/**
 * Check every formula of a component list. Returns { errors: { [componentId]: message }, order: [componentId...] } where order is a
 * dependency order (referenced components first) for the formula components and errors names unknown references and circular chains:
 * "circular reference: Taxa de reserva -> Valor total -> Taxa de reserva".
 */
export function checkFormulas(
  components: FormulaComponent[],
  userFields: Record<string, unknown> = {},
): { errors: Record<string, string>; order: string[]; parsed: Record<string, ParseFormulaResult> } {
  const errors: Record<string, string> = {}, deps: Record<string, string[]> = {}, parsed: Record<string, ParseFormulaResult> = {};
  const uf = Object.fromEntries(Object.entries(userFields || {}).map(([k, v]) => [key(k), v]));
  for (const c of components) {
    if (!c.formula || !String(c.formula).trim()) continue;
    const p = parseFormula(c.formula); parsed[c.id] = p;
    if (!p.ok) { errors[c.id] = p.error; continue; }
    deps[c.id] = [];
    for (const r of p.refs) {
      if (r.group === 'Cost') {
        const t = findComponent(components, r.name);
        if (!t) { errors[c.id] = "no component '" + r.name + "' to take Cost: from"; break; }
        deps[c.id].push(t.id);
      } else if (!(key(r.name) in uf)) { errors[c.id] = "no user field '" + r.name + "' (UserField: needs a value on the project)"; break; }
    }
  }
  // cycles: depth-first over components that have a formula
  const state: Record<string, number> = {}, order: string[] = [], name = (id: string) => (components.find(c => c.id === id) || {}).name || id;
  const visit = (id: string, path: string[]) => {
    if (state[id] === 2) return;
    if (state[id] === 1) {
      const loop = path.slice(path.indexOf(id)).concat(id).map(name).join(' -> ');
      for (const p of path.slice(path.indexOf(id))) errors[p] = 'circular reference: ' + loop;
      return;
    }
    state[id] = 1;
    for (const d of deps[id] || []) if (parsed[d] && parsed[d].ok) visit(d, path.concat(id));
    state[id] = 2;
    if (!errors[id] && parsed[id] && parsed[id].ok) order.push(id);
  };
  for (const id of Object.keys(deps)) visit(id, []);
  return { errors, order, parsed };
}

/** Evaluate one formula text against the totals of the other components: { ok, value } | { ok: false, error }. */
export function evaluate(
  formula: string,
  components: FormulaComponent[],
  totalOf: (id: string) => number,
  userFields: Record<string, unknown> = {},
): { ok: true; value: number } | { ok: false; error: string } {
  const p = parseFormula(formula);
  if (!p.ok) return { ok: false, error: p.error };
  const uf = Object.fromEntries(Object.entries(userFields || {}).map(([k, v]) => [key(k), v]));
  try {
    const value = evalAst(p.ast, (g, n) => {
      if (g === 'Cost') { const c = findComponent(components, n); if (!c) throw new Error("no component '" + n + "'"); return totalOf(c.id); }
      if (!(key(n) in uf)) throw new Error("no user field '" + n + "'");
      return +Number(uf[key(n)]);
    });
    return isFinite(value) ? { ok: true, value } : { ok: false, error: 'the formula does not give a number' };
  } catch (e: any) { return { ok: false, error: e.message }; }
}
