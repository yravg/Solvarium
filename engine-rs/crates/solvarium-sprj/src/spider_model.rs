//! Spider extended model extractor beyond the schedule grid (port of `app/src/io/spiderModel.ts`).
//!
//! Populates `F32` costs, `F64` financing tranches, `F17` resource costs/pools, `F59` materials,
//! `F58` cost centres, `F49` user fields, `F51`/`F11` teams, `F21` structures (OBS/RBS/MBS/WBS),
//! `F74` organisation, `F75` programme, `F72` time-location layouts, `F34` performance archive,
//! `F31` change log, and `F23` default team, with the 400 KB size guard and import/parked report.

use std::collections::{BTreeMap, HashSet};

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

use crate::knowledge::sprj_knowledge;
use crate::spider_org::{spider_org, spider_programme};

pub const MODEL_EXT_MAX_CHARS: usize = 400_000;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SpiderImportMapEntry {
    pub status: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub target: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub why: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SpiderModelReport {
    pub imported: Vec<String>,
    pub parked: Vec<String>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SpiderModelExtResult {
    pub ext: Value,
    pub report: SpiderModelReport,
}

const SCHEDULE_KEYS: &[&str] = &[
    "project",
    "activities",
    "links",
    "resources",
    "assigns",
    "weeks",
    "calendars",
    "days",
    "excepts",
    "calendarsExcepts",
    "wbs",
    "wbsCont",
    "wbsObjects",
    "resourcesMults",
    "resourcesMultsCont",
    "resourcesSkills",
    "resourcesSkillsCont",
    "assignsResourcesMults",
    "assignsResourcesSkills",
    "assignsHierarchy",
];

const IMPORTED_TARGETS: &[(&str, &str)] = &[
    ("costs", "F32 cost components"),
    ("activitiesCosts", "F32 cost entries (Fix, Hour inputs)"),
    ("assignsCosts", "F32 cost entries on assignments"),
    ("resourcesCosts", "F17 resource cost per hour"),
    ("materials", "F59 materials"),
    ("materialsCosts", "F59 material price"),
    ("resourcesMaterials", "F59 consumption per resource hour"),
    ("activitiesMaterials", "F59 consumption on activities"),
    ("assignsMaterials", "F59 consumption on assignments"),
    ("matSets", "F59 material sets"),
    ("matSetsCont", "F59 material sets"),
    ("matCenters", "F59 material centres"),
    ("matCentersCont", "F59 material centres"),
    ("costCenters", "F58 cost centres"),
    ("costCentersCont", "F58 cost centre members"),
    ("resCenters", "F17 resource group"),
    ("resCentersCont", "F17 resource group"),
    ("userFields", "F49 user fields"),
    ("userFieldsValues", "F49 user field values"),
    ("fieldsEnumerableValues", "F49 enumerated values"),
    (
        "performance",
        "F34 performance archive (actual volume, work load and cost per input)",
    ),
    ("teams", "F51 teams"),
    ("obs", "F21 OBS"),
    ("obsCont", "F21 OBS nodes"),
    ("obsObjects", "F21 OBS objects"),
    ("rbs", "F21 RBS"),
    ("rbsCont", "F21 RBS nodes"),
    ("rbsObjects", "F21 RBS objects"),
    ("mbs", "F21 MBS"),
    ("mbsCont", "F21 MBS nodes"),
    ("mbsObjects", "F21 MBS objects"),
    (
        "layouts",
        "F72 Time x Location layouts (code and name only); DSH Spider Modes (Gantt layout and pane descriptions, ext.SPMODES)",
    ),
    (
        "users",
        "F74 users (role from the right, flags, folder, addresses)",
    ),
    ("accessRights", "F74 access rights"),
    (
        "accessRightsCont",
        "F74 access rights (per-node grants: reported, not read)",
    ),
    ("areas", "F74 areas"),
    ("areasParams", "F74 area conditions"),
    (
        "actionsLog",
        "F31 Spider change log (kept as read-only history; newest 500 rows)",
    ),
    ("pbs", "F75 programme (PBS; unverified shape)"),
    ("pbsCont", "F75 PBS nodes (unverified shape)"),
    ("pbsObjects", "F75 PBS projects (unverified shape)"),
];

fn park_why(k: &str) -> &'static str {
    if k.starts_with("assignsResourcesSkills") {
        return "skill assignments (a skill stands for a pool of resources); the app assigns the resources themselves, so it keeps no skill substitution; kept in the carried file for a lossless re-export";
    }
    if matches!(k, "structure_3" | "structure_5" | "structure_6") {
        return "a structure table the .sprj decoder carries outside the Spider JSON key list (the 3rd, 5th or 6th kind-118 table that is not the WBS, OBS, MBS or RBS; one root row: Code, Name, Calen; their meaning is not learned); no window reads them; kept in the carried file";
    }
    if k.starts_with("monteCarlo") || k.starts_with("trends") {
        return "Spider's own Monte Carlo samples and trend heads (results of its run); F43 / F60 / F62 compute theirs from the schedule and the saved versions";
    }
    if k.starts_with("performance")
        || k.starts_with("reports")
        || k.starts_with("statistic")
        || k.starts_with("areasStatistics")
    {
        return "results Spider calculated or output settings; the app recalculates them (F34 / F56 / F78 read the plan, not these rows)";
    }
    if [
        "printTemplates",
        "filters",
        "markers",
        "standardFields",
        "scripts",
        "formulas",
        "refBooks",
        "signals",
        "piquets",
        "types",
    ]
    .iter()
    .any(|p| k.starts_with(p))
    {
        return "Spider screen or UI configuration with no window in the app";
    }
    let lower = k.to_ascii_lowercase();
    if [
        "periods",
        "production",
        "overtimes",
        "skills",
        "mults",
        "interruptions",
    ]
    .iter()
    .any(|p| lower.contains(p))
    {
        return "time-phased or productivity detail not modelled yet; kept in the carried file for a lossless re-export";
    }
    if ["Costs", "Materials", "MatSets", "Centers"]
        .iter()
        .any(|s| k.ends_with(s))
    {
        return "calculated roll-up (Plan / Total) of a structure or object; the app recomputes it";
    }
    if k.starts_with("risks") || k.starts_with("riskExcepts") || k.starts_with("triggers") {
        return "risk register tables; the risk window reads the Monte Carlo inputs of the activities";
    }
    if k.ends_with("Fields") {
        return "column layout of a Spider table";
    }
    "no window reads it yet; kept in the carried file for a lossless re-export"
}

/// Build the full `SPIDER_IMPORT_MAP` matching `spiderModel.ts`.
pub fn spider_import_map() -> BTreeMap<String, SpiderImportMapEntry> {
    let mut map = BTreeMap::new();
    let know = sprj_knowledge();
    for k in &know.keys {
        if SCHEDULE_KEYS.contains(&k.as_str()) {
            map.insert(
                k.clone(),
                SpiderImportMapEntry {
                    status: "schedule".to_string(),
                    target: Some(
                        "schedule import (project, activities, links, resources, calendars)"
                            .to_string(),
                    ),
                    why: None,
                },
            );
        } else if let Some(&(_, target)) = IMPORTED_TARGETS.iter().find(|&&(ik, _)| ik == k) {
            map.insert(
                k.clone(),
                SpiderImportMapEntry {
                    status: "imported".to_string(),
                    target: Some(target.to_string()),
                    why: None,
                },
            );
        } else {
            map.insert(
                k.clone(),
                SpiderImportMapEntry {
                    status: "parked".to_string(),
                    target: None,
                    why: Some(park_why(k).to_string()),
                },
            );
        }
    }
    for &(k, target) in IMPORTED_TARGETS {
        map.entry(k.to_string())
            .or_insert_with(|| SpiderImportMapEntry {
                status: "imported".to_string(),
                target: Some(target.to_string()),
                why: None,
            });
    }
    for k in ["structure_3", "structure_5", "structure_6"] {
        map.insert(
            k.to_string(),
            SpiderImportMapEntry {
                status: "parked".to_string(),
                target: None,
                why: Some(park_why(k).to_string()),
            },
        );
    }
    map
}

pub fn extra_keys() -> Vec<&'static str> {
    IMPORTED_TARGETS.iter().map(|&(k, _)| k).collect()
}

fn str_v(v: Option<&Value>, d: &str) -> String {
    match v {
        None | Some(Value::Null) => d.to_string(),
        Some(Value::String(s)) => s.clone(),
        Some(Value::Number(n)) => n.to_string(),
        Some(Value::Bool(b)) => b.to_string(),
        Some(other) => other.to_string(),
    }
}

fn num_v(v: Option<&Value>, d: f64) -> f64 {
    match v {
        None | Some(Value::Null) => d,
        Some(Value::Number(n)) => n.as_f64().filter(|x| x.is_finite()).unwrap_or(d),
        Some(Value::String(s)) if s.is_empty() => d,
        Some(Value::String(s)) => s.parse::<f64>().ok().filter(|x| x.is_finite()).unwrap_or(d),
        _ => d,
    }
}

fn has_nz(v: Option<&Value>) -> bool {
    match v {
        None | Some(Value::Null) => false,
        Some(Value::String(s)) if s.is_empty() => false,
        _ => num_v(v, 0.0) != 0.0,
    }
}

fn yes_v(v: Option<&Value>, d: bool) -> bool {
    match v {
        None | Some(Value::Null) => d,
        Some(Value::String(s)) if s.is_empty() => d,
        _ => str_v(v, "") == "Yes",
    }
}

fn safe_id(c: &str) -> String {
    c.chars()
        .map(|ch| {
            if ch.is_ascii_alphanumeric() || ch == '_' {
                ch
            } else {
                '_'
            }
        })
        .collect()
}

fn iso_date_spider(t: &str) -> String {
    let trimmed = t.trim();
    let date_part = trimmed.split_whitespace().next().unwrap_or("");
    let parts: Vec<&str> = date_part.split('/').collect();
    if parts.len() < 3 {
        return String::new();
    }
    let (Ok(mo), Ok(da), Ok(mut yr)) = (
        parts[0].parse::<u32>(),
        parts[1].parse::<u32>(),
        parts[2].parse::<u32>(),
    ) else {
        return String::new();
    };
    if yr < 100 {
        yr += 2000;
    }
    format!("{yr:04}-{mo:02}-{da:02}")
}

fn iso_datetime_spider(t: &str) -> String {
    let trimmed = t.trim();
    let mut it = trimmed.split_whitespace();
    let Some(dp) = it.next() else {
        return t.to_string();
    };
    let Some(tp) = it.next() else {
        return t.to_string();
    };
    let d = iso_date_spider(dp);
    let tparts: Vec<&str> = tp.split(':').collect();
    if d.is_empty() || tparts.len() < 3 {
        return t.to_string();
    }
    let (Ok(hh), Ok(mm), Ok(ss)) = (
        tparts[0].parse::<u32>(),
        tparts[1].parse::<u32>(),
        tparts[2].parse::<u32>(),
    ) else {
        return t.to_string();
    };
    format!("{d}T{hh:02}:{mm:02}:{ss:02}")
}

fn rows_of<'a>(sp: &'a Value, k: &str) -> Vec<&'a Map<String, Value>> {
    sp.get(k)
        .and_then(Value::as_array)
        .map(|arr| arr.iter().filter_map(Value::as_object).collect())
        .unwrap_or_default()
}

fn parse_content_codes(r: &Map<String, Value>) -> Vec<(String, String)> {
    str_v(r.get("ContentCodes"), "")
        .split('|')
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| {
            let b = s.as_bytes();
            if b.len() >= 3 && b[0].is_ascii_alphabetic() && b[1].is_ascii_whitespace() {
                (
                    (b[0] as char).to_ascii_uppercase().to_string(),
                    s[1..].trim_start().to_string(),
                )
            } else {
                (String::new(), s.to_string())
            }
        })
        .collect()
}

fn group_members(
    sp: &Value,
    cont_key: &str,
    group_cols: &[&str],
    groups: &[&Map<String, Value>],
) -> BTreeMap<String, Vec<(String, String)>> {
    let mut by: BTreeMap<String, Vec<(String, String)>> = groups
        .iter()
        .map(|g| (str_v(g.get("Code"), ""), Vec::new()))
        .collect();
    for r in rows_of(sp, cont_key) {
        let gc = group_cols
            .iter()
            .find_map(|&c| r.get(c).filter(|v| !v.is_null() && v.as_str() != Some("")));
        if let (Some(gcv), Some(obj_v)) = (gc, r.get("ObjCode")) {
            let key = str_v(Some(gcv), "");
            if let Some(list) = by.get_mut(&key) {
                list.push((
                    str_v(r.get("ObjType"), "").to_ascii_uppercase(),
                    str_v(Some(obj_v), ""),
                ));
            }
        }
    }
    for g in groups {
        let key = str_v(g.get("Code"), "");
        if by.get(&key).is_some_and(Vec::is_empty) {
            by.insert(key, parse_content_codes(g));
        }
    }
    by
}

fn main_wbs_code(sp: &Value) -> Option<String> {
    let heads = rows_of(sp, "wbs");
    if let Some(h) = heads
        .iter()
        .find(|r| str_v(r.get("RespStruct"), "") == "Yes")
        .or_else(|| heads.first())
    {
        return Some(str_v(h.get("Code"), ""));
    }
    rows_of(sp, "wbsCont")
        .first()
        .map(|r| str_v(r.get("StructCode"), ""))
}

fn seed_cost_model(project: &Value) -> Value {
    let day_cost = num_v(project.get("dayCost"), 0.0);
    let penalty = num_v(project.get("penaltyPerDay"), 0.0);
    let make_comp = |id: &str,
                     code: &str,
                     name: &str,
                     basis: &str,
                     unit_cost: f64,
                     system: Value,
                     sched: bool| {
        json!({
            "discount": 0,
            "capital": false,
            "quantity": 0,
            "formula": "",
            "funding": false,
            "currency": "",
            "calcOvertime": true,
            "doMC": true,
            "id": id,
            "code": code,
            "name": name,
            "basis": basis,
            "unitCost": unit_cost,
            "system": system,
            "sched": sched,
            "risk": true,
        })
    };
    let mut comps = vec![
        make_comp(
            "TD",
            "TD",
            "Time-dependent (indirect)",
            "wd",
            day_cost,
            json!("td"),
            false,
        ),
        make_comp(
            "FX",
            "FX",
            "Fixed costs and lump sums",
            "fixed",
            1.0,
            Value::Null,
            true,
        ),
        make_comp(
            "RES",
            "RES",
            "Resource hire (rate card)",
            "hour",
            0.0,
            json!("res"),
            true,
        ),
    ];
    if penalty > 0.0 {
        comps.push(make_comp(
            "LD",
            "LD",
            "Delay penalty (LDs)",
            "wd",
            penalty,
            json!("ld"),
            false,
        ));
    }
    json!({
        "v": 1,
        "components": comps,
        "entries": [],
        "periods": {},
        "userFields": {},
        "volumes": {},
        "options": {
            "materialAssign": "off",
            "phaseSupply": "start",
            "archive": false,
            "materialSchedule": "off",
            "distribution": "even",
            "resourceCentre": "none",
        },
        "seq": 0,
    })
}

/// Extract extended Spider models (`F32`, `F64`, `F17`, `F59`, `F58`, `F49`, `F51`, `F11`,
/// `F21`, `F74`, `F75`, `F72`, `F34`, `F31`, `F23`) and import/parked report.
pub fn spider_model_ext(sp: &Value, project: &Value) -> SpiderModelExtResult {
    let mut ext = Map::new();
    let mut warnings: Vec<String> = Vec::new();
    let mut imported: Vec<String> = Vec::new();
    let mut used: Vec<String> = Vec::new();
    let mut used_set: HashSet<String> = HashSet::new();

    let present = |k: &str| !rows_of(sp, k).is_empty();
    let mut mark = |ks: &[&str]| {
        for &k in ks {
            if present(k) && used_set.insert(k.to_string()) {
                used.push(k.to_string());
            }
        }
    };

    // Monte Carlo / trends history
    let mc_rows = rows_of(sp, "monteCarlo");
    let sprj_trends = sp
        .get("_sprj")
        .and_then(|s| s.get("trends"))
        .and_then(Value::as_array);
    if !mc_rows.is_empty() || sprj_trends.is_some() {
        let mut samples: Vec<f64> = mc_rows
            .iter()
            .filter_map(|r| {
                let v = r.get("DurPlanD")?;
                if v.is_null() || v.as_str() == Some("") {
                    return None;
                }
                let n = num_v(Some(v), f64::NAN);
                n.is_finite().then_some(n)
            })
            .collect();
        samples.sort_by(|a, b| a.total_cmp(b));
        let trends: Vec<Value> = sprj_trends
            .map(|arr| {
                arr.iter()
                    .filter(|r| {
                        r.get("code").and_then(Value::as_str).is_some()
                            && r.get("points")
                                .and_then(Value::as_array)
                                .is_some_and(|pts| {
                                    pts.iter().all(|p| {
                                        p.get("date").and_then(Value::as_str).is_some()
                                            && p.get("value")
                                                .and_then(Value::as_f64)
                                                .is_some_and(f64::is_finite)
                                    })
                                })
                    })
                    .cloned()
                    .collect()
            })
            .unwrap_or_default();
        let p50 = if samples.is_empty() {
            Value::Null
        } else {
            let idx = ((samples.len() as f64 * 0.5).ceil() as usize).saturating_sub(1);
            json!(samples[idx.min(samples.len() - 1)])
        };
        let p80 = if samples.is_empty() {
            Value::Null
        } else {
            let idx = ((samples.len() as f64 * 0.8).ceil() as usize).saturating_sub(1);
            json!(samples[idx.min(samples.len() - 1)])
        };
        ext.insert(
            "spiderRiskHistory".to_string(),
            json!({
                "trends": trends,
                "trials": samples.len(),
                "p50": p50,
                "p80": p80,
            }),
        );
    }

    let acts: HashSet<String> = project
        .get("activities")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .filter_map(|a| a.get("id").map(|v| str_v(Some(v), "")))
                .collect()
        })
        .unwrap_or_default();
    let res_ids: HashSet<String> = project
        .get("resources")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .filter_map(|r| r.get("id").map(|v| str_v(Some(v), "")))
                .collect()
        })
        .unwrap_or_default();

    // ---- F32 costs & F64 financing
    let mut comp_of: BTreeMap<String, String> = BTreeMap::new();
    if present("costs") {
        let mut m = seed_cost_model(project);
        let mut taken: HashSet<String> = m["components"]
            .as_array()
            .map(|arr| {
                arr.iter()
                    .map(|c| c["code"].as_str().unwrap_or("").to_ascii_lowercase())
                    .collect()
            })
            .unwrap_or_default();
        for r in rows_of(sp, "costs") {
            let code = str_v(r.get("Code"), "");
            if code.is_empty() {
                continue;
            }
            let id = format!("sp_{}", safe_id(&code));
            let unit = num_v(r.get("Cost"), 1.0);
            comp_of.insert(code.clone(), id.clone());
            let final_code = if taken.contains(&code.to_ascii_lowercase()) {
                format!("sp_{code}")
            } else {
                taken.insert(code.to_ascii_lowercase());
                code.clone()
            };
            let mut obj = json!({
                "id": id,
                "code": final_code,
                "name": str_v(r.get("Name"), &code),
                "basis": "fixed",
                "unitCost": unit,
                "sched": yes_v(r.get("f_UseInSched"), true),
                "risk": yes_v(r.get("f_UseInRisk"), true),
                "calcOvertime": yes_v(r.get("f_CalcOvertime"), true),
                "doMC": yes_v(r.get("f_DoMC"), true),
                "system": null,
                "discount": 0,
                "npvRate": num_v(r.get("Discount"), 0.0),
                "capital": yes_v(r.get("f_Capital"), false),
                "quantity": 0,
                "formula": "",
                "funding": unit < 0.0,
                "currency": "",
            });
            if yes_v(r.get("ByFormula"), false)
                && let Some(om) = obj.as_object_mut()
            {
                om.insert("spiderByFormula".to_string(), json!(true));
            }
            if let Some(arr) = m["components"].as_array_mut() {
                arr.push(obj);
            }
        }
        let mut seq = 0usize;
        let mut entries = Vec::new();
        for r in rows_of(sp, "activitiesCosts")
            .into_iter()
            .chain(rows_of(sp, "operCost"))
        {
            let Some(comp) = comp_of.get(&str_v(r.get("CostCode"), "")) else {
                continue;
            };
            let op = str_v(r.get("OperCode"), "");
            if !acts.contains(&op) || !(has_nz(r.get("Fix")) || has_nz(r.get("Hour"))) {
                continue;
            }
            seq += 1;
            entries.push(json!({
                "id": format!("E{seq}"),
                "fix": num_v(r.get("Fix"), 0.0),
                "hour": if has_nz(r.get("Hour")) { json!(num_v(r.get("Hour"), 0.0)) } else { Value::Null },
                "vol": null,
                "volume": null,
                "fact": null,
                "comp": comp,
                "kind": "activity",
                "obj": op,
            }));
        }
        for r in rows_of(sp, "assignsCosts") {
            let Some(comp) = comp_of.get(&str_v(r.get("CostCode"), "")) else {
                continue;
            };
            let op = str_v(r.get("OperCode"), "");
            let rc = str_v(r.get("ResCode"), "");
            if !acts.contains(&op)
                || !res_ids.contains(&rc)
                || !(has_nz(r.get("Fix")) || has_nz(r.get("Hour")))
            {
                continue;
            }
            seq += 1;
            entries.push(json!({
                "id": format!("E{seq}"),
                "fix": num_v(r.get("Fix"), 0.0),
                "hour": if has_nz(r.get("Hour")) { json!(num_v(r.get("Hour"), 0.0)) } else { Value::Null },
                "vol": null,
                "volume": null,
                "fact": null,
                "comp": comp,
                "kind": "assignment",
                "obj": format!("{op}|{rc}"),
            }));
        }
        m["seq"] = json!(seq);
        m["entries"] = Value::Array(entries);
        ext.insert("F32".to_string(), m);
        mark(&["costs", "activitiesCosts", "assignsCosts"]);
        imported.push("costs".to_string());
        if seq > 0 {
            imported.push("activitiesCosts".to_string());
        }
    }

    // ---- F17 resource costs & groups
    let mut f17: Map<String, Value> = Map::new();
    for r in rows_of(sp, "resourcesCosts") {
        let rid = str_v(r.get("ResCode"), "");
        let Some(comp) = comp_of.get(&str_v(r.get("CostCode"), "")) else {
            continue;
        };
        let hr = num_v(r.get("Hour"), 0.0);
        if !res_ids.contains(&rid) || hr <= 0.0 || !hr.is_finite() {
            continue;
        }
        if let Some(entry) = f17
            .entry(rid)
            .or_insert_with(|| Value::Object(Map::new()))
            .as_object_mut()
            && let Some(arr) = entry
                .entry("costs".to_string())
                .or_insert_with(|| Value::Array(Vec::new()))
                .as_array_mut()
        {
            arr.push(json!({ "comp": comp, "perHour": hr }));
        }
    }
    if !f17.is_empty() {
        mark(&["resourcesCosts"]);
        imported.push("resourcesCosts".to_string());
    }
    let res_groups = rows_of(sp, "resCenters");
    if !res_groups.is_empty() {
        let mem = group_members(sp, "resCentersCont", &["CentCode", "Code"], &res_groups);
        for g in &res_groups {
            let gcode = str_v(g.get("Code"), "");
            let gname = str_v(g.get("Name"), &gcode);
            for (ot, oc) in mem.get(&gcode).into_iter().flatten() {
                if res_ids.contains(oc)
                    && (ot.is_empty() || ot == "R")
                    && let Some(om) = f17
                        .entry(oc.clone())
                        .or_insert_with(|| Value::Object(Map::new()))
                        .as_object_mut()
                {
                    om.insert("pool".to_string(), json!(gname));
                }
            }
        }
        mark(&["resCenters", "resCentersCont"]);
        imported.push("resCenters".to_string());
    }
    if !f17.is_empty() {
        ext.insert("F17".to_string(), json!({ "v": 1, "res": f17 }));
    }

    // ---- F59 materials
    let mut mat_of: BTreeMap<String, String> = BTreeMap::new();
    if present("materials") {
        let mut price: BTreeMap<String, f64> = BTreeMap::new();
        let mut price_cost: BTreeMap<String, String> = BTreeMap::new();
        for r in rows_of(sp, "materialsCosts") {
            let mc = str_v(r.get("MatCode"), "");
            *price.entry(mc.clone()).or_insert(0.0) += num_v(r.get("Fix"), 0.0);
            let cc = str_v(r.get("CostCode"), "");
            if !cc.is_empty() {
                price_cost.entry(mc).or_insert(cc);
            }
        }
        let mut mats = Vec::new();
        for r in rows_of(sp, "materials") {
            let code = str_v(r.get("Code"), "");
            if code.is_empty() {
                continue;
            }
            let id = format!("sp_{}", safe_id(&code));
            mat_of.insert(code.clone(), id.clone());
            let pr = (price.get(&code).copied().unwrap_or(0.0) * 1e6).round() / 1e6;
            let unit = {
                let u = str_v(r.get("Unit"), "");
                if u.is_empty() { "pcs".to_string() } else { u }
            };
            let mut mobj = json!({
                "id": id,
                "code": code,
                "name": str_v(r.get("Name"), &code),
                "unit": unit,
                "type": "consumable",
                "price": pr,
                "opening": 0,
                "flag": "",
            });
            if let Some(cc) = price_cost.get(&code)
                && let Some(om) = mobj.as_object_mut()
            {
                om.insert("costCode".to_string(), json!(cc));
            }
            mats.push(mobj);
        }
        let mut seq = 0usize;
        let mut entries = Vec::new();
        for r in rows_of(sp, "resourcesMaterials") {
            let Some(mat) = mat_of.get(&str_v(r.get("MatCode"), "")) else {
                continue;
            };
            let rc = str_v(r.get("ResCode"), "");
            let hr = num_v(r.get("Hour"), 0.0);
            if res_ids.contains(&rc) && hr > 0.0 {
                seq += 1;
                entries.push(json!({
                    "id": format!("N{seq}"),
                    "timing": "even",
                    "atStart": 0,
                    "atFinish": 0,
                    "volume": null,
                    "mat": mat,
                    "kind": "resource",
                    "obj": rc,
                    "mode": "hour",
                    "qty": 0,
                    "rate": hr,
                }));
            }
        }
        let mut spider_split = Map::new();
        for r in rows_of(sp, "activitiesMaterials") {
            let Some(mat) = mat_of.get(&str_v(r.get("MatCode"), "")) else {
                continue;
            };
            let op = str_v(r.get("OperCode"), "");
            if !acts.contains(&op) {
                continue;
            }
            if has_nz(r.get("Fix")) || has_nz(r.get("Hour")) {
                seq += 1;
                entries.push(json!({
                    "id": format!("N{seq}"),
                    "timing": "even",
                    "atStart": 0,
                    "atFinish": 0,
                    "volume": null,
                    "mat": mat,
                    "kind": "activity",
                    "obj": op,
                    "mode": if has_nz(r.get("Fix")) { "fixed" } else { "hour" },
                    "qty": num_v(r.get("Fix"), 0.0),
                    "rate": num_v(r.get("Hour"), 0.0),
                }));
            }
            if has_nz(r.get("Fact")) || has_nz(r.get("Plan")) {
                spider_split.insert(
                    format!("{op}|{mat}"),
                    json!({ "fact": num_v(r.get("Fact"), 0.0), "plan": num_v(r.get("Plan"), 0.0) }),
                );
            }
        }
        for r in rows_of(sp, "assignsMaterials") {
            let Some(mat) = mat_of.get(&str_v(r.get("MatCode"), "")) else {
                continue;
            };
            let op = str_v(r.get("OperCode"), "");
            let rc = str_v(r.get("ResCode"), "");
            if acts.contains(&op)
                && res_ids.contains(&rc)
                && (has_nz(r.get("Fix")) || has_nz(r.get("Hour")))
            {
                seq += 1;
                entries.push(json!({
                    "id": format!("N{seq}"),
                    "timing": "even",
                    "atStart": 0,
                    "atFinish": 0,
                    "volume": null,
                    "mat": mat,
                    "kind": "assignment",
                    "obj": format!("{op}|{rc}"),
                    "mode": if has_nz(r.get("Fix")) { "fixed" } else { "hour" },
                    "qty": num_v(r.get("Fix"), 0.0),
                    "rate": num_v(r.get("Hour"), 0.0),
                }));
            }
        }
        let mut f59 = json!({
            "v": 1,
            "materials": mats,
            "sets": [],
            "centres": [],
            "prices": {},
            "entries": entries,
            "deliveries": [],
            "actuals": [],
            "budgets": {},
            "constrained": false,
            "applied": [],
            "seq": seq,
        });
        if !spider_split.is_empty()
            && let Some(om) = f59.as_object_mut()
        {
            om.insert("spiderSplit".to_string(), Value::Object(spider_split));
        }
        ext.insert("F59".to_string(), f59);
        mark(&[
            "materials",
            "materialsCosts",
            "resourcesMaterials",
            "activitiesMaterials",
            "assignsMaterials",
        ]);
        imported.push("materials".to_string());
        imported.push("materialsCosts".to_string());
    }

    // ---- F58 cost centres
    if present("costCenters") {
        let gs = rows_of(sp, "costCenters");
        let mem = group_members(sp, "costCentersCont", &["CentCode", "Code"], &gs);
        let centres: Vec<Value> = gs
            .iter()
            .enumerate()
            .map(|(i, g)| {
                let code = str_v(g.get("Code"), "");
                let members: Vec<Value> = mem
                    .get(&code)
                    .into_iter()
                    .flatten()
                    .filter_map(|(t, c)| match t.as_str() {
                        "C" => comp_of
                            .get(c)
                            .map(|id| json!({ "type": "component", "id": id })),
                        "M" => mat_of
                            .get(c)
                            .map(|id| json!({ "type": "material", "id": id })),
                        "R" if res_ids.contains(c) => Some(json!({ "type": "resource", "id": c })),
                        _ => None,
                    })
                    .collect();
                json!({
                    "id": format!("G{}", i + 1),
                    "code": code,
                    "name": str_v(g.get("Name"), &code),
                    "short": "",
                    "incSpend": yes_v(g.get("IncSpend"), true),
                    "incProfit": yes_v(g.get("IncProf"), false),
                    "derived": null,
                    "ignoreUnitCost": false,
                    "members": members,
                })
            })
            .collect();
        ext.insert(
            "F58".to_string(),
            json!({ "v": 1, "seq": centres.len(), "centres": centres }),
        );
        mark(&["costCenters", "costCentersCont"]);
        imported.push("costCenters".to_string());
    }

    // ---- F49 user fields
    if present("userFields") {
        let mut fields: Vec<(String, Map<String, Value>)> = Vec::new();
        let mut seen_codes: HashSet<String> = HashSet::new();
        for r in rows_of(sp, "userFields") {
            let raw_code = str_v(r.get("Code"), "");
            let mut code = safe_id(&raw_code);
            if code.is_empty() {
                continue;
            }
            if code.as_bytes()[0].is_ascii_digit() {
                code = format!("F_{code}");
            }
            while seen_codes.contains(&code.to_ascii_lowercase()) {
                code.push('_');
            }
            seen_codes.insert(code.to_ascii_lowercase());
            let base = match str_v(r.get("Type"), "").to_ascii_lowercase().as_str() {
                "numerical" | "number" => "number",
                "date" => "date",
                "enumerable" | "enumeration" | "enum" => "enum",
                _ => "text",
            };
            let ftype = if base == "text" {
                if yes_v(r.get("f_IsColor"), false) {
                    "color"
                } else if yes_v(r.get("f_IsLink"), false) {
                    "link"
                } else if yes_v(r.get("f_IsNote"), false) {
                    "note"
                } else {
                    "text"
                }
            } else {
                base
            };
            let obj = match json!({
                "code": code,
                "name": str_v(r.get("Name"), &code),
                "type": ftype,
                "options": [],
                "byFormula": false,
                "formula": "",
                "sumToPhase": "",
                "signal": false,
                "monteCarlo": yes_v(r.get("f_DoMC"), false),
                "useInRisk": yes_v(r.get("f_UseInRisk"), false),
                "useInComparison": yes_v(r.get("f_UseInCompare"), false),
                "changeInTables": yes_v(r.get("f_ChangeValuesInTables"), false),
                "role": "",
            }) {
                Value::Object(m) => m,
                _ => Map::new(),
            };
            fields.push((raw_code, obj));
        }

        let mut values: Map<String, Value> = Map::new();
        for r in rows_of(sp, "userFieldsValues") {
            let sc = str_v(r.get("Code"), "");
            let obj = str_v(r.get("ObjCode"), "");
            let otype = str_v(r.get("ObjType"), "O");
            let Some((_, f)) = fields.iter().find(|(k, _)| k == &sc) else {
                continue;
            };
            if otype != "O" || !acts.contains(&obj) {
                continue;
            }
            let Some(rv) = r
                .get("Value")
                .filter(|v| !v.is_null() && v.as_str() != Some(""))
            else {
                continue;
            };
            let ftype = f.get("type").and_then(Value::as_str).unwrap_or("text");
            let fcode = f
                .get("code")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            let val = if ftype == "number" {
                let s = str_v(Some(rv), "").replace(',', ".");
                match s.parse::<f64>() {
                    Ok(n) if n.is_finite() => json!(n),
                    _ => continue,
                }
            } else {
                let mut s = str_v(Some(rv), "");
                if ftype == "color"
                    && !s.is_empty()
                    && s.bytes().all(|b| b.is_ascii_digit())
                    && let Ok(iv) = s.parse::<u32>()
                {
                    s = format!(
                        "#{:02X}{:02X}{:02X}",
                        iv & 255,
                        (iv >> 8) & 255,
                        (iv >> 16) & 255
                    );
                }
                Value::String(s)
            };
            if let Some(om) = values
                .entry(obj)
                .or_insert_with(|| Value::Object(Map::new()))
                .as_object_mut()
            {
                om.insert(fcode, val);
            }
        }

        let mut noise = 0usize;
        let mut enums: Map<String, Value> = Map::new();
        for r in rows_of(sp, "fieldsEnumerableValues") {
            let sc = str_v(r.get("Code"), "");
            let v = str_v(r.get("Value"), "");
            if v.is_empty() {
                continue;
            }
            if v.len() > 200
                || v.chars()
                    .any(|c| matches!(c, '\u{0000}'..='\u{0008}' | '\u{000b}'..='\u{001f}'))
            {
                noise += 1;
                continue;
            }
            if let Some((_, f)) = fields.iter_mut().find(|(k, _)| k == &sc) {
                f.insert("type".to_string(), json!("enum"));
                if let Some(arr) = f.get_mut("options").and_then(Value::as_array_mut) {
                    arr.push(json!({ "value": v, "label": v }));
                }
            } else if let Some(arr) = enums
                .entry(sc)
                .or_insert_with(|| Value::Array(Vec::new()))
                .as_array_mut()
            {
                arr.push(Value::String(v));
            }
        }
        if noise > 0 {
            warnings.push(format!(
                "F49: {noise} enumerated values skipped (unreadable text)"
            ));
        }
        let mut f49 = json!({
            "fields": fields.into_iter().map(|(_, m)| Value::Object(m)).collect::<Vec<_>>(),
            "values": values,
            "renames": {},
        });
        if !enums.is_empty()
            && let Some(om) = f49.as_object_mut()
        {
            om.insert("enums".to_string(), Value::Object(enums));
        }
        ext.insert("F49".to_string(), f49);
        mark(&["userFields", "userFieldsValues", "fieldsEnumerableValues"]);
        imported.push("userFields".to_string());
    }

    // ---- F51 teams & F11 assignment teams
    let mut asg: Map<String, Value> = Map::new();
    for r in rows_of(sp, "assigns") {
        let tc = str_v(r.get("TeamCode"), "");
        let op = str_v(r.get("OperCode"), "");
        let rc = str_v(r.get("ResCode"), "");
        if !tc.is_empty() && acts.contains(&op) && res_ids.contains(&rc) {
            asg.insert(format!("{op}|r|{rc}"), json!({ "team": tc }));
        }
    }
    if !asg.is_empty() {
        ext.insert("F11".to_string(), json!({ "v": 1, "asg": asg }));
    }
    let team_rows = rows_of(sp, "teams");
    if !team_rows.is_empty() {
        let mut teams: Map<String, Value> = Map::new();
        for r in team_rows {
            let a = str_v(r.get("OperCode"), "");
            let c = str_v(r.get("Code"), "");
            if !acts.contains(&a) || c.is_empty() {
                continue;
            }
            if let Some(om) = teams
                .entry(a)
                .or_insert_with(|| Value::Object(Map::new()))
                .as_object_mut()
            {
                om.insert(
                    c,
                    json!({
                        "name": str_v(r.get("Name"), ""),
                        "type": str_v(r.get("Type"), ""),
                        "lag": 0,
                        "fixed": yes_v(r.get("Fixed"), false),
                        "unitPercent": str_v(r.get("UnitPercent"), ""),
                        "lagType": str_v(r.get("LagType"), ""),
                        "lagUnit": str_v(r.get("LagUnit"), ""),
                    }),
                );
            }
        }
        ext.insert("F51".to_string(), json!({ "v": 1, "teams": teams }));
        mark(&["teams"]);
        imported.push("teams".to_string());
    }

    // ---- F21 structures (OBS / RBS / MBS / additional WBS)
    let mut structures = Vec::new();
    let main_wbs = main_wbs_code(sp);
    for (pre, stype) in [
        ("obs", "OBS"),
        ("rbs", "RBS"),
        ("mbs", "MBS"),
        ("wbs", "WBS"),
    ] {
        let heads: Vec<&Map<String, Value>> = rows_of(sp, pre)
            .into_iter()
            .filter(|h| pre != "wbs" || Some(str_v(h.get("Code"), "")) != main_wbs)
            .collect();
        let conts = rows_of(sp, &format!("{pre}Cont"));
        let objs = rows_of(sp, &format!("{pre}Objects"));
        if conts.is_empty() && objs.is_empty() {
            continue;
        }
        let fallback_head = {
            let mut m = Map::new();
            m.insert("Code".to_string(), json!("struct_main"));
            m.insert("Name".to_string(), json!(stype));
            m
        };
        let eff_heads: Vec<&Map<String, Value>> = if !heads.is_empty() {
            heads
        } else if pre == "wbs" {
            Vec::new()
        } else {
            vec![&fallback_head]
        };
        let multi = eff_heads.len() > 1;
        for h in eff_heads {
            let sc = str_v(h.get("Code"), "");
            let code = if multi {
                format!("struct_{pre}_{}", safe_id(&sc))
            } else {
                format!("struct_{pre}")
            };
            let mut stack: Vec<String> = Vec::new();
            let mut nodes: Vec<(String, String, Option<String>, Vec<String>)> = Vec::new();
            for r in conts.iter().filter(|c| {
                let s_code = str_v(c.get("StructCode"), "");
                let eff_sc = if s_code.is_empty() {
                    "struct_main"
                } else {
                    &s_code
                };
                eff_sc == sc && !str_v(c.get("Code"), "").is_empty()
            }) {
                let lvl = num_v(r.get("Level"), (stack.len() + 1) as f64) as usize;
                let new_len = stack.len().min(lvl.saturating_sub(1));
                stack.truncate(new_len);
                let nc = str_v(r.get("Code"), "");
                let nn = str_v(r.get("Name"), &nc);
                let parent = stack.last().cloned();
                nodes.push((nc.clone(), nn, parent, Vec::new()));
                if stack.len() < lvl {
                    stack.resize(lvl, String::new());
                }
                if lvl > 0 {
                    stack[lvl - 1] = nc;
                }
            }
            let mut seen_obj = HashSet::new();
            let mut dup = Vec::new();
            for o in objs.iter().filter(|c| str_v(c.get("StructCode"), "") == sc) {
                let pc = str_v(o.get("ParentCode"), "");
                let oc = str_v(o.get("ObjCode"), "");
                if let Some(node) = nodes.iter_mut().find(|n| n.0 == pc) {
                    if !seen_obj.insert(oc.clone()) {
                        dup.push(oc);
                        continue;
                    }
                    node.3.push(oc);
                }
            }
            let name = str_v(h.get("Name"), stype);
            let by_formula = yes_v(h.get("ByFormula"), false);
            let use_filter = yes_v(h.get("f_UseFilter"), false);
            if !dup.is_empty() {
                let preview = dup.iter().take(5).cloned().collect::<Vec<_>>().join(", ");
                let ellipsis = if dup.len() > 5 { ", ..." } else { "" };
                warnings.push(format!(
                    "{pre}Objects: {} objects are included more than once (several parents) in the structure {name}, the first parent is kept ({preview}{ellipsis})",
                    dup.len()
                ));
            }
            if by_formula || use_filter {
                let f_str = str_v(h.get("Formula"), "");
                let how = if by_formula {
                    if f_str.is_empty() {
                        "formula".to_string()
                    } else {
                        format!("formula ({f_str})")
                    }
                } else {
                    "filter".to_string()
                };
                warnings.push(format!(
                    "{pre}: the structure {name} is built by {how} in Spider, it is kept as the exported nodes"
                ));
            }
            if !nodes.is_empty() {
                let mut sobj = json!({
                    "code": code,
                    "name": name,
                    "type": stype,
                    "kind": "manual",
                    "nodes": nodes.into_iter().map(|(c, n, p, os)| json!({ "code": c, "name": n, "parent": p, "objs": os })).collect::<Vec<_>>(),
                });
                if yes_v(h.get("RespStruct"), false)
                    && let Some(om) = sobj.as_object_mut()
                {
                    om.insert("main".to_string(), json!(true));
                }
                if (by_formula || use_filter)
                    && let Some(om) = sobj.as_object_mut()
                {
                    om.insert(
                        "spider".to_string(),
                        json!({
                            "byFormula": by_formula,
                            "useFilter": use_filter,
                            "filterCode": str_v(h.get("f_FilterCode"), ""),
                            "fieldCodes": str_v(h.get("FieldCodes"), ""),
                            "formula": str_v(h.get("Formula"), ""),
                        }),
                    );
                }
                structures.push(sobj);
            }
        }
    }
    if !structures.is_empty() {
        ext.insert("F21".to_string(), json!({ "structures": structures }));
        mark(&[
            "obs",
            "obsCont",
            "obsObjects",
            "rbs",
            "rbsCont",
            "rbsObjects",
            "mbs",
            "mbsCont",
            "mbsObjects",
        ]);
        imported.push("obs".to_string());
    }

    // ---- F74 org & F75 programme
    let proj_name = project.get("name").and_then(Value::as_str);
    if let Some(org) = spider_org(sp, proj_name) {
        ext.insert("F74".to_string(), json!({ "org": org.org }));
        warnings.extend(org.warnings);
        mark(&[
            "users",
            "accessRights",
            "accessRightsCont",
            "areas",
            "areasParams",
        ]);
        imported.push("users".to_string());
    }
    if let Some(pg) = spider_programme(sp, proj_name) {
        ext.insert("F75".to_string(), json!({ "prog": pg.prog }));
        warnings.extend(pg.warnings);
        mark(&["pbs", "pbsCont", "pbsObjects"]);
        imported.push("pbs".to_string());
    }

    // ---- F72 Time x Location layouts
    let tl: Vec<Value> = rows_of(sp, "layouts")
        .into_iter()
        .filter(|r| {
            let n = str_v(r.get("Name"), "").to_ascii_lowercase();
            n.contains("time") && n.contains("loc")
                || n.split(|c: char| !c.is_ascii_alphanumeric())
                    .any(|w| w == "lob")
        })
        .map(|r| json!({ "code": str_v(r.get("Code"), ""), "name": str_v(r.get("Name"), "") }))
        .collect();
    if !tl.is_empty() {
        ext.insert("F72".to_string(), json!({ "spiderLayouts": tl }));
        mark(&["layouts"]);
        imported.push("layouts".to_string());
    }

    // ---- F31 Spider change log (newest 500 rows)
    if present("actionsLog") {
        let all = rows_of(sp, "actionsLog");
        let log_rows: Vec<Value> = all
            .iter()
            .take(500)
            .map(|r| {
                json!({
                    "time": iso_datetime_spider(&str_v(r.get("ActionTime"), "")),
                    "person": str_v(r.get("Person"), ""),
                    "action": str_v(r.get("ActionName"), ""),
                })
            })
            .collect();
        ext.insert("F31".to_string(), json!({ "spiderLog": log_rows }));
        if all.len() > 500 {
            warnings.push(format!(
                "F31: Spider change log has {} rows, the newest 500 are kept (500 of {})",
                all.len(),
                all.len()
            ));
        }
        mark(&["actionsLog"]);
        imported.push("actionsLog".to_string());
    }

    // ---- F23 default team
    let def_team = rows_of(sp, "project")
        .first()
        .map(|r| str_v(r.get("DefTeamName"), "").trim().to_string())
        .unwrap_or_default();
    if !def_team.is_empty() {
        ext.insert("F23".to_string(), json!({ "defaultTeam": def_team }));
    }

    // ---- 400 KB per-section size guard
    let keys: Vec<String> = ext.keys().cloned().collect();
    for k in keys {
        if serde_json::to_string(&ext[&k]).is_ok_and(|s| s.len() > MODEL_EXT_MAX_CHARS) {
            ext.remove(&k);
            warnings.push(format!(
                "{k}: Spider model data too large to keep with the project, not loaded (the file still holds it)"
            ));
        }
    }

    let import_map = spider_import_map();
    let mut final_imported = Vec::new();
    let mut seen_imp = HashSet::new();
    for k in imported.into_iter().chain(used) {
        if seen_imp.insert(k.clone()) {
            final_imported.push(k);
        }
    }
    let parked: Vec<String> = sp
        .as_object()
        .map(|obj| {
            obj.keys()
                .filter(|k| import_map.get(*k).is_some_and(|e| e.status == "parked") && present(k))
                .cloned()
                .collect()
        })
        .unwrap_or_default();

    SpiderModelExtResult {
        ext: Value::Object(ext),
        report: SpiderModelReport {
            imported: final_imported,
            parked,
            warnings,
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn model_ext_costs_materials_udf_and_log() {
        let sp = json!({
            "project": [{ "DefTeamName": "Alpha" }],
            "costs": [{ "Code": "C1", "Name": "Concrete", "Cost": 100 }],
            "activitiesCosts": [{ "OperCode": "A1", "CostCode": "C1", "Fix": 500 }],
            "materials": [{ "Code": "M1", "Name": "Steel", "Unit": "t" }],
            "materialsCosts": [{ "MatCode": "M1", "CostCode": "C1", "Fix": 1200 }],
            "userFields": [{ "Code": "UF1", "Name": "Zone", "Type": "Text" }],
            "userFieldsValues": [{ "Code": "UF1", "ObjCode": "A1", "ObjType": "O", "Value": "North" }],
            "actionsLog": [{ "ActionTime": "04/01/22 08:00:00", "Person": "Planner", "ActionName": "Save" }]
        });
        let proj = json!({
            "name": "Bridge",
            "activities": [{ "id": "A1", "name": "Pour" }],
            "resources": []
        });
        let res = spider_model_ext(&sp, &proj);
        assert_eq!(res.ext["F23"]["defaultTeam"], "Alpha");
        assert_eq!(res.ext["F32"]["entries"].as_array().unwrap().len(), 1);
        assert_eq!(res.ext["F59"]["materials"][0]["price"], 1200.0);
        assert_eq!(res.ext["F49"]["values"]["A1"]["UF1"], "North");
        assert_eq!(
            res.ext["F31"]["spiderLog"][0]["time"],
            "2022-04-01T08:00:00"
        );
    }
}
