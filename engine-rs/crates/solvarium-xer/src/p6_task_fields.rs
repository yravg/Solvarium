use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

pub const ACTIVITY_TYPES: &[(&str, &str)] = &[
    ("TT_Task", "Task Dependent"),
    ("TT_Rsrc", "Resource Dependent"),
    ("TT_LOE", "Level of Effort"),
    ("TT_Mile", "Start Milestone"),
    ("TT_FinMile", "Finish Milestone"),
    ("TT_WBS", "WBS Summary"),
];

pub const DUR_TYPES: &[(&str, &str, &str)] = &[
    ("DT_FixedRate", "Fixed Units/Time", "Fixed Units/Time"),
    (
        "DT_FixedDUR2",
        "Fixed Duration and Units/Time",
        "Fixed Duration and Units/Time",
    ),
    ("DT_FixedQty", "Fixed Units", "Fixed Units"),
    (
        "DT_FixedDrtn",
        "Fixed Duration & Units",
        "Fixed Duration & Units",
    ),
];

pub const PCT_TYPES: &[(&str, &str, &str)] = &[
    ("CP_Phys", "Physical", "Physical"),
    ("CP_Drtn", "Duration", "Duration"),
    ("CP_Units", "Units", "Units"),
    ("CP_Scope", "Scope", "Scope"),
];

pub fn dur_code(label: &str) -> &'static str {
    DUR_TYPES
        .iter()
        .find(|(_, cap, xml)| *xml == label || *cap == label)
        .map(|(c, _, _)| *c)
        .unwrap_or("")
}

pub fn pct_code(label: &str) -> &'static str {
    PCT_TYPES
        .iter()
        .find(|(_, cap, xml)| *xml == label || *cap == label)
        .map(|(c, _, _)| *c)
        .unwrap_or("")
}

pub fn dur_xml(code: &str) -> &'static str {
    DUR_TYPES
        .iter()
        .find(|(c, _, _)| *c == code)
        .map(|(_, _, xml)| *xml)
        .unwrap_or("")
}

pub fn pct_xml(code: &str) -> &'static str {
    PCT_TYPES
        .iter()
        .find(|(c, _, _)| *c == code)
        .map(|(_, _, xml)| *xml)
        .unwrap_or("")
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct P6TaskRow {
    pub task_type: Option<String>,
    pub duration_type: Option<String>,
    pub complete_pct_type: Option<String>,
    pub phys_complete_pct: Option<String>,
    pub expect_end_date: Option<String>,
    pub suspend_date: Option<String>,
    pub resume_date: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct P6ActivityTaskFields {
    #[serde(rename = "p6Type", skip_serializing_if = "Option::is_none")]
    pub p6_type: Option<String>,
    #[serde(rename = "durType", skip_serializing_if = "Option::is_none")]
    pub dur_type: Option<String>,
    #[serde(rename = "pctType", skip_serializing_if = "Option::is_none")]
    pub pct_type: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub phys: Option<f64>,
    #[serde(rename = "expFinish", skip_serializing_if = "Option::is_none")]
    pub exp_finish: Option<i64>,
    #[serde(rename = "suspendDay", skip_serializing_if = "Option::is_none")]
    pub suspend_day: Option<i64>,
    #[serde(rename = "resumeDay", skip_serializing_if = "Option::is_none")]
    pub resume_day: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum P6TaskPatchValue {
    Text(String),
    Day { day: i64 },
}

pub fn fields_from_row<F>(row: &P6TaskRow, mut day_of: F) -> P6ActivityTaskFields
where
    F: FnMut(&str) -> Option<i64>,
{
    let mut o = P6ActivityTaskFields::default();
    if let Some(v) = row.task_type.as_deref().filter(|s| !s.is_empty()) {
        o.p6_type = Some(v.to_string());
    }
    if let Some(v) = row.duration_type.as_deref().filter(|s| !s.is_empty()) {
        o.dur_type = Some(v.to_string());
    }
    if let Some(v) = row.complete_pct_type.as_deref().filter(|s| !s.is_empty()) {
        o.pct_type = Some(v.to_string());
    }
    if let Some(v) = row.phys_complete_pct.as_deref().filter(|s| !s.is_empty())
        && let Ok(n) = v.trim().parse::<f64>()
            && n.is_finite() {
                o.phys = Some(n);
            }
    if let Some(raw) = row.expect_end_date.as_deref().filter(|s| !s.is_empty())
        && let Some(i) = day_of(raw) {
            o.exp_finish = Some(i.max(0));
        }
    if let Some(raw) = row.suspend_date.as_deref().filter(|s| !s.is_empty())
        && let Some(i) = day_of(raw) {
            o.suspend_day = Some(i.max(0));
        }
    if let Some(raw) = row.resume_date.as_deref().filter(|s| !s.is_empty())
        && let Some(i) = day_of(raw) {
            o.resume_day = Some(i.max(0));
        }
    o
}

pub fn task_patch(
    a: &P6ActivityTaskFields,
    src: Option<&P6TaskRow>,
) -> BTreeMap<String, P6TaskPatchValue> {
    let mut patch = BTreeMap::new();
    let mut put_text = |field: &str, val: Option<&str>, src_val: Option<&str>| {
        if let Some(v) = val.filter(|s| !s.is_empty()) {
            let chosen = if src_val == Some(v) {
                src_val.unwrap_or(v)
            } else {
                v
            };
            patch.insert(field.to_string(), P6TaskPatchValue::Text(chosen.to_string()));
        }
    };
    put_text(
        "task_type",
        a.p6_type.as_deref(),
        src.and_then(|s| s.task_type.as_deref()),
    );
    put_text(
        "duration_type",
        a.dur_type.as_deref(),
        src.and_then(|s| s.duration_type.as_deref()),
    );
    put_text(
        "complete_pct_type",
        a.pct_type.as_deref(),
        src.and_then(|s| s.complete_pct_type.as_deref()),
    );
    if let Some(phys) = a.phys {
        let src_raw = src.and_then(|s| s.phys_complete_pct.as_deref());
        let src_num = src_raw
            .filter(|s| !s.is_empty())
            .and_then(|s| s.trim().parse::<f64>().ok())
            .filter(|n| n.is_finite());
        let val = if src_num == Some(phys) {
            src_raw.unwrap_or_default().to_string()
        } else if phys.fract() == 0.0 {
            format!("{}", phys as i64)
        } else {
            format!("{phys}")
        };
        patch.insert(
            "phys_complete_pct".to_string(),
            P6TaskPatchValue::Text(val),
        );
    }
    if let Some(day) = a.exp_finish {
        patch.insert("expect_end_date".to_string(), P6TaskPatchValue::Day { day });
    }
    if let Some(day) = a.suspend_day {
        patch.insert("suspend_date".to_string(), P6TaskPatchValue::Day { day });
    }
    if let Some(day) = a.resume_day {
        patch.insert("resume_date".to_string(), P6TaskPatchValue::Day { day });
    }
    patch
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct AssignmentRow {
    pub rsrc: Option<String>,
    #[serde(rename = "unitsPerDay")]
    pub units_per_day: Option<f64>,
    pub actual: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DerivedDemand {
    pub req: BTreeMap<String, i64>,
    #[serde(rename = "reqRaw")]
    pub req_raw: Option<BTreeMap<String, f64>>,
    #[serde(rename = "actQty")]
    pub act_qty: Option<BTreeMap<String, f64>>,
    pub frac: usize,
}

fn round6(v: f64) -> f64 {
    (v * 1_000_000.0).round() / 1_000_000.0
}

pub fn derive_demand(asg: &[AssignmentRow]) -> DerivedDemand {
    let mut sum_req: BTreeMap<String, f64> = BTreeMap::new();
    for g in asg {
        let Some(rsrc) = g.rsrc.as_deref().filter(|s| !s.is_empty()) else {
            continue;
        };
        let u = g.units_per_day.filter(|n| n.is_finite()).unwrap_or(0.0);
        if u > 0.0 {
            *sum_req.entry(rsrc.to_string()).or_insert(0.0) += u;
        }
    }

    let mut req: BTreeMap<String, i64> = BTreeMap::new();
    let mut req_raw: BTreeMap<String, f64> = BTreeMap::new();
    let mut frac = 0usize;
    for (k, v) in sum_req {
        let raw = round6(v);
        let u = (raw.round() as i64).max(1);
        if (raw - u as f64).abs() > 1e-6 {
            req_raw.insert(k.clone(), raw);
            frac += 1;
        }
        req.insert(k, u);
    }

    let mut act_qty: BTreeMap<String, f64> = BTreeMap::new();
    for g in asg {
        let Some(rsrc) = g.rsrc.as_deref().filter(|s| !s.is_empty()) else {
            continue;
        };
        let act = g.actual.filter(|n| n.is_finite()).unwrap_or(0.0);
        if act > 0.0 {
            let entry = act_qty.entry(rsrc.to_string()).or_insert(0.0);
            *entry = round6(*entry + act);
        }
    }

    DerivedDemand {
        req,
        req_raw: if req_raw.is_empty() {
            None
        } else {
            Some(req_raw)
        },
        act_qty: if act_qty.is_empty() {
            None
        } else {
            Some(act_qty)
        },
        frac,
    }
}
