//! The DSV book Dashboard and S-curve (XLG-40..49), ported from `app/src/analysis/xlg/dsvDash.js`: the weighted step table, the DPR
//! number, the KPI cards, the DPR block and its texts, the Dashboard cells, the stale-value check and its write plan, the period ends,
//! the planned / actual / forecast / spool curves, the live log charts and the S-Curve sheet with its write ops. The JS file header is
//! the contract.
//!
//! A `catOf` callback is its `{ type: category }` table, a `Map` argument or result is a list of `[key, value]` entries and the
//! `weighted` callback is the name of the field it reads. Not covered (refused, the JS answers): a text where the JS reads a number, a
//! `logCharts` platform outside `A-Z`, `0-9`, space and hyphen (the only keys whose `localeCompare` order equals the byte order), more
//! than 12,000 period ends.

use serde_json::{Map, Value, json};
use solvarium_fields::js;

use crate::dsv_log::{OrdMap, cat_of};
use crate::dsv_registers::{entries, punch_summary};
use crate::dsv_revisions::js_sort;
use crate::dsv_time::{
    MIN_DAY, Out, arg, fmt_min, get, jn, list, map_get, num, obj, of, parts, put, round, s, s0,
    same, trim, utc_min,
};

const MAX_ENDS: usize = 12_000;

fn day_of(t: f64) -> f64 {
    (t / MIN_DAY).floor() * MIN_DAY
}

fn frac(t: f64, a: f64, b: f64) -> f64 {
    if t <= a {
        0.0
    } else if t >= b || b <= a {
        1.0
    } else {
        (t - a) / (b - a)
    }
}

fn r1(x: f64) -> f64 {
    round(x * 10.0) / 10.0
}

/// `x || 0` of a number
fn or0(x: f64) -> f64 {
    if x.is_nan() { 0.0 } else { x }
}

fn n(v: &Value, k: &str) -> Result<f64, String> {
    jn(v.get(k), k)
}

fn txt(v: impl Into<String>) -> Value {
    Value::String(v.into())
}

/// Sets `k`, or drops it when the value is undefined (a spread then `k: undefined`)
fn set(m: &mut Map<String, Value>, k: &str, v: Option<&Value>) {
    match v {
        Some(v) => {
            m.insert(k.into(), v.clone());
        }
        None => {
            m.remove(k);
        }
    }
}

fn weigh(items: &[&Value], pct: impl Fn(&Value) -> Result<f64, String>) -> Result<f64, String> {
    let mut w = 0.0;
    for s in items {
        w += n(s, "weight")?;
    }
    if w == 0.0 || w.is_nan() {
        return Ok(0.0);
    }
    let mut a = 0.0;
    for s in items {
        a += n(s, "weight")? * pct(s)?;
    }
    Ok(a / w)
}

/// `weighted(items, (s) => s[field])`: sum(weight x field) / sum(weight), 0 for no weight.
pub fn weighted(items: &[Value], field: &str) -> Out {
    let all: Vec<&Value> = items.iter().collect();
    weigh(&all, |s| n(s, field)).map(num)
}

/// `stepTable(steps, sealines)`: the blocks per sealine with their rows, and the total.
pub fn step_table(steps: &[Value], sealines: &[Value]) -> Out {
    let mut big = 0.0;
    for s in steps {
        big += n(s, "weight")?;
    }
    let row = |s: &Value| -> Out {
        let mut m = obj(Some(s), "step")?.clone();
        let (a0, a1) = (s.get("aStart"), s.get("aFinish"));
        let (fc0, fc1) = (js::nullish(a0), js::nullish(a1));
        set(&mut m, "start", if fc0 { s.get("fStart") } else { a0 });
        m.insert("startFc".into(), Value::Bool(fc0));
        set(&mut m, "complete", if fc1 { s.get("fFinish") } else { a1 });
        m.insert("completeFc".into(), Value::Bool(fc1));
        let days = if fc0 || fc1 {
            Value::Null
        } else {
            num((jn(a1, "aFinish")? - jn(a0, "aStart")?) / MIN_DAY)
        };
        m.insert("days".into(), days);
        set(&mut m, "prev", s.get("prog10"));
        m.insert("today".into(), num(n(s, "prog14")? - n(s, "prog10")?));
        set(&mut m, "cum", s.get("prog14"));
        m.insert(
            "overall".into(),
            num((n(s, "weight")? * n(s, "prog14")?) / big),
        );
        Ok(Value::Object(m))
    };
    let mut blocks = Vec::new();
    for sl in sealines {
        obj(Some(sl), "sealine")?;
        let own: Vec<&Value> = steps
            .iter()
            .filter(|s| same(s.get("sealine"), sl.get("id")))
            .collect();
        let mut weight = 0.0;
        for s in &own {
            weight += n(s, "weight")?;
        }
        let pct = weigh(&own, |s| n(s, "prog14"))?;
        let mut b = Map::new();
        put(&mut b, "sealine", sl.get("id"));
        put(&mut b, "name", sl.get("name"));
        put(&mut b, "shutdown", sl.get("shutdown"));
        b.insert("weight".into(), num(weight));
        b.insert("pct".into(), num(pct));
        b.insert("prevPct".into(), num(weigh(&own, |s| n(s, "prog10"))?));
        b.insert("overall".into(), num((weight * pct) / big));
        b.insert(
            "steps".into(),
            Value::Array(own.iter().map(|s| row(s)).collect::<Result<_, _>>()?),
        );
        blocks.push(Value::Object(b));
    }
    let all: Vec<&Value> = steps.iter().collect();
    Ok(json!({ "blocks": blocks, "total": {
        "weight": num(big), "pct": num(weigh(&all, |s| n(s, "prog14"))?), "prevPct": num(weigh(&all, |s| n(s, "prog10"))?) } }))
}

fn dpr_no_of(data_date: f64, first_day: f64) -> f64 {
    ((data_date - day_of(first_day)) / MIN_DAY).floor() + 1.0
}

/// `dprNo(dataDate, firstDay)`: whole days since the first log day + 1.
pub fn dpr_no(data_date: Option<&Value>, first_day: Option<&Value>) -> Out {
    Ok(num(dpr_no_of(
        jn(data_date, "dataDate")?,
        jn(first_day, "firstDay")?,
    )))
}

fn by_cat(
    derived: &[Value],
    tab: &Map<String, Value>,
    from: f64,
    to: f64,
) -> Result<OrdMap<f64>, String> {
    let mut m = OrdMap::new();
    for r in derived {
        obj(Some(r), "log row")?;
        let a = js::max(n(r, "start")?, from);
        let b = js::min(n(r, "end")?, to);
        if b > a {
            let c = cat_of(tab, r.get("type"))?;
            let prev = m
                .find(c)
                .and_then(|i| m.vals.get(i))
                .copied()
                .unwrap_or(0.0);
            m.set(c, or0(prev) + b - a);
        }
    }
    Ok(m)
}

fn cat_min(m: &OrdMap<f64>, c: &str) -> f64 {
    m.find(Some(&txt(c)))
        .and_then(|i| m.vals.get(i))
        .map_or(0.0, |v| or0(*v))
}

/// `dashKpis({ table, cutoff, prevCutoff, derived, catOf, logEnd })`: the KPI cards.
pub fn dash_kpis(o: Option<&Value>) -> Out {
    obj(o, "options")?;
    let derived = list(get(o, "derived"), "derived")?;
    let tab = obj(get(o, "catOf"), "catOf")?;
    let total = obj(get(get(o, "table"), "total"), "table.total")?;
    let cut = obj(get(o, "cutoff"), "cutoff")?;
    let cats = by_cat(derived, tab, f64::NEG_INFINITY, f64::INFINITY)?;
    let total_min = cats.vals.iter().fold(0.0, |a, b| a + b);
    let first = derived
        .first()
        .ok_or("Cannot read properties of undefined (reading 'start')")?;
    let first_day = day_of(n(first, "start")?);
    let share = |c: &str| {
        let m = cat_min(&cats, c);
        let pct = if total_min == 0.0 {
            0.0
        } else {
            (m / total_min) * 100.0
        };
        let mut x = Map::new();
        x.insert("min".into(), num(m));
        x.insert("pct".into(), num(pct));
        x
    };
    let finish = jn(cut.get("finish"), "finish")?;
    let prev = get(o, "prevCutoff");
    let delta = if js::truthy(prev) {
        num(round(
            (finish - jn(get(prev, "finish"), "finish")?) / MIN_DAY,
        ))
    } else {
        Value::Null
    };
    let mut weather = share("Weather");
    weather.insert("days".into(), num(cat_min(&cats, "Weather") / MIN_DAY));
    let log_end = jn(get(o, "logEnd"), "logEnd")?;
    let mut k = Map::new();
    put(&mut k, "complete", total.get("pct"));
    k.insert(
        "rows".into(),
        json!([cut.get("done").cloned(), cut.get("tasks").cloned()]),
    );
    k.insert(
        "deltaPts".into(),
        num(jn(total.get("pct"), "pct")? - jn(total.get("prevPct"), "prevPct")?),
    );
    put(&mut k, "finish", cut.get("finish"));
    k.insert("finishDeltaD".into(), delta);
    k.insert("firstDay".into(), num(first_day));
    k.insert(
        "campaignDays".into(),
        num((day_of(finish) - first_day) / MIN_DAY + 1.0),
    );
    k.insert(
        "loggedDays".into(),
        num((day_of(log_end - 1.0) - first_day) / MIN_DAY + 1.0),
    );
    k.insert("totalMin".into(), num(total_min));
    k.insert("operational".into(), Value::Object(share("Operational")));
    k.insert("weather".into(), Value::Object(weather));
    k.insert(
        "standby".into(),
        json!([
            num(cat_min(&cats, "Standby (Operator)")),
            num(cat_min(&cats, "Standby (Contractor)"))
        ]),
    );
    Ok(Value::Object(k))
}

fn table_rows(table: Option<&Value>) -> Result<Vec<&Value>, String> {
    let mut rows = Vec::new();
    for b in list(get(table, "blocks"), "table.blocks")? {
        rows.extend(list(b.get("steps"), "block steps")?);
    }
    Ok(rows)
}

/// `dprBlock({ derived, catOf, table, punch, dataDate, dueBy })`: past 24 h, next 24 h, the 3-day lookahead and the Punch List.
pub fn dpr_block(o: Option<&Value>) -> Out {
    obj(o, "options")?;
    let derived = list(get(o, "derived"), "derived")?;
    let tab = obj(get(o, "catOf"), "catOf")?;
    let rows = table_rows(get(o, "table"))?;
    let dd = jn(get(o, "dataDate"), "dataDate")?;
    let mut moved = Vec::new();
    for s in &rows {
        if n(s, "today")? > 0.0 && n(s, "cum")? < 100.0 {
            moved.push(*s);
        }
    }
    let keys: Vec<f64> = moved
        .iter()
        .map(|s| Ok(n(s, "weight")? * n(s, "today")?))
        .collect::<Result<_, String>>()?;
    let mut idx: Vec<usize> = (0..moved.len()).collect();
    js_sort(&mut idx, |a, b| {
        keys.get(b).copied().unwrap_or(f64::NAN) - keys.get(a).copied().unwrap_or(f64::NAN)
    });
    let mover = idx
        .first()
        .and_then(|i| moved.get(*i))
        .map_or(Value::Null, |s| (*s).clone());
    let mut open = Vec::new();
    for s in &rows {
        if n(s, "cum")? < 100.0 && !js::nullish(s.get("fFinish")) {
            open.push(*s);
        }
    }
    let (mut next, mut ahead) = (Vec::new(), Vec::new());
    for s in &open {
        if n(s, "fStart")? < dd + MIN_DAY && n(s, "fFinish")? > dd {
            next.push((*s).clone());
        }
    }
    for s in &open {
        let st = n(s, "fStart")?;
        if st >= dd + MIN_DAY && st <= dd + 3.0 * MIN_DAY {
            ahead.push((*s).clone());
        }
    }
    let mut due = Map::new();
    put(&mut due, "dueBy", get(o, "dueBy"));
    let concerns = punch_summary(list(get(o, "punch"), "punch")?, Some(&Value::Object(due)))?;
    let past = by_cat(derived, tab, dd - MIN_DAY, dd)?;
    Ok(
        json!({ "past": { "byCat": entries(past, num), "mover": mover }, "next": next, "lookahead": ahead, "concerns": concerns }),
    )
}

fn step_line(x: &Value) -> Result<String, String> {
    Ok(format!(
        "{} {} {}",
        s(x.get("sealine"))?,
        s(x.get("code"))?,
        s(x.get("desc"))?
    ))
}

fn lines(v: Option<&Value>, what: &str, none: &str) -> Result<String, String> {
    let l = list(v, what)?
        .iter()
        .map(step_line)
        .collect::<Result<Vec<_>, _>>()?;
    Ok(if l.is_empty() {
        none.into()
    } else {
        l.join("; ")
    })
}

/// `dprText(block)` with `past.byCat` as entries: the four DPR lines.
pub fn dpr_text(b: Option<&Value>) -> Out {
    let p = get(b, "past");
    let by = list(get(p, "byCat"), "past.byCat")?;
    let hrs = |k: &str| -> Result<String, String> {
        let v = map_get(by, Some(&txt(k)));
        let m = if js::truthy(v) { jn(v, "hours")? } else { 0.0 };
        Ok(js::num_string(r1(m / 60.0)))
    };
    let m = get(p, "mover");
    let mut l0 = format!(
        "Logbook: Operational {} h, Weather {} h",
        hrs("Operational")?,
        hrs("Weather")?
    );
    if js::truthy(m) {
        l0.push_str(&format!(
            "; {} {} to {}%",
            s(get(m, "code"))?,
            s(get(m, "prev"))?,
            s(get(m, "cum"))?
        ));
    }
    let c = get(b, "concerns");
    let due = list(get(c, "dueBy"), "concerns.dueBy")?;
    let joined = due
        .iter()
        .map(|x| s0(Some(x)))
        .collect::<Result<Vec<_>, _>>()?
        .join(", ");
    Ok(json!([
        l0,
        format!("Gantt: {}", lines(get(b, "next"), "next", "no step due")?),
        format!(
            "Lookahead 3 d: {}",
            lines(get(b, "lookahead"), "lookahead", "no step starts")?
        ),
        format!(
            "Punch list: {} open, {} due by {}",
            s(get(c, "open"))?,
            due.len(),
            if joined.is_empty() { "-" } else { &joined }
        ),
    ]))
}

fn dmy(t: Option<&Value>) -> Result<String, String> {
    let y = parts(jn(t, "date")?)?.0;
    Ok(format!("{}-{y}", fmt_min(t, false, false)?))
}

fn cnt(x: Option<&Value>, what: &str) -> Result<String, String> {
    let x = list(x, what)?;
    Ok(format!("{} / {}", s(x.first())?, s(x.get(1))?))
}

/// `dashboardCells({ table, register, kpis, dpr, dataDate })` with `register.byLine` and `dpr.past.byCat` as entries.
pub fn dashboard_cells(o: Option<&Value>) -> Out {
    obj(o, "options")?;
    let mut c = Vec::new();
    let mut add = |r: String, v: Option<&Value>, topic: &str, kind: Option<&str>| {
        let k = kind.unwrap_or(if v.is_some_and(Value::is_string) {
            "text"
        } else {
            "number"
        });
        let mut m = Map::new();
        m.insert("ref".into(), txt(r));
        put(&mut m, "v", v);
        m.insert("topic".into(), txt(topic));
        m.insert("kind".into(), txt(k));
        c.push(Value::Object(m));
    };
    let dd = jn(get(o, "dataDate"), "dataDate")?;
    let kpis = get(o, "kpis");
    add("M2".into(), Some(&num(day_of(dd))), "today", Some("date"));
    let first = jn(get(kpis, "firstDay"), "firstDay")?;
    add(
        "AB2".into(),
        Some(&num(dpr_no_of(dd, first))),
        "today",
        None,
    );
    let span = format!(
        "{} to {} ({} Days)",
        dmy(get(kpis, "firstDay"))?,
        dmy(get(kpis, "finish"))?,
        s(get(kpis, "campaignDays"))?
    );
    add("AB4".into(), Some(&txt(span)), "span", None);
    let b4 = list(get(get(o, "table"), "blocks"), "table.blocks")?
        .iter()
        .find(|b| same(b.get("sealine"), Some(&txt("SL-04"))))
        .ok_or("Cannot read properties of undefined (reading 'steps')")?;
    for (k, st) in list(b4.get("steps"), "SL-04 steps")?.iter().enumerate() {
        let r = 8 + k;
        if !js::truthy(st.get("startFc")) {
            add(format!("M{r}"), st.get("start"), "dates", Some("date"));
        }
        if !js::truthy(st.get("completeFc")) {
            add(format!("N{r}"), st.get("complete"), "dates", Some("date"));
        }
        add(format!("R{r}"), st.get("prev"), "snapshot", None);
        add(format!("S{r}"), st.get("today"), "snapshot", None);
    }
    add("R21".into(), b4.get("pct"), "average", None);
    let reg = get(o, "register");
    let total = json!(["Total", get(reg, "total").cloned()]);
    let by_line = list(get(reg, "byLine"), "register.byLine")?;
    for (k, e) in by_line.iter().chain([&total]).enumerate() {
        let (sl, b) = (e.get(0), e.get(1));
        let r = 23 + k;
        let scope = format!(
            "{} · {} · {}",
            s(get(b, "scope"))?,
            s(get(b, "done"))?,
            s(get(b, "remaining"))?
        );
        add(format!("I{r}"), Some(&txt(scope)), "counts", None);
        add(
            format!("M{r}"),
            Some(&txt(cnt(get(b, "export"), "export")?)),
            "counts",
            None,
        );
        let rec = cnt(get(b, "receiving"), "receiving")?;
        add(format!("N{r}"), Some(&txt(rec.clone())), "counts", None);
        add(
            format!("Q{r}"),
            Some(&txt(cnt(get(b, "removals"), "removals")?)),
            "counts",
            None,
        );
        if same(sl, Some(&txt("SL-04"))) {
            add(
                "AF8".into(),
                Some(&txt(format!("Receiving Done {rec}"))),
                "counts",
                None,
            );
        }
    }
    if let Value::Array(t) = dpr_text(get(o, "dpr"))? {
        for (k, l) in t.iter().enumerate() {
            add(format!("AD{}", 12 + k), Some(l), "dpr", None);
        }
    }
    Ok(Value::Array(c))
}

fn to_n(v: Option<&Value>) -> Result<f64, String> {
    js::to_number(v).map_err(|e| e.0)
}

fn differs(typed: Option<&Value>, cell: &Value, tol: f64) -> Result<bool, String> {
    let kind = cell.get("kind");
    Ok(if same(kind, Some(&txt("date"))) {
        (to_n(typed)? - to_n(cell.get("v"))?).abs() > tol
    } else if same(kind, Some(&txt("number"))) {
        let close = (to_n(typed)? - to_n(cell.get("v"))?).abs() <= 0.05;
        !close
    } else {
        cell.get("v").and_then(Value::as_str) != Some(trim(&s(typed)?))
    })
}

fn tol_of(o: Option<&Value>) -> Result<f64, String> {
    if o.is_some_and(Value::is_null) {
        return Err("Cannot read properties of null (reading 'tolMin')".into());
    }
    match get(o, "tolMin") {
        None => Ok(60.0),
        v => jn(v, "tolMin"),
    }
}

type Stale = (OrdMap<Vec<Value>>, Vec<Value>);

fn stale(sheet: &[Value], cells: &[Value], tol: f64) -> Result<Stale, String> {
    let (mut groups, mut fills) = (OrdMap::<Vec<Value>>::new(), Vec::new());
    for cell in cells {
        let r = cell.get("ref");
        let t = map_get(sheet, r);
        let tv = get(t, "v");
        if !js::truthy(t) || js::nullish(tv) || tv.and_then(Value::as_str) == Some("") {
            fills.push(r.cloned().unwrap_or(Value::Null));
            continue;
        }
        let tf = get(t, "f");
        let fx = if js::truthy(tf) {
            s(tf)?.to_ascii_lowercase()
        } else {
            String::new()
        };
        if !(fx.contains("today(") || fx.contains("now(") || differs(tv, cell, tol)?) {
            continue;
        }
        let mut x = Map::new();
        put(&mut x, "ref", r);
        put(&mut x, "typed", if js::truthy(tf) { tf } else { tv });
        put(&mut x, "computed", cell.get("v"));
        let topic = cell.get("topic");
        let i = match groups.find(topic) {
            Some(i) => i,
            None => groups.set(topic, Vec::new()),
        };
        if let Some(g) = groups.vals.get_mut(i) {
            g.push(Value::Object(x));
        }
    }
    Ok((groups, fills))
}

fn findings(groups: OrdMap<Vec<Value>>) -> Vec<Value> {
    groups
        .keys
        .into_iter()
        .zip(groups.vals)
        .map(|((k, t), c)| {
            let mut m = Map::new();
            if k != "u" {
                m.insert("topic".into(), t);
            }
            m.insert("cells".into(), Value::Array(c));
            Value::Object(m)
        })
        .collect()
}

/// `staleCheck(sheet, cells, { tolMin = 60 })` with the sheet as `[ref, { v, f }]` entries: the stale findings per topic and the fills.
pub fn stale_check(sheet: &[Value], cells: &[Value], o: Option<&Value>) -> Out {
    let (g, fills) = stale(sheet, cells, tol_of(o)?)?;
    Ok(json!({ "findings": findings(g), "fills": fills }))
}

/// `writePlan(sheet, cells, { decisions, tolMin })`: the set / note ops (values only).
pub fn write_plan(sheet: &[Value], cells: &[Value], o: Option<&Value>) -> Out {
    let tol = tol_of(o)?;
    let dec = match get(o, "decisions") {
        None => None,
        d => Some(obj(d, "decisions")?),
    };
    let (g, fills) = stale(sheet, cells, tol)?;
    let mut ops = Vec::new();
    for r in fills {
        let mut m = Map::new();
        m.insert("op".into(), txt("set"));
        let v = cells
            .iter()
            .rev()
            .find(|c| same(c.get("ref"), Some(&r)))
            .and_then(|c| c.get("v"));
        m.insert("ref".into(), r);
        put(&mut m, "v", v);
        ops.push(Value::Object(m));
    }
    for ((k, topic), cs) in g.keys.iter().zip(&g.vals) {
        let name = if k == "u" {
            "undefined".into()
        } else {
            s(Some(topic))?
        };
        let d = dec.and_then(|d| d.get(&name));
        let keep = js::truthy(d) && d.and_then(Value::as_str) == Some("keep");
        for x in cs {
            let note = format!(
                "Solvarium: typed {}; computed {}",
                s(x.get("typed"))?,
                s(x.get("computed"))?
            );
            let mut m = Map::new();
            m.insert("op".into(), txt(if keep { "note" } else { "set" }));
            put(&mut m, "ref", x.get("ref"));
            if !keep {
                put(&mut m, "v", x.get("computed"));
            }
            m.insert("note".into(), txt(note));
            ops.push(Value::Object(m));
        }
    }
    Ok(Value::Array(ops))
}

fn month_end(t: f64) -> Result<f64, String> {
    let (y, m, ..) = parts(t)?;
    #[allow(
        clippy::cast_precision_loss,
        reason = "a Date-range minute count is below 2^53"
    )]
    Ok(utc_min(y, m, 1) as f64)
}

fn label(t: f64) -> Result<Value, String> {
    fmt_min(Some(&num(t)), false, false).map(txt)
}

/// `periodEnds({ firstDay, dataDate, finish })`: the month ends up to the data date, the data date, the forecast month end.
pub fn period_ends(o: Option<&Value>) -> Out {
    obj(o, "options")?;
    let first = jn(get(o, "firstDay"), "firstDay")?;
    let dd = jn(get(o, "dataDate"), "dataDate")?;
    let finish = jn(get(o, "finish"), "finish")?;
    let mut out = Vec::new();
    let mut t = month_end(first)?;
    if t - first < 15.0 * MIN_DAY {
        t = month_end(t)?;
    }
    while t < dd {
        if out.len() >= MAX_ENDS {
            return Err(format!("more than {MAX_ENDS} period ends"));
        }
        out.push(json!({ "at": num(t), "label": label(t - 1.0)?, "kind": "month" }));
        t = month_end(t)?;
    }
    out.push(json!({ "at": num(dd), "label": label(dd)?, "kind": "data" }));
    if finish > dd {
        let f = month_end(finish)?;
        out.push(json!({ "at": num(f), "label": label(f - 1.0)?, "kind": "forecast" }));
    }
    Ok(Value::Array(out))
}

fn ats(ends: &[Value]) -> Result<Vec<f64>, String> {
    ends.iter().map(|e| n(e, "at")).collect()
}

/// `plannedCurve(steps, ends)`: cum % from the baseline windows, null without a baseline.
pub fn planned_curve(steps: Option<&Value>, ends: &[Value]) -> Out {
    if !js::truthy(steps) {
        return Ok(Value::Null);
    }
    let st = list(steps, "steps")?;
    if st.is_empty()
        || st
            .iter()
            .any(|s| js::nullish(s.get("pStart")) || js::nullish(s.get("pFinish")))
    {
        return Ok(Value::Null);
    }
    let all: Vec<&Value> = st.iter().collect();
    let mut out = Vec::new();
    for at in ats(ends)? {
        out.push(num(weigh(&all, |s| {
            Ok(100.0 * frac(at, n(s, "pStart")?, n(s, "pFinish")?))
        })?));
    }
    Ok(Value::Array(out))
}

/// `actualCurve(points, ends, dataDate)`: linear between the snapshots, null after the data date.
pub fn actual_curve(points: &[Value], ends: &[Value], data_date: f64) -> Out {
    let at: Vec<f64> = ats(points)?;
    let mut idx: Vec<usize> = (0..points.len()).collect();
    js_sort(&mut idx, |a, b| {
        at.get(a).copied().unwrap_or(f64::NAN) - at.get(b).copied().unwrap_or(f64::NAN)
    });
    let pts: Vec<&Value> = idx.iter().filter_map(|i| points.get(*i)).collect();
    let mut out = Vec::new();
    for e in ats(ends)? {
        if e > data_date {
            out.push(Value::Null);
            continue;
        }
        let mut k = None;
        for (i, p) in pts.iter().enumerate() {
            if n(p, "at")? >= e {
                k = Some(i);
                break;
            }
        }
        let k = k.or_else(|| pts.len().checked_sub(1));
        let b = k
            .and_then(|k| pts.get(k))
            .ok_or("Cannot read properties of undefined (reading 'pct')")?;
        let a = k.and_then(|k| k.checked_sub(1)).and_then(|i| pts.get(i));
        let at_or_before = n(b, "at")? <= e;
        out.push(match a {
            Some(a) if !at_or_before => {
                let (pa, pb) = (n(a, "pct")?, n(b, "pct")?);
                num(pa + (pb - pa) * frac(e, n(a, "at")?, n(b, "at")?))
            }
            _ => b.get("pct").cloned().unwrap_or(Value::Null),
        });
    }
    Ok(Value::Array(out))
}

/// `forecastCurve(steps, ends, dataDate)`: from the data date, the open work spread over its forecast windows.
pub fn forecast_curve(steps: &[Value], ends: &[Value], data_date: f64) -> Out {
    let all: Vec<&Value> = steps.iter().collect();
    let mut out = Vec::new();
    for at in ats(ends)? {
        if at < data_date {
            out.push(Value::Null);
            continue;
        }
        out.push(num(weigh(&all, |s| {
            let p = n(s, "prog14")?;
            let fs = of(s.get("fStart"), "fStart")?.unwrap_or(data_date);
            let ff = of(s.get("fFinish"), "fFinish")?.unwrap_or(data_date);
            Ok(p + (100.0 - p)
                * if p >= 100.0 {
                    0.0
                } else {
                    frac(at, js::max(fs, data_date), ff)
                })
        })?));
    }
    Ok(Value::Array(out))
}

/// `spoolCurve(rows, ends, dataDate)`: installed + recovered spools per period, the rest as forecast.
pub fn spool_curve(rows: &[Value], ends: &[Value], data_date: f64) -> Out {
    let at = ats(ends)?;
    let mut done = vec![0_u32; at.len()];
    let mut forecast = 0_u32;
    for r in rows {
        let st = r.get("status").and_then(Value::as_str);
        if st != Some("installed") && st != Some("recovered") {
            forecast += 1;
            continue;
        }
        let mut k = None;
        for (i, e) in at.iter().enumerate() {
            if n(r, "date")? <= *e {
                k = Some(i);
                break;
            }
        }
        if let Some(d) = k
            .or_else(|| at.len().checked_sub(1))
            .and_then(|k| done.get_mut(k))
        {
            *d += 1;
        }
    }
    let mut c = 0_u32;
    let cum: Vec<u32> = at
        .iter()
        .zip(&done)
        .map(|(e, d)| {
            c += if *e > data_date { forecast } else { *d };
            c
        })
        .collect();
    let per: Vec<Value> = at
        .iter()
        .zip(&done)
        .map(|(e, d)| {
            if *e > data_date {
                Value::Null
            } else {
                json!(d)
            }
        })
        .collect();
    Ok(json!({ "done": per, "forecast": forecast, "cum": cum }))
}

/// `String(key)` of a non-Transit platform key, refused outside `A-Z 0-9 space -` (where byte order equals `localeCompare`)
fn plain_key(k: &(String, Value)) -> Result<String, String> {
    let t = if k.0 == "u" {
        "undefined".into()
    } else {
        s(Some(&k.1))?
    };
    if t.bytes()
        .all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == b' ' || c == b'-')
    {
        Ok(t)
    } else {
        Err(format!(
            "logCharts: platform {t} sorts by locale (only A-Z, 0-9, space and - are ported)"
        ))
    }
}

/// `logCharts(derived, catOf, { transitType })`: operational days per platform (Transit last) and minutes per category.
pub fn log_charts(derived: &[Value], tab: &Map<String, Value>, o: Option<&Value>) -> Out {
    if o.is_some_and(Value::is_null) {
        return Err("Cannot read properties of null (reading 'transitType')".into());
    }
    let def = txt("Intra-field transit");
    let transit = get(o, "transitType").or(Some(&def));
    let tr = txt("Transit");
    let mut op = OrdMap::<f64>::new();
    for r in derived {
        if !same(cat_of(tab, r.get("type"))?, Some(&txt("Operational"))) {
            continue;
        }
        let k = if same(r.get("type"), transit) {
            Some(&tr)
        } else {
            r.get("platform")
        };
        let prev = op
            .find(k)
            .and_then(|i| op.vals.get(i))
            .copied()
            .unwrap_or(0.0);
        op.set(k, or0(prev) + n(r, "dur")?);
    }
    let is_tr: Vec<bool> = op
        .keys
        .iter()
        .map(|k| k.0 != "u" && same(Some(&k.1), Some(&tr)))
        .collect();
    let names: Vec<String> = op
        .keys
        .iter()
        .zip(&is_tr)
        .map(|(k, t)| if *t { Ok(String::new()) } else { plain_key(k) })
        .collect::<Result<_, _>>()?;
    let mut idx: Vec<usize> = (0..op.keys.len()).collect();
    js_sort(&mut idx, |a, b| {
        let ta = f64::from(u8::from(is_tr.get(a).copied().unwrap_or(false)));
        let tb = f64::from(u8::from(is_tr.get(b).copied().unwrap_or(false)));
        if ta - tb != 0.0 {
            return ta - tb;
        }
        match names.get(a).cmp(&names.get(b)) {
            std::cmp::Ordering::Less => -1.0,
            std::cmp::Ordering::Equal => 0.0,
            std::cmp::Ordering::Greater => 1.0,
        }
    });
    let op_days: Vec<Value> = idx
        .iter()
        .filter_map(|i| {
            Some(json!([
                op.keys.get(*i)?.1,
                num(*op.vals.get(*i)? / MIN_DAY)
            ]))
        })
        .collect();
    let all = by_cat(derived, tab, f64::NEG_INFINITY, f64::INFINITY)?;
    Ok(json!({ "opDays": op_days, "byCategory": entries(all, num) }))
}

/// A cum list as read by `per` / `rows`: `None` when falsy, else each value (`None` for null / undefined)
fn opt_list(v: Option<&Value>, what: &str) -> Result<Option<Vec<Option<f64>>>, String> {
    if !js::truthy(v) {
        return Ok(None);
    }
    list(v, what)?
        .iter()
        .map(|x| of(Some(x), what))
        .collect::<Result<Vec<_>, _>>()
        .map(Some)
}

fn per(cum: Option<Vec<Option<f64>>>) -> Option<Vec<Option<f64>>> {
    cum.map(|c| {
        c.iter()
            .enumerate()
            .map(|(k, v)| {
                v.map(|v| {
                    let prev = if k == 0 {
                        0.0
                    } else {
                        c.get(k - 1).copied().flatten().unwrap_or(0.0)
                    };
                    r1(v - prev)
                })
            })
            .collect()
    })
}

fn rows(vals: Option<Vec<Option<f64>>>, len: usize) -> Vec<Value> {
    vals.map_or_else(
        || vec![Value::Null; len],
        |v| {
            v.into_iter()
                .map(|x| x.map_or(Value::Null, |x| num(r1(x))))
                .collect()
        },
    )
}

fn pad(head: &str, mut a: Vec<Value>) -> Result<Value, String> {
    if a.len() > 5 {
        return Err("Invalid array length".into());
    }
    a.resize(5, Value::Null);
    a.insert(0, txt(head));
    Ok(Value::Array(a))
}

/// `scurveSheet({ ends, planned, actual, forecast, spools, baseLabel, dataLabel })`: the 10 x 6 values of S-Curve!A1:F10.
pub fn scurve_sheet(o: Option<&Value>) -> Out {
    obj(o, "options")?;
    let ends = list(get(o, "ends"), "ends")?;
    let len = ends.len();
    let (pl, ac, fc) = (get(o, "planned"), get(o, "actual"), get(o, "forecast"));
    let sp = get(o, "spools");
    let mut labels = Vec::new();
    for e in ends {
        let kind = e.get("kind");
        let suffix = if same(kind, Some(&txt("data"))) {
            " (data date)"
        } else if same(kind, Some(&txt("forecast"))) {
            " (forecast)"
        } else {
            ""
        };
        labels.push(txt(format!("{}{suffix}", s(e.get("label"))?)));
    }
    let var = if js::truthy(pl) {
        let (p, a) = (list(pl, "planned")?, list(ac, "actual")?);
        (0..len)
            .map(|k| {
                let x = a.get(k);
                if js::nullish(x) {
                    return Ok(Value::Null);
                }
                Ok(num(r1(r1(jn(x, "actual")?) - r1(jn(p.get(k), "planned")?))))
            })
            .collect::<Result<Vec<_>, String>>()?
    } else {
        vec![Value::Null; len]
    };
    let done = list(get(sp, "done"), "spools.done")?;
    let mut comp = Vec::new();
    for (k, e) in ends.iter().enumerate() {
        let d = done.get(k);
        comp.push(if js::nullish(d) {
            if same(e.get("kind"), Some(&txt("forecast"))) {
                get(sp, "forecast").cloned().unwrap_or(Value::Null)
            } else {
                Value::Null
            }
        } else {
            d.cloned().unwrap_or(Value::Null)
        });
    }
    let cum = list(get(sp, "cum"), "spools.cum")?.clone();
    Ok(json!([
        [
            "S-Curve · weights = planned work days · written by Solvarium",
            null,
            null,
            null,
            null,
            null
        ],
        pad("Period end", labels)?,
        pad("Planned period %", rows(per(opt_list(pl, "planned")?), len))?,
        pad(
            &format!("Planned cum. % ({})", s(get(o, "baseLabel"))?),
            rows(opt_list(pl, "planned")?, len)
        )?,
        pad("Actual period %", rows(per(opt_list(ac, "actual")?), len))?,
        pad("Actual cum. %", rows(opt_list(ac, "actual")?, len))?,
        pad(
            &format!("Forecast cum. % ({})", s(get(o, "dataLabel"))?),
            rows(opt_list(fc, "forecast")?, len)
        )?,
        pad("Actual - planned, pts", var)?,
        pad("Spools completed", comp)?,
        pad("Spools cumulative", cum)?,
    ]))
}

/// `scurveWrite(sheetNames, values)`: the old S-Curve kept hidden as 'S-Curve (typed)', the table and a native chart; throws when
/// 'S-Curve (typed)' exists.
pub fn scurve_write(names: &[Value], values: Option<&Value>) -> Out {
    let has = |n: &str| names.iter().any(|x| x.as_str() == Some(n));
    let mut ops = Vec::new();
    if has("S-Curve") {
        if has("S-Curve (typed)") {
            return Err(
                "the book already holds 'S-Curve (typed)'; rename it before writing".into(),
            );
        }
        ops.push(json!({ "op": "rename", "from": "S-Curve", "to": "S-Curve (typed)" }));
        ops.push(json!({ "op": "hide", "sheet": "S-Curve (typed)" }));
    }
    let mut sh = Map::new();
    sh.insert("op".into(), txt("sheet"));
    sh.insert("name".into(), txt("S-Curve"));
    sh.insert("range".into(), txt("A1:F10"));
    put(&mut sh, "values", values);
    ops.push(Value::Object(sh));
    ops.push(json!({ "op": "chart", "sheet": "S-Curve", "range": "A2:F10", "kind": "bar+line", "anchor": "A12:F40" }));
    Ok(Value::Array(ops))
}

/// `dsvDash.js` by name (`weighted` takes the field name its callback reads, `catOf` a `{ type: category }` table).
pub(crate) fn call(name: &str, a: &Value) -> Option<Out> {
    let l = |i: usize, w: &str| list(arg(a, i), w);
    let dd = |i: usize| jn(arg(a, i), "dataDate");
    Some(match name {
        "weighted" => l(0, "items").and_then(|i| weighted(i, &s(arg(a, 1))?)),
        "stepTable" => l(0, "steps").and_then(|st| step_table(st, l(1, "sealines")?)),
        "dprNo" => dpr_no(arg(a, 0), arg(a, 1)),
        "dashKpis" => dash_kpis(arg(a, 0)),
        "dprBlock" => dpr_block(arg(a, 0)),
        "dprText" => dpr_text(arg(a, 0)),
        "dashboardCells" => dashboard_cells(arg(a, 0)),
        "staleCheck" => l(0, "sheet").and_then(|sh| stale_check(sh, l(1, "cells")?, arg(a, 2))),
        "writePlan" => l(0, "sheet").and_then(|sh| write_plan(sh, l(1, "cells")?, arg(a, 2))),
        "periodEnds" => period_ends(arg(a, 0)),
        "plannedCurve" => l(1, "ends").and_then(|e| planned_curve(arg(a, 0), e)),
        "actualCurve" => l(0, "points").and_then(|p| actual_curve(p, l(1, "ends")?, dd(2)?)),
        "forecastCurve" => l(0, "steps").and_then(|st| forecast_curve(st, l(1, "ends")?, dd(2)?)),
        "spoolCurve" => l(0, "rows").and_then(|r| spool_curve(r, l(1, "ends")?, dd(2)?)),
        "logCharts" => {
            l(0, "derived").and_then(|d| log_charts(d, obj(arg(a, 1), "catOf")?, arg(a, 2)))
        }
        "scurveSheet" => scurve_sheet(arg(a, 0)),
        "scurveWrite" => l(0, "sheetNames").and_then(|n| scurve_write(n, arg(a, 1))),
        _ => return None,
    })
}
