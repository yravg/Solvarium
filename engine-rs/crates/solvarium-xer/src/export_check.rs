use std::collections::{BTreeMap, HashMap, HashSet};

use serde::{Deserialize, Serialize};

const CODE_MAX: usize = 40;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ExportCheckPred {
    pub id: String,
    #[serde(rename = "type", default)]
    pub link_type: Option<String>,
    #[serde(default)]
    pub lag: Option<f64>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ExportCheckActivity {
    pub id: String,
    #[serde(default)]
    pub name: Option<String>,
    pub dur: f64,
    #[serde(default)]
    pub cal: Option<String>,
    #[serde(default)]
    pub preds: Vec<ExportCheckPred>,
    #[serde(default)]
    pub req: BTreeMap<String, f64>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ExportCheckResource {
    pub id: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ExportCheckProject {
    #[serde(default)]
    pub activities: Vec<ExportCheckActivity>,
    #[serde(default)]
    pub calendars: BTreeMap<String, serde_json::Value>,
    #[serde(default)]
    pub resources: Vec<ExportCheckResource>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ExportFinding {
    pub code: String,
    pub ids: Vec<String>,
    pub text: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ExportCarries {
    pub activities: usize,
    pub links: usize,
    pub calendars: usize,
    pub resources: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ExportCheckResult {
    pub carries: ExportCarries,
    pub warnings: Vec<ExportFinding>,
    pub errors: Vec<ExportFinding>,
    pub ok: bool,
}

fn add_finding(list: &mut Vec<ExportFinding>, code: &str, ids: Vec<String>, label: &str) {
    if ids.is_empty() {
        return;
    }
    let preview: Vec<&str> = ids.iter().take(10).map(String::as_str).collect();
    let suffix = if ids.len() > 10 { ", …" } else { "" };
    let text = format!(
        "{} ({}): {}{}",
        label,
        ids.len(),
        preview.join(", "),
        suffix
    );
    list.push(ExportFinding {
        code: code.to_string(),
        ids,
        text,
    });
}

fn find_first_loop(acts: &[ExportCheckActivity]) -> Option<Vec<String>> {
    let mut adj: HashMap<&str, Vec<&str>> = HashMap::new();
    let id_set: HashSet<&str> = acts.iter().map(|a| a.id.as_str()).collect();
    for a in acts {
        for p in &a.preds {
            if id_set.contains(p.id.as_str()) {
                adj.entry(p.id.as_str()).or_default().push(a.id.as_str());
            }
        }
    }

    let mut color: HashMap<&str, u8> = HashMap::new();
    let mut stack: Vec<&str> = Vec::new();

    fn dfs<'a>(
        u: &'a str,
        adj: &HashMap<&'a str, Vec<&'a str>>,
        color: &mut HashMap<&'a str, u8>,
        stack: &mut Vec<&'a str>,
    ) -> Option<Vec<String>> {
        color.insert(u, 1);
        stack.push(u);
        if let Some(nexts) = adj.get(u) {
            for &v in nexts {
                match color.get(v).copied().unwrap_or(0) {
                    1 => {
                        if let Some(pos) = stack.iter().position(|&x| x == v) {
                            return Some(stack[pos..].iter().map(|s| (*s).to_string()).collect());
                        }
                    }
                    0 => {
                        if let Some(cycle) = dfs(v, adj, color, stack) {
                            return Some(cycle);
                        }
                    }
                    _ => {}
                }
            }
        }
        stack.pop();
        color.insert(u, 2);
        None
    }

    for a in acts {
        if color.get(a.id.as_str()).copied().unwrap_or(0) == 0
            && let Some(cycle) = dfs(a.id.as_str(), &adj, &mut color, &mut stack)
        {
            return Some(cycle);
        }
    }
    None
}

pub fn check_export(project: &ExportCheckProject, hours_per_day: f64) -> ExportCheckResult {
    let acts = &project.activities;
    let cals = &project.calendars;
    let res: HashSet<&str> = project.resources.iter().map(|r| r.id.as_str()).collect();
    let mut warnings = Vec::new();
    let mut errors = Vec::new();

    let id_set: HashSet<&str> = acts.iter().map(|a| a.id.as_str()).collect();

    if acts.is_empty() {
        errors.push(ExportFinding {
            code: "no-activities".to_string(),
            ids: Vec::new(),
            text: "The version has no activities".to_string(),
        });
    }

    let mut seen_ids = HashSet::new();
    let mut dup_ids = Vec::new();
    let mut dup_recorded = HashSet::new();
    for a in acts {
        if !seen_ids.insert(a.id.as_str()) && dup_recorded.insert(a.id.as_str()) {
            dup_ids.push(a.id.clone());
        }
    }
    add_finding(
        &mut errors,
        "duplicate-id",
        dup_ids,
        "Duplicate activity IDs",
    );

    let bad_dur: Vec<String> = acts
        .iter()
        .filter(|a| !a.dur.is_finite() || a.dur < 0.0)
        .map(|a| a.id.clone())
        .collect();
    add_finding(
        &mut errors,
        "bad-duration",
        bad_dur,
        "Missing or negative durations",
    );

    if let Some(loop_ids) = find_first_loop(acts) {
        let mut chain = loop_ids.clone();
        if let Some(first) = loop_ids.first() {
            chain.push(first.clone());
        }
        errors.push(ExportFinding {
            code: "loop".to_string(),
            ids: loop_ids,
            text: format!("Circular logic {}", chain.join(" → ")),
        });
    }

    let sub_hour = |h: f64| (h - h.round()).abs() > 1e-9;

    let mut bad_link_type = Vec::new();
    let mut dangling_links = Vec::new();
    let mut sub_hour_lags = Vec::new();
    let mut valid_links = 0usize;

    for a in acts {
        for p in &a.preds {
            let lt = p.link_type.as_deref().unwrap_or("FS");
            if !matches!(lt, "FS" | "SS" | "FF" | "SF") {
                bad_link_type.push(a.id.clone());
            }
            if id_set.contains(p.id.as_str()) {
                valid_links += 1;
            } else {
                dangling_links.push(a.id.clone());
            }
            let lag = p.lag.unwrap_or(0.0);
            if sub_hour(lag * hours_per_day) {
                sub_hour_lags.push(a.id.clone());
            }
        }
    }

    add_finding(
        &mut warnings,
        "link-type",
        bad_link_type,
        "Unsupported link types, written as FS",
    );
    add_finding(
        &mut warnings,
        "dangling-link",
        dangling_links,
        "Links to missing activities, left out",
    );

    let sub_hour_durs: Vec<String> = acts
        .iter()
        .filter(|a| a.dur.is_finite() && sub_hour(a.dur * hours_per_day))
        .map(|a| a.id.clone())
        .collect();
    add_finding(
        &mut warnings,
        "sub-hour",
        sub_hour_durs,
        "Sub-hour durations, rounded",
    );
    add_finding(
        &mut warnings,
        "sub-hour-lag",
        sub_hour_lags,
        "Sub-hour lags, rounded",
    );

    let missing_cals: Vec<String> = acts
        .iter()
        .filter(|a| {
            a.cal
                .as_deref()
                .is_some_and(|c| !c.is_empty() && !cals.contains_key(c))
        })
        .map(|a| a.id.clone())
        .collect();
    add_finding(
        &mut warnings,
        "missing-calendar",
        missing_cals,
        "Calendars not in the version, default calendar used",
    );

    let missing_res: Vec<String> = acts
        .iter()
        .filter(|a| {
            a.req
                .iter()
                .any(|(r, &qty)| qty != 0.0 && !res.contains(r.as_str()))
        })
        .map(|a| a.id.clone())
        .collect();
    add_finding(
        &mut warnings,
        "missing-resource",
        missing_res,
        "Resources not in the version, assignment left out",
    );

    let long_codes: Vec<String> = acts
        .iter()
        .filter(|a| a.id.chars().count() > CODE_MAX)
        .map(|a| a.id.clone())
        .collect();
    add_finding(
        &mut warnings,
        "code-length",
        long_codes,
        &format!("Activity IDs longer than {CODE_MAX} characters"),
    );

    let cleaned_text: Vec<String> = acts
        .iter()
        .filter(|a| {
            let name = a.name.as_deref().unwrap_or("");
            name.contains(['\t', '\r', '\n']) || a.id.contains(['\t', '\r', '\n'])
        })
        .map(|a| a.id.clone())
        .collect();
    add_finding(
        &mut warnings,
        "text-cleaned",
        cleaned_text,
        "Tabs or line breaks in names, replaced by spaces",
    );

    let ok = errors.is_empty();
    ExportCheckResult {
        carries: ExportCarries {
            activities: acts.len(),
            links: valid_links,
            calendars: cals.len(),
            resources: res.len(),
        },
        warnings,
        errors,
        ok,
    }
}
