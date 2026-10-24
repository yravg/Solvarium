//! The Sync and Workbook pane cores, equal to `app/src/analysis/xlg/xlgBook.js` (RS-XLG.24): `ripplePreview` (F114),
//! `writebackDiff` (F146 / F148) and `revisionCompare` (F151). Same JSON in and out, same error texts.
//!
//! Refused where the JS goes on: a merge label, a name or the sheet that is not text in `writebackDiff` (the JS keeps any value or throws a
//! `TypeError`). A key the JS leaves `undefined` is left out of the output, as `JSON.stringify` does.

use std::collections::HashMap;

use serde_json::{Map, Value, json};

use crate::{col_idx, low};

type Out = Result<Value, String>;

fn int(v: &Value) -> Option<i64> {
    let f = v.as_f64()?;
    #[allow(
        clippy::cast_possible_truncation,
        reason = "checked: finite with no fraction"
    )]
    (f.is_finite() && f.fract() == 0.0).then_some(f as i64)
}

/// `JSON.stringify(v)` as a template literal prints it (`undefined` for a missing value)
fn shown(v: Option<&Value>) -> String {
    v.map_or_else(|| "undefined".to_string(), Value::to_string)
}

/// a JS `Map` key: values of different types stay apart, a missing value is its own key
fn key_of(v: Option<&Value>) -> String {
    v.map_or_else(|| "\u{0}undefined".to_string(), Value::to_string)
}

/// `String(v)` for the values a JSON input holds
fn js_string(v: Option<&Value>) -> String {
    match v {
        None => "undefined".into(),
        Some(Value::String(s)) => s.clone(),
        Some(Value::Object(_)) => "[object Object]".into(),
        Some(Value::Array(a)) => a
            .iter()
            .map(|x| match x {
                Value::Null => String::new(),
                x => js_string(Some(x)),
            })
            .collect::<Vec<_>>()
            .join(","),
        Some(v) => v.to_string(),
    }
}

/// insert `v` under `k` unless it is missing (`undefined` in the JS)
fn put(m: &mut Map<String, Value>, k: &str, v: Option<&Value>) {
    if let Some(v) = v {
        m.insert(k.into(), v.clone());
    }
}

struct Bar<'a> {
    raw: &'a Value,
    label: &'a str,
    vessel: &'a str,
    start: i64,
    end: i64,
}

fn bars<'a>(list: &'a Value, what: &str) -> Result<Vec<Bar<'a>>, String> {
    let empty: &[Value] = &[];
    list.as_array()
        .map_or(empty, Vec::as_slice)
        .iter()
        .map(|b| {
            match (
                b["label"].as_str(),
                b["vessel"].as_str(),
                int(&b["start"]),
                int(&b["end"]),
            ) {
                (Some(label), Some(vessel), Some(start), Some(end)) => Ok(Bar {
                    raw: b,
                    label,
                    vessel,
                    start,
                    end,
                }),
                _ => Err(format!("{what}: bad bar {}", shown(b.get("label")))),
            }
        })
        .collect()
}

/// `ripplePreview({ before, after })`
pub fn ripple_preview(input: &Value) -> Out {
    let before = bars(&input["before"], "ripplePreview")?;
    let after = bars(&input["after"], "ripplePreview")?;
    let now: HashMap<String, &Bar<'_>> =
        after.iter().map(|b| (key_of(b.raw.get("id")), b)).collect();
    let mut moved = Vec::new();
    let mut vessels: Vec<(&str, i64)> = Vec::new();
    for b in &before {
        let slot = match vessels.iter().position(|(v, _)| *v == b.vessel) {
            Some(i) => i,
            None => {
                vessels.push((b.vessel, 0));
                vessels.len() - 1
            }
        };
        let Some(a) = now.get(&key_of(b.raw.get("id"))) else {
            continue;
        };
        if a.start == b.start && a.end == b.end {
            continue;
        }
        let mut m = Map::new();
        put(&mut m, "id", b.raw.get("id"));
        m.insert("label".into(), json!(b.label));
        m.insert("vessel".into(), json!(b.vessel));
        m.insert("start".into(), json!(a.start));
        m.insert("end".into(), json!(a.end));
        m.insert("from".into(), json!(b.start));
        m.insert("delta".into(), json!(a.start - b.start));
        moved.push(Value::Object(m));
        vessels[slot].1 += 1;
    }
    let last =
        |list: &[Bar<'_>], v: &str| list.iter().filter(|b| b.vessel == v).map(|b| b.end).max();
    let rows: Vec<Value> = vessels
        .iter()
        .filter(|(_, n)| *n > 0)
        .map(|(v, n)| {
            let (was, finish) = (last(&before, v), last(&after, v));
            // a bar moved onto another vessel can leave this one with no bar after (-Infinity, null in JSON)
            let delta = finish.zip(was).map(|(f, w)| f - w);
            json!({ "vessel": v, "moved": n, "finish": finish, "was": was, "delta": delta })
        })
        .collect();
    let count = moved.len();
    Ok(json!({ "moved": moved, "vessels": rows, "count": count }))
}

// ---------------------------------------------------------------- write-back diff

#[derive(Clone, Copy)]
struct Box_ {
    r1: f64,
    c1: f64,
    r2: f64,
    c2: f64,
}

/// `$?[A-Z]{1,3}$?[1-9]\d*` from byte `i`: (column, row, end)
fn cell(b: &[u8], i: usize) -> Option<(f64, f64, usize)> {
    let mut j = i + usize::from(b.get(i) == Some(&b'$'));
    let l0 = j;
    while j < b.len() && j - l0 < 3 && b[j].is_ascii_uppercase() {
        j += 1;
    }
    if j == l0 {
        return None;
    }
    let letters = std::str::from_utf8(&b[l0..j]).ok()?;
    j += usize::from(b.get(j) == Some(&b'$'));
    if !b.get(j).is_some_and(|c| (b'1'..=b'9').contains(c)) {
        return None;
    }
    let mut e = j + 1;
    while e < b.len() && b[e].is_ascii_digit() {
        e += 1;
    }
    let row = std::str::from_utf8(&b[j..e]).ok()?.parse::<f64>().ok()?;
    #[allow(clippy::cast_precision_loss, reason = "3 letters")]
    Some((col_idx(letters) as f64, row, e))
}

/// the JS `RANGE` regex over the whole text: 'S14:Z14' or 'S14'
fn box_of(s: &str) -> Option<Box_> {
    let b = s.as_bytes();
    let (c1, r1, e) = cell(b, 0)?;
    if e == b.len() {
        return Some(Box_ {
            r1,
            c1,
            r2: r1,
            c2: c1,
        });
    }
    if b[e] != b':' {
        return None;
    }
    let (c2, r2, e2) = cell(b, e + 1)?;
    (e2 == b.len()).then_some(Box_ { r1, c1, r2, c2 })
}

/// a name's formula `='Sheet'!$X$14` -> (sheet, cell box), or `None` (another kind of formula)
fn name_target(r: &str) -> Option<(String, Box_)> {
    let s = r.strip_prefix('=').unwrap_or(r);
    let rest_ok = |t: &str| !t.is_empty() && !t.contains(['\n', '\r', '\u{2028}', '\u{2029}']);
    if s.starts_with('\'') {
        // `'((?:[^']|'')+)'!(.+)$`: the longest quoted run first, as the regex backtracks
        let (sheet, at) = crate::names::quoted_prefixes(s)
            .into_iter()
            .find(|(_, at)| rest_ok(&s[*at..]))?;
        return box_of(&s[at..]).map(|b| (sheet, b));
    }
    let bang = s.find('!')?;
    let sheet = &s[..bang];
    if sheet.is_empty() || sheet.contains(['\'', '=']) || !rest_ok(&s[bang + 1..]) {
        return None;
    }
    box_of(&s[bang + 1..]).map(|b| (sheet.to_string(), b))
}

fn inside(p: Box_, m: Box_) -> bool {
    m.r1 <= p.r1 && p.r1 <= m.r2 && m.c1 <= p.c1 && p.c1 <= m.c2
}

/// `sameV`: two objects (lists too) are the same when their `err` is; anything else by strict equality
fn same_v(a: Option<&Value>, b: Option<&Value>) -> bool {
    let obj = |v: Option<&Value>| matches!(v, Some(Value::Object(_) | Value::Array(_)));
    if obj(a) && obj(b) {
        fn e(v: Option<&Value>) -> Option<&Value> {
            v.and_then(Value::as_object).and_then(|o| o.get("err"))
        }
        return match (e(a), e(b)) {
            (None, None) => true,
            (Some(x), Some(y)) => same_v(Some(x), Some(y)),
            _ => false,
        };
    }
    match (a, b) {
        (None, None) => true,
        (Some(Value::Number(x)), Some(Value::Number(y))) => x.as_f64() == y.as_f64(),
        (Some(x), Some(y)) => x == y,
        _ => false,
    }
}

struct Merge<'a> {
    r: &'a str,
    label: &'a str,
    boxed: Option<Box_>,
}

struct Pair<'a> {
    label: &'a str,
    before: Option<&'a Merge<'a>>,
    after: Option<&'a Merge<'a>>,
}

fn merges(v: &Value) -> Result<Vec<Merge<'_>>, String> {
    let empty: &[Value] = &[];
    v.as_array()
        .map_or(empty, Vec::as_slice)
        .iter()
        .map(|m| {
            let r = m["ref"]
                .as_str()
                .ok_or("writebackDiff: a ref is not text")?;
            let label = m["label"]
                .as_str()
                .ok_or("writebackDiff: a label is not text")?;
            Ok(Merge {
                r,
                label,
                boxed: box_of(r),
            })
        })
        .collect()
}

/// each label's bars in (row, column) order, labels in first-seen order of that order
fn group<'a>(list: &'a [Merge<'a>]) -> Vec<(&'a str, Vec<&'a Merge<'a>>)> {
    let key = |m: &Merge<'_>| m.boxed.map_or((0.0, 0.0), |b| (b.r1, b.c1));
    let mut sorted: Vec<&Merge<'_>> = list.iter().collect();
    sorted.sort_by(|x, y| {
        let (a, b) = (key(x), key(y));
        a.0.partial_cmp(&b.0)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then(a.1.partial_cmp(&b.1).unwrap_or(std::cmp::Ordering::Equal))
    });
    let mut g: Vec<(&str, Vec<&Merge<'_>>)> = Vec::new();
    for m in sorted {
        match g.iter_mut().find(|(l, _)| *l == m.label) {
            Some((_, v)) => v.push(m),
            None => g.push((m.label, vec![m])),
        }
    }
    g
}

fn pair_bars<'a>(before: &'a [Merge<'a>], after: &'a [Merge<'a>]) -> Vec<Pair<'a>> {
    let (a, b) = (group(after), group(before));
    let get = |g: &[(&str, Vec<&'a Merge<'a>>)], l: &str| -> Vec<&'a Merge<'a>> {
        g.iter()
            .find(|(x, _)| *x == l)
            .map(|(_, v)| v.clone())
            .unwrap_or_default()
    };
    let mut pairs = Vec::new();
    for (label, list) in &b {
        let now = get(&a, label);
        for (i, m) in list.iter().enumerate() {
            pairs.push(Pair {
                label,
                before: Some(m),
                after: now.get(i).copied(),
            });
        }
    }
    for (label, list) in &a {
        let n = get(&b, label).len();
        for m in list.iter().skip(n) {
            pairs.push(Pair {
                label,
                before: None,
                after: Some(m),
            });
        }
    }
    pairs
}

/// the defined names a formula reads (string literals left out), joined by ', '
fn reads(f: &str, known: &HashMap<String, &str>) -> String {
    let b = f.as_bytes();
    let mut text = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        let q = b[i];
        if q == b'"' || q == b'\'' {
            // `q((?:[^q]|qq)*)q`: the tokens are fixed, the regex backs off to the last one followed by the closing quote
            let mut j = i + 1;
            let mut close = (b.get(j) == Some(&q)).then_some(j);
            while j < b.len() {
                if b[j] == q {
                    if b.get(j + 1) == Some(&q) {
                        j += 2;
                    } else {
                        break;
                    }
                } else {
                    j += 1;
                }
                if b.get(j) == Some(&q) {
                    close = Some(j);
                }
            }
            if let Some(c) = close {
                text.push(b' ');
                i = c + 1;
                continue;
            }
        }
        text.push(q);
        i += 1;
    }
    let mut out: Vec<&str> = Vec::new();
    let mut i = 0;
    while i < text.len() {
        let c = text[i];
        if c.is_ascii_alphabetic() || c == b'_' || c == b'\\' {
            let s = i;
            i += 1;
            while i < text.len()
                && (text[i].is_ascii_alphanumeric() || text[i] == b'_' || text[i] == b'.')
            {
                i += 1;
            }
            let w = String::from_utf8_lossy(&text[s..i]);
            if let Some(n) = known.get(&low(&w))
                && !n.is_empty()
                && !out.contains(n)
            {
                out.push(n);
            }
        } else {
            i += 1;
        }
    }
    out.join(", ")
}

/// `writebackDiff({ sheet, before, after, ntp })`
pub fn writeback_diff(input: &Value) -> Out {
    let (bv, av) = (&input["before"], &input["after"]);
    let empty: &[Value] = &[];
    let list = |v: &Value| v.as_array().map_or(empty, Vec::as_slice).to_vec();
    let (nb, na) = (list(&bv["names"]), list(&av["names"]));
    for n in nb
        .iter()
        .chain(&na)
        .chain(&list(&bv["merges"]))
        .chain(&list(&av["merges"]))
    {
        if !n["ref"].is_string() {
            return Err("writebackDiff: a ref is not text".into());
        }
    }
    let sheet = input["sheet"]
        .as_str()
        .ok_or("writebackDiff: the sheet is not text")?;
    let text_of = |n: &Value, k: &str| -> Result<String, String> {
        n[k].as_str()
            .map(str::to_string)
            .ok_or_else(|| format!("writebackDiff: a {k} is not text"))
    };
    let (mb, ma) = (merges(&bv["merges"])?, merges(&av["merges"])?);
    let pairs = pair_bars(&mb, &ma);
    let gs = low(sheet);
    let mut rows = Vec::new();
    let mut n_merges = 0;
    for p in &pairs {
        if p.before.is_some() && p.after.is_some() && p.before.map(|m| m.r) == p.after.map(|m| m.r)
        {
            continue;
        }
        let row = p
            .before
            .or(p.after)
            .and_then(|m| m.boxed)
            .map_or(0.0, |b| b.r1);
        rows.push(
            json!({ "kind": "merge", "sheet": sheet, "cell": format!("R{row}"),
            "before": p.before.map(|m| m.r), "after": p.after.map(|m| m.r), "why": p.label }),
        );
        n_merges += 1;
    }
    let mut now_ref: HashMap<String, String> = HashMap::new();
    for n in &na {
        now_ref.insert(text_of(n, "name")?, text_of(n, "ref")?);
    }
    let mut names = Vec::new();
    for n in &nb {
        let (name, was) = (text_of(n, "name")?, text_of(n, "ref")?);
        let r = now_ref.get(&name).cloned().unwrap_or_else(|| was.clone());
        let pair = name_target(&was)
            .filter(|(s, _)| low(s) == gs)
            .and_then(|(_, t)| {
                pairs
                    .iter()
                    .find(|p| p.before.and_then(|m| m.boxed).is_some_and(|b| inside(t, b)))
            });
        let (status, bar) = match pair {
            None => ("outside", None),
            Some(p) => {
                let on = match (name_target(&r), p.after.and_then(|m| m.boxed)) {
                    (Some((s, t2)), Some(nb)) => low(&s) == gs && inside(t2, nb),
                    _ => false,
                };
                (
                    if !on {
                        "orphan"
                    } else if r == was {
                        "kept"
                    } else {
                        "follows"
                    },
                    Some(p.label),
                )
            }
        };
        names.push((name, was, r, status, bar));
    }
    for (status, kind) in [("follows", "name"), ("orphan", "orphan")] {
        for (name, was, r, _, bar) in names.iter().filter(|n| n.3 == status) {
            rows.push(json!({ "kind": kind, "sheet": "Names", "cell": name, "before": was, "after": r, "why": bar }));
        }
    }
    let mut known: HashMap<String, &str> = HashMap::new();
    for (name, ..) in &names {
        known.insert(low(name), name);
    }
    let mut n_ntp = 0;
    for c in list(&input["ntp"]) {
        if same_v(c.get("before"), c.get("after")) {
            continue;
        }
        let f = match &c["f"] {
            Value::Null | Value::Bool(false) => String::new(),
            Value::String(s) => s.clone(),
            Value::Number(x) if x.as_f64() == Some(0.0) => String::new(),
            v => js_string(Some(v)),
        };
        let mut m = Map::new();
        m.insert("kind".into(), json!("ntp"));
        put(&mut m, "sheet", c.get("sheet"));
        put(&mut m, "cell", c.get("ref"));
        put(&mut m, "before", c.get("before"));
        put(&mut m, "after", c.get("after"));
        m.insert("why".into(), json!(reads(&f, &known)));
        rows.push(Value::Object(m));
        n_ntp += 1;
    }
    let count = |s: &str| names.iter().filter(|n| n.3 == s).count();
    let counts = json!({ "all": rows.len(), "merges": n_merges, "names": count("follows"), "orphans": count("orphan"),
        "ntp": n_ntp, "kept": count("kept"), "outside": count("outside") });
    let names: Vec<Value> = names
        .iter()
        .map(|(name, was, r, status, bar)| json!({ "name": name, "before": was, "after": r, "status": status, "bar": bar }))
        .collect();
    Ok(json!({ "rows": rows, "names": names, "counts": counts }))
}

// ---------------------------------------------------------------- revision compare

/// `revisionCompare({ base, compare })`
pub fn revision_compare(input: &Value) -> Out {
    let (base, cmp) = (&input["base"], &input["compare"]);
    let bb = bars(&base["bars"], "revisionCompare")?;
    let cb = bars(&cmp["bars"], "revisionCompare")?;
    fn group<'a, 'b>(list: &'b [Bar<'a>]) -> Vec<((&'a str, &'a str), Vec<&'b Bar<'a>>)> {
        let mut sorted: Vec<&Bar<'_>> = list.iter().collect();
        sorted.sort_by(|x, y| x.start.cmp(&y.start).then(x.end.cmp(&y.end)));
        let mut g: Vec<((&str, &str), Vec<&Bar<'_>>)> = Vec::new();
        for b in sorted {
            let k = (b.vessel, b.label);
            match g.iter_mut().find(|(x, _)| *x == k) {
                Some((_, v)) => v.push(b),
                None => g.push((k, vec![b])),
            }
        }
        g
    }
    let (gb, gc) = (group(&bb), group(&cb));
    let get = |g: &[((&str, &str), Vec<&Bar<'_>>)], k: (&str, &str)| {
        g.iter().find(|(x, _)| *x == k).map_or(0, |(_, v)| v.len())
    };
    let days = |b: &Bar<'_>| b.end - b.start + 1;
    let plain = |b: &Bar<'_>| json!({ "label": b.label, "vessel": b.vessel, "start": b.start, "end": b.end, "days": days(b) });
    let (mut moved, mut duration, mut added, mut removed) =
        (Vec::new(), Vec::new(), Vec::new(), Vec::new());
    let mut moved_by: Vec<&str> = Vec::new();
    for (k, list) in &gc {
        let was: &[&Bar<'_>] = gb
            .iter()
            .find(|(x, _)| x == k)
            .map_or(&[], |(_, v)| v.as_slice());
        for (i, b) in list.iter().enumerate() {
            let Some(o) = was.get(i) else {
                added.push(plain(b));
                continue;
            };
            if b.start != o.start {
                moved.push(json!({ "label": b.label, "vessel": b.vessel, "start": b.start, "end": b.end, "delta": b.start - o.start }));
                moved_by.push(b.vessel);
            }
            if days(b) != days(o) {
                duration.push(json!({ "label": b.label, "vessel": b.vessel, "start": b.start, "end": b.end, "days": days(b), "was": days(o), "delta": days(b) - days(o) }));
            }
        }
    }
    for (k, list) in &gb {
        for b in list.iter().skip(get(&gc, *k)) {
            removed.push(plain(b));
        }
    }
    let empty: &[Value] = &[];
    let ntp_of = |v: &Value| v["ntp"].as_array().map_or(empty, Vec::as_slice).to_vec();
    let at = |c: &Value| format!("{}!{}", js_string(c.get("sheet")), js_string(c.get("ref")));
    let mut old: HashMap<String, Value> = HashMap::new();
    for c in ntp_of(base) {
        old.insert(at(&c), c);
    }
    let mut ntp = Vec::new();
    for c in ntp_of(cmp) {
        let Some(o) = old.get(&at(&c)) else { continue };
        if same_v(o.get("value"), c.get("value")) {
            continue;
        }
        let (b, v) = (o.get("value"), c.get("value"));
        let delta = match (b.and_then(Value::as_f64), v.and_then(Value::as_f64)) {
            (Some(x), Some(y)) => {
                serde_json::Number::from_f64(y - x).map_or(Value::Null, Value::Number)
            }
            _ => Value::Null,
        };
        let mut m = Map::new();
        put(&mut m, "sheet", c.get("sheet"));
        put(&mut m, "ref", c.get("ref"));
        put(&mut m, "label", c.get("label"));
        put(&mut m, "base", b);
        put(&mut m, "compare", v);
        m.insert("delta".into(), delta);
        ntp.push(Value::Object(m));
    }
    let mut vessels: Vec<(&str, usize)> = Vec::new();
    for b in &cb {
        if !vessels.iter().any(|(v, _)| *v == b.vessel) {
            vessels.push((b.vessel, 0));
        }
    }
    for v in moved_by {
        if let Some(x) = vessels.iter_mut().find(|(x, _)| *x == v) {
            x.1 += 1;
        }
    }
    let vessels: Vec<Value> = vessels
        .iter()
        .filter(|(_, n)| *n > 0)
        .map(|(v, n)| json!({ "vessel": v, "moved": n }))
        .collect();
    let counts = json!({ "moved": moved.len(), "duration": duration.len(), "added": added.len(), "removed": removed.len(),
        "ntp": ntp.len(), "changes": moved.len() + duration.len() + added.len() + removed.len() });
    Ok(
        json!({ "moved": moved, "duration": duration, "added": added, "removed": removed, "ntp": ntp, "vessels": vessels, "counts": counts }),
    )
}

/// Any of the five RS-XLG.24 cores by its JS name; `None` for another name
pub fn call(name: &str, input: &Value) -> Option<Out> {
    Some(match name {
        "ripplePreview" => ripple_preview(input),
        "writebackDiff" => writeback_diff(input),
        "revisionCompare" => revision_compare(input),
        "traceNtp" => crate::ntp::trace_ntp(input),
        "ntpDependents" => crate::ntp::ntp_dependents(input),
        _ => return None,
    })
}
