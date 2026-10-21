//! Solvarium standards as Rules (RS-XLG.18): the pure library core of `app/src/analysis/xlg/rulesStd.js` (`semverCmp`,
//! `effectiveRules`, `sectionCounts`, `ruleState`, `validate`, `kmQty`). Same JSON in and out, same error texts; golden-tested against
//! the JS (`golden/xlg-rules.json`).
//!
//! Not ported: the test vectors (`runTests`, they call the CD engine through `cdRules.js`), edits, overrides, the `.solstd` file and
//! everything in `rulesApply.js`. Refused where the JS would go on: a standard whose `rules` is not a list, a rule that is not an
//! object, and a rule id that is not text (the library always writes text ids; JS keys its merge map by any value).

use std::collections::HashMap;

use serde_json::{Map, Value, json};

/// The rule sections in display order (`SECTIONS`)
pub const SECTIONS: [&str; 8] = ["cd", "adj", "kd", "sub", "chk", "eng", "risk", "rpt"];

/// JS `String(n)` for the numbers rules carry (no exponent form)
fn num_str(n: f64) -> String {
    if n == 0.0 { "0".into() } else { format!("{n}") }
}

/// JS `String(v)`; `None` is undefined
fn js_str(v: Option<&Value>) -> String {
    match v {
        None => "undefined".into(),
        Some(Value::Null) => "null".into(),
        Some(Value::String(s)) => s.clone(),
        Some(Value::Number(n)) => num_str(n.as_f64().unwrap_or(f64::NAN)),
        Some(Value::Bool(b)) => b.to_string(),
        Some(Value::Array(a)) => join(a, ","),
        Some(Value::Object(_)) => "[object Object]".into(),
    }
}

/// JS `list.join(sep)`: null items are empty
fn join(a: &[Value], sep: &str) -> String {
    a.iter()
        .map(|x| {
            if x.is_null() {
                String::new()
            } else {
                js_str(Some(x))
            }
        })
        .collect::<Vec<_>>()
        .join(sep)
}

fn truthy(v: Option<&Value>) -> bool {
    match v {
        None | Some(Value::Null) => false,
        Some(Value::Bool(b)) => *b,
        Some(Value::Number(n)) => n.as_f64().is_some_and(|x| x != 0.0 && !x.is_nan()),
        Some(Value::String(s)) => !s.is_empty(),
        Some(Value::Array(_) | Value::Object(_)) => true,
    }
}

/// `a === b` for JSON values (numbers by value)
fn same(a: &Value, b: &Value) -> bool {
    match (a, b) {
        (Value::Number(x), Value::Number(y)) => x.as_f64() == y.as_f64(),
        _ => a == b,
    }
}

fn opt_same(a: Option<&Value>, b: Option<&Value>) -> bool {
    match (a, b) {
        (None, None) => true,
        (Some(x), Some(y)) => same(x, y),
        _ => false,
    }
}

/// Sets `k` to `v`, or drops it when `v` is undefined (JSON.stringify leaves undefined out)
fn put(m: &mut Map<String, Value>, k: &str, v: Option<&Value>) {
    match v {
        Some(x) => {
            m.insert(k.into(), x.clone());
        }
        None => {
            m.remove(k);
        }
    }
}

/// `[major, minor, patch, 0 for a pre-release | 1]` of `^(\d+)\.(\d+)\.(\d+)(-.+)?$`
fn semver_parts(v: &Value) -> Result<[f64; 4], String> {
    let s = js_str(Some(v));
    let bad = || format!("not a version: {s}");
    let mut it = s.splitn(3, '.');
    let (a, b, rest) = (it.next(), it.next(), it.next());
    let (Some(a), Some(b), Some(rest)) = (a, b, rest) else {
        return Err(bad());
    };
    let digits = rest.bytes().take_while(u8::is_ascii_digit).count();
    let (c, tail) = rest.split_at(digits);
    let pre = match tail.strip_prefix('-') {
        _ if tail.is_empty() => 1.0,
        Some(t) if !t.is_empty() && !t.contains(['\n', '\r', '\u{2028}', '\u{2029}']) => 0.0,
        _ => return Err(bad()),
    };
    let num = |p: &str| {
        if p.is_empty() || !p.bytes().all(|x| x.is_ascii_digit()) {
            return Err(bad());
        }
        p.parse::<f64>().map_err(|_| bad())
    };
    Ok([num(a)?, num(b)?, num(c)?, pre])
}

/// `semverCmp(a, b)`: -1, 0 or 1. Errors: `not a version: <v>` for anything but `n.n.n` with an optional `-pre-release`.
pub fn semver_cmp(a: &Value, b: &Value) -> Result<i32, String> {
    let (x, y) = (semver_parts(a)?, semver_parts(b)?);
    for (p, q) in x.iter().zip(&y) {
        if p != q {
            return Ok(if p < q { -1 } else { 1 });
        }
    }
    Ok(0)
}

/// `chainOf`: standards from the top parent down to `std`; `None` is `std` itself, `Some(i)` is `lib[i]`
fn chain_of(lib: &[Value], std: &Value) -> Result<Vec<Option<usize>>, String> {
    let mut out = vec![None];
    let mut s = std;
    while truthy(s.get("parent")) {
        let p = s.get("parent");
        let (pid, pver) = (
            p.and_then(|x| x.get("id")),
            p.and_then(|x| x.get("version")),
        );
        let Some(i) = lib
            .iter()
            .position(|x| opt_same(x.get("id"), pid) && opt_same(x.get("version"), pver))
        else {
            return Err(format!(
                "{} {}: parent {} {} is not in the library",
                js_str(s.get("name")),
                js_str(s.get("version")),
                js_str(pid),
                js_str(pver)
            ));
        };
        if out.contains(&Some(i)) {
            return Err(format!("{}: inheritance cycle", js_str(std.get("name"))));
        }
        out.insert(0, Some(i));
        s = lib.get(i).unwrap_or(&Value::Null);
    }
    Ok(out)
}

/// `effectiveRules(lib, std)`: `{ chain, rules, counts }`, the rules in effect down the inheritance chain (the lowest level wins),
/// each with `origin` (`inherited` | `overridden` | `own`), `from`, `fromVersion` and, when overridden, `replaces`; sorted by section
/// then id. Errors: a missing parent, an inheritance cycle, a `rules` that is not a list, a rule that is not an object or has no text id.
pub fn effective_rules(lib: &[Value], std: &Value) -> Result<Value, String> {
    let chain = chain_of(lib, std)?;
    let mut items: Vec<Map<String, Value>> = Vec::new();
    let mut at: HashMap<String, usize> = HashMap::new();
    for c in &chain {
        let s = match c {
            Some(i) => lib.get(*i).unwrap_or(&Value::Null),
            None => std,
        };
        let name = js_str(s.get("name"));
        let list = match s.get("rules") {
            v if !truthy(v) => &Vec::new(),
            Some(Value::Array(a)) => a,
            _ => return Err(format!("{name}: rules must be a list")),
        };
        for r in list {
            let Value::Object(r) = r else {
                return Err(format!("{name}: a rule must be an object"));
            };
            let Some(Value::String(id)) = r.get("id") else {
                return Err(format!(
                    "{name}: rule id {} is not text",
                    js_str(r.get("id"))
                ));
            };
            let prev = at.get(id).and_then(|&k| items.get(k));
            let mut m = r.clone();
            let origin = if prev.is_some() {
                "overridden"
            } else if c.is_none() {
                "own"
            } else {
                "inherited"
            };
            m.insert("origin".into(), json!(origin));
            put(&mut m, "from", s.get("name"));
            put(&mut m, "fromVersion", s.get("version"));
            if let Some(p) = prev {
                let rep = match p.get("replaces") {
                    v @ Some(x) if truthy(v) => x.clone(),
                    _ => {
                        let mut o = Map::new();
                        put(&mut o, "name", p.get("from"));
                        put(&mut o, "version", p.get("fromVersion"));
                        put(&mut o, "value", p.get("value"));
                        Value::Object(o)
                    }
                };
                m.insert("replaces".into(), rep);
            }
            match at.get(id) {
                Some(&k) => {
                    if let Some(slot) = items.get_mut(k) {
                        *slot = m;
                    }
                }
                None => {
                    at.insert(id.clone(), items.len());
                    items.push(m);
                }
            }
        }
    }
    let sec = |m: &Map<String, Value>| {
        let s = m.get("section").and_then(Value::as_str);
        SECTIONS
            .iter()
            .position(|x| Some(*x) == s)
            .map_or(-1, |p| i64::try_from(p).unwrap_or(-1))
    };
    let id = |m: &Map<String, Value>| m.get("id").and_then(Value::as_str).unwrap_or("").to_owned();
    items.sort_by(|a, b| sec(a).cmp(&sec(b)).then_with(|| id(a).cmp(&id(b))));
    let n = |o: &str| {
        items
            .iter()
            .filter(|r| r.get("origin").and_then(Value::as_str) == Some(o))
            .count()
    };
    let counts = json!({ "inherited": n("inherited"), "overridden": n("overridden"), "own": n("own"), "total": items.len() });
    let chain: Vec<Value> = chain
        .iter()
        .map(|c| {
            let s = match c {
                Some(i) => lib.get(*i).unwrap_or(&Value::Null),
                None => std,
            };
            let mut o = Map::new();
            for k in ["id", "name", "version", "level"] {
                put(&mut o, k, s.get(k));
            }
            Value::Object(o)
        })
        .collect();
    Ok(json!({ "chain": chain, "rules": items, "counts": counts }))
}

/// `sectionCounts(rules)`: `{ [section]: n }` for every section of [`SECTIONS`]
pub fn section_counts(rules: &[Value]) -> Value {
    let mut o = Map::new();
    for s in SECTIONS {
        let n = rules
            .iter()
            .filter(|r| r.get("section").and_then(Value::as_str) == Some(s))
            .count();
        o.insert(s.into(), json!(n));
    }
    Value::Object(o)
}

/// `checkRule`: an id like `CD-05`, a known section, a number or text value, a list or no range
fn check_rule(r: &Value) -> Result<(), String> {
    let id = js_str(r.get("id"));
    let ok_id = r.is_object()
        && id.split_once('-').is_some_and(|(a, b)| {
            (2..=4).contains(&a.len())
                && a.bytes().all(|c| c.is_ascii_uppercase())
                && (1..=3).contains(&b.len())
                && b.bytes()
                    .all(|c| c.is_ascii_uppercase() || c.is_ascii_digit())
        });
    if !ok_id {
        let shown = if truthy(Some(r)) {
            r.get("id")
        } else {
            Some(r)
        };
        return Err(format!("not a rule id: {}", js_str(shown)));
    }
    let section = r.get("section");
    if !section
        .and_then(Value::as_str)
        .is_some_and(|s| SECTIONS.contains(&s))
    {
        return Err(format!("{id}: unknown section {}", js_str(section)));
    }
    if !matches!(r.get("value"), Some(Value::Number(_) | Value::String(_))) {
        return Err(format!("{id}: value must be a number or text"));
    }
    if !matches!(r.get("range"), None | Some(Value::Null | Value::Array(_))) {
        return Err(format!("{id}: range must be [lo, hi] or a list of options"));
    }
    Ok(())
}

/// `ruleState(rule)`: `{ state: 'confirmed' | 'draft' | 'out', reason }`. Out = value outside its `[lo, hi]` or not one of its options;
/// draft = a draft reason or no clause. Errors: a malformed rule (`checkRule`).
pub fn rule_state(r: &Value) -> Result<Value, String> {
    check_rule(r)?;
    let value = r.get("value").unwrap_or(&Value::Null);
    let shown = js_str(Some(value));
    if let Some(Value::Array(g)) = r.get("range") {
        if let [Value::Number(lo), Value::Number(hi)] = g.as_slice() {
            let (lo, hi) = (
                lo.as_f64().unwrap_or(f64::NAN),
                hi.as_f64().unwrap_or(f64::NAN),
            );
            if value.as_f64().is_none_or(|v| v < lo || v > hi) {
                return Ok(
                    json!({ "state": "out", "reason": format!("{shown} outside {}-{}", num_str(lo), num_str(hi)) }),
                );
            }
        } else if !g.is_empty() && !g.iter().any(|x| same(x, value)) {
            return Ok(
                json!({ "state": "out", "reason": format!("{shown} not one of {}", join(g, ", ")) }),
            );
        }
    }
    if truthy(r.get("draft")) {
        return Ok(json!({ "state": "draft", "reason": r.get("draft") }));
    }
    if !truthy(r.get("clause")) {
        return Ok(json!({ "state": "draft", "reason": "no clause" }));
    }
    Ok(json!({ "state": "confirmed", "reason": "" }))
}

/// `validate(rules)`: `{ confirmed, draft, out, blocked, rows: [{ id, state, reason }] }`; blocked when a rule is out.
/// Errors: the first malformed rule.
pub fn validate(rules: &[Value]) -> Result<Value, String> {
    let mut rows = Vec::new();
    for r in rules {
        let mut row = Map::new();
        put(&mut row, "id", r.get("id"));
        if let Value::Object(st) = rule_state(r)? {
            row.extend(st);
        }
        rows.push(row);
    }
    let n = |s: &str| {
        rows.iter()
            .filter(|x| x.get("state").and_then(Value::as_str) == Some(s))
            .count()
    };
    let (confirmed, draft, out) = (n("confirmed"), n("draft"), n("out"));
    Ok(
        json!({ "confirmed": confirmed, "draft": draft, "out": out, "blocked": out > 0, "rows": rows }),
    )
}

/// `kmQty(rules, km)`: whole units of ADJ-01 for a pipeline of `km` kilometres (the length over 7 km, rounded up when the rule says
/// `round: 'up'`, else to the nearest). Errors: `unknown rule: ADJ-01`.
pub fn km_qty(rules: &[Value], km: f64) -> Result<f64, String> {
    let Some(r) = rules
        .iter()
        .find(|x| x.get("id").and_then(Value::as_str) == Some("ADJ-01"))
    else {
        return Err("unknown rule: ADJ-01".into());
    };
    let d = km - 7.0;
    let over = if d > 0.0 || d.is_nan() { d } else { 0.0 };
    Ok(if r.get("round").and_then(Value::as_str) == Some("up") {
        (over - 1e-9).ceil()
    } else {
        (over + 0.5).floor()
    })
}
