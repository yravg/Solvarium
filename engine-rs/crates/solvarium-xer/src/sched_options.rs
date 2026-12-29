use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use crate::XerDocument;

pub const XER_MIN: u32 = 7;
pub const XER_MAX: u32 = 23;

pub type XerRowMap = BTreeMap<String, String>;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ProjectSelection {
    pub proj: Option<XerRowMap>,
    pub subjects: Vec<XerRowMap>,
    pub stubs: Vec<XerRowMap>,
    #[serde(rename = "tasksBy")]
    pub tasks_by: BTreeMap<String, usize>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SchedOpts {
    pub progress: String,
    pub retained: bool,
    #[serde(rename = "override")]
    pub progress_override: bool,
    #[serde(rename = "lagCal")]
    pub lag_cal: String,
    #[serde(rename = "floatType")]
    pub float_type: String,
    #[serde(rename = "criticalType")]
    pub critical_type: String,
    #[serde(rename = "criticalHours")]
    pub critical_hours: f64,
    #[serde(rename = "openCritical")]
    pub open_critical: bool,
    pub outer: String,
    #[serde(rename = "useProjectEnd")]
    pub use_project_end: bool,
    #[serde(rename = "multiPath")]
    pub multi_path: bool,
    #[serde(rename = "lagEarlyStart")]
    pub lag_early_start: bool,
    #[serde(rename = "useExpectEnd")]
    pub use_expect_end: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SchedOptionRow {
    pub key: String,
    pub label: String,
    pub value: String,
    pub field: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ReadSchedOptionsResult {
    pub proj: XerRowMap,
    pub so: XerRowMap,
    pub present: bool,
    pub opts: SchedOpts,
    pub rows: Vec<SchedOptionRow>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct XerVersionInfo {
    pub version: String,
    pub major: Option<u32>,
    pub minor: Option<u32>,
    pub date: String,
    pub product: String,
    pub kind: String,
    pub user: String,
    pub db: String,
    #[serde(rename = "dbName")]
    pub db_name: String,
    pub currency: String,
    pub range: String,
    pub textual: bool,
    pub supported: Option<bool>,
}

fn table_rows(doc: &XerDocument, name: &str) -> Vec<XerRowMap> {
    let Some(t) = doc.table(name) else {
        return Vec::new();
    };
    t.rows
        .iter()
        .map(|row| {
            let mut m = BTreeMap::new();
            for (i, f) in t.fields.iter().enumerate() {
                if let Some(val) = row.get(i) {
                    m.insert(f.clone(), val.clone());
                }
            }
            m
        })
        .collect()
}

fn get_str<'a>(row: &'a XerRowMap, key: &str) -> &'a str {
    row.get(key).map(String::as_str).unwrap_or("")
}

pub fn project_selection(doc: &XerDocument, proj_id: Option<&str>) -> ProjectSelection {
    let rows = table_rows(doc, "PROJECT");
    let tasks = table_rows(doc, "TASK");
    let mut tasks_by: BTreeMap<String, usize> = BTreeMap::new();
    for t in &tasks {
        let pid = get_str(t, "proj_id").to_string();
        *tasks_by.entry(pid).or_insert(0) += 1;
    }

    let with_tasks: Vec<XerRowMap> = rows
        .iter()
        .filter(|p| tasks_by.get(get_str(p, "proj_id")).copied().unwrap_or(0) > 0)
        .cloned()
        .collect();
    let flagged: Vec<XerRowMap> = with_tasks
        .iter()
        .filter(|p| get_str(p, "export_flag") == "Y")
        .cloned()
        .collect();

    let mut subjects = if flagged.is_empty() {
        with_tasks
    } else {
        flagged
    };
    subjects.sort_by(|a, b| {
        let ca = tasks_by.get(get_str(a, "proj_id")).copied().unwrap_or(0);
        let cb = tasks_by.get(get_str(b, "proj_id")).copied().unwrap_or(0);
        cb.cmp(&ca)
    });

    let mut proj = proj_id.and_then(|pid| {
        rows.iter()
            .find(|p| get_str(p, "proj_id") == pid)
            .cloned()
    });
    if proj.is_none() {
        proj = subjects.first().cloned().or_else(|| rows.first().cloned());
    }

    let stubs = rows
        .iter()
        .filter(|p| {
            let pid = get_str(p, "proj_id");
            proj.as_ref().is_some_and(|pr| get_str(pr, "proj_id") != pid)
                && !subjects.iter().any(|s| get_str(s, "proj_id") == pid)
        })
        .cloned()
        .collect();

    ProjectSelection {
        proj,
        subjects,
        stubs,
        tasks_by,
    }
}

pub fn pick_project(doc: &XerDocument) -> Result<XerRowMap, String> {
    project_selection(doc, None)
        .proj
        .ok_or_else(|| "XER has no PROJECT row".to_string())
}

fn parse_f64_or_zero(s: &str) -> f64 {
    s.trim()
        .parse::<f64>()
        .ok()
        .filter(|n| n.is_finite())
        .unwrap_or(0.0)
}

fn fmt_num_js(n: f64) -> String {
    if n.fract() == 0.0 {
        format!("{}", n as i64)
    } else {
        format!("{n}")
    }
}

pub fn read_sched_options(
    doc: &XerDocument,
    proj_override: Option<XerRowMap>,
) -> Result<ReadSchedOptionsResult, String> {
    let proj = match proj_override {
        Some(p) => p,
        None => pick_project(doc)?,
    };
    let pid = get_str(&proj, "proj_id").to_string();
    let so_rows = table_rows(doc, "SCHEDOPTIONS");
    let so_row = so_rows.into_iter().find(|r| get_str(r, "proj_id") == pid);
    let present = so_row.is_some();
    let so = so_row.unwrap_or_default();

    let yes = |key: &str| get_str(&so, key) == "Y";
    let retained_raw = get_str(&so, "sched_retained_logic");
    let progress = if yes("sched_progress_override") {
        "Progress override"
    } else if retained_raw == "N" {
        "Actual dates"
    } else {
        "Retained logic"
    }
    .to_string();

    let lag_cal_raw = get_str(&so, "sched_calendar_on_relationship_lag");
    let lag_cal = if lag_cal_raw.is_empty() {
        "rcal_Predecessor"
    } else {
        lag_cal_raw
    }
    .to_string();
    let lag_label = match lag_cal_raw {
        "rcal_Predecessor" | "" => "Predecessor calendar",
        "rcal_Successor" => "Successor calendar",
        "rcal_24hr" => "24-hour calendar",
        "rcal_Project" => "Project default calendar",
        other => other,
    }
    .to_string();

    let ft_raw = get_str(&so, "sched_float_type");
    let float_type = if ft_raw.is_empty() { "FT_FF" } else { ft_raw }.to_string();
    let ft_label = match ft_raw {
        "FT_FF" | "" => "Finish float (LF − EF)",
        "FT_SF" => "Start float (LS − ES)",
        "FT_Smallest" => "Smallest of start and finish float",
        other => other,
    }
    .to_string();

    let crit_type_raw = get_str(&proj, "critical_path_type");
    let critical_type = if crit_type_raw.is_empty() {
        "CT_TotFloat"
    } else {
        crit_type_raw
    }
    .to_string();
    let critical_hours = parse_f64_or_zero(get_str(&proj, "critical_drtn_hr_cnt"));
    let crit_h_s = fmt_num_js(critical_hours);

    let outer_raw = get_str(&so, "sched_outer_depend_type");
    let outer = if outer_raw.is_empty() {
        "SD_None"
    } else {
        outer_raw
    }
    .to_string();
    let outer_label = match outer_raw {
        "SD_None" | "" => "Ignored",
        "SD_Start" => "External early start used",
        "SD_Finish" => "External late finish used",
        "SD_Both" => "External early start and late finish used",
        _ => "Ignored",
    }
    .to_string();

    let open_critical = yes("sched_open_critical_flag");
    let use_project_end = yes("sched_use_project_end_date_for_float");
    let multi_path = yes("enable_multiple_longest_path_calc");
    let lag_early_start = yes("sched_lag_early_start_flag");
    let use_expect_end = yes("sched_use_expect_end_flag");

    let plan_end = get_str(&proj, "plan_end_date");
    let rows = vec![
        SchedOptionRow {
            key: "progress".to_string(),
            label: "Progress logic".to_string(),
            value: progress.clone(),
            field: format!(
                "retained_logic {}{}",
                if retained_raw.is_empty() { "—" } else { retained_raw },
                if yes("sched_progress_override") {
                    " · override Y"
                } else {
                    ""
                }
            ),
        },
        SchedOptionRow {
            key: "lagCal".to_string(),
            label: "Lag calendar".to_string(),
            value: lag_label,
            field: lag_cal.clone(),
        },
        SchedOptionRow {
            key: "float".to_string(),
            label: "Total float".to_string(),
            value: ft_label,
            field: float_type.clone(),
        },
        SchedOptionRow {
            key: "critical".to_string(),
            label: "Critical when".to_string(),
            value: if crit_type_raw == "CT_DrivPath" {
                "Longest path".to_string()
            } else {
                format!("Total float ≤ {crit_h_s}h")
            },
            field: format!("{critical_type} · {crit_h_s}h"),
        },
        SchedOptionRow {
            key: "open".to_string(),
            label: "Open ends".to_string(),
            value: if open_critical {
                "Critical"
            } else {
                "Not critical"
            }
            .to_string(),
            field: format!(
                "open_critical {}",
                if get_str(&so, "sched_open_critical_flag").is_empty() {
                    "N"
                } else {
                    get_str(&so, "sched_open_critical_flag")
                }
            ),
        },
        SchedOptionRow {
            key: "outer".to_string(),
            label: "External links".to_string(),
            value: outer_label,
            field: format!("outer_depend {}", outer.replace("SD_", "")),
        },
        SchedOptionRow {
            key: "multi".to_string(),
            label: "Float paths".to_string(),
            value: if multi_path {
                "Multiple paths on"
            } else {
                "Multiple paths off"
            }
            .to_string(),
            field: format!(
                "multi_path {}",
                if get_str(&so, "enable_multiple_longest_path_calc").is_empty() {
                    "N"
                } else {
                    get_str(&so, "enable_multiple_longest_path_calc")
                }
            ),
        },
        SchedOptionRow {
            key: "projEnd".to_string(),
            label: "Float to".to_string(),
            value: if use_project_end && !plan_end.is_empty() {
                format!("Must-finish-by {plan_end}")
            } else {
                "Project early finish".to_string()
            },
            field: format!(
                "proj_end_float {}",
                if get_str(&so, "sched_use_project_end_date_for_float").is_empty() {
                    "N"
                } else {
                    get_str(&so, "sched_use_project_end_date_for_float")
                }
            ),
        },
    ];

    Ok(ReadSchedOptionsResult {
        proj,
        so,
        present,
        opts: SchedOpts {
            retained: progress == "Retained logic",
            progress_override: progress == "Progress override",
            progress,
            lag_cal,
            float_type,
            critical_type,
            critical_hours,
            open_critical,
            outer,
            use_project_end,
            multi_path,
            lag_early_start,
            use_expect_end,
        },
        rows,
    })
}

pub fn xer_version_info(header_line: &str) -> XerVersionInfo {
    let parts: Vec<&str> = header_line.split('\t').collect();
    let get = |i: usize| parts.get(i).copied().unwrap_or("").trim().to_string();
    let version = get(1);
    let mut major = None;
    let mut minor = None;

    let digits_end = version
        .bytes()
        .take_while(|b| b.is_ascii_digit())
        .count();
    if digits_end > 0 {
        major = version[..digits_end].parse::<u32>().ok();
        if let Some(after_dot) = version[digits_end..].strip_prefix('.') {
            let m_end = after_dot
                .bytes()
                .take_while(|b| b.is_ascii_digit())
                .count();
            if m_end > 0 {
                minor = after_dot[..m_end].parse::<u32>().ok();
            }
        }
    }
    let textual = !version.is_empty() && major.is_none();
    let supported = major.map(|m| (XER_MIN..=XER_MAX).contains(&m));

    XerVersionInfo {
        version,
        major,
        minor,
        date: get(2),
        kind: get(3),
        user: get(4),
        db: get(5),
        db_name: get(6),
        product: get(7),
        currency: get(8),
        range: format!("{XER_MIN}–{XER_MAX}"),
        textual,
        supported,
    }
}
