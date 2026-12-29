//! Activity user-defined fields (`UDFTYPE` + `UDFVALUE`) and activity codes
//! (`ACTVTYPE` + `ACTVCODE` + `TASKACTV`) injection into XER exports
//! (port of `app/src/io/xerUdf.ts`).

use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::{XerTable, parse_xer, write_xer};

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct UdfActivityInput {
    pub id: String,
    #[serde(default)]
    pub uf: HashMap<String, Value>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct UdfCodeTypeInput {
    pub name: String,
    #[serde(default)]
    pub values: Vec<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct UdfF16Ext {
    #[serde(default)]
    pub values: HashMap<String, HashMap<String, Value>>,
    #[serde(default)]
    pub codes: HashMap<String, HashMap<String, Value>>,
    #[serde(default, rename = "codeTypes")]
    pub code_types: Vec<UdfCodeTypeInput>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct UdfProjectInput {
    #[serde(default)]
    pub activities: Vec<UdfActivityInput>,
    #[serde(default)]
    pub f16: Option<UdfF16Ext>,
}

fn value_is_present(v: &Value) -> bool {
    match v {
        Value::Null => false,
        Value::String(s) => !s.is_empty(),
        _ => true,
    }
}

fn value_to_num(v: &Value) -> Option<f64> {
    match v {
        Value::Number(n) => n.as_f64().filter(|x| x.is_finite()),
        Value::String(s) => {
            let t = s.trim();
            if t.is_empty() {
                Some(0.0)
            } else {
                t.parse::<f64>().ok().filter(|x| x.is_finite())
            }
        }
        Value::Bool(b) => Some(if *b { 1.0 } else { 0.0 }),
        _ => None,
    }
}

fn value_to_str(v: &Value) -> String {
    match v {
        Value::Null => String::new(),
        Value::String(s) => s.clone(),
        Value::Bool(b) => b.to_string(),
        Value::Number(n) => n.to_string(),
        other => other.to_string(),
    }
}

fn format_js_number(n: f64) -> String {
    if n == 0.0 {
        "0".to_owned()
    } else if n.fract() == 0.0 && n.abs() < 1e15 {
        format!("{}", n as i64)
    } else {
        format!("{n}")
    }
}

/// Inject `UDFTYPE`/`UDFVALUE` and `ACTVTYPE`/`ACTVCODE`/`TASKACTV` tables into an XER string.
/// Returns `text` unchanged if there is nothing to add, if parsing fails, or if the tables already exist.
pub fn add_user_fields(text: &str, project: &UdfProjectInput) -> String {
    let empty_f16 = UdfF16Ext::default();
    let kept = project.f16.as_ref().unwrap_or(&empty_f16);

    // Deterministic insertion order matching JS Object.entries order per activity
    let mut key_order: Vec<String> = Vec::new();
    let mut key_numeric: HashMap<String, bool> = HashMap::new();

    let collect_uf = |a: &UdfActivityInput| -> Vec<(String, Value)> {
        let mut merged: Vec<(String, Value)> = Vec::new();
        let mut idx_map: HashMap<String, usize> = HashMap::new();
        if let Some(kv) = kept.values.get(&a.id) {
            let mut ks: Vec<&String> = kv.keys().collect();
            ks.sort();
            for k in ks {
                idx_map.insert(k.clone(), merged.len());
                merged.push((k.clone(), kv[k].clone()));
            }
        }
        let mut uks: Vec<&String> = a.uf.keys().collect();
        uks.sort();
        for k in uks {
            if let Some(&pos) = idx_map.get(k) {
                merged[pos].1 = a.uf[k].clone();
            } else {
                idx_map.insert(k.clone(), merged.len());
                merged.push((k.clone(), a.uf[k].clone()));
            }
        }
        merged
    };

    for a in &project.activities {
        for (k, v) in collect_uf(a) {
            if !value_is_present(&v) {
                continue;
            }
            let is_num = value_to_num(&v).is_some();
            if let Some(prev) = key_numeric.get_mut(&k) {
                *prev = *prev && is_num;
            } else {
                key_order.push(k.clone());
                key_numeric.insert(k, is_num);
            }
        }
    }

    let dict: Vec<&UdfCodeTypeInput> = kept
        .code_types
        .iter()
        .filter(|t| !t.values.is_empty())
        .collect();
    let has_codes = !kept.codes.is_empty() || !dict.is_empty();
    if key_order.is_empty() && !has_codes {
        return text.to_owned();
    }

    let Ok(mut doc) = parse_xer(text) else {
        return text.to_owned();
    };
    let Some(proj_id) = doc
        .table("PROJECT")
        .and_then(|t| t.get(0, "proj_id"))
        .map(str::to_owned)
    else {
        return text.to_owned();
    };
    let Some(tasks) = doc.table("TASK") else {
        return text.to_owned();
    };
    let mut task_of: HashMap<String, String> = HashMap::new();
    for ri in 0..tasks.rows.len() {
        if tasks.get(ri, "proj_id") == Some(proj_id.as_str())
            && let (Some(code), Some(id)) = (tasks.get(ri, "task_code"), tasks.get(ri, "task_id"))
        {
            task_of.insert(code.to_owned(), id.to_owned());
        }
    }

    let mut changed = false;

    if !key_order.is_empty() && doc.table("UDFTYPE").is_none() {
        let mut type_id: HashMap<String, String> = HashMap::new();
        let mut type_rows = Vec::with_capacity(key_order.len());
        for (i, k) in key_order.iter().enumerate() {
            let tid = (9100 + i + 1).to_string();
            type_id.insert(k.clone(), tid.clone());
            let is_num = *key_numeric.get(k).unwrap_or(&false);
            type_rows.push(vec![
                tid,
                "TASK".to_owned(),
                k.clone(),
                k.clone(),
                if is_num { "FT_FLOAT" } else { "FT_TEXT" }.to_owned(),
                "N".to_owned(),
            ]);
        }
        doc.tables.push(XerTable {
            name: "UDFTYPE".to_owned(),
            fields: vec![
                "udf_type_id".into(),
                "table_name".into(),
                "udf_type_name".into(),
                "udf_type_label".into(),
                "logical_data_type".into(),
                "super_flag".into(),
            ],
            rows: type_rows,
        });

        let mut val_rows = Vec::new();
        for a in &project.activities {
            let Some(tid) = task_of.get(&a.id) else {
                continue;
            };
            for (k, v) in collect_uf(a) {
                if !value_is_present(&v) {
                    continue;
                }
                let Some(utid) = type_id.get(&k) else {
                    continue;
                };
                let is_num = *key_numeric.get(&k).unwrap_or(&false);
                let num_str = if is_num {
                    value_to_num(&v).map(format_js_number).unwrap_or_default()
                } else {
                    String::new()
                };
                let txt_str = if is_num {
                    String::new()
                } else {
                    value_to_str(&v)
                };
                val_rows.push(vec![
                    utid.clone(),
                    tid.clone(),
                    proj_id.clone(),
                    String::new(),
                    num_str,
                    txt_str,
                    String::new(),
                ]);
            }
        }
        doc.tables.push(XerTable {
            name: "UDFVALUE".to_owned(),
            fields: vec![
                "udf_type_id".into(),
                "fk_id".into(),
                "proj_id".into(),
                "udf_date".into(),
                "udf_number".into(),
                "udf_text".into(),
                "udf_code_id".into(),
            ],
            rows: val_rows,
        });
        changed = true;
    }

    if has_codes && doc.table("ACTVTYPE").is_none() {
        let mut type_order: Vec<(String, String)> = Vec::new();
        let mut type_map: HashMap<String, String> = HashMap::new();
        let mut val_order: Vec<Vec<String>> = Vec::new();
        let mut val_index: HashMap<String, usize> = HashMap::new();
        let mut assign_rows: Vec<Vec<String>> = Vec::new();

        let mut ensure_val = |type_name: &str, v: &str| -> (String, String) {
            let tid = if let Some(existing) = type_map.get(type_name) {
                existing.clone()
            } else {
                let id = (9200 + type_map.len() + 1).to_string();
                type_map.insert(type_name.to_owned(), id.clone());
                type_order.push((type_name.to_owned(), id.clone()));
                id
            };
            let key = format!("{type_name}\t{v}");
            if let Some(&idx) = val_index.get(&key) {
                return (val_order[idx][2].clone(), val_order[idx][0].clone());
            }
            let cid = (9300 + val_order.len() + 1).to_string();
            let seq = (val_order.len() + 1).to_string();
            let idx = val_order.len();
            val_order.push(vec![
                cid.clone(),
                String::new(),
                tid.clone(),
                v.to_owned(),
                v.to_owned(),
                seq,
            ]);
            val_index.insert(key, idx);
            (tid, cid)
        };

        for t in &dict {
            for v in &t.values {
                ensure_val(&t.name, v);
            }
        }
        for a in &project.activities {
            let Some(tid) = task_of.get(&a.id) else {
                continue;
            };
            if let Some(code_map) = kept.codes.get(&a.id) {
                let mut cks: Vec<&String> = code_map.keys().collect();
                cks.sort();
                for type_name in cks {
                    let v = &code_map[type_name];
                    if !value_is_present(v) {
                        continue;
                    }
                    let vs = value_to_str(v);
                    let (actv_type_id, actv_code_id) = ensure_val(type_name, &vs);
                    assign_rows.push(vec![
                        tid.clone(),
                        actv_type_id,
                        actv_code_id,
                        proj_id.clone(),
                    ]);
                }
            }
        }

        let actv_type_rows: Vec<Vec<String>> = type_order
            .iter()
            .enumerate()
            .map(|(i, (name, id))| {
                let max_len = val_order
                    .iter()
                    .filter(|r| r[2] == *id)
                    .map(|r| r[4].chars().count())
                    .max()
                    .unwrap_or(0);
                vec![
                    id.clone(),
                    max_len.to_string(),
                    (i + 1).to_string(),
                    name.clone(),
                    String::new(),
                    String::new(),
                    "AS_Global".to_owned(),
                ]
            })
            .collect();

        doc.tables.push(XerTable {
            name: "ACTVTYPE".to_owned(),
            fields: vec![
                "actv_code_type_id".into(),
                "actv_short_len".into(),
                "seq_num".into(),
                "actv_code_type".into(),
                "proj_id".into(),
                "wbs_id".into(),
                "actv_code_type_scope".into(),
            ],
            rows: actv_type_rows,
        });
        doc.tables.push(XerTable {
            name: "ACTVCODE".to_owned(),
            fields: vec![
                "actv_code_id".into(),
                "parent_actv_code_id".into(),
                "actv_code_type_id".into(),
                "actv_code_name".into(),
                "short_name".into(),
                "seq_num".into(),
            ],
            rows: val_order,
        });
        doc.tables.push(XerTable {
            name: "TASKACTV".to_owned(),
            fields: vec![
                "task_id".into(),
                "actv_code_type_id".into(),
                "actv_code_id".into(),
                "proj_id".into(),
            ],
            rows: assign_rows,
        });
        changed = true;
    }

    if changed {
        let s = write_xer(&doc);
        s.strip_suffix("\r\n")
            .or_else(|| s.strip_suffix('\n'))
            .unwrap_or(&s)
            .to_owned()
    } else {
        text.to_owned()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn injects_udf_and_activity_codes() {
        let xer = "ERMHDR\t20.12\r\n%T\tPROJECT\r\n%F\tproj_id\r\n%R\t10\r\n%T\tTASK\r\n%F\ttask_id\tproj_id\ttask_code\r\n%R\t100\t10\tA10\r\n%E\r\n";
        let proj = UdfProjectInput {
            activities: vec![UdfActivityInput {
                id: "A10".into(),
                uf: [
                    ("Chainage".into(), json!(120.5)),
                    ("Zone".into(), json!("North")),
                ]
                .into_iter()
                .collect(),
            }],
            f16: Some(UdfF16Ext {
                codes: [(
                    "A10".into(),
                    [("Discipline".into(), json!("Civil"))]
                        .into_iter()
                        .collect(),
                )]
                .into_iter()
                .collect(),
                code_types: vec![UdfCodeTypeInput {
                    name: "Discipline".into(),
                    values: vec!["Civil".into(), "MEP".into()],
                }],
                ..Default::default()
            }),
        };
        let out = add_user_fields(xer, &proj);
        let doc = parse_xer(&out).expect("parse");
        assert!(doc.table("UDFTYPE").is_some());
        assert!(doc.table("UDFVALUE").is_some());
        assert!(doc.table("ACTVTYPE").is_some());
        assert_eq!(doc.table("ACTVCODE").expect("ACTVCODE").rows.len(), 2);
        assert_eq!(doc.table("TASKACTV").expect("TASKACTV").rows.len(), 1);
    }
}
