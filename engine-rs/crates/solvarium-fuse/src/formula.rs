//! Fuse's Excel-like formula language (fuse.js `lex` / `parse` / `ev` / `evalFormula`): over a population a field is the
//! column of its values and operators work element by element; over one activity a field is its value.

use std::collections::BTreeSet;

use solvarium_fields::js::{is_ws, max, min, num_string, parse_float_str, round, utf16};

use crate::value::{Row, V, field_key};

/// Where a formula runs: a population (`row: None`, fields = the keys of the population's first row) or one activity.
pub struct Env<'a> {
    pub rows: &'a [Row],
    pub row: Option<&'a Row>,
    pub fields: &'a BTreeSet<String>,
    pub project: &'a Row,
    pub vars: &'a Row,
    pub period_start: Option<f64>,
    pub period_finish: Option<f64>,
}

#[derive(Clone, Debug, PartialEq)]
enum Tok {
    Num(f64),
    Str(String),
    Id(String),
    Op(&'static str),
}

impl Tok {
    // `T[p].v` in an error text
    fn text(&self) -> String {
        match self {
            Tok::Num(x) => num_string(*x),
            Tok::Str(s) | Tok::Id(s) => s.clone(),
            Tok::Op(o) => (*o).to_string(),
        }
    }
}

const OPS: [&str; 15] = [
    "<=", ">=", "<>", "+", "-", "*", "/", "^", "&", "=", "<", ">", "(", ")", ",",
];

fn lex(s: &str) -> Result<Vec<Tok>, String> {
    let c: Vec<char> = s.chars().collect();
    let (mut out, mut i) = (Vec::new(), 0);
    while i < c.len() {
        let ch = c[i];
        if is_ws(ch) {
            i += 1;
        } else if ch == '"' {
            let (mut j, mut t) = (i + 1, String::new());
            while j < c.len() {
                if c[j] == '"' {
                    if c.get(j + 1) == Some(&'"') {
                        t.push('"');
                        j += 2;
                        continue;
                    }
                    break;
                }
                t.push(c[j]);
                j += 1;
            }
            out.push(Tok::Str(t));
            i = j + 1;
        } else if ch == '[' {
            let j = c[i..].iter().position(|x| *x == ']').map(|k| i + k);
            out.push(Tok::Id(c[i + 1..j.unwrap_or(c.len())].iter().collect()));
            i = j.map_or(c.len(), |j| j + 1);
        } else if let Some(op) = OPS
            .iter()
            .find(|o| c[i..].iter().take(o.len()).copied().eq(o.chars()))
        {
            out.push(Tok::Op(op));
            i += op.len();
        } else if let Some(n) = number_len(&c[i..]) {
            out.push(Tok::Num(parse_float_str(
                &c[i..i + n].iter().collect::<String>(),
            )));
            i += n;
        } else if ch.is_ascii_alphabetic() || ch == '_' {
            let n = c[i..]
                .iter()
                .take_while(|x| x.is_ascii_alphanumeric() || **x == '_' || **x == '.')
                .count();
            out.push(Tok::Id(c[i..i + n].iter().collect()));
            i += n;
        } else {
            return Err(format!("formula: unexpected {ch}"));
        }
    }
    Ok(out)
}

// `/^(\d+\.?\d*|\.\d+)(e[-+]?\d+)?/i`: the length matched, if any
fn number_len(c: &[char]) -> Option<usize> {
    let digits = |from: usize| c[from..].iter().take_while(|x| x.is_ascii_digit()).count();
    let int = digits(0);
    let mut i = if int > 0 {
        let mut i = int;
        if c.get(i) == Some(&'.') {
            i += 1 + digits(i + 1);
        }
        i
    } else if c.first() == Some(&'.') && digits(1) > 0 {
        1 + digits(1)
    } else {
        return None;
    };
    if matches!(c.get(i), Some('e' | 'E')) {
        let j = i + 1 + usize::from(matches!(c.get(i + 1), Some('+' | '-')));
        let d = digits(j.min(c.len()));
        if d > 0 {
            i = j + d;
        }
    }
    Some(i)
}

#[derive(Debug)]
enum Node {
    K(V),
    Id(String),
    Neg(Box<Node>),
    Bin(&'static str, Box<Node>, Box<Node>),
    Fn(String, Vec<Node>),
}

const LEVELS: [&[&str]; 5] = [
    &["=", "<>", "<", "<=", ">", ">="],
    &["&"],
    &["+", "-"],
    &["*", "/"],
    &["^"],
];

struct Parser {
    t: Vec<Tok>,
    p: usize,
}

impl Parser {
    fn is_op(&self, v: &str) -> bool {
        matches!(self.t.get(self.p), Some(Tok::Op(o)) if *o == v)
    }

    fn expect(&mut self, v: &str) -> Result<(), String> {
        if !self.is_op(v) {
            return Err(format!("formula: expected {v}"));
        }
        self.p += 1;
        Ok(())
    }

    fn bin(&mut self, lvl: usize) -> Result<Node, String> {
        if lvl == LEVELS.len() {
            return self.unary();
        }
        let mut a = self.bin(lvl + 1)?;
        while let Some(Tok::Op(o)) = self.t.get(self.p) {
            let Some(op) = LEVELS[lvl].iter().find(|x| *x == o) else {
                break;
            };
            self.p += 1;
            a = Node::Bin(op, Box::new(a), Box::new(self.bin(lvl + 1)?));
        }
        Ok(a)
    }

    fn unary(&mut self) -> Result<Node, String> {
        if self.is_op("-") {
            self.p += 1;
            return Ok(Node::Neg(Box::new(self.unary()?)));
        }
        if self.is_op("+") {
            self.p += 1;
            return self.unary();
        }
        self.atom()
    }

    fn atom(&mut self) -> Result<Node, String> {
        let Some(t) = self.t.get(self.p).cloned() else {
            return Err("formula: unexpected end".into());
        };
        self.p += 1;
        match t {
            Tok::Num(x) => Ok(Node::K(V::Num(x))),
            Tok::Str(s) => Ok(Node::K(V::Str(s))),
            Tok::Op("(") => {
                let e = self.bin(0)?;
                self.expect(")")?;
                Ok(e)
            }
            Tok::Id(id) => {
                if self.is_op("(") {
                    self.p += 1;
                    let mut args = Vec::new();
                    if !self.is_op(")") {
                        loop {
                            args.push(self.bin(0)?);
                            if !self.is_op(",") {
                                break;
                            }
                            self.p += 1;
                        }
                    }
                    self.expect(")")?;
                    return Ok(Node::Fn(id.to_uppercase(), args));
                }
                if id.eq_ignore_ascii_case("true") {
                    return Ok(Node::K(V::Bool(true)));
                }
                if id.eq_ignore_ascii_case("false") {
                    return Ok(Node::K(V::Bool(false)));
                }
                Ok(Node::Id(field_key(&id)))
            }
            Tok::Op(o) => Err(format!("formula: unexpected {o}")),
        }
    }
}

fn parse(src: &str) -> Result<Node, String> {
    let mut p = Parser { t: lex(src)?, p: 0 };
    let e = p.bin(0)?;
    if let Some(t) = p.t.get(p.p) {
        return Err(format!("formula: trailing {}", t.text()));
    }
    Ok(e)
}

fn map1(a: V, f: impl Fn(&V) -> V) -> V {
    match a {
        V::Arr(xs) => V::Arr(xs.iter().map(f).collect()),
        x => f(&x),
    }
}

fn map2(a: V, b: V, f: impl Fn(&V, &V) -> V) -> V {
    let at = |v: &V, i: usize| match v {
        V::Arr(xs) => xs.get(i).cloned().unwrap_or(V::Null),
        x => x.clone(),
    };
    match (&a, &b) {
        (V::Arr(xs), _) | (_, V::Arr(xs)) => {
            V::Arr((0..xs.len()).map(|i| f(&at(&a, i), &at(&b, i))).collect())
        }
        _ => f(&a, &b),
    }
}

// `x ** y`: Math.pow, with JavaScript's NaN for 1 ** NaN and (+-1) ** Infinity
fn js_pow(x: f64, y: f64) -> f64 {
    if y.is_nan() || (y.is_infinite() && x.abs() == 1.0) {
        f64::NAN
    } else {
        x.powf(y)
    }
}

fn rank(v: &V) -> i32 {
    match v {
        V::Str(_) => 1,
        V::Bool(_) => 2,
        _ => 0,
    }
}

fn cmp(op: &str, x: &V, y: &V) -> bool {
    let fill = |other: &V| match other {
        V::Str(_) => V::Str(String::new()),
        V::Bool(_) => V::Bool(false),
        _ => V::Num(0.0),
    };
    let x = if *x == V::Null { fill(y) } else { x.clone() };
    let y = if *y == V::Null { fill(&x) } else { y.clone() };
    let c = if rank(&x) != rank(&y) {
        f64::from(rank(&x) - rank(&y))
    } else if let (V::Str(a), V::Str(b)) = (&x, &y) {
        let (a, b) = (utf16(&a.to_lowercase()), utf16(&b.to_lowercase()));
        match a.cmp(&b) {
            std::cmp::Ordering::Less => -1.0,
            std::cmp::Ordering::Greater => 1.0,
            std::cmp::Ordering::Equal => 0.0,
        }
    } else {
        x.to_num() - y.to_num() // Number(x): a number or a boolean here
    };
    match op {
        "=" => c == 0.0,
        "<>" => c != 0.0,
        "<" => c < 0.0,
        "<=" => c <= 0.0,
        ">" => c > 0.0,
        _ => c >= 0.0,
    }
}

fn flat(vals: Vec<V>) -> Vec<V> {
    vals.into_iter()
        .flat_map(|v| if let V::Arr(xs) = v { xs } else { vec![v] })
        .collect()
}

// SUM / AVERAGE / MIN / MAX / COUNT skip booleans, text and blanks in a range
fn nums(vals: Vec<V>) -> Vec<f64> {
    flat(vals)
        .into_iter()
        .filter_map(|v| {
            if let V::Num(x) = v {
                x.is_finite().then_some(x)
            } else {
                None
            }
        })
        .collect()
}

// `ev(n.args[i])` of a missing argument: V8's TypeError of `'k' in undefined`
const NO_ARG: &str = "Cannot use 'in' operator to search for 'k' in undefined";

fn ev(n: &Node, env: &Env) -> Result<V, String> {
    match n {
        Node::K(v) => Ok(v.clone()),
        Node::Id(id) => {
            if let Some(row) = env.row {
                if let Some(v) = row.get(id) {
                    return Ok(v.clone());
                }
            } else if env.fields.contains(id) {
                return Ok(V::Arr(
                    env.rows
                        .iter()
                        .map(|r| r.get(id).cloned().unwrap_or(V::Null))
                        .collect(),
                ));
            }
            let period = |p: Option<f64>| p.map_or(V::Null, V::Num);
            if id == "_periodstart" {
                return Ok(period(env.period_start));
            }
            if id == "_periodfinish" {
                return Ok(period(env.period_finish));
            }
            if let Some(v) = env.project.get(id).or_else(|| env.vars.get(id)) {
                return Ok(v.clone());
            }
            if env.row.is_some() {
                Ok(V::Null)
            } else {
                Err(format!("formula: unknown field {id}"))
            }
        }
        Node::Neg(a) => Ok(map1(ev(a, env)?, |v| V::Num(-v.to_num()))),
        Node::Bin(op, a, b) => {
            let (a, b) = (ev(a, env)?, ev(b, env)?);
            let num =
                |f: fn(f64, f64) -> f64| move |x: &V, y: &V| V::Num(f(x.to_num(), y.to_num()));
            Ok(match *op {
                "+" => map2(a, b, num(|x, y| x + y)),
                "-" => map2(a, b, num(|x, y| x - y)),
                "*" => map2(a, b, num(|x, y| x * y)),
                "/" => map2(a, b, num(|x, y| if y == 0.0 { f64::NAN } else { x / y })),
                "^" => map2(a, b, num(js_pow)),
                "&" => map2(a, b, |x, y| V::Str(x.js_string() + &y.js_string())),
                o => map2(a, b, |x, y| V::Bool(cmp(o, x, y))),
            })
        }
        Node::Fn(name, args) => {
            let arg = |i: usize| {
                args.get(i)
                    .map_or_else(|| Err(NO_ARG.to_string()), |a| ev(a, env))
            };
            let all = || {
                args.iter()
                    .map(|a| ev(a, env))
                    .collect::<Result<Vec<_>, _>>()
            };
            Ok(match name.as_str() {
                "SUM" => V::Num(nums(all()?).iter().fold(0.0, |s, v| s + v)),
                "AVERAGE" => {
                    let v = nums(all()?);
                    V::Num(if v.is_empty() {
                        f64::NAN
                    } else {
                        v.iter().fold(0.0, |s, x| s + x) / v.len() as f64
                    })
                }
                "MIN" => {
                    let v = nums(all()?);
                    V::Num(if v.is_empty() {
                        0.0
                    } else {
                        v.into_iter().fold(f64::INFINITY, min)
                    })
                }
                "MAX" => {
                    let v = nums(all()?);
                    V::Num(if v.is_empty() {
                        0.0
                    } else {
                        v.into_iter().fold(f64::NEG_INFINITY, max)
                    })
                }
                "COUNT" => V::Num(nums(all()?).len() as f64),
                "COUNTA" => V::Num(flat(all()?).iter().filter(|v| !v.blank()).count() as f64),
                "ABS" => map1(arg(0)?, |v| V::Num(v.to_num().abs())),
                "ROUND" => {
                    let d = arg(1)?.to_num();
                    let f = js_pow(10.0, d);
                    map1(arg(0)?, |v| V::Num(round(v.to_num() * f) / f))
                }
                "ISNUMBER" => map1(arg(0)?, |v| {
                    V::Bool(matches!(v, V::Num(x) if x.is_finite()))
                }),
                "ISBLANK" => map1(arg(0)?, |v| V::Bool(v.blank())),
                "NOT" => map1(arg(0)?, |v| V::Bool(!v.truthy_num())),
                "AND" => V::Bool(flat(all()?).iter().all(V::truthy_num)),
                "OR" => V::Bool(flat(all()?).iter().any(V::truthy_num)),
                "IF" => {
                    let c = arg(0)?;
                    let t = if args.len() > 1 {
                        arg(1)?
                    } else {
                        V::Bool(true)
                    };
                    let f = if args.len() > 2 {
                        arg(2)?
                    } else {
                        V::Bool(false)
                    };
                    let pick = |v: &V, i: usize| {
                        let x = if v.truthy_num() { &t } else { &f };
                        if let V::Arr(xs) = x {
                            xs.get(i).cloned().unwrap_or(V::Null)
                        } else {
                            x.clone()
                        }
                    };
                    match &c {
                        V::Arr(cs) => {
                            V::Arr(cs.iter().enumerate().map(|(i, v)| pick(v, i)).collect())
                        }
                        v => {
                            if v.truthy_num() {
                                t.clone()
                            } else {
                                f.clone()
                            }
                        }
                    }
                }
                _ => return Err(format!("formula: unknown function {name}")),
            })
        }
    }
}

/// `evalFormula`: the value of a Fuse formula, or the JavaScript error text; a non-finite number result is blank.
pub fn eval_formula(src: &str, env: &Env) -> Result<V, String> {
    let v = ev(&parse(src)?, env)?;
    Ok(if matches!(v, V::Num(x) if !x.is_finite()) {
        V::Null
    } else {
        v
    })
}
