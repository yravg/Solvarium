//! The DSV book registers (XLG-50..57), ported from `app/src/analysis/xlg/dsvRegisters.js`: spool status from the Gantt, the
//! flange-class gasket rule, the register and its per-sealine counts, tie-in counts, removal events, the spool name-variant merge, the
//! chain per sealine, the lift check, the Punch List (summary, close, certificates), the Mech. Connector fragnet (through
//! [`crate::dsv_gantt::place_hours`]) and the deliverables sheet. The JS file header is the contract.
//!
//! A `Map` result is a list of `[key, value]` entries. Not covered (refused, the JS answers): a text where the JS reads a number, a
//! register `side` other than export / receiving / removals, a gasket rule named `bySealine`.

use serde_json::{Map, Value, json};
use solvarium_fields::js;

use crate::dsv_gantt::place_hours;
use crate::dsv_log::OrdMap;
use crate::dsv_revisions::js_sort;
use crate::dsv_time::{
    Out, arg, f, get, jn, key, list, num, obj, put, round, s, s0, same, space, trim,
};

fn rules_default() -> Value {
    json!([["900#", "R70"], ["1500#", "R71"]])
}

fn txt<'a>(v: &'a Value, k: &str) -> Option<&'a str> {
    v.get(k).and_then(Value::as_str)
}

/// An [`OrdMap`] as JSON `[key, value]` entries (what `JSON.stringify` of `[...map]` writes).
pub(crate) fn entries<T>(m: OrdMap<T>, to: impl Fn(T) -> Value) -> Value {
    Value::Array(
        m.keys
            .into_iter()
            .zip(m.vals)
            .map(|((_, k), v)| json!([k, to(v)]))
            .collect(),
    )
}

/// `x ?? -Infinity` as a number
fn or_ninf(v: Option<&Value>, what: &str) -> Result<f64, String> {
    match v {
        None | Some(Value::Null) => Ok(f64::NEG_INFINITY),
        v => f(v, what),
    }
}

fn status_map(spools: &[Value], steps: &[Value]) -> Result<OrdMap<Value>, String> {
    let mut out = OrdMap::new();
    for sp in spools {
        let id = sp.get("id");
        let st: Vec<&Value> = steps.iter().filter(|x| same(x.get("spool"), id)).collect();
        if st.is_empty() {
            out.set(
                id,
                json!({ "status": "no step", "pct": null, "date": null, "steps": [] }),
            );
            continue;
        }
        let (mut w, mut p) = (0.0, 0.0);
        for x in &st {
            w += jn(x.get("weight"), "weight")?;
        }
        for x in &st {
            p += jn(x.get("weight"), "weight")? * jn(x.get("prog14"), "prog14")?;
        }
        let pct = round((p / w) * 10.0) / 10.0;
        let done = pct >= 100.0;
        let mut date = f64::NEG_INFINITY;
        for x in &st {
            let d = or_ninf(x.get(if done { "aFinish" } else { "fFinish" }), "finish")?;
            date = js::max(date, d);
        }
        let removal = txt(sp, "kind") == Some("removal");
        let status = match (removal, done, pct > 0.0) {
            (true, true, _) => "recovered",
            (true, false, true) => "wet stored",
            (false, true, _) => "installed",
            (false, false, true) => "in progress",
            _ => "planned",
        };
        let names: Vec<Value> = st
            .iter()
            .map(|x| {
                Ok(Value::from(format!(
                    "{}/{}",
                    s(x.get("sealine"))?,
                    s(x.get("code"))?
                )))
            })
            .collect::<Result<_, String>>()?;
        let date = if date.is_finite() {
            num(date)
        } else {
            Value::Null
        };
        out.set(
            id,
            json!({ "status": status, "pct": num(pct), "date": date, "steps": names }),
        );
    }
    Ok(out)
}

/// `spoolStatus(spools, steps)` as `[id, status]` entries.
pub fn spool_status(spools: &[Value], steps: &[Value]) -> Out {
    Ok(entries(status_map(spools, steps)?, |v| v))
}

/// `/^(weld|existing|mech\.? ?conn\.?|-)$/i`
fn no_flange(t: &str) -> bool {
    let l = t.to_ascii_lowercase();
    if matches!(l.as_str(), "weld" | "existing" | "-") {
        return true;
    }
    let Some(r) = l.strip_prefix("mech") else {
        return false;
    };
    let r = r.strip_prefix('.').unwrap_or(r);
    let r = r.strip_prefix(' ').unwrap_or(r);
    matches!(r, "conn" | "conn.")
}

/// `gasketOf(flange, rules = GASKET_RULES)`: the gasket of the first rule whose text the flange holds, `CHECK` for none, `null` without a
/// flange (blank, weld, existing, mech. conn.).
pub fn gasket_of(flange: Option<&Value>, rules: Option<&Value>) -> Out {
    let t0 = s0(flange)?;
    let t = trim(&t0);
    if t.is_empty() || no_flange(t) {
        return Ok(Value::Null);
    }
    let def = rules_default();
    for r in list(Some(rules.unwrap_or(&def)), "rules")? {
        let has = s(r.get(0))?;
        if t.contains(&has) {
            return Ok(r.get(1).cloned().unwrap_or(Value::Null));
        }
    }
    Ok("CHECK".into())
}

/// `s.includes(text)` without case
fn has_ci(t: &str, sub: &str) -> bool {
    t.to_ascii_lowercase().contains(sub)
}

fn new_counts() -> Map<String, Value> {
    let mut b = Map::new();
    for k in ["scope", "done"] {
        b.insert(k.into(), json!(0));
    }
    for k in ["export", "receiving", "removals"] {
        b.insert(k.into(), json!([0, 0]));
    }
    b
}

fn bump(b: &mut Map<String, Value>, k: &str, slot: usize) {
    if let Some(n) = b.get_mut(k).and_then(|a| a.get_mut(slot)) {
        *n = json!(n.as_u64().unwrap_or(0) + 1);
    }
}

fn count(b: &Map<String, Value>, k: &str, slot: usize) -> u64 {
    b.get(k)
        .and_then(|a| a.get(slot))
        .and_then(Value::as_u64)
        .unwrap_or(0)
}

fn finish_counts(b: &mut Map<String, Value>) {
    let (scope, done) = (count2(b, "scope"), count2(b, "done"));
    b.insert("remaining".into(), json!(scope - done));
    #[allow(clippy::cast_precision_loss, reason = "a count of spools")]
    let pct = if scope > 0 {
        round((done as f64 / scope as f64) * 100.0)
    } else {
        0.0
    };
    b.insert("pct".into(), num(pct));
}

fn count2(b: &Map<String, Value>, k: &str) -> i64 {
    b.get(k).and_then(Value::as_i64).unwrap_or(0)
}

/// `register(spools, steps, rules)`: `{ rows, byLine (entries), total }`.
pub fn register(spools: &[Value], steps: &[Value], rules: Option<&Value>) -> Out {
    let st = status_map(spools, steps)?;
    let mut rows = Vec::new();
    for sp in spools {
        let mut r = obj(Some(sp), "spool")?.clone();
        r.insert("gskUp".into(), gasket_of(sp.get("up"), rules)?);
        r.insert("gskDown".into(), gasket_of(sp.get("down"), rules)?);
        if let Some(Value::Object(x)) = st.find(sp.get("id")).and_then(|i| st.vals.get(i)) {
            for (k, v) in x {
                r.insert(k.clone(), v.clone());
            }
        }
        let fab = s(sp.get("fab"))?;
        let style = if txt(sp, "kind") == Some("removal") {
            "removal"
        } else if has_ci(&fab, "closing") {
            "closing"
        } else if fab.eq_ignore_ascii_case("gn") {
            "gn"
        } else {
            "new"
        };
        r.insert("style".into(), style.into());
        rows.push(r);
    }
    let mut by: OrdMap<Map<String, Value>> = OrdMap::new();
    for r in &rows {
        let line = r.get("sealine");
        let ix = match by.find(line) {
            Some(i) => i,
            None => by.set(line, new_counts()),
        };
        let Some(b) = by.vals.get_mut(ix) else {
            continue;
        };
        if r.get("kind").and_then(Value::as_str) == Some("removal") {
            bump(b, "removals", 1);
            if r.get("status").and_then(Value::as_str) == Some("recovered") {
                bump(b, "removals", 0);
            }
        } else {
            let d = r.get("status").and_then(Value::as_str) == Some("installed");
            let inc = |b: &mut Map<String, Value>, k: &str| {
                let n = count2(b, k) + 1;
                b.insert(k.into(), json!(n));
            };
            inc(b, "scope");
            if d {
                inc(b, "done");
            }
            // b[r.side]: a key of the counts that is not a pair is refused, any other side reads undefined as the JS does
            let side = match r.get("side").and_then(Value::as_str) {
                Some(x @ ("export" | "receiving" | "removals")) => x,
                Some(x @ ("scope" | "done")) => {
                    return Err(format!("register side {x} is not export or receiving"));
                }
                _ => return Err("Cannot read properties of undefined (reading '1')".into()),
            };
            bump(b, side, 1);
            if d {
                bump(b, side, 0);
            }
        }
    }
    let mut total = new_counts();
    for b in &by.vals {
        for k in ["export", "receiving", "removals"] {
            let (x, y) = (
                count(&total, k, 0) + count(b, k, 0),
                count(&total, k, 1) + count(b, k, 1),
            );
            total.insert(k.into(), json!([x, y]));
        }
    }
    let (mut sc, mut dn) = (0, 0);
    for b in &by.vals {
        sc += count2(b, "scope");
        dn += count2(b, "done");
    }
    total.insert("scope".into(), json!(sc));
    total.insert("done".into(), json!(dn));
    for b in &mut by.vals {
        finish_counts(b);
    }
    finish_counts(&mut total);
    Ok(json!({ "rows": rows, "byLine": entries(by, Value::Object), "total": total }))
}

/// `kindOf(to)`: riser (`PB-<digit>`), plem, existing (`existing` / `old` first), else spool
fn kind_of(to: &str) -> &'static str {
    let b = to.as_bytes();
    if to.starts_with("PB-") && b.get(3).is_some_and(u8::is_ascii_digit) {
        "riser"
    } else if to.starts_with("PLEM") {
        "plem"
    } else if to.starts_with("existing") || to.starts_with("old") {
        "existing"
    } else {
        "spool"
    }
}

/// `tieInCounts(spools, rules)`: a gasket a rule names but the counts do not hold reads NaN (null), as `c[g]++` does.
pub fn tie_in_counts(spools: &[Value], rules: Option<&Value>) -> Out {
    let mut c = Map::new();
    for k in [
        "total",
        "newFlanges",
        "existing",
        "R70",
        "R71",
        "CHECK",
        "risers",
        "plems",
    ] {
        c.insert(k.into(), json!(0));
    }
    let mut by = Map::new();
    let mut nan: Vec<String> = Vec::new();
    let mut inc = |c: &mut Map<String, Value>, k: &str| {
        if nan.iter().any(|x| x == k) {
            return;
        }
        match c.get(k).and_then(Value::as_f64) {
            Some(n) => {
                c.insert(k.into(), num(n + 1.0));
            }
            None => {
                c.insert(k.into(), Value::Null);
                nan.push(k.into());
            }
        }
    };
    for sp in spools {
        if txt(sp, "kind") != Some("new") {
            continue;
        }
        for (fl, to) in [
            (sp.get("up"), sp.get("from")),
            (sp.get("down"), sp.get("to")),
        ] {
            let g = gasket_of(fl, rules)?;
            if !js::truthy(Some(&g)) {
                continue;
            }
            let gk = s(Some(&g))?;
            if gk == "bySealine" {
                return Err("a gasket rule named bySealine".into());
            }
            inc(&mut c, "total");
            inc(&mut c, &gk);
            let line = s(sp.get("sealine"))?;
            let n = by.get(&line).and_then(Value::as_u64).unwrap_or(0) + 1;
            by.insert(line, json!(n));
            let k = kind_of(&s(to)?);
            inc(
                &mut c,
                if k == "existing" {
                    "existing"
                } else {
                    "newFlanges"
                },
            );
            if k == "riser" {
                inc(&mut c, "risers");
            }
            if k == "plem" {
                inc(&mut c, "plems");
            }
        }
    }
    c.insert("bySealine".into(), Value::Object(by));
    Ok(Value::Object(c))
}

/// `removalLog(spool)`: events sorted by `at` (V8's sort, `a.at - b.at`), `weightTbc` for a removal without a dry weight.
pub fn removal_log(spool: Option<&Value>) -> Out {
    obj(spool, "spool")?;
    let ev = get(spool, "events");
    let events: Vec<Value> = if js::truthy(ev) {
        list(ev, "events")?.clone()
    } else {
        Vec::new()
    };
    let at: Vec<f64> = events
        .iter()
        .map(|e| jn(e.get("at"), "at"))
        .collect::<Result<_, _>>()?;
    let mut ix: Vec<usize> = (0..events.len()).collect();
    js_sort(&mut ix, |a, b| {
        at.get(a).copied().unwrap_or(f64::NAN) - at.get(b).copied().unwrap_or(f64::NAN)
    });
    let sorted: Vec<Value> = ix.iter().filter_map(|&i| events.get(i).cloned()).collect();
    let tbc = get(spool, "kind").and_then(Value::as_str) == Some("removal")
        && js::nullish(get(spool, "dry"));
    Ok(json!({ "events": sorted, "weightTbc": tbc }))
}

fn word(c: char) -> bool {
    c.is_ascii_alphanumeric() || c == '_'
}

/// `spoolNo(text)`: the spool number of a name ('Spool 3', 'SP-03', '#3 (CS)', '3 sp'), `None` for anything else
fn spool_no(text: Option<&Value>) -> Result<Option<f64>, String> {
    let low: Vec<char> = s(text)?.to_lowercase().chars().collect();
    // .replace(/\bcs\b|\(cs\)/g, ' ')
    let mut a = String::new();
    let mut i = 0;
    while let Some(&c) = low.get(i) {
        let at = |k: usize| low.get(k).copied();
        let bound_l = i == 0 || !at(i - 1).is_some_and(word);
        if c == 'c' && at(i + 1) == Some('s') && bound_l && !at(i + 2).is_some_and(word) {
            a.push(' ');
            i += 2;
            continue;
        }
        if c == '(' && at(i + 1) == Some('c') && at(i + 2) == Some('s') && at(i + 3) == Some(')') {
            a.push(' ');
            i += 4;
            continue;
        }
        a.push(if matches!(c, '#' | '-' | '_' | '(' | ')' | '.') {
            ' '
        } else {
            c
        });
        i += 1;
    }
    let mut t = String::new();
    for w in a.split(space).filter(|w| !w.is_empty()) {
        if !t.is_empty() {
            t.push(' ');
        }
        t.push_str(w);
    }
    let digits = |r: &str| -> Option<(f64, String)> {
        let r = r.strip_prefix(' ').unwrap_or(r);
        let n = r.bytes().take_while(u8::is_ascii_digit).count();
        if n == 0 {
            return None;
        }
        let rest = r.get(n..)?;
        let v: f64 = r.get(..n)?.parse().ok()?;
        Some((v, rest.strip_prefix(' ').unwrap_or(rest).to_owned()))
    };
    for pre in ["spool", "sp", ""] {
        let Some(r) = t.strip_prefix(pre) else {
            continue;
        };
        if let Some((v, rest)) = digits(r)
            && (rest.is_empty() || rest == "spool" || (pre.is_empty() && rest == "sp"))
        {
            return Ok(Some(v));
        }
    }
    Ok(None)
}

/// `mergeVariants(mentions, spools)`: `{ bySpool (entries), unmatched }`.
pub fn merge_variants(mentions: &[Value], spools: &[Value]) -> Out {
    let mut out: OrdMap<(Vec<Value>, f64)> = OrdMap::new();
    let mut unmatched = Vec::new();
    for m in mentions {
        let mut sp = None;
        if let Some(n) = spool_no(m.get("text"))? {
            for x in spools {
                if txt(x, "kind") == Some("new")
                    && same(x.get("sealine"), m.get("sealine"))
                    && spool_no(x.get("name"))? == Some(n)
                {
                    sp = Some(x);
                    break;
                }
            }
        }
        let Some(sp) = sp else {
            unmatched.push(m.clone());
            continue;
        };
        let id = sp.get("id");
        let reg = js::truthy(m.get("register"));
        let mut sp_ = Map::new();
        put(&mut sp_, "sheet", m.get("sheet"));
        put(&mut sp_, "text", m.get("text"));
        put(&mut sp_, "rows", m.get("rows"));
        sp_.insert("register".into(), Value::Bool(reg));
        let rows = if reg {
            None
        } else {
            Some(jn(m.get("rows"), "rows")?)
        };
        let ix = match out.find(id) {
            Some(i) => i,
            None => out.set(id, (Vec::new(), 0.0)),
        };
        if let Some(e) = out.vals.get_mut(ix) {
            e.0.push(Value::Object(sp_));
            if let Some(r) = rows {
                e.1 += r;
            }
        }
    }
    let by = entries(
        out,
        |(sp, rows)| json!({ "spellings": sp, "rows": num(rows) }),
    );
    Ok(json!({ "bySpool": by, "unmatched": unmatched }))
}

/// `spoolChain(spools, sealine)`: the new spools of a sealine in flow order; throws `spool chain <sealine> loops at <id>`.
pub fn spool_chain(spools: &[Value], sealine: Option<&Value>) -> Out {
    let line: Vec<&Value> = spools
        .iter()
        .filter(|x| same(x.get("sealine"), sealine) && txt(x, "kind") == Some("new"))
        .collect();
    let mut by: OrdMap<&Value> = OrdMap::new();
    for x in &line {
        let id = x
            .get("id")
            .and_then(Value::as_str)
            .ok_or("a spool id is not a text")?;
        let code = id.strip_prefix("SP-").unwrap_or(id);
        by.set(Some(&Value::from(code)), x);
    }
    let get_code = |k: Option<&Value>| by.find(k).and_then(|i| by.vals.get(i).copied());
    let mut cur = line
        .iter()
        .copied()
        .find(|x| get_code(x.get("from")).is_none())
        .or_else(|| line.first().copied());
    let (mut out, mut seen) = (Vec::new(), Vec::new());
    while let Some(c) = cur {
        let id = key(c.get("id"));
        if seen.contains(&id) {
            return Err(format!(
                "spool chain {} loops at {}",
                s(sealine)?,
                s(c.get("id"))?
            ));
        }
        seen.push(id);
        let mut m = Map::new();
        for k in ["id", "from", "to", "up", "down"] {
            put(&mut m, k, c.get(k));
        }
        out.push(Value::Object(m));
        cur = get_code(c.get("to"));
    }
    Ok(Value::Array(out))
}

/// `liftCheck(spools, { swl })`.
pub fn lift_check(spools: &[Value], o: Option<&Value>) -> Out {
    obj(o, "options")?;
    let swl = jn(get(o, "swl"), "swl")?;
    let mut h: Option<(&Value, f64)> = None;
    for x in spools {
        if txt(x, "kind") != Some("new") || js::nullish(x.get("dry")) {
            continue;
        }
        let d = f(x.get("dry"), "dry")?;
        if h.is_none_or(|(_, hd)| d > hd) {
            h = Some((x, d));
        }
    }
    let tbc: Vec<Value> = spools
        .iter()
        .filter(|x| js::nullish(x.get("dry")))
        .map(|x| x.get("id").cloned().unwrap_or(Value::Null))
        .collect();
    let mut out = Map::new();
    match h {
        None => {
            for k in ["heaviest", "dry", "pct"] {
                out.insert(k.into(), Value::Null);
            }
        }
        Some((x, d)) => {
            put(&mut out, "heaviest", x.get("id"));
            put(&mut out, "dry", x.get("dry"));
            out.insert("pct".into(), num(round((d / swl) * 100.0)));
        }
    }
    out.insert("tbc".into(), Value::Array(tbc));
    Ok(Value::Object(out))
}

fn open(p: &Value) -> bool {
    txt(p, "status") != Some("CLOSED")
}

/// `punchSummary(items, { dueBy })`.
pub fn punch_summary(items: &[Value], o: Option<&Value>) -> Out {
    obj(o, "options")?;
    let by = jn(get(o, "dueBy"), "dueBy")?;
    let op: Vec<&Value> = items.iter().filter(|p| open(p)).collect();
    let mut due = Vec::new();
    for p in &op {
        if !js::nullish(p.get("due")) && f(p.get("due"), "due")? <= by {
            due.push(p.get("no").cloned().unwrap_or(Value::Null));
        }
    }
    Ok(json!({ "open": op.len(), "closed": items.len() - op.len(), "dueBy": due }))
}

/// `String(x || '').trim()` is empty
fn blank(v: Option<&Value>) -> Result<bool, String> {
    Ok(!js::truthy(v) || trim(&s(v)?).is_empty())
}

/// `closePunch(item, { evidence, by, at })`: the item closed; refuses without evidence, a name or a date.
pub fn close_punch(item: Option<&Value>, o: Option<&Value>) -> Out {
    obj(o, "options")?;
    let no = s(get(item, "no"))?;
    let (ev, by, at) = (get(o, "evidence"), get(o, "by"), get(o, "at"));
    if blank(ev)? {
        return Err(format!("{no}: closing needs evidence (photo or survey)"));
    }
    if blank(by)? {
        return Err(format!("{no}: closing needs the name of who closed it"));
    }
    if !at.and_then(Value::as_f64).is_some_and(f64::is_finite) {
        return Err(format!("{no}: closing needs a date"));
    }
    let mut m = obj(item, "item")?.clone();
    m.insert("status".into(), "CLOSED".into());
    put(&mut m, "evidence", ev);
    put(&mut m, "closedBy", by);
    put(&mut m, "closedAt", at);
    Ok(Value::Object(m))
}

/// `certificates(items, certs)`: each certificate with the open items of its sealine (`related` up to its first space).
pub fn certificates(items: &[Value], certs: &[Value]) -> Out {
    let mut out = Vec::new();
    for c in certs {
        let mut carries = Vec::new();
        for p in items.iter().filter(|p| open(p)) {
            let rel = txt(p, "related").ok_or("a punch item's related is not a text")?;
            let first = rel.split(' ').next().unwrap_or("");
            if same(Some(&Value::from(first)), c.get("sealine")) {
                carries.push(p.get("no").cloned().unwrap_or(Value::Null));
            }
        }
        let mut m = obj(Some(c), "certificate")?.clone();
        m.insert("carries".into(), Value::Array(carries));
        out.push(Value::Object(m));
    }
    Ok(Value::Array(out))
}

/// `fragnet(def, { predecessorFinish })`: the steps placed by the hour pass and their summary.
pub fn fragnet(def: Option<&Value>, o: Option<&Value>) -> Out {
    obj(o, "options")?;
    let pf = jn(get(o, "predecessorFinish"), "predecessorFinish")?;
    let lag = match get(def, "inLagH") {
        v if !js::truthy(v) => 0.0,
        v => f(v, "inLagH")?,
    };
    let start = pf + lag * 60.0;
    let steps = list(get(def, "steps"), "steps")?;
    let mut tasks = Vec::new();
    let mut rel = Vec::new();
    for (i, st) in steps.iter().enumerate() {
        let a = st.as_array().ok_or("a fragnet step is not a list")?;
        let mut t = Map::new();
        t.insert("id".into(), json!(i + 1));
        put(&mut t, "text", a.first());
        t.insert("dur".into(), num(jn(a.get(1), "hours")? * 60.0));
        if i == 0 {
            t.insert("snet".into(), num(start));
        }
        tasks.push(Value::Object(t));
        rel.push(a.get(2).and_then(Value::as_str) == Some("SS"));
    }
    let mut links = Vec::new();
    for i in 1..steps.len() {
        if rel.get(i) == Some(&true) {
            links.push(json!({ "from": 1, "to": i + 1, "type": "SS", "lagMin": 0 }));
            continue;
        }
        links.push(json!({ "from": i, "to": i + 1, "type": "FS", "lagMin": 0 }));
        if rel.get(i - 1) == Some(&true) && i >= 2 {
            links.push(json!({ "from": i - 1, "to": i + 1, "type": "FS", "lagMin": 0 }));
        }
    }
    let placed = place_hours(Some(&json!({ "tasks": tasks, "links": links })))?;
    let placed = placed.as_array().ok_or("placeHours gave no list")?;
    let (mut lo, mut hi) = (f64::INFINITY, f64::NEG_INFINITY);
    let mut out = Vec::new();
    for (i, p) in placed.iter().enumerate() {
        let (ps, pf) = (jn(p.get("start"), "start")?, jn(p.get("finish"), "finish")?);
        lo = js::min(lo, ps);
        hi = js::max(hi, pf);
        let mut m = Map::new();
        m.insert("no".into(), json!(i + 1));
        put(&mut m, "text", tasks.get(i).and_then(|t| t.get("text")));
        put(&mut m, "start", p.get("start"));
        put(&mut m, "finish", p.get("finish"));
        put(&mut m, "float", p.get("float"));
        out.push(Value::Object(m));
    }
    Ok(
        json!({ "steps": out, "summary": { "start": num(lo), "finish": num(hi), "hours": num((hi - lo) / 60.0) } }),
    )
}

/// `deliverables(rows)`: each row with its state (received / open) and the received count.
pub fn deliverables(rows: &[Value]) -> Out {
    let mut out = Vec::new();
    let mut got = 0;
    for r in rows {
        let rec = !js::nullish(r.get("received"));
        got += usize::from(rec);
        let mut m = obj(Some(r), "row")?.clone();
        m.insert(
            "state".into(),
            (if rec { "received" } else { "open" }).into(),
        );
        out.push(Value::Object(m));
    }
    Ok(json!({ "rows": out, "received": got }))
}

/// `archiveSheet(sheet)`: hide, never delete.
pub fn archive_sheet(sheet: Option<&Value>) -> Value {
    let mut m = Map::new();
    m.insert("op".into(), "hide".into());
    put(&mut m, "sheet", sheet);
    m.insert("state".into(), "hidden".into());
    json!([m])
}

/// `dsvRegisters.js` by name.
pub(crate) fn call(name: &str, a: &Value) -> Option<Out> {
    let l = |i: usize, w: &str| list(arg(a, i), w);
    Some(match name {
        "spoolStatus" => l(0, "spools").and_then(|sp| spool_status(sp, l(1, "steps")?)),
        "gasketOf" => gasket_of(arg(a, 0), arg(a, 1)),
        "register" => l(0, "spools").and_then(|sp| register(sp, l(1, "steps")?, arg(a, 2))),
        "tieInCounts" => l(0, "spools").and_then(|sp| tie_in_counts(sp, arg(a, 1))),
        "removalLog" => removal_log(arg(a, 0)),
        "mergeVariants" => l(0, "mentions").and_then(|m| merge_variants(m, l(1, "spools")?)),
        "spoolChain" => l(0, "spools").and_then(|sp| spool_chain(sp, arg(a, 1))),
        "liftCheck" => l(0, "spools").and_then(|sp| lift_check(sp, arg(a, 1))),
        "punchSummary" => l(0, "items").and_then(|i| punch_summary(i, arg(a, 1))),
        "closePunch" => close_punch(arg(a, 0), arg(a, 1)),
        "certificates" => l(0, "items").and_then(|i| certificates(i, l(1, "certs")?)),
        "fragnet" => fragnet(arg(a, 0), arg(a, 1)),
        "deliverables" => l(0, "rows").and_then(|r| deliverables(r)),
        "archiveSheet" => Ok(archive_sheet(arg(a, 0))),
        _ => return None,
    })
}
