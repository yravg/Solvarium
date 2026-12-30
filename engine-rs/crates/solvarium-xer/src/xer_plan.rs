//! Primavera P6 XER plan builder, writer (`apply_plan`), and independent round-trip
//! verifier (`plan_diffs`) (port of `app/src/io/xerPlan.ts`).

use std::collections::{BTreeMap, HashSet};

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::{XerDocument, XerError, XerTable, parse_xer, write_xer};

const H_MS: i64 = 3_600_000;
const DAY_MS: i64 = 86_400_000;
const MIN_MS: i64 = 60_000;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct XerPlanRow {
    pub status: String,
    #[serde(rename = "type")]
    pub task_type: String,
    pub cal: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hpd: Option<f64>,
    #[serde(rename = "actStart")]
    pub act_start: Option<i64>,
    #[serde(rename = "actEnd")]
    pub act_end: Option<i64>,
    #[serde(rename = "ES")]
    pub es: Option<i64>,
    #[serde(rename = "EF")]
    pub ef: Option<i64>,
    #[serde(rename = "LS")]
    pub ls: Option<i64>,
    #[serde(rename = "LF")]
    pub lf: Option<i64>,
    #[serde(rename = "TFh")]
    pub tf_h: Option<f64>,
    #[serde(rename = "FFh")]
    pub ff_h: Option<f64>,
    #[serde(default, rename = "origH", skip_serializing_if = "Option::is_none")]
    pub orig_h: Option<f64>,
    #[serde(default, rename = "remH", skip_serializing_if = "Option::is_none")]
    pub rem_h: Option<f64>,
    #[serde(default, rename = "origD", skip_serializing_if = "Option::is_none")]
    pub orig_d: Option<f64>,
    #[serde(default, rename = "remD", skip_serializing_if = "Option::is_none")]
    pub rem_d: Option<f64>,
    pub pct: Option<f64>,
    pub critical: Option<bool>,
    pub cost: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct XerPlan {
    pub kind: String,
    #[serde(rename = "byDay")]
    pub by_day: bool,
    #[serde(rename = "dataDate")]
    pub data_date: i64,
    pub finish: Option<i64>,
    pub rows: BTreeMap<String, XerPlanRow>,
    #[serde(default)]
    pub lags: BTreeMap<String, f64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlanDiffRow {
    pub id: String,
    pub field: String,
    pub source: String,
    pub file: String,
}

fn r2(x: f64) -> f64 {
    (x * 100.0).round() / 100.0
}

fn fmt_fixed4(x: f64) -> String {
    let v = (x * 10000.0).round() / 10000.0;
    if v.fract() == 0.0 && v.abs() < 1e15 {
        format!("{}", v as i64)
    } else {
        format!("{v}")
    }
}

fn fmt_r2(x: f64) -> String {
    let v = r2(x);
    if v.fract() == 0.0 && v.abs() < 1e15 {
        format!("{}", v as i64)
    } else {
        format!("{v}")
    }
}

/// Format UTC epoch milliseconds as P6 stamp `"YYYY-MM-DD HH:MM"`.
pub fn p6_stamp(ms: i64) -> String {
    let days = ms.div_euclid(DAY_MS);
    let rem = ms.rem_euclid(DAY_MS);
    let hh = rem / H_MS;
    let mm = (rem % H_MS) / MIN_MS;
    // Hinnant civil_from_days
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let mut y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    if m <= 2 {
        y += 1;
    }
    format!("{y:04}-{m:02}-{d:02} {hh:02}:{mm:02}")
}

/// Parse `"YYYY-MM-DD[ HH:MM]"` into UTC epoch milliseconds.
pub fn parse_p6_ms(s: &str) -> Option<i64> {
    let t = s.trim();
    if t.len() < 10 || t.as_bytes()[4] != b'-' || t.as_bytes()[7] != b'-' {
        return None;
    }
    let y: i64 = t[0..4].parse().ok()?;
    let m: i64 = t[5..7].parse().ok()?;
    let d: i64 = t[8..10].parse().ok()?;
    let (hh, mm) = if t.len() >= 15 && matches!(t.as_bytes()[10], b' ' | b'T') {
        let rest = &t[11..];
        let colon = rest.find(':')?;
        let h: i64 = rest[..colon].parse().ok()?;
        let min: i64 = rest.get(colon + 1..colon + 3)?.parse().ok()?;
        (h, min)
    } else {
        (0, 0)
    };
    let y_adj = if m <= 2 { y - 1 } else { y };
    let era = if y_adj >= 0 { y_adj } else { y_adj - 399 } / 400;
    let yoe = (y_adj - era * 400) as u64;
    let m_adj = if m > 2 { m - 3 } else { m + 9 } as u64;
    let doy = (153 * m_adj + 2) / 5 + (d as u64) - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    let days = era * 146_097 + (doe as i64) - 719_468;
    Some(days * DAY_MS + hh * H_MS + mm * MIN_MS)
}

/// P6 project short name (<= 40 chars, deterministic 36-radix hash suffix on overflow).
pub fn short_name(code: Option<&str>, name: Option<&str>) -> String {
    let raw = code
        .filter(|s| !s.is_empty())
        .or_else(|| name.filter(|s| !s.is_empty()))
        .unwrap_or("SCHEDMATE");
    // Replace runs of \t, \r, \n with a single space, then trim
    let mut s = String::with_capacity(raw.len());
    let mut in_sep = false;
    for ch in raw.chars() {
        if matches!(ch, '\t' | '\r' | '\n') {
            if !in_sep {
                s.push(' ');
                in_sep = true;
            }
        } else {
            s.push(ch);
            in_sep = false;
        }
    }
    let trimmed = s.trim();
    let s = if trimmed.is_empty() {
        "SCHEDMATE"
    } else {
        trimmed
    };
    if s.chars().count() <= 40 {
        return s.to_string();
    }
    let mut h: u32 = 0;
    for c in s.encode_utf16() {
        h = h.wrapping_mul(31).wrapping_add(c as u32);
    }
    let base36 = to_base36_upper(h);
    let suffix: String = base36.chars().take(6).collect();
    let prefix: String = s.chars().take(33).collect();
    format!("{prefix}-{suffix}")
}

fn to_base36_upper(mut n: u32) -> String {
    const DIGITS: &[u8; 36] = b"0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    if n == 0 {
        return "0".to_string();
    }
    let mut buf = Vec::new();
    while n > 0 {
        buf.push(DIGITS[(n % 36) as usize]);
        n /= 36;
    }
    buf.reverse();
    String::from_utf8(buf).unwrap_or_default()
}

fn milestone_kind(a: &Value) -> &'static str {
    if a.get("mileKind").and_then(Value::as_str) == Some("finish") {
        return "finish";
    }
    if a.get("mileKind").and_then(Value::as_str) == Some("start") {
        return "start";
    }
    let has_preds = a
        .get("preds")
        .and_then(Value::as_array)
        .is_some_and(|p| !p.is_empty());
    if has_preds { "finish" } else { "start" }
}

/// Build a day-grid [`XerPlan`] from a day-grid project, schedule result `res`, and `cpm`
/// (matches `dayPlan(project, res, cpm, start)`).
pub fn day_plan(
    project: &Value,
    res: Option<&Value>,
    cpm: Option<&Value>,
    start: Option<&str>,
    is_airl: bool,
) -> XerPlan {
    let day0 = start
        .and_then(parse_p6_ms)
        .or_else(|| parse_p6_ms("2024-01-01"))
        .unwrap_or(1_704_067_200_000);
    let plan_ok = cpm.filter(|c| c.get("ok").and_then(Value::as_bool).unwrap_or(false));
    let mut rows = BTreeMap::new();
    let mut finish: Option<i64> = None;

    let default_cal = project
        .get("defaultCal")
        .and_then(Value::as_str)
        .unwrap_or("");
    let res_rates: BTreeMap<String, f64> = project
        .get("resources")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .filter_map(|r| {
                    let id = r.get("id").and_then(Value::as_str)?;
                    let rate = r.get("rate").and_then(Value::as_f64).unwrap_or(0.0);
                    Some((id.to_string(), rate))
                })
                .collect()
        })
        .unwrap_or_default();

    if let Some(acts) = project.get("activities").and_then(Value::as_array) {
        for a in acts {
            let id = a
                .get("id")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            let cal_key = a.get("cal").and_then(Value::as_str).unwrap_or(default_cal);
            let cal = project
                .get("calendars")
                .and_then(|cs| cs.get(cal_key).or_else(|| cs.get(default_cal)));
            let hpd = cal
                .and_then(|c| c.get("hoursPerDay").and_then(Value::as_f64))
                .filter(|&h| h > 0.0)
                .unwrap_or(8.0);
            let h0 = if hpd >= 24.0 { 0.0 } else { 8.0 };
            let is_work = |t: i64| -> bool {
                cal.and_then(|c| c.get("isWork"))
                    .and_then(Value::as_array)
                    .and_then(|arr| usize::try_from(t).ok().and_then(|i| arr.get(i)))
                    .and_then(Value::as_bool)
                    .unwrap_or(true)
            };
            let s_ms = |t: i64| day0 + t * DAY_MS + (h0 * H_MS as f64) as i64;
            let f_ms = |t: i64| {
                if hpd >= 24.0 {
                    day0 + t * DAY_MS - MIN_MS
                } else {
                    day0 + (t - 1) * DAY_MS + ((h0 + hpd) * H_MS as f64) as i64
                }
            };

            let dur = a.get("dur").and_then(Value::as_f64).unwrap_or(0.0);
            let status = a
                .get("status")
                .and_then(Value::as_str)
                .unwrap_or("NotStart");
            let act_start_d = a.get("actStart").and_then(Value::as_i64);
            let act_fin_d = a.get("actFinish").and_then(Value::as_i64);
            let kind = if dur > 0.0
                || (status == "Complete" && act_fin_d.unwrap_or(0) > act_start_d.unwrap_or(0))
            {
                None
            } else {
                Some(milestone_kind(a))
            };

            let at = |t_opt: Option<i64>, fin: bool| -> Option<i64> {
                let t = t_opt?;
                let Some(k) = kind else {
                    return Some(if fin { f_ms(t) } else { s_ms(t) });
                };
                let mut d = if k == "finish" { t - 1 } else { t };
                for _ in 0..366 {
                    if is_work(d) {
                        break;
                    }
                    d += if k == "finish" { -1 } else { 1 };
                }
                Some(if k == "finish" { f_ms(d + 1) } else { s_ms(d) })
            };

            let s_day = res
                .and_then(|r| r.get("S"))
                .and_then(|m| m.get(&id))
                .and_then(Value::as_i64);
            let f_day = res
                .and_then(|r| r.get("F"))
                .and_then(|m| m.get(&id))
                .and_then(Value::as_i64);
            let done = status == "Complete";
            let active = status == "Active";
            let rem_d = if done {
                0.0
            } else if active {
                a.get("remain").and_then(Value::as_f64).unwrap_or(dur)
            } else {
                dur
            };
            let ef = at(f_day, true);
            if let Some(ef_ms) = ef {
                finish = Some(finish.map_or(ef_ms, |cur| cur.max(ef_ms)));
            }
            let ls = plan_ok
                .and_then(|p| p.get("LS"))
                .and_then(|m| m.get(&id))
                .and_then(Value::as_i64);
            let lf = plan_ok
                .and_then(|p| p.get("LF"))
                .and_then(|m| m.get(&id))
                .and_then(Value::as_i64);
            let tf_h = if done {
                None
            } else {
                plan_ok
                    .and_then(|p| p.get("TF"))
                    .and_then(|m| m.get(&id))
                    .and_then(Value::as_f64)
                    .map(|tf| tf * hpd)
            };

            let mut cost = 0.0;
            if let Some(req) = a.get("req").and_then(Value::as_object) {
                let req_raw = a.get("reqRaw").and_then(Value::as_object);
                for (rid, u0_v) in req {
                    let u0 = u0_v.as_f64().unwrap_or(0.0);
                    let raw = req_raw
                        .and_then(|m| m.get(rid))
                        .and_then(Value::as_f64)
                        .unwrap_or(0.0);
                    let u = if raw > 0.0 && raw.round().max(1.0) == u0 {
                        raw
                    } else {
                        u0
                    };
                    let rate = res_rates.get(rid).copied().unwrap_or(0.0);
                    if rate != 0.0 && u0 != 0.0 && dur > 0.0 {
                        cost += r2(rate * u * dur);
                    }
                }
            }

            rows.insert(
                id,
                XerPlanRow {
                    status: status.to_string(),
                    task_type: match kind {
                        Some("finish") => "TT_FinMile".to_string(),
                        Some(_) => "TT_Mile".to_string(),
                        None => "TT_Task".to_string(),
                    },
                    cal: cal_key.to_string(),
                    hpd: Some(hpd),
                    act_start: if done || active {
                        Some(s_ms(act_start_d.unwrap_or(0)))
                    } else {
                        None
                    },
                    act_end: if done {
                        Some(f_ms(
                            act_fin_d.unwrap_or(act_start_d.unwrap_or(0) + dur as i64),
                        ))
                    } else {
                        None
                    },
                    es: at(s_day, false),
                    ef,
                    ls: at(ls, false),
                    lf: at(lf, true),
                    tf_h,
                    ff_h: None,
                    orig_h: None,
                    rem_h: None,
                    orig_d: Some(dur),
                    rem_d: Some(rem_d),
                    pct: None,
                    critical: None,
                    cost,
                },
            );
        }
    }

    let dd = project.get("dataDate").and_then(Value::as_i64).unwrap_or(0);
    XerPlan {
        kind: if is_airl { "airl" } else { "day" }.to_string(),
        by_day: true,
        data_date: day0 + dd * DAY_MS + 8 * H_MS,
        finish,
        rows,
        lags: BTreeMap::new(),
    }
}

fn ensure_field(t: &mut XerTable, name: &str) -> usize {
    if let Some(i) = t.field_index(name) {
        return i;
    }
    t.fields.push(name.to_string());
    let new_len = t.fields.len();
    for r in &mut t.rows {
        r.resize(new_len, String::new());
    }
    new_len - 1
}

fn set_cell(t: &mut XerTable, row_idx: usize, field: &str, val: String) {
    let fi = ensure_field(t, field);
    if let Some(row) = t.rows.get_mut(row_idx) {
        if row.len() <= fi {
            row.resize(fi + 1, String::new());
        }
        row[fi] = val;
    }
}

fn get_cell<'a>(t: &'a XerTable, row_idx: usize, field: &str) -> &'a str {
    t.get(row_idx, field).unwrap_or("")
}

fn export_proj_row(doc: &XerDocument) -> Option<(usize, String)> {
    let proj = doc.table("PROJECT")?;
    let idx = (0..proj.rows.len())
        .find(|&i| get_cell(proj, i, "export_flag") == "Y")
        .or_else(|| (!proj.rows.is_empty()).then_some(0))?;
    let pid = get_cell(proj, idx, "proj_id").to_string();
    Some((idx, pid))
}

/// Stamp a [`XerPlan`] into an XER string (`applyPlan`), returning the updated XER text.
pub fn apply_plan(
    xer_text: &str,
    project_name: Option<&str>,
    plan: &XerPlan,
    code: Option<&str>,
    baseline: Option<&XerPlan>,
) -> Result<String, XerError> {
    let mut doc = parse_xer(xer_text)?;
    let Some((proj_idx, pid)) = export_proj_row(&doc) else {
        return Ok(write_xer(&doc));
    };
    let sn = short_name(code, project_name);
    let minute = !plan.by_day;

    if let Some(pt) = doc.table_mut("PROJECT") {
        set_cell(pt, proj_idx, "proj_short_name", sn.clone());
    }
    if let Some(wt) = doc.table_mut("PROJWBS")
        && let Some(ri) = (0..wt.rows.len()).find(|&i| {
            get_cell(wt, i, "proj_id") == pid && get_cell(wt, i, "proj_node_flag") == "Y"
        })
    {
        set_cell(wt, ri, "wbs_short_name", sn);
    }

    let mut code_of: BTreeMap<String, String> = BTreeMap::new();
    let mut max_ef: Option<i64> = None;

    if let Some(task) = doc.table_mut("TASK") {
        for f in [
            "task_type",
            "early_start_date",
            "early_end_date",
            "late_start_date",
            "late_end_date",
            "target_start_date",
            "target_end_date",
        ] {
            ensure_field(task, f);
        }
        if minute {
            for f in [
                "status_code",
                "complete_pct_type",
                "phys_complete_pct",
                "act_start_date",
                "act_end_date",
                "target_drtn_hr_cnt",
                "remain_drtn_hr_cnt",
                "restart_date",
                "reend_date",
                "rem_late_start_date",
                "rem_late_end_date",
                "total_float_hr_cnt",
                "free_float_hr_cnt",
                "driving_path_flag",
            ] {
                ensure_field(task, f);
            }
        }
        for i in 0..task.rows.len() {
            if get_cell(task, i, "proj_id") != pid {
                continue;
            }
            let tid = get_cell(task, i, "task_id").to_string();
            let tcode = get_cell(task, i, "task_code").to_string();
            code_of.insert(tid, tcode.clone());
            if let Some(p) = plan.rows.get(&tcode) {
                let cur_type = get_cell(task, i, "task_type").to_string();
                let new_type = if cur_type == "TT_LOE" || cur_type == "TT_WBS" {
                    cur_type
                } else {
                    p.task_type.clone()
                };
                set_cell(task, i, "task_type", new_type);
                if minute || p.task_type != "TT_Task" {
                    set_cell(
                        task,
                        i,
                        "early_start_date",
                        p.es.map(p6_stamp).unwrap_or_default(),
                    );
                    set_cell(
                        task,
                        i,
                        "early_end_date",
                        p.ef.map(p6_stamp).unwrap_or_default(),
                    );
                    if p.ls.is_some() || minute {
                        set_cell(
                            task,
                            i,
                            "late_start_date",
                            p.ls.map(p6_stamp).unwrap_or_default(),
                        );
                        set_cell(
                            task,
                            i,
                            "late_end_date",
                            p.lf.map(p6_stamp).unwrap_or_default(),
                        );
                    }
                }
                if let Some(b) = baseline.and_then(|bl| bl.rows.get(&tcode)) {
                    set_cell(
                        task,
                        i,
                        "target_start_date",
                        b.es.map(p6_stamp).unwrap_or_default(),
                    );
                    set_cell(
                        task,
                        i,
                        "target_end_date",
                        b.ef.map(p6_stamp).unwrap_or_default(),
                    );
                }
                if minute {
                    let sc = match p.status.as_str() {
                        "Complete" => "TK_Complete",
                        "Active" => "TK_Active",
                        _ => "TK_NotStart",
                    };
                    set_cell(task, i, "status_code", sc.to_string());
                    set_cell(task, i, "complete_pct_type", "CP_Drtn".to_string());
                    set_cell(
                        task,
                        i,
                        "phys_complete_pct",
                        p.pct.map(fmt_r2).unwrap_or_default(),
                    );
                    set_cell(
                        task,
                        i,
                        "act_start_date",
                        p.act_start.map(p6_stamp).unwrap_or_default(),
                    );
                    set_cell(
                        task,
                        i,
                        "act_end_date",
                        p.act_end.map(p6_stamp).unwrap_or_default(),
                    );
                    set_cell(
                        task,
                        i,
                        "target_drtn_hr_cnt",
                        fmt_fixed4(p.orig_h.unwrap_or(0.0)),
                    );
                    set_cell(
                        task,
                        i,
                        "remain_drtn_hr_cnt",
                        fmt_fixed4(p.rem_h.unwrap_or(0.0)),
                    );
                    let is_done = p.status == "Complete";
                    set_cell(
                        task,
                        i,
                        "restart_date",
                        if is_done {
                            String::new()
                        } else {
                            p.es.map(p6_stamp).unwrap_or_default()
                        },
                    );
                    set_cell(
                        task,
                        i,
                        "reend_date",
                        if is_done {
                            String::new()
                        } else {
                            p.ef.map(p6_stamp).unwrap_or_default()
                        },
                    );
                    set_cell(
                        task,
                        i,
                        "rem_late_start_date",
                        p.ls.map(p6_stamp).unwrap_or_default(),
                    );
                    set_cell(
                        task,
                        i,
                        "rem_late_end_date",
                        p.lf.map(p6_stamp).unwrap_or_default(),
                    );
                    set_cell(
                        task,
                        i,
                        "total_float_hr_cnt",
                        p.tf_h.map(fmt_fixed4).unwrap_or_default(),
                    );
                    set_cell(
                        task,
                        i,
                        "free_float_hr_cnt",
                        p.ff_h.map(fmt_fixed4).unwrap_or_default(),
                    );
                    set_cell(
                        task,
                        i,
                        "driving_path_flag",
                        if p.critical.unwrap_or(false) {
                            "Y"
                        } else {
                            "N"
                        }
                        .to_string(),
                    );
                }
            }
            if let Some(ef_ms) = parse_p6_ms(get_cell(task, i, "early_end_date")) {
                max_ef = Some(max_ef.map_or(ef_ms, |c| c.max(ef_ms)));
            }
        }
    }

    if minute
        && !plan.lags.is_empty()
        && let Some(tp) = doc.table_mut("TASKPRED")
    {
        for i in 0..tp.rows.len() {
            let pred_c = code_of
                .get(get_cell(tp, i, "pred_task_id"))
                .map(String::as_str)
                .unwrap_or("");
            let succ_c = code_of
                .get(get_cell(tp, i, "task_id"))
                .map(String::as_str)
                .unwrap_or("");
            let ptype = get_cell(tp, i, "pred_type")
                .strip_prefix("PR_")
                .unwrap_or(get_cell(tp, i, "pred_type"));
            let key = format!("{pred_c}>{succ_c}>{ptype}");
            if let Some(&h) = plan.lags.get(&key) {
                set_cell(tp, i, "lag_hr_cnt", fmt_fixed4(h));
            }
        }
    }

    if let Some(pt) = doc.table_mut("PROJECT") {
        ensure_field(pt, "scd_end_date");
        ensure_field(pt, "last_recalc_date");
        if minute {
            set_cell(pt, proj_idx, "last_recalc_date", p6_stamp(plan.data_date));
        }
        if let Some(ef_ms) = max_ef {
            set_cell(pt, proj_idx, "scd_end_date", p6_stamp(ef_ms));
        }
    }

    // Day-grid assignment costs from RSRCRATE
    let mut price: BTreeMap<String, f64> = BTreeMap::new();
    if let Some(rr) = doc.table("RSRCRATE") {
        for i in 0..rr.rows.len() {
            let rid = get_cell(rr, i, "rsrc_id").to_string();
            let cpq = get_cell(rr, i, "cost_per_qty")
                .parse::<f64>()
                .unwrap_or(0.0);
            price.entry(rid).or_insert(cpq);
        }
    }
    if !minute && let Some(tr) = doc.table_mut("TASKRSRC") {
        for f in [
            "target_cost",
            "remain_cost",
            "act_reg_cost",
            "act_reg_qty",
            "target_qty",
            "remain_qty",
            "target_qty_per_hr",
            "remain_qty_per_hr",
        ] {
            ensure_field(tr, f);
        }
        for i in 0..tr.rows.len() {
            let k = price
                .get(get_cell(tr, i, "rsrc_id"))
                .copied()
                .unwrap_or(0.0);
            let tq = get_cell(tr, i, "target_qty").parse::<f64>().unwrap_or(0.0);
            let rq = get_cell(tr, i, "remain_qty").parse::<f64>().unwrap_or(0.0);
            let aq = get_cell(tr, i, "act_reg_qty").parse::<f64>().unwrap_or(0.0);
            set_cell(tr, i, "target_cost", fmt_r2(tq * k));
            set_cell(tr, i, "remain_cost", fmt_r2(rq * k));
            set_cell(tr, i, "act_reg_cost", fmt_r2(aq * k));
        }
    }

    Ok(write_xer(&doc))
}

/// Independently parse an exported XER and compare every activity, link, lag, cost, data date,
/// and finish against `plan` (`planDiffs`).
pub fn plan_diffs(
    xer_text: &str,
    project: &Value,
    plan: &XerPlan,
) -> Result<Vec<PlanDiffRow>, XerError> {
    let doc = parse_xer(xer_text)?;
    let mut out = Vec::new();
    let Some((proj_idx, pid)) = export_proj_row(&doc) else {
        return Ok(out);
    };
    let Some(proj_tbl) = doc.table("PROJECT") else {
        return Ok(out);
    };
    let Some(task_tbl) = doc.table("TASK") else {
        return Ok(out);
    };

    let mut rows_by_code: BTreeMap<String, usize> = BTreeMap::new();
    let mut code_of: BTreeMap<String, String> = BTreeMap::new();
    for i in 0..task_tbl.rows.len() {
        if get_cell(task_tbl, i, "proj_id") == pid {
            let code = get_cell(task_tbl, i, "task_code").to_string();
            let tid = get_cell(task_tbl, i, "task_id").to_string();
            code_of.insert(tid, code.clone());
            rows_by_code.insert(code, i);
        }
    }

    let mut cost_by_tid: BTreeMap<String, f64> = BTreeMap::new();
    if let Some(tr) = doc.table("TASKRSRC") {
        for i in 0..tr.rows.len() {
            let tid = get_cell(tr, i, "task_id").to_string();
            let tc = get_cell(tr, i, "target_cost").parse::<f64>().unwrap_or(0.0);
            *cost_by_tid.entry(tid).or_insert(0.0) += tc;
        }
    }

    let date_ok = |want: Option<i64>, got: Option<i64>| -> bool {
        match (want, got) {
            (None, None) => true,
            (Some(w), Some(g)) => {
                if plan.by_day {
                    w.div_euclid(DAY_MS) == g.div_euclid(DAY_MS)
                } else {
                    (w - g).abs() <= MIN_MS
                }
            }
            _ => false,
        }
    };
    let fmt_ms = |m: Option<i64>| m.map(p6_stamp).unwrap_or_else(|| "—".to_string());

    for (code, p) in &plan.rows {
        let Some(&ri) = rows_by_code.get(code) else {
            out.push(PlanDiffRow {
                id: code.clone(),
                field: "activity".to_string(),
                source: "present".to_string(),
                file: "missing".to_string(),
            });
            continue;
        };
        let sc = get_cell(task_tbl, ri, "status_code");
        let mapped_st = match sc {
            "TK_Complete" => "Complete",
            "TK_Active" => "Active",
            "TK_NotStart" => "NotStart",
            _ => "NotStart",
        };
        if mapped_st != p.status {
            out.push(PlanDiffRow {
                id: code.clone(),
                field: "status".to_string(),
                source: p.status.clone(),
                file: if sc.is_empty() { "—" } else { mapped_st }.to_string(),
            });
        }
        let tt = get_cell(task_tbl, ri, "task_type");
        if tt != p.task_type && tt != "TT_LOE" && tt != "TT_WBS" {
            out.push(PlanDiffRow {
                id: code.clone(),
                field: "task type".to_string(),
                source: p.task_type.clone(),
                file: if tt.is_empty() { "—" } else { tt }.to_string(),
            });
        }
        for (field, want) in [
            ("act_start_date", p.act_start),
            ("act_end_date", p.act_end),
            ("early_start_date", p.es),
            ("early_end_date", p.ef),
        ] {
            let raw = get_cell(task_tbl, ri, field);
            let got = parse_p6_ms(raw);
            if !date_ok(want, got) {
                out.push(PlanDiffRow {
                    id: code.clone(),
                    field: field.to_string(),
                    source: fmt_ms(want),
                    file: if raw.is_empty() { "—" } else { raw }.to_string(),
                });
            }
        }
        if !plan.by_day {
            for (field, want) in [("late_start_date", p.ls), ("late_end_date", p.lf)] {
                let raw = get_cell(task_tbl, ri, field);
                if !date_ok(want, parse_p6_ms(raw)) {
                    out.push(PlanDiffRow {
                        id: code.clone(),
                        field: field.to_string(),
                        source: fmt_ms(want),
                        file: if raw.is_empty() { "—" } else { raw }.to_string(),
                    });
                }
            }
            for (field, want) in [
                ("total_float_hr_cnt", p.tf_h),
                ("free_float_hr_cnt", p.ff_h),
                ("target_drtn_hr_cnt", p.orig_h),
                ("remain_drtn_hr_cnt", p.rem_h),
            ] {
                let raw = get_cell(task_tbl, ri, field);
                let blank = raw.is_empty();
                let bad = match want {
                    None => !blank,
                    Some(w) => blank || (raw.parse::<f64>().unwrap_or(0.0) - w).abs() > 0.01,
                };
                if bad {
                    out.push(PlanDiffRow {
                        id: code.clone(),
                        field: field.to_string(),
                        source: want.map(fmt_r2).unwrap_or_else(|| "—".to_string()),
                        file: if blank { "—" } else { raw }.to_string(),
                    });
                }
            }
        } else {
            let hpd = p.hpd.unwrap_or(8.0);
            for (field, want_d) in [
                ("target_drtn_hr_cnt", p.orig_d.unwrap_or(0.0)),
                ("remain_drtn_hr_cnt", p.rem_d.unwrap_or(0.0)),
            ] {
                let raw = get_cell(task_tbl, ri, field);
                let got_d = (raw.parse::<f64>().unwrap_or(0.0) / hpd).round();
                if got_d != want_d {
                    out.push(PlanDiffRow {
                        id: code.clone(),
                        field: field.to_string(),
                        source: fmt_r2(want_d * hpd),
                        file: if raw.is_empty() { "—" } else { raw }.to_string(),
                    });
                }
            }
        }
        let tid = get_cell(task_tbl, ri, "task_id");
        let file_cost = cost_by_tid.get(tid).copied().unwrap_or(0.0);
        if (file_cost - p.cost).abs() > 0.01 {
            out.push(PlanDiffRow {
                id: code.clone(),
                field: "cost".to_string(),
                source: fmt_r2(p.cost),
                file: fmt_r2(file_cost),
            });
        }
    }

    for code in rows_by_code.keys() {
        if !plan.rows.contains_key(code) {
            out.push(PlanDiffRow {
                id: code.clone(),
                field: "activity".to_string(),
                source: "missing".to_string(),
                file: "present".to_string(),
            });
        }
    }

    // Links
    let mut in_file: BTreeMap<String, f64> = BTreeMap::new();
    let mut in_file_keys: HashSet<String> = HashSet::new();
    if let Some(tp) = doc.table("TASKPRED") {
        for i in 0..tp.rows.len() {
            let pc = code_of
                .get(get_cell(tp, i, "pred_task_id"))
                .map(String::as_str)
                .unwrap_or("");
            let sc = code_of
                .get(get_cell(tp, i, "task_id"))
                .map(String::as_str)
                .unwrap_or("");
            let ptype = get_cell(tp, i, "pred_type")
                .strip_prefix("PR_")
                .unwrap_or(get_cell(tp, i, "pred_type"));
            let k = format!("{pc}>{sc}>{ptype}");
            let lag = get_cell(tp, i, "lag_hr_cnt").parse::<f64>().unwrap_or(0.0);
            in_file_keys.insert(k.clone());
            in_file.insert(k, lag);
        }
    }
    if let Some(acts) = project.get("activities").and_then(Value::as_array) {
        for a in acts {
            let aid = a.get("id").and_then(Value::as_str).unwrap_or("");
            if let Some(preds) = a.get("preds").and_then(Value::as_array) {
                for l in preds {
                    let lid = l.get("id").and_then(Value::as_str).unwrap_or("");
                    let lt = l.get("type").and_then(Value::as_str).unwrap_or("FS");
                    let k = format!("{lid}>{aid}>{lt}");
                    if rows_by_code.contains_key(lid) && !in_file_keys.contains(&k) {
                        out.push(PlanDiffRow {
                            id: aid.to_string(),
                            field: "link".to_string(),
                            source: format!("{lid} {lt}"),
                            file: "missing".to_string(),
                        });
                    } else if let Some(&h) = plan.lags.get(&k) {
                        let got = in_file.get(&k).copied().unwrap_or(0.0);
                        if (got - h).abs() > 0.01 {
                            out.push(PlanDiffRow {
                                id: aid.to_string(),
                                field: format!("lag {lid} {lt}"),
                                source: fmt_r2(h),
                                file: fmt_r2(got),
                            });
                        }
                    }
                }
            }
        }
    }

    let lrd = get_cell(proj_tbl, proj_idx, "last_recalc_date");
    if !plan.by_day && !date_ok(Some(plan.data_date), parse_p6_ms(lrd)) {
        out.push(PlanDiffRow {
            id: "—".to_string(),
            field: "data date".to_string(),
            source: fmt_ms(Some(plan.data_date)),
            file: if lrd.is_empty() { "—" } else { lrd }.to_string(),
        });
    }
    let sed = get_cell(proj_tbl, proj_idx, "scd_end_date");
    if plan.finish.is_some() && !date_ok(plan.finish, parse_p6_ms(sed)) {
        out.push(PlanDiffRow {
            id: "—".to_string(),
            field: "finish".to_string(),
            source: fmt_ms(plan.finish),
            file: if sed.is_empty() { "—" } else { sed }.to_string(),
        });
    }

    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn short_name_and_day_plan_roundtrip() {
        assert_eq!(short_name(Some("PRJ-01"), None), "PRJ-01");
        let long = short_name(
            Some("THIS_IS_A_VERY_LONG_PROJECT_CODE_EXCEEDING_FORTY_CHARS"),
            None,
        );
        assert!(long.len() <= 40);
        assert!(long.contains('-'));

        let proj = json!({
            "name": "Bridge",
            "defaultCal": "C1",
            "dataDate": 0,
            "calendars": { "C1": { "hoursPerDay": 8 } },
            "resources": [],
            "activities": [
                { "id": "A100", "dur": 5, "cal": "C1", "status": "NotStart", "preds": [] }
            ]
        });
        let cpm = json!({ "ok": true, "S": { "A100": 0 }, "F": { "A100": 5 }, "LS": { "A100": 0 }, "LF": { "A100": 5 }, "TF": { "A100": 0 } });
        let plan = day_plan(&proj, Some(&cpm), Some(&cpm), Some("2027-01-04"), false);
        assert_eq!(plan.kind, "day");
        assert_eq!(plan.rows["A100"].es, parse_p6_ms("2027-01-04 08:00"));
        assert_eq!(plan.rows["A100"].ef, parse_p6_ms("2027-01-08 16:00"));

        let xer = "ERMHDR\t20.12\r\n%T\tPROJECT\r\n%F\tproj_id\tproj_short_name\texport_flag\r\n%R\t1\tOLD\tY\r\n%T\tTASK\r\n%F\ttask_id\tproj_id\ttask_code\tstatus_code\ttask_type\ttarget_drtn_hr_cnt\tremain_drtn_hr_cnt\tearly_start_date\tearly_end_date\r\n%R\t10\t1\tA100\tTK_NotStart\tTT_Task\t40\t40\t2027-01-04 08:00\t2027-01-08 16:00\r\n%E\r\n";
        let stamped = apply_plan(xer, Some("Bridge"), &plan, Some("BRG"), None).unwrap();
        let diffs = plan_diffs(&stamped, &proj, &plan).unwrap();
        assert!(diffs.is_empty(), "expected zero diffs, got {diffs:?}");
    }
}
