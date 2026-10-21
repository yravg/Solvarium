//! Downtime by cause across vessels = `app/src/analysis/xlg/fieldDowntime.js` (`mapCause`, `downtimeEvents`, `downtimeSummary`,
//! `DEFAULT_CAUSES`). One event per row; cause -> canonical cause by the cause list, the alias map, a listed cause with a detail, then
//! keywords. Copies of one summary sheet are read once per vessel. "Agreed" comes from the row, never decided here.
//! Limit: the per-day rows are sorted by their date text; two or more days with a date that is not text are refused
//! ([`FieldError::Unsortable`]), where the JS order would depend on the engine's sort.

use std::collections::HashMap;

use serde_json::{Map, Value, json};

use crate::util::{h2, r1, span};
use crate::{FieldError, cmp_js, js_eq, js_str, num, or_str, put, text, to_number, truthy};

/// The default cause list and aliases (`DEFAULT_CAUSES`)
pub fn default_causes() -> Value {
    let list: Vec<Value> = [
        ("WEATHER", "Weather"),
        ("STAND BY - CPY", "Weather"),
        ("OPERATOR STANDBY", "Operator"),
        ("STAND BY - CTR", "Contractor"),
        ("EQUIPMENT", "Equipment"),
        ("BREAKDOWN ROV", "Equipment"),
        ("TENSIONER", "Equipment"),
        ("WELDING REPAIR", "Contractor"),
        ("ANCHOR HANDLING", "Contractor"),
    ]
    .iter()
    .map(|(cause, group)| json!({ "cause": cause, "group": group }))
    .collect();
    json!({ "list": list, "aliases": { "OPR B": "OPERATOR STANDBY", "OPERATOR B": "OPERATOR STANDBY", "STANDBY - CPY": "STAND BY - CPY" } })
}

/// `String(s == null ? '' : s)` with runs of white space as one space, trimmed, upper case
fn norm(v: Option<&Value>) -> String {
    text(v)
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_uppercase()
}

fn word_byte(c: u8) -> bool {
    c.is_ascii_alphanumeric() || c == b'_'
}

/// `\bW\b` (JS word boundary: ASCII letters, digits and _)
fn has_word(s: &str, w: &str) -> bool {
    let b = s.as_bytes();
    s.match_indices(w).any(|(i, _)| {
        let before = i
            .checked_sub(1)
            .and_then(|k| b.get(k))
            .is_none_or(|c| !word_byte(*c));
        let after = b.get(i + w.len()).is_none_or(|c| !word_byte(*c));
        before && after
    })
}

fn any_of(s: &str, words: &[&str]) -> bool {
    words.iter().any(|w| s.contains(w))
}

/// The keyword groups of an unlisted cause (`KEYWORDS`, tried in order)
fn keyword_group(n: &str) -> Option<&'static str> {
    if any_of(n, &["WEATHER", "SWELL"]) || has_word(n, "WOW") || has_word(n, "HS") {
        return Some("Weather");
    }
    // STAND ?BY.*(CPY|COMPANY|OPERATOR|CLIENT)|OPERATOR|PERMIT
    let standby = ["STAND BY", "STANDBY"].iter().any(|k| {
        n.match_indices(k).any(|(i, _)| {
            n.get(i + k.len()..)
                .is_some_and(|rest| any_of(rest, &["CPY", "COMPANY", "OPERATOR", "CLIENT"]))
        })
    });
    if standby || any_of(n, &["OPERATOR", "PERMIT"]) {
        return Some("Operator");
    }
    if any_of(
        n,
        &[
            "BREAKDOWN",
            "EQUIPMENT",
            "TENSIONER",
            "CRANE",
            "WINCH",
            "FAULT",
        ],
    ) || has_word(n, "ROV")
    {
        return Some("Equipment");
    }
    None
}

/// Raw cause -> `{ cause, group, unlisted }` (plus `parent` for a listed cause with a detail)
pub fn map_cause(raw: Option<&Value>, causes: &Value) -> Value {
    let n = norm(raw);
    // the JS Map: a later entry with the same name replaces the value and keeps the place
    let mut by_name: Vec<(String, &Value)> = Vec::new();
    for c in causes
        .get("list")
        .and_then(Value::as_array)
        .map_or(&[][..], Vec::as_slice)
    {
        let k = norm(c.get("cause"));
        match by_name.iter_mut().find(|(x, _)| *x == k) {
            Some(e) => e.1 = c,
            None => by_name.push((k, c)),
        }
    }
    let find = |k: &str| by_name.iter().find(|(x, _)| x == k).map(|e| e.1);
    let alias = norm(causes.get("aliases").and_then(|a| a.get(&n)));
    if let Some(hit) = find(&n).or_else(|| find(&alias)) {
        let mut m = Map::new();
        put(&mut m, "cause", hit.get("cause"));
        put(&mut m, "group", hit.get("group"));
        m.insert("unlisted".into(), false.into());
        return Value::Object(m);
    }
    let mut pre: Vec<&(String, &Value)> = by_name
        .iter()
        .filter(|(k, _)| n.starts_with(&format!("{k} ")))
        .collect();
    pre.sort_by_key(|e| std::cmp::Reverse(e.0.encode_utf16().count()));
    let mut m = Map::new();
    m.insert("cause".into(), Value::String(n.clone()));
    if let Some((_, c)) = pre.first() {
        put(&mut m, "group", c.get("group"));
        m.insert("unlisted".into(), true.into());
        put(&mut m, "parent", c.get("cause"));
        return Value::Object(m);
    }
    m.insert(
        "group".into(),
        keyword_group(&n).unwrap_or("Contractor").into(),
    );
    m.insert("unlisted".into(), true.into());
    Value::Object(m)
}

/// `'DOWNTIME (2)'` -> `'DOWNTIME'`: a trailing `(digits)` and the space around it dropped, trimmed, upper case
fn stem(sheet: &str) -> String {
    let t = sheet.trim_end();
    let base = t
        .strip_suffix(')')
        .and_then(|inner| {
            let k = inner.bytes().rev().take_while(u8::is_ascii_digit).count();
            (k > 0).then(|| inner.get(..inner.len() - k)).flatten()
        })
        .and_then(|s| s.strip_suffix('('))
        .unwrap_or(sheet);
    base.trim().to_uppercase()
}

fn flag_y(v: Option<&Value>) -> bool {
    matches!(v, Some(Value::Bool(true)))
        || ["y", "yes", "1", "true"].contains(&text(v).trim().to_lowercase().as_str())
}

fn weather_flag(v: Option<&Value>) -> &'static str {
    let t = text(v).trim().to_lowercase();
    if t.is_empty() {
        return "open";
    }
    let bounded = |w: &str| {
        t.strip_prefix(w)
            .is_some_and(|r| r.bytes().next().is_none_or(|c| !word_byte(c)))
    };
    if t.starts_with("not") || t.starts_with("disagree") || bounded("n") || bounded("no") {
        return "not agreed";
    }
    if ["agreed", "y", "yes", "a"].contains(&t.as_str()) {
        "agreed"
    } else {
        "open"
    }
}

fn account(group: Option<&Value>) -> Option<&'static str> {
    match group.and_then(Value::as_str) {
        Some("Weather" | "Operator") => Some("Operator"),
        Some("Contractor" | "Equipment") => Some("Contractor"),
        _ => None,
    }
}

/// `downtimeEvents(rows, { causes })` -> `{ events, droppedSheets, problems, spellings, unlisted }`
///
/// # Errors
/// None today; the `Result` keeps the shape of the other cores.
pub fn downtime_events(rows: &[Value], causes: &Value) -> Result<Value, FieldError> {
    let vk = |r: &Value| js_str(r.get("vessel")) + "|" + &stem(&js_str(r.get("sheet")));
    let mut keep: HashMap<String, String> = HashMap::new();
    for r in rows.iter().filter(|r| truthy(r.get("sheet"))) {
        let (k, s) = (vk(r), js_str(r.get("sheet")));
        if keep.get(&k).is_none_or(|cur| cmp_js(&s, cur).is_lt()) {
            keep.insert(k, s);
        }
    }
    let (mut events, mut dropped, mut problems) = (Vec::new(), Vec::<String>::new(), Vec::new());
    let (mut spell, mut unlisted) = (Vec::<(String, Value)>::new(), Vec::<String>::new());
    for r in rows {
        if truthy(r.get("sheet")) && keep.get(&vk(r)) != Some(&js_str(r.get("sheet"))) {
            let d = js_str(r.get("vessel")) + " " + &js_str(r.get("sheet"));
            if !dropped.contains(&d) {
                dropped.push(d);
            }
            continue;
        }
        let Some(min) = span(&text(r.get("from")), &text(r.get("to"))) else {
            let mut p = Map::new();
            put(&mut p, "source", r.get("source"));
            p.insert("reason".into(), "time".into());
            problems.push(Value::Object(p));
            continue;
        };
        let m = map_cause(r.get("cause"), causes);
        let reported = js_str(r.get("cause"));
        let is_unlisted = m.get("unlisted") == Some(&Value::Bool(true));
        let cause = m.get("cause").cloned().unwrap_or(Value::Null);
        if cause.as_str() != Some(reported.as_str()) && !is_unlisted {
            match spell.iter_mut().find(|(k, _)| *k == reported) {
                Some(e) => e.1 = cause.clone(),
                None => spell.push((reported.clone(), cause.clone())),
            }
        }
        if let Some(c) = cause.as_str().filter(|_| is_unlisted)
            && !unlisted.iter().any(|u| u == c)
        {
            unlisted.push(c.to_owned());
        }
        let group = m.get("group");
        let is_weather = group.and_then(Value::as_str) == Some("Weather");
        let mut e = Map::new();
        put(&mut e, "vessel", r.get("vessel"));
        put(&mut e, "date", r.get("date"));
        put(&mut e, "from", r.get("from"));
        put(&mut e, "to", r.get("to"));
        e.insert("min".into(), min.into());
        e.insert("hours".into(), num(h2(min as f64)));
        e.insert("reported".into(), reported.into());
        e.insert("cause".into(), cause);
        put(&mut e, "group", group);
        if let Some(a) = account(group) {
            e.insert("account".into(), a.into());
        }
        e.insert("critical".into(), flag_y(r.get("critical")).into());
        e.insert(
            "weather".into(),
            if is_weather {
                weather_flag(r.get("weather")).into()
            } else {
                Value::Null
            },
        );
        e.insert("platform".into(), or_str(r.get("platform"), ""));
        e.insert("source".into(), or_str(r.get("source"), ""));
        e.insert("response".into(), or_str(r.get("response"), ""));
        e.insert("unlisted".into(), is_unlisted.into());
        events.push(Value::Object(e));
    }
    Ok(json!({
        "events": events,
        "droppedSheets": dropped,
        "problems": problems,
        "spellings": spell.into_iter().map(|(raw, cause)| json!({ "raw": raw, "cause": cause })).collect::<Vec<_>>(),
        "unlisted": unlisted,
    }))
}

fn is(e: &Value, k: &str, v: &str) -> bool {
    e.get(k).and_then(Value::as_str) == Some(v)
}

/// The events of one vessel
fn of_vessel<'a>(
    events: &'a [Value],
    v: Option<&'a Value>,
) -> impl Iterator<Item = &'a Value> + Clone {
    events.iter().filter(move |e| js_eq(e.get("vessel"), v))
}

fn sum<'a>(list: impl Iterator<Item = &'a Value>) -> f64 {
    list.fold(0.0, |a, e| a + to_number(e.get("min")))
}

/// `downtimeSummary(events, { calendar, reported })` -> `{ campaigns, perDay, claims, balance }`
///
/// # Errors
/// [`FieldError::Unsortable`] when a vessel has two or more days and one date is not text.
pub fn downtime_summary(
    events: &[Value],
    calendar: Option<&Value>,
    reported: Option<&Value>,
) -> Result<Value, FieldError> {
    let mut vessels: Vec<Option<&Value>> = Vec::new();
    for e in events {
        let v = e.get("vessel");
        if !vessels.iter().any(|x| js_eq(*x, v)) {
            vessels.push(v);
        }
    }
    let of = |v| of_vessel(events, v);
    let key = |m: Option<&Value>, v: Option<&Value>| m.and_then(|m| m.get(js_str(v))).cloned();
    let (mut campaigns, mut per_day, mut claims, mut balance) =
        (Vec::new(), Map::new(), Vec::new(), Vec::new());
    for &v in &vessels {
        let down = sum(of(v));
        let wx = || of(v).filter(|e| is(e, "group", "Weather"));
        let wx_sum = sum(wx());
        let cal = key(calendar, v)
            .filter(|c| truthy(Some(c)))
            .unwrap_or_else(|| 0.into());
        let calf = to_number(Some(&cal));
        let mut c = Map::new();
        put(&mut c, "vessel", v);
        c.insert("events".into(), of(v).count().into());
        c.insert("calendarH".into(), cal.clone());
        c.insert("downH".into(), num(h2(down)));
        c.insert(
            "pctCal".into(),
            if truthy(Some(&cal)) {
                num(r1(down / 60.0 / calf * 100.0))
            } else {
                Value::Null
            },
        );
        c.insert("weatherH".into(), num(h2(wx_sum)));
        c.insert(
            "pctWeather".into(),
            if down != 0.0 && !down.is_nan() {
                num(r1(wx_sum / down * 100.0))
            } else {
                Value::Null
            },
        );
        c.insert(
            "byAccount".into(),
            json!({
                "wxAgreed": num(h2(sum(wx().filter(|e| is(e, "weather", "agreed"))))),
                "wxOpen": num(h2(sum(wx().filter(|e| !is(e, "weather", "agreed"))))),
                "operator": num(h2(sum(of(v).filter(|e| is(e, "group", "Operator"))))),
                "contractor": num(h2(sum(of(v).filter(|e| is(e, "group", "Contractor"))))),
                "equipment": num(h2(sum(of(v).filter(|e| is(e, "group", "Equipment"))))),
            }),
        );
        c.insert(
            "criticalH".into(),
            num(h2(sum(of(v).filter(|e| truthy(e.get("critical")))))),
        );
        c.insert(
            "nonCriticalH".into(),
            num(h2(sum(of(v).filter(|e| !truthy(e.get("critical")))))),
        );
        campaigns.push(Value::Object(c));

        let mut days: Vec<(Option<&Value>, f64, f64)> = Vec::new();
        for e in of(v) {
            let d = e.get("date");
            let i = days.iter().position(|x| js_eq(x.0, d)).unwrap_or_else(|| {
                days.push((d, 0.0, 0.0));
                days.len() - 1
            });
            if let Some(x) = days.get_mut(i) {
                if truthy(e.get("critical")) {
                    x.1 += to_number(e.get("min"));
                } else {
                    x.2 += to_number(e.get("min"));
                }
            }
        }
        if days.len() > 1 && days.iter().any(|d| !matches!(d.0, Some(Value::String(_)))) {
            return Err(FieldError::Unsortable("date"));
        }
        days.sort_by(|a, b| cmp_js(&js_str(a.0), &js_str(b.0)));
        let rows: Vec<Value> = days
            .iter()
            .map(|(d, cr, nc)| {
                let mut m = Map::new();
                put(&mut m, "date", *d);
                m.insert("critical".into(), num(h2(*cr)));
                m.insert("nonCritical".into(), num(h2(*nc)));
                Value::Object(m)
            })
            .collect();
        per_day.insert(js_str(v), Value::Array(rows));

        let claimable = sum(of(v).filter(|e| {
            (is(e, "group", "Weather") && is(e, "weather", "agreed")) || is(e, "group", "Operator")
        }));
        let not_agreed: Vec<&Value> = of(v).filter(|e| is(e, "weather", "not agreed")).collect();
        let open: Vec<&Value> = of(v).filter(|e| is(e, "weather", "open")).collect();
        let (na, op) = (sum(not_agreed.iter().copied()), sum(open.iter().copied()));
        let resolve: Vec<Value> = not_agreed
            .iter()
            .chain(&open)
            .map(|e| {
                let mut m = Map::new();
                for k in [
                    "date", "from", "to", "hours", "weather", "source", "response",
                ] {
                    put(&mut m, k, e.get(k));
                }
                Value::Object(m)
            })
            .collect();
        let mut cl = Map::new();
        put(&mut cl, "vessel", v);
        cl.insert("claimable".into(), num(h2(claimable)));
        cl.insert("days".into(), num(r1(claimable / 60.0 / 24.0)));
        cl.insert("notAgreed".into(), num(h2(na)));
        cl.insert("open".into(), num(h2(op)));
        cl.insert("toResolve".into(), num(h2(na + op)));
        cl.insert("resolve".into(), Value::Array(resolve));
        claims.push(Value::Object(cl));

        let s = h2(down);
        let rep = key(reported, v).filter(|r| !r.is_null());
        let mut b = Map::new();
        put(&mut b, "vessel", v);
        b.insert("sum".into(), num(s));
        b.insert("reported".into(), rep.clone().unwrap_or(Value::Null));
        b.insert(
            "ok".into(),
            rep.as_ref()
                .is_none_or(|r| (to_number(Some(r)) - s).abs() < 0.005)
                .into(),
        );
        balance.push(Value::Object(b));
    }
    Ok(json!({ "campaigns": campaigns, "perDay": per_day, "claims": claims, "balance": balance }))
}
