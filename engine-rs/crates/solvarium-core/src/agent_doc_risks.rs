//! Cited document-risk extractor (`docRisks` port of `app/src/agent/docRisks.ts`).
//!
//! Pure, zero-panic, zero external deps.

use std::collections::{BTreeMap, HashMap, HashSet};

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WikiFactCite {
    pub doc: String,
    pub revision: Value,
    pub loc: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WikiFact {
    pub key: String,
    pub value: String,
    pub cite: WikiFactCite,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DocRiskQuestion {
    pub row: String,
    pub field: String,
    pub cite: String,
    pub text: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DocRisksResult {
    pub rows: Vec<Value>,
    pub questions: Vec<DocRiskQuestion>,
}

fn norm(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut prev_sp = true;
    for ch in s.chars() {
        let lo = ch.to_ascii_lowercase();
        if lo.is_ascii_alphanumeric() {
            out.push(lo);
            prev_sp = false;
        } else if !prev_sp {
            out.push(' ');
            prev_sp = true;
        }
    }
    out.trim().to_string()
}

fn rev_str(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        Value::Number(n) => n.to_string(),
        _ => String::new(),
    }
}

fn cite_str(f: &WikiFact) -> String {
    format!(
        "{} rev {}, {}",
        f.cite.doc,
        rev_str(&f.cite.revision),
        f.cite.loc
    )
}

fn map_field(k: &str) -> Option<&'static str> {
    match k {
        "activities" | "activity" => Some("acts"),
        "probability" => Some("prob"),
        "impact" => Some("impact"),
        "owner" => Some("owner"),
        "mitigation" => Some("mitigation"),
        "category" => Some("category"),
        _ => None,
    }
}

fn parse_risk_heading(s: &str) -> (Option<String>, String) {
    let b = s.as_bytes();
    if b.len() >= 3 && (b[0] == b'R' || b[0] == b'r') && b[1] == b'-' && b[2].is_ascii_digit() {
        let mut i = 2;
        while i < b.len() && b[i].is_ascii_digit() {
            i += 1;
        }
        if i == b.len() || !(b[i].is_ascii_alphanumeric() || b[i] == b'_') {
            let rid = s[..i].to_string();
            let rest = s[i..]
                .trim_start_matches(|c: char| {
                    c.is_ascii_whitespace() || matches!(c, ':' | '.' | '-')
                })
                .trim()
                .to_string();
            return (Some(rid), rest);
        }
    }
    (None, s.trim().to_string())
}

fn parse_prob_pct(s: &str) -> Option<f64> {
    let b = s.as_bytes();
    let mut i = 0;
    while i < b.len() {
        if b[i].is_ascii_digit() {
            let start = i;
            while i < b.len() && b[i].is_ascii_digit() {
                i += 1;
            }
            if i + 1 < b.len() && b[i] == b'.' && b[i + 1].is_ascii_digit() {
                i += 1;
                while i < b.len() && b[i].is_ascii_digit() {
                    i += 1;
                }
            }
            let mut p = i;
            while p < b.len() && b[p].is_ascii_whitespace() {
                p += 1;
            }
            if p < b.len()
                && b[p] == b'%'
                && let Ok(v) = s[start..i].parse::<f64>()
                && v <= 100.0
            {
                return Some(v);
            }
        } else {
            i += 1;
        }
    }
    None
}

fn extract_numbers(s: &str) -> Vec<f64> {
    let b = s.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    while i < b.len() {
        if b[i].is_ascii_digit() {
            let start = i;
            while i < b.len() && b[i].is_ascii_digit() {
                i += 1;
            }
            if i + 1 < b.len() && b[i] == b'.' && b[i + 1].is_ascii_digit() {
                i += 1;
                while i < b.len() && b[i].is_ascii_digit() {
                    i += 1;
                }
            }
            if let Ok(v) = s[start..i].parse::<f64>() {
                out.push(v);
            }
        } else {
            i += 1;
        }
    }
    out
}

fn json_num_eq(a: Option<&Value>, b: &Value) -> bool {
    let Some(av) = a else {
        return false;
    };
    if av == b {
        return true;
    }
    if let (Some(af), Some(bf)) = (av.as_f64(), b.as_f64()) {
        return af == bf;
    }
    false
}

fn fmt_num(v: f64) -> String {
    if v.fract() == 0.0 {
        format!("{}", v as i64)
    } else {
        format!("{v}")
    }
}

/// Extract proposed risk rows and unanswered questions from cited wiki facts.
#[must_use]
pub fn doc_risks(
    facts: &[WikiFact],
    activity_ids: &[String],
    register: &[Value],
) -> DocRisksResult {
    let live: HashMap<String, String> = activity_ids
        .iter()
        .map(|id| (id.to_ascii_lowercase(), id.clone()))
        .collect();

    let mut last_rev: HashMap<&str, &Value> = HashMap::new();
    for f in facts {
        last_rev.insert(f.cite.doc.as_str(), &f.cite.revision);
    }

    struct Block<'a> {
        doc: &'a str,
        head: &'a WikiFact,
        fields: HashMap<&'static str, &'a WikiFact>,
    }

    let mut blocks: Vec<Block<'_>> = Vec::new();
    let mut cur_active = false;
    for f in facts {
        if last_rev.get(f.cite.doc.as_str()).copied() != Some(&f.cite.revision) {
            continue;
        }
        if f.key == "risk" {
            blocks.push(Block {
                doc: f.cite.doc.as_str(),
                head: f,
                fields: HashMap::new(),
            });
            cur_active = true;
            continue;
        }
        let Some(k) = map_field(&f.key) else {
            cur_active = false;
            continue;
        };
        if !cur_active {
            continue;
        }
        let Some(cur) = blocks.last_mut() else {
            continue;
        };
        if cur.doc != f.cite.doc.as_str() {
            cur_active = false;
            continue;
        }
        cur.fields.entry(k).or_insert(f);
    }

    let mut rows: Vec<Value> = Vec::new();
    let mut questions: Vec<DocRiskQuestion> = Vec::new();

    for b in blocks {
        let (rid_opt, title) = parse_risk_heading(&b.head.value);
        let reg = register.iter().find(|r| {
            if r.get("status").and_then(Value::as_str) == Some("closed") {
                return false;
            }
            if let Some(ref rid) = rid_opt {
                r.get("id")
                    .and_then(Value::as_str)
                    .is_some_and(|x| x.eq_ignore_ascii_case(rid))
            } else {
                r.get("title")
                    .and_then(Value::as_str)
                    .is_some_and(|t| norm(t) == norm(&title))
            }
        });

        let mut acts: Vec<String> = Vec::new();
        let mut seen_acts: HashSet<String> = HashSet::new();
        if let Some(af) = b.fields.get("acts") {
            for tok in af
                .value
                .split(|c: char| c.is_ascii_whitespace() || matches!(c, ',' | ';'))
            {
                if let Some(real_id) = live.get(&tok.to_ascii_lowercase())
                    && seen_acts.insert(real_id.clone())
                {
                    acts.push(real_id.clone());
                }
            }
        }
        if reg.is_none() && acts.is_empty() {
            continue;
        }

        let id = format!("D-{:02}", rows.len() + 1);
        let mut est = Map::new();
        let mut refs: BTreeMap<String, String> = BTreeMap::new();
        refs.insert("risk".into(), cite_str(b.head));
        let mut ask: Vec<String> = Vec::new();

        let prob_val = b.fields.get("prob").and_then(|f| parse_prob_pct(&f.value));
        if let Some(pv) = prob_val {
            est.insert("prob".into(), json!(pv));
            refs.insert("prob".into(), cite_str(b.fields["prob"]));
        } else if b.fields.contains_key("prob") || reg.is_none() {
            ask.push("prob".into());
        }

        let imp_nums = b.fields.get("impact").map(|f| extract_numbers(&f.value));
        if let Some(nums) = imp_nums.filter(|v| v.len() == 3 && v[0] <= v[1] && v[1] <= v[2]) {
            est.insert("o".into(), json!(nums[0]));
            est.insert("ml".into(), json!(nums[1]));
            est.insert("p".into(), json!(nums[2]));
            refs.insert("impact".into(), cite_str(b.fields["impact"]));
        } else if b.fields.contains_key("impact") || reg.is_none() {
            ask.push("impact".into());
        }

        for k in ["owner", "mitigation", "category"] {
            if let Some(f) = b.fields.get(k) {
                est.insert(k.into(), json!(f.value));
            }
        }
        if reg.is_some() && !acts.is_empty() {
            est.insert("acts".into(), json!(acts));
        }

        let patch: Option<Map<String, Value>> = reg.map(|r| {
            est.iter()
                .filter(|(k, v)| !json_num_eq(r.get(k.as_str()), v))
                .map(|(k, v)| (k.clone(), v.clone()))
                .collect()
        });
        if let Some(ref p) = patch
            && p.is_empty()
            && ask.is_empty()
        {
            continue;
        }

        let reg_id = reg
            .and_then(|r| r.get("id"))
            .and_then(Value::as_str)
            .unwrap_or("");
        let reg_title = reg
            .and_then(|r| r.get("title"))
            .and_then(Value::as_str)
            .unwrap_or("");
        for k in &ask {
            let label = if k == "prob" {
                "probability (%)"
            } else {
                "impact as optimistic / most likely / pessimistic working days"
            };
            let fk = b.fields.get(k.as_str()).copied();
            let c_str = cite_str(fk.unwrap_or(b.head));
            let prefix = if reg.is_some() {
                format!("{reg_id} ")
            } else {
                String::new()
            };
            let disp_title = if title.is_empty() { reg_title } else { &title };
            let reason = match fk {
                Some(f) => format!("\"{}\" cannot be read as a figure", f.value),
                None => "Not stated".into(),
            };
            questions.push(DocRiskQuestion {
                row: id.clone(),
                field: k.clone(),
                cite: c_str.clone(),
                text: format!("{prefix}{disp_title}: what is the {label}? {reason} in {c_str}."),
            });
        }

        let mut said_parts = Vec::new();
        if let Some(pv) = est.get("prob").and_then(Value::as_f64) {
            said_parts.push(format!("Probability {}% ({}).", fmt_num(pv), refs["prob"]));
        }
        if let (Some(o), Some(ml), Some(p)) = (
            est.get("o").and_then(Value::as_f64),
            est.get("ml").and_then(Value::as_f64),
            est.get("p").and_then(Value::as_f64),
        ) {
            said_parts.push(format!(
                "Impact {} / {} / {} wd ({}).",
                fmt_num(o),
                fmt_num(ml),
                fmt_num(p),
                refs["impact"]
            ));
        }
        let said = said_parts.join(" ");
        let risk_ref = refs["risk"].clone();
        let head_label = if reg.is_some() {
            format!("Update {reg_id}")
        } else {
            title.clone()
        };
        let text = if said.is_empty() {
            format!("{head_label} · from {risk_ref}.")
        } else {
            format!("{head_label} · from {risk_ref}. {said}")
        };

        let mut row_obj = Map::new();
        row_obj.insert("id".into(), json!(id));
        row_obj.insert("origin".into(), json!("document"));
        row_obj.insert("kind".into(), json!("document"));
        row_obj.insert("status".into(), json!("proposed"));
        row_obj.insert(
            "state".into(),
            json!(if reg.is_some() { "update" } else { "new" }),
        );
        if let Some(r) = reg {
            row_obj.insert("inRegister".into(), json!(reg_id));
            row_obj.insert("patch".into(), Value::Object(patch.unwrap_or_default()));
            let final_acts = est
                .get("acts")
                .cloned()
                .or_else(|| r.get("acts").cloned())
                .unwrap_or_else(|| json!([]));
            row_obj.insert("acts".into(), final_acts);
            row_obj.insert("title".into(), json!(reg_title));
        } else {
            for (k, v) in est {
                row_obj.insert(k, v);
            }
            row_obj.insert("acts".into(), json!(acts));
            row_obj.insert("title".into(), json!(title));
        }
        row_obj.insert("text".into(), json!(text));
        row_obj.insert("refs".into(), json!(refs));
        row_obj.insert("ask".into(), json!(ask));
        row_obj.insert(
            "evidence".into(),
            json!([{ "kind": "document", "label": risk_ref }]),
        );
        row_obj.insert("weight".into(), json!(0));
        rows.push(Value::Object(row_obj));
    }

    DocRisksResult { rows, questions }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_new_and_update_risks_with_citations() {
        let facts = vec![
            WikiFact {
                key: "risk".into(),
                value: "Monsoon weather window".into(),
                cite: WikiFactCite {
                    doc: "RiskReg.pdf".into(),
                    revision: json!(1),
                    loc: "p.4".into(),
                },
            },
            WikiFact {
                key: "activities".into(),
                value: "A10, A20".into(),
                cite: WikiFactCite {
                    doc: "RiskReg.pdf".into(),
                    revision: json!(1),
                    loc: "p.4".into(),
                },
            },
            WikiFact {
                key: "probability".into(),
                value: "35%".into(),
                cite: WikiFactCite {
                    doc: "RiskReg.pdf".into(),
                    revision: json!(1),
                    loc: "p.4".into(),
                },
            },
            WikiFact {
                key: "impact".into(),
                value: "3 / 7 / 14 days".into(),
                cite: WikiFactCite {
                    doc: "RiskReg.pdf".into(),
                    revision: json!(1),
                    loc: "p.4".into(),
                },
            },
        ];
        let r = doc_risks(&facts, &["A10".into(), "A20".into()], &[]);
        assert_eq!(r.rows.len(), 1);
        assert!(r.questions.is_empty());
        assert_eq!(r.rows[0]["prob"], json!(35.0));
        assert_eq!(r.rows[0]["ml"], json!(7.0));
        let reg = vec![json!({
            "id": "R-01",
            "title": "Monsoon weather window",
            "acts": ["A10", "A20"],
            "prob": 35,
            "o": 3,
            "ml": 7,
            "p": 14,
            "status": "accepted"
        })];
        let again = doc_risks(&facts, &["A10".into(), "A20".into()], &reg);
        assert!(again.rows.is_empty());
    }
}
