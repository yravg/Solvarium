//! The cost formula language of `app/src/workspace/logic/costFormula.js` (formula cost components, SP-08-03): same grammar, same
//! values, same error texts and positions (UTF-16 offsets, as JS counts them).
//!
//! `'Cost:Code or Name'` and `'UserField:Name'` references, numbers with an optional percent sign (10% = 0.1), `+ - * / ( )`, unary minus.

use std::collections::BTreeMap;

use crate::js::{self, InputError};

/// The groups a reference may name.
pub const GROUPS: [&str; 2] = ["Cost", "UserField"];

/// Formulas past this many tokens are left to JS (its recursion has no fixed limit; a Rust stack must not overflow on input).
const MAX_TOKENS: usize = 1024;

#[derive(Debug, Clone, PartialEq)]
enum Tok {
    Ref(String),
    Num(f64),
    Op(char),
}

/// A parsed formula.
#[derive(Debug, Clone, PartialEq)]
pub enum Ast {
    /// A number (percent already applied).
    Num(f64),
    /// `'Group:Name'`.
    Ref {
        /// `Cost` or `UserField`.
        group: String,
        /// The trimmed name after the colon.
        name: String,
    },
    /// Unary minus.
    Neg(Box<Ast>),
    /// `+ - * /`.
    Bin(char, Box<Ast>, Box<Ast>),
}

/// A formula error: the JS message and its position.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParseError {
    /// The message `parseFormula` gives.
    pub error: String,
    /// The UTF-16 offset `parseFormula` gives.
    pub pos: usize,
}

/// One component a `Cost:` reference can name.
#[derive(Debug, Clone, PartialEq)]
pub struct Component {
    /// The id `totalOf` takes.
    pub id: String,
    /// Matched first (trimmed, lower case).
    pub code: String,
    /// Matched second.
    pub name: String,
}

fn utf16_len(s: &str) -> usize {
    s.encode_utf16().count()
}

fn tokenize(s: &str) -> Result<Vec<(Tok, usize)>, ParseError> {
    let cs: Vec<char> = s.chars().collect();
    let mut pos16 = Vec::with_capacity(cs.len() + 1); // UTF-16 offset of every char
    let mut p = 0;
    for c in &cs {
        pos16.push(p);
        p += c.len_utf16();
    }
    pos16.push(p);
    let mut out = Vec::new();
    let mut i = 0;
    while i < cs.len() {
        let c = cs[i];
        if js::is_ws(c) {
            i += 1;
            continue;
        }
        if c == '\'' || c == '"' {
            let Some(j) = (i + 1..cs.len()).find(|&j| cs[j] == c) else {
                return Err(ParseError {
                    error: format!(
                        "unterminated reference starting at position {}",
                        pos16[i] + 1
                    ),
                    pos: pos16[i],
                });
            };
            out.push((Tok::Ref(cs[i + 1..j].iter().collect()), pos16[i]));
            i = j + 1;
            continue;
        }
        if c.is_ascii_digit() || (c == '.' && cs.get(i + 1).is_some_and(char::is_ascii_digit)) {
            let mut j = i;
            while j < cs.len() && cs[j].is_ascii_digit() {
                j += 1;
            }
            if j < cs.len() && cs[j] == '.' {
                j += 1;
                while j < cs.len() && cs[j].is_ascii_digit() {
                    j += 1;
                }
            }
            let lit: String = cs[i..j].iter().collect();
            out.push((Tok::Num(js::parse_float_str(&lit)), pos16[i]));
            i = j;
            continue;
        }
        if "+-*/()%".contains(c) {
            out.push((Tok::Op(c), pos16[i]));
            i += 1;
            continue;
        }
        return Err(ParseError {
            error: format!("unexpected '{c}' at position {}", pos16[i] + 1),
            pos: pos16[i],
        });
    }
    Ok(out)
}

struct Parser<'a> {
    t: &'a [(Tok, usize)],
    i: usize,
    len16: usize,
}

impl Parser<'_> {
    fn peek_op(&self) -> Option<char> {
        match self.t.get(self.i) {
            Some((Tok::Op(c), _)) => Some(*c),
            _ => None,
        }
    }
    fn expr(&mut self) -> Result<Ast, ParseError> {
        let mut l = self.term()?;
        while let Some(op @ ('+' | '-')) = self.peek_op() {
            self.i += 1;
            l = Ast::Bin(op, Box::new(l), Box::new(self.term()?));
        }
        Ok(l)
    }
    fn term(&mut self) -> Result<Ast, ParseError> {
        let mut l = self.factor()?;
        while let Some(op @ ('*' | '/')) = self.peek_op() {
            self.i += 1;
            l = Ast::Bin(op, Box::new(l), Box::new(self.factor()?));
        }
        Ok(l)
    }
    fn factor(&mut self) -> Result<Ast, ParseError> {
        let Some((x, pos)) = self.t.get(self.i).cloned() else {
            return Err(ParseError {
                error: "the formula ends where a value was expected".into(),
                pos: self.len16,
            });
        };
        self.i += 1;
        match x {
            Tok::Op('-') => Ok(Ast::Neg(Box::new(self.factor()?))),
            Tok::Op('+') => self.factor(),
            Tok::Num(mut v) => {
                while self.peek_op() == Some('%') {
                    self.i += 1;
                    v /= 100.0;
                }
                Ok(Ast::Num(v))
            }
            Tok::Ref(r) => {
                let Some((g, n)) = r.split_once(':') else {
                    return Err(ParseError {
                        error: format!("reference '{r}' needs the form 'Group:Name'"),
                        pos,
                    });
                };
                let (group, name) = (js::trim(g), js::trim(n));
                if !GROUPS.contains(&group) {
                    return Err(ParseError {
                        error: format!(
                            "unknown group '{group}' in '{r}' (use {})",
                            GROUPS.join(" or ")
                        ),
                        pos,
                    });
                }
                if name.is_empty() {
                    return Err(ParseError {
                        error: format!("'{r}' has no name after the colon"),
                        pos,
                    });
                }
                Ok(Ast::Ref {
                    group: group.into(),
                    name: name.into(),
                })
            }
            Tok::Op('(') => {
                let e = self.expr()?;
                if self.peek_op() != Some(')') {
                    return Err(ParseError {
                        error: "missing ')'".into(),
                        pos,
                    });
                }
                self.i += 1;
                Ok(e)
            }
            Tok::Op(c) => Err(ParseError {
                error: format!("unexpected '{c}' at position {}", pos + 1),
                pos,
            }),
        }
    }
}

/// `parseFormula(src)`: the tree, or the error JS gives. `Err(InputError)` for a formula too long for the port.
pub fn parse_formula(src: &str) -> Result<Result<Ast, ParseError>, InputError> {
    let t = match tokenize(src) {
        Ok(t) => t,
        Err(e) => return Ok(Err(e)),
    };
    if t.is_empty() {
        return Ok(Err(ParseError {
            error: "the formula is empty".into(),
            pos: 0,
        }));
    }
    if t.len() > MAX_TOKENS {
        return js::refuse(format!(
            "a cost formula of {} tokens: left to the JS evaluator",
            t.len()
        ));
    }
    let mut p = Parser {
        t: &t,
        i: 0,
        len16: utf16_len(src),
    };
    let ast = match p.expr() {
        Ok(a) => a,
        Err(e) => return Ok(Err(e)),
    };
    if let Some((x, pos)) = t.get(p.i) {
        let shown = match x {
            Tok::Num(v) => js::num_string(*v),
            Tok::Ref(r) => r.clone(),
            Tok::Op(c) => c.to_string(),
        };
        return Ok(Err(ParseError {
            error: format!("unexpected '{shown}' at position {}", pos + 1),
            pos: *pos,
        }));
    }
    Ok(Ok(ast))
}

fn key(s: &str) -> String {
    js::trim(s).to_lowercase()
}

/// `findComponent`: by code, then by name, case-insensitive.
pub fn find_component<'a>(components: &'a [Component], name: &str) -> Option<&'a Component> {
    let k = key(name);
    components
        .iter()
        .find(|c| key(&c.code) == k)
        .or_else(|| components.iter().find(|c| key(&c.name) == k))
}

fn eval(ast: &Ast, resolve: &dyn Fn(&str, &str) -> Result<f64, String>) -> Result<f64, String> {
    match ast {
        Ast::Num(v) => Ok(*v),
        Ast::Ref { group, name } => resolve(group, name),
        Ast::Neg(l) => Ok(-eval(l, resolve)?),
        Ast::Bin(op, l, r) => {
            let a = eval(l, resolve)?;
            let b = eval(r, resolve)?;
            Ok(match op {
                '+' => a + b,
                '-' => a - b,
                '*' => a * b,
                _ if b == 0.0 => return Err("division by zero".into()),
                _ => a / b,
            })
        }
    }
}

/// `evaluate(formula, components, totalOf, userFields)`: `Ok(value)` or the JS error text; user field names are matched trimmed and lower case.
pub fn evaluate(
    formula: &str,
    components: &[Component],
    total_of: &dyn Fn(&str) -> f64,
    user_fields: &BTreeMap<String, f64>,
) -> Result<Result<f64, String>, InputError> {
    let ast = match parse_formula(formula)? {
        Ok(a) => a,
        Err(e) => return Ok(Err(e.error)),
    };
    let uf: BTreeMap<String, f64> = user_fields.iter().map(|(k, v)| (key(k), *v)).collect();
    let value = eval(&ast, &|g, n| {
        if g == "Cost" {
            return find_component(components, n)
                .map(|c| total_of(&c.id))
                .ok_or_else(|| format!("no component '{n}'"));
        }
        uf.get(&key(n))
            .copied()
            .ok_or_else(|| format!("no user field '{n}'"))
    });
    Ok(match value {
        Ok(v) if v.is_finite() => Ok(v),
        Ok(_) => Err("the formula does not give a number".into()),
        Err(e) => Err(e),
    })
}
