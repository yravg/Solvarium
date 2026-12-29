//! Extension structural edits (`insert_activity` & `progress`) validator and applier
//! (port of `app/src/plugins/extEdits.ts`).
//!
//! Pure, zero-panic, zero external deps.

use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

pub const EXT_FIELDS: &[&str] = &["insert_activity", "progress"];
pub const MAX_INSERTS: usize = 50;
pub const MAX_LINKS: usize = 200;
pub const MAX_ROWS: usize = 500;
pub const MAX_DUR: i64 = 3650;
pub const MAX_LAG: i64 = 3650;
const LINK_TYPES: &[&str] = &["FS", "SS", "FF", "SF"];

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ExtLink {
    pub id: String,
    #[serde(rename = "type")]
    pub link_type: String,
    pub lag: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ExtInsertSpec {
    pub id: String,
    pub name: String,
    pub dur: i64,
    pub preds: Vec<ExtLink>,
    pub succs: Vec<ExtLink>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cal: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub wbs: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ExtProgressBlock {
    #[serde(rename = "statusDay")]
    pub status_day: i64,
    pub rows: Vec<Value>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ExtStructuralProposal {
    #[serde(rename = "type")]
    pub kind: String,
    pub inserts: Vec<ExtInsertSpec>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub progress: Option<ExtProgressBlock>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ExtChangeRow {
    pub key: String,
    #[serde(rename = "activityId")]
    pub activity_id: String,
    pub name: String,
    pub field: String,
    pub before: String,
    pub after: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ExtChangeResult {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub structural: Option<ExtStructuralProposal>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rows: Option<Vec<ExtChangeRow>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

fn is_valid_id(s: &str) -> bool {
    let b = s.as_bytes();
    if b.is_empty() || b.len() > 40 {
        return false;
    }
    b.iter()
        .all(|&c| c.is_ascii_alphanumeric() || matches!(c, b'.' | b'_' | b'-'))
}

fn is_iso_date(s: &str) -> bool {
    let b = s.as_bytes();
    b.len() == 10
        && b[0..4].iter().all(u8::is_ascii_digit)
        && b[4] == b'-'
        && b[5..7].iter().all(u8::is_ascii_digit)
        && b[7] == b'-'
        && b[8..10].iter().all(u8::is_ascii_digit)
}

fn int_in_range(v: Option<&Value>, lo: i64, hi: i64) -> Option<i64> {
    let v = v?;
    if let Some(n) = v.as_i64() {
        return (n >= lo && n <= hi).then_some(n);
    }
    if let Some(f) = v.as_f64()
        && f.is_finite()
        && f.fract() == 0.0
        && f >= lo as f64
        && f <= hi as f64
    {
        return Some(f as i64);
    }
    None
}

/// Validate a change set (`{ label, edits, asOf? }`) against `project`, returning the structural
/// proposal and display rows.
pub fn ext_change<F, S>(project: &Value, cs: &Value, day_of: F, solve: S) -> ExtChangeResult
where
    F: Fn(&str) -> Option<i64>,
    S: Fn(&Value) -> Result<(), String>,
{
    let bad = |error: String| ExtChangeResult {
        ok: false,
        structural: None,
        rows: None,
        error: Some(error),
    };

    let acts = project
        .get("activities")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let by_id: HashMap<String, Value> = acts
        .iter()
        .filter_map(|a| {
            a.get("id")
                .and_then(Value::as_str)
                .map(|id| (id.to_string(), a.clone()))
        })
        .collect();

    let edits = cs
        .get("edits")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let ins: Vec<&Value> = edits
        .iter()
        .filter(|e| e.get("field").and_then(Value::as_str) == Some("insert_activity"))
        .collect();
    let prog: Vec<&Value> = edits
        .iter()
        .filter(|e| e.get("field").and_then(Value::as_str) == Some("progress"))
        .collect();

    if ins.len() + prog.len() != edits.len() {
        return bad(
            "insert_activity and progress edits cannot be mixed with field edits in one change set"
                .into(),
        );
    }
    if ins.len() > MAX_INSERTS {
        return bad(format!("at most {MAX_INSERTS} activities per proposal"));
    }
    if prog.len() > MAX_ROWS {
        return bad(format!("at most {MAX_ROWS} progress rows per proposal"));
    }

    let mut new_ids: HashSet<String> = HashSet::new();
    for e in &ins {
        let Some(aid) = e.get("activityId").and_then(Value::as_str) else {
            return bad("a new activity id is 1-40 letters, digits, . _ or -".into());
        };
        if !is_valid_id(aid) {
            return bad("a new activity id is 1-40 letters, digits, . _ or -".into());
        }
        if by_id.contains_key(aid) || new_ids.contains(aid) {
            return bad(format!("activity {aid} already exists"));
        }
        new_ids.insert(aid.to_string());
    }

    let mut links = 0usize;
    let mut parse_links = |list: Option<&Value>, self_id: &str| -> Result<Vec<ExtLink>, String> {
        let Some(v) = list else {
            return Ok(Vec::new());
        };
        if v.is_null() {
            return Ok(Vec::new());
        }
        let Some(arr) = v.as_array() else {
            return Err("preds and succs are lists".into());
        };
        let mut out = Vec::with_capacity(arr.len());
        for l in arr {
            let lid = l.get("id").and_then(Value::as_str);
            let Some(lid) = lid else {
                return Err("link to an unknown activity undefined".into());
            };
            if !by_id.contains_key(lid) && !new_ids.contains(lid) {
                return Err(format!("link to an unknown activity {lid}"));
            }
            if lid == self_id {
                return Err("an activity cannot link to itself".into());
            }
            let ltype = match l.get("type") {
                None | Some(Value::Null) => "FS",
                Some(Value::String(s)) => s.as_str(),
                Some(_) => "",
            };
            if !LINK_TYPES.contains(&ltype) {
                return Err("a link type is FS, SS, FF or SF".into());
            }
            let lag = match l.get("lag") {
                None | Some(Value::Null) => 0,
                Some(v) => match int_in_range(Some(v), -MAX_LAG, MAX_LAG) {
                    Some(n) => n,
                    None => return Err("a lag is a whole number of working days".into()),
                },
            };
            links += 1;
            out.push(ExtLink {
                id: lid.to_string(),
                link_type: ltype.to_string(),
                lag,
            });
        }
        Ok(out)
    };

    let calendars = project.get("calendars").and_then(Value::as_object);
    let mut inserts = Vec::with_capacity(ins.len());
    for e in &ins {
        let aid = e.get("activityId").and_then(Value::as_str).unwrap_or("");
        let after = e.get("after").and_then(Value::as_object);
        let name = after
            .and_then(|o| o.get("name"))
            .and_then(Value::as_str)
            .unwrap_or("");
        if name.trim().is_empty() || name.chars().count() > 120 {
            return bad("a new activity needs a name (at most 120 characters)".into());
        }
        let Some(dur) = int_in_range(after.and_then(|o| o.get("dur")), 0, MAX_DUR) else {
            return bad(format!(
                "a duration is a whole number of working days, 0 to {MAX_DUR}"
            ));
        };
        let cal = match after.and_then(|o| o.get("cal")) {
            None | Some(Value::Null) => None,
            Some(v) => {
                let cs = v.as_str().unwrap_or("");
                if !calendars.is_some_and(|c| c.contains_key(cs)) {
                    return bad(format!("no calendar {cs}"));
                }
                Some(cs.to_string())
            }
        };
        let preds = match parse_links(after.and_then(|o| o.get("preds")), aid) {
            Ok(v) => v,
            Err(err) => return bad(err),
        };
        let succs = match parse_links(after.and_then(|o| o.get("succs")), aid) {
            Ok(v) => v,
            Err(err) => return bad(err),
        };
        let wbs = after
            .and_then(|o| o.get("wbs"))
            .and_then(Value::as_str)
            .map(|s| s.chars().take(120).collect::<String>());
        inserts.push(ExtInsertSpec {
            id: aid.to_string(),
            name: name.trim().to_string(),
            dur,
            preds,
            succs,
            cal,
            wbs,
        });
    }
    if links > MAX_LINKS {
        return bad(format!("at most {MAX_LINKS} links per proposal"));
    }

    let mut progress: Option<ExtProgressBlock> = None;
    if !prog.is_empty() {
        let as_of = cs.get("asOf").and_then(Value::as_str);
        let sd = as_of.filter(|s| is_iso_date(s)).and_then(&day_of);
        let Some(sd) = sd.filter(|&d| d >= 0) else {
            return bad(
                "a progress change set needs asOf, the data date (YYYY-MM-DD, on or after the project start)"
                    .into(),
            );
        };
        let as_of_str = as_of.unwrap_or("");
        let mut p_rows = Vec::with_capacity(prog.len());
        let mut seen: HashSet<String> = HashSet::new();
        for e in &prog {
            let aid = e.get("activityId").and_then(Value::as_str).unwrap_or("");
            let Some(a) = by_id.get(aid) else {
                return bad(format!("no activity {aid}"));
            };
            if !seen.insert(aid.to_string()) {
                return bad(format!("{aid} is reported twice"));
            }
            if a.get("status").and_then(Value::as_str) == Some("Complete") {
                return bad(format!("{aid} is complete: its progress is locked"));
            }
            let after = e.get("after").and_then(Value::as_object);
            let mut row = Map::new();
            row.insert("id".into(), json!(aid));
            if let Some(pct_v) = after.and_then(|o| o.get("pct")).filter(|v| !v.is_null()) {
                let Some(pct) = pct_v.as_f64().filter(|&p| (0.0..=100.0).contains(&p)) else {
                    return bad("percent complete is 0 to 100".into());
                };
                row.insert("pct".into(), json!(pct));
            }
            for (k, off) in [("actStart", 0i64), ("actFinish", 1i64)] {
                if let Some(dv) = after.and_then(|o| o.get(k)).filter(|v| !v.is_null()) {
                    let d = dv.as_str().filter(|s| is_iso_date(s)).and_then(&day_of);
                    let Some(d) = d else {
                        return bad(format!("{k} is YYYY-MM-DD"));
                    };
                    if d > sd {
                        return bad(format!("{aid} {k} is after the data date {as_of_str}"));
                    }
                    row.insert(k.into(), json!(d + off));
                }
            }
            let s_val = row.get("actStart").and_then(Value::as_i64);
            let f_val = row.get("actFinish").and_then(Value::as_i64);
            if let (Some(sv), Some(fv)) = (s_val, f_val)
                && fv <= sv
            {
                return bad(format!("{aid} finishes before it starts"));
            }
            if row.len() == 1 {
                return bad(format!("{aid}: give pct, actStart or actFinish"));
            }
            p_rows.push(Value::Object(row));
        }
        progress = Some(ExtProgressBlock {
            status_day: sd,
            rows: p_rows,
        });
    }

    let structural = ExtStructuralProposal {
        kind: "ext".into(),
        inserts,
        progress,
    };
    let applied = apply_ext(project, &structural);
    if let Err(err) = solve(&applied) {
        return bad(format!("the change does not solve: {err}"));
    }

    let mut rows = Vec::new();
    for n in &structural.inserts {
        let pred_part = if n.preds.is_empty() {
            String::new()
        } else {
            let ids: Vec<&str> = n.preds.iter().map(|p| p.id.as_str()).collect();
            format!(" after {}", ids.join(", "))
        };
        rows.push(ExtChangeRow {
            key: format!("n{}", n.id),
            activity_id: n.id.clone(),
            name: format!("{} {}", n.id, n.name),
            field: "new activity".into(),
            before: String::new(),
            after: format!("{}d{pred_part}", n.dur),
        });
    }
    if let Some(ref p) = structural.progress {
        for r in &p.rows {
            let rid = r.get("id").and_then(Value::as_str).unwrap_or("");
            let aname = by_id
                .get(rid)
                .and_then(|a| a.get("name"))
                .and_then(Value::as_str)
                .unwrap_or("");
            let mut parts = Vec::new();
            if let Some(pct) = r.get("pct").and_then(Value::as_f64) {
                if pct.fract() == 0.0 {
                    parts.push(format!("{} %", pct as i64));
                } else {
                    parts.push(format!("{pct} %"));
                }
            }
            if r.get("actFinish").is_some() {
                parts.push("finished".into());
            } else if r.get("actStart").is_some() {
                parts.push("started".into());
            }
            rows.push(ExtChangeRow {
                key: format!("p{rid}"),
                activity_id: rid.to_string(),
                name: format!("{rid} {aname}"),
                field: "progress".into(),
                before: String::new(),
                after: parts.join(", "),
            });
        }
    }

    ExtChangeResult {
        ok: true,
        structural: Some(structural),
        rows: Some(rows),
        error: None,
    }
}

/// Apply structural `{ type: 'ext' }` inserts onto a cloned project JSON value.
#[must_use]
pub fn apply_ext(project: &Value, s: &ExtStructuralProposal) -> Value {
    let mut out = project.clone();
    let default_cal = project
        .get("defaultCal")
        .and_then(Value::as_str)
        .unwrap_or("default")
        .to_string();

    let mut acts: Vec<Value> = project
        .get("activities")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let mut existing: HashSet<String> = acts
        .iter()
        .filter_map(|a| a.get("id").and_then(Value::as_str).map(String::from))
        .collect();
    let new_ids: HashSet<String> = s.inserts.iter().map(|n| n.id.clone()).collect();

    for n in &s.inserts {
        if existing.contains(&n.id) {
            continue;
        }
        let preds: Vec<Value> = n
            .preds
            .iter()
            .filter(|p| existing.contains(&p.id) || new_ids.contains(&p.id))
            .map(|p| json!({ "id": p.id, "type": p.link_type, "lag": p.lag }))
            .collect();
        let neu = json!({
            "id": n.id,
            "name": n.name,
            "dur": n.dur,
            "preds": preds,
            "req": {},
            "crash": null,
            "cal": n.cal.clone().unwrap_or_else(|| default_cal.clone()),
            "wbs": n.wbs.clone().unwrap_or_default(),
            "codes": [],
        });
        existing.insert(n.id.clone());
        acts.push(neu);
    }

    for n in &s.inserts {
        for l in &n.succs {
            if let Some(target) = acts
                .iter_mut()
                .find(|a| a.get("id").and_then(Value::as_str) == Some(l.id.as_str()))
            {
                let preds = target
                    .as_object_mut()
                    .and_then(|o| o.entry("preds").or_insert_with(|| json!([])).as_array_mut());
                if let Some(arr) = preds {
                    let already = arr
                        .iter()
                        .any(|p| p.get("id").and_then(Value::as_str) == Some(n.id.as_str()));
                    if !already {
                        arr.push(json!({ "id": n.id, "type": l.link_type, "lag": l.lag }));
                    }
                }
            }
        }
    }

    if let Some(obj) = out.as_object_mut() {
        obj.insert("activities".into(), Value::Array(acts));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_and_applies_insert_activity() {
        let proj = json!({
            "defaultCal": "std",
            "calendars": { "std": {} },
            "activities": [
                { "id": "A1", "name": "Start", "dur": 5, "preds": [] },
                { "id": "A2", "name": "End", "dur": 3, "preds": [{ "id": "A1", "type": "FS", "lag": 0 }] }
            ]
        });
        let cs = json!({
            "label": "Add inspection",
            "edits": [{
                "field": "insert_activity",
                "activityId": "A1B",
                "after": {
                    "name": "Inspection",
                    "dur": 2,
                    "preds": [{ "id": "A1" }],
                    "succs": [{ "id": "A2", "type": "FS", "lag": 1 }]
                }
            }]
        });
        let r = ext_change(&proj, &cs, |_| Some(10), |_| Ok(()));
        assert!(r.ok, "err: {:?}", r.error);
        let applied = apply_ext(&proj, r.structural.as_ref().unwrap());
        assert_eq!(applied["activities"].as_array().unwrap().len(), 3);
    }

    #[test]
    fn rejects_mixed_and_self_link() {
        let proj =
            json!({ "activities": [{ "id": "A1", "name": "Start", "dur": 5, "preds": [] }] });
        let r = ext_change(
            &proj,
            &json!({"edits": [{"field": "dur", "activityId": "A1"}]}),
            |_| Some(0),
            |_| Ok(()),
        );
        assert!(!r.ok);
    }
}
