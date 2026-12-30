//! Solvarium standards as Rules applied (RS-XLG.23): the pure Apply core of `app/src/analysis/xlg/rulesApply.js` (`resolveBindings`,
//! `resolveDriver`, `optionsOf`, `evalChecks`, `diffStates`, `stampOf`, `applyStandard`, `unapply`, `riskRun`, `ldTotal`, `runRows`,
//! `bindsRow`). Same JSON in and out, same error texts; golden-tested against the JS (`golden/xlg-rules-apply.json`). [`call`] runs
//! any of them by its JS name.
//!
//! Not ported: `releaseGate` (it runs the test vectors, which call the CD engine through `cdRules.js`) and `fmtDay` on its own.
//! shortcut: serde_json reads objects with sorted keys, so where the JS walks an object's keys (`Object.entries` of a binding value,
//! `Object.keys` of the options) the order is the sorted one; the golden inputs are key-sorted, add serde_json `preserve_order` if a
//! caller hands objects in another order and the first unresolved setting or the option list order matters.
//! Refused where the JS would throw a `TypeError` or go on with NaN: a binding, rule, CD, check, source or line that is no object, a
//! list that is no list, a missing `core.engines` / `core.schemes`, a fuse or option binding without a value, a date that is no text
//! (`fmtDay`, the seasonal window), a risk seed outside 32 bits, a spread or P-value that is no number.

use std::collections::HashMap;

use serde_json::{Value, json};
use solvarium_airl::timsort;

use crate::cd::iso_of_day;
use crate::contract::acumen_p;
use crate::js::{self, Obj, g, iter_of, jstr, key, num, put, spread, str_num, strict_eq, truthy};
use crate::rules::rule_state;

const MON: [&str; 12] = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/// `dayOf(iso)`: days since 1970 of `YYYY-MM-DD` (`Date.parse` lets a day up to 31 run into the next month)
fn day_of(iso: Option<&Value>) -> Result<i64, String> {
    let s = jstr(iso);
    let b = s.as_bytes();
    let shape = b.len() == 10
        && b.iter().enumerate().all(|(i, c)| {
            if i == 4 || i == 7 {
                *c == b'-'
            } else {
                c.is_ascii_digit()
            }
        });
    let part = |r: std::ops::Range<usize>| s.get(r).and_then(|x| x.parse::<i64>().ok());
    match (shape, part(0..4), part(5..7), part(8..10)) {
        (true, Some(y), Some(m), Some(d)) if (1..=12).contains(&m) && (1..=31).contains(&d) => {
            Ok(js::days_from_civil(y, m, d))
        }
        _ => Err(format!("not a date: {s}")),
    }
}

#[allow(clippy::cast_precision_loss, reason = "day numbers")]
fn df(d: i64) -> f64 {
    d as f64
}

/// `s.slice(a, b)` on UTF-16 code units
fn slice16(s: &str, a: usize, b: usize) -> String {
    let u: Vec<u16> = s.encode_utf16().collect();
    String::from_utf16_lossy(u.get(a.min(u.len())..b.min(u.len())).unwrap_or(&[]))
}

/// `fmtDay(iso)`: `DD Mon YYYY`, '' for a falsy value
fn fmt_day(iso: Option<&Value>) -> Result<String, String> {
    if !truthy(iso) {
        return Ok(String::new());
    }
    let s = iso
        .and_then(Value::as_str)
        .ok_or_else(|| format!("fmtDay: {} is not a date text", jstr(iso)))?;
    let m = str_num(&slice16(s, 5, 7)) - 1.0;
    let mon = if m.fract() == 0.0 && (0.0..12.0).contains(&m) {
        #[allow(
            clippy::cast_possible_truncation,
            clippy::cast_sign_loss,
            reason = "0..11"
        )]
        MON.get(m as usize).copied().unwrap_or("undefined")
    } else {
        "undefined"
    };
    Ok(format!("{} {mon} {}", slice16(s, 8, 10), slice16(s, 0, 4)))
}

/// `list.join(sep)`: null and undefined items are empty
fn join(items: &[Option<&Value>], sep: &str) -> String {
    items
        .iter()
        .map(|v| {
            if js::nullish(*v) {
                String::new()
            } else {
                jstr(*v)
            }
        })
        .collect::<Vec<_>>()
        .join(sep)
}

fn list<'a>(v: Option<&'a Value>, what: &str) -> Result<&'a Vec<Value>, String> {
    v.and_then(Value::as_array)
        .ok_or_else(|| format!("{what} must be a list"))
}

/// `(v || [])` as a list
fn list_or_empty<'a>(v: Option<&'a Value>, what: &str) -> Result<&'a [Value], String> {
    if truthy(v) {
        list(v, what).map(Vec::as_slice)
    } else {
        Ok(&[])
    }
}

/// `(v || [])` as a list of objects
fn objects<'a>(v: Option<&'a Value>, what: &str) -> Result<Vec<&'a Value>, String> {
    list_or_empty(v, what)?
        .iter()
        .map(|c| object(c, what))
        .collect()
}

fn object<'a>(v: &'a Value, what: &str) -> Result<&'a Value, String> {
    if v.is_object() {
        Ok(v)
    } else {
        Err(format!("{what} is not an object"))
    }
}

fn with(base: &Value, pairs: Vec<(&str, Value)>) -> Value {
    let mut o = spread(Some(base));
    for (k, v) in pairs {
        o.insert(k.into(), v);
    }
    Value::Object(o)
}

/// `Array.prototype.includes` (SameValueZero)
fn includes(a: &[Value], v: Option<&Value>) -> bool {
    a.iter().any(|x| strict_eq(Some(x), v))
}

fn state_of(rule: &Value) -> Result<String, String> {
    Ok(jstr(rule_state(rule)?.get("state")))
}

/// `resolveBindings(bindings, rules, core)` -> `{ rows, resolved, draft, unresolved, ok }` (see the JS header)
///
/// # Errors
/// A malformed binding list, rule or core (see the module header); a bound rule that `ruleState` refuses.
pub fn resolve_bindings(bindings: &Value, rules: &Value, core: &Value) -> Result<Value, String> {
    let rules = list(Some(rules), "rules")?
        .iter()
        .map(|r| object(r, "a rule"))
        .collect::<Result<Vec<_>, _>>()?;
    let mut rows = Vec::new();
    for b in list(Some(bindings), "bindings")? {
        let b = object(b, "a binding")?;
        let bad = |reason: String| {
            with(
                b,
                vec![("status", json!("unresolved")), ("reason", json!(reason))],
            )
        };
        let rule = g(b, "rule");
        let found = rules.iter().rev().find(|r| strict_eq(g(r, "id"), rule));
        if truthy(rule) && found.is_none() {
            rows.push(bad(format!("rule {} is not in the standard", jstr(rule))));
            continue;
        }
        let value = g(b, "value");
        let engine = g(b, "engine");
        if js::is(engine, "fuse") {
            if js::nullish(value) {
                return Err("a fuse binding has no value".into());
            }
            let schemes = g(core, "schemes")
                .filter(|s| !s.is_null())
                .ok_or("core has no schemes")?;
            let scheme = js::prop(Some(schemes), &jstr(js::prop(value, "scheme")));
            let shown = jstr(js::prop(value, "scheme"));
            if !truthy(scheme) {
                rows.push(bad(format!("scheme \"{shown}\" is not installed")));
                continue;
            }
            let metric = js::prop(value, "metric");
            if truthy(metric) {
                let names = list(scheme, "a scheme")?;
                if !includes(names, metric) {
                    rows.push(bad(format!(
                        "metric \"{}\" is not in scheme {shown}",
                        jstr(metric)
                    )));
                    continue;
                }
            }
        } else {
            let engines = g(core, "engines")
                .filter(|s| !s.is_null())
                .ok_or("core has no engines")?;
            let eng = js::prop(Some(engines), &jstr(engine));
            if !truthy(eng) {
                rows.push(bad(format!(
                    "engine {} is not in core {}",
                    jstr(engine),
                    jstr(g(core, "version"))
                )));
                continue;
            }
            let entries = if truthy(value) {
                spread(value)
            } else {
                Obj::new()
            };
            let mut why = None;
            for (k, v) in &entries {
                let spec = js::prop(eng, k);
                if js::nullish(spec) {
                    why = Some(format!("{} has no setting {k}", jstr(engine)));
                    break;
                }
                let refused = match spec {
                    Some(Value::Array(a)) => !includes(a, Some(v)),
                    s if js::is(s, "number") => !v.is_number(),
                    _ => !v.is_string(),
                };
                if refused {
                    why = Some(format!(
                        "{} {k} = {} is not allowed",
                        jstr(engine),
                        jstr(Some(v))
                    ));
                    break;
                }
            }
            if let Some(reason) = why {
                rows.push(bad(reason));
                continue;
            }
        }
        let rs = match found {
            Some(r) if truthy(rule) => state_of(r)?,
            _ => "confirmed".into(),
        };
        rows.push(if js::is(engine, "ld") && rs != "confirmed" {
            with(
                b,
                vec![
                    ("status", json!("draft")),
                    (
                        "reason",
                        json!(format!(
                            "{} is {rs}: money results leave it out",
                            jstr(rule)
                        )),
                    ),
                ],
            )
        } else {
            with(
                b,
                vec![("status", json!("resolved")), ("reason", json!(""))],
            )
        });
    }
    let count = |s: &str| rows.iter().filter(|r| js::is(g(r, "status"), s)).count();
    let (resolved, draft, unresolved) = (count("resolved"), count("draft"), count("unresolved"));
    Ok(
        json!({ "rows": rows, "resolved": resolved, "draft": draft, "unresolved": unresolved, "ok": unresolved == 0 }),
    )
}

/// `resolveDriver(sources)`: the approved source with the latest `approved`, or null (V8's sort on the JS comparator)
///
/// # Errors
/// Sources that are no list, or a source that is no object.
pub fn resolve_driver(sources: &Value) -> Result<Value, String> {
    let all = list_or_empty(Some(sources), "sources")?;
    let mut ok = Vec::new();
    for s in all {
        if js::nullish(Some(s)) {
            return Err("a source is not an object".into());
        }
        if truthy(js::prop(Some(s), "approved")) {
            ok.push(s);
        }
    }
    let mut idx: Vec<usize> = (0..ok.len()).collect();
    // comparefn(a, b) = a.approved < b.approved ? 1 : -1, so "less" is its negation
    timsort::sort_by(&mut idx, |a, b| {
        let (x, y) = (ok.get(*a).copied(), ok.get(*b).copied());
        !js::lt(js::prop(x, "approved"), js::prop(y, "approved"))
    });
    Ok(idx
        .first()
        .and_then(|i| ok.get(*i))
        .map_or(Value::Null, |s| (*s).clone()))
}

/// `optionsOf(rows, sources)` -> `{ 'engine.setting': value }`, `risk.run` and `register.driver` (see the JS header)
///
/// # Errors
/// Rows that are no list, a row that is no object or an option binding without a value; `resolveDriver`'s.
pub fn options_of(rows: &Value, sources: &Value) -> Result<Value, String> {
    let mut out = Obj::new();
    for b in list(Some(rows), "rows")? {
        let b = object(b, "a binding")?;
        let engine = g(b, "engine");
        let value = g(b, "value");
        if js::is(g(b, "status"), "unresolved")
            || js::is(engine, "custom")
            || js::is(engine, "report")
        {
            continue;
        }
        if js::nullish(value) && (js::is(engine, "fuse") || !js::is(engine, "ld")) {
            return Err(format!("binding {} has no value", jstr(g(b, "id"))));
        }
        if (js::is(engine, "fuse") && truthy(js::prop(value, "metric"))) || js::is(engine, "ld") {
            continue;
        }
        for (k, v) in spread(value) {
            if js::is(engine, "risk") && ["p", "iterations", "seed"].contains(&k.as_str()) {
                let mut run = if truthy(out.get("risk.run")) {
                    spread(out.get("risk.run"))
                } else {
                    Obj::new()
                };
                run.insert(k, v);
                out.insert("risk.run".into(), Value::Object(run));
                continue;
            }
            if js::is(engine, "register") && k == "driver" {
                let d = if js::is(Some(&v), "latest approved DWTS") {
                    resolve_driver(sources)?
                } else {
                    Value::Null
                };
                let label = if truthy(Some(&d)) {
                    js::prop(Some(&d), "label").cloned()
                } else {
                    Some(json!("none"))
                };
                put(&mut out, "register.driver", label.as_ref());
                continue;
            }
            out.insert(format!("{}.{k}", jstr(engine)), v);
        }
    }
    Ok(Value::Object(out))
}

/// a CD falls in a seasonal window 'MM-DD'..'MM-DD' (the window may run over the new year)
fn in_window(
    iso: Option<&Value>,
    from: Option<&Value>,
    to: Option<&Value>,
) -> Result<bool, String> {
    let s = iso
        .and_then(Value::as_str)
        .ok_or_else(|| format!("seasonal check: required {} is not a date text", jstr(iso)))?;
    let md = Value::String(slice16(s, 5, usize::MAX));
    let md = Some(&md);
    Ok(if js::le(from, to) {
        js::ge(md, from) && js::le(md, to)
    } else {
        js::ge(md, from) || js::le(md, to)
    })
}

/// `evalChecks(rules, { cds = [], facts = {}, dataDate })` -> `[{ id, label, kind, result, detail }]` (see the JS header)
///
/// # Errors
/// `not a date: <v>` as the JS; a malformed list or item (see the module header).
#[allow(
    clippy::too_many_lines,
    reason = "one branch per check kind, as the JS"
)]
pub fn eval_checks(rules: &Value, ctx: &Value) -> Result<Value, String> {
    let ctx = object(ctx, "the check context")?;
    let cds = || -> Result<Vec<&Value>, String> {
        match g(ctx, "cds") {
            None => Ok(Vec::new()),
            v => list(v, "cds")?.iter().map(|c| object(c, "a CD")).collect(),
        }
    };
    let empty = json!({});
    let facts = match g(ctx, "facts") {
        None => &empty,
        Some(f) => f,
    };
    let data_date = g(ctx, "dataDate");
    let mut out = Vec::new();
    for r in list(Some(rules), "rules")? {
        let r = object(r, "a rule")?;
        let kind = g(r, "kind");
        if !js::is(g(r, "section"), "chk") || !truthy(kind) || js::is(kind, "param") {
            continue;
        }
        let rv = g(r, "value");
        let (result, detail) = match kind.and_then(Value::as_str).unwrap_or("") {
            "seasonal" => {
                let mut hit = Vec::new();
                for c in cds()? {
                    if in_window(g(c, "required"), g(r, "from"), g(r, "to"))? {
                        hit.push(js::obj([
                            ("key", g(c, "key").cloned()),
                            ("date", g(c, "required").cloned()),
                        ]));
                    }
                }
                let res = if hit.is_empty() {
                    "pass"
                } else if js::is(rv, "error") {
                    "fail"
                } else {
                    "warn"
                };
                (res, json!({ "hit": hit }))
            }
            "cd-stated" => {
                let mut differ = Vec::new();
                for c in cds()? {
                    if truthy(g(c, "stated")) {
                        let d = (day_of(g(c, "required"))? - day_of(g(c, "stated"))?).abs();
                        if js::gt(Some(&json!(d)), rv) {
                            differ.push(js::obj([
                                ("key", g(c, "key").cloned()),
                                ("stated", g(c, "stated").cloned()),
                                ("computed", g(c, "required").cloned()),
                            ]));
                        }
                    }
                }
                (
                    if differ.is_empty() { "pass" } else { "fail" },
                    json!({ "differ": differ }),
                )
            }
            "cd-float" => {
                let open: Vec<&Value> = cds()?
                    .into_iter()
                    .filter(|c| !truthy(g(c, "actual")) && truthy(g(c, "forecast")))
                    .collect();
                let mut all = Vec::new();
                for c in &open {
                    let float = day_of(g(c, "required"))? - day_of(g(c, "forecast"))?;
                    all.push((c, float));
                }
                let short: Vec<Value> = all
                    .into_iter()
                    .filter(|(_, f)| js::lt(Some(&json!(f)), rv))
                    .map(|(c, f)| {
                        let mut o = js::obj([
                            ("key", g(c, "key").cloned()),
                            ("forecast", g(c, "forecast").cloned()),
                            ("required", g(c, "required").cloned()),
                        ]);
                        if let Some(m) = o.as_object_mut() {
                            m.insert("float".into(), json!(f));
                        }
                        o
                    })
                    .collect();
                let res = if open.is_empty() {
                    "n/a"
                } else if short.is_empty() {
                    "pass"
                } else {
                    "fail"
                };
                (res, json!({ "short": short }))
            }
            "cd-met" => {
                let dd = day_of(data_date)?;
                let lo = df(dd) - num(rv);
                let mut met = Vec::new();
                for c in cds()? {
                    if truthy(g(c, "actual"))
                        && df(day_of(g(c, "actual"))?) > lo
                        && day_of(g(c, "actual"))? <= dd
                    {
                        met.push(c);
                    }
                }
                let mut rows = Vec::new();
                let mut late = false;
                for c in met {
                    let early = day_of(g(c, "required"))? - day_of(g(c, "actual"))?;
                    late |= early < 0;
                    rows.push(js::obj([
                        ("key", g(c, "key").cloned()),
                        ("actual", g(c, "actual").cloned()),
                        ("required", g(c, "required").cloned()),
                        ("early", Some(json!(early))),
                    ]));
                }
                let res = if rows.is_empty() {
                    "n/a"
                } else if late {
                    "fail"
                } else {
                    "pass"
                };
                (res, json!({ "met": rows }))
            }
            "metric" => {
                if facts.is_null() {
                    return Err("facts is not an object".into());
                }
                match js::prop(Some(facts), &jstr(g(r, "metric"))) {
                    Some(v @ Value::Number(_)) => {
                        let bad = if truthy(g(r, "min")) {
                            js::lt(Some(v), rv)
                        } else {
                            js::gt(Some(v), rv)
                        };
                        (
                            if bad { "fail" } else { "pass" },
                            js::obj([("value", Some(v.clone())), ("limit", rv.cloned())]),
                        )
                    }
                    _ => ("n/a", json!({})),
                }
            }
            _ => ("n/a", json!({})),
        };
        out.push(js::obj([
            ("id", g(r, "id").cloned()),
            ("label", g(r, "label").cloned()),
            ("kind", kind.cloned()),
            ("result", Some(json!(result))),
            ("detail", Some(detail)),
        ]));
    }
    Ok(Value::Array(out))
}

/// `JSON.stringify(a) === JSON.stringify(b)` on JSON values (numbers by value, objects key by key)
fn same_json(a: Option<&Value>, b: Option<&Value>) -> bool {
    match (a, b) {
        (None, None) => true,
        (Some(Value::Number(x)), Some(Value::Number(y))) => x.as_f64() == y.as_f64(),
        (Some(Value::Array(x)), Some(Value::Array(y))) => {
            x.len() == y.len() && x.iter().zip(y).all(|(p, q)| same_json(Some(p), Some(q)))
        }
        (Some(Value::Object(x)), Some(Value::Object(y))) => {
            x.keys().eq(y.keys()) && x.iter().all(|(k, v)| same_json(Some(v), y.get(k)))
        }
        (Some(x), Some(y)) => !x.is_number() && !y.is_number() && x == y,
        _ => false,
    }
}

/// `diffStates(before, after)` -> `{ options, cds, moved, of, fail, pass }` (see the JS header)
///
/// # Errors
/// `not a date: <v>` as the JS; a state that is no object, options missing on one side, a list that is no list.
pub fn diff_states(before: &Value, after: &Value) -> Result<Value, String> {
    let before = object(before, "the state before")?;
    let after = object(after, "the state after")?;
    let (bo, ao) = (g(before, "options"), g(after, "options"));
    let mut keys: Vec<String> = Vec::new();
    for o in [bo, ao] {
        if truthy(o) {
            for k in spread(o).keys() {
                if !keys.contains(k) {
                    keys.push(k.clone());
                }
            }
        }
    }
    if !keys.is_empty() && (js::nullish(bo) || js::nullish(ao)) {
        return Err("diffStates: options missing on one side".into());
    }
    let opt =
        |o: Option<&Value>, k: &str| js::coalesce(js::prop(o, k), Some(&Value::Null)).cloned();
    let options: Vec<Value> = keys
        .iter()
        .filter(|k| !same_json(js::prop(bo, k), js::prop(ao, k)))
        .map(|k| {
            js::obj([
                ("key", Some(json!(k))),
                ("now", opt(bo, k)),
                ("after", opt(ao, k)),
            ])
        })
        .collect();
    let mut was: HashMap<String, &Value> = HashMap::new();
    for c in objects(g(before, "cds"), "cds")? {
        was.insert(key(g(c, "key")), c);
    }
    let after_cds = objects(g(after, "cds"), "cds")?;
    let mut cds = Vec::new();
    for c in &after_cds {
        let Some(w) = was.get(&key(g(c, "key"))) else {
            continue;
        };
        if strict_eq(g(w, "required"), g(c, "required")) {
            continue;
        }
        let delta = day_of(g(c, "required"))? - day_of(g(w, "required"))?;
        let (eff, st) = (g(c, "effective"), g(c, "statedEffective"));
        let term = if truthy(eff) && truthy(st) && !strict_eq(eff, st) {
            js::obj([
                ("what", Some(json!("chain"))),
                ("effective", eff.cloned()),
                ("stated", st.cloned()),
            ])
        } else {
            json!({ "what": "adjustments" })
        };
        cds.push(js::obj([
            ("key", g(c, "key").cloned()),
            ("now", g(w, "required").cloned()),
            ("after", g(c, "required").cloned()),
            ("delta", Some(json!(delta))),
            ("term", Some(term)),
        ]));
    }
    let mut res: HashMap<String, Option<&Value>> = HashMap::new();
    for c in objects(g(before, "checks"), "checks")? {
        res.insert(key(g(c, "id")), g(c, "result"));
    }
    let was_fail = |c: &Value| {
        res.get(&key(g(c, "id")))
            .is_some_and(|r| js::is(*r, "fail"))
    };
    let checks = objects(g(after, "checks"), "checks")?;
    let fail: Vec<Value> = checks
        .iter()
        .filter(|c| js::is(g(c, "result"), "fail") && !was_fail(c))
        .map(|c| (*c).clone())
        .collect();
    let pass: Vec<Value> = checks
        .iter()
        .filter(|c| !js::is(g(c, "result"), "fail") && was_fail(c))
        .map(|c| (*c).clone())
        .collect();
    Ok(
        json!({ "options": options, "moved": cds.len(), "cds": cds, "of": after_cds.len(), "fail": fail, "pass": pass }),
    )
}

/// `stampOf({ standard, cd, rule, extension, driver, forecast, options, dataDate, runAt, core })` -> `{ ...fields, text }`
///
/// # Errors
/// An input that is no object, no standard, a date that is no text.
pub fn stamp_of(i: &Value) -> Result<Value, String> {
    let i = object(i, "the stamp input")?;
    let standard = g(i, "standard")
        .filter(|s| !s.is_null())
        .ok_or("stampOf: no standard")?;
    let std_label = format!(
        "{} {}",
        jstr(js::prop(Some(standard), "name")),
        jstr(js::prop(Some(standard), "version"))
    );
    let no_ext = json!("no extension");
    let ext = if truthy(g(i, "extension")) {
        g(i, "extension")
    } else {
        Some(&no_ext)
    };
    let driver = g(i, "driver");
    let forecast = g(i, "forecast");
    let drv = format!(
        "{}{}",
        if truthy(driver) {
            jstr(driver)
        } else {
            "no driver".into()
        },
        if truthy(forecast) {
            format!(" forecast {}", fmt_day(forecast)?)
        } else {
            String::new()
        }
    );
    let (a, d, e) = (
        json!(std_label),
        json!(drv),
        json!(fmt_day(g(i, "dataDate"))?),
    );
    let text = join(&[Some(&a), g(i, "rule"), ext, Some(&d), Some(&e)], " / ");
    let or = |v: Option<&Value>, dflt: Value| if truthy(v) { v.cloned() } else { Some(dflt) };
    Ok(js::obj([
        ("standard", Some(a)),
        ("cd", g(i, "cd").cloned()),
        ("rule", g(i, "rule").cloned()),
        ("extension", ext.cloned()),
        ("driver", or(driver, Value::Null)),
        ("forecast", or(forecast, Value::Null)),
        ("options", or(g(i, "options"), json!(""))),
        ("dataDate", g(i, "dataDate").cloned()),
        ("runAt", g(i, "runAt").cloned()),
        ("core", g(i, "core").cloned()),
        ("text", Some(json!(text))),
    ]))
}

/// `applyStandard({ std, tests, bindings, before, after, runAt, core = '', rule = 'CD-07' })` -> `{ ok: false, step, reason }` |
/// `{ ok: true, record }`
///
/// # Errors
/// A malformed input (see the module header); `stampOf`'s.
pub fn apply_standard(i: &Value) -> Result<Value, String> {
    let i = object(i, "the apply input")?;
    let mut failing = Vec::new();
    for t in list(g(i, "tests"), "tests")? {
        let t = object(t, "a test")?;
        if !truthy(g(t, "pass")) {
            failing.push(g(t, "id"));
        }
    }
    if !failing.is_empty() {
        return Ok(
            json!({ "ok": false, "step": 1, "reason": format!("test vectors failing: {}", join(&failing, ", ")) }),
        );
    }
    let bindings = g(i, "bindings")
        .filter(|b| !b.is_null())
        .ok_or("applyStandard: no bindings")?;
    if !truthy(js::prop(Some(bindings), "ok")) {
        let mut open = Vec::new();
        for b in list(js::prop(Some(bindings), "rows"), "bindings.rows")? {
            let b = object(b, "a binding")?;
            if js::is(g(b, "status"), "unresolved") {
                open.push(format!("{} ({})", jstr(g(b, "id")), jstr(g(b, "reason"))));
            }
        }
        return Ok(
            json!({ "ok": false, "step": 2, "reason": format!("unresolved: {}", open.join("; ")) }),
        );
    }
    let std = g(i, "std")
        .filter(|s| !s.is_null())
        .ok_or("applyStandard: no standard")?;
    let standard = js::obj([
        ("id", js::prop(Some(std), "id").cloned()),
        ("name", js::prop(Some(std), "name").cloned()),
        ("version", js::prop(Some(std), "version").cloned()),
    ]);
    let after = object(g(i, "after").unwrap_or(&Value::Null), "the state after")?;
    let before = g(i, "before")
        .filter(|s| !s.is_null())
        .ok_or("applyStandard: no state before")?;
    let options = g(after, "options")
        .filter(|s| !s.is_null())
        .ok_or("applyStandard: no options after")?;
    let rd = js::prop(Some(options), "register.driver");
    let driver = if truthy(rd) && !js::is(rd, "none") {
        rd.cloned().unwrap_or(Value::Null)
    } else {
        Value::Null
    };
    let run_at = g(i, "runAt").cloned();
    let core = g(i, "core").cloned().or_else(|| Some(json!("")));
    let rule = g(i, "rule").cloned().or_else(|| Some(json!("CD-07")));
    let mut stamps = Vec::new();
    for c in list_or_empty(g(after, "cds"), "cds")? {
        let c = object(c, "a CD")?;
        stamps.push(stamp_of(&js::obj([
            ("standard", Some(standard.clone())),
            ("cd", g(c, "key").cloned()),
            ("rule", rule.clone()),
            ("extension", g(c, "extension").cloned()),
            ("driver", Some(driver.clone())),
            ("forecast", g(c, "forecast").cloned()),
            ("options", g(after, "stampOptions").cloned()),
            ("dataDate", g(after, "dataDate").cloned()),
            ("runAt", run_at.clone()),
            ("core", core.clone()),
        ]))?);
    }
    let label = json!(format!(
        "before {} {}",
        jstr(js::prop(Some(std), "name")),
        jstr(js::prop(Some(std), "version"))
    ));
    let state = with(
        after,
        vec![
            ("standard", standard.clone()),
            ("stamps", Value::Array(stamps)),
        ],
    );
    let mut history = if truthy(js::prop(Some(before), "history")) {
        iter_of(js::prop(Some(before), "history")).ok_or("before.history is not a list")?
    } else {
        Vec::new()
    };
    history.push(js::obj([
        ("kind", Some(json!("saved"))),
        ("label", Some(label.clone())),
        ("at", run_at.clone()),
    ]));
    history.push(js::obj([
        ("kind", Some(json!("applied"))),
        ("standard", Some(standard.clone())),
        ("at", run_at),
        ("state", Some(state.clone())),
    ]));
    Ok(json!({ "ok": true, "record": {
        "standard": standard, "state": state, "saved": { "label": label, "state": before }, "history": history } }))
}

/// `unapply(record, at)` -> `{ state, history }`: the state saved before Apply and the history with the unapply
///
/// # Errors
/// `nothing to unapply: no version was saved before Apply` as the JS; a history that is no list.
pub fn unapply(record: &Value, at: Option<&Value>) -> Result<Value, String> {
    if !truthy(Some(record)) || !truthy(js::prop(Some(record), "saved")) {
        return Err("nothing to unapply: no version was saved before Apply".into());
    }
    let mut history =
        iter_of(js::prop(Some(record), "history")).ok_or("record.history is not a list")?;
    history.push(js::obj([
        ("kind", Some(json!("unapplied"))),
        ("standard", js::prop(Some(record), "standard").cloned()),
        ("at", at.cloned()),
    ]));
    Ok(js::obj([
        (
            "state",
            js::prop(js::prop(Some(record), "saved"), "state").cloned(),
        ),
        ("history", Some(Value::Array(history))),
    ]))
}

/// .NET `System.Random(seed)` as `analysis/risk/acumen.js` `dotnetRandom` (Knuth's subtractive generator, Int32Array state)
struct DotnetRandom {
    a: [i32; 56],
    inext: usize,
    inextp: usize,
}

const MBIG: i64 = 2_147_483_647;

/// JS `ToInt32` of a whole number (store into an `Int32Array`)
#[allow(clippy::cast_possible_truncation, reason = "ToInt32 wraps modulo 2^32")]
fn int32(x: i64) -> i32 {
    x as i32
}

impl DotnetRandom {
    fn new(seed: i64) -> Self {
        let mut a = [0_i32; 56];
        let mut mj = 161_803_398
            - if seed == -2_147_483_648 {
                MBIG
            } else {
                seed.abs()
            };
        let mut mk: i64 = 1;
        a[55] = int32(mj);
        for i in 1..55 {
            let ii = (21 * i) % 55;
            a[ii] = int32(mk);
            mk = mj - mk;
            if mk < 0 {
                mk += MBIG;
            }
            mj = i64::from(a[ii]);
        }
        for _ in 1..5 {
            for i in 1..56 {
                a[i] = int32(i64::from(a[i]) - i64::from(a[1 + (i + 30) % 55]));
                if a[i] < 0 {
                    a[i] = int32(i64::from(a[i]) + MBIG);
                }
            }
        }
        Self {
            a,
            inext: 0,
            inextp: 21,
        }
    }

    #[allow(clippy::cast_precision_loss, reason = "a sample below 2^32")]
    fn next(&mut self) -> f64 {
        self.inext += 1;
        if self.inext >= 56 {
            self.inext = 1;
        }
        self.inextp += 1;
        if self.inextp >= 56 {
            self.inextp = 1;
        }
        let mut r = i64::from(self.a[self.inext]) - i64::from(self.a[self.inextp]);
        if r == MBIG {
            r -= 1;
        }
        if r < 0 {
            r += MBIG;
        }
        self.a[self.inext] = int32(r);
        r as f64 * (1.0 / 2_147_483_647.0)
    }
}

/// `analysis/risk/sample.js` `inverse` of the triangular spec `{ o, ml: 0, p }`
fn tri_inverse(o: f64, ml: f64, p: f64, u: f64) -> f64 {
    let r = p - o;
    if r <= 0.0 {
        return ml;
    }
    let fc = (ml - o) / r;
    if u < fc {
        o + (u * r * (ml - o)).sqrt()
    } else {
        p - ((1.0 - u) * r * (p - ml)).sqrt()
    }
}

fn whole(v: Option<&Value>) -> Option<f64> {
    v.and_then(Value::as_f64)
        .filter(|x| x.is_finite() && x.fract() == 0.0)
}

/// `riskRun({ cds, dataDate, iterations, seed, spread, p = [50, 80, 90] })` -> `[{ key, p50, p80, p90, meet }]` (Acumen's sampler)
///
/// # Errors
/// The JS texts for iterations, seed and dates; a seed outside 32 bits, a spread or P-value that is no number.
#[allow(clippy::cast_possible_truncation, reason = "seed checked to 32 bits")]
pub fn risk_run(i: &Value) -> Result<Value, String> {
    let i = object(i, "the risk input")?;
    let iterations = g(i, "iterations");
    let n_iter = whole(iterations).filter(|x| *x >= 1.0).ok_or_else(|| {
        format!(
            "iterations must be a whole number above 0: {}",
            jstr(iterations)
        )
    })?;
    let seed = g(i, "seed");
    let s = whole(seed).ok_or_else(|| format!("seed must be a whole number: {}", jstr(seed)))?;
    if !(-2_147_483_648.0..=2_147_483_647.0).contains(&s) {
        return Err(format!(
            "seed must be a 32-bit whole number: {}",
            jstr(seed)
        ));
    }
    let mut rnd = DotnetRandom::new(s as i64);
    let d0 = df(day_of(g(i, "dataDate"))?);
    let spread_v = g(i, "spread")
        .filter(|v| !v.is_null())
        .ok_or("riskRun: no spread")?;
    let bound = |k: &str| {
        js::prop(Some(spread_v), k)
            .and_then(Value::as_f64)
            .ok_or_else(|| format!("riskRun: spread.{k} is not a number"))
    };
    let (o, p) = (bound("min")? / 100.0, bound("max")? / 100.0);
    let dflt = json!([50, 80, 90]);
    let ps = list(g(i, "p").or(Some(&dflt)), "p")?;
    let qs: Vec<(String, f64)> = ps
        .iter()
        .map(|q| {
            q.as_f64()
                .map(|x| (jstr(Some(q)), x))
                .ok_or_else(|| format!("riskRun: P-value {} is not a number", jstr(Some(q))))
        })
        .collect::<Result<_, _>>()?;
    let mut rows = Vec::new();
    for c in list(g(i, "cds"), "cds")? {
        let c = object(c, "a CD")?;
        let rem = (df(day_of(g(c, "forecast"))?) - d0).max(0.0);
        rows.push((c, rem, Vec::new()));
    }
    let mut k = 0.0;
    while k < n_iter {
        for (_, rem, s) in &mut rows {
            s.push(d0 + *rem * (1.0 + tri_inverse(o, 0.0, p, rnd.next())));
        }
        k += 1.0;
    }
    let mut out = Vec::new();
    for (c, _, mut s) in rows {
        s.sort_by(f64::total_cmp);
        let req = df(day_of(g(c, "required"))? + 1); // finishing during the required day meets it
        let mut o = Obj::new();
        put(&mut o, "key", g(c, "key"));
        for (name, q) in &qs {
            o.insert(
                format!("p{name}"),
                json!(iso_of_day(js::math_round(acumen_p(&s, *q)))?),
            );
        }
        o.insert(
            "meet".into(),
            js::n(js::uf(s.iter().filter(|x| **x < req).count()) / js::uf(s.len())),
        );
        out.push(Value::Object(o));
    }
    Ok(Value::Array(out))
}

/// `ldTotal({ lines, rate, cap })` -> `{ lines: [+ amount], total, capApplied, flagged, reason }`: a rate that is not confirmed gives no
/// amount, a cap that is not confirmed is not applied and flags the total
///
/// # Errors
/// `ruleState`'s on the rate or cap; lines that are no list, a line that is no object.
pub fn ld_total(i: &Value) -> Result<Value, String> {
    let i = object(i, "the LD input")?;
    let rate = g(i, "rate").ok_or("not a rule id: undefined")?;
    let lines = list(g(i, "lines"), "lines")?;
    if state_of(rate)? != "confirmed" {
        let ls: Vec<Value> = lines
            .iter()
            .map(|l| with(l, vec![("amount", Value::Null)]))
            .collect();
        return Ok(
            json!({ "lines": ls, "total": null, "capApplied": false, "flagged": true,
            "reason": format!("{} is not confirmed: no LD amount", jstr(g(rate, "id"))) }),
        );
    }
    let rv = num(g(rate, "value"));
    let mut ls = Vec::new();
    let mut sum = 0.0;
    for l in lines {
        let l = object(l, "an LD line")?;
        let amount = js::max(0.0, num(g(l, "days"))) * rv;
        sum += amount;
        ls.push(with(l, vec![("amount", js::n(amount))]));
    }
    let cap = g(i, "cap");
    let cap_state = if truthy(cap) {
        Some(state_of(cap.unwrap_or(&Value::Null))?)
    } else {
        None
    };
    let cap_ok = cap_state.as_deref() == Some("confirmed");
    let cv = num(cap.and_then(|c| g(c, "value")));
    let total = if cap_ok { js::min(sum, cv) } else { sum };
    let reason = match &cap_state {
        Some(s) if !cap_ok => format!(
            "{} cap is {s}: total printed uncapped",
            jstr(cap.and_then(|c| g(c, "id")))
        ),
        _ => String::new(),
    };
    Ok(
        json!({ "lines": ls, "total": js::n(total), "capApplied": cap_ok && sum > cv, "flagged": truthy(cap) && !cap_ok, "reason": reason }),
    )
}

/// `runRows(lib, std, sources)` -> `[{ id, label, cds, fail, result, note }]`: a source of another field or with an error is an error row
///
/// # Errors
/// Lists that are no list, a source or library entry that is no object, no standard.
pub fn run_rows(lib: &Value, std: &Value, sources: &Value) -> Result<Value, String> {
    if std.is_null() {
        return Err("runRows: no standard".into());
    }
    let mut out = Vec::new();
    for s in list(Some(sources), "sources")? {
        let s = object(s, "a source")?;
        let row = js::obj([
            ("id", g(s, "id").cloned()),
            ("label", g(s, "label").cloned()),
            ("cds", Some(Value::Null)),
            ("fail", Some(Value::Null)),
            ("result", Some(json!("error"))),
            ("note", Some(json!(""))),
        ]);
        let (field, sf) = (g(s, "field"), js::prop(Some(std), "field"));
        if truthy(field) && truthy(sf) && !strict_eq(field, sf) {
            let mut right = None;
            for x in list(Some(lib), "lib")? {
                let x = object(x, "a library standard")?;
                if strict_eq(g(x, "field"), field)
                    && strict_eq(g(x, "tenant"), js::prop(Some(std), "tenant"))
                {
                    right = Some(x);
                    break;
                }
            }
            let take = right.map_or_else(|| "their own standard".into(), |r| jstr(g(r, "name")));
            out.push(with(
                &row,
                vec![(
                    "note",
                    json!(format!(
                        "wrong standard: {} projects take {take}",
                        jstr(field)
                    )),
                )],
            ));
            continue;
        }
        if truthy(g(s, "error")) {
            out.push(with(
                &row,
                vec![("note", g(s, "error").cloned().unwrap_or(Value::Null))],
            ));
            continue;
        }
        let mut o = spread(Some(&row));
        o.insert("cds".into(), g(s, "cds").cloned().unwrap_or(Value::Null));
        o.insert("fail".into(), g(s, "fail").cloned().unwrap_or(Value::Null));
        o.insert("result".into(), json!("ok"));
        o.insert(
            "note".into(),
            if truthy(g(s, "note")) {
                g(s, "note").cloned().unwrap_or(Value::Null)
            } else {
                json!("")
            },
        );
        out.push(Value::Object(o));
    }
    Ok(Value::Array(out))
}

/// The engines of each Packs column (`BIND_COLUMNS`)
pub const BIND_COLUMNS: [(&str, &[&str]); 8] = [
    ("cpm", &["spider-cpm"]),
    ("rsc", &["spider-rsc"]),
    ("airl", &["airl"]),
    ("p6", &["p6"]),
    ("fuse", &["fuse", "custom"]),
    ("risk", &["risk"]),
    ("ld", &["ld"]),
    ("rpt", &["report"]),
];

/// `bindsRow(rows)` -> `{ [column]: 'bound' | 'draft' | null }`
///
/// # Errors
/// Rows that are no list, a row that is no object.
pub fn binds_row(rows: &Value) -> Result<Value, String> {
    let rows = list(Some(rows), "rows")?
        .iter()
        .map(|b| object(b, "a binding"))
        .collect::<Result<Vec<_>, _>>()?;
    let mut o = Obj::new();
    for (col, engines) in BIND_COLUMNS {
        let bs: Vec<&&Value> = rows
            .iter()
            .filter(|b| engines.iter().any(|e| js::is(g(b, "engine"), e)))
            .collect();
        let v = if bs.is_empty() {
            Value::Null
        } else if bs.iter().any(|b| !js::is(g(b, "status"), "resolved")) {
            json!("draft")
        } else {
            json!("bound")
        };
        o.insert(col.into(), v);
    }
    Ok(Value::Object(o))
}

/// One function by its JS name over the golden input object (`app/scripts/golden-xlg-rules-apply.mjs` `FNS`); `Err` for another name
///
/// # Errors
/// The function's own, or `unknown function <name>`.
pub fn call(name: &str, i: &Value) -> Result<Value, String> {
    let a = |k: &str| g(i, k).unwrap_or(&Value::Null);
    match name {
        "resolveBindings" => resolve_bindings(a("bindings"), a("rules"), a("core")),
        "resolveDriver" => resolve_driver(a("sources")),
        "optionsOf" => options_of(a("rows"), a("sources")),
        "evalChecks" => eval_checks(a("rules"), a("ctx")),
        "diffStates" => diff_states(a("before"), a("after")),
        "stampOf" => stamp_of(i),
        "applyStandard" => apply_standard(i),
        "unapply" => unapply(a("record"), g(i, "at")),
        "riskRun" => risk_run(i),
        "ldTotal" => ld_total(i),
        "runRows" => run_rows(a("lib"), a("std"), a("sources")),
        "bindsRow" => binds_row(a("rows")),
        _ => Err(format!("unknown function {name}")),
    }
}
