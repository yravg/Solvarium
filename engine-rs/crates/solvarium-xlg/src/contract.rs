//! Contract windows (RS-XLG.10): `app/src/analysis/xlg/cdRegister.js` (the CD register of one contract), `cdMonitor.js` (time to each
//! open CD, the driving path, the interfaces), `cdRisk.js` (P-dates, LD exposure, disputed readings, EoT time bars, payment milestones)
//! and `excChecks.js` (Exhibit C compliance). Same JSON in and out, same error texts; golden-tested against the JS
//! (`golden/xlg-contract.json`). Dates are ISO `YYYY-MM-DD` calendar days. A `Value::Null` option means the JS default.

use std::cmp::Ordering;

use serde_json::{Map, Value, json};

use crate::cd::{
    cd_from_ntp, days_between, default_adj, edate_v, is_ws, iso_add_days, iso_of_day, js_num,
    js_str, list, ntp_chain, num_json, num_str, put, time_to_cd, truthy,
};

/// JS `x || null`
fn or_null(v: Option<&Value>) -> Value {
    v.filter(|x| truthy(Some(x)))
        .cloned()
        .unwrap_or(Value::Null)
}

fn num(v: Option<&Value>) -> f64 {
    v.map_or(f64::NAN, js_num)
}

fn db(a: &Value, b: &Value) -> Result<i64, String> {
    days_between(Some(a), Some(b))
}

fn add_days(iso: &Value, days: f64) -> Result<Value, String> {
    iso_add_days(&js_str(Some(iso)), days).map(Value::String)
}

/// JS `Math.round` (halves toward +infinity)
fn js_round(x: f64) -> f64 {
    let f = x.floor();
    if x - f >= 0.5 { f + 1.0 } else { f }
}

/// JS `<` / `>` on two strings; anything else compares false (no case here compares other types)
fn str_cmp(a: Option<&Value>, b: Option<&Value>) -> Option<Ordering> {
    Some(a?.as_str()?.cmp(b?.as_str()?))
}

fn lt(a: Option<&Value>, b: Option<&Value>) -> bool {
    str_cmp(a, b) == Some(Ordering::Less)
}

fn le(a: Option<&Value>, b: Option<&Value>) -> bool {
    matches!(str_cmp(a, b), Some(Ordering::Less | Ordering::Equal))
}

fn arr(v: Vec<Value>) -> Value {
    Value::Array(v)
}

/// the object of `v`, or an empty one
fn obj(v: &Value) -> Map<String, Value> {
    v.as_object().cloned().unwrap_or_default()
}

// ---- cdRegister.js

fn issued(c: &Value) -> Vec<&Value> {
    list(c.get("ntps"))
        .iter()
        .filter(|n| truthy(n.get("issued")) && !list(n.get("platforms")).is_empty())
        .collect()
}

fn ntp_of<'a>(c: &'a Value, id: &Value) -> Result<&'a Value, String> {
    list(c.get("ntps"))
        .iter()
        .find(|x| x.get("id") == Some(id))
        .ok_or_else(|| format!("unknown NTP: {}", js_str(Some(id))))
}

fn months_of(c: &Value, n: &Value) -> Result<Value, String> {
    list(c.get("phases"))
        .iter()
        .find(|x| x.get("id") == n.get("phase"))
        .map(|ph| ph.get("months").cloned().unwrap_or(Value::Null))
        .ok_or_else(|| {
            format!(
                "{}: unknown phase {}",
                js_str(n.get("id")),
                js_str(n.get("phase"))
            )
        })
}

/// `chainOf`: NTP id -> its row of `ntpChain`
fn chain_of(c: &Value) -> Result<Map<String, Value>, String> {
    let input: Vec<Value> = list(c.get("ntps"))
        .iter()
        .map(|n| {
            let mut m = Map::new();
            put(&mut m, "id", n.get("id"));
            if truthy(n.get("stated")) {
                put(&mut m, "stated", n.get("stated"));
            }
            put(&mut m, "interval", n.get("interval"));
            Value::Object(m)
        })
        .collect();
    let rows = ntp_chain(&arr(input))?;
    Ok(list(Some(&rows))
        .iter()
        .map(|r| (js_str(r.get("id")), r.clone()))
        .collect())
}

fn computed(chain: &Map<String, Value>, n: &Value) -> Value {
    chain
        .get(&js_str(n.get("id")))
        .and_then(|r| r.get("computed"))
        .cloned()
        .unwrap_or(Value::Null)
}

fn effective_of(
    c: &Value,
    n: &Value,
    basis: &Value,
    chain: &Map<String, Value>,
) -> Result<Value, String> {
    match basis.as_str() {
        Some("opt2") => return Ok(computed(chain, n)),
        Some("opt1") => return Ok(n.get("stated").cloned().unwrap_or(Value::Null)),
        _ => {}
    }
    let b = c
        .get("bases")
        .and_then(|b| b.get(js_str(Some(basis))))
        .filter(|b| truthy(Some(b)))
        .ok_or_else(|| format!("unknown basis: {}", js_str(Some(basis))))?;
    Ok(b.get("effective")
        .and_then(|e| e.get(js_str(n.get("id"))))
        .filter(|e| truthy(Some(e)))
        .cloned()
        .unwrap_or_else(|| computed(chain, n)))
}

/// the rule-engine input of one NTP: first platform = CD1 items, the others CD2; instruction lines strike their item
fn ntp_input(
    c: &Value,
    n: &Value,
    effective: Value,
    omit: Option<&Value>,
) -> Result<Value, String> {
    let lines: Vec<&Value> = list(c.get("lines"))
        .iter()
        .filter(|l| l.get("ntp") == n.get("id") && l.get("id") != omit)
        .collect();
    let items = |ps: &[Value]| -> Vec<Value> {
        ps.iter()
            .flat_map(|pf| {
                let pid = pf.get("id");
                let lines = &lines;
                list(pf.get("items")).iter().map(move |it| {
                    let mut m = obj(it);
                    m.insert("platform".into(), pid.cloned().unwrap_or(Value::Null));
                    let strike = lines.iter().find(|x| {
                        x.get("status").and_then(Value::as_str) == Some("instruction")
                            && x.get("platform") == pid
                            && x.get("code") == it.get("code")
                    });
                    if let Some(l) = strike {
                        m.insert("struck".into(), l.get("id").cloned().unwrap_or(Value::Null));
                    }
                    Value::Object(m)
                })
            })
            .collect()
    };
    let ps = list(n.get("platforms"));
    let (first, further) = ps.split_at(ps.len().min(1));
    let ext: Vec<Value> = lines
        .iter()
        .filter(|l| l.get("status").and_then(Value::as_str) != Some("instruction"))
        .map(|l| (*l).clone())
        .collect();
    Ok(
        json!({ "effective": effective, "months": months_of(c, n)?, "first": items(first), "further": items(further), "extensions": ext }),
    )
}

/// `cdBook(contract, basis?, catalogue?)`: per issued NTP `{ id, phase, months, effective, chain, stated, cd1, cd2, statedCd1, statedCd2,
/// base, terms }`; `basis` null = the contract's, `catalogue` null = [`default_adj`].
///
/// # Errors
/// An unknown basis or phase, and the rule engine's refusals (bad date, unknown adjustment code).
pub fn cd_book(contract: &Value, basis: &Value, catalogue: &Value) -> Result<Value, String> {
    let basis = if basis.is_null() {
        contract.get("basis").unwrap_or(&Value::Null)
    } else {
        basis
    };
    let def = default_adj();
    let cat = if catalogue.is_null() { &def } else { catalogue };
    let chain = chain_of(contract)?;
    issued(contract)
        .into_iter()
        .map(|n| {
            let effective = effective_of(contract, n, basis, &chain)?;
            let r = cd_from_ntp(&ntp_input(contract, n, effective.clone(), None)?, cat)?;
            let stated = n.get("stated").cloned().unwrap_or(Value::Null);
            let s = cd_from_ntp(&ntp_input(contract, n, stated.clone(), None)?, cat)?;
            Ok(json!({ "id": n.get("id"), "phase": n.get("phase"), "months": months_of(contract, n)?, "effective": effective,
                "chain": computed(&chain, n), "stated": stated, "cd1": r["cd1"], "cd2": r["cd2"], "statedCd1": s["cd1"],
                "statedCd2": s["cd2"], "base": r["base"], "terms": r["terms"] }))
        })
        .collect::<Result<Vec<_>, String>>()
        .map(arr)
}

fn range(ids: &[String]) -> String {
    match ids {
        [] => String::new(),
        [one] => one.clone(),
        [first, .., last] => format!("{first}..{}", last.chars().skip(3).collect::<String>()),
    }
}

/// `forecastOf(contract, key, source, extra)`: the open schedule's date (`extra[key]`) wins over the model's column; null without one
#[must_use]
pub fn forecast_of(contract: &Value, key: &str, source: &Value, extra: &Value) -> Value {
    let pick = |v: Option<&Value>| v.filter(|x| truthy(Some(x))).cloned();
    pick(extra.get(key))
        .or_else(|| {
            pick(
                contract
                    .get("forecasts")
                    .and_then(|f| f.get(key))
                    .and_then(|f| f.get(js_str(Some(source)))),
            )
        })
        .unwrap_or(Value::Null)
}

/// `defaultDriver(contract)`: the first source whose status says approved, else the first source; its id or null
#[must_use]
pub fn default_driver(contract: &Value) -> Value {
    let src = list(contract.get("sources"));
    let s = src
        .iter()
        .find(|s| js_str(s.get("status")).contains("approved"))
        .or_else(|| src.first());
    or_null(s.and_then(|s| s.get("id")))
}

fn driver_of(contract: &Value, opts: &Value) -> Value {
    opts.get("driver")
        .cloned()
        .unwrap_or_else(|| default_driver(contract))
}

/// `cdRegister(contract, { driver?, forecasts? })` -> `{ rows, ntps, cds }`, two rows (CD1, CD2) per issued NTP
///
/// # Errors
/// The refusals of [`cd_book`], an unknown NTP, or a date that is not one.
pub fn cd_register(contract: &Value, opts: &Value) -> Result<Value, String> {
    let driver = driver_of(contract, opts);
    let forecasts = opts.get("forecasts").unwrap_or(&Value::Null);
    let mut rows = Vec::new();
    for b in list(Some(&cd_book(contract, &Value::Null, &Value::Null)?)) {
        let n = ntp_of(contract, &b["id"])?;
        let ids: Vec<String> = list(n.get("platforms"))
            .iter()
            .map(|p| js_str(p.get("id")))
            .collect();
        for cd in ["CD1", "CD2"] {
            let key = format!("{}/{cd}", js_str(Some(&b["id"])));
            let meta = contract
                .get("cds")
                .and_then(|c| c.get(&key))
                .unwrap_or(&Value::Null);
            let (required, stated) = if cd == "CD1" {
                (&b["cd1"], &b["statedCd1"])
            } else {
                (&b["cd2"], &b["statedCd2"])
            };
            let actual = or_null(meta.get("actual"));
            let forecast = if actual.is_null() {
                forecast_of(contract, &key, &driver, forecasts)
            } else {
                Value::Null
            };
            let at = if actual.is_null() { &forecast } else { &actual };
            let days = if at.is_null() {
                None
            } else {
                Some(db(at, required)?)
            };
            let status = match (actual.is_null(), forecast.is_null(), days) {
                (false, _, _) => "achieved",
                (true, false, Some(d)) if d < 0 => "late",
                (true, false, _) => "float",
                _ => "open",
            };
            rows.push(json!({ "key": key, "ntp": b["id"], "phase": b["phase"], "cd": cd, "platforms": range(&ids),
                "basis": contract.get("basis"), "required": required, "stated": stated, "delta": db(stated, required)?,
                "actual": actual, "forecast": forecast, "status": status, "days": days, "maps": or_null(meta.get("maps")),
                "ldRef": or_null(contract.get("ld").and_then(|l| l.get("ref"))) }));
        }
    }
    let ntps = issued(contract).len();
    let cds = rows.len();
    Ok(json!({ "rows": rows, "ntps": ntps, "cds": cds }))
}

/// `ntpRegister(contract)`: every NTP with its stated and chain effective dates, the gap to the next and the flag gap < interval
///
/// # Errors
/// The refusals of the NTP chain (bad stated date, non-integer interval).
pub fn ntp_register(contract: &Value) -> Result<Value, String> {
    let chain = chain_of(contract)?;
    let ntps = list(contract.get("ntps"));
    ntps.iter()
        .enumerate()
        .map(|(i, n)| {
            let next = ntps.get(i + 1);
            let comp = computed(&chain, n);
            let stated = n.get("stated").filter(|s| truthy(Some(s)));
            let gap = match (stated, next.and_then(|x| x.get("stated")).filter(|s| truthy(Some(s)))) {
                (Some(a), Some(b)) => Some(db(a, b)?),
                _ => None,
            };
            let delta = stated.map(|s| db(s, &comp)).transpose()?;
            #[allow(clippy::cast_precision_loss, reason = "day counts")]
            let flag = gap.is_some_and(|g| (g as f64) < num(n.get("interval")));
            Ok(json!({ "id": n.get("id"), "phase": n.get("phase"), "issued": or_null(n.get("issued")), "stated": or_null(stated),
                "chain": comp, "delta": delta, "interval": n.get("interval"), "next": next.map(|x| x.get("id")), "gap": gap, "flag": flag }))
        })
        .collect::<Result<Vec<_>, String>>()
        .map(arr)
}

/// `keyDates(contract)`: each key date due at its NTP's chain effective date + months, with status and float
///
/// # Errors
/// An unknown NTP, a bad date or a non-integer month.
pub fn key_dates(contract: &Value) -> Result<Value, String> {
    let chain = chain_of(contract)?;
    list(contract.get("keyDates"))
        .iter()
        .map(|k| {
            let n = ntp_of(contract, k.get("ntp").unwrap_or(&Value::Null))?;
            let due = Value::String(edate_v(Some(&computed(&chain, n)), k.get("months"))?);
            let actual = or_null(k.get("actual"));
            let forecast = if actual.is_null() {
                or_null(k.get("forecast"))
            } else {
                Value::Null
            };
            let at = if actual.is_null() { &forecast } else { &actual };
            let days = if at.is_null() { None } else { Some(db(at, &due)?) };
            let status = match (actual.is_null(), days) {
                (false, _) => "achieved",
                (true, Some(d)) if d < 0 => "late",
                (true, Some(_)) => "float",
                _ => "open",
            };
            let mut m = Map::new();
            put(&mut m, "id", k.get("id"));
            put(&mut m, "ntp", k.get("ntp"));
            put(&mut m, "label", k.get("label"));
            put(&mut m, "months", k.get("months"));
            m.extend(
                json!({ "due": due, "actual": actual, "forecast": forecast, "status": status, "days": days, "draft": truthy(k.get("draft")) })
                    .as_object()
                    .cloned()
                    .unwrap_or_default(),
            );
            Ok(Value::Object(m))
        })
        .collect::<Result<Vec<_>, String>>()
        .map(arr)
}

fn book_row(contract: &Value, ntp: &Value) -> Result<Option<Value>, String> {
    let book = cd_book(contract, &Value::Null, &Value::Null)?;
    Ok(list(Some(&book))
        .iter()
        .find(|b| b.get("id") == Some(ntp))
        .cloned())
}

/// `scopeTree(contract, ntp)` -> `{ ntp, cd1, cd2, platforms: [{ id, part, days, items }], lines }`
///
/// # Errors
/// An NTP that is unknown or not issued, and the refusals of [`cd_book`].
pub fn scope_tree(contract: &Value, ntp: &Value) -> Result<Value, String> {
    let b =
        book_row(contract, ntp)?.ok_or_else(|| format!("unknown NTP: {}", js_str(Some(ntp))))?;
    let n = ntp_of(contract, ntp)?;
    let terms = list(b.get("terms"));
    let platforms: Vec<Value> = list(n.get("platforms"))
        .iter()
        .enumerate()
        .map(|(i, pf)| {
            let items: Vec<Value> = terms
                .iter()
                .filter(|t| t.get("platform") == pf.get("id"))
                .cloned()
                .collect();
            let days: f64 = items.iter().map(|t| num(t.get("days"))).sum();
            json!({ "id": pf.get("id"), "part": if i > 0 { "further" } else { "first" }, "days": num_json(days), "items": items })
        })
        .collect();
    let lines: Vec<Value> = terms
        .iter()
        .filter(|t| t.get("code").and_then(Value::as_str) == Some("EXT"))
        .cloned()
        .collect();
    Ok(
        json!({ "ntp": ntp, "cd1": b["cd1"], "cd2": b["cd2"], "platforms": platforms, "lines": lines }),
    )
}

/// `strikeEffect(contract, lineId)` -> `{ line, key, with, without, delta }`: what one line does to its CD
///
/// # Errors
/// An unknown line, NTP, phase or basis, and the rule engine's refusals.
pub fn strike_effect(contract: &Value, line_id: &Value) -> Result<Value, String> {
    let line = list(contract.get("lines"))
        .iter()
        .find(|l| l.get("id") == Some(line_id))
        .ok_or_else(|| format!("unknown line: {}", js_str(Some(line_id))))?;
    let n = ntp_of(contract, line.get("ntp").unwrap_or(&Value::Null))?;
    let chain = chain_of(contract)?;
    let eff = effective_of(
        contract,
        n,
        contract.get("basis").unwrap_or(&Value::Null),
        &chain,
    )?;
    let cd = if line.get("cd").and_then(Value::as_str) == Some("CD1") {
        "cd1"
    } else {
        "cd2"
    };
    let def = default_adj();
    let with = cd_from_ntp(&ntp_input(contract, n, eff.clone(), None)?, &def)?[cd].clone();
    let without = cd_from_ntp(&ntp_input(contract, n, eff, Some(line_id))?, &def)?[cd].clone();
    let key = format!("{}/{}", js_str(line.get("ntp")), js_str(line.get("cd")));
    let delta = db(&without, &with)?;
    Ok(json!({ "line": line_id, "key": key, "with": with, "without": without, "delta": delta }))
}

/// `basesTable(contract, { phase = 'E', cd = 'CD2' })` -> `{ bases: [{ id, label, contract }], rows: [{ ntp, values, delta }] }`
///
/// # Errors
/// The refusals of [`cd_book`] on any basis, or a contract basis that is not in the table.
pub fn bases_table(contract: &Value, opts: &Value) -> Result<Value, String> {
    let phase = opts.get("phase").cloned().unwrap_or_else(|| json!("E"));
    let cd = if opts.get("cd").and_then(Value::as_str).unwrap_or("CD2") == "CD1" {
        "cd1"
    } else {
        "cd2"
    };
    let bases = contract
        .get("bases")
        .and_then(Value::as_object)
        .cloned()
        .unwrap_or_default();
    // ponytail: serde_json's Map is sorted, so named bases come in key order, not the JS insertion order (the same for sorted
    // keys such as the demo's); add serde_json `preserve_order` if a model's base order matters
    let mut ids: Vec<String> = bases.keys().cloned().collect();
    ids.extend(["opt1".into(), "opt2".into()]);
    let books = ids
        .iter()
        .map(|id| cd_book(contract, &json!(id), &Value::Null))
        .collect::<Result<Vec<_>, String>>()?;
    let basis = contract.get("basis").unwrap_or(&Value::Null);
    let rows = issued(contract)
        .into_iter()
        .filter(|n| n.get("phase") == Some(&phase))
        .map(|n| {
            let values: Map<String, Value> = ids
                .iter()
                .zip(&books)
                .map(|(id, book)| {
                    let b = list(Some(book)).iter().find(|b| b.get("id") == n.get("id"));
                    (
                        id.clone(),
                        b.and_then(|b| b.get(cd)).cloned().unwrap_or(Value::Null),
                    )
                })
                .collect();
            let delta = days_between(values.get("opt1"), values.get(&js_str(Some(basis))))?;
            Ok(json!({ "ntp": n.get("id"), "values": values, "delta": delta }))
        })
        .collect::<Result<Vec<_>, String>>()?;
    let head: Vec<Value> = ids
        .iter()
        .map(|id| {
            let label = match id.as_str() {
                "opt1" => json!("Stated (Option 1)"),
                "opt2" => json!("Option 2"),
                _ => bases
                    .get(id)
                    .and_then(|b| b.get("label"))
                    .cloned()
                    .unwrap_or(Value::Null),
            };
            json!({ "id": id, "label": label, "contract": basis.as_str() == Some(id.as_str()) })
        })
        .collect();
    Ok(json!({ "bases": head, "rows": rows }))
}

/// `/^(.+)\/(CD\d[A-Z]?)$/`
fn split_key(key: &Value) -> Result<(String, String), String> {
    let s = js_str(Some(key));
    let bad = || format!("not a CD key (NTP/CDn): {s}");
    let (ntp, cd) = s.rsplit_once('/').ok_or_else(bad)?;
    let b = cd.as_bytes();
    let cd_ok = b.starts_with(b"CD")
        && b.get(2).is_some_and(u8::is_ascii_digit)
        && (b.len() == 3 || (b.len() == 4 && b[3].is_ascii_uppercase()));
    let line_ok = !ntp.is_empty() && !ntp.contains(['\n', '\r', '\u{2028}', '\u{2029}']);
    if cd_ok && line_ok {
        Ok((ntp.into(), cd.into()))
    } else {
        Err(bad())
    }
}

/// `cdTerms(contract, key)` -> `{ key, effective, from, months, base, terms, cd1, required, stated, statedEffective, delta, differs }`
///
/// # Errors
/// A key that is not `NTP/CDn`, an unknown CD, and the refusals of [`cd_book`].
pub fn cd_terms(contract: &Value, key: &Value) -> Result<Value, String> {
    let (ntp, cd) = split_key(key)?;
    let b = book_row(contract, &json!(ntp))?
        .ok_or_else(|| format!("unknown CD: {}", js_str(Some(key))))?;
    let reg = ntp_register(contract)?;
    let reg = list(Some(&reg));
    let i = reg
        .iter()
        .position(|r| r.get("id").and_then(Value::as_str) == Some(ntp.as_str()));
    let prev = i.filter(|i| *i > 0).and_then(|i| reg.get(i - 1));
    let one = cd == "CD1";
    let (required, stated) = if one {
        (&b["cd1"], &b["statedCd1"])
    } else {
        (&b["cd2"], &b["statedCd2"])
    };
    let delta = db(stated, required)?;
    let from = match prev {
        Some(p) if contract.get("basis").and_then(Value::as_str) == Some("opt2") => {
            json!({ "id": p["id"], "effective": p["chain"], "interval": p["interval"] })
        }
        _ => Value::Null,
    };
    let terms: Vec<Value> = list(b.get("terms"))
        .iter()
        .filter(|t| cd == "CD2" || t.get("cd").and_then(Value::as_str) == Some("CD1"))
        .cloned()
        .collect();
    let differs = if delta == 0 {
        Value::Null
    } else if b["effective"] != b["stated"] {
        json!("effective")
    } else {
        json!("terms")
    };
    Ok(
        json!({ "key": key, "effective": b["effective"], "from": from, "months": b["months"], "base": b["base"], "terms": terms,
        "cd1": b["cd1"], "required": required, "stated": stated, "statedEffective": b["stated"], "delta": delta, "differs": differs }),
    )
}

/// `cdHistory(contract, key, added?)`: the history entries of one CD in date order (ties keep their order)
#[must_use]
pub fn cd_history(contract: &Value, key: &Value, added: &Value) -> Value {
    let mut out: Vec<Value> = list(contract.get("history"))
        .iter()
        .chain(list(Some(added)))
        .filter(|h| h.get("cd") == Some(key))
        .cloned()
        .collect();
    out.sort_by(|a, b| str_cmp(a.get("date"), b.get("date")).unwrap_or(Ordering::Equal));
    arr(out)
}

/// `/^\d{4}-\d{2}-\d{2}$/`
fn iso_shape(s: &str) -> bool {
    s.len() == 10
        && s.bytes().enumerate().all(|(i, c)| {
            if i == 4 || i == 7 {
                c == b'-'
            } else {
                c.is_ascii_digit()
            }
        })
}

/// `addHistory(list, entry)`: a new list with the entry appended (append-only)
///
/// # Errors
/// An entry without the CD, a `YYYY-MM-DD` date, its source document or the change.
pub fn add_history(list_v: &Value, entry: &Value) -> Result<Value, String> {
    let text = |k: &str| -> String {
        let v = entry.get(k).filter(|v| truthy(Some(v)));
        v.map_or_else(String::new, |v| {
            js_str(Some(v)).trim_matches(is_ws).to_string()
        })
    };
    if !truthy(entry.get("cd"))
        || !iso_shape(&js_str(entry.get("date")))
        || text("source").is_empty()
        || text("change").is_empty()
    {
        return Err("a CD history entry needs the CD, a date (YYYY-MM-DD), its source document and the change".into());
    }
    let mut out = list(Some(list_v)).to_vec();
    out.push(json!({ "cd": entry["cd"], "date": entry["date"], "source": text("source"), "change": text("change"), "effect": text("effect") }));
    Ok(arr(out))
}

// ---- cdMonitor.js

fn source_of<'a>(c: &'a Value, id: &Value) -> Result<&'a Value, String> {
    list(c.get("sources"))
        .iter()
        .find(|s| s.get("id") == Some(id))
        .ok_or_else(|| format!("unknown source: {}", js_str(Some(id))))
}

/// `monitorRows(contract, { driver?, forecasts? })` -> `{ driver, dataDate, rows }`: one row per open CD with every source's finish
/// and float, the time left to the driver's data date, the share of time used and the band
///
/// # Errors
/// An unknown source, a required date not after its NTP's effective date, and the refusals of [`cd_register`].
pub fn monitor_rows(contract: &Value, opts: &Value) -> Result<Value, String> {
    let driver = driver_of(contract, opts);
    let forecasts = opts.get("forecasts").unwrap_or(&Value::Null);
    let drv = source_of(contract, &driver)?;
    let data_date = drv
        .get("dataDate")
        .filter(|v| truthy(Some(v)))
        .or(contract.get("dataDate"))
        .cloned()
        .unwrap_or(Value::Null);
    let book = cd_book(contract, &Value::Null, &Value::Null)?;
    let eff = |ntp: &Value| {
        list(Some(&book))
            .iter()
            .find(|b| b.get("id") == Some(ntp))
            .map_or(Value::Null, |b| b["effective"].clone())
    };
    let reg = cd_register(
        contract,
        &json!({ "driver": driver, "forecasts": forecasts }),
    )?;
    let sources = list(contract.get("sources"));
    let mut rows = Vec::new();
    for r in list(reg.get("rows"))
        .iter()
        .filter(|r| !truthy(r.get("actual")))
    {
        let key = js_str(r.get("key"));
        let fc: Vec<(Value, Value, Value)> = sources
            .iter()
            .map(|s| {
                let id = s.get("id").cloned().unwrap_or(Value::Null);
                let extra = if id == driver {
                    forecasts
                } else {
                    &Value::Null
                };
                let finish = forecast_of(contract, &key, &id, extra);
                (id, s.get("label").cloned().unwrap_or(Value::Null), finish)
            })
            .collect();
        let start = eff(&r["ntp"]);
        let progress = contract
            .get("progress")
            .and_then(|p| p.get(&key))
            .filter(|v| !v.is_null())
            .cloned()
            .unwrap_or(Value::Null);
        let with: Vec<Value> = fc
            .iter()
            .filter(|f| truthy(Some(&f.2)))
            .map(|f| json!({ "source": f.0, "finish": f.2 }))
            .collect();
        let t = time_to_cd(
            &json!({ "start": start, "required": r["required"], "dataDate": data_date, "progress": progress, "forecasts": with }),
        )?;
        let float = |src: &Value| {
            list(t.get("forecasts"))
                .iter()
                .find(|f| f.get("source") == Some(src))
                .map_or(Value::Null, |f| f["float"].clone())
        };
        let forecasts_out: Vec<Value> = fc
            .iter()
            .map(|f| json!({ "source": f.0, "label": f.1, "finish": f.2, "float": float(&f.0) }))
            .collect();
        let mut m = Map::new();
        for k in ["key", "ntp", "cd"] {
            put(&mut m, k, r.get(k));
        }
        if truthy(r.get("maps")) {
            put(&mut m, "milestone", r["maps"].get("spider"));
        } else {
            m.insert("milestone".into(), Value::Null);
        }
        m.extend(obj(&json!({ "required": r["required"], "start": start, "forecasts": forecasts_out, "float": float(&driver),
            "left": t["left"], "used": t["used"], "progress": t["progress"], "band": t["band"] })));
        rows.push(Value::Object(m));
    }
    Ok(json!({ "driver": driver, "dataDate": data_date, "rows": rows }))
}

/// `sourceSpread(rows)` -> `[{ key, earliest, latest, spread }]` over the sources' finishes of each monitor row
///
/// # Errors
/// A finish that is not a date.
pub fn source_spread(rows: &Value) -> Result<Value, String> {
    list(Some(rows))
        .iter()
        .map(|r| {
            let mut f: Vec<String> = list(r.get("forecasts"))
                .iter()
                .filter_map(|x| x.get("finish").filter(|v| truthy(Some(v))))
                .map(|v| js_str(Some(v)))
                .collect();
            f.sort();
            let spread = match (f.first(), f.last()) {
                (Some(a), Some(b)) => json!(db(&json!(a), &json!(b))?),
                _ => Value::Null,
            };
            Ok(json!({ "key": r.get("key"), "earliest": f.first(), "latest": f.last(), "spread": spread }))
        })
        .collect::<Result<Vec<_>, String>>()
        .map(arr)
}

/// `drivingPath(acts, targetId)` -> `[{ id, name, finish, tf, drag }]` from the target back, each step to the predecessor that
/// finishes last (ties keep the first listed)
///
/// # Errors
/// An unknown target or a logic loop.
pub fn driving_path(acts: &Value, target: &Value) -> Result<Value, String> {
    let acts = list(Some(acts));
    // a Map keyed by id: the last activity of an id wins
    let by = |id: &Value| acts.iter().rev().find(|a| a.get("id") == Some(id));
    let mut a =
        Some(by(target).ok_or_else(|| format!("unknown activity: {}", js_str(Some(target))))?);
    let (mut out, mut seen) = (Vec::new(), Vec::new());
    while let Some(x) = a {
        let id = x.get("id").cloned().unwrap_or(Value::Null);
        if seen.contains(&id) {
            return Err(format!("logic loop at {}", js_str(Some(&id))));
        }
        let mut m = Map::new();
        for k in ["id", "name", "finish", "tf"] {
            put(&mut m, k, x.get(k));
        }
        m.insert("drag".into(), x.get("drag").cloned().unwrap_or(Value::Null));
        out.push(Value::Object(m));
        seen.push(id);
        let mut next: Option<&Value> = None;
        for q in list(x.get("preds")).iter().filter_map(by) {
            if next.is_none_or(|n| lt(n.get("finish"), q.get("finish"))) {
                next = Some(q);
            }
        }
        a = next;
    }
    Ok(arr(out))
}

fn in_window(iso: &Value, from: &Value, to: &Value) -> bool {
    let md: String = js_str(Some(iso)).chars().skip(5).collect();
    let md = json!(md);
    let (f, t) = (Some(from), Some(to));
    if le(f, t) {
        le(f, Some(&md)) && le(Some(&md), t)
    } else {
        le(f, Some(&md)) || le(Some(&md), t)
    }
}

/// `interfaces(contract, { driver?, rows? })` -> `{ interchange?, storage?, seasonal? }`: the other contract's CD against the
/// ready-for-tie-in date, storage past the free days, the CDs inside the seasonal window
///
/// # Errors
/// A date that is not one, and the refusals of [`cd_register`] when no rows are given.
pub fn interfaces(contract: &Value, opts: &Value) -> Result<Value, String> {
    let driver = driver_of(contract, opts);
    let drv = js_str(Some(&driver));
    let i = contract.get("interfaces").unwrap_or(&Value::Null);
    let mut out = Map::new();
    if let Some(x) = i.get("interchange").filter(|v| truthy(Some(v))) {
        let forecast = or_null(x.get("forecast").and_then(|f| f.get(&drv)));
        let margin = if forecast.is_null() {
            Value::Null
        } else {
            json!(days_between(Some(&forecast), x.get("rftDue"))?)
        };
        let mut m = Map::new();
        put(&mut m, "label", x.get("label"));
        m.insert("cd".into(), json!(edate_v(x.get("ntp"), x.get("months"))?));
        for k in ["other", "moor", "rftDue"] {
            put(&mut m, k, x.get(k));
        }
        m.insert("forecast".into(), forecast);
        m.insert("margin".into(), margin);
        out.insert("interchange".into(), Value::Object(m));
    }
    if let Some(s) = i.get("storage").filter(|v| truthy(Some(v))) {
        let free = add_days(
            s.get("required").unwrap_or(&Value::Null),
            num(s.get("freeDays")),
        )?;
        let load = or_null(s.get("loadOut").and_then(|f| f.get(&drv)));
        let paid = if load.is_null() {
            Value::Null
        } else {
            json!(db(&free, &load)?.max(0))
        };
        let mut m = Map::new();
        for k in ["item", "mc", "required", "freeDays"] {
            put(&mut m, k, s.get(k));
        }
        m.extend(obj(
            &json!({ "freeEnd": free, "loadOut": load, "paid": paid }),
        ));
        out.insert("storage".into(), Value::Object(m));
    }
    if let Some(w) = i.get("seasonal").filter(|v| truthy(Some(v))) {
        let given = opts.get("rows").filter(|v| truthy(Some(v)));
        let reg;
        let rows: Vec<&Value> = if let Some(r) = given {
            list(Some(r)).iter().collect()
        } else {
            reg = cd_register(contract, &json!({ "driver": driver }))?;
            list(reg.get("rows"))
                .iter()
                .filter(|r| !truthy(r.get("actual")))
                .collect()
        };
        let (from, to) = (
            w.get("from").unwrap_or(&Value::Null),
            w.get("to").unwrap_or(&Value::Null),
        );
        let cds: Vec<Value> = rows
            .iter()
            .map(|r| json!({ "key": r.get("key"), "required": r.get("required"), "inside": in_window(&r["required"], from, to) }))
            .collect();
        let mut m = Map::new();
        for k in ["from", "to", "clause", "status"] {
            put(&mut m, k, w.get(k));
        }
        m.insert("cds".into(), arr(cds));
        out.insert("seasonal".into(), Value::Object(m));
    }
    Ok(Value::Object(out))
}

// ---- cdRisk.js

/// Acumen's P-value (`analysis/risk/acumen.js` `acumenPValue`): the mean of a window of 1 % of the sorted samples around p
#[allow(
    clippy::cast_precision_loss,
    clippy::cast_possible_truncation,
    clippy::cast_sign_loss,
    reason = "sample indexes"
)]
pub(crate) fn acumen_p(sorted: &[f64], p: f64) -> f64 {
    let n = sorted.len();
    match (sorted.first(), sorted.last()) {
        (Some(f), _) if p <= 0.0 => *f,
        (_, Some(l)) if p >= 100.0 => *l,
        (None, _) => f64::NAN,
        _ => {
            let w = js_round(n as f64 / 100.0).max(1.0);
            let k = (p / 100.0) * (n as f64 - 1.0);
            let a = js_round(k - (w - 1.0) / 2.0).min(n as f64 - w).max(0.0) as usize;
            let w = w as usize;
            sorted.iter().skip(a).take(w).sum::<f64>() / w as f64
        }
    }
}

/// `pDates(samples, required, pValues = [50, 80, 90])` -> `{ n, p: { [v]: iso }, meet }`; samples are finishes in days since 1970
///
/// # Errors
/// Samples that are not a non-empty list of whole days.
pub fn p_dates(samples: &Value, required: &Value, p_values: &Value) -> Result<Value, String> {
    let mut sorted = samples
        .as_array()
        .filter(|a| !a.is_empty())
        .and_then(|a| {
            a.iter()
                .map(|v| v.as_f64().filter(|x| x.is_finite() && x.fract() == 0.0))
                .collect::<Option<Vec<f64>>>()
        })
        .ok_or("pDates: samples must be a non-empty list of whole days")?;
    sorted.sort_by(f64::total_cmp);
    let def = json!([50, 80, 90]);
    let pv = if p_values.is_null() { &def } else { p_values };
    let mut p = Map::new();
    for v in list(Some(pv)) {
        let x = num(Some(v));
        p.insert(
            num_str(x),
            json!(iso_of_day(js_round(acumen_p(&sorted, x)))?),
        );
    }
    // Date.parse of a bad date is NaN, and no sample is <= NaN
    let req = days_between(Some(&json!("1970-01-01")), Some(required)).ok();
    #[allow(clippy::cast_precision_loss, reason = "day counts")]
    let meet = req.map_or(0, |r| sorted.iter().filter(|d| **d <= r as f64).count()) as f64
        / sorted.len() as f64;
    Ok(json!({ "n": sorted.len(), "p": p, "meet": meet }))
}

fn late_days(date: Option<&Value>, required: &Value) -> Result<Option<i64>, String> {
    match date.filter(|d| truthy(Some(d))) {
        Some(d) => Ok(Some(db(required, d)?.max(0))),
        None => Ok(None),
    }
}

#[allow(clippy::cast_precision_loss, reason = "day counts")]
fn times(days: Option<i64>, rate: f64) -> Value {
    days.map_or(Value::Null, |d| num_json(d as f64 * rate))
}

/// `ldExposure(rows, ld)` -> `{ rows: [{ key, required, forecast, p80, days, usd, p80Days, p80Usd }], rate, total, p80Total, cap,
/// capStatus, rateStatus, p80OfCap }`
///
/// # Errors
/// A date that is not one.
pub fn ld_exposure(rows: &Value, ld: &Value) -> Result<Value, String> {
    let rate = num(ld.get("rate"));
    let (mut total, mut p80_total) = (0.0, 0.0);
    let out = list(Some(rows))
        .iter()
        .map(|r| {
            let req = r.get("required").unwrap_or(&Value::Null);
            let days = late_days(r.get("forecast"), req)?;
            let p80 = late_days(r.get("p80"), req)?;
            let (usd, p80_usd) = (times(days, rate), times(p80, rate));
            total += usd.as_f64().unwrap_or(0.0);
            p80_total += p80_usd.as_f64().unwrap_or(0.0);
            let mut m = Map::new();
            put(&mut m, "key", r.get("key"));
            put(&mut m, "required", r.get("required"));
            m.extend(obj(&json!({ "forecast": or_null(r.get("forecast")), "p80": or_null(r.get("p80")), "days": days, "usd": usd,
                "p80Days": p80, "p80Usd": p80_usd })));
            Ok(Value::Object(m))
        })
        .collect::<Result<Vec<_>, String>>()?;
    let cap = ld.get("cap").filter(|c| truthy(Some(c)));
    let cap_n = cap.map(|c| js_round((num(c.get("pct")) / 100.0) * num(c.get("of"))));
    let mut m = Map::new();
    m.insert("rows".into(), arr(out));
    put(&mut m, "rate", ld.get("rate"));
    put(&mut m, "rateStatus", ld.get("status"));
    m.extend(obj(&json!({ "total": num_json(total), "p80Total": num_json(p80_total), "cap": cap_n.map(num_json),
        "capStatus": cap.map(|c| c.get("status")),
        "p80OfCap": cap_n.filter(|c| *c != 0.0 && !c.is_nan()).map(|c| num_json(p80_total / c)) })));
    Ok(Value::Object(m))
}

/// `disputeReadings(contract, id, { forecast, p80 })` -> `{ id, key, platform, code, raised, letter, status, readings, stakeDays, stakeUsd }`:
/// the required date of the CD under each party's reading of the disputed item
///
/// # Errors
/// An unknown dispute or CD, a dispute without two readings or a book reading, and the refusals of [`cd_register`].
pub fn dispute_readings(contract: &Value, id: &Value, opts: &Value) -> Result<Value, String> {
    let d = list(contract.get("disputes"))
        .iter()
        .find(|x| x.get("id") == Some(id))
        .ok_or_else(|| format!("unknown dispute: {}", js_str(Some(id))))?;
    let key = format!("{}/{}", js_str(d.get("ntp")), js_str(d.get("cd")));
    let reg = cd_register(contract, &Value::Null)?;
    let base = list(reg.get("rows"))
        .iter()
        .find(|r| r.get("key").and_then(Value::as_str) == Some(key.as_str()))
        .ok_or_else(|| format!("{}: unknown CD {key}", js_str(Some(id))))?;
    let rate = num(contract.get("ld").and_then(|l| l.get("rate")));
    let rds = list(d.get("readings"));
    let book_days = rds
        .iter()
        .find(|x| truthy(x.get("book")))
        .map(|x| num(x.get("days")))
        .ok_or_else(|| format!("{}: no reading is the book's", js_str(Some(id))))?;
    let readings = rds
        .iter()
        .map(|rd| {
            let required = add_days(&base["required"], num(rd.get("days")) - book_days)?;
            let late = late_days(opts.get("forecast"), &required)?;
            let p80 = late_days(opts.get("p80"), &required)?;
            let mut m = Map::new();
            put(&mut m, "party", rd.get("party"));
            put(&mut m, "days", rd.get("days"));
            let note = or_null(rd.get("note"));
            m.extend(obj(&json!({ "book": truthy(rd.get("book")), "note": if note.is_null() { json!("") } else { note },
                "required": required, "late": late, "ld": times(late, rate), "p80Late": p80 })));
            Ok(Value::Object(m))
        })
        .collect::<Result<Vec<_>, String>>()?;
    let [a, b, ..] = readings.as_slice() else {
        return Err(format!(
            "{}: a dispute needs two readings",
            js_str(Some(id))
        ));
    };
    let stake = db(&a["required"], &b["required"])?.abs();
    let mut m = Map::new();
    m.insert("id".into(), id.clone());
    m.insert("key".into(), json!(key));
    for k in ["platform", "code", "raised", "letter", "status"] {
        put(&mut m, k, d.get(k));
    }
    m.insert("readings".into(), arr(readings));
    m.insert("stakeDays".into(), json!(stake));
    m.insert("stakeUsd".into(), times(Some(stake), rate));
    Ok(Value::Object(m))
}

/// `eotTracker(eot, dataDate)` -> `[{ id, first, label, notifyDue, notified, noticeDue, noticed, status, lateDays }]`; a notice after
/// its due date, or none by a data date past it, is time-barred
///
/// # Errors
/// A date that is not one.
pub fn eot_tracker(eot: &Value, data_date: &Value) -> Result<Value, String> {
    list(eot.get("events"))
        .iter()
        .map(|e| {
            let first = e.get("first").unwrap_or(&Value::Null);
            let notify_due = add_days(first, num(eot.get("notifyDays")))?;
            let notice_due = add_days(first, num(eot.get("noticeDays")))?;
            let noticed = e.get("noticed").filter(|v| truthy(Some(v)));
            let notified = e.get("notified").filter(|v| truthy(Some(v)));
            let (status, late) = match noticed {
                Some(n) if lt(Some(&notice_due), Some(n)) => ("barred", db(&notice_due, n)?),
                Some(_) => match notified {
                    Some(n) if lt(Some(&notify_due), Some(n)) => ("late", db(&notify_due, n)?),
                    _ => ("in time", 0),
                },
                None if lt(Some(&notice_due), Some(data_date)) => ("barred", db(&notice_due, data_date)?),
                None => ("open", 0),
            };
            let mut m = Map::new();
            for k in ["id", "first", "label"] {
                put(&mut m, k, e.get(k));
            }
            m.extend(obj(&json!({ "notifyDue": notify_due, "notified": notified, "noticeDue": notice_due, "noticed": noticed,
                "status": status, "lateDays": late })));
            Ok(Value::Object(m))
        })
        .collect::<Result<Vec<_>, String>>()
        .map(arr)
}

/// `paymentShifts(contract, registerRows)` -> `[{ id, label, amount, phase, offset, plan, forecast, delta }]`: the last handover of the
/// phase (planned, or actual / forecast) + the milestone's offset
///
/// # Errors
/// A date that is not one.
pub fn payment_shifts(contract: &Value, rows: &Value) -> Result<Value, String> {
    let max = |xs: Vec<Option<&Value>>| -> Value {
        xs.into_iter()
            .flatten()
            .filter(|v| truthy(Some(v)))
            .map(|v| js_str(Some(v)))
            .max()
            .map_or(Value::Null, Value::String)
    };
    list(contract.get("payments"))
        .iter()
        .map(|pm| {
            let ph: Vec<&Value> = list(Some(rows))
                .iter()
                .filter(|r| r.get("phase") == pm.get("phase"))
                .collect();
            let planned = max(ph
                .iter()
                .map(|r| {
                    let meta = contract
                        .get("cds")
                        .and_then(|c| c.get(js_str(r.get("key"))));
                    meta.and_then(|m| m.get("planned"))
                        .filter(|v| truthy(Some(v)))
                        .or_else(|| {
                            (!truthy(r.get("actual")))
                                .then(|| r.get("required"))
                                .flatten()
                        })
                })
                .collect());
            let fc = max(ph
                .iter()
                .map(|r| {
                    r.get("actual")
                        .filter(|v| truthy(Some(v)))
                        .or_else(|| r.get("forecast"))
                })
                .collect());
            let offset = num(pm.get("offset"));
            let shift = |v: &Value| {
                if v.is_null() {
                    Ok(Value::Null)
                } else {
                    add_days(v, offset)
                }
            };
            let (plan, forecast) = (shift(&planned)?, shift(&fc)?);
            let delta = if plan.is_null() || forecast.is_null() {
                Value::Null
            } else {
                json!(db(&plan, &forecast)?)
            };
            let mut m = Map::new();
            for k in ["id", "label", "amount", "phase", "offset"] {
                put(&mut m, k, pm.get(k));
            }
            m.extend(obj(
                &json!({ "plan": plan, "forecast": forecast, "delta": delta }),
            ));
            Ok(Value::Object(m))
        })
        .collect::<Result<Vec<_>, String>>()
        .map(arr)
}

// ---- excChecks.js

fn join<T: AsRef<str>>(xs: &[T], sep: &str) -> String {
    xs.iter().map(AsRef::as_ref).collect::<Vec<_>>().join(sep)
}

/// one automatic check: `None` when the schedule does not carry the fact
#[allow(
    clippy::too_many_lines,
    reason = "one arm per check kind, as the JS table"
)]
fn kind(
    k: &str,
    f: &Value,
    r: &Value,
    p: &Value,
) -> Result<Option<Option<(bool, String)>>, String> {
    let s = |v: Option<&Value>| js_str(v);
    let fact = |name: &str| f.get(name).filter(|v| truthy(Some(v)));
    let got = match k {
        "wbsLevel" => fact("wbs").map(|w| {
            let ok = num(w.get("levels")) >= num(r.get("min")) && num(w.get("withoutL4")) == 0.0;
            (
                ok,
                format!(
                    "{} levels · {} activities without an L{} code",
                    s(w.get("levels")),
                    s(w.get("withoutL4")),
                    s(r.get("min"))
                ),
            )
        }),
        "rollup" => fact("rollup").map(|x| {
            (
                num(x.get("coded")) == num(x.get("of")),
                format!(
                    "roll-up codes on {} of {}",
                    s(x.get("coded")),
                    s(x.get("of"))
                ),
            )
        }),
        "calendars" => fact("calendars").map(|c| {
            let cs = list(Some(c));
            let names: Vec<String> = cs
                .iter()
                .map(|c| format!("{} {} d", s(c.get("name")), s(c.get("days"))))
                .collect();
            (
                !cs.is_empty(),
                format!("{} calendars · {}", cs.len(), join(&names, " · ")),
            )
        }),
        "floats" => fact("floats").map(|x| {
            let ok = truthy(x.get("free")) && truthy(x.get("total"));
            (
                ok,
                if ok {
                    "both fields on every activity"
                } else {
                    "free or total float missing"
                }
                .to_string(),
            )
        }),
        "critical" => fact("critical").map(|x| {
            (
                num(x.get("count")) > 0.0,
                format!("{} critical · {}", s(x.get("count")), s(x.get("method"))),
            )
        }),
        "openEnds" => fact("openEnds").map(|x| {
            let n = num(x.get("noSucc")) + num(x.get("noPred"));
            (
                n <= num(r.get("max")),
                format!(
                    "{} open ends ({} no successor, {} no predecessor)",
                    num_str(n),
                    s(x.get("noSucc")),
                    s(x.get("noPred"))
                ),
            )
        }),
        "timeBasis" => fact("timeBasis").map(|x| {
            let ok = x.get("unit").and_then(Value::as_str) == Some("day")
                && num(x.get("hourOnly")) == 0.0;
            (
                ok,
                format!(
                    "durations in {}s · {} hour-only tasks",
                    s(x.get("unit")),
                    s(x.get("hourOnly"))
                ),
            )
        }),
        "native" => fact("file").map(|x| {
            (
                x.get("format") == r.get("format"),
                format!("{} · {}", s(x.get("name")), s(x.get("format"))),
            )
        }),
        "lookAheadAge" => match fact("lookAhead") {
            Some(x) => {
                let age = days_between(x.get("issued"), p.get("dataDate"))?;
                #[allow(clippy::cast_precision_loss, reason = "day counts")]
                let ok = (age as f64) <= num(r.get("maxDays"));
                Some((
                    ok,
                    format!("Rev {} · {age} d old at the data date", s(x.get("rev"))),
                ))
            }
            None => None,
        },
        "keyDates" => fact("keyDates").map(|x| {
            let mapped = list(x.get("mapped"));
            let req = list(x.get("required"));
            let miss: Vec<String> = req
                .iter()
                .filter(|k| !mapped.contains(k))
                .map(|k| s(Some(k)))
                .collect();
            let text = if miss.is_empty() {
                format!("{} key dates mapped", req.len())
            } else {
                format!("{} not mapped", join(&miss, ", "))
            };
            (miss.is_empty(), text)
        }),
        "settlement" => match fact("settlement") {
            Some(x) => {
                let mut bad = Vec::new();
                for g in list(Some(x)) {
                    let gap = days_between(g.get("piles"), g.get("handover"))?;
                    #[allow(clippy::cast_precision_loss, reason = "day counts")]
                    if (gap as f64) < num(r.get("minDays")) {
                        bad.push(format!(
                            "{} gap {gap} d (piles {}, HO {})",
                            s(g.get("id")),
                            s(g.get("piles")),
                            s(g.get("handover"))
                        ));
                    }
                }
                let text = if bad.is_empty() {
                    format!("every gap ≥ {} d", s(r.get("minDays")))
                } else {
                    join(&bad, "; ")
                };
                Some((bad.is_empty(), text))
            }
            None => None,
        },
        "startMonth" => fact("firstOffshore").map(|x| {
            let mm: String = s(Some(x)).chars().skip(5).take(2).collect();
            (
                js_num(&json!(mm)) == num(r.get("month")),
                format!("first offshore start {}", s(Some(x))),
            )
        }),
        "seasonalCd" => fact("cds").map(|x| {
            let cds = list(Some(x));
            let (from, to) = (
                r.get("from").unwrap_or(&Value::Null),
                r.get("to").unwrap_or(&Value::Null),
            );
            let inside: Vec<String> = cds
                .iter()
                .filter(|c| in_window(c.get("date").unwrap_or(&Value::Null), from, to))
                .map(|c| s(c.get("id")))
                .collect();
            let ordered = cds
                .windows(2)
                .all(|w| le(w[0].get("date"), w[1].get("date")));
            let text = if !inside.is_empty() {
                format!(
                    "{} inside {}..{}",
                    join(&inside, ", "),
                    s(Some(from)),
                    s(Some(to))
                )
            } else if !ordered {
                "CDs out of order".into()
            } else {
                let all: Vec<String> = cds
                    .iter()
                    .map(|c| format!("{} {}", s(c.get("id")), s(c.get("date"))))
                    .collect();
                join(&all, " · ")
            };
            (inside.is_empty() && ordered, text)
        }),
        "lastBay" => match fact("lastBay") {
            Some(x) => {
                let anchor = p.get("anchors").and_then(|a| a.get(s(r.get("anchor"))));
                let min = json!(edate_v(anchor, r.get("months"))?);
                Some((
                    le(Some(&min), x.get("date")),
                    format!(
                        "{} last bay {} (≥ {})",
                        s(x.get("id")),
                        s(x.get("date")),
                        s(Some(&min))
                    ),
                ))
            }
            None => None,
        },
        "spreadFloat" => fact("spreads").map(|x| {
            let low: Vec<String> = list(Some(x))
                .iter()
                .filter(|v| num(v.get("float")) < num(r.get("minDays")))
                .map(|v| format!("spread {} float {} d", s(v.get("id")), s(v.get("float"))))
                .collect();
            let text = if low.is_empty() {
                format!("every spread ≥ {} d", s(r.get("minDays")))
            } else {
                join(&low, "; ")
            };
            (low.is_empty(), text)
        }),
        _ => return Ok(None),
    };
    Ok(Some(got))
}

/// `autoChecks(pack)` -> `[{ id, clause, req, type: 'auto', result, value }]`; a fact the schedule does not carry gives `open`
///
/// # Errors
/// An unknown check kind, or a date that is not one.
pub fn auto_checks(pack: &Value) -> Result<Value, String> {
    let facts = pack
        .get("facts")
        .filter(|f| truthy(Some(f)))
        .unwrap_or(&Value::Null);
    list(pack.get("auto"))
        .iter()
        .map(|r| {
            let got = kind(&js_str(r.get("kind")), facts, r, pack)?.ok_or_else(|| {
                format!(
                    "{}: unknown check kind {}",
                    js_str(r.get("id")),
                    js_str(r.get("kind"))
                )
            })?;
            let (result, value) = match got {
                None => ("open", "not in this schedule".to_string()),
                Some((true, v)) => ("pass", v),
                Some((false, v)) if r.get("severity").and_then(Value::as_str) == Some("warn") => {
                    ("warn", v)
                }
                Some((false, v)) => ("fail", v),
            };
            let mut m = Map::new();
            for k in ["id", "clause", "req"] {
                put(&mut m, k, r.get(k));
            }
            m.extend(obj(
                &json!({ "type": "auto", "result": result, "value": value }),
            ));
            Ok(Value::Object(m))
        })
        .collect::<Result<Vec<_>, String>>()
        .map(arr)
}

fn unmatched(c: &Value) -> bool {
    c.get("matched")
        .filter(|m| truthy(Some(m)))
        .is_some_and(|m| num(m.get("n")) < num(m.get("of")))
}

/// `manualResult(check)`: `pass` only with evidence and a tick, `warn` while items stay unmatched, else `open`
#[must_use]
pub fn manual_result(c: &Value) -> Value {
    json!(if list(c.get("evidence")).is_empty() {
        "open"
    } else if unmatched(c) {
        "warn"
    } else if truthy(c.get("ticked")) {
        "pass"
    } else {
        "open"
    })
}

/// `manualChecks(pack)` -> `[{ id, clause, req, type: 'manual', result, evidence, ticked, value }]`
#[must_use]
pub fn manual_checks(pack: &Value) -> Value {
    arr(list(pack.get("manual"))
        .iter()
        .map(|c| {
            let ev = list(c.get("evidence"));
            let value = match ev.first() {
                None => match c.get("note").filter(|n| truthy(Some(n))) {
                    Some(n) => format!("evidence needed · {}", js_str(Some(n))),
                    None => "evidence needed".into(),
                },
                Some(e0) if unmatched(c) => {
                    let m = &c["matched"];
                    format!("{} · {} of {} matched", js_str(e0.get("name")), js_str(m.get("n")), js_str(m.get("of")))
                }
                Some(_) => join(&ev.iter().map(|e| js_str(e.get("name"))).collect::<Vec<_>>(), " · "),
            };
            let mut m = Map::new();
            for k in ["id", "clause", "req"] {
                put(&mut m, k, c.get(k));
            }
            m.extend(obj(&json!({ "type": "manual", "result": manual_result(c), "evidence": ev, "ticked": or_null(c.get("ticked")), "value": value })));
            Value::Object(m)
        })
        .collect())
}

/// `who.k || ''` and `file.k || ''`
fn or_blank(v: &Value, k: &str) -> Value {
    let x = or_null(v.get(k));
    if x.is_null() { json!("") } else { x }
}

/// `attachEvidence(check, file)`: a new check with `{ name, by, at }` appended to its evidence
///
/// # Errors
/// A file without a name.
pub fn attach_evidence(c: &Value, file: &Value) -> Result<Value, String> {
    let name = or_null(file.get("name"));
    let name = if name.is_null() {
        String::new()
    } else {
        js_str(Some(&name)).trim_matches(is_ws).to_string()
    };
    if !truthy(Some(file)) || name.is_empty() {
        return Err("evidence needs a file name".into());
    }
    let mut m = obj(c);
    let mut ev = list(c.get("evidence")).to_vec();
    ev.push(json!({ "name": name, "by": or_blank(file, "by"), "at": or_blank(file, "at") }));
    m.insert("evidence".into(), arr(ev));
    Ok(Value::Object(m))
}

/// `markPass(check, who)`: a new check ticked by `who`
///
/// # Errors
/// A check without evidence attached.
pub fn mark_pass(c: &Value, who: &Value) -> Result<Value, String> {
    if list(c.get("evidence")).is_empty() {
        return Err(format!(
            "{}: a manual check passes only with evidence attached",
            js_str(c.get("id"))
        ));
    }
    let mut m = obj(c);
    m.insert(
        "ticked".into(),
        json!({ "by": or_blank(who, "by"), "at": or_blank(who, "at") }),
    );
    Ok(Value::Object(m))
}

/// `checkSummary(rows)` -> `{ pass, warn, fail, open, total }`
#[must_use]
pub fn check_summary(rows: &Value) -> Value {
    let rows = list(Some(rows));
    let n = |r: &str| {
        rows.iter()
            .filter(|x| x.get("result").and_then(Value::as_str) == Some(r))
            .count()
    };
    json!({ "pass": n("pass"), "warn": n("warn"), "fail": n("fail"), "open": n("open"), "total": rows.len() })
}

/// `submissionCalendar(pack)` -> `[{ id, label, basis, due, status, days }]`: due = anchor + offset, or the last weekly (every n days)
/// date on or before the data date
///
/// # Errors
/// An unknown anchor, or a date that is not one.
pub fn submission_calendar(pack: &Value) -> Result<Value, String> {
    let dd = pack.get("dataDate").unwrap_or(&Value::Null);
    list(pack.get("submissions"))
        .iter()
        .map(|s| {
            let basis = js_str(s.get("basis"));
            let a = pack
                .get("anchors")
                .and_then(|x| x.get(&basis))
                .filter(|v| truthy(Some(v)))
                .ok_or_else(|| format!("{}: unknown basis {basis}", js_str(s.get("id"))))?;
            let every = s.get("every").filter(|v| truthy(Some(v)));
            let due = match every {
                #[allow(clippy::cast_precision_loss, reason = "day counts")]
                Some(e) => {
                    let e = num(Some(e));
                    add_days(a, e * (db(a, dd)? as f64 / e).floor())?
                }
                None => add_days(a, num(s.get("offset")))?,
            };
            let status = if truthy(s.get("approved")) {
                "approved"
            } else if truthy(s.get("submitted")) {
                "submitted"
            } else if lt(Some(&due), Some(dd)) {
                "late"
            } else {
                "due"
            };
            let basis_text = match every {
                Some(e) if num(Some(e)) == 7.0 => "weekly".into(),
                Some(e) => format!("every {} d", js_str(Some(e))),
                None => format!("{basis} + {}", js_str(s.get("offset"))),
            };
            let days = match status {
                "late" => json!(db(&due, dd)?),
                "due" => json!(db(dd, &due)?),
                _ => Value::Null,
            };
            let mut m = Map::new();
            put(&mut m, "id", s.get("id"));
            put(&mut m, "label", s.get("label"));
            m.extend(obj(
                &json!({ "basis": basis_text, "due": due, "status": status, "days": days }),
            ));
            Ok(Value::Object(m))
        })
        .collect::<Result<Vec<_>, String>>()
        .map(arr)
}

/// `lookAhead(pack, days = 60)` -> `{ from, to, rows: [{ cat, activity, start, finish, status, remarks }], overdue, emptyCats }`:
/// the window from the data date in contract format, rows by category a-k
///
/// # Errors
/// A data date that is not a date.
pub fn look_ahead(pack: &Value, days: &Value) -> Result<Value, String> {
    let from = pack.get("dataDate").cloned().unwrap_or(Value::Null);
    let n = if days.is_null() {
        60.0
    } else {
        num(Some(days))
    };
    let to = add_days(&from, n - 1.0)?;
    let mut rows: Vec<&Value> = list(pack.get("lookAhead"))
        .iter()
        .filter(|r| {
            le(r.get("start"), Some(&to))
                && (le(Some(&from), r.get("finish"))
                    || !truthy(r.get("done"))
                    || truthy(r.get("early")))
        })
        .collect();
    rows.sort_by(|a, b| str_cmp(a.get("cat"), b.get("cat")).unwrap_or(Ordering::Equal));
    let rows: Vec<Value> = rows
        .into_iter()
        .map(|r| {
            let status = if truthy(r.get("done")) {
                "completed"
            } else if lt(r.get("finish"), Some(&from)) {
                "overdue"
            } else {
                "open"
            };
            let mut m = Map::new();
            for k in ["cat", "activity", "start", "finish"] {
                put(&mut m, k, r.get(k));
            }
            m.extend(obj(
                &json!({ "status": status, "remarks": or_blank(r, "remarks") }),
            ));
            Value::Object(m)
        })
        .collect();
    let overdue = rows.iter().filter(|r| r["status"] == "overdue").count();
    let empty: Vec<String> = ('a'..='k')
        .map(String::from)
        .filter(|c| {
            !rows
                .iter()
                .any(|r| r.get("cat").and_then(Value::as_str) == Some(c.as_str()))
        })
        .collect();
    Ok(json!({ "from": from, "to": to, "rows": rows, "overdue": overdue, "emptyCats": empty }))
}
