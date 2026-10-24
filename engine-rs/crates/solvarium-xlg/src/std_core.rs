//! Report standard v1.0, the DPR core (RS-XLG.19): `app/src/analysis/xlg/stdCore.js` (`coreCheck`, `coreCoverage`, `ledger`,
//! `reportDay`, `fileName`, `parseFileName`, `issue`, `sign`, `toDate`, `parseCode`, `classRollup`, `rowMin`, `opMinutes`,
//! `dayCheck`, `pickSource`), with the day / clock helpers of `fieldUtil.js` and `fieldPob.js` `isIdentity` it uses.
//! Same JSON in and out, same refusal values and error texts; golden-tested against the JS (`golden/xlg-std.json`).
//! [`call`] runs any report standard function (this module, [`crate::std_dsv`], [`crate::std_hlv`], [`crate::std_plv`],
//! [`crate::std_mom`]) by its JS name with one object of named arguments. Not ported: `fieldPob.js` `pobRoster` (row 11's
//! reader, so `readPob` stays in JS).

use serde_json::{Map, Value, json};

use crate::{std_dsv, std_hlv, std_mom, std_plv, std_reports as rp};

// ---- JS value helpers -------------------------------------------------------------------------------------------------

/// JS `Math.round`
pub(crate) fn round(x: f64) -> f64 {
    (x + 0.5).floor()
}

/// a JSON number as `JSON.stringify` writes it: integral values as integers, NaN / infinity as `null`
pub(crate) fn num(x: f64) -> Value {
    if !x.is_finite() {
        Value::Null
    } else if x.fract() == 0.0 && x.abs() < 9e15 {
        #[allow(clippy::cast_possible_truncation, reason = "integral and below 2^53")]
        let i = x as i64;
        json!(i)
    } else {
        json!(x)
    }
}

/// JS `String(n)` for the numbers these cores print
pub(crate) fn num_str(n: f64) -> String {
    if n == 0.0 {
        "0".into()
    } else if n.is_nan() {
        "NaN".into()
    } else if n.is_infinite() {
        if n > 0.0 { "Infinity" } else { "-Infinity" }.into()
    } else {
        format!("{n}")
    }
}

/// JS `String(v)`; `None` is undefined
pub(crate) fn js_str(v: Option<&Value>) -> String {
    match v {
        None => "undefined".into(),
        Some(Value::Null) => "null".into(),
        Some(Value::String(s)) => s.clone(),
        Some(Value::Number(n)) => num_str(n.as_f64().unwrap_or(f64::NAN)),
        Some(Value::Bool(b)) => b.to_string(),
        Some(Value::Array(a)) => a
            .iter()
            .map(|x| {
                if x.is_null() {
                    String::new()
                } else {
                    js_str(Some(x))
                }
            })
            .collect::<Vec<_>>()
            .join(","),
        Some(Value::Object(_)) => "[object Object]".into(),
    }
}

/// JS `String(v == null ? '' : v)`
pub(crate) fn text(v: Option<&Value>) -> String {
    match v {
        None | Some(Value::Null) => String::new(),
        _ => js_str(v),
    }
}

/// JS truthiness
pub(crate) fn truthy(v: Option<&Value>) -> bool {
    match v {
        None | Some(Value::Null) => false,
        Some(Value::Bool(b)) => *b,
        Some(Value::Number(n)) => n.as_f64().is_some_and(|x| x != 0.0 && !x.is_nan()),
        Some(Value::String(s)) => !s.is_empty(),
        Some(_) => true,
    }
}

/// JS number coercion in arithmetic (`undefined` is NaN, `null` is 0)
pub(crate) fn f(v: Option<&Value>) -> f64 {
    match v {
        None => f64::NAN,
        Some(Value::Null) => 0.0,
        Some(Value::Bool(b)) => f64::from(u8::from(*b)),
        Some(Value::Number(n)) => n.as_f64().unwrap_or(f64::NAN),
        Some(Value::String(s)) => {
            let t = s.trim();
            if t.is_empty() {
                0.0
            } else if t
                .bytes()
                .any(|c| c.is_ascii_alphabetic() && c != b'e' && c != b'E')
            {
                f64::NAN
            } else {
                t.parse().unwrap_or(f64::NAN)
            }
        }
        Some(_) => f64::NAN,
    }
}

/// JS `v || 0`
pub(crate) fn or0(v: Option<&Value>) -> f64 {
    if truthy(v) { f(v) } else { 0.0 }
}

/// JS `v || fallback` for a value that is copied
pub(crate) fn or_val(v: Option<&Value>, fallback: Value) -> Value {
    match v {
        Some(x) if truthy(Some(x)) => x.clone(),
        _ => fallback,
    }
}

/// an array argument, empty when it is missing (the JS `= []` default)
pub(crate) fn arr(v: Option<&Value>) -> &[Value] {
    v.and_then(Value::as_array).map_or(&[], Vec::as_slice)
}

/// `{ key: v }` the way an object literal holds it: an undefined value leaves the key out
pub(crate) fn put(m: &mut Map<String, Value>, k: &str, v: Option<&Value>) {
    if let Some(v) = v {
        m.insert(k.into(), v.clone());
    }
}

/// JS `a === b` on the plain values these cores compare (`None` is undefined)
pub(crate) fn same(a: Option<&Value>, b: Option<&Value>) -> bool {
    match (a, b) {
        (None, None) => true,
        (Some(Value::Number(x)), Some(Value::Number(y))) => x.as_f64() == y.as_f64(),
        (Some(Value::Object(_) | Value::Array(_)), _)
        | (_, Some(Value::Object(_) | Value::Array(_))) => false,
        (Some(x), Some(y)) => x == y,
        _ => false,
    }
}

pub(crate) fn refuse(reason: &str) -> Value {
    json!({ "ok": false, "reason": reason })
}

/// hours to 2 decimals, as the books print them
pub(crate) fn h2(min: f64) -> f64 {
    round(min / 60.0 * 100.0) / 100.0
}

// ---- days and clocks (fieldUtil.js) -----------------------------------------------------------------------------------

fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let doy = (153 * ((m + 9) % 12) + 2) / 5 + d - 1;
    era * 146_097 + yoe * 365 + yoe / 4 - yoe / 100 + doy - 719_468
}

fn civil_from_days(z: i64) -> (i64, i64, i64) {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    (yoe + era * 400 + i64::from(m <= 2), m, d)
}

fn digits(s: &str) -> Option<i64> {
    (!s.is_empty() && s.bytes().all(|c| c.is_ascii_digit()))
        .then(|| s.parse().ok())
        .flatten()
}

/// `dayNo`: 'YYYY-MM-DD' to days since 1970-01-01; Err `not a date: ...` on anything else (years below 100 too, as `Date.UTC`)
pub(crate) fn day_no(v: Option<&Value>) -> Result<i64, String> {
    let s = js_str(v);
    let bad = || format!("not a date: {s}");
    let b = s.as_bytes();
    if b.len() != 10 || b.get(4) != Some(&b'-') || b.get(7) != Some(&b'-') {
        return Err(bad());
    }
    let (y, m, d) = (digits(&s[..4]), digits(&s[5..7]), digits(&s[8..]));
    let (Some(y), Some(m), Some(d)) = (y, m, d) else {
        return Err(bad());
    };
    let n = days_from_civil(y, m, d);
    if y < 100 || !(1..=12).contains(&m) || civil_from_days(n) != (y, m, d) {
        return Err(bad());
    }
    Ok(n)
}

pub(crate) fn day_str(s: &str) -> Result<i64, String> {
    day_no(Some(&Value::String(s.into())))
}

/// `isoOf`: days since 1970-01-01 to 'YYYY-MM-DD'
pub(crate) fn iso_of(n: i64) -> String {
    let (y, m, d) = civil_from_days(n);
    format!("{y:04}-{m:02}-{d:02}")
}

/// `clock`: 'hh:mm' (or 'hh.mm', 00:00..24:00) to minutes, else None
pub(crate) fn clock(v: Option<&Value>) -> Option<f64> {
    let s = text(v);
    let t = s.trim();
    let sep = t.find([':', '.'])?;
    let (h, m) = (&t[..sep], &t[sep + 1..]);
    if h.is_empty() || h.len() > 2 || m.len() != 2 {
        return None;
    }
    let (h, m) = (digits(h)?, digits(m)?);
    let v = h * 60 + m;
    #[allow(clippy::cast_precision_loss, reason = "below 6,000")]
    (m < 60 && v <= 1440).then_some(v as f64)
}

/// `span`: minutes between two clocks; a 'to' at or before 'from' runs past midnight
pub(crate) fn span(from: Option<&Value>, to: Option<&Value>) -> Option<f64> {
    let (a, b) = (clock(from)?, clock(to)?);
    Some(if b > a { b - a } else { b + 1440.0 - a })
}

#[allow(clippy::cast_precision_loss, reason = "day numbers are far below 2^53")]
pub(crate) fn moment(day: i64, min: f64) -> f64 {
    day as f64 * 1440.0 + min
}

/// `momentIso`: minutes since 1970 to 'YYYY-MM-DD hh:mm'
pub(crate) fn moment_iso(t: f64) -> String {
    let d = (t / 1440.0).floor();
    let m = t - d * 1440.0;
    #[allow(clippy::cast_possible_truncation, reason = "whole days and minutes")]
    let (d, h, mm) = (d as i64, (m / 60.0).floor() as i64, (m % 60.0) as i64);
    format!("{} {h:02}:{mm:02}", iso_of(d))
}

const MON: [&str; 12] = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/// `dm`: '12 Feb' for an ISO day
fn dm(iso: &str) -> String {
    let m = iso.get(5..7).and_then(digits).unwrap_or(0);
    let mon = usize::try_from(m - 1)
        .ok()
        .and_then(|i| MON.get(i))
        .copied()
        .unwrap_or("Undefined");
    format!("{} {mon}", iso.get(8..10).unwrap_or(""))
}

/// `atMoment`: 'YYYY-MM-DD hh:mm' (or 'T', or a bare day = 00:00) to minutes since 1970, else None
pub(crate) fn at_moment(v: Option<&Value>) -> Option<f64> {
    let s = text(v);
    let s = s.trim();
    let day = s.get(..10)?;
    let b = day.as_bytes();
    if b.len() != 10
        || b.get(4) != Some(&b'-')
        || b.get(7) != Some(&b'-')
        || ![&day[..4], &day[5..7], &day[8..]]
            .iter()
            .all(|p| digits(p).is_some())
    {
        return None;
    }
    let rest = &s[10..];
    let c = if rest.is_empty() {
        0.0
    } else {
        let t = rest.strip_prefix([' ', 'T'])?;
        let colon = t.find(':')?;
        let (h, m) = (&t[..colon], &t[colon + 1..]);
        if h.is_empty() || h.len() > 2 || m.len() != 2 || digits(h).is_none() || digits(m).is_none()
        {
            return None;
        }
        clock(Some(&Value::String(t.into())))?
    };
    day_str(day).ok().map(|d| moment(d, c))
}

// ---- identity columns (fieldPob.js IDENTITY) ---------------------------------------------------------------------------

/// every expansion of the `IDENTITY` alternatives
const IDENTITY: [&str; 37] = [
    "names",
    "name",
    "nama",
    "surname",
    "given",
    "first name",
    "last name",
    "passport",
    "paspor",
    "birth",
    "dob",
    "lahir",
    "nric",
    "ic no",
    "icno",
    "id no",
    "idno",
    "id number",
    "idnumber",
    "id card",
    "idcard",
    "id expiry",
    "idexpiry",
    "id exp",
    "idexp",
    "national id",
    "personnel id",
    "employee id",
    "staff no",
    "medical detail",
    "medical condition",
    "medical history",
    "phone",
    "mobile",
    "e-mail",
    "email",
    "address",
];

fn word(c: u8) -> bool {
    c.is_ascii_alphanumeric() || c == b'_'
}

/// `isIdentity`: a column or field name that holds personal data (a name, ID or passport number, birth date, contact detail)
pub(crate) fn is_identity(v: Option<&Value>) -> bool {
    let s = text(v).to_ascii_lowercase();
    let b = s.as_bytes();
    (0..b.len()).any(|i| {
        (i == 0 || b.get(i - 1).is_some_and(|c| !word(*c)))
            && IDENTITY.iter().any(|w| {
                b.get(i..).is_some_and(|t| t.starts_with(w.as_bytes()))
                    && b.get(i + w.len()).is_none_or(|c| !word(*c))
            })
    })
}

// ---- the DPR core ----------------------------------------------------------------------------------------------------

const SECTIONS: usize = 14;

/// `coreCheck(fields)`: every field once, each with a class A / B / C and a section 0-13, no identity field, every section used
pub fn core_check(fields: &Value) -> Value {
    let fields = arr(Some(fields));
    let (mut seen, mut duplicates, mut no_class, mut identity, mut used) =
        (vec![], vec![], vec![], vec![], vec![]);
    let mut by = [0u32; 3];
    for x in fields {
        let key = x.get("key").cloned().unwrap_or(Value::Null);
        if seen.contains(&key) {
            duplicates.push(key.clone());
        }
        seen.push(key.clone());
        match x.get("ex").and_then(Value::as_str) {
            Some("A") => by[0] += 1,
            Some("B") => by[1] += 1,
            Some("C") => by[2] += 1,
            _ => no_class.push(key.clone()),
        }
        if is_identity(x.get("field")) || is_identity(x.get("key")) {
            identity.push(key);
        }
        used.push(f(x.get("sec")));
    }
    #[allow(clippy::cast_precision_loss, reason = "section numbers")]
    let empty: Vec<usize> = (0..SECTIONS)
        .filter(|i| !used.contains(&(*i as f64)))
        .collect();
    let ok =
        duplicates.is_empty() && no_class.is_empty() && identity.is_empty() && empty.is_empty();
    json!({ "fields": fields.len(), "sections": SECTIONS, "byClass": { "A": by[0], "B": by[1], "C": by[2] }, "duplicates": duplicates,
        "noClass": no_class, "identity": identity, "emptySections": empty, "ok": ok })
}

/// key and record path of the 33 `CORE_FIELDS`
const CORE_AT: [(&str, &str); 33] = [
    ("no", "header.no"),
    ("cutoff", "header.cutoff"),
    ("rev", "header.rev"),
    ("vessel", "header.type"),
    ("mode", "header.mode"),
    ("depth", "header.depth"),
    ("slots", "weather.slots.at"),
    ("position", "weather.slots.lat"),
    ("wind", "weather.slots.wind"),
    ("sea", "weather.slots.hs"),
    ("limits", "weather.limits.op"),
    ("counters", "hse.counters"),
    ("ltiFree", "hse.ltiFree"),
    ("inductions", "hse.inductions"),
    ("sorc", "hse.sorc"),
    ("drills", "hse.drills"),
    ("manhours", "hse.manhours"),
    ("fromTo", "log.from"),
    ("stream", "log.stream"),
    ("code", "log.code"),
    ("activity", "log.activity"),
    ("party", "log.party"),
    ("progress", "progress"),
    ("profile", "profile"),
    ("downtime", "downtime"),
    ("consumables", "consumables"),
    ("endurance", "endurance"),
    ("spread", "spread"),
    ("pob", "pob.count"),
    ("movement", "movement.in"),
    ("lookahead", "lookahead.h24"),
    ("concerns", "concerns"),
    ("signoff", "signoff"),
];

/// the value at a dotted path; a list on the way is read at its first item
fn at<'a>(obj: &'a Value, path: &str) -> Option<&'a Value> {
    let mut v = Some(obj);
    for k in path.split('.') {
        if let Some(Value::Array(a)) = v {
            v = a.first();
        }
        v = match v {
            Some(o @ Value::Object(_)) => o.get(k),
            Some(Value::Array(_)) => None,
            _ => return None,
        };
    }
    v
}

/// `coreCoverage(record)`: the core fields a DPR record leaves empty (an empty list counts as empty)
pub fn core_coverage(record: &Value) -> Value {
    let missing: Vec<&str> = CORE_AT
        .iter()
        .filter(|(_, p)| match at(record, p) {
            None | Some(Value::Null) => true,
            Some(Value::String(s)) => s.is_empty(),
            Some(Value::Array(a)) => a.is_empty(),
            Some(_) => false,
        })
        .map(|(k, _)| *k)
        .collect();
    json!({ "ok": missing.is_empty(), "missing": missing })
}

fn r1(x: f64) -> f64 {
    round(x * 10.0) / 10.0
}

/// `ledger(l)`: opening + received - transferred - used = ROB (m3); cover = ROB / the average of last7 (days, 0.1), null without use
pub fn ledger(l: &Value) -> Value {
    let g = |k: &str| match l.get(k) {
        None => 0.0,
        v => f(v),
    };
    let (opening, received, transferred, used) =
        (g("opening"), g("received"), g("transferred"), g("used"));
    let rob = opening + received - transferred - used;
    let last7 = arr(l.get("last7"));
    let sum = last7.iter().fold(0.0, |a, b| a + f(Some(b)));
    #[allow(clippy::cast_precision_loss, reason = "a short list")]
    let cover = if sum > 0.0 {
        num(r1(rob * last7.len() as f64 / sum))
    } else {
        Value::Null
    };
    json!({ "opening": num(opening), "received": num(received), "transferred": num(transferred), "used": num(used), "rob": num(rob), "cover": cover })
}

/// `reportDay(cutoffIso, at = '06:00')`: the report day that ends at the cut-off, issue by 12:00, Operator sign by 18:00 the next day
///
/// # Errors
/// `not a date: ...` when the cut-off day is not an ISO day.
pub fn report_day(cutoff: Option<&Value>, at_clock: Option<&Value>) -> Result<Value, String> {
    let c = match at_clock {
        None => Some(360.0),
        v => clock(v),
    };
    let Some(c) = c else {
        return Ok(refuse("bad cut-off clock"));
    };
    let day = day_no(cutoff)?;
    let end = moment(day, c);
    let start = end - 1440.0;
    let lab = |t: f64| {
        let s = moment_iso(t);
        format!("{} {}", dm(&s[..10]), &s[11..])
    };
    Ok(
        json!({ "ok": true, "from": moment_iso(start), "to": moment_iso(end), "label": format!("{} - {}", lab(start), lab(end)),
        "issueBy": moment_iso(moment(day, 720.0)), "signBy": moment_iso(moment(day + 1, 1080.0)) }),
    )
}

fn yymmdd(iso: &str) -> String {
    [iso.get(2..4), iso.get(5..7), iso.get(8..10)]
        .iter()
        .map(|p| p.unwrap_or(""))
        .collect()
}

/// `fileName({ prj, vessel, doc, cutoff, rev = 0, ext })`: `<PRJ>-<TYPE>_<Name>_<DOC>_<YYMMDD>_R<n>.<ext>`
pub fn file_name(p: &Value) -> String {
    let vessel = js_str(p.get("vessel"))
        .split_whitespace()
        .collect::<Vec<_>>()
        .join("_");
    let rev = p.get("rev").map_or_else(|| "0".into(), |r| js_str(Some(r)));
    format!(
        "{}-{vessel}_{}_{}_R{rev}.{}",
        js_str(p.get("prj")),
        js_str(p.get("doc")),
        yymmdd(&js_str(p.get("cutoff"))),
        js_str(p.get("ext"))
    )
}

fn any_at(b: &[u8], m: impl Fn(&[u8]) -> bool) -> bool {
    (0..b.len()).any(|i| b.get(i..).is_some_and(&m))
}

fn run_of(b: &[u8], p: fn(&u8) -> bool) -> usize {
    b.iter().take_while(|c| p(c)).count()
}

/// the `REFUSED` patterns: a browser copy '(2)', '_signed', '_REV2', initials after the revision
fn refused_name(s: &str) -> Option<&'static str> {
    let b = s.as_bytes();
    let low = s.to_ascii_lowercase();
    let l = low.as_bytes();
    let tail = |t: &[u8], n: usize| t.get(n..).unwrap_or(&[]).to_vec();
    if any_at(b, |t| {
        t.first() == Some(&b'(') && {
            let n = run_of(&tail(t, 1), u8::is_ascii_digit);
            n > 0 && t.get(1 + n) == Some(&b')')
        }
    }) {
        return Some("browser copy");
    }
    if any_at(l, |t| {
        t.starts_with(b"_signed") && t.get(7).is_none_or(|c| !word(*c))
    }) {
        return Some("signed suffix");
    }
    if any_at(l, |t| {
        t.starts_with(b"_rev") && t.get(4).is_some_and(u8::is_ascii_digit)
    }) {
        return Some("REV suffix");
    }
    let initials = |t: &[u8]| {
        t.starts_with(b"_R")
            && (1..=2).any(|nd| {
                run_of(&tail(t, 2), u8::is_ascii_digit) >= nd
                    && t.get(2 + nd) == Some(&b'_')
                    && (2..=3).any(|nl| {
                        run_of(&tail(t, 3 + nd), u8::is_ascii_alphabetic) >= nl
                            && t.get(3 + nd + nl) == Some(&b'.')
                    })
            })
    };
    any_at(b, initials).then_some("initials")
}

/// the `NAME` rule: prj, vessel ('DSV_Petrel'), doc, yymmdd, rev, ext
fn name_rule(s: &str) -> Option<[&str; 6]> {
    let all = |t: &str, p: fn(&u8) -> bool| !t.is_empty() && t.bytes().all(|c| p(&c));
    let (prj, rest) = s.split_once('-')?;
    let pb = prj.as_bytes();
    if pb.len() > 8
        || !pb.first().is_some_and(u8::is_ascii_uppercase)
        || !all(prj, |c| c.is_ascii_uppercase() || c.is_ascii_digit())
    {
        return None;
    }
    if !["DSV_", "HLV_", "PLB_", "PLV_", "CSV_", "AHT_"].contains(&rest.get(..4)?) {
        return None;
    }
    let n = run_of(rest.get(4..)?.as_bytes(), u8::is_ascii_alphabetic);
    if n == 0 {
        return None;
    }
    let vessel = rest.get(..4 + n)?;
    let rest = rest.get(4 + n..)?.strip_prefix('_')?;
    let doc_len = if rest.starts_with("DPR-") || rest.starts_with("MOM-") {
        all(rest.get(4..8)?, u8::is_ascii_digit).then_some(8)?
    } else if rest.starts_with("POB") {
        3
    } else if rest.starts_with("BOOK") || rest.starts_with("2WLA") {
        4
    } else {
        return None;
    };
    let doc = rest.get(..doc_len)?;
    let rest = rest.get(doc_len..)?.strip_prefix('_')?;
    let date = rest.get(..6)?;
    if !all(date, u8::is_ascii_digit) {
        return None;
    }
    let rest = rest.get(6..)?.strip_prefix("_R")?;
    let nd = run_of(rest.as_bytes(), u8::is_ascii_digit);
    if nd == 0 || nd > 2 {
        return None;
    }
    let ext = rest.get(nd..)?.strip_prefix('.')?;
    ["xlsx", "xlsm", "docx", "pdf"]
        .contains(&ext)
        .then(|| [prj, vessel, doc, date, rest.get(..nd).unwrap_or("0"), ext])
}

/// `parseFileName(name)`: `{ ok, prj, vessel, doc, cutoff, rev, ext }` or `{ ok: false, reason }`
pub fn parse_file_name(name: &Value) -> Value {
    let s = text(Some(name));
    if let Some(reason) = refused_name(&s) {
        return refuse(reason);
    }
    let Some([prj, vessel, doc, date, rev, ext]) = name_rule(&s) else {
        return refuse("not the naming rule");
    };
    let cutoff = format!("20{}-{}-{}", &date[..2], &date[2..4], &date[4..]);
    if day_str(&cutoff).is_err() {
        return refuse("bad date");
    }
    json!({ "ok": true, "prj": prj, "vessel": vessel.replacen('_', " ", 1), "doc": doc, "cutoff": cutoff,
        "rev": digits(rev).unwrap_or(0), "ext": ext })
}

/// `issue(revs, next)`: the next revision; R1.. needs a reason and a changed section, earlier revisions become superseded
pub fn issue(revs: &Value, next: &Value) -> Value {
    let revs = arr(Some(revs));
    let sections = next.get("sections").cloned().unwrap_or_else(|| json!({}));
    let Some(last) = revs.last() else {
        return json!({ "ok": true, "revs": [{ "rev": 0, "reason": or_val(next.get("reason"), json!("")), "sections": sections,
            "signed": false, "superseded": false, "changed": [] }] });
    };
    let reason = js_str(Some(&or_val(next.get("reason"), json!(""))));
    if reason.trim().is_empty() {
        return refuse("reason required");
    }
    let empty = Map::new();
    let (a, b) = (
        last.get("sections")
            .and_then(Value::as_object)
            .unwrap_or(&empty),
        sections.as_object().unwrap_or(&empty),
    );
    let mut keys: Vec<&String> = a.keys().collect();
    keys.extend(b.keys().filter(|k| !a.contains_key(*k)));
    let key_num = |k: &String| k.parse::<f64>().unwrap_or(f64::NAN);
    keys.sort_by(|x, y| {
        key_num(x)
            .partial_cmp(&key_num(y))
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    let nul = |v: Option<&Value>| v.cloned().unwrap_or(Value::Null);
    let changed: Vec<Value> = keys
        .iter()
        .filter(|k| !same(Some(&nul(a.get(**k))), Some(&nul(b.get(**k)))))
        .map(|k| num(key_num(k)))
        .collect();
    if changed.is_empty() {
        return refuse("nothing changed");
    }
    let mut out: Vec<Value> = revs
        .iter()
        .map(|r| {
            let mut r = r.clone();
            if let Some(o) = r.as_object_mut() {
                o.insert("superseded".into(), json!(true));
            }
            r
        })
        .collect();
    out.push(json!({ "rev": num(f(last.get("rev")) + 1.0), "reason": reason.trim(), "sections": sections, "signed": false,
        "superseded": false, "changed": changed }));
    json!({ "ok": true, "revs": out })
}

const ROLES: [&str; 3] = ["prepared", "reviewed", "acknowledged"];

/// the role set of a sign-off: the given roles, else `ROLES` (prepared, reviewed, acknowledged)
pub(crate) fn role_list(roles: Option<&Value>) -> Vec<Value> {
    match roles {
        Some(Value::Array(a)) => a.clone(),
        _ => ROLES.iter().map(|r| json!(r)).collect(),
    }
}

/// `sign(rev, sigs, roles = ROLES)`: adds the signatures (a role signed again is replaced); signed when every role of the set
/// signed (digital / wet); a signed revision is locked
pub fn sign(rev: &Value, sigs: &Value, roles: Option<&Value>) -> Value {
    if truthy(rev.get("signed")) {
        return refuse("signed revision is locked");
    }
    let (list, roles) = (arr(Some(sigs)), role_list(roles));
    if list.iter().any(|s| {
        !roles.iter().any(|r| same(Some(r), s.get("role")))
            || !matches!(
                s.get("method").and_then(Value::as_str),
                Some("digital" | "wet")
            )
    }) {
        return refuse("role and method required");
    }
    let signoff: Vec<Value> = arr(rev.get("signoff"))
        .iter()
        .filter(|o| !list.iter().any(|s| same(s.get("role"), o.get("role"))))
        .chain(list)
        .cloned()
        .collect();
    let signed = roles
        .iter()
        .all(|r| signoff.iter().any(|s| same(s.get("role"), Some(r))));
    let mut r = rev.as_object().cloned().unwrap_or_default();
    r.insert("signoff".into(), json!(signoff));
    r.insert("signed".into(), json!(signed));
    json!({ "ok": true, "rev": r })
}

/// `toDate(days, keys)`: today, previous and to date per key from the day records
pub fn to_date(days: &Value, keys: &Value) -> Value {
    let keys: Vec<String> = arr(Some(keys)).iter().map(|k| js_str(Some(k))).collect();
    let mut run = vec![0.0; keys.len()];
    let rows: Vec<Value> = arr(Some(days))
        .iter()
        .map(|d| {
            let mut row = Map::new();
            put(&mut row, "no", d.get("no"));
            for (k, acc) in keys.iter().zip(run.iter_mut()) {
                let today = or0(d.get(k));
                row.insert(k.clone(), json!({ "today": num(today), "previous": num(*acc), "toDate": num(*acc + today) }));
                *acc += today;
            }
            Value::Object(row)
        })
        .collect();
    json!(rows)
}

/// the 6 charter classes, in print order
pub(crate) const CLASSES: [(&str, &str); 6] = [
    ("OP", "Operational"),
    ("WX", "Weather"),
    ("SBO", "Standby (Operator)"),
    ("SBC", "Standby (Contractor)"),
    ("BD", "Breakdown"),
    ("MD", "Mob / Demob"),
];
pub(crate) const DOWNTIME_CLASSES: [&str; 4] = ["WX", "SBO", "SBC", "BD"];

/// `parseCode`: 'OP.TIE.FLANGE' to (class, op, sub); None when the class is not a charter class or a part is missing
pub(crate) fn code_parts(code: Option<&Value>) -> Option<(String, String, String)> {
    let s = text(code);
    let p: Vec<&str> = s.trim().split('.').collect();
    let [c, o, u] = p.as_slice() else { return None };
    let ok = |t: &str, digits_too: bool| {
        !t.is_empty()
            && t.bytes()
                .all(|b| b.is_ascii_uppercase() || (digits_too && b.is_ascii_digit()))
    };
    (ok(c, false) && ok(o, true) && ok(u, true) && CLASSES.iter().any(|(k, _)| k == c))
        .then(|| ((*c).into(), (*o).into(), (*u).into()))
}

/// `parseCode(code)`: `{ cls, op, sub }` or null
pub fn parse_code(code: &Value) -> Value {
    code_parts(Some(code)).map_or(
        Value::Null,
        |(cls, op, sub)| json!({ "cls": cls, "op": op, "sub": sub }),
    )
}

/// `rowMin(r)`: minutes of a log row
///
/// # Errors
/// `bad time <from>-<to>` when a clock is malformed.
pub(crate) fn row_min(r: &Value) -> Result<f64, String> {
    span(r.get("from"), r.get("to"))
        .ok_or_else(|| format!("bad time {}-{}", js_str(r.get("from")), js_str(r.get("to"))))
}

/// class minutes of a log (in `CLASSES` order), the total and the codes outside the tree
pub(crate) fn class_minutes(log: &[Value]) -> Result<([f64; 6], f64, Vec<Value>), String> {
    let (mut min, mut total, mut unknown) = ([0.0; 6], 0.0, vec![]);
    for r in log {
        let m = row_min(r)?;
        match code_parts(r.get("code"))
            .and_then(|(c, _, _)| CLASSES.iter().position(|(k, _)| *k == c))
        {
            Some(i) => {
                if let Some(x) = min.get_mut(i) {
                    *x += m;
                }
                total += m;
            }
            None => unknown.push(r.get("code").cloned().unwrap_or(Value::Null)),
        }
    }
    Ok((min, total, unknown))
}

/// hours of one class of a log (2 decimals)
pub(crate) fn class_hours(log: &[Value], cls: &str) -> Result<f64, String> {
    let (min, _, _) = class_minutes(log)?;
    Ok(CLASSES
        .iter()
        .position(|(k, _)| *k == cls)
        .and_then(|i| min.get(i))
        .map_or(0.0, |m| h2(*m)))
}

/// `classRollup(log)`: hours per class (2 decimals), total, unknown codes
///
/// # Errors
/// `bad time ...` from a malformed log row.
pub fn class_rollup(log: &Value) -> Result<Value, String> {
    let (min, total, unknown) = class_minutes(arr(Some(log)))?;
    let hours: Map<String, Value> = CLASSES
        .iter()
        .zip(min)
        .map(|((k, _), m)| ((*k).to_owned(), num(h2(m))))
        .collect();
    Ok(json!({ "hours": hours, "total": num(h2(total)), "unknown": unknown }))
}

/// `opMinutes(log, prefix, { dayStart, fromMin, toMin })`: minutes of the rows whose code starts with prefix, inside [fromMin, toMin)
///
/// # Errors
/// `bad time ...` from a malformed matching row.
pub fn op_minutes(log: &[Value], prefix: &str, opts: Option<&Value>) -> Result<f64, String> {
    let o = |k: &str| opts.and_then(|x| x.get(k));
    let d0 = match o("dayStart") {
        None => 360.0,
        v => clock(v).unwrap_or(0.0),
    };
    let from_min = o("fromMin").map_or(0.0, |v| f(Some(v)));
    let to_min = o("toMin").map_or(1440.0, |v| f(Some(v)));
    let dotted = format!("{prefix}.");
    let mut total = 0.0;
    for r in log {
        let code = r.get("code");
        if !(code.and_then(Value::as_str) == Some(prefix) || js_str(code).starts_with(&dotted)) {
            continue;
        }
        let a = (clock(r.get("from")).unwrap_or(0.0) - d0 + 1440.0) % 1440.0;
        let b = a + row_min(r)?;
        total += f64::max(0.0, b.min(to_min) - a.max(from_min));
    }
    Ok(total)
}

/// `dayCheck(log)`: 24.0 h per stream with no gap and no overlap from 06:00
///
/// # Errors
/// `bad time ...` from a malformed log row.
pub fn day_check(log: &Value) -> Result<Value, String> {
    let d0 = 360.0;
    type Stream = (Option<Value>, Vec<(f64, f64)>);
    let mut by: Vec<Stream> = vec![];
    for r in arr(Some(log)) {
        let a = (clock(r.get("from")).unwrap_or(0.0) - d0 + 1440.0) % 1440.0;
        let iv = (a, a + row_min(r)?);
        let k = r.get("stream");
        match by.iter_mut().find(|(s, _)| same(s.as_ref(), k)) {
            Some((_, list)) => list.push(iv),
            None => by.push((k.cloned(), vec![iv])),
        }
    }
    let mut ok = true;
    let streams: Vec<Value> = by
        .into_iter()
        .map(|(stream, mut iv)| {
            iv.sort_by(|x, y| x.0.partial_cmp(&y.0).unwrap_or(std::cmp::Ordering::Equal));
            let (mut t, mut gaps, mut overlaps, mut min) = (0.0, 0, 0, 0.0);
            for (a, b) in iv {
                if a > t {
                    gaps += 1;
                }
                if a < t {
                    overlaps += 1;
                }
                t = f64::max(t, b);
                min += b - a;
            }
            if t < 1440.0 {
                gaps += 1;
            }
            ok &= min == 1440.0 && gaps == 0 && overlaps == 0;
            let mut m = Map::new();
            put(&mut m, "stream", stream.as_ref());
            m.insert("min".into(), num(min));
            m.insert("gaps".into(), json!(gaps));
            m.insert("overlaps".into(), json!(overlaps));
            Value::Object(m)
        })
        .collect();
    Ok(json!({ "streams": streams, "ok": ok }))
}

/// `pickSource(twins)`: the twin to read, xlsx before a text PDF; an image-only scan alone is manual entry
pub fn pick_source(twins: &Value) -> Value {
    let list = arr(Some(twins));
    for (kind, manual) in [("xlsx", false), ("pdf-text", false), ("pdf-image", true)] {
        if let Some(t) = list
            .iter()
            .find(|t| t.get("kind").and_then(Value::as_str) == Some(kind))
        {
            let mut m = Map::new();
            put(&mut m, "name", t.get("name"));
            m.insert("kind".into(), json!(kind));
            m.insert("manual".into(), json!(manual));
            return Value::Object(m);
        }
    }
    Value::Null
}

/// Runs a report standard function by its JS name; `input` holds the arguments as the golden cases name them
/// (`{ cutoff, at }` for `reportDay`, the log itself for `classRollup`, ...).
///
/// # Errors
/// The error text the JS throws (`bad time ...`, `not a date: ...`), or `unknown function <name>`.
pub fn call(name: &str, i: &Value) -> Result<Value, String> {
    let g = |k: &str| i.get(k).unwrap_or(&Value::Null);
    Ok(match name {
        "coreCheck" => core_check(i),
        "coreCoverage" => core_coverage(i),
        "ledger" => ledger(i),
        "reportDay" => report_day(i.get("cutoff"), i.get("at"))?,
        "fileName" => json!(file_name(i)),
        "parseFileName" => parse_file_name(i),
        "issue" => issue(g("revs"), g("next")),
        "sign" => sign(g("rev"), g("sigs"), i.get("roles")),
        "toDate" => to_date(g("days"), g("keys")),
        "parseCode" => parse_code(i),
        "classRollup" => class_rollup(i)?,
        "dayCheck" => day_check(i)?,
        "opMinutes" => num(op_minutes(
            arr(i.get("log")),
            &js_str(i.get("prefix")),
            i.get("opts"),
        )?),
        "pickSource" => pick_source(i),
        "diveLog" => std_dsv::dive_log(g("dives"), i.get("opts")),
        "satStatus" => std_dsv::sat_status(i)?,
        "spoolProgress" => std_dsv::spool_progress(i),
        "simopsConflicts" => std_dsv::simops_conflicts(g("dives"), g("others"), g("rules")),
        "dsvKpis" => std_dsv::dsv_kpis(i)?,
        "liftRegister" => std_hlv::lift_register(g("lifts"), i.get("opts")),
        "setStatus" => std_hlv::set_status(g("lift"), g("status")),
        "pileRegister" => std_hlv::pile_register(i),
        "hookup" => std_hlv::hookup(i),
        "weightedWbs" => std_hlv::weighted_wbs(i),
        "limitWindows" => std_hlv::limit_windows(g("forecast"), g("limit")),
        "goAt" => json!(std_hlv::go_at(g("windows"), i.get("at"))),
        "downtimeFlags" => std_hlv::downtime_flags(i)?,
        "hlvKpis" => std_hlv::hlv_kpis(i)?,
        "production" => std_plv::production(i, i.get("opts"))?,
        "lineQuantity" => std_plv::line_quantity(g("versions"), i.get("laid")),
        "balanceDays" => {
            std_plv::balance_days(f(i.get("balance")), f(i.get("avg7")), i.get("cutoff"))
        }
        "specialOps" => std_plv::special_ops(i),
        "anchorPattern" => std_plv::anchor_pattern(g("anchors"), g("log"))?,
        "bdTotals" => std_plv::bd_totals(i)?,
        "plvKpis" => std_plv::plv_kpis(i)?,
        "heronPrints" => std_plv::heron_prints(i)?,
        "momItems" => std_mom::mom_items(i)?,
        "saveAction" => std_mom::save_action(i),
        "mom" => std_mom::mom(g("no"), g("register"), i.get("changes")),
        "templateCheck" => std_mom::template_check(i),
        "snapshotChecks" => std_mom::snapshot_checks(g("roster"), g("opts")),
        "newBook" => std_mom::new_book(g("project"), i.get("existing")),
        "reportSet" => rp::report_set(i),
        "reprint" => rp::reprint(g("rev"), i.get("now")),
        "recordFinal" => rp::record_final(g("rev"), i.get("file")),
        "changedSince" => rp::changed_since(g("today"), g("yesterday")),
        "spreadOn" => rp::spread_on(g("moves"), i.get("date")),
        "assetField" => rp::asset_field(i.get("tag"), g("table")),
        "momHse" => rp::mom_hse(g("prev"), i.get("opts")),
        "momCarry" => rp::mom_carry(i),
        "dprNumber" => rp::dpr_number(i),
        "nextDpr" => rp::next_dpr(g("existing"), i.get("no")),
        "onBoard" => rp::on_board(g("register"), i.get("date")),
        "momHealth" => rp::mom_health(i),
        "readForecast" => rp::read_forecast(i),
        "momWeather" => rp::mom_weather(g("slots"), g("limits")),
        "signTable" => rp::sign_table(g("rev"), i.get("roles")),
        "momCargo" => rp::mom_cargo(g("manifest"), i.get("today"))?,
        "momBullets" => rp::mom_bullets(i),
        "momAob" => rp::mom_aob(g("concerns"), g("carried")),
        _ => return Err(format!("unknown function {name}")),
    })
}
