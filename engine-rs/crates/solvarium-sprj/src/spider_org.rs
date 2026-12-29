//! Spider users / access rights / areas -> F74 organisation and PBS -> F75 programme
//! (port of `app/src/io/spiderOrg.ts`).

use std::collections::HashSet;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SpiderOrgResult {
    pub org: Value,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SpiderProgrammeResult {
    pub prog: Value,
    pub warnings: Vec<String>,
}

fn str_val(v: Option<&Value>, d: &str) -> String {
    match v {
        None | Some(Value::Null) => d.to_string(),
        Some(Value::String(s)) => s.clone(),
        Some(Value::Number(n)) => n.to_string(),
        Some(Value::Bool(b)) => b.to_string(),
        Some(other) => other.to_string(),
    }
}

fn rows_of<'a>(sp: &'a Value, k: &str) -> Vec<&'a Map<String, Value>> {
    sp.get(k)
        .and_then(Value::as_array)
        .map(|arr| arr.iter().filter_map(Value::as_object).collect())
        .unwrap_or_default()
}

fn yes(v: Option<&Value>) -> bool {
    str_val(v, "") == "Yes"
}

fn new_org(name: &str) -> Map<String, Value> {
    let n = if name.is_empty() {
        "Organisation"
    } else {
        name
    };
    let v = json!({
        "name": n,
        "users": [],
        "grants": [],
        "invites": [],
        "mail": [],
        "audit": [],
        "chat": { "enabled": false, "threads": [] },
        "security": { "allowedDomains": [], "tokenDays": 30, "minAdmins": 2 },
    });
    match v {
        Value::Object(m) => m,
        _ => Map::new(),
    }
}

fn new_programme(name: &str) -> Map<String, Value> {
    let n = if name.is_empty() { "Programme" } else { name };
    let v = json!({
        "name": n,
        "members": [],
        "pbs": [],
        "links": [],
        "priority": {},
        "sharedLevelling": false,
    });
    match v {
        Value::Object(m) => m,
        _ => Map::new(),
    }
}

/// Convert Spider `users`, `accessRights`, `areas`, `areasParams` into an F74 organisation.
pub fn spider_org(sp: &Value, project_name: Option<&str>) -> Option<SpiderOrgResult> {
    let rows = rows_of(sp, "users");
    if rows.is_empty() {
        return None;
    }
    let mut org = new_org(project_name.filter(|s| !s.is_empty()).unwrap_or("Spider"));
    let mut warnings = Vec::new();
    let mut seen = HashSet::new();

    let rights: Vec<Value> = rows_of(sp, "accessRights")
        .into_iter()
        .map(|r| {
            let code = str_val(r.get("Code"), "");
            let name = str_val(r.get("Name"), &code);
            json!({ "code": code, "name": name })
        })
        .collect();
    org.insert("rights".to_string(), Value::Array(rights));

    let mut users = Vec::new();
    let mut has_admin = false;
    for r in rows {
        let id = str_val(r.get("Code"), "");
        if id.is_empty() || !seen.insert(id.clone()) {
            continue;
        }
        let right_code = str_val(r.get("RightCode"), "");
        let role = if right_code.to_ascii_lowercase().starts_with("admin") {
            has_admin = true;
            "admin"
        } else {
            "viewer"
        };
        let mut u = Map::new();
        u.insert("id".to_string(), json!(id));
        u.insert("name".to_string(), json!(str_val(r.get("Name"), &id)));
        u.insert("email".to_string(), json!(""));
        u.insert("role".to_string(), json!(role));
        u.insert("spiderRight".to_string(), json!(right_code));
        u.insert(
            "rightName".to_string(),
            json!(str_val(r.get("RightName"), "")),
        );
        for (col, key) in [
            ("Notify", "notify"),
            ("SendWhole", "sendWhole"),
            ("f_UseRemoteConnection", "remote"),
            ("f_OpenPortfolio", "openPortfolio"),
        ] {
            if r.contains_key(col) {
                u.insert(key.to_string(), json!(yes(r.get(col))));
            }
        }
        for (col, key) in [
            ("Folder", "folder"),
            ("Notes", "notes"),
            ("AddressIn", "addressIn"),
            ("AddressOut", "addressOut"),
        ] {
            if r.contains_key(col) {
                u.insert(key.to_string(), json!(str_val(r.get(col), "")));
            }
        }
        users.push(Value::Object(u));
    }
    org.insert("users".to_string(), Value::Array(users));

    if !has_admin {
        warnings.push(
            "users: none has the Admin right, so all are viewers; sign-off checks the first user until an admin is set in F74"
                .to_string(),
        );
    }

    let params = rows_of(sp, "areasParams");
    let areas: Vec<Value> = rows_of(sp, "areas")
        .into_iter()
        .map(|a| {
            let code = str_val(a.get("Code"), "");
            let name = str_val(a.get("Name"), &code);
            let conds: Vec<Value> = params
                .iter()
                .filter(|p| str_val(p.get("AreaCode"), "") == code)
                .map(|p| {
                    let b_raw = str_val(p.get("f_Bound"), "");
                    let bound = if !b_raw.is_empty() {
                        match b_raw.parse::<f64>() {
                            Ok(n) if n.is_finite() => {
                                if n.fract() == 0.0 && n.abs() < 1e15 {
                                    json!(n as i64)
                                } else {
                                    json!(n)
                                }
                            }
                            _ => json!(b_raw),
                        }
                    } else {
                        json!(b_raw)
                    };
                    json!({
                        "field": str_val(p.get("Code"), ""),
                        "cond": str_val(p.get("f_Cond"), ""),
                        "bound": bound,
                    })
                })
                .collect();
            json!({ "code": code, "name": name, "conds": conds })
        })
        .collect();
    org.insert("areas".to_string(), Value::Array(areas));

    if !rows_of(sp, "accessRightsCont").is_empty() {
        warnings.push(
            "accessRightsCont: per-node access grants not imported (column layout not seen in any export); the file still holds them"
                .to_string(),
        );
    }

    Some(SpiderOrgResult {
        org: Value::Object(org),
        warnings,
    })
}

/// Convert Spider `pbs`, `pbsCont`, `pbsObjects` into an F75 programme.
pub fn spider_programme(sp: &Value, project_name: Option<&str>) -> Option<SpiderProgrammeResult> {
    let conts = rows_of(sp, "pbsCont");
    if conts.is_empty() {
        return None;
    }
    let heads = rows_of(sp, "pbs");
    let head = heads.first().copied();
    let sc = head
        .and_then(|h| h.get("Code"))
        .map(|v| str_val(Some(v), ""))
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| str_val(conts[0].get("StructCode"), ""));
    let mut warnings = vec![
        "pbs: read as a programme, but a pbs table has not been seen in a real export (shape assumed like obs); projects are placeholders until a schedule file is bound"
            .to_string(),
    ];
    if heads.len() > 1 {
        warnings.push(format!(
            "pbs: {} structures in the file, only the first became the programme",
            heads.len()
        ));
    }
    let pname = head
        .and_then(|h| h.get("Name"))
        .map(|v| str_val(Some(v), ""))
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| {
            project_name
                .filter(|s| !s.is_empty())
                .unwrap_or("Programme")
                .to_string()
        });
    let mut prog = new_programme(&pname);
    let mut stack: Vec<String> = Vec::new();
    let mut pbs: Vec<Value> = Vec::new();
    let mut ids = HashSet::new();

    for r in conts
        .into_iter()
        .filter(|c| str_val(c.get("StructCode"), "") == sc)
    {
        let lvl = r
            .get("Level")
            .and_then(|v| {
                v.as_u64()
                    .map(|n| n as usize)
                    .or_else(|| v.as_str().and_then(|s| s.parse::<usize>().ok()))
            })
            .filter(|&n| n > 0)
            .unwrap_or(stack.len() + 1);
        let new_len = stack.len().min(lvl.saturating_sub(1));
        stack.truncate(new_len);
        let code = str_val(r.get("Code"), "");
        let name = str_val(r.get("Name"), &code);
        let parent = stack.last().cloned();
        ids.insert(code.clone());
        pbs.push(json!({ "id": code, "name": name, "parent": parent }));
        if stack.len() < lvl {
            stack.resize(lvl, String::new());
        }
        stack[lvl - 1] = code;
    }

    let members: Vec<Value> = rows_of(sp, "pbsObjects")
        .into_iter()
        .filter(|c| str_val(c.get("StructCode"), "") == sc)
        .map(|o| {
            let obj = str_val(o.get("ObjCode"), "");
            let pcode = str_val(o.get("ParentCode"), "");
            let node = if ids.contains(&pcode) {
                Value::String(pcode)
            } else {
                Value::Null
            };
            json!({ "id": obj, "name": obj, "src": "spider", "node": node })
        })
        .collect();

    if pbs.is_empty() {
        return None;
    }
    prog.insert("pbs".to_string(), Value::Array(pbs));
    prog.insert("members".to_string(), Value::Array(members));
    Some(SpiderProgrammeResult {
        prog: Value::Object(prog),
        warnings,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn org_and_programme_basic() {
        let sp = json!({
            "users": [
                { "Code": "U1", "Name": "Admin User", "RightCode": "Admin", "RightName": "Administrator", "Notify": "Yes" },
                { "Code": "U2", "Name": "Viewer", "RightCode": "Read", "RightName": "Read Only" }
            ],
            "accessRights": [{ "Code": "Admin", "Name": "Administrator" }],
            "areas": [{ "Code": "AR1", "Name": "Zone 1" }],
            "areasParams": [{ "AreaCode": "AR1", "Code": "Dur", "f_Cond": ">", "f_Bound": "10" }],
            "pbs": [{ "Code": "P1", "Name": "Main Prog" }],
            "pbsCont": [{ "StructCode": "P1", "Code": "N1", "Name": "Node 1", "Level": 1 }],
            "pbsObjects": [{ "StructCode": "P1", "ParentCode": "N1", "ObjCode": "PRJ1" }]
        });
        let org = spider_org(&sp, Some("Demo")).expect("org");
        assert!(org.warnings.is_empty());
        assert_eq!(org.org["users"][0]["role"], "admin");
        assert_eq!(org.org["areas"][0]["conds"][0]["bound"], 10);

        let prog = spider_programme(&sp, Some("Demo")).expect("prog");
        assert_eq!(prog.prog["pbs"][0]["id"], "N1");
        assert_eq!(prog.prog["members"][0]["node"], "N1");
    }
}
