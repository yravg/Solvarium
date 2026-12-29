//! Excel NTP milestone-sheet formula evaluator, tracer, dependency walker, and XML cache
//! reader/writer (port of `app/src/io/xlsxNtp.ts`, RS-XLG.3 / RS-XLG.24).

use std::collections::{BTreeMap, HashSet};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::xlsx_xml::{
    col_to_idx, collect_t_text, edate_iso, find_elements, get_attr, idx_to_col, iso_to_serial,
    serial_to_iso, split_a1, unxml, xml_escape,
};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
#[serde(untagged)]
pub enum NtpCellValue {
    Error {
        err: String,
    },
    Bool(bool),
    Number(f64),
    String(String),
    #[default]
    Null,
}

impl NtpCellValue {
    pub fn err(code: &str) -> Self {
        Self::Error {
            err: code.to_string(),
        }
    }

    pub fn is_err(&self) -> bool {
        matches!(self, Self::Error { .. })
    }

    fn same(&self, other: &Self) -> bool {
        match (self, other) {
            (Self::Error { err: a }, Self::Error { err: b }) => a == b,
            (Self::Bool(a), Self::Bool(b)) => a == b,
            (Self::Number(a), Self::Number(b)) => a == b,
            (Self::String(a), Self::String(b)) => a == b,
            (Self::Null, Self::Null) => true,
            _ => false,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct NtpCellInput {
    pub ref_: String,
    #[serde(default)]
    pub f: Option<String>,
    #[serde(default)]
    pub v: NtpCellValue,
    #[serde(default)]
    pub s: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct NtpDefinedName {
    pub name: String,
    #[serde(rename = "ref")]
    pub ref_: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct NtpMergeRect {
    pub r1: usize,
    pub c1: usize,
    pub r2: usize,
    pub c2: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
pub struct NtpGanttCell {
    #[serde(rename = "ref")]
    pub ref_: String,
    #[serde(default)]
    pub v: NtpCellValue,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
pub struct NtpGanttInput {
    #[serde(default)]
    pub sheet: String,
    #[serde(default)]
    pub cells: Vec<NtpGanttCell>,
    #[serde(default)]
    pub merges: Vec<NtpMergeRect>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
pub struct EvalNtpInput {
    #[serde(default)]
    pub sheet: String,
    #[serde(default)]
    pub cells: Vec<NtpCellInputWire>,
    #[serde(default)]
    pub names: Vec<NtpDefinedName>,
    #[serde(default)]
    pub gantt: NtpGanttInput,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct NtpCellInputWire {
    #[serde(rename = "ref")]
    pub ref_: String,
    #[serde(default)]
    pub f: Option<String>,
    #[serde(default)]
    pub v: NtpCellValue,
    #[serde(default)]
    pub s: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct EvalNtpCellResult {
    #[serde(rename = "ref")]
    pub ref_: String,
    pub value: NtpCellValue,
    pub cached: NtpCellValue,
    pub changed: bool,
    pub how: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct EvalNtpResult {
    pub cells: Vec<EvalNtpCellResult>,
    pub recomputed: usize,
    pub kept: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct TraceNtpStep {
    pub k: String,
    #[serde(rename = "ref")]
    pub ref_: Option<String>,
    pub f: Option<String>,
    pub value: NtpCellValue,
    pub depth: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct TraceNtpResult {
    #[serde(rename = "ref")]
    pub ref_: String,
    pub f: Option<String>,
    pub value: NtpCellValue,
    pub how: String,
    pub steps: Vec<TraceNtpStep>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct NtpDependentRow {
    #[serde(rename = "ref")]
    pub ref_: String,
    pub f: Option<String>,
    pub value: NtpCellValue,
    pub how: String,
    pub through: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct NtpDependentsResult {
    pub names: Vec<String>,
    pub dependents: Vec<NtpDependentRow>,
}

#[derive(Debug, Clone)]
struct RefAst {
    sheet: Option<String>,
    r1: usize,
    c1: usize,
    r2: usize,
    c2: usize,
    range: bool,
}

#[derive(Debug, Clone)]
enum AstNode {
    Lit(NtpCellValue),
    Ref(RefAst),
    Name(String),
    Neg(Box<AstNode>),
    Pos(Box<AstNode>),
    Bin(String, Box<AstNode>, Box<AstNode>),
    Fn(String, Vec<Option<AstNode>>),
}

#[derive(Debug, Clone)]
enum Token {
    Num(f64),
    Str(String),
    Ref(RefAst),
    Id(String),
    Op(String),
}

#[derive(Debug, Clone)]
enum EvalErr {
    Unsupported,
    Cycle(String),
}

fn ascii_low(s: &str) -> String {
    s.to_ascii_lowercase()
}

fn try_parse_ref_prefix(src: &str) -> Option<(RefAst, usize)> {
    let bytes = src.as_bytes();
    let mut i = 0;
    let mut sheet: Option<String> = None;

    // Optional sheet prefix: `'Sheet Name'!` or `Sheet_Name!`
    if bytes.first() == Some(&b'\'') {
        let mut j = 1;
        let mut name = String::new();
        let mut closed = false;
        while j < bytes.len() {
            if bytes[j] == b'\'' {
                if bytes.get(j + 1) == Some(&b'\'') {
                    name.push('\'');
                    j += 2;
                } else {
                    closed = true;
                    j += 1;
                    break;
                }
            } else {
                let ch = src[j..].chars().next()?;
                name.push(ch);
                j += ch.len_utf8();
            }
        }
        if closed && !name.is_empty() && bytes.get(j) == Some(&b'!') {
            sheet = Some(name);
            i = j + 1;
        }
    } else if bytes
        .first()
        .is_some_and(|b| b.is_ascii_alphabetic() || *b == b'_')
    {
        let mut j = 1;
        while j < bytes.len()
            && (bytes[j].is_ascii_alphanumeric() || matches!(bytes[j], b'_' | b'.'))
        {
            j += 1;
        }
        if bytes.get(j) == Some(&b'!') {
            sheet = Some(src[..j].to_string());
            i = j + 1;
        }
    }

    let parse_cell = |pos: usize| -> Option<(usize, usize, usize)> {
        let mut k = pos;
        if bytes.get(k) == Some(&b'$') {
            k += 1;
        }
        let cs = k;
        while k < bytes.len() && bytes[k].is_ascii_uppercase() {
            k += 1;
        }
        if k == cs || k - cs > 3 {
            return None;
        }
        let col = col_to_idx(&src[cs..k]);
        if bytes.get(k) == Some(&b'$') {
            k += 1;
        }
        let rs = k;
        if !bytes
            .get(k)
            .is_some_and(|b| b.is_ascii_digit() && *b != b'0')
        {
            return None;
        }
        while k < bytes.len() && bytes[k].is_ascii_digit() {
            k += 1;
        }
        let row: usize = src[rs..k].parse().ok()?;
        Some((col, row, k))
    };

    let (c1, r1, mut end) = parse_cell(i)?;
    let (c2, r2, range) = if bytes.get(end) == Some(&b':') {
        if let Some((cc2, rr2, e2)) = parse_cell(end + 1) {
            end = e2;
            (cc2, rr2, true)
        } else {
            (c1, r1, false)
        }
    } else {
        (c1, r1, false)
    };

    // Negative lookahead: (?![A-Za-z0-9_(])
    if bytes
        .get(end)
        .is_some_and(|b| b.is_ascii_alphanumeric() || matches!(*b, b'_' | b'('))
    {
        return None;
    }

    Some((
        RefAst {
            sheet,
            r1,
            c1,
            r2,
            c2,
            range,
        },
        end,
    ))
}

fn parse_ref_exact(text: &str) -> Option<RefAst> {
    let (r, len) = try_parse_ref_prefix(text)?;
    if len == text.len() { Some(r) } else { None }
}

fn tokenize(src: &str) -> Result<Vec<Token>, EvalErr> {
    let mut out = Vec::new();
    let bytes = src.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        let ch = bytes[i];
        if ch == b' ' {
            i += 1;
            continue;
        }
        let rest = &src[i..];
        if ch.is_ascii_digit() {
            let mut j = 0;
            while j < rest.len() && rest.as_bytes()[j].is_ascii_digit() {
                j += 1;
            }
            if rest.as_bytes().get(j) == Some(&b'.')
                && rest
                    .as_bytes()
                    .get(j + 1)
                    .is_some_and(|b| b.is_ascii_digit())
            {
                j += 1;
                while j < rest.len() && rest.as_bytes()[j].is_ascii_digit() {
                    j += 1;
                }
            }
            if matches!(rest.as_bytes().get(j), Some(b'e' | b'E')) {
                let mut k = j + 1;
                if matches!(rest.as_bytes().get(k), Some(b'+' | b'-')) {
                    k += 1;
                }
                let ds = k;
                while k < rest.len() && rest.as_bytes()[k].is_ascii_digit() {
                    k += 1;
                }
                if k > ds {
                    j = k;
                }
            }
            let v: f64 = rest[..j].parse().map_err(|_| EvalErr::Unsupported)?;
            out.push(Token::Num(v));
            i += j;
            continue;
        }
        if ch == b'"' {
            let mut j = 1;
            let mut s = String::new();
            let mut closed = false;
            while j < rest.len() {
                if rest.as_bytes()[j] == b'"' {
                    if rest.as_bytes().get(j + 1) == Some(&b'"') {
                        s.push('"');
                        j += 2;
                    } else {
                        closed = true;
                        j += 1;
                        break;
                    }
                } else {
                    let c = rest[j..].chars().next().ok_or(EvalErr::Unsupported)?;
                    s.push(c);
                    j += c.len_utf8();
                }
            }
            if !closed {
                return Err(EvalErr::Unsupported);
            }
            out.push(Token::Str(s));
            i += j;
            continue;
        }
        if let Some((r, len)) = try_parse_ref_prefix(rest) {
            out.push(Token::Ref(r));
            i += len;
            continue;
        }
        if ch.is_ascii_alphabetic() || matches!(ch, b'_' | b'\\') {
            let mut j = 1;
            while j < rest.len()
                && (rest.as_bytes()[j].is_ascii_alphanumeric()
                    || matches!(rest.as_bytes()[j], b'_' | b'.'))
            {
                j += 1;
            }
            out.push(Token::Id(rest[..j].to_string()));
            i += j;
            continue;
        }
        if rest.starts_with("<>") || rest.starts_with("<=") || rest.starts_with(">=") {
            out.push(Token::Op(rest[..2].to_string()));
            i += 2;
            continue;
        }
        if matches!(
            ch,
            b'-' | b'+' | b'*' | b'/' | b'&' | b'=' | b'<' | b'>' | b'(' | b')' | b','
        ) {
            out.push(Token::Op((ch as char).to_string()));
            i += 1;
            continue;
        }
        return Err(EvalErr::Unsupported);
    }
    Ok(out)
}

struct Parser {
    tk: Vec<Token>,
    p: usize,
}

impl Parser {
    fn is_op(&self, v: &str) -> bool {
        matches!(self.tk.get(self.p), Some(Token::Op(s)) if s == v)
    }

    fn parse_cmp(&mut self) -> Result<AstNode, EvalErr> {
        let mut a = self.parse_cat()?;
        while let Some(Token::Op(op)) = self.tk.get(self.p) {
            if matches!(op.as_str(), "=" | "<>" | "<" | ">" | "<=" | ">=") {
                let op = op.clone();
                self.p += 1;
                let b = self.parse_cat()?;
                a = AstNode::Bin(op, Box::new(a), Box::new(b));
            } else {
                break;
            }
        }
        Ok(a)
    }

    fn parse_cat(&mut self) -> Result<AstNode, EvalErr> {
        let mut a = self.parse_add()?;
        while self.is_op("&") {
            self.p += 1;
            let b = self.parse_add()?;
            a = AstNode::Bin("&".to_string(), Box::new(a), Box::new(b));
        }
        Ok(a)
    }

    fn parse_add(&mut self) -> Result<AstNode, EvalErr> {
        let mut a = self.parse_mul()?;
        while let Some(Token::Op(op)) = self.tk.get(self.p) {
            if matches!(op.as_str(), "+" | "-") {
                let op = op.clone();
                self.p += 1;
                let b = self.parse_mul()?;
                a = AstNode::Bin(op, Box::new(a), Box::new(b));
            } else {
                break;
            }
        }
        Ok(a)
    }

    fn parse_mul(&mut self) -> Result<AstNode, EvalErr> {
        let mut a = self.parse_primary()?;
        while let Some(Token::Op(op)) = self.tk.get(self.p) {
            if matches!(op.as_str(), "*" | "/") {
                let op = op.clone();
                self.p += 1;
                let b = self.parse_primary()?;
                a = AstNode::Bin(op, Box::new(a), Box::new(b));
            } else {
                break;
            }
        }
        Ok(a)
    }

    fn parse_primary(&mut self) -> Result<AstNode, EvalErr> {
        let t = self.tk.get(self.p).cloned().ok_or(EvalErr::Unsupported)?;
        self.p += 1;
        match t {
            Token::Num(v) => Ok(AstNode::Lit(NtpCellValue::Number(v))),
            Token::Str(v) => Ok(AstNode::Lit(NtpCellValue::String(v))),
            Token::Ref(r) => Ok(AstNode::Ref(r)),
            Token::Op(ref op) if op == "(" => {
                let e = self.parse_cmp()?;
                if !self.is_op(")") {
                    return Err(EvalErr::Unsupported);
                }
                self.p += 1;
                Ok(e)
            }
            Token::Op(ref op) if op == "-" => Ok(AstNode::Neg(Box::new(self.parse_primary()?))),
            Token::Op(ref op) if op == "+" => Ok(AstNode::Pos(Box::new(self.parse_primary()?))),
            Token::Id(id) => {
                if self.is_op("(") {
                    self.p += 1;
                    let mut args = Vec::new();
                    if self.is_op(")") {
                        self.p += 1;
                        return Ok(AstNode::Fn(id.to_ascii_uppercase(), args));
                    }
                    loop {
                        if self.is_op(",") || self.is_op(")") {
                            args.push(None);
                        } else {
                            args.push(Some(self.parse_cmp()?));
                        }
                        if self.is_op(",") {
                            self.p += 1;
                            continue;
                        }
                        if self.is_op(")") {
                            self.p += 1;
                            break;
                        }
                        return Err(EvalErr::Unsupported);
                    }
                    return Ok(AstNode::Fn(id.to_ascii_uppercase(), args));
                }
                let u = id.to_ascii_uppercase();
                if u == "TRUE" {
                    Ok(AstNode::Lit(NtpCellValue::Bool(true)))
                } else if u == "FALSE" {
                    Ok(AstNode::Lit(NtpCellValue::Bool(false)))
                } else {
                    Ok(AstNode::Name(id))
                }
            }
            _ => Err(EvalErr::Unsupported),
        }
    }
}

fn parse_formula(src: &str) -> Result<AstNode, EvalErr> {
    let tk = tokenize(src)?;
    let mut parser = Parser { tk, p: 0 };
    let e = parser.parse_cmp()?;
    if parser.p < parser.tk.len() {
        return Err(EvalErr::Unsupported);
    }
    Ok(e)
}

fn to_num(v: &NtpCellValue) -> Result<f64, NtpCellValue> {
    match v {
        NtpCellValue::Error { .. } => Err(v.clone()),
        NtpCellValue::Null => Ok(0.0),
        NtpCellValue::Bool(b) => Ok(if *b { 1.0 } else { 0.0 }),
        NtpCellValue::Number(n) => Ok(*n),
        NtpCellValue::String(s) => {
            let t = s.trim();
            if !t.is_empty()
                && let Ok(n) = t.parse::<f64>()
                && n.is_finite()
            {
                return Ok(n);
            }
            Err(NtpCellValue::err("#VALUE!"))
        }
    }
}

fn to_text(v: &NtpCellValue) -> Result<Result<String, NtpCellValue>, EvalErr> {
    match v {
        NtpCellValue::Error { .. } => Ok(Err(v.clone())),
        NtpCellValue::Null => Ok(Ok(String::new())),
        NtpCellValue::Bool(b) => Ok(Ok(if *b { "TRUE" } else { "FALSE" }.to_string())),
        NtpCellValue::Number(n) => {
            if n.fract() == 0.0 && n.abs() < 1e15 {
                Ok(Ok(format!("{}", *n as i64)))
            } else {
                Err(EvalErr::Unsupported)
            }
        }
        NtpCellValue::String(s) => Ok(Ok(s.clone())),
    }
}

fn val_rank(v: &NtpCellValue) -> u8 {
    match v {
        NtpCellValue::Number(_) => 0,
        NtpCellValue::String(_) => 1,
        _ => 2,
    }
}

fn compare_vals(a: &NtpCellValue, b: &NtpCellValue) -> i8 {
    let av = match a {
        NtpCellValue::Null => match b {
            NtpCellValue::Null | NtpCellValue::Number(_) => NtpCellValue::Number(0.0),
            NtpCellValue::String(_) => NtpCellValue::String(String::new()),
            _ => NtpCellValue::Bool(false),
        },
        other => other.clone(),
    };
    let bv = match b {
        NtpCellValue::Null => match av {
            NtpCellValue::Number(_) => NtpCellValue::Number(0.0),
            NtpCellValue::String(_) => NtpCellValue::String(String::new()),
            _ => NtpCellValue::Bool(false),
        },
        other => other.clone(),
    };
    let ra = val_rank(&av);
    let rb = val_rank(&bv);
    if ra != rb {
        return if ra < rb { -1 } else { 1 };
    }
    match (av, bv) {
        (NtpCellValue::Number(x), NtpCellValue::Number(y)) => {
            if x < y {
                -1
            } else if x > y {
                1
            } else {
                0
            }
        }
        (NtpCellValue::String(x), NtpCellValue::String(y)) => {
            let xl = ascii_low(&x);
            let yl = ascii_low(&y);
            if xl < yl {
                -1
            } else if xl > yl {
                1
            } else {
                0
            }
        }
        (NtpCellValue::Bool(x), NtpCellValue::Bool(y)) => {
            let xi = u8::from(x);
            let yi = u8::from(y);
            if xi < yi {
                -1
            } else if xi > yi {
                1
            } else {
                0
            }
        }
        _ => 0,
    }
}

struct Evaluator<'a> {
    own: String,
    gs: String,
    by_ref: BTreeMap<String, &'a NtpCellInputWire>,
    gv: BTreeMap<String, NtpCellValue>,
    name_of: BTreeMap<String, String>,
    merges: &'a [NtpMergeRect],
    memo: BTreeMap<String, (NtpCellValue, &'static str)>,
    busy: HashSet<String>,
    depth: usize,
    log: Option<&'a mut Vec<TraceNtpStep>>,
}

impl<'a> Evaluator<'a> {
    fn new(input: &'a EvalNtpInput, log: Option<&'a mut Vec<TraceNtpStep>>) -> Self {
        let mut by_ref = BTreeMap::new();
        for c in &input.cells {
            by_ref.insert(c.ref_.clone(), c);
        }
        let mut gv = BTreeMap::new();
        for c in &input.gantt.cells {
            gv.insert(c.ref_.clone(), c.v.clone());
        }
        let mut name_of = BTreeMap::new();
        for n in &input.names {
            name_of
                .entry(ascii_low(&n.name))
                .or_insert_with(|| n.ref_.clone());
        }
        Self {
            own: ascii_low(&input.sheet),
            gs: ascii_low(&input.gantt.sheet),
            by_ref,
            gv,
            name_of,
            merges: &input.gantt.merges,
            memo: BTreeMap::new(),
            busy: HashSet::new(),
            depth: 0,
            log,
        }
    }

    fn push_step(&mut self, k: &str, ref_: Option<String>, f: Option<String>, value: NtpCellValue) {
        if let Some(ref mut lg) = self.log {
            lg.push(TraceNtpStep {
                k: k.to_string(),
                ref_,
                f,
                value,
                depth: self.depth,
            });
        }
    }

    fn where_is(&self, r: &RefAst) -> Result<bool, EvalErr> {
        match &r.sheet {
            None => Ok(false), // own
            Some(sh) => {
                let l = ascii_low(sh);
                if l == self.own {
                    Ok(false)
                } else if l == self.gs {
                    Ok(true) // gantt
                } else {
                    Err(EvalErr::Unsupported)
                }
            }
        }
    }

    fn cell_at(&mut self, is_gantt: bool, row: usize, col: usize) -> Result<NtpCellValue, EvalErr> {
        let a1 = format!("{}{row}", idx_to_col(col));
        if is_gantt {
            let v = self.gv.get(&a1).cloned().unwrap_or(NtpCellValue::Null);
            self.push_step("gantt", Some(a1), None, v.clone());
            return Ok(v);
        }
        let c_opt = self.by_ref.get(&a1).copied();
        let v = if let Some(c) = c_opt {
            if c.f.is_some() {
                self.depth += 1;
                let res = self.eval_cell(c);
                self.depth -= 1;
                res?.0
            } else {
                c.v.clone()
            }
        } else {
            NtpCellValue::Null
        };
        let f = c_opt.and_then(|c| c.f.clone());
        self.push_step("cell", Some(a1), f, v.clone());
        Ok(v)
    }

    fn resolve_named(&mut self, name: &str) -> Result<RefAst, NtpCellValue> {
        let ref_opt = self.name_of.get(&ascii_low(name)).cloned();
        self.push_step(
            "name",
            ref_opt.clone(),
            Some(name.to_string()),
            NtpCellValue::Null,
        );
        let Some(raw) = ref_opt else {
            return Err(NtpCellValue::err("#NAME?"));
        };
        let trimmed = raw.strip_prefix('=').unwrap_or(&raw);
        parse_ref_exact(trimmed).ok_or_else(|| NtpCellValue::err("#REF!"))
    }

    fn scalar_ref(&mut self, r: &RefAst) -> Result<NtpCellValue, EvalErr> {
        if r.range {
            return Err(EvalErr::Unsupported);
        }
        let is_g = self.where_is(r)?;
        self.cell_at(is_g, r.r1, r.c1)
    }

    fn collect_values(&mut self, node: &AstNode) -> Result<Vec<NtpCellValue>, EvalErr> {
        let r = match node {
            AstNode::Ref(r) => r.clone(),
            AstNode::Name(n) => match self.resolve_named(n) {
                Ok(r) => r,
                Err(e) => return Ok(vec![e]),
            },
            _ => return Err(EvalErr::Unsupported),
        };
        let is_g = self.where_is(&r)?;
        let mut out = Vec::new();
        for row in r.r1..=r.r2 {
            for col in r.c1..=r.c2 {
                out.push(self.cell_at(is_g, row, col)?);
            }
        }
        Ok(out)
    }

    fn as_ref(&mut self, node: Option<&AstNode>) -> Result<Result<RefAst, NtpCellValue>, EvalErr> {
        let Some(n) = node else {
            return Ok(Err(NtpCellValue::err("#VALUE!")));
        };
        match n {
            AstNode::Ref(r) => Ok(Ok(r.clone())),
            AstNode::Name(name) => Ok(self.resolve_named(name)),
            AstNode::Fn(fname, args) if fname == "INDIRECT" => {
                let t = self.ev(args.first().and_then(Option::as_ref))?;
                if t.is_err() {
                    return Ok(Err(t));
                }
                let txt = match to_text(&t)? {
                    Ok(s) => s,
                    Err(e) => return Ok(Err(e)),
                };
                self.push_step("indirect", Some(txt.clone()), None, NtpCellValue::Null);
                Ok(parse_ref_exact(&txt).ok_or_else(|| NtpCellValue::err("#REF!")))
            }
            _ => Err(EvalErr::Unsupported),
        }
    }

    fn agg<F>(&mut self, args: &[Option<AstNode>], f: F, init: f64) -> Result<NtpCellValue, EvalErr>
    where
        F: Fn(f64, f64) -> f64,
    {
        let mut acc: Option<f64> = None;
        for a in args {
            let vals: Vec<NtpCellValue> = match a.as_ref() {
                Some(n @ (AstNode::Ref(_) | AstNode::Name(_))) => self
                    .collect_values(n)?
                    .into_iter()
                    .filter(|v| matches!(v, NtpCellValue::Number(_) | NtpCellValue::Error { .. }))
                    .collect(),
                other => {
                    let ev = self.ev(other)?;
                    match to_num(&ev) {
                        Ok(x) => vec![NtpCellValue::Number(x)],
                        Err(e) => vec![e],
                    }
                }
            };
            for v in vals {
                match v {
                    NtpCellValue::Error { .. } => return Ok(v),
                    NtpCellValue::Number(x) => {
                        acc = Some(match acc {
                            None => f(init, x),
                            Some(cur) => f(cur, x),
                        });
                    }
                    _ => {}
                }
            }
        }
        Ok(NtpCellValue::Number(acc.unwrap_or(0.0)))
    }

    fn ev(&mut self, node: Option<&AstNode>) -> Result<NtpCellValue, EvalErr> {
        let Some(n) = node else {
            return Ok(NtpCellValue::Null);
        };
        match n {
            AstNode::Lit(v) => Ok(v.clone()),
            AstNode::Ref(r) => self.scalar_ref(r),
            AstNode::Name(name) => match self.resolve_named(name) {
                Ok(r) => self.scalar_ref(&r),
                Err(e) => Ok(e),
            },
            AstNode::Neg(a) => {
                let v = self.ev(Some(a))?;
                match to_num(&v) {
                    Ok(x) => Ok(NtpCellValue::Number(-x)),
                    Err(e) => Ok(e),
                }
            }
            AstNode::Pos(a) => self.ev(Some(a)),
            AstNode::Bin(op, a, b) => {
                let av = self.ev(Some(a))?;
                let bv = self.ev(Some(b))?;
                if op == "&" {
                    let x = match to_text(&av)? {
                        Ok(s) => s,
                        Err(e) => return Ok(e),
                    };
                    let y = match to_text(&bv)? {
                        Ok(s) => s,
                        Err(e) => return Ok(e),
                    };
                    return Ok(NtpCellValue::String(format!("{x}{y}")));
                }
                if matches!(op.as_str(), "+" | "-" | "*" | "/") {
                    let x = match to_num(&av) {
                        Ok(v) => v,
                        Err(e) => return Ok(e),
                    };
                    let y = match to_num(&bv) {
                        Ok(v) => v,
                        Err(e) => return Ok(e),
                    };
                    return Ok(match op.as_str() {
                        "+" => NtpCellValue::Number(x + y),
                        "-" => NtpCellValue::Number(x - y),
                        "*" => NtpCellValue::Number(x * y),
                        _ => {
                            if y == 0.0 {
                                NtpCellValue::err("#DIV/0!")
                            } else {
                                NtpCellValue::Number(x / y)
                            }
                        }
                    });
                }
                if av.is_err() {
                    return Ok(av);
                }
                if bv.is_err() {
                    return Ok(bv);
                }
                let c = compare_vals(&av, &bv);
                let res = match op.as_str() {
                    "=" => c == 0,
                    "<>" => c != 0,
                    "<" => c < 0,
                    ">" => c > 0,
                    "<=" => c <= 0,
                    ">=" => c >= 0,
                    _ => return Err(EvalErr::Unsupported),
                };
                Ok(NtpCellValue::Bool(res))
            }
            AstNode::Fn(name, args) => self.call_fn(name, args),
        }
    }

    fn call_fn(&mut self, name: &str, args: &[Option<AstNode>]) -> Result<NtpCellValue, EvalErr> {
        let arg = |i: usize| args.get(i).and_then(Option::as_ref);
        match name {
            "MAX" => self.agg(args, f64::max, f64::NEG_INFINITY),
            "MIN" => self.agg(args, f64::min, f64::INFINITY),
            "SUM" => self.agg(args, |s, v| s + v, 0.0),
            "IF" => {
                let c = self.ev(arg(0))?;
                if c.is_err() {
                    return Ok(c);
                }
                if matches!(c, NtpCellValue::String(_)) {
                    return Err(EvalErr::Unsupported);
                }
                let t = match to_num(&c) {
                    Ok(v) => v,
                    Err(e) => return Ok(e),
                };
                if t != 0.0 {
                    if args.len() > 1 {
                        self.ev(arg(1))
                    } else {
                        Ok(NtpCellValue::Bool(true))
                    }
                } else if args.len() > 2 {
                    self.ev(arg(2))
                } else {
                    Ok(NtpCellValue::Bool(false))
                }
            }
            "IFERROR" => {
                let v = self.ev(arg(0))?;
                if v.is_err() { self.ev(arg(1)) } else { Ok(v) }
            }
            "IFNA" => {
                let v = self.ev(arg(0))?;
                if matches!(v, NtpCellValue::Error { ref err } if err == "#N/A") {
                    self.ev(arg(1))
                } else {
                    Ok(v)
                }
            }
            "EDATE" => {
                let dv = self.ev(arg(0))?;
                let mv = self.ev(arg(1))?;
                let d = match to_num(&dv) {
                    Ok(v) => v,
                    Err(e) => return Ok(e),
                };
                let m = match to_num(&mv) {
                    Ok(v) => v,
                    Err(e) => return Ok(e),
                };
                if !d.is_finite() || d < 1.0 {
                    return Ok(NtpCellValue::err("#NUM!"));
                }
                let iso = serial_to_iso(d);
                match edate_iso(&iso, m.trunc() as i64)
                    .ok()
                    .and_then(|s| iso_to_serial(&s))
                {
                    Some(ser) if ser >= 1 => Ok(NtpCellValue::Number(ser as f64)),
                    _ => Ok(NtpCellValue::err("#NUM!")),
                }
            }
            "ADDRESS" => {
                let rv = self.ev(arg(0))?;
                let cv = self.ev(arg(1))?;
                let r = match to_num(&rv) {
                    Ok(v) => v,
                    Err(e) => return Ok(e),
                };
                let c = match to_num(&cv) {
                    Ok(v) => v,
                    Err(e) => return Ok(e),
                };
                if let Some(a2) = arg(2) {
                    let v2 = self.ev(Some(a2))?;
                    if to_num(&v2).ok() != Some(1.0) {
                        return Err(EvalErr::Unsupported);
                    }
                }
                if let Some(a3) = arg(3)
                    && self.ev(Some(a3))? != NtpCellValue::Bool(true)
                {
                    return Err(EvalErr::Unsupported);
                }
                let ri = r.trunc() as i64;
                let ci = c.trunc() as i64;
                if !(1..=1_048_576).contains(&ri) || !(1..=16_384).contains(&ci) {
                    return Ok(NtpCellValue::err("#VALUE!"));
                }
                let sh_opt = if let Some(a4) = arg(4) {
                    let v4 = self.ev(Some(a4))?;
                    match to_text(&v4)? {
                        Ok(s) => Some(s),
                        Err(e) => return Ok(e),
                    }
                } else {
                    None
                };
                let prefix = match sh_opt {
                    None => String::new(),
                    Some(s) => format!("'{}'!", s.replace('\'', "''")),
                };
                Ok(NtpCellValue::String(format!(
                    "{prefix}${}${ri}",
                    idx_to_col(ci as usize)
                )))
            }
            "INDIRECT" => {
                if args.len() > 1 {
                    return Err(EvalErr::Unsupported);
                }
                let av = self.ev(arg(0))?;
                let t = match to_text(&av)? {
                    Ok(s) => {
                        self.push_step("indirect", Some(s.clone()), None, NtpCellValue::Null);
                        s
                    }
                    Err(e) => return Ok(e),
                };
                match parse_ref_exact(&t) {
                    Some(r) => self.scalar_ref(&r),
                    None => Ok(NtpCellValue::err("#REF!")),
                }
            }
            "GETFIRSTCOLUMNOFMERGE" | "GETLASTCOLUMNOFMERGE" => {
                let r = match self.as_ref(arg(0))? {
                    Ok(r) => r,
                    Err(e) => return Ok(e),
                };
                if !self.where_is(&r)? {
                    return Err(EvalErr::Unsupported);
                }
                let m = self
                    .merges
                    .iter()
                    .find(|x| x.r1 <= r.r1 && r.r1 <= x.r2 && x.c1 <= r.c1 && r.c1 <= x.c2);
                let col = if name == "GETFIRSTCOLUMNOFMERGE" {
                    m.map_or(r.c1, |x| x.c1)
                } else {
                    m.map_or(r.c1, |x| x.c2)
                };
                let f =
                    m.map(|x| format!("{}{}:{}{}", idx_to_col(x.c1), x.r1, idx_to_col(x.c2), x.r2));
                self.push_step(
                    "merge",
                    Some(format!("{}{}", idx_to_col(r.c1), r.r1)),
                    f,
                    NtpCellValue::Number(col as f64),
                );
                Ok(NtpCellValue::Number(col as f64))
            }
            _ => Err(EvalErr::Unsupported),
        }
    }

    fn eval_cell(&mut self, c: &NtpCellInputWire) -> Result<(NtpCellValue, &'static str), EvalErr> {
        if let Some(hit) = self.memo.get(&c.ref_) {
            return Ok(hit.clone());
        }
        let cached = c.v.clone();
        if self.busy.contains(&c.ref_) {
            return Err(EvalErr::Cycle(c.ref_.clone()));
        }
        self.busy.insert(c.ref_.clone());
        let res = parse_formula(c.f.as_deref().unwrap_or("")).and_then(|ast| self.ev(Some(&ast)));
        self.busy.remove(&c.ref_);
        match res {
            Ok(v) => {
                let val = if matches!(v, NtpCellValue::Null) {
                    NtpCellValue::Number(0.0)
                } else {
                    v
                };
                let out = (val, "computed");
                self.memo.insert(c.ref_.clone(), out.clone());
                Ok(out)
            }
            Err(EvalErr::Cycle(at)) => {
                let out = (cached, "kept");
                self.memo.insert(c.ref_.clone(), out.clone());
                if at != c.ref_ {
                    return Err(EvalErr::Cycle(at));
                }
                Ok(out)
            }
            Err(EvalErr::Unsupported) => {
                let out = (cached, "kept");
                self.memo.insert(c.ref_.clone(), out.clone());
                Ok(out)
            }
        }
    }
}

/// Evaluate all formula cells of an NTP milestone sheet (matches `evalNtp`).
pub fn eval_ntp(input: &EvalNtpInput) -> EvalNtpResult {
    let mut ev = Evaluator::new(input, None);
    let mut out_cells = Vec::new();
    for c in &input.cells {
        if c.f.is_none() {
            continue;
        }
        let (value, how) = ev.eval_cell(c).unwrap_or_else(|_| (c.v.clone(), "kept"));
        let cached = c.v.clone();
        let changed = how == "computed" && !value.same(&cached);
        out_cells.push(EvalNtpCellResult {
            ref_: c.ref_.clone(),
            value,
            cached,
            changed,
            how: how.to_string(),
        });
    }
    let recomputed = out_cells.iter().filter(|c| c.how == "computed").count();
    let kept = out_cells.len() - recomputed;
    EvalNtpResult {
        cells: out_cells,
        recomputed,
        kept,
    }
}

/// Trace step-by-step evaluation of one cell in Excel Evaluate order (matches `traceNtp`).
pub fn trace_ntp(input: &EvalNtpInput, target_ref: &str) -> TraceNtpResult {
    let Some(c) = input.cells.iter().find(|x| x.ref_ == target_ref) else {
        return TraceNtpResult {
            ref_: target_ref.to_string(),
            f: None,
            value: NtpCellValue::Null,
            how: "blank".to_string(),
            steps: Vec::new(),
        };
    };
    if c.f.is_none() {
        return TraceNtpResult {
            ref_: c.ref_.clone(),
            f: None,
            value: c.v.clone(),
            how: "value".to_string(),
            steps: Vec::new(),
        };
    }
    let mut steps = Vec::new();
    let (value, how) = {
        let mut ev = Evaluator::new(input, Some(&mut steps));
        ev.eval_cell(c).unwrap_or_else(|_| (c.v.clone(), "kept"))
    };
    TraceNtpResult {
        ref_: c.ref_.clone(),
        f: c.f.clone(),
        value,
        how: how.to_string(),
        steps,
    }
}

fn covers(r1: usize, c1: usize, r2: usize, c2: usize, row: usize, col: usize) -> bool {
    r1 <= row && row <= r2 && c1 <= col && col <= c2
}

/// Find direct and transitive formula dependents of a cell ref or Gantt merge bar (matches `ntpDependents`).
pub fn ntp_dependents(
    input: &EvalNtpInput,
    target_ref: Option<&str>,
    bar: Option<NtpMergeRect>,
) -> NtpDependentsResult {
    let own = ascii_low(&input.sheet);
    let gs = ascii_low(&input.gantt.sheet);
    let at = |r: &RefAst| -> Option<&'static str> {
        match &r.sheet {
            None => Some("own"),
            Some(s) => {
                let l = ascii_low(s);
                if l == own {
                    Some("own")
                } else if l == gs {
                    Some("gantt")
                } else {
                    None
                }
            }
        }
    };
    let on_bar = |r: &RefAst| -> bool {
        bar.is_some_and(|b| at(r) == Some("gantt") && covers(b.r1, b.c1, b.r2, b.c2, r.r1, r.c1))
    };

    let bar_names: Vec<String> = if bar.is_some() {
        input
            .names
            .iter()
            .filter(|n| {
                parse_ref_exact(n.ref_.strip_prefix('=').unwrap_or(&n.ref_))
                    .is_some_and(|r| on_bar(&r))
            })
            .map(|n| n.name.clone())
            .collect()
    } else {
        Vec::new()
    };

    let mut name_ref: BTreeMap<String, Option<RefAst>> = BTreeMap::new();
    for n in &input.names {
        name_ref
            .entry(ascii_low(&n.name))
            .or_insert_with(|| parse_ref_exact(n.ref_.strip_prefix('=').unwrap_or(&n.ref_)));
    }

    fn walk_reads(
        node: &AstNode,
        name_ref: &BTreeMap<String, Option<RefAst>>,
        out: &mut Vec<(Option<RefAst>, Option<String>)>,
    ) {
        match node {
            AstNode::Ref(r) => out.push((Some(r.clone()), None)),
            AstNode::Name(n) => {
                let r = name_ref.get(&ascii_low(n)).and_then(Clone::clone);
                out.push((r, Some(n.clone())));
            }
            AstNode::Neg(a) | AstNode::Pos(a) => walk_reads(a, name_ref, out),
            AstNode::Bin(_, a, b) => {
                walk_reads(a, name_ref, out);
                walk_reads(b, name_ref, out);
            }
            AstNode::Fn(_, args) => {
                for a in args.iter().flatten() {
                    walk_reads(a, name_ref, out);
                }
            }
            AstNode::Lit(_) => {}
        }
    }

    let eval_res = eval_ntp(input);
    let values: BTreeMap<String, NtpCellValue> = eval_res
        .cells
        .into_iter()
        .map(|c| (c.ref_, c.value))
        .collect();

    type ReadEntry = (Option<RefAst>, Option<String>);
    let formulas: Vec<(&NtpCellInputWire, Vec<ReadEntry>)> = input
        .cells
        .iter()
        .filter(|c| c.f.is_some())
        .map(|c| {
            let mut rs = Vec::new();
            if let Ok(ast) = parse_formula(c.f.as_deref().unwrap_or("")) {
                walk_reads(&ast, &name_ref, &mut rs);
            }
            (c, rs)
        })
        .collect();

    let reads_cell = |rs: &[(Option<RefAst>, Option<String>)], cell: &str| -> Option<usize> {
        let (col, row) = split_a1(cell)?;
        rs.iter().position(|(r_opt, _)| {
            r_opt
                .as_ref()
                .is_some_and(|r| at(r) == Some("own") && covers(r.r1, r.c1, r.r2, r.c2, row, col))
        })
    };

    let mut seen = HashSet::new();
    if let Some(tr) = target_ref {
        seen.insert(tr.to_string());
    }
    let mut out = Vec::new();
    for (c, rs) in &formulas {
        if seen.contains(&c.ref_) {
            continue;
        }
        let hit_idx = if let Some(tr) = target_ref {
            reads_cell(rs, tr)
        } else {
            rs.iter().position(|(r_opt, name_opt)| {
                name_opt
                    .as_ref()
                    .is_some_and(|nm| bar_names.iter().any(|bn| ascii_low(bn) == ascii_low(nm)))
                    || (name_opt.is_none() && r_opt.as_ref().is_some_and(on_bar))
            })
        };
        if let Some(idx) = hit_idx {
            let through = rs[idx].1.as_ref().and_then(|nm| {
                input
                    .names
                    .iter()
                    .find(|n| ascii_low(&n.name) == ascii_low(nm))
                    .map(|n| n.name.clone())
            });
            seen.insert(c.ref_.clone());
            out.push(NtpDependentRow {
                ref_: c.ref_.clone(),
                f: c.f.clone(),
                value: values.get(&c.ref_).cloned().unwrap_or(NtpCellValue::Null),
                how: "direct".to_string(),
                through,
            });
        }
    }

    let mut level: Vec<String> = out.iter().map(|d| d.ref_.clone()).collect();
    while !level.is_empty() {
        let mut next = Vec::new();
        for (c, rs) in &formulas {
            if seen.contains(&c.ref_) {
                continue;
            }
            if let Some(from_ref) = level.iter().find(|d| reads_cell(rs, d).is_some()) {
                seen.insert(c.ref_.clone());
                out.push(NtpDependentRow {
                    ref_: c.ref_.clone(),
                    f: c.f.clone(),
                    value: values.get(&c.ref_).cloned().unwrap_or(NtpCellValue::Null),
                    how: "via".to_string(),
                    through: Some(from_ref.clone()),
                });
                next.push(c.ref_.clone());
            }
        }
        level = next;
    }

    NtpDependentsResult {
        names: bar_names,
        dependents: out,
    }
}

/// Shift relative A1 references inside a shared formula, leaving quoted strings/sheet names alone.
pub fn shift_ntp_formula(f: &str, dr: isize, dc: isize) -> String {
    if dr == 0 && dc == 0 {
        return f.to_string();
    }
    let bytes = f.as_bytes();
    let mut out = String::with_capacity(f.len());
    let mut i = 0;
    while i < bytes.len() {
        let b = bytes[i];
        if b == b'"' || b == b'\'' {
            let q = b;
            out.push(q as char);
            i += 1;
            while i < bytes.len() {
                if bytes[i] == q {
                    out.push(q as char);
                    i += 1;
                    if bytes.get(i) == Some(&q) {
                        out.push(q as char);
                        i += 1;
                    } else {
                        break;
                    }
                } else {
                    let ch = f[i..].chars().next().unwrap_or('\0');
                    out.push(ch);
                    i += ch.len_utf8();
                }
            }
            continue;
        }
        let prev_ok = i == 0
            || !(bytes[i - 1].is_ascii_alphanumeric()
                || matches!(bytes[i - 1], b'_' | b'.' | b'$'));
        if prev_ok && (b == b'$' || b.is_ascii_uppercase()) {
            let mut k = i;
            let c_abs = bytes.get(k) == Some(&b'$');
            if c_abs {
                k += 1;
            }
            let cs = k;
            while k < bytes.len() && bytes[k].is_ascii_uppercase() {
                k += 1;
            }
            let col_len = k - cs;
            if (1..=3).contains(&col_len) {
                let r_abs = bytes.get(k) == Some(&b'$');
                if r_abs {
                    k += 1;
                }
                let rs = k;
                while k < bytes.len() && bytes[k].is_ascii_digit() {
                    k += 1;
                }
                let next_ok = k >= bytes.len()
                    || !(bytes[k].is_ascii_alphanumeric()
                        || matches!(bytes[k], b'_' | b'(' | b'!'));
                if k > rs && next_ok {
                    let col_str = &f[cs..cs + col_len];
                    let row_str = &f[rs..k];
                    if let Ok(row_num) = row_str.parse::<isize>() {
                        if c_abs {
                            out.push('$');
                            out.push_str(col_str);
                        } else {
                            let nc = (col_to_idx(col_str) as isize + dc).max(1) as usize;
                            out.push_str(&idx_to_col(nc));
                        }
                        if r_abs {
                            out.push('$');
                            out.push_str(row_str);
                        } else {
                            out.push_str(&(row_num + dr).to_string());
                        }
                        i = k;
                        continue;
                    }
                }
            }
        }
        let ch = f[i..].chars().next().unwrap_or('\0');
        out.push(ch);
        i += ch.len_utf8();
    }
    out
}

/// Parse worksheet XML into `eval_ntp` cell inputs with shared formulas expanded.
pub fn ntp_sheet_cells(sheet_xml: &str, sst: &[String]) -> Vec<NtpCellInputWire> {
    let mut shared: BTreeMap<String, (String, usize, usize)> = BTreeMap::new();
    let mut out = Vec::new();
    for (_, _, attrs, body_opt) in find_elements(sheet_xml, "c") {
        let Some(a1) = get_attr(attrs, "r") else {
            continue;
        };
        let Some((col, row)) = split_a1(&a1) else {
            continue;
        };
        let t = get_attr(attrs, "t");
        let s = get_attr(attrs, "s")
            .and_then(|x| x.parse::<usize>().ok())
            .unwrap_or(0);
        let body = body_opt.unwrap_or("");
        let vm = find_elements(body, "v")
            .into_iter()
            .next()
            .and_then(|(_, _, _, vb)| vb.map(unxml));
        let v = match t.as_deref() {
            Some("s") => vm
                .and_then(|raw| raw.parse::<usize>().ok())
                .and_then(|idx| sst.get(idx))
                .map(|s| NtpCellValue::String(s.clone()))
                .unwrap_or(NtpCellValue::Null),
            Some("str") => NtpCellValue::String(vm.unwrap_or_default()),
            Some("inlineStr") => NtpCellValue::String(unxml(&collect_t_text(body))),
            Some("b") => NtpCellValue::Bool(vm.as_deref() == Some("1")),
            Some("e") => NtpCellValue::err(vm.as_deref().unwrap_or("#VALUE!")),
            _ => match vm {
                None => NtpCellValue::Null,
                Some(raw) => raw
                    .parse::<f64>()
                    .ok()
                    .filter(|n| n.is_finite())
                    .map(NtpCellValue::Number)
                    .unwrap_or(NtpCellValue::Null),
            },
        };
        let f = if let Some((_, _, fa, fb)) = find_elements(body, "f").into_iter().next() {
            let si = get_attr(fa, "si");
            let f_text = fb.map(unxml);
            if get_attr(fa, "t").as_deref() == Some("shared") {
                if let Some(si_key) = si {
                    if let Some(ref ft) = f_text
                        && !ft.is_empty()
                    {
                        shared.insert(si_key.clone(), (ft.clone(), row, col));
                    }
                    shared.get(&si_key).map(|(bf, br, bc)| {
                        shift_ntp_formula(
                            bf,
                            row as isize - *br as isize,
                            col as isize - *bc as isize,
                        )
                    })
                } else {
                    f_text
                }
            } else {
                f_text
            }
        } else {
            None
        };
        out.push(NtpCellInputWire { ref_: a1, f, v, s });
    }
    out
}

/// Write computed NTP values back into worksheet XML `<v>` tags (matches `writeCachedValues`).
pub fn write_cached_values(sheet_xml: &str, results: &[EvalNtpCellResult]) -> String {
    let mut by_ref: BTreeMap<&str, &NtpCellValue> = BTreeMap::new();
    for r in results {
        if r.how == "computed" {
            by_ref.insert(r.ref_.as_str(), &r.value);
        }
    }
    let elems = find_elements(sheet_xml, "c");
    let mut out = String::with_capacity(sheet_xml.len());
    let mut last = 0usize;
    for (start, end, attrs, body_opt) in elems {
        out.push_str(&sheet_xml[last..start]);
        last = end;
        let replaced = (|| -> Option<String> {
            let body = body_opt?;
            let a1 = get_attr(attrs, "r")?;
            let v = *by_ref.get(a1.as_str())?;
            let (type_attr, txt) = match v {
                NtpCellValue::Number(n) => {
                    let s = if n.fract() == 0.0 && n.abs() < 1e15 {
                        format!("{}", *n as i64)
                    } else {
                        format!("{n}")
                    };
                    ("", s)
                }
                NtpCellValue::Bool(b) => (" t=\"b\"", if *b { "1" } else { "0" }.to_string()),
                NtpCellValue::Error { err } => (" t=\"e\"", err.clone()),
                NtpCellValue::String(s) => (" t=\"str\"", xml_escape(s)),
                NtpCellValue::Null => (" t=\"str\"", String::new()),
            };
            let clean_attrs = strip_attr(attrs, "t");
            let inner = strip_v_tags(body);
            let cut = find_elements(&inner, "f")
                .into_iter()
                .next()
                .map(|(_, fe, _, _)| fe)
                .unwrap_or(0);
            Some(format!(
                "<c{clean_attrs}{type_attr}>{}<v>{txt}</v>{}</c>",
                &inner[..cut],
                &inner[cut..]
            ))
        })();
        match replaced {
            Some(rep) => out.push_str(&rep),
            None => out.push_str(&sheet_xml[start..end]),
        }
    }
    out.push_str(&sheet_xml[last..]);
    out
}

fn strip_attr(attrs: &str, name: &str) -> String {
    let needle = format!("{name}=\"");
    let mut out = attrs.to_string();
    while let Some(idx) = out.find(&needle) {
        let mut s = idx;
        while s > 0 && out.as_bytes()[s - 1].is_ascii_whitespace() {
            s -= 1;
        }
        let val_start = idx + needle.len();
        if let Some(rel_end) = out[val_start..].find('"') {
            out.replace_range(s..val_start + rel_end + 1, "");
        } else {
            break;
        }
    }
    out
}

fn strip_v_tags(body: &str) -> String {
    let mut out = String::with_capacity(body.len());
    let mut last = 0;
    for (s, e, _, _) in find_elements(body, "v") {
        out.push_str(&body[last..s]);
        last = e;
    }
    out.push_str(&body[last..]);
    out
}

/// Convenience JSON wrapper for `eval_ntp`.
pub fn eval_ntp_json(input: &Value) -> Result<Value, String> {
    let parsed: EvalNtpInput = serde_json::from_value(input.clone()).map_err(|e| e.to_string())?;
    Ok(json!(eval_ntp(&parsed)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn eval_trace_dependents_and_cache() {
        let input: EvalNtpInput = serde_json::from_value(json!({
            "sheet": "NTP",
            "names": [{ "name": "BAR_A", "ref": "Gantt!$C$5" }],
            "gantt": {
                "sheet": "Gantt",
                "cells": [{ "ref": "C2", "v": 46023 }, { "ref": "E2", "v": 46025 }],
                "merges": [{ "r1": 5, "c1": 3, "r2": 5, "c2": 5 }]
            },
            "cells": [
                { "ref": "A1", "f": "EDATE(46023, 1)", "v": 0 },
                { "ref": "B1", "f": "INDIRECT(ADDRESS(2, GetLastColumnOfMerge(BAR_A), 1, TRUE, \"Gantt\"))", "v": 0 },
                { "ref": "C1", "f": "SUM(A1, B1)", "v": 0 }
            ]
        }))
        .unwrap();
        let res = eval_ntp(&input);
        assert_eq!(res.recomputed, 3);
        assert_eq!(res.kept, 0);
        assert_eq!(res.cells[1].value, NtpCellValue::Number(46025.0));

        let tr = trace_ntp(&input, "B1");
        assert_eq!(tr.how, "computed");
        assert!(!tr.steps.is_empty());

        let deps = ntp_dependents(
            &input,
            None,
            Some(NtpMergeRect {
                r1: 5,
                c1: 3,
                r2: 5,
                c2: 5,
            }),
        );
        assert_eq!(deps.names, vec!["BAR_A"]);
        assert_eq!(deps.dependents.len(), 2);
        assert_eq!(deps.dependents[0].ref_, "B1");
        assert_eq!(deps.dependents[1].ref_, "C1");
    }
}
