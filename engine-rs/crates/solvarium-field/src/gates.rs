//! Gates on the look-ahead = `app/src/analysis/xlg/fieldGates.js` (`mwsChain`, `passagePlans`, `handover`, `gateWarnings`,
//! `lookahead`). A gate is a document, not a date: every date comes from a register or a signed document, and nothing here marks
//! a gate passed. Limit: the earliest CoA / RFI of a platform is picked by its date text; two or more with a date that is not text
//! are refused ([`FieldError::Unsortable`]), where the JS order would depend on the engine's sort.

use serde_json::{Map, Value, json};

use crate::util::{at_moment, day_no, moment_iso};
use crate::{FieldError, arr, cmp_js, int, js_eq, js_str, num, num_str, or_str, put, text, truthy};

fn is_coa(c: &Value) -> bool {
    let t = if truthy(c.get("type")) {
        js_str(c.get("type")).to_lowercase()
    } else {
        String::new()
    };
    let id = if truthy(c.get("id")) {
        js_str(c.get("id")).to_lowercase()
    } else {
        String::new()
    };
    t.contains("coa") || t.contains("certificate of approval") || id.starts_with("coa-")
}

/// The first of `list` after a stable sort by `date` (JS `.sort(by('date'))[0]`)
fn earliest(list: Vec<&Value>) -> Result<Option<&Value>, FieldError> {
    if list.len() > 1
        && list
            .iter()
            .any(|x| !matches!(x.get("date"), Some(Value::String(_))))
    {
        return Err(FieldError::Unsortable("date"));
    }
    Ok(list.into_iter().reduce(|a, b| {
        let (x, y) = (js_str(a.get("date")), js_str(b.get("date")));
        if cmp_js(&y, &x).is_lt() { b } else { a }
    }))
}

/// `mwsChain({ certs, rfis, installs })` -> one row per platform: CoA, RFI, install, planned, complete, held
///
/// # Errors
/// [`FieldError::BadInput`] for a list that is not an array, [`FieldError::Unsortable`] as the module header says.
pub fn mws_chain(input: &Value) -> Result<Value, FieldError> {
    let certs = arr(input.get("certs"), "certs")?;
    let rfis = arr(input.get("rfis"), "rfis")?;
    let installs = arr(input.get("installs"), "installs")?;
    let mut plats: Vec<&Value> = Vec::new();
    for p in certs
        .iter()
        .filter(|c| is_coa(c))
        .chain(rfis)
        .chain(installs)
        .filter_map(|x| x.get("platform"))
        .filter(|p| truthy(Some(p)))
    {
        if !plats.iter().any(|x| js_eq(Some(x), Some(p))) {
            plats.push(p);
        }
    }
    plats.sort_by(|a, b| cmp_js(&js_str(Some(a)), &js_str(Some(b))));
    let mut out = Vec::new();
    for p in plats {
        let on = |x: &&Value| js_eq(x.get("platform"), Some(p));
        let coa = earliest(certs.iter().filter(|c| is_coa(c)).filter(on).collect())?;
        let rfi = earliest(rfis.iter().filter(on).collect())?;
        let ins = installs.iter().find(on);
        let install = ins
            .filter(|i| truthy(i.get("date")))
            .and_then(|i| i.get("date"))
            .cloned()
            .unwrap_or(Value::Null);
        let planned = ins
            .filter(|i| !truthy(i.get("date")))
            .and_then(|i| i.get("planned"))
            .filter(|x| truthy(Some(x)))
            .cloned()
            .unwrap_or(Value::Null);
        let coa_id = coa
            .and_then(|c| c.get("id"))
            .filter(|x| truthy(Some(x)))
            .or_else(|| ins.and_then(|i| i.get("coa")).filter(|x| truthy(Some(x))))
            .cloned()
            .unwrap_or(Value::Null);
        let mut m = Map::new();
        m.insert("platform".into(), p.clone());
        m.insert("coaId".into(), coa_id);
        m.insert(
            "coa".into(),
            coa.map_or(Value::Null, |c| {
                let mut o = Map::new();
                put(&mut o, "id", c.get("id"));
                put(&mut o, "date", c.get("date"));
                o.insert("scan".into(), truthy(c.get("scan")).into());
                Value::Object(o)
            }),
        );
        match rfi {
            None => {
                m.insert("rfi".into(), Value::Null);
            }
            Some(r) => put(&mut m, "rfi", r.get("date")),
        }
        m.insert(
            "complete".into(),
            (coa.is_some() && rfi.is_some() && truthy(Some(&install))).into(),
        );
        m.insert(
            "held".into(),
            (truthy(Some(&planned)) && coa.is_none()).into(),
        );
        m.insert("install".into(), install);
        m.insert("planned".into(), planned);
        out.push(Value::Object(m));
    }
    Ok(Value::Array(out))
}

/// `passagePlans(plans, { leadMin })` -> `{ routes, approved, cancelled, pending, plans }`; the last approval is due `leadMin`
/// minutes (720 by default) before the transit.
///
/// # Errors
/// [`FieldError::BadInput`] for plans or steps that are not arrays, or a `leadMin` that is not a whole number.
pub fn passage_plans(plans: Option<&Value>, lead_min: Option<&Value>) -> Result<Value, FieldError> {
    let lead = if lead_min.is_some() {
        int(lead_min, "leadMin")?
    } else {
        720
    };
    let mut out = Vec::new();
    for pl in arr(plans, "plans")? {
        let steps = if truthy(pl.get("steps")) {
            arr(pl.get("steps"), "steps")?
        } else {
            &[]
        };
        let done = steps.iter().filter(|s| truthy(s.get("date"))).count();
        let status = if truthy(pl.get("status")) {
            js_str(pl.get("status"))
        } else {
            String::new()
        };
        let cancelled = status.to_lowercase().contains("cancel");
        let t = at_moment(&text(pl.get("transit")));
        let pending = if cancelled {
            Value::Null
        } else {
            steps
                .iter()
                .find(|s| !truthy(s.get("date")))
                .and_then(|s| s.get("who"))
                .filter(|w| truthy(Some(w)))
                .cloned()
                .unwrap_or(Value::Null)
        };
        let mut m = Map::new();
        put(&mut m, "id", pl.get("id"));
        put(&mut m, "route", pl.get("route"));
        m.insert("cancelled".into(), cancelled.into());
        m.insert("steps".into(), steps.len().into());
        m.insert("done".into(), done.into());
        m.insert(
            "approved".into(),
            (!cancelled && !steps.is_empty() && done == steps.len()).into(),
        );
        m.insert("pendingWith".into(), pending);
        m.insert(
            "transit".into(),
            t.map_or(Value::Null, |t| moment_iso(t).into()),
        );
        m.insert(
            "neededBy".into(),
            t.map_or(Value::Null, |t| moment_iso(t - lead).into()),
        );
        out.push(Value::Object(m));
    }
    let count = |f: &dyn Fn(&Value) -> bool| out.iter().filter(|p| f(p)).count();
    let flag = |p: &Value, k: &str| p.get(k) == Some(&Value::Bool(true));
    Ok(json!({
        "routes": out.len(),
        "approved": count(&|p| flag(p, "approved")),
        "cancelled": count(&|p| flag(p, "cancelled")),
        "pending": count(&|p| !flag(p, "cancelled") && !flag(p, "approved")),
        "plans": out,
    }))
}

/// `handover(h, { firstNo })` -> `{ platform, effective, rows, siteLag, qcLag, qcPending }`: one punch-list row per open item,
/// days from the effective date to the site and QC memos.
///
/// # Errors
/// [`FieldError::NotADate`] for a memo or effective date that is not a real day, [`FieldError::BadInput`] for a punch list that
/// is not an array or a `firstNo` that is not a whole number.
pub fn handover(h: &Value, first_no: Option<&Value>) -> Result<Value, FieldError> {
    let first = if first_no.is_some() {
        int(first_no, "firstNo")?
    } else {
        1
    };
    let lag = |d: Option<&Value>| -> Result<Value, FieldError> {
        if truthy(d) && truthy(h.get("effective")) {
            Ok(num(
                (day_no(&js_str(d))? - day_no(&js_str(h.get("effective")))?) as f64,
            ))
        } else {
            Ok(Value::Null)
        }
    };
    let punch = if truthy(h.get("punch")) {
        arr(h.get("punch"), "punch")?
    } else {
        &[]
    };
    let prefix = if truthy(h.get("prefix")) {
        js_str(h.get("prefix"))
    } else {
        "A-F-".into()
    };
    let mut rows = Vec::new();
    for (i, t) in (0_i64..).zip(punch) {
        let no = num_str((first + i) as f64);
        let mut m = Map::new();
        m.insert("id".into(), format!("{prefix}{no:0>3}").into());
        m.insert(
            "name".into(),
            format!("Punch {}: {}", i + 1, js_str(Some(t))).into(),
        );
        m.insert("vessel".into(), or_str(h.get("vessel"), ""));
        put(&mut m, "from", h.get("effective"));
        m.insert(
            "gate".into(),
            format!("HO-{}", js_str(h.get("platform"))).into(),
        );
        rows.push(Value::Object(m));
    }
    let mut m = Map::new();
    put(&mut m, "platform", h.get("platform"));
    put(&mut m, "effective", h.get("effective"));
    m.insert("rows".into(), Value::Array(rows));
    m.insert("siteLag".into(), lag(h.get("siteMemo"))?);
    m.insert("qcLag".into(), lag(h.get("qcMemo"))?);
    m.insert("qcPending".into(), (!truthy(h.get("qcMemo"))).into());
    Ok(Value::Object(m))
}

/// `gateWarnings({ chain, handovers, certs })` -> `{ missing: [{ kind, id, for }], scans: [{ id, file }] }`
///
/// # Errors
/// [`FieldError::BadInput`] for a list that is not an array.
pub fn gate_warnings(input: &Value) -> Result<Value, FieldError> {
    let mut missing = Vec::new();
    let miss = |kind: &str, id: Value, p: Option<&Value>| {
        let mut m = Map::new();
        m.insert("kind".into(), kind.into());
        m.insert("id".into(), id);
        put(&mut m, "for", p);
        Value::Object(m)
    };
    for c in arr(input.get("chain"), "chain")?
        .iter()
        .filter(|c| truthy(c.get("planned")))
    {
        if !truthy(c.get("coa")) {
            missing.push(miss(
                "CoA",
                c.get("coaId")
                    .filter(|x| truthy(Some(x)))
                    .cloned()
                    .unwrap_or(Value::Null),
                c.get("platform"),
            ));
        }
        if !truthy(c.get("rfi")) {
            missing.push(miss("RFI", Value::Null, c.get("platform")));
        }
    }
    for h in arr(input.get("handovers"), "handovers")?
        .iter()
        .filter(|h| truthy(h.get("qcPending")))
    {
        missing.push(miss("QC memo", Value::Null, h.get("platform")));
    }
    let scans: Vec<Value> = arr(input.get("certs"), "certs")?
        .iter()
        .filter(|c| truthy(c.get("scan")))
        .map(|c| {
            let mut m = Map::new();
            put(&mut m, "id", c.get("id"));
            m.insert("file".into(), or_str(c.get("file"), ""));
            Value::Object(m)
        })
        .collect();
    Ok(json!({ "missing": missing, "scans": scans }))
}

fn gate_row(a: &Value, status: String, held: bool, open: bool) -> Value {
    let mut m = Map::new();
    put(&mut m, "id", a.get("id"));
    put(&mut m, "gate", a.get("gate"));
    m.insert("status".into(), status.into());
    m.insert("held".into(), held.into());
    m.insert("open".into(), open.into());
    Value::Object(m)
}

/// `lookahead(activities, { certs, chain, pp, handovers })` -> `[{ id, gate, status, held, open }]` for the activities that
/// name a gate (a passage plan, a handover `HO-<platform>`, a certificate id or a CoA the chain waits for).
///
/// # Errors
/// [`FieldError::BadInput`] for a list that is not an array or a handover without rows.
pub fn lookahead(activities: Option<&Value>, reg: &Value) -> Result<Value, FieldError> {
    let certs = arr(reg.get("certs"), "certs")?;
    let chain = arr(reg.get("chain"), "chain")?;
    let handovers = arr(reg.get("handovers"), "handovers")?;
    let plans = match reg.get("pp") {
        None => &[][..],
        Some(pp) => arr(Some(pp.get("plans").unwrap_or(&Value::Null)), "pp.plans")?,
    };
    let mut out = Vec::new();
    for a in arr(activities, "activities")? {
        let g = a.get("gate");
        if !truthy(g) || g.and_then(Value::as_str) == Some("-") {
            continue;
        }
        if let Some(p) = plans.iter().find(|p| js_eq(p.get("id"), g)) {
            let ok = truthy(p.get("approved"));
            out.push(gate_row(
                a,
                format!("{} / {}", js_str(p.get("done")), js_str(p.get("steps"))),
                !ok,
                !ok,
            ));
            continue;
        }
        if let Some(h) = handovers.iter().find(|h| {
            js_eq(
                Some(&Value::String(format!("HO-{}", js_str(h.get("platform"))))),
                g,
            )
        }) {
            let n = h
                .get("rows")
                .and_then(Value::as_array)
                .ok_or(FieldError::BadInput("handovers.rows"))?
                .len();
            out.push(if truthy(a.get("punch")) {
                gate_row(a, format!("{n} open"), false, n > 0)
            } else {
                gate_row(a, "Effective".into(), false, false)
            });
            continue;
        }
        let cert = certs.iter().find(|c| js_eq(c.get("id"), g));
        let link = chain.iter().find(|c| {
            js_eq(c.get("coaId"), g)
                || (truthy(c.get("coa")) && js_eq(c.get("coa").and_then(|x| x.get("id")), g))
        });
        let complete = link.is_some_and(|l| truthy(l.get("complete")));
        out.push(match (cert, link) {
            (None, Some(l)) if truthy(l.get("held")) => gate_row(a, "Blocked".into(), true, true),
            (Some(_), _) => gate_row(
                a,
                if complete { "Complete" } else { "In register" }.into(),
                false,
                !complete,
            ),
            _ => gate_row(a, "Not in register".into(), true, true),
        });
    }
    Ok(Value::Array(out))
}
