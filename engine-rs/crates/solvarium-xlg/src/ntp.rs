//! The milestone (NTP) sheet's formulas, equal to `app/src/io/xlsxNtp.js` `evalNtp` (RS-XLG.3).
//!
//! EDATE (RS-XLG.7) goes through [`crate::cd::edate`]. A formula outside the covered set, or one in a cycle, keeps its cached value (`how: 'kept'`), exactly as the JS does.

use std::collections::{HashMap, HashSet};

use serde_json::{Map, Value, json};

use crate::{col_idx, col_name, low, names::quoted_prefixes};

/// A cell value: number, text, boolean, blank or an Excel error
#[derive(Debug, Clone, PartialEq)]
enum V {
    N(f64),
    S(String),
    B(bool),
    Null,
    E(String),
}

impl V {
    fn from_json(v: &Value) -> Self {
        match v {
            Value::Number(n) => Self::N(n.as_f64().unwrap_or(0.0)),
            Value::String(s) => Self::S(s.clone()),
            Value::Bool(b) => Self::B(*b),
            Value::Object(o) => match o.get("err") {
                Some(Value::String(e)) => Self::E(e.clone()),
                _ => Self::Null,
            },
            _ => Self::Null,
        }
    }
    fn to_json(&self) -> Value {
        match self {
            Self::N(n) => json!(n),
            Self::S(s) => json!(s),
            Self::B(b) => json!(b),
            Self::Null => Value::Null,
            Self::E(e) => json!({ "err": e }),
        }
    }
}

/// Why a formula is not worked out: outside the covered set, or a cycle that re-entered the cell `at`
enum Stop {
    Unsupported,
    Cycle(String),
}

type R<T> = Result<T, Stop>;

#[derive(Debug, Clone)]
struct Ref {
    sheet: Option<String>,
    r1: f64,
    c1: f64,
    r2: f64,
    c2: f64,
    range: bool,
}

#[derive(Debug, Clone)]
enum Node {
    Lit(V),
    Ref(Ref),
    Name(String),
    Neg(Box<Node>),
    Pos(Box<Node>),
    Bin(String, Box<Node>, Box<Node>),
    Fn(String, Vec<Option<Node>>),
}

#[derive(Debug, Clone)]
enum Tok {
    Num(f64),
    Str(String),
    Ref(Ref),
    Id(String),
    Op(String),
}

fn digits(b: &[u8], mut i: usize) -> usize {
    while i < b.len() && b[i].is_ascii_digit() {
        i += 1;
    }
    i
}

/// `$?[A-Z]{1,3}$?[1-9]\d*` at byte `i`: (column, row, end)
fn cell_at(s: &str, i: usize) -> Option<(f64, f64, usize)> {
    let b = s.as_bytes();
    let mut j = i + usize::from(b.get(i) == Some(&b'$'));
    let l0 = j;
    while j < b.len() && j - l0 < 3 && b[j].is_ascii_uppercase() {
        j += 1;
    }
    if j == l0 {
        return None;
    }
    let letters = &s[l0..j];
    j += usize::from(b.get(j) == Some(&b'$'));
    if !b.get(j).is_some_and(|c| (b'1'..=b'9').contains(c)) {
        return None;
    }
    let e = digits(b, j + 1);
    #[allow(clippy::cast_precision_loss, reason = "3 letters")]
    let col = col_idx(letters) as f64;
    Some((col, s[j..e].parse::<f64>().unwrap_or(f64::NAN), e))
}

fn ref_lookahead_ok(b: &[u8], i: usize) -> bool {
    !b.get(i)
        .is_some_and(|c| c.is_ascii_alphanumeric() || *c == b'_' || *c == b'(')
}

/// the cell / range after an optional sheet prefix, from byte `i`: (node, end)
fn ref_body(s: &str, i: usize, sheet: Option<String>) -> Option<(Ref, usize)> {
    let b = s.as_bytes();
    let (c1, r1, e1) = cell_at(s, i)?;
    if b.get(e1) == Some(&b':')
        && let Some((c2, r2, e2)) = cell_at(s, e1 + 1)
        && ref_lookahead_ok(b, e2)
    {
        return Some((
            Ref {
                sheet,
                r1,
                c1,
                r2,
                c2,
                range: true,
            },
            e2,
        ));
    }
    ref_lookahead_ok(b, e1).then_some((
        Ref {
            sheet,
            r1,
            c1,
            r2: r1,
            c2: c1,
            range: false,
        },
        e1,
    ))
}

/// The JS `REF` regex at the start of `s`: (node, matched length in bytes)
fn ref_at(s: &str) -> Option<(Ref, usize)> {
    for (sheet, at) in quoted_prefixes(s) {
        if let Some(m) = ref_body(s, at, Some(sheet)) {
            return Some(m);
        }
    }
    let b = s.as_bytes();
    if b.first()
        .is_some_and(|c| c.is_ascii_alphabetic() || *c == b'_')
    {
        let mut j = 1;
        while j < b.len() && (b[j].is_ascii_alphanumeric() || b[j] == b'_' || b[j] == b'.') {
            j += 1;
        }
        if b.get(j) == Some(&b'!')
            && let Some(m) = ref_body(s, j + 1, Some(s[..j].to_string()))
        {
            return Some(m);
        }
    }
    ref_body(s, 0, None)
}

fn parse_ref(text: &str) -> Option<Ref> {
    ref_at(text).and_then(|(r, n)| (n == text.len()).then_some(r))
}

/// `"..."` with `""` inside, as the greedy regex takes it (the longest run that closes): (text, length)
fn string_at(s: &str) -> Option<(String, usize)> {
    let b = s.as_bytes();
    let mut i = 1;
    let mut best = None;
    while i < b.len() {
        if b[i] == b'"' {
            best = Some(i);
            if b.get(i + 1) == Some(&b'"') {
                i += 2;
                continue;
            }
            break;
        }
        i += 1;
    }
    best.map(|q| (s[1..q].replace("\"\"", "\""), q + 1))
}

fn tokenize(src: &str) -> R<Vec<Tok>> {
    let mut out = Vec::new();
    let mut i = 0;
    while i < src.len() {
        let rest = &src[i..];
        let b = rest.as_bytes();
        if b[0] == b' ' {
            i += 1;
            continue;
        }
        if b[0].is_ascii_digit() {
            let mut j = digits(b, 0);
            if b.get(j) == Some(&b'.') && b.get(j + 1).is_some_and(u8::is_ascii_digit) {
                j = digits(b, j + 1);
            }
            if matches!(b.get(j), Some(b'E' | b'e')) {
                let k = j + 1 + usize::from(matches!(b.get(j + 1), Some(b'+' | b'-')));
                if b.get(k).is_some_and(u8::is_ascii_digit) {
                    j = digits(b, k);
                }
            }
            out.push(Tok::Num(
                rest[..j].parse::<f64>().map_err(|_| Stop::Unsupported)?,
            ));
            i += j;
            continue;
        }
        if b[0] == b'"' {
            let (t, n) = string_at(rest).ok_or(Stop::Unsupported)?;
            out.push(Tok::Str(t));
            i += n;
            continue;
        }
        if let Some((r, n)) = ref_at(rest) {
            out.push(Tok::Ref(r));
            i += n;
            continue;
        }
        if b[0].is_ascii_alphabetic() || b[0] == b'_' || b[0] == b'\\' {
            let mut j = 1;
            while j < b.len() && (b[j].is_ascii_alphanumeric() || b[j] == b'_' || b[j] == b'.') {
                j += 1;
            }
            out.push(Tok::Id(rest[..j].to_string()));
            i += j;
            continue;
        }
        if let Some(op) = ["<>", "<=", ">="].into_iter().find(|o| rest.starts_with(o)) {
            out.push(Tok::Op(op.to_string()));
            i += 2;
            continue;
        }
        if b"-+*/&=<>(),".contains(&b[0]) {
            out.push(Tok::Op((b[0] as char).to_string()));
            i += 1;
            continue;
        }
        return Err(Stop::Unsupported);
    }
    Ok(out)
}

struct Parser {
    tk: Vec<Tok>,
    p: usize,
}

impl Parser {
    fn is_op(&self, v: &str) -> bool {
        matches!(self.tk.get(self.p), Some(Tok::Op(o)) if o == v)
    }
    fn bin(&mut self, level: u8) -> R<Node> {
        let ops: &[&str] = match level {
            0 => &["=", "<>", "<", ">", "<=", ">="],
            1 => &["&"],
            2 => &["+", "-"],
            _ => &["*", "/"],
        };
        let next = |me: &mut Self| {
            if level == 3 {
                me.primary()
            } else {
                me.bin(level + 1)
            }
        };
        let mut a = next(self)?;
        while let Some(Tok::Op(o)) = self.tk.get(self.p) {
            if !ops.contains(&o.as_str()) {
                break;
            }
            let op = o.clone();
            self.p += 1;
            a = Node::Bin(op, Box::new(a), Box::new(next(self)?));
        }
        Ok(a)
    }
    fn primary(&mut self) -> R<Node> {
        let t = self.tk.get(self.p).cloned().ok_or(Stop::Unsupported)?;
        self.p += 1;
        match t {
            Tok::Num(n) => Ok(Node::Lit(V::N(n))),
            Tok::Str(s) => Ok(Node::Lit(V::S(s))),
            Tok::Ref(r) => Ok(Node::Ref(r)),
            Tok::Op(o) if o == "(" => {
                let e = self.bin(0)?;
                if !self.is_op(")") {
                    return Err(Stop::Unsupported);
                }
                self.p += 1;
                Ok(e)
            }
            Tok::Op(o) if o == "-" || o == "+" => {
                let a = Box::new(self.primary()?);
                Ok(if o == "-" { Node::Neg(a) } else { Node::Pos(a) })
            }
            Tok::Id(id) => {
                if self.is_op("(") {
                    self.p += 1;
                    let name = id.to_ascii_uppercase();
                    let mut args = Vec::new();
                    if self.is_op(")") {
                        self.p += 1;
                        return Ok(Node::Fn(name, args));
                    }
                    loop {
                        args.push(if self.is_op(",") || self.is_op(")") {
                            None
                        } else {
                            Some(self.bin(0)?)
                        });
                        if self.is_op(",") {
                            self.p += 1;
                            continue;
                        }
                        if self.is_op(")") {
                            self.p += 1;
                            break;
                        }
                        return Err(Stop::Unsupported);
                    }
                    return Ok(Node::Fn(name, args));
                }
                let u = id.to_ascii_uppercase();
                if u == "TRUE" || u == "FALSE" {
                    return Ok(Node::Lit(V::B(u == "TRUE")));
                }
                Ok(Node::Name(id))
            }
            Tok::Op(_) => Err(Stop::Unsupported),
        }
    }
}

fn parse(src: &str) -> R<Node> {
    let mut p = Parser {
        tk: tokenize(src)?,
        p: 0,
    };
    let e = p.bin(0)?;
    if p.p < p.tk.len() {
        return Err(Stop::Unsupported);
    }
    Ok(e)
}

fn is_num_text(s: &str) -> bool {
    let b = s.as_bytes();
    let mut i = usize::from(matches!(b.first(), Some(b'+' | b'-')));
    let d0 = i;
    i = digits(b, i);
    let int_digits = i > d0;
    if int_digits {
        if b.get(i) == Some(&b'.') {
            i = digits(b, i + 1);
        }
    } else {
        if b.get(i) != Some(&b'.') {
            return false;
        }
        let f0 = i + 1;
        i = digits(b, f0);
        if i == f0 {
            return false;
        }
    }
    if matches!(b.get(i), Some(b'E' | b'e')) {
        let k = i + 1 + usize::from(matches!(b.get(i + 1), Some(b'+' | b'-')));
        let e = digits(b, k);
        if e == k {
            return false;
        }
        i = e;
    }
    i == b.len()
}

fn num(v: V) -> V {
    match v {
        V::E(_) | V::N(_) => v,
        V::Null => V::N(0.0),
        V::B(b) => V::N(if b { 1.0 } else { 0.0 }),
        V::S(s) => {
            let t = s.trim();
            if !t.is_empty() && is_num_text(t) {
                V::N(t.parse::<f64>().unwrap_or(f64::NAN))
            } else {
                V::E("#VALUE!".into())
            }
        }
    }
}

fn text(v: V) -> R<V> {
    Ok(match v {
        V::E(_) | V::S(_) => v,
        V::Null => V::S(String::new()),
        V::B(b) => V::S(if b { "TRUE" } else { "FALSE" }.into()),
        V::N(n) => {
            if n.fract() == 0.0 && n.abs() < 1e15 {
                #[allow(clippy::cast_possible_truncation, reason = "whole and below 1e15")]
                V::S(format!("{}", n as i64))
            } else {
                return Err(Stop::Unsupported);
            }
        }
    })
}

fn rank(v: &V) -> u8 {
    match v {
        V::N(_) => 0,
        V::S(_) => 1,
        _ => 2,
    }
}

fn compare(a: V, b: V) -> std::cmp::Ordering {
    use std::cmp::Ordering;
    let a = if a == V::Null {
        match &b {
            V::Null | V::N(_) => V::N(0.0),
            V::S(_) => V::S(String::new()),
            _ => V::B(false),
        }
    } else {
        a
    };
    let b = if b == V::Null {
        match &a {
            V::N(_) => V::N(0.0),
            V::S(_) => V::S(String::new()),
            _ => V::B(false),
        }
    } else {
        b
    };
    if rank(&a) != rank(&b) {
        return rank(&a).cmp(&rank(&b));
    }
    match (a, b) {
        (V::N(x), V::N(y)) => x.partial_cmp(&y).unwrap_or(Ordering::Equal),
        (V::S(x), V::S(y)) => low(&x).encode_utf16().cmp(low(&y).encode_utf16()),
        (V::B(x), V::B(y)) => x.cmp(&y),
        _ => Ordering::Equal,
    }
}

#[derive(Clone, Copy, PartialEq)]
enum Where {
    Own,
    Gantt,
}

struct Cell<'a> {
    f: Option<&'a str>,
    v: &'a Value,
}

struct Merge {
    r1: f64,
    c1: f64,
    r2: f64,
    c2: f64,
}

struct Ctx<'a> {
    own: String,
    gs: String,
    by_ref: HashMap<&'a str, Cell<'a>>,
    gv: HashMap<&'a str, &'a Value>,
    names: HashMap<String, &'a str>,
    merges: Vec<Merge>,
    memo: HashMap<String, (V, bool)>,
    busy: HashSet<String>,
}

fn err(e: &str) -> V {
    V::E(e.into())
}

enum RefOr {
    Ref(Ref),
    V(V),
}

impl Ctx<'_> {
    fn where_(&self, r: &Ref) -> R<Where> {
        match &r.sheet {
            None => Ok(Where::Own),
            Some(s) if low(s) == self.own => Ok(Where::Own),
            Some(s) if low(s) == self.gs => Ok(Where::Gantt),
            Some(_) => Err(Stop::Unsupported),
        }
    }
    fn cell_at(&mut self, w: Where, row: f64, col: f64) -> R<V> {
        #[allow(
            clippy::cast_possible_truncation,
            reason = "whole row / column numbers"
        )]
        let key = format!("{}{}", col_name(col as i64), row as i64);
        if w == Where::Gantt {
            return Ok(self
                .gv
                .get(key.as_str())
                .map_or(V::Null, |v| V::from_json(v)));
        }
        let Some(c) = self.by_ref.get(key.as_str()) else {
            return Ok(V::Null);
        };
        match c.f {
            None => Ok(V::from_json(c.v)),
            Some(f) => {
                let (f, v) = (f.to_string(), c.v);
                Ok(self.result(&key, &f, v)?.0)
            }
        }
    }
    fn named(&self, name: &str) -> RefOr {
        match self.names.get(&low(name)) {
            None => RefOr::V(err("#NAME?")),
            Some(r) => parse_ref(r.strip_prefix('=').unwrap_or(r))
                .map_or(RefOr::V(err("#REF!")), RefOr::Ref),
        }
    }
    fn values(&mut self, node: &Node) -> R<Vec<V>> {
        let r = match node {
            Node::Name(n) => match self.named(n) {
                RefOr::V(v) => return Ok(vec![v]),
                RefOr::Ref(r) => r,
            },
            Node::Ref(r) => r.clone(),
            _ => return Err(Stop::Unsupported),
        };
        let w = self.where_(&r)?;
        let mut out = Vec::new();
        let mut row = r.r1;
        while row <= r.r2 {
            let mut col = r.c1;
            while col <= r.c2 {
                out.push(self.cell_at(w, row, col)?);
                col += 1.0;
            }
            row += 1.0;
        }
        Ok(out)
    }
    fn scalar_ref(&mut self, r: &Ref) -> R<V> {
        if r.range {
            return Err(Stop::Unsupported);
        }
        let w = self.where_(r)?;
        self.cell_at(w, r.r1, r.c1)
    }
    fn as_ref(&mut self, node: Option<&Node>) -> R<RefOr> {
        match node {
            None => Ok(RefOr::V(err("#VALUE!"))),
            Some(Node::Ref(r)) => Ok(RefOr::Ref(r.clone())),
            Some(Node::Name(n)) => Ok(self.named(n)),
            Some(Node::Fn(name, args)) if name == "INDIRECT" => {
                let t = self.ev(args.first().and_then(Option::as_ref))?;
                if let V::E(_) = t {
                    return Ok(RefOr::V(t));
                }
                Ok(match text(t)? {
                    V::S(s) => parse_ref(&s).map_or(RefOr::V(err("#REF!")), RefOr::Ref),
                    v => RefOr::V(v),
                })
            }
            Some(_) => Err(Stop::Unsupported),
        }
    }
    fn agg(&mut self, args: &[Option<Node>], f: fn(f64, f64) -> f64, init: f64) -> R<V> {
        let mut acc: Option<f64> = None;
        for a in args {
            let vs = match a {
                Some(n @ (Node::Ref(_) | Node::Name(_))) => self
                    .values(n)?
                    .into_iter()
                    .filter(|v| matches!(v, V::N(_) | V::E(_)))
                    .collect(),
                _ => vec![num(self.ev(a.as_ref())?)],
            };
            for v in vs {
                match v {
                    V::E(_) => return Ok(v),
                    V::N(x) => acc = Some(f(acc.unwrap_or(init), x)),
                    _ => {}
                }
            }
        }
        Ok(V::N(acc.unwrap_or(0.0)))
    }
    fn ev(&mut self, node: Option<&Node>) -> R<V> {
        let Some(node) = node else { return Ok(V::Null) };
        match node {
            Node::Lit(v) => Ok(v.clone()),
            Node::Ref(r) => self.scalar_ref(r),
            Node::Name(n) => match self.named(n) {
                RefOr::V(v) => Ok(v),
                RefOr::Ref(r) => self.scalar_ref(&r),
            },
            Node::Neg(a) => Ok(match num(self.ev(Some(a))?) {
                V::N(x) => V::N(-x),
                v => v,
            }),
            Node::Pos(a) => self.ev(Some(a)),
            Node::Bin(op, a, b) => {
                let (a, b) = (self.ev(Some(a))?, self.ev(Some(b))?);
                if op == "&" {
                    let x = text(a)?;
                    let y = text(b)?;
                    return Ok(match (x, y) {
                        (e @ V::E(_), _) | (_, e @ V::E(_)) => e,
                        (V::S(x), V::S(y)) => V::S(x + &y),
                        _ => V::Null,
                    });
                }
                if matches!(op.as_str(), "+" | "-" | "*" | "/") {
                    return Ok(match (num(a), num(b)) {
                        (e @ V::E(_), _) | (_, e @ V::E(_)) => e,
                        (V::N(x), V::N(y)) => match op.as_str() {
                            "+" => V::N(x + y),
                            "-" => V::N(x - y),
                            "*" => V::N(x * y),
                            _ if y == 0.0 => err("#DIV/0!"),
                            _ => V::N(x / y),
                        },
                        _ => V::Null,
                    });
                }
                if let V::E(_) = a {
                    return Ok(a);
                }
                if let V::E(_) = b {
                    return Ok(b);
                }
                let c = compare(a, b);
                use std::cmp::Ordering::{Equal, Greater, Less};
                Ok(V::B(match op.as_str() {
                    "=" => c == Equal,
                    "<>" => c != Equal,
                    "<" => c == Less,
                    ">" => c == Greater,
                    "<=" => c != Greater,
                    _ => c != Less,
                }))
            }
            Node::Fn(name, args) => self.call(name, args),
        }
    }
    fn call(&mut self, name: &str, args: &[Option<Node>]) -> R<V> {
        let arg = |i: usize| args.get(i).and_then(Option::as_ref);
        match name {
            "MAX" => self.agg(args, f64::max, f64::NEG_INFINITY),
            "MIN" => self.agg(args, f64::min, f64::INFINITY),
            "SUM" => self.agg(args, |s, v| s + v, 0.0),
            "IF" => {
                let c = self.ev(arg(0))?;
                if let V::E(_) = c {
                    return Ok(c);
                }
                if let V::S(_) = c {
                    return Err(Stop::Unsupported);
                }
                let t = match num(c) {
                    V::N(x) => x,
                    _ => 0.0,
                };
                if t != 0.0 {
                    if args.len() > 1 {
                        self.ev(arg(1))
                    } else {
                        Ok(V::B(true))
                    }
                } else if args.len() > 2 {
                    self.ev(arg(2))
                } else {
                    Ok(V::B(false))
                }
            }
            "IFERROR" => {
                let v = self.ev(arg(0))?;
                if let V::E(_) = v {
                    self.ev(arg(1))
                } else {
                    Ok(v)
                }
            }
            "EDATE" => {
                let d = num(self.ev(arg(0))?);
                let m = num(self.ev(arg(1))?);
                let (d, m) = match (d, m) {
                    (e @ V::E(_), _) | (_, e @ V::E(_)) => return Ok(e),
                    (V::N(d), V::N(m)) => (d, m),
                    _ => return Err(Stop::Unsupported),
                };
                // a date outside 0000-9999 or a result before serial 1 is #NUM!, as in Excel
                Ok(crate::cd::edate_serial(d, m).map_or_else(|| err("#NUM!"), V::N))
            }
            "IFNA" => {
                let v = self.ev(arg(0))?;
                if v == V::E("#N/A".into()) {
                    self.ev(arg(1))
                } else {
                    Ok(v)
                }
            }
            "ADDRESS" => {
                let r = num(self.ev(arg(0))?);
                let c = num(self.ev(arg(1))?);
                let (r, c) = match (r, c) {
                    (e @ V::E(_), _) | (_, e @ V::E(_)) => return Ok(e),
                    (V::N(r), V::N(c)) => (r, c),
                    _ => return Err(Stop::Unsupported),
                };
                if arg(2).is_some() && num(self.ev(arg(2))?) != V::N(1.0) {
                    return Err(Stop::Unsupported);
                }
                if arg(3).is_some() && self.ev(arg(3))? != V::B(true) {
                    return Err(Stop::Unsupported);
                }
                let (ri, ci) = (r.trunc(), c.trunc());
                if ri < 1.0 || ci < 1.0 || ci > 16384.0 || ri > 1_048_576.0 {
                    return Ok(err("#VALUE!"));
                }
                let sh = match arg(4) {
                    None => None,
                    Some(n) => match text(self.ev(Some(n))?)? {
                        e @ V::E(_) => return Ok(e),
                        V::S(s) => Some(s),
                        _ => None,
                    },
                };
                #[allow(clippy::cast_possible_truncation, reason = "bounded above")]
                let cell = format!("${}${}", col_name(ci as i64), ri as i64);
                Ok(V::S(match sh {
                    None => cell,
                    Some(s) => format!("'{}'!{cell}", s.replace('\'', "''")),
                }))
            }
            "INDIRECT" => {
                if args.len() > 1 {
                    return Err(Stop::Unsupported);
                }
                match text(self.ev(arg(0))?)? {
                    e @ V::E(_) => Ok(e),
                    V::S(s) => match parse_ref(&s) {
                        Some(r) => self.scalar_ref(&r),
                        None => Ok(err("#REF!")),
                    },
                    _ => Err(Stop::Unsupported),
                }
            }
            "GETFIRSTCOLUMNOFMERGE" | "GETLASTCOLUMNOFMERGE" => {
                let r = match self.as_ref(arg(0))? {
                    RefOr::V(v) => return Ok(v),
                    RefOr::Ref(r) => r,
                };
                if self.where_(&r)? != Where::Gantt {
                    return Err(Stop::Unsupported);
                }
                let m = self
                    .merges
                    .iter()
                    .find(|x| x.r1 <= r.r1 && r.r1 <= x.r2 && x.c1 <= r.c1 && r.c1 <= x.c2);
                Ok(V::N(match (name, m) {
                    ("GETFIRSTCOLUMNOFMERGE", Some(m)) => m.c1,
                    (_, Some(m)) => m.c2,
                    (_, None) => r.c1,
                }))
            }
            _ => Err(Stop::Unsupported),
        }
    }
    /// a formula cell's result: (value, computed?)
    fn result(&mut self, key: &str, f: &str, cached: &Value) -> R<(V, bool)> {
        if let Some(m) = self.memo.get(key) {
            return Ok(m.clone());
        }
        if self.busy.contains(key) {
            return Err(Stop::Cycle(key.to_string()));
        }
        self.busy.insert(key.to_string());
        let out = parse(f).and_then(|n| self.ev(Some(&n)));
        self.busy.remove(key);
        match out {
            Ok(v) => {
                let v = if v == V::Null { V::N(0.0) } else { v };
                self.memo.insert(key.to_string(), (v.clone(), true));
                Ok((v, true))
            }
            Err(stop) => {
                let kept = (V::from_json(cached), false);
                self.memo.insert(key.to_string(), kept.clone());
                match stop {
                    Stop::Cycle(at) if at != key => Err(Stop::Cycle(at)),
                    _ => Ok(kept),
                }
            }
        }
    }
}

/// `evalNtp({ sheet, cells, names, gantt })`: the JSON in and out of the JS function
pub fn eval_ntp(input: &Value) -> Result<Value, String> {
    let empty = Vec::new();
    let arr = |v: &Value| v.as_array().unwrap_or(&empty).clone();
    let cells = input["cells"].as_array().unwrap_or(&empty);
    let gantt = &input["gantt"];
    let gcells = gantt["cells"].as_array().unwrap_or(&empty);
    let mut names = HashMap::new();
    for n in input["names"].as_array().unwrap_or(&empty) {
        if let (Some(name), Some(r)) = (n["name"].as_str(), n["ref"].as_str()) {
            names.entry(low(name)).or_insert(r);
        }
    }
    let null = Value::Null;
    let mut ctx = Ctx {
        own: low(input["sheet"].as_str().unwrap_or_default()),
        gs: low(gantt["sheet"].as_str().unwrap_or_default()),
        by_ref: cells
            .iter()
            .filter_map(|c| {
                Some((
                    c["ref"].as_str()?,
                    Cell {
                        f: c["f"].as_str(),
                        v: c.get("v").unwrap_or(&null),
                    },
                ))
            })
            .collect(),
        gv: gcells
            .iter()
            .filter_map(|c| Some((c["ref"].as_str()?, c.get("v").unwrap_or(&null))))
            .collect(),
        names,
        merges: arr(&gantt["merges"])
            .iter()
            .map(|m| Merge {
                r1: m["r1"].as_f64().unwrap_or(f64::NAN),
                c1: m["c1"].as_f64().unwrap_or(f64::NAN),
                r2: m["r2"].as_f64().unwrap_or(f64::NAN),
                c2: m["c2"].as_f64().unwrap_or(f64::NAN),
            })
            .collect(),
        memo: HashMap::new(),
        busy: HashSet::new(),
    };
    let mut out = Vec::new();
    let mut recomputed = 0_i64;
    for c in cells {
        let Some(f) = c["f"].as_str() else { continue };
        let key = c["ref"].as_str().unwrap_or_default();
        let cached = c.get("v").unwrap_or(&null);
        let (v, computed) = ctx
            .result(key, f, cached)
            .unwrap_or_else(|_| (V::from_json(cached), false));
        let value = if computed {
            v.to_json()
        } else {
            cached.clone()
        };
        let changed = computed && v != V::from_json(cached);
        recomputed += i64::from(computed);
        let mut row = Map::new();
        row.insert("ref".into(), json!(key));
        row.insert("value".into(), value);
        row.insert("cached".into(), cached.clone());
        row.insert("changed".into(), json!(changed));
        row.insert(
            "how".into(),
            json!(if computed { "computed" } else { "kept" }),
        );
        out.push(Value::Object(row));
    }
    let total = i64::try_from(out.len()).unwrap_or(i64::MAX);
    Ok(json!({ "cells": out, "recomputed": recomputed, "kept": total - recomputed }))
}
