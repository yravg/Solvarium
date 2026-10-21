//! The DSV Logbook and the Charter summary (XLG-32..39), ported from `app/src/analysis/xlg/dsvLog.js`: derived rows, the day check
//! and its 00:00 repair, breakdowns, the type picker, register pick lists, log to schedule, hours by a field, the type map, grey area,
//! the Charter table, allowances, the charter period and the Charter summary sheet. The JS file header is the contract.
//!
//! Callbacks are data: `catOf` is a `{ type: category }` table, `hoursBy`'s key is a field name, `pickLists` takes the sealine of
//! `spools(sealine)` as a second argument and returns the list, and `charterTable`'s `perDay(month)` is `[[month, rows], ...]` for each
//! month of the table. Not covered (refused, the JS answers): a text where the JS reads a number, an `endRef` that is not a whole
//! offset, a Logbook span of more than 10,000,000 days.

use serde_json::{Map, Value, json};
use solvarium_fields::js;

use crate::dsv_time::{
    MIN_DAY, Out, arg, f, get, iso, jn, key, list, num, obj, put, round, s, s0, same, trim,
};

const MON: [&str; 12] = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];
const MAX_STEPS: usize = 10_000_000;

fn day_of(t: f64) -> f64 {
    (t / MIN_DAY).floor() * MIN_DAY
}

/// A JS `Map` in insertion order (`set` on a known key keeps its place). ponytail: linear key lookup, add a `HashMap` index if a
/// book ever holds thousands of distinct keys
pub(crate) struct OrdMap<T> {
    pub(crate) keys: Vec<(String, Value)>,
    pub(crate) vals: Vec<T>,
}

impl<T> OrdMap<T> {
    pub(crate) fn new() -> Self {
        Self {
            keys: Vec::new(),
            vals: Vec::new(),
        }
    }
    pub(crate) fn find(&self, k: Option<&Value>) -> Option<usize> {
        let kk = key(k);
        self.keys.iter().position(|(x, _)| *x == kk)
    }
    pub(crate) fn set(&mut self, k: Option<&Value>, v: T) -> usize {
        if let Some(i) = self.find(k) {
            if let Some(slot) = self.vals.get_mut(i) {
                *slot = v;
            }
            return i;
        }
        self.keys.push((key(k), k.cloned().unwrap_or(Value::Null)));
        self.vals.push(v);
        self.vals.len() - 1
    }
}

/// `catOf(type)` over the `{ type: category }` table: the category, `None` when the type is not in it
pub(crate) fn cat_of<'a>(
    tab: &'a Map<String, Value>,
    t: Option<&Value>,
) -> Result<Option<&'a Value>, String> {
    Ok(tab.get(&s(t)?))
}

fn is_cat(tab: &Map<String, Value>, t: Option<&Value>, c: &str) -> Result<bool, String> {
    Ok(cat_of(tab, t)?.and_then(Value::as_str) == Some(c))
}

fn start(r: &Value) -> Result<f64, String> {
    f(r.get("start"), "start")
}

/// The `end` option of `{ end }` (the second argument must be an object)
fn end_opt(o: Option<&Value>) -> Result<f64, String> {
    f(obj(o, "options").map(|m| m.get("end"))?, "end")
}

/// `deriveLog(rows, { end })`.
pub fn derive_log(rows: &[Value], end: f64) -> Out {
    let mut out = Vec::new();
    let (mut band, mut prev): (u8, Option<f64>) = (0, None);
    for (i, r) in rows.iter().enumerate() {
        let st = start(r)?;
        let e = match rows.get(i + 1) {
            Some(n) => start(n)?,
            None => end,
        };
        let day = day_of(st);
        if e < st {
            return Err(format!(
                "Logbook row {}: Start {} is after the next row's Start",
                i + 1,
                js::num_string(st)
            ));
        }
        if prev.is_some_and(|p| p != day) {
            band ^= 1;
        }
        prev = Some(day);
        let mut m = obj(Some(r), "row")?.clone();
        m.insert("i".into(), json!(i));
        m.insert("end".into(), num(e));
        m.insert("dur".into(), num(e - st));
        m.insert("nextDay".into(), Value::Bool(day_of(e) > day));
        m.insert("day".into(), num(day));
        m.insert("band".into(), json!(band));
        out.push(Value::Object(m));
    }
    Ok(Value::Array(out))
}

/// `lastDays(derived, n = 7)` (`n` cannot be Infinity through JSON).
pub fn last_days(derived: &[Value], n: Option<&Value>) -> Out {
    let Some(last) = derived.last() else {
        return Ok(json!({ "from": null, "rows": [] }));
    };
    let n = match n {
        None => 7.0,
        v => jn(v, "n")?,
    };
    let from = f(last.get("day"), "day")? - (n - 1.0) * MIN_DAY;
    let mut rows = Vec::new();
    for r in derived {
        if f(r.get("day"), "day")? >= from {
            rows.push(r.get("i").cloned().unwrap_or(Value::Null));
        }
    }
    Ok(json!({ "from": num(from), "rows": rows }))
}

/// The row an End formula points to: `i + (endRef || 1)`, `None` past the last row
fn end_row(rows: &[Value], i: usize, r: &Value) -> Result<Option<usize>, String> {
    let off = match r.get("endRef") {
        v if !js::truthy(v) => 1.0,
        Some(Value::Number(n)) => n.as_f64().unwrap_or(f64::NAN),
        _ => return Err("endRef is not a number".into()),
    };
    #[allow(clippy::cast_precision_loss, reason = "a row index")]
    let k = i as f64 + off;
    if k >= rows.len() as f64 {
        return Ok(None);
    }
    if k < 0.0 || k.fract() != 0.0 {
        return Err(format!(
            "row {}: endRef {} points to no row",
            i + 1,
            js::num_string(off)
        ));
    }
    #[allow(
        clippy::cast_possible_truncation,
        clippy::cast_sign_loss,
        reason = "a whole index below rows.len()"
    )]
    Ok(Some(k as usize))
}

fn typed_end(rows: &[Value], i: usize, r: &Value, end: f64) -> Result<f64, String> {
    match end_row(rows, i, r)?.and_then(|k| rows.get(k)) {
        Some(n) => start(n),
        None => Ok(end),
    }
}

fn true_end(rows: &[Value], i: usize, end: f64) -> Result<f64, String> {
    rows.get(i + 1).map_or(Ok(end), start)
}

/// `dayCheck(rows, { end })`.
pub fn day_check(rows: &[Value], end: f64) -> Out {
    let mut by: Vec<(f64, f64)> = Vec::new();
    let mut cause: Vec<(f64, &str)> = Vec::new();
    let set = |c: &mut Vec<(f64, &'static str)>, d: f64, v: &'static str| match c
        .iter_mut()
        .find(|x| x.0 == d)
    {
        Some(x) => x.1 = v,
        None => c.push((d, v)),
    };
    for (i, r) in rows.iter().enumerate() {
        let st = start(r)?;
        let d = day_of(st);
        let te = typed_end(rows, i, r, end)?;
        match by.iter_mut().find(|x| x.0 == d) {
            Some(x) => x.1 = x.1 + te - st,
            None => by.push((d, 0.0 + te - st)),
        }
        let tr = true_end(rows, i, end)?;
        if te != tr {
            set(&mut cause, d, "End two rows down");
        } else if day_of(tr - 1.0) > d {
            let have = cause
                .iter()
                .find(|x| x.0 == d)
                .map_or("no 00:00 split", |x| x.1);
            set(&mut cause, d, have);
            let n = day_of(tr - 1.0);
            if !cause.iter().any(|x| x.0 == n) {
                set(&mut cause, n, "no 00:00 split");
            }
        }
    }
    by.sort_by(|a, b| a.0.total_cmp(&b.0));
    let days: Vec<Value> = by
        .iter()
        .map(|&(day, t)| {
            let c = if t == MIN_DAY {
                Value::Null
            } else {
                cause
                    .iter()
                    .find(|x| x.0 == day)
                    .map_or("gap", |x| x.1)
                    .into()
            };
            json!({ "day": num(day), "typedMin": num(t), "cause": c })
        })
        .collect();
    let flagged: Vec<Value> = by
        .iter()
        .zip(&days)
        .filter(|(b, _)| b.1 != MIN_DAY)
        .map(|(_, d)| d.clone())
        .collect();
    Ok(json!({ "days": days, "flagged": flagged }))
}

/// `fixDays(rows, { end })`.
pub fn fix_days(rows: &[Value], end: f64) -> Out {
    let mut out = Vec::new();
    let (mut splits, mut fixed) = (0u64, 0u64);
    for (i, r) in rows.iter().enumerate() {
        let tr = true_end(rows, i, end)?;
        let te = typed_end(rows, i, r, end)?;
        let mut row = obj(Some(r), "row")?.clone();
        if te != tr {
            row.insert("endRef".into(), json!(1));
            fixed += 1;
        }
        out.push(Value::Object(row));
        let mut m = day_of(start(r)?) + MIN_DAY;
        while m < tr {
            if out.len() > MAX_STEPS {
                return Err("more than 10,000,000 Logbook rows after the splits".into());
            }
            let mut sp = obj(Some(r), "row")?.clone();
            sp.insert("start".into(), num(m));
            sp.insert("desc".into(), "split at 00:00 by Solvarium".into());
            sp.insert("endRef".into(), json!(1));
            sp.insert("note".into(), "".into());
            sp.insert("split".into(), Value::Bool(true));
            out.push(Value::Object(sp));
            splits += 1;
            m += MIN_DAY;
        }
    }
    Ok(json!({ "rows": out, "splits": splits, "endFixed": fixed }))
}

/// `breakdowns(derived, catOf)`.
pub fn breakdowns(derived: &[Value], tab: &Map<String, Value>) -> Out {
    let mut res = Vec::new();
    for (i, r) in derived.iter().enumerate() {
        if !is_cat(tab, r.get("type"), "Breakdown")? {
            continue;
        }
        let mut close = None;
        for (j, x) in derived.iter().enumerate().skip(i + 1) {
            if is_cat(tab, x.get("type"), "Operational")?
                && same(x.get("platform"), r.get("platform"))
            {
                close = Some(j);
                break;
            }
        }
        let st = start(r)?;
        let to = match close.and_then(|j| derived.get(j)) {
            Some(c) => start(c)?,
            None => f(derived.last().and_then(|l| l.get("end")), "end")?,
        };
        let between: Vec<Value> = close.map_or_else(Vec::new, |c| {
            derived
                .get(i + 1..c)
                .unwrap_or_default()
                .iter()
                .map(|x| x.get("i").cloned().unwrap_or(Value::Null))
                .collect()
        });
        res.push(json!({ "i": i, "close": close, "min": num(to - st), "between": between }));
    }
    Ok(Value::Array(res))
}

/// `typePicker(lookup)`.
pub fn type_picker(lookup: &[Value]) -> Out {
    let mut bad = 0;
    for t in lookup {
        let ty = t.get("type");
        let broken = !js::truthy(ty)
            || {
                let low = s(ty)?.to_ascii_lowercase();
                low.contains("#ref") || low.contains("#n/a")
            }
            || !js::truthy(t.get("category"));
        bad += usize::from(broken);
    }
    if bad > 0 {
        return Ok(
            json!({ "types": [], "error": format!("The type list has {bad} broken entries (#REF or no category); re-point it to the Charter lookup.") }),
        );
    }
    let types: Vec<Value> = lookup
        .iter()
        .map(|t| t.get("type").cloned().unwrap_or(Value::Null))
        .collect();
    Ok(json!({ "types": types, "error": null }))
}

/// `pickLists(registers)` with `spools(sl)` called: `{ sealines, platforms, spools }`.
pub fn pick_lists(reg: Option<&Value>, sl: Option<&Value>) -> Out {
    let id = |v: &Value| v.get("id").cloned().unwrap_or(Value::Null);
    let sealines: Vec<Value> = list(get(reg, "sealines"), "sealines")?
        .iter()
        .map(id)
        .collect();
    let platforms = list(get(reg, "platforms"), "platforms")?.clone();
    let spools: Vec<Value> = list(get(reg, "spools"), "spools")?
        .iter()
        .filter(|x| !js::truthy(sl) || same(x.get("sealine"), sl))
        .map(id)
        .collect();
    Ok(json!({ "sealines": sealines, "platforms": platforms, "spools": spools }))
}

/// `logToSchedule(derived, catOf, acts = {})`: `byAct` as `[act, {...}]` entries.
pub fn log_to_schedule(derived: &[Value], tab: &Map<String, Value>, acts: Option<&Value>) -> Out {
    let acts = match acts {
        None => None,
        a => Some(obj(a, "acts")?),
    };
    let mut by: OrdMap<Map<String, Value>> = OrdMap::new();
    let mut linked = 0u64;
    for r in derived {
        let act = r.get("act");
        if js::nullish(act) || act.and_then(Value::as_str) == Some("") {
            continue;
        }
        linked += 1;
        let (st, en, dur) = (start(r)?, f(r.get("end"), "end")?, f(r.get("dur"), "dur")?);
        let ix = match by.find(act) {
            Some(i) => i,
            None => {
                let ak = s(act)?;
                let planned = acts
                    .and_then(|a| a.get(&ak))
                    .and_then(|x| x.get("plannedMin"))
                    .filter(|v| !v.is_null())
                    .cloned()
                    .unwrap_or(Value::Null);
                let a = json!({ "rows": [], "aStart": num(st), "aFinish": num(en), "min": 0, "workMin": 0, "breakdownMin": 0, "plannedMin": planned });
                by.set(act, a.as_object().cloned().unwrap_or_default())
            }
        };
        let brk = is_cat(tab, r.get("type"), "Breakdown")?;
        let Some(a) = by.vals.get_mut(ix) else {
            continue;
        };
        let g =
            |a: &Map<String, Value>, k: &str| a.get(k).and_then(Value::as_f64).unwrap_or(f64::NAN);
        if let Some(Value::Array(rows)) = a.get_mut("rows") {
            rows.push(r.get("i").cloned().unwrap_or(Value::Null));
        }
        let (s0_, f0, m0) = (g(a, "aStart"), g(a, "aFinish"), g(a, "min"));
        a.insert("aStart".into(), num(js::min(s0_, st)));
        a.insert("aFinish".into(), num(js::max(f0, en)));
        a.insert("min".into(), num(m0 + dur));
        let k = if brk { "breakdownMin" } else { "workMin" };
        let v = g(a, k) + dur;
        a.insert(k.into(), num(v));
    }
    let entries: Vec<Value> = by
        .keys
        .into_iter()
        .zip(by.vals)
        .map(|((_, k), v)| json!([k, v]))
        .collect();
    Ok(json!({ "byAct": entries, "linked": linked, "total": derived.len() }))
}

/// `hoursBy(derived, (r) => r[field])` as `[key, minutes]` entries.
pub fn hours_by(derived: &[Value], field: &str) -> Out {
    let mut m: OrdMap<f64> = OrdMap::new();
    for r in derived {
        let k = r.get(field);
        let dur = f(r.get("dur"), "dur")?;
        let old = m
            .find(k)
            .and_then(|i| m.vals.get(i).copied())
            .unwrap_or(0.0);
        m.set(k, old + dur);
    }
    Ok(Value::Array(
        m.keys
            .into_iter()
            .zip(m.vals)
            .map(|((_, k), v)| json!([k, num(v)]))
            .collect(),
    ))
}

fn includes(list: &[Value], v: Option<&Value>) -> bool {
    list.iter().any(|c| key(Some(c)) == key(v))
}

/// `mapTypes(lookup, categories)`: `byType` as `[type, entry]` entries.
pub fn map_types(lookup: &[Value], cats: &[Value]) -> Out {
    let mut by: OrdMap<Value> = OrdMap::new();
    for t in lookup {
        by.set(t.get("type"), t.clone());
    }
    let mut counts = Map::new();
    for c in cats {
        counts.insert(s(Some(c))?, json!(0));
    }
    let mut unmapped = Vec::new();
    for t in lookup {
        if !includes(cats, t.get("category")) || !js::truthy(t.get("account")) {
            unmapped.push(t.get("type").cloned().unwrap_or(Value::Null));
        }
    }
    for t in lookup {
        if let Some(n) = counts.get_mut(&s(t.get("category"))?) {
            *n = json!(n.as_u64().unwrap_or(0) + 1);
        }
    }
    let entries: Vec<Value> = by
        .keys
        .into_iter()
        .zip(by.vals)
        .map(|((_, k), v)| json!([k, v]))
        .collect();
    Ok(json!({ "byType": entries, "unmapped": unmapped, "counts": counts }))
}

/// `greyArea(rows, { firstRow = 4, type = 'Grey area' } = {})`.
pub fn grey_area(rows: &[Value], o: Option<&Value>) -> Out {
    if o.is_some_and(Value::is_null) {
        return Err("Cannot read properties of null (reading 'firstRow')".into());
    }
    let first = match get(o, "firstRow") {
        None => 4.0,
        v => jn(v, "firstRow")?,
    };
    let ty = match get(o, "type") {
        None => Value::from("Grey area"),
        Some(v) => v.clone(),
    };
    let (mut g, mut total) = (Vec::new(), 0.0);
    let mut missing = Vec::new();
    for (i, r) in rows.iter().enumerate() {
        if !same(r.get("type"), Some(&ty)) {
            continue;
        }
        let st = start(r)?;
        let end = match r.get("end") {
            Some(e) if !e.is_null() => f(Some(e), "end")?,
            _ => true_end(rows, i, st)?,
        };
        let note = if js::truthy(r.get("note")) {
            s0(r.get("note"))?
        } else {
            String::new()
        };
        let mut x = Map::new();
        #[allow(clippy::cast_precision_loss, reason = "a row index")]
        x.insert("sheetRow".into(), num(i as f64 + first));
        x.insert("i".into(), json!(i));
        x.insert("start".into(), num(st));
        x.insert("min".into(), num(end - st));
        x.insert("note".into(), trim(&note).into());
        put(&mut x, "platform", r.get("platform"));
        total += end - st;
        let x = Value::Object(x);
        if trim(&note).is_empty() {
            missing.push(x.clone());
        }
        g.push(x);
    }
    let blocked = !missing.is_empty();
    Ok(json!({ "rows": g, "min": num(total), "missing": missing, "blocked": blocked }))
}

/// Own keys in JavaScript order: array indices ascending, then the rest in insertion order
fn js_order(keys: &[String]) -> Vec<usize> {
    let idx = |k: &str| {
        k.parse::<u32>()
            .ok()
            .filter(|n| *n < u32::MAX && n.to_string() == k)
    };
    let mut a: Vec<(u32, usize)> = keys
        .iter()
        .enumerate()
        .filter_map(|(i, k)| idx(k).map(|n| (n, i)))
        .collect();
    a.sort_by_key(|x| x.0);
    let mut out: Vec<usize> = a.into_iter().map(|x| x.1).collect();
    out.extend(
        keys.iter()
            .enumerate()
            .filter(|(_, k)| idx(k).is_none())
            .map(|(i, _)| i),
    );
    out
}

struct Cat {
    name: String,
    by_month: Vec<Option<f64>>,
    min: f64,
    account: Option<Value>,
}

/// `shares[c] ?? 0`
fn share(shares: &Map<String, Value>, c: &str) -> Result<f64, String> {
    match shares.get(c) {
        None | Some(Value::Null) => Ok(0.0),
        v => f(v, "share"),
    }
}

/// `charterTable(derived, { lookup, rateDay, shares, claimCats })` with `perDay` as `[[month, rows], ...]` over the table's months.
pub fn charter_table(derived: &[Value], o: Option<&Value>) -> Out {
    obj(o, "options")?;
    let lookup = list(get(o, "lookup"), "lookup")?;
    let rate_v = get(o, "rateDay");
    let rate = jn(rate_v, "rateDay")?;
    let shares = obj(get(o, "shares"), "shares")?;
    let claim_cats: Vec<String> = match get(o, "claimCats") {
        None => vec!["Weather".into(), "Standby (Operator)".into()],
        v => list(v, "claimCats")?
            .iter()
            .map(|c| s(Some(c)))
            .collect::<Result<_, _>>()?,
    };
    let mut by_type: OrdMap<&Value> = OrdMap::new();
    for t in lookup {
        by_type.set(t.get("type"), t);
    }
    let mut months: Vec<String> = Vec::new();
    let mut cats: Vec<Cat> = Vec::new();
    let mut per_day: Vec<(f64, Vec<(String, f64)>)> = Vec::new();
    let mut steps = 0usize;
    for r in derived {
        let Some(t) = by_type
            .find(r.get("type"))
            .and_then(|i| by_type.vals.get(i).copied())
        else {
            return Err(format!(
                "Logbook row {}: type \"{}\" is not in the Charter lookup",
                js::num_string(jn(r.get("i"), "i")? + 1.0),
                s(r.get("type"))?
            ));
        };
        let cname = s(t.get("category"))?;
        let (st, en) = (start(r)?, f(r.get("end"), "end")?);
        let mut x0 = st;
        while x0 < en {
            steps += 1;
            if steps > MAX_STEPS {
                return Err("more than 10,000,000 Logbook days".into());
            }
            let e = js::min(en, day_of(x0) + MIN_DAY);
            let mk = iso(x0, 7)?;
            let x = months.iter().position(|m| *m == mk).unwrap_or_else(|| {
                months.push(mk);
                months.len() - 1
            });
            let ci = cats
                .iter()
                .position(|c| c.name == cname)
                .unwrap_or_else(|| {
                    cats.push(Cat {
                        name: cname.clone(),
                        by_month: Vec::new(),
                        min: 0.0,
                        account: t.get("account").cloned(),
                    });
                    cats.len() - 1
                });
            if let Some(c) = cats.get_mut(ci) {
                if c.by_month.len() <= x {
                    c.by_month.resize(x + 1, None);
                }
                if let Some(slot) = c.by_month.get_mut(x) {
                    // (byMonth[x] || 0) + e - s
                    *slot = Some(or0(*slot) + e - x0);
                }
                c.min += e - x0;
            }
            let dk = day_of(x0);
            let pi = per_day.iter().position(|p| p.0 == dk).unwrap_or_else(|| {
                per_day.push((dk, Vec::new()));
                per_day.len() - 1
            });
            if let Some(pd) = per_day.get_mut(pi) {
                match pd.1.iter_mut().find(|q| q.0 == cname) {
                    Some(q) => q.1 = q.1 + e - x0,
                    None => pd.1.push((cname.clone(), 0.0 + e - x0)),
                }
            }
            x0 = e;
        }
    }
    let usd_of = |min: f64, c: &str| -> Result<f64, String> {
        Ok(round((min * rate * share(shares, c)?) / MIN_DAY))
    };
    let nm = months.len();
    let month_of = |c: &Cat, i: usize| or0(c.by_month.get(i).copied().flatten());
    let mut total = 0.0;
    let mut usd_by_month = vec![0.0; nm];
    let (mut un_by, mut un_usd, mut un_min) = (vec![0.0; nm], 0.0, 0.0);
    let mut cat_out = Map::new();
    let names: Vec<String> = cats.iter().map(|c| c.name.clone()).collect();
    for ci in js_order(&names) {
        let Some(c) = cats.get(ci) else { continue };
        let bm: Vec<f64> = (0..nm).map(|i| month_of(c, i)).collect();
        let sh = share(shares, &c.name)?;
        let usd = usd_of(c.min, &c.name)?;
        total += c.min;
        for (u, m) in usd_by_month.iter_mut().zip(&bm) {
            *u += usd_of(*m, &c.name)?;
        }
        if sh == 0.0 || sh.is_nan() {
            for (u, m) in un_by.iter_mut().zip(&bm) {
                *u += round((m * rate) / MIN_DAY);
            }
            un_usd += round((c.min * rate) / MIN_DAY);
            un_min += c.min;
        }
        let mut v = Map::new();
        v.insert("byMonth".into(), bm.iter().copied().map(num).collect());
        v.insert("min".into(), num(c.min));
        put(&mut v, "account", c.account.as_ref());
        v.insert("share".into(), num(sh));
        v.insert("usd".into(), num(usd));
        cat_out.insert(c.name.clone(), Value::Object(v));
    }
    let cat_month = |c: &str, i: usize| {
        cats.iter()
            .find(|x| x.name == c)
            .map_or(0.0, |x| month_of(x, i))
    };
    let (mut claim_by, mut claim_usd) = (Vec::new(), Vec::new());
    for i in 0..nm {
        let (mut a, mut b) = (0.0, 0.0);
        for c in &claim_cats {
            a += cat_month(c, i);
            b += usd_of(cat_month(c, i), c)?;
        }
        claim_by.push(a);
        claim_usd.push(b);
    }
    let sum = |v: &[f64]| v.iter().fold(0.0, |a, b| a + b);
    let mut pd_out = Vec::new();
    for mk in &months {
        let mut rows: Vec<&(f64, Vec<(String, f64)>)> = Vec::new();
        for p in &per_day {
            if iso(p.0, 7)? == *mk {
                rows.push(p);
            }
        }
        rows.sort_by(|a, b| a.0.total_cmp(&b.0));
        let rows: Vec<Value> = rows
            .into_iter()
            .map(|(day, cs)| {
                let mut m = Map::new();
                m.insert("day".into(), num(*day));
                for (c, v) in cs {
                    m.insert(c.clone(), num(*v));
                }
                Value::Object(m)
            })
            .collect();
        pd_out.push(json!([mk, rows]));
    }
    let nums_of = |v: &[f64]| v.iter().copied().map(num).collect::<Vec<_>>();
    let mut out = Map::new();
    out.insert("months".into(), json!(months));
    out.insert("cat".into(), Value::Object(cat_out));
    out.insert("totalMin".into(), num(total));
    out.insert("usd".into(), num(sum(&usd_by_month)));
    out.insert("usdByMonth".into(), nums_of(&usd_by_month).into());
    out.insert(
        "unpaid".into(),
        json!({ "byMonth": nums_of(&un_by), "usd": num(un_usd), "min": num(un_min) }),
    );
    out.insert(
        "claim".into(),
        json!({ "byMonth": nums_of(&claim_by), "usdByMonth": nums_of(&claim_usd), "min": num(sum(&claim_by)), "usd": num(sum(&claim_usd)) }),
    );
    out.insert("perDay".into(), Value::Array(pd_out));
    put(&mut out, "rateDay", rate_v);
    Ok(Value::Object(out))
}

/// `x || 0` of a number slot
fn or0(x: Option<f64>) -> f64 {
    x.filter(|v| *v != 0.0 && !v.is_nan()).unwrap_or(0.0)
}

/// `x?.min || 0` of a table category
fn used(cat: Option<&Value>, c: &str) -> Result<f64, String> {
    match get(cat, c).and_then(|v| v.get("min")) {
        v if !js::truthy(v) => Ok(0.0),
        v => f(v, "min"),
    }
}

/// An option with a default for undefined, else ToNumber
fn dflt(v: Option<&Value>, d: f64, what: &str) -> Result<f64, String> {
    match v {
        None => Ok(d),
        v => jn(v, what),
    }
}

/// `allowances(table, { days, breakdownH = 24, perDays = 30, standbyDays = 12 })` in minutes.
pub fn allowances(table: Option<&Value>, o: Option<&Value>) -> Out {
    obj(o, "options")?;
    let cat = get(table, "cat");
    let days = jn(get(o, "days"), "days")?;
    let bh = dflt(get(o, "breakdownH"), 24.0, "breakdownH")?;
    let pd = dflt(get(o, "perDays"), 30.0, "perDays")?;
    let sd = dflt(get(o, "standbyDays"), 12.0, "standbyDays")?;
    Ok(json!({
        "breakdown": { "used": num(used(cat, "Breakdown")?), "allow": num(round((days * bh * 60.0) / pd)) },
        "standby": { "used": num(used(cat, "Standby (Operator)")?), "allow": num(sd * MIN_DAY) },
    }))
}

/// `charterPeriod(derived, { onHire, offHire = null })`.
pub fn charter_period(derived: &[Value], o: Option<&Value>) -> Out {
    obj(o, "options")?;
    let on = jn(get(o, "onHire"), "onHire")?;
    let off = match get(o, "offHire") {
        None | Some(Value::Null) => None,
        v => Some(f(v, "offHire")?),
    };
    let mut out = 0.0;
    for r in derived {
        let (st, en) = (start(r)?, f(r.get("end"), "end")?);
        if st < on {
            out += js::min(en, on) - st;
        }
        if let Some(off) = off
            && en > off
        {
            out += en - js::max(st, off);
        }
    }
    Ok(json!({ "outsideMin": num(out) }))
}

/// A list of numbers (hours when `h`), each through ToNumber
fn nums(v: Option<&Value>, what: &str, h: bool) -> Result<Vec<Value>, String> {
    list(v, what)?
        .iter()
        .map(|x| jn(Some(x), what).map(|n| num(if h { n / 60.0 } else { n })))
        .collect()
}

/// `MON[+k.slice(5, 7) - 1]` (undefined = null in the row)
fn mon_of(k: &Value) -> Result<Value, String> {
    let t = s(Some(k))?;
    let mo = t
        .get(5..7)
        .map_or(Ok(f64::NAN), |x| js::to_number(Some(&Value::from(x))))
        .map_err(|e| e.0)?;
    #[allow(
        clippy::cast_possible_truncation,
        clippy::cast_sign_loss,
        reason = "a whole 1..=12"
    )]
    Ok(if (1.0..=12.0).contains(&mo) && mo.fract() == 0.0 {
        MON.get(mo as usize - 1)
            .map_or(Value::Null, |m| Value::from(*m))
    } else {
        Value::Null
    })
}

/// `charterSheet(table, { title, categories, claimFrom = 'Contractor A', claimTo = 'Operator B' })`: the sheet as rows of values.
pub fn charter_sheet(table: Option<&Value>, o: Option<&Value>) -> Out {
    obj(o, "options")?;
    let h = |m: f64| num(m / 60.0);
    let g = |v: Option<&Value>, k: &str| jn(get(v, k), k);
    let cl = |v: Option<&Value>| v.cloned().unwrap_or(Value::Null);
    let months = list(get(table, "months"), "months")?;
    let mons: Vec<Value> = months.iter().map(mon_of).collect::<Result<_, _>>()?;
    let text = |k: &str, d: &str| match get(o, k) {
        None => Ok(d.to_owned()),
        v => s(v),
    };
    let (from, to) = (
        text("claimFrom", "Contractor A")?,
        text("claimTo", "Operator B")?,
    );
    let cat = get(table, "cat");
    let (rate, total) = (g(table, "rateDay")?, g(table, "totalMin")?);
    let usd = cl(get(table, "usd"));
    let cat_row = |c: &Value| -> Result<Option<Value>, String> {
        let Some(v) = get(cat, &s(Some(c))?).filter(|v| js::truthy(Some(v))) else {
            return Ok(None);
        };
        let mut row = vec![c.clone()];
        row.extend(nums(v.get("byMonth"), "byMonth", true)?);
        row.extend([
            h(jn(v.get("min"), "min")?),
            cl(v.get("share")),
            cl(v.get("usd")),
        ]);
        Ok(Some(Value::Array(row)))
    };
    let head = |first: &str| {
        let mut r = vec![Value::from(first)];
        r.extend(mons.iter().cloned());
        r.extend(["Total h", "Paid", "USD"].map(Value::from));
        Value::Array(r)
    };
    let mut rows = vec![
        json!([cl(get(o, "title"))]),
        json!([format!(
            "Day rate USD {} ({} / h) \u{b7} {} h \u{b7} rewritten in place on every run, the Logbook is never touched",
            js::num_string(rate),
            js::num_string(rate / 24.0),
            js::num_string(total / 60.0)
        )]),
        json!([]),
        head("Hours by category"),
    ];
    let cats = list(get(o, "categories"), "categories")?;
    for c in cats {
        rows.extend(cat_row(c)?);
    }
    let mut tr = vec![Value::from("Total")];
    for i in 0..months.len() {
        let mut sum = 0.0;
        for c in cats {
            let m = get(cat, &s(Some(c))?)
                .and_then(|v| v.get("byMonth"))
                .and_then(|b| b.get(i));
            sum += if js::truthy(m) {
                jn(m, "byMonth")?
            } else {
                0.0
            };
        }
        tr.push(h(sum));
    }
    tr.extend([h(total), Value::from(""), usd.clone()]);
    rows.push(Value::Array(tr));
    let mut ur = vec![Value::from("USD by month")];
    ur.extend(nums(get(table, "usdByMonth"), "usdByMonth", false)?);
    ur.extend([Value::from(""), Value::from(""), usd]);
    rows.push(Value::Array(ur));
    let unpaid = get(table, "unpaid");
    let mut np = vec![Value::from(format!("Unpaid \u{b7} {from}"))];
    np.extend(nums(get(unpaid, "byMonth"), "byMonth", false)?);
    np.extend([
        h(g(unpaid, "min")?),
        Value::from(""),
        cl(get(unpaid, "usd")),
    ]);
    rows.push(Value::Array(np));
    rows.push(json!([]));
    rows.push(json!([format!("Standby claim to {to} \u{b7} from {from}")]));
    rows.push(head("Claim"));
    for c in ["Weather", "Standby (Operator)"] {
        rows.extend(cat_row(&Value::from(c))?);
    }
    let claim = get(table, "claim");
    let mut ch = vec![Value::from("Claim hours")];
    ch.extend(nums(get(claim, "byMonth"), "byMonth", true)?);
    ch.push(h(g(claim, "min")?));
    rows.push(Value::Array(ch));
    let mut cu = vec![Value::from("Claim USD")];
    cu.extend(nums(get(claim, "usdByMonth"), "usdByMonth", false)?);
    cu.extend([Value::from(""), Value::from(""), cl(get(claim, "usd"))]);
    rows.push(Value::Array(cu));
    Ok(Value::Array(rows))
}

/// `dsvLog.js` by name.
pub(crate) fn call(name: &str, a: &Value) -> Option<Out> {
    let rows = || list(arg(a, 0), "rows");
    let tab = || obj(arg(a, 1), "catOf");
    Some(match name {
        "deriveLog" => rows().and_then(|r| derive_log(r, end_opt(arg(a, 1))?)),
        "lastDays" => rows().and_then(|r| last_days(r, arg(a, 1))),
        "dayCheck" => rows().and_then(|r| day_check(r, end_opt(arg(a, 1))?)),
        "fixDays" => rows().and_then(|r| fix_days(r, end_opt(arg(a, 1))?)),
        "breakdowns" => rows().and_then(|r| breakdowns(r, tab()?)),
        "typePicker" => rows().and_then(|r| type_picker(r)),
        "pickLists" => pick_lists(arg(a, 0), arg(a, 1)),
        "logToSchedule" => rows().and_then(|r| log_to_schedule(r, tab()?, arg(a, 2))),
        "hoursBy" => rows().and_then(|r| {
            let k = arg(a, 1)
                .and_then(Value::as_str)
                .ok_or("hoursBy key is not a field name")?;
            hours_by(r, k)
        }),
        "mapTypes" => rows().and_then(|r| map_types(r, list(arg(a, 1), "categories")?)),
        "greyArea" => rows().and_then(|r| grey_area(r, arg(a, 1))),
        "charterTable" => rows().and_then(|r| charter_table(r, arg(a, 1))),
        "allowances" => allowances(arg(a, 0), arg(a, 1)),
        "charterPeriod" => rows().and_then(|r| charter_period(r, arg(a, 1))),
        "charterSheet" => charter_sheet(arg(a, 0), arg(a, 1)),
        _ => return None,
    })
}
