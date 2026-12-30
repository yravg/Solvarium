//! Keeping the Spider JSON source live when the day-grid project is edited
//! (port of `app/src/io/spiderEdit.ts`).
//!
//! Computes the diff between a `base` project (what `spiderSource` describes) and the edited
//! `project`, applying every covered edit (`duration`, `lag`, `link-add`, `link-remove`,
//! `activity-add`, `activity-remove`, `capacity`, `demand`, `calendar`, `name`, `constraint`)
//! and recording any uncovered edits (`constraint-other`, `calendar-unknown`, `demand-crew`).

use std::collections::{BTreeMap, HashSet};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

pub const EDIT_KINDS_COVERED: [&str; 11] = [
    "duration",
    "lag",
    "link-add",
    "link-remove",
    "activity-add",
    "activity-remove",
    "capacity",
    "demand",
    "calendar",
    "name",
    "constraint",
];

pub const EDIT_KINDS_UNCOVERED: [&str; 3] = ["constraint-other", "calendar-unknown", "demand-crew"];

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SpiderEditEntry {
    pub kind: String,
    pub id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub to: Option<Value>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SyncSpiderResult {
    pub project: Value,
    pub applied: Vec<SpiderEditEntry>,
    pub unsupported: Vec<SpiderEditEntry>,
    pub changed: bool,
}

fn str_v(v: Option<&Value>) -> String {
    match v {
        None | Some(Value::Null) => String::new(),
        Some(Value::String(s)) => s.clone(),
        Some(Value::Number(n)) => n.to_string(),
        Some(Value::Bool(b)) => b.to_string(),
        Some(other) => other.to_string(),
    }
}

fn nz(v: Option<&Value>) -> f64 {
    match v {
        Some(Value::Number(n)) => n.as_f64().filter(|x| x.is_finite()).unwrap_or(0.0),
        Some(Value::String(s)) => s
            .parse::<f64>()
            .ok()
            .filter(|x| x.is_finite())
            .unwrap_or(0.0),
        _ => 0.0,
    }
}

fn fmt_num6(x: f64) -> String {
    let rounded = (x * 1_000_000.0).round() / 1_000_000.0;
    if rounded.fract() == 0.0 && rounded.abs() < 1e15 {
        format!("{}", rounded as i64)
    } else {
        format!("{rounded}")
    }
}

fn type_to_spider(t: &str) -> &'static str {
    match t {
        "SS" => "Start-Start",
        "FF" => "Finish-Finish",
        "SF" => "Start-Finish",
        _ => "Finish-Start",
    }
}

/// Format an ISO start date + day offset into Spider's `"MM/DD/YY 08:00:00"` date string.
pub fn format_spider_dir_date(start_iso: &str, day_offset: i64) -> Option<String> {
    if start_iso.len() < 10 {
        return None;
    }
    let y: i64 = start_iso[0..4].parse().ok()?;
    let m: i64 = start_iso[5..7].parse().ok()?;
    let d: i64 = start_iso[8..10].parse().ok()?;
    // Hinnant days_from_civil
    let y_adj = if m <= 2 { y - 1 } else { y };
    let era = if y_adj >= 0 { y_adj } else { y_adj - 399 } / 400;
    let yoe = (y_adj - era * 400) as u64;
    let m_adj = if m > 2 { m - 3 } else { m + 9 } as u64;
    let doy = (153 * m_adj + 2) / 5 + (d as u64) - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    let days = era * 146_097 + (doe as i64) - 719_468 + day_offset;
    // civil_from_days
    let z = days + 719_468;
    let era2 = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe2 = (z - era2 * 146_097) as u64;
    let yoe2 = (doe2 - doe2 / 1460 + doe2 / 36524 - doe2 / 146_096) / 365;
    let mut y2 = (yoe2 as i64) + era2 * 400;
    let doy2 = doe2 - (365 * yoe2 + yoe2 / 4 - yoe2 / 100);
    let mp = (5 * doy2 + 2) / 153;
    let d2 = doy2 - (153 * mp + 2) / 5 + 1;
    let m2 = if mp < 10 { mp + 3 } else { mp - 9 };
    if m2 <= 2 {
        y2 += 1;
    }
    let yy = y2.rem_euclid(100);
    Some(format!("{m2:02}/{d2:02}/{yy:02} 00:00:00"))
}

struct CstrSummary {
    snet: Option<i64>,
    fnlt: Option<i64>,
    other: Vec<String>,
}

fn cstr_of(a: &Value) -> CstrSummary {
    let mut snet = None;
    let mut fnlt = None;
    let mut other = Vec::new();
    for key in ["cstr", "cstr2"] {
        if let Some(c) = a.get(key).and_then(Value::as_object)
            && let Some(t) = c.get("type").and_then(Value::as_str)
        {
            let day = c.get("day").and_then(Value::as_i64);
            match t {
                "SNET" => snet = day,
                "FNLT" => fnlt = day,
                _ => other.push(format!(
                    "{t}:{}",
                    day.map(|d| d.to_string()).unwrap_or_default()
                )),
            }
        }
    }
    other.sort();
    CstrSummary { snet, fnlt, other }
}

fn pred_key(p: &Value) -> String {
    format!(
        "{}|{}",
        str_v(p.get("id")),
        p.get("type").and_then(Value::as_str).unwrap_or("FS")
    )
}

fn is_active_link(l: &Value, pc: &str, sc: &str, ltype: &str) -> bool {
    let use_in_sched = str_v(l.get("f_UseInSched"));
    let tsf = str_v(l.get("TypeSF"));
    str_v(l.get("PredCode")) == pc
        && str_v(l.get("SuccCode")) == sc
        && (use_in_sched.is_empty() || use_in_sched != "No")
        && (tsf == type_to_spider(ltype) || (tsf.is_empty() && ltype == "FS"))
}

/// Sync day-grid edits from `project` into `project.spiderSource` given the `base` day-grid
/// snapshot that `spiderSource` currently describes (matching `syncSpiderSource`).
pub fn sync_spider_source_with_base(project: &Value, base: &Value) -> SyncSpiderResult {
    let Some(src) = project.get("spiderSource").filter(|v| v.is_object()) else {
        return SyncSpiderResult {
            project: project.clone(),
            applied: Vec::new(),
            unsupported: Vec::new(),
            changed: false,
        };
    };

    let mut out = src.clone();
    let mut applied: Vec<SpiderEditEntry> = Vec::new();
    let mut unsupported: Vec<SpiderEditEntry> = Vec::new();

    let mut base_act: BTreeMap<String, &Value> = BTreeMap::new();
    let mut base_act_order: Vec<String> = Vec::new();
    if let Some(arr) = base.get("activities").and_then(Value::as_array) {
        for a in arr {
            let id = str_v(a.get("id"));
            base_act_order.push(id.clone());
            base_act.insert(id, a);
        }
    }
    let mut cur_act: BTreeMap<String, &Value> = BTreeMap::new();
    let cur_acts_vec: Vec<&Value> = project
        .get("activities")
        .and_then(Value::as_array)
        .map(|arr| arr.iter().collect())
        .unwrap_or_default();
    for a in &cur_acts_vec {
        cur_act.insert(str_v(a.get("id")), *a);
    }

    // Build calendar hpd lookup
    let mut hpd_by_cal: BTreeMap<String, f64> = BTreeMap::new();
    let mut cal_codes: HashSet<String> = HashSet::new();
    {
        let mut wk_map: BTreeMap<String, &Value> = BTreeMap::new();
        if let Some(wks) = out.get("weeks").and_then(Value::as_array) {
            for w in wks {
                wk_map.insert(str_v(w.get("Code")), w);
            }
        }
        if let Some(cals) = out.get("calendars").and_then(Value::as_array) {
            for c in cals {
                let code = str_v(c.get("Code"));
                cal_codes.insert(code.clone());
                let w = wk_map.get(&str_v(c.get("WeekCode"))).copied();
                let mut h = nz(c.get("MeanWorkDay"));
                if h == 0.0 {
                    h = w.map_or(0.0, |wv| nz(wv.get("MeanWorkDay")));
                }
                if h == 0.0 {
                    let wh = {
                        let v = nz(c.get("WorkHours"));
                        if v != 0.0 {
                            v
                        } else {
                            w.map_or(0.0, |wv| nz(wv.get("WorkHours")))
                        }
                    };
                    let wd = {
                        let v = nz(c.get("WorkDays"));
                        if v != 0.0 {
                            v
                        } else {
                            w.map_or(0.0, |wv| nz(wv.get("WorkDays")))
                        }
                    };
                    if wd != 0.0 {
                        h = wh / wd;
                    }
                }
                if h != 0.0 {
                    hpd_by_cal.insert(code, h);
                }
            }
        }
    }

    let default_cal = str_v(base.get("defaultCal"));
    let main_cal = out
        .get("obsCont")
        .and_then(Value::as_array)
        .and_then(|a| a.first())
        .map(|r| str_v(r.get("Calen")))
        .filter(|s| !s.is_empty())
        .or_else(|| {
            out.get("calendars")
                .and_then(Value::as_array)
                .and_then(|arr| {
                    arr.iter()
                        .find(|c| str_v(c.get("Main")) == "Main")
                        .or_else(|| arr.first())
                        .map(|c| str_v(c.get("Code")))
                })
        })
        .unwrap_or_default();

    let crew_acts: HashSet<String> = out
        .get("assignsResourcesMults")
        .and_then(Value::as_array)
        .map(|arr| arr.iter().map(|r| str_v(r.get("OperCode"))).collect())
        .unwrap_or_default();

    let start_iso = project
        .get("startDate")
        .and_then(Value::as_str)
        .or_else(|| base.get("startDate").and_then(Value::as_str))
        .unwrap_or("");

    let ensure_cal = |key: &str,
                      out_obj: &mut Value,
                      cal_codes: &mut HashSet<String>,
                      hpd_by_cal: &mut BTreeMap<String, f64>|
     -> bool {
        if cal_codes.contains(key) {
            return true;
        }
        let (name, hours, days): (&str, usize, [u8; 7]) = match key {
            "wd5" => ("5-day week", 8, [1, 1, 1, 1, 1, 0, 0]),
            "all7" => ("24/7", 24, [1, 1, 1, 1, 1, 1, 1]),
            _ => return false,
        };
        let day_keys = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
        let wd: usize = days.iter().map(|&d| d as usize).sum();
        let h_str = hours.to_string();
        let mut week = json!({
            "Code": key,
            "Name": name,
            "MeanWorkDay": h_str,
            "WorkDays": wd.to_string(),
            "WorkHours": (wd * hours).to_string(),
        });
        let mut cal = json!({
            "Code": key,
            "Name": name,
            "MeanWorkDay": h_str,
            "WorkDays": wd.to_string(),
            "WorkHours": (wd * hours).to_string(),
            "Main": "No",
            "WeekCode": key,
        });
        for (i, dk) in day_keys.iter().enumerate() {
            if days[i] != 0 {
                if let Some(wm) = week.as_object_mut() {
                    wm.insert((*dk).to_string(), json!(h_str));
                }
                if let Some(cm) = cal.as_object_mut() {
                    cm.insert((*dk).to_string(), json!(h_str));
                }
            }
        }
        if let Some(obj) = out_obj.as_object_mut() {
            if let Some(arr) = obj
                .entry("weeks".to_string())
                .or_insert_with(|| Value::Array(Vec::new()))
                .as_array_mut()
            {
                arr.push(week);
            }
            if let Some(arr) = obj
                .entry("calendars".to_string())
                .or_insert_with(|| Value::Array(Vec::new()))
                .as_array_mut()
            {
                arr.push(cal);
            }
            if let Some(d_arr) = obj
                .entry("days".to_string())
                .or_insert_with(|| Value::Array(Vec::new()))
                .as_array_mut()
            {
                for (i, &on) in days.iter().enumerate() {
                    if on != 0 {
                        d_arr.push(json!({
                            "WeekCode": key,
                            "DayNumber": (if i == 6 { 1 } else { i + 2 }).to_string(),
                            "Start": if hours >= 24 { "0:00" } else { "8:00" },
                            "Fin": if hours >= 24 { "24:00".to_string() } else { format!("{}:00", 8 + hours) },
                        }));
                    }
                }
            }
        }
        cal_codes.insert(key.to_string());
        hpd_by_cal.insert(key.to_string(), hours as f64);
        true
    };

    // ---- removed activities
    for id in &base_act_order {
        if cur_act.contains_key(id) {
            continue;
        }
        let a = base_act[id];
        if let Some(obj) = out.as_object_mut() {
            for (table, col1, col2) in [
                ("activities", "Code", None),
                ("links", "PredCode", Some("SuccCode")),
                ("assigns", "OperCode", None),
                ("assignsResourcesMults", "OperCode", None),
                ("wbsObjects", "ObjCode", None),
            ] {
                if let Some(arr) = obj.get_mut(table).and_then(Value::as_array_mut) {
                    arr.retain(|r| {
                        str_v(r.get(col1)) != *id && col2.is_none_or(|c2| str_v(r.get(c2)) != *id)
                    });
                }
            }
        }
        applied.push(SpiderEditEntry {
            kind: "activity-remove".to_string(),
            id: id.clone(),
            detail: a.get("name").cloned(),
            to: None,
        });
    }

    // ---- modified activities
    for &a in &cur_acts_vec {
        let id = str_v(a.get("id"));
        let Some(&b) = base_act.get(&id) else {
            continue;
        };
        let row_idx = out
            .get("activities")
            .and_then(Value::as_array)
            .and_then(|arr| arr.iter().position(|r| str_v(r.get("Code")) == id));
        let Some(ri) = row_idx else { continue };

        if str_v(a.get("name")) != str_v(b.get("name")) {
            let nm = str_v(a.get("name"));
            if let Some(rm) = out["activities"][ri].as_object_mut() {
                rm.insert("Name".to_string(), json!(nm));
            }
            applied.push(SpiderEditEntry {
                kind: "name".to_string(),
                id: id.clone(),
                detail: a.get("name").cloned(),
                to: None,
            });
        }

        let mut cal_changed = false;
        let a_cal = str_v(a.get("cal"));
        let b_cal = str_v(b.get("cal"));
        if a_cal != b_cal {
            if ensure_cal(&a_cal, &mut out, &mut cal_codes, &mut hpd_by_cal) {
                if let Some(rm) = out["activities"][ri].as_object_mut() {
                    rm.insert("Calen".to_string(), json!(a_cal));
                }
                cal_changed = true;
                applied.push(SpiderEditEntry {
                    kind: "calendar".to_string(),
                    id: id.clone(),
                    detail: a.get("cal").cloned(),
                    to: None,
                });
            } else {
                unsupported.push(SpiderEditEntry {
                    kind: "calendar-unknown".to_string(),
                    id: id.clone(),
                    detail: Some(json!(a_cal)),
                    to: None,
                });
            }
        }

        let a_dur = nz(a.get("dur"));
        let b_dur = nz(b.get("dur"));
        let b_status = str_v(b.get("status"));
        if b_status != "Complete" && (a_dur != b_dur || (cal_changed && a_dur > 0.0)) {
            let eff_cal = if cal_changed { &a_cal } else { &b_cal };
            let hpd = hpd_by_cal
                .get(eff_cal)
                .or_else(|| hpd_by_cal.get(&default_cal))
                .copied()
                .unwrap_or(8.0);
            let eff_dur = if b_status == "Active" && b.get("remain").is_some_and(|v| !v.is_null()) {
                (a_dur - (b_dur - nz(b.get("remain")))).max(0.0)
            } else {
                a_dur
            };
            if let Some(row) = out["activities"][ri].as_object_mut() {
                let ham = str_v(row.get("DPH")) == "Hammock" || str_v(a.get("kind")) == "LOE";
                if eff_dur > 0.0 {
                    let hrs = fmt_num6(eff_dur * hpd);
                    row.insert(
                        "DPH".to_string(),
                        json!(if ham { "Hammock" } else { "Duration" }),
                    );
                    row.insert("DurPlan".to_string(), json!(hrs));
                    row.insert("DurPlanD".to_string(), json!(fmt_num6(eff_dur)));
                    if nz(row.get("VolPlan")) == 0.0 {
                        row.insert("VolPlan".to_string(), json!(hrs));
                    }
                } else {
                    row.insert(
                        "DPH".to_string(),
                        json!(if ham { "Hammock" } else { "Milestone" }),
                    );
                    row.remove("DurPlan");
                    row.remove("DurPlanD");
                    if nz(row.get("VolPlan")) == 0.0 {
                        row.insert("VolPlan".to_string(), json!("100"));
                    }
                }
            }
            if a_dur != b_dur {
                applied.push(SpiderEditEntry {
                    kind: "duration".to_string(),
                    id: id.clone(),
                    detail: Some(json!(format!("{} -> {}", fmt_num6(b_dur), fmt_num6(a_dur)))),
                    to: a.get("dur").cloned(),
                });
            }
        }

        // Constraints
        {
            let ca = cstr_of(a);
            let cb = cstr_of(b);
            if ca.other != cb.other {
                unsupported.push(SpiderEditEntry {
                    kind: "constraint-other".to_string(),
                    id: id.clone(),
                    detail: Some(json!(ca.other.join(" "))),
                    to: None,
                });
            }
            if let Some(row) = out["activities"][ri].as_object_mut() {
                for (va, vb, col, kind) in [
                    (ca.snet, cb.snet, "StartDir", "SNET"),
                    (ca.fnlt, cb.fnlt, "FinDir", "FNLT"),
                ] {
                    if va == vb {
                        continue;
                    }
                    let formatted = va
                        .filter(|&d| d > 0)
                        .and_then(|d| format_spider_dir_date(start_iso, d));
                    if va.is_some_and(|d| d > 0) && formatted.is_none() {
                        unsupported.push(SpiderEditEntry {
                            kind: "constraint-other".to_string(),
                            id: id.clone(),
                            detail: Some(json!(kind)),
                            to: None,
                        });
                        continue;
                    }
                    match formatted {
                        Some(v) => {
                            row.insert(col.to_string(), json!(v));
                        }
                        None => {
                            row.remove(col);
                        }
                    }
                    let det = match va {
                        Some(d) => format!("{kind} {d}"),
                        None => format!("{kind} off"),
                    };
                    applied.push(SpiderEditEntry {
                        kind: "constraint".to_string(),
                        id: id.clone(),
                        detail: Some(json!(det)),
                        to: None,
                    });
                }
            }
        }

        // Links
        let bp: BTreeMap<String, &Value> = b
            .get("preds")
            .and_then(Value::as_array)
            .map(|arr| arr.iter().map(|p| (pred_key(p), p)).collect())
            .unwrap_or_default();
        let cp: BTreeMap<String, &Value> = a
            .get("preds")
            .and_then(Value::as_array)
            .map(|arr| arr.iter().map(|p| (pred_key(p), p)).collect())
            .unwrap_or_default();
        for (k, p) in &bp {
            if cp.contains_key(k) {
                continue;
            }
            let pid = str_v(p.get("id"));
            let ltype = p.get("type").and_then(Value::as_str).unwrap_or("FS");
            if let Some(links) = out.as_object_mut().and_then(|m| {
                m.entry("links".to_string())
                    .or_insert_with(|| Value::Array(Vec::new()))
                    .as_array_mut()
            }) {
                let before = links.len();
                links.retain(|l| !is_active_link(l, &pid, &id, ltype));
                if links.len() != before {
                    applied.push(SpiderEditEntry {
                        kind: "link-remove".to_string(),
                        id: id.clone(),
                        detail: Some(json!(format!("{pid}>{id} {ltype}"))),
                        to: None,
                    });
                }
            }
        }
        for (k, p) in &cp {
            let pid = str_v(p.get("id"));
            let ltype = p.get("type").and_then(Value::as_str).unwrap_or("FS");
            let plag = nz(p.get("lag"));
            match bp.get(k) {
                None => {
                    let pred_cal = cur_act
                        .get(&pid)
                        .map(|pa| str_v(pa.get("cal")))
                        .filter(|s| !s.is_empty())
                        .unwrap_or_else(|| a_cal.clone());
                    let lag_cal = if pred_cal.is_empty() {
                        main_cal.clone()
                    } else {
                        pred_cal
                    };
                    let hpd = hpd_by_cal
                        .get(&lag_cal)
                        .or_else(|| hpd_by_cal.get(&a_cal))
                        .or_else(|| hpd_by_cal.get(&default_cal))
                        .copied()
                        .unwrap_or(8.0);
                    let mut lrow = json!({
                        "PredCode": pid,
                        "SuccCode": id,
                        "TypeSF": type_to_spider(ltype),
                        "LagType": "Time",
                        "LagUnit": "Hour",
                        "Calen": lag_cal,
                        "Main": "Yes",
                        "f_UseInSched": "Yes",
                    });
                    if plag != 0.0
                        && let Some(lm) = lrow.as_object_mut()
                    {
                        lm.insert("Lag".to_string(), json!(fmt_num6(plag * hpd)));
                    }
                    if let Some(links) = out.as_object_mut().and_then(|m| {
                        m.entry("links".to_string())
                            .or_insert_with(|| Value::Array(Vec::new()))
                            .as_array_mut()
                    }) {
                        links.push(lrow);
                    }
                    let lag_s = if plag != 0.0 {
                        format!(" {}{}", if plag > 0.0 { "+" } else { "" }, fmt_num6(plag))
                    } else {
                        String::new()
                    };
                    applied.push(SpiderEditEntry {
                        kind: "link-add".to_string(),
                        id: id.clone(),
                        detail: Some(json!(format!("{pid}>{id} {ltype}{lag_s}"))),
                        to: None,
                    });
                }
                Some(old) => {
                    let old_lag = nz(old.get("lag"));
                    if old_lag != plag
                        && let Some(links) = out.as_object_mut().and_then(|m| {
                            m.entry("links".to_string())
                                .or_insert_with(|| Value::Array(Vec::new()))
                                .as_array_mut()
                        })
                        && let Some(l) = links
                            .iter_mut()
                            .find(|x| is_active_link(x, &pid, &id, ltype))
                    {
                        let is_vol = str_v(l.get("LagType")) == "Volume"
                            && (p
                                .get("spider")
                                .and_then(|s| s.get("lagType"))
                                .and_then(Value::as_str)
                                == Some("Volume")
                                || p.get("lagType").and_then(Value::as_str) == Some("Volume"));
                        if !is_vol {
                            let lcal = {
                                let c = str_v(l.get("Calen"));
                                if !c.is_empty() {
                                    c
                                } else {
                                    cur_act
                                        .get(&pid)
                                        .map(|pa| str_v(pa.get("cal")))
                                        .filter(|s| !s.is_empty())
                                        .unwrap_or_else(|| main_cal.clone())
                                }
                            };
                            let hpd = hpd_by_cal
                                .get(&lcal)
                                .or_else(|| hpd_by_cal.get(&a_cal))
                                .or_else(|| hpd_by_cal.get(&default_cal))
                                .copied()
                                .unwrap_or(8.0);
                            if let Some(lobj) = l.as_object_mut() {
                                lobj.insert("LagType".to_string(), json!("Time"));
                                lobj.insert("LagUnit".to_string(), json!("Hour"));
                                if plag != 0.0 {
                                    lobj.insert("Lag".to_string(), json!(fmt_num6(plag * hpd)));
                                } else {
                                    lobj.remove("Lag");
                                }
                            }
                            applied.push(SpiderEditEntry {
                                kind: "lag".to_string(),
                                id: id.clone(),
                                detail: Some(json!(format!(
                                    "{pid}>{id} {} -> {}",
                                    fmt_num6(old_lag),
                                    fmt_num6(plag)
                                ))),
                                to: Some(json!(plag)),
                            });
                        }
                    }
                }
            }
        }

        // Resource demand
        let rb: BTreeMap<String, f64> = b
            .get("req")
            .and_then(Value::as_object)
            .map(|m| {
                m.iter()
                    .filter_map(|(k, v)| {
                        let n = nz(Some(v));
                        (n > 0.0).then_some((k.clone(), n))
                    })
                    .collect()
            })
            .unwrap_or_default();
        let rc: BTreeMap<String, f64> = a
            .get("req")
            .and_then(Value::as_object)
            .map(|m| {
                m.iter()
                    .filter_map(|(k, v)| {
                        let n = nz(Some(v));
                        (n > 0.0).then_some((k.clone(), n))
                    })
                    .collect()
            })
            .unwrap_or_default();
        let mut rids: Vec<String> = rb.keys().chain(rc.keys()).cloned().collect();
        rids.sort();
        rids.dedup();
        for rid in rids {
            let old_n = rb.get(&rid).copied().unwrap_or(0.0);
            let new_n = rc.get(&rid).copied().unwrap_or(0.0);
            if old_n == new_n {
                continue;
            }
            if crew_acts.contains(&id) {
                unsupported.push(SpiderEditEntry {
                    kind: "demand-crew".to_string(),
                    id: id.clone(),
                    detail: Some(json!(rid)),
                    to: None,
                });
                continue;
            }
            if let Some(assigns) = out.as_object_mut().and_then(|m| {
                m.entry("assigns".to_string())
                    .or_insert_with(|| Value::Array(Vec::new()))
                    .as_array_mut()
            }) {
                if new_n == 0.0 {
                    assigns.retain(|r| {
                        !(str_v(r.get("OperCode")) == id && str_v(r.get("ResCode")) == rid)
                    });
                } else {
                    let mut found = false;
                    let mut kept = Vec::with_capacity(assigns.len());
                    for mut r in assigns.drain(..) {
                        if str_v(r.get("OperCode")) == id && str_v(r.get("ResCode")) == rid {
                            if !found {
                                let s = fmt_num6(new_n);
                                if let Some(rm) = r.as_object_mut() {
                                    rm.insert("Number".to_string(), json!(s));
                                    rm.insert("NumPlan".to_string(), json!(s));
                                }
                                kept.push(r);
                                found = true;
                            }
                        } else {
                            kept.push(r);
                        }
                    }
                    if !found {
                        let s = fmt_num6(new_n);
                        kept.push(json!({
                            "OperCode": id,
                            "ResCode": rid,
                            "Number": s,
                            "NumPlan": s,
                            "Load": "100",
                        }));
                    }
                    *assigns = kept;
                }
            }
            applied.push(SpiderEditEntry {
                kind: "demand".to_string(),
                id: id.clone(),
                detail: Some(json!(format!(
                    "{rid} {} -> {}",
                    fmt_num6(old_n),
                    fmt_num6(new_n)
                ))),
                to: Some(json!(new_n)),
            });
        }
    }

    // ---- resource capacity changes
    let base_res: BTreeMap<String, f64> = base
        .get("resources")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .map(|r| (str_v(r.get("id")), nz(r.get("cap"))))
                .collect()
        })
        .unwrap_or_default();
    if let Some(res_arr) = project.get("resources").and_then(Value::as_array) {
        for r in res_arr {
            let rid = str_v(r.get("id"));
            let cap = nz(r.get("cap"));
            if let Some(&bcap) = base_res.get(&rid)
                && bcap != cap
                && let Some(out_res) = out.get_mut("resources").and_then(Value::as_array_mut)
                && let Some(row) = out_res.iter_mut().find(|x| str_v(x.get("Code")) == rid)
            {
                let s = fmt_num6(cap);
                if let Some(rm) = row.as_object_mut() {
                    rm.insert("Number".to_string(), json!(s));
                    rm.insert("NumPlan".to_string(), json!(s));
                }
                applied.push(SpiderEditEntry {
                    kind: "capacity".to_string(),
                    id: rid,
                    detail: Some(json!(format!("{} -> {}", fmt_num6(bcap), fmt_num6(cap)))),
                    to: r.get("cap").cloned(),
                });
            }
        }
    }

    if !applied.is_empty() {
        let mut log: Vec<Value> = src
            .get("editLog")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        for e in &applied {
            log.push(json!({ "kind": e.kind, "id": e.id }));
        }
        if log.len() > 200 {
            let drop_n = log.len() - 200;
            log.drain(0..drop_n);
        }
        if let Some(om) = out.as_object_mut() {
            om.insert("editLog".to_string(), Value::Array(log));
        }
    }

    let mut synced = project.clone();
    if let Some(obj) = synced.as_object_mut() {
        obj.insert("spiderSource".to_string(), out);
    }
    let changed = !applied.is_empty() || !unsupported.is_empty();
    SyncSpiderResult {
        project: synced,
        applied,
        unsupported,
        changed,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sync_duration_and_capacity() {
        let src = json!({
            "calendars": [{ "Code": "C1", "MeanWorkDay": "8", "Main": "Main" }],
            "activities": [{ "Code": "A1", "Name": "Dig", "Calen": "C1", "DPH": "Duration", "DurPlan": "40", "DurPlanD": "5" }],
            "resources": [{ "Code": "R1", "Number": "2", "NumPlan": "2" }],
            "links": [],
            "assigns": []
        });
        let base = json!({
            "startDate": "2027-01-04",
            "defaultCal": "C1",
            "activities": [{ "id": "A1", "name": "Dig", "cal": "C1", "dur": 5, "preds": [], "req": {} }],
            "resources": [{ "id": "R1", "cap": 2 }]
        });
        let edited = json!({
            "startDate": "2027-01-04",
            "defaultCal": "C1",
            "spiderSource": src,
            "activities": [{ "id": "A1", "name": "Dig Deep", "cal": "C1", "dur": 7, "preds": [], "req": {} }],
            "resources": [{ "id": "R1", "cap": 4 }]
        });
        let res = sync_spider_source_with_base(&edited, &base);
        assert!(res.changed);
        assert!(res.unsupported.is_empty());
        assert_eq!(res.applied.len(), 3);
        assert_eq!(
            res.project["spiderSource"]["activities"][0]["DurPlan"],
            "56"
        );
        assert_eq!(res.project["spiderSource"]["resources"][0]["Number"], "4");
    }
}
